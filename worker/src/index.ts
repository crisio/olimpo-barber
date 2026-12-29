import { Hono } from 'hono';
import { cors } from 'hono/cors';
import {
  generateRegistrationOptions, verifyRegistrationResponse,
  generateAuthenticationOptions, verifyAuthenticationResponse,
} from '@simplewebauthn/server';
import {
  Env, utc, ahoraLocal, sumarMin, sumarDias, minutosEntre, sha256, aleatorioHex, hashPin, pinValido,
  codigoCorto, nombrePublico, normalizarTel, disponibilidad, agendaDelDia, duracionBase, duracionCita, ESTADOS_VIVOS, nombreNegocio,
} from './lib';
import {
  Vars, C, VERSION_API, err, cuerpo, ip, escaparHtml, hhmm, limpiarNombre, texto, idsDe, demasiados, anotarIntento,
  crearSesion, leerSesion, personal, dueno, auditar, puede,
} from './comun';
import { jsonDe, leerPermisos, esLocal, PERMISOS_BASE } from './comun';
import { leerPromo, mejorPromo } from './promos';
import { leerCuenta, rutasCuentas, avisarCliente, MENSAJES_BASE } from './cuentas';
import { rutasNegocio, SQL_PAGADO } from './negocio';
import { rutasRuleta, ruletaPublica } from './ruleta';
import { clavesVapid, enviarPush, guardarSuscripcion, notificarPersonal } from './push';
import { enviarWA, ofrecerHora, procesarEntrante, firmaValida, manejarWebhook, tareasProgramadas, waConfigurado } from './whatsapp';

const app = new Hono<Vars>();

const origenes = (env: Env) => env.ORIGEN_WEB.split(',').map((s) => s.trim());
app.use('*', (c, next) => cors({
  origin: (o) => (origenes(c.env).includes(o) ? o : null),
  allowHeaders: ['content-type', 'authorization', 'x-cuenta'],
  allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  maxAge: 86400,
})(c, next));

app.onError((e, c) => {
  console.error(e);
  return c.json({ error: 'Algo salió mal. Intenta de nuevo.' }, 500);
});

// ---------- Datos públicos ----------
const COLS_CITA_PUBLICA = `c.codigo, c.inicio, c.fin, c.duracion_min, c.estado, c.nombre_publico, c.servicios, c.total_l, c.recargo_l,
  (c.comprobante_key IS NOT NULL) AS con_comprobante, c.comprobante_en,
  c.recuperada, c.barbero_id, b.nombre AS barbero, b.apodo AS barbero_apodo, (c.telefono IS NOT NULL) AS con_whatsapp,
  c.notas, c.metodo_pago, c.confirmada_en, c.llego_en, c.atencion_en, c.descuento_l, c.promocion`;

async function datosBarberia(env: Env) {
  const [b, barberos, servicios] = await Promise.all([
    env.DB.prepare('SELECT * FROM barberia WHERE id = 1').first<any>(),
    env.DB.prepare(`SELECT id, nombre, apodo, foto_key, orden, activo, (pin_hash IS NOT NULL) AS con_pin, es_admin, pin_digitos, atiende, debe_cambiar_pin, telefono,
      duracion_cita_min, descripcion, especialidades, horario, comision_pct, permisos FROM barberos ORDER BY orden, id`).all<any>(),
    env.DB.prepare('SELECT * FROM servicios ORDER BY orden, id').all<any>(),
  ]);
  return {
    barberia: {
      ...b, horario: JSON.parse(b.horario), almuerzo: b.almuerzo ? JSON.parse(b.almuerzo) : null, cuentas: leerCuentas(b.cuentas),
      mensajes: jsonDe(b.mensajes, {}), metodos_pago: jsonDe(b.metodos_pago, [...METODOS_PAGO]),
    },
    barberos: barberos.results.map((x: any) => ({ ...x, horario: jsonDe(x.horario, null), permisos: leerPermisos(x.permisos) })),
    servicios: servicios.results.map((x: any) => ({ ...x, opciones: jsonDe(x.opciones, null), barberos: jsonDe(x.barberos, null) })),
  };
}

type Cuenta = { id: string; banco: string; banco_nombre: string; tipo: string; moneda: string; numero: string; titular: string; nota: string; activa: boolean };
function leerCuentas(v: unknown): Cuenta[] {
  try { const l = JSON.parse(String(v ?? '[]')); return Array.isArray(l) ? l : []; } catch { return []; }
}
const cuentasVisibles = (l: Cuenta[]) => l.filter((x) => x.activa);

app.get('/api/barberia', async (c) => {
  const d = await datosBarberia(c.env);
  const hoy = ahoraLocal().slice(0, 10);
  // Próxima hora libre en los siguientes días
  let proxima: string | null = null;
  for (let i = 0; i <= Math.min(d.barberia.dias_anticipacion, 7) && !proxima && d.barberia.agenda_abierta; i++) {
    proxima = (await disponibilidad(c.env, sumarDias(hoy, i))).find((h) => h.barberos.length)?.inicio ?? null;
  }
  const [promos, fotos, resenas, notas, cerrados, ruleta] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM promociones WHERE activa = 1 AND (desde IS NULL OR desde <= ?1) AND (hasta IS NULL OR hasta >= ?1) ORDER BY orden, id DESC')
      .bind(hoy).all<any>().then((r) => r.results).catch(() => []),
    c.env.DB.prepare('SELECT id, foto_key, descripcion, barbero_id FROM galeria ORDER BY orden, id DESC LIMIT 60').all<any>().then((r) => r.results).catch(() => []),
    c.env.DB.prepare(`SELECT r.estrellas, r.comentario, r.nombre_publico, r.barbero_id, r.creado_en FROM resenas r WHERE r.visible = 1
      ORDER BY r.id DESC LIMIT 12`).all<any>().then((r) => r.results).catch(() => []),
    c.env.DB.prepare('SELECT barbero_id, ROUND(AVG(estrellas), 1) AS promedio, COUNT(*) AS cuantas FROM resenas WHERE visible = 1 GROUP BY barbero_id')
      .all<any>().then((r) => r.results).catch(() => []),
    c.env.DB.prepare('SELECT desde, hasta, motivo FROM dias_libres WHERE barbero_id IS NULL AND hasta >= ? ORDER BY desde LIMIT 20')
      .bind(hoy).all<any>().then((r) => r.results).catch(() => []),
    ruletaPublica(c),
  ]);
  const nota = (id: number) => notas.find((n: any) => n.barbero_id === id);
  const { mensajes, ...publica } = d.barberia;
  return c.json({
    ...d,
    barberia: { ...publica, cuentas: cuentasVisibles(d.barberia.cuentas) },
    barberos: d.barberos.filter((x: any) => x.activo && x.atiende)
      .map(({ es_admin, debe_cambiar_pin, telefono, comision_pct, permisos, ...x }: any) => ({ ...x, promedio: nota(x.id)?.promedio ?? null, resenas: nota(x.id)?.cuantas ?? 0 })),
    // Quiénes pueden entrar con PIN (incluye administradores que no atienden)
    personal: d.barberos.filter((x: any) => x.activo && x.con_pin).map((x: any) => ({ id: x.id, nombre: x.nombre, apodo: x.apodo, pin_digitos: x.pin_digitos })),
    // Los servicios pausados siguen en el catálogo con su aviso, salvo que el dueño decida ocultarlos
    servicios: d.servicios.filter((x: any) => x.activo && (x.disponible !== 0 || x.mostrar_no_disponible !== 0)),
    promociones: promos.map((p: any) => ({ ...p, servicios: jsonDe(p.servicios, []) })), galeria: fotos, resenas, cerrados, ruleta,
    proxima_libre: proxima, ahora: ahoraLocal(), version: VERSION_API,
  });
});

// Nombre y logo del negocio: lo usa cada pantalla para pintar el encabezado
app.get('/api/marca', async (c) => {
  const b = await c.env.DB.prepare('SELECT * FROM barberia WHERE id = 1').first<any>()
    .then((x: any) => ({ nombre: x.nombre, marca_titulo: x.marca_titulo, marca_subtitulo: x.marca_subtitulo, logo_key: x.logo_key, logo_con_texto: x.logo_con_texto, color: x.color ?? null }));
  return c.json({ ...b, version: VERSION_API }, 200, { 'cache-control': 'no-cache' });
});


// Horarios de un día. Con ?servicios=1,2 la duración sale de esos servicios; con ?duracion=60&excepto=CODIGO, los de una cita que se mueve.
app.get('/api/disponibilidad', async (c) => {
  const fecha = c.req.query('fecha') ?? ahoraLocal().slice(0, 10);
  const r = await agendaDelDia(c.env, fecha, {
    servicios: idsDe(c.req.query('servicios')), duracion: Number(c.req.query('duracion')) || undefined,
    excepto: (c.req.query('excepto') ?? '').toUpperCase().slice(0, 8) || undefined,
  });
  // Si la barbería cierra ese día (feriado, vacaciones del local), se dice por qué
  const cerrado = r.horas.length ? null : await c.env.DB.prepare(
    'SELECT motivo FROM dias_libres WHERE barbero_id IS NULL AND desde <= ? AND hasta >= ? LIMIT 1').bind(fecha, fecha).first<{ motivo: string | null }>();
  return c.json({ fecha, horas: r.horas, duraciones: r.duraciones, cerrado: cerrado ? cerrado.motivo || 'Cerrado' : null });
});

app.get('/api/pantalla', async (c) => {
  const hoy = ahoraLocal().slice(0, 10);
  const citas = (await c.env.DB.prepare(
    `SELECT c.inicio, c.fin, c.estado, c.nombre_publico, b.nombre AS barbero FROM citas c JOIN barberos b ON b.id = c.barbero_id
     WHERE c.inicio LIKE ? AND c.estado IN ('agendada','en_atencion') ORDER BY c.inicio`).bind(hoy + '%').all()).results;
  const b = await c.env.DB.prepare('SELECT nombre, tolerancia_min FROM barberia WHERE id = 1').first<any>();
  return c.json({ barberia: b, citas, ahora: ahoraLocal() });
});

app.get('/api/archivos/:clave{.+}', async (c) => {
  // Los comprobantes de pago son privados: solo se ven con sesión, en /api/citas/:id/comprobante
  if (c.req.param('clave').startsWith('comprobantes/')) return c.notFound();
  const o = await c.env.ARCHIVOS?.get(c.req.param('clave'));
  if (!o) return c.notFound();
  return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType ?? 'application/octet-stream', 'cache-control': 'public, max-age=86400' } });
});

// ---------- Citas (cliente) ----------
async function turnstileOk(c: C, token?: string) {
  if (!c.env.TURNSTILE_SECRET) return true;
  if (!token) return false;
  const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST', body: new URLSearchParams({ secret: c.env.TURNSTILE_SECRET, response: token, remoteip: ip(c) }),
  });
  return ((await r.json()) as any).success === true;
}

async function upsertCliente(env: Env, telefono: string | null, nombre: string, consentimiento: boolean, inicio: string) {
  if (!telefono) return null;
  await env.DB.prepare(
    `INSERT INTO clientes (telefono, nombre, consentimiento, ultima_cita, creado_en) VALUES (?1, ?2, ?3, ?4, ?5)
     ON CONFLICT(telefono) DO UPDATE SET nombre = ?2, consentimiento = MAX(consentimiento, ?3), ultima_cita = ?4`)
    .bind(telefono, nombre, consentimiento ? 1 : 0, inicio, utc()).run();
  return (await env.DB.prepare('SELECT id FROM clientes WHERE telefono = ?').bind(telefono).first<any>())?.id ?? null;
}

/** Condición SQL: el barbero ?B no tiene otra cita viva ni pausa que choque con el tramo [?I, ?F). */
const SIN_CHOQUE = (B: string, I: string, F: string, excepto = 'NULL') => `
  NOT EXISTS (SELECT 1 FROM citas o WHERE o.barbero_id = ${B} AND o.estado IN ${ESTADOS_VIVOS} AND (${excepto} IS NULL OR o.id != ${excepto})
    AND ((o.fin IS NULL AND o.inicio = ${I}) OR (o.inicio < ${F} AND o.fin > ${I})))
  AND NOT EXISTS (SELECT 1 FROM bloqueos k WHERE k.barbero_id = ${B} AND ((k.fin IS NULL AND k.inicio = ${I}) OR (k.inicio < ${F} AND k.fin > ${I})))`;

export const METODOS_PAGO = ['efectivo', 'tarjeta', 'transferencia'] as const;

/** Crea la cita validando hora libre. Devuelve {codigo} o {error}. */
async function crearCita(env: Env, d: {
  nombre: string; telefono: string | null; consentimiento: boolean; barbero_id: number | null; servicio_ids: number[];
  inicio: string; dispositivo: string | null; origen: 'web' | 'manual'; recargo_l?: number; recuperada_de?: number;
  opciones?: Record<string, unknown>; notas?: string | null; metodo_pago?: string | null; cuenta_id?: number | null;
}): Promise<{ codigo: string } | { error: string }> {
  const ids = [...new Set(d.servicio_ids.map(Number))].filter(Boolean);
  if (!ids.length) return { error: 'Elige al menos un servicio.' };
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(d.inicio)) return { error: 'Esa hora no está disponible.' };
  const filas = (await env.DB.prepare(
    `SELECT id, nombre, precio_l, disponible, aviso, opciones FROM servicios WHERE activo = 1 AND id IN (${ids.map(() => '?').join(',')}) ORDER BY orden`)
    .bind(...ids).all<any>()).results;
  if (filas.length !== ids.length) return { error: 'Servicio no válido.' };
  // Un servicio pausado no se puede reservar por la web (el personal sí puede anotarlo)
  const pausado = filas.find((x) => !x.disponible);
  if (pausado && d.origen === 'web') return { error: `${pausado.nombre}: ${pausado.aviso || 'este servicio no está disponible por el momento.'}` };
  const servicios: { id: number; nombre: string; precio_l: number; opcion?: string }[] = [];
  for (const x of filas) {
    const lista = jsonDe<string[]>(x.opciones, []);
    const linea: { id: number; nombre: string; precio_l: number; opcion?: string } = { id: x.id, nombre: x.nombre, precio_l: x.precio_l };
    if (Array.isArray(lista) && lista.length) {
      const elegida = String(d.opciones?.[x.id] ?? '');
      if (!lista.includes(elegida) && d.origen === 'web') return { error: `Elige el tipo de ${x.nombre.toLowerCase()}.` };
      linea.opcion = lista.includes(elegida) ? elegida : lista[0];
    }
    servicios.push(linea);
  }
  // La duración depende del barbero y, si el negocio lo decide así, de los servicios elegidos
  const dia = await agendaDelDia(env, d.inicio.slice(0, 10), { sinAnticipacion: d.origen === 'manual', servicios: ids });
  const hora = dia.horas.find((h) => h.inicio === d.inicio);
  let barbero = d.barbero_id;
  if (!hora || (barbero && !hora.de.includes(barbero)))
    return { error: d.origen === 'manual' ? 'A esa hora no alcanza el tiempo para esos servicios.' : 'Esa hora no está disponible.' };
  if (barbero) {
    if (!hora.barberos.includes(barbero)) return { error: d.origen === 'manual' ? 'Ese espacio choca con otra cita o pausa. Elige otra hora.' : 'Esa hora ya se ocupó. Elige otra.' };
  } else {
    if (!hora.barberos.length) return { error: 'Esa hora ya se ocupó. Elige otra.' };
    // "El primero libre": el barbero con menos citas ese día
    const carga = (await env.DB.prepare(
      `SELECT barbero_id, COUNT(*) AS n FROM citas WHERE inicio LIKE ? AND estado IN ${ESTADOS_VIVOS} GROUP BY barbero_id`)
      .bind(d.inicio.slice(0, 10) + '%').all<any>()).results;
    const n = (id: number) => carga.find((x) => x.barbero_id === id)?.n ?? 0;
    barbero = [...hora.barberos].sort((a, b) => n(a) - n(b))[0];
  }
  const duracion = dia.duraciones[barbero];
  const fin = sumarMin(d.inicio, duracion);
  const recargo = d.recargo_l ?? 0;
  const subtotal = servicios.reduce((s, x) => s + x.precio_l, 0);
  const cliente = await upsertCliente(env, d.telefono, d.nombre, d.consentimiento, d.inicio);
  // Promoción: la que más le conviene ese día (las de clientes frecuentes miran sus visitas)
  const visitas = cliente ? ((await env.DB.prepare('SELECT visitas FROM clientes WHERE id = ?').bind(cliente).first<any>())?.visitas ?? 0) : 0;
  const promos = (await env.DB.prepare('SELECT * FROM promociones WHERE activa = 1').all<any>()).results.map(leerPromo);
  const promo = mejorPromo(promos, servicios, d.inicio.slice(0, 10), visitas);
  const descuento = promo?.descuento_l ?? 0;
  const total = subtotal - descuento + recargo;
  const metodo = METODOS_PAGO.includes(d.metodo_pago as any) ? d.metodo_pago : null;
  for (let intento = 0; intento < 4; intento++) {
    const codigo = codigoCorto();
    try {
      // Se inserta solo si nadie tomó ese espacio mientras tanto (una sola sentencia: no hay carreras)
      const r = await env.DB.prepare(
        `INSERT INTO citas (codigo, barbero_id, inicio, fin, duracion_min, nombre, nombre_publico, telefono, cliente_id, dispositivo,
           servicios, total_l, recargo_l, origen, recuperada_de, creado_en, notas, metodo_pago, cuenta_id, descuento_l, promocion, confirmada_en)
         SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21, ?22
         WHERE ${SIN_CHOQUE('?2', '?3', '?4')}`)
        .bind(codigo, barbero, d.inicio, fin, duracion, d.nombre, nombrePublico(d.nombre), d.telefono, cliente, d.dispositivo,
          JSON.stringify(servicios), total, recargo, d.origen, d.recuperada_de ?? null, utc(),
          d.notas || null, metodo, d.cuenta_id ?? null, descuento, promo ? JSON.stringify({ id: promo.promo.id, nombre: promo.promo.nombre }) : null,
          // Lo que anota el personal ya está confirmado; lo de la web depende de "confirmar solo"
          d.origen === 'manual' ? utc() : null).run();
      if (!r.meta.changes) return { error: 'Esa hora se acaba de ocupar. Elige otra.' };
      return { codigo };
    } catch (e: any) {
      if (String(e?.message).includes('ux_cita_hora') || String(e?.message).includes('citas.barbero_id'))
        return { error: 'Esa hora se acaba de ocupar. Elige otra.' };
      if (intento === 3) throw e; // choque de código: reintenta
    }
  }
  return { error: 'No se pudo crear la cita.' };
}

app.post('/api/citas', async (c) => {
  const d = await cuerpo(c);
  const b = await c.env.DB.prepare('SELECT agenda_abierta FROM barberia WHERE id = 1').first<any>();
  if (!b.agenda_abierta) return err(c, 'La agenda está cerrada por ahora.', 409);
  if (await demasiados(c, `cita:${ip(c)}`, 8, 60)) return err(c, 'Demasiadas citas desde este dispositivo. Intenta más tarde.', 429);
  if (!(await turnstileOk(c, d.turnstile))) return err(c, 'No pudimos verificar que eres una persona. Recarga e intenta de nuevo.', 403);
  const nombre = limpiarNombre(d.nombre);
  if (nombre.length < 2) return err(c, 'Escribe tu nombre.');
  const telefono = d.telefono ? normalizarTel(d.telefono) : null;
  if (d.telefono && !telefono) return err(c, 'Revisa el número de WhatsApp (8 dígitos).');
  const dispositivo = String(d.dispositivo ?? '').slice(0, 64) || null;
  if (dispositivo) {
    const viva = await c.env.DB.prepare(
      `SELECT codigo FROM citas WHERE dispositivo = ? AND estado = 'agendada' AND inicio > ?`)
      .bind(dispositivo, sumarMin(ahoraLocal(), -30)).first<any>();
    if (viva) return err(c, 'Ya tienes una cita activa.', 409, { codigo: viva.codigo });
  }
  const cuenta = await leerCuenta(c);
  const r = await crearCita(c.env, {
    nombre, telefono, consentimiento: !!telefono, barbero_id: Number(d.barbero_id) || null,
    servicio_ids: Array.isArray(d.servicios) ? d.servicios : [], inicio: String(d.inicio ?? ''), dispositivo, origen: 'web',
    opciones: d.opciones && typeof d.opciones === 'object' ? d.opciones : {}, notas: texto(d.notas, 300) || null,
    metodo_pago: d.metodo_pago ? String(d.metodo_pago) : null, cuenta_id: cuenta?.id ?? null,
  });
  if ('error' in r) return err(c, r.error, 409);
  await anotarIntento(c, `cita:${ip(c)}`);
  c.executionCtx.waitUntil(notificarPersonal(c.env, r.codigo, 'nueva').catch((e) => console.error('aviso', e)));
  c.executionCtx.waitUntil(avisarCliente(c.env, r.codigo, 'reservada').catch((e) => console.error('aviso cliente', e)));
  return c.json(r);
});

const citaPublica = (env: Env, codigo: string) => env.DB.prepare(
  `SELECT ${COLS_CITA_PUBLICA}, c.id AS _id FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.codigo = ?`)
  .bind(codigo.toUpperCase()).first<any>();

app.get('/api/citas/:codigo', async (c) => {
  const cita = await citaPublica(c.env, c.req.param('codigo'));
  if (!cita) return err(c, 'No encontramos esa cita.', 404);
  const todo = await c.env.DB.prepare('SELECT * FROM barberia WHERE id = 1').first<any>();
  const b: any = {};
  for (const k of ['nombre', 'direccion', 'mapa_url', 'whatsapp_numero', 'tolerancia_min', 'recargo_l', 'dias_anticipacion', 'politica_cancelacion', 'cancelar_antes_min', 'telefono']) b[k] = todo[k];
  b.horario = JSON.parse(todo.horario);
  b.cuentas = cuentasVisibles(leerCuentas(todo.cuentas));
  const resena = await c.env.DB.prepare('SELECT estrellas, comentario FROM resenas WHERE cita_id = ?').bind(cita._id).first<any>().catch(() => null);
  const pagado = await c.env.DB.prepare(`SELECT ${SQL_PAGADO} AS n FROM citas c WHERE c.id = ?`).bind(cita._id).first<any>().catch(() => ({ n: 0 }));
  const ruleta = await c.env.DB.prepare('SELECT premio, es_premio, entregado_en FROM ruleta_giros WHERE cita_id = ?').bind(cita._id).first<any>().catch(() => null);
  const { _id, ...resto } = cita;
  return c.json({
    cita: { ...resto, servicios: JSON.parse(cita.servicios), promocion: jsonDe(cita.promocion, null), resena: resena ?? null, pagado_l: pagado?.n ?? 0, ruleta: ruleta ?? null },
    barberia: b, ahora: ahoraLocal(), version: VERSION_API,
  });
});

/** Política de cancelación: el cliente cancela o cambia hasta X minutos antes. Devuelve el texto del error o null. */
async function fueraDePolitica(env: Env, inicio: string) {
  const b = await env.DB.prepare('SELECT cancelar_antes_min, whatsapp_numero FROM barberia WHERE id = 1').first<any>();
  const antes = Number(b?.cancelar_antes_min) || 0;
  if (!antes || minutosEntre(ahoraLocal(), inicio) >= antes) return null;
  const t = antes >= 120 && antes % 60 === 0 ? `${antes / 60} horas` : `${antes} minutos`;
  return `Las citas se cancelan o cambian con al menos ${t} de anticipación. Escríbele a la barbería${b.whatsapp_numero ? ' por WhatsApp' : ''} para ayudarte.`;
}

app.post('/api/citas/:codigo/cancelar', async (c) => {
  const actual = await c.env.DB.prepare('SELECT inicio FROM citas WHERE codigo = ? AND estado = ?').bind(c.req.param('codigo').toUpperCase(), 'agendada').first<any>();
  const politica = actual && await fueraDePolitica(c.env, actual.inicio);
  if (politica) return err(c, politica, 409);
  const r = await c.env.DB.prepare(`UPDATE citas SET estado = 'cancelada' WHERE codigo = ? AND estado = 'agendada'`)
    .bind(c.req.param('codigo').toUpperCase()).run();
  if (!r.meta.changes) return err(c, 'Esta cita ya no se puede cancelar.', 409);
  const libre = await c.env.DB.prepare('SELECT inicio FROM citas WHERE codigo = ?').bind(c.req.param('codigo').toUpperCase()).first<any>();
  c.executionCtx.waitUntil(ofrecerHora(c.env, libre.inicio, ahoraLocal()).catch((e) => console.error('ofrecer', e)));
  c.executionCtx.waitUntil(notificarPersonal(c.env, c.req.param('codigo').toUpperCase(), 'cancelada').catch((e) => console.error('aviso', e)));
  return c.json({ ok: true });
});

// Cambiar la hora de una cita (por ejemplo, adelantarla a una hora que se liberó). Sin recargo.
app.post('/api/citas/:codigo/mover', async (c) => {
  const d = await cuerpo(c);
  const inicio = String(d.inicio ?? '');
  const cita = await c.env.DB.prepare('SELECT * FROM citas WHERE codigo = ?').bind(c.req.param('codigo').toUpperCase()).first<any>();
  const ahora = ahoraLocal();
  if (!cita || cita.estado !== 'agendada' || cita.inicio <= ahora || cita.llego_en) return err(c, 'Esta cita ya no se puede cambiar.', 409);
  // Adelantar a una hora libre siempre se puede; cambiarla a otra hora sigue la política de cancelación
  const politica = inicio > cita.inicio && await fueraDePolitica(c.env, cita.inicio);
  if (politica) return err(c, politica, 409);
  // La cita conserva la duración con la que se agendó; solo cambia la hora
  const duracion = cita.duracion_min || (await c.env.DB.prepare('SELECT duracion_cita_min FROM barberia WHERE id = 1').first<any>()).duracion_cita_min;
  // Su propia hora actual no cuenta como ocupada (por ejemplo, al adelantarla media hora)
  const hora = (await disponibilidad(c.env, inicio.slice(0, 10), { duracion, excepto: cita.codigo })).find((h) => h.inicio === inicio);
  if (!hora?.barberos.length) return err(c, 'Esa hora ya se ocupó. Elige otra.', 409);
  const barbero = hora.barberos.includes(cita.barbero_id) ? cita.barbero_id : hora.barberos[0];
  const fin = sumarMin(inicio, duracion);
  try {
    const r = await c.env.DB.prepare(
      `UPDATE citas SET inicio = ?1, fin = ?2, duracion_min = ?3, barbero_id = ?4, recordatorio_enviado = 0
       WHERE id = ?5 AND ${SIN_CHOQUE('?4', '?1', '?2', '?5')}`).bind(inicio, fin, duracion, barbero, cita.id).run();
    if (!r.meta.changes) return err(c, 'Esa hora se acaba de ocupar. Elige otra.', 409);
  } catch { return err(c, 'Esa hora se acaba de ocupar. Elige otra.', 409); }
  c.executionCtx.waitUntil(ofrecerHora(c.env, cita.inicio, ahora).catch((e) => console.error('ofrecer', e)));
  c.executionCtx.waitUntil(notificarPersonal(c.env, cita.codigo, 'movida').catch((e) => console.error('aviso', e)));
  return c.json({ ok: true });
});

// El cliente sube la captura de su transferencia desde la pantalla de su cita (el código de la cita es su llave)
const TIPOS_IMAGEN: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
app.post('/api/citas/:codigo/comprobante', async (c) => {
  if (!c.env.ARCHIVOS) return err(c, 'El almacenamiento de imágenes no está configurado.');
  if (await demasiados(c, `comp:${ip(c)}`, 12, 60)) return err(c, 'Demasiados envíos desde este dispositivo. Intenta más tarde.', 429);
  const cita = await c.env.DB.prepare('SELECT id, codigo, estado, comprobante_key FROM citas WHERE codigo = ?')
    .bind(c.req.param('codigo').toUpperCase()).first<any>();
  if (!cita) return err(c, 'No encontramos esa cita.', 404);
  if (!['agendada', 'en_atencion', 'terminada'].includes(cita.estado)) return err(c, 'Esta cita ya no recibe comprobantes.', 409);
  const tipo = (c.req.header('content-type') ?? '').split(';')[0].trim();
  const ext = TIPOS_IMAGEN[tipo];
  if (!ext) return err(c, 'Sube una foto o captura (JPG, PNG o WebP).');
  const datos = await c.req.arrayBuffer();
  if (!datos.byteLength) return err(c, 'La imagen está vacía.');
  if (datos.byteLength > 3 * 1024 * 1024) return err(c, 'La imagen pesa más de 3 MB.');
  await anotarIntento(c, `comp:${ip(c)}`);
  const clave = `comprobantes/${cita.codigo}-${aleatorioHex(8)}.${ext}`;
  await c.env.ARCHIVOS.put(clave, datos, { httpMetadata: { contentType: tipo } });
  await c.env.DB.prepare('UPDATE citas SET comprobante_key = ?, comprobante_en = ? WHERE id = ?').bind(clave, utc(), cita.id).run();
  if (cita.comprobante_key) await c.env.ARCHIVOS.delete(cita.comprobante_key).catch(() => {});
  c.executionCtx.waitUntil(notificarPersonal(c.env, cita.codigo, 'comprobante').catch((e) => console.error('aviso', e)));
  return c.json({ ok: true });
});

// Recuperar una cita perdida: nueva hora + recargo
app.post('/api/citas/:codigo/recuperar', async (c) => {
  const d = await cuerpo(c);
  const vieja = await c.env.DB.prepare('SELECT * FROM citas WHERE codigo = ?').bind(c.req.param('codigo').toUpperCase()).first<any>();
  if (!vieja || vieja.estado !== 'no_llego') return err(c, 'Esta cita no se puede recuperar.', 409);
  if (vieja.recuperada) return err(c, 'Esta cita ya fue recuperada.', 409);
  const b = await c.env.DB.prepare('SELECT recargo_l FROM barberia WHERE id = 1').first<any>();
  const r = await crearCita(c.env, {
    nombre: vieja.nombre, telefono: vieja.telefono, consentimiento: false, barbero_id: Number(d.barbero_id) || null,
    servicio_ids: JSON.parse(vieja.servicios).map((s: any) => s.id), inicio: String(d.inicio ?? ''),
    dispositivo: vieja.dispositivo, origen: 'web', recargo_l: b.recargo_l, recuperada_de: vieja.id,
  });
  if ('error' in r) return err(c, r.error, 409);
  await c.env.DB.prepare('UPDATE citas SET recuperada = 1 WHERE id = ?').bind(vieja.id).run();
  c.executionCtx.waitUntil(notificarPersonal(c.env, r.codigo, 'recuperada').catch((e) => console.error('aviso', e)));
  return c.json(r);
});

// ---------- Acceso ----------
const emailsDueno = (env: Env) => (env.OWNER_EMAIL ?? '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);

app.post('/api/auth/codigo', async (c) => {
  const email = String((await cuerpo(c)).email ?? '').toLowerCase().trim();
  if (!/^\S+@\S+\.\S+$/.test(email)) return err(c, 'Escribe un correo válido.');
  if (await demasiados(c, `codigo:${ip(c)}`, 5) || await demasiados(c, `codigo:${email}`, 5)) return err(c, 'Demasiados intentos. Espera 15 minutos.', 429);
  await anotarIntento(c, `codigo:${ip(c)}`);
  await anotarIntento(c, `codigo:${email}`);
  const autorizado = emailsDueno(c.env).includes(email) ||
    !!(await c.env.DB.prepare('SELECT 1 FROM usuarios WHERE email = ?').bind(email).first());
  const respuesta: any = { ok: true }; // misma respuesta exista o no el correo
  if (autorizado) {
    const codigo = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1e6).padStart(6, '0');
    await c.env.DB.prepare('INSERT OR REPLACE INTO codigos_login (email, codigo_hash, expira_en) VALUES (?,?,?)')
      .bind(email, await sha256(`${email}:${codigo}`), new Date(Date.now() + 10 * 60e3).toISOString()).run();
    if (c.env.RESEND_API_KEY) {
      const negocio = escaparHtml((await nombreNegocio(c.env)));
      const enviar = (contenido: object) => fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${c.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: c.env.RESEND_FROM, to: [email], ...contenido }),
      });
      // Primero la plantilla publicada en Resend; si falla, un correo sencillo con el mismo código
      let r = c.env.RESEND_PLANTILLA
        ? await enviar({ template: { id: c.env.RESEND_PLANTILLA, variables: { CODE: codigo, USER_NAME: email.split('@')[0], EXPIRES_MINUTES: '10' } } })
        : null;
      if (!r?.ok) {
        if (r) console.error('Resend plantilla', r.status, await r.text());
        r = await enviar({
          subject: `${codigo} es tu código de TurnoYa`,
          html: `<div style="font-family:sans-serif;max-width:420px"><h2>TurnoYa · ${negocio}</h2><p>Tu código para entrar es:</p><p style="font-size:34px;letter-spacing:6px;font-weight:700">${codigo}</p><p>Vence en 10 minutos. Si no lo pediste, ignora este correo.</p></div>`,
        });
        if (!r.ok) console.error('Resend', r.status, await r.text());
      }
    } else if (c.env.ENTORNO === 'dev') {
      respuesta.codigo_dev = codigo; // solo en desarrollo, sin Resend
    }
  }
  return c.json(respuesta);
});

async function usuarioPorEmail(env: Env, email: string) {
  await env.DB.prepare('INSERT OR IGNORE INTO usuarios (email, creado_en) VALUES (?, ?)').bind(email, utc()).run();
  return (await env.DB.prepare('SELECT id, email FROM usuarios WHERE email = ?').bind(email).first<any>())!;
}

app.post('/api/auth/verificar', async (c) => {
  const d = await cuerpo(c);
  const email = String(d.email ?? '').toLowerCase().trim();
  if (await demasiados(c, `verif:${email}`, 6)) return err(c, 'Demasiados intentos. Espera 15 minutos.', 429);
  await anotarIntento(c, `verif:${email}`);
  const fila = await c.env.DB.prepare('SELECT * FROM codigos_login WHERE email = ? AND expira_en > ?').bind(email, utc()).first<any>();
  if (!fila || fila.codigo_hash !== (await sha256(`${email}:${String(d.codigo ?? '').trim()}`))) return err(c, 'Código incorrecto o vencido.', 401);
  await c.env.DB.prepare('DELETE FROM codigos_login WHERE email = ?').bind(email).run();
  const u = await usuarioPorEmail(c.env, email);
  return c.json({ token: await crearSesion(c, { rol: 'dueno', usuario_id: u.id, barbero_id: null }), rol: 'dueno' });
});

app.post('/api/auth/pin', async (c) => {
  const d = await cuerpo(c);
  const id = Number(d.barbero_id);
  if (await demasiados(c, `pin:${id}`, 5) || await demasiados(c, `pin:${ip(c)}`, 10)) return err(c, 'Demasiados intentos. Espera 15 minutos.', 429);
  const b = await c.env.DB.prepare('SELECT id, pin_hash, es_admin, debe_cambiar_pin FROM barberos WHERE id = ? AND activo = 1').bind(id).first<any>();
  if (!b?.pin_hash || !(await pinValido(String(d.pin ?? ''), b.pin_hash))) {
    await anotarIntento(c, `pin:${id}`);
    await anotarIntento(c, `pin:${ip(c)}`);
    return err(c, 'PIN incorrecto.', 401);
  }
  // El barbero administrador entra al panel del dueño con su PIN
  const rol = b.es_admin ? 'dueno' : 'barbero';
  return c.json({ token: await crearSesion(c, { rol, usuario_id: null, barbero_id: b.id }), rol, cambiar_pin: !!b.debe_cambiar_pin });
});

app.get('/api/auth/yo', personal, async (c) => {
  const s = c.get('sesion');
  // passkeys = -1: sesión por PIN, sin correo, donde Face ID no aplica
  const passkeys = s.usuario_id
    ? (await c.env.DB.prepare('SELECT COUNT(*) AS n FROM passkeys WHERE usuario_id = ?').bind(s.usuario_id).first<any>()).n : -1;
  const propio = s.barbero_id ? await c.env.DB.prepare('SELECT atiende, es_admin, nombre, permisos FROM barberos WHERE id = ?').bind(s.barbero_id).first<any>() : null;
  const permisos = s.rol === 'dueno' ? { crear_citas: true, cobrar: true, ver_ganancias: true, ver_clientes: true } : leerPermisos(propio?.permisos);
  return c.json({ rol: s.rol, usuario_id: s.usuario_id, barbero_id: s.barbero_id, passkeys, cambiar_pin: !!s.cambiar, atiende: !!propio?.atiende,
    nombre: propio?.nombre ?? null, permisos, version: VERSION_API });
});

// El propio barbero o administrador cambia su PIN (obligatorio si entró con uno temporal)
const PINES_OBVIOS = new Set(['123456', '000000', '111111', '654321', '1234', '0000', '1111']);
app.post('/api/auth/cambiar-pin', personal, async (c) => {
  const s = c.get('sesion');
  const pin = String((await cuerpo(c)).pin ?? '');
  const b = s.barbero_id ? await c.env.DB.prepare('SELECT id, es_admin, pin_hash FROM barberos WHERE id = ?').bind(s.barbero_id).first<any>() : null;
  if (!b) return err(c, 'Esta sesión no usa PIN.');
  if (!/^\d{6}$/.test(pin)) return err(c, 'El PIN debe tener 6 números.');
  if (PINES_OBVIOS.has(pin) || /^(\d)\1+$/.test(pin)) return err(c, 'Ese PIN es muy fácil de adivinar. Elige otro.');
  if (b.pin_hash && (await pinValido(pin, b.pin_hash))) return err(c, 'El PIN nuevo debe ser distinto al actual.');
  await c.env.DB.prepare('UPDATE barberos SET pin_hash = ?, pin_digitos = ?, debe_cambiar_pin = 0 WHERE id = ?').bind(await hashPin(pin), pin.length, b.id).run();
  const mia = await sha256(c.req.header('authorization')!.replace(/^Bearer /, ''));
  await c.env.DB.prepare('DELETE FROM sesiones WHERE barbero_id = ? AND token_hash != ?').bind(b.id, mia).run();
  return c.json({ ok: true });
});

app.post('/api/auth/salir', async (c) => {
  const t = c.req.header('authorization')?.replace(/^Bearer /, '');
  if (t) await c.env.DB.prepare('DELETE FROM sesiones WHERE token_hash = ?').bind(await sha256(t)).run();
  return c.json({ ok: true });
});

// Face ID / huella (passkeys)
const origenPasskey = (c: C) => {
  const o = c.req.header('origin') ?? '';
  return origenes(c.env).includes(o) ? o : origenes(c.env)[0];
};
const guardarReto = async (c: C, reto: string, usuario_id: number | null) => {
  const id = aleatorioHex(16);
  await c.env.DB.prepare('INSERT INTO retos (id, reto, usuario_id, expira_en) VALUES (?,?,?,?)')
    .bind(id, reto, usuario_id, new Date(Date.now() + 5 * 60e3).toISOString()).run();
  return id;
};
const tomarReto = async (c: C, id: string) => {
  const r = await c.env.DB.prepare('SELECT * FROM retos WHERE id = ? AND expira_en > ?').bind(String(id), utc()).first<any>();
  await c.env.DB.prepare('DELETE FROM retos WHERE id = ? OR expira_en < ?').bind(String(id), utc()).run();
  return r;
};
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u));
const deB64 = (s: string) => Uint8Array.from(atob(s), (x) => x.charCodeAt(0));

app.post('/api/auth/passkey/registro/opciones', dueno, async (c) => {
  const s = c.get('sesion');
  if (!s.usuario_id) return err(c, 'Face ID se activa entrando con el correo del dueño.');
  const u = await c.env.DB.prepare('SELECT * FROM usuarios WHERE id = ?').bind(s.usuario_id).first<any>();
  const ya = (await c.env.DB.prepare('SELECT id FROM passkeys WHERE usuario_id = ?').bind(u.id).all<any>()).results;
  const opciones = await generateRegistrationOptions({
    rpName: `TurnoYa · ${await nombreNegocio(c.env)}`, rpID: c.env.RP_ID, userName: u.email,
    userID: new TextEncoder().encode(String(u.id)) as Uint8Array<ArrayBuffer>, attestationType: 'none',
    excludeCredentials: ya.map((p) => ({ id: p.id })),
    authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
  });
  return c.json({ opciones, reto_id: await guardarReto(c, opciones.challenge, u.id) });
});

app.post('/api/auth/passkey/registro/verificar', dueno, async (c) => {
  const d = await cuerpo(c);
  const reto = await tomarReto(c, d.reto_id);
  if (!reto || reto.usuario_id !== c.get('sesion').usuario_id) return err(c, 'La solicitud venció. Intenta de nuevo.');
  const v = await verifyRegistrationResponse({
    response: d.respuesta, expectedChallenge: reto.reto, expectedOrigin: origenPasskey(c), expectedRPID: c.env.RP_ID,
  }).catch(() => null);
  if (!v?.verified || !v.registrationInfo) return err(c, 'No se pudo registrar Face ID / huella.');
  const cred = v.registrationInfo.credential;
  await c.env.DB.prepare('INSERT INTO passkeys (id, usuario_id, clave_publica, contador, transportes, creado_en) VALUES (?,?,?,?,?,?)')
    .bind(cred.id, reto.usuario_id, b64(cred.publicKey), cred.counter, JSON.stringify(cred.transports ?? []), utc()).run();
  return c.json({ ok: true });
});

app.post('/api/auth/passkey/login/opciones', async (c) => {
  if (await demasiados(c, `pk:${ip(c)}`, 20)) return err(c, 'Demasiados intentos. Espera 15 minutos.', 429);
  await anotarIntento(c, `pk:${ip(c)}`);
  const opciones = await generateAuthenticationOptions({ rpID: c.env.RP_ID, userVerification: 'required' });
  return c.json({ opciones, reto_id: await guardarReto(c, opciones.challenge, null) });
});

app.post('/api/auth/passkey/login/verificar', async (c) => {
  const d = await cuerpo(c);
  const reto = await tomarReto(c, d.reto_id);
  const pk = await c.env.DB.prepare('SELECT * FROM passkeys WHERE id = ?').bind(String(d.respuesta?.id ?? '')).first<any>();
  if (!reto || !pk) return err(c, 'No reconocemos este dispositivo. Entra con tu correo.', 401);
  const v = await verifyAuthenticationResponse({
    response: d.respuesta, expectedChallenge: reto.reto, expectedOrigin: origenPasskey(c), expectedRPID: c.env.RP_ID,
    credential: { id: pk.id, publicKey: deB64(pk.clave_publica), counter: pk.contador, transports: JSON.parse(pk.transportes ?? '[]') },
    requireUserVerification: true,
  }).catch(() => null);
  if (!v?.verified) return err(c, 'No se pudo verificar. Entra con tu correo.', 401);
  await c.env.DB.prepare('UPDATE passkeys SET contador = ? WHERE id = ?').bind(v.authenticationInfo.newCounter, pk.id).run();
  return c.json({ token: await crearSesion(c, { rol: 'dueno', usuario_id: pk.usuario_id, barbero_id: null }), rol: 'dueno' });
});

// ---------- Notificaciones push del personal ----------
app.get('/api/push/clave', personal, async (c) => c.json({ clave: (await clavesVapid(c.env)).publicKey }));
app.post('/api/push/suscribir', personal, async (c) => {
  const s = c.get('sesion');
  if (!(await guardarSuscripcion(c.env, await cuerpo(c), s.barbero_id, s.rol === 'dueno'))) return err(c, 'No se pudo activar en este dispositivo.');
  return c.json({ ok: true });
});
app.post('/api/push/quitar', personal, async (c) => {
  await c.env.DB.prepare('DELETE FROM suscripciones_push WHERE endpoint = ?').bind(String((await cuerpo(c)).endpoint ?? '')).run();
  return c.json({ ok: true });
});
app.post('/api/push/prueba', personal, async (c) => {
  const sub = await c.env.DB.prepare('SELECT endpoint, p256dh, auth FROM suscripciones_push WHERE endpoint = ?').bind(String((await cuerpo(c)).endpoint ?? '')).first<any>();
  if (!sub) return err(c, 'Este dispositivo no tiene notificaciones activas.');
  const r = await enviarPush(c.env, [sub], { titulo: 'Notificaciones activas', cuerpo: 'Así te avisaremos cuando alguien reserve.', url: 'barbero', etiqueta: 'prueba' });
  return r.enviadas ? c.json({ ok: true }) : err(c, 'El envío de prueba falló. Intenta activar de nuevo.');
});

// ---------- Personal: agenda ----------
app.get('/api/agenda', personal, async (c) => {
  const s = c.get('sesion');
  const fecha = c.req.query('fecha') ?? ahoraLocal().slice(0, 10);
  const propio = s.rol === 'dueno' && s.barbero_id ? await c.env.DB.prepare('SELECT atiende FROM barberos WHERE id = ?').bind(s.barbero_id).first<any>() : null;
  const barbero = s.rol === 'barbero' ? s.barbero_id : Number(c.req.query('barbero')) || (propio?.atiende ? s.barbero_id : null);
  const [citas, bloqueos, horas, datos] = await Promise.all([
    c.env.DB.prepare(
      `SELECT c.id, c.codigo, c.barbero_id, c.inicio, c.fin, c.duracion_min, c.estado, c.nombre, c.nombre_publico, c.telefono, c.servicios,
              c.total_l, c.recargo_l, c.origen, c.llego_en, c.terminado_en, k.no_llegadas, k.visitas,
              (c.comprobante_key IS NOT NULL) AS con_comprobante, c.comprobante_en, c.notas, c.metodo_pago, c.confirmada_en,
              c.atencion_en, c.descuento_l, c.promocion, c.cuenta_id, c.cliente_id, ${SQL_PAGADO} AS pagado_l,
              g.id AS ruleta_id, g.premio AS ruleta_premio, g.es_premio AS ruleta_es_premio, g.entregado_en AS ruleta_entregado
       FROM citas c LEFT JOIN clientes k ON k.id = c.cliente_id LEFT JOIN ruleta_giros g ON g.cita_id = c.id
       WHERE c.inicio LIKE ?1 AND (?2 IS NULL OR c.barbero_id = ?2) AND c.estado != 'cancelada' ORDER BY c.inicio, c.id`)
      .bind(fecha + '%', barbero).all<any>(),
    c.env.DB.prepare('SELECT barbero_id, inicio, fin FROM bloqueos WHERE inicio LIKE ?1 AND (?2 IS NULL OR barbero_id = ?2)').bind(fecha + '%', barbero).all<any>(),
    agendaDelDia(c.env, fecha, { sinAnticipacion: true }),
    datosBarberia(c.env),
  ]);
  return c.json({
    fecha, ahora: ahoraLocal(), barbero_id: barbero, ...datos,
    citas: citas.results.map((x) => ({ ...x, servicios: JSON.parse(x.servicios) })),
    bloqueos: bloqueos.results, horas: horas.horas, duraciones: horas.duraciones, pasos: horas.pasos,
  });
});

// Estados de la cita: pendiente → confirmada → cliente llegó → en atención → completada (o cancelada / no asistió)
const ACCIONES: Record<string, string> = {
  confirmar: 'Confirmó la cita', llego: 'Confirmó la llegada', iniciar: 'Inició la atención', termine: 'Completó la cita',
  no_llego: 'Marcó que no asistió', cancelar: 'Canceló la cita', deshacer: 'Deshizo el último paso',
};
app.post('/api/citas/:id/accion', personal, async (c) => {
  const s = c.get('sesion');
  const { accion } = await cuerpo(c);
  const cita = await c.env.DB.prepare('SELECT * FROM citas WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
  if (!cita) return err(c, 'No existe la cita.', 404);
  if (s.rol === 'barbero' && cita.barbero_id !== s.barbero_id) return err(c, 'Esa cita es de otro barbero.', 403);
  const ahora = ahoraLocal();
  const b = await c.env.DB.prepare('SELECT tolerancia_min FROM barberia WHERE id = 1').first<any>();
  const db = c.env.DB;
  const cambio = async (sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).run()).meta.changes > 0;
  if (accion === 'confirmar' && cita.estado === 'agendada') {
    if (cita.confirmada_en) return err(c, 'Esta cita ya estaba confirmada.', 409);
    await cambio('UPDATE citas SET confirmada_en = ? WHERE id = ? AND confirmada_en IS NULL', utc(), cita.id);
    c.executionCtx.waitUntil(avisarCliente(c.env, cita.codigo, 'confirmada', { whatsapp: true }).catch((e) => console.error('aviso cliente', e)));
  } else if (accion === 'llego' && cita.estado === 'agendada') {
    // Cada llegada se registra una sola vez (el mismo QR no la marca dos veces)
    if (!(await cambio(`UPDATE citas SET llego_en = ?, confirmada_en = COALESCE(confirmada_en, ?) WHERE id = ? AND estado = 'agendada' AND llego_en IS NULL`, ahora, utc(), cita.id)))
      return err(c, 'La llegada de este cliente ya estaba registrada.', 409);
  } else if (accion === 'iniciar' && cita.estado === 'agendada') {
    await cambio(`UPDATE citas SET estado = 'en_atencion', llego_en = COALESCE(llego_en, ?1), atencion_en = ?1, confirmada_en = COALESCE(confirmada_en, ?2)
      WHERE id = ?3 AND estado = 'agendada'`, ahora, utc(), cita.id);
  } else if (accion === 'termine' && cita.estado === 'en_atencion') {
    if (await cambio(`UPDATE citas SET estado = 'terminada', terminado_en = ? WHERE id = ? AND estado = 'en_atencion'`, ahora, cita.id) && cita.cliente_id)
      await db.prepare('UPDATE clientes SET visitas = visitas + 1, ultima_cita = ? WHERE id = ?').bind(cita.inicio, cita.cliente_id).run();
  } else if (accion === 'no_llego' && cita.estado === 'agendada') {
    if (cita.llego_en) return err(c, 'Este cliente ya llegó.', 409);
    const faltan = minutosEntre(ahora, sumarMin(cita.inicio, b.tolerancia_min));
    if (faltan > 0) return err(c, `Aún está en tolerancia. Faltan ${faltan} min.`, 409);
    await db.prepare(`UPDATE citas SET estado = 'no_llego' WHERE id = ?`).bind(cita.id).run();
    if (cita.cliente_id) await db.prepare('UPDATE clientes SET no_llegadas = no_llegadas + 1 WHERE id = ?').bind(cita.cliente_id).run();
  } else if (accion === 'cancelar' && cita.estado === 'agendada') {
    await db.prepare(`UPDATE citas SET estado = 'cancelada', cambios_en = ? WHERE id = ?`).bind(utc(), cita.id).run();
    c.executionCtx.waitUntil(ofrecerHora(c.env, cita.inicio, ahora).catch((e) => console.error('ofrecer', e)));
    c.executionCtx.waitUntil(avisarCliente(c.env, cita.codigo, 'cancelada', { whatsapp: true }).catch((e) => console.error('aviso cliente', e)));
  } else if (accion === 'deshacer' && cita.estado === 'en_atencion') {
    // Vuelve a "cliente llegó"
    await db.prepare(`UPDATE citas SET estado = 'agendada', atencion_en = NULL, llego_en = COALESCE(llego_en, ?) WHERE id = ?`).bind(ahora, cita.id).run();
  } else if (accion === 'deshacer' && cita.estado === 'agendada' && cita.llego_en) {
    await db.prepare('UPDATE citas SET llego_en = NULL WHERE id = ?').bind(cita.id).run();
  } else if (accion === 'deshacer' && cita.estado === 'no_llego' && !cita.recuperada) {
    // Una cita que no llegó solo vuelve si su espacio sigue libre
    const r = await db.prepare(`UPDATE citas SET estado = 'agendada', llego_en = NULL WHERE id = ?1 AND ${SIN_CHOQUE('?2', '?3', '?4', '?1')}`)
      .bind(cita.id, cita.barbero_id, cita.inicio, cita.fin || sumarMin(cita.inicio, cita.duracion_min || 60)).run()
      .catch(() => ({ meta: { changes: 0 } }));
    if (!r.meta.changes) return err(c, 'Esa hora ya la ocupó otra cita.', 409);
    if (cita.cliente_id) await db.prepare('UPDATE clientes SET no_llegadas = MAX(0, no_llegadas - 1) WHERE id = ?').bind(cita.cliente_id).run();
  } else {
    return err(c, 'Esa acción no aplica a esta cita.', 409);
  }
  await auditar(c, ACCIONES[accion] ?? accion, `${cita.nombre} · ${cita.codigo}`);
  return c.json({ ok: true });
});

// Cambiar una cita desde el panel: reprogramar, cambiar de barbero u observaciones. Conserva su duración.
app.put('/api/citas/:id', personal, async (c) => {
  const s = c.get('sesion');
  const d = await cuerpo(c);
  const cita = await c.env.DB.prepare('SELECT * FROM citas WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
  if (!cita) return err(c, 'No existe la cita.', 404);
  if (s.rol === 'barbero' && (cita.barbero_id !== s.barbero_id || !(await puede(c, 'crear_citas')))) return err(c, 'No puedes cambiar esta cita.', 403);
  const inicio = d.inicio !== undefined ? String(d.inicio) : cita.inicio;
  const barbero = d.barbero_id !== undefined ? Number(d.barbero_id) : cita.barbero_id;
  if (s.rol === 'barbero' && barbero !== s.barbero_id) return err(c, 'Solo el dueño puede pasar una cita a otro barbero.', 403);
  const mueve = inicio !== cita.inicio || barbero !== cita.barbero_id;
  if (mueve) {
    if (cita.estado !== 'agendada' || cita.llego_en) return err(c, 'Solo se puede reprogramar una cita que aún no empieza.', 409);
    if (!esLocal(inicio)) return err(c, 'Elige la fecha y la hora.');
    if (inicio < sumarMin(ahoraLocal(), -5)) return err(c, 'Esa hora ya pasó.');
    const otro = await c.env.DB.prepare('SELECT id, nombre FROM barberos WHERE id = ? AND activo = 1 AND atiende = 1').bind(barbero).first<any>();
    if (!otro) return err(c, 'Ese barbero no está disponible.');
    const fin = sumarMin(inicio, cita.duracion_min || 60);
    const r = await c.env.DB.prepare(
      `UPDATE citas SET inicio = ?1, fin = ?2, barbero_id = ?3, recordatorio_enviado = 0, cambios_en = ?4 WHERE id = ?5 AND ${SIN_CHOQUE('?3', '?1', '?2', '?5')}`)
      .bind(inicio, fin, barbero, utc(), cita.id).run().catch(() => ({ meta: { changes: 0 } }));
    if (!r.meta.changes) return err(c, `${otro.nombre} ya tiene una cita o pausa a esa hora.`, 409);
    c.executionCtx.waitUntil(avisarCliente(c.env, cita.codigo, 'cambio', { whatsapp: true }).catch((e) => console.error('aviso cliente', e)));
    c.executionCtx.waitUntil(notificarPersonal(c.env, cita.codigo, 'movida').catch((e) => console.error('aviso', e)));
    if (inicio.slice(0, 10) === ahoraLocal().slice(0, 10) || cita.inicio > ahoraLocal())
      c.executionCtx.waitUntil(ofrecerHora(c.env, cita.inicio, ahoraLocal()).catch((e) => console.error('ofrecer', e)));
  }
  if (d.notas !== undefined) await c.env.DB.prepare('UPDATE citas SET notas = ? WHERE id = ?').bind(texto(d.notas, 300) || null, cita.id).run();
  await auditar(c, mueve ? 'Reprogramó una cita' : 'Cambió las observaciones de una cita',
    `${cita.nombre} · ${cita.codigo}${mueve ? ` · ${cita.inicio.replace('T', ' ')} → ${inicio.replace('T', ' ')}` : ''}`);
  return c.json({ ok: true });
});

// Ver el comprobante de pago de una cita: el barbero de la cita y los administradores
app.get('/api/citas/:id/comprobante', personal, async (c) => {
  const s = c.get('sesion');
  const cita = await c.env.DB.prepare('SELECT barbero_id, comprobante_key FROM citas WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
  if (!cita?.comprobante_key) return err(c, 'Esta cita no tiene comprobante.', 404);
  if (s.rol === 'barbero' && cita.barbero_id !== s.barbero_id) return err(c, 'Esa cita es de otro barbero.', 403);
  const o = await c.env.ARCHIVOS?.get(cita.comprobante_key);
  if (!o) return err(c, 'No se encontró la imagen del comprobante.', 404);
  return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType ?? 'image/jpeg', 'cache-control': 'private, no-store' } });
});

app.post('/api/agenda/manual', personal, async (c) => {
  const s = c.get('sesion');
  if (!(await puede(c, 'crear_citas'))) return err(c, 'Tu usuario no puede agregar citas. Pídeselo al dueño.', 403);
  const d = await cuerpo(c);
  const nombre = limpiarNombre(d.nombre);
  if (nombre.length < 2) return err(c, 'Escribe el nombre del cliente.');
  const telefono = d.telefono ? normalizarTel(d.telefono) : null;
  if (d.telefono && !telefono) return err(c, 'Revisa el número (8 dígitos).');
  const notas = texto(d.notas, 300) || null;
  const barbero_id = s.rol === 'barbero' ? s.barbero_id : Number(d.barbero_id) || null;
  if (d.sin_cita) {
    // Cliente que llegó sin reservar: entra a la silla ahora mismo si el barbero está libre
    const r = await atenderSinCita(c, { nombre, telefono, notas, barbero_id, servicio_ids: Array.isArray(d.servicios) ? d.servicios : [], opciones: d.opciones ?? {} });
    if ('error' in r) return err(c, r.error, 409);
    await auditar(c, 'Atendió a un cliente sin cita', `${nombre} · ${r.codigo}`);
    return c.json(r);
  }
  const r = await crearCita(c.env, {
    nombre, telefono, consentimiento: false, barbero_id,
    servicio_ids: Array.isArray(d.servicios) ? d.servicios : [], inicio: String(d.inicio ?? ''), dispositivo: null, origen: 'manual',
    notas, opciones: d.opciones ?? {}, metodo_pago: d.metodo_pago ? String(d.metodo_pago) : null,
  });
  if ('error' in r) return err(c, r.error, 409);
  await auditar(c, 'Agregó una cita a mano', `${nombre} · ${r.codigo} · ${String(d.inicio).replace('T', ' ')}`);
  return c.json(r);
});

async function atenderSinCita(c: C, d: { nombre: string; telefono: string | null; notas: string | null; barbero_id: number | null; servicio_ids: number[]; opciones: Record<string, unknown> }): Promise<{ codigo: string } | { error: string }> {
  if (!d.barbero_id) return { error: 'Elige quién lo atiende.' };
  const ids = [...new Set(d.servicio_ids.map(Number))].filter(Boolean).slice(0, 20);
  if (!ids.length) return { error: 'Elige al menos un servicio.' };
  const [b, x, filas] = await Promise.all([
    c.env.DB.prepare('SELECT * FROM barberia WHERE id = 1').first<any>(),
    c.env.DB.prepare('SELECT id, duracion_cita_min FROM barberos WHERE id = ? AND activo = 1').bind(d.barbero_id).first<any>(),
    c.env.DB.prepare(`SELECT id, nombre, precio_l, duracion_min, opciones FROM servicios WHERE activo = 1 AND id IN (${ids.map(() => '?').join(',')}) ORDER BY orden`).bind(...ids).all<any>().then((r) => r.results),
  ]);
  if (!x) return { error: 'Ese barbero no está disponible.' };
  if (filas.length !== ids.length) return { error: 'Servicio no válido.' };
  const servicios = filas.map((f: any) => {
    const l = jsonDe<string[]>(f.opciones, []);
    const op = String(d.opciones?.[f.id] ?? '');
    return { id: f.id, nombre: f.nombre, precio_l: f.precio_l, ...(l.length ? { opcion: l.includes(op) ? op : l[0] } : {}) };
  });
  const dur = duracionCita(b, x, filas);
  const ahora = ahoraLocal();
  const inicio = `${ahora.slice(0, 14)}${String(Math.floor(Number(ahora.slice(14)) / 5) * 5).padStart(2, '0')}`;
  const fin = sumarMin(inicio, dur);
  const total = servicios.reduce((t: number, v: any) => t + v.precio_l, 0);
  const cliente = await upsertCliente(c.env, d.telefono, d.nombre, false, inicio);
  const codigo = codigoCorto();
  const r = await c.env.DB.prepare(
    `INSERT INTO citas (codigo, barbero_id, inicio, fin, duracion_min, nombre, nombre_publico, telefono, cliente_id, servicios, total_l, origen,
       creado_en, estado, llego_en, atencion_en, confirmada_en, notas)
     SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 'manual', ?12, 'en_atencion', ?13, ?13, ?12, ?14 WHERE ${SIN_CHOQUE('?2', '?3', '?4')}`)
    .bind(codigo, d.barbero_id, inicio, fin, dur, d.nombre, nombrePublico(d.nombre), d.telefono, cliente, JSON.stringify(servicios), total, utc(), ahora, d.notas)
    .run().catch(() => ({ meta: { changes: 0 } }));
  if (!r.meta.changes) return { error: `Ese barbero tiene otra cita o pausa en los próximos ${dur} min. Agéndalo en la siguiente hora libre.` };
  return { codigo };
}

app.post('/api/bloqueos', personal, async (c) => {
  const s = c.get('sesion');
  const d = await cuerpo(c);
  const barbero = s.rol === 'barbero' ? s.barbero_id : Number(d.barbero_id);
  const inicio = String(d.inicio ?? '');
  if (!barbero || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(inicio)) return err(c, 'Datos incompletos.');
  if (d.quitar) {
    await c.env.DB.prepare('DELETE FROM bloqueos WHERE barbero_id = ? AND inicio = ?').bind(barbero, inicio).run();
  } else {
    // La pausa ocupa lo mismo que una cita de ese barbero
    const [b, x] = await Promise.all([
      c.env.DB.prepare('SELECT duracion_cita_min, intervalo_min FROM barberia WHERE id = 1').first<any>(),
      c.env.DB.prepare('SELECT duracion_cita_min FROM barberos WHERE id = ?').bind(barbero).first<any>(),
    ]);
    const fin = sumarMin(inicio, duracionBase(b, x));
    const r = await c.env.DB.prepare(
      `INSERT OR IGNORE INTO bloqueos (barbero_id, inicio, fin) SELECT ?1, ?2, ?3
       WHERE NOT EXISTS (SELECT 1 FROM citas o WHERE o.barbero_id = ?1 AND o.estado IN ${ESTADOS_VIVOS}
         AND ((o.fin IS NULL AND o.inicio = ?2) OR (o.inicio < ?3 AND o.fin > ?2)))`)
      .bind(barbero, inicio, fin).run();
    if (!r.meta.changes) {
      const ya = await c.env.DB.prepare('SELECT 1 FROM bloqueos WHERE barbero_id = ? AND inicio = ?').bind(barbero, inicio).first();
      if (!ya) return err(c, 'Esa hora ya tiene una cita.', 409);
    }
  }
  return c.json({ ok: true });
});

// ---------- Dueño: configuración ----------
app.get('/api/config', dueno, async (c) => c.json({ ...(await datosBarberia(c.env)), version: VERSION_API }));


/** Usuario de Instagram o TikTok: acepta "@usuario", "usuario" o el enlace del perfil. */
function usuarioRed(v: unknown) {
  let t = texto(v, 200);
  if (!t) return null;
  const m = t.match(/(?:instagram\.com|tiktok\.com)\/@?([A-Za-z0-9._]+)/i);
  if (m) t = m[1];
  t = t.replace(/^@/, '');
  return /^[A-Za-z0-9._]{1,40}$/.test(t) ? t : undefined;
}
/** Página de Facebook: el nombre de la página o el enlace completo. */
function paginaFacebook(v: unknown) {
  let t = texto(v, 300);
  if (!t) return null;
  if (/^(https?:\/\/)?([a-z]+\.)?(facebook\.com|fb\.com|fb\.me)\//i.test(t)) return t.replace(/^(https?:\/\/)?/i, 'https://');
  t = t.replace(/^@/, '');
  return /^[A-Za-z0-9.\-]{2,80}$/.test(t) ? t : undefined;
}
/** Valida la lista de cuentas para transferencias. Devuelve el texto del error si algo no está bien. */
function normalizarCuentas(v: unknown): Cuenta[] | string {
  if (!Array.isArray(v)) return 'Lista de cuentas no válida.';
  if (v.length > 40) return 'Puedes poner hasta 40 cuentas.';
  const vistas = new Set<string>();
  const salida: Cuenta[] = [];
  for (const x of v as any[]) {
    const banco = /^[a-z0-9_-]{1,30}$/.test(String(x?.banco ?? '')) ? String(x.banco) : 'otro';
    const banco_nombre = limpiarNombre(x?.banco_nombre).slice(0, 40);
    if (banco === 'otro' && banco_nombre.length < 2) return 'Escribe el nombre del banco.';
    const numero = texto(x?.numero, 40).replace(/[^\dA-Za-z -]/g, '').trim();
    const activa = x?.activa !== false; // activa = disponible para que los clientes paguen ahí
    // Una cuenta no disponible puede quedar sin número (por ejemplo, un banco donde aún no hay cuenta)
    if (activa && (numero.match(/\d/g) ?? []).length < 4) return `Escribe el número de la cuenta${banco_nombre ? ` de ${banco_nombre}` : ''} o márcala como no disponible.`;
    let id = /^[a-z0-9]{4,16}$/.test(String(x?.id ?? '')) ? String(x.id) : aleatorioHex(4);
    if (vistas.has(id)) id = aleatorioHex(4);
    vistas.add(id);
    salida.push({
      id, banco, banco_nombre, numero,
      tipo: ['ahorro', 'cheques', 'billetera'].includes(x?.tipo) ? x.tipo : 'ahorro',
      moneda: x?.moneda === 'USD' ? 'USD' : 'HNL',
      titular: limpiarNombre(x?.titular).slice(0, 60),
      nota: texto(x?.nota, 140),
      activa,
    });
  }
  return salida;
}

/** Enlace de Google Maps (o cualquier https). */
function enlace(v: unknown) {
  const t = texto(v, 500);
  if (!t) return null;
  try { const u = new URL(/^https?:\/\//i.test(t) ? t : `https://${t}`); return u.protocol === 'https:' || u.protocol === 'http:' ? u.toString() : undefined; }
  catch { return undefined; }
}

// Solo cambia los datos que vienen en el cuerpo; así cada sección del panel guarda lo suyo.
app.put('/api/barberia', dueno, async (c) => {
  const d = await cuerpo(c);
  const tiene = (k: string) => Object.prototype.hasOwnProperty.call(d, k);
  const cols: string[] = [], vals: unknown[] = [];
  const poner = (col: string, v: unknown) => { cols.push(`${col} = ?`); vals.push(v); };
  const entero = (v: unknown, min: number, max: number, def: number) => Math.min(max, Math.max(min, Math.round(Number(v)) || def));

  if (tiene('nombre')) {
    const n = limpiarNombre(d.nombre);
    if (n.length < 2) return err(c, 'Escribe el nombre del negocio.');
    poner('nombre', n);
  }
  if (tiene('marca_titulo')) poner('marca_titulo', limpiarNombre(d.marca_titulo).slice(0, 24));
  if (tiene('marca_subtitulo')) poner('marca_subtitulo', limpiarNombre(d.marca_subtitulo).slice(0, 32));
  if (tiene('logo_con_texto')) poner('logo_con_texto', d.logo_con_texto ? 1 : 0);
  if (tiene('descripcion')) poner('descripcion', texto(d.descripcion, 300));
  if (tiene('direccion')) poner('direccion', texto(d.direccion, 160));
  if (tiene('whatsapp_numero')) {
    const t = d.whatsapp_numero ? normalizarTel(String(d.whatsapp_numero)) : null;
    if (d.whatsapp_numero && !t) return err(c, 'Revisa el WhatsApp de la barbería (8 dígitos).');
    poner('whatsapp_numero', t);
  }
  if (tiene('mapa_url')) {
    const u = enlace(d.mapa_url);
    if (u === undefined) return err(c, 'Revisa el enlace del mapa. Cópialo desde Google Maps → Compartir.');
    poner('mapa_url', u);
  }
  if (tiene('instagram')) {
    const u = usuarioRed(d.instagram);
    if (u === undefined) return err(c, 'Revisa el usuario de Instagram.');
    poner('instagram', u);
  }
  if (tiene('tiktok')) {
    const u = usuarioRed(d.tiktok);
    if (u === undefined) return err(c, 'Revisa el usuario de TikTok.');
    poner('tiktok', u);
  }
  if (tiene('facebook')) {
    const u = paginaFacebook(d.facebook);
    if (u === undefined) return err(c, 'Revisa la página de Facebook.');
    poner('facebook', u);
  }
  if (tiene('horario')) {
    const horario: Record<string, [string, string] | null> = {};
    for (let i = 0; i < 7; i++) {
      const r = d.horario?.[i];
      horario[i] = Array.isArray(r) && hhmm(r[0]) && hhmm(r[1]) && r[0] < r[1] ? [r[0], r[1]] : null;
    }
    poner('horario', JSON.stringify(horario));
  }
  if (tiene('almuerzo')) {
    poner('almuerzo', Array.isArray(d.almuerzo) && hhmm(d.almuerzo[0]) && hhmm(d.almuerzo[1]) && d.almuerzo[0] < d.almuerzo[1]
      ? JSON.stringify([d.almuerzo[0], d.almuerzo[1]]) : null);
  }
  if (tiene('duracion_cita_min')) poner('duracion_cita_min', entero(d.duracion_cita_min, 5, 240, 60));
  if (tiene('intervalo_min')) poner('intervalo_min', d.intervalo_min ? entero(d.intervalo_min, 5, 240, 60) : null);
  if (tiene('duracion_por_servicio')) poner('duracion_por_servicio', d.duracion_por_servicio ? 1 : 0);
  if (tiene('tolerancia_min')) poner('tolerancia_min', entero(d.tolerancia_min, 0, 60, 10));
  if (tiene('recargo_l')) poner('recargo_l', Math.min(100000, Math.max(0, Math.round(Number(d.recargo_l)) || 0)));
  if (tiene('dias_anticipacion')) poner('dias_anticipacion', entero(d.dias_anticipacion, 1, 60, 14));
  if (tiene('anticipacion_min')) poner('anticipacion_min', Math.min(1440, Math.max(0, Math.round(Number(d.anticipacion_min)) || 0)));
  if (tiene('agenda_abierta')) poner('agenda_abierta', d.agenda_abierta ? 1 : 0);
  if (tiene('cuentas')) {
    const l = normalizarCuentas(d.cuentas);
    if (typeof l === 'string') return err(c, l);
    poner('cuentas', JSON.stringify(l));
  }
  if (tiene('confirmar_auto')) poner('confirmar_auto', d.confirmar_auto ? 1 : 0);
  if (tiene('politica_cancelacion')) poner('politica_cancelacion', texto(d.politica_cancelacion, 600));
  if (tiene('cancelar_antes_min')) poner('cancelar_antes_min', Math.min(10080, Math.max(0, Math.round(Number(d.cancelar_antes_min)) || 0)));
  if (tiene('recordatorio_min')) poner('recordatorio_min', entero(d.recordatorio_min, 0, 2880, 60));
  if (tiene('mensajes')) {
    const m: Record<string, string> = {};
    for (const k of Object.keys(MENSAJES_BASE)) { const t = texto(d.mensajes?.[k], 400); if (t && t !== (MENSAJES_BASE as any)[k]) m[k] = t; }
    poner('mensajes', JSON.stringify(m));
  }
  if (tiene('color')) {
    if (d.color && !/^#[0-9a-fA-F]{6}$/.test(String(d.color))) return err(c, 'Elige un color válido.');
    poner('color', d.color || null);
  }
  if (tiene('metodos_pago')) {
    const l = Array.isArray(d.metodos_pago) ? METODOS_PAGO.filter((m) => d.metodos_pago.includes(m)) : [];
    if (!l.length) return err(c, 'Deja al menos un método de pago.');
    poner('metodos_pago', JSON.stringify(l));
  }
  if (tiene('telefono')) {
    const t = d.telefono ? normalizarTel(String(d.telefono)) : null;
    if (d.telefono && !t) return err(c, 'Revisa el teléfono de la barbería (8 dígitos).');
    poner('telefono', t);
  }

  if (cols.length) {
    await c.env.DB.prepare(`UPDATE barberia SET ${cols.join(', ')} WHERE id = 1`).bind(...vals).run();
    const NOMBRES: Record<string, string> = {
      nombre: 'nombre', marca_titulo: 'logo', marca_subtitulo: 'logo', logo_con_texto: 'logo', descripcion: 'descripción', direccion: 'dirección',
      whatsapp_numero: 'WhatsApp', mapa_url: 'mapa', instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', horario: 'horario', almuerzo: 'almuerzo',
      duracion_cita_min: 'duración', intervalo_min: 'intervalo', tolerancia_min: 'tolerancia', recargo_l: 'recargo', dias_anticipacion: 'días de anticipación',
      anticipacion_min: 'anticipación', agenda_abierta: 'agenda abierta', cuentas: 'cuentas bancarias', confirmar_auto: 'confirmación de citas',
      politica_cancelacion: 'política de cancelación', cancelar_antes_min: 'política de cancelación', recordatorio_min: 'recordatorio', mensajes: 'mensajes',
      color: 'color', metodos_pago: 'métodos de pago', telefono: 'teléfono',
    };
    await auditar(c, 'Cambió la configuración', [...new Set(cols.map((x) => NOMBRES[x.split(' ')[0]] ?? x.split(' ')[0]))].join(', '));
  }
  return c.json({ ok: true });
});

// Duración de las citas: la general, cada cuánto hay horarios, por barbero y por servicio.
// Solo cambia los horarios que se ofrecen de aquí en adelante: las citas ya agendadas conservan su hora y duración.
app.put('/api/duracion', dueno, async (c) => {
  const d = await cuerpo(c);
  const minutos = (v: unknown, max: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 5 && n <= max ? n : null; };
  const general = minutos(d.duracion_cita_min, 240);
  if (!general) return err(c, 'La duración de las citas debe estar entre 5 y 240 minutos.');
  const intervalo = d.intervalo_min ? minutos(d.intervalo_min, 240) : null;
  if (d.intervalo_min && !intervalo) return err(c, 'Los horarios deben ir cada 5 a 240 minutos.');
  const sentencias = [c.env.DB.prepare('UPDATE barberia SET duracion_cita_min = ?, intervalo_min = ?, duracion_por_servicio = ? WHERE id = 1')
    .bind(general, intervalo, d.duracion_por_servicio ? 1 : 0)];
  for (const x of Array.isArray(d.barberos) ? d.barberos.slice(0, 100) : []) {
    const v = x?.duracion_cita_min ? minutos(x.duracion_cita_min, 240) : null;
    if (x?.duracion_cita_min && !v) return err(c, 'La duración de cada barbero debe estar entre 5 y 240 minutos.');
    sentencias.push(c.env.DB.prepare('UPDATE barberos SET duracion_cita_min = ? WHERE id = ?').bind(v, Number(x.id) || 0));
  }
  for (const x of Array.isArray(d.servicios) ? d.servicios.slice(0, 100) : []) {
    const v = x?.duracion_min ? minutos(x.duracion_min, 480) : null;
    if (x?.duracion_min && !v) return err(c, 'La duración de cada servicio debe estar entre 5 y 480 minutos.');
    sentencias.push(c.env.DB.prepare('UPDATE servicios SET duracion_min = ? WHERE id = ?').bind(v, Number(x.id) || 0));
  }
  await c.env.DB.batch(sentencias);
  await auditar(c, 'Cambió la duración de las citas', `${general} min${intervalo ? ` · cada ${intervalo} min` : ''}${d.duracion_por_servicio ? ' · según el servicio' : ''}`);
  return c.json({ ok: true });
});

app.post('/api/barberos', dueno, async (c) => {
  const s = c.get('sesion');
  const d = await cuerpo(c);
  const nombre = limpiarNombre(d.nombre);
  if (nombre.length < 2) return err(c, 'Escribe el nombre.');
  const pinTexto = d.pin ? String(d.pin) : '';
  if (pinTexto && !/^\d{6}$/.test(pinTexto)) return err(c, 'El PIN debe tener 6 números.');
  const admin = d.es_admin ? 1 : 0;
  const id = Number(d.id) || null;
  const yoMismo = !!id && id === s.barbero_id;
  // Un PIN fácil solo se acepta como temporal (la persona lo cambia al entrar)
  if (pinTexto && (!d.pin_temporal || yoMismo) && (PINES_OBVIOS.has(pinTexto) || /^(\d)\1+$/.test(pinTexto)))
    return err(c, 'Ese PIN es muy fácil de adivinar. Elige otro o márcalo como temporal.');
  if (yoMismo && (!admin || d.activo === false)) return err(c, 'No puedes quitarte tu propio acceso de administrador.');
  const actual = id ? await c.env.DB.prepare('SELECT pin_digitos, pin_hash, es_admin, permisos FROM barberos WHERE id = ?').bind(id).first<any>() : null;
  if (id && !actual) return err(c, 'Esa persona ya no existe.', 404);
  const digitos = pinTexto ? pinTexto.length : actual?.pin_hash ? actual.pin_digitos : 0;
  if (admin && digitos !== 6) return err(c, 'Un administrador necesita un PIN de 6 números. Escríbele uno.');
  const pin = pinTexto ? await hashPin(pinTexto) : null;
  // PIN temporal: quien lo recibe debe crear uno propio al entrar (no aplica a tu propio PIN)
  const temporal = pin && d.pin_temporal && !yoMismo ? 1 : 0;
  const apodo = limpiarNombre(d.apodo) || null;
  const telBarbero = d.telefono ? normalizarTel(String(d.telefono)) : null;
  if (d.telefono && !telBarbero) return err(c, 'Revisa el WhatsApp (8 dígitos).');
  // Perfil, horario propio, comisión y permisos (si no vienen, se quedan como estaban)
  const extra: string[] = [], extraV: unknown[] = [];
  if (d.descripcion !== undefined) { extra.push('descripcion = ?'); extraV.push(texto(d.descripcion, 400)); }
  if (d.especialidades !== undefined) { extra.push('especialidades = ?'); extraV.push(texto(d.especialidades, 160)); }
  if (d.comision_pct !== undefined) { extra.push('comision_pct = ?'); extraV.push(Math.min(100, Math.max(0, Math.round(Number(d.comision_pct)) || 0))); }
  if (d.permisos !== undefined) {
    const p: Record<string, boolean> = {};
    for (const k of Object.keys(PERMISOS_BASE)) p[k] = !!d.permisos?.[k];
    extra.push('permisos = ?'); extraV.push(JSON.stringify(p));
  }
  if (d.horario !== undefined) {
    let h: string | null = null;
    if (d.horario) {
      const o: Record<string, [string, string] | null> = {};
      for (let i = 0; i < 7; i++) { const r = d.horario?.[i]; o[i] = Array.isArray(r) && hhmm(r[0]) && hhmm(r[1]) && r[0] < r[1] ? [r[0], r[1]] : null; }
      h = JSON.stringify(o);
    }
    extra.push('horario = ?'); extraV.push(h);
  }
  const guardarExtra = async (bid: number) => { if (extra.length) await c.env.DB.prepare(`UPDATE barberos SET ${extra.join(', ')} WHERE id = ?`).bind(...extraV, bid).run(); };
  if (id) {
    await c.env.DB.prepare(
      `UPDATE barberos SET nombre = ?, apodo = ?, activo = ?, es_admin = ?, atiende = ?, telefono = ?, pin_hash = COALESCE(?, pin_hash),
         pin_digitos = COALESCE(?, pin_digitos), debe_cambiar_pin = CASE WHEN ? IS NULL THEN debe_cambiar_pin ELSE ? END WHERE id = ?`)
      .bind(nombre, apodo, d.activo === false ? 0 : 1, admin, d.atiende === false ? 0 : 1, telBarbero, pin, pin ? pinTexto.length : null,
        pin, temporal, id).run();
    // Al cambiar PIN o permisos se cierran sus sesiones, salvo la de quien está haciendo el cambio
    const mia = await sha256(c.req.header('authorization')!.replace(/^Bearer /, ''));
    const permisosNuevos = d.permisos !== undefined && JSON.stringify(leerPermisos(actual.permisos)) !== extraV[extra.indexOf('permisos = ?')];
    if (pin || permisosNuevos || d.activo === false || admin !== actual.es_admin) await c.env.DB.prepare('DELETE FROM sesiones WHERE barbero_id = ? AND token_hash != ?').bind(id, mia).run();
    await guardarExtra(id);
    await auditar(c, 'Cambió a alguien del equipo', `${nombre}${pin ? ' · PIN nuevo' : ''}${d.activo === false ? ' · desactivado' : ''}`);
    return c.json({ ok: true, id });
  }
  const r = await c.env.DB.prepare(
    `INSERT INTO barberos (nombre, apodo, orden, pin_hash, pin_digitos, es_admin, atiende, telefono, debe_cambiar_pin)
     VALUES (?, ?, (SELECT COALESCE(MAX(orden), 0) + 1 FROM barberos), ?, 6, ?, ?, ?, ?)`)
    .bind(nombre, apodo, pin, admin, d.atiende === false ? 0 : 1, telBarbero, temporal).run();
  await guardarExtra(Number(r.meta.last_row_id));
  await auditar(c, 'Agregó a alguien al equipo', nombre);
  return c.json({ ok: true, id: r.meta.last_row_id });
});

// Borrar a alguien del equipo: solo si nunca tuvo citas; si las tuvo, se desactiva.
app.delete('/api/barberos/:id', dueno, async (c) => {
  const id = Number(c.req.param('id'));
  if (id === c.get('sesion').barbero_id) return err(c, 'No puedes borrarte a ti mismo.');
  const b = await c.env.DB.prepare('SELECT id, foto_key, nombre FROM barberos WHERE id = ?').bind(id).first<any>();
  if (!b) return err(c, 'Esa persona ya no existe.', 404);
  const citas = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM citas WHERE barbero_id = ?').bind(id).first<any>();
  if (citas.n) return err(c, `Tiene ${citas.n} cita${citas.n === 1 ? '' : 's'} en el historial. Desactívalo para que ya no aparezca ni pueda entrar.`, 409);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM bloqueos WHERE barbero_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM sesiones WHERE barbero_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM suscripciones_push WHERE barbero_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM dias_libres WHERE barbero_id = ?').bind(id),
    c.env.DB.prepare('UPDATE galeria SET barbero_id = NULL WHERE barbero_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM barberos WHERE id = ?').bind(id),
  ]);
  if (b.foto_key) await c.env.ARCHIVOS?.delete(b.foto_key).catch(() => {});
  await auditar(c, 'Borró a alguien del equipo', b.nombre);
  return c.json({ ok: true });
});

app.post('/api/servicios', dueno, async (c) => {
  const d = await cuerpo(c);
  const nombre = limpiarNombre(d.nombre);
  const precio = Math.round(Number(d.precio_l));
  if (nombre.length < 2) return err(c, 'Escribe el nombre del servicio.');
  if (d.precio_l === '' || d.precio_l === null || !Number.isFinite(precio) || precio < 0 || precio > 100000) return err(c, 'Escribe un precio válido en lempiras.');
  const desc = texto(d.descripcion, 300);
  const id = Number(d.id) || null;
  // Opciones (p. ej. colocho, ondulación, semiondulación), quién lo hace y si está disponible ahora
  const opciones = Array.isArray(d.opciones) ? [...new Set(d.opciones.map((o: unknown) => limpiarNombre(o).slice(0, 30)).filter((o: string) => o.length > 0))].slice(0, 12) : [];
  if (opciones.length === 1) return err(c, 'Pon al menos dos opciones, o ninguna.');
  const barberos = Array.isArray(d.barberos) && d.barberos.length ? [...new Set(d.barberos.map(Number).filter(Boolean))] : null;
  // La web manda 0/1 (de la base) o true/false: los dos sirven
  const apagado = (v: unknown) => v === false || v === 0 || v === '0';
  const extra = [opciones.length ? JSON.stringify(opciones) : null, barberos ? JSON.stringify(barberos) : null,
    apagado(d.disponible) ? 0 : 1, texto(d.aviso, 140) || null, apagado(d.mostrar_no_disponible) ? 0 : 1];
  if (id) {
    if (apagado(d.activo) && (await ultimoServicio(c, id))) return err(c, 'Debe quedar al menos un servicio visible.');
    const antes = await c.env.DB.prepare('SELECT precio_l FROM servicios WHERE id = ?').bind(id).first<any>();
    await c.env.DB.prepare(`UPDATE servicios SET nombre = ?, descripcion = ?, precio_l = ?, activo = ?, opciones = ?, barberos = ?, disponible = ?, aviso = ?,
        mostrar_no_disponible = ? WHERE id = ?`)
      .bind(nombre, desc, precio, apagado(d.activo) ? 0 : 1, ...extra, id).run();
    await auditar(c, 'Cambió un servicio', `${nombre}${antes && antes.precio_l !== precio ? ` · precio L ${antes.precio_l} → L ${precio}` : ''}${apagado(d.disponible) ? ' · no disponible' : ''}${apagado(d.activo) ? ' · oculto' : ''}`);
    return c.json({ ok: true, id });
  }
  const r = await c.env.DB.prepare(`INSERT INTO servicios (nombre, descripcion, precio_l, orden, opciones, barberos, disponible, aviso, mostrar_no_disponible, activo)
      VALUES (?, ?, ?, (SELECT COALESCE(MAX(orden), 0) + 1 FROM servicios), ?, ?, ?, ?, ?, ?)`)
    .bind(nombre, desc, precio, ...extra, apagado(d.activo) ? 0 : 1).run();
  await auditar(c, 'Agregó un servicio', `${nombre} · L ${precio}`);
  return c.json({ ok: true, id: r.meta.last_row_id });
});

/** ¿Es el único servicio visible? Sin servicios los clientes no pueden agendar. */
async function ultimoServicio(c: C, id: number) {
  const r = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM servicios WHERE activo = 1 AND id != ?').bind(id).first<any>();
  const este = await c.env.DB.prepare('SELECT activo FROM servicios WHERE id = ?').bind(id).first<any>();
  return !!este?.activo && r.n === 0;
}

// Las citas guardan su propia copia de servicio y precio, así que borrar un servicio no cambia el historial.
app.delete('/api/servicios/:id', dueno, async (c) => {
  const id = Number(c.req.param('id'));
  if (await ultimoServicio(c, id)) return err(c, 'Debe quedar al menos un servicio visible.');
  const sv = await c.env.DB.prepare('SELECT nombre, foto_key FROM servicios WHERE id = ?').bind(id).first<any>();
  await c.env.DB.prepare('DELETE FROM servicios WHERE id = ?').bind(id).run();
  if (sv?.foto_key) await c.env.ARCHIVOS?.delete(sv.foto_key).catch(() => {});
  await auditar(c, 'Borró un servicio', sv?.nombre ?? `#${id}`);
  return c.json({ ok: true });
});

// Mover un servicio o una persona del equipo arriba o abajo en la lista
app.post('/api/orden', dueno, async (c) => {
  const d = await cuerpo(c);
  const tabla = (['barberos', 'servicios', 'galeria', 'promociones'] as const).find((t) => t === d.tipo) ?? null;
  const ids = Array.isArray(d.ids) ? d.ids.map(Number).filter(Boolean).slice(0, 200) : [];
  if (!tabla || !ids.length) return err(c, 'Datos incompletos.');
  await c.env.DB.batch(ids.map((id: number, i: number) => c.env.DB.prepare(`UPDATE ${tabla} SET orden = ? WHERE id = ?`).bind(i + 1, id)));
  return c.json({ ok: true });
});

// Imágenes en R2: logo, foto de barbero, de servicio, de promoción o una foto nueva de la galería.
// La web reduce la imagen en el teléfono antes de subirla.
type Destino = { tabla: string; col: string; id: number | null; prefijo: string };
function destinoDe(c: C): Destino {
  const q = (k: string) => Number(c.req.query(k)) || null;
  if (q('barbero')) return { tabla: 'barberos', col: 'foto_key', id: q('barbero'), prefijo: `barberos/${q('barbero')}` };
  if (q('servicio')) return { tabla: 'servicios', col: 'foto_key', id: q('servicio'), prefijo: `servicios/${q('servicio')}` };
  if (q('promo')) return { tabla: 'promociones', col: 'foto_key', id: q('promo'), prefijo: `promos/${q('promo')}` };
  if (c.req.query('galeria')) return { tabla: 'galeria', col: 'foto_key', id: null, prefijo: 'galeria/foto' };
  return { tabla: 'barberia', col: 'logo_key', id: 1, prefijo: 'logo' };
}
app.post('/api/archivos', dueno, async (c) => {
  if (!c.env.ARCHIVOS) return err(c, 'El almacenamiento de imágenes (R2) no está configurado.');
  const tipo = (c.req.header('content-type') ?? '').split(';')[0].trim();
  const ext = ({ 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' } as Record<string, string>)[tipo];
  if (!ext) return err(c, 'Sube una imagen JPG, PNG o WebP.');
  const datos = await c.req.arrayBuffer();
  if (!datos.byteLength) return err(c, 'La imagen está vacía.');
  if (datos.byteLength > 2 * 1024 * 1024) return err(c, 'La imagen pesa más de 2 MB.');
  const dst = destinoDe(c);
  const clave = `${dst.prefijo}-${aleatorioHex(4)}.${ext}`;
  if (dst.tabla === 'galeria') {
    // Foto nueva de trabajos realizados: se agrega al inicio de la galería
    await c.env.ARCHIVOS.put(clave, datos, { httpMetadata: { contentType: tipo } });
    const r = await c.env.DB.prepare(`INSERT INTO galeria (foto_key, descripcion, barbero_id, orden, creado_en)
      VALUES (?, ?, ?, (SELECT COALESCE(MIN(orden), 0) - 1 FROM galeria), ?)`)
      .bind(clave, texto(c.req.query('descripcion'), 140), Number(c.req.query('de')) || null, utc()).run();
    await auditar(c, 'Subió una foto a la galería');
    return c.json({ clave, id: r.meta.last_row_id });
  }
  const antes = await c.env.DB.prepare(`SELECT ${dst.col} AS k FROM ${dst.tabla} WHERE id = ?`).bind(dst.id).first<any>();
  if (!antes) return err(c, 'Ya no existe.', 404);
  await c.env.ARCHIVOS.put(clave, datos, { httpMetadata: { contentType: tipo } });
  await c.env.DB.prepare(`UPDATE ${dst.tabla} SET ${dst.col} = ? WHERE id = ?`).bind(clave, dst.id).run();
  if (antes.k) await c.env.ARCHIVOS.delete(antes.k).catch(() => {});
  await auditar(c, dst.tabla === 'barberia' ? 'Cambió el logo' : 'Cambió una foto', dst.tabla);
  return c.json({ clave });
});

// Quitar una imagen (el logo vuelve al emblema original)
app.delete('/api/archivos', dueno, async (c) => {
  const dst = destinoDe(c);
  if (dst.tabla === 'galeria') return err(c, 'Para quitar una foto de la galería usa su botón Borrar.');
  const antes = await c.env.DB.prepare(`SELECT ${dst.col} AS k FROM ${dst.tabla} WHERE id = ?`).bind(dst.id).first<any>();
  await c.env.DB.prepare(`UPDATE ${dst.tabla} SET ${dst.col} = NULL WHERE id = ?`).bind(dst.id).run();
  if (antes?.k) await c.env.ARCHIVOS?.delete(antes.k).catch(() => {});
  await auditar(c, dst.tabla === 'barberia' ? 'Quitó el logo' : 'Quitó una foto', dst.tabla);
  return c.json({ ok: true });
});

// ---------- Dueño: usuarios que entran con correo ----------
app.get('/api/usuarios', dueno, async (c) => {
  const s = c.get('sesion');
  const principales = emailsDueno(c.env);
  const filas = (await c.env.DB.prepare(
    `SELECT u.id, u.email, u.nombre, u.creado_en, (SELECT COUNT(*) FROM passkeys p WHERE p.usuario_id = u.id) AS passkeys
     FROM usuarios u ORDER BY u.id`).all<any>()).results;
  const usuarios = filas.map((u) => ({ ...u, principal: principales.includes(u.email), yo: u.id === s.usuario_id }));
  // Correos principales que aún no han entrado nunca
  for (const email of principales) if (!filas.some((u) => u.email === email)) usuarios.unshift({ id: null, email, nombre: null, creado_en: null, passkeys: 0, principal: true, yo: false });
  return c.json({ usuarios });
});

app.post('/api/usuarios', dueno, async (c) => {
  const d = await cuerpo(c);
  const email = String(d.email ?? '').toLowerCase().trim();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 120) return err(c, 'Escribe un correo válido.');
  const nombre = limpiarNombre(d.nombre) || null;
  const ya = await c.env.DB.prepare('SELECT id FROM usuarios WHERE email = ?').bind(email).first<any>();
  if (ya) {
    await c.env.DB.prepare('UPDATE usuarios SET nombre = ? WHERE id = ?').bind(nombre, ya.id).run();
    return c.json({ ok: true, id: ya.id, invitado: false });
  }
  const r = await c.env.DB.prepare('INSERT INTO usuarios (email, nombre, creado_en) VALUES (?, ?, ?)').bind(email, nombre, utc()).run();
  let invitado = false;
  if (c.env.RESEND_API_KEY) {
    const n = (await c.env.DB.prepare('SELECT nombre FROM barberia WHERE id = 1').first<any>())?.nombre ?? 'la barbería';
    const web = (c.env.WEB_URL ?? origenes(c.env)[0]).replace(/\/$/, '');
    const r2 = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { authorization: `Bearer ${c.env.RESEND_API_KEY}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        from: c.env.RESEND_FROM, to: [email], subject: `Tienes acceso al panel de ${n}`,
        html: `<div style="font-family:sans-serif;max-width:420px"><h2>${escaparHtml(n)}</h2><p>Hola${nombre ? ` ${escaparHtml(nombre)}` : ''}, ya puedes entrar al panel del dueño.</p><p><a href="${web}/dueno" style="display:inline-block;background:#e23a3a;color:#fff;padding:12px 18px;border-radius:10px;text-decoration:none;font-weight:700">Entrar al panel</a></p><p>Escribe este correo y te llegará un código de 6 números.</p></div>`,
      }),
    }).catch(() => null);
    invitado = !!r2?.ok;
  }
  return c.json({ ok: true, id: r.meta.last_row_id, invitado });
});

app.delete('/api/usuarios/:id', dueno, async (c) => {
  const id = Number(c.req.param('id'));
  const u = await c.env.DB.prepare('SELECT id, email FROM usuarios WHERE id = ?').bind(id).first<any>();
  if (!u) return err(c, 'Ese usuario ya no existe.', 404);
  if (id === c.get('sesion').usuario_id) return err(c, 'No puedes quitarte a ti mismo.');
  if (emailsDueno(c.env).includes(u.email)) return err(c, 'Este es el correo principal del dueño y no se puede quitar desde aquí.', 409);
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM passkeys WHERE usuario_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM sesiones WHERE usuario_id = ?').bind(id),
    c.env.DB.prepare('DELETE FROM codigos_login WHERE email = ?').bind(u.email),
    c.env.DB.prepare('DELETE FROM usuarios WHERE id = ?').bind(id),
  ]);
  return c.json({ ok: true });
});

// ---------- Dueño: métricas y clientes ----------
app.get('/api/metricas', dueno, async (c) => {
  const hoy = ahoraLocal().slice(0, 10);
  const rango = c.req.query('rango') ?? 'hoy';
  const desde = rango === 'mes' ? sumarDias(hoy, -29) : rango === 'semana' ? sumarDias(hoy, -6) : hoy;
  const citas = (await c.env.DB.prepare(
    `SELECT c.barbero_id, b.nombre AS barbero, c.inicio, c.estado, c.servicios, c.total_l, c.recargo_l, c.llego_en
     FROM citas c JOIN barberos b ON b.id = c.barbero_id WHERE c.inicio >= ? AND c.inicio < ?`)
    .bind(desde, sumarDias(hoy, 1)).all<any>()).results;
  const porBarbero: Record<string, any> = {}, porServicio: Record<string, any> = {}, porHora: Record<string, number> = {};
  let atendidas = 0, noLlego = 0, canceladas = 0, ingresos = 0, recargos = 0, sumaRetraso = 0, maxRetraso = 0, conRetraso = 0;
  for (const x of citas) {
    const pb = (porBarbero[x.barbero] ??= { barbero: x.barbero, atendidas: 0, no_llego: 0, ingresos_l: 0 });
    if (x.estado === 'terminada') {
      atendidas++; pb.atendidas++; pb.ingresos_l += x.total_l; ingresos += x.total_l; recargos += x.recargo_l;
      const h = x.inicio.slice(11, 13); porHora[h] = (porHora[h] ?? 0) + 1;
      for (const s of JSON.parse(x.servicios)) {
        const ps = (porServicio[s.nombre] ??= { servicio: s.nombre, cantidad: 0, ingresos_l: 0 });
        ps.cantidad++; ps.ingresos_l += s.precio_l;
      }
      if (x.llego_en) { const r = Math.max(0, minutosEntre(x.inicio, x.llego_en)); sumaRetraso += r; maxRetraso = Math.max(maxRetraso, r); conRetraso++; }
    } else if (x.estado === 'no_llego') { noLlego++; pb.no_llego++; }
    else if (x.estado === 'cancelada') canceladas++;
  }
  return c.json({
    rango, desde, hasta: hoy, atendidas, no_llego: noLlego, canceladas, ingresos_l: ingresos, recargos_l: recargos,
    pendientes: citas.filter((x) => x.estado === 'agendada').length,
    retraso_promedio_min: conRetraso ? Math.round(sumaRetraso / conRetraso) : 0, retraso_max_min: maxRetraso,
    por_barbero: Object.values(porBarbero), por_servicio: Object.values(porServicio),
    por_hora: Object.entries(porHora).sort().map(([hora, cantidad]) => ({ hora, cantidad })),
  });
});

app.get('/api/clientes', dueno, async (c) => {
  const filas = (await c.env.DB.prepare(
    `SELECT id, nombre, telefono, consentimiento, wa_verificado, visitas, no_llegadas, ultima_cita FROM clientes
     ORDER BY COALESCE(ultima_cita, creado_en) DESC LIMIT 1000`).all<any>()).results;
  if (c.req.query('formato') !== 'csv') return c.json({ clientes: filas });
  const celda = (v: unknown) => { const t = String(v ?? ''); return `"${(/^[=+\-@]/.test(t) ? "'" + t : t).replace(/"/g, '""')}"`; };
  const csv = ['Nombre,Teléfono,Acepta avisos,WhatsApp verificado,Visitas,No llegó,Última cita',
    ...filas.map((f) => [f.nombre, f.telefono, f.consentimiento ? 'sí' : 'no', f.wa_verificado ? 'sí' : 'no', f.visitas, f.no_llegadas, f.ultima_cita].map(celda).join(','))].join('\n');
  return new Response('﻿' + csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="clientes-olimpo.csv"' } });
});

// ---------- Registro de uso (clics) ----------
app.post('/api/eventos', async (c) => {
  const d = await cuerpo(c);
  const dispositivo = String(d.dispositivo ?? '').slice(0, 64);
  const eventos = Array.isArray(d.eventos) ? d.eventos.slice(0, 40) : [];
  if (!dispositivo || !eventos.length) return c.json({ ok: true });
  const s = await leerSesion(c);
  let usuario: string | null = null;
  if (s?.barbero_id) usuario = (await c.env.DB.prepare('SELECT nombre FROM barberos WHERE id = ?').bind(s.barbero_id).first<any>())?.nombre ?? null;
  else if (s) usuario = 'Dueño';
  const texto = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const ahora = Date.now();
  await c.env.DB.batch(eventos.map((e: any) => {
    // La hora la pone el servidor; el cliente solo indica hace cuánto ocurrió (máx. 10 min)
    const hace = Math.min(600000, Math.max(0, Number(e?.hace_ms) || 0));
    return c.env.DB.prepare('INSERT INTO eventos_clic (dispositivo, usuario, ruta, elemento, creado_en) VALUES (?,?,?,?,?)')
      .bind(dispositivo, usuario, texto(e?.ruta, 80) || '/', texto(e?.elemento, 80) || '(sin texto)', new Date(ahora - hace).toISOString());
  }));
  return c.json({ ok: true });
});

app.get('/api/eventos/resumen', dueno, async (c) => {
  const dias = c.req.query('rango') === 'semana' ? 7 : c.req.query('rango') === 'mes' ? 30 : 1;
  const desde = new Date(Date.now() - dias * 864e5).toISOString();
  const quien = c.req.query('quien') ?? '';
  const filtro = quien ? `AND COALESCE(usuario, dispositivo) = ?2` : '';
  const args = quien ? [desde, quien] : [desde];
  const [porQuien, top, recientes, total] = await Promise.all([
    c.env.DB.prepare(
      `SELECT COALESCE(usuario, dispositivo) AS quien, usuario, COUNT(DISTINCT dispositivo) AS dispositivos, COUNT(*) AS clics, MAX(creado_en) AS ultimo
       FROM eventos_clic WHERE creado_en >= ?1 GROUP BY quien ORDER BY ultimo DESC LIMIT 200`).bind(desde).all<any>(),
    c.env.DB.prepare(`SELECT elemento, ruta, COUNT(*) AS clics FROM eventos_clic WHERE creado_en >= ?1 ${filtro} GROUP BY elemento, ruta ORDER BY clics DESC LIMIT 30`).bind(...args).all<any>(),
    c.env.DB.prepare(`SELECT COALESCE(usuario, dispositivo) AS quien, usuario, ruta, elemento, creado_en FROM eventos_clic WHERE creado_en >= ?1 ${filtro} ORDER BY id DESC LIMIT 150`).bind(...args).all<any>(),
    c.env.DB.prepare(`SELECT COUNT(*) AS clics, COUNT(DISTINCT dispositivo) AS dispositivos FROM eventos_clic WHERE creado_en >= ?1`).bind(desde).first<any>(),
  ]);
  return c.json({ total, por_quien: porQuien.results, top: top.results, recientes: recientes.results });
});

// ---------- WhatsApp ----------
app.get('/api/whatsapp/webhook', (c) => {
  const q = c.req.query();
  if (q['hub.mode'] === 'subscribe' && c.env.WA_VERIFY_TOKEN && q['hub.verify_token'] === c.env.WA_VERIFY_TOKEN) return c.text(q['hub.challenge'] ?? '');
  return c.text('No autorizado', 403);
});
app.post('/api/whatsapp/webhook', async (c) => {
  const crudo = await c.req.text();
  if (!(await firmaValida(c.env, crudo, c.req.header('x-hub-signature-256')))) return c.text('Firma inválida', 401);
  c.executionCtx.waitUntil(manejarWebhook(c.env, JSON.parse(crudo)).catch((e) => console.error('webhook', e)));
  return c.text('ok');
});
app.get('/api/whatsapp/estado', dueno, async (c) => {
  const mensajes = (await c.env.DB.prepare('SELECT * FROM whatsapp_mensajes ORDER BY id DESC LIMIT 60').all()).results;
  return c.json({
    modo: waConfigurado(c.env) ? 'real' : 'simulado', webhook_listo: !!(c.env.WA_VERIFY_TOKEN && c.env.WA_APP_SECRET),
    plantilla_recordatorio: c.env.WA_PLANTILLA_RECORDATORIO ?? null, mensajes,
  });
});
app.post('/api/whatsapp/prueba', dueno, async (c) => {
  const d = await cuerpo(c);
  const tel = normalizarTel(d.telefono);
  if (!tel) return err(c, 'Revisa el número (8 dígitos).');
  const estado = await enviarWA(c.env, tel, String(d.texto || `Prueba de TurnoYa · ${await nombreNegocio(c.env)} ✂️`).slice(0, 500), { tipo: 'prueba' });
  return c.json({ estado });
});
app.post('/api/whatsapp/simular', dueno, async (c) => {
  const d = await cuerpo(c);
  if (!normalizarTel(d.telefono)) return err(c, 'Revisa el número (8 dígitos).');
  return c.json(await procesarEntrante(c.env, d.telefono, String(d.texto ?? '').slice(0, 500), undefined, 'Cliente'));
});

rutasCuentas(app);
rutasNegocio(app);
rutasRuleta(app);

app.notFound((c) => c.json({ error: 'No encontrado' }, 404));

export default {
  fetch: app.fetch,
  async scheduled(_e: ScheduledController, env: Env) {
    const ahora = ahoraLocal();
    // El recordatorio sale cuando falta lo que el dueño configuró (por omisión, 1 hora)
    const b = await env.DB.prepare('SELECT recordatorio_min FROM barberia WHERE id = 1').first<any>().catch(() => null);
    const antes = b?.recordatorio_min ?? 60;
    const limite = antes ? sumarMin(ahora, antes + 5) : ahora;
    // Notificación en el teléfono de los clientes con cuenta (las citas sin WhatsApp se marcan aquí)
    const debidas = (await env.DB.prepare(
      `SELECT id, codigo, telefono FROM citas WHERE estado = 'agendada' AND recordatorio_enviado = 0 AND inicio > ? AND inicio <= ?`).bind(ahora, limite).all<any>()).results;
    for (const x of debidas) {
      await avisarCliente(env, x.codigo, 'recordatorio').catch((e) => console.error('recordatorio push', e));
      if (!x.telefono) await env.DB.prepare('UPDATE citas SET recordatorio_enviado = 1 WHERE id = ?').bind(x.id).run();
    }
    const m = await env.DB.prepare('SELECT mensajes FROM barberia WHERE id = 1').first<any>().catch(() => null);
    await tareasProgramadas(env, ahora, limite, sumarDias(ahora.slice(0, 10), -90), jsonDe<Record<string, string>>(m?.mensajes, {}).recordatorio);
  },
};
