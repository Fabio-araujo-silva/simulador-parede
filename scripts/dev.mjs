// Servidor local: os arquivos estáticos + a /api (se houver DATABASE_URL).
//   npm run dev  → http://localhost:5235
// O login com Google funciona em localhost (a vitrine aceita voltar pra cá);
// pra API aceitar o token, rode com PAREDE_ORIGEM=http://localhost:5235.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const RAIZ = fileURLToPath(new URL('..', import.meta.url));
const PORTA = Number(process.env.PORTA) || 5235;
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.svg': 'image/svg+xml' };
process.env.PAREDE_ORIGEM ??= `http://localhost:${PORTA}`;
const api = process.env.DATABASE_URL ? (await import('../servidor/api.js')).tratar : null;

http.createServer(async (req, res) => {
  const caminho = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (caminho.startsWith('/api/')) {
    if (api) return api(req, res);
    res.writeHead(503, { 'content-type': 'application/json' });
    return res.end('{"erro":"sem DATABASE_URL: no modo local as paredes ficam só no navegador"}');
  }
  const arq = normalize(join(RAIZ, caminho === '/' ? 'index.html' : caminho));
  if (!arq.startsWith(normalize(RAIZ)) || /[\/](servidor|node_modules|\.git)[\/]/.test(arq)) { res.writeHead(404); return res.end(); }
  try {
    const corpo = await readFile(arq);
    res.writeHead(200, { 'content-type': TIPOS[extname(arq)] ?? 'application/octet-stream' });
    res.end(corpo);
  } catch {
    res.writeHead(404); res.end('não achei');
  }
}).listen(PORTA, () => console.log(`simulador em http://localhost:${PORTA}`));
