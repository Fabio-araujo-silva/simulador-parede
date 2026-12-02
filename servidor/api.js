// API das paredes salvas na conta (login com Google pela vitrine fabio-araujo).
//
//   GET    /api/saude
//   GET    /api/paredes                 → { paredes: [{ id, nome, atualizado_em }] }
//   GET    /api/paredes/<id>            → { id, nome, dados, atualizado_em }
//   PUT    /api/paredes/<id>            { nome, dados } → { ok, atualizado_em }
//   DELETE /api/paredes/<id>
//   PUT    /api/imagens/<id>?parede=<id>&mime=image/jpeg   (corpo = bytes)
//   GET    /api/imagens/<id>            → bytes
//   DELETE /api/imagens/<id>
//
// Cada pessoa só enxerga o que é dela: toda consulta filtra pelo usuário do token.
import { banco } from './banco.js';
import { usuarioDoPedido } from './verificar-login.mjs';

const APP = process.env.PAREDE_ORIGEM || 'https://quadros-fabio-araujo.vercel.app';
const ID = /^[a-z0-9-]{8,64}$/;
const MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const LIMITES = {
  paredes: 30,
  imagens: 400,
  bytesImagem: 4 * 1024 * 1024,
  bytesPorPessoa: 150 * 1024 * 1024,
  bytesDados: 256 * 1024,
};

class Erro extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

function responder(res, status, corpo, cabecalhos = {}) {
  res.statusCode = status;
  for (const [k, v] of Object.entries({ 'cache-control': 'no-store', ...cabecalhos })) res.setHeader(k, v);
  if (Buffer.isBuffer(corpo)) return res.end(corpo);
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(corpo));
}

async function lerCorpo(req, limite) {
  const partes = [];
  let total = 0;
  for await (const p of req) {
    total += p.length;
    if (total > limite) throw new Error('grande');
    partes.push(p);
  }
  return Buffer.concat(partes);
}

/** Quem está pedindo (cria/atualiza o registro). Sem token válido = 401. */
async function pessoa(req, db) {
  let u;
  try {
    u = await usuarioDoPedido(req.headers.authorization, APP);
  } catch {
    throw new Erro(401, 'entre com o Google');
  }
  const r = await db.query(
    `INSERT INTO usuarios (sub, email, nome) VALUES ($1, $2, $3)
     ON CONFLICT (sub) DO UPDATE SET email = EXCLUDED.email, nome = EXCLUDED.nome, ultimo_acesso = now()
     RETURNING id`,
    [u.sub, u.email ?? null, u.nome ?? null],
  );
  return r.rows[0].id;
}

async function paredes(req, res, db, uid, id) {
  if (!id) {
    if (req.method !== 'GET') throw new Erro(405, 'método');
    const r = await db.query('SELECT id, nome, atualizado_em FROM paredes WHERE usuario_id = $1 ORDER BY atualizado_em DESC', [uid]);
    return responder(res, 200, { paredes: r.rows });
  }
  if (req.method === 'GET') {
    const r = await db.query('SELECT id, nome, dados, atualizado_em FROM paredes WHERE id = $1 AND usuario_id = $2', [id, uid]);
    if (!r.rows[0]) throw new Erro(404, 'parede não encontrada');
    return responder(res, 200, r.rows[0]);
  }
  if (req.method === 'PUT') {
    let corpo;
    try {
      corpo = JSON.parse((await lerCorpo(req, LIMITES.bytesDados)).toString('utf8'));
    } catch (e) {
      throw new Erro(e.message === 'grande' ? 413 : 400, e.message === 'grande' ? 'dados grandes demais' : 'JSON inválido');
    }
    const nome = String(corpo?.nome ?? '').trim().slice(0, 80) || 'Minha parede';
    if (!corpo?.dados || typeof corpo.dados !== 'object') throw new Erro(400, 'faltam os dados');
    const n = await db.query('SELECT count(*) AS n FROM paredes WHERE usuario_id = $1 AND id <> $2', [uid, id]);
    if (n.rows[0].n >= LIMITES.paredes) throw new Erro(409, `limite de ${LIMITES.paredes} paredes`);
    const r = await db.query(
      `INSERT INTO paredes (id, usuario_id, nome, dados) VALUES ($1, $2, $3, $4)
       ON CONFLICT (id) DO UPDATE SET nome = EXCLUDED.nome, dados = EXCLUDED.dados, atualizado_em = now()
       WHERE paredes.usuario_id = EXCLUDED.usuario_id
       RETURNING atualizado_em`,
      [id, uid, nome, corpo.dados],
    );
    if (!r.rows[0]) throw new Erro(403, 'essa parede é de outra conta');
    return responder(res, 200, { ok: true, atualizado_em: r.rows[0].atualizado_em });
  }
  if (req.method === 'DELETE') {
    await db.query('DELETE FROM paredes WHERE id = $1 AND usuario_id = $2', [id, uid]);
    return responder(res, 200, { ok: true });
  }
  throw new Erro(405, 'método');
}

async function imagens(req, res, db, uid, id, busca) {
  if (!id) throw new Erro(404, 'rota');
  if (req.method === 'GET') {
    const r = await db.query('SELECT mime, bytes FROM imagens WHERE id = $1 AND usuario_id = $2', [id, uid]);
    if (!r.rows[0]) throw new Erro(404, 'imagem não encontrada');
    // id nunca muda de conteúdo: o navegador pode guardar, mas só pra esta pessoa
    return responder(res, 200, r.rows[0].bytes, { 'content-type': r.rows[0].mime, 'cache-control': 'private, max-age=31536000, immutable' });
  }
  if (req.method === 'PUT') {
    const parede = busca.get('parede') ?? '';
    const mime = busca.get('mime') ?? 'image/jpeg';
    if (!ID.test(parede)) throw new Erro(400, 'parede inválida');
    if (!MIMES.has(mime)) throw new Erro(415, 'só JPG, PNG ou WebP');
    const dono = await db.query('SELECT 1 FROM paredes WHERE id = $1 AND usuario_id = $2', [parede, uid]);
    if (!dono.rows[0]) throw new Erro(404, 'salve a parede antes das imagens');
    let bytes;
    try {
      bytes = await lerCorpo(req, LIMITES.bytesImagem);
    } catch {
      throw new Erro(413, 'imagem grande demais (até 4 MB)');
    }
    if (!bytes.length) throw new Erro(400, 'imagem vazia');
    const uso = await db.query('SELECT count(*) AS n, coalesce(sum(tamanho), 0) AS b FROM imagens WHERE usuario_id = $1 AND id <> $2', [uid, id]);
    if (uso.rows[0].n >= LIMITES.imagens || uso.rows[0].b + bytes.length > LIMITES.bytesPorPessoa) throw new Erro(409, 'sua conta chegou no limite de imagens');
    const r = await db.query(
      `INSERT INTO imagens (id, usuario_id, parede_id, mime, tamanho, bytes) VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (id) DO UPDATE SET parede_id = EXCLUDED.parede_id, mime = EXCLUDED.mime, tamanho = EXCLUDED.tamanho, bytes = EXCLUDED.bytes
       WHERE imagens.usuario_id = EXCLUDED.usuario_id
       RETURNING id`,
      [id, uid, parede, mime, bytes.length, bytes],
    );
    if (!r.rows[0]) throw new Erro(403, 'essa imagem é de outra conta');
    return responder(res, 200, { ok: true });
  }
  if (req.method === 'DELETE') {
    await db.query('DELETE FROM imagens WHERE id = $1 AND usuario_id = $2', [id, uid]);
    return responder(res, 200, { ok: true });
  }
  throw new Erro(405, 'método');
}

export async function tratar(req, res) {
  try {
    const url = new URL(req.url, 'http://local');
    const caminho = (url.searchParams.get('caminho') ?? url.pathname.replace(/^\/api\/?/, '')).replace(/^\/+|\/+$/g, '');
    const [recurso, id, ...resto] = caminho.split('/');
    if (resto.length || (id !== undefined && !ID.test(id))) throw new Erro(404, 'rota');
    if (recurso === 'saude') {
      let ok = false;
      try { await (await banco()).query('SELECT 1'); ok = true; } catch {}
      return responder(res, ok ? 200 : 503, { ok, banco: ok });
    }
    if (recurso !== 'paredes' && recurso !== 'imagens') throw new Erro(404, 'rota');
    const db = await banco();
    const uid = await pessoa(req, db);
    if (recurso === 'paredes') return await paredes(req, res, db, uid, id);
    return await imagens(req, res, db, uid, id, url.searchParams);
  } catch (e) {
    if (e instanceof Erro) return responder(res, e.status, { erro: e.message });
    console.error(e);
    return responder(res, 500, { erro: 'falha no servidor' });
  }
}
