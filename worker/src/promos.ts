/**
 * Promociones: se aplica sola la que más le conviene al cliente (una por cita).
 * La web tiene una copia de esta regla en web/src/promos.ts para mostrar el precio antes de reservar;
 * el precio que vale es el que calcula aquí la API.
 *  - porcentaje: X % menos en los servicios incluidos (o en todos si no se eligió ninguno)
 *  - monto: L X menos si la cita lleva alguno de los servicios incluidos (o cualquiera)
 *  - precio: precio especial para los servicios incluidos
 *  - combo: si la cita lleva todos los servicios del combo, esos servicios cuestan juntos L X
 */
export type Promo = {
  id: number; nombre: string; tipo: 'porcentaje' | 'monto' | 'precio' | 'combo'; valor: number;
  servicios: number[]; desde: string | null; hasta: string | null; min_visitas: number; activa: number | boolean;
};
type Linea = { id: number; precio_l: number };

export function vigente(p: Promo, fecha: string, visitas: number) {
  return !!p.activa && (!p.desde || p.desde <= fecha) && (!p.hasta || p.hasta >= fecha) && visitas >= (p.min_visitas || 0);
}

export function descuentoDe(p: Promo, lineas: Linea[]) {
  const incluidas = p.servicios.length ? lineas.filter((l) => p.servicios.includes(l.id)) : lineas;
  const suma = incluidas.reduce((s, l) => s + l.precio_l, 0);
  if (!incluidas.length) return 0;
  switch (p.tipo) {
    case 'porcentaje': return Math.round((suma * Math.min(100, Math.max(0, p.valor))) / 100);
    case 'monto': return Math.min(Math.max(0, p.valor), suma);
    case 'precio': return incluidas.reduce((s, l) => s + Math.max(0, l.precio_l - p.valor), 0);
    case 'combo': return p.servicios.length >= 2 && p.servicios.every((id) => lineas.some((l) => l.id === id)) ? Math.max(0, suma - p.valor) : 0;
    default: return 0;
  }
}

/** La mejor promoción para esos servicios ese día, o null. */
export function mejorPromo(promos: Promo[], lineas: Linea[], fecha: string, visitas: number) {
  let mejor: { promo: Promo; descuento_l: number } | null = null;
  for (const p of promos) {
    if (!vigente(p, fecha, visitas)) continue;
    const d = descuentoDe(p, lineas);
    if (d > 0 && (!mejor || d > mejor.descuento_l)) mejor = { promo: p, descuento_l: d };
  }
  return mejor;
}

export const leerPromo = (x: any): Promo => ({ ...x, servicios: (() => { try { const l = JSON.parse(x.servicios ?? '[]'); return Array.isArray(l) ? l.map(Number) : []; } catch { return []; } })() });
