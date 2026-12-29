import {
  App, C, err, cuerpo, dueno, personal, auditar, quien, puede, texto, lempiras, esFecha, jsonDe,
} from './comun';
import { utc, ahoraLocal, sumarDias, nombrePublico } from './lib';
import { enviarPush } from './push';

const METODOS = ['efectivo', 'tarjeta', 'transferencia'];
const TIPOS_PAGO = ['pago', 'anticipo', 'devolucion'];
const TIPOS_PROMO = ['porcentaje', 'monto', 'precio', 'combo'];

/** Rango de fechas de la URL (?desde=&hasta=), por omisión los últimos `dias` días hasta hoy. */
function rango(c: C, dias = 1) {
  const hoy = ahoraLocal().slice(0, 10);
  const hasta = esFecha(c.req.query('hasta')) ? c.req.query('hasta')! : hoy;
  let desde = esFecha(c.req.query('desde')) ? c.req.query('desde')! : sumarDias(hasta, -(dias - 1));
  if (desde > hasta) desde = hasta;
  // Máximo un año y unos días por consulta
  if (sumarDias(desde, 400) < hasta) desde = sumarDias(hasta, -400);
  return { desde, hasta, finExcl: sumarDias(hasta, 1) };
}
/** Cuánto se ha pagado de cada cita: pagos y anticipos menos devoluciones. */
export const SQL_PAGADO = `COALESCE((SELECT SUM(CASE WHEN p.tipo = 'devolucion' THEN -p.monto_l ELSE p.monto_l END) FROM pagos p WHERE p.cita_id = c.id), 0)`;
const celdaCsv = (v: unknown) => { const t = String(v ?? ''); return `"${(/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };

export function rutasNegocio(app: App) {
  // ---------- Caja ----------
  app.post('/api/pagos', personal, async (c) => {
    if (!(await puede(c, 'cobrar'))) return err(c, 'Tu usuario no puede registrar pagos. Pídeselo al dueño.', 403);
    const s = c.get('sesion');
    const d = await cuerpo(c);
    const tipo = TIPOS_PAGO.includes(d.tipo) ? d.tipo : 'pago';
    if (!METODOS.includes(d.metodo)) return err(c, 'Elige cómo pagó: efectivo, tarjeta o transferencia.');
    const monto = lempiras(d.monto_l);
    if (!monto) return err(c, 'Escribe el monto en lempiras.');
    let cita: any = null;
    if (d.cita_id) {
      cita = await c.env.DB.prepare(`SELECT c.id, c.codigo, c.barbero_id, c.total_l, c.estado, ${SQL_PAGADO} AS pagado FROM citas c WHERE c.id = ?`).bind(Number(d.cita_id)).first<any>();
      if (!cita) return err(c, 'Esa cita ya no existe.', 404);
      if (s.rol === 'barbero' && cita.barbero_id !== s.barbero_id) return err(c, 'Esa cita es de otro barbero.', 403);
      if (tipo === 'devolucion' && monto > cita.pagado) return err(c, `Solo se ha pagado L ${cita.pagado} de esa cita.`);
    } else if (s.rol !== 'dueno') return err(c, 'El pago debe ser de una cita.');
    const fecha = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(d.fecha ?? '')) ? d.fecha : ahoraLocal();
    const r = await c.env.DB.prepare(
      'INSERT INTO pagos (cita_id, tipo, metodo, monto_l, nota, barbero_id, registrado_por, fecha, creado_en) VALUES (?,?,?,?,?,?,?,?,?)')
      .bind(cita?.id ?? null, tipo, d.metodo, monto, texto(d.nota, 140), cita?.barbero_id ?? (Number(d.barbero_id) || null), await quien(c), fecha, utc()).run();
    await auditar(c, `Registró ${tipo === 'devolucion' ? 'una devolución' : tipo === 'anticipo' ? 'un anticipo' : 'un pago'}`, `L ${monto} en ${d.metodo}${cita ? ` · cita ${cita.codigo}` : ''}`);
    return c.json({ ok: true, id: r.meta.last_row_id });
  });

  app.delete('/api/pagos/:id', dueno, async (c) => {
    const p = await c.env.DB.prepare('SELECT p.*, c.codigo FROM pagos p LEFT JOIN citas c ON c.id = p.cita_id WHERE p.id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!p) return err(c, 'Ese pago ya no existe.', 404);
    await c.env.DB.prepare('DELETE FROM pagos WHERE id = ?').bind(p.id).run();
    await auditar(c, 'Borró un pago', `L ${p.monto_l} en ${p.metodo}${p.codigo ? ` · cita ${p.codigo}` : ''} (registrado por ${p.registrado_por})`);
    return c.json({ ok: true });
  });

  app.post('/api/gastos', dueno, async (c) => {
    const d = await cuerpo(c);
    const concepto = texto(d.concepto, 80);
    if (concepto.length < 2) return err(c, 'Escribe en qué fue el gasto.');
    const monto = lempiras(d.monto_l);
    if (!monto) return err(c, 'Escribe el monto en lempiras.');
    const fecha = esFecha(d.fecha) ? d.fecha : ahoraLocal().slice(0, 10);
    const categoria = texto(d.categoria, 30) || 'otros';
    const r = await c.env.DB.prepare('INSERT INTO gastos (fecha, concepto, categoria, monto_l, registrado_por, creado_en) VALUES (?,?,?,?,?,?)')
      .bind(fecha, concepto, categoria, monto, await quien(c), utc()).run();
    await auditar(c, 'Registró un gasto', `${concepto} · L ${monto}`);
    return c.json({ ok: true, id: r.meta.last_row_id });
  });
  app.delete('/api/gastos/:id', dueno, async (c) => {
    const g = await c.env.DB.prepare('SELECT * FROM gastos WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!g) return err(c, 'Ese gasto ya no existe.', 404);
    await c.env.DB.prepare('DELETE FROM gastos WHERE id = ?').bind(g.id).run();
    await auditar(c, 'Borró un gasto', `${g.concepto} · L ${g.monto_l}`);
    return c.json({ ok: true });
  });

  // Resumen de caja: lo cobrado por método, gastos, comisiones y ganancia
  app.get('/api/caja', dueno, async (c) => {
    const { desde, hasta, finExcl } = rango(c, 1);
    const [pagos, gastos, ventas, pendientes] = await Promise.all([
      c.env.DB.prepare(
        `SELECT p.id, p.tipo, p.metodo, p.monto_l, p.nota, p.fecha, p.registrado_por, c.codigo, c.nombre AS cliente, b.nombre AS barbero
         FROM pagos p LEFT JOIN citas c ON c.id = p.cita_id LEFT JOIN barberos b ON b.id = p.barbero_id
         WHERE p.fecha >= ?1 AND p.fecha < ?2 ORDER BY p.fecha DESC, p.id DESC`).bind(desde, finExcl).all<any>(),
      c.env.DB.prepare('SELECT * FROM gastos WHERE fecha >= ?1 AND fecha <= ?2 ORDER BY fecha DESC, id DESC').bind(desde, hasta).all<any>(),
      c.env.DB.prepare(
        `SELECT b.id, b.nombre, b.comision_pct, COUNT(*) AS atendidas, SUM(c.total_l) AS ventas_l
         FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.estado = 'terminada' AND c.inicio >= ?1 AND c.inicio < ?2
         GROUP BY b.id ORDER BY ventas_l DESC`).bind(desde, finExcl).all<any>(),
      c.env.DB.prepare(
        `SELECT c.id, c.codigo, c.nombre, c.inicio, c.total_l, c.metodo_pago, b.nombre AS barbero, ${SQL_PAGADO} AS pagado_l
         FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.estado = 'terminada' AND c.inicio >= ?1 AND c.inicio < ?2
           AND ${SQL_PAGADO} < c.total_l ORDER BY c.inicio DESC LIMIT 200`).bind(desde, finExcl).all<any>(),
    ]);
    const porMetodo: Record<string, number> = { efectivo: 0, tarjeta: 0, transferencia: 0 };
    let cobrado = 0, devoluciones = 0, anticipos = 0;
    const porDia: Record<string, number> = {};
    for (const p of pagos.results) {
      const v = p.tipo === 'devolucion' ? -p.monto_l : p.monto_l;
      porMetodo[p.metodo] = (porMetodo[p.metodo] ?? 0) + v;
      cobrado += v;
      if (p.tipo === 'devolucion') devoluciones += p.monto_l;
      if (p.tipo === 'anticipo') anticipos += p.monto_l;
      porDia[p.fecha.slice(0, 10)] = (porDia[p.fecha.slice(0, 10)] ?? 0) + v;
    }
    const totalGastos = gastos.results.reduce((s, g) => s + g.monto_l, 0);
    const comisiones = ventas.results.map((v) => ({ ...v, comision_l: Math.round((v.ventas_l * (v.comision_pct || 0)) / 100) }));
    const totalComisiones = comisiones.reduce((s, v) => s + v.comision_l, 0);
    return c.json({
      desde, hasta, cobrado_l: cobrado, por_metodo: porMetodo, devoluciones_l: devoluciones, anticipos_l: anticipos,
      gastos_l: totalGastos, comisiones_l: totalComisiones, ganancia_l: cobrado - totalGastos - totalComisiones,
      ventas_l: ventas.results.reduce((s, v) => s + v.ventas_l, 0),
      por_dia: Object.entries(porDia).sort().map(([fecha, monto_l]) => ({ fecha, monto_l })),
      pagos: pagos.results, gastos: gastos.results, comisiones, pendientes: pendientes.results,
    });
  });

  // ---------- Promociones ----------
  app.get('/api/promociones', dueno, async (c) => {
    const l = (await c.env.DB.prepare(
      `SELECT p.*, (SELECT COUNT(*) FROM citas c WHERE c.promocion IS NOT NULL AND json_extract(c.promocion, '$.id') = p.id AND c.estado != 'cancelada') AS usos
       FROM promociones p ORDER BY p.orden, p.id DESC`).all<any>()).results;
    return c.json({ promociones: l.map((p) => ({ ...p, servicios: jsonDe(p.servicios, []) })) });
  });
  app.post('/api/promociones', dueno, async (c) => {
    const d = await cuerpo(c);
    const nombre = texto(d.nombre, 60);
    if (nombre.length < 2) return err(c, 'Ponle un nombre a la promoción.');
    if (!TIPOS_PROMO.includes(d.tipo)) return err(c, 'Elige el tipo de promoción.');
    const valor = lempiras(d.valor);
    if (valor === null || (d.tipo === 'porcentaje' && (valor < 1 || valor > 100))) return err(c, d.tipo === 'porcentaje' ? 'El descuento va de 1 a 100 %.' : 'Escribe el monto en lempiras.');
    const servicios = Array.isArray(d.servicios) ? [...new Set(d.servicios.map(Number).filter(Boolean))].slice(0, 30) : [];
    if (d.tipo === 'combo' && servicios.length < 2) return err(c, 'Un combo lleva al menos dos servicios.');
    if (d.tipo === 'precio' && !servicios.length) return err(c, 'Elige a qué servicio aplica el precio especial.');
    const desde = esFecha(d.desde) ? d.desde : null, hasta = esFecha(d.hasta) ? d.hasta : null;
    if (desde && hasta && desde > hasta) return err(c, 'La fecha de fin es antes que la de inicio.');
    const vals = [nombre, texto(d.descripcion, 300), d.tipo, valor, JSON.stringify(servicios), desde, hasta, texto(d.condiciones, 300),
      Math.max(0, Math.min(100, Math.round(Number(d.min_visitas)) || 0)), d.activa === false ? 0 : 1];
    const id = Number(d.id) || null;
    if (id) {
      await c.env.DB.prepare(
        `UPDATE promociones SET nombre=?, descripcion=?, tipo=?, valor=?, servicios=?, desde=?, hasta=?, condiciones=?, min_visitas=?, activa=? WHERE id=?`)
        .bind(...vals, id).run();
      await auditar(c, 'Cambió una promoción', nombre);
      return c.json({ ok: true, id });
    }
    const r = await c.env.DB.prepare(
      `INSERT INTO promociones (nombre, descripcion, tipo, valor, servicios, desde, hasta, condiciones, min_visitas, activa, orden, creado_en)
       VALUES (?,?,?,?,?,?,?,?,?,?, (SELECT COALESCE(MAX(orden), 0) + 1 FROM promociones), ?)`).bind(...vals, utc()).run();
    await auditar(c, 'Creó una promoción', nombre);
    return c.json({ ok: true, id: r.meta.last_row_id });
  });
  app.delete('/api/promociones/:id', dueno, async (c) => {
    const p = await c.env.DB.prepare('SELECT id, nombre, foto_key FROM promociones WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!p) return err(c, 'Esa promoción ya no existe.', 404);
    await c.env.DB.prepare('DELETE FROM promociones WHERE id = ?').bind(p.id).run();
    if (p.foto_key) await c.env.ARCHIVOS?.delete(p.foto_key).catch(() => {});
    await auditar(c, 'Borró una promoción', p.nombre);
    return c.json({ ok: true });
  });
  // Enviar la promoción como notificación a los clientes que las activaron en su teléfono
  app.post('/api/promociones/:id/avisar', dueno, async (c) => {
    const p = await c.env.DB.prepare('SELECT * FROM promociones WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!p) return err(c, 'Esa promoción ya no existe.', 404);
    const subs = (await c.env.DB.prepare('SELECT endpoint, p256dh, auth FROM suscripciones_push WHERE cuenta_id IS NOT NULL').all<any>()).results;
    const r = await enviarPush(c.env, subs, { titulo: p.nombre, cuerpo: p.descripcion || 'Mira la promoción y reserva tu cita.', url: '', etiqueta: `promo-${p.id}` });
    await auditar(c, 'Envió una promoción a los clientes', `${p.nombre} · ${r.enviadas} teléfonos`);
    return c.json({ enviadas: r.enviadas, total: subs.length });
  });

  // ---------- Galería ----------
  app.get('/api/galeria', async (c) => {
    const l = (await c.env.DB.prepare(
      'SELECT g.id, g.foto_key, g.descripcion, g.barbero_id, b.nombre AS barbero FROM galeria g LEFT JOIN barberos b ON b.id = g.barbero_id ORDER BY g.orden, g.id DESC')
      .all<any>()).results;
    return c.json({ fotos: l });
  });
  app.put('/api/galeria/:id', dueno, async (c) => {
    const d = await cuerpo(c);
    await c.env.DB.prepare('UPDATE galeria SET descripcion = ?, barbero_id = ? WHERE id = ?')
      .bind(texto(d.descripcion, 140), Number(d.barbero_id) || null, Number(c.req.param('id'))).run();
    return c.json({ ok: true });
  });
  app.delete('/api/galeria/:id', dueno, async (c) => {
    const g = await c.env.DB.prepare('SELECT id, foto_key FROM galeria WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!g) return err(c, 'Esa foto ya no existe.', 404);
    await c.env.DB.prepare('DELETE FROM galeria WHERE id = ?').bind(g.id).run();
    await c.env.ARCHIVOS?.delete(g.foto_key).catch(() => {});
    await auditar(c, 'Borró una foto de la galería');
    return c.json({ ok: true });
  });

  // ---------- Reseñas ----------
  // El cliente califica desde la pantalla de su cita (el código es su llave), una vez y solo si ya lo atendieron
  app.post('/api/citas/:codigo/resena', async (c) => {
    const d = await cuerpo(c);
    const cita = await c.env.DB.prepare('SELECT id, barbero_id, estado, nombre FROM citas WHERE codigo = ?').bind(c.req.param('codigo').toUpperCase()).first<any>();
    if (!cita) return err(c, 'No encontramos esa cita.', 404);
    if (cita.estado !== 'terminada') return err(c, 'Podrás calificar cuando termine tu servicio.', 409);
    const estrellas = Math.round(Number(d.estrellas));
    if (!(estrellas >= 1 && estrellas <= 5)) return err(c, 'Elige de 1 a 5 estrellas.');
    try {
      await c.env.DB.prepare('INSERT INTO resenas (cita_id, barbero_id, estrellas, comentario, nombre_publico, creado_en) VALUES (?,?,?,?,?,?)')
        .bind(cita.id, cita.barbero_id, estrellas, texto(d.comentario, 400), nombrePublico(cita.nombre), utc()).run();
    } catch { return err(c, 'Ya calificaste esta cita. ¡Gracias!', 409); }
    return c.json({ ok: true });
  });
  app.get('/api/resenas', dueno, async (c) => {
    const l = (await c.env.DB.prepare(
      `SELECT r.*, b.nombre AS barbero, c.codigo, c.inicio FROM resenas r JOIN barberos b ON b.id = r.barbero_id JOIN citas c ON c.id = r.cita_id
       ORDER BY r.id DESC LIMIT 500`).all<any>()).results;
    return c.json({ resenas: l });
  });
  app.put('/api/resenas/:id', dueno, async (c) => {
    const d = await cuerpo(c);
    const r = await c.env.DB.prepare('SELECT r.id, r.nombre_publico, r.estrellas FROM resenas r WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!r) return err(c, 'Esa reseña ya no existe.', 404);
    await c.env.DB.prepare('UPDATE resenas SET visible = ? WHERE id = ?').bind(d.visible ? 1 : 0, r.id).run();
    await auditar(c, d.visible ? 'Mostró una reseña' : 'Ocultó una reseña', `${r.nombre_publico} · ${r.estrellas}★`);
    return c.json({ ok: true });
  });

  // Perfil público de un barbero
  app.get('/api/equipo/:id', async (c) => {
    const id = Number(c.req.param('id'));
    const b = await c.env.DB.prepare(
      'SELECT id, nombre, apodo, foto_key, descripcion, especialidades, horario FROM barberos WHERE id = ? AND activo = 1 AND atiende = 1').bind(id).first<any>();
    if (!b) return err(c, 'No encontramos a ese barbero.', 404);
    const [resenas, nota, trabajos, fotos, servicios] = await Promise.all([
      c.env.DB.prepare('SELECT estrellas, comentario, nombre_publico, creado_en FROM resenas WHERE barbero_id = ? AND visible = 1 ORDER BY id DESC LIMIT 30').bind(id).all<any>(),
      c.env.DB.prepare('SELECT ROUND(AVG(estrellas), 1) AS promedio, COUNT(*) AS cuantas FROM resenas WHERE barbero_id = ? AND visible = 1').bind(id).first<any>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS n FROM citas WHERE barbero_id = ? AND estado = 'terminada'`).bind(id).first<any>(),
      c.env.DB.prepare('SELECT id, foto_key, descripcion FROM galeria WHERE barbero_id = ? ORDER BY orden, id DESC LIMIT 30').bind(id).all<any>(),
      c.env.DB.prepare('SELECT id, nombre, precio_l, barberos FROM servicios WHERE activo = 1 ORDER BY orden, id').all<any>(),
    ]);
    const hoy = ahoraLocal().slice(0, 10);
    const libres = (await c.env.DB.prepare('SELECT desde, hasta, motivo FROM dias_libres WHERE (barbero_id = ? OR barbero_id IS NULL) AND hasta >= ? ORDER BY desde LIMIT 10')
      .bind(id, hoy).all<any>()).results;
    return c.json({
      barbero: { ...b, horario: b.horario ? JSON.parse(b.horario) : null }, resenas: resenas.results, promedio: nota?.promedio ?? null,
      cuantas: nota?.cuantas ?? 0, trabajos: trabajos?.n ?? 0, fotos: fotos.results, dias_libres: libres,
      servicios: servicios.results.filter((s) => { const l = jsonDe<number[] | null>(s.barberos, null); return !Array.isArray(l) || l.includes(id); })
        .map(({ barberos, ...s }) => s),
    });
  });

  // ---------- Inventario ----------
  app.get('/api/inventario', dueno, async (c) => {
    const [productos, movimientos] = await Promise.all([
      c.env.DB.prepare('SELECT * FROM productos ORDER BY activo DESC, categoria, nombre').all<any>(),
      c.env.DB.prepare('SELECT m.*, p.nombre AS producto, p.unidad FROM movimientos m JOIN productos p ON p.id = m.producto_id ORDER BY m.id DESC LIMIT 100').all<any>(),
    ]);
    const alertas = productos.results.filter((p) => p.activo && p.existencia <= p.minimo);
    return c.json({ productos: productos.results, movimientos: movimientos.results, alertas, valor_l: Math.round(productos.results.reduce((s, p) => s + Math.max(0, p.existencia) * p.costo_l, 0)) });
  });
  app.post('/api/productos', dueno, async (c) => {
    const d = await cuerpo(c);
    const nombre = texto(d.nombre, 60);
    if (nombre.length < 2) return err(c, 'Escribe el nombre del producto.');
    const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n < 1e7 ? Math.round(n * 100) / 100 : 0; };
    const vals = [nombre, texto(d.categoria, 30) || 'otros', texto(d.unidad, 20) || 'unidades', num(d.minimo), lempiras(d.costo_l) ?? 0, d.activo === false ? 0 : 1];
    const id = Number(d.id) || null;
    if (id) {
      await c.env.DB.prepare('UPDATE productos SET nombre=?, categoria=?, unidad=?, minimo=?, costo_l=?, activo=? WHERE id=?').bind(...vals, id).run();
      await auditar(c, 'Cambió un producto', nombre);
      return c.json({ ok: true, id });
    }
    const inicial = num(d.existencia);
    const r = await c.env.DB.prepare('INSERT INTO productos (nombre, categoria, unidad, minimo, costo_l, activo, existencia, creado_en) VALUES (?,?,?,?,?,?,?,?)')
      .bind(...vals, inicial, utc()).run();
    if (inicial) await c.env.DB.prepare(`INSERT INTO movimientos (producto_id, tipo, cantidad, nota, registrado_por, creado_en) VALUES (?, 'ajuste', ?, 'Existencia inicial', ?, ?)`)
      .bind(r.meta.last_row_id, inicial, await quien(c), utc()).run();
    await auditar(c, 'Agregó un producto', nombre);
    return c.json({ ok: true, id: r.meta.last_row_id });
  });
  app.delete('/api/productos/:id', dueno, async (c) => {
    const p = await c.env.DB.prepare('SELECT id, nombre FROM productos WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!p) return err(c, 'Ese producto ya no existe.', 404);
    await c.env.DB.batch([
      c.env.DB.prepare('DELETE FROM movimientos WHERE producto_id = ?').bind(p.id),
      c.env.DB.prepare('DELETE FROM productos WHERE id = ?').bind(p.id),
    ]);
    await auditar(c, 'Borró un producto', p.nombre);
    return c.json({ ok: true });
  });
  // Compra (suma), uso (resta) o ajuste (deja la existencia en el número contado)
  app.post('/api/productos/:id/movimiento', dueno, async (c) => {
    const d = await cuerpo(c);
    const p = await c.env.DB.prepare('SELECT * FROM productos WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!p) return err(c, 'Ese producto ya no existe.', 404);
    const n = Math.round(Number(d.cantidad) * 100) / 100;
    if (!Number.isFinite(n) || n < 0 || n > 1e6 || (d.tipo !== 'ajuste' && n === 0)) return err(c, 'Escribe una cantidad válida.');
    let cantidad: number;
    if (d.tipo === 'compra') cantidad = n;
    else if (d.tipo === 'uso') {
      if (n > p.existencia) return err(c, `Solo quedan ${p.existencia} ${p.unidad} de ${p.nombre}. Registra primero la compra o ajusta la existencia.`);
      cantidad = -n;
    }
    else if (d.tipo === 'ajuste') cantidad = Math.round((n - p.existencia) * 100) / 100;
    else return err(c, 'Tipo de movimiento no válido.');
    const costo = d.tipo === 'compra' ? lempiras(d.costo_l) ?? 0 : 0;
    await c.env.DB.batch([
      c.env.DB.prepare('INSERT INTO movimientos (producto_id, tipo, cantidad, costo_l, nota, registrado_por, creado_en) VALUES (?,?,?,?,?,?,?)')
        .bind(p.id, d.tipo, cantidad, costo, texto(d.nota, 140), await quien(c), utc()),
      c.env.DB.prepare('UPDATE productos SET existencia = ROUND(existencia + ?, 2) WHERE id = ?').bind(cantidad, p.id),
      // Una compra con costo actualiza el costo por unidad
      ...(d.tipo === 'compra' && costo && n ? [c.env.DB.prepare('UPDATE productos SET costo_l = ? WHERE id = ?').bind(Math.round(costo / n), p.id)] : []),
    ]);
    await auditar(c, d.tipo === 'compra' ? 'Registró una compra' : d.tipo === 'uso' ? 'Registró uso de producto' : 'Ajustó existencia', `${p.nombre}: ${cantidad > 0 ? '+' : ''}${cantidad} ${p.unidad}`);
    return c.json({ ok: true });
  });

  // ---------- Reportes ----------
  app.get('/api/reportes', dueno, async (c) => {
    const { desde, hasta, finExcl } = rango(c, 30);
    const citas = (await c.env.DB.prepare(
      `SELECT c.id, c.inicio, c.estado, c.servicios, c.total_l, c.nombre, c.telefono, c.cuenta_id, c.barbero_id, b.nombre AS barbero, ${SQL_PAGADO} AS pagado_l
       FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.inicio >= ?1 AND c.inicio < ?2`).bind(desde, finExcl).all<any>()).results;
    const [notas, nuevas, gastos] = await Promise.all([
      c.env.DB.prepare(`SELECT r.barbero_id, ROUND(AVG(r.estrellas), 1) AS promedio, COUNT(*) AS cuantas FROM resenas r JOIN citas c ON c.id = r.cita_id
        WHERE c.inicio >= ?1 AND c.inicio < ?2 GROUP BY r.barbero_id`).bind(desde, finExcl).all<any>(),
      c.env.DB.prepare('SELECT COUNT(*) AS n FROM cuentas WHERE creado_en >= ?1 AND creado_en < ?2').bind(desde, finExcl).first<any>(),
      c.env.DB.prepare('SELECT COALESCE(SUM(monto_l), 0) AS n FROM gastos WHERE fecha >= ?1 AND fecha <= ?2').bind(desde, hasta).first<any>(),
    ]);
    const cuenta = { total: 0, completadas: 0, canceladas: 0, no_asistio: 0, pendientes: 0, en_atencion: 0 };
    const servicios: Record<string, any> = {}, barberos: Record<number, any> = {}, clientes: Record<string, any> = {};
    const porDia: Record<string, any> = {}, porHora: Record<string, number> = {}, porSemana: Record<number, number> = {};
    let ventas = 0, cobrado = 0;
    for (const x of citas) {
      cuenta.total++;
      const b = (barberos[x.barbero_id] ??= { barbero: x.barbero, reservas: 0, completadas: 0, no_asistio: 0, ventas_l: 0 });
      b.reservas++;
      const dia = (porDia[x.inicio.slice(0, 10)] ??= { fecha: x.inicio.slice(0, 10), citas: 0, completadas: 0, ventas_l: 0 });
      if (x.estado !== 'cancelada') {
        dia.citas++;
        porHora[x.inicio.slice(11, 13)] = (porHora[x.inicio.slice(11, 13)] ?? 0) + 1;
        const ds = new Date(x.inicio.slice(0, 10) + 'T00:00:00Z').getUTCDay();
        porSemana[ds] = (porSemana[ds] ?? 0) + 1;
        for (const s of JSON.parse(x.servicios)) {
          const ps = (servicios[s.nombre] ??= { servicio: s.nombre, cantidad: 0, ingresos_l: 0 });
          ps.cantidad++; if (x.estado === 'terminada') ps.ingresos_l += s.precio_l;
        }
      }
      if (x.estado === 'terminada') {
        cuenta.completadas++; b.completadas++; b.ventas_l += x.total_l; ventas += x.total_l; cobrado += x.pagado_l;
        dia.completadas++; dia.ventas_l += x.total_l;
        const k = x.telefono || `${x.nombre}`.toLowerCase();
        const cl = (clientes[k] ??= { nombre: x.nombre, telefono: x.telefono, visitas: 0, gastado_l: 0, ultima: x.inicio });
        cl.visitas++; cl.gastado_l += x.total_l; if (x.inicio > cl.ultima) { cl.ultima = x.inicio; cl.nombre = x.nombre; }
      } else if (x.estado === 'cancelada') cuenta.canceladas++;
      else if (x.estado === 'no_llego') { cuenta.no_asistio++; b.no_asistio++; }
      else if (x.estado === 'en_atencion') cuenta.en_atencion++;
      else cuenta.pendientes++;
    }
    for (const n of notas.results) if (barberos[n.barbero_id]) Object.assign(barberos[n.barbero_id], { promedio: n.promedio, resenas: n.cuantas });
    const distintos = new Set(citas.filter((x) => x.estado !== 'cancelada').map((x) => x.telefono || x.nombre.toLowerCase())).size;
    return c.json({
      desde, hasta, ...cuenta, clientes: distintos, cuentas_nuevas: nuevas?.n ?? 0, ventas_l: ventas, cobrado_l: cobrado, gastos_l: gastos?.n ?? 0,
      ticket_promedio_l: cuenta.completadas ? Math.round(ventas / cuenta.completadas) : 0,
      servicios: Object.values(servicios).sort((a, b) => b.cantidad - a.cantidad),
      barberos: Object.values(barberos).sort((a, b) => b.reservas - a.reservas),
      frecuentes: Object.values(clientes).sort((a, b) => b.visitas - a.visitas || b.gastado_l - a.gastado_l).slice(0, 30),
      por_dia: Object.values(porDia).sort((a, b) => (a.fecha < b.fecha ? -1 : 1)),
      por_hora: Object.entries(porHora).sort().map(([hora, cantidad]) => ({ hora, cantidad })),
      por_dia_semana: [0, 1, 2, 3, 4, 5, 6].map((d) => ({ dia: d, cantidad: porSemana[d] ?? 0 })),
    });
  });

  // Exportar citas del rango en CSV (Excel)
  app.get('/api/reportes/citas.csv', dueno, async (c) => {
    const { desde, finExcl } = rango(c, 30);
    const filas = (await c.env.DB.prepare(
      `SELECT c.codigo, c.inicio, c.fin, c.estado, c.nombre, c.servicios, c.total_l, c.descuento_l, c.metodo_pago, b.nombre AS barbero, ${SQL_PAGADO} AS pagado_l
       FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.inicio >= ?1 AND c.inicio < ?2 ORDER BY c.inicio`).bind(desde, finExcl).all<any>()).results;
    const ESTADO: Record<string, string> = { agendada: 'Agendada', en_atencion: 'En atención', terminada: 'Completada', no_llego: 'No asistió', cancelada: 'Cancelada' };
    const csv = ['Código,Fecha,Hora,Fin,Estado,Cliente,Servicios,Barbero,Total (L),Descuento (L),Pagado (L),Pago elegido',
      ...filas.map((f) => [f.codigo, f.inicio.slice(0, 10), f.inicio.slice(11), (f.fin ?? '').slice(11), ESTADO[f.estado] ?? f.estado, f.nombre,
        JSON.parse(f.servicios).map((s: any) => s.nombre + (s.opcion ? ` (${s.opcion})` : '')).join(' + '), f.barbero, f.total_l, f.descuento_l, f.pagado_l, f.metodo_pago ?? '']
        .map(celdaCsv).join(','))].join('\n');
    return new Response('\ufeff' + csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="citas-${desde}.csv"` } });
  });

  // ---------- Historial de cambios y copia de seguridad ----------
  app.get('/api/auditoria', dueno, async (c) => {
    const antes = Number(c.req.query('antes')) || 1e12;
    const l = (await c.env.DB.prepare('SELECT * FROM auditoria WHERE id < ? ORDER BY id DESC LIMIT 100').bind(antes).all<any>()).results;
    return c.json({ cambios: l });
  });
  app.get('/api/respaldo', dueno, async (c) => {
    const tablas: Record<string, string> = {
      barberia: 'SELECT * FROM barberia',
      barberos: 'SELECT id, nombre, apodo, foto_key, orden, activo, es_admin, atiende, telefono, duracion_cita_min, descripcion, especialidades, horario, comision_pct, permisos FROM barberos',
      servicios: 'SELECT * FROM servicios', citas: 'SELECT * FROM citas', clientes: 'SELECT * FROM clientes',
      cuentas: 'SELECT id, nombre, telefono, email, barbero_favorito, creado_en FROM cuentas',
      pagos: 'SELECT * FROM pagos', gastos: 'SELECT * FROM gastos', promociones: 'SELECT * FROM promociones', galeria: 'SELECT * FROM galeria',
      resenas: 'SELECT * FROM resenas', productos: 'SELECT * FROM productos', movimientos: 'SELECT * FROM movimientos',
      dias_libres: 'SELECT * FROM dias_libres', bloqueos: 'SELECT * FROM bloqueos', usuarios: 'SELECT id, email, nombre, rol, creado_en FROM usuarios',
      ruleta_premios: 'SELECT * FROM ruleta_premios', ruleta_giros: 'SELECT * FROM ruleta_giros',
      auditoria: 'SELECT * FROM auditoria ORDER BY id DESC LIMIT 5000',
    };
    const salida: Record<string, unknown> = { creado_en: utc(), version: 1 };
    for (const [t, sql] of Object.entries(tablas)) salida[t] = (await c.env.DB.prepare(sql).all()).results;
    await auditar(c, 'Descargó una copia de seguridad');
    return new Response(JSON.stringify(salida, null, 1), {
      headers: { 'content-type': 'application/json; charset=utf-8', 'content-disposition': `attachment; filename="respaldo-olimpo-${ahoraLocal().slice(0, 10)}.json"`, 'cache-control': 'no-store' },
    });
  });

  // ---------- Calendario por semana o mes ----------
  app.get('/api/calendario', personal, async (c) => {
    const s = c.get('sesion');
    const desde = esFecha(c.req.query('desde')) ? c.req.query('desde')! : ahoraLocal().slice(0, 10);
    const dias = Math.min(42, Math.max(1, Number(c.req.query('dias')) || 7));
    const hasta = sumarDias(desde, dias);
    const barbero = s.rol === 'barbero' ? s.barbero_id : Number(c.req.query('barbero')) || null;
    const [citas, libres] = await Promise.all([
      c.env.DB.prepare(
        `SELECT c.id, c.codigo, c.barbero_id, c.inicio, c.fin, c.duracion_min, c.estado, c.nombre, c.servicios, c.total_l, c.confirmada_en, c.llego_en, b.nombre AS barbero
         FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.inicio >= ?1 AND c.inicio < ?2 AND (?3 IS NULL OR c.barbero_id = ?3)
         ORDER BY c.inicio`).bind(desde, hasta, barbero).all<any>(),
      c.env.DB.prepare('SELECT d.*, b.nombre AS barbero FROM dias_libres d LEFT JOIN barberos b ON b.id = d.barbero_id WHERE d.hasta >= ?1 AND d.desde < ?2 AND (?3 IS NULL OR d.barbero_id IS NULL OR d.barbero_id = ?3)')
        .bind(desde, hasta, barbero).all<any>(),
    ]);
    return c.json({ desde, dias, barbero_id: barbero, ahora: ahoraLocal(), citas: citas.results.map((x) => ({ ...x, servicios: JSON.parse(x.servicios) })), dias_libres: libres.results });
  });

  // ---------- Vacaciones, descansos y feriados ----------
  app.get('/api/dias-libres', personal, async (c) => {
    const l = (await c.env.DB.prepare('SELECT d.*, b.nombre AS barbero FROM dias_libres d LEFT JOIN barberos b ON b.id = d.barbero_id WHERE d.hasta >= ? ORDER BY d.desde')
      .bind(sumarDias(ahoraLocal().slice(0, 10), -60)).all<any>()).results;
    return c.json({ dias_libres: l });
  });
  app.post('/api/dias-libres', dueno, async (c) => {
    const d = await cuerpo(c);
    if (!esFecha(d.desde) || !esFecha(d.hasta || d.desde)) return err(c, 'Elige las fechas.');
    const hasta = d.hasta || d.desde;
    if (hasta < d.desde) return err(c, 'La fecha final es antes que la inicial.');
    const barbero = Number(d.barbero_id) || null;
    const motivo = texto(d.motivo, 60);
    // Avisa si ya hay citas agendadas en esos días
    const citas = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM citas WHERE estado = 'agendada' AND inicio >= ? AND inicio < ? AND (? IS NULL OR barbero_id = ?)`)
      .bind(d.desde, sumarDias(hasta, 1), barbero, barbero).first<any>();
    const r = await c.env.DB.prepare('INSERT INTO dias_libres (barbero_id, desde, hasta, motivo, creado_en) VALUES (?,?,?,?,?)').bind(barbero, d.desde, hasta, motivo, utc()).run();
    await auditar(c, barbero ? 'Agregó días libres' : 'Agregó un cierre de la barbería', `${d.desde} a ${hasta}${motivo ? ` · ${motivo}` : ''}`);
    return c.json({ ok: true, id: r.meta.last_row_id, citas_afectadas: citas.n });
  });
  app.delete('/api/dias-libres/:id', dueno, async (c) => {
    const x = await c.env.DB.prepare('SELECT * FROM dias_libres WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!x) return err(c, 'Ya no existe.', 404);
    await c.env.DB.prepare('DELETE FROM dias_libres WHERE id = ?').bind(x.id).run();
    await auditar(c, 'Quitó días libres', `${x.desde} a ${x.hasta}`);
    return c.json({ ok: true });
  });

  // ---------- Números del barbero: ganancias, comisión e historial ----------
  app.get('/api/mis-numeros', personal, async (c) => {
    const s = c.get('sesion');
    if (!(await puede(c, 'ver_ganancias'))) return err(c, 'Tu usuario no tiene acceso a las ganancias. Pídeselo al dueño.', 403);
    const id = s.rol === 'barbero' ? s.barbero_id : Number(c.req.query('barbero')) || s.barbero_id;
    if (!id) return err(c, 'Elige un barbero.');
    const { desde, hasta, finExcl } = rango(c, 30);
    const [b, citas, nota] = await Promise.all([
      c.env.DB.prepare('SELECT id, nombre, comision_pct FROM barberos WHERE id = ?').bind(id).first<any>(),
      c.env.DB.prepare(
        `SELECT c.id, c.codigo, c.inicio, c.estado, c.nombre, c.servicios, c.total_l, ${SQL_PAGADO} AS pagado_l
         FROM citas c WHERE c.barbero_id = ?1 AND c.inicio >= ?2 AND c.inicio < ?3 AND c.estado IN ('terminada', 'no_llego') ORDER BY c.inicio DESC`)
        .bind(id, desde, finExcl).all<any>(),
      c.env.DB.prepare('SELECT ROUND(AVG(estrellas), 1) AS promedio, COUNT(*) AS cuantas FROM resenas WHERE barbero_id = ? AND visible = 1').bind(id).first<any>(),
    ]);
    if (!b) return err(c, 'Ese barbero ya no existe.', 404);
    const hechas = citas.results.filter((x) => x.estado === 'terminada');
    const ventas = hechas.reduce((s2, x) => s2 + x.total_l, 0);
    return c.json({
      desde, hasta, barbero: b, atendidas: hechas.length, no_asistieron: citas.results.length - hechas.length,
      ventas_l: ventas, cobrado_l: hechas.reduce((s2, x) => s2 + x.pagado_l, 0), comision_pct: b.comision_pct,
      comision_l: Math.round((ventas * (b.comision_pct || 0)) / 100), promedio: nota?.promedio ?? null, resenas: nota?.cuantas ?? 0,
      historial: hechas.map((x) => ({ ...x, servicios: JSON.parse(x.servicios) })),
    });
  });

  // ---------- Detalle de un cliente ----------
  app.get('/api/clientes/:id', personal, async (c) => {
    if (!(await puede(c, 'ver_clientes'))) return err(c, 'Tu usuario no puede ver los clientes.', 403);
    const k = await c.env.DB.prepare('SELECT * FROM clientes WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!k) return err(c, 'Ese cliente ya no existe.', 404);
    const cu = k.telefono ? await c.env.DB.prepare('SELECT id, nombre, email, creado_en, barbero_favorito FROM cuentas WHERE telefono = ?').bind(k.telefono).first<any>() : null;
    const citas = (await c.env.DB.prepare(
      `SELECT c.id, c.codigo, c.inicio, c.estado, c.servicios, c.total_l, c.notas, b.nombre AS barbero, ${SQL_PAGADO} AS pagado_l
       FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.cliente_id = ?1 OR (?2 IS NOT NULL AND c.telefono = ?2) OR (?3 IS NOT NULL AND c.cuenta_id = ?3)
       ORDER BY c.inicio DESC LIMIT 200`).bind(k.id, k.telefono, cu?.id ?? null).all<any>()).results;
    const ids = citas.map((x) => x.id);
    const pagos = ids.length ? (await c.env.DB.prepare(`SELECT p.*, c.codigo FROM pagos p JOIN citas c ON c.id = p.cita_id WHERE p.cita_id IN (${ids.map(() => '?').join(',')}) ORDER BY p.fecha DESC`)
      .bind(...ids).all<any>()).results : [];
    const ahora = ahoraLocal();
    const lista = citas.map((x) => ({ ...x, servicios: JSON.parse(x.servicios) }));
    return c.json({
      cliente: k, cuenta: cu, pagos, proximas: lista.filter((x) => x.estado === 'agendada' && x.inicio >= ahora.slice(0, 10)).reverse(),
      historial: lista.filter((x) => !(x.estado === 'agendada' && x.inicio >= ahora.slice(0, 10))),
    });
  });

  // Pedir varias cosas del panel de una vez cuando hace falta (por ahora: alertas para el inicio del panel)
  app.get('/api/alertas', dueno, async (c) => {
    const [stock, pendientes, resenas] = await Promise.all([
      c.env.DB.prepare('SELECT COUNT(*) AS n FROM productos WHERE activo = 1 AND existencia <= minimo').first<any>(),
      c.env.DB.prepare(`SELECT COUNT(*) AS n FROM citas WHERE estado = 'agendada' AND confirmada_en IS NULL AND inicio >= ?`).bind(ahoraLocal()).first<any>(),
      c.env.DB.prepare('SELECT COUNT(*) AS n FROM resenas WHERE creado_en >= ?').bind(new Date(Date.now() - 7 * 864e5).toISOString()).first<any>(),
    ]);
    return c.json({ stock_bajo: stock.n, por_confirmar: pendientes.n, resenas_semana: resenas.n });
  });
}

