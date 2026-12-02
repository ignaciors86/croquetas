'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import CardFace from './CardFace';
import { useViewportHeight } from '@/components/Table/Table';

const DRAG_SLOP = 8;
const LONG_PRESS_MS = 420;

/**
 * Mano en primera persona: abanico curvo de cartas juntas, como sujetadas
 * con las manos (el contenedor tiene perspectiva e inclinación).
 *  - Toque/clic: seleccionar/deseleccionar.
 *  - Arrastrar hacia la mesa: jugar la selección (o la carta arrastrada).
 *  - Mantener pulsado: ampliar la carta (onZoom).
 *  - Ratón encima: la carta sube y crece para poder leerla.
 *  - dealKey: al cambiar, las cartas entran "repartidas" desde la mesa.
 */
export default function Hand({
  hand, cards, selected, onToggle, onDropOnTable, dropZoneRef, disabled,
  renderCard, labelFor, onZoom, dealKey, onDragState,
}) {
  const wrapRef = useRef(null);
  const [width, setWidth] = useState(800);
  const [drag, setDrag] = useState(null); // { ids, dx, dy, overTable }
  const dragRef = useRef(null);
  const [hovered, setHovered] = useState(null);
  const [dealing, setDealing] = useState(false);
  const vh = useViewportHeight();

  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Animación de reparto cuando empieza una mano/ronda
  useEffect(() => {
    if (!dealKey) return;
    setDealing(true);
    const t = setTimeout(() => setDealing(false), 900 + hand.length * 70);
    return () => clearTimeout(t);
  }, [dealKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const n = hand.length;
  const isSmall = width < 640;
  // Tamaño según ancho Y alto disponibles: la mano ocupa como mucho ~22% del alto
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

  const isOverTable = (x, y) => {
    const r = dropZoneRef?.current?.getBoundingClientRect();
    if (!r) return false;
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  const clearPress = () => {
    clearTimeout(dragRef.current?.pressTimer);
  };

  const onPointerDown = (e, id) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    const d = { id, startX: e.clientX, startY: e.clientY, moved: false, zoomed: false };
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
    if (!d.moved && Math.hypot(dx, dy) > DRAG_SLOP) {
      clearPress();
      if (disabled || d.zoomed) return;
      d.moved = true;
      d.ids = selected.includes(d.id) ? selected : [d.id];
      onDragState?.(true);
    }
    if (d.moved) setDrag({ ids: d.ids, dx, dy, overTable: isOverTable(e.clientX, e.clientY) });
  };

  const endDrag = () => {
    if (dragRef.current?.moved) onDragState?.(false);
    clearPress();
    dragRef.current = null;
    setDrag(null);
  };

  const onPointerUp = (e) => {
    const d = dragRef.current;
    if (!d) return;
    clearPress();
    if (!d.moved && !d.zoomed) onToggle?.(d.id);
    else if (d.moved && isOverTable(e.clientX, e.clientY)) onDropOnTable?.(d.ids);
    endDrag();
  };

  useEffect(() => {
    window.addEventListener('blur', endDrag);
    return () => window.removeEventListener('blur', endDrag);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`tbl-hand ${disabled ? 'is-disabled' : ''}`} ref={wrapRef} style={{ '--card-w': `${cardW}px` }}>
      <div className="tbl-hand__tilt">
        {hand.map((id, i) => {
          const { x, y, rot } = layout(i);
          const isSel = selected.includes(id);
          const isDragged = drag?.ids.includes(id);
          const isHover = hovered === id && !drag;
          // El botón (zona de clic) no se mueve con el hover: solo sube la cara
          // interior. Si no, la carta "huye" del ratón y el hover tiembla.
          const transform = isDragged
            ? `translate(calc(-50% + ${x + drag.dx}px), ${y + drag.dy}px) rotate(${rot * 0.2}deg) scale(${drag.overTable ? 0.9 : 1.06})`
            : `translate(calc(-50% + ${x}px), ${y}px) rotate(${rot}deg)`;
          let innerTransform = 'none';
          if (!isDragged && isSel) innerTransform = `translateY(-${Math.round(cardW * 0.3)}px)`;
          else if (!isDragged && isHover) innerTransform = `translateY(-${Math.round(cardW * 0.16)}px) scale(1.06)`;
          return (
            <button
              key={id}
              type="button"
              className={`tbl-hand__card ${isSel ? 'is-selected' : ''} ${isDragged ? 'is-dragging' : ''} ${drag?.overTable && isDragged ? 'is-over' : ''} ${dealing ? 'is-dealing' : ''}`}
              data-card-id={id}
              style={{ transform, zIndex: isDragged ? 200 + i : i, '--i': i }}
              onPointerDown={(e) => onPointerDown(e, id)}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={endDrag}
              onPointerEnter={(e) => { if (e.pointerType === 'mouse') setHovered(id); }}
              onPointerLeave={() => setHovered(h => (h === id ? null : h))}
              onContextMenu={(e) => { e.preventDefault(); onZoom?.(id); }}
              aria-pressed={isSel}
              aria-label={labelFor ? labelFor(id) : `${cards[id]?.title || id}`}
            >
              <span className="tbl-hand__inner" style={{ transform: innerTransform }}>
                {renderCard ? renderCard(id, isSmall && !isHover) : <CardFace id={id} card={cards[id]} compact={isSmall && !isHover} />}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
