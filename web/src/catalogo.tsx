// Piezas que comparten el inicio, el perfil de cada barbero y la reserva: fotos, promociones, estrellas y galería.
import { useState } from 'react';
import { L, estrellas } from './api';
import { urlArchivo } from './marca';

/** Foto guardada (servicio, barbero, promoción o trabajo). Sin foto no pinta nada. */
export function Foto({ clave, alt = '', className = '' }: { clave: string | null | undefined; alt?: string; className?: string }) {
  const url = urlArchivo(clave);
  if (!url) return null;
  return <img src={url} alt={alt} loading="lazy" decoding="async" className={`object-cover ${className}`} />;
}

/** Inicial del nombre en un círculo, para el barbero sin foto. */
export function Retrato({ clave, nombre, className = 'h-14 w-14' }: { clave: string | null | undefined; nombre: string; className?: string }) {
  return urlArchivo(clave)
    ? <Foto clave={clave} alt={`Foto de ${nombre}`} className={`${className} shrink-0 rounded-full border border-borde`} />
    : <span className={`${className} display flex shrink-0 items-center justify-center rounded-full border border-oro/40 text-2xl text-oro`} aria-hidden="true">{nombre.charAt(0)}</span>;
}

export function Nota({ promedio, cuantas }: { promedio: number | null; cuantas: number }) {
  if (!promedio || !cuantas) return null;
  return (
    <span className="whitespace-nowrap text-sm" aria-label={`${promedio} de 5 estrellas, ${cuantas} reseñas`}>
      <span className="text-oro">{estrellas(promedio)}</span> <span className="text-tenue">{promedio} ({cuantas})</span>
    </span>
  );
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
export const fechaCorta = (f: string) => `${Number(f.slice(8, 10))} ${MESES[Number(f.slice(5, 7)) - 1]}`;

/** "20 % menos en Barba", "Corte + Barba por L 300", "Cejas a L 50"… */
export function textoPromo(p: any, servicios: { id: number; nombre: string }[]) {
  const nombres = (p.servicios ?? []).map((id: number) => servicios.find((s) => s.id === id)?.nombre).filter(Boolean) as string[];
  const en = nombres.length ? nombres.join(', ') : 'todos los servicios';
  switch (p.tipo) {
    case 'porcentaje': return `${p.valor} % menos en ${en}`;
    case 'monto': return `${L(p.valor)} menos en ${en}`;
    case 'precio': return `${en} a ${L(p.valor)}`;
    case 'combo': return `${nombres.join(' + ')} por ${L(p.valor)}`;
    default: return '';
  }
}
export function vigenciaPromo(p: any) {
  if (p.desde && p.hasta) return `Del ${fechaCorta(p.desde)} al ${fechaCorta(p.hasta)}`;
  if (p.hasta) return `Hasta el ${fechaCorta(p.hasta)}`;
  return '';
}

export function TarjetaPromo({ p, servicios, onAgendar }: { p: any; servicios: any[]; onAgendar?: () => void }) {
  const extra = [vigenciaPromo(p), p.min_visitas ? `Desde tu visita ${p.min_visitas + 1}` : '', p.condiciones].filter(Boolean).join(' · ');
  return (
    <article className="overflow-hidden rounded-2xl border border-oro/40 bg-oro/[.05]">
      {p.foto_key && <Foto clave={p.foto_key} alt="" className="aspect-[16/9] w-full" />}
      <div className="p-5">
        <div className="etiqueta">Promoción</div>
        <h3 className="display mt-2 text-3xl">{p.nombre}</h3>
        <p className="mt-1 text-lg text-oro">{textoPromo(p, servicios)}</p>
        {p.descripcion && <p className="mt-2 text-sm text-crema/85">{p.descripcion}</p>}
        {extra && <p className="mt-2 text-xs uppercase tracking-[.14em] text-tenue">{extra}</p>}
        {onAgendar && <button className="btn btn-secundario mt-4 !min-h-12" onClick={onAgendar}>Aprovechar</button>}
      </div>
    </article>
  );
}

/** Cuadrícula de fotos; al tocar una se ve grande. */
export function Galeria({ fotos }: { fotos: { id: number; foto_key: string; descripcion?: string }[] }) {
  const [abierta, setAbierta] = useState<number | null>(null);
  if (!fotos.length) return null;
  const f = abierta === null ? null : fotos[abierta];
  return (
    <>
      <ul className="grid grid-cols-3 gap-1.5">
        {fotos.map((x, i) => (
          <li key={x.id}>
            <button className="block w-full overflow-hidden rounded-lg" onClick={() => setAbierta(i)} aria-label={x.descripcion || `Foto ${i + 1}`}>
              <Foto clave={x.foto_key} alt={x.descripcion ?? ''} className="aspect-square w-full transition-transform hover:scale-105" />
            </button>
          </li>
        ))}
      </ul>
      {f && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/95 p-4" role="dialog" aria-modal="true" onClick={() => setAbierta(null)}>
          <Foto clave={f.foto_key} alt={f.descripcion ?? ''} className="max-h-[78dvh] w-auto max-w-full !object-contain" />
          {f.descripcion && <p className="cursiva mt-3 text-center text-xl">{f.descripcion}</p>}
          <div className="mt-4 flex w-full max-w-xs gap-2" onClick={(e) => e.stopPropagation()}>
            <button className="btn btn-linea !min-h-12" disabled={abierta === 0} onClick={() => setAbierta((abierta ?? 0) - 1)} aria-label="Anterior">‹</button>
            <button className="btn btn-linea !min-h-12" onClick={() => setAbierta(null)}>Cerrar</button>
            <button className="btn btn-linea !min-h-12" disabled={abierta === fotos.length - 1} onClick={() => setAbierta((abierta ?? 0) + 1)} aria-label="Siguiente">›</button>
          </div>
        </div>
      )}
    </>
  );
}

export function Resena({ r }: { r: { estrellas: number; comentario?: string | null; nombre_publico: string; barbero?: string } }) {
  return (
    <li className="rounded-2xl bg-carta px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <span className="text-oro" aria-label={`${r.estrellas} de 5 estrellas`}>{estrellas(r.estrellas)}</span>
        <span className="text-sm text-tenue">{r.nombre_publico}{r.barbero ? ` · con ${r.barbero}` : ''}</span>
      </div>
      {r.comentario && <p className="cursiva mt-2 text-lg leading-snug">“{r.comentario}”</p>}
    </li>
  );
}
