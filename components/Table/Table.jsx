'use client';

// Piezas compartidas de "mesa de juego" para los juegos de Nachitos.

import { useEffect, useMemo, useRef, useState } from 'react';
import CroquetaWire from '@/components/Croquetas26/CroquetaWire';
import Bultito, { Onoma, pickOnoma, NACHO_FLAVORS } from './Bultito';

// --- Asientos -----------------------------------------------------------------
// Rivales repartidos por el arco superior. fx/fy = dirección desde el centro
// (para que sus cartas vuelen desde ahí). lift: 0 centro → 1 extremos.
// Reparto alrededor del mantel (elipse): con pocos rivales solo el arco de
// arriba; con muchos, también bajan por los lados. x/y en % de la "arena".
export function seatLayout(count) {
  const span = count <= 2 ? [215, 325] : count <= 3 ? [200, 340] : count <= 5 ? [185, 355] : [165, 375];
  const [a0, a1] = span.map(d => (d * Math.PI) / 180);
  return Array.from({ length: count }, (_, i) => {
    const a = count === 1 ? (a0 + a1) / 2 : a0 + ((a1 - a0) * i) / (count - 1);
    const fx = Math.cos(a);
    const fy = Math.sin(a);
    // En pantallas estrechas la elipse se cierra un poco para que nadie se salga
    const narrow = typeof window !== 'undefined' && window.innerWidth < 640;
    const rx = narrow ? 38 : 44;
    return { x: 50 + fx * rx, y: 54 + fy * 40, fx, fy, lift: 1 + fy };
  });
}

/** Clase de la arena según cuántos rivales hay (para dejar hueco a la mesa). */
export const arenaClass = (count) => (count <= 3 ? 'arena-top' : count <= 5 ? 'arena-wide' : 'arena-ring');

/**
 * Carta sobre la mesa que se puede coger: al arrastrarla crece para leerla,
 * se inclina con el movimiento y al soltarla vuelve a su sitio. Un toque la amplía.
 */
export function TableCard({ children, onTap, className = '', style }) {
  const [drag, setDrag] = useState(null); // { dx, dy, tilt }
  const ref = useRef(null);
  const d = useRef(null);

  const down = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    d.current = { x: e.clientX, y: e.clientY, lx: e.clientX, lt: performance.now(), moved: false, tilt: 0 };
  };
  const move = (e) => {
    const s = d.current;
    if (!s) return;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (!s.moved && Math.hypot(dx, dy) > 6) s.moved = true;
    if (!s.moved) return;
    const now = performance.now();
    const vx = (e.clientX - s.lx) / Math.max(1, now - s.lt);
    s.tilt = s.tilt * 0.7 + Math.max(-28, Math.min(28, vx * 18)) * 0.3;
    s.lx = e.clientX;
    s.lt = now;
    setDrag({ dx, dy, tilt: s.tilt });
  };
  const up = () => {
    const s = d.current;
    d.current = null;
    if (s && !s.moved) onTap?.();
    setDrag(null);
  };

  return (
    <div
      ref={ref}
      className={`tbl-tcard ${drag ? 'is-dragging' : ''} ${className}`}
      style={style}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      <div
        className="tbl-tcard__inner"
        style={drag ? { transform: `translate(${drag.dx}px, ${drag.dy}px) rotate(${drag.tilt}deg) scale(1.9)` } : undefined}
      >
        {children}
      </div>
    </div>
  );
}

const AVATAR_COLORS = ['#ff4fa3', '#ffb020', '#3dffa8', '#8f7bff', '#00e5ff', '#ff6b4a', '#c7f464', '#f78fb3', '#7bdff2', '#ffd166'];
export const avatarColor = (i) => AVATAR_COLORS[i % AVATAR_COLORS.length];
export const shortName = (name = '') => name.replace(/^Bot\s+/, '');

/**
 * Asiento de un rival.
 * status: { text, tone } — su última acción, siempre visible bajo el nombre.
 * bubble: texto efímero que aparece encima (p.ej. "¡Salto!").
 */
const WALK_MS = 1400;

/**
 * Jugador cartoon (nacho con bracitos). Cuando cambia su sitio en la mesa,
 * camina hasta él (botecitos, bamboleo y piececitos); si acaba de llegar,
 * entra andando desde fuera. Los que quedan más abajo se pintan por encima.
 */
function CharacterSeat({ seat, index, pos, active, status, badge, children, highlight, character, onoma, walkIn }) {
  const target = { x: pos?.x ?? 50, y: pos?.y ?? 50 };
  const [shown, setShown] = useState(() => (walkIn ? { x: target.x < 50 ? -18 : 118, y: target.y } : target));
  const [walk, setWalk] = useState(null); // 'l' | 'r' mientras camina

  useEffect(() => {
    if (Math.abs(shown.x - target.x) < 0.1 && Math.abs(shown.y - target.y) < 0.1) return undefined;
    setWalk(target.x < shown.x ? 'l' : 'r');
    // un fotograma después, para que la transición CSS arranque desde la posición actual
    const r = requestAnimationFrame(() => setShown(target));
    const t = setTimeout(() => setWalk(null), WALK_MS);
    return () => { cancelAnimationFrame(r); clearTimeout(t); };
  }, [target.x, target.y]); // eslint-disable-line react-hooks/exhaustive-deps

  const walkLook = walk ? [walk === 'l' ? -1 : 1, 0.1] : null;

  return (
    <div
      className={`tbl-seat tbl-seat--blt ${active ? 'is-active' : ''} ${highlight ? 'is-highlight' : ''} ${walk ? `is-walking walk-${walk}` : ''}`}
      style={{
        '--seat-color': avatarColor(index),
        left: `${shown.x}%`,
        top: `${shown.y}%`,
        // profundidad: el que está más abajo en pantalla queda por encima
        zIndex: 10 + Math.round(shown.y * 4),
      }}
    >
      <div className="tbl-seat__char">
        <Bultito
          seed={index * 13 + 5}
          color={NACHO_FLAVORS[index % NACHO_FLAVORS.length]}
          look={[-(pos?.fx || 0) * 0.8, Math.max(0.2, -(pos?.fy || 0)) * 0.8]}
          {...character}
          glance={walkLook || character?.glance}
          walking={!!walk}
        />
        {onoma && !walk && <Onoma text={onoma.text} id={onoma.id} tone={onoma.tone} />}
        {seat.kind === 'bot' && <i className="tbl-seat__bot">Bot</i>}
        {badge && <b className="tbl-seat__badge">{badge}</b>}
      </div>
      <div className="tbl-seat__name">{shortName(seat.name)}</div>
      {status && <div className={`tbl-seat__status tone-${status.tone || 'info'}`} key={status.key}>{status.text}</div>}
      {children}
    </div>
  );
}

export function Seat({ seat, index, pos, active, thinking, status, bubble, badge, children, highlight, character, onoma, walkIn }) {
  const initial = shortName(seat.name).trim().charAt(0).toUpperCase() || '?';
  if (character) {
    return (
      <CharacterSeat
        seat={seat} index={index} pos={pos} active={active} status={status} badge={badge}
        highlight={highlight} character={character} onoma={onoma} walkIn={walkIn}
      >
        {children}
      </CharacterSeat>
    );
  }
  return (
    <div
      className={`tbl-seat ${active ? 'is-active' : ''} ${highlight ? 'is-highlight' : ''}`}
      style={{
        '--lift': pos?.lift ?? 0,
        '--seat-color': avatarColor(index),
        ...(pos?.x !== undefined ? { left: `${pos.x}%`, top: `${pos.y}%` } : {}),
      }}
    >
      {children && <div className="tbl-seat__extra">{children}</div>}
      <div className="tbl-seat__avatar">
        <span>{initial}</span>
        {seat.kind === 'bot' && <i className="tbl-seat__bot">Bot</i>}
        {badge && <b className="tbl-seat__badge">{badge}</b>}
        {(bubble || thinking) && (
          <div className={`tbl-bubble ${thinking && !bubble ? 'is-thinking' : ''}`} key={bubble || 'thinking'}>
            {bubble || <><i /><i /><i /></>}
          </div>
        )}
      </div>
      <div className="tbl-seat__name">{shortName(seat.name)}</div>
      {status && <div className={`tbl-seat__status tone-${status.tone || 'info'}`} key={status.key}>{status.text}</div>}
    </div>
  );
}

export function IconButton({ label, onClick, href, children, as: As = 'button', ...rest }) {
  return (
    <As className="tbl-icon" onClick={onClick} href={href} aria-label={label} title={label} {...rest}>
      {children}
    </As>
  );
}

export const Icons = {
  back: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5 8 12l7 7" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  qr: (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4z" fill="none" stroke="currentColor" strokeWidth="2" />
      <path d="M14 14h2v2h-2zM18 14h2v2h-2zM16 16h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z" fill="currentColor" />
    </svg>
  ),
  help: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .8-1 1.5v.4M12 17h.01" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
  ),
  cards: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="6" width="11" height="15" rx="2" fill="none" stroke="currentColor" strokeWidth="2" transform="rotate(-10 8 13)" /><rect x="10" y="4" width="11" height="15" rx="2" fill="currentColor" opacity="0.9" transform="rotate(8 15 11)" /></svg>
  ),
  pass: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  play: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" fill="none" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
  ),
  deal: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5" width="10" height="14" rx="2" fill="currentColor" opacity="0.5" transform="rotate(-14 9 12)" /><rect x="9" y="4" width="10" height="14" rx="2" fill="currentColor" transform="rotate(10 14 11)" /></svg>
  ),
  crown: (
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 8l4.5 4L12 5l4.5 7L21 8l-2 11H5z" fill="currentColor" /></svg>
  ),
};

/** Rótulo de turno. `big` = te toca. */
export function Banner({ big, title, hint }) {
  return (
    <div className={`tbl-banner ${big ? 'is-big' : ''}`} role="status" aria-live="polite" key={title}>
      <span className="tbl-banner__title">{title}</span>
      {hint && <span className="tbl-banner__hint">{hint}</span>}
    </div>
  );
}

/**
 * Anuncios temporales a pantalla completa ("Tu turno", "Mesa limpia"…):
 * entran grandes, se quedan un instante y se van solos. Cola para no pisarse.
 */
export function useAnnouncer() {
  const [current, setCurrent] = useState(null);
  const queue = useRef([]);
  const busy = useRef(false);
  const timer = useRef(0);

  const next = () => {
    const item = queue.current.shift();
    if (!item) { busy.current = false; setCurrent(null); return; }
    busy.current = true;
    setCurrent(item);
    timer.current = setTimeout(next, item.ms || 1500);
  };

  const lastRef = useRef({ sig: '', at: 0 });
  const announce = (title, sub, tone = 'accent', ms) => {
    // Evitar duplicados (p.ej. efectos que se ejecutan dos veces en desarrollo)
    const sig = `${title}|${sub || ''}`;
    const now = Date.now();
    if (lastRef.current.sig === sig && now - lastRef.current.at < 4000) return;
    lastRef.current = { sig, at: now };
    // Tiempo de lectura: mínimo ~3 s, más si hay subtítulo largo
    const read = 2600 + (sub ? Math.min(2000, sub.length * 35) : 0);
    queue.current.push({ key: `${now}-${Math.random()}`, title, sub, tone, ms: Math.max(read, Math.round((ms || 1500) * 2)) });
    if (!busy.current) next();
  };

  useEffect(() => () => clearTimeout(timer.current), []);
  return [current, announce];
}

export function Announcer({ item }) {
  if (!item) return null;
  return (
    <div className={`tbl-announce tone-${item.tone}`} key={item.key} role="status" aria-live="assertive" style={{ '--ms': `${item.ms || 1500}ms` }}>
      <div className="tbl-announce__pop">
        <span className="tbl-announce__burst" aria-hidden="true" />
        <span className="tbl-announce__burst tbl-announce__burst--2" aria-hidden="true" />
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} className="tbl-announce__star" style={{ '--a': `${i * 45 + 20}deg`, '--d': `${i * 30}ms` }} aria-hidden="true">★</i>
        ))}
        <span className="tbl-announce__title" data-text={item.title}>{item.title}</span>
        {item.sub && <span className="tbl-announce__sub">{item.sub}</span>}
      </div>
    </div>
  );
}

/** Crónica: los últimos sucesos de la partida, como fichas que entran por la izquierda. */
export function Feed({ items, seatColor }) {
  return (
    <ol className="tbl-feed" aria-label="Lo último que ha pasado">
      {items.map((e) => (
        <li key={e.t} className={`kind-${e.kind || 'info'}`} style={{ '--c': e.seat !== undefined ? seatColor(e.seat) : '#fff' }}>
          {e.text}
        </li>
      ))}
    </ol>
  );
}

/** Confeti en CSS (sin librerías). */
export function Confetti({ pieces = 70 }) {
  const items = useMemo(() => Array.from({ length: pieces }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.6,
    dur: 1.8 + Math.random() * 1.6,
    rot: Math.random() * 720 - 360,
    color: AVATAR_COLORS[i % AVATAR_COLORS.length],
    w: 6 + Math.random() * 8,
  })), [pieces]);
  return (
    <div className="tbl-confetti" aria-hidden="true">
      {items.map((p, i) => (
        <i
          key={i}
          style={{
            left: `${p.left}%`, width: p.w, height: p.w * 0.45, background: p.color,
            animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, '--rot': `${p.rot}deg`,
          }}
        />
      ))}
    </div>
  );
}

/** Carta ampliada a pantalla completa. */
export function ZoomCard({ children, onClose }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="tbl-zoom" onClick={onClose} role="dialog" aria-label="Carta ampliada">
      <div className="tbl-zoom__card">{children}</div>
      <span className="tbl-zoom__hint">Toca para cerrar</span>
    </div>
  );
}

/** Mano completa en cuadrícula grande, para leer todas las cartas con calma. */
export function HandInspector({ hand, render, onClose, selected = [], onToggle, title = 'Tu mano' }) {
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="tbl-inspector" role="dialog" aria-label={title}>
      <div className="tbl-inspector__head">
        <span>{title} · {hand.length} cartas</span>
        <button type="button" className="gbtn gbtn--ghost gbtn--sm" onClick={onClose}>Volver a la mesa</button>
      </div>
      <div className="tbl-inspector__grid">
        {hand.map((id, i) => (
          <button
            key={id}
            type="button"
            className={`tbl-inspector__card ${selected.includes(id) ? 'is-selected' : ''}`}
            style={{ '--i': i }}
            onClick={() => onToggle?.(id)}
          >
            {render(id)}
          </button>
        ))}
      </div>
      {onToggle && <p className="tbl-inspector__hint">Toca para seleccionar · luego «Volver a la mesa» y juega</p>}
    </div>
  );
}

/**
 * Pantalla de carga reutilizable: la croqueta 3D girando (se puede arrastrar)
 * con cartas barajándose alrededor.
 */
export function GameLoader({ label = 'Barajando…', accent = '#ff4fa3', seed = 11, theme = 'culo' }) {
  return (
    <div className={`gload gload--${theme}`} style={{ '--accent': accent }} role="status" aria-live="polite">
      <div className="gload__stage">
        <div className="gload__cards" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => <span key={i} className="gload__card" style={{ '--i': i }} />)}
        </div>
        <div className="gload__croqueta">
          <CroquetaWire seed={seed} accent={accent} hud={false} />
        </div>
      </div>
      <p className="gload__label">{label}</p>
    </div>
  );
}

/** Altura disponible real (visualViewport en móviles). */
export function useViewportHeight() {
  const [h, setH] = useState(800);
  useEffect(() => {
    const vv = window.visualViewport;
    const update = () => setH(vv ? vv.height : window.innerHeight);
    update();
    (vv || window).addEventListener('resize', update);
    return () => (vv || window).removeEventListener('resize', update);
  }, []);
  return h;
}

/** Últimos eventos con asiento, por asiento (para el estado de cada rival). */
export function useSeatStatus(log, fromT = 0) {
  return useMemo(() => {
    const map = {};
    (log || []).forEach((e) => {
      if (e.seat === undefined || e.t < fromT) return;
      map[e.seat] = e;
    });
    return map;
  }, [log, fromT]);
}

/**
 * Reacciones de los Bultitos: cada evento nuevo de un asiento dispara un gesto,
 * una animación y una onomatopeya que dura un momento.
 * Devuelve { [asiento]: { kind, t, onoma: { text, id, tone } | null } }
 */
const ONOMA_TONES = { play: 'yellow', salto: 'pink', pass: 'cyan', skipped: 'pink', out: 'green', submit: 'yellow', win: 'green', give: 'cyan' };
export function useSeatReactions(log, ms = 1700) {
  const [reactions, setReactions] = useState({});
  const seen = useRef(0);
  const timers = useRef({});

  useEffect(() => {
    const fresh = (log || []).filter(e => e.seat !== undefined && e.t > seen.current);
    if (!fresh.length) return;
    // La primera carga no dispara onomatopeyas (solo lo que pase a partir de ahora)
    const first = seen.current === 0;
    seen.current = Math.max(...fresh.map(e => e.t), seen.current);
    setReactions(prev => {
      const next = { ...prev };
      fresh.forEach((e) => {
        const text = first ? null : pickOnoma(e.kind, e.t / 1000);
        next[e.seat] = { kind: e.kind, t: e.t, onoma: text ? { text, id: e.t, tone: ONOMA_TONES[e.kind] || 'yellow' } : null };
        clearTimeout(timers.current[e.seat]);
        if (text) {
          timers.current[e.seat] = setTimeout(() => {
            setReactions(p => (p[e.seat]?.t === e.t ? { ...p, [e.seat]: { ...p[e.seat], onoma: null } } : p));
          }, ms);
        }
      });
      return next;
    });
  }, [log, ms]);

  useEffect(() => () => Object.values(timers.current).forEach(clearTimeout), []);
  return reactions;
}

/**
 * Cómo reaccionan los demás cuando alguien hace algo: le miran de reojo y
 * ponen cara (escépticos si juega fuerte, ojos en blanco si pasa…).
 * posOf(seat) → { x, y } en % (tú estás abajo, fuera de la arena).
 */
const OBSERVER_MOOD = { play: 'skeptic', salto: 'shock', pass: 'eyeroll', skipped: 'raspberry', out: 'annoyed', submit: 'unimpressed', win: 'annoyed', give: 'skeptic' };
export function observerReaction(reactions, idx, posOf) {
  let actor = null;
  for (const [seat, r] of Object.entries(reactions || {})) {
    if (!r?.onoma || Number(seat) === idx) continue;
    if (!actor || r.t > actor.t) actor = { ...r, seat: Number(seat) };
  }
  if (!actor) return null;
  const me = posOf(idx);
  const them = posOf(actor.seat);
  if (!me || !them) return null;
  const dx = them.x - me.x;
  const dy = them.y - me.y;
  const len = Math.hypot(dx, dy) || 1;
  return { glance: [dx / len, Math.max(-0.6, dy / len)], mood: OBSERVER_MOOD[actor.kind] || 'skeptic' };
}

/** Recuerda el último valor no nulo un rato (para animar salidas). */
export function useLinger(value, ms = 600) {
  const [shown, setShown] = useState(value);
  const timer = useRef(0);
  useEffect(() => {
    clearTimeout(timer.current);
    if (value) setShown(value);
    else timer.current = setTimeout(() => setShown(value), ms);
    return () => clearTimeout(timer.current);
  }, [value, ms]);
  return shown;
}
