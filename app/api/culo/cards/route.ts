import { NextResponse } from 'next/server';
import { getCards, usingDatabase } from '@/lib/culo/store';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET() {
  try {
    const cards = await getCards();
    return NextResponse.json({ cards, source: usingDatabase ? 'neon' : 'memory' });
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}
