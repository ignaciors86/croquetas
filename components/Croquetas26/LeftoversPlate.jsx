'use client';

import Link from 'next/link';
import { useMemo, useRef } from 'react';
import CroquetaWire from './CroquetaWire';
import { useCroquetaTransition } from './TransitionLayer';

/** La croqueta de 2025 en un platito de sobras (enlace al archivo). */
export default function LeftoversPlate({ archive }) {
  const wireRef = useRef(null);
  const suppressClickRef = useRef(false);
  const transition = useCroquetaTransition();
  const href = archive.href || '/croquetas-25';

  const info = useMemo(() => ({
    key: archive.slug,
    href,
    seed: archive.seed,
    shape: 'croqueta',
    accent: archive.accent,
    background: archive.background || '#000',
    getRect: () => wireRef.current?.getRect(),
    getOrientation: () => wireRef.current?.getOrientation(),
  }), [archive, href]);

  return (
    <Link
      href={href}
      className="plate"
      draggable={false}
      aria-label="Sobras de 2025: las Croquetas 25"
      onClick={(e) => {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        if (suppressClickRef.current) return;
        transition.enter(info, href);
      }}
    >
      <div className="plate__dish">
        <CroquetaWire
          ref={wireRef}
          seed={archive.seed}
          shape="croqueta"
          accent={archive.accent}
          hud={false}
          hidden={transition.activeKey === archive.slug}
          suppressClickRef={suppressClickRef}
          onZoomProgress={(p) => transition.preview(info, p)}
          onZoomEnd={(p, commit) => (commit ? transition.enter(info, href) : transition.cancel())}
        />
      </div>
      <span className="plate__tag">Sobras de 2025</span>
    </Link>
  );
}
