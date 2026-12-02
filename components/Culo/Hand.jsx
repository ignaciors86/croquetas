'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import CardFace from './CardFace';

const DRAG_SLOP = 8;

/**
 * Mano en primera persona: abanico curvo de cartas juntas, como sujetadas
 * con las manos (el contenedor tiene perspectiva e inclinación).
 *  - Toque/clic: seleccionar/deseleccionar.
 *  - Arrastrar hacia la mesa: jugar la selección (o la carta arrastrada).
 */
export default function Hand({ hand, cards, selected, onToggle, onDropOnTable, dropZoneRef, disabled, onFocusCard }) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(800);
  const [drag, setDrag] = useState(null); // { ids, dx, dy, overTable }
  const dragRef = useRef(null);
  const [hovered, setHovered] = useState(null);

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const n = hand.length;
  const isSmall = width < 600;
  const cardW = isSmall ? Math.min(92, width / 4.2) : 132;
  // Radio del arco (pivote muy por debajo de la pantalla) y apertura máxima
  const radius = isSmall ? width * 1.5 : Math.max(900, width * 1.1);
  const maxArc = Math.min(width - cardW * (isSmall ? 1.5 : 0.9), (cardW * 0.62) * Math.max(1, n - 1));
  const spread = n > 1 ? Math.min(maxArc / radius, 1.0) : 0; // radianes

  const layout = (i) => {
    const a = n > 1 ? -spread / 2 + (spread * i) / (n - 1) : 0;
    return {
      x: Math.sin(a) * radius,
      y: radius - Math.cos(a) * radius,
      rot: (a * 180) / Math.PI,
    };
  };

  const isOverTable = (x, y) => {
    const r = dropZoneRef?.current?.getBoundingClientRect();
    if (!r) return false;
    return x >= r.left - 20 && x <= r.right + 20 && y >= r.top - 20 && y <= r.bottom + 40;
  };

  const onPointerDown = (e, id) => {
    if (disabled && !onToggle) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = { id, startX: e.clientX, startY: e.clientY, moved: false };
  };

  const onPointerMove = (e) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (!d.moved && Math.hypot(dx, dy) > DRAG_SLOP) {
      if (disabled) return;
      d.moved = true;
      // Si se arrastra una carta no seleccionada, se arrastra solo esa
      d.ids = selected.includes(d.id) ? selected : [d.id];
    }
    if (d.moved) {
      setDrag({ ids: d.ids, dx, dy, overTable: isOverTable(e.clientX, e.clientY) });
    }
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (!d.moved) {
      onToggle?.(d.id);
    } else if (isOverTable(e.clientX, e.clientY)) {
      onDropOnTable?.(d.ids);
    }
    setDrag(null);
  };

  useEffect(() => {
    const cancel = () => { dragRef.current = null; setDrag(null); };
    window.addEventListener('blur', cancel);
    return () => window.removeEventListener('blur', cancel);
  }, []);

  return (
    <div className="culo-hand" ref={wrapRef} style={{ '--card-w': `${cardW}px` }}>
      <div className="culo-hand__tilt">
        {hand.map((id, i) => {
          const { x, y, rot } = layout(i);
          const isSel = selected.includes(id);
          const isDragged = drag?.ids.includes(id);
          const lift = isDragged ? 0 : isSel ? -cardW * 0.32 : hovered === id ? -cardW * 0.16 : 0;
          const transform = isDragged
            ? `translate(calc(-50% + ${x + drag.dx}px), ${y + drag.dy}px) rotate(${rot * 0.3}deg) scale(1.06)`
            : `translate(calc(-50% + ${x}px), ${y + lift}px) rotate(${rot}deg)`;
          return (
            <button
              key={id}
              type="button"
              className={`culo-hand__card ${isSel ? 'is-selected' : ''} ${isDragged ? 'is-dragging' : ''} ${drag?.overTable && isDragged ? 'is-over' : ''}`}
              style={{ transform, zIndex: isDragged ? 100 + i : i }}
              onPointerDown={(e) => onPointerDown(e, id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={() => { dragRef.current = null; setDrag(null); }}
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') { setHovered(id); onFocusCard?.(id); } }}
              onPointerLeave={() => setHovered(h => (h === id ? null : h))}
              onFocus={() => onFocusCard?.(id)}
              aria-pressed={isSel}
              aria-label={`${cards[id]?.title || id}`}
            >
              <CardFace id={id} card={cards[id]} compact={isSmall} />
            </button>
          );
        })}
      </div>
    </div>
  );
}
