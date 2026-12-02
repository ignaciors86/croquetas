// Crea las tablas de El Culo en Neon y siembra/actualiza las cartas.
//   npm run db:culo              -> crea tablas e inserta las cartas que falten
//   npm run db:culo -- --overwrite -> además sobrescribe textos ya existentes
// Lee DATABASE_URL de .env.local (o del entorno).
import { readFileSync, writeFileSync, existsSync } from 'fs';
import { tmpdir } from 'os';
import { join, dirname } from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import { neon } from '@neondatabase/serverless';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

for (const file of ['.env.local', '.env']) {
  const p = join(root, file);
  if (!existsSync(p)) continue;
  for (const line of readFileSync(p, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
}

const url = process.env.DATABASE_URL || process.env.POSTGRES_URL;
if (!url) {
  console.error('Falta DATABASE_URL. Ponla en .env.local (cadena de conexión de Neon).');
  process.exit(1);
}

// cards.js es ESM dentro de un paquete CommonJS: se importa desde una copia .mjs
const tmp = join(tmpdir(), `culo-cards-${Date.now()}.mjs`);
writeFileSync(tmp, readFileSync(join(root, 'lib/culo/cards.js'), 'utf8'));
const { default: cards } = await import(pathToFileURL(tmp).href);

const sql = neon(url);
const overwrite = process.argv.includes('--overwrite');

await sql`CREATE TABLE IF NOT EXISTS culo_cards (
  id text PRIMARY KEY, suit text NOT NULL, number integer NOT NULL, tone text NOT NULL,
  title text NOT NULL, text text NOT NULL, updated_at timestamptz NOT NULL DEFAULT now())`;
await sql`CREATE TABLE IF NOT EXISTS culo_games (
  id text PRIMARY KEY, state jsonb NOT NULL, version integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`;
await sql`CREATE INDEX IF NOT EXISTS culo_games_updated_idx ON culo_games (updated_at DESC)`;

let n = 0;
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
  n++;
}
const [{ count }] = await sql`SELECT count(*)::int AS count FROM culo_cards`;
console.log(`OK: ${n} cartas procesadas${overwrite ? ' (sobrescritas)' : ''}. Total en la tabla: ${count}.`);
