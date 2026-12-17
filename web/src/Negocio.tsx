// Secciones del panel del dueño: caja, promociones, galería, reseñas, inventario, reportes, cuentas de clientes y seguridad.
import { useRef, useState } from 'react';
import { API, DEMO, L, METODOS, api, estrellas, metodosDe, hora12, serviciosTexto, sumarDias, token } from './api';
import { Foto, fechaCorta, textoPromo } from './catalogo';
import { quitarFoto, subirFoto } from './imagen';
import { Cifra, Cobrar } from './Personal';
import { Aviso, Cargando, Carta, Confirmar, Interruptor, useDatos } from './ui';

const hoyHN = () => new Date(Date.now() - 6 * 3600e3).toISOString().slice(0, 10);

/** Descarga un archivo que pide la sesión (CSV, respaldo). */
async function descargar(ruta: string, nombre: string) {
  if (DEMO) { alert('La descarga funciona con la app conectada.'); return; }
  const r = await fetch(`${API}/api${ruta}`, { headers: { authorization: `Bearer ${token.leer()}` } });
  if (!r.ok) { alert((await r.json().catch(() => ({})))?.error ?? 'No se pudo descargar.'); return; }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(await r.blob()); a.download = nombre; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

/** Hoy, 7 días, 30 días, este mes o fechas a elegir. */
function Periodo({ valor, onCambio }: { valor: { desde: string; hasta: string }; onCambio: (v: { desde: string; hasta: string }) => void }) {
  const hoy = hoyHN();
  const opciones: [string, { desde: string; hasta: string }][] = [
    ['Hoy', { desde: hoy, hasta: hoy }], ['7 días', { desde: sumarDias(hoy, -6), hasta: hoy }],
    ['30 días', { desde: sumarDias(hoy, -29), hasta: hoy }], ['Este mes', { desde: hoy.slice(0, 8) + '01', hasta: hoy }],
  ];
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Periodo">
        {opciones.map(([t, v]) => {
          const on = v.desde === valor.desde && v.hasta === valor.hasta;
          return <button key={t} role="tab" aria-selected={on} onClick={() => onCambio(v)} className={`pestana shrink-0 flex-1 border px-3 py-2 ${on ? 'border-oro bg-crema text-fondo' : 'border-borde'}`}>{t}</button>;
        })}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-xs text-tenue">Desde<input type="date" className="campo mt-1 !min-h-11" value={valor.desde} max={valor.hasta} onChange={(e) => e.target.value && onCambio({ ...valor, desde: e.target.value })} /></label>
        <label className="text-xs text-tenue">Hasta<input type="date" className="campo mt-1 !min-h-11" value={valor.hasta} min={valor.desde} onChange={(e) => e.target.value && onCambio({ ...valor, hasta: e.target.value })} /></label>
      </div>
    </div>
  );
}

function Tabla({ cab, filas, vacio = 'Sin datos en este periodo.' }: { cab: string[]; filas: (string | number)[][]; vacio?: string }) {
  if (!filas.length) return <p className="mt-2 text-tenue">{vacio}</p>;
  return (
    <div className="mt-2 overflow-x-auto rounded-xl border border-borde">
      <table className="w-full text-left text-sm">
        <thead className="bg-carta text-xs text-tenue"><tr>{cab.map((c, i) => <th key={c} className={`px-3 py-2 font-medium ${i ? 'text-right' : ''}`}>{c}</th>)}</tr></thead>
        <tbody>{filas.map((f, i) => <tr key={i} className="border-t border-borde">{f.map((v, j) => <td key={j} className={`px-3 py-2 ${j ? 'whitespace-nowrap text-right tabular-nums' : 'font-semibold'}`}>{v}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function Barras({ datos, etiqueta, valor, formato = (n: number) => String(n) }: { datos: any[]; etiqueta: (x: any) => string; valor: (x: any) => number; formato?: (n: number) => string }) {
  const max = Math.max(1, ...datos.map(valor));
  if (!datos.length) return <p className="mt-2 text-tenue">Sin datos en este periodo.</p>;
  return (
    <ul className="mt-2 grid grid-cols-1 gap-1.5">
      {datos.map((x, i) => (
        <li key={i} className="flex items-center gap-3 text-sm">
          <span className="w-20 shrink-0 text-tenue">{etiqueta(x)}</span>
          <span className="h-4 rounded bg-oro" style={{ width: `${Math.max(2, (valor(x) / max) * 62)}%` }} aria-hidden="true" />
          <span className="font-semibold tabular-nums">{formato(valor(x))}</span>
        </li>
      ))}
    </ul>
  );
}

// ---------------- Caja ----------------
export function Caja() {
  const [per, setPer] = useState({ desde: hoyHN(), hasta: hoyHN() });
  const { datos, error, recargar } = useDatos<any>(`/caja?desde=${per.desde}&hasta=${per.hasta}`, 30000);
  const { datos: cfg } = useDatos<any>('/config');
  const [gasto, setGasto] = useState({ concepto: '', monto: '', categoria: '' });
  const [fallo, setFallo] = useState('');
  const [cobrar, setCobrar] = useState<any>(null);
  const [borrar, setBorrar] = useState<{ ruta: string; texto: string } | null>(null);
  async function agregarGasto(e: React.FormEvent) {
    e.preventDefault(); setFallo('');
    try { await api('/gastos', { concepto: gasto.concepto, monto_l: Number(gasto.monto), categoria: gasto.categoria || undefined, fecha: per.hasta }); setGasto({ concepto: '', monto: '', categoria: '' }); recargar(); }
    catch (x: any) { setFallo(x.message); }
  }
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  return (
    <div>
      <Periodo valor={per} onCambio={setPer} />
      {!datos ? <Cargando /> : (<>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Cifra titulo="Cobrado" valor={L(datos.cobrado_l)} nota={datos.anticipos_l ? `incluye ${L(datos.anticipos_l)} en anticipos` : undefined} />
          <Cifra titulo="Ganancia" valor={L(datos.ganancia_l)} nota="cobrado − gastos − comisiones" />
          <Cifra titulo="Gastos" valor={L(datos.gastos_l)} />
          <Cifra titulo="Comisiones" valor={L(datos.comisiones_l)} nota={`ventas ${L(datos.ventas_l)}`} />
        </div>
        <h2 className="titulo mt-6 text-2xl">Por método</h2>
        <div className="mt-2 grid grid-cols-3 gap-2">
          {Object.entries(datos.por_metodo).map(([m, v]) => (
            <div key={m} className="rounded-xl bg-carta p-3 text-center"><div className="text-xs uppercase tracking-[.14em] text-tenue">{METODOS[m] ?? m}</div><div className="display mt-1 text-2xl">{L(v as number)}</div></div>
          ))}
        </div>
        {datos.devoluciones_l > 0 && <p className="mt-2 text-sm text-rojo">Devoluciones: {L(datos.devoluciones_l)}</p>}
        {datos.por_dia.length > 1 && (<><h2 className="titulo mt-6 text-2xl">Por día</h2>
          <Barras datos={datos.por_dia} etiqueta={(x) => fechaCorta(x.fecha)} valor={(x) => x.monto_l} formato={L} /></>)}

        {datos.pendientes.length > 0 && (<>
          <h2 className="titulo mt-6 text-2xl">Pendientes de cobro</h2>
          <ul className="mt-2 grid grid-cols-1 gap-1.5">
            {datos.pendientes.map((c: any) => (
              <li key={c.id} className="flex items-center justify-between gap-3 rounded-xl border border-rojo/40 bg-carta px-4 py-2.5">
                <div className="min-w-0"><div className="truncate font-semibold">{c.nombre}</div><div className="text-sm text-tenue">{fechaCorta(c.inicio.slice(0, 10))} {hora12(c.inicio.slice(11))} · {c.barbero}</div></div>
                <button className="btn btn-secundario !min-h-10 !w-auto !px-3 !text-xs" onClick={() => setCobrar({ ...c, estado: 'terminada' })}>Cobrar {L(c.total_l - c.pagado_l)}</button>
              </li>
            ))}
          </ul>
        </>)}

        <h2 className="titulo mt-6 text-2xl">Comisiones</h2>
        <Tabla cab={['Barbero', 'Atendidos', 'Ventas', '%', 'Comisión']} filas={datos.comisiones.map((b: any) => [b.nombre, b.atendidas, L(b.ventas_l), `${b.comision_pct} %`, L(b.comision_l)])} />
        <p className="mt-1 text-xs text-tenue">El % de cada barbero se cambia en Configuración → Equipo.</p>

        <h2 className="titulo mt-6 text-2xl">Movimientos</h2>
        {!datos.pagos.length && <p className="mt-2 text-tenue">Sin cobros en este periodo.</p>}
        <ul className="mt-2 grid grid-cols-1 gap-1.5">
          {datos.pagos.map((p: any) => (
            <li key={p.id} className="flex items-center justify-between gap-3 rounded-xl bg-carta px-4 py-2.5 text-sm">
              <div className="min-w-0">
                <div className="truncate font-semibold">{p.cliente ?? 'Sin cita'}{p.codigo ? <span className="font-normal text-tenue"> · {p.codigo}</span> : null}</div>
                <div className="text-tenue">{fechaCorta(p.fecha.slice(0, 10))} {hora12(p.fecha.slice(11, 16))} · {METODOS[p.metodo] ?? p.metodo}{p.tipo !== 'pago' ? ` · ${p.tipo === 'anticipo' ? 'anticipo' : 'devolución'}` : ''} · {p.registrado_por}{p.nota ? ` · ${p.nota}` : ''}</div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span className={`display text-xl ${p.tipo === 'devolucion' ? 'text-rojo' : 'text-oro'}`}>{p.tipo === 'devolucion' ? '−' : ''}{L(p.monto_l)}</span>
                <button className="text-tenue" aria-label="Borrar cobro" onClick={() => setBorrar({ ruta: `/pagos/${p.id}`, texto: `${L(p.monto_l)} de ${p.cliente ?? 'sin cita'}` })}>✕</button>
              </div>
            </li>
          ))}
        </ul>

        <h2 className="titulo mt-6 text-2xl">Gastos</h2>
        <form className="mt-2 grid grid-cols-[1fr_6rem] gap-2" onSubmit={agregarGasto}>
          <input className="campo" placeholder="En qué (ej.: navajas, luz)" aria-label="Concepto del gasto" maxLength={80} value={gasto.concepto} onChange={(e) => setGasto({ ...gasto, concepto: e.target.value })} />
          <input className="campo" placeholder="L" aria-label="Monto del gasto" inputMode="numeric" value={gasto.monto} onChange={(e) => setGasto({ ...gasto, monto: e.target.value.replace(/\D/g, '') })} />
          <button className="btn btn-secundario col-span-2 !min-h-12" disabled={gasto.concepto.trim().length < 2 || !Number(gasto.monto)}>Agregar gasto del {fechaCorta(per.hasta)}</button>
        </form>
        {fallo && <div className="mt-2"><Aviso>{fallo}</Aviso></div>}
        <ul className="mt-2 grid grid-cols-1 gap-1.5">
          {datos.gastos.map((g: any) => (
            <li key={g.id} className="flex items-center justify-between gap-3 rounded-xl bg-carta px-4 py-2.5 text-sm">
              <span><b>{g.concepto}</b> <span className="text-tenue">· {fechaCorta(g.fecha)} · {g.registrado_por}</span></span>
              <span className="flex items-center gap-2"><span className="display text-xl">{L(g.monto_l)}</span>
                <button className="text-tenue" aria-label="Borrar gasto" onClick={() => setBorrar({ ruta: `/gastos/${g.id}`, texto: `${g.concepto} · ${L(g.monto_l)}` })}>✕</button></span>
            </li>
          ))}
        </ul>
      </>)}
      {cobrar && <Cobrar cita={cobrar} metodos={metodosDe(cfg?.barberia)} dueno onCerrar={(ok) => { setCobrar(null); if (ok) recargar(); }} />}
      {borrar && <Confirmar titulo="¿Borrar?" texto={borrar.texto} si="Sí, borrar" onNo={() => setBorrar(null)}
        onSi={async () => { try { await api(borrar.ruta, undefined, 'DELETE'); } catch (x: any) { setFallo(x.message); } setBorrar(null); recargar(); }} />}
    </div>
  );
}

// ---------------- Promociones ----------------
const VACIA = { id: 0, nombre: '', descripcion: '', tipo: 'porcentaje', valor: '', servicios: [] as number[], desde: '', hasta: '', condiciones: '', min_visitas: 0, activa: true };
export function Promociones() {
  const { datos, error, recargar } = useDatos<any>('/promociones');
  const { datos: cfg } = useDatos<any>('/config');
  const [editar, setEditar] = useState<any>(null);
  const [msj, setMsj] = useState('');
  const servicios: any[] = (cfg?.servicios ?? []).filter((s: any) => s.activo);
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  if (!datos) return <Cargando />;
  if (editar) return <EditarPromo p={editar} servicios={servicios} onListo={(m) => { setEditar(null); if (m) setMsj(m); recargar(); }} />;
  async function avisar(p: any) {
    try { const r = await api(`/promociones/${p.id}/avisar`, {}); setMsj(r.total ? `Enviada a ${r.enviadas} de ${r.total} teléfonos con avisos activados.` : 'Todavía ningún cliente activó los avisos en su cuenta.'); }
    catch (x: any) { setMsj(x.message); }
  }
  return (
    <div>
      <button className="btn btn-primario" onClick={() => setEditar({ ...VACIA })}>+ Nueva promoción</button>
      {msj && <div className="mt-3"><Aviso tono="verde">{msj}</Aviso></div>}
      {!datos.promociones.length && <p className="mt-4 text-tenue">Aún no hay promociones. Crea un descuento, un combo o un precio especial y aparece en el inicio.</p>}
      <ul className="mt-4 grid grid-cols-1 gap-2">
        {datos.promociones.map((p: any) => (
          <li key={p.id} className={`overflow-hidden rounded-2xl border ${p.activa ? 'border-oro/40' : 'border-borde opacity-60'} bg-carta`}>
            {p.foto_key && <Foto clave={p.foto_key} className="aspect-[16/7] w-full" />}
            <div className="p-4">
              <div className="flex items-baseline justify-between gap-2"><span className="display text-2xl">{p.nombre}</span><span className="text-xs uppercase tracking-[.14em] text-tenue">{p.activa ? 'Activa' : 'Pausada'}</span></div>
              <div className="text-oro">{textoPromo(p, servicios)}</div>
              <div className="mt-1 text-sm text-tenue">{[p.desde || p.hasta ? `${p.desde ? fechaCorta(p.desde) : 'ya'} → ${p.hasta ? fechaCorta(p.hasta) : 'sin fin'}` : 'Sin fecha de fin', p.min_visitas ? `desde la visita ${p.min_visitas + 1}` : '', `${p.usos} ${p.usos === 1 ? 'uso' : 'usos'}`].filter(Boolean).join(' · ')}</div>
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <button className="underline" onClick={() => setEditar({ ...p, valor: String(p.valor), desde: p.desde ?? '', hasta: p.hasta ?? '', activa: !!p.activa })}>Editar</button>
                {p.activa ? <button className="underline" onClick={() => avisar(p)}>Enviar a los clientes</button> : null}
                <a className="underline" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${p.nombre}: ${textoPromo(p, servicios)}. Reserva en ${location.origin}${import.meta.env.BASE_URL}`)}`}>Compartir por WhatsApp</a>
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function EditarPromo({ p, servicios, onListo }: { p: any; servicios: any[]; onListo: (m?: string) => void }) {
  const [f, setF] = useState(p);
  const [fallo, setFallo] = useState('');
  const [borrar, setBorrar] = useState(false);
  const archivo = useRef<HTMLInputElement>(null);
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  async function guardar() {
    setFallo('');
    try { const r = await api('/promociones', { ...f, id: f.id || undefined, valor: Number(f.valor), desde: f.desde || null, hasta: f.hasta || null }); if (!f.id) setF({ ...f, id: r.id }); onListo(f.id ? 'Promoción guardada.' : 'Promoción creada. Ya aparece en el inicio.'); }
    catch (x: any) { setFallo(x.message); }
  }
  async function foto(e: React.ChangeEvent<HTMLInputElement>) {
    const a = e.target.files?.[0]; e.target.value = '';
    if (!a || !f.id) return;
    try { const r = await subirFoto(a, { promo: f.id }); setF({ ...f, foto_key: r.clave }); } catch (x: any) { setFallo(x.message); }
  }
  const ayuda: Record<string, string> = { porcentaje: '% de descuento', monto: 'Lempiras de descuento', precio: 'Precio especial (L)', combo: 'Precio del combo (L)' };
  return (
    <Carta>
      <h2 className="titulo text-3xl">{f.id ? 'Editar promoción' : 'Nueva promoción'}</h2>
      <label className="mt-3 block text-sm text-tenue">Nombre<input className="campo mt-1" maxLength={60} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder="Martes de barba" /></label>
      <label className="mt-3 block text-sm text-tenue">Descripción<textarea className="campo mt-1 min-h-16" maxLength={300} value={f.descripcion} onChange={(e) => set('descripcion', e.target.value)} /></label>
      <div className="mt-3 text-sm text-tenue">Tipo</div>
      <div className="mt-1 grid grid-cols-2 gap-2">
        {[['porcentaje', 'Porcentaje'], ['monto', 'Monto fijo'], ['precio', 'Precio especial'], ['combo', 'Combo']].map(([v, t]) => (
          <button key={v} aria-pressed={f.tipo === v} onClick={() => set('tipo', v)} className={`rounded-xl border px-3 py-2.5 text-sm ${f.tipo === v ? 'border-oro bg-oro/[.12]' : 'border-borde text-tenue'}`}>{t}</button>
        ))}
      </div>
      <label className="mt-3 block text-sm text-tenue">{ayuda[f.tipo]}<input className="campo mt-1" inputMode="numeric" value={f.valor} onChange={(e) => set('valor', e.target.value.replace(/\D/g, ''))} /></label>
      <div className="mt-3 text-sm text-tenue">{f.tipo === 'combo' ? 'Servicios del combo (2 o más)' : f.tipo === 'precio' ? 'Servicios con este precio' : 'Aplica a (ninguno = todos)'}</div>
      <div className="mt-1 flex flex-wrap gap-2">
        {servicios.map((s) => {
          const on = f.servicios.includes(s.id);
          return <button key={s.id} aria-pressed={on} onClick={() => set('servicios', on ? f.servicios.filter((x: number) => x !== s.id) : [...f.servicios, s.id])}
            className={`rounded-full border px-3 py-1.5 text-sm ${on ? 'border-oro bg-oro/[.15]' : 'border-borde'}`}>{s.nombre} {L(s.precio_l)}</button>;
        })}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="text-sm text-tenue">Desde<input type="date" className="campo mt-1" value={f.desde} onChange={(e) => set('desde', e.target.value)} /></label>
        <label className="text-sm text-tenue">Hasta<input type="date" className="campo mt-1" value={f.hasta} onChange={(e) => set('hasta', e.target.value)} /></label>
      </div>
      <label className="mt-3 block text-sm text-tenue">Solo para clientes frecuentes: visitas previas<input className="campo mt-1" inputMode="numeric" value={f.min_visitas || ''} placeholder="0 = para todos" onChange={(e) => set('min_visitas', Number(e.target.value.replace(/\D/g, '')) || 0)} /></label>
      <label className="mt-3 block text-sm text-tenue">Condiciones (se muestran al cliente)<input className="campo mt-1" maxLength={300} value={f.condiciones} onChange={(e) => set('condiciones', e.target.value)} placeholder="No acumulable" /></label>
      <div className="mt-3"><Interruptor activo={f.activa} onCambio={(v) => set('activa', v)} etiqueta="Activa" detalle="Pausada no aparece ni se aplica." /></div>
      {f.id ? (
        <div className="mt-3 flex items-center gap-3">
          {f.foto_key && <Foto clave={f.foto_key} className="h-16 w-28 rounded-lg" />}
          <button className="btn btn-linea !min-h-11 !w-auto" onClick={() => archivo.current?.click()}>{f.foto_key ? 'Cambiar foto' : 'Agregar foto'}</button>
          {f.foto_key && <button className="text-sm text-tenue underline" onClick={async () => { await quitarFoto({ promo: f.id }); setF({ ...f, foto_key: null }); }}>Quitar</button>}
          <input ref={archivo} type="file" accept="image/*" className="hidden" onChange={foto} />
        </div>
      ) : <p className="mt-3 text-xs text-tenue">Guárdala primero para agregarle una foto.</p>}
      {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}
      <button className="btn btn-primario mt-4" disabled={f.nombre.trim().length < 2 || !f.valor} onClick={guardar}>Guardar</button>
      <button className="btn btn-linea mt-2" onClick={() => onListo()}>Volver</button>
      {f.id ? <button className="mt-3 w-full text-center text-sm text-rojo underline" onClick={() => setBorrar(true)}>Borrar promoción</button> : null}
      {borrar && <Confirmar titulo="¿Borrar la promoción?" texto={f.nombre} si="Sí, borrar" onNo={() => setBorrar(false)}
        onSi={async () => { await api(`/promociones/${f.id}`, undefined, 'DELETE').catch(() => {}); onListo('Promoción borrada.'); }} />}
    </Carta>
  );
}

// ---------------- Galería ----------------
export function GaleriaAdmin() {
  const { datos, error, recargar } = useDatos<any>('/galeria');
  const { datos: cfg } = useDatos<any>('/config');
  const [de, setDe] = useState<number | ''>('');
  const [descripcion, setDescripcion] = useState('');
  const [subiendo, setSubiendo] = useState('');
  const [fallo, setFallo] = useState('');
  const [borrar, setBorrar] = useState<any>(null);
  const archivo = useRef<HTMLInputElement>(null);
  const barberos: any[] = (cfg?.barberos ?? []).filter((x: any) => x.activo && x.atiende);
  async function subir(e: React.ChangeEvent<HTMLInputElement>) {
    const lista = [...(e.target.files ?? [])]; e.target.value = '';
    setFallo('');
    for (let i = 0; i < lista.length; i++) {
      setSubiendo(`Subiendo ${i + 1} de ${lista.length}…`);
      try { await subirFoto(lista[i], { galeria: 1, descripcion, de }); } catch (x: any) { setFallo(x.message); break; }
    }
    setSubiendo(''); setDescripcion(''); recargar();
  }
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  return (
    <div>
      <Carta>
        <h2 className="titulo text-2xl">Subir fotos de trabajos</h2>
        <input className="campo mt-3" placeholder="Descripción (opcional): fade con diseño" aria-label="Descripción" maxLength={140} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
        {barberos.length > 0 && (
          <select className="campo mt-2" aria-label="Barbero" value={de} onChange={(e) => setDe(Number(e.target.value) || '')}>
            <option value="">De la barbería</option>
            {barberos.map((x) => <option key={x.id} value={x.id}>Trabajo de {x.nombre}</option>)}
          </select>
        )}
        <button className="btn btn-primario mt-3" disabled={!!subiendo} onClick={() => archivo.current?.click()}>{subiendo || 'Elegir fotos'}</button>
        <input ref={archivo} type="file" accept="image/*" multiple className="hidden" onChange={subir} />
        <p className="mt-2 text-xs text-tenue">Puedes elegir varias. Aparecen en el inicio y en el perfil del barbero.</p>
      </Carta>
      {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}
      {!datos ? <Cargando /> : (
        <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {datos.fotos.map((f: any) => (
            <li key={f.id} className="overflow-hidden rounded-xl bg-carta">
              <Foto clave={f.foto_key} className="aspect-square w-full" />
              <div className="p-2 text-xs">
                <div className="truncate">{f.descripcion || <span className="text-tenue">Sin descripción</span>}</div>
                <div className="flex items-center justify-between text-tenue"><span className="truncate">{f.barbero ?? 'Barbería'}</span>
                  <button className="text-rojo underline" onClick={() => setBorrar(f)}>Borrar</button></div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {borrar && <Confirmar titulo="¿Borrar esta foto?" texto={borrar.descripcion || 'Se quita de la galería.'} si="Sí, borrar" onNo={() => setBorrar(null)}
        onSi={async () => { await api(`/galeria/${borrar.id}`, undefined, 'DELETE').catch(() => {}); setBorrar(null); recargar(); }} />}
    </div>
  );
}

// ---------------- Reseñas ----------------
export function Resenas() {
  const { datos, error, recargar } = useDatos<any>('/resenas');
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  if (!datos) return <Cargando />;
  const l: any[] = datos.resenas;
  const prom = l.length ? (l.reduce((s, r) => s + r.estrellas, 0) / l.length).toFixed(1) : '—';
  const porBarbero = Object.values(l.reduce((m: any, r) => { const x = (m[r.barbero] ??= { barbero: r.barbero, n: 0, s: 0 }); x.n++; x.s += r.estrellas; return m; }, {})) as any[];
  async function cambiar(r: any) { await api(`/resenas/${r.id}`, { visible: !r.visible }, 'PUT').catch(() => {}); recargar(); }
  return (
    <div>
      <div className="grid grid-cols-2 gap-2">
        <Cifra titulo="Promedio" valor={`${prom} ★`} nota={`${l.length} ${l.length === 1 ? "reseña" : "reseñas"}`} />
        <Cifra titulo="Ocultas" valor={l.filter((r) => !r.visible).length} />
      </div>
      {porBarbero.length > 0 && <Tabla cab={['Barbero', 'Reseñas', 'Promedio']} filas={porBarbero.map((x) => [x.barbero, x.n, `${(x.s / x.n).toFixed(1)} ★`])} />}
      {!l.length && <p className="mt-4 text-tenue">Cuando un cliente termine su cita puede calificar desde su pantalla.</p>}
      <ul className="mt-4 grid grid-cols-1 gap-2">
        {l.map((r) => (
          <li key={r.id} className={`rounded-2xl bg-carta p-4 ${r.visible ? '' : 'opacity-50'}`}>
            <div className="flex items-center justify-between gap-2"><span className="text-oro">{estrellas(r.estrellas)}</span><span className="text-sm text-tenue">{r.nombre_publico} · {r.barbero} · {fechaCorta(r.inicio.slice(0, 10))}</span></div>
            {r.comentario && <p className="cursiva mt-1 text-lg">“{r.comentario}”</p>}
            <button className="mt-2 text-sm underline" onClick={() => cambiar(r)}>{r.visible ? 'Ocultar del público' : 'Volver a mostrar'}</button>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---------------- Inventario ----------------
export function Inventario() {
  const { datos, error, recargar } = useDatos<any>('/inventario');
  const [editar, setEditar] = useState<any>(null);
  const [mov, setMov] = useState<any>(null);
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  if (!datos) return <Cargando />;
  return (
    <div>
      {datos.alertas.length > 0 && <Aviso>Poco stock: {datos.alertas.map((p: any) => `${p.nombre} (${p.existencia} ${p.unidad})`).join(', ')}.</Aviso>}
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Cifra titulo="Productos" valor={datos.productos.filter((p: any) => p.activo).length} />
        <Cifra titulo="Valor en bodega" valor={L(datos.valor_l)} nota="existencia × costo" />
      </div>
      <button className="btn btn-primario mt-3" onClick={() => setEditar({ nombre: '', categoria: '', unidad: 'unidades', minimo: '', costo_l: '', existencia: '', activo: true })}>+ Producto</button>
      <ul className="mt-3 grid grid-cols-1 gap-2">
        {datos.productos.map((p: any) => {
          const bajo = p.activo && p.existencia <= p.minimo;
          return (
            <li key={p.id} className={`rounded-2xl border bg-carta p-4 ${bajo ? 'border-rojo/60' : 'border-borde'} ${p.activo ? '' : 'opacity-50'}`}>
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0"><div className="display truncate text-2xl">{p.nombre}</div><div className="text-sm text-tenue">{p.categoria} · mínimo {p.minimo} · costo {L(p.costo_l)}</div></div>
                <div className={`display shrink-0 text-3xl ${bajo ? 'text-rojo' : 'text-oro'}`}>{p.existencia}<span className="ml-1 text-sm text-tenue">{p.unidad}</span></div>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
                <button className="underline" onClick={() => setMov({ p, tipo: 'compra' })}>+ Compra</button>
                <button className="underline" onClick={() => setMov({ p, tipo: 'uso' })}>− Uso</button>
                <button className="underline" onClick={() => setMov({ p, tipo: 'ajuste' })}>Contar</button>
                <button className="underline" onClick={() => setEditar({ ...p, minimo: String(p.minimo), costo_l: String(p.costo_l), activo: !!p.activo })}>Editar</button>
              </div>
            </li>
          );
        })}
      </ul>
      {datos.movimientos.length > 0 && (<>
        <h2 className="titulo mt-6 text-2xl">Movimientos</h2>
        <Tabla cab={['Producto', 'Tipo', 'Cantidad', 'Quién', 'Fecha']} filas={datos.movimientos.map((m: any) => [m.producto, m.tipo, `${m.cantidad > 0 ? '+' : ''}${m.cantidad}`, m.registrado_por, fechaCorta(new Date(Date.parse(m.creado_en) - 6 * 3600e3).toISOString().slice(0, 10))])} />
      </>)}
      {editar && <EditarProducto p={editar} onCerrar={() => { setEditar(null); recargar(); }} />}
      {mov && <Movimiento p={mov.p} tipo={mov.tipo} onCerrar={() => { setMov(null); recargar(); }} />}
    </div>
  );
}
function Modal({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label={titulo}>
      <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-borde bg-carta p-5"><h2 className="titulo text-3xl">{titulo}</h2>{children}</div>
    </div>
  );
}
function EditarProducto({ p, onCerrar }: { p: any; onCerrar: () => void }) {
  const [f, setF] = useState(p);
  const [fallo, setFallo] = useState('');
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  async function guardar() {
    try { await api('/productos', { ...f, minimo: Number(f.minimo) || 0, costo_l: Number(f.costo_l) || 0, existencia: Number(f.existencia) || 0 }); onCerrar(); } catch (x: any) { setFallo(x.message); }
  }
  return (
    <Modal titulo={f.id ? 'Editar producto' : 'Nuevo producto'}>
      <label className="mt-3 block text-sm text-tenue">Nombre<input className="campo mt-1" maxLength={60} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder="Cera mate" /></label>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <label className="text-sm text-tenue">Categoría<input className="campo mt-1" maxLength={30} value={f.categoria} onChange={(e) => set('categoria', e.target.value)} placeholder="Venta / Uso" /></label>
        <label className="text-sm text-tenue">Unidad<input className="campo mt-1" maxLength={20} value={f.unidad} onChange={(e) => set('unidad', e.target.value)} /></label>
        <label className="text-sm text-tenue">Mínimo (alerta)<input className="campo mt-1" inputMode="decimal" value={f.minimo} onChange={(e) => set('minimo', e.target.value)} /></label>
        <label className="text-sm text-tenue">Costo por unidad (L)<input className="campo mt-1" inputMode="numeric" value={f.costo_l} onChange={(e) => set('costo_l', e.target.value.replace(/\D/g, ''))} /></label>
      </div>
      {!f.id && <label className="mt-2 block text-sm text-tenue">Existencia inicial<input className="campo mt-1" inputMode="decimal" value={f.existencia} onChange={(e) => set('existencia', e.target.value)} /></label>}
      {f.id && <div className="mt-3"><Interruptor activo={f.activo} onCambio={(v) => set('activo', v)} etiqueta="Activo" /></div>}
      {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}
      <button className="btn btn-primario mt-4" onClick={guardar}>Guardar</button>
      <button className="btn btn-linea mt-2" onClick={onCerrar}>Cerrar</button>
      {f.id && <button className="mt-3 w-full text-center text-sm text-rojo underline" onClick={async () => { await api(`/productos/${f.id}`, undefined, 'DELETE').catch(() => {}); onCerrar(); }}>Borrar producto y su historial</button>}
    </Modal>
  );
}
function Movimiento({ p, tipo, onCerrar }: { p: any; tipo: 'compra' | 'uso' | 'ajuste'; onCerrar: () => void }) {
  const [cantidad, setCantidad] = useState('');
  const [costo, setCosto] = useState('');
  const [nota, setNota] = useState('');
  const [fallo, setFallo] = useState('');
  async function guardar() {
    try { await api(`/productos/${p.id}/movimiento`, { tipo, cantidad: Number(cantidad), costo_l: Number(costo) || undefined, nota: nota || undefined }); onCerrar(); } catch (x: any) { setFallo(x.message); }
  }
  const titulo = { compra: 'Registrar compra', uso: 'Registrar uso', ajuste: 'Contar existencia' }[tipo];
  return (
    <Modal titulo={titulo}>
      <p className="mt-1 text-tenue">{p.nombre} · hay {p.existencia} {p.unidad}</p>
      <label className="mt-3 block text-sm text-tenue">{tipo === 'ajuste' ? 'Cuántos hay de verdad' : 'Cantidad'}<input className="campo mt-1" inputMode="decimal" autoFocus value={cantidad} onChange={(e) => setCantidad(e.target.value)} /></label>
      {tipo === 'compra' && <label className="mt-2 block text-sm text-tenue">Costo total de la compra (L)<input className="campo mt-1" inputMode="numeric" value={costo} onChange={(e) => setCosto(e.target.value.replace(/\D/g, ''))} /></label>}
      <input className="campo mt-2" placeholder="Nota (opcional)" aria-label="Nota" maxLength={140} value={nota} onChange={(e) => setNota(e.target.value)} />
      {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}
      <button className="btn btn-primario mt-4" disabled={cantidad === ''} onClick={guardar}>Guardar</button>
      <button className="btn btn-linea mt-2" onClick={onCerrar}>Cerrar</button>
    </Modal>
  );
}

// ---------------- Reportes ----------------
export function Reportes() {
  const [per, setPer] = useState({ desde: sumarDias(hoyHN(), -29), hasta: hoyHN() });
  const { datos, error } = useDatos<any>(`/reportes?desde=${per.desde}&hasta=${per.hasta}`);
  const DIAS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  return (
    <div>
      <Periodo valor={per} onCambio={setPer} />
      <button className="btn btn-secundario mt-3 !min-h-12" onClick={() => descargar(`/reportes/citas.csv?desde=${per.desde}&hasta=${per.hasta}`, `citas-${per.desde}-a-${per.hasta}.csv`)}>Descargar citas en Excel (CSV)</button>
      {!datos ? <Cargando /> : (<>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Cifra titulo="Citas" valor={datos.total} nota={`${datos.completadas} completadas · ${datos.pendientes} por venir`} />
          <Cifra titulo="Ventas" valor={L(datos.ventas_l)} nota={`de eso, ya cobrado ${L(datos.cobrado_l)}`} />
          <Cifra titulo="Ticket promedio" valor={L(datos.ticket_promedio_l)} />
          <Cifra titulo="Clientes" valor={datos.clientes} nota={`${datos.cuentas_nuevas} cuentas nuevas`} />
          <Cifra titulo="Canceladas" valor={datos.canceladas} />
          <Cifra titulo="No asistieron" valor={datos.no_asistio} />
        </div>
        <h2 className="titulo mt-6 text-2xl">Servicios más pedidos</h2>
        <Tabla cab={['Servicio', 'Veces', 'Ingresos']} filas={datos.servicios.map((s: any) => [s.servicio, s.cantidad, L(s.ingresos_l)])} />
        <h2 className="titulo mt-6 text-2xl">Barberos</h2>
        <Tabla cab={['Barbero', 'Reservas', 'Completadas', 'No asist.', 'Ventas', '★']} filas={datos.barberos.map((b: any) => [b.barbero, b.reservas, b.completadas, b.no_asistio, L(b.ventas_l), b.promedio ?? '—'])} />
        <h2 className="titulo mt-6 text-2xl">Clientes frecuentes</h2>
        <Tabla cab={['Cliente', 'Visitas', 'Gastado', 'Última']} filas={datos.frecuentes.map((c: any) => [c.nombre, c.visitas, L(c.gastado_l), fechaCorta(c.ultima.slice(0, 10))])} />
        <h2 className="titulo mt-6 text-2xl">Ventas por día</h2>
        <Barras datos={datos.por_dia} etiqueta={(x) => fechaCorta(x.fecha)} valor={(x) => x.ventas_l} formato={L} />
        <h2 className="titulo mt-6 text-2xl">Horas con más citas</h2>
        <Barras datos={datos.por_hora} etiqueta={(x) => hora12(`${x.hora}:00`)} valor={(x) => x.cantidad} />
        <h2 className="titulo mt-6 text-2xl">Días con más citas</h2>
        <Barras datos={[1, 2, 3, 4, 5, 6, 0].map((d) => datos.por_dia_semana.find((x: any) => x.dia === d))} etiqueta={(x) => DIAS[x.dia]} valor={(x) => x.cantidad} />
      </>)}
    </div>
  );
}

// ---------------- Cuentas de clientes ----------------
export function CuentasClientes() {
  const { datos, error } = useDatos<any>('/cuentas');
  const [clave, setClave] = useState<{ nombre: string; clave: string } | null>(null);
  const [pedir, setPedir] = useState<any>(null);
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  if (!datos) return <Cargando />;
  return (
    <div>
      <h2 className="titulo text-2xl">{datos.cuentas.length} cuentas de clientes</h2>
      <p className="mt-1 text-sm text-tenue">Si un cliente olvidó su contraseña y no tiene correo, dale una temporal; la cambia al entrar.</p>
      {clave && <div className="mt-3"><Aviso tono="verde">Contraseña temporal de {clave.nombre}: <b className="tracking-widest">{clave.clave}</b>. Dísela en persona o por WhatsApp.</Aviso></div>}
      <ul className="mt-3 grid grid-cols-1 gap-1.5">
        {datos.cuentas.map((u: any) => (
          <li key={u.id} className="flex items-center justify-between gap-3 rounded-xl bg-carta px-4 py-2.5 text-sm">
            <div className="min-w-0"><div className="truncate font-semibold">{u.nombre}</div>
              <div className="truncate text-tenue">+{u.telefono}{u.email ? ` · ${u.email}` : ''} · {u.citas} {u.citas === 1 ? 'cita' : 'citas'}{u.favorito ? ` · ★ ${u.favorito}` : ''}</div></div>
            <button className="shrink-0 underline" onClick={() => setPedir(u)}>Clave temporal</button>
          </li>
        ))}
      </ul>
      {pedir && <Confirmar titulo="¿Dar contraseña temporal?" texto={`${pedir.nombre} tendrá que entrar con la nueva contraseña.`} si="Sí, generar" onNo={() => setPedir(null)}
        onSi={async () => { const u = pedir; setPedir(null); try { const r = await api(`/cuentas/${u.id}/clave`, {}); setClave({ nombre: u.nombre, clave: r.clave }); } catch (x: any) { alert(x.message); } }} />}
    </div>
  );
}

/** Ficha de un cliente: su cuenta, próximas citas, historial y pagos. */
export function FichaCliente({ id, onCerrar }: { id: number; onCerrar: () => void }) {
  const { datos, error } = useDatos<any>(`/clientes/${id}`);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Cliente">
      <div className="max-h-[92dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-borde bg-carta p-5">
        {error ? <Aviso>{error.message}</Aviso> : !datos ? <Cargando /> : (<>
          <h2 className="titulo text-3xl">{datos.cliente.nombre}</h2>
          <p className="text-tenue">{datos.cliente.telefono ? `+${datos.cliente.telefono}` : 'Sin teléfono'} · {datos.cliente.visitas} {datos.cliente.visitas === 1 ? 'visita' : 'visitas'} · faltó {datos.cliente.no_llegadas}</p>
          {datos.cuenta && <p className="mt-1 text-sm text-oro">Tiene cuenta{datos.cuenta.email ? ` · ${datos.cuenta.email}` : ''}</p>}
          {datos.proximas.length > 0 && (<><h3 className="etiqueta mt-4">Próximas</h3>
            <ul className="mt-1 grid grid-cols-1 gap-1 text-sm">{datos.proximas.map((c: any) => <li key={c.id}>{fechaCorta(c.inicio.slice(0, 10))} {hora12(c.inicio.slice(11))} · {serviciosTexto(c.servicios)} · {c.barbero}</li>)}</ul></>)}
          <h3 className="etiqueta mt-4">Historial</h3>
          <ul className="mt-1 grid grid-cols-1 gap-1 text-sm">
            {datos.historial.map((c: any) => (
              <li key={c.id} className="flex justify-between gap-2"><span className="truncate">{fechaCorta(c.inicio.slice(0, 10))} · {serviciosTexto(c.servicios)} · {c.barbero} · <span className="text-tenue">{c.estado}</span></span><span className="shrink-0">{L(c.total_l)}</span></li>
            ))}
          </ul>
          {datos.pagos.length > 0 && (<><h3 className="etiqueta mt-4">Pagos</h3>
            <ul className="mt-1 grid grid-cols-1 gap-1 text-sm">{datos.pagos.map((p: any) => <li key={p.id} className="flex justify-between"><span>{fechaCorta(p.fecha.slice(0, 10))} · {METODOS[p.metodo]} · {p.codigo}</span><span>{p.tipo === 'devolucion' ? '−' : ''}{L(p.monto_l)}</span></li>)}</ul></>)}
        </>)}
        <button className="btn btn-linea mt-4" onClick={onCerrar}>Cerrar</button>
      </div>
    </div>
  );
}

// ---------------- Seguridad: historial de cambios y respaldo ----------------
export function Seguridad() {
  const [antes, setAntes] = useState<number | null>(null);
  const { datos, error } = useDatos<any>(`/auditoria${antes ? `?antes=${antes}` : ''}`);
  const cuando = (iso: string) => new Date(iso).toLocaleString('es-HN', { timeZone: 'America/Tegucigalpa', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
  return (
    <div>
      <Carta>
        <h2 className="titulo text-2xl">Respaldo</h2>
        <p className="mt-1 text-sm text-tenue">Descarga una copia de todo (citas, clientes, pagos, configuración) en un archivo. Guárdalo en tu correo o en la nube. No incluye contraseñas ni PIN.</p>
        <button className="btn btn-secundario mt-3 !min-h-12" onClick={() => descargar('/respaldo', `respaldo-olimpo-${hoyHN()}.json`)}>Descargar respaldo</button>
      </Carta>
      <h2 className="titulo mt-6 text-2xl">Historial de cambios</h2>
      <p className="mt-1 text-sm text-tenue">Quién cambió qué: precios, horarios, citas, cobros, permisos.</p>
      {error && !datos ? <Aviso>{error.message}</Aviso> : !datos ? <Cargando /> : (<>
        {!datos.cambios.length && <p className="mt-2 text-tenue">Sin cambios registrados.</p>}
        <ul className="mt-2 grid grid-cols-1 gap-1.5">
          {datos.cambios.map((x: any) => (
            <li key={x.id} className="rounded-xl bg-carta px-4 py-2.5 text-sm">
              <div><b>{x.quien}</b> · {x.accion}</div>
              <div className="text-tenue">{cuando(x.creado_en)}{x.detalle ? ` · ${x.detalle}` : ''}</div>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex gap-2">
          {antes && <button className="btn btn-linea !min-h-11" onClick={() => setAntes(null)}>Más recientes</button>}
          {datos.cambios.length >= 100 && <button className="btn btn-linea !min-h-11" onClick={() => setAntes(datos.cambios[datos.cambios.length - 1].id)}>Más antiguos</button>}
        </div>
      </>)}
    </div>
  );
}
