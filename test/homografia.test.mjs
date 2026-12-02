import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolverHomografia, aplicar, quadriláteroValido, conferirProporcao, tamanhoDeSaida, endireitar } from '../js/homografia.js';

const perto = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test('a homografia leva cada canto no seu par', () => {
  const de = [[120, 80], [900, 140], [880, 700], [100, 650]];
  const para = [[0, 0], [300, 0], [300, 250], [0, 250]];
  const H = resolverHomografia(de, para);
  de.forEach((p, i) => { const [u, v] = aplicar(H, p); perto(u, para[i][0]); perto(v, para[i][1]); });
});

test('quadrilátero: horário e convexo vale; cruzado ou fora de ordem não', () => {
  assert.equal(quadriláteroValido([[0, 0], [10, 0], [10, 10], [0, 10]]), true);
  assert.equal(quadriláteroValido([[0, 0], [10, 10], [10, 0], [0, 10]]), false); // cruzado
  assert.equal(quadriláteroValido([[0, 0], [0, 10], [10, 10], [10, 0]]), false); // anti-horário
  assert.equal(quadriláteroValido([[0, 0], [5, 0], [10, 0], [0, 10]]), false);   // três em linha
});

test('a conferência da proporção acusa medida que não bate com a foto', () => {
  const c = [[0, 0], [300, 0], [300, 200], [0, 200]]; // foto 1,5 : 1
  assert.equal(conferirProporcao(c, 300, 200).ok, true);
  assert.equal(conferirProporcao(c, 310, 200).ok, true);  // perspectiva perdoa pouco
  assert.equal(conferirProporcao(c, 200, 300).ok, false); // largura e altura trocadas
});

test('tamanho de saída: até 2400 px e nunca muito acima da resolução da foto', () => {
  const grande = tamanhoDeSaida([[0, 0], [4000, 0], [4000, 3000], [0, 3000]], 400, 300);
  assert.equal(grande.largura, 2400);
  const pequena = tamanhoDeSaida([[0, 0], [800, 0], [800, 600], [0, 600]], 400, 300);
  assert.equal(pequena.largura, 1000); // 800 px × 1,25
});

test('endireitar: um retângulo marcado numa foto em perspectiva volta reto', () => {
  // foto sintética 200×150: fundo preto, quadrilátero branco em perspectiva
  const W = 200, Hh = 150, data = new Uint8ClampedArray(W * Hh * 4);
  const cantos = [[40, 20], [170, 35], [160, 130], [30, 120]];
  const Hinv = resolverHomografia(cantos, [[0, 0], [1, 0], [1, 1], [0, 1]]);
  for (let y = 0; y < Hh; y++) for (let x = 0; x < W; x++) {
    const [u, v] = aplicar(Hinv, [x + 0.5, y + 0.5]);
    const o = (y * W + x) * 4;
    const branco = u >= 0 && u <= 1 && v >= 0 && v <= 1;
    // metade de cima branca, de baixo cinza: confere que não inverteu
    const cor = branco ? (v < 0.5 ? 255 : 128) : 0;
    data[o] = data[o + 1] = data[o + 2] = cor; data[o + 3] = 255;
  }
  const out = endireitar({ data, width: W, height: Hh }, cantos, 100, 80);
  const px = (x, y) => out.data[(y * 100 + x) * 4];
  assert.ok(px(50, 10) > 240, 'meio de cima é branco');
  assert.ok(Math.abs(px(50, 70) - 128) < 15, 'meio de baixo é cinza');
  assert.ok(px(5, 5) > 200 && px(95, 75) > 100, 'os cantos do retângulo estão dentro da área marcada');
});
