'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

const POLL_MS = 700;
const storageKey = (id) => `culo:${id}`;

export const loadIdentity = (id) => {
  try { return JSON.parse(localStorage.getItem(storageKey(id)) || 'null'); } catch { return null; }
};
export const saveIdentity = (id, identity) => {
  try { localStorage.setItem(storageKey(id), JSON.stringify(identity)); } catch {}
};

/** Estado de la partida en directo (sondeo con versión) + acciones. */
export function useCuloGame(gameId) {
  const [identity, setIdentity] = useState(null);
  const [view, setView] = useState(null);
  const [error, setError] = useState(null);
  const [notFound, setNotFound] = useState(false);
  const [cards, setCards] = useState({});
  const versionRef = useRef(-1);

  useEffect(() => { setIdentity(loadIdentity(gameId)); }, [gameId]);

  useEffect(() => {
    fetch('/api/culo/cards').then(r => r.json()).then(({ cards: list }) => {
      setCards(Object.fromEntries((list || []).map(c => [c.id, c])));
    }).catch(() => {});
  }, []);

  const applyView = useCallback((v) => {
    if (!v) return;
    versionRef.current = v.version;
    setView(v);
  }, []);

  // Sondeo: se pausa con la pestaña oculta
  useEffect(() => {
    let timer = 0;
    let stopped = false;
    const tick = async () => {
      if (stopped) return;
      if (!document.hidden) {
        try {
          const qs = new URLSearchParams({ since: String(versionRef.current) });
          if (identity?.token) qs.set('token', identity.token);
          const res = await fetch(`/api/culo/games/${gameId}?${qs}`, { cache: 'no-store' });
          if (res.status === 404) { setNotFound(true); return; }
          const data = await res.json();
          if (data.view) applyView(data.view);
        } catch {}
      }
      timer = setTimeout(tick, POLL_MS);
    };
    tick();
    return () => { stopped = true; clearTimeout(timer); };
  }, [gameId, identity, applyView]);

  const act = useCallback(async (action) => {
    if (!identity?.token) return;
    setError(null);
    try {
      const res = await fetch(`/api/culo/games/${gameId}`, {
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
  }, [gameId, identity, applyView]);

  const join = useCallback(async (name) => {
    const res = await fetch(`/api/culo/games/${gameId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ join: { name } }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo entrar');
    const id = { token: data.token, seat: data.seat, name };
    saveIdentity(gameId, id);
    setIdentity(id);
    applyView(data.view);
  }, [gameId, applyView]);

  return { identity, view, cards, error, notFound, act, join };
}
