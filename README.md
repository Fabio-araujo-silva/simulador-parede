# Simulador da parede

Veja quadros e pôsteres na foto da **sua** parede, em **tamanho real**, antes de mandar imprimir.

**No ar:** https://quadros-fabio-araujo.vercel.app

1. **Foto da parede**: tire de frente, pegando a parede inteira.
2. **Alfinetes**: arraste os 4 alfinetes até os cantos (onde a parede encontra o teto e o chão). Uma lupa ajuda a acertar.
3. **Medidas reais**: largura e altura com trena. O simulador endireita a foto (corrige a perspectiva) pro tamanho exato que você mediu.
4. **Seus quadros**: escolha as fotos. Pra cada uma ele mostra a resolução (px), o dpi no tamanho escolhido e até que tamanho ela fica nítida (300 dpi) ou boa (150 dpi).

Depois é arrastar, redimensionar (um ou todos juntos), ver a altura de cada quadro em relação ao chão e baixar a simulação (JPG) e a lista de medidas com um texto pronto pra gráfica.

A parede de exemplo, com 12 pôsteres, continua lá pra quem quiser só brincar.

## Onde ficam as suas fotos

- **Sem login**: só no seu navegador (IndexedDB). Nada sai do aparelho.
- **Entrando com o Google**: também na sua conta (Postgres), pra abrir em outro aparelho. Cada conta só enxerga as próprias paredes e imagens; as imagens são servidas só com o seu login e nunca ficam em cache público.

O login é o da vitrine [fabio-araujo.vercel.app](https://fabio-araujo.vercel.app) (um único cliente OAuth do Google pra todos os projetos; aqui só chega um token assinado, conferido em `servidor/verificar-login.mjs`).

## Rodar

```bash
npm install
npm run dev     # http://localhost:5235 (sem banco: as paredes ficam no navegador)
npm test        # homografia, resolução e a API com Postgres em memória (PGlite)
```

Com `DATABASE_URL` no ambiente, o `npm run dev` também serve a `/api`.

## Mapa

| Caminho | O que é |
| --- | --- |
| `index.html` | a página (CSS junto) |
| `js/app.js` | o simulador: palco em cm, arrastar, escala, medidas, baixar |
| `js/assistente.js` | nova parede: foto → alfinetes (com lupa) → medidas |
| `js/homografia.js` | endireitar a foto (homografia de 4 pontos + interpolação bilinear) |
| `js/resolucao.js` | dpi, tamanho máximo por qualidade, tamanho inicial de um quadro |
| `js/armazem.js` | IndexedDB + sincronização com a conta |
| `servidor/` + `api/rota.js` | API das paredes na conta (Vercel Functions + Postgres/Neon) |
| `preset/` | a parede de exemplo e os 12 pôsteres |

## Publicar

Push na `main` publica sozinho (projeto `simulador-parede` da Vercel ligado a este repositório). O banco é um Postgres no Neon, ligado pela integração da Vercel (`DATABASE_URL`).

## Licença

Código sob MIT. As capas de disco da parede de exemplo pertencem aos seus donos e estão aqui só como demonstração.
