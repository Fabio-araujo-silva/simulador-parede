// API de verdade + Postgres em memória (PGlite) + tokens assinados como a vitrine assina.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { generateKeyPairSync, sign } from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const APP = 'https://quadros-fabio-araujo.vercel.app';
const HUB = 'https://fabio-araujo.vercel.app';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const jwk = publicKey.export({ format: 'jwk' });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
function token(sub, email, aud = APP) {
  const agora = Math.floor(Date.now() / 1000);
  const corpo = `${b64({ alg: 'EdDSA', typ: 'JWT', kid: 'teste' })}.${b64({ iss: HUB, aud, sub, email, nome: email.split('@')[0], iat: agora, exp: agora + 3600, amr: 'google' })}`;
  return `${corpo}.${sign(null, Buffer.from(corpo), privateKey).toString('base64url')}`;
}
const fetchDeVerdade = globalThis.fetch;
globalThis.fetch = async (url, init) =>
  String(url) === `${HUB}/.well-known/jwks.json`
    ? new Response(JSON.stringify({ keys: [{ ...jwk, kid: 'teste', alg: 'EdDSA' }] }))
    : fetchDeVerdade(url, init);

let pglite, socket, servidor, base;
before(async () => {
  pglite = await PGlite.create();
  const porta = 15_900 + Math.floor(Math.random() * 300);
  socket = new PGLiteSocketServer({ db: pglite, port: porta, maxConnections: 1 });
  await socket.start();
  process.env.DATABASE_URL = `postgres://postgres@127.0.0.1:${porta}/postgres?sslmode=disable`;
  process.env.PAREDE_PG_CONEXOES = '1';
  const { tratar } = await import('../servidor/api.js');
  servidor = http.createServer(tratar);
  await new Promise((ok) => servidor.listen(0, ok));
  base = `http://127.0.0.1:${servidor.address().port}`;
});
after(async () => {
  servidor?.close();
  const { banco } = await import('../servidor/banco.js');
  await (await banco()).end().catch(() => {});
  await socket?.stop();
  await pglite?.close();
});

async function api(caminho, { metodo = 'GET', tk, json, bytes } = {}) {
  const headers = { ...(tk ? { authorization: `Bearer ${tk}` } : {}) };
  let body;
  if (json !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
  if (bytes) { headers['content-type'] = 'application/octet-stream'; body = bytes; }
  // como na Vercel: o vercel.json reescreve /api/<x> pra /api/rota?caminho=<x>
  const r = await fetchDeVerdade(`${base}/api/rota?caminho=${caminho.replace('?', '&')}`, { method: metodo, headers, body });
  const tipo = r.headers.get('content-type') || '';
  return { status: r.status, tipo, cache: r.headers.get('cache-control'), corpo: tipo.includes('json') ? await r.json() : Buffer.from(await r.arrayBuffer()) };
}

const ANA = token('google:ana', 'ana@exemplo.com');
const BIA = token('google:bia', 'bia@exemplo.com');
const PAREDE = 'parede-0001-aaaa';
const dados = { versao: 1, wcm: 320, hcm: 270, chaoCm: 270, posters: [], layout: null };

test('saúde responde e rotas pedem login', async () => {
  assert.equal((await api('saude')).status, 200);
  assert.equal((await api('paredes')).status, 401);
  assert.equal((await api('paredes', { tk: token('google:x', 'x@y.z', 'https://outro.app') })).status, 401);
});

test('cria, lista e abre a própria parede', async () => {
  const r = await api(`paredes/${PAREDE}`, { metodo: 'PUT', tk: ANA, json: { nome: 'Sala', dados } });
  assert.equal(r.status, 200);
  const l = await api('paredes', { tk: ANA });
  assert.deepEqual(l.corpo.paredes.map((p) => p.nome), ['Sala']);
  const a = await api(`paredes/${PAREDE}`, { tk: ANA });
  assert.equal(a.corpo.dados.wcm, 320);
});

test('ninguém vê nem sobrescreve a parede dos outros', async () => {
  assert.equal((await api(`paredes/${PAREDE}`, { tk: BIA })).status, 404);
  assert.deepEqual((await api('paredes', { tk: BIA })).corpo.paredes, []);
  const r = await api(`paredes/${PAREDE}`, { metodo: 'PUT', tk: BIA, json: { nome: 'Roubada', dados } });
  assert.equal(r.status, 403);
  assert.equal((await api(`paredes/${PAREDE}`, { tk: ANA })).corpo.nome, 'Sala');
});

test('imagens: sobe, baixa só a dona, com cache privado', async () => {
  const jpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
  const img = 'imagem-0001-bbbb';
  assert.equal((await api(`imagens/${img}?parede=parede-nao-existe&mime=image/jpeg`, { metodo: 'PUT', tk: ANA, bytes: jpg })).status, 404);
  assert.equal((await api(`imagens/${img}?parede=${PAREDE}&mime=text/html`, { metodo: 'PUT', tk: ANA, bytes: jpg })).status, 415);
  assert.equal((await api(`imagens/${img}?parede=${PAREDE}&mime=image/jpeg`, { metodo: 'PUT', tk: ANA, bytes: jpg })).status, 200);
  const g = await api(`imagens/${img}`, { tk: ANA });
  assert.equal(g.status, 200);
  assert.equal(g.tipo, 'image/jpeg');
  assert.match(g.cache, /private/);
  assert.deepEqual(g.corpo, jpg);
  assert.equal((await api(`imagens/${img}`, { tk: BIA })).status, 404);
  assert.equal((await api(`imagens/${img}?parede=${PAREDE}&mime=image/jpeg`, { metodo: 'PUT', tk: BIA, bytes: jpg })).status, 404);
});

test('apagar a parede leva as imagens junto', async () => {
  assert.equal((await api(`paredes/${PAREDE}`, { metodo: 'DELETE', tk: ANA })).status, 200);
  assert.equal((await api('imagens/imagem-0001-bbbb', { tk: ANA })).status, 404);
  assert.deepEqual((await api('paredes', { tk: ANA })).corpo.paredes, []);
});

test('ids estranhos e rotas desconhecidas = 404', async () => {
  assert.equal((await api('paredes/../../etc', { tk: ANA })).status, 404);
  assert.equal((await api('paredes/ABC', { tk: ANA })).status, 404);
  assert.equal((await api('outra', { tk: ANA })).status, 404);
});
