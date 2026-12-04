'use client';

// Indicaciones al estilo de las misiones de GTA: un recuadro en el lateral con
// un pitido corto, en el momento justo y con un plano de cámara que enseña lo
// que explica. Cada una se ve una sola vez (se recuerda en este navegador).

import { useCallback, useEffect, useRef, useState } from 'react';

export const TIPS = {
  'home-drag': { text: 'Arrastra un **nacho**: hacia arriba lo sacas, hacia abajo lo **hundes** en la salsa y coge más.', shot: 'bowl-dip' },
  'home-games': { text: 'Los Doritos con el **nombre grabado** son juegos. Tócalo y saldrá del bol para jugar contigo.', shot: 'game-nachos' },
  'home-bowl': { text: 'Coge el **bol** o el **plato** por el borde para moverlos. Si chocan, se empujan.', shot: 'bowl-rim' },
  'home-croquetas': { text: 'Las **croquetas** llevan al archivo de 2025. También se pueden **mojar** en las salsas.', shot: 'plate' },
  'home-camera': { text: 'Arrastra la **mesa** para girar la cámara. **Rueda** o pellizco para acercarte.', shot: null },
  'game-join': { text: 'Escribe tu **nombre**: tu Dorito se sentará frente al corro. La mesa es **para todos**: quien entre, juega.', shot: 'seats' },
  'game-deal': { text: 'Pulsa **Repartir**. Se apunta todo el que esté en la mesa; los huecos los ocupan **bots**.', shot: 'seats' },
  'culo-rules': { text: '**El Culo**: echa cartas **iguales** que superen a las de la mesa. El primero en vaciarse es **Presidente**.', shot: 'pile' },
  'culo-turn': { text: 'Te toca: **toca** cartas iguales de tu mano y pulsa **Echar**, o arrástralas a la mesa. Si no puedes, **Paso**.', shot: 'hand' },
  'culo-exchange': { text: '**Intercambio**: dale tus cartas **peores** al que quedó por encima. Elígelas y pulsa **Dar**.', shot: 'seats' },
  'cah-rules': { text: '**Cartas contra la Humanidad**: completa la **carta negra** con tus blancas. El **Zar** elige la mejor.', shot: 'pile' },
  'cah-submit': { text: 'Elige tu respuesta en la mano y pulsa **Jugar**. Cuanto más bestia, mejor.', shot: 'hand' },
  'cah-czar': { text: 'Eres el **Zar**: toca las cartas de la mesa para leerlas y elige la **ganadora**.', shot: 'czar' },
  poke: { text: 'Arrastra **tu Dorito** para moverlo por la mesa. Toca el de otro para hacerle **cosquillas**.', shot: 'seats' },
};

const SEEN_KEY = 'mesa:tips';
const loadSeen = () => { try { return new Set(JSON.parse(localStorage.getItem(SEEN_KEY) || '[]')); } catch { return new Set(); } };
const saveSeen = (s) => { try { localStorage.setItem(SEEN_KEY, JSON.stringify([...s])); } catch {} };

// Pitido corto de dos notas (WebAudio, sin archivos)
let audio = null;
export const unlockAudio = () => {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
  } catch {}
};
export const blip = (tone = 'tip') => {
  try {
    if (!audio) audio = new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state !== 'running') return;
    const t = audio.currentTime;
    const notes = tone === 'turn' ? [660, 990] : tone === 'win' ? [784, 988, 1318] : [880, 1320];
    notes.forEach((f, i) => {
      const o = audio.createOscillator();
      const g = audio.createGain();
      o.type = 'sine';
      o.frequency.value = f;
      g.gain.setValueAtTime(0, t + i * 0.075);
      g.gain.linearRampToValueAtTime(0.07, t + i * 0.075 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.075 + 0.11);
      o.connect(g).connect(audio.destination);
      o.start(t + i * 0.075);
      o.stop(t + i * 0.075 + 0.13);
    });
  } catch {}
};

export function useTips(bridge) {
  const [current, setCurrent] = useState(null);
  const queue = useRef([]);
  const seen = useRef(null);
  const timer = useRef(0);
  const busy = useRef(false);

  const next = useCallback(() => {
    const item = queue.current.shift();
    if (!item) {
      busy.current = false;
      setCurrent(null);
      if (bridge.current) bridge.current.shot = null;
      return;
    }
    busy.current = true;
    setCurrent(item);
    if (bridge.current) bridge.current.shot = item.shot || null;
    blip();
    const ms = Math.max(4800, 2400 + item.text.length * 45);
    timer.current = setTimeout(next, ms);
  }, [bridge]);

  const show = useCallback((id, { force = false, text } = {}) => {
    if (!seen.current) seen.current = loadSeen();
    if (!force && seen.current.has(id)) return;
    if (queue.current.some(q => q.id === id) || current?.id === id) return;
    seen.current.add(id);
    saveSeen(seen.current);
    const tip = TIPS[id];
    if (!tip) return;
    queue.current.push({ id, key: `${id}-${Date.now()}`, text: text || tip.text, shot: tip.shot });
    if (!busy.current) next();
  }, [current, next]);

  const skip = useCallback(() => { clearTimeout(timer.current); next(); }, [next]);

  useEffect(() => () => clearTimeout(timer.current), []);
  return { current, show, skip };
}

const rich = (text) => text.split(/(\*\*[^*]+\*\*)/).map((p, i) => (p.startsWith('**') ? <b key={i}>{p.slice(2, -2)}</b> : <span key={i}>{p}</span>));

export function TipBox({ tip, onSkip }) {
  if (!tip) return null;
  return (
    <div className="mesa-tip" key={tip.key} role="status" aria-live="polite" onClick={onSkip}>
      <p>{rich(tip.text)}</p>
    </div>
  );
}
