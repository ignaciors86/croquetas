'use client';

import CroquetaCard from './CroquetaCard';
import Countdown from './Countdown';
import config from '@/lib/croquetas26/sections.json';

export default function Home26() {
  const { sections, nochevieja } = config;

  return (
    <main className="c26-page c26-home">
      <div className="c26-backdrop" aria-hidden="true" />

      <header className="c26-home__header">
        <p className="c26-eyebrow">
          <span>Nochevieja · 31.12.2026</span>
          <Countdown target={nochevieja} />
        </p>
        <h1 className="c26-title">
          <span className="c26-title__word">Croquetas</span>
          <span className="c26-title__year" aria-label="veintiséis">26</span>
        </h1>
        <p className="c26-lede">Planos de un año, en croquetas. Gira una, entra en ella.</p>
      </header>

      <section className="c26-grid" aria-label="Croquetas">
        {sections.map((section, i) => (
          <CroquetaCard key={section.slug} section={section} index={i} />
        ))}
      </section>

      <footer className="c26-hints" aria-hidden="true">
        <span className="c26-hints__fine">Arrastra para girar · Rueda hacia dentro para entrar · Clic para abrir</span>
        <span className="c26-hints__coarse">Desliza para girar · Pellizca para entrar · Toca para abrir</span>
      </footer>
    </main>
  );
}
