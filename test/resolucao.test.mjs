import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dpi, tamanhoMaximo, qualidade, tamanhoInicial } from '../js/resolucao.js';

test('dpi e tamanho máximo', () => {
  assert.equal(Math.round(dpi(3000, 25.4)), 3000 / 10);
  const m = tamanhoMaximo([3000, 4500], 300);
  assert.equal(m.w, 25.4); assert.equal(m.h, 38.1);
});

test('faixas de qualidade', () => {
  assert.equal(qualidade(320).txt, 'nítido');
  assert.equal(qualidade(120).txt, 'bom');
  assert.equal(qualidade(80).cls, 'q-warn');
  assert.equal(qualidade(40).cls, 'q-bad');
});

test('tamanho inicial: bom (150 dpi), até 60 cm, pelo menos 15 cm', () => {
  assert.deepEqual(tamanhoInicial([3000, 4000]), { w: 45, h: 60 });          // 150 dpi daria 50,8 × 67,7
  assert.deepEqual(tamanhoInicial([1500, 2000]), { w: 25.4, h: 33.9 });      // cabe inteiro a 150 dpi
  const minusculo = tamanhoInicial([300, 300]);
  assert.equal(minusculo.w, 15);                                              // foto pequena: não some na parede
});
