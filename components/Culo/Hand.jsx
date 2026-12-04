'use client';

import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react';
import CardFace from './CardFace';
import { useViewportHeight } from '@/components/Table/Table';

const DRAG_SLOP = 8;
const LONG_PRESS_MS = 420;
const FOLLOW = 0.32; // suavizado del seguimiento (0..1, más alto = más pegado al dedo)

/**
 * Mano en primera persona: abanico curvo de cartas juntas.
 *  - Toque/clic: seleccionar (la carta sube en la propia mano).
 *  - Arrastrar: la carta (o todas las seleccionadas, en grupo) sigue al dedo con
 *    un pequeño retardo elástico y se inclina según la velocidad. Al soltarla
 *    sobre la mesa se juega; si no, vuelve suavemente a su sitio.
 *  - Mantener pulsado / clic derecho: ampliar la carta.
 *
 * Rendimiento: el arrastre no re-renderiza React; se mueve directamente con
 * requestAnimationFrame. El hover y la selección son CSS.
 */
function Hand({
  hand, cards, selected, onToggle, onDropOnTable, dropZoneRef, disabled,
  renderCard, labelFor, onZoom, dealKey, onDragState,
}) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(800);
  const dragRef = useRef(null);
  const [dealing, setDealing] = useState(false);
  const vh = useViewportHeight();

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Animación de reparto cuando empieza una mano/ronda
  useEffect(() => {
    if (!dealKey) return undefined;
    setDealing(true);
    const t = setTimeout(() => setDealing(false), 1100 + hand.length * 95);
    return () => clearTimeout(t);
  }, [dealKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = hand.length;
  const isSmall = width < 640;
  // La mano ocupa como mucho ~30% del alto: cartas grandes y legibles
  const byHeight = (vh * 0.3) / 1.5 / 0.86;
  const cardW = Math.round(isSmall
    ? Math.max(76, Math.min(128, width / 3.1, byHeight))
    : Math.max(96, Math.min(190, Math.max(130, width / 7.5), byHeight)));
  const radius = isSmall ? width * 1.6 : Math.max(1000, width * 1.15);
  const maxArc = Math.min(width - cardW * (isSmall ? 1.1 : 1), cardW * 0.66 * Math.max(1, n - 1));
  const spread = n > 1 ? Math.min(maxArc / radius, 1.0) : 0;

  const layout = (i) => {
    const a = n > 1 ? -spread / 2 + (spread * i) / (n - 1) : 0;
    return { x: Math.sin(a) * radius, y: radius - Math.cos(a) * radius, rot: (a * 180) / Math.PI };
  };
  const baseTransform = (x, y, rot) => `translate(calc(-50% + ${x}px), ${y}px) rotate(${rot}deg)`;

  const isOverTable = (x, y) => {
    const r = dropZoneRef?.current?.getBoundingClientRect();
    if (!r) return false;
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  // --- Arrastre (sin React: estilos directos + rAF) ---------------------------------
  const tick = () => {
    const d = dragRef.current;
    if (!d?.moved) return;
    d.cx += (d.tx - d.cx) * FOLLOW;
    d.cy += (d.ty - d.cy) * FOLLOW;
    d.tilt += (d.vTilt - d.tilt) * 0.18;
    d.vTilt *= 0.85;
    const scale = d.over ? 0.92 : 1.06;
    d.els.forEach(({ el, x, y, rot }, k) => {
      const fan = (k - (d.els.length - 1) / 2) * cardW * 0.45;
      el.style.transform = `translate(calc(-50% + ${x + d.cx + fan}px), ${y + d.cy}px) rotate(${rot * 0.15 + d.tilt + (k - (d.els.length - 1) / 2) * 5}deg) scale(${scale})`;
    });
    d.raf = requestAnimationFrame(tick);
  };

  const startDrag = (d) => {
    const ids = selected.includes(d.id) ? selected : [d.id];
    d.ids = ids;
    d.els = ids.map((id) => {
      const el = wrapRef.current?.querySelector(`[data-card-id="${CSS.escape(id)}"]`);
      if (!el) return null;
      el.classList.add('is-dragging');
      el.style.zIndex = '300';
      return { el, x: Number(el.dataset.x), y: Number(el.dataset.y), rot: Number(el.dataset.rot) };
    }).filter(Boolean);
    d.cx = 0; d.cy = 0; d.tilt = 0; d.vTilt = 0; d.over = false;
    onDragState?.(true);
    d.raf = requestAnimationFrame(tick);
  };

  const finishDrag = (dropped) => {
    const d = dragRef.current;
    if (!d) return;
    cancelAnimationFrame(d.raf);
    clearTimeout(d.pressTimer);
    if (d.moved) {
      if (dropped) onDropOnTable?.(d.ids); // antes de recolocar (las voladoras salen de aquí)
      d.els.forEach(({ el, x, y, rot }) => {
        el.classList.remove('is-dragging', 'is-over');
        el.style.zIndex = '';
        el.style.transform = baseTransform(x, y, rot); // vuelve con la transición CSS
      });
      onDragState?.(false);
    }
    dragRef.current = null;
  };

  const onPointerDown = (e, id) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const d = { id, startX: e.clientX, startY: e.clientY, lastX: e.clientX, lastT: performance.now(), moved: false, zoomed: false, tx: 0, ty: 0 };
    if (onZoom && e.pointerType !== 'mouse') {
      d.pressTimer = setTimeout(() => { d.zoomed = true; onZoom(id); }, LONG_PRESS_MS);
    }
    dragRef.current = d;
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved) {
      if (Math.hypot(dx, dy) <= DRAG_SLOP) return;
      clearTimeout(d.pressTimer);
      if (disabled || d.zoomed) return;
      d.moved = true;
      startDrag(d);
    }
    const now = performance.now();
    const vx = (e.clientX - d.lastX) / Math.max(1, now - d.lastT);
    d.vTilt = Math.max(-22, Math.min(22, vx * 14));
    d.lastX = e.clientX;
    d.lastT = now;
    d.tx = dx;
    d.ty = dy;
    const over = isOverTable(e.clientX, e.clientY);
    if (over !== d.over) {
      d.over = over;
      d.els.forEach(({ el }) => el.classList.toggle('is-over', over));
    }
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    if (!d) return;
    if (!d.moved && !d.zoomed) {
      clearTimeout(d.pressTimer);
      dragRef.current = null;
      onToggle?.(d.id);
      return;
    }
    finishDrag(d.moved && isOverTable(e.clientX, e.clientY));
  };

  useEffect(() => {
    const cancel = () => finishDrag(false);
    window.addEventListener('blur', cancel);
    return () => window.removeEventListener('blur', cancel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`tbl-hand ${disabled ? 'is-disabled' : ''}`} ref={wrapRef} style={{ '--card-w': `${cardW}px` }}>
      <div className="tbl-hand__tilt">
        {hand.map((id, i) => {
          const { x, y, rot } = layout(i);
          const isSel = selected.includes(id);
          return (
            <button
              key={id}
              type="button"
              className={`tbl-hand__card ${isSel ? 'is-selected' : ''} ${dealing ? 'is-dealing' : ''}`}
              data-card-id={id}
              data-x={x}
              data-y={y}
              data-rot={rot}
              style={{ transform: baseTransform(x, y, rot), zIndex: i, '--i': i, '--lrot': `${-rot * 0.25}deg` }}
              onPointerDown={(e) => onPointerDown(e, id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => finishDrag(false)}
              onContextMenu={(e) => { e.preventDefault(); onZoom?.(id); }}
              aria-pressed={isSel}
              aria-label={labelFor ? labelFor(id) : `${cards[id]?.title || id}`}
            >
              <span className="tbl-hand__inner">
                {renderCard ? renderCard(id, isSmall) : <CardFace id={id} card={cards[id]} compact={isSmall} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export default memo(Hand);
