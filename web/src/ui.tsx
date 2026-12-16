import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { DEMO, api, diaCorto, diaTexto, hora12, rangoTexto, sumarDias, sumarMin } from './api';
import { EMBLEMA } from './emblema';
import { Marca, urlArchivo, useMarca } from './marca';

export const Emblema = ({ className = '' }: { className?: string }) => (
  <svg viewBox="0 0 400 175" className={className} aria-hidden="true" dangerouslySetInnerHTML={{ __html: EMBLEMA }} />
);

/** Tamaño del texto grande del logo según su largo, para que un nombre largo no se salga. */
const tamTitulo = (t: string, grande: boolean) => {
  const n = t.length;
  if (grande) return n <= 8 ? 'text-6xl' : n <= 12 ? 'text-5xl' : n <= 18 ? 'text-4xl' : 'text-3xl';
  return n <= 8 ? 'text-3xl' : n <= 14 ? 'text-2xl' : 'text-xl';
};

type Caja = { x: number; y: number; w: number; h: number; W: number; H: number };
const cajas = new Map<string, Caja | null>();
const leerCaja = (url: string): Caja | null | undefined => {
  if (cajas.has(url)) return cajas.get(url);
  try { const g = localStorage.getItem('recorte:' + url); if (g) { const c = JSON.parse(g); cajas.set(url, c); return c; } } catch { /* sin almacenamiento */ }
  return undefined;
};

/**
 * Los logos suelen venir sobre un rectángulo negro con mucho margen. Se mide una vez dónde está el dibujo
 * (lo que no es casi negro) y se recorta ese margen con CSS, para que el logo no deje huecos en la página.
 */
function useRecorte(url: string | null) {
  const [caja, setCaja] = useState<Caja | null | undefined>(() => (url ? leerCaja(url) : null));
  useEffect(() => {
    if (!url) { setCaja(null); return; }
    const ya = leerCaja(url);
    if (ya !== undefined) { setCaja(ya); return; }
    let vivo = true;
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      let r: Caja | null = null;
      try {
        const W = img.naturalWidth, H = img.naturalHeight;
        const c = document.createElement('canvas'); c.width = W; c.height = H;
        const x = c.getContext('2d')!; x.drawImage(img, 0, 0);
        const d = x.getImageData(0, 0, W, H).data;
        let x0 = W, y0 = H, x1 = 0, y1 = 0;
        for (let y = 0; y < H; y += 2) for (let i = 0; i < W; i += 2) {
          const k = (y * W + i) * 4;
          if (d[k + 3] > 40 && Math.max(d[k], d[k + 1], d[k + 2]) > 60) { if (i < x0) x0 = i; if (i > x1) x1 = i; if (y < y0) y0 = y; if (y > y1) y1 = y; }
        }
        if (x1 > x0 && y1 > y0) {
          const m = Math.round(Math.max(x1 - x0, y1 - y0) * 0.03); // un respiro alrededor
          const nx = Math.max(0, x0 - m), ny = Math.max(0, y0 - m);
          r = { x: nx, y: ny, w: Math.min(W, x1 + 2 + m) - nx, h: Math.min(H, y1 + 2 + m) - ny, W, H };
          // Si casi no hay margen que quitar, no vale la pena recortar
          if (r.w * r.h > W * H * 0.9) r = null;
        }
      } catch { r = null; /* el servidor no deja leer la imagen: se muestra completa */ }
      cajas.set(url, r);
      try { localStorage.setItem('recorte:' + url, JSON.stringify(r)); } catch { /* sin almacenamiento */ }
      if (vivo) setCaja(r);
    };
    img.onerror = () => { cajas.set(url, null); if (vivo) setCaja(null); };
    img.src = url;
    return () => { vivo = false; };
  }, [url]);
  return caja;
}

/** Imagen del logo, recortada a su dibujo y limitada a un alto y ancho máximos (en rem). */
function ImagenLogo({ url, clase, altoMax, anchoMax }: { url: string; clase: string; altoMax: number; anchoMax: number }) {
  const caja = useRecorte(url);
  if (caja === undefined) return <div style={{ height: `${altoMax * 0.6}rem` }} aria-hidden="true" />;
  if (!caja) return <img src={url} alt="" className={`${clase} w-auto object-contain`} style={{ maxHeight: `${altoMax}rem`, maxWidth: `${anchoMax}rem` }} />;
  const prop = caja.w / caja.h;
  return (
    <div className="relative shrink-0 overflow-hidden" style={{ width: `min(${anchoMax}rem, ${(altoMax * prop).toFixed(3)}rem)`, aspectRatio: `${caja.w} / ${caja.h}` }}>
      <img src={url} alt="" className={`${clase} absolute max-w-none`}
        style={{ width: `${(caja.W / caja.w) * 100}%`, left: `${(-caja.x / caja.w) * 100}%`, top: `${(-caja.y / caja.h) * 100}%` }} />
    </div>
  );
}

/**
 * Logo del negocio: la imagen que subió el dueño (o el emblema original de Olimpo con casco, laureles y navaja)
 * y el nombre en serif. Se configura en Configuración → Logo y nombre. `marca` sirve para la vista previa.
 */
export function Logo({ grande = false, marca, sobre = 'oscuro' }: { grande?: boolean; marca?: Marca; sobre?: 'oscuro' | 'claro' }) {
  const guardada = useMarca();
  const m = marca ?? guardada;
  const url = urlArchivo(m.logo_key);
  const titulo = m.marca_titulo || m.nombre;
  const sub = m.marca_titulo ? m.marca_subtitulo : '';
  const conTexto = !url || !!m.logo_con_texto;
  const imagen = url
    // logo-oscuro: el fondo negro del logo se funde con la página; logo-claro: se invierte para papel blanco
    ? <ImagenLogo url={url} clase={sobre === 'claro' ? 'logo-claro' : 'logo-oscuro'} altoMax={grande ? (conTexto ? 9 : 11) : 3} anchoMax={grande ? 16 : 6.5} />
    : <Emblema className={grande ? 'w-64' : 'h-12 w-auto'} />;
  if (grande) return (
    <div className="flex flex-col items-center text-center" role="img" aria-label={m.nombre}>
      {imagen}
      {conTexto && <div className={`marca ${url ? 'mt-2' : '-mt-1'} max-w-full break-words ${tamTitulo(titulo, true)}`}>{titulo}</div>}
      {conTexto && sub && <div className="marca mt-2 text-base uppercase tracking-[.42em]">{sub}</div>}
    </div>
  );
  return (
    <div className="flex min-w-0 items-center gap-2" role="img" aria-label={m.nombre}>
      {imagen}
      {conTexto && (
        <div className="min-w-0">
          <div className={`marca truncate leading-none ${tamTitulo(titulo, false)}`}>{titulo}</div>
          {sub && <div className="marca mt-1 truncate text-[.66rem] uppercase tracking-[.36em]">{sub}</div>}
        </div>
      )}
    </div>
  );
}

/** Interruptor grande, cómodo para el dedo. */
export function Interruptor({ activo, onCambio, etiqueta, detalle, deshabilitado }: {
  activo: boolean; onCambio: (v: boolean) => void; etiqueta: ReactNode; detalle?: ReactNode; deshabilitado?: boolean;
}) {
  return (
    <label className={`flex cursor-pointer items-center justify-between gap-4 py-1 ${deshabilitado ? 'opacity-50' : ''}`}>
      <span className="min-w-0"><span className="block text-lg">{etiqueta}</span>{detalle && <span className="block text-sm text-tenue">{detalle}</span>}</span>
      <input type="checkbox" role="switch" className="peer sr-only" checked={activo} disabled={deshabilitado} onChange={(e) => onCambio(e.target.checked)} />
      <span aria-hidden="true" className={`relative h-8 w-14 shrink-0 rounded-full transition-colors peer-focus-visible:outline peer-focus-visible:outline-3 peer-focus-visible:outline-oro ${activo ? 'bg-oro' : 'bg-borde'}`}>
        <span className={`absolute top-1 h-6 w-6 rounded-full shadow transition-all ${activo ? 'left-7 bg-fondo' : 'left-1 bg-crema'}`} />
      </span>
    </label>
  );
}

export function Pagina({ children, ancho = 'max-w-md' }: { children: ReactNode; ancho?: string }) {
  return (
    <>
      {DEMO && <div className="no-imprimir bg-oro px-4 py-2 text-center text-sm font-medium text-fondo">Demostración: datos de ejemplo, nada se guarda ni se envía.</div>}
      <main className={`mx-auto ${ancho} px-4 pb-16 pt-5`}>{children}</main>
    </>
  );
}
export const Carta = ({ children, className = '' }: { children: ReactNode; className?: string }) =>
  <section className={`rounded-2xl border border-borde/70 bg-carta p-5 ${className}`}>{children}</section>;

export const Aviso = ({ children, tono = 'rojo' }: { children: ReactNode; tono?: 'rojo' | 'info' | 'verde' }) => {
  const c = { rojo: 'border-rojo/50 bg-rojo/10', info: 'border-oro/40 bg-oro/[.07]', verde: 'border-verde/50 bg-verde/10' }[tono];
  return <div role="alert" className={`rounded-xl border px-4 py-3 text-base ${c}`}>{children}</div>;
};
export const Cargando = () => (
  <div className="py-16" role="status" aria-label="Cargando"><div className="puntos"><span /><span /><span /></div></div>
);

/** Carga datos y los refresca cada cierto tiempo y al volver a la pestaña. */
export function useDatos<T>(ruta: string | null, cadaMs = 0) {
  const [datos, setDatos] = useState<T | null>(null);
  const [error, setError] = useState<any>(null);
  const viva = useRef(true);
  const recargar = useCallback(async () => {
    if (!ruta) return;
    try { const d = await api<T>(ruta); if (viva.current) { setDatos(d); setError(null); } }
    catch (e) { if (viva.current) setError(e); }
  }, [ruta]);
  useEffect(() => {
    viva.current = true;
    setDatos(null);
    recargar();
    const t = cadaMs ? setInterval(() => { if (!document.hidden) recargar(); }, cadaMs) : undefined;
    const visible = () => { if (!document.hidden) recargar(); };
    document.addEventListener('visibilitychange', visible);
    return () => { viva.current = false; clearInterval(t); document.removeEventListener('visibilitychange', visible); };
  }, [recargar, cadaMs]);
  return { datos, error, recargar };
}

type Hora = { inicio: string; hora: string; barberos: number[]; de?: number[] };
/** Selector de día y hora. barbero = null significa "el primero libre". */
/**
 * Días y horas libres. La duración la decide el negocio: con `servicios` se piden las horas para esos servicios;
 * con `duracion` y `excepto`, las de una cita que se mueve (conserva su duración y no choca consigo misma).
 * `onElegir` recibe también la hora de fin cuando se sabe.
 */
export function SelectorHora({ hoy, dias, horario, barbero, valor, onElegir, servicios, duracion, excepto }: {
  hoy: string; dias: number; horario: Record<string, [string, string] | null>; barbero: number | null;
  valor: string | null; onElegir: (inicio: string | null, fin?: string | null) => void;
  servicios?: number[]; duracion?: number | null; excepto?: string;
}) {
  const fechas = Array.from({ length: dias + 1 }, (_, i) => sumarDias(hoy, i));
  const abiertas = fechas.filter((f) => horario[String(new Date(f + 'T00:00:00Z').getUTCDay())]);
  const [fecha, setFecha] = useState(valor?.slice(0, 10) ?? abiertas[0] ?? hoy);
  const extra = `${servicios?.length ? `&servicios=${servicios.join(',')}` : ''}${duracion ? `&duracion=${duracion}` : ''}${excepto ? `&excepto=${excepto}` : ''}`;
  const { datos } = useDatos<{ horas: Hora[]; duraciones?: Record<string, number> }>(`/disponibilidad?fecha=${fecha}${extra}`, 30000);
  const libres = (h: Hora) => (barbero ? h.barberos.includes(barbero) : h.barberos.length > 0);
  /** Hora de fin si se sabe: con barbero elegido, o si todos los libres a esa hora tardan lo mismo. */
  const finDe = (h: Hora) => {
    const dur = datos?.duraciones;
    if (!dur) return null;
    const ms = (barbero ? [barbero] : h.barberos).map((id) => dur[id]).filter(Boolean);
    return ms.length && ms.every((m) => m === ms[0]) ? sumarMin(h.inicio, ms[0]) : null;
  };
  useEffect(() => {
    // Si la hora elegida dejó de estar libre, se suelta
    if (valor && datos && valor.slice(0, 10) === fecha && !datos.horas.some((h) => h.inicio === valor && libres(h))) onElegir(null);
  }, [datos, barbero]); // eslint-disable-line react-hooks/exhaustive-deps
  const hayLibres = datos?.horas.some(libres);
  return (
    <div>
      <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-2" role="tablist" aria-label="Día">
        {abiertas.map((f) => {
          const d = diaCorto(f), activo = f === fecha;
          return (
            <button key={f} role="tab" aria-selected={activo} onClick={() => { setFecha(f); onElegir(null); }}
              className={`shrink-0 rounded-xl border px-3 py-2 text-center ${activo ? 'border-crema bg-crema text-fondo' : 'border-borde bg-carta'}`}>
              <div className="text-xs uppercase">{f === hoy ? 'hoy' : d.dia}</div>
              <div className="display text-3xl">{d.num}</div>
            </button>
          );
        })}
      </div>
      {!datos ? <Cargando /> : !hayLibres ? (
        <p className="py-6 text-center text-tenue">No quedan horas libres {diaTexto(fecha, hoy)}. Prueba otro día.</p>
      ) : (
        <div className="mt-2 grid grid-cols-3 gap-2">
          {datos.horas.filter((h) => !barbero || !h.de || h.de.includes(barbero)).map((h) => {
            const libre = libres(h), activo = valor === h.inicio, fin = libre ? finDe(h) : null;
            return (
              <button key={h.inicio} disabled={!libre} aria-pressed={activo} onClick={() => onElegir(h.inicio, fin)}
                aria-label={fin ? rangoTexto(h.inicio, fin) : hora12(h.hora)}
                className={`rounded-xl border px-1 py-2.5 ${activo ? 'border-crema bg-crema text-fondo' : libre ? 'border-borde bg-carta' : 'border-transparent bg-carta/40 text-tenue/40 line-through'}`}>
                <span className="display block text-xl">{hora12(h.hora)}</span>
                {fin && <span className={`block text-[.7rem] tracking-wide ${activo ? 'text-fondo/70' : 'text-tenue'}`}>a {hora12(fin.slice(11))}</span>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function Confirmar({ titulo, texto, si, onSi, onNo }: { titulo: string; texto: string; si: string; onSi: () => void; onNo: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="w-full max-w-sm rounded-2xl border border-borde bg-carta p-5">
        <h2 className="titulo text-3xl">{titulo}</h2>
        <p className="mt-2 text-tenue">{texto}</p>
        <div className="mt-5 grid gap-2">
          <button className="btn btn-primario" onClick={onSi}>{si}</button>
          <button className="btn btn-linea" onClick={onNo}>Volver</button>
        </div>
      </div>
    </div>
  );
}
