'use client';

import Link from 'next/link';
import { useCallback, useMemo, useRef } from 'react';
import CroquetaWire from './CroquetaWire';
import { NACHO_TYPES } from './engine/nacho';
import { useCroquetaTransition, HOME_BACKGROUND } from './TransitionLayer';

export const sectionHref = (section) => section.href || `/${section.slug}`;

export default function CroquetaCard({ section, index = 0 }) {
  const wireRef = useRef(null);
  const suppressClickRef = useRef(false);
  const transition = useCroquetaTransition();
  const href = sectionHref(section);
  const isArchive = section.kind === 'archive';

  const info = useMemo(() => ({
    key: section.slug,
    href,
    seed: section.seed,
    shape: section.shape || 'nacho',
    accent: section.accent,
    background: section.background || HOME_BACKGROUND,
    getRect: () => wireRef.current?.getRect(),
    getOrientation: () => wireRef.current?.getOrientation(),
  }), [section, href]);

  const handleClick = useCallback((e) => {
    // Dejar que el navegador abra en pestaña nueva con cmd/ctrl/botón central
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
    e.preventDefault();
    if (suppressClickRef.current) return; // venía de un arrastre o pellizco
    transition.enter(info, href);
  }, [transition, info, href]);

  const handleZoomProgress = useCallback((p) => transition.preview(info, p), [transition, info]);
  const handleZoomEnd = useCallback((p, commit) => {
    if (commit) transition.enter(info, href);
    else transition.cancel();
  }, [transition, info, href]);

  return (
    <Link
      href={href}
      prefetch
      className={`c26-card ${isArchive ? 'c26-card--archive' : ''}`}
      style={{ '--accent': section.accent, '--i': index }}
      onClick={handleClick}
      draggable={false}
      aria-label={`${section.title}. ${section.subtitle}`}
    >
      <div className="c26-card__head">
        <span className="c26-card__piece">{isArchive ? 'Archivo' : `Pieza ${String(index + 1).padStart(2, '0')}`}</span>
        <span className="c26-card__code">{section.code}</span>
      </div>
      <div className="c26-card__stage">
        <CroquetaWire
          ref={wireRef}
          seed={section.seed}
          shape={section.shape || 'nacho'}
          accent={isArchive ? section.accent : '#8b939d'}
          revealDelay={250 + index * 140}
          hidden={transition.activeKey === section.slug}
          onZoomProgress={handleZoomProgress}
          onZoomEnd={handleZoomEnd}
          suppressClickRef={suppressClickRef}
        />
      </div>
      <div className="c26-card__meta">
        <span className="c26-card__title">{section.title}</span>
        <span className="c26-card__subtitle">{section.subtitle}</span>
      </div>
      <div className="c26-card__foot">
        <span className="c26-card__tag">
          {isArchive ? 'Nochevieja 2025' : NACHO_TYPES[section.seed % NACHO_TYPES.length].name}
        </span>
        <span className="c26-card__go">{isArchive ? 'Rebobinar' : 'Entrar'} <span aria-hidden="true">→</span></span>
      </div>
    </Link>
  );
}
