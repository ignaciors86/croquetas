// Persistencia de Cartas contra la Humanidad: cah_cards + cah_games.
import { sql, usingDatabase, makeGameStore } from '@/lib/db/gameStore';
import { BLACK, WHITE } from './cards';

export { usingDatabase };

const seedRows = () => [
  ...BLACK.map(([text, pick], i) => ({ id: `b${String(i + 1).padStart(3, '0')}`, color: 'black', text, pick })),
  ...WHITE.map((text, i) => ({ id: `w${String(i + 1).padStart(3, '0')}`, color: 'white', text, pick: 0 })),
];

export async function ensureCahCards() {
  if (!sql) return;
  await sql(`CREATE TABLE IF NOT EXISTS cah_cards (
    id text PRIMARY KEY,
    color text NOT NULL CHECK (color IN ('black', 'white')),
    text text NOT NULL,
    pick integer NOT NULL DEFAULT 0,
    active boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`);
  const [{ count }] = await sql`SELECT count(*)::int AS count FROM cah_cards`;
  if (count === 0) {
    for (const c of seedRows()) {
      await sql`INSERT INTO cah_cards (id, color, text, pick) VALUES (${c.id}, ${c.color}, ${c.text}, ${c.pick})
        ON CONFLICT (id) DO NOTHING`;
    }
  }
}

const store = makeGameStore({ table: 'cah_games', ensure: ensureCahCards });
export const { getGame, insertGame, saveGame, updateGame } = store;

export async function getCards() {
  if (!sql) return seedRows();
  await store.ensureReady();
  return sql`SELECT id, color, text, pick FROM cah_cards WHERE active ORDER BY id`;
}

export { seedRows };
