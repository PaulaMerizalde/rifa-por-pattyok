// POST /api/pedido — el comprador aparta sus números enviando su comprobante.
import { init, json, CFG, sha, limpiar, numerosValidos, tipoImagen, cuentaIntentos, registrarIntento, ipDe } from '../../lib/db.js';

export async function onRequestPost({ request, env }) {
  try {
    await init(env);
    const clave = 'p:' + ipDe(request);
    if ((await cuentaIntentos(env, clave, 10 * 60_000)) >= 15)
      return json({ error: 'Hiciste muchos intentos seguidos. Espera unos minutos o escribe a Fernanda.' }, 429);
    await registrarIntento(env, clave);

    let f;
    try { f = await request.formData(); } catch { return json({ error: 'No se pudieron leer los datos.' }, 400); }

    const nombre = limpiar(f.get('nombre'), 80);
    const telefono = String(f.get('telefono') || '').replace(/[^\d+]/g, '').slice(0, 15);
    let lista = [];
    try { lista = JSON.parse(String(f.get('numeros') || '[]')); } catch { lista = []; }
    const nums = numerosValidos(lista);

    if (nombre.length < 3) return json({ error: 'Escribe tu nombre y apellido.' }, 400);
    if (telefono.replace(/\D/g, '').length < 9) return json({ error: 'Escribe un número de celular válido.' }, 400);
    if (!nums.length) return json({ error: 'Elige al menos un número.' }, 400);
    if (nums.length > CFG.maxPorPedido) return json({ error: `Puedes apartar hasta ${CFG.maxPorPedido} números por envío.` }, 400);

    const file = f.get('comprobante');
    if (!file || typeof file === 'string') return json({ error: 'Adjunta la foto de tu comprobante.' }, 400);
    if (file.size > CFG.maxImg) return json({ error: 'La imagen es muy pesada. Prueba con una captura de pantalla.' }, 400);
    const buf = await file.arrayBuffer();
    const tipo = tipoImagen(new Uint8Array(buf));
    if (!tipo) return json({ error: 'El comprobante debe ser una imagen (foto o captura).' }, 400);

    const hash = await sha(buf);
    const hash0 = /^[a-f0-9]{64}$/.test(String(f.get('h0') || '')) ? String(f.get('h0')) : null;
    const dup = await env.DB.prepare('SELECT id FROM pedidos WHERE hash = ? OR (hash0 IS NOT NULL AND hash0 = ?)')
      .bind(hash, hash0 || '-').first();
    if (dup) return json({ error: 'Este comprobante ya fue enviado antes. Si es un pago nuevo, envía su propio comprobante.' }, 409);

    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const stmts = [
      env.DB.prepare(`INSERT INTO pedidos(id,nombre,telefono,numeros,total,estado,hash,hash0,img,img_tipo,origen,creado,actualizado)
                      VALUES(?,?,?,?,?,'apartado',?,?,?,?,'web',?,?)`)
        .bind(id, nombre, telefono, JSON.stringify(nums), nums.length * CFG.precio, hash, hash0, buf, tipo, now, now),
      ...nums.map((n) => env.DB.prepare("INSERT INTO numeros(numero, pedido_id, estado) VALUES(?, ?, 'apartado')").bind(n, id)),
    ];
    try {
      await env.DB.batch(stmts); // todo o nada: si un número ya está tomado, no se guarda nada
    } catch {
      const ocup = (await env.DB.prepare(`SELECT numero FROM numeros WHERE numero IN (${nums.map(() => '?').join(',')})`)
        .bind(...nums).all()).results.map((r) => r.numero);
      if (ocup.length) return json({ error: 'Alguien acaba de apartar uno de tus números. Elige otro.', ocupados: ocup }, 409);
      return json({ error: 'Este comprobante ya fue enviado antes.' }, 409);
    }
    return json({ ok: true, id, numeros: nums, total: nums.length * CFG.precio });
  } catch (e) {
    return json({ error: 'Ocurrió un problema. Intenta de nuevo o escribe a Fernanda.' }, 500);
  }
}
