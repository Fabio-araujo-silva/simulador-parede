// Resolução de impressão: quantos pontos por polegada (dpi) a foto de um quadro
// tem no tamanho escolhido, e até que tamanho ela fica boa. Sem DOM.

export const POLEGADA = 2.54;

/** Faixas de qualidade, da melhor pra pior. */
export const NIVEIS = [
  { dpi: 300, nome: 'nítido', explica: 'perfeito até de pertinho' },
  { dpi: 150, nome: 'bom', explica: 'ótimo na parede, olhando a um passo' },
  { dpi: 100, nome: 'ok de longe', explica: 'bom a partir de 1 metro' },
];

/** dpi da foto (px no lado da largura) impressa com `larguraCm`. */
export const dpi = (px, larguraCm) => px / (larguraCm / POLEGADA);

/** Até que tamanho (cm) a foto chega com `alvo` dpi. */
export function tamanhoMaximo([pxL, pxA], alvo) {
  return { w: (pxL / alvo) * POLEGADA, h: (pxA / alvo) * POLEGADA };
}

/** Classificação usada no simulador (cor + texto). `ia` = fonte ampliada por IA. */
export function qualidade(valorDpi, ia = false) {
  if (valorDpi < 60) return { cls: 'q-bad', txt: ia ? 'fonte pequena, grão de perto' : 'grão de perto' };
  if (valorDpi < 100) return { cls: 'q-warn', txt: ia ? 'ok (IA 4x ajuda)' : 'ok de longe' };
  if (valorDpi < 150) return { cls: 'q-good', txt: 'bom' };
  return { cls: 'q-good', txt: 'nítido' };
}

/**
 * Tamanho inicial de um quadro novo: o maior que fica "bom" (150 dpi), sem passar
 * de `maxCm` no lado maior nem ficar menor que `minCm` no lado menor.
 */
export function tamanhoInicial([pxL, pxA], { alvo = 150, maxCm = 60, minCm = 15 } = {}) {
  let { w, h } = tamanhoMaximo([pxL, pxA], alvo);
  const maior = Math.max(w, h);
  if (maior > maxCm) { w *= maxCm / maior; h *= maxCm / maior; }
  const menor = Math.min(w, h);
  if (menor < minCm) { w *= minCm / menor; h *= minCm / menor; }
  return { w: Math.round(w * 10) / 10, h: Math.round(h * 10) / 10 };
}
