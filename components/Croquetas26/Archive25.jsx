'use client';

import Link from 'next/link';
import { Suspense, useMemo } from 'react';
import Croquetas25 from '@/components/Croquetas25/Croquetas25';
import { useCroquetaTransition, HOME_BACKGROUND } from './TransitionLayer';
import config from '@/lib/croquetas26/sections.json';

// Las Croquetas 25 tal cual, envueltas por las 26: solo se añade la forma de
// volver al presente, visible en el menú de la 25 (no durante la reproducción).
function BackTo26() {
  const transition = useCroquetaTransition();
  const archive = config.sections.find(s => s.kind === 'archive');
  const info = useMemo(() => ({
    key: 'archive-exit',
    seed: archive.seed,
    shape: 'croqueta',
    accent: archive.accent,
    background: HOME_BACKGROUND,
  }), [archive]);

  return (
    <Link
      href="/"
      className="c26-pill c26-pill--archive"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
        e.preventDefault();
        e.stopPropagation();
        transition.exit(info, '/');
      }}
    >
      <span aria-hidden="true">▶▶</span> Avanzar a 2026
    </Link>
  );
}

export default function Archive25() {
  return (
    <Suspense fallback={null}>
      <Croquetas25 menuOverlay={<BackTo26 />} />
    </Suspense>
  );
}
