// Almacenamiento común de partidas para los juegos de Nachitos.
//  - Con DATABASE_URL / POSTGRES_URL (Neon): tabla <game>_games con el estado
//    en JSONB y una versión para concurrencia optimista.
//  - Sin base de datos: memoria del proceso (solo desarrollo local).
import { neon } from '@neondatabase/serverless';

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
export const usingDatabase = !!url;
const rawSql = url ? neon(url) : null;

// Reintentos ante cortes de red puntuales ("fetch failed", timeouts…)
const isTransient = (e) => /fetch failed|ECONNRESET|ETIMEDOUT|socket|network|Error connecting/i.test(String(e?.message || e));
// Neon suspende la base tras unos minutos sin uso: la primera conexión puede
// fallar mientras despierta, así que se reintenta con espera creciente (~4 s).
const withRetry = async (fn, tries = 6) => {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); } catch (e) {
      last = e;
      if (!isTransient(e)) throw e;
      await new Promise(r => setTimeout(r, 200 * 2 ** Math.min(i, 3)));
    }
  }
  throw last;
};

// Mismo uso que el cliente de Neon (tagged template o sql(texto, params)), con reintentos
export const sql = rawSql
  ? (first, ...rest) => withRetry(() => rawSql(first, ...rest))
  : null;

const memory = globalThis.__croquetasGames || (globalThis.__croquetasGames = new Map());

/**
 * @param {object} o
 * @param {string} o.table     nombre de la tabla de partidas (p.ej. 'culo_games')
 * @param {() => Promise<void>} [o.ensure]  crea tablas / siembra contenido
 */
export function makeGameStore({ table, ensure }) {
  if (!/^[a-z_]+$/.test(table)) throw new Error('Nombre de tabla no válido');
  const mem = memory.get(table) || new Map();
  memory.set(table, mem);
  let ready = null;

  const ensureReady = async () => {
    if (!sql) return;
    if (!ready) {
      ready = (async () => {
        await sql(`CREATE TABLE IF NOT EXISTS ${table} (
          id text PRIMARY KEY,
          state jsonb NOT NULL,
          version integer NOT NULL DEFAULT 0,
          created_at timestamptz NOT NULL DEFAULT now(),
          updated_at timestamptz NOT NULL DEFAULT now()
        )`);
        await sql(`CREATE INDEX IF NOT EXISTS ${table}_updated_idx ON ${table} (updated_at DESC)`);
        if (ensure) await ensure();
      })().catch((e) => { ready = null; throw e; });
    }
    return ready;
  };

  const getGame = async (id) => {
    if (!sql) {
      const g = mem.get(id);
      return g ? structuredClone(g) : null;
    }
    await ensureReady();
    const rows = await sql(`SELECT state, version FROM ${table} WHERE id = $1`, [id]);
    if (!rows.length) return null;
    return { ...rows[0].state, version: rows[0].version };
  };

  const insertGame = async (state) => {
    const s = { ...state, version: 1, updatedAt: Date.now() };
    if (!sql) {
      mem.set(s.id, structuredClone(s));
      return s;
    }
    await ensureReady();
    await sql(`INSERT INTO ${table} (id, state, version) VALUES ($1, $2::jsonb, 1)`, [s.id, JSON.stringify(s)]);
    return s;
  };

  const saveGame = async (state, expectedVersion) => {
    const s = { ...state, version: expectedVersion + 1, updatedAt: Date.now() };
    if (!sql) {
      const current = mem.get(s.id);
      if (!current || current.version !== expectedVersion) return null;
      mem.set(s.id, structuredClone(s));
      return s;
    }
    const rows = await sql(
      `UPDATE ${table} SET state = $1::jsonb, version = $2, updated_at = now()
       WHERE id = $3 AND version = $4 RETURNING version`,
      [JSON.stringify(s), s.version, s.id, expectedVersion]
    );
    return rows.length ? s : null;
  };

  /** Lee, transforma y guarda, con reintentos si otro jugador escribió antes. */
  const updateGame = async (id, transform, retries = 5) => {
    for (let attempt = 0; attempt < retries; attempt++) {
      const current = await getGame(id);
      if (!current) return null;
      const next = transform(current);
      if (!next || next === current) return current;
      const saved = await saveGame(next, current.version);
      if (saved) return saved;
    }
    throw new Error('Conflicto guardando la partida, inténtalo de nuevo.');
  };

  return { getGame, insertGame, saveGame, updateGame, ensureReady };
}
