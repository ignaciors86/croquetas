'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveIdentity } from '@/components/Culo/useCuloGame';
import { useCroquetaTransition, HOME_BACKGROUND } from '@/components/Croquetas26/TransitionLayer';
import { IconButton, Icons } from './Table';

/**
 * Pantalla de entrada de un juego: tapete, título, abanico de cartas y un
 * único botón principal. Unirse con código y reglas quedan como secundarios.
 */
export default function GameLobby({ theme, section, title, tagline, api, path, prefix, rules, hero, extraBody, children }) {
  const router = useRouter();
  const transition = useCroquetaTransition();
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [panel, setPanel] = useState(null); // null | 'join' | 'rules'

  const create = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`${api}/games`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim() || 'Anfitrión', ...(extraBody || {}) }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo crear la partida');
      saveIdentity(data.gameId, { token: data.token, seat: data.seat, name }, prefix);
      router.push(`${path}/${data.gameId}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  };

  const goHome = (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    transition.exit({ key: `${prefix}-lobby`, seed: section.seed, accent: section.accent, background: HOME_BACKGROUND }, '/');
  };

  return (
    <main className={`tbl tbl--${theme} tbl-lobby`} style={{ '--accent': section.accent }}>
      <div className="tbl__bg" aria-hidden="true" />

      <header className="tbl__hud">
        <IconButton as={Link} href="/" label="Volver a Croquetas 26" onClick={goHome}>{Icons.back}</IconButton>
        <span className="tbl-lobby__code">{section.code}</span>
        <IconButton label="Reglas" onClick={() => setPanel(p => (p === 'rules' ? null : 'rules'))}>{Icons.help}</IconButton>
      </header>

      <div className="tbl-lobby__body">
        <div className="tbl-lobby__hero" aria-hidden="true">{hero}</div>

        <h1 className="tbl-lobby__title">{title}</h1>
        <p className="tbl-lobby__tagline">{tagline}</p>

        <form className="tbl-lobby__form" onSubmit={create}>
          <input
            className="tbl-input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            maxLength={24}
            placeholder="Tu nombre"
            aria-label="Tu nombre"
          />
          {children}
          <button className="gbtn gbtn--primary gbtn--xl" disabled={busy}>
            {busy ? 'Barajando…' : 'Montar una mesa'}
          </button>
          {error && <p className="tbl-join__error">{error}</p>}
        </form>

        <button type="button" className="tbl-lobby__link" onClick={() => setPanel(p => (p === 'join' ? null : 'join'))}>
          ¿Te han pasado un código? Únete aquí
        </button>

        {panel === 'join' && (
          <form
            className="tbl-lobby__join"
            onSubmit={(e) => { e.preventDefault(); const id = code.trim().split('/').pop(); if (id) router.push(`${path}/${id}`); }}
          >
            <input className="tbl-input" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Código o enlace" aria-label="Código de partida" autoFocus />
            <button className="gbtn gbtn--ghost">Entrar</button>
          </form>
        )}
      </div>

      {panel === 'rules' && (
        <div className="tbl-overlay" onClick={(e) => { if (e.target === e.currentTarget) setPanel(null); }}>
          <div className="tbl-rules">
            <p className="tbl-rules__title">Cómo se juega</p>
            <ol>{rules.map((r, i) => <li key={i}>{r}</li>)}</ol>
            <button className="gbtn gbtn--primary" onClick={() => setPanel(null)}>Entendido</button>
          </div>
        </div>
      )}
    </main>
  );
}
