// Confere, NO SERVIDOR de um app, o token do login com Google da vitrine.
// Copie este arquivo pro projeto (Node 18+, sem dependência). Ver docs/login.md.
//
//   import { usuarioDoPedido } from './verificar-login.mjs'
//   const u = await usuarioDoPedido(req.headers.authorization, 'https://meuapp-fabio-araujo.vercel.app')
//   // u = { sub, email, nome, foto, amr } ou lança erro (responda 401)
//
import { createPublicKey, verify } from 'node:crypto'

const HUB = 'https://fabio-araujo.vercel.app'
let cache = { chaves: null, em: 0 }

async function chaves() {
  if (cache.chaves && Date.now() - cache.em < 3_600_000) return cache.chaves
  const r = await fetch(`${HUB}/.well-known/jwks.json`)
  if (!r.ok) throw new Error(`jwks ${r.status}`)
  const { keys } = await r.json()
  cache = { chaves: new Map(keys.map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })])), em: Date.now() }
  return cache.chaves
}

const json = (b64) => JSON.parse(Buffer.from(b64, 'base64url').toString('utf8'))

/** Confere assinatura (Ed25519), emissor, público (= origem do app) e validade. */
export async function verificarToken(token, origemDoApp) {
  const [cabeca, corpo, assinatura] = String(token).split('.')
  if (!cabeca || !corpo || !assinatura) throw new Error('token malformado')
  const h = json(cabeca)
  if (h.alg !== 'EdDSA') throw new Error('algoritmo')
  let chave = (await chaves()).get(h.kid)
  if (!chave) {
    cache.em = 0 // chave nova na vitrine? busca de novo uma vez
    chave = (await chaves()).get(h.kid)
  }
  if (!chave) throw new Error('chave desconhecida')
  if (!verify(null, Buffer.from(`${cabeca}.${corpo}`), chave, Buffer.from(assinatura, 'base64url'))) throw new Error('assinatura')
  const d = json(corpo)
  if (d.iss !== HUB) throw new Error('emissor')
  if (d.aud !== origemDoApp) throw new Error('público')
  if (!(d.exp > Date.now() / 1000)) throw new Error('vencido')
  return { sub: d.sub, email: d.email, nome: d.nome, foto: d.foto, amr: d.amr }
}

/** Lê "Authorization: Bearer <token>" e devolve o usuário (ou lança). */
export async function usuarioDoPedido(authorization, origemDoApp) {
  const m = /^Bearer\s+(.+)$/i.exec(authorization ?? '')
  if (!m) throw new Error('sem token')
  return verificarToken(m[1], origemDoApp)
}
