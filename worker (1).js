// Punto de entrada para Cloudflare Workers: sirve la página (carpeta public) y la API.
import { onRequestGet as estado } from './rifa-por-patty/functions/api/estado.js';
import { onRequestPost as pedido } from './rifa-por-patty/functions/api/pedido.js';
import { onRequest as admin } from './rifa-por-patty/functions/api/admin/[[path]].js';

const noEncontrado = () => new Response(JSON.stringify({ error: 'No encontrado.' }), {
  status: 404, headers: { 'content-type': 'application/json; charset=utf-8' } });

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    if (p === '/api/estado') return request.method === 'GET' ? estado({ request, env }) : noEncontrado();
    if (p === '/api/pedido') return request.method === 'POST' ? pedido({ request, env }) : noEncontrado();
    if (p.startsWith('/api/admin/')) {
      const path = p.slice('/api/admin/'.length).split('/').filter(Boolean).map(decodeURIComponent);
      return admin({ request, env, params: { path } });
    }
    if (p.startsWith('/api/')) return noEncontrado();
    return env.ASSETS.fetch(request);
  },
};
