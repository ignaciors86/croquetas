'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import { gsap } from 'gsap';
import './Croquetas25.scss';
import { AudioProvider, useAudio, unlockAudio } from './context/AudioContext';
import { useTracks } from './hooks/useTracks';
import Intro from './components/Intro/Intro';
import Background from './components/Background/Background';
import AudioAnalyzer from './components/AudioAnalyzer/AudioAnalyzer';
import Seek from './components/Seek/Seek';
import Prompt from './components/Prompt/Prompt';
import BackButton from './components/BackButton/BackButton';
import KITTLoader from './components/KITTLoader/KITTLoader';
import FullscreenButton from './components/FullscreenButton/FullscreenButton';
import { useGallery } from './components/Gallery/Gallery';

const normalizeId = (id) => (id || '').toLowerCase().replace(/\s+/g, '-');

// Las Croquetas 25 viven ahora en /croquetas-25 (la home es Croquetas 26)
export const CROQUETAS25_BASE = '/croquetas-25';

const getTrackIdFromUrl = () => {
  if (typeof window === 'undefined') return null;
  const pathname = window.location.pathname.slice(CROQUETAS25_BASE.length) || '/';
  const match = pathname.match(/^\/(?:nachitos-de-nochevieja\/)?([^\/]+)\/?$/);
  return match && match[1] && match[1] !== 'nachitos-de-nochevieja' ? decodeURIComponent(match[1]) : null;
};

const Croquetas25 = ({ menuOverlay = null }) => {
  const { tracks, isLoading: tracksLoading } = useTracks();
  const [selectedTrack, setSelectedTrack] = useState(null);
  const [isPlaying, setIsPlaying] = useState(false);

  const urlTrackId = getTrackIdFromUrl();
  const mainTrack = tracks.find(t => {
    if (urlTrackId) {
      return normalizeId(t.id) === normalizeId(urlTrackId) || normalizeId(t.name) === normalizeId(urlTrackId);
    }
    const normalizedName = normalizeId(t.name);
    return normalizedName === 'nachitos-de-nochevieja' || normalizedName.includes('nachitos');
  }) || tracks[0] || null;

  // Determinar el ID de la croqueta activa
  const activeTrackId = mainTrack ? normalizeId(mainTrack.id || mainTrack.name) : (urlTrackId || 'nachitos-de-nochevieja');

  // Cuando se hace clic en cualquier croqueta: establecer selectedTrack y empezar
  const handleCroquetaClick = (track) => {
    // Desbloquear Web Audio dentro del gesto del usuario (imprescindible en iOS)
    unlockAudio();
    setSelectedTrack(track);
    window.history.replaceState({}, '', `${CROQUETAS25_BASE}/${normalizeId(track.id || track.name)}`);
  };

  // Cuando se hace clic en una croqueta normal: establecer selectedTrack y empezar
  const handleTrackSelect = (track) => {
    handleCroquetaClick(track);
  };

  // Cuando se hace clic en la croqueta activa: establecer selectedTrack y empezar
  const handleStartPlayback = (e) => {
    e?.stopPropagation?.();
    e?.preventDefault?.();
    if (mainTrack) {
      handleCroquetaClick(mainTrack);
    }
  };

  const handleExit = () => {
    // Ocultar menú primero (si está visible)
    const introContainer = document.getElementById('intro-container');
    if (introContainer) {
      gsap.to(introContainer, {
          opacity: 0,
        duration: 0.3,
          ease: 'power2.in',
          onComplete: () => {
            setSelectedTrack(null);
          setIsPlaying(false);
          window.history.replaceState({}, '', CROQUETAS25_BASE);
          // Mostrar menú con fade in
            requestAnimationFrame(() => {
            if (introContainer) {
              gsap.fromTo(introContainer, 
                  { opacity: 0 },
                { opacity: 1, duration: 0.6, ease: 'power2.out', delay: 0.1 }
                );
              }
            });
          }
        });
      } else {
        setSelectedTrack(null);
      setIsPlaying(false);
      window.history.replaceState({}, '', CROQUETAS25_BASE);
    }
  };
  
  return (
    <div className="croquetas25">
      {/* Diagonales siempre de fondo (solo cuando NO hay track seleccionado) */}
      {!selectedTrack && (
        <Background 
          selectedTrack={null}
          analyserRef={null}
          dataArrayRef={null}
          currentAudioIndex={null}
          isInitialized={false}
          showOnlyDiagonales={true}
        />
      )}

      {/* ESTADO 1: Cargando tracks */}
      {tracksLoading && (
        <div className="croquetas25__loading-layer">
          <div className="croquetas25__loading-content">
            <KITTLoader fast={false} progress={0} />
          </div>
        </div>
      )}

      {/* ESTADO 2: Mostrar croquetas */}
      {!selectedTrack && !tracksLoading && (
        <div className="croquetas25__intro-container" id="intro-container">
        <Intro 
          tracks={tracks} 
          onTrackSelect={handleTrackSelect}
          onStartPlayback={handleStartPlayback}
          selectedTrackId={activeTrackId}
          isDirectUri={!!urlTrackId}
          isVisible={true}
          keepBlurVisible={false}
        />
        </div>
      )}

      {/* Contenido extra del contenedor (p.ej. volver a Croquetas 26) */}
      {!selectedTrack && !tracksLoading && menuOverlay}

      {/* ESTADO 3: Reproduciendo colección */}
      {selectedTrack && (
        <AudioProvider track={selectedTrack}>
          <CroquetasContent 
            track={selectedTrack}
            isPlaying={isPlaying}
            setIsPlaying={setIsPlaying}
            onExit={handleExit}
          />
        </AudioProvider>
      )}
    </div>
  );
};

const CroquetasContent = ({ track, isPlaying, setIsPlaying, onExit }) => {
  const {
    audios, play, pause: pauseAudio, isPlaying: audioIsPlaying, isLoaded, loadingProgress,
    audioRef, analyserRef, dataArrayRef, timeDataArrayRef, currentIndex, seekToAudio,
    getTotalElapsed, getTotalDuration, audioDurations,
  } = useAudio();

  // El estado real de reproducción vive en el AudioProvider; el padre solo lo refleja
  React.useEffect(() => {
    setIsPlaying(audioIsPlaying);
  }, [audioIsPlaying, setIsPlaying]);

  // Manejar resize para recalcular todo
  React.useEffect(() => {
    const handleResize = () => {
      window.dispatchEvent(new Event('croquetas-resize'));
    };
    window.addEventListener('resize', handleResize);
    window.addEventListener('orientationchange', handleResize);
    return () => {
      window.removeEventListener('resize', handleResize);
      window.removeEventListener('orientationchange', handleResize);
    };
  }, []);

  // Una única instancia de la galería, compartida con Background
  const gallery = useGallery(track, null, null, currentIndex, true);
  const { isLoading: imagesLoading, preloadProgress: imagesProgress, seekToImagePosition } = gallery;

  const [autoPlayAttempted, setAutoPlayAttempted] = useState(false);
  const [needsTap, setNeedsTap] = useState(false); // Autoplay bloqueado: pedir un toque
  const [seekLoading, setSeekLoading] = useState(false);
  const [elementsVisible, setElementsVisible] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [currentSegmentTime, setCurrentSegmentTime] = useState(0);
  const [currentSegmentDuration, setCurrentSegmentDuration] = useState(0);
  const [activeSegment, setActiveSegment] = useState(null);
  const [guion, setGuion] = useState(null);
  const onTriggerCallbackRef = React.useRef(null);
  const onVoiceCallbackRef = React.useRef(null);
  const playbackElementsRef = React.useRef(null);
  const backgroundContainerRef = React.useRef(null);
  const exitingRef = React.useRef(false);

  const combinedProgress = Math.round((imagesProgress + loadingProgress) / 2);
  const audioReady = isLoaded;
  // Basta con que estén las primeras imágenes; el resto se carga en segundo plano
  const imagesReady = !imagesLoading;
  const everythingReady = audioReady && imagesReady;
  const showLoading = (!elementsVisible && !needsTap) || seekLoading;

  // Animación de entrada de los elementos de reproducción
  const revealPlayback = React.useCallback(() => {
    setNeedsTap(false);
    setElementsVisible(true);
    requestAnimationFrame(() => {
      const enterTimeline = gsap.timeline();
      const borderSquaresCanvas = document.querySelector('.border-squares-synthesizer');
      if (borderSquaresCanvas) {
        gsap.set(borderSquaresCanvas, { opacity: 0 });
        enterTimeline.to(borderSquaresCanvas, { opacity: 1, duration: 0.6, ease: 'power2.out' }, 0);
      }
      const diagonalCanvas = document.querySelector('.diagonal-synthesizer');
      if (diagonalCanvas) {
        gsap.set(diagonalCanvas, { opacity: 0 });
        enterTimeline.to(diagonalCanvas, { opacity: 1, duration: 0.6, ease: 'power2.out' }, 0.1);
      }
      if (playbackElementsRef.current) {
        gsap.set(playbackElementsRef.current, { opacity: 0 });
        enterTimeline.to(playbackElementsRef.current, { opacity: 1, duration: 0.5, ease: 'power2.out' }, 0.2);
      }
    });
  }, []);

  // Autoplay cuando todo está listo. Si el navegador lo bloquea (iOS/Safari,
  // porque el gesto del clic en la croqueta ya "caducó" durante la carga),
  // mostramos un botón para que el usuario dé un toque y arrancamos ahí.
  React.useEffect(() => {
    if (!everythingReady || autoPlayAttempted) return;
    setAutoPlayAttempted(true);
    play()
      .then(revealPlayback)
      .catch(() => setNeedsTap(true));
  }, [everythingReady, autoPlayAttempted, play, revealPlayback]);

  const handleTapToStart = (e) => {
    e.stopPropagation();
    unlockAudio();
    play()
      .then(revealPlayback)
      .catch(() => setNeedsTap(true));
  };

  // Determinar el segmento activo basado en currentIndex
  React.useEffect(() => {
    if (!track?.segments || track.segments.length === 0) {
      setActiveSegment(null);
      return;
    }
    
    const segment = track.segments.find(s => s.audioIndex === currentIndex);
    if (segment) {
      setActiveSegment(segment);
      
      // Actualizar duración del segmento
      if (audioDurations && audioDurations.length > currentIndex) {
        const segmentDuration = audioDurations[currentIndex] || 0;
        if (segmentDuration > 0) {
          setCurrentSegmentDuration(segmentDuration);
            }
          }
        } else {
      setActiveSegment(null);
    }
  }, [track, currentIndex, audioDurations]);

  // Cargar guion del segmento activo
  React.useEffect(() => {
    if (!activeSegment) {
      // Si no hay segmento activo, intentar usar el guion del track
      if (track?.guion) {
        const loadGuion = async () => {
          try {
            const response = await fetch(track.guion);
            if (!response.ok) throw new Error(`Failed to load guion: ${response.status}`);
            const text = await response.text();
            const exportMatch = text.match(/export\s+default\s+({[\s\S]*?});?\s*$/m);
            if (exportMatch) {
              const objStr = exportMatch[1];
              const guionData = new Function('return ' + objStr)();
              setGuion(guionData);
      } else {
              setGuion(null);
            }
      } catch (error) {
            setGuion(null);
          }
        };
        loadGuion();
        } else {
        setGuion(null);
      }
      return;
    }

    // Cargar guion del segmento activo
    if (!activeSegment.guion) {
      setGuion(null);
      return;
    }
    
    const loadGuion = async () => {
      try {
        const response = await fetch(activeSegment.guion);
        if (!response.ok) {
          throw new Error(`Failed to load guion: ${response.status}`);
        }
        const text = await response.text();
        
        const exportMatch = text.match(/export\s+default\s+({[\s\S]*?});?\s*$/m);
        if (exportMatch) {
          const objStr = exportMatch[1];
          try {
            const guionData = new Function('return ' + objStr)();
            setGuion(guionData);
          } catch (parseError) {
            setGuion(null);
          }
      } else {
          setGuion(null);
        }
      } catch (error) {
        setGuion(null);
      }
    };

    loadGuion();
  }, [activeSegment, track]);

  // Actualizar duration cuando el audio esté cargado
  const getTotalDurationRef = React.useRef(getTotalDuration);
  React.useEffect(() => {
    getTotalDurationRef.current = getTotalDuration;
  }, [getTotalDuration]);

  React.useEffect(() => {
    if (isLoaded && audioDurations && audioDurations.length > 0) {
      const totalDuration = getTotalDurationRef.current();
      if (totalDuration > 0 && totalDuration !== duration) {
        setDuration(totalDuration);
      }
    }
  }, [isLoaded, audioDurations.length, duration]);

  // Actualizar currentTime y tiempo del tramo actual continuamente
  const getTotalElapsedRef = React.useRef(getTotalElapsed);
  React.useEffect(() => {
    getTotalElapsedRef.current = getTotalElapsed;
  }, [getTotalElapsed]);

  // Actualizar currentTime y tiempo del tramo actual
  // IMPORTANTE: Actualizar siempre, incluso cuando no está reproduciendo, para que el seek funcione
  React.useEffect(() => {
    const updateTime = () => {
      const elapsed = getTotalElapsedRef.current();
      if (elapsed >= 0) {
        setCurrentTime(prev => {
          // Solo actualizar si cambió significativamente (más de 50ms) para evitar renders innecesarios
          if (Math.abs(elapsed - prev) > 0.05) {
            return elapsed;
          }
          return prev;
        });
        
        // Calcular tiempo relativo al tramo actual
        if (audioDurations && audioDurations.length > 0 && currentIndex >= 0) {
          const previousTime = audioDurations
            .slice(0, currentIndex)
            .reduce((sum, dur) => sum + dur, 0);
          const segmentTime = Math.max(0, elapsed - previousTime);
          const segmentDuration = audioDurations[currentIndex] || 0;
          
          setCurrentSegmentTime(segmentTime);
          if (segmentDuration > 0 && segmentDuration !== currentSegmentDuration) {
            setCurrentSegmentDuration(segmentDuration);
          }
        }
      } else if (!isPlaying) {
        // Si no está reproduciendo y no hay tiempo, resetear
        setCurrentTime(0);
        setCurrentSegmentTime(0);
      }
    };

    // Actualizar inmediatamente
    updateTime();

    // Si está reproduciendo, actualizar cada 100ms para suavidad
    // Si no está reproduciendo, no necesitamos actualizar continuamente
    if (isPlaying) {
      const interval = setInterval(updateTime, 100);
      return () => clearInterval(interval);
    }
  }, [isPlaying, currentIndex, audioDurations, currentSegmentDuration]);
  
  // Pausa/play con toque y "mantener pulsado" (modo story).
  // Pointer events: un solo flujo para ratón y táctil (con mouse+touch en
  // móvil se disparaban los dos y se pausaba/reanudaba por duplicado).
  const HOLD_MS = 200;
  const holdTimeoutRef = React.useRef(null);
  const isHoldingRef = React.useRef(false);
  const holdPausedRef = React.useRef(false);
  const wasPlayingOnDownRef = React.useRef(false);
  const pointerActiveRef = React.useRef(false);

  const isInteractiveTarget = (target) => !!target?.closest?.(
    'button, a, input, [role="button"], .croquetas25__seek, .croquetas25__back-button, .seek, .seek__progressContainer, .seek__progressBar, .croquetas25__tap-to-start'
  );

  const clearHold = () => {
    if (holdTimeoutRef.current) {
      clearTimeout(holdTimeoutRef.current);
      holdTimeoutRef.current = null;
    }
  };

  const handlePointerDown = React.useCallback((e) => {
    if (!elementsVisible || isInteractiveTarget(e.target)) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    pointerActiveRef.current = true;
    isHoldingRef.current = false;
    holdPausedRef.current = false;
    wasPlayingOnDownRef.current = audioIsPlaying;
    clearHold();
    holdTimeoutRef.current = setTimeout(() => {
      // Sigue pulsado: modo "mantener" -> pausar mientras se mantiene
      isHoldingRef.current = true;
      if (wasPlayingOnDownRef.current) {
        holdPausedRef.current = true;
        pauseAudio();
      }
    }, HOLD_MS);
  }, [elementsVisible, audioIsPlaying, pauseAudio]);

  const handlePointerUp = React.useCallback(() => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    clearHold();

    if (isHoldingRef.current) {
      // Fin del "mantener pulsado": reanudar si lo pausamos nosotros
      isHoldingRef.current = false;
      if (holdPausedRef.current) {
        holdPausedRef.current = false;
        play().catch(() => {});
      }
      return;
    }

    // Toque corto: alternar play/pausa
    if (wasPlayingOnDownRef.current) {
      pauseAudio();
    } else {
      play().catch(() => {});
    }
  }, [play, pauseAudio]);

  const handlePointerCancel = React.useCallback(() => {
    if (!pointerActiveRef.current) return;
    pointerActiveRef.current = false;
    clearHold();
    if (isHoldingRef.current && holdPausedRef.current) {
      play().catch(() => {});
    }
    isHoldingRef.current = false;
    holdPausedRef.current = false;
  }, [play]);

  React.useEffect(() => clearHold, []);

  // Función para salir con animaciones suaves
  const handleExitWithAnimation = React.useCallback(async () => {
    // 1. Fade del volumen a 0
    await pauseAudio();
    
    // 2. Ocultar elementos suavemente (Prompt, Imágenes, cuadrados/círculos con borde)
    const exitTimeline = gsap.timeline();
    
    // Ocultar Prompt
    const promptElement = document.querySelector('.prompt');
    if (promptElement) {
      exitTimeline.to(promptElement, {
        opacity: 0,
        duration: 0.5,
        ease: 'power2.in'
      }, 0); // Empezar al mismo tiempo
    }
    
    // Ocultar imágenes (cuadrados con imagen)
    const imageSquares = document.querySelectorAll('.background__square');
    if (imageSquares.length > 0) {
      exitTimeline.to(imageSquares, {
        opacity: 0,
        scale: '+=0.3', // Continuar creciendo mientras desaparecen
        duration: 0.6,
        ease: 'power2.in',
        stagger: 0.05
      }, 0.1); // Empezar ligeramente después
    }
    
    // Ocultar canvas de cuadrados/círculos con borde (sintetizador)
    const borderSquaresCanvas = document.querySelector('.border-squares-synthesizer');
    if (borderSquaresCanvas) {
      exitTimeline.to(borderSquaresCanvas, {
        opacity: 0,
        duration: 0.5,
        ease: 'power2.in'
      }, 0.2);
    }
    
    // Ocultar canvas de diagonales dinámicas
    const diagonalCanvas = document.querySelector('.diagonal-synthesizer');
    if (diagonalCanvas) {
      exitTimeline.to(diagonalCanvas, {
            opacity: 0,
        duration: 0.5,
        ease: 'power2.in'
      }, 0.2);
    }
    
    // Ocultar elementos de reproducción (Seek, AudioAnalyzer, BackButton, FullscreenButton)
    if (playbackElementsRef.current) {
      exitTimeline.to(playbackElementsRef.current, {
            opacity: 0,
        duration: 0.4,
        ease: 'power2.in'
      }, 0.3);
    }
    
    // Esperar a que termine la animación
    await exitTimeline;
    
    // 3. Llamar a onExit (esto mostrará el menú)
    onExit();
  }, [pauseAudio, onExit]);
  

  // Fin de la colección: lo marca el final del ÚLTIMO audio (las imágenes
  // simplemente van en bucle; antes era al revés y cortaba la canción o se
  // quedaba en silencio sin volver al menú).
  React.useEffect(() => {
    const handleSegmentEnded = (event) => {
      if (!event.detail?.isLastAudio || exitingRef.current) return;
      exitingRef.current = true;
      handleExitWithAnimation();
    };
    window.addEventListener('audioSegmentEnded', handleSegmentEnded);
    return () => window.removeEventListener('audioSegmentEnded', handleSegmentEnded);
  }, [handleExitWithAnimation]);

  // Generar className basado en el nombre de la colección
  const collectionClassName = track ? normalizeId(track.name || track.id || '') : '';

  return (
    <div
      className={collectionClassName ? `croquetas25-collection-${collectionClassName}` : ''}
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
      onContextMenu={(e) => e.preventDefault()}
      style={{ width: '100%', height: '100%', position: 'relative', touchAction: 'manipulation', WebkitUserSelect: 'none', userSelect: 'none', WebkitTouchCallout: 'none' }}
    >
      <div ref={backgroundContainerRef}>
        <Background
          selectedTrack={track}
          gallery={gallery}
          analyserRef={analyserRef}
          dataArrayRef={dataArrayRef}
          currentAudioIndex={currentIndex}
          isInitialized={!!analyserRef?.current}
          showOnlyDiagonales={false}
          onTriggerCallbackRef={onTriggerCallbackRef}
          onVoiceCallbackRef={onVoiceCallbackRef}
          pause={pauseAudio}
          isPlaying={isPlaying}
        />
      </div>

      {showLoading && (
        <div className="croquetas25__loading-layer">
          <div className="croquetas25__loading-content">
            <KITTLoader fast={combinedProgress >= 95} progress={combinedProgress} />
          </div>
        </div>
      )}

      {needsTap && !elementsVisible && (
        <div className="croquetas25__loading-layer">
          <button
            type="button"
            className="croquetas25__tap-to-start"
            onClick={handleTapToStart}
          >
            Toca para empezar
          </button>
        </div>
      )}

      {elementsVisible && (
        <div className="croquetas25__playback-elements" ref={playbackElementsRef}>
          <AudioAnalyzer
            audioRef={audioRef}
            analyserRef={analyserRef}
            dataArrayRef={dataArrayRef}
            timeDataArrayRef={timeDataArrayRef}
            currentAudioIndex={currentIndex}
            onBeat={(intensity, shouldBeSolid) => {
              if (onTriggerCallbackRef.current) {
                onTriggerCallbackRef.current('beat', { intensity, shouldBeSolid });
              }
            }}
            onVoice={(intensity, voiceEnergy) => {
              if (onVoiceCallbackRef.current) {
                onVoiceCallbackRef.current(intensity, voiceEnergy);
              }
            }}
          />

          <Seek
            selectedTrack={track}
            audioRef={audioRef}
            currentAudioIndex={currentIndex}
            audioSrcs={audios}
            seekToImagePosition={seekToImagePosition}
            setCurrentAudioIndex={(index, time = 0) => seekToAudio(index, time).catch(() => {})}
            onSeekLoading={setSeekLoading}
          />

          {guion && (
            <Prompt
              textos={guion.textos || []}
              currentTime={currentSegmentTime}
              duration={currentSegmentDuration}
              analyser={analyserRef?.current}
            />
          )}

          <BackButton onBack={handleExitWithAnimation} audioRef={audioRef} />
          <FullscreenButton />
        </div>
      )}
    </div>
  );
};

export default Croquetas25;
