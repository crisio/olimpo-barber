// Configuración del negocio desde el teléfono del dueño o de un administrador:
// logo y nombre, datos del negocio, precios, horario, equipo y usuarios con correo.
import { ReactNode, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { DEMO, L, api, duracion, hora12, metodosDe, rangoTexto } from './api';
import { quitarFoto, quitarImagen, subirFoto, subirImagen } from './imagen';
import { aMarca, refrescarMarca, urlArchivo } from './marca';
import { Aviso, Cargando, Carta, Confirmar, Interruptor, Logo, useDatos } from './ui';
import { BANCOS, Cuenta, MONEDAS, OTRO, TIPOS, bancoDe } from './bancos';
import { SelloBanco } from './Transferencia';
import { Seguridad } from './Negocio';

type Seccion = 'marca' | 'negocio' | 'precios' | 'cuentas' | 'horario' | 'duracion' | 'equipo' | 'usuarios' | 'libres' | 'reservas' | 'avisos' | 'seguridad';
type Mensaje = { tono: 'verde' | 'rojo'; texto: string } | null;
type Ctx = {
  datos: any; b: any; nueva: boolean; conCuentas: boolean; conDuracion: boolean; yo: any;
  /** Corre una acción, avisa el resultado y recarga la configuración. Devuelve lo que devolvió la acción, o null si falló. */
  correr: <T>(fn: () => Promise<T>, ok?: string | ((r: T) => string)) => Promise<T | null>;
  /** Devuelve true si se guardó. */
  guardarBarberia: (cambios: object, ok?: string) => Promise<true | null>;
  avisar: (m: Mensaje) => void;
  volver: () => void;
};

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
const ORDEN_DIAS = [1, 2, 3, 4, 5, 6, 0]; // la semana empieza el lunes

export default function Configuracion({ yo }: { yo: any }) {
  const { datos, recargar, error } = useDatos<any>('/config');
  const [sec, setSec] = useState<Seccion | null>(null);
  const [msj, setMsj] = useState<Mensaje>(null);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [sec]);
  useEffect(() => {
    if (msj?.tono !== 'verde') return;
    const t = setTimeout(() => setMsj(null), 3500);
    return () => clearTimeout(t);
  }, [msj]);
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  if (!datos) return <Cargando />;

  const b = datos.barberia;
  // Una API publicada antes de esta pantalla no guarda logo con texto, redes, usuarios ni orden
  const nueva = DEMO || (datos.version ?? 1) >= 2;
  const conCuentas = DEMO || (datos.version ?? 1) >= 3; // cuentas para transferencias
  const conDuracion = (datos.version ?? 1) >= 5; // duración por barbero y por servicio
  const correr: Ctx['correr'] = async (fn, ok = 'Guardado.') => {
    try {
      const r = await fn();
      setMsj({ tono: 'verde', texto: typeof ok === 'function' ? ok(r) : ok });
      await recargar();
      return r;
    } catch (e: any) {
      setMsj({ tono: 'rojo', texto: e?.message ?? 'No se pudo guardar.' });
      return null;
    }
  };
  // Se envía la barbería completa con los cambios: funciona igual con la API nueva y con la anterior
  const guardarBarberia = (cambios: object, ok?: string) =>
    correr(async () => { await api('/barberia', { ...b, ...cambios }, 'PUT'); await refrescarMarca(); return true as const; }, ok);
  const ctx: Ctx = { datos, b, nueva, conCuentas, conDuracion, yo, correr, guardarBarberia, avisar: setMsj, volver: () => setSec(null) };

  const abiertos = ORDEN_DIAS.filter((i) => b.horario[i]);
  const v6 = (datos.version ?? 0) >= 6;
  const servicios = datos.servicios.filter((s: any) => s.activo);
  return (
    <div>
      {msj && (
        <div className="fixed inset-x-0 top-3 z-50 mx-auto max-w-md px-4" role="status" onClick={() => setMsj(null)}>
          <div className={`rounded-xl border px-4 py-3 font-semibold shadow-xl ${msj.tono === 'verde' ? 'border-verde bg-[#0f2a20]' : 'border-rojo bg-[#2d1214]'}`}>{msj.texto}</div>
        </div>
      )}
      {!conCuentas && (
        <div className="mb-4"><Aviso tono="info">
          <b>Falta publicar la API nueva.</b>{' '}
          {nueva ? 'Las cuentas para transferencias se activan al publicarla.'
            : 'Mientras tanto se guardan precios, servicios, horario, equipo, nombre, dirección y logo. Los textos del logo, las redes, el orden, los usuarios con correo y las cuentas para transferencias se activan al publicarla.'}
        </Aviso></div>
      )}
      {sec === null && (
        <>
          <h2 className="titulo text-4xl">Configuración</h2>
          <p className="mt-1 text-tenue">Todo lo que ven tus clientes y quién entra a la app.</p>
          <Carta className="mt-4">
            <Interruptor activo={!!b.agenda_abierta} etiqueta={<b>Aceptar citas nuevas</b>}
              detalle={b.agenda_abierta ? 'Los clientes pueden agendar.' : 'Agenda cerrada: nadie puede agendar.'}
              onCambio={(v) => guardarBarberia({ agenda_abierta: v ? 1 : 0 }, v ? 'Agenda abierta.' : 'Agenda cerrada: no se aceptan citas nuevas.')} />
          </Carta>
          <ul className="mt-4 divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-carta">
            <Fila icono="imagen" titulo="Logo y nombre" resumen={b.nombre} onClick={() => setSec('marca')} />
            <Fila icono="tienda" titulo="Datos del negocio" resumen={[b.direccion, b.whatsapp_numero && 'WhatsApp', b.instagram && 'Instagram', b.facebook && 'Facebook', b.tiktok && 'TikTok'].filter(Boolean).join(' · ') || 'Dirección, WhatsApp y redes'} onClick={() => setSec('negocio')} />
            <Fila icono="precio" titulo="Precios y servicios" resumen={servicios.map((s: any) => `${s.nombre} ${L(s.precio_l)}`).join(' · ') || 'Sin servicios visibles'} onClick={() => setSec('precios')} />
            <Fila icono="banco" titulo="Cuentas para transferencias" resumen={!conCuentas ? 'Se activa al publicar la API nueva' : (b.cuentas ?? []).some((c: Cuenta) => c.activa) ? `Disponibles: ${(b.cuentas as Cuenta[]).filter((c) => c.activa).map((c) => bancoDe(c.banco, c.banco_nombre).corto).join(' · ')}` : 'Ninguna disponible todavía'} onClick={() => setSec('cuentas')} deshabilitada={!conCuentas} />
            <Fila icono="reloj" titulo="Horario y reglas de citas" resumen={`${abiertos.length} día${abiertos.length === 1 ? '' : 's'} a la semana · tolerancia de ${b.tolerancia_min} min`} onClick={() => setSec('horario')} />
            <Fila icono="duracion" titulo="Duración de las citas" resumen={resumenDuracion(datos)} onClick={() => setSec('duracion')} />
            <Fila icono="equipo" titulo="Equipo" resumen={`${datos.barberos.filter((x: any) => x.activo).length} activos · barberos y administradores`} onClick={() => setSec('equipo')} />
            <Fila icono="correo" titulo="Usuarios con correo" resumen={nueva ? 'Quién entra al panel con su correo' : 'Se activa al publicar la API nueva'} onClick={() => setSec('usuarios')} deshabilitada={!nueva} />
            {v6 && (<>
              <Fila icono="reloj" titulo="Vacaciones y feriados" resumen="Días que cierra la barbería o que un barbero no viene" onClick={() => setSec('libres')} />
              <Fila icono="precio" titulo="Reservas y pagos" resumen={`${b.confirmar_auto ? 'Se confirman solas' : 'Las confirmas tú'} · ${metodosDe(b).length} métodos de pago${b.cancelar_antes_min ? ` · cancelar ${duracion(b.cancelar_antes_min)} antes` : ''}`} onClick={() => setSec('reservas')} />
              <Fila icono="correo" titulo="Avisos a clientes" resumen={`Recordatorio ${b.recordatorio_min ? `${duracion(b.recordatorio_min)} antes` : 'apagado'} · mensajes`} onClick={() => setSec('avisos')} />
              <Fila icono="equipo" titulo="Seguridad y respaldo" resumen="Historial de cambios · descargar respaldo" onClick={() => setSec('seguridad')} />
            </>)}
          </ul>
          <p className="mt-4 text-center text-sm text-tenue"><Link className="underline" to="/ayuda">Cómo se usa la app</Link></p>
          <p className="mt-4 text-center text-sm text-tenue"><Link className="underline" to="/">Ver la página de inicio como cliente</Link></p>
        </>
      )}
      {sec === 'marca' && <SecMarca ctx={ctx} />}
      {sec === 'negocio' && <SecNegocio ctx={ctx} />}
      {sec === 'precios' && <SecPrecios ctx={ctx} />}
      {sec === 'cuentas' && <SecCuentas ctx={ctx} />}
      {sec === 'horario' && <SecHorario ctx={ctx} />}
      {sec === 'duracion' && <SecDuracion ctx={ctx} />}
      {sec === 'equipo' && <SecEquipo ctx={ctx} />}
      {sec === 'usuarios' && <SecUsuarios ctx={ctx} />}
      {sec === 'libres' && <SecLibres ctx={ctx} />}
      {sec === 'reservas' && <SecReservas ctx={ctx} />}
      {sec === 'avisos' && <SecAvisos ctx={ctx} />}
      {sec === 'seguridad' && <Sub titulo="Seguridad y respaldo" volver={ctx.volver}><Seguridad /></Sub>}
    </div>
  );
}

// ---------- Piezas ----------
const ICONOS: Record<string, ReactNode> = {
  imagen: <><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="9" cy="10" r="2" /><path d="M3 17l5-5 4 4 3-3 6 6" /></>,
  tienda: <><path d="M3 9l1.5-5h15L21 9" /><path d="M4 9h16v11H4z" /><path d="M10 20v-5h4v5" /></>,
  precio: <><path d="M3 12V3h9l9 9-9 9z" /><circle cx="7.5" cy="7.5" r="1.5" /></>,
  reloj: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  equipo: <><circle cx="9" cy="8" r="3" /><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5" /><circle cx="17.5" cy="9" r="2.5" /><path d="M16 14.6c2.8.2 5 2 5 4.9" /></>,
  correo: <><rect x="3" y="5" width="18" height="14" rx="2" /><path d="M3 7l9 6 9-6" /></>,
  duracion: <><path d="M6 3h12M6 21h12" /><path d="M7 3v2a5 5 0 0 0 10 0V3" /><path d="M7 21v-2a5 5 0 0 1 10 0v2" /></>,
  banco: <><path d="M3 10l9-6 9 6" /><path d="M5 10v8M9.5 10v8M14.5 10v8M19 10v8" /><path d="M3 20h18" /></>,
};
const Icono = ({ nombre, className = 'h-6 w-6' }: { nombre: string; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{ICONOS[nombre]}</svg>
);
const Flecha = ({ izquierda = false }: { izquierda?: boolean }) => (
  <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d={izquierda ? 'M15 5l-7 7 7 7' : 'M9 5l7 7-7 7'} /></svg>
);

function Fila({ icono, titulo, resumen, onClick, deshabilitada }: { icono: string; titulo: string; resumen: string; onClick: () => void; deshabilitada?: boolean }) {
  return (
    <li>
      <button className={`flex min-h-[4.5rem] w-full items-center gap-3 px-4 py-3 text-left active:bg-borde/40 ${deshabilitada ? 'opacity-50' : ''}`} onClick={onClick} disabled={deshabilitada}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-oro/20 text-oro"><Icono nombre={icono} /></span>
        <span className="min-w-0 flex-1"><span className="block text-lg font-semibold">{titulo}</span><span className="block truncate text-sm text-tenue">{resumen}</span></span>
        <span className="text-tenue"><Flecha /></span>
      </button>
    </li>
  );
}

/** Subpantalla con botón para volver y, si hay, una barra fija abajo con el botón de guardar. */
function Sub({ titulo, volver, atras = 'Configuración', children, pie }: { titulo: string; volver: () => void; atras?: string; children: ReactNode; pie?: ReactNode }) {
  return (
    <div>
      <button className="-ml-1 flex min-h-11 items-center gap-1 pr-3 text-lg text-tenue" onClick={volver}><Flecha izquierda />{atras}</button>
      <h2 className="titulo mt-1 text-4xl">{titulo}</h2>
      <div className="mt-4 grid gap-4">{children}</div>
      {pie && <div className="sticky bottom-0 z-10 -mx-4 mt-6 border-t border-borde bg-fondo/95 px-4 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur">{pie}</div>}
    </div>
  );
}

function Campo({ etiqueta, ayuda, children }: { etiqueta: ReactNode; ayuda?: ReactNode; children: ReactNode }) {
  // La ayuda va fuera de la etiqueta para que el nombre del campo sea corto al leerlo en voz alta
  return (
    <div className="text-sm text-tenue">
      <label className="block">
        {etiqueta}
        <div className="mt-1 text-base text-crema">{children}</div>
      </label>
      {ayuda && <p className="mt-1 text-xs leading-snug">{ayuda}</p>}
    </div>
  );
}

const Insignia = ({ children, tono = 'tenue' }: { children: ReactNode; tono?: 'tenue' | 'info' | 'rojo' | 'verde' }) => {
  const c = { tenue: 'border-borde text-tenue', info: 'border-oro/50 text-oro', rojo: 'border-rojo/60 text-rojo', verde: 'border-verde/60 text-verde' }[tono];
  return <span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${c}`}>{children}</span>;
};

const soloDigitos = (v: string, max: number) => v.replace(/\D/g, '').slice(0, max);
const igual = (a: object, b: object) => JSON.stringify(a) === JSON.stringify(b);

/** Botón para elegir una imagen de la galería o tomar una foto. */
function ElegirImagen({ texto, onArchivo, ocupado, clase = 'btn btn-secundario' }: { texto: string; onArchivo: (f: File) => void; ocupado: boolean; clase?: string }) {
  return (
    <label className={`${clase} cursor-pointer ${ocupado ? 'pointer-events-none opacity-50' : ''}`}>
      {ocupado ? 'Subiendo…' : texto}
      <input type="file" accept="image/*" className="sr-only" disabled={ocupado}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onArchivo(f); }} />
    </label>
  );
}

// ---------- Logo y nombre ----------
function SecMarca({ ctx }: { ctx: Ctx }) {
  const { b, nueva } = ctx;
  const inicial = {
    nombre: b.nombre ?? '',
    marca_titulo: b.marca_titulo ?? 'OLIMPO',
    marca_subtitulo: b.marca_subtitulo ?? 'BARBER CLUB',
    logo_con_texto: b.logo_con_texto ?? 1,
    ...((ctx.datos.version ?? 0) >= 6 ? { color: b.color ?? '' } : {}),
  };
  const [f, setF] = useState(inicial);
  const [subiendo, setSubiendo] = useState(false);
  const [quitar, setQuitar] = useState(false);
  const vista = aMarca({ ...b, ...f });
  const cambiado = !igual(f, inicial);

  async function subir(archivo: File) {
    setSubiendo(true);
    await ctx.correr(async () => { await subirImagen(archivo); await refrescarMarca(); }, 'Logo actualizado en toda la app.');
    setSubiendo(false);
  }
  return (
    <Sub titulo="Logo y nombre" volver={ctx.volver}
      pie={<button className="btn btn-primario" disabled={!cambiado || f.nombre.trim().length < 2} onClick={() => ctx.guardarBarberia(f, 'Nombre y logo guardados.')}>Guardar</button>}>
      <Carta>
        <div className="text-sm text-tenue">Así se ve</div>
        <div className="mt-3 rounded-xl border border-borde bg-fondo px-4 py-6"><Logo grande marca={vista} /></div>
        <div className="mt-2 rounded-xl border border-borde bg-fondo p-3"><Logo marca={vista} /></div>
      </Carta>
      <Carta>
        <h3 className="titulo text-2xl">Imagen del logo</h3>
        <p className="mt-1 text-sm text-tenue">Elige el logo desde tu galería. Queda mejor en PNG con fondo transparente. El tamaño se ajusta solo.</p>
        <div className="mt-3 grid gap-2">
          <ElegirImagen texto={b.logo_key ? 'Cambiar logo' : 'Subir logo'} ocupado={subiendo} onArchivo={subir} />
          {b.logo_key && <button className="btn btn-linea" onClick={() => setQuitar(true)}>Quitar y usar el emblema original</button>}
        </div>
        {b.logo_key && (
          <div className="mt-3 border-t border-borde pt-3">
            <Interruptor activo={!!f.logo_con_texto} onCambio={(v) => setF({ ...f, logo_con_texto: v ? 1 : 0 })} deshabilitado={!nueva}
              etiqueta="Mostrar el nombre junto al logo" detalle="Apágalo si tu imagen ya trae el nombre escrito." />
          </div>
        )}
      </Carta>
      <Carta>
        <div className="grid gap-4">
          <Campo etiqueta="Nombre del negocio" ayuda="Se usa en los mensajes de WhatsApp, en los correos y en la pestaña del navegador.">
            <input className="campo" maxLength={40} value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Olimpo Barber Club" />
          </Campo>
          <Campo etiqueta="Texto grande del logo" ayuda={nueva ? 'Si lo dejas vacío se usa el nombre del negocio.' : 'Se activa al publicar la API nueva.'}>
            <input className="campo" maxLength={24} value={f.marca_titulo} disabled={!nueva} onChange={(e) => setF({ ...f, marca_titulo: e.target.value })} placeholder={f.nombre} />
          </Campo>
          <Campo etiqueta="Texto pequeño debajo (opcional)">
            <input className="campo" maxLength={32} value={f.marca_subtitulo} disabled={!nueva || !f.marca_titulo.trim()} onChange={(e) => setF({ ...f, marca_subtitulo: e.target.value })} placeholder="BARBER CLUB" />
          </Campo>
        </div>
      </Carta>
      {'color' in f && (
        <Carta>
          <h3 className="titulo text-2xl">Color de acento</h3>
          <p className="mt-1 text-sm text-tenue">El color de los botones dorados, rótulos y precios en toda la app.</p>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {['', '#d4af37', '#b87333', '#a8a9ad', '#8c2f39', '#3f7d5a', '#2f5d8c'].map((c) => (
              <button key={c || 'original'} aria-pressed={(f as any).color === c} aria-label={c || 'Dorado original'} onClick={() => setF({ ...f, color: c } as any)}
                className={`h-10 w-10 rounded-full border-2 ${(f as any).color === c ? 'border-crema' : 'border-transparent'}`} style={{ background: c || '#c9a96a' }} />
            ))}
            <label className="flex items-center gap-2 text-sm text-tenue">Otro<input type="color" className="h-10 w-12 rounded" value={(f as any).color || '#c9a96a'} onChange={(e) => setF({ ...f, color: e.target.value } as any)} /></label>
          </div>
        </Carta>
      )}
      {quitar && <Confirmar titulo="¿Quitar el logo?" texto="Vuelve a mostrarse el emblema original de Olimpo." si="Sí, quitar"
        onNo={() => setQuitar(false)} onSi={async () => { setQuitar(false); await ctx.correr(async () => { await quitarImagen(); await refrescarMarca(); }, 'Logo quitado.'); }} />}
    </Sub>
  );
}

// ---------- Datos del negocio ----------
function SecNegocio({ ctx }: { ctx: Ctx }) {
  const { b, nueva } = ctx;
  const inicial = {
    descripcion: b.descripcion ?? '', direccion: b.direccion ?? '', mapa_url: b.mapa_url ?? '',
    whatsapp_numero: String(b.whatsapp_numero ?? '').replace(/^504/, ''),
    instagram: b.instagram ?? '', facebook: b.facebook ?? '', tiktok: b.tiktok ?? '',
    ...((ctx.datos.version ?? 0) >= 6 ? { telefono: String(b.telefono ?? '').replace(/^504/, '') } : {}),
  };
  const [f, setF] = useState<any>(inicial);
  const telOk = !f.whatsapp_numero || soloDigitos(f.whatsapp_numero, 20).length === 8 || soloDigitos(f.whatsapp_numero, 20).length >= 11;
  const campo = (k: keyof typeof f, props: object = {}) => (
    <input className="campo" value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} {...props} />
  );
  const soloNueva = nueva ? undefined : 'Se activa al publicar la API nueva.';
  return (
    <Sub titulo="Datos del negocio" volver={ctx.volver}
      pie={<button className="btn btn-primario" disabled={igual(f, inicial) || !telOk} onClick={() => ctx.guardarBarberia(f, 'Datos del negocio guardados.')}>Guardar</button>}>
      <Carta>
        <div className="grid gap-4">
          <Campo etiqueta="Bienvenida (opcional)" ayuda={soloNueva ?? 'Una o dos frases que aparecen en la página de inicio.'}>
            <textarea className="campo min-h-24" maxLength={300} value={f.descripcion} disabled={!nueva} onChange={(e) => setF({ ...f, descripcion: e.target.value })} placeholder="Cortes clásicos y modernos en Quimistán." />
          </Campo>
          <Campo etiqueta="Dirección">{campo('direccion', { maxLength: 160, placeholder: 'Barrio, calle, referencia' })}</Campo>
          <Campo etiqueta="Enlace de Google Maps (opcional)" ayuda={soloNueva ?? 'En Google Maps busca tu negocio, toca Compartir y luego Copiar enlace.'}>
            {campo('mapa_url', { inputMode: 'url', placeholder: 'https://maps.app.goo.gl/…', disabled: !nueva })}
          </Campo>
        </div>
      </Carta>
      <Carta>
        <div className="grid gap-4">
          <Campo etiqueta="WhatsApp de la barbería" ayuda="Aquí llegan los mensajes de los clientes cuando confirman su cita.">
            <div className="flex gap-2">
              <span className="campo !w-auto text-tenue">+504</span>
              <input className="campo" inputMode="numeric" maxLength={12} value={f.whatsapp_numero} aria-invalid={!telOk}
                onChange={(e) => setF({ ...f, whatsapp_numero: e.target.value.replace(/[^\d-]/g, '') })} placeholder="9999-9999" />
            </div>
          </Campo>
          {!telOk && <p className="-mt-2 text-sm text-rojo">El número debe tener 8 dígitos.</p>}
          {'telefono' in f && (
            <Campo etiqueta="Teléfono para llamadas (opcional)" ayuda="Aparece en el inicio con un botón Llamar.">
              <div className="flex gap-2">
                <span className="campo !w-auto text-tenue">+504</span>
                <input className="campo" inputMode="numeric" maxLength={9} value={f.telefono} onChange={(e) => setF({ ...f, telefono: e.target.value.replace(/[^\d-]/g, '') })} placeholder="2222-2222" />
              </div>
            </Campo>
          )}
          <Campo etiqueta="Instagram" ayuda={soloNueva}>{campo('instagram', { placeholder: '@olimpobarberclub', autoCapitalize: 'none', disabled: !nueva })}</Campo>
          <Campo etiqueta="Facebook" ayuda={soloNueva ?? 'El nombre de la página o el enlace completo.'}>{campo('facebook', { placeholder: 'olimpobarberclub', autoCapitalize: 'none', disabled: !nueva })}</Campo>
          <Campo etiqueta="TikTok" ayuda={soloNueva}>{campo('tiktok', { placeholder: '@olimpobarberclub', autoCapitalize: 'none', disabled: !nueva })}</Campo>
        </div>
      </Carta>
    </Sub>
  );
}

// ---------- Precios y servicios ----------
function SecPrecios({ ctx }: { ctx: Ctx }) {
  const { datos, b, nueva } = ctx;
  const servicios: any[] = datos.servicios;
  const [agregar, setAgregar] = useState(false);
  const [recargo, setRecargo] = useState(String(b.recargo_l ?? 0));
  const mover = (i: number, d: number) => {
    const ids = servicios.map((s) => s.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    return ctx.correr(() => api('/orden', { tipo: 'servicios', ids }), 'Orden guardado.');
  };
  return (
    <Sub titulo="Precios y servicios" volver={ctx.volver}>
      <p className="text-tenue">Cambia el precio y toca <b className="text-crema">Guardar</b>. Los clientes lo ven al instante; las citas ya agendadas conservan el precio con que se reservaron.</p>
      {servicios.map((s, i) => (
        <TarjetaServicio key={s.id} s={s} ctx={ctx}
          onSubir={nueva && i > 0 ? () => mover(i, -1) : undefined}
          onBajar={nueva && i < servicios.length - 1 ? () => mover(i, 1) : undefined} />
      ))}
      {agregar
        ? <TarjetaServicio s={{ nombre: '', descripcion: '', precio_l: '', activo: 1 }} ctx={ctx} onListo={() => setAgregar(false)} />
        : <button className="btn btn-secundario" onClick={() => setAgregar(true)}>+ Agregar servicio</button>}
      <Carta>
        <h3 className="titulo text-2xl">Recargo por recuperar</h3>
        <p className="mt-1 text-sm text-tenue">Lo paga quien perdió su hora por no llegar y quiere tomar otra.</p>
        <div className="mt-3 flex items-center gap-2">
          <PrecioCampo valor={recargo} onCambio={setRecargo} etiqueta="Recargo en lempiras" />
          <button className="btn btn-linea !w-auto" disabled={recargo === '' || Number(recargo) === b.recargo_l}
            onClick={() => ctx.guardarBarberia({ recargo_l: Number(recargo) }, 'Recargo guardado.')}>Guardar</button>
        </div>
      </Carta>
    </Sub>
  );
}

function PrecioCampo({ valor, onCambio, etiqueta }: { valor: string; onCambio: (v: string) => void; etiqueta: string }) {
  return (
    <div className="flex min-w-0 flex-1 items-center rounded-[.9rem] border border-borde bg-fondo focus-within:border-oro">
      <span className="titulo pl-4 text-2xl text-tenue">L</span>
      <input aria-label={etiqueta} className="titulo w-full min-w-0 bg-transparent px-2 py-2 text-right text-4xl outline-none" inputMode="numeric" enterKeyHint="done"
        value={valor} onChange={(e) => onCambio(soloDigitos(e.target.value, 6))} onFocus={(e) => e.target.select()} placeholder="0" />
    </div>
  );
}

function TarjetaServicio({ s, ctx, onSubir, onBajar, onListo }: { s: any; ctx: Ctx; onSubir?: () => void; onBajar?: () => void; onListo?: () => void }) {
  const inicial = {
    nombre: s.nombre, descripcion: s.descripcion ?? '', precio_l: String(s.precio_l ?? ''), activo: s.activo ? 1 : 0,
    opciones: (s.opciones ?? []).join(', '), barberos: (s.barberos ?? []) as number[], disponible: s.disponible === 0 ? 0 : 1,
    aviso: s.aviso ?? '', mostrar_no_disponible: s.mostrar_no_disponible === 0 ? 0 : 1,
  };
  const [x, setX] = useState(inicial);
  const [borrar, setBorrar] = useState(false);
  const [mas, setMas] = useState(false);
  const [subiendo, setSubiendo] = useState(false);
  const nuevo = !s.id;
  const v6 = (ctx.datos.version ?? 0) >= 6;
  const listaOpciones = x.opciones.split(',').map((o: string) => o.trim()).filter(Boolean);
  const valido = x.nombre.trim().length >= 2 && x.precio_l !== '' && listaOpciones.length !== 1;
  const equipo = ctx.datos.barberos.filter((b: any) => b.activo && b.atiende);
  async function guardar() {
    const r = await ctx.correr(() => api('/servicios', {
      ...s, ...x, precio_l: Number(x.precio_l), activo: !!x.activo, opciones: listaOpciones, disponible: !!x.disponible, mostrar_no_disponible: !!x.mostrar_no_disponible,
    }), nuevo ? `${x.nombre.trim()} agregado.` : `${x.nombre.trim()}: guardado.`);
    if (r && nuevo) onListo?.();
  }
  async function foto(f: File) {
    setSubiendo(true);
    await ctx.correr(() => subirFoto(f, { servicio: s.id }), 'Foto guardada.');
    setSubiendo(false);
  }
  return (
    <section className={`rounded-2xl border bg-carta p-4 ${nuevo ? 'border-oro' : 'border-borde'} ${x.activo ? '' : 'opacity-70'}`}>
      {nuevo && <h3 className="titulo mb-3 text-2xl">Nuevo servicio</h3>}
      <div className="flex items-center gap-2">
        <input aria-label="Nombre del servicio" className="campo titulo min-w-0 flex-[1.3] !text-2xl" maxLength={40} value={x.nombre} placeholder="Nombre"
          onChange={(e) => setX({ ...x, nombre: e.target.value })} />
        <PrecioCampo valor={x.precio_l} onCambio={(v) => setX({ ...x, precio_l: v })} etiqueta={`Precio de ${x.nombre || 'el servicio'} en lempiras`} />
      </div>
      <input aria-label="Descripción" className="campo mt-2 !text-base" maxLength={120} value={x.descripcion} placeholder="Descripción corta (opcional)"
        onChange={(e) => setX({ ...x, descripcion: e.target.value })} />
      {v6 && !x.disponible && <p className="mt-2 text-sm text-oro">No disponible ahora{x.aviso ? `: “${x.aviso}”` : ''}.</p>}
      {v6 && (mas ? (
        <div className="mt-3 grid gap-3 rounded-xl border border-borde p-3">
          {!nuevo && (
            <div className="flex items-center gap-3">
              {s.foto_key ? <img src={urlArchivo(s.foto_key)!} alt="" className="h-16 w-16 rounded-lg object-cover" /> : <span className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-borde text-xs text-tenue">Sin foto</span>}
              <ElegirImagen texto={s.foto_key ? 'Cambiar foto' : 'Agregar foto'} ocupado={subiendo} onArchivo={foto} clase="btn btn-linea !min-h-11 !w-auto" />
              {s.foto_key && <button className="text-sm text-tenue underline" onClick={() => ctx.correr(() => quitarFoto({ servicio: s.id }), 'Foto quitada.')}>Quitar</button>}
            </div>
          )}
          <Campo etiqueta="Opciones (separadas por coma)" ayuda="Para un servicio con variantes al mismo precio y tiempo, como Colocho: “Colocho, Ondulación, Semiondulación”. El cliente elige una.">
            <input className="campo !text-base" maxLength={200} value={x.opciones} onChange={(e) => setX({ ...x, opciones: e.target.value })} placeholder="Sin opciones" />
          </Campo>
          {listaOpciones.length === 1 && <p className="-mt-2 text-sm text-rojo">Pon al menos dos opciones, o ninguna.</p>}
          {equipo.length > 1 && (
            <Campo etiqueta="Quién lo hace" ayuda="Sin marcar ninguno, lo hacen todos.">
              <div className="flex flex-wrap gap-2">
                {equipo.map((b: any) => {
                  const on = x.barberos.includes(b.id);
                  return <button key={b.id} aria-pressed={on} onClick={() => setX({ ...x, barberos: on ? x.barberos.filter((i: number) => i !== b.id) : [...x.barberos, b.id] })}
                    className={`rounded-full border px-3 py-1.5 text-sm ${on ? 'border-oro bg-oro/[.15]' : 'border-borde'}`}>{b.nombre}</button>;
                })}
              </div>
            </Campo>
          )}
          <Interruptor activo={!!x.disponible} onCambio={(v) => setX({ ...x, disponible: v ? 1 : 0 })} etiqueta="Disponible para reservar"
            detalle="Apágalo si se acabó el producto o no hay quien lo haga por unos días." />
          {!x.disponible && (<>
            <Campo etiqueta="Aviso para el cliente"><input className="campo !text-base" maxLength={140} value={x.aviso} onChange={(e) => setX({ ...x, aviso: e.target.value })} placeholder="Sin tinte esta semana. Vuelve pronto." /></Campo>
            <Interruptor activo={!!x.mostrar_no_disponible} onCambio={(v) => setX({ ...x, mostrar_no_disponible: v ? 1 : 0 })} etiqueta="Mostrarlo con el aviso"
              detalle={x.mostrar_no_disponible ? 'Se ve en la carta, tachado, con tu aviso.' : 'Se oculta hasta que lo vuelvas a activar.'} />
          </>)}
        </div>
      ) : <button className="mt-2 text-sm text-oro underline" onClick={() => setMas(true)}>Foto, opciones, quién lo hace y disponibilidad</button>)}
      {!nuevo && (
        <div className="mt-2 flex items-center gap-2">
          <div className="flex-1"><Interruptor activo={!!x.activo} onCambio={(v) => setX({ ...x, activo: v ? 1 : 0 })} etiqueta="Visible" /></div>
          {onSubir && <button className="h-11 w-11 rounded-xl border border-borde text-xl" aria-label={`Subir ${s.nombre}`} onClick={onSubir}>↑</button>}
          {onBajar && <button className="h-11 w-11 rounded-xl border border-borde text-xl" aria-label={`Bajar ${s.nombre}`} onClick={onBajar}>↓</button>}
        </div>
      )}
      {(nuevo || !igual(x, inicial)) && (
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button className="btn btn-linea !min-h-12" onClick={() => (nuevo ? onListo?.() : setX(inicial))}>{nuevo ? 'Cancelar' : 'Deshacer'}</button>
          <button className="btn btn-primario !min-h-12" disabled={!valido} onClick={guardar}>{nuevo ? 'Agregar' : 'Guardar'}</button>
        </div>
      )}
      {!nuevo && ctx.nueva && igual(x, inicial) && (
        <button className="mt-2 text-sm text-tenue underline" onClick={() => setBorrar(true)}>Eliminar servicio</button>
      )}
      {borrar && <Confirmar titulo={`¿Eliminar ${s.nombre}?`} texto="Ya no se podrá elegir al agendar. Las citas anteriores no cambian. Si solo quieres esconderlo un tiempo, apaga «Visible»." si="Sí, eliminar"
        onNo={() => setBorrar(false)} onSi={() => { setBorrar(false); ctx.correr(() => api(`/servicios/${s.id}`, undefined, 'DELETE'), `${s.nombre} eliminado.`); }} />}
    </section>
  );
}

// ---------- Horario y reglas ----------
function SecHorario({ ctx }: { ctx: Ctx }) {
  const { b } = ctx;
  const inicial = {
    horario: b.horario as Record<string, [string, string] | null>, almuerzo: b.almuerzo as [string, string] | null,
    tolerancia_min: String(b.tolerancia_min),
    anticipacion_min: String(b.anticipacion_min ?? 0), dias_anticipacion: String(b.dias_anticipacion),
  };
  const [f, setF] = useState(inicial);
  const ponerDia = (i: number, r: [string, string] | null) => setF({ ...f, horario: { ...f.horario, [i]: r } });
  const malos = ORDEN_DIAS.filter((i) => f.horario[i] && f.horario[i]![0] >= f.horario[i]![1]);
  const almuerzoMalo = !!f.almuerzo && f.almuerzo[0] >= f.almuerzo[1];
  const primero = ORDEN_DIAS.map((i) => f.horario[i]).find(Boolean) ?? null;
  const numero = (k: 'tolerancia_min' | 'anticipacion_min' | 'dias_anticipacion', etiqueta: string, sufijo: string, ayuda?: string) => (
    <Campo etiqueta={etiqueta} ayuda={ayuda}>
      <div className="flex items-center gap-2">
        <input className="campo" inputMode="numeric" value={f[k]} onChange={(e) => setF({ ...f, [k]: soloDigitos(e.target.value, 4) })} />
        <span className="shrink-0 text-tenue">{sufijo}</span>
      </div>
    </Campo>
  );
  const valido = !malos.length && !almuerzoMalo && Object.values(f).every((v) => v !== '');
  return (
    <Sub titulo="Horario y reglas" volver={ctx.volver}
      pie={<button className="btn btn-primario" disabled={igual(f, inicial) || !valido}
        onClick={() => ctx.guardarBarberia({ ...f, tolerancia_min: Number(f.tolerancia_min), anticipacion_min: Number(f.anticipacion_min), dias_anticipacion: Number(f.dias_anticipacion) }, 'Horario guardado.')}>Guardar</button>}>
      <Carta>
        <h3 className="titulo text-2xl">Días y horas</h3>
        <div className="mt-2 divide-y divide-borde">
          {ORDEN_DIAS.map((i) => {
            const r = f.horario[i];
            return (
              <div key={i} className="py-2">
                <Interruptor activo={!!r} etiqueta={DIAS[i]} detalle={r ? `${hora12(r[0])} a ${hora12(r[1])}` : 'Cerrado'}
                  onCambio={(v) => ponerDia(i, v ? primero ?? ['10:00', '21:00'] : null)} />
                {r && (
                  <div className="mt-2 grid grid-cols-2 gap-2 pb-1">
                    <label className="text-sm text-tenue">Abre<input aria-label={`${DIAS[i]} abre`} type="time" className="campo mt-1 !px-2" value={r[0]} onChange={(e) => ponerDia(i, [e.target.value, r[1]])} /></label>
                    <label className="text-sm text-tenue">Cierra<input aria-label={`${DIAS[i]} cierra`} type="time" className="campo mt-1 !px-2" value={r[1]} onChange={(e) => ponerDia(i, [r[0], e.target.value])} /></label>
                  </div>
                )}
                {malos.includes(i) && <p className="text-sm text-rojo">La hora de cierre debe ser después de la de apertura.</p>}
              </div>
            );
          })}
        </div>
        {primero && (
          <button className="btn btn-linea mt-2 !min-h-12" onClick={() => setF({ ...f, horario: Object.fromEntries(Object.entries(f.horario).map(([k, v]) => [k, v ? [...primero] as [string, string] : null])) })}>
            Usar {hora12(primero[0])} a {hora12(primero[1])} en todos los días abiertos
          </button>
        )}
      </Carta>
      <Carta>
        <Interruptor activo={!!f.almuerzo} etiqueta="Hora de almuerzo" detalle="En ese rato no se puede agendar."
          onCambio={(v) => setF({ ...f, almuerzo: v ? ['12:00', '13:00'] : null })} />
        {f.almuerzo && (
          <div className="mt-2 grid grid-cols-2 gap-2">
            <label className="text-sm text-tenue">Desde<input aria-label="Almuerzo desde" type="time" className="campo mt-1 !px-2" value={f.almuerzo[0]} onChange={(e) => setF({ ...f, almuerzo: [e.target.value, f.almuerzo![1]] })} /></label>
            <label className="text-sm text-tenue">Hasta<input aria-label="Almuerzo hasta" type="time" className="campo mt-1 !px-2" value={f.almuerzo[1]} onChange={(e) => setF({ ...f, almuerzo: [f.almuerzo![0], e.target.value] })} /></label>
          </div>
        )}
        {almuerzoMalo && <p className="mt-1 text-sm text-rojo">El almuerzo debe terminar después de empezar.</p>}
      </Carta>
      <Carta>
        <h3 className="titulo text-2xl">Reglas de las citas</h3>
        <div className="mt-3 grid grid-cols-2 gap-3">
          {numero('tolerancia_min', 'Tolerancia de espera', 'min', 'Después, el barbero puede marcar «No llegó».')}
          {numero('anticipacion_min', 'Reservar al menos', 'min antes')}
          {numero('dias_anticipacion', 'Agendar hasta con', 'días')}
        </div>
        <p className="mt-3 text-sm text-tenue">Cuánto dura cada cita se cambia en <b className="text-crema">Configuración → Duración de las citas</b>.</p>
      </Carta>
    </Sub>
  );
}

// ---------- Duración de las citas ----------
const MINUTOS = [10, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75, 90, 120];
const RAPIDOS = [15, 30, 45, 60, 90];
const valido = (v: number | null, max: number) => v !== null && Number.isInteger(v) && v >= 5 && v <= max;

function resumenDuracion(datos: any) {
  const b = datos.barberia;
  const propios = datos.barberos.filter((x: any) => x.activo && x.atiende !== 0 && x.duracion_cita_min).length;
  return [
    `Citas de ${duracion(b.duracion_cita_min)}`,
    b.intervalo_min ? `horarios cada ${duracion(b.intervalo_min)}` : '',
    propios ? `${propios} barbero${propios === 1 ? '' : 's'} con la suya` : '',
    b.duracion_por_servicio ? 'según el servicio' : '',
  ].filter(Boolean).join(' · ');
}

/** Rejilla de horarios de un día: cada `paso` minutos, si la cita de `dur` minutos cabe antes del almuerzo o del cierre. */
function rejilla(rango: [string, string], almuerzo: [string, string] | null, dur: number, paso: number) {
  const m = (t: string) => { const [h, mi] = t.split(':').map(Number); return h * 60 + mi; };
  const t = (n: number) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  const [abre, cierra] = [m(rango[0]), m(rango[1])];
  const tramos = almuerzo && m(almuerzo[0]) < cierra && m(almuerzo[1]) > abre
    ? [[abre, m(almuerzo[0])], [m(almuerzo[1]), cierra]].filter(([a, z]) => a < z) : [[abre, cierra]];
  const r: [string, string][] = [];
  if (dur < 5 || paso < 5) return r;
  for (const [a, z] of tramos) for (let i = a; i + dur <= z && r.length < 200; i += paso) r.push([t(i), t(i + dur)]);
  return r;
}

/** Lista de minutos con opción «Otra». Con `heredado`, la primera opción deja la duración de arriba. */
function ElegirMinutos({ valor, onCambio, heredado, etiqueta, max = 240 }: {
  valor: number | null; onCambio: (v: number | null) => void; heredado?: string; etiqueta: string; max?: number;
}) {
  const [otra, setOtra] = useState(valor !== null && !MINUTOS.includes(valor));
  return (
    <div className="flex items-center gap-2">
      <select aria-label={etiqueta} className="campo min-w-0 flex-1 !py-2" value={otra ? 'otra' : valor ?? ''}
        onChange={(e) => {
          const v = e.target.value;
          if (v === 'otra') { setOtra(true); return; }
          setOtra(false); onCambio(v ? Number(v) : null);
        }}>
        {heredado && <option value="">{heredado}</option>}
        {MINUTOS.map((n) => <option key={n} value={n}>{duracion(n)}</option>)}
        <option value="otra">Otra…</option>
      </select>
      {otra && (<>
        <input aria-label={`${etiqueta} en minutos`} className="campo !w-20 text-center" inputMode="numeric" placeholder="min"
          value={valor ?? ''} onChange={(e) => { const t = soloDigitos(e.target.value, 3); onCambio(t ? Number(t) : null); }} />
        <span className="shrink-0 text-sm text-tenue">min</span>
      </>)}
      {otra && valor !== null && !valido(valor, max) && <span className="sr-only">De 5 a {max} minutos</span>}
    </div>
  );
}

/** Botones rápidos de minutos más «Otra». */
function Chips({ valor, opciones, onCambio, etiqueta, primera }: {
  valor: number | null; opciones: number[]; onCambio: (v: number | null) => void; etiqueta: string; primera?: string;
}) {
  const [otra, setOtra] = useState(valor !== null && !opciones.includes(valor));
  const chip = (activo: boolean) => `pestana border px-3.5 py-2.5 ${activo ? 'border-crema bg-crema text-fondo' : 'border-borde'}`;
  return (
    <div>
      <div className="flex flex-wrap gap-2" role="group" aria-label={etiqueta}>
        {primera && <button type="button" aria-pressed={!otra && valor === null} className={chip(!otra && valor === null)} onClick={() => { setOtra(false); onCambio(null); }}>{primera}</button>}
        {opciones.map((n) => (
          <button key={n} type="button" aria-pressed={!otra && valor === n} className={chip(!otra && valor === n)} onClick={() => { setOtra(false); onCambio(n); }}>{duracion(n)}</button>
        ))}
        <button type="button" aria-pressed={otra} className={chip(otra)} onClick={() => setOtra(true)}>Otra</button>
      </div>
      {otra && (
        <div className="mt-3 flex items-center gap-2">
          <input aria-label={`${etiqueta} en minutos`} className="campo !w-28 text-center" inputMode="numeric" autoFocus
            value={valor ?? ''} onChange={(e) => { const t = soloDigitos(e.target.value, 3); onCambio(t ? Number(t) : null); }} placeholder="min" />
          <span className="text-tenue">minutos</span>
        </div>
      )}
    </div>
  );
}

function SecDuracion({ ctx }: { ctx: Ctx }) {
  const { datos, b, conDuracion } = ctx;
  const equipo: any[] = datos.barberos.filter((x: any) => x.activo && x.atiende !== 0);
  const servicios: any[] = datos.servicios.filter((x: any) => x.activo);
  const inicial = {
    general: b.duracion_cita_min as number | null,
    intervalo: (b.intervalo_min ?? null) as number | null,
    porServicio: !!b.duracion_por_servicio,
    barberos: Object.fromEntries(equipo.map((x) => [x.id, (x.duracion_cita_min ?? null) as number | null])),
    servicios: Object.fromEntries(servicios.map((x) => [x.id, (x.duracion_min ?? null) as number | null])),
  };
  const [f, setF] = useState(inicial);
  const general = f.general ?? 0;
  const malos = [
    !valido(f.general, 240) && 'La duración general debe ser de 5 a 240 minutos.',
    f.intervalo !== null && !valido(f.intervalo, 240) && 'Los horarios deben ir cada 5 a 240 minutos.',
    ...equipo.map((x) => f.barberos[x.id] !== null && !valido(f.barberos[x.id], 240) && `Revisa la duración de ${x.nombre} (5 a 240 minutos).`),
    ...(f.porServicio ? servicios.map((x) => f.servicios[x.id] !== null && !valido(f.servicios[x.id], 480) && `Revisa la duración de ${x.nombre} (5 a 480 minutos).`) : []),
  ].filter(Boolean) as string[];

  // Vista previa: el primer día abierto, con la duración general
  const dia = ORDEN_DIAS.find((i) => b.horario[i]);
  const muestra = dia !== undefined && valido(f.general, 240) && (f.intervalo === null || valido(f.intervalo, 240))
    ? rejilla(b.horario[dia], b.almuerzo, general, f.intervalo ?? general) : [];
  const conPropia = equipo.filter((x) => f.barberos[x.id] && valido(f.barberos[x.id], 240));

  function guardar() {
    if (!conDuracion) return ctx.guardarBarberia({ duracion_cita_min: f.general }, 'Duración guardada. Los horarios ya se actualizaron.');
    return ctx.correr(() => api('/duracion', {
      duracion_cita_min: f.general, intervalo_min: f.intervalo, duracion_por_servicio: f.porServicio,
      barberos: equipo.map((x) => ({ id: x.id, duracion_cita_min: f.barberos[x.id] })),
      servicios: servicios.map((x) => ({ id: x.id, duracion_min: f.servicios[x.id] })),
    }, 'PUT'), 'Duración guardada. Los horarios ya se actualizaron.');
  }

  return (
    <Sub titulo="Duración de citas" volver={ctx.volver}
      pie={<>
        {malos[0] && <p className="mb-2 text-sm text-rojo">{malos[0]}</p>}
        <button className="btn btn-primario" disabled={igual(f, inicial) || malos.length > 0} onClick={guardar}>Guardar</button>
      </>}>
      <Aviso tono="info">Los cambios se aplican a las citas nuevas. <b>Las citas ya agendadas conservan su hora y su duración.</b></Aviso>

      <Carta>
        <div className="etiqueta">Para todos</div>
        <h3 className="display mt-1 text-3xl">Cada cita dura</h3>
        <div className="mt-3"><Chips etiqueta="Duración general" valor={f.general} opciones={RAPIDOS} onCambio={(v) => setF({ ...f, general: v })} /></div>
        <p className="mt-3 text-sm text-tenue">Se usa para todos los barberos, salvo los que tengan su propia duración.</p>
      </Carta>

      <Carta className={conDuracion ? '' : 'opacity-60'}>
        <div className="etiqueta">Horarios disponibles</div>
        <h3 className="display mt-1 text-3xl">Ofrecer horarios cada</h3>
        <div className="mt-3">
          {conDuracion
            ? <Chips etiqueta="Ofrecer horarios cada" valor={f.intervalo} opciones={[15, 30, 60]} primera="Lo que dura la cita" onCambio={(v) => setF({ ...f, intervalo: v })} />
            : <p className="text-sm text-tenue">Lo que dura la cita. Para cambiarlo falta publicar la API nueva.</p>}
        </div>
        <p className="mt-3 text-sm text-tenue">
          {f.intervalo === null ? 'Una cita empieza cuando termina la anterior.' : `Un cliente puede empezar cada ${duracion(f.intervalo)}; si su cita es más larga, el siguiente horario libre se corre solo.`}
        </p>
        {dia !== undefined && muestra.length > 0 && (
          <div className="mt-4 rounded-xl border border-borde/70 p-3">
            <div className="text-xs uppercase tracking-[.2em] text-tenue">Así se verán los {DIAS[dia].toLowerCase()}{conPropia.length ? ' (duración general)' : ''}</div>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {muestra.slice(0, 8).map(([a, z]) => <span key={a} className="whitespace-nowrap rounded-lg bg-fondo px-2 py-1.5 text-center text-[.8rem]">{rangoTexto(`2000-01-01T${a}`, `2000-01-01T${z}`)}</span>)}
            </div>
            {muestra.length > 8 && <div className="mt-1.5 text-center text-xs text-tenue">y {muestra.length - 8} más</div>}
            <div className="mt-2 text-xs text-tenue">{muestra.length} horario{muestra.length === 1 ? '' : 's'} por barbero ese día.</div>
          </div>
        )}
      </Carta>

      <Carta className={conDuracion ? '' : 'opacity-60'}>
        <div className="etiqueta">Por barbero</div>
        <h3 className="display mt-1 text-3xl">Duración de cada barbero</h3>
        <p className="mt-1 text-sm text-tenue">Si alguien trabaja a otro ritmo, ponle su propia duración. Sus horarios se arman con ella.</p>
        {!conDuracion ? <p className="mt-3 text-sm text-tenue">Se activa al publicar la API nueva.</p> : (
          <div className="mt-3 divide-y divide-borde">
            {equipo.map((x) => (
              <div key={x.id} className="py-3">
                <div className="mb-1.5 flex items-baseline justify-between gap-2">
                  <span className="display text-xl">{x.nombre}</span>
                  {f.barberos[x.id] && valido(f.barberos[x.id], 240) && dia !== undefined && (
                    <span className="truncate text-xs text-tenue">{rejilla(b.horario[dia], b.almuerzo, f.barberos[x.id]!, f.intervalo ?? f.barberos[x.id]!).slice(0, 3).map(([a]) => hora12(a)).join(', ')}…</span>
                  )}
                </div>
                <ElegirMinutos etiqueta={`Duración de ${x.nombre}`} valor={f.barberos[x.id]} heredado={`Igual que la general (${general ? duracion(general) : '—'})`}
                  onCambio={(v) => setF({ ...f, barberos: { ...f.barberos, [x.id]: v } })} />
              </div>
            ))}
            {!equipo.length && <p className="py-2 text-sm text-tenue">No hay barberos que atiendan.</p>}
          </div>
        )}
      </Carta>

      <Carta className={conDuracion ? '' : 'opacity-60'}>
        <div className="etiqueta">Por servicio</div>
        <Interruptor activo={f.porServicio} deshabilitado={!conDuracion} etiqueta={<span className="display text-3xl">Según el servicio</span>}
          detalle={f.porServicio ? 'La cita dura la suma de los servicios que elija el cliente.' : 'Apagado: todas las citas duran lo mismo, elija lo que elija.'}
          onCambio={(v) => setF({ ...f, porServicio: v })} />
        {conDuracion && f.porServicio && (
          <div className="mt-2 divide-y divide-borde">
            {servicios.map((x) => (
              <div key={x.id} className="py-3">
                <div className="display mb-1.5 text-xl">{x.nombre}</div>
                <ElegirMinutos etiqueta={`Duración de ${x.nombre}`} valor={f.servicios[x.id]} max={480} heredado="La del barbero"
                  onCambio={(v) => setF({ ...f, servicios: { ...f.servicios, [x.id]: v } })} />
              </div>
            ))}
            <p className="pt-3 text-sm text-tenue">
              Ejemplo: {servicios.slice(0, 2).map((x) => `${x.nombre} (${duracion(f.servicios[x.id] || general || 60)})`).join(' + ')}
              {servicios.length > 1 ? ` = ${duracion(servicios.slice(0, 2).reduce((t, x) => t + (f.servicios[x.id] || general || 60), 0))}` : ''}.
            </p>
          </div>
        )}
      </Carta>
    </Sub>
  );
}

// ---------- Equipo ----------
function Avatar({ x, tam = 'h-12 w-12' }: { x: any; tam?: string }) {
  const url = urlArchivo(x.foto_key);
  return url
    ? <img src={url} alt="" className={`${tam} shrink-0 rounded-full object-cover`} />
    : <span className={`${tam} titulo flex shrink-0 items-center justify-center rounded-full bg-borde text-2xl`} aria-hidden="true">{(x.nombre || '?').charAt(0).toUpperCase()}</span>;
}

function SecEquipo({ ctx }: { ctx: Ctx }) {
  const { datos, nueva, yo } = ctx;
  const [editando, setEditando] = useState<any>(null);
  const lista: any[] = datos.barberos;
  if (editando) {
    // Si se acaba de crear o se recargó, se toma la versión al día
    const actual = editando.id ? lista.find((x) => x.id === editando.id) ?? editando : editando;
    return <EditarPersona key={actual.id ?? 'nuevo'} x={actual} ctx={ctx} esYo={!!yo.barbero_id && actual.id === yo.barbero_id}
      onVolver={() => setEditando(null)} onCreado={(id) => setEditando({ id })} />;
  }
  const mover = (i: number, d: number) => {
    const ids = lista.map((x) => x.id);
    [ids[i], ids[i + d]] = [ids[i + d], ids[i]];
    ctx.correr(() => api('/orden', { tipo: 'barberos', ids }), 'Orden guardado.');
  };
  return (
    <Sub titulo="Equipo" volver={ctx.volver}>
      <p className="text-tenue"><b className="text-crema">Barbero:</b> entra con su PIN y ve su agenda. <b className="text-crema">Administrador:</b> además entra a este panel y puede cambiar todo.</p>
      <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-carta">
        {lista.map((x, i) => (
          <li key={x.id} className="flex items-center">
            <button className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left active:bg-borde/40" onClick={() => setEditando(x)}>
              <Avatar x={x} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-semibold">{x.nombre}{x.apodo ? <span className="font-normal text-tenue"> “{x.apodo}”</span> : null}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {yo.barbero_id === x.id && <Insignia tono="verde">Tú</Insignia>}
                  {x.es_admin ? <Insignia tono="info">Administrador</Insignia> : null}
                  {x.atiende === 0 ? <Insignia>No atiende clientes</Insignia> : <Insignia>Barbero</Insignia>}
                  {!x.activo && <Insignia tono="rojo">Inactivo</Insignia>}
                  {!x.con_pin && <Insignia tono="rojo">Sin PIN</Insignia>}
                  {x.debe_cambiar_pin ? <Insignia>PIN temporal</Insignia> : null}
                </span>
              </span>
              <span className="text-tenue"><Flecha /></span>
            </button>
            {nueva && lista.length > 1 && (
              <span className="flex flex-col gap-1 pr-2">
                <button className="h-9 w-9 rounded-lg border border-borde disabled:opacity-20" disabled={i === 0} aria-label={`Subir a ${x.nombre}`} onClick={() => mover(i, -1)}>↑</button>
                <button className="h-9 w-9 rounded-lg border border-borde disabled:opacity-20" disabled={i === lista.length - 1} aria-label={`Bajar a ${x.nombre}`} onClick={() => mover(i, 1)}>↓</button>
              </span>
            )}
          </li>
        ))}
      </ul>
      <button className="btn btn-secundario" onClick={() => setEditando({ nombre: '', apodo: '', activo: 1, atiende: 1, es_admin: 0 })}>+ Agregar persona</button>
      <p className="text-sm text-tenue">El orden de la lista es el orden en que los clientes ven a los barberos al agendar.</p>
    </Sub>
  );
}

function EditarPersona({ x, ctx, esYo, onVolver, onCreado }: { x: any; ctx: Ctx; esYo: boolean; onVolver: () => void; onCreado: (id: number) => void }) {
  const nuevo = !x.id;
  const v6 = (ctx.datos.version ?? 0) >= 6;
  const general = ctx.b.horario;
  const inicial = {
    nombre: x.nombre ?? '', apodo: x.apodo ?? '', telefono: String(x.telefono ?? '').replace(/^504/, ''),
    atiende: x.atiende !== 0, es_admin: !!x.es_admin, activo: x.activo !== 0,
    ...(v6 ? {
      descripcion: x.descripcion ?? '', especialidades: x.especialidades ?? '', comision_pct: String(x.comision_pct ?? 0),
      permisos: { crear_citas: true, cobrar: true, ver_ganancias: true, ver_clientes: false, ...(x.permisos ?? {}) },
      propio: !!x.horario, horario: (x.horario ?? general) as Record<string, [string, string] | null>,
    } : {}),
  };
  const [f, setF] = useState<any>(inicial);
  const [pin, setPin] = useState('');
  const [temporal, setTemporal] = useState(!esYo);
  const [subiendo, setSubiendo] = useState(false);
  const [borrar, setBorrar] = useState(false);
  const telOk = !f.telefono || soloDigitos(f.telefono, 20).length === 8;
  const pinOk = !pin || pin.length === 6;
  const necesitaPin = f.es_admin && !x.con_pin && !pin;
  const cambiado = !igual(f, inicial) || !!pin;
  const valido = f.nombre.trim().length >= 2 && telOk && pinOk && !necesitaPin;

  async function guardar() {
    const r = await ctx.correr(
      () => api<any>('/barberos', {
        ...x, ...f, telefono: f.telefono || null, pin: pin || undefined, pin_temporal: temporal,
        ...(v6 ? { comision_pct: Number(f.comision_pct) || 0, horario: f.propio ? f.horario : null } : {}),
      }),
      nuevo ? `${f.nombre.trim()} agregado.${pin ? '' : ' Ponle un PIN para que pueda entrar.'}` : 'Guardado.');
    if (!r) return;
    setPin('');
    // Recién creado: se queda abierto para subir su foto (la API anterior no devuelve el id: vuelve a la lista)
    if (nuevo && r.id) onCreado(r.id); else onVolver();
  }
  async function foto(archivo: File) {
    setSubiendo(true);
    await ctx.correr(() => subirImagen(archivo, x.id), 'Foto actualizada.');
    setSubiendo(false);
  }
  return (
    <Sub titulo={nuevo ? 'Nueva persona' : x.nombre} volver={onVolver} atras="Equipo"
      pie={<button className="btn btn-primario" disabled={!cambiado || !valido} onClick={guardar}>{nuevo ? 'Agregar' : 'Guardar'}</button>}>
      {!nuevo && (
        <Carta>
          <div className="flex items-center gap-4">
            <Avatar x={x} tam="h-20 w-20" />
            <div className="grid flex-1 gap-2">
              <ElegirImagen texto={x.foto_key ? 'Cambiar foto' : 'Subir foto'} ocupado={subiendo} onArchivo={foto} clase="btn btn-linea !min-h-12 !text-lg" />
              {x.foto_key && ctx.nueva && <button className="text-sm text-tenue underline" onClick={() => ctx.correr(() => quitarImagen(x.id), 'Foto quitada.')}>Quitar foto</button>}
            </div>
          </div>
        </Carta>
      )}
      <Carta>
        <div className="grid gap-4">
          <Campo etiqueta="Nombre"><input className="campo" maxLength={40} autoComplete="off" value={f.nombre} onChange={(e) => setF({ ...f, nombre: e.target.value })} placeholder="Nombre y apellido" /></Campo>
          <Campo etiqueta="Apodo (opcional)" ayuda="Cómo lo conocen los clientes.">
            <input className="campo" maxLength={40} autoComplete="off" value={f.apodo} onChange={(e) => setF({ ...f, apodo: e.target.value })} />
          </Campo>
          <Campo etiqueta="WhatsApp para avisos de citas (opcional)">
            <div className="flex gap-2">
              <span className="campo !w-auto text-tenue">+504</span>
              <input className="campo" inputMode="numeric" maxLength={9} value={f.telefono} aria-invalid={!telOk} onChange={(e) => setF({ ...f, telefono: e.target.value.replace(/[^\d-]/g, '') })} placeholder="9999-9999" />
            </div>
          </Campo>
          {!telOk && <p className="-mt-2 text-sm text-rojo">El número debe tener 8 dígitos.</p>}
        </div>
      </Carta>
      {v6 && f.atiende && (
        <Carta>
          <h3 className="titulo text-2xl">Perfil público</h3>
          <div className="mt-3 grid gap-4">
            <Campo etiqueta="Especialidades" ayuda="Separadas por coma. Se ven en su perfil.">
              <input className="campo" maxLength={160} value={f.especialidades} onChange={(e) => setF({ ...f, especialidades: e.target.value })} placeholder="Fade, diseños, barba clásica" />
            </Campo>
            <Campo etiqueta="Descripción">
              <textarea className="campo min-h-20" maxLength={400} value={f.descripcion} onChange={(e) => setF({ ...f, descripcion: e.target.value })} placeholder="10 años de experiencia en cortes modernos." />
            </Campo>
          </div>
        </Carta>
      )}
      {v6 && f.atiende && (
        <Carta>
          <h3 className="titulo text-2xl">Horario</h3>
          <div className="mt-2"><Interruptor activo={f.propio} onCambio={(v) => setF({ ...f, propio: v })} etiqueta="Horario propio" detalle={f.propio ? 'Atiende en su propio horario.' : 'Usa el horario general de la barbería.'} /></div>
          {f.propio && (
            <ul className="mt-3 grid gap-2">
              {ORDEN_DIAS.map((d) => {
                const r = f.horario[String(d)];
                const poner = (v: [string, string] | null) => setF({ ...f, horario: { ...f.horario, [String(d)]: v } });
                return (
                  <li key={d} className="flex items-center gap-2">
                    <label className="flex w-28 shrink-0 items-center gap-2 text-sm"><input type="checkbox" checked={!!r} onChange={(e) => poner(e.target.checked ? (general[String(d)] ?? ['09:00', '18:00']) : null)} />{DIAS[d]}</label>
                    {r ? (<>
                      <input type="time" className="campo !min-h-10 !px-2 !text-sm" aria-label={`${DIAS[d]} abre`} value={r[0]} onChange={(e) => poner([e.target.value, r[1]])} />
                      <input type="time" className="campo !min-h-10 !px-2 !text-sm" aria-label={`${DIAS[d]} cierra`} value={r[1]} onChange={(e) => poner([r[0], e.target.value])} />
                    </>) : <span className="text-sm text-tenue">Descansa</span>}
                  </li>
                );
              })}
            </ul>
          )}
          <p className="mt-3 text-sm text-tenue">Vacaciones y días libres: Configuración → Vacaciones y feriados.</p>
        </Carta>
      )}
      {v6 && !nuevo && (
        <Carta>
          <h3 className="titulo text-2xl">Comisión y permisos</h3>
          {f.atiende && (
            <div className="mt-3 flex items-center gap-3">
              <span className="flex-1 text-sm text-tenue">Comisión sobre sus ventas</span>
              <input className="campo !w-24 text-right" inputMode="numeric" maxLength={3} aria-label="Porcentaje de comisión" value={f.comision_pct} onChange={(e) => setF({ ...f, comision_pct: soloDigitos(e.target.value, 3) })} />
              <span>%</span>
            </div>
          )}
          {f.es_admin ? <p className="mt-3 text-sm text-tenue">Un administrador puede hacer todo.</p> : (
            <div className="mt-3 grid gap-1">
              <Interruptor activo={!!f.permisos.crear_citas} onCambio={(v) => setF({ ...f, permisos: { ...f.permisos, crear_citas: v } })} etiqueta="Agendar y cambiar citas" detalle="Agregar clientes sin cita y reprogramar las suyas." />
              <Interruptor activo={!!f.permisos.cobrar} onCambio={(v) => setF({ ...f, permisos: { ...f.permisos, cobrar: v } })} etiqueta="Cobrar" detalle="Registrar pagos y anticipos de sus citas." />
              <Interruptor activo={!!f.permisos.ver_ganancias} onCambio={(v) => setF({ ...f, permisos: { ...f.permisos, ver_ganancias: v } })} etiqueta="Ver sus ganancias" detalle="La pestaña Mis números." />
              <Interruptor activo={!!f.permisos.ver_clientes} onCambio={(v) => setF({ ...f, permisos: { ...f.permisos, ver_clientes: v } })} etiqueta="Ver la ficha de los clientes" detalle="Historial y pagos de cada cliente." />
            </div>
          )}
        </Carta>
      )}
      <Carta>
        <h3 className="titulo text-2xl">PIN de entrada</h3>
        <p className="mt-1 text-sm text-tenue">{x.con_pin ? 'Ya tiene PIN. Escribe uno nuevo solo si quieres cambiarlo.' : 'Sin PIN no puede entrar a la app.'}</p>
        <input aria-label="PIN nuevo de 6 números" className="campo titulo mt-3 text-center !text-3xl tracking-[.4em]" inputMode="numeric" autoComplete="off" maxLength={6}
          value={pin} onChange={(e) => setPin(soloDigitos(e.target.value, 6))} placeholder="••••••" />
        {!pinOk && <p className="mt-1 text-sm text-rojo">El PIN debe tener 6 números.</p>}
        {!esYo && pin && (
          <div className="mt-3"><Interruptor activo={temporal} onCambio={setTemporal} etiqueta="PIN temporal" detalle="Al entrar tendrá que crear su propio PIN." /></div>
        )}
      </Carta>
      <Carta>
        <div className="grid gap-2">
          <Interruptor activo={f.atiende} onCambio={(v) => setF({ ...f, atiende: v })} etiqueta="Atiende clientes" detalle="Aparece para agendar citas." />
          <Interruptor activo={f.es_admin} onCambio={(v) => setF({ ...f, es_admin: v })} deshabilitado={esYo} etiqueta="Administrador"
            detalle={esYo ? 'No puedes quitarte tu propio acceso.' : 'Entra a este panel con su PIN: precios, logo, equipo y todo lo demás.'} />
          {!nuevo && <Interruptor activo={f.activo} onCambio={(v) => setF({ ...f, activo: v })} deshabilitado={esYo} etiqueta="Activo" detalle="Si lo apagas, ya no aparece ni puede entrar." />}
        </div>
        {necesitaPin && <p className="mt-2 text-sm text-rojo">Un administrador necesita PIN. Escríbele uno arriba.</p>}
      </Carta>
      {!nuevo && !esYo && ctx.nueva && <button className="btn btn-linea !text-rojo" onClick={() => setBorrar(true)}>Eliminar a {x.nombre}</button>}
      {borrar && <Confirmar titulo={`¿Eliminar a ${x.nombre}?`} texto="Solo se puede si nunca tuvo citas. Si ya tuvo, apaga «Activo» para que ya no aparezca ni pueda entrar." si="Sí, eliminar"
        onNo={() => setBorrar(false)} onSi={async () => { setBorrar(false); if (await ctx.correr(() => api(`/barberos/${x.id}`, undefined, 'DELETE'), `${x.nombre} eliminado.`)) onVolver(); }} />}
    </Sub>
  );
}

// ---------- Usuarios con correo ----------
function SecUsuarios({ ctx }: { ctx: Ctx }) {
  const { datos, recargar } = useDatos<any>('/usuarios');
  const [nombre, setNombre] = useState('');
  const [email, setEmail] = useState('');
  const [quitar, setQuitar] = useState<any>(null);
  const valido = /^\S+@\S+\.\S+$/.test(email.trim());
  async function agregar(e: React.FormEvent) {
    e.preventDefault();
    const correo = email.trim().toLowerCase();
    const r = await ctx.correr(() => api<any>('/usuarios', { nombre, email: correo }),
      (r) => (r?.invitado ? `Listo. Le enviamos un correo a ${correo} con el enlace.` : `Listo. ${correo} ya puede entrar con su correo.`));
    if (r) { setNombre(''); setEmail(''); recargar(); }
  }
  return (
    <Sub titulo="Usuarios con correo" volver={ctx.volver}>
      <p className="text-tenue">Pueden entrar al panel desde <b className="text-crema">Soy el dueño</b>: escriben su correo, les llega un código de 6 números y después pueden activar Face ID o huella. Tienen los mismos permisos que el dueño.</p>
      {!datos ? <Cargando /> : (
        <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-carta">
          {datos.usuarios.map((u: any) => (
            <li key={u.email} className="flex items-center gap-3 px-4 py-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-borde"><Icono nombre="correo" className="h-5 w-5" /></span>
              <span className="min-w-0 flex-1">
                {u.nombre && <span className="block truncate font-semibold">{u.nombre}</span>}
                <span className={`block truncate ${u.nombre ? 'text-sm text-tenue' : 'font-semibold'}`}>{u.email}</span>
                <span className="mt-1 flex flex-wrap gap-1">
                  {u.yo && <Insignia tono="verde">Tú</Insignia>}
                  {u.principal && <Insignia tono="info">Principal</Insignia>}
                  {u.passkeys > 0 && <Insignia>Face ID activo</Insignia>}
                </span>
              </span>
              {u.id && !u.principal && !u.yo && <button className="shrink-0 rounded-xl border border-borde px-3 py-2 text-sm font-semibold text-rojo" onClick={() => setQuitar(u)}>Quitar</button>}
            </li>
          ))}
        </ul>
      )}
      <Carta>
        <form className="grid gap-3" onSubmit={agregar}>
          <h3 className="titulo text-2xl">Dar acceso a alguien</h3>
          <Campo etiqueta="Nombre (opcional)"><input className="campo" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Ej. Socio, contador" /></Campo>
          <Campo etiqueta="Correo"><input className="campo" type="email" inputMode="email" autoCapitalize="none" autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="correo@ejemplo.com" /></Campo>
          <button className="btn btn-primario" disabled={!valido}>Dar acceso</button>
        </form>
      </Carta>
      <p className="text-sm text-tenue">Para el personal que entra con PIN, ve a <b>Equipo</b>.</p>
      {quitar && <Confirmar titulo="¿Quitar acceso?" texto={`${quitar.email} ya no podrá entrar al panel y se cerrarán sus sesiones.`} si="Sí, quitar"
        onNo={() => setQuitar(null)} onSi={async () => { const u = quitar; setQuitar(null); if (await ctx.correr(() => api(`/usuarios/${u.id}`, undefined, 'DELETE'), 'Acceso quitado.')) recargar(); }} />}
    </Sub>
  );
}

// ---------- Cuentas para transferencias ----------
function Opciones<T extends string>({ valor, opciones, onCambio, etiqueta }: { valor: T; opciones: [T, string][]; onCambio: (v: T) => void; etiqueta: string }) {
  return (
    <div role="radiogroup" aria-label={etiqueta} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${opciones.length}, minmax(0, 1fr))` }}>
      {opciones.map(([v, t]) => (
        <button key={v} type="button" role="radio" aria-checked={valor === v} onClick={() => onCambio(v)}
          className={`min-h-12 rounded-xl border px-2 text-base font-semibold ${valor === v ? 'border-oro bg-oro/20' : 'border-borde'}`}>{t}</button>
      ))}
    </div>
  );
}

const idNuevo = () => Math.random().toString(36).slice(2, 10).padEnd(6, '0');

function SecCuentas({ ctx }: { ctx: Ctx }) {
  const cuentas: Cuenta[] = Array.isArray(ctx.b.cuentas) ? ctx.b.cuentas : [];
  const [editando, setEditando] = useState<{ c: Cuenta; nueva: boolean } | null>(null);
  const guardarLista = (lista: Cuenta[], ok: string) => ctx.guardarBarberia({ cuentas: lista }, ok);
  if (editando) {
    const { c, nueva } = editando;
    return (
      <EditarCuenta c={c} nueva={nueva} titular={ctx.b.nombre} onVolver={() => setEditando(null)}
        onGuardar={async (x) => {
          const lista = nueva ? [...cuentas, x] : cuentas.map((y) => (y.id === x.id ? x : y));
          const texto = x.activa ? `${bancoDe(x.banco, x.banco_nombre).corto}: disponible. Ya la ven tus clientes.` : `${bancoDe(x.banco, x.banco_nombre).corto}: guardada como no disponible.`;
          if (await guardarLista(lista, texto)) setEditando(null);
        }}
        onBorrar={nueva ? undefined : async () => {
          if (await guardarLista(cuentas.filter((y) => y.id !== c.id), 'Datos de la cuenta borrados.')) setEditando(null);
        }} />
    );
  }
  const vacia = (banco: string): Cuenta => ({ id: idNuevo(), banco, banco_nombre: '', tipo: BANCOS.find((b) => b.clave === banco)?.billetera ? 'billetera' : 'ahorro', moneda: 'HNL', numero: '', titular: ctx.b.nombre, nota: '', activa: true });
  const disponibles = cuentas.filter((c) => c.activa);
  const guardadasNo = cuentas.filter((c) => !c.activa);
  // Bancos del catálogo que todavía no tienen ninguna cuenta guardada
  const sinDatos = BANCOS.filter((b) => !cuentas.some((c) => c.banco === b.clave));
  // Ordena entre las disponibles, que son las que ven los clientes
  const mover = (id: string, d: number) => {
    const vecina = disponibles[disponibles.findIndex((x) => x.id === id) + d];
    if (!vecina) return;
    const l = [...cuentas];
    const i = l.findIndex((x) => x.id === id), j = l.findIndex((x) => x.id === vecina.id);
    [l[i], l[j]] = [l[j], l[i]];
    guardarLista(l, 'Orden guardado.');
  };
  const fila = (c: Cuenta, opciones: { orden?: { arriba: boolean; abajo: boolean } } = {}) => {
    const banco = bancoDe(c.banco, c.banco_nombre);
    return (
      <li key={c.id} className="flex items-center">
        <button className="flex min-w-0 flex-1 items-center gap-3 px-4 py-3 text-left active:bg-borde/40" onClick={() => setEditando({ c, nueva: false })}>
          <SelloBanco banco={banco} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-lg font-semibold">{banco.nombre}</span>
            {c.numero ? <span className="block truncate tabular-nums">{c.numero}</span> : <span className="block text-sm text-tenue">Sin número todavía</span>}
            <span className="mt-1 flex flex-wrap gap-1">
              {c.activa ? <Insignia tono="verde">Disponible</Insignia> : <Insignia tono="rojo">No disponible</Insignia>}
              {c.numero && <><Insignia>{TIPOS[c.tipo]}</Insignia><Insignia>{MONEDAS[c.moneda]}</Insignia></>}
            </span>
          </span>
          <span className="text-tenue"><Flecha /></span>
        </button>
        {opciones.orden && (
          <span className="flex flex-col gap-1 pr-2">
            <button className="h-9 w-9 rounded-lg border border-borde disabled:opacity-20" disabled={!opciones.orden.arriba} aria-label={`Subir cuenta de ${banco.nombre}`} onClick={() => mover(c.id, -1)}>↑</button>
            <button className="h-9 w-9 rounded-lg border border-borde disabled:opacity-20" disabled={!opciones.orden.abajo} aria-label={`Bajar cuenta de ${banco.nombre}`} onClick={() => mover(c.id, 1)}>↓</button>
          </span>
        )}
      </li>
    );
  };
  const lista = (titulo: string, ayuda: string, filas: ReactNode[]) => filas.length > 0 && (
    <div>
      <h3 className="titulo text-2xl">{titulo}</h3>
      <p className="mb-2 text-sm text-tenue">{ayuda}</p>
      <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-carta">{filas}</ul>
    </div>
  );
  return (
    <Sub titulo="Cuentas para transferencias" volver={ctx.volver}>
      <p className="text-tenue">Toca cualquier banco para poner tu número de cuenta y marcarlo como <b className="text-crema">Disponible</b> o <b className="text-crema">No disponible</b>. Tus clientes solo ven los disponibles, con botones para copiar el número y abrir la app de su banco.</p>
      {lista('Disponibles', disponibles.length > 1 ? 'Tus clientes las ven en este orden.' : 'Tus clientes ven esta cuenta.',
        disponibles.map((c, i) => fila(c, disponibles.length > 1 ? { orden: { arriba: i > 0, abajo: i < disponibles.length - 1 } } : {})))}
      {lista('No disponibles', 'Guardadas, pero los clientes no las ven.', guardadasNo.map((c) => fila(c)))}
      {lista('Otros bancos', 'Todavía sin cuenta. Toca uno para agregarla cuando la abras.', sinDatos.map((b) => (
        <li key={b.clave}>
          <button className="flex w-full items-center gap-3 px-4 py-3 text-left active:bg-borde/40" onClick={() => setEditando({ c: vacia(b.clave), nueva: true })}>
            <SelloBanco banco={b} />
            <span className="min-w-0 flex-1"><span className="block truncate text-lg font-semibold">{b.nombre}</span><span className="mt-1 flex"><Insignia>No disponible</Insignia></span></span>
            <span className="text-tenue"><Flecha /></span>
          </button>
        </li>
      )))}
      <button className="btn btn-secundario" disabled={cuentas.length >= 40} onClick={() => setEditando({ c: vacia(OTRO), nueva: true })}>+ Otro banco o segunda cuenta</button>
      {disponibles.length > 0 && <p className="text-center text-sm text-tenue"><Link className="underline" to="/">Ver cómo las ven tus clientes</Link></p>}
    </Sub>
  );
}

function EditarCuenta({ c, nueva, titular, onVolver, onGuardar, onBorrar }: {
  c: Cuenta; nueva: boolean; titular: string; onVolver: () => void; onGuardar: (c: Cuenta) => Promise<void>; onBorrar?: () => Promise<void>;
}) {
  const [f, setF] = useState<Cuenta>(c);
  const [borrar, setBorrar] = useState(false);
  const banco = bancoDe(f.banco, f.banco_nombre);
  const digitos = (f.numero.match(/\d/g) ?? []).length;
  const faltaNumero = f.activa && digitos < 4;
  const valido = !faltaNumero && (f.banco !== OTRO || f.banco_nombre.trim().length >= 2);
  const elegirBanco = (clave: string) => {
    const b = BANCOS.find((x) => x.clave === clave);
    // Una billetera móvil (Tigo Money y similares) es su propio tipo de cuenta
    setF({ ...f, banco: clave, tipo: b?.billetera ? 'billetera' : f.tipo === 'billetera' ? 'ahorro' : f.tipo });
  };
  return (
    <Sub titulo={banco.clave === OTRO && !f.banco_nombre ? 'Nueva cuenta' : banco.nombre} volver={onVolver} atras="Cuentas"
      pie={<button className="btn btn-primario" disabled={!valido || (!nueva && igual(f, c))} onClick={() => onGuardar({ ...f, numero: f.numero.trim(), banco_nombre: f.banco === OTRO ? f.banco_nombre.trim() : '' })}>Guardar</button>}>
      <Carta>
        <Interruptor activo={f.activa} onCambio={(v) => setF({ ...f, activa: v })} etiqueta={<b>Disponible</b>}
          detalle={f.activa ? 'Tus clientes la ven y pueden transferir aquí.' : 'No disponible: queda guardada y los clientes no la ven.'} />
      </Carta>
      <Carta>
        <div className="grid gap-4">
          <Campo etiqueta="Banco o billetera">
            <div className="flex items-center gap-2">
              <SelloBanco banco={banco} />
              <select className="campo" value={f.banco} onChange={(e) => elegirBanco(e.target.value)}>
                <optgroup label="Bancos">{BANCOS.filter((b) => !b.billetera).map((b) => <option key={b.clave} value={b.clave}>{b.nombre}</option>)}</optgroup>
                {BANCOS.some((b) => b.billetera) && <optgroup label="Billeteras móviles">{BANCOS.filter((b) => b.billetera).map((b) => <option key={b.clave} value={b.clave}>{b.nombre}</option>)}</optgroup>}
                <option value={OTRO}>Otro banco…</option>
              </select>
            </div>
          </Campo>
          {f.banco === OTRO && (
            <Campo etiqueta="Nombre del banco"><input className="campo" maxLength={40} value={f.banco_nombre} onChange={(e) => setF({ ...f, banco_nombre: e.target.value })} placeholder="Ej. Cooperativa Elga" /></Campo>
          )}
          <Campo etiqueta={f.tipo === 'billetera' ? 'Número de la billetera (celular)' : 'Número de cuenta'}>
            <input className="campo titulo !text-3xl tracking-wider" inputMode="numeric" autoComplete="off" maxLength={40} value={f.numero}
              onChange={(e) => setF({ ...f, numero: e.target.value.replace(/[^\d -]/g, '') })} placeholder={f.activa ? '0000000000' : 'Puedes dejarlo vacío'} />
          </Campo>
          {faltaNumero && <p className="-mt-2 text-sm text-rojo">{f.numero ? 'Escribe el número completo.' : 'Para que esté disponible escribe el número, o apaga «Disponible».'}</p>}
          <div className="text-sm text-tenue">Tipo de cuenta
            <div className="mt-1"><Opciones etiqueta="Tipo de cuenta" valor={f.tipo} onCambio={(v) => setF({ ...f, tipo: v })}
              opciones={[['ahorro', 'Ahorro'], ['cheques', 'Cheques'], ['billetera', 'Billetera']]} /></div>
          </div>
          <div className="text-sm text-tenue">Moneda
            <div className="mt-1"><Opciones etiqueta="Moneda" valor={f.moneda} onCambio={(v) => setF({ ...f, moneda: v })} opciones={[['HNL', 'Lempiras'], ['USD', 'Dólares']]} /></div>
          </div>
        </div>
      </Carta>
      <Carta>
        <div className="grid gap-4">
          <Campo etiqueta="A nombre de" ayuda="El cliente lo ve para confirmar antes de enviar.">
            <input className="campo" maxLength={60} value={f.titular} onChange={(e) => setF({ ...f, titular: e.target.value })} placeholder={titular} />
          </Campo>
          <Campo etiqueta="Nota para el cliente (opcional)">
            <input className="campo" maxLength={140} value={f.nota} onChange={(e) => setF({ ...f, nota: e.target.value })} placeholder="Ej. Pon tu nombre en la descripción" />
          </Campo>
        </div>
      </Carta>
      {onBorrar && <button className="btn btn-linea !text-rojo" onClick={() => setBorrar(true)}>Borrar los datos de esta cuenta</button>}
      {borrar && <Confirmar titulo="¿Borrar esta cuenta?" texto={`${banco.nombre}${f.numero ? ` · ${f.numero}` : ''}. Si solo quieres que los clientes no la vean, apaga «Disponible».`} si="Sí, borrar"
        onNo={() => setBorrar(false)} onSi={() => { setBorrar(false); onBorrar?.(); }} />}
    </Sub>
  );
}

// ---------- Vacaciones, descansos y feriados ----------
function SecLibres({ ctx }: { ctx: Ctx }) {
  const { datos, recargar } = useDatos<any>('/dias-libres');
  const hoy = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
  const [f, setF] = useState({ barbero_id: '' as number | '', desde: hoy, hasta: hoy, motivo: '' });
  const equipo = ctx.datos.barberos.filter((x: any) => x.activo && x.atiende);
  async function agregar() {
    const r = await ctx.correr(() => api('/dias-libres', { ...f, barbero_id: f.barbero_id || null }),
      (r: any) => r.citas_afectadas ? `Guardado. Ojo: hay ${r.citas_afectadas} ${r.citas_afectadas === 1 ? 'cita agendada' : 'citas agendadas'} en esos días; muévelas o cancélalas en la Agenda.` : 'Guardado.');
    if (r) { setF({ ...f, motivo: '' }); recargar(); }
  }
  return (
    <Sub titulo="Vacaciones y feriados" volver={ctx.volver}>
      <p className="text-tenue">Si cierra toda la barbería (feriado), nadie puede agendar esos días. Si es un barbero (vacaciones, descanso), solo él deja de aparecer.</p>
      <Carta>
        <div className="grid gap-3">
          <Campo etiqueta="¿Quién?">
            <select className="campo" value={f.barbero_id} onChange={(e) => setF({ ...f, barbero_id: Number(e.target.value) || '' })}>
              <option value="">Toda la barbería (cerrado)</option>
              {equipo.map((x: any) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
            </select>
          </Campo>
          <div className="grid grid-cols-2 gap-2">
            <Campo etiqueta="Desde"><input type="date" className="campo" value={f.desde} min={hoy} onChange={(e) => setF({ ...f, desde: e.target.value, hasta: f.hasta < e.target.value ? e.target.value : f.hasta })} /></Campo>
            <Campo etiqueta="Hasta"><input type="date" className="campo" value={f.hasta} min={f.desde} onChange={(e) => setF({ ...f, hasta: e.target.value })} /></Campo>
          </div>
          <Campo etiqueta="Motivo (opcional, lo ven los clientes)"><input className="campo" maxLength={60} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} placeholder="Navidad · Vacaciones" /></Campo>
          <button className="btn btn-primario" disabled={!f.desde || !f.hasta} onClick={agregar}>Agregar</button>
        </div>
      </Carta>
      {!datos ? <Cargando /> : !datos.dias_libres.length ? <p className="text-tenue">No hay días libres próximos.</p> : (
        <ul className="divide-y divide-borde overflow-hidden rounded-2xl border border-borde bg-carta">
          {datos.dias_libres.map((x: any) => (
            <li key={x.id} className="flex items-center justify-between gap-3 px-4 py-3">
              <span><b>{x.barbero ?? 'Toda la barbería'}</b><span className="block text-sm text-tenue">{x.desde === x.hasta ? x.desde : `${x.desde} → ${x.hasta}`}{x.motivo ? ` · ${x.motivo}` : ''}</span></span>
              <button className="text-sm text-rojo underline" onClick={async () => { await ctx.correr(() => api(`/dias-libres/${x.id}`, undefined, 'DELETE'), 'Quitado.'); recargar(); }}>Quitar</button>
            </li>
          ))}
        </ul>
      )}
    </Sub>
  );
}

// ---------- Reservas y pagos ----------
const METODOS_TODOS: [string, string][] = [['efectivo', 'Efectivo'], ['tarjeta', 'Tarjeta'], ['transferencia', 'Transferencia']];
function SecReservas({ ctx }: { ctx: Ctx }) {
  const { b } = ctx;
  const inicial = {
    confirmar_auto: b.confirmar_auto ? 1 : 0, politica_cancelacion: b.politica_cancelacion ?? '', cancelar_antes_min: Number(b.cancelar_antes_min) || 0,
    metodos_pago: metodosDe(b),
  };
  const [f, setF] = useState(inicial);
  return (
    <Sub titulo="Reservas y pagos" volver={ctx.volver}
      pie={<button className="btn btn-primario" disabled={igual(f, inicial) || !f.metodos_pago.length} onClick={() => ctx.guardarBarberia(f, 'Reglas de reserva guardadas.')}>Guardar</button>}>
      <Carta>
        <Interruptor activo={!!f.confirmar_auto} onCambio={(v) => setF({ ...f, confirmar_auto: v ? 1 : 0 })} etiqueta="Confirmar las citas solas"
          detalle={f.confirmar_auto ? 'Cada reserva queda Confirmada al instante.' : 'Las reservas llegan como Pendiente y las confirmas tú desde la Agenda; al confirmar, al cliente le llega el aviso.'} />
      </Carta>
      <Carta>
        <h3 className="titulo text-2xl">Cancelar o cambiar</h3>
        <Campo etiqueta="Hasta cuánto antes puede el cliente cancelar o cambiar su cita">
          <select className="campo" value={f.cancelar_antes_min} onChange={(e) => setF({ ...f, cancelar_antes_min: Number(e.target.value) })}>
            {[[0, 'Hasta la hora de la cita'], [60, '1 hora antes'], [120, '2 horas antes'], [240, '4 horas antes'], [720, '12 horas antes'], [1440, '1 día antes'], [2880, '2 días antes']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </Campo>
        <div className="mt-3"><Campo etiqueta="Política (la ve el cliente al reservar y en su cita)">
          <textarea className="campo min-h-24" maxLength={600} value={f.politica_cancelacion} onChange={(e) => setF({ ...f, politica_cancelacion: e.target.value })}
            placeholder="Puedes cancelar o cambiar tu cita hasta 2 horas antes. Si no llegas, pierdes tu hora." />
        </Campo></div>
      </Carta>
      <Carta>
        <h3 className="titulo text-2xl">Métodos de pago</h3>
        <p className="mt-1 text-sm text-tenue">Los que el cliente puede elegir al reservar y con los que se cobra en la caja.</p>
        <div className="mt-3 grid gap-1">
          {METODOS_TODOS.map(([k, t]) => (
            <Interruptor key={k} activo={f.metodos_pago.includes(k)} etiqueta={t}
              onCambio={(v) => setF({ ...f, metodos_pago: v ? METODOS_TODOS.map(([m]) => m).filter((m) => m === k || f.metodos_pago.includes(m)) : f.metodos_pago.filter((m) => m !== k) })} />
          ))}
        </div>
        {!f.metodos_pago.length && <p className="mt-2 text-sm text-rojo">Deja al menos uno.</p>}
      </Carta>
    </Sub>
  );
}

// ---------- Avisos a clientes ----------
const MENSAJES_BASE: Record<string, [string, string]> = {
  reservada: ['Al reservar', 'Reservaste en {negocio}: {cuando} con {barbero}. Tu código es {codigo}.'],
  confirmada: ['Al confirmar', '{nombre}, tu cita en {negocio} quedó confirmada: {cuando} con {barbero}.'],
  recordatorio: ['Recordatorio', '{nombre}, tu cita en {negocio} es {cuando} con {barbero}. Llega puntual: después de {tolerancia} min se pierde la hora.'],
  cambio: ['Si cambia la cita', '{nombre}, tu cita en {negocio} cambió: ahora es {cuando} con {barbero}.'],
  cancelada: ['Si se cancela', '{nombre}, tu cita en {negocio} de {cuando} se canceló. Puedes reservar otra cuando quieras.'],
};
function SecAvisos({ ctx }: { ctx: Ctx }) {
  const { b } = ctx;
  const inicial = {
    recordatorio_min: Number(b.recordatorio_min ?? 60),
    mensajes: Object.fromEntries(Object.keys(MENSAJES_BASE).map((k) => [k, b.mensajes?.[k] ?? ''])) as Record<string, string>,
  };
  const [f, setF] = useState(inicial);
  return (
    <Sub titulo="Avisos a clientes" volver={ctx.volver}
      pie={<button className="btn btn-primario" disabled={igual(f, inicial)} onClick={() => ctx.guardarBarberia(f, 'Avisos guardados.')}>Guardar</button>}>
      <p className="text-tenue">Los avisos llegan a los clientes que activaron las notificaciones en su cuenta, y por WhatsApp cuando está conectado.</p>
      <Carta>
        <Campo etiqueta="Recordatorio antes de la cita">
          <select className="campo" value={f.recordatorio_min} onChange={(e) => setF({ ...f, recordatorio_min: Number(e.target.value) })}>
            {[[0, 'No enviar'], [30, '30 minutos antes'], [60, '1 hora antes'], [120, '2 horas antes'], [180, '3 horas antes'], [720, '12 horas antes'], [1440, '1 día antes']].map(([v, t]) => <option key={v} value={v}>{t}</option>)}
          </select>
        </Campo>
      </Carta>
      <Carta>
        <h3 className="titulo text-2xl">Mensajes</h3>
        <p className="mt-1 text-sm text-tenue">Déjalos vacíos para usar el texto de siempre. Puedes usar {'{nombre}'}, {'{negocio}'}, {'{cuando}'}, {'{barbero}'}, {'{codigo}'} y {'{tolerancia}'}.</p>
        <div className="mt-3 grid gap-4">
          {Object.entries(MENSAJES_BASE).map(([k, [titulo, base]]) => (
            <Campo key={k} etiqueta={titulo}>
              <textarea className="campo min-h-20 !text-base" maxLength={400} value={f.mensajes[k]} placeholder={base}
                onChange={(e) => setF({ ...f, mensajes: { ...f.mensajes, [k]: e.target.value } })} />
            </Campo>
          ))}
        </div>
      </Carta>
    </Sub>
  );
}
