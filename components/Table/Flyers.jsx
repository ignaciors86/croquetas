'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export const FLIGHT_MS = 680;

/**
 * Cartas "voladoras": al jugar, se clona cada carta en su posición real de la
 * mano y se anima hasta el centro de la mesa (FLIP). Así la jugada propia no
 * desaparece de golpe mientras responde el servidor.
 *
 *   const { flyers, launch } = useFlyers();
 *   launch(ids, targetEl, render)   // render(id) devuelve la cara de la carta
 */
export function useFlyers() {
  const [flyers, setFlyers] = useState([]);
  const timers = useRef([]);

  useEffect(() => () => timers.current.forEach(clearTimeout), []);

  /**
   * width: ancho final (el de las cartas de la mesa), spread: separación entre
   * cartas de una misma jugada (igual que en la pila), tilt: giro por carta.
   * Devuelve la duración del vuelo en ms (para sincronizar la pila).
   */
  const launch = useCallback((ids, targetEl, render, { width, spread = 0.56, tilt = 4 } = {}) => {
    const target = targetEl?.getBoundingClientRect();
    if (!target) return 0;
    const tx = target.left + target.width / 2;
    const ty = target.top + target.height / 2;
    const batch = ids.map((id, j) => {
      const el = document.querySelector(`[data-card-id="${CSS.escape(id)}"] .tbl-hand__inner`);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      // Ancho real de la carta (sin la caja del giro)
      const cw = el.offsetWidth || r.width;
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const w = width || Math.min(128, cw);
      const k = j - (ids.length - 1) / 2;
      return {
        key: `${id}-${Date.now()}`,
        id,
        node: render(id),
        from: { x: cx - cw / 2, y: cy - (cw * 1.5) / 2, w: cw },
        to: {
          dx: tx + k * w * spread - cx,
          dy: ty - cy,
          s: w / cw,
          rot: k * tilt,
        },
      };
    }).filter(Boolean);
    if (!batch.length) return 0;
    setFlyers(f => [...f, ...batch]);
    // Desaparece justo al aterrizar: en ese momento la pila ya muestra la carta
    const t = setTimeout(() => {
      setFlyers(f => f.filter(x => !batch.includes(x)));
    }, FLIGHT_MS + 40);
    timers.current.push(t);
    return FLIGHT_MS;
  }, []);

  return { flyers, launch };
}

export function Flyers({ flyers }) {
  return (
    <div className="tbl-flyers" aria-hidden="true">
      {flyers.map(f => <Flyer key={f.key} f={f} />)}
    </div>
  );
}

function Flyer({ f }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setGo(true)));
    return () => cancelAnimationFrame(r);
  }, []);
  return (
    <div
      className={`tbl-flyer ${go ? 'is-go' : ''}`}
      style={{
        left: f.from.x,
        top: f.from.y,
        width: f.from.w,
        transform: go
          ? `translate(${f.to.dx}px, ${f.to.dy}px) rotate(${f.to.rot}deg) scale(${f.to.s})`
          : 'none',
      }}
    >
      {f.node}
    </div>
  );
}
