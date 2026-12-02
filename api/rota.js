// Função da Vercel: toda a /api (o vercel.json reescreve /api/* pra cá).
import { tratar } from '../servidor/api.js';

export default function handler(req, res) {
  return tratar(req, res);
}
