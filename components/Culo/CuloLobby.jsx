'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveIdentity } from './useCuloGame';
import { useCroquetaTransition, HOME_BACKGROUND } from '@/components/Croquetas26/TransitionLayer';
import config from '@/lib/croquetas26/sections.json';

const section = config.sections.find(s => s.slug === 'el-culo');

export default function CuloLobby() {
  const router = useRouter();
  const transition = useCroquetaTransition();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/culo/games', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || 'Anfitrión' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo crear la partida');
      saveIdentity(data.gameId, { token: data.token, seat: data.seat, name });
      router.push(`/el-culo/${data.gameId}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const joinByCode = (e) => {
    e.preventDefault();
    const id = code.trim().split('/').pop();
    if (id) router.push(`/el-culo/${id}`);
  };

  return (
    <main className="c26-page culo-lobby" style={{ '--accent': section.accent }}>
      <div className="c26-backdrop" aria-hidden="true" />
      <nav className="c26-section__top">
        <Link
          href="/"
          className="c26-pill"
          onClick={(e) => {
            if (e.metaKey || e.ctrlKey) return;
            e.preventDefault();
            transition.exit({ key: 'culo-lobby', seed: section.seed, accent: section.accent, background: HOME_BACKGROUND }, '/');
          }}
        >
          <span aria-hidden="true">←</span> Croquetas 26
        </Link>
        <span className="c26-section__code">{section.code}</span>
      </nav>

      <header>
        <h1 className="c26-section__title">El Culo</h1>
        <p className="c26-section__subtitle">Presi, Vice, Viceculo y Culo · edición 2026</p>
      </header>

      <div className="culo-lobby__grid">
        <form className="culo-panel" onSubmit={create}>
          <p className="culo-panel__title">Montar una mesa</p>
          <label className="culo-field">
            <span>Tu nombre</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={24} placeholder="¿Cómo te llamas?" />
          </label>
          <button className="culo-btn culo-btn--primary" disabled={busy}>{busy ? 'Barajando…' : 'Crear partida'}</button>
          <p className="culo-muted">Juegas con 3 bots. Comparte el QR o el enlace y cada persona que entre ocupa el sitio de un bot.</p>
          {error && <p className="culo-join__error">{error}</p>}
        </form>

        <form className="culo-panel" onSubmit={joinByCode}>
          <p className="culo-panel__title">Unirme con código o enlace</p>
          <label className="culo-field">
            <span>Código</span>
            <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="p. ej. k3x9a2m" />
          </label>
          <button className="culo-btn">Entrar</button>
        </form>

        <section className="culo-panel culo-rules">
          <p className="culo-panel__title">Reglas</p>
          <ul>
            <li>Baraja española de 40 cartas, repartida entera. Palos: <b className="s-espadas">Política</b> (espadas), <b className="s-copas">Series</b> (copas), <b className="s-oros">IA</b> (oros) y <b className="s-bastos">España</b> (bastos).</li>
            <li>De menor a mayor: 3 · 4 · 5 · 6 · 7 · Sota · Caballo · Rey · As · 2. Cuanto más fuerte la carta, más gordo el evento.</li>
            <li>Echa sueltas, parejas, tríos o cuatros del mismo número. Hay que superar con el mismo número de cartas. Si igualas, <b>salto</b>: el siguiente pierde turno.</li>
            <li>Si todos pasan, quien echó lo último limpia y sale. El primero en quedarse sin cartas es Presi; luego Vice, Viceculo y Culo.</li>
            <li>Cada mano nueva el Culo da sus 2 mejores cartas al Presi (y recibe 2), y el Viceculo 1 al Vice.</li>
          </ul>
        </section>
      </div>
    </main>
  );
}
