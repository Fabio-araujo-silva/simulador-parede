// Postgres (Neon) das paredes de quem entra com Google. Sem login nada vem pra cá:
// tudo fica no navegador da pessoa (IndexedDB).
import pg from 'pg';

pg.types.setTypeParser(20, (v) => Number(v)); // BIGINT/COUNT(*) como número

const MIGRACAO = `
CREATE TABLE IF NOT EXISTS usuarios (
  id SERIAL PRIMARY KEY,
  sub TEXT UNIQUE NOT NULL,
  email TEXT,
  nome TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now(),
  ultimo_acesso TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS paredes (
  id TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  nome TEXT NOT NULL,
  dados JSONB NOT NULL,
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS paredes_usuario ON paredes(usuario_id, atualizado_em DESC);
CREATE TABLE IF NOT EXISTS imagens (
  id TEXT PRIMARY KEY,
  usuario_id INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
  parede_id TEXT NOT NULL REFERENCES paredes(id) ON DELETE CASCADE,
  mime TEXT NOT NULL,
  tamanho INTEGER NOT NULL,
  bytes BYTEA NOT NULL,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS imagens_usuario ON imagens(usuario_id);
`;

let pool = null;
let pronto = null;

export function banco() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL não configurada');
  pool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL,
    max: Number(process.env.PAREDE_PG_CONEXOES) || 3,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
    ssl: /sslmode=disable/.test(process.env.DATABASE_URL) ? false : { rejectUnauthorized: true },
  });
  pronto ??= pool.query(MIGRACAO).catch((e) => { pronto = null; throw e; });
  return pronto.then(() => pool);
}
