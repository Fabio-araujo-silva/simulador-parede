// Simulador da parede: quadros na foto da parede, em tamanho real (cm).
// Tudo no "mundo" é medido em cm, com origem no canto superior esquerdo da foto
// endireitada; 1 cm = 1 px antes do zoom.
import * as armazem from './armazem.js';
import { abrirAssistente } from './assistente.js';
import { dpi as calcDpi, qualidade, tamanhoMaximo, tamanhoInicial } from './resolucao.js';

const $ = (s) => document.querySelector(s);
const fmt = (n, d = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const KEY = 'simulador-parede-v1';          // layout da parede de exemplo (o mesmo de antes)
const ULTIMA = 'simulador-parede:ultima';   // última parede aberta
const ALTURA_DOS_OLHOS = 150;               // centro dos quadros novos, em cm do chão

let PRESET;                 // parede de exemplo (preset/config.json)
let ATUAL = { tipo: 'exemplo' }; // ou { tipo: 'minha', id, nome, dados }
let CFG, ITEMS, BYID, PIVOT, BASE_AREA;
let S;                      // estado editável (persistido)
let sel = null;             // id selecionado
let Z = 1, panX = 0, panY = 0;  // view: px por cm e deslocamento
const minha = () => ATUAL.tipo === 'minha';

const defaults = () => ({
  G: 1, spacing: true, gx: 0, gy: 0, mode: 'todos', medidas: false, conjunto: false, regua: true, price: '',
  items: Object.fromEntries(ITEMS.map((it) => [it.id, { s: 1, dx: 0, dy: 0 }])),
});

function mesclar(saved) {
  const d = defaults();
  if (!saved) return d;
  return { ...d, ...saved, items: Object.fromEntries(ITEMS.map((it) => [it.id, { ...d.items[it.id], ...(saved.items || {})[it.id] }])) };
}

function carregarExemplo() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch {}
  return mesclar(saved);
}

let salvarDepois = null;
function persist() {
  if (!minha()) { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} return; }
  ATUAL.dados.layout = S;
  ATUAL.dados.posters = ITEMS.map(({ id, name, w, h, cx, cy, imgId, srcPx }) => ({ id, name, w, h, cx, cy, imgId, srcPx }));
  clearTimeout(salvarDepois);
  salvarDepois = setTimeout(() => {
    armazem.salvar(ATUAL.id, ATUAL.nome, ATUAL.dados).then(statusConta).catch((e) => toast(`Não consegui salvar: ${e.message}`));
  }, 400);
}

function recalcularBase() {
  BYID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
  BASE_AREA = ITEMS.reduce((a, it) => a + it.w * it.h, 0);
  if (minha()) { PIVOT = ATUAL.dados.pivo; return; }
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const it of ITEMS) {
    x0 = Math.min(x0, it.cx - it.w / 2); x1 = Math.max(x1, it.cx + it.w / 2);
    y0 = Math.min(y0, it.cy - it.h / 2); y1 = Math.max(y1, it.cy + it.h / 2);
  }
  PIVOT = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

// ---------- geometria (tudo em cm, origem no canto sup. esq. da foto) ----------
function geom(id) {
  const it = BYID[id], st = S.items[id];
  const k = S.spacing ? S.G : 1;
  const w = it.w * S.G * st.s, h = it.h * S.G * st.s;
  const cx = PIVOT.x + k * (it.cx - PIVOT.x) + st.dx + S.gx;
  const cy = PIVOT.y + k * (it.cy - PIVOT.y) + st.dy + S.gy;
  return { w, h, cx, cy, x: cx - w / 2, y: cy - h / 2 };
}
function groupBox() {
  if (!ITEMS.length) return null;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const it of ITEMS) { const g = geom(it.id); x0 = Math.min(x0, g.x); y0 = Math.min(y0, g.y); x1 = Math.max(x1, g.x + g.w); y1 = Math.max(y1, g.y + g.h); }
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}
const fromFloor = (y) => CFG.wall.floorCm - y;
function dpiInfo(id, w) {
  const it = BYID[id], d = calcDpi(it.srcPx[0], w);
  return { dpi: d, ...qualidade(d, it.ia) };
}

// ---------- DOM ----------
const world = $('#world'), stage = $('#stage');
let els = {};

function build() {
  const wall = $('#wall');
  wall.src = CFG.wall.img;
  wall.style.width = CFG.wall.wcm + 'px'; wall.style.height = CFG.wall.hcm + 'px';
  world.style.width = CFG.wall.wcm + 'px'; world.style.height = CFG.wall.hcm + 'px';
  world.style.setProperty('--cm', 1);
  world.querySelectorAll('.poster').forEach((e) => e.remove());
  $('#list').innerHTML = '';
  els = {};
  ITEMS.forEach((it, i) => {
    const d = document.createElement('div');
    d.className = 'poster' + (it.img ? '' : ' sem-imagem'); d.dataset.id = it.id;
    d.innerHTML = `${it.img ? `<img src="${esc(it.img)}" alt="" draggable="false">` : ''}<span class="tag"></span><span class="handle"></span>`;
    world.appendChild(d);
    els[it.id] = d;
    const b = document.createElement('button');
    b.dataset.id = it.id;
    const rotulo = minha() ? String(i + 1).padStart(2, '0') : it.id;
    b.innerHTML = `<span class="n">${esc(rotulo)} · ${esc(it.name)}</span><span class="s"></span>`;
    b.onclick = () => select(it.id, true);
    $('#list').appendChild(b);
  });
  // régua: do chão até o topo da foto, marca a cada 10 cm, número a cada 50
  const r = $('#ruler'), top = CFG.wall.floorCm;
  r.style.top = 0; r.style.height = Math.max(0, top) + 'px';
  let html = '';
  for (let c = 0; c <= top; c += 10) {
    const y = top - c, long = c % 50 === 0;
    html += `<div class="t" style="top:${y}px;width:${long ? 5 : 2.5}px"></div>`;
    if (long) html += `<div class="l" style="top:${y}px;left:6px">${c}</div>`;
  }
  r.innerHTML = html;

  // cabeçalho e partes que só valem pra parede de exemplo / pras suas
  $('#titulo').textContent = minha() ? ATUAL.nome : 'Parede de exemplo';
  $('#subtitulo').textContent = `${ITEMS.length} ${ITEMS.length === 1 ? 'quadro' : 'quadros'} · parede de ${fmt(CFG.wall.wcm / 100, 2)} × ${fmt(Math.min(CFG.wall.hcm, CFG.wall.floorCm) / 100, 2)} m · tamanho real em cm`;
  $('#exemploAviso').hidden = minha();
  $('#minhasAcoes').hidden = !minha();
  $('#ajustarParede').hidden = !minha() || !!ATUAL.dados?.exemplo;
  $('#vazio').hidden = ITEMS.length > 0;
  $('#selRemove').hidden = !minha();
  $('#resetAll').textContent = 'Restaurar padrão';
}

function render() {
  for (const it of ITEMS) {
    const g = geom(it.id), d = els[it.id];
    d.style.left = g.x + 'px'; d.style.top = g.y + 'px';
    d.style.width = g.w + 'px'; d.style.height = g.h + 'px';
    d.classList.toggle('sel', sel === it.id);
    d.querySelector('.tag').textContent = `${fmt(g.w)} × ${fmt(g.h)} cm`;
    const lb = $(`#list button[data-id="${it.id}"]`);
    lb.classList.toggle('on', sel === it.id);
    lb.querySelector('.s').textContent = `${fmt(g.w, 0)}×${fmt(g.h, 0)}`;
  }
  // totais
  let area = 0;
  for (const it of ITEMS) { const g = geom(it.id); area += g.w * g.h; }
  const gb = groupBox();
  if (gb) {
    const red = 1 - area / BASE_AREA;
    const redTxt = fmt(Math.abs(red) * 100);
    $('#sRed').textContent = redTxt === '0,0' ? '0%' : (red > 0 ? '−' : '+') + redTxt + '%';
    $('#sArea').textContent = fmt(area / 1e4, 2) + ' m²';
    $('#sBox').textContent = `${fmt(gb.w, 0)} × ${fmt(gb.h, 0)}`;
    $('#sTop').textContent = `${fmt(fromFloor(gb.y), 0)} cm`;
  } else {
    for (const s of ['#sRed', '#sArea', '#sBox', '#sTop']) $(s).textContent = '—';
  }
  const p = parseFloat(S.price);
  $('#cost').textContent = !gb ? '' : p > 0
    ? `Estimativa: R$ ${fmt(area / 1e4 * p, 2)} agora vs R$ ${fmt(BASE_AREA / 1e4 * p, 2)} no tamanho original (economia de R$ ${fmt((BASE_AREA - area) / 1e4 * p, 2)})`
    : 'Coloque o preço por m² do orçamento pra estimar o custo.';
  const box = $('#groupbox');
  if (gb) {
    Object.assign(box.style, { left: gb.x + 'px', top: gb.y + 'px', width: gb.w + 'px', height: gb.h + 'px', visibility: '' });
    box.querySelector('span').textContent = `conjunto ${fmt(gb.w, 0)} × ${fmt(gb.h, 0)} cm`;
  } else box.style.visibility = 'hidden';

  $('#gscale').value = S.G * 100; $('#gscaleN').value = +(S.G * 100).toFixed(1);
  document.querySelectorAll('#mode button').forEach((b) => b.classList.toggle('on', b.dataset.m === S.mode));
  $('#optSpacing').checked = S.spacing; $('#optMed').checked = S.medidas; $('#optBox').checked = S.conjunto; $('#optRuler').checked = S.regua;
  document.body.classList.toggle('medidas', S.medidas);
  document.body.classList.toggle('conjunto', S.conjunto);
  document.body.classList.toggle('regua', S.regua);
  if ($('#price') !== document.activeElement) $('#price').value = S.price;

  // quadro selecionado
  const card = $('#selcard'), guide = $('#guide');
  if (sel && BYID[sel]) {
    const it = BYID[sel], g = geom(sel), q = dpiInfo(sel, g.w);
    card.classList.add('on');
    $('#selImg').src = it.img || ''; $('#selName').textContent = it.name;
    $('#selId').textContent = minha() ? `entrou com ${fmt(it.w)} × ${fmt(it.h)} cm` : `#${it.id} · padrão ${fmt(it.w)} × ${fmt(it.h)} cm`;
    $('#selDims').textContent = `${fmt(g.w)} × ${fmt(g.h)} cm`;
    if (document.activeElement !== $('#selW')) $('#selW').value = g.w.toFixed(1);
    if (document.activeElement !== $('#selH')) $('#selH').value = g.h.toFixed(1);
    $('#selS').value = S.items[sel].s * 100; $('#selSN').textContent = fmt(S.items[sel].s * 100, 0) + '%';
    $('#selArea').textContent = `${fmt(g.w * g.h / 1e4, 3)} m² (${fmt(g.w * g.h / (it.w * it.h) * 100, 0)}% do ${minha() ? 'inicial' : 'padrão'})`;
    $('#selBottom').textContent = `${fmt(fromFloor(g.y + g.h))} cm do chão`;
    $('#selTop').textContent = `${fmt(fromFloor(g.y))} cm do chão`;
    $('#selDpi').innerHTML = `<span class="${q.cls}">${fmt(q.dpi, 0)} dpi · ${q.txt}</span>`;
    $('#selPx').textContent = `${it.srcPx[0]} × ${it.srcPx[1]} px`;
    const n = tamanhoMaximo(it.srcPx, 300), b = tamanhoMaximo(it.srcPx, 150);
    $('#selMax').textContent = `nítido até ${fmt(n.w, 0)} × ${fmt(n.h, 0)} · bom até ${fmt(b.w, 0)} × ${fmt(b.h, 0)} cm`;
    const yb = g.y + g.h;
    Object.assign(guide.style, { display: 'block', left: g.cx + 'px', top: yb + 'px', height: Math.max(0, CFG.wall.floorCm - yb) + 'px' });
    guide.querySelector('span').textContent = `${fmt(fromFloor(yb), 0)} cm até o chão`;
  } else { card.classList.remove('on'); guide.style.display = 'none'; }
  persist();
}

function applyView() {
  world.style.transform = `translate(${panX}px, ${panY}px) scale(${Z})`;
  world.style.setProperty('--z', Z);
}
function fitTo(x, y, w, h, pad = 0.04) {
  const r = stage.getBoundingClientRect();
  Z = Math.min(r.width / (w * (1 + 2 * pad)), r.height / (h * (1 + 2 * pad)));
  panX = r.width / 2 - (x + w / 2) * Z; panY = r.height / 2 - (y + h / 2) * Z;
  applyView();
}
const fitWall = () => fitTo(0, 0, CFG.wall.wcm, CFG.wall.hcm, 0.01);
const fitGroup = () => {
  const g = groupBox();
  if (!g) return fitWall();
  fitTo(g.x, g.y - 15, g.w, g.h + 15 + Math.max(0, CFG.wall.floorCm - g.y - g.h) * 0.25, 0.08);
};

function select(id, focus) {
  sel = id; render();
  if (focus && id) { const g = geom(id); const r = stage.getBoundingClientRect();
    const sx = g.cx * Z + panX, sy = g.cy * Z + panY;
    if (sx < 0 || sy < 0 || sx > r.width || sy > r.height) { panX = r.width / 2 - g.cx * Z; panY = r.height / 2 - g.cy * Z; applyView(); } }
}

// ---------- interação no palco ----------
const toCm = (e) => { const r = stage.getBoundingClientRect(); return { x: (e.clientX - r.left - panX) / Z, y: (e.clientY - r.top - panY) / Z }; };
let drag = null;
const toques = new Map(); // dois dedos = zoom de pinça

stage.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 && e.button !== 1) return;
  if (e.target.closest('#zoombar')) return;
  toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
  stage.setPointerCapture(e.pointerId);
  if (toques.size === 2) {
    const [a, b] = [...toques.values()];
    drag = { type: 'pinch', d0: Math.hypot(a.x - b.x, a.y - b.y), z0: Z, px: panX, py: panY, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
    return;
  }
  const handle = e.target.closest('.handle'), poster = e.target.closest('.poster');
  const p = toCm(e);
  if (handle && poster) {
    const id = poster.dataset.id, g = geom(id);
    drag = { type: 'resize', id, x0: g.x, y0: g.y, ratio: BYID[id].h / BYID[id].w, st: { ...S.items[id] }, g };
  } else if (poster && e.button === 0) {
    const id = poster.dataset.id;
    const mode = e.shiftKey ? (S.mode === 'todos' ? 'um' : 'todos') : S.mode;
    sel = id;
    drag = { type: 'move', id, mode, p0: p, gx: S.gx, gy: S.gy, dx: S.items[id].dx, dy: S.items[id].dy };
    render();
  } else {
    drag = { type: 'pan', cx: e.clientX, cy: e.clientY, px: panX, py: panY, moved: false };
    stage.classList.add('panning');
  }
});
stage.addEventListener('pointermove', (e) => {
  if (toques.has(e.pointerId)) toques.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (!drag) return;
  if (drag.type === 'pinch') {
    if (toques.size < 2) return;
    const [a, b] = [...toques.values()];
    const r = stage.getBoundingClientRect();
    const nz = Math.min(40, Math.max(0.3, drag.z0 * Math.hypot(a.x - b.x, a.y - b.y) / drag.d0));
    const mx = drag.mx - r.left, my = drag.my - r.top;
    panX = mx - (mx - drag.px) * nz / drag.z0; panY = my - (my - drag.py) * nz / drag.z0; Z = nz; applyView();
    return;
  }
  if (drag.type === 'pan') {
    panX = drag.px + e.clientX - drag.cx; panY = drag.py + e.clientY - drag.cy;
    if (Math.abs(e.clientX - drag.cx) + Math.abs(e.clientY - drag.cy) > 3) drag.moved = true;
    applyView(); return;
  }
  const p = toCm(e);
  if (drag.type === 'move') {
    const ddx = p.x - drag.p0.x, ddy = p.y - drag.p0.y;
    if (drag.mode === 'todos') { S.gx = drag.gx + ddx; S.gy = drag.gy + ddy; }
    else { S.items[drag.id].dx = drag.dx + ddx; S.items[drag.id].dy = drag.dy + ddy; }
  } else if (drag.type === 'resize') {
    // canto inferior direito acompanha o mouse, canto superior esquerdo fica parado
    const it = BYID[drag.id];
    const w = Math.max(p.x - drag.x0, (p.y - drag.y0) / drag.ratio, 5);
    S.items[drag.id].s = w / (it.w * S.G);
    const g0 = drag.g, h = w * drag.ratio;
    S.items[drag.id].dx = drag.st.dx + (drag.x0 + w / 2 - g0.cx);
    S.items[drag.id].dy = drag.st.dy + (drag.y0 + h / 2 - g0.cy);
  }
  render();
});
function fimDoToque(e) {
  toques.delete(e.pointerId);
  if (drag && drag.type === 'pinch') { if (toques.size === 0) drag = null; return; }
  if (drag && drag.type === 'pan' && !drag.moved && e.type === 'pointerup' && e.target.closest('#stage') && !e.target.closest('#zoombar')) { sel = null; render(); }
  drag = null; stage.classList.remove('panning');
}
stage.addEventListener('pointerup', fimDoToque);
stage.addEventListener('pointercancel', fimDoToque);
stage.addEventListener('wheel', (e) => {
  e.preventDefault();
  const r = stage.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
  const f = Math.exp(-e.deltaY * 0.0015), nz = Math.min(40, Math.max(0.3, Z * f));
  panX = mx - (mx - panX) * nz / Z; panY = my - (my - panY) * nz / Z; Z = nz; applyView();
}, { passive: false });
stage.addEventListener('dblclick', (e) => { if (!e.target.closest('.poster')) fitWall(); });
$('#zfit').onclick = fitWall;
$('#zgroup').onclick = fitGroup;

document.addEventListener('keydown', (e) => {
  if (e.target.matches('input, select, textarea') || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') { sel = null; render(); return; }
  const step = e.shiftKey ? 5 : 0.5;
  const d = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (!d || !ITEMS.length) return;
  e.preventDefault();
  if (S.mode === 'um' && sel) { S.items[sel].dx += d[0]; S.items[sel].dy += d[1]; }
  else { S.gx += d[0]; S.gy += d[1]; }
  render();
});

// ---------- controles ----------
function setG(v) { v = Math.min(120, Math.max(30, +v || 100)); S.G = v / 100; render(); }
$('#gscale').oninput = (e) => setG(e.target.value);
$('#gscaleN').onchange = (e) => setG(e.target.value);
document.querySelectorAll('#mode button').forEach((b) => b.onclick = () => { S.mode = b.dataset.m; render(); });
$('#optSpacing').onchange = (e) => { S.spacing = e.target.checked; render(); };
$('#optMed').onchange = (e) => { S.medidas = e.target.checked; render(); };
$('#optBox').onchange = (e) => { S.conjunto = e.target.checked; render(); };
$('#optRuler').onchange = (e) => { S.regua = e.target.checked; render(); };
$('#price').oninput = (e) => { S.price = e.target.value; render(); };

function setSelWidth(w) {
  if (!sel || !(w > 0)) return;
  S.items[sel].s = w / (BYID[sel].w * S.G);  // redimensiona mantendo o centro
  render();
}
$('#selW').onchange = (e) => setSelWidth(+e.target.value);
$('#selH').onchange = (e) => { if (sel) setSelWidth(+e.target.value * BYID[sel].w / BYID[sel].h); };
$('#selS').oninput = (e) => { if (sel) { S.items[sel].s = e.target.value / 100; render(); } };
$('#selReset').onclick = () => { if (sel) { S.items[sel] = { s: 1, dx: 0, dy: 0 }; render(); } };
$('#selClose').onclick = () => { sel = null; render(); };

/** Botão que pede um segundo clique em 3 s pra confirmar. */
function confirmarDuasVezes(botao, texto, acao) {
  let armado = null;
  botao.onclick = () => {
    if (!armado) {
      botao.dataset.texto = botao.textContent;
      botao.textContent = texto;
      armado = setTimeout(() => { armado = null; botao.textContent = botao.dataset.texto; }, 3000);
      return;
    }
    clearTimeout(armado); armado = null; botao.textContent = botao.dataset.texto;
    acao();
  };
}
confirmarDuasVezes($('#resetAll'), 'Clique de novo pra confirmar', () => { S = defaults(); sel = null; render(); fitGroup(); });
confirmarDuasVezes($('#selRemove'), 'Clique de novo pra tirar', () => removerQuadro(sel));
confirmarDuasVezes($('#apagarParede'), 'Clique de novo: apaga a parede e as fotos dela', () => apagarParede());

// ---------- baixar ----------
function baixar(href, nome) {
  const a = document.createElement('a');
  a.href = href; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
}

async function previewJpeg() {
  const wall = $('#wall');
  await wall.decode().catch(() => {});
  const W = wall.naturalWidth, H = wall.naturalHeight, k = W / CFG.wall.wcm;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  ctx.drawImage(wall, 0, 0, W, H);
  for (const it of ITEMS) {
    const g = geom(it.id), img = els[it.id].querySelector('img');
    ctx.save(); ctx.shadowColor = 'rgba(0,0,0,.35)'; ctx.shadowBlur = 1.4 * k; ctx.shadowOffsetY = 0.6 * k;
    if (img) ctx.drawImage(img, g.x * k, g.y * k, g.w * k, g.h * k);
    else { ctx.fillStyle = '#888'; ctx.fillRect(g.x * k, g.y * k, g.w * k, g.h * k); }
    ctx.restore();
  }
  return c.toDataURL('image/jpeg', 0.9);
}

function linhas() {
  const gb = groupBox();
  let area = 0;
  const rows = ITEMS.map((it, i) => {
    const g = geom(it.id); area += g.w * g.h;
    return { id: minha() ? String(i + 1).padStart(2, '0') : it.id, name: it.name, w: +g.w.toFixed(2), h: +g.h.toFixed(2), dpi: dpiInfo(it.id, g.w).dpi, top: fromFloor(g.y), left: g.x - gb.x };
  });
  return { rows, area, gb };
}

function leiame() {
  const { rows, area, gb } = linhas();
  const red = (1 - area / BASE_AREA) * 100;
  const L = [];
  L.push(`QUADROS DA PAREDE: ${(minha() ? ATUAL.nome : 'parede de exemplo').toUpperCase()}`);
  L.push(`Gerado no simulador da parede em ${new Date().toLocaleString('pt-BR')}`);
  L.push('');
  L.push(`Parede: ${fmt(CFG.wall.wcm)} × ${fmt(CFG.wall.hcm)} cm.`);
  L.push(`Escala geral: ${fmt(S.G * 100)}% (área total ${fmt(area / 1e4, 2)} m², ${red >= 0 ? 'redução' : 'aumento'} de ${fmt(Math.abs(red))}% de área).`);
  L.push(`Conjunto: ${fmt(gb.w)} × ${fmt(gb.h)} cm; topo do conjunto a ${fmt(fromFloor(gb.y))} cm do chão, base a ${fmt(fromFloor(gb.y + gb.h))} cm do chão.`);
  L.push('');
  L.push('TAMANHOS E ONDE PENDURAR');
  L.push('(posição = canto superior esquerdo do quadro; "da esquerda" é medido a partir da borda esquerda do conjunto)');
  L.push('');
  for (const r of rows) {
    L.push(`${r.id}  ${r.name}`);
    L.push(`    ${fmt(r.w)} × ${fmt(r.h)} cm  ·  ${fmt(r.w * r.h / 1e4, 3)} m²  ·  foto com ${fmt(r.dpi, 0)} dpi nesse tamanho`);
    L.push(`    topo a ${fmt(r.top)} cm do chão  ·  ${fmt(r.left)} cm da esquerda do conjunto`);
  }
  L.push('');
  L.push('TEXTO PRA GRÁFICA');
  L.push(`Preciso imprimir ${rows.length} ${rows.length === 1 ? 'quadro' : 'quadros'}, cada um no tamanho final de corte listado acima, em couché fosco 250 g (ou a gramatura mais próxima), corte reto. Total aproximado de ${fmt(area / 1e4, 2)} m².`);
  return L.join('\r\n');
}

const nomeArquivo = () => `${(minha() ? ATUAL.nome : 'parede de exemplo').replace(/[\\/:*?"<>|]+/g, ' ').trim()} - escala ${fmt(S.G * 100, 0)}pct`;
$('#baixarJpg').onclick = async () => {
  if (!ITEMS.length) return toast('Adicione um quadro primeiro.');
  baixar(await previewJpeg(), `${nomeArquivo()}.jpg`);
};
$('#baixarTxt').onclick = () => {
  if (!ITEMS.length) return toast('Adicione um quadro primeiro.');
  const url = URL.createObjectURL(new Blob(['﻿' + leiame()], { type: 'text/plain;charset=utf-8' }));
  baixar(url, `${nomeArquivo()}.txt`);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
};

// ---------- aviso rápido ----------
let toastT = null;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('on');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), 4200);
}

// ---------- suas paredes ----------
async function preencherParedes() {
  const lista = await armazem.listar();
  const s = $('#paredeSel');
  s.innerHTML = '';
  s.append(new Option('Parede de exemplo (12 pôsteres)', 'exemplo'));
  if (lista.length) {
    const g = document.createElement('optgroup');
    g.label = 'Suas paredes';
    for (const p of lista) g.append(new Option(p.nome, p.id));
    s.append(g);
  }
  s.append(new Option('+ Nova parede…', 'nova'));
  s.value = minha() ? ATUAL.id : 'exemplo';
  return lista;
}

async function abrirParede(id) {
  clearTimeout(salvarDepois);
  if (minha()) await armazem.salvar(ATUAL.id, ATUAL.nome, ATUAL.dados).catch(() => {});
  await armazem.descarregar();
  sel = null;
  if (id === 'exemplo') {
    ATUAL = { tipo: 'exemplo' };
    CFG = structuredClone(PRESET);
    ITEMS = CFG.items;
    recalcularBase();
    S = carregarExemplo();
  } else {
    const rec = await armazem.abrir(id);
    if (!rec) { toast('Não achei essa parede.'); return abrirParede('exemplo'); }
    const d = rec.dados;
    let img = PRESET.wall.img;
    if (!d.exemplo) {
      try { img = await armazem.urlDaImagem(d.paredeId, id); } catch { toast('A foto dessa parede não carregou (sem internet?).'); img = ''; }
    }
    const items = [];
    for (const p of d.posters ?? []) {
      let url = '';
      try { url = await armazem.urlDaImagem(p.imgId, id); } catch {}
      items.push({ ...p, img: url, ia: false });
    }
    ATUAL = { tipo: 'minha', id, nome: rec.nome, dados: d };
    CFG = { wall: { img, wcm: d.wcm, hcm: d.hcm, floorCm: d.chaoCm }, items };
    ITEMS = items;
    recalcularBase();
    S = mesclar(d.layout);
  }
  try { localStorage.setItem(ULTIMA, id); } catch {}
  $('#paredeSel').value = id;
  build(); render();
  fitWall();
  $('#wall').decode().catch(() => {}).then(() => fitWall());
}

async function novaParede() {
  const r = await abrirAssistente({});
  if (!r) { $('#paredeSel').value = minha() ? ATUAL.id : 'exemplo'; return; }
  const id = armazem.novoId();
  let dados;
  if (r.exemplo) {
    const w = PRESET.wall;
    dados = { versao: 1, exemplo: true, wcm: w.wcm, hcm: w.hcm, chaoCm: w.floorCm, chaoAcima: w.floorCm - w.hcm,
      pivo: { x: w.wcm / 2, y: Math.max(0, w.floorCm - ALTURA_DOS_OLHOS) }, posters: [], layout: null };
  } else {
    dados = { versao: 1, wcm: r.wcm, hcm: r.hcm, chaoAcima: r.chaoAcima, chaoCm: r.hcm + r.chaoAcima, cantos: r.cantos,
      fotoId: armazem.novoId(), fotoPx: r.fotoPx, paredeId: armazem.novoId(), paredePx: r.paredePx,
      pivo: { x: r.wcm / 2, y: Math.max(0, r.hcm + r.chaoAcima - ALTURA_DOS_OLHOS) }, posters: [], layout: null };
  }
  await armazem.salvar(id, r.nome, dados);
  await armazem.descarregar(); // na conta, a parede precisa existir antes das imagens
  if (!r.exemplo) {
    await armazem.guardarImagem(dados.paredeId, r.parede, id);
    await armazem.guardarImagem(dados.fotoId, r.foto, id);
  }
  await preencherParedes();
  await abrirParede(id);
  statusConta();
  toast('Parede criada. Agora adicione os seus quadros.');
}

async function ajustarParede() {
  if (!minha() || ATUAL.dados.exemplo) return;
  const d = ATUAL.dados, id = ATUAL.id;
  const foto = await armazem.blobDaImagem(d.fotoId, id).catch(() => null);
  if (!foto) return toast('Não achei a foto original dessa parede (sem internet?).');
  const r = await abrirAssistente({ editar: true, foto, cantos: d.cantos, wcm: d.wcm, hcm: d.hcm, chaoAcima: d.chaoAcima, nome: ATUAL.nome });
  if (!r) return;
  const velhas = [d.paredeId];
  // imagens nunca mudam de conteúdo com o mesmo id (o navegador guarda em cache): id novo
  const paredeId = armazem.novoId();
  let fotoId = d.fotoId;
  if (r.foto !== foto) { velhas.push(d.fotoId); fotoId = armazem.novoId(); }
  Object.assign(d, { wcm: r.wcm, hcm: r.hcm, chaoAcima: r.chaoAcima, chaoCm: r.hcm + r.chaoAcima, cantos: r.cantos, fotoPx: r.fotoPx, paredeId, paredePx: r.paredePx, fotoId });
  ATUAL.nome = r.nome;
  d.layout = S;
  await armazem.salvar(id, r.nome, d);
  await armazem.descarregar();
  await armazem.guardarImagem(paredeId, r.parede, id);
  if (r.foto !== foto) await armazem.guardarImagem(fotoId, r.foto, id);
  for (const v of velhas) await armazem.apagarImagem(v).catch(() => {});
  await preencherParedes();
  await abrirParede(id);
  toast('Parede ajustada.');
}

async function apagarParede() {
  if (!minha()) return;
  const id = ATUAL.id;
  clearTimeout(salvarDepois);
  ATUAL = { tipo: 'exemplo' };
  await armazem.apagar(id);
  await preencherParedes();
  await abrirParede('exemplo');
  toast('Parede apagada.');
}

/** Lê a foto de um quadro: tamanho original (pra resolução) e uma cópia leve pra mostrar. */
async function lerQuadro(arquivo) {
  const bmp = await createImageBitmap(arquivo);
  const srcPx = [bmp.width, bmp.height];
  const k = Math.min(1, 1400 / Math.max(...srcPx));
  const c = document.createElement('canvas');
  c.width = Math.round(srcPx[0] * k); c.height = Math.round(srcPx[1] * k);
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); // PNG transparente vira fundo branco, como no papel
  ctx.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  const blob = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.88));
  return { srcPx, blob };
}

async function adicionarQuadros(arquivos) {
  if (!minha() || !arquivos.length) return;
  const d = ATUAL.dados;
  let ultimo = null, falhas = 0;
  $('#addMsg').textContent = `Lendo ${arquivos.length} ${arquivos.length === 1 ? 'imagem' : 'imagens'}…`;
  for (const f of arquivos) {
    let q;
    try { q = await lerQuadro(f); } catch { falhas++; continue; }
    const id = armazem.novoId();
    const { w, h } = tamanhoInicial(q.srcPx);
    // o primeiro nasce no meio da parede, com o centro na altura dos olhos; os
    // seguintes, à direita do conjunto (ou numa fileira nova embaixo, se não couber)
    const gb = groupBox(), folga = 8;
    let cxDesejado = d.wcm / 2, cyDesejado = d.chaoCm - ALTURA_DOS_OLHOS;
    if (gb) {
      cxDesejado = gb.x + gb.w + folga + w / 2; cyDesejado = gb.y + gb.h / 2;
      if (cxDesejado + w / 2 > d.wcm) { cxDesejado = gb.x + w / 2; cyDesejado = gb.y + gb.h + folga + h / 2; }
    }
    cxDesejado = Math.min(d.wcm - w / 2, Math.max(w / 2, cxDesejado));
    cyDesejado = Math.min(CFG.wall.hcm - h / 2, Math.max(h / 2, cyDesejado));
    const it = { id, name: f.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Quadro', w, h, cx: cxDesejado, cy: cyDesejado, imgId: id, srcPx: q.srcPx, ia: false, img: '' };
    ITEMS.push(it);
    BYID[id] = it;
    // compensa a escala/deslocamento atuais: ele aparece exatamente onde e do tamanho que nasceu
    const k = S.spacing ? S.G : 1;
    S.items[id] = { s: 1 / S.G, dx: cxDesejado - PIVOT.x - k * (cxDesejado - PIVOT.x) - S.gx, dy: cyDesejado - PIVOT.y - k * (cyDesejado - PIVOT.y) - S.gy };
    persist();
    await armazem.salvar(ATUAL.id, ATUAL.nome, ATUAL.dados);
    await armazem.guardarImagem(id, q.blob, ATUAL.id);
    it.img = await armazem.urlDaImagem(id, ATUAL.id);
    ultimo = id;
  }
  recalcularBase();
  build();
  if (ultimo) select(ultimo, true); else render();
  $('#addMsg').textContent = falhas ? `${falhas} ${falhas === 1 ? 'arquivo não abriu' : 'arquivos não abriram'} (use JPG, PNG ou WebP).` : '';
  statusConta();
}

async function removerQuadro(id) {
  if (!minha() || !id || !BYID[id]) return;
  const it = BYID[id];
  ITEMS.splice(ITEMS.indexOf(it), 1);
  delete S.items[id];
  sel = null;
  recalcularBase();
  build(); render();
  await armazem.salvar(ATUAL.id, ATUAL.nome, ATUAL.dados).catch(() => {});
  armazem.apagarImagem(it.imgId).catch(() => {});
}

$('#paredeSel').onchange = (e) => {
  const v = e.target.value;
  if (v === 'nova') novaParede();
  else abrirParede(v);
};
$('#novaParede').onclick = () => novaParede();
$('#novaParede2').onclick = () => novaParede();
$('#ajustarParede').onclick = () => ajustarParede();
for (const s of ['#addFotos', '#addFotos2']) $(s).onchange = (e) => { const fs = [...e.target.files]; e.target.value = ''; adicionarQuadros(fs); };

// ---------- conta (login com Google pela vitrine) ----------
const G = '<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.6v3h3.9c2.2-2.1 3.5-5.1 3.5-8.8z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 8-2.9l-3.9-3c-1.1.7-2.5 1.2-4.1 1.2-3.1 0-5.8-2.1-6.7-5H1.3v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.3 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.3a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.3 6.6l4 3.1c.9-2.9 3.6-4.9 6.7-4.9z"/></svg>';

function montarConta() {
  const caixa = $('#conta');
  const fa = window.FaLogin;
  if (!fa) {
    caixa.innerHTML = '<p class="muted">Suas paredes ficam salvas neste navegador.</p>';
    return;
  }
  const u = fa.usuario();
  if (!u) {
    caixa.innerHTML = `<button id="entrar" class="google">${G}<span>Entrar com Google</span></button>
      <p class="muted">Sem login, suas paredes ficam só neste navegador. Entrando, elas vão pra sua conta e abrem em qualquer aparelho.${fa.erro === 'cancelado' ? ' (Login cancelado.)' : ''}</p>`;
    $('#entrar').onclick = () => fa.entrar();
    return;
  }
  caixa.innerHTML = `<div class="conta-linha">
      ${u.foto ? `<img src="${esc(u.foto)}" alt="" referrerpolicy="no-referrer">` : ''}
      <div class="conta-nome"><b>${esc(u.nome || u.email)}</b><span class="muted" id="syncStatus">salvo na sua conta</span></div>
      <button id="sair">Sair</button>
    </div>`;
  $('#sair').onclick = () => fa.sair({ tudo: true });
}

let statusT = null;
function statusConta() {
  if (!armazem.logado()) return;
  clearTimeout(statusT);
  const el = () => $('#syncStatus');
  if (el()) el().textContent = 'salvando…';
  statusT = setTimeout(async () => {
    const n = await armazem.pendentes().catch(() => 1);
    if (el()) el().textContent = n ? 'sem internet? tento de novo depois' : 'salvo na sua conta';
  }, 2600);
}
window.addEventListener('online', () => armazem.sincronizar().then(statusConta));

// ---------- início ----------
(async () => {
  PRESET = await (await fetch('preset/config.json')).json();
  montarConta();
  if (armazem.logado()) {
    const n = await armazem.sincronizar().catch(() => 0);
    if (n) toast(`${n} ${n === 1 ? 'parede deste navegador foi' : 'paredes deste navegador foram'} pra sua conta.`);
  }
  const lista = await preencherParedes();
  let ultima = null;
  try { ultima = localStorage.getItem(ULTIMA); } catch {}
  await abrirParede(ultima && lista.some((p) => p.id === ultima) ? ultima : 'exemplo');
  window.addEventListener('resize', fitWall);
  window.addEventListener('pagehide', () => { if (minha()) armazem.salvar(ATUAL.id, ATUAL.nome, ATUAL.dados); });
})();
