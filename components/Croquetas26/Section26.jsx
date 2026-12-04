'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import CroquetaWire from './CroquetaWire';
import { useCroquetaTransition, HOME_BACKGROUND } from './TransitionLayer';
import { sectionHref } from './CroquetaCard';
import config from '@/lib/croquetas26/sections.json';

export default function Section26({ slug }) {
  const { sections } = config;
  const index = sections.findIndex(s => s.slug === slug);
  const section = sections[index];
  const prev = sections[(index - 1 + sections.length) % sections.length];
  const next = sections[(index + 1) % sections.length];
  const wireRef = useRef(null);
  const transition = useCroquetaTransition();

  const info = useMemo(() => ({
    key: `section:${section.slug}`,
    seed: section.seed,
    shape: section.shape || 'nacho',
    accent: section.accent,
    background: HOME_BACKGROUND,
    getRect: () => wireRef.current?.getRect(),
    getOrientation: () => wireRef.current?.getOrientation(),
  }), [section]);

  const goHome = useCallback(() => transition.exit(info, '/'), [transition, info]);

  const goTo = useCallback((target) => {
    transition.exit({ ...info, background: target.background || HOME_BACKGROUND }, sectionHref(target));
  }, [transition, info]);

  const onLinkClick = (fn) => (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
    e.preventDefault();
    fn();
  };

  // Esc para salir
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') goHome(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [goHome]);

  return (
    <main className="c26-page c26-section" style={{ '--accent': section.accent }}>
      <div className="c26-backdrop" aria-hidden="true" />

      <nav className="c26-section__top">
        <Link href="/" className="c26-pill" onClick={onLinkClick(goHome)}>
          <span aria-hidden="true">←</span> Nachitos
        </Link>
        <span className="c26-section__code">{section.code}</span>
      </nav>

      <div className="c26-section__hero">
        <CroquetaWire
          ref={wireRef}
          seed={section.seed}
          shape={section.shape || 'nacho'}
          accent={section.accent}
          zoomDirection="out"
          onZoomEnd={(p, commit) => { if (commit || p >= 1) goHome(); }}
          className="c26-section__wire"
        />
      </div>

      <header className="c26-section__header">
        <h1 className="c26-section__title">{section.title}</h1>
        <p className="c26-section__subtitle">{section.subtitle}</p>
      </header>

      <section className="c26-section__body">
        <p>Esta croqueta todavía está en la freidora.</p>
        <p className="c26-section__muted">Aquí irá el contenido de la sección.</p>
      </section>

      <nav className="c26-section__nav" aria-label="Otras croquetas">
        <Link href={sectionHref(prev)} className="c26-pill" onClick={onLinkClick(() => goTo(prev))}>
          <span aria-hidden="true">‹</span> {prev.title}
        </Link>
        <Link href={sectionHref(next)} className="c26-pill" onClick={onLinkClick(() => goTo(next))}>
          {next.title} <span aria-hidden="true">›</span>
        </Link>
      </nav>

      <p className="c26-hints c26-section__hint" aria-hidden="true">
        <span className="c26-hints__fine">Rueda hacia fuera o Esc para volver</span>
        <span className="c26-hints__coarse">Pellizca hacia dentro para volver</span>
      </p>
    </main>
  );
}
