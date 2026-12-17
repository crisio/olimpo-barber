import { demoApi } from './demo';

export const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
/** Sin API configurada, la web funciona como demostración con datos de ejemplo en el navegador. */
export const DEMO = !API;

export class ErrorApi extends Error {
  constructor(mensaje: string, public estado: number, public datos: any) { super(mensaje); }
}
export const token = {
  leer: () => { try { return localStorage.getItem('ty_token'); } catch { return null; } },
  guardar: (t: string | null) => { try { t ? localStorage.setItem('ty_token', t) : localStorage.removeItem('ty_token'); } catch { /* sin almacenamiento */ } },
};
/** Sesión de la cuenta del cliente (distinta de la del personal). */
export const cuenta = {
  leer: () => { try { return localStorage.getItem('ty_cuenta'); } catch { return null; } },
  guardar: (t: string | null) => { try { t ? localStorage.setItem('ty_cuenta', t) : localStorage.removeItem('ty_cuenta'); } catch { /* sin almacenamiento */ } },
};
export async function api<T = any>(ruta: string, cuerpo?: unknown, metodo?: string): Promise<T> {
  const t = token.leer(), ct = cuenta.leer();
  if (DEMO) {
    const d = demoApi(ruta, cuerpo, metodo ?? (cuerpo === undefined ? 'GET' : 'POST'), t);
    if (d.estado >= 400) throw new ErrorApi(d.datos.error, d.estado, d.datos);
    return structuredClone(d.datos) as T;
  }
  let r: Response;
  try {
    r = await fetch(`${API}/api${ruta}`, {
      method: metodo ?? (cuerpo === undefined ? 'GET' : 'POST'),
      headers: { ...(cuerpo !== undefined ? { 'content-type': 'application/json' } : {}), ...(t ? { authorization: `Bearer ${t}` } : {}), ...(ct ? { 'x-cuenta': ct } : {}) },
      body: cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined,
    });
  } catch { throw new ErrorApi('Sin conexión. Revisa tu internet.', 0, null); }
  const datos = await r.json().catch(() => ({}));
  if (!r.ok) throw new ErrorApi(datos?.error ?? 'Algo salió mal.', r.status, datos);
  return datos as T;
}

export const memoria = {
  leer: (k: string) => { try { return localStorage.getItem(k); } catch { return null; } },
  guardar: (k: string, v: string | null) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch { /* nada */ } },
};
export function dispositivo() {
  let d = memoria.leer('ty_disp');
  if (!d) { d = crypto.randomUUID(); memoria.guardar('ty_disp', d); }
  return d;
}

// ---- Formato ----
export const L = (n: number) => `L ${n}`;
export function hora12(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`;
}
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const DIAS_C = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const sumarDias = (f: string, d: number) => new Date(Date.parse(f + 'T00:00:00Z') + d * 864e5).toISOString().slice(0, 10);
export const diaSemana = (f: string) => new Date(f + 'T00:00:00Z').getUTCDay();
export const minutosEntre = (a: string, b: string) => Math.round((Date.parse(b + ':00Z') - Date.parse(a + ':00Z')) / 60e3);
export function diaTexto(fecha: string, hoy: string, corto = false) {
  if (fecha === hoy) return 'hoy';
  if (fecha === sumarDias(hoy, 1)) return 'mañana';
  return `${(corto ? DIAS_C : DIAS)[diaSemana(fecha)]} ${Number(fecha.slice(8))} ${MESES[Number(fecha.slice(5, 7)) - 1]}`;
}
export const sumarMin = (local: string, min: number) => new Date(Date.parse(local + ':00Z') + min * 60e3).toISOString().slice(0, 16);
/** "4:00 a 4:45 p.m." (o "11:30 a.m. a 12:15 p.m." si cambia de mañana a tarde). Sin fin, solo la hora de inicio. */
export function rangoTexto(inicio: string, fin?: string | null) {
  const a = hora12(inicio.slice(11));
  if (!fin) return a;
  const b = hora12(fin.slice(11));
  return a.slice(-4) === b.slice(-4) ? `${a.slice(0, -5)} a ${b}` : `${a} a ${b}`;
}
export const cuandoTexto = (inicio: string, ahora: string) => `${diaTexto(inicio.slice(0, 10), ahora.slice(0, 10))} · ${hora12(inicio.slice(11))}`;
export function duracion(min: number) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), m = min % 60;
  if (h >= 24) { const d = Math.floor(h / 24); return d === 1 ? '1 día' : `${d} días`; }
  return m ? `${h} h ${m} min` : `${h} h`;
}
export const diaCorto = (f: string) => ({ dia: DIAS_C[diaSemana(f)], num: Number(f.slice(8)) });

// ---- Estados de una cita como los ve la gente ----
export type EstadoVisible = { clave: string; texto: string; tono: 'oro' | 'verde' | 'rojo' | 'tenue' | 'crema' };
/** Pendiente → Confirmada → Cliente llegó → En atención → Completada (o Cancelada / No asistió). */
export function estadoCita(c: { estado: string; confirmada_en?: string | null; llego_en?: string | null }): EstadoVisible {
  if (c.estado === 'en_atencion') return { clave: 'atencion', texto: 'En atención', tono: 'verde' };
  if (c.estado === 'terminada') return { clave: 'completada', texto: 'Completada', tono: 'tenue' };
  if (c.estado === 'cancelada') return { clave: 'cancelada', texto: 'Cancelada', tono: 'tenue' };
  if (c.estado === 'no_llego') return { clave: 'no_asistio', texto: 'No asistió', tono: 'rojo' };
  if (c.llego_en) return { clave: 'llego', texto: 'Cliente llegó', tono: 'crema' };
  if (c.confirmada_en === null) return { clave: 'pendiente', texto: 'Pendiente', tono: 'oro' };
  return { clave: 'confirmada', texto: 'Confirmada', tono: 'oro' };
}
/** Lista que puede venir como arreglo o como texto JSON (la API anterior manda las columnas nuevas sin convertir). */
export function lista<T = string>(v: unknown): T[] | null {
  if (Array.isArray(v)) return v as T[];
  if (typeof v === 'string' && v.trim().startsWith('[')) { try { const x = JSON.parse(v); return Array.isArray(x) ? x : null; } catch { return null; } }
  return null;
}
const TODOS_METODOS = ['efectivo', 'tarjeta', 'transferencia'];
/** Métodos de pago que acepta la barbería. */
export const metodosDe = (b: any): string[] => { const l = lista(b?.metodos_pago); return l && l.length ? l : TODOS_METODOS; };

export const METODOS: Record<string, string> = { efectivo: 'Efectivo', tarjeta: 'Tarjeta', transferencia: 'Transferencia' };
/** "Corte + Colocho (Ondulación)" */
export const serviciosTexto = (l: { nombre: string; opcion?: string | null }[]) => l.map((s) => s.opcion ? `${s.nombre} (${s.opcion})` : s.nombre).join(' + ');
export const estrellas = (n: number) => '★★★★★'.slice(0, Math.round(n)) + '☆☆☆☆☆'.slice(0, 5 - Math.round(n));
/** "50433112233" → "3311-2233" (los números se guardan con el 504 adelante). */
export function telLocal(t: string | null | undefined) {
  const d = String(t ?? '').replace(/\D/g, '');
  const l = d.length === 11 && d.startsWith('504') ? d.slice(3) : d;
  return l.length === 8 ? `${l.slice(0, 4)}-${l.slice(4)}` : l;
}
