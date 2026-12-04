'use client';

// Sala global de la mesa + partida en marcha (sondeo por versión).
import { useCallback, useEffect, useRef, useState } from 'react';

const KEY = 'mesa:global';
const loadId = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
const saveId = (v) => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch {} };

const post = async (url, body) => {
  const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Error');
  return data;
};

export function useMesa(enabled) {
  const [identity, setIdentity] = useState(null);
  const [room, setRoom] = useState(null);
  const [error, setError] = useState(null);
  const version = useRef(-1);

  useEffect(() => { setIdentity(loadId()); }, []);

  const apply = useCallback((r) => { if (r) { version.current = r.version; setRoom(r); } }, []);

  useEffect(() => {
    if (!enabled) return undefined;
    let stop = false, timer = 0;
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) {
        try {
          const qs = new URLSearchParams({ since: String(version.current) });
          if (identity?.token) qs.set('token', identity.token);
          const data = await (await fetch(`/api/mesa?${qs}`, { cache: 'no-store' })).json();
          if (data.room) apply(data.room);
        } catch {}
      }
      timer = setTimeout(tick, 900);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [enabled, identity, apply]);

  // seguir "presente" mientras la pestaña está abierta
  useEffect(() => {
    if (!enabled || !identity?.token) return undefined;
    const iv = setInterval(() => { if (!document.hidden) post('/api/mesa', { token: identity.token, action: { type: 'ping' } }).catch(() => {}); }, 12000);
    return () => clearInterval(iv);
  }, [enabled, identity]);

  const join = useCallback(async (name) => {
    const data = await post('/api/mesa', { join: { name }, token: identity?.token });
    const id = { token: data.token, name };
    saveId(id);
    setIdentity(id);
    apply(data.room);
    return id;
  }, [identity, apply]);

  const act = useCallback(async (action, id = identity) => {
    if (!id?.token) return null;
    try {
      const data = await post('/api/mesa', { token: id.token, action });
      apply(data.room);
      return data.room;
    } catch (e) {
      setError(e.message);
      setTimeout(() => setError(null), 2600);
      return null;
    }
  }, [identity, apply]);

  return { identity, room, error, join, act };
}

// Partida (El Culo o Cartas contra la Humanidad) con el token de la sala
export function useGameView(type, gameId, token) {
  const api = type === 'cah' ? '/api/cah' : '/api/culo';
  const [view, setView] = useState(null);
  const [cards, setCards] = useState({});
  const [error, setError] = useState(null);
  const version = useRef(-1);

  useEffect(() => { setView(null); version.current = -1; }, [type, gameId]);

  useEffect(() => {
    if (!type) return;
    fetch(`${api}/cards`).then(r => r.json()).then(({ cards: list }) => {
      setCards(Object.fromEntries((list || []).map(c => [c.id, c])));
    }).catch(() => {});
  }, [api, type]);

  const apply = useCallback((v) => { if (v) { version.current = v.version; setView(v); } }, []);

  useEffect(() => {
    if (!type || !gameId) return undefined;
    let stop = false, timer = 0;
    const tick = async () => {
      if (stop) return;
      if (!document.hidden) {
        try {
          const qs = new URLSearchParams({ since: String(version.current) });
          if (token) qs.set('token', token);
          const res = await fetch(`${api}/games/${gameId}?${qs}`, { cache: 'no-store' });
          const data = await res.json();
          if (data.view) apply(data.view);
        } catch {}
      }
      timer = setTimeout(tick, 700);
    };
    tick();
    return () => { stop = true; clearTimeout(timer); };
  }, [api, type, gameId, token, apply]);

  const act = useCallback(async (action) => {
    if (!token || !gameId) return false;
    try {
      const data = await post(`${api}/games/${gameId}`, { token, action });
      apply(data.view);
      return true;
    } catch (e) {
      setError(e.message);
      setTimeout(() => setError(null), 2600);
      return false;
    }
  }, [api, gameId, token, apply]);

  const sit = useCallback(async (name) => {
    const data = await post(`${api}/games/${gameId}`, { join: { name }, token });
    apply(data.view);
  }, [api, gameId, token, apply]);

  return { view, cards, error, act, sit };
}
