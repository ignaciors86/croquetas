// Persistencia de El Culo.
//  - Con DATABASE_URL (Neon): tablas culo_cards y culo_games (estado JSONB +
//    versión para concurrencia optimista).
//  - Sin DATABASE_URL: memoria del proceso (solo para desarrollo local).
import { neon } from '@neondatabase/serverless';
import defaultCards from './cards';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export const usingDatabase = !!url;
const sql = url ? neon(url) : null;

let schemaReady = null;

export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS culo_cards (
    id text PRIMARY KEY,
    suit text NOT NULL,
    number integer NOT NULL,
    tone text NOT NULL,
    title text NOT NULL,
    text text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS culo_games (
    id text PRIMARY KEY,
    state jsonb NOT NULL,
    version integer NOT NULL DEFAULT 0,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
  )`,
  `CREATE INDEX IF NOT EXISTS culo_games_updated_idx ON culo_games (updated_at DESC)`,
];

async function ensureSchema() {
  if (!sql) return;
  if (!schemaReady) {
    schemaReady = (async () => {
      for (const statement of SCHEMA) await sql(statement);
      const [{ count }] = await sql`SELECT count(*)::int AS count FROM culo_cards`;
      if (count === 0) await seedCards();
    })().catch((e) => { schemaReady = null; throw e; });
  }
  return schemaReady;
}

export async function seedCards(cards = defaultCards, { overwrite = false } = {}) {
  if (!sql) return;
  for (const c of cards) {
    const id = `${c.suit}-${c.number}`;
    if (overwrite) {
      await sql`INSERT INTO culo_cards (id, suit, number, tone, title, text)
        VALUES (${id}, ${c.suit}, ${c.number}, ${c.tone}, ${c.title}, ${c.text})
        ON CONFLICT (id) DO UPDATE SET tone = EXCLUDED.tone, title = EXCLUDED.title, text = EXCLUDED.text, updated_at = now()`;
    } else {
      await sql`INSERT INTO culo_cards (id, suit, number, tone, title, text)
        VALUES (${id}, ${c.suit}, ${c.number}, ${c.tone}, ${c.title}, ${c.text})
        ON CONFLICT (id) DO NOTHING`;
    }
  }
}

// --- Memoria (fallback) ---
const memory = globalThis.__culoMemory || (globalThis.__culoMemory = { games: new Map() });

export async function getCards() {
  if (!sql) return defaultCards.map(c => ({ id: `${c.suit}-${c.number}`, ...c }));
  await ensureSchema();
  return sql`SELECT id, suit, number, tone, title, text FROM culo_cards ORDER BY suit, number`;
}

export async function getGame(id) {
  if (!sql) {
    const g = memory.games.get(id);
    return g ? structuredClone(g) : null;
  }
  await ensureSchema();
  const rows = await sql`SELECT state, version FROM culo_games WHERE id = ${id}`;
  if (!rows.length) return null;
  return { ...rows[0].state, version: rows[0].version };
}

export async function insertGame(state) {
  const s = { ...state, version: 1, updatedAt: Date.now() };
  if (!sql) {
    memory.games.set(s.id, structuredClone(s));
    return s;
  }
  await ensureSchema();
  await sql`INSERT INTO culo_games (id, state, version) VALUES (${s.id}, ${JSON.stringify(s)}::jsonb, 1)`;
  return s;
}

/** Guarda si nadie lo ha cambiado desde expectedVersion. Devuelve el estado guardado o null si hubo conflicto. */
export async function saveGame(state, expectedVersion) {
  const s = { ...state, version: expectedVersion + 1, updatedAt: Date.now() };
  if (!sql) {
    const current = memory.games.get(s.id);
    if (!current || current.version !== expectedVersion) return null;
    memory.games.set(s.id, structuredClone(s));
    return s;
  }
  const rows = await sql`UPDATE culo_games
    SET state = ${JSON.stringify(s)}::jsonb, version = ${s.version}, updated_at = now()
    WHERE id = ${s.id} AND version = ${expectedVersion}
    RETURNING version`;
  return rows.length ? s : null;
}

/** Lee, aplica una transformación y guarda con reintentos ante conflictos. */
export async function updateGame(id, transform, retries = 4) {
  for (let attempt = 0; attempt < retries; attempt++) {
    const current = await getGame(id);
    if (!current) return null;
    const next = transform(current);
    if (!next || next === current) return current;
    const saved = await saveGame(next, current.version);
    if (saved) return saved;
  }
  throw new Error('Conflicto guardando la partida, inténtalo de nuevo.');
}
