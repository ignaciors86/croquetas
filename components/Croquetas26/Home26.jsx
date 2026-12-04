'use client';

import Mesa from './mesa/Mesa';
import Countdown from './Countdown';
import config from '@/lib/croquetas26/sections.json';

export default function Home26() {
  const { sections, nochevieja } = config;
  const pieces = sections.filter(s => s.kind !== 'archive');
  const archive = sections.find(s => s.kind === 'archive');

  return (
    <main className="c26-page c26-home c26-home--bowl">
      <div className="c26-backdrop" aria-hidden="true" />

      <header className="bowl-head">
        <div className="c26-topbar">
          <span className="c26-stamp">NCH · Taller 26</span>
          <span className="c26-window" aria-label="Cuenta atrás para Nochevieja">
            <Countdown target={nochevieja} />
          </span>
        </div>
        <h1 className="bowl-head__title">
          <span className="c26-hero__main">Nachitos</span>
          <span className="c26-hero__sub">de Hierro y Cromo</span>
        </h1>
      </header>

      <Mesa pieces={pieces} archive={archive} />
    </main>
  );
}
