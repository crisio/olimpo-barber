import { Context, Hono } from 'hono';
import { Env, utc, sha256, aleatorioHex } from './lib';

export type Sesion = { rol: 'dueno' | 'barbero'; usuario_id: number | null; barbero_id: number | null; cambiar?: number };
export type Vars = { Bindings: Env; Variables: { sesion: Sesion; cuenta: { id: number } } };
export type C = Context<Vars>;
export type App = Hono<Vars>;

/** Sube cuando la API gana funciones que la web necesita saber si están publicadas. */
// 2: configuración desde el teléfono · 3: cuentas para transferencias · 4: comprobantes · 5: duración de citas
// 6: proyecto completo (cuentas de clientes, caja, promociones, galería, reseñas, inventario, estados de la cita…)
// 7: ruleta de premios
export const VERSION_API = 7;

export const err = (c: C, mensaje: string, estado: 400 | 401 | 403 | 404 | 409 | 429 = 400, extra: object = {}) =>
  c.json({ error: mensaje, ...extra }, estado);
export const cuerpo = async (c: C) => (await c.req.json().catch(() => ({}))) as any;
export const ip = (c: C) => c.req.header('cf-connecting-ip') ?? 'local';
export const escaparHtml = (t: string) => t.replace(/[&<>"']/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[x]!);

export const hhmm = (v: unknown) => typeof v === 'string' && /^\d{2}:\d{2}$/.test(v);
export const esFecha = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v);
export const esLocal = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v);
export const limpiarNombre = (n: unknown) => String(n ?? '').replace(/[<>\n\r]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
export const texto = (v: unknown, max: number) => String(v ?? '').replace(/[<>\r]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max);
export const lempiras = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 1000000 ? n : null; };
export const jsonDe = <T>(v: unknown, def: T): T => { try { const x = JSON.parse(String(v ?? '')); return x ?? def; } catch { return def; } };
export const idsDe = (v?: string) => (v ?? '').split(',').map(Number).filter((x) => Number.isInteger(x) && x > 0).slice(0, 20);

// ---------- Límite de intentos ----------
export async function demasiados(c: C, clave: string, max: number, minutos = 15) {
  const desde = new Date(Date.now() - minutos * 60e3).toISOString();
  const r = await c.env.DB.prepare('SELECT COUNT(*) AS n FROM intentos WHERE clave = ? AND cuando > ?').bind(clave, desde).first<any>();
  return r.n >= max;
}
export const anotarIntento = (c: C, clave: string) =>
  c.env.DB.prepare('INSERT INTO intentos (clave, cuando) VALUES (?, ?)').bind(clave, utc()).run();

// ---------- Sesiones del personal ----------
export async function crearSesion(c: C, s: Sesion) {
  const token = aleatorioHex(32);
  const dias = s.rol === 'dueno' ? 30 : 14;
  await c.env.DB.prepare('INSERT INTO sesiones (token_hash, rol, usuario_id, barbero_id, expira_en) VALUES (?,?,?,?,?)')
    .bind(await sha256(token), s.rol, s.usuario_id, s.barbero_id, new Date(Date.now() + dias * 864e5).toISOString()).run();
  return token;
}
export async function leerSesion(c: C): Promise<Sesion | null> {
  const t = c.req.header('authorization')?.replace(/^Bearer /, '');
  if (!t) return null;
  return await c.env.DB.prepare(
    `SELECT s.rol, s.usuario_id, s.barbero_id, COALESCE(b.debe_cambiar_pin, 0) AS cambiar
     FROM sesiones s LEFT JOIN barberos b ON b.id = s.barbero_id WHERE s.token_hash = ? AND s.expira_en > ?`)
    .bind(await sha256(t), utc()).first<Sesion>();
}
export const requiere = (...roles: Sesion['rol'][]) => async (c: C, next: () => Promise<void>) => {
  const s = await leerSesion(c);
  if (!s) return err(c, 'Inicia sesión de nuevo.', 401);
  if (!roles.includes(s.rol)) return err(c, 'No tienes permiso para esto.', 403);
  // Con PIN temporal no se puede hacer nada hasta cambiarlo
  if (s.cambiar && !c.req.path.startsWith('/api/auth/')) return err(c, 'Primero cambia tu PIN temporal.', 403, { cambiar_pin: true });
  c.set('sesion', s);
  await next();
};
export const personal = requiere('dueno', 'barbero');
export const dueno = requiere('dueno');

// ---------- Permisos de cada barbero ----------
export type Permisos = { crear_citas: boolean; cobrar: boolean; ver_ganancias: boolean; ver_clientes: boolean };
export const PERMISOS_BASE: Permisos = { crear_citas: true, cobrar: true, ver_ganancias: true, ver_clientes: false };
export const leerPermisos = (v: unknown): Permisos => ({ ...PERMISOS_BASE, ...jsonDe<Partial<Permisos>>(v, {}) });

/** ¿Puede la sesión hacer esto? El dueño y los administradores pueden todo. */
export async function puede(c: C, permiso: keyof Permisos) {
  const s = c.get('sesion');
  if (s.rol === 'dueno') return true;
  const b = await c.env.DB.prepare('SELECT permisos FROM barberos WHERE id = ?').bind(s.barbero_id).first<any>();
  return leerPermisos(b?.permisos)[permiso];
}

// ---------- Historial de cambios ----------
/** Nombre de quien hace el cambio: el barbero, el usuario del panel o "Dueño". */
export async function quien(c: C) {
  const s = c.get('sesion');
  if (!s) return 'Sistema';
  if (s.barbero_id) return (await c.env.DB.prepare('SELECT nombre FROM barberos WHERE id = ?').bind(s.barbero_id).first<any>())?.nombre ?? 'Barbero';
  if (s.usuario_id) {
    const u = await c.env.DB.prepare('SELECT nombre, email FROM usuarios WHERE id = ?').bind(s.usuario_id).first<any>();
    return u?.nombre || u?.email || 'Dueño';
  }
  return 'Dueño';
}
export async function auditar(c: C, accion: string, detalle = '') {
  await c.env.DB.prepare('INSERT INTO auditoria (quien, accion, detalle, creado_en) VALUES (?, ?, ?, ?)')
    .bind(await quien(c), accion.slice(0, 80), detalle.slice(0, 500), utc()).run().catch((e) => console.error('auditoria', e));
}
