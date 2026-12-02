import { NextResponse } from 'next/server';
import { randomBytes } from 'crypto';
import { createGame, viewFor } from '@/lib/culo/engine';
import { insertGame } from '@/lib/culo/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const newId = () => randomBytes(5).toString('base64url').replace(/[-_]/g, 'x').slice(0, 7).toLowerCase();

// Crear partida: el creador ocupa el asiento 0, el resto son bots hasta que
// alguien se una con el enlace/QR.
export async function POST(req: Request) {
  try {
    const { name, seats } = await req.json().catch(() => ({}));
    const token = randomBytes(18).toString('base64url');
    const state = createGame({ id: newId(), hostName: String(name || 'Anfitrión').slice(0, 24), hostToken: token, seatCount: Number(seats) || undefined });
    const saved = await insertGame(state);
    return NextResponse.json({ gameId: saved.id, token, seat: 0, view: viewFor(saved, 0) });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
