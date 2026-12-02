// Persistencia de El Culo: cartas en culo_cards y partidas en culo_games.
import { sql, usingDatabase, makeGameStore } from '@/lib/db/gameStore';
import defaultCards from './cards';

export { usingDatabase };

export async function ensureCuloCards() {
  if (!sql) return;
  await sql(`CREATE TABLE IF NOT EXISTS culo_cards (
    id text PRIMARY KEY,
    suit text NOT NULL,
    number integer NOT NULL,
    tone text NOT NULL,
    title text NOT NULL,
    text text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM culo_cards`;
  if (count === 0) {
    for (const c of defaultCards) {
      await sql`INSERT INTO culo_cards (id, suit, number, tone, title, text)
        VALUES (${`${c.suit}-${c.number}`}, ${c.suit}, ${c.number}, ${c.tone}, ${c.title}, ${c.text})
        ON CONFLICT (id) DO NOTHING`;
    }
  }
}

const store = makeGameStore({ table: 'culo_games', ensure: ensureCuloCards });
export const { getGame, insertGame, saveGame, updateGame } = store;

export async function getCards() {
  if (!sql) return defaultCards.map(c => ({ id: `${c.suit}-${c.number}`, ...c }));
  await store.ensureReady();
  return sql`SELECT id, suit, number, tone, title, text FROM culo_cards ORDER BY suit, number`;
}
