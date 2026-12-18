export type Env = {
  DB: D1Database;
  ARCHIVOS?: R2Bucket;
  ENTORNO: string;
  ORIGEN_WEB: string;
  RP_ID: string;
  OWNER_EMAIL?: string;
  RESEND_API_KEY?: string;
  RESEND_FROM?: string;
  RESEND_PLANTILLA?: string;
  TURNSTILE_SECRET?: string;
  WA_TOKEN?: string;
  WA_PHONE_ID?: string;
  WA_VERIFY_TOKEN?: string;
  WA_APP_SECRET?: string;
  WA_PLANTILLA_RECORDATORIO?: string;
  WEB_URL?: string;
  WA_PLANTILLA_PERSONAL?: string;
};

// Honduras: UTC-6 todo el año
const DESFASE_MS = -6 * 3600e3;
export const utc = () => new Date().toISOString();
export const ahoraLocal = () => new Date(Date.now() + DESFASE_MS).toISOString().slice(0, 16);
export const sumarMin = (local: string, min: number) =>
  new Date(Date.parse(local + ':00Z') + min * 60e3).toISOString().slice(0, 16);
export const sumarDias = (fecha: string, dias: number) =>
  new Date(Date.parse(fecha + 'T00:00:00Z') + dias * 864e5).toISOString().slice(0, 10);
export const diaSemana = (fecha: string) => new Date(fecha + 'T00:00:00Z').getUTCDay();
export const minutosEntre = (a: string, b: string) =>
  Math.round((Date.parse(b + ':00Z') - Date.parse(a + ':00Z')) / 60e3);

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export function hora12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`;
}
export function fechaTexto(local: string) {
  const f = local.slice(0, 10);
  const hoy = ahoraLocal().slice(0, 10);
  const dia = f === hoy ? 'hoy' : f === sumarDias(hoy, 1) ? 'mañana'
    : `${DIAS[diaSemana(f)]} ${Number(f.slice(8))} ${MESES[Number(f.slice(5, 7)) - 1]}`;
  return `${dia} a las ${hora12(local.slice(11))}`;
}

const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
export async function sha256(t: string) {
  return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)));
}
export function aleatorioHex(bytes = 32) {
  return hex(crypto.getRandomValues(new Uint8Array(bytes)).buffer as ArrayBuffer);
}
export async function hashPin(pin: string, sal = aleatorioHex(8)) {
  const clave = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(sal), iterations: 50000 }, clave, 256);
  return `${sal}:${hex(bits)}`;
}
export async function pinValido(pin: string, guardado: string) {
  return (await hashPin(pin, guardado.split(':')[0])) === guardado;
}

const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function codigoCorto(n = 5) {
  return [...crypto.getRandomValues(new Uint8Array(n))].map((b) => ALFABETO[b % ALFABETO.length]).join('');
}
export const RE_CODIGO = /\b[A-HJKMNP-Z2-9]{5}\b/;

export function nombrePublico(nombre: string) {
  const p = nombre.trim().split(/\s+/);
  const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
  return p.length > 1 ? `${cap(p[0])} ${p[1].charAt(0).toUpperCase()}.` : cap(p[0]);
}
/** Devuelve el teléfono solo con dígitos y prefijo 504, o null si no es válido. */
export function normalizarTel(t?: string | null) {
  if (!t) return null;
  const d = t.replace(/\D/g, '');
  if (d.length === 8) return '504' + d;
  if (d.length >= 10 && d.length <= 15) return d;
  return null;
}

export const ESTADOS_VIVOS = `('agendada','en_atencion','terminada')`;

/** Duración base de las citas de un barbero: la suya, o la general del negocio. */
export const duracionBase = (b: any, barbero?: { duracion_cita_min?: number | null } | null) =>
  Number(barbero?.duracion_cita_min) || Number(b.duracion_cita_min) || 60;

/** Cada cuánto se ofrecen horarios a ese barbero: el intervalo fijo del negocio o la duración de sus citas. */
export const pasoDe = (b: any, barbero?: { duracion_cita_min?: number | null } | null) =>
  Number(b.intervalo_min) || duracionBase(b, barbero);

/**
 * Cuánto dura una cita con ese barbero y esos servicios. Si el negocio decide la duración por servicio,
 * es la suma de los servicios elegidos (un servicio sin duración propia usa la del barbero o la general).
 */
export function duracionCita(b: any, barbero: { duracion_cita_min?: number | null } | null, servicios: { duracion_min?: number | null }[]) {
  const base = duracionBase(b, barbero);
  if (!b.duracion_por_servicio || !servicios.length) return base;
  return servicios.reduce((s, x) => s + (Number(x.duracion_min) || base), 0);
}

type Hora = { inicio: string; hora: string; barberos: number[]; de: number[] };
type Tramo = { inicio: string; fin: string };

/**
 * Horarios del día. Cada barbero tiene su propia rejilla (abre, abre + paso, …), partida por el almuerzo,
 * y una hora está libre para él si la cita completa cabe antes del cierre o del almuerzo y no choca con
 * otra cita o pausa suya. `de` dice en la rejilla de quién está cada hora; `barberos`, quién la tiene libre.
 * Con `servicios` la duración sale de esos servicios; con `duracion`, se usa esa, y `excepto` no cuenta esa cita (una cita que se mueve).
 */
export async function agendaDelDia(env: Env, fecha: string, opts: { sinAnticipacion?: boolean; servicios?: number[]; duracion?: number; excepto?: string } = {}) {
  const vacio = { horas: [] as Hora[], duraciones: {} as Record<number, number>, pasos: {} as Record<number, number> };
  const b = await env.DB.prepare('SELECT * FROM barberia WHERE id = 1').first<any>();
  const hoy = ahoraLocal();
  if (!b || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return vacio;
  if (fecha < hoy.slice(0, 10) || fecha > sumarDias(hoy.slice(0, 10), b.dias_anticipacion)) return vacio;
  const general = JSON.parse(b.horario) as Record<string, [string, string] | null>;
  const dia = String(diaSemana(fecha));
  const ids = [...new Set((opts.servicios ?? []).map(Number))].filter((x) => Number.isInteger(x) && x > 0).slice(0, 20);
  const [todos, ocupadas, servicios, libres] = await Promise.all([
    env.DB.prepare('SELECT id, duracion_cita_min, horario FROM barberos WHERE activo = 1 AND atiende = 1 ORDER BY orden, id').all<any>().then((r) => r.results),
    env.DB.prepare(
      `SELECT barbero_id, inicio, fin FROM citas WHERE inicio LIKE ?1 AND estado IN ${ESTADOS_VIVOS} AND (?2 IS NULL OR codigo != ?2)
       UNION ALL SELECT barbero_id, inicio, fin FROM bloqueos WHERE inicio LIKE ?1`).bind(fecha + '%', opts.excepto ?? null).all<any>().then((r) => r.results),
    ids.length
      ? env.DB.prepare(`SELECT id, duracion_min, barberos FROM servicios WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<any>().then((r) => r.results)
      : Promise.resolve([] as any[]),
    env.DB.prepare('SELECT barbero_id FROM dias_libres WHERE desde <= ?1 AND hasta >= ?1').bind(fecha).all<any>().then((r) => r.results).catch(() => [] as any[]),
  ]);
  // Feriado o cierre de toda la barbería
  if (libres.some((l: any) => l.barbero_id == null)) return vacio;
  const deVacaciones = new Set(libres.map((l: any) => l.barbero_id));
  // Solo los barberos que hacen todos los servicios elegidos
  const hacen = (id: number) => servicios.every((s: any) => { const l = s.barberos ? JSON.parse(s.barberos) : null; return !Array.isArray(l) || l.includes(id); });
  const barberos = todos.filter((x: any) => !deVacaciones.has(x.id) && hacen(x.id));
  const porBarbero = new Map<number, Tramo[]>();
  for (const o of ocupadas) {
    const l = porBarbero.get(o.barbero_id) ?? [];
    l.push({ inicio: o.inicio, fin: o.fin || sumarMin(o.inicio, duracionBase(b)) });
    porBarbero.set(o.barbero_id, l);
  }
  // Tramos del día en que cada barbero atiende: su horario (o el de la barbería) partido por el almuerzo
  const alm = b.almuerzo ? (JSON.parse(b.almuerzo) as [string, string]) : null;
  const tramosDe = (rango: [string, string] | null | undefined): Tramo[] => {
    if (!rango) return [];
    const abre = `${fecha}T${rango[0]}`, cierra = `${fecha}T${rango[1]}`;
    return alm && `${fecha}T${alm[0]}` < cierra && `${fecha}T${alm[1]}` > abre
      ? [{ inicio: abre, fin: `${fecha}T${alm[0]}` }, { inicio: `${fecha}T${alm[1]}`, fin: cierra }].filter((t) => t.inicio < t.fin)
      : [{ inicio: abre, fin: cierra }];
  };
  // El cliente reserva con anticipación mínima; el personal puede agregar hasta el último minuto
  const desde = sumarMin(hoy, opts.sinAnticipacion ? 0 : b.anticipacion_min);
  const duraciones: Record<number, number> = {}, pasos: Record<number, number> = {};
  const mapa = new Map<string, Hora>();
  for (const x of barberos) {
    const dur = opts.duracion ? Math.min(600, Math.max(5, Math.round(opts.duracion))) : duracionCita(b, x, servicios);
    const paso = Math.max(5, pasoDe(b, x));
    duraciones[x.id] = dur; pasos[x.id] = paso;
    const suyas = porBarbero.get(x.id) ?? [];
    const propio = x.horario ? (JSON.parse(x.horario) as Record<string, [string, string] | null>) : null;
    for (const tr of tramosDe(propio ? propio[dia] : general[dia])) {
      // La rejilla del barbero avanza según su paso; solo hay hora donde la cita completa cabe en el tramo
      for (let t = tr.inicio; sumarMin(t, dur) <= tr.fin; t = sumarMin(t, paso)) {
        const h = mapa.get(t) ?? { inicio: t, hora: t.slice(11), barberos: [], de: [] };
        h.de.push(x.id);
        const fin = sumarMin(t, dur);
        if (t > hoy && t >= desde && !suyas.some((o) => o.inicio < fin && o.fin > t)) h.barberos.push(x.id);
        mapa.set(t, h);
      }
    }
  }
  const horas = [...mapa.values()].sort((a, c) => (a.inicio < c.inicio ? -1 : 1));
  return { horas, duraciones, pasos };
}

/** Horas del día con los barberos que las tienen libres. */
export async function disponibilidad(env: Env, fecha: string, opts: { sinAnticipacion?: boolean; servicios?: number[]; duracion?: number; excepto?: string } = {}) {
  return (await agendaDelDia(env, fecha, opts)).horas;
}

/** Nombre del negocio tal como lo puso el dueño en Configuración. */
export async function nombreNegocio(env: Env) {
  return (await env.DB.prepare('SELECT nombre FROM barberia WHERE id = 1').first<any>())?.nombre ?? 'la barbería';
}
