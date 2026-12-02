// Onde ficam as paredes de cada pessoa.
// - Sempre no navegador (IndexedDB): funciona sem login e sem internet.
// - Com login do Google: também na conta (API /api/paredes e /api/imagens), pra
//   abrir em outro aparelho. O navegador vira um cache; o que não subiu fica
//   marcado como pendente e sobe na próxima vez.
// Cada registro guarda a conta dona (sub do Google, ou '' sem login), então duas
// pessoas no mesmo navegador não se misturam.

const fa = () => window.FaLogin ?? null;
export const conta = () => fa()?.usuario()?.sub ?? '';
export const logado = () => !!conta();

let dbP = null;
function idb() {
  dbP ??= new Promise((ok, falha) => {
    const r = indexedDB.open('simulador-parede', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('paredes', { keyPath: 'id' });
      r.result.createObjectStore('imagens', { keyPath: 'id' });
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => falha(r.error);
  });
  return dbP;
}

async function tx(loja, modo, fn) {
  const db = await idb();
  return new Promise((ok, falha) => {
    const t = db.transaction(loja, modo);
    const s = t.objectStore(loja);
    let saida;
    Promise.resolve(fn(s)).then((v) => { saida = v; });
    t.oncomplete = () => ok(saida);
    t.onerror = () => falha(t.error);
    t.onabort = () => falha(t.error);
  });
}
const pedido = (r) => new Promise((ok, falha) => { r.onsuccess = () => ok(r.result); r.onerror = () => falha(r.error); });
const ler = (loja, id) => tx(loja, 'readonly', (s) => pedido(s.get(id)));
const gravar = (loja, v) => tx(loja, 'readwrite', (s) => { s.put(v); });
const apagarLocal = (loja, id) => tx(loja, 'readwrite', (s) => { s.delete(id); });
const todos = (loja) => tx(loja, 'readonly', (s) => pedido(s.getAll()));

async function api(caminho, init = {}) {
  const r = await fa().fetch(`/api/${caminho}`, init);
  if (!r.ok) {
    let msg = r.statusText;
    try { msg = (await r.json()).erro || msg; } catch {}
    const e = new Error(msg);
    e.status = r.status;
    throw e;
  }
  return r;
}

export const novoId = () => crypto.randomUUID();

/** Paredes desta conta (ou do navegador, sem login), as mais recentes primeiro. */
export async function listar() {
  const c = conta();
  const locais = (await todos('paredes')).filter((p) => p.conta === c);
  const porId = new Map(locais.map((p) => [p.id, { id: p.id, nome: p.nome, em: p.atualizado }]));
  if (c) {
    try {
      const { paredes } = await (await api('paredes')).json();
      for (const p of paredes) if (!porId.has(p.id)) porId.set(p.id, { id: p.id, nome: p.nome, em: Date.parse(p.atualizado_em) });
    } catch (e) {
      console.warn('sem a lista da conta agora:', e.message);
    }
  }
  return [...porId.values()].sort((a, b) => b.em - a.em);
}

/** Dados de uma parede: do navegador, ou da conta se lá estiver mais novo. */
export async function abrir(id) {
  const c = conta();
  const local = await ler('paredes', id);
  if (local && local.conta !== c) return null;
  if (c && !local?.pendente) {
    try {
      const r = await (await api(`paredes/${id}`)).json();
      const remotoEm = Date.parse(r.atualizado_em);
      if (!local || remotoEm > (local.remotoEm ?? 0)) {
        const rec = { id, conta: c, nome: r.nome, dados: r.dados, atualizado: remotoEm, remotoEm, pendente: false };
        await gravar('paredes', rec);
        return rec;
      }
    } catch (e) {
      if (e.status === 404 && !local) return null;
      if (e.status !== 404) console.warn('abrindo do navegador:', e.message);
    }
  }
  return local ?? null;
}

const filas = new Map();

/** Guarda (no navegador na hora; na conta com um respiro, pra não mandar a cada arrasto). */
export async function salvar(id, nome, dados) {
  const c = conta();
  const antes = await ler('paredes', id);
  await gravar('paredes', { ...antes, id, conta: c, nome, dados, atualizado: Date.now(), pendente: !!c });
  if (!c) return;
  clearTimeout(filas.get(id));
  filas.set(id, setTimeout(() => { filas.delete(id); subirParede(id).catch(() => {}); }, 1500));
}

/** Manda já o que estiver esperando o respiro (antes de trocar de parede, por exemplo). */
export async function descarregar() {
  const ids = [...filas.keys()];
  for (const id of ids) { clearTimeout(filas.get(id)); filas.delete(id); }
  await Promise.all(ids.map((id) => subirParede(id).catch(() => {})));
}

async function subirParede(id) {
  const rec = await ler('paredes', id);
  if (!rec || !rec.conta || rec.conta !== conta()) return;
  const r = await (await api(`paredes/${id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ nome: rec.nome, dados: rec.dados }),
  })).json();
  const agora = await ler('paredes', id);
  // só limpa o "pendente" se ninguém mexeu enquanto subia
  if (agora && agora.atualizado === rec.atualizado) await gravar('paredes', { ...agora, pendente: false, remotoEm: Date.parse(r.atualizado_em) });
}

async function subirImagem(id) {
  const rec = await ler('imagens', id);
  if (!rec || !rec.conta || rec.conta !== conta() || !rec.pendente) return;
  await api(`imagens/${id}?parede=${encodeURIComponent(rec.parede)}&mime=${encodeURIComponent(rec.blob.type || 'image/jpeg')}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/octet-stream' },
    body: rec.blob,
  });
  await gravar('imagens', { ...rec, pendente: false });
}

/** Guarda uma imagem (foto da parede ou de um quadro). A parede precisa existir antes na conta. */
export async function guardarImagem(id, blob, parede) {
  const c = conta();
  await gravar('imagens', { id, blob, parede, conta: c, pendente: !!c });
  if (!c) return;
  await descarregar();
  await subirParede(parede).catch(() => {});
  await subirImagem(id).catch((e) => console.warn('imagem fica pendente:', e.message));
}

const urls = new Map();
/** URL (blob:) pra mostrar uma imagem guardada; busca na conta se não estiver no navegador. */
export async function urlDaImagem(id, parede = null) {
  if (urls.has(id)) return urls.get(id);
  let rec = await ler('imagens', id);
  if (!rec && logado()) {
    const blob = await (await api(`imagens/${id}`)).blob();
    rec = { id, blob, parede, conta: conta(), pendente: false };
    await gravar('imagens', rec);
  }
  if (!rec) throw new Error('imagem não encontrada');
  const u = URL.createObjectURL(rec.blob);
  urls.set(id, u);
  return u;
}

export async function blobDaImagem(id, parede = null) {
  const rec = await ler('imagens', id);
  if (rec) return rec.blob;
  if (!logado()) return null;
  await urlDaImagem(id, parede);
  return (await ler('imagens', id))?.blob ?? null;
}

export async function apagarImagem(id) {
  const rec = await ler('imagens', id);
  await apagarLocal('imagens', id);
  if (rec?.conta && rec.conta === conta()) await api(`imagens/${id}`, { method: 'DELETE' }).catch(() => {});
}

/** Apaga a parede e as imagens dela (no navegador e na conta). */
export async function apagar(id) {
  clearTimeout(filas.get(id)); filas.delete(id);
  const rec = await ler('paredes', id);
  const imgs = (await todos('imagens')).filter((i) => i.parede === id);
  for (const i of imgs) await apagarLocal('imagens', i.id);
  await apagarLocal('paredes', id);
  if (conta() && (!rec || rec.conta === conta())) await api(`paredes/${id}`, { method: 'DELETE' }).catch(() => {});
}

/**
 * Depois de entrar com o Google: as paredes feitas sem login neste navegador
 * passam pra conta, e o que ficou pendente sobe.
 */
export async function sincronizar() {
  const c = conta();
  if (!c) return 0;
  let adotadas = 0;
  for (const p of await todos('paredes')) {
    if (p.conta === '') { await gravar('paredes', { ...p, conta: c, pendente: true }); adotadas++; }
  }
  for (const i of await todos('imagens')) {
    if (i.conta === '') await gravar('imagens', { ...i, conta: c, pendente: true });
  }
  for (const p of await todos('paredes')) if (p.conta === c && p.pendente) await subirParede(p.id).catch(() => {});
  for (const i of await todos('imagens')) if (i.conta === c && i.pendente) await subirImagem(i.id).catch(() => {});
  return adotadas;
}

/** Quantas coisas ainda não subiram pra conta (pra mostrar "salvando…"). */
export async function pendentes() {
  const c = conta();
  if (!c) return 0;
  const p = (await todos('paredes')).filter((x) => x.conta === c && x.pendente).length;
  const i = (await todos('imagens')).filter((x) => x.conta === c && x.pendente).length;
  return p + i;
}
