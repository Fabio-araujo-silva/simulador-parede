// Assistente "Nova parede": 1) foto  2) alfinetes nos cantos  3) medidas reais.
// Devolve a foto original (reduzida), os cantos, as medidas e a parede já
// endireitada (de frente, no tamanho real), ou null se a pessoa desistir.
import { quadriláteroValido, conferirProporcao, tamanhoDeSaida, endireitar } from './homografia.js';

const MAX_FOTO = 3000;
const fmt = (n, d = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: d, maximumFractionDigits: d });
const ROTULOS = ['em cima, à esquerda', 'em cima, à direita', 'embaixo, à direita', 'embaixo, à esquerda'];

const HTML = `
<form method="dialog" class="assist">
  <header class="assist-topo">
    <div><b class="assist-titulo"></b><div class="muted assist-passos"></div></div>
    <button type="button" class="assist-fechar" aria-label="Fechar">✕</button>
  </header>

  <section class="assist-passo" data-passo="foto">
    <p class="assist-texto">Tire uma foto <b>de frente</b> pra parede, do meio dela, pegando a parede <b>inteira</b>: os quatro cantos aparecendo (onde ela encontra o chão e o teto). Luz acesa, celular reto, sem inclinar pra cima nem pra baixo.</p>
    <div class="assist-botoes">
      <label class="btn primary">Tirar foto agora<input type="file" accept="image/*" capture="environment" hidden data-foto></label>
      <label class="btn">Escolher uma foto<input type="file" accept="image/*" hidden data-foto></label>
    </div>
    <div class="assist-exemplo">
      <span class="muted">Sem foto agora?</span>
      <button type="button" data-exemplo>Usar a parede de exemplo</button>
    </div>
    <p class="muted assist-privado">A foto fica só com você: neste navegador e, se você entrar com o Google, na sua conta. Ninguém mais vê.</p>
  </section>

  <section class="assist-passo" data-passo="pinos">
    <p class="assist-texto">Arraste cada <b>alfinete</b> até um canto da parede: os de cima onde ela encontra o <b>teto</b>, os de baixo onde encontra o <b>chão</b>. Se um móvel tapa o canto, ponha o alfinete onde o canto estaria. Enquanto arrasta, aparece uma lupa.</p>
    <div class="pinos-area">
      <div class="pinos-caixa">
        <img class="pinos-foto" alt="Foto da parede">
        <svg class="pinos-linhas" preserveAspectRatio="none"><polygon></polygon></svg>
        ${ROTULOS.map((r, i) => `<button type="button" class="pino" data-i="${i}" aria-label="Alfinete ${i + 1}: canto ${r}"><span>${i + 1}</span></button>`).join('')}
        <canvas class="lupa" width="150" height="150"></canvas>
      </div>
    </div>
    <p class="assist-alerta" data-alerta-pinos></p>
  </section>

  <section class="assist-passo" data-passo="medidas">
    <div class="assist-serio">
      <b>Meça de verdade, com trena.</b>
      <p>Tudo no simulador sai destas duas medidas. Se a parede tem 300 cm e você digita 280, cada quadro aparece 7% maior do que vai ficar de verdade. Meça de alfinete a alfinete: a <b>largura</b> de um canto ao outro, a <b>altura</b> do chão ao teto (no meio da parede, que é onde costuma ser mais certo).</p>
    </div>
    <div class="assist-medidas">
      <label>Largura da parede<span><input type="number" inputmode="decimal" min="30" max="3000" step="0.5" data-largura required> cm</span></label>
      <label>Altura da parede<span><input type="number" inputmode="decimal" min="30" max="1000" step="0.5" data-altura required> cm</span></label>
    </div>
    <label class="chk"><input type="checkbox" data-nochao checked> Os alfinetes de baixo estão no chão</label>
    <label class="assist-acima" hidden>Eles estão a <input type="number" inputmode="decimal" min="0" max="500" step="0.5" data-acima value="0"> cm do chão</label>
    <label class="assist-nome">Nome da parede<input type="text" maxlength="80" data-nome placeholder="Sala, quarto…"></label>
    <label class="chk assist-trena"><input type="checkbox" data-trena> Medi com trena, de canto a canto (não é chute)</label>
    <p class="assist-alerta" data-alerta-medidas></p>
  </section>

  <section class="assist-passo" data-passo="processando">
    <p class="assist-texto">Endireitando a foto pro tamanho real…</p>
  </section>

  <footer class="assist-rodape">
    <button type="button" data-voltar>Voltar</button>
    <button type="button" class="primary" data-seguir>Próximo</button>
  </footer>
</form>`;

async function carregarFoto(blob) {
  const bmp = await createImageBitmap(blob); // já respeita a orientação do celular (EXIF)
  const k = Math.min(1, MAX_FOTO / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close?.();
  return c;
}
const paraBlob = (canvas, q = 0.9) => new Promise((ok) => canvas.toBlob(ok, 'image/jpeg', q));

/**
 * @param {object} op  { foto?: Blob, cantos?, wcm?, hcm?, chaoAcima?, nome?, editar?: boolean }
 */
export function abrirAssistente(op = {}) {
  const dlg = document.createElement('dialog');
  dlg.className = 'assist-dialogo';
  dlg.innerHTML = HTML;
  document.body.appendChild(dlg);
  const $ = (s) => dlg.querySelector(s);
  const $$ = (s) => [...dlg.querySelectorAll(s)];

  let fotoCanvas = null, fotoBlob = op.foto ?? null, fotoUrl = null;
  let cantos = op.cantos ? op.cantos.map((p) => [...p]) : null;
  let passo = 'foto';

  if (op.wcm) $('[data-largura]').value = +op.wcm.toFixed(1);
  if (op.hcm) $('[data-altura]').value = +op.hcm.toFixed(1);
  if (op.chaoAcima > 0) { $('[data-nochao]').checked = false; $('.assist-acima').hidden = false; $('[data-acima]').value = op.chaoAcima; }
  $('[data-nome]').value = op.nome ?? '';
  if (op.editar) $('.assist-exemplo').hidden = true;

  return new Promise((resolver) => {
    let acabou = false;
    const fim = (v) => {
      if (acabou) return;
      acabou = true;
      if (fotoUrl) URL.revokeObjectURL(fotoUrl);
      dlg.close(); dlg.remove();
      resolver(v);
    };
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); fim(null); });
    $('form').addEventListener('submit', (e) => e.preventDefault()); // Enter num campo não fecha o assistente
    $('.assist-fechar').onclick = () => fim(null);

    function irPara(p) {
      passo = p;
      for (const s of $$('.assist-passo')) s.hidden = s.dataset.passo !== p;
      const titulos = { foto: 'Foto da parede', pinos: 'Onde a parede começa e acaba', medidas: 'Medidas reais da parede', processando: 'Quase lá' };
      $('.assist-titulo').textContent = titulos[p];
      const n = { foto: 1, pinos: 2, medidas: 3, processando: 3 }[p];
      $('.assist-passos').textContent = `Passo ${n} de 3`;
      $('[data-voltar]').hidden = p === 'foto' || p === 'processando';
      $('[data-seguir]').hidden = p === 'foto' || p === 'processando';
      $('[data-seguir]').textContent = p === 'medidas' ? (op.editar ? 'Salvar ajustes' : 'Criar parede') : 'Próximo';
      if (p === 'pinos') requestAnimationFrame(desenharPinos);
      if (p === 'medidas') conferirMedidas();
    }

    async function usarFoto(blob) {
      try {
        fotoCanvas = await carregarFoto(blob);
      } catch {
        $('.assist-texto').textContent = 'Não consegui abrir essa imagem. Tente outra (JPG, PNG ou HEIC convertido).';
        return false;
      }
      fotoBlob = blob === op.foto ? blob : await paraBlob(fotoCanvas);
      if (fotoUrl) URL.revokeObjectURL(fotoUrl);
      fotoUrl = URL.createObjectURL(fotoBlob);
      const img = $('.pinos-foto');
      img.src = fotoUrl;
      const { width: w, height: h } = fotoCanvas;
      $('.pinos-caixa').style.aspectRatio = `${w} / ${h}`;
      $('.pinos-caixa').style.setProperty('--proporcao', w / h);
      $('.pinos-linhas').setAttribute('viewBox', `0 0 ${w} ${h}`);
      if (!cantos || blob !== op.foto) {
        const mx = w * 0.14, my = h * 0.12;
        cantos = [[mx, my], [w - mx, my], [w - mx, h - my], [mx, h - my]];
      }
      return true;
    }

    for (const inp of $$('[data-foto]')) {
      inp.onchange = async () => {
        const f = inp.files?.[0];
        inp.value = '';
        if (f && (await usarFoto(f))) irPara('pinos');
      };
    }
    $('[data-exemplo]').onclick = () => fim({ exemplo: true, nome: 'Parede de exemplo' });

    // ---------- alfinetes ----------
    function desenharPinos() {
      if (!fotoCanvas) return;
      const { width: w, height: h } = fotoCanvas;
      for (const el of $$('.pino')) {
        const [x, y] = cantos[+el.dataset.i];
        el.style.left = `${(x / w) * 100}%`; el.style.top = `${(y / h) * 100}%`;
      }
      $('.pinos-linhas polygon').setAttribute('points', cantos.map((p) => p.join(',')).join(' '));
      const ok = quadriláteroValido(cantos);
      $('.pinos-linhas').classList.toggle('ruim', !ok);
      $('[data-alerta-pinos]').textContent = ok ? '' : 'Os alfinetes se cruzaram: o 1 vai em cima à esquerda e eles seguem no sentido do relógio (2 em cima à direita, 3 embaixo à direita, 4 embaixo à esquerda).';
    }

    const lupa = $('.lupa'), lctx = lupa.getContext('2d');
    function mostrarLupa(i) {
      const caixa = $('.pinos-caixa').getBoundingClientRect();
      const { width: w, height: h } = fotoCanvas;
      const escala = caixa.width / w; // px de tela por px da foto
      const zoom = 3, L = lupa.width;
      const lado = L / (escala * zoom); // px da foto que cabem na lupa
      const [x, y] = cantos[i];
      lctx.fillStyle = '#000'; lctx.fillRect(0, 0, L, L);
      lctx.imageSmoothingEnabled = true;
      lctx.drawImage(fotoCanvas, x - lado / 2, y - lado / 2, lado, lado, 0, 0, L, L);
      lctx.strokeStyle = '#e8a23a'; lctx.lineWidth = 1.5;
      lctx.beginPath(); lctx.moveTo(L / 2, 0); lctx.lineTo(L / 2, L); lctx.moveTo(0, L / 2); lctx.lineTo(L, L / 2); lctx.stroke();
      const px = (x / w) * caixa.width, py = (y / h) * caixa.height;
      // lupa acima do dedo (ou abaixo, perto do topo), sem sair da caixa
      let lx = px - L / 2, ly = py - L - 40;
      if (ly < 0) ly = py + 40;
      lx = Math.max(0, Math.min(caixa.width - L, lx));
      lupa.style.left = `${lx}px`; lupa.style.top = `${ly}px`;
      lupa.style.display = 'block';
    }

    let arrasto = null;
    $('.pinos-caixa').addEventListener('pointerdown', (e) => {
      const pino = e.target.closest('.pino');
      if (!pino) return;
      e.preventDefault();
      pino.setPointerCapture(e.pointerId);
      const i = +pino.dataset.i;
      const r = $('.pinos-caixa').getBoundingClientRect();
      const [x, y] = cantos[i];
      // guarda a distância do dedo ao centro do alfinete (ele não pula pro dedo)
      arrasto = { i, dx: e.clientX - (r.left + (x / fotoCanvas.width) * r.width), dy: e.clientY - (r.top + (y / fotoCanvas.height) * r.height) };
      pino.classList.add('ativo');
      mostrarLupa(i);
    });
    $('.pinos-caixa').addEventListener('pointermove', (e) => {
      if (!arrasto) return;
      const r = $('.pinos-caixa').getBoundingClientRect();
      const { width: w, height: h } = fotoCanvas;
      const x = Math.max(0, Math.min(w, ((e.clientX - arrasto.dx - r.left) / r.width) * w));
      const y = Math.max(0, Math.min(h, ((e.clientY - arrasto.dy - r.top) / r.height) * h));
      cantos[arrasto.i] = [x, y];
      desenharPinos();
      mostrarLupa(arrasto.i);
    });
    const soltar = () => {
      if (!arrasto) return;
      $$('.pino').forEach((p) => p.classList.remove('ativo'));
      arrasto = null;
      lupa.style.display = 'none';
    };
    $('.pinos-caixa').addEventListener('pointerup', soltar);
    $('.pinos-caixa').addEventListener('pointercancel', soltar);
    // ajuste fino pelo teclado: Tab até o alfinete e setas (Shift = 10x)
    $('.pinos-caixa').addEventListener('keydown', (e) => {
      const pino = e.target.closest('.pino');
      const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
      if (!pino || !d) return;
      e.preventDefault();
      const i = +pino.dataset.i, k = (e.shiftKey ? 10 : 1) * Math.max(1, fotoCanvas.width / 800);
      cantos[i] = [Math.max(0, Math.min(fotoCanvas.width, cantos[i][0] + d[0] * k)), Math.max(0, Math.min(fotoCanvas.height, cantos[i][1] + d[1] * k))];
      desenharPinos();
    });

    // ---------- medidas ----------
    function lerMedidas() {
      const wcm = parseFloat($('[data-largura]').value.replace(',', '.'));
      const hcm = parseFloat($('[data-altura]').value.replace(',', '.'));
      const acima = $('[data-nochao]').checked ? 0 : parseFloat($('[data-acima]').value.replace(',', '.')) || 0;
      return { wcm, hcm, acima };
    }
    function conferirMedidas() {
      const { wcm, hcm, acima } = lerMedidas();
      const avisos = [];
      let bloqueia = false;
      if (!(wcm >= 30 && wcm <= 3000)) { avisos.push('Largura: entre 30 e 3000 cm.'); bloqueia = true; }
      if (!(hcm >= 30 && hcm <= 1000)) { avisos.push('Altura: entre 30 e 1000 cm.'); bloqueia = true; }
      if (!(acima >= 0 && acima <= 500)) { avisos.push('Altura acima do chão: entre 0 e 500 cm.'); bloqueia = true; }
      if (!bloqueia && cantos) {
        const c = conferirProporcao(cantos, wcm, hcm);
        if (!c.ok) {
          avisos.push(`Confira: na foto a parede parece ${fmt(c.foto, 2)} vez(es) mais larga que alta, mas as medidas dizem ${fmt(c.medida, 2)}. Pode ser a trena, um alfinete fora do canto, ou a foto muito de lado.`);
        }
      }
      if (!bloqueia && hcm > 400 && acima === 0) avisos.push('Mais de 4 m de pé-direito? Confira a altura.');
      if (!$('[data-trena]').checked) { avisos.push('Marque que mediu com trena pra continuar.'); bloqueia = true; }
      $('[data-alerta-medidas]').textContent = avisos.join(' ');
      $('[data-seguir]').disabled = bloqueia;
      return !bloqueia;
    }
    for (const s of ['[data-largura]', '[data-altura]', '[data-acima]']) $(s).addEventListener('input', conferirMedidas);
    $('[data-trena]').onchange = conferirMedidas;
    $('[data-nochao]').onchange = () => { $('.assist-acima').hidden = $('[data-nochao]').checked; conferirMedidas(); };

    // ---------- navegação ----------
    $('[data-voltar]').onclick = () => irPara(passo === 'medidas' ? 'pinos' : 'foto');
    $('[data-seguir]').onclick = async () => {
      if (passo === 'pinos') {
        if (!quadriláteroValido(cantos)) { desenharPinos(); return; }
        irPara('medidas');
        $('[data-largura]').focus();
        return;
      }
      if (passo !== 'medidas' || !conferirMedidas()) return;
      const { wcm, hcm, acima } = lerMedidas();
      irPara('processando');
      await new Promise((r) => setTimeout(r, 40)); // deixa a tela mostrar o "endireitando"
      const t = tamanhoDeSaida(cantos, wcm, hcm);
      const src = fotoCanvas.getContext('2d').getImageData(0, 0, fotoCanvas.width, fotoCanvas.height);
      const out = endireitar(src, cantos, t.largura, t.altura);
      const c = document.createElement('canvas');
      c.width = t.largura; c.height = t.altura;
      c.getContext('2d').putImageData(new ImageData(out.data, t.largura, t.altura), 0, 0);
      fim({
        foto: fotoBlob,
        fotoPx: [fotoCanvas.width, fotoCanvas.height],
        cantos: cantos.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10]),
        wcm, hcm, chaoAcima: acima,
        nome: $('[data-nome]').value.trim() || 'Minha parede',
        parede: await paraBlob(c, 0.88),
        paredePx: [t.largura, t.altura],
      });
    };

    dlg.showModal();
    if (op.foto) usarFoto(op.foto).then((ok) => irPara(ok ? 'pinos' : 'foto'));
    else irPara('foto');
  });
}
