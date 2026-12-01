// /api/admin/* — solo con la clave de administración (variable secreta ADMIN_PASSWORD).
import { init, json, CFG, limpiar, numerosValidos, claveCorrecta, cuentaIntentos, registrarIntento, ipDe } from '../../../lib/db.js';

export async function onRequest({ request, env, params }) {
  try {
    await init(env);
    const clave = 'a:' + ipDe(request);
    if ((await cuentaIntentos(env, clave, 15 * 60_000)) >= 8)
      return json({ error: 'Demasiados intentos con clave incorrecta. Espera 15 minutos.' }, 429);
    if (!env.ADMIN_PASSWORD)
      return json({ error: 'Cloudflare no está entregando la clave ADMIN_PASSWORD a la página. Revisa que esté en Settings → Variables and Secrets (no en Builds) y que hayas tocado Deploy.' }, 503);
    if (String(env.ADMIN_PASSWORD).length < 8)
      return json({ error: 'La clave ADMIN_PASSWORD que pusiste en Cloudflare es muy corta: debe tener mínimo 8 caracteres. Cámbiala con «Rotate».' }, 503);
    if (!claveCorrecta(request, env)) {
      await registrarIntento(env, clave);
      return json({ error: 'Clave incorrecta.' }, 401);
    }

    const ruta = Array.isArray(params.path) ? params.path : [params.path].filter(Boolean);
    const m = request.method;
    const now = new Date().toISOString();

    if (m === 'GET' && ruta[0] === 'ping') return json({ ok: true });

    if (m === 'GET' && ruta[0] === 'pedidos') {
      const r = await env.DB.prepare(`SELECT id,nombre,telefono,numeros,total,estado,origen,nota,creado,actualizado,
                                        (img IS NOT NULL) AS foto FROM pedidos ORDER BY creado DESC LIMIT 3000`).all();
      const g = await env.DB.prepare("SELECT valor FROM ajustes WHERE clave='ganadores'").first();
      let ganadores = [];
      try { ganadores = g ? JSON.parse(g.valor) : []; } catch { ganadores = []; }
      return json({
        pedidos: r.results.map((p) => ({ ...p, numeros: JSON.parse(p.numeros || '[]'), foto: !!p.foto })),
        ganadores, cfg: CFG,
      });
    }

    if (m === 'GET' && ruta[0] === 'foto' && ruta[1]) {
      const p = await env.DB.prepare('SELECT img, img_tipo FROM pedidos WHERE id=?').bind(ruta[1]).first();
      if (!p || !p.img) return json({ error: 'Sin foto.' }, 404);
      const bytes = p.img instanceof ArrayBuffer ? new Uint8Array(p.img) : new Uint8Array(p.img);
      return new Response(bytes, { headers: { 'content-type': p.img_tipo || 'image/jpeg', 'cache-control': 'private, max-age=3600' } });
    }

    if (m === 'POST' && ruta[0] === 'pedido' && ruta[1] && ruta[2]) {
      const id = ruta[1], acc = ruta[2];
      const p = await env.DB.prepare('SELECT id, estado, numeros FROM pedidos WHERE id=?').bind(id).first();
      if (!p) return json({ error: 'Ese pedido ya no existe.' }, 404);
      let body = {};
      try { body = await request.json(); } catch { body = {}; }
      if (acc === 'confirmar') {
        if (p.estado === 'rechazado') return json({ error: 'Este pedido fue rechazado; sus números pudieron ser tomados. Regístralo de nuevo.' }, 409);
        await env.DB.batch([
          env.DB.prepare("UPDATE pedidos SET estado='confirmado', actualizado=? WHERE id=?").bind(now, id),
          env.DB.prepare("UPDATE numeros SET estado='vendido' WHERE pedido_id=?").bind(id),
        ]);
        return json({ ok: true });
      }
      if (acc === 'apartar') { // volver de confirmado a apartado
        await env.DB.batch([
          env.DB.prepare("UPDATE pedidos SET estado='apartado', actualizado=? WHERE id=? AND estado='confirmado'").bind(now, id),
          env.DB.prepare("UPDATE numeros SET estado='apartado' WHERE pedido_id=?").bind(id),
        ]);
        return json({ ok: true });
      }
      if (acc === 'rechazar') {
        await env.DB.batch([
          env.DB.prepare("UPDATE pedidos SET estado='rechazado', nota=?, actualizado=? WHERE id=?").bind(limpiar(body.nota, 200), now, id),
          env.DB.prepare('DELETE FROM numeros WHERE pedido_id=?').bind(id),
        ]);
        return json({ ok: true });
      }
      if (acc === 'eliminar') {
        await env.DB.batch([
          env.DB.prepare('DELETE FROM numeros WHERE pedido_id=?').bind(id),
          env.DB.prepare('DELETE FROM pedidos WHERE id=?').bind(id),
        ]);
        return json({ ok: true });
      }
      return json({ error: 'Acción desconocida.' }, 400);
    }

    if (m === 'POST' && ruta[0] === 'manual') {
      const b = await request.json().catch(() => ({}));
      const nombre = limpiar(b.nombre, 80);
      const telefono = String(b.telefono || '').replace(/[^\d+]/g, '').slice(0, 15);
      const nums = numerosValidos(b.numeros);
      const estado = b.estado === 'confirmado' ? 'confirmado' : 'apartado';
      if (nombre.length < 2) return json({ error: 'Escribe el nombre del comprador.' }, 400);
      if (!nums.length) return json({ error: 'Escribe al menos un número válido.' }, 400);
      if (nums.length > 200) return json({ error: 'Máximo 200 números por registro.' }, 400);
      const id = crypto.randomUUID();
      const est = estado === 'confirmado' ? 'vendido' : 'apartado';
      try {
        await env.DB.batch([
          env.DB.prepare(`INSERT INTO pedidos(id,nombre,telefono,numeros,total,estado,origen,nota,creado,actualizado)
                          VALUES(?,?,?,?,?,?,'manual',?,?,?)`)
            .bind(id, nombre, telefono, JSON.stringify(nums), nums.length * CFG.precio, estado, limpiar(b.nota, 200), now, now),
          ...nums.map((n) => env.DB.prepare('INSERT INTO numeros(numero, pedido_id, estado) VALUES(?, ?, ?)').bind(n, id, est)),
        ]);
      } catch {
        const ocup = (await env.DB.prepare(`SELECT numero FROM numeros WHERE numero IN (${nums.map(() => '?').join(',')})`)
          .bind(...nums).all()).results.map((r) => r.numero);
        return json({ error: 'Algunos números ya están ocupados.', ocupados: ocup }, 409);
      }
      return json({ ok: true, id });
    }

    if (m === 'POST' && ruta[0] === 'ganadores') {
      const b = await request.json().catch(() => ({}));
      const g = (Array.isArray(b.ganadores) ? b.ganadores : []).slice(0, 20)
        .map((v) => (v === '' || v == null ? '' : Number(v)))
        .map((v) => (v === '' || (Number.isInteger(v) && v >= CFG.desde && v < CFG.desde + CFG.cantidad) ? v : ''));
      await env.DB.prepare("INSERT INTO ajustes(clave, valor) VALUES('ganadores', ?) ON CONFLICT(clave) DO UPDATE SET valor=excluded.valor")
        .bind(JSON.stringify(g)).run();
      return json({ ok: true, ganadores: g });
    }

    return json({ error: 'Ruta no encontrada.' }, 404);
  } catch (e) {
    return json({ error: 'Error del servidor: ' + (e && e.message ? e.message : 'desconocido') }, 500);
  }
}
