import { useEffect, useState } from 'react';
import { L, METODOS, api, diaTexto, metodosDe, hora12, minutosEntre, serviciosTexto, sumarDias, sumarMin } from './api';
import Escaner from './Escaner';
import { urlComprobante } from './imagen';
import { Calendario, Cobrar, EditarCita, Estado } from './Personal';
import { GirarRuleta, PremioCita } from './Ruleta';
import { Aviso, Cargando, useDatos } from './ui';

export default function Agenda({ rol, yo }: { rol: 'barbero' | 'dueno'; yo?: any }) {
  const [fecha, setFecha] = useState<string | null>(null);
  const [vista, setVista] = useState<'dia' | 'semana' | 'mes'>('dia');
  const [barberoSel, setBarberoSel] = useState<number | null>(null);
  const [todos, setTodos] = useState(false);
  const ruta = `/agenda?${fecha ? `fecha=${fecha}&` : ''}${barberoSel ? `barbero=${barberoSel}` : ''}`;
  const { datos, error, recargar } = useDatos<any>(ruta, 15000);
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  const [manual, setManual] = useState<string | null>(null);
  const [comprobante, setComprobante] = useState<any>(null);
  const [escanear, setEscanear] = useState(false);
  const [cobrar, setCobrar] = useState<any>(null);
  const [editar, setEditar] = useState<any>(null);
  const [ruleta, setRuleta] = useState<any>(null);
  // Con la API nueva (v6) llegar e iniciar la atención son dos pasos, y hay caja, reprogramar y clientes sin cita
  const v6 = (yo?.version ?? 0) >= 6;
  const permisos = yo?.permisos ?? { crear_citas: true, cobrar: true };
  const puedeCobrar = v6 && (rol === 'dueno' || permisos.cobrar);
  const puedeCrear = rol === 'dueno' || permisos.crear_citas;
  /** Aviso de pago por transferencia, con botón para ver la captura que subió el cliente. */
  const pago = (c: any, grande = false) => c.con_comprobante ? (
    <button className={`mt-2 flex items-center gap-2 rounded-xl border border-verde bg-verde/15 font-semibold ${grande ? 'w-full px-4 py-3 text-lg' : 'px-3 py-1.5 text-sm'}`}
      onClick={() => setComprobante(c)}>🧾 Pagó por transferencia · Ver captura</button>
  ) : null;

  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  if (!datos) return <Cargando />;
  const ahora: string = datos.ahora, hoy = ahora.slice(0, 10), dia: string = datos.fecha;
  const barbero: number = datos.barbero_id ?? datos.barberos.find((x: any) => x.activo && x.atiende !== 0)?.id;
  const citas = datos.citas.filter((c: any) => c.barbero_id === barbero);
  const tol = datos.barberia.tolerancia_min;
  const esHoy = dia === hoy;
  const activos = datos.barberos.filter((x: any) => x.activo && x.atiende !== 0);
  const metodos = metodosDe(datos.barberia);
  const conRuleta = !!datos.barberia.ruleta_activa;

  async function hacer(fn: () => Promise<unknown>) {
    setOcupado(true); setFallo('');
    try { await fn(); await recargar(); } catch (e: any) { setFallo(e.message); } finally { setOcupado(false); }
  }
  const accion = (id: number, a: string) => hacer(async () => {
    await api(`/citas/${id}/accion`, { accion: a });
    // Al completar, se ofrece registrar el pago
    const c = datos.citas.find((x: any) => x.id === id);
    if (a === 'termine' && puedeCobrar && c && (c.pagado_l ?? 0) < c.total_l) setCobrar({ ...c, estado: 'terminada' });
  });
  const bloquear = (inicio: string, quitar = false) => hacer(() => api('/bloqueos', { barbero_id: barbero, inicio, quitar }));

  const enCurso = citas.find((c: any) => c.estado === 'en_atencion');
  // El que ya llegó va primero; si no, la siguiente cita de la agenda
  const siguiente = citas.find((c: any) => c.estado === 'agendada' && c.llego_en) ?? citas.find((c: any) => c.estado === 'agendada');
  const faltanSig = siguiente ? minutosEntre(ahora, siguiente.inicio) : 0;
  const tolVencida = siguiente && faltanSig + tol <= 0;
  const bloqueadas = new Set(datos.bloqueos.filter((x: any) => x.barbero_id === barbero).map((x: any) => x.inicio));
  // Cada barbero tiene su propia rejilla de horarios (según la duración de sus citas)
  const horas = datos.horas.filter((h: any) => !h.de || h.de.includes(barbero));
  const durBase: number = datos.duraciones?.[barbero] ?? datos.barberia.duracion_cita_min;
  const futuras = horas.filter((h: any) => h.inicio > ahora);
  const proxLibre = futuras.find((h: any) => h.barberos.includes(barbero));
  const proxBloq = futuras.find((h: any) => bloqueadas.has(h.inicio));
  const enPausa = proxBloq && (!proxLibre || proxBloq.inicio < proxLibre.inicio);
  const waTexto = (c: any) => `https://wa.me/${c.telefono}?text=${encodeURIComponent(`${c.nombre.split(' ')[0]}, te esperamos en ${datos.barberia.nombre} a las ${hora12(c.inicio.slice(11))}. Llega puntual: hay ${tol} min de tolerancia.`)}`;

  // Tramos ocupados por citas vivas y pausas: las horas que caen dentro de uno no se listan aparte
  const tramos = [
    ...citas.filter((c: any) => ['agendada', 'en_atencion', 'terminada'].includes(c.estado)).map((c: any) => ({ inicio: c.inicio, fin: c.fin })),
    ...datos.bloqueos.filter((x: any) => x.barbero_id === barbero).map((x: any) => ({ inicio: x.inicio, fin: x.fin })),
  ].filter((t) => t.fin);
  const tapada = (ini: string) => tramos.some((t) => t.inicio < ini && t.fin > ini);
  const inicios = [...new Set<string>([...horas.map((h: any) => h.inicio), ...citas.map((c: any) => c.inicio), ...bloqueadas as Set<string>])].sort()
    // Las horas pasadas sin cita no se muestran
    .filter((ini) => ini.slice(0, 13) >= ahora.slice(0, 13) || citas.some((c: any) => c.inicio === ini))
    .filter((ini) => citas.some((c: any) => c.inicio === ini) || bloqueadas.has(ini) || !tapada(ini));
  /** Hasta qué hora va esa fila: la cita que empieza ahí, la pausa, o un espacio libre del largo de sus citas. */
  const finFila = (ini: string, cs: any[]) => {
    const viva = cs.find((c: any) => c.estado !== 'no_llego' && c.fin) ?? cs.find((c: any) => c.fin);
    if (viva) return viva.fin;
    return datos.bloqueos.find((x: any) => x.barbero_id === barbero && x.inicio === ini)?.fin ?? sumarMin(ini, durBase);
  };

  const verTodos = vista !== 'dia' && todos;
  return (
    <div>
      {v6 && (
        <div className="mb-3 grid grid-cols-3 gap-1 rounded-full border border-borde p-1" role="tablist" aria-label="Vista">
          {([['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes']] as const).map(([v, t]) => (
            <button key={v} role="tab" aria-selected={vista === v} className={`pestana py-2 ${vista === v ? 'bg-crema text-fondo' : 'text-tenue'}`} onClick={() => setVista(v)}>{t}</button>
          ))}
        </div>
      )}
      {rol === 'dueno' && activos.length > 1 && (
        <div className="mb-3 flex gap-2 overflow-x-auto">
          {vista !== 'dia' && (
            <button aria-pressed={verTodos} onClick={() => setTodos(true)}
              className={`pestana shrink-0 border px-4 py-2 ${verTodos ? 'border-crema bg-crema text-fondo' : 'border-borde'}`}>Todos</button>
          )}
          {activos.map((x: any) => (
            <button key={x.id} aria-pressed={!verTodos && x.id === barbero} onClick={() => { setBarberoSel(x.id); setTodos(false); }}
              className={`pestana shrink-0 border px-4 py-2 ${!verTodos && x.id === barbero ? 'border-crema bg-crema text-fondo' : 'border-borde'}`}>{x.apodo || x.nombre}</button>
          ))}
        </div>
      )}
      {vista !== 'dia' ? (
        <Calendario vista={vista} barbero={rol === 'dueno' ? (verTodos ? null : barbero) : null} onDia={(f) => { setFecha(f); setVista('dia'); }} />
      ) : (<>
      <div className="flex items-center justify-between gap-2">
        <button className="btn btn-linea !min-h-12 !w-14" aria-label="Día anterior" onClick={() => setFecha(sumarDias(dia, -1))}>‹</button>
        <button className="display text-3xl first-letter:uppercase" onClick={() => setFecha(null)}>{diaTexto(dia, hoy)}</button>
        <button className="btn btn-linea !min-h-12 !w-14" aria-label="Día siguiente" onClick={() => setFecha(sumarDias(dia, 1))}>›</button>
      </div>
      {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}

      {esHoy && (<>
        <div className={`mt-3 rounded-2xl border p-4 ${enCurso ? 'border-verde bg-verde/15' : 'border-borde bg-carta'}`}>
          <div className="etiqueta">Ahora en la silla</div>
          {enCurso ? (<>
            <div className="display mt-1 text-5xl leading-tight">{enCurso.nombre}</div>
            <div className="text-lg">{serviciosTexto(enCurso.servicios)} · <b>{L(enCurso.total_l)}</b>{enCurso.recargo_l ? ` (incluye recargo ${L(enCurso.recargo_l)})` : ''}</div>
            {enCurso.notas && <div className="cursiva mt-1 text-lg text-oro">“{enCurso.notas}”</div>}
            {pago(enCurso, true)}
          </>) : <div className="display mt-1 text-4xl italic text-tenue">Silla libre</div>}
        </div>
        <div className={`mt-2 rounded-2xl border p-4 ${tolVencida ? 'border-rojo bg-rojo/15' : 'border-borde bg-carta'}`}>
          <div className="etiqueta">Siguiente cita</div>
          {siguiente ? (<>
            <div className="flex items-baseline justify-between gap-2">
              <div className="display mt-1 min-w-0 truncate text-4xl">{siguiente.nombre}</div><div className="shrink-0 text-right"><div className="display whitespace-nowrap text-3xl text-oro">{hora12(siguiente.inicio.slice(11))}</div>
                {siguiente.fin && <div className="text-xs text-tenue">hasta {hora12(siguiente.fin.slice(11))}</div>}</div>
            </div>
            <div className="text-lg">{serviciosTexto(siguiente.servicios)} · <b>{L(siguiente.total_l)}</b></div>
            {siguiente.notas && <div className="cursiva mt-1 text-lg text-oro">“{siguiente.notas}”</div>}
            {pago(siguiente, true)}
            <div className="mt-1 font-semibold">
              {siguiente.llego_en ? <span className="text-verde">Ya llegó · esperando</span> : faltanSig > 0 ? `Llega en ${faltanSig} min` : tolVencida ? `Tolerancia vencida hace ${-(faltanSig + tol)} min` : `En tolerancia: quedan ${faltanSig + tol} min`}
              {siguiente.no_llegadas > 0 && <span className="text-rojo"> · ha faltado {siguiente.no_llegadas} {siguiente.no_llegadas === 1 ? 'vez' : 'veces'}</span>}
            </div>
            {siguiente.telefono && <a className="btn btn-linea mt-3 !min-h-12" href={waTexto(siguiente)} target="_blank" rel="noreferrer">Avisarle por WhatsApp</a>}
          </>) : <div className="display mt-1 text-3xl italic text-tenue">No hay más citas hoy</div>}
        </div>

        <div className="mt-3 grid grid-cols-2 gap-2">
          {siguiente?.llego_en
            ? <button className="btn btn-exito !min-h-24" disabled={ocupado || !!enCurso} onClick={() => accion(siguiente.id, 'iniciar')}>Iniciar atención</button>
            : <button className="btn btn-exito !min-h-24" disabled={ocupado || !siguiente || (!v6 && !!enCurso)} onClick={() => accion(siguiente.id, 'llego')}>Llegó</button>}
          <button className="btn btn-secundario !min-h-24" disabled={ocupado || !enCurso} onClick={() => accion(enCurso.id, 'termine')}>Terminé</button>
          <button className="btn btn-alerta !min-h-24" disabled={ocupado || !tolVencida || !!siguiente?.llego_en} onClick={() => accion(siguiente.id, 'no_llego')}>No llegó</button>
          {enPausa
            ? <button className="btn btn-linea !min-h-24 flex-col !gap-0" disabled={ocupado} onClick={() => bloquear(proxBloq.inicio, true)}>Volver<span className="whitespace-nowrap text-base">({hora12(proxBloq.hora)})</span></button>
            : <button className="btn btn-linea !min-h-24 flex-col !gap-0" disabled={ocupado || !proxLibre} onClick={() => bloquear(proxLibre.inicio)}>Pausa{proxLibre && <span className="whitespace-nowrap text-base">({hora12(proxLibre.hora)})</span>}</button>}
        </div>
        {siguiente && !tolVencida && <p className="mt-2 text-center text-sm text-tenue">“No llegó” se activa {tol} min después de la hora de la cita.</p>}
        <button className="btn btn-linea mt-3 !min-h-16 gap-3 !border-oro !text-oro" onClick={() => setEscanear(true)}>
          <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4M7 12h10" /></svg>
          Escanear QR del cliente</button>
        <p className="mt-2 text-center text-sm text-tenue">El cliente te muestra el QR de su cita y queda recibido. También sirve si llegó antes que otro.</p>
        {v6 && puedeCrear && <button className="btn btn-linea mt-3" onClick={() => setManual('ahora')}>+ Cliente sin cita</button>}
      </>)}

      <h2 className="titulo mt-6 text-3xl">Agenda del día</h2>
      {!inicios.length && <p className="mt-2 text-tenue">Sin horario este día.</p>}
      <ul className="mt-2 grid gap-2">
        {inicios.map((ini) => {
          const cs = citas.filter((c: any) => c.inicio === ini);
          const viva = cs.find((c: any) => c.estado !== 'no_llego');
          const libre = !viva && ini > ahora && !bloqueadas.has(ini) && datos.horas.some((h: any) => h.inicio === ini && h.barberos.includes(barbero));
          return (
            <li key={ini} className="rounded-xl border border-borde bg-carta p-3">
              <div className="flex items-start gap-3">
                <div className="w-[5.5rem] shrink-0"><div className="display whitespace-nowrap text-xl text-oro">{hora12(ini.slice(11))}</div>
                  <div className="text-xs text-tenue">a {hora12(finFila(ini, cs).slice(11))}</div></div>
                <div className="min-w-0 flex-1">
                  {cs.map((c: any) => (
                    <div key={c.id} className={c.estado === 'no_llego' ? 'text-tenue' : ''}>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1"><span className="font-semibold">{c.nombre}</span><Estado c={c} />
                        <span className="text-sm font-normal text-tenue">{c.codigo}{c.origen === 'manual' ? ' · a mano' : ''}</span></div>
                      <div className="text-sm text-tenue">{serviciosTexto(c.servicios)} · {L(c.total_l)}{c.descuento_l > 0 ? ` (−${L(c.descuento_l)})` : ''}{c.telefono ? ` · +${c.telefono}` : ''}</div>
                      {c.notas && <div className="cursiva text-base text-oro">“{c.notas}”</div>}
                      {v6 && ['en_atencion', 'terminada'].includes(c.estado) && (
                        <div className={`text-sm ${(c.pagado_l ?? 0) >= c.total_l ? 'text-verde' : 'text-rojo'}`}>
                          {(c.pagado_l ?? 0) >= c.total_l ? '✓ Pagado' : `Debe ${L(c.total_l - (c.pagado_l ?? 0))}`}{c.metodo_pago ? ` · eligió ${METODOS[c.metodo_pago]?.toLowerCase() ?? c.metodo_pago}` : ''}
                        </div>
                      )}
                      {v6 && c.estado === 'agendada' && (c.pagado_l ?? 0) > 0 && <div className="text-sm text-verde">Anticipo {L(c.pagado_l)}</div>}
                      {pago(c)}
                      <PremioCita c={c} activa={conRuleta} onGirar={() => setRuleta(c)} onCambio={recargar} />
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                        {v6 && c.estado === 'agendada' && !c.confirmada_en && <button className="font-semibold text-oro underline" disabled={ocupado} onClick={() => accion(c.id, 'confirmar')}>Confirmar</button>}
                        {c.estado === 'agendada' && !c.llego_en && esHoy && (v6 || !enCurso) && <button className="font-semibold underline" disabled={ocupado} onClick={() => accion(c.id, 'llego')}>{v6 ? 'Llegó' : 'Atender ahora'}</button>}
                        {c.estado === 'agendada' && c.llego_en && <button className="font-semibold underline" disabled={ocupado || !!enCurso} onClick={() => accion(c.id, 'iniciar')}>Iniciar atención</button>}
                        {c.estado === 'en_atencion' && <button className="font-semibold underline" disabled={ocupado} onClick={() => accion(c.id, 'termine')}>Completar</button>}
                        {puedeCobrar && c.estado !== 'no_llego' && (c.pagado_l ?? 0) < c.total_l && <button className="underline" onClick={() => setCobrar(c)}>{c.estado === 'agendada' && !c.llego_en ? 'Anticipo' : 'Cobrar'}</button>}
                        {v6 && puedeCrear && c.estado === 'agendada' && !c.llego_en && <button className="underline" onClick={() => setEditar(c)}>Cambiar</button>}
                        {c.estado === 'agendada' && !c.llego_en && <button className="underline" disabled={ocupado} onClick={() => accion(c.id, 'cancelar')}>Cancelar</button>}
                        {c.estado === 'en_atencion' || (c.estado === 'agendada' && c.llego_en) || (c.estado === 'no_llego' && !viva) ? <button className="underline" disabled={ocupado} onClick={() => accion(c.id, 'deshacer')}>Deshacer</button> : null}
                        {c.telefono && c.estado === 'agendada' && <a className="underline" href={waTexto(c)} target="_blank" rel="noreferrer">WhatsApp</a>}
                      </div>
                    </div>
                  ))}
                  {!cs.length && bloqueadas.has(ini) && <div className="text-tenue">Bloqueada (pausa) · <button className="underline" disabled={ocupado} onClick={() => bloquear(ini, true)}>Quitar</button></div>}
                  {libre && <div className="flex gap-4 text-sm"><span className="text-tenue">Libre</span>
                    {puedeCrear && <button className="font-semibold underline" onClick={() => setManual(ini)}>+ Agregar cliente</button>}
                    <button className="underline" disabled={ocupado} onClick={() => bloquear(ini)}>Bloquear</button></div>}
                  {!cs.length && !libre && !bloqueadas.has(ini) && <div className="text-tenue/60">—</div>}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      </>)}
      {comprobante && <VerComprobante cita={comprobante} onCerrar={() => setComprobante(null)} />}
      {escanear && <Escaner onCerrar={() => setEscanear(false)} />}
      {manual && <Manual inicio={manual === 'ahora' ? null : manual} barbero={barbero} servicios={datos.servicios.filter((s: any) => s.activo && s.disponible !== 0)} metodos={v6 ? metodos : []}
        onCerrar={(ok) => { setManual(null); if (ok) recargar(); }} />}
      {cobrar && <Cobrar cita={cobrar} metodos={metodos} dueno={rol === 'dueno'} onCerrar={(ok) => { setCobrar(null); if (ok) recargar(); }} />}
      {ruleta && <GirarRuleta cita={ruleta} onCerrar={() => { setRuleta(null); recargar(); }} />}
      {editar && <EditarCita cita={editar} barberos={activos} horario={datos.barberia.horario} dias={Math.max(datos.barberia.dias_anticipacion, 30)} dueno={rol === 'dueno'} hoy={hoy}
        onCerrar={(ok) => { setEditar(null); if (ok) recargar(); }} />}
    </div>
  );
}

/** Agregar un cliente a una hora libre, o uno que llegó sin cita (inicio = null: se atiende ya). */
function Manual({ inicio, barbero, servicios, metodos, onCerrar }: { inicio: string | null; barbero: number; servicios: any[]; metodos: string[]; onCerrar: (ok: boolean) => void }) {
  const [nombre, setNombre] = useState('');
  const [tel, setTel] = useState('');
  const [sel, setSel] = useState<number[]>(servicios[0] ? [servicios[0].id] : []);
  const [opciones, setOpciones] = useState<Record<number, string>>({});
  const [notas, setNotas] = useState('');
  const [metodo, setMetodo] = useState<string | null>(null);
  const [fallo, setFallo] = useState('');
  const elegidos = servicios.filter((s) => sel.includes(s.id));
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('/agenda/manual', {
        nombre, telefono: tel || undefined, servicios: sel, opciones, barbero_id: barbero, notas: notas || undefined, metodo_pago: metodo ?? undefined,
        ...(inicio ? { inicio } : { sin_cita: true }),
      });
      onCerrar(true);
    } catch (x: any) { setFallo(x.message); }
  }
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 sm:items-center" role="dialog" aria-modal="true" aria-label="Agregar cliente">
      <form onSubmit={guardar} className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-borde bg-carta p-5">
        <h2 className="titulo text-3xl">{inicio ? `Agregar a las ${hora12(inicio.slice(11))}` : 'Cliente sin cita'}</h2>
        {!inicio && <p className="mt-1 text-sm text-tenue">Se atiende ahora mismo: queda “En atención”.</p>}
        {fallo && <div className="mt-2"><Aviso>{fallo}</Aviso></div>}
        <label className="mt-3 block text-sm text-tenue" htmlFor="m-nombre">Nombre</label>
        <input id="m-nombre" className="campo mt-1" value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} autoFocus />
        <label className="mt-3 block text-sm text-tenue" htmlFor="m-tel">WhatsApp (opcional)</label>
        <input id="m-tel" className="campo mt-1" inputMode="numeric" value={tel} maxLength={9} onChange={(e) => setTel(e.target.value.replace(/[^\d-]/g, ''))} placeholder="9999-9999" />
        <div className="mt-3 flex flex-wrap gap-2">
          {servicios.map((s) => {
            const on = sel.includes(s.id);
            return <button type="button" key={s.id} aria-pressed={on} onClick={() => setSel(on ? sel.filter((x) => x !== s.id) : [...sel, s.id])}
              className={`rounded-xl border px-3 py-2 ${on ? 'border-oro bg-oro/20' : 'border-borde'}`}>{s.nombre} {L(s.precio_l)}</button>;
          })}
        </div>
        {elegidos.filter((s) => s.opciones?.length).map((s) => (
          <div key={s.id} className="mt-3">
            <div className="text-sm text-tenue">Tipo de {s.nombre.toLowerCase()}</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {s.opciones.map((o: string) => (
                <button type="button" key={o} aria-pressed={(opciones[s.id] ?? s.opciones[0]) === o} onClick={() => setOpciones({ ...opciones, [s.id]: o })}
                  className={`rounded-full border px-3 py-1.5 text-sm ${(opciones[s.id] ?? s.opciones[0]) === o ? 'border-oro bg-oro/20' : 'border-borde'}`}>{o}</button>
              ))}
            </div>
          </div>
        ))}
        {metodos.length > 0 && (
          <div className="mt-3 grid grid-cols-3 gap-2">
            {metodos.map((m) => (
              <button type="button" key={m} aria-pressed={metodo === m} onClick={() => setMetodo(metodo === m ? null : m)}
                className={`rounded-xl border px-2 py-2 text-sm ${metodo === m ? 'border-oro bg-oro/20' : 'border-borde text-tenue'}`}>{METODOS[m] ?? m}</button>
            ))}
          </div>
        )}
        {metodos.length > 0 && <input className="campo mt-3" placeholder="Observaciones (opcional)" aria-label="Observaciones" maxLength={300} value={notas} onChange={(e) => setNotas(e.target.value)} />}
        <button className="btn btn-primario mt-4" disabled={nombre.trim().length < 2 || !sel.length}>{inicio ? 'Guardar cita' : 'Atender ahora'}</button>
        <button type="button" className="btn btn-linea mt-2" onClick={() => onCerrar(false)}>Cerrar</button>
      </form>
    </div>
  );
}

export function VerComprobante({ cita, onCerrar }: { cita: any; onCerrar: () => void }) {
  const [url, setUrl] = useState('');
  const [fallo, setFallo] = useState('');
  useEffect(() => {
    let vivo = true, creada = '';
    urlComprobante(cita.id).then((u) => { creada = u; if (vivo) setUrl(u); }).catch((e) => vivo && setFallo(e.message));
    return () => { vivo = false; if (creada.startsWith('blob:')) URL.revokeObjectURL(creada); };
  }, [cita.id]);
  const cuando = cita.comprobante_en ? new Date(cita.comprobante_en).toLocaleString('es-HN', { timeZone: 'America/Tegucigalpa', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '';
  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/90" role="dialog" aria-modal="true" aria-label={`Comprobante de ${cita.nombre}`}>
      <div className="flex items-center justify-between gap-3 border-b border-borde bg-carta px-4 py-3">
        <div className="min-w-0"><div className="truncate font-semibold">{cita.nombre} · {L(cita.total_l)}</div><div className="text-sm text-tenue">Comprobante{cuando ? ` subido el ${cuando}` : ''} · {cita.codigo}</div></div>
        <button className="btn btn-linea !min-h-11 !w-auto shrink-0" onClick={onCerrar}>Cerrar</button>
      </div>
      <div className="flex-1 overflow-auto p-3">
        {fallo ? <Aviso>{fallo}</Aviso> : url ? <img src={url} alt={`Captura del pago de ${cita.nombre}`} className="mx-auto max-w-full rounded-xl" /> : <Cargando />}
      </div>
      <p className="bg-carta px-4 py-3 text-center text-sm text-tenue">Revisa en tu app del banco que el dinero haya entrado antes de darlo por pagado.</p>
    </div>
  );
}
