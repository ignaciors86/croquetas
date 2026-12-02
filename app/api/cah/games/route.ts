import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { createGame, viewFor } from '@/lib/cah/engine';
import { getCards, insertGame } from '@/lib/cah/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const newId = () => randomBytes(5).toString('base64url').replace(/[-_]/g, 'x').slice(0, 7).toLowerCase();

export async function POST(req: Request) {
  try {
    const { name, target } = await req.json().catch(() => ({}));
    const rows: any[] = await getCards();
    const cards = {
      black: rows.filter((c) => c.color === 'black').map((c) => ({ id: c.id, pick: c.pick })),
      white: rows.filter((c) => c.color === 'white').map((c) => ({ id: c.id })),
    };
    const token = randomBytes(18).toString('base64url');
    const state = createGame({
      id: newId(),
      hostName: String(name || 'Anfitrión').slice(0, 24),
      hostToken: token,
      cards,
      target: Number(target) || 5,
    });
    const saved = await insertGame(state);
    return NextResponse.json({ gameId: saved.id, token, seat: 0, view: viewFor(saved, 0) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
