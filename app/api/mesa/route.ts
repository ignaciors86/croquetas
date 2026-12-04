import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { getRoom, updateRoom } from '@/lib/mesa/store';
import { joinRoom, applyRoomAction, viewRoom, RoomError, ACTIVE_MS, GAMES } from '@/lib/mesa/room';
import * as culo from '@/lib/culo/engine';
import * as cah from '@/lib/cah/engine';
import * as culoStore from '@/lib/culo/store';
import * as cahStore from '@/lib/cah/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const json = (data: any, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });
const newId = () => randomBytes(5).toString('base64url').replace(/[-_]/g, 'x').slice(0, 7).toLowerCase();

// Sondeo de la sala (quién está, qué partida hay, toques entre Doritos)
export async function GET(req: Request) {
  const url = new URL(req.url);
  const token = url.searchParams.get('token');
  const since = Number(url.searchParams.get('since') || -1);
  try {
    const room = await getRoom();
    if (room.version === since) return json({ unchanged: true, version: room.version });
    return json({ room: viewRoom(room, token) });
  } catch (e: any) {
    return json({ error: e.message }, 500);
  }
}

// ¿Sigue viva la partida de la sala?
async function liveGame(game: any) {
  if (!game) return null;
  const st = game.type === 'culo' ? await culoStore.getGame(game.id) : await cahStore.getGame(game.id);
  if (!st) return null;
  if (Date.now() - (st.updatedAt || st.lastActionAt || 0) > 30 * 60_000) return null; // abandonada
  return st;
}

// Crea la partida con la gente que está en la mesa (y bots para completar)
async function startGame(type: string, room: any, token: string, wanted?: number) {
  const t = Date.now();
  const me = room.players.find((p: any) => p.token === token);
  const others = room.players.filter((p: any) => p.token !== token && t - p.seen < ACTIVE_MS);
  if (type === 'culo') {
    const humans = 1 + others.length;
    const seats = Math.max(culo.MIN_SEATS, Math.min(culo.MAX_SEATS, Math.max(humans, Number(wanted) || culo.DEFAULT_SEATS)));
    let st = culo.createGame({ id: newId(), hostName: me.name, hostToken: token, seatCount: seats });
    for (const o of others.slice(0, st.seats.length - 1)) st = culo.joinGame(st, { name: o.name, token: o.token }).state;
    st = culo.applyAction(st, 0, { type: 'start' });
    // margen corto para ver salir a los Doritos (salen encadenados, ~1,5 s cada uno)
    st.lastActionAt = Date.now() + st.seats.length * 1500 + 9000; // salida + caja + reparto
    const saved = await culoStore.insertGame(st);
    return { type, id: saved.id, at: t };
  }
  const rows: any[] = await cahStore.getCards();
  const cards = {
    black: rows.filter((c) => c.color === 'black').map((c) => ({ id: c.id, pick: c.pick })),
    white: rows.filter((c) => c.color === 'white').map((c) => ({ id: c.id })),
  };
  const humans = 1 + others.length;
  const total = Math.max(cah.MIN_SEATS, Math.min(cah.MAX_SEATS, Math.max(humans, Number(wanted) || 4)));
  let st = cah.createGame({ id: newId(), hostName: me.name, hostToken: token, cards, bots: Math.max(0, total - humans), target: 5 });
  for (const o of others.slice(0, cah.MAX_SEATS - 1)) st = cah.joinGame(st, { name: o.name, token: o.token }).state;
  st = cah.startGame(st);
  st.lastActionAt = Date.now() + st.seats.length * 1500 + 9000; // salida + caja + reparto
  const saved = await cahStore.insertGame(st);
  return { type, id: saved.id, at: t };
}

// { join: { name }, token? } | { token, action }
// action: ping | move {x,z} | poke {to} | start {game} | end
export async function POST(req: Request) {
  try {
    const body = await req.json();
    if (body.join) {
      const token = body.token || randomBytes(18).toString('base64url');
      const saved = await updateRoom((s: any) => joinRoom(s, { token, name: body.join.name }));
      return json({ token, room: viewRoom(saved, token) });
    }
    const token = String(body.token || '');
    const action = body.action || {};
    if (action.type === 'start') {
      if (!GAMES.includes(action.game)) return json({ error: 'Juego desconocido' }, 400);
      const room = await getRoom();
      if (!room.players.some((p: any) => p.token === token)) return json({ error: 'No estás en la mesa' }, 403);
      // si ya hay una partida viva, se usa esa (es una mesa para todos)
      const live = await liveGame(room.game);
      let game = live ? room.game : null;
      if (!game) game = await startGame(action.game, room, token, action.seats);
      const saved = await updateRoom((s: any) => ({ ...s, game }));
      return json({ room: viewRoom(saved, token) });
    }
    const saved = await updateRoom((s: any) => applyRoomAction(s, token, action));
    return json({ room: viewRoom(saved, token) });
  } catch (e: any) {
    const status = e instanceof RoomError ? 400 : 500;
    return json({ error: e.message }, status);
  }
}
