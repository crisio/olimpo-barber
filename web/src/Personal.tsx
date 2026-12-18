// Piezas del panel del personal: cobrar una cita, reprogramarla o pasarla a otro barbero,
// el calendario por semana o mes, la etiqueta de estado y los números del barbero.
import { useState } from 'react';
import { L, METODOS, api, diaCorto, diaTexto, hora12, rangoTexto, serviciosTexto, estadoCita, sumarDias } from './api';
import { Aviso, Cargando, SelectorHora, useDatos } from './ui';
import { fechaCorta } from './catalogo';

/** Etiqueta del estado: Pendiente, Confirmada, Cliente llegó, En atención, Completada, Cancelada, No asistió. */
export function Estado({ c, className = '' }: { c: any; className?: string }) {
  const e = estadoCita(c);
  const color = { oro: 'border-oro/60 text-oro', verde: 'border-verde/70 text-verde', rojo: 'border-rojo/60 text-rojo', crema: 'border-crema/60 text-crema', tenue: 'border-borde text-tenue' }[e.tono];
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[.65rem] uppercase tracking-[.16em] ${color} ${className}`}>{e.texto}</span>;
}

function Dialogo({ titulo, children, onCerrar }: { titulo: string; children: React.ReactNode; onCerrar: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={titulo}
      onClick={(e) => { if (e.target === e.currentTarget) onCerrar(); }}>
      <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-borde bg-carta p-5">
        <h2 className="titulo text-3xl">{titulo}</h2>
        {children}
      </div>
    </div>
  );
}

/** Registrar lo que pagó el cliente (o un anticipo, o una devolución si es el dueño). */
export function Cobrar({ cita, metodos, dueno, onCerrar }: { cita: any; metodos: string[]; dueno: boolean; onCerrar: (ok: boolean) => void }) {
  const falta = Math.max(0, cita.total_l - (cita.pagado_l ?? 0));
  const [tipo, setTipo] = useState<'pago' | 'anticipo' | 'devolucion'>(cita.estado === 'agendada' && !cita.llego_en ? 'anticipo' : 'pago');
  const [metodo, setMetodo] = useState<string>(cita.metodo_pago && metodos.includes(cita.metodo_pago) ? cita.metodo_pago : metodos[0] ?? 'efectivo');
  const [monto, setMonto] = useState(String(falta || ''));
  const [nota, setNota] = useState('');
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setOcupado(true); setFallo('');
    try { await api('/pagos', { cita_id: cita.id, tipo, metodo, monto_l: Number(monto), nota: nota || undefined }); onCerrar(true); }
    catch (x: any) { setFallo(x.message); } finally { setOcupado(false); }
  }
  const tipos: [typeof tipo, string][] = [['pago', 'Pago'], ['anticipo', 'Anticipo'], ...(dueno ? [['devolucion', 'Devolución'] as [typeof tipo, string]] : [])];
  return (
    <Dialogo titulo={`Cobrar a ${cita.nombre.split(' ')[0]}`} onCerrar={() => onCerrar(false)}>
      <dl className="mt-3 grid grid-cols-2 gap-y-1 text-sm">
        <dt className="text-tenue">Total</dt><dd className="text-right font-semibold">{L(cita.total_l)}</dd>
        <dt className="text-tenue">Ya pagó</dt><dd className="text-right">{L(cita.pagado_l ?? 0)}</dd>
        <dt className="text-tenue">Falta</dt><dd className="display text-right text-2xl text-oro">{L(falta)}</dd>
      </dl>
      <form onSubmit={guardar}>
        <div className="mt-4 grid grid-cols-3 gap-1 rounded-full border border-borde p-1">
          {tipos.map(([v, t]) => <button type="button" key={v} aria-pressed={tipo === v} className={`pestana py-2 ${tipo === v ? 'bg-crema text-fondo' : 'text-tenue'}`} onClick={() => setTipo(v)}>{t}</button>)}
        </div>
        <div className="mt-3 grid grid-cols-3 gap-2">
          {metodos.map((m) => (
            <button type="button" key={m} aria-pressed={metodo === m} onClick={() => setMetodo(m)}
              className={`rounded-xl border px-2 py-3 text-sm ${metodo === m ? 'border-oro bg-oro/[.12]' : 'border-borde text-tenue'}`}>{METODOS[m] ?? m}</button>
          ))}
        </div>
        <label className="mt-3 block text-sm text-tenue" htmlFor="co-monto">Monto (L)</label>
        <input id="co-monto" className="campo display mt-1 !text-3xl" inputMode="numeric" value={monto} onChange={(e) => setMonto(e.target.value.replace(/\D/g, ''))} />
        <input className="campo mt-2" placeholder="Nota (opcional): número de transacción, etc." aria-label="Nota" maxLength={140} value={nota} onChange={(e) => setNota(e.target.value)} />
        {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}
        <button className="btn btn-primario mt-4" disabled={ocupado || !Number(monto)}>Registrar {tipo === 'devolucion' ? 'devolución' : tipo}</button>
        <button type="button" className="btn btn-linea mt-2" onClick={() => onCerrar(false)}>Ahora no</button>
      </form>
    </Dialogo>
  );
}

/** Reprogramar, pasar a otro barbero o escribir observaciones. */
export function EditarCita({ cita, barberos, horario, dias, dueno, hoy, onCerrar }: {
  cita: any; barberos: any[]; horario: any; dias: number; dueno: boolean; hoy: string; onCerrar: (ok: boolean) => void;
}) {
  const [barbero, setBarbero] = useState<number>(cita.barbero_id);
  const [inicio, setInicio] = useState<string | null>(null);
  const [notas, setNotas] = useState(cita.notas ?? '');
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const puedeMover = cita.estado === 'agendada' && !cita.llego_en;
  const nuevoInicio = inicio ?? (barbero !== cita.barbero_id ? cita.inicio : null);
  async function guardar() {
    setOcupado(true); setFallo('');
    try {
      await api(`/citas/${cita.id}`, { ...(nuevoInicio ? { inicio: nuevoInicio, barbero_id: barbero } : {}), notas }, 'PUT');
      onCerrar(true);
    } catch (x: any) { setFallo(x.message); } finally { setOcupado(false); }
  }
  return (
    <Dialogo titulo="Cambiar cita" onCerrar={() => onCerrar(false)}>
      <p className="mt-1 text-tenue">{cita.nombre} · {serviciosTexto(cita.servicios)}</p>
      <p className="text-tenue first-letter:uppercase">{diaTexto(cita.inicio.slice(0, 10), hoy)} · {rangoTexto(cita.inicio, cita.fin)}</p>
      {puedeMover && (<>
        {dueno && barberos.length > 1 && (<>
          <div className="mt-4 text-sm text-tenue">Barbero</div>
          <div className="mt-1 flex flex-wrap gap-2">
            {barberos.map((x) => (
              <button key={x.id} aria-pressed={barbero === x.id} onClick={() => { setBarbero(x.id); setInicio(null); }}
                className={`rounded-full border px-3 py-1.5 text-sm ${barbero === x.id ? 'border-oro bg-oro/[.12]' : 'border-borde'}`}>{x.nombre}</button>
            ))}
          </div>
        </>)}
        <div className="mt-4 text-sm text-tenue">Nueva fecha y hora {barbero !== cita.barbero_id && !inicio ? '(o deja la misma hora)' : ''}</div>
        <div className="mt-2">
          <SelectorHora hoy={hoy} dias={dias} horario={horario} barbero={barbero} valor={inicio} onElegir={(i) => setInicio(i)}
            duracion={cita.duracion_min || undefined} excepto={cita.codigo} />
        </div>
      </>)}
      <label className="mt-4 block text-sm text-tenue" htmlFor="ed-notas">Observaciones</label>
      <textarea id="ed-notas" className="campo mt-1 min-h-20" maxLength={300} value={notas} onChange={(e) => setNotas(e.target.value)} />
      {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}
      <button className="btn btn-primario mt-4" disabled={ocupado} onClick={guardar}>
        {nuevoInicio ? `Mover a ${diaTexto(nuevoInicio.slice(0, 10), hoy)} ${hora12(nuevoInicio.slice(11))}` : 'Guardar'}
      </button>
      <button className="btn btn-linea mt-2" onClick={() => onCerrar(false)}>Cerrar</button>
    </Dialogo>
  );
}

/** Lunes de la semana de esa fecha. */
const lunes = (f: string) => sumarDias(f, -((new Date(f + 'T00:00:00Z').getUTCDay() + 6) % 7));

/** Semana o mes: cuántas citas hay cada día y la lista del día que se toque. */
export function Calendario({ vista, barbero, onDia }: { vista: 'semana' | 'mes'; barbero: number | null; onDia: (f: string) => void }) {
  const [base, setBase] = useState<string | null>(null);
  const hoyLocal = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
  const ref = base ?? hoyLocal;
  const desde = vista === 'semana' ? lunes(ref) : lunes(ref.slice(0, 8) + '01');
  const dias = vista === 'semana' ? 7 : 42;
  const { datos, error } = useDatos<any>(`/calendario?desde=${desde}&dias=${dias}${barbero ? `&barbero=${barbero}` : ''}`, 30000);
  const mover = (n: number) => setBase(vista === 'semana' ? sumarDias(desde, 7 * n) : (() => {
    const [y, m] = ref.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); return t.toISOString().slice(0, 10);
  })());
  const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  const titulo = vista === 'mes' ? `${MESES[Number(ref.slice(5, 7)) - 1]} ${ref.slice(0, 4)}` : `${fechaCorta(desde)} – ${fechaCorta(sumarDias(desde, 6))}`;
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  const lista: string[] = Array.from({ length: dias }, (_, i) => sumarDias(desde, i));
  const deDia = (f: string) => (datos?.citas ?? []).filter((c: any) => c.inicio.startsWith(f) && c.estado !== 'cancelada');
  const libre = (f: string) => (datos?.dias_libres ?? []).find((x: any) => x.desde <= f && x.hasta >= f);
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <button className="btn btn-linea !min-h-12 !w-14" aria-label="Anterior" onClick={() => mover(-1)}>‹</button>
        <button className="display text-2xl first-letter:uppercase" onClick={() => setBase(null)}>{titulo}</button>
        <button className="btn btn-linea !min-h-12 !w-14" aria-label="Siguiente" onClick={() => mover(1)}>›</button>
      </div>
      {!datos ? <Cargando /> : vista === 'mes' ? (
        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'].map((d) => <div key={d} className="text-[.65rem] uppercase tracking-[.14em] text-tenue">{d}</div>)}
          {lista.map((f) => {
            const n = deDia(f).length, fuera = f.slice(5, 7) !== ref.slice(5, 7), l = libre(f);
            return (
              <button key={f} onClick={() => onDia(f)} title={l ? l.motivo || 'Libre' : undefined}
                className={`aspect-square rounded-lg border p-1 text-left ${f === datos.ahora.slice(0, 10) ? 'border-oro' : 'border-borde'} ${fuera ? 'opacity-35' : ''} ${l ? 'bg-rojo/10' : 'bg-carta'}`}>
                <div className="text-xs">{Number(f.slice(8))}</div>
                {n > 0 && <div className="display text-lg leading-none text-oro">{n}</div>}
                {l && <div className="truncate text-[.55rem] text-rojo">{l.barbero ? l.barbero.split(' ')[0] : 'Cerrado'}</div>}
              </button>
            );
          })}
        </div>
      ) : (
        <ul className="mt-3 grid grid-cols-1 gap-2">
          {lista.map((f) => {
            const cs = deDia(f), l = libre(f), dc = diaCorto(f);
            return (
              <li key={f} className={`rounded-xl border p-3 ${f === datos.ahora.slice(0, 10) ? 'border-oro/70' : 'border-borde'} bg-carta`}>
                <button className="flex w-full items-baseline justify-between" onClick={() => onDia(f)}>
                  <span className="display text-xl capitalize">{dc.dia} {dc.num}</span>
                  <span className="text-sm text-tenue">{cs.length ? `${cs.length} ${cs.length === 1 ? 'cita' : 'citas'} · ${L(cs.reduce((s: number, c: any) => s + c.total_l, 0))}` : 'Sin citas'} ›</span>
                </button>
                {l && <div className="mt-1 text-sm text-rojo">{l.barbero ? `${l.barbero} libre` : 'Cerrado'}{l.motivo ? ` · ${l.motivo}` : ''}</div>}
                {cs.length > 0 && (
                  <ul className="mt-2 grid grid-cols-1 gap-1 text-sm">
                    {cs.map((c: any) => (
                      <li key={c.id} className="flex items-center gap-2">
                        <span className="w-16 shrink-0 text-oro">{hora12(c.inicio.slice(11))}</span>
                        <span className="min-w-0 flex-1 truncate">{c.nombre}{!barbero ? <span className="text-tenue"> · {c.barbero}</span> : null}</span>
                        <Estado c={c} />
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

/** Lo que lleva ganado el barbero: atendidos, ventas, comisión, calificación e historial. */
export function MisNumeros({ barbero }: { barbero?: number | null }) {
  const [dias, setDias] = useState(30);
  const hoy = new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);
  const { datos, error } = useDatos<any>(`/mis-numeros?desde=${sumarDias(hoy, -(dias - 1))}&hasta=${hoy}${barbero ? `&barbero=${barbero}` : ''}`, 60000);
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  return (
    <div>
      <div className="flex gap-2" role="tablist" aria-label="Periodo">
        {[[1, 'Hoy'], [7, '7 días'], [30, '30 días'], [90, '90 días']].map(([v, t]) => (
          <button key={v} role="tab" aria-selected={dias === v} onClick={() => setDias(v as number)} className={`pestana flex-1 border py-2 ${dias === v ? 'border-oro bg-crema text-fondo' : 'border-borde'}`}>{t}</button>
        ))}
      </div>
      {!datos ? <Cargando /> : (<>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Cifra titulo="Atendidos" valor={datos.atendidas} nota={datos.no_asistieron ? `${datos.no_asistieron} no asistieron` : undefined} />
          <Cifra titulo="Ventas" valor={L(datos.ventas_l)} nota={`cobrado ${L(datos.cobrado_l)}`} />
          <Cifra titulo="Mi comisión" valor={L(datos.comision_l)} nota={datos.comision_pct ? `${datos.comision_pct} % de las ventas` : 'sin comisión configurada'} />
          <Cifra titulo="Calificación" valor={datos.promedio ? `${datos.promedio} ★` : '—'} nota={`${datos.resenas} ${datos.resenas === 1 ? "reseña" : "reseñas"}`} />
        </div>
        <h2 className="titulo mt-6 text-3xl">Historial</h2>
        {!datos.historial.length && <p className="mt-2 text-tenue">Sin clientes atendidos en este periodo.</p>}
        <ul className="mt-2 grid grid-cols-1 gap-1.5">
          {datos.historial.map((c: any) => (
            <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl bg-carta px-4 py-2.5">
              <div className="min-w-0"><div className="truncate font-semibold">{c.nombre}</div>
                <div className="truncate text-sm text-tenue">{fechaCorta(c.inicio.slice(0, 10))} · {hora12(c.inicio.slice(11))} · {serviciosTexto(c.servicios)}</div></div>
              <div className="shrink-0 text-right"><div className="display text-xl text-oro">{L(c.total_l)}</div>
                <div className={`text-xs ${c.pagado_l >= c.total_l ? 'text-verde' : 'text-rojo'}`}>{c.pagado_l >= c.total_l ? 'Pagado' : `Debe ${L(c.total_l - c.pagado_l)}`}</div></div>
            </li>
          ))}
        </ul>
      </>)}
    </div>
  );
}

export const Cifra = ({ titulo, valor, nota }: { titulo: string; valor: string | number; nota?: string }) => (
  <div className="rounded-2xl border border-borde bg-carta p-4">
    <div className="etiqueta !text-[.66rem] !tracking-[.22em]">{titulo}</div>
    <div className="display mt-1 text-4xl">{valor}</div>
    {nota && <div className="text-sm text-tenue">{nota}</div>}
  </div>
);
