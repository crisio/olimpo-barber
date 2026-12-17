import {
  App, C, err, cuerpo, ip, demasiados, anotarIntento, limpiarNombre, dueno, auditar, escaparHtml, jsonDe, VERSION_API,
} from './comun';
import { Env, utc, ahoraLocal, sha256, aleatorioHex, hashPin, pinValido, normalizarTel, fechaTexto, nombreNegocio } from './lib';
import { clavesVapid, enviarPush, guardarSuscripcion } from './push';
import { enviarWA } from './whatsapp';

// ---------- Sesión del cliente (cabecera x-cuenta) ----------
export async function leerCuenta(c: C): Promise<{ id: number } | null> {
  const t = c.req.header('x-cuenta');
  if (!t) return null;
  return await c.env.DB.prepare('SELECT cuenta_id AS id FROM sesiones_cuenta WHERE token_hash = ? AND expira_en > ?')
    .bind(await sha256(t), utc()).first<{ id: number }>().catch(() => null);
}
export const cliente = async (c: C, next: () => Promise<void>) => {
  const cu = await leerCuenta(c);
  if (!cu) return err(c, 'Inicia sesión en tu cuenta.', 401);
  c.set('cuenta', cu);
  await next();
};
async function crearSesionCuenta(c: C, cuenta_id: number) {
  const token = aleatorioHex(32);
  await c.env.DB.prepare('INSERT INTO sesiones_cuenta (token_hash, cuenta_id, expira_en) VALUES (?, ?, ?)')
    .bind(await sha256(token), cuenta_id, new Date(Date.now() + 90 * 864e5).toISOString()).run();
  return token;
}

/** Correo con Resend. Devuelve true si salió. */
export async function enviarCorreo(env: Env, para: string, asunto: string, html: string) {
  if (!env.RESEND_API_KEY) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ from: env.RESEND_FROM, to: [para], subject: asunto, html }),
  }).catch(() => null);
  if (r && !r.ok) console.error('Resend', r.status, await r.text());
  return !!r?.ok;
}

// ---------- Avisos al cliente ----------
export type TipoAviso = 'reservada' | 'confirmada' | 'recordatorio' | 'cambio' | 'cancelada';
export const MENSAJES_BASE: Record<TipoAviso, string> = {
  reservada: 'Reservaste en {negocio}: {cuando} con {barbero}. Tu código es {codigo}.',
  confirmada: '{nombre}, tu cita en {negocio} quedó confirmada: {cuando} con {barbero}.',
  recordatorio: '{nombre}, tu cita en {negocio} es {cuando} con {barbero}. Llega puntual: después de {tolerancia} min se pierde la hora.',
  cambio: '{nombre}, tu cita en {negocio} cambió: ahora es {cuando} con {barbero}.',
  cancelada: '{nombre}, tu cita en {negocio} de {cuando} se canceló. Puedes reservar otra cuando quieras.',
};
const TITULOS: Record<TipoAviso, string> = {
  reservada: 'Cita reservada', confirmada: 'Cita confirmada', recordatorio: 'Tu cita es pronto', cambio: 'Tu cita cambió', cancelada: 'Cita cancelada',
};
export function textoAviso(plantilla: string, v: Record<string, string | number>) {
  return plantilla.replace(/\{(\w+)\}/g, (m, k) => (k in v ? String(v[k]) : m));
}

/**
 * Avisa al cliente por notificación en su teléfono (si tiene cuenta y las activó) y, para cambios hechos
 * por el negocio, también por WhatsApp. `whatsapp` = false cuando el aviso ya sale por otro camino.
 */
export async function avisarCliente(env: Env, codigo: string, tipo: TipoAviso, opts: { whatsapp?: boolean } = {}) {
  const x = await env.DB.prepare(
    `SELECT c.id, c.codigo, c.nombre, c.telefono, c.inicio, c.cuenta_id, b.nombre AS barbero, k.consentimiento
     FROM citas c JOIN barberos b ON b.id = c.barbero_id LEFT JOIN clientes k ON k.id = c.cliente_id WHERE c.codigo = ?`).bind(codigo).first<any>();
  if (!x) return;
  const n = await env.DB.prepare('SELECT nombre, tolerancia_min, mensajes FROM barberia WHERE id = 1').first<any>();
  const propios = jsonDe<Record<string, string>>(n.mensajes, {});
  const texto = textoAviso(propios[tipo] || MENSAJES_BASE[tipo], {
    nombre: x.nombre.split(' ')[0], negocio: n.nombre, cuando: fechaTexto(x.inicio), barbero: x.barbero, codigo: x.codigo, tolerancia: n.tolerancia_min,
  });
  const subs = (await env.DB.prepare(
    `SELECT endpoint, p256dh, auth FROM suscripciones_push WHERE cuenta_id IS NOT NULL AND (cuenta_id = ?1
       OR cuenta_id IN (SELECT id FROM cuentas WHERE telefono = ?2))`).bind(x.cuenta_id, x.telefono).all<any>().catch(() => ({ results: [] }))).results;
  await enviarPush(env, subs, { titulo: TITULOS[tipo], cuerpo: texto, url: `c/${x.codigo}`, etiqueta: `cita-${x.codigo}` });
  if (opts.whatsapp && x.telefono && x.consentimiento !== 0) await enviarWA(env, x.telefono, texto, { cita_id: x.id, tipo: `cliente_${tipo}` });
  return texto;
}

// ---------- Rutas ----------
const CLAVE_MIN = 6;
const usuarioDe = (v: unknown) => {
  const t = String(v ?? '').trim().toLowerCase();
  if (t.includes('@')) return { email: t.slice(0, 120) };
  const tel = normalizarTel(t);
  return tel ? { telefono: tel } : null;
};
const ocultarCorreo = (e: string) => e.replace(/^(.)(.*)(@.*)$/, (_m, a, b, d) => `${a}${'•'.repeat(Math.min(6, b.length))}${d}`);

export function rutasCuentas(app: App) {
  app.post('/api/cuenta/registro', async (c) => {
    const d = await cuerpo(c);
    if (await demasiados(c, `registro:${ip(c)}`, 6, 60)) return err(c, 'Demasiados intentos. Espera un rato.', 429);
    const nombre = limpiarNombre(d.nombre);
    if (nombre.length < 2) return err(c, 'Escribe tu nombre completo.');
    const telefono = normalizarTel(String(d.telefono ?? ''));
    if (!telefono) return err(c, 'Revisa tu número (8 dígitos).');
    const email = String(d.email ?? '').trim().toLowerCase();
    if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return err(c, 'Revisa tu correo.');
    const clave = String(d.clave ?? '');
    if (clave.length < CLAVE_MIN) return err(c, `La contraseña debe tener al menos ${CLAVE_MIN} caracteres.`);
    await anotarIntento(c, `registro:${ip(c)}`);
    const ya = await c.env.DB.prepare('SELECT id FROM cuentas WHERE telefono = ? OR (email IS NOT NULL AND email = ?)').bind(telefono, email || null).first();
    if (ya) return err(c, 'Ya hay una cuenta con ese número o correo. Inicia sesión.', 409);
    const r = await c.env.DB.prepare('INSERT INTO cuentas (nombre, telefono, email, clave_hash, creado_en) VALUES (?, ?, ?, ?, ?)')
      .bind(nombre, telefono, email || null, await hashPin(clave), utc()).run();
    const id = Number(r.meta.last_row_id);
    // Sus citas anteriores con ese número pasan a su cuenta
    await c.env.DB.prepare('UPDATE citas SET cuenta_id = ? WHERE telefono = ? AND cuenta_id IS NULL').bind(id, telefono).run();
    return c.json({ token: await crearSesionCuenta(c, id) });
  });

  app.post('/api/cuenta/entrar', async (c) => {
    const d = await cuerpo(c);
    const u = usuarioDe(d.usuario);
    if (!u) return err(c, 'Escribe tu número o tu correo.');
    const clave = `entrar:${u.telefono ?? u.email}`;
    if (await demasiados(c, clave, 6) || await demasiados(c, `entrar:${ip(c)}`, 15)) return err(c, 'Demasiados intentos. Espera 15 minutos.', 429);
    const cu = await c.env.DB.prepare(`SELECT id, clave_hash FROM cuentas WHERE ${u.telefono ? 'telefono' : 'email'} = ?`).bind(u.telefono ?? u.email).first<any>();
    if (!cu || !(await pinValido(String(d.clave ?? ''), cu.clave_hash))) {
      await anotarIntento(c, clave); await anotarIntento(c, `entrar:${ip(c)}`);
      return err(c, 'Número, correo o contraseña incorrectos.', 401);
    }
    return c.json({ token: await crearSesionCuenta(c, cu.id) });
  });

  // Recuperar la contraseña: un código de 6 números al correo de la cuenta
  app.post('/api/cuenta/recuperar', async (c) => {
    const u = usuarioDe((await cuerpo(c)).usuario);
    if (!u) return err(c, 'Escribe tu número o tu correo.');
    if (await demasiados(c, `recuperar:${ip(c)}`, 5)) return err(c, 'Demasiados intentos. Espera 15 minutos.', 429);
    await anotarIntento(c, `recuperar:${ip(c)}`);
    const cu = await c.env.DB.prepare(`SELECT id, nombre, email FROM cuentas WHERE ${u.telefono ? 'telefono' : 'email'} = ?`).bind(u.telefono ?? u.email).first<any>();
    if (!cu?.email) return c.json({ ok: true, correo: null });
    const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
    await c.env.DB.prepare('INSERT OR REPLACE INTO codigos_cuenta (cuenta_id, codigo_hash, expira_en) VALUES (?, ?, ?)')
      .bind(cu.id, await sha256(`${cu.id}:${codigo}`), new Date(Date.now() + 15 * 60e3).toISOString()).run();
    const negocio = escaparHtml(await nombreNegocio(c.env));
    const salio = await enviarCorreo(c.env, cu.email, `${codigo} es tu código de ${negocio}`,
      `<div style="font-family:sans-serif;max-width:420px"><h2>${negocio}</h2><p>Hola ${escaparHtml(cu.nombre.split(' ')[0])}, tu código para crear una contraseña nueva es:</p><p style="font-size:34px;letter-spacing:6px;font-weight:700">${codigo}</p><p>Vence en 15 minutos. Si no lo pediste, ignora este correo.</p></div>`);
    const r: any = { ok: true, correo: ocultarCorreo(cu.email), enviado: salio };
    if (!salio && c.env.ENTORNO === 'dev') r.codigo_dev = codigo;
    return c.json(r);
  });

  app.post('/api/cuenta/restablecer', async (c) => {
    const d = await cuerpo(c);
    const u = usuarioDe(d.usuario);
    if (!u) return err(c, 'Escribe tu número o tu correo.');
    if (await demasiados(c, `restablecer:${u.telefono ?? u.email}`, 6)) return err(c, 'Demasiados intentos. Espera 15 minutos.', 429);
    await anotarIntento(c, `restablecer:${u.telefono ?? u.email}`);
    const clave = String(d.clave ?? '');
    if (clave.length < CLAVE_MIN) return err(c, `La contraseña debe tener al menos ${CLAVE_MIN} caracteres.`);
    const cu = await c.env.DB.prepare(`SELECT id FROM cuentas WHERE ${u.telefono ? 'telefono' : 'email'} = ?`).bind(u.telefono ?? u.email).first<any>();
    const fila = cu && await c.env.DB.prepare('SELECT codigo_hash FROM codigos_cuenta WHERE cuenta_id = ? AND expira_en > ?').bind(cu.id, utc()).first<any>();
    if (!fila || fila.codigo_hash !== (await sha256(`${cu.id}:${String(d.codigo ?? '').trim()}`))) return err(c, 'Código incorrecto o vencido.', 401);
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE cuentas SET clave_hash = ? WHERE id = ?').bind(await hashPin(clave), cu.id),
      c.env.DB.prepare('DELETE FROM codigos_cuenta WHERE cuenta_id = ?').bind(cu.id),
      c.env.DB.prepare('DELETE FROM sesiones_cuenta WHERE cuenta_id = ?').bind(cu.id),
    ]);
    return c.json({ token: await crearSesionCuenta(c, cu.id) });
  });

  // Perfil del cliente con sus citas, pagos y barbero favorito
  app.get('/api/cuenta', cliente, async (c) => {
    const id = c.get('cuenta').id;
    const cu = await c.env.DB.prepare('SELECT id, nombre, telefono, email, foto_key, barbero_favorito, creado_en FROM cuentas WHERE id = ?').bind(id).first<any>();
    if (!cu) return err(c, 'Inicia sesión en tu cuenta.', 401);
    const [citas, pagos, frecuente] = await Promise.all([
      c.env.DB.prepare(
        `SELECT c.codigo, c.inicio, c.fin, c.estado, c.servicios, c.total_l, c.confirmada_en, c.llego_en, b.nombre AS barbero, b.id AS barbero_id,
                (SELECT estrellas FROM resenas r WHERE r.cita_id = c.id) AS mi_resena
         FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.cuenta_id = ?1 OR (c.telefono IS NOT NULL AND c.telefono = ?2)
         ORDER BY c.inicio DESC LIMIT 200`).bind(id, cu.telefono).all<any>(),
      c.env.DB.prepare(
        `SELECT p.id, p.tipo, p.metodo, p.monto_l, p.fecha, c.codigo FROM pagos p JOIN citas c ON c.id = p.cita_id
         WHERE c.cuenta_id = ?1 OR (c.telefono IS NOT NULL AND c.telefono = ?2) ORDER BY p.fecha DESC LIMIT 200`).bind(id, cu.telefono).all<any>(),
      c.env.DB.prepare(
        `SELECT barbero_id, COUNT(*) AS n FROM citas WHERE (cuenta_id = ?1 OR telefono = ?2) AND estado = 'terminada'
         GROUP BY barbero_id ORDER BY n DESC LIMIT 1`).bind(id, cu.telefono).first<any>(),
    ]);
    const ahora = ahoraLocal();
    const lista = citas.results.map((x) => ({ ...x, servicios: JSON.parse(x.servicios) }));
    return c.json({
      cuenta: cu, ahora, version: VERSION_API,
      proximas: lista.filter((x) => ['agendada', 'en_atencion'].includes(x.estado) && (x.fin ?? x.inicio) >= ahora.slice(0, 10)).reverse(),
      historial: lista.filter((x) => !['agendada', 'en_atencion'].includes(x.estado) || (x.fin ?? x.inicio) < ahora.slice(0, 10)),
      pagos: pagos.results, visitas: lista.filter((x) => x.estado === 'terminada').length,
      barbero_mas_visitado: frecuente?.barbero_id ?? null,
    });
  });

  app.put('/api/cuenta', cliente, async (c) => {
    const id = c.get('cuenta').id;
    const d = await cuerpo(c);
    const cu = await c.env.DB.prepare('SELECT * FROM cuentas WHERE id = ?').bind(id).first<any>();
    const nombre = d.nombre !== undefined ? limpiarNombre(d.nombre) : cu.nombre;
    if (nombre.length < 2) return err(c, 'Escribe tu nombre completo.');
    let email = cu.email;
    if (d.email !== undefined) {
      email = String(d.email ?? '').trim().toLowerCase() || null;
      if (email && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) return err(c, 'Revisa tu correo.');
      if (email && await c.env.DB.prepare('SELECT 1 FROM cuentas WHERE email = ? AND id != ?').bind(email, id).first()) return err(c, 'Ese correo ya está en otra cuenta.', 409);
    }
    const fav = d.barbero_favorito !== undefined ? (Number(d.barbero_favorito) || null) : cu.barbero_favorito;
    let hash = cu.clave_hash;
    if (d.clave_nueva) {
      if (!(await pinValido(String(d.clave_actual ?? ''), cu.clave_hash))) return err(c, 'Tu contraseña actual no es correcta.', 401);
      if (String(d.clave_nueva).length < CLAVE_MIN) return err(c, `La contraseña debe tener al menos ${CLAVE_MIN} caracteres.`);
      hash = await hashPin(String(d.clave_nueva));
    }
    await c.env.DB.prepare('UPDATE cuentas SET nombre = ?, email = ?, barbero_favorito = ?, clave_hash = ? WHERE id = ?').bind(nombre, email, fav, hash, id).run();
    return c.json({ ok: true });
  });

  app.post('/api/cuenta/salir', async (c) => {
    const t = c.req.header('x-cuenta');
    if (t) await c.env.DB.prepare('DELETE FROM sesiones_cuenta WHERE token_hash = ?').bind(await sha256(t)).run();
    return c.json({ ok: true });
  });

  // Notificaciones en el teléfono del cliente
  app.get('/api/cuenta/push/clave', async (c) => c.json({ clave: (await clavesVapid(c.env)).publicKey }));
  app.post('/api/cuenta/push/suscribir', cliente, async (c) => {
    const d = await cuerpo(c);
    if (!(await guardarSuscripcion(c.env, d, null, false))) return err(c, 'No se pudo activar en este teléfono.');
    await c.env.DB.prepare('UPDATE suscripciones_push SET cuenta_id = ? WHERE endpoint = ?').bind(c.get('cuenta').id, String(d.endpoint ?? '')).run();
    return c.json({ ok: true });
  });

  // ---------- Panel: cuentas de clientes ----------
  app.get('/api/cuentas', dueno, async (c) => {
    const filas = (await c.env.DB.prepare(
      `SELECT u.id, u.nombre, u.telefono, u.email, u.creado_en, b.nombre AS favorito,
              (SELECT COUNT(*) FROM citas c WHERE c.cuenta_id = u.id OR c.telefono = u.telefono) AS citas
       FROM cuentas u LEFT JOIN barberos b ON b.id = u.barbero_favorito ORDER BY u.id DESC LIMIT 1000`).all<any>()).results;
    return c.json({ cuentas: filas });
  });
  // Contraseña temporal para un cliente que la olvidó y no tiene correo
  app.post('/api/cuentas/:id/clave', dueno, async (c) => {
    const id = Number(c.req.param('id'));
    const cu = await c.env.DB.prepare('SELECT id, nombre FROM cuentas WHERE id = ?').bind(id).first<any>();
    if (!cu) return err(c, 'Esa cuenta ya no existe.', 404);
    const temporal = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
    await c.env.DB.batch([
      c.env.DB.prepare('UPDATE cuentas SET clave_hash = ? WHERE id = ?').bind(await hashPin(temporal), id),
      c.env.DB.prepare('DELETE FROM sesiones_cuenta WHERE cuenta_id = ?').bind(id),
    ]);
    await auditar(c, 'Contraseña temporal de cliente', cu.nombre);
    return c.json({ clave: temporal });
  });
}
