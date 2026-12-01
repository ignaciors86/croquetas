import React, { createContext, useContext, useRef, useState, useEffect, useCallback } from 'react';
import { gsap } from 'gsap';
import './AudioContext.scss';

const AudioContextReact = createContext(null);

export const useAudio = () => {
  const context = useContext(AudioContextReact);
  if (!context) {
    throw new Error('useAudio must be used within AudioProvider');
  }
  return context;
};

const FADE_DURATION = 0.4;

// ---------------------------------------------------------------------------
// Grafo de Web Audio global (uno por página)
//
// Un <audio> solo puede tener UN MediaElementSourceNode en toda su vida. Si se
// desconecta y luego se intenta crear otro, lanza InvalidStateError y el audio
// queda fuera del grafo = mudo. Por eso cada elemento se conecta UNA vez al
// analyser y no se desconecta hasta que el provider se desmonta. Los audios
// pausados no emiten nada, así que pueden estar todos conectados a la vez.
// ---------------------------------------------------------------------------
let globalAudioContext = null;
let globalAnalyser = null;
const sourceNodes = new WeakMap(); // HTMLAudioElement -> MediaElementAudioSourceNode

const getAudioContext = () => {
  if (typeof window === 'undefined') return null;
  if (!globalAudioContext || globalAudioContext.state === 'closed') {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    globalAudioContext = new Ctx();
    globalAnalyser = null;
  }
  if (!globalAnalyser) {
    globalAnalyser = globalAudioContext.createAnalyser();
    globalAnalyser.fftSize = 2048;
    globalAnalyser.smoothingTimeConstant = 0.3;
    globalAnalyser.connect(globalAudioContext.destination);
  }
  return globalAudioContext;
};

/**
 * Llamar SINCRÓNICAMENTE dentro de un gesto del usuario (click/tap).
 * Crea/reanuda el AudioContext y reproduce un buffer silencioso, que es lo que
 * iOS Safari necesita para desbloquear el audio de la página.
 */
export const unlockAudio = () => {
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    const buffer = ctx.createBuffer(1, 1, 22050);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(ctx.destination);
    src.start(0);
  } catch (e) {}
};

const connectToGraph = (audio) => {
  const ctx = getAudioContext();
  if (!ctx || !audio) return;
  if (!sourceNodes.has(audio)) {
    try {
      const node = ctx.createMediaElementSource(audio);
      node.connect(globalAnalyser);
      sourceNodes.set(audio, node);
    } catch (e) {
      // Si falla, el audio sigue sonando por la salida normal del elemento
    }
  }
};

const disconnectFromGraph = (audio) => {
  const node = sourceNodes.get(audio);
  if (node) {
    try { node.disconnect(); } catch (e) {}
    sourceNodes.delete(audio);
  }
};

export const AudioProvider = ({ children, track = null, audioSrcs = [] }) => {
  const validAudioSrcs = React.useMemo(() => {
    const list = track ? (track.srcs || (track.src ? [track.src] : [])) : audioSrcs;
    if (!Array.isArray(list)) return [];
    return list
      .map(src => (typeof src === 'string' ? src : src?.default || String(src)))
      .filter(src => typeof src === 'string' && /\.(mp3|wav|ogg|m4a|aac)/i.test(src));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track]);

  // Estados
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isInitialized, setIsInitialized] = useState(false);
  const [isLoaded, setIsLoaded] = useState(false);
  const [loadingProgress, setLoadingProgress] = useState(0);
  const [audioDurations, setAudioDurations] = useState([]);
  const [preloadedAudios, setPreloadedAudios] = useState(false);

  // Refs
  const audioElementsRef = useRef([]);
  const currentAudioRef = useRef(null);
  const currentIndexRef = useRef(0);
  const audioContextRef = useRef(null);
  const analyserRef = useRef(null);
  const dataArrayRef = useRef(null);
  const timeDataArrayRef = useRef(null);
  const volumeTweenRef = useRef(null);
  const fadeOutTweenRef = useRef(null);
  const fadeInTweenRef = useRef(null);
  const wantsToPlayRef = useRef(false); // Intención de reproducción (sobrevive a cambios de tramo)
  const primedRef = useRef(false);
  const handleEndedRef = useRef(() => {});
  const audioRef = currentAudioRef;

  const killTweens = () => {
    [volumeTweenRef, fadeOutTweenRef, fadeInTweenRef].forEach(ref => {
      if (ref.current) {
        ref.current.kill();
        ref.current = null;
      }
    });
  };

  const setupAudioContext = async (audio) => {
    if (!audio) return;
    const ctx = getAudioContext();
    if (!ctx) return;
    connectToGraph(audio);
    if (ctx.state === 'suspended') {
      try { await ctx.resume(); } catch (e) {}
    }
    audioContextRef.current = ctx;
    analyserRef.current = globalAnalyser;
    const bufferLength = globalAnalyser.frequencyBinCount;
    if (!dataArrayRef.current || dataArrayRef.current.length !== bufferLength) {
      dataArrayRef.current = new Uint8Array(bufferLength);
      timeDataArrayRef.current = new Uint8Array(bufferLength);
    }
    setIsInitialized(true);
  };

  /**
   * iOS solo deja reproducir un <audio> sin gesto si ese mismo elemento ya se
   * reprodujo antes dentro de un gesto. Al primer play() con gesto, "cebamos"
   * el resto de tramos (play muteado + pause) para que los cambios de tramo
   * automáticos (evento ended) no sean rechazados.
   */
  const primeOtherAudios = (except) => {
    if (primedRef.current) return;
    primedRef.current = true;
    audioElementsRef.current.forEach(el => {
      if (!el || el === except) return;
      el.muted = true;
      const p = el.play();
      if (p && p.then) {
        p.then(() => {
          el.pause();
          el.currentTime = 0;
          el.muted = false;
        }).catch(() => {
          el.muted = false;
          primedRef.current = false; // Reintentar en el siguiente gesto
        });
      } else {
        el.muted = false;
      }
    });
  };

  // Cargar todos los audios del track
  useEffect(() => {
    if (validAudioSrcs.length === 0) {
      setPreloadedAudios(true);
      setIsLoaded(true);
      setLoadingProgress(100);
      return;
    }

    let cancelled = false;
    const durations = new Array(validAudioSrcs.length).fill(0);
    const elements = [];

    const loadAudio = (i, src) => new Promise((resolve) => {
      const url = src.startsWith('http') || src.startsWith('data:') || src.startsWith('/') ? src : `/${src}`;
      const audio = new Audio();
      audio.preload = 'auto';
      audio.playsInline = true;
      audio.setAttribute('playsinline', '');
      audio.crossOrigin = 'anonymous';
      audio.src = url;
      audio.addEventListener('ended', () => handleEndedRef.current(i));
      elements[i] = audio;

      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        audio.removeEventListener('loadedmetadata', onMeta);
        audio.removeEventListener('canplay', onMeta);
        audio.removeEventListener('error', finish);
        clearTimeout(timeoutId);
        durations[i] = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0;
        resolve(audio);
      };
      const onMeta = () => {
        if (isFinite(audio.duration) && audio.duration > 0) finish();
      };
      // iOS no precarga audio sin gesto: con loadedmetadata basta, y si ni eso
      // llega, no bloqueamos la carga para siempre.
      const timeoutId = setTimeout(finish, 8000);
      audio.addEventListener('loadedmetadata', onMeta);
      audio.addEventListener('canplay', onMeta);
      audio.addEventListener('error', finish);
      try { audio.load(); } catch (e) { finish(); }
    });

    (async () => {
      let loadedCount = 0;
      await Promise.all(validAudioSrcs.map((src, i) =>
        loadAudio(i, src).then(() => {
          loadedCount++;
          if (cancelled) return;
          if (i === 0) {
            currentAudioRef.current = elements[0];
            setIsLoaded(true);
          }
          setLoadingProgress(Math.round((loadedCount / validAudioSrcs.length) * 100));
        })
      ));
      if (cancelled) return;
      audioElementsRef.current = elements;
      currentAudioRef.current = elements[currentIndexRef.current] || elements[0];
      setAudioDurations([...durations]);
      setLoadingProgress(100);
      setPreloadedAudios(true);
    })();

    // Exponer los elementos aunque aún no hayan terminado de cargar
    audioElementsRef.current = elements;

    return () => {
      cancelled = true;
      killTweens();
      elements.forEach(audio => {
        if (!audio) return;
        try {
          audio.pause();
          disconnectFromGraph(audio);
          audio.removeAttribute('src');
          audio.load();
        } catch (e) {}
      });
      audioElementsRef.current = [];
      currentAudioRef.current = null;
      wantsToPlayRef.current = false;
      primedRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [validAudioSrcs]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  const fadeTo = (audio, volume, ref) => new Promise((resolve) => {
    ref.current = gsap.to(audio, {
      volume,
      duration: FADE_DURATION,
      ease: volume > 0 ? 'power2.out' : 'power2.in',
      onComplete: () => {
        ref.current = null;
        resolve();
      },
    });
  });

  // play(): rechaza la promesa si el navegador no deja reproducir (autoplay bloqueado)
  const play = useCallback(async () => {
    const idx = currentIndexRef.current;
    const audio = audioElementsRef.current[idx] || audioElementsRef.current[0];
    if (!audio) throw new Error('Audio no cargado');

    currentAudioRef.current = audio;
    await setupAudioContext(audio);

    killTweens();
    audio.volume = 0;
    try {
      await audio.play();
    } catch (error) {
      setIsPlaying(false);
      throw error;
    }
    wantsToPlayRef.current = true;
    setIsPlaying(true);
    primeOtherAudios(audio);
    fadeTo(audio, 1, volumeTweenRef);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pause = useCallback(() => {
    wantsToPlayRef.current = false;
    const audio = currentAudioRef.current;
    if (!audio || audio.paused) {
      setIsPlaying(false);
      return Promise.resolve();
    }
    killTweens();
    return fadeTo(audio, 0, fadeOutTweenRef).then(() => {
      audio.pause();
      setIsPlaying(false);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Cambia de tramo (o de tiempo dentro del tramo actual).
   * options.forcePlay: reproducir aunque el audio actual ya no esté sonando
   * (p.ej. al terminar un tramo y pasar al siguiente).
   */
  const seekToAudio = useCallback(async (index, targetTime = 0, options = {}) => {
    const elements = audioElementsRef.current;
    if (index < 0 || index >= elements.length) return;

    const fromIndex = currentIndexRef.current;
    const currentAudio = currentAudioRef.current;
    const shouldPlay = options.forcePlay || wantsToPlayRef.current;

    // Mismo tramo: solo mover el tiempo
    if (index === fromIndex && currentAudio) {
      currentAudio.currentTime = targetTime;
      if (shouldPlay && currentAudio.paused) {
        try {
          await currentAudio.play();
          setIsPlaying(true);
        } catch (e) {
          setIsPlaying(false);
        }
      }
      return;
    }

    const newAudio = elements[index];
    if (!newAudio) return;

    killTweens();

    // Fade out del tramo actual
    if (currentAudio && !currentAudio.paused && !currentAudio.ended) {
      await fadeTo(currentAudio, 0, fadeOutTweenRef);
    }
    if (currentAudio) {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    }

    currentAudioRef.current = newAudio;
    currentIndexRef.current = index;
    setCurrentIndex(index);

    await setupAudioContext(newAudio);
    newAudio.currentTime = targetTime > 0 ? targetTime : 0;

    if (!shouldPlay) {
      newAudio.pause();
      setIsPlaying(false);
      return;
    }

    const tryPlay = async () => {
      newAudio.volume = 0;
      await newAudio.play();
      wantsToPlayRef.current = true;
      setIsPlaying(true);
      fadeTo(newAudio, 1, fadeInTweenRef);
    };

    try {
      await tryPlay();
    } catch (err) {
      // Un reintento corto (p.ej. si el audio aún no tenía datos)
      await new Promise(r => setTimeout(r, 150));
      try {
        await tryPlay();
      } catch (retryErr) {
        setIsPlaying(false);
        throw retryErr;
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fin de un tramo: pasar al siguiente o avisar de que terminó todo
  handleEndedRef.current = (i) => {
    if (i !== currentIndexRef.current) return;
    const total = audioElementsRef.current.length;
    const isLastAudio = i >= total - 1;

    window.dispatchEvent(new CustomEvent('audioSegmentEnded', {
      detail: { currentIndex: i, isLastAudio, nextIndex: isLastAudio ? null : i + 1 },
    }));

    if (isLastAudio) {
      wantsToPlayRef.current = false;
      setIsPlaying(false);
      return;
    }
    seekToAudio(i + 1, 0, { forcePlay: true }).catch(() => {});
  };

  const getTotalDuration = useCallback(
    () => audioDurations.reduce((sum, dur) => sum + (dur || 0), 0),
    [audioDurations]
  );

  const getTotalElapsed = useCallback(() => {
    const audio = currentAudioRef.current;
    if (!audio) return 0;
    let total = 0;
    for (let i = 0; i < currentIndexRef.current; i++) {
      total += audioDurations[i] || 0;
    }
    return total + (audio.currentTime || 0);
  }, [audioDurations]);

  const value = {
    audioRef,
    audios: validAudioSrcs,
    analyserRef,
    dataArrayRef,
    timeDataArrayRef,
    isPlaying,
    isLoaded,
    loadingProgress,
    currentIndex,
    audioDurations,
    preloadedAudios,
    play,
    pause,
    seekToAudio,
    getTotalDuration,
    getTotalElapsed,
    setIsInitialized,
    isInitialized,
  };

  return (
    <AudioContextReact.Provider value={value}>
      {children}
    </AudioContextReact.Provider>
  );
};
