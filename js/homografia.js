// Endireitar a foto da parede: os 4 alfinetes (cantos da parede na foto) viram um
// retângulo do tamanho real da parede. É uma homografia (transformação projetiva):
// corrige a perspectiva de quem fotografou um pouco de lado ou de baixo.
// Sem DOM: roda igual no navegador e nos testes (node --test).

/** Resolve A·x = b (8×8) por eliminação de Gauss com pivô parcial. */
function resolverLinear(A, b) {
  const n = b.length;
  const M = A.map((linha, i) => [...linha, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c;
    for (let l = c + 1; l < n; l++) if (Math.abs(M[l][c]) > Math.abs(M[p][c])) p = l;
    if (Math.abs(M[p][c]) < 1e-12) throw new Error('pontos degenerados (três alfinetes na mesma linha?)');
    [M[c], M[p]] = [M[p], M[c]];
    for (let l = c + 1; l < n; l++) {
      const f = M[l][c] / M[c][c];
      for (let k = c; k <= n; k++) M[l][k] -= f * M[c][k];
    }
  }
  const x = new Array(n);
  for (let l = n - 1; l >= 0; l--) {
    let s = M[l][n];
    for (let k = l + 1; k < n; k++) s -= M[l][k] * x[k];
    x[l] = s / M[l][l];
  }
  return x;
}

/** Homografia H (9 números, h33 = 1) que leva cada ponto de `de` no ponto de `para`. */
export function resolverHomografia(de, para) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = de[i], [u, v] = para[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  return [...resolverLinear(A, b), 1];
}

export function aplicar(H, [x, y]) {
  const w = H[6] * x + H[7] * y + H[8];
  return [(H[0] * x + H[1] * y + H[2]) / w, (H[3] * x + H[4] * y + H[5]) / w];
}

/**
 * Os alfinetes formam um quadrilátero de verdade? Ordem: superior esquerdo,
 * superior direito, inferior direito, inferior esquerdo (sentido horário na tela),
 * convexo e sem cruzar.
 */
export function quadriláteroValido(c) {
  if (!Array.isArray(c) || c.length !== 4) return false;
  let sinal = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = c[i], [bx, by] = c[(i + 1) % 4], [cx, cy] = c[(i + 2) % 4];
    const z = (bx - ax) * (cy - by) - (by - ay) * (cx - bx);
    if (Math.abs(z) < 1e-9) return false;
    const s = Math.sign(z);
    if (sinal && s !== sinal) return false;
    sinal = s;
  }
  return sinal > 0; // y cresce pra baixo: horário na tela = z positivo
}

const dist = ([ax, ay], [bx, by]) => Math.hypot(bx - ax, by - ay);

/** Largura e altura médias (em px da foto) do quadrilátero dos alfinetes. */
export function ladosMedios(c) {
  return {
    largura: (dist(c[0], c[1]) + dist(c[3], c[2])) / 2,
    altura: (dist(c[0], c[3]) + dist(c[1], c[2])) / 2,
  };
}

/**
 * As medidas digitadas batem com a foto? Compara a proporção largura/altura dos
 * alfinetes com a da trena. A perspectiva distorce um pouco, então só acusa
 * diferença grande (padrão: mais de 30%).
 */
export function conferirProporcao(cantos, larguraCm, alturaCm, tolerancia = 0.3) {
  const { largura, altura } = ladosMedios(cantos);
  const foto = largura / altura, medida = larguraCm / alturaCm;
  const razao = foto / medida;
  return { foto, medida, ok: razao <= 1 + tolerancia && razao >= 1 / (1 + tolerancia) };
}

/** Tamanho em px da parede endireitada: segue a resolução da foto, até `maximo` no lado maior. */
export function tamanhoDeSaida(cantos, larguraCm, alturaCm, maximo = 2400) {
  const { largura } = ladosMedios(cantos);
  let pxPorCm = Math.min(maximo / Math.max(larguraCm, alturaCm), (largura * 1.25) / larguraCm);
  pxPorCm = Math.max(pxPorCm, 0.5);
  return { largura: Math.round(larguraCm * pxPorCm), altura: Math.round(alturaCm * pxPorCm), pxPorCm };
}

/**
 * Endireita: para cada pixel do retângulo de saída, acha de onde ele vem na foto
 * (homografia inversa) e interpola (bilinear). `foto` = { data, width, height } RGBA.
 */
export function endireitar(foto, cantos, largura, altura) {
  const H = resolverHomografia([[0, 0], [largura, 0], [largura, altura], [0, altura]], cantos);
  const { data: src, width: W, height: Hh } = foto;
  const out = new Uint8ClampedArray(largura * altura * 4);
  const [a, b, c, d, e, f, g, h, i] = H;
  for (let y = 0; y < altura; y++) {
    const py = y + 0.5;
    let nx = a * 0.5 + b * py + c, ny = d * 0.5 + e * py + f, nw = g * 0.5 + h * py + i;
    let o = y * largura * 4;
    for (let x = 0; x < largura; x++, nx += a, ny += d, nw += g, o += 4) {
      const sx = nx / nw - 0.5, sy = ny / nw - 0.5;
      let x0 = Math.floor(sx), y0 = Math.floor(sy);
      const fx = sx - x0, fy = sy - y0;
      let x1 = x0 + 1, y1 = y0 + 1;
      if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 < 0) x1 = 0; if (y1 < 0) y1 = 0;
      if (x0 >= W) x0 = W - 1; if (x1 >= W) x1 = W - 1; if (y0 >= Hh) y0 = Hh - 1; if (y1 >= Hh) y1 = Hh - 1;
      const p00 = (y0 * W + x0) * 4, p10 = (y0 * W + x1) * 4, p01 = (y1 * W + x0) * 4, p11 = (y1 * W + x1) * 4;
      const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
      out[o] = src[p00] * w00 + src[p10] * w10 + src[p01] * w01 + src[p11] * w11;
      out[o + 1] = src[p00 + 1] * w00 + src[p10 + 1] * w10 + src[p01 + 1] * w01 + src[p11 + 1] * w11;
      out[o + 2] = src[p00 + 2] * w00 + src[p10 + 2] * w10 + src[p01 + 2] * w01 + src[p11 + 2] * w11;
      out[o + 3] = 255;
    }
  }
  return { data: out, width: largura, height: altura };
}
