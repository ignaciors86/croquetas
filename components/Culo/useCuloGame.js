'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_MS = 700;

export const loadIdentity = (id, prefix = 'culo') => {
  try { return JSON.parse(localStorage.getItem(`${prefix}:${id}`) || 'null'); } catch { return null; }
};
export const saveIdentity = (id, identity, prefix = 'culo') => {
  try { localStorage.setItem(`${prefix}:${id}`, JSON.stringify(identity)); } catch {}
};

/**
 * Estado de una partida en directo (sondeo por versión) + acciones.
 * Genérico para los juegos de Nachitos: api = '/api/culo' | '/api/cah'.
 */
export function useGameSync(gameId, { api, prefix }) {
  const [identity, setIdentity] = useState(null);
  const [identityLoaded, setIdentityLoaded] = useState(false);
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [cards, setCards] = useState({});
  const versionRef = useRef(-1);

  useEffect(() => {
    setIdentity(loadIdentity(gameId, prefix));
    setIdentityLoaded(true);
  }, [gameId, prefix]);

  useEffect(() => {
    fetch(`${api}/cards`).then(r => r.json()).then(({ cards: list }) => {
      setCards(Object.fromEntries((list || []).map(c => [c.id, c])));
    }).catch(() => {});
  }, [api]);

  const applyView = useCallback((v) => {
    if (!v) return;
    versionRef.current = v.version;
    setView(v);
  }, []);

  useEffect(() => {
    // No pedir la vista hasta saber quién eres (si no, se ve un instante el
    // formulario de "unirse" aunque ya estés sentado)
    if (!identityLoaded) return undefined;
    let timer = 0;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden) {
        try {
          const qs = new URLSearchParams({ since: String(versionRef.current) });
          if (identity?.token) qs.set('token', identity.token);
          const res = await fetch(`${api}/games/${gameId}?${qs}`, { cache: 'no-store' });
          if (res.status === 404) { setNotFound(true); return; }
          const data = await res.json();
          if (data.view) applyView(data.view);
        } catch {}
      }
      timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [api, gameId, identity, identityLoaded, applyView]);

  const act = useCallback(async (action) => {
    if (!identity?.token) return false;
    setError(null);
    try {
      const res = await fetch(`${api}/games/${gameId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: identity.token, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Error');
      applyView(data.view);
      return true;
    } catch (e) {
      setError(e.message);
      setTimeout(() => setError(null), 2600);
      return false;
    }
  }, [api, gameId, identity, applyView]);

  const join = useCallback(async (name) => {
    const res = await fetch(`${api}/games/${gameId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ join: { name } }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo entrar');
    const id = { token: data.token, seat: data.seat, name };
    saveIdentity(gameId, id, prefix);
    setIdentity(id);
    applyView(data.view);
  }, [api, gameId, prefix, applyView]);

  return { identity, view, cards, error, notFound, act, join };
}

export const useCuloGame = (gameId) => useGameSync(gameId, { api: '/api/culo', prefix: 'culo' });
