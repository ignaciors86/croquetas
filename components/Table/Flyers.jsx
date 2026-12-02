'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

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

  const launch = useCallback((ids, targetEl, render, { width } = {}) => {
    const target = targetEl?.getBoundingClientRect();
    if (!target) return;
    const tx = target.left + target.width / 2;
    const ty = target.top + target.height / 2;
    const batch = ids.map((id, j) => {
      const el = document.querySelector(`[data-card-id="${CSS.escape(id)}"] .tbl-hand__inner`);
      const r = el?.getBoundingClientRect();
      if (!r) return null;
      const w = width || Math.min(128, r.width);
      const offset = (j - (ids.length - 1) / 2) * w * 0.42;
      return {
        key: `${id}-${Date.now()}`,
        id,
        node: render(id),
        from: { x: r.left, y: r.top, w: r.width },
        to: {
          dx: tx + offset - (r.left + r.width / 2),
          dy: ty - (r.top + r.height / 2),
          s: w / r.width,
          rot: (j - (ids.length - 1) / 2) * 6 + (Math.random() * 10 - 5),
        },
      };
    }).filter(Boolean);
    if (!batch.length) return;
    setFlyers(f => [...f, ...batch]);
    const t = setTimeout(() => {
      setFlyers(f => f.filter(x => !batch.includes(x)));
    }, 1400);
    timers.current.push(t);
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
