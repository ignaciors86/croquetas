import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { advanceBots, applyAction, joinGame, viewFor, GameError } from '@/lib/culo/engine';
import { getGame, updateGame } from '@/lib/culo/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const seatOf = (state: any, token: string | null) =>
  token ? state.seats.findIndex((s: any) => s.token === token) : -1;

const json = (data: any, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

// Sondeo del estado (cada ~700 ms desde los clientes). Si le toca a un bot y
// ya ha pasado el tiempo de "pensar", se avanza un paso: así los bots juegan a
// ritmo humano sin procesos en segundo plano (válido en serverless).
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const url = new URL(req.url);
  const token = url.searchParams.get('token');
  const since = Number(url.searchParams.get('since') || -1);
  try {
    let state = await getGame(params.id);
    if (!state) return json({ error: 'Partida no encontrada' }, 404);
    if (advanceBots(state)) {
      state = (await updateGame(params.id, (s: any) => advanceBots(s) || s)) || state;
    }
    if (state.version === since) return json({ unchanged: true, version: state.version });
    const seat = seatOf(state, token);
    return json({ view: viewFor(state, seat) });
  } catch (e: any) {
    return json({ error: e.message }, 500);
  }
}

// Acciones: { token, action } o { join: { name } }
export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const body = await req.json();
    if (body.join) {
      const token = body.token || randomBytes(18).toString('base64url');
      let seat = -1;
      const saved = await updateGame(params.id, (s: any) => {
        const r = joinGame(s, { name: String(body.join.name || '').slice(0, 24), token });
        seat = r.seat;
        return r.state;
      });
      if (!saved) return json({ error: 'Partida no encontrada' }, 404);
      seat = seatOf(saved, token);
      return json({ token, seat, view: viewFor(saved, seat) });
    }

    const token = body.token as string;
    const current = await getGame(params.id);
    if (!current) return json({ error: 'Partida no encontrada' }, 404);
    const seat = seatOf(current, token);
    if (seat < 0) return json({ error: 'No estás sentado en esta mesa' }, 403);
    const saved = await updateGame(params.id, (s: any) => applyAction(s, seat, body.action));
    return json({ view: viewFor(saved, seat) });
  } catch (e: any) {
    const status = e instanceof GameError ? 400 : 500;
    return json({ error: e.message }, status);
  }
}
