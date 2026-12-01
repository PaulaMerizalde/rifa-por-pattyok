// GET /api/estado — números apartados y vendidos (sin datos personales).
import { init, json, CFG } from '../../lib/db.js';

export async function onRequestGet({ env }) {
  try {
    await init(env);
    const [nums, per, gan] = await env.DB.batch([
      env.DB.prepare('SELECT numero, estado FROM numeros'),
      env.DB.prepare("SELECT COUNT(*) AS c FROM pedidos WHERE estado != 'rechazado'"),
      env.DB.prepare("SELECT valor FROM ajustes WHERE clave = 'ganadores'"),
    ]);
    const filas = nums.results || [];
    let ganadores = [];
    try { ganadores = gan.results?.[0] ? JSON.parse(gan.results[0].valor) : []; } catch { ganadores = []; }
    return json({
      desde: CFG.desde, cantidad: CFG.cantidad, precio: CFG.precio,
      apartados: filas.filter((r) => r.estado === 'apartado').map((r) => r.numero),
      vendidos: filas.filter((r) => r.estado === 'vendido').map((r) => r.numero),
      personas: per.results?.[0]?.c || 0,
      ganadores,
      ahora: new Date().toISOString(),
    });
  } catch (e) {
    return json({ error: 'No se pudo leer la disponibilidad.' }, 500);
  }
}
