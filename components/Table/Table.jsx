'use client';

// Piezas compartidas de "mesa de juego" para los juegos de Croquetas 26.

import { useEffect, useMemo, useRef, useState } from 'react';
import CroquetaWire from '@/components/Croquetas26/CroquetaWire';

// --- Asientos -----------------------------------------------------------------
// Rivales repartidos por el arco superior. fx/fy = dirección desde el centro
// (para que sus cartas vuelen desde ahí). lift: 0 centro → 1 extremos.
export function seatLayout(count) {
  return Array.from({ length: count }, (_, i) => {
    const a = Math.PI + ((i + 1) * Math.PI) / (count + 1);
    return { fx: Math.cos(a), fy: Math.sin(a), lift: 1 + Math.sin(a) };
  });
}

const AVATAR_COLORS = ['#ff4fa3', '#ffb020', '#3dffa8', '#8f7bff', '#00e5ff', '#ff6b4a', '#c7f464', '#f78fb3', '#7bdff2', '#ffd166'];
export const avatarColor = (i) => AVATAR_COLORS[i % AVATAR_COLORS.length];
export const shortName = (name = '') => name.replace(/^Bot\s+/, '');

/**
 * Asiento de un rival.
 * status: { text, tone } — su última acción, siempre visible bajo el nombre.
 * bubble: texto efímero que aparece encima (p.ej. "¡Salto!").
 */
export function Seat({ seat, index, pos, active, thinking, status, bubble, badge, children, highlight }) {
  const initial = shortName(seat.name).trim().charAt(0).toUpperCase() || '?';
  return (
    <div
      className={`tbl-seat ${active ? 'is-active' : ''} ${highlight ? 'is-highlight' : ''}`}
      style={{ '--lift': pos?.lift ?? 0, '--seat-color': avatarColor(index) }}
    >
      {children && <div className="tbl-seat__extra">{children}</div>}
      <div className="tbl-seat__avatar">
        <span>{initial}</span>
        {seat.kind === 'bot' && <i className="tbl-seat__bot" aria-label="bot">🤖</i>}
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

  const announce = (title, sub, tone = 'accent', ms) => {
    const key = `${Date.now()}-${Math.random()}`;
    // Evitar duplicados seguidos
    const last = queue.current[queue.current.length - 1] || current;
    if (last && last.title === title && last.sub === sub) return;
    queue.current.push({ key, title, sub, tone, ms });
    if (!busy.current) next();
  };

  useEffect(() => () => clearTimeout(timer.current), []);
  return [current, announce];
}

export function Announcer({ item }) {
  if (!item) return null;
  return (
    <div className={`tbl-announce tone-${item.tone}`} key={item.key} role="status" aria-live="assertive">
      <div className="tbl-announce__band">
        <span className="tbl-announce__title">{item.title}</span>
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
