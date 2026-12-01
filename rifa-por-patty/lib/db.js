// Utilidades compartidas: base de datos, respuestas, seguridad.
export const CFG = { desde: 0, cantidad: 1000, precio: 1, maxPorPedido: 50, maxImg: 1_600_000 };

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS pedidos(
     id TEXT PRIMARY KEY, nombre TEXT NOT NULL, telefono TEXT, numeros TEXT NOT NULL,
     total REAL, estado TEXT NOT NULL, hash TEXT UNIQUE, hash0 TEXT, img BLOB, img_tipo TEXT,
     origen TEXT, nota TEXT, creado TEXT, actualizado TEXT)`,
  `CREATE INDEX IF NOT EXISTS i_hash0 ON pedidos(hash0)`,
  `CREATE TABLE IF NOT EXISTS numeros(numero INTEGER PRIMARY KEY, pedido_id TEXT NOT NULL, estado TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS ajustes(clave TEXT PRIMARY KEY, valor TEXT)`,
  `CREATE TABLE IF NOT EXISTS intentos(clave TEXT, t INTEGER)`,
  `CREATE INDEX IF NOT EXISTS i_int ON intentos(clave, t)`,
];

let listo = false;
export async function init(env) {
  if (!env.DB) throw new Error('Falta la base de datos (binding DB).');
  if (listo) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  listo = true;
}

export const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });

export async function sha(buf) {
  const h = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export const limpiar = (v, max) =>
  String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function numerosValidos(lista) {
  const out = [...new Set((Array.isArray(lista) ? lista : []).map(Number))]
    .filter((n) => Number.isInteger(n) && n >= CFG.desde && n < CFG.desde + CFG.cantidad);
  return out.sort((a, b) => a - b);
}

// Tipo real de la imagen por sus primeros bytes (no por la extensión).
export function tipoImagen(u8) {
  if (u8[0] === 0xff && u8[1] === 0xd8 && u8[2] === 0xff) return 'image/jpeg';
  if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4e && u8[3] === 0x47) return 'image/png';
  if (u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 &&
      u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return 'image/webp';
  return null;
}

// Límite de intentos por clave (IP) en una ventana de tiempo.
export async function cuentaIntentos(env, clave, ventanaMs) {
  const r = await env.DB.prepare('SELECT COUNT(*) AS c FROM intentos WHERE clave=? AND t>?')
    .bind(clave, Date.now() - ventanaMs).first();
  return r ? r.c : 0;
}
export async function registrarIntento(env, clave) {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM intentos WHERE t<?').bind(now - 86_400_000),
    env.DB.prepare('INSERT INTO intentos(clave, t) VALUES(?, ?)').bind(clave, now),
  ]);
}

export const claveConfigurada = (env) => !!(env.ADMIN_HASH || env.ADMIN_PASSWORD);

function iguales(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// Acepta la clave si coincide con ADMIN_PASSWORD (secreto) o con el hash ADMIN_HASH (SHA-256).
export async function claveCorrecta(request, env) {
  const k = request.headers.get('x-admin-key') || '';
  if (!k) return false;
  if (env.ADMIN_PASSWORD && String(env.ADMIN_PASSWORD).length >= 8 && iguales(k, String(env.ADMIN_PASSWORD))) return true;
  if (env.ADMIN_HASH) {
    const h = await sha(new TextEncoder().encode(k));
    if (iguales(h, String(env.ADMIN_HASH).toLowerCase())) return true;
  }
  return false;
}

export const ipDe = (request) => request.headers.get('cf-connecting-ip') || 'local';
