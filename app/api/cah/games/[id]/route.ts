import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { advanceBots, applyAction, joinGame, viewFor, GameError } from '@/lib/cah/engine';
import { getGame, updateGame } from '@/lib/cah/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const seatOf = (state: any, token: string | null) =>
  token ? state.seats.findIndex((s: any) => s.token === token) : -1;

const json = (data: any, status = 200) =>
  NextResponse.json(data, { status, headers: { 'Cache-Control': 'no-store' } });

export async function GET(req: Request, { params }: { params: { id: string } }) {
  const url = new URL(req.url);
  const token = url.searchParams.get('token');
  const since = Number(url.searchParams.get('since') || -1);
  try {
    let state: any = await getGame(params.id);
    if (!state) return json({ error: 'Partida no encontrada' }, 404);
    if (advanceBots(state)) {
      state = (await updateGame(params.id, (s: any) => advanceBots(s) || s)) || state;
    }
    if (state.version === since) return json({ unchanged: true, version: state.version });
    return json({ view: viewFor(state, seatOf(state, token)) });
  } catch (e: any) {
    return json({ error: e.message }, 500);
  }
}

export async function POST(req: Request, { params }: { params: { id: string } }) {
  try {
    const body = await req.json();
    if (body.join) {
      const token = body.token || randomBytes(18).toString('base64url');
      const saved: any = await updateGame(params.id, (s: any) =>
        joinGame(s, { name: String(body.join.name || '').slice(0, 24), token }).state
      );
      if (!saved) return json({ error: 'Partida no encontrada' }, 404);
      const seat = seatOf(saved, token);
      return json({ token, seat, view: viewFor(saved, seat) });
    }
    const current: any = await getGame(params.id);
    if (!current) return json({ error: 'Partida no encontrada' }, 404);
    const seat = seatOf(current, body.token);
    if (seat < 0) return json({ error: 'No estás sentado en esta mesa' }, 403);
    const saved = await updateGame(params.id, (s: any) => applyAction(s, seat, body.action));
    return json({ view: viewFor(saved, seat) });
  } catch (e: any) {
    return json({ error: e.message }, e instanceof GameError ? 400 : 500);
  }
}
