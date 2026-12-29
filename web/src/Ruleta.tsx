// Ruleta de premios. El barbero decide a quién darle un giro (al terminar el corte) y el cliente
// la gira en el teléfono del barbero. El servidor sortea el premio; aquí solo se anima.
import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { Cifra } from './Personal';
import { Aviso, Cargando, Carta, Confirmar, Interruptor, useDatos } from './ui';

export type Casilla = { id: number; nombre: string; peso: number; es_premio: number };

/** Qué tan fácil sale cada casilla. El número es su peso en el sorteo. */
export const FACILIDAD: [number, string][] = [[40, 'Muy fácil'], [20, 'Fácil'], [10, 'Normal'], [4, 'Difícil'], [1, 'Muy difícil']];
const facilidadDe = (peso: number) => FACILIDAD.reduce((a, b) => (Math.abs(b[0] - peso) < Math.abs(a[0] - peso) ? b : a))[1];
const COLORES = [['#c9a96a', '#0a0a0a'], ['#1c1a18', '#f2ece0'], ['#f2ece0', '#0a0a0a'], ['#3a332a', '#f2ece0']];
const corto = (t: string) => (t.length > 16 ? t.slice(0, 15) + '…' : t);
const punto = (r: number, grados: number) => [r * Math.sin((grados * Math.PI) / 180), -r * Math.cos((grados * Math.PI) / 180)];

/** Rebanadas proporcionales a la probabilidad: lo difícil se ve chiquito. */
function rebanadas(l: Casilla[]) {
  const total = l.reduce((s, x) => s + x.peso, 0) || 1;
  let acc = 0;
  return l.map((x, i) => {
    const a0 = acc, a1 = acc + (x.peso / total) * 360;
    acc = a1;
    // Dos vecinas del mismo color se distinguen; la última no repite el color de la primera
    let color = COLORES[i % COLORES.length];
    if (i === l.length - 1 && i % COLORES.length === 0 && i > 0) color = COLORES[1];
    return { ...x, a0, a1, color, pct: (x.peso / total) * 100 };
  });
}

export function Rueda({ casillas, giro = 0, duracion = 0, onFin, className = '' }: {
  casillas: Casilla[]; giro?: number; duracion?: number; onFin?: () => void; className?: string;
}) {
  const rs = rebanadas(casillas);
  return (
    <div className={`relative mx-auto aspect-square w-full max-w-[22rem] ${className}`}>
      <svg viewBox="-112 -112 224 224" className="h-full w-full drop-shadow-[0_10px_30px_rgba(201,169,106,.18)]" role="img"
        aria-label={`Ruleta con ${casillas.length} casillas: ${casillas.map((c) => c.nombre).join(', ')}`}>
        <circle r="110" fill="#0a0a0a" stroke="#c9a96a" strokeWidth="3" />
        <g style={{ transform: `rotate(${giro}deg)`, transition: duracion ? `transform ${duracion}ms cubic-bezier(.12,.72,.1,1)` : 'none' }}
          onTransitionEnd={onFin}>
          {rs.map((s) => {
            const [x0, y0] = punto(100, s.a0), [x1, y1] = punto(100, s.a1);
            const mitad = (s.a0 + s.a1) / 2, ancho = s.a1 - s.a0;
            const letra = Math.min(9, Math.max(5.5, ((ancho * Math.PI) / 180) * 55 * 0.75));
            const forma = rs.length === 1 ? <circle r="100" fill={s.color[0]} />
              : <path d={`M0 0 L${x0} ${y0} A100 100 0 ${ancho > 180 ? 1 : 0} 1 ${x1} ${y1} Z`} fill={s.color[0]} stroke="#0a0a0a" strokeWidth=".6" />;
            return (
              <g key={s.id}>
                {forma}
                <g transform={`rotate(${mitad})`}>
                  {ancho >= 11
                    // Todos los textos en el mismo sentido: la rueda gira y el ganador siempre queda arriba
                    ? <text transform="rotate(-90)" x="92" y="0" textAnchor="end" dominantBaseline="central" fill={s.color[1]}
                        style={{ font: `600 ${letra}px Jost, system-ui, sans-serif`, letterSpacing: '.04em' }}>{corto(s.nombre)}</text>
                    : <text x="0" y="-86" textAnchor="middle" dominantBaseline="central" fill={s.color[1]} style={{ font: '700 8px Jost, system-ui' }}>★</text>}
                </g>
              </g>
            );
          })}
        </g>
        {/* Focos alrededor */}
        {Array.from({ length: 24 }, (_, i) => { const [x, y] = punto(105.5, i * 15); return <circle key={i} cx={x} cy={y} r="1.9" fill={i % 2 ? '#f2ece0' : '#c9a96a'} />; })}
        {/* Centro */}
        <circle r="17" fill="#0a0a0a" stroke="#c9a96a" strokeWidth="2" />
        <text textAnchor="middle" dominantBaseline="central" fill="#c9a96a" style={{ font: '600 15px "Cormorant Garamond", Georgia, serif' }}>O</text>
      </svg>
      {/* Flecha que marca el premio */}
      <svg viewBox="0 0 24 30" className="absolute left-1/2 top-[-.4rem] w-8 -translate-x-1/2 drop-shadow" aria-hidden="true">
        <path d="M2 2 H22 L12 28 Z" fill="#f2ece0" stroke="#0a0a0a" strokeWidth="2" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

/** Lista de colores para saber qué casilla es cuál (las chiquitas no llevan texto). */
export function Leyenda({ casillas, porcentaje = false }: { casillas: Casilla[]; porcentaje?: boolean }) {
  return (
    <ul className="mt-3 grid grid-cols-1 gap-1.5 text-sm">
      {rebanadas(casillas).map((s) => (
        <li key={s.id} className="flex items-center gap-2">
          <span className="h-3.5 w-3.5 shrink-0 rounded-full border border-borde" style={{ background: s.color[0] }} />
          <span className={`min-w-0 flex-1 ${s.es_premio ? '' : 'text-tenue'}`}>{s.nombre}</span>
          {porcentaje && <span className="text-tenue">{s.pct < 1 ? s.pct.toFixed(1) : Math.round(s.pct)}%</span>}
        </li>
      ))}
    </ul>
  );
}

function Confeti() {
  const piezas = useRef(Array.from({ length: 46 }, (_, i) => ({
    left: Math.random() * 100, delay: Math.random() * 0.9, dur: 2.2 + Math.random() * 1.6, rot: Math.random() * 360,
    color: ['#c9a96a', '#f2ece0', '#e7cf98', '#8a7244'][i % 4], w: 5 + Math.random() * 5,
  }))).current;
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      {piezas.map((p, i) => (
        <span key={i} className="confeti" style={{ left: `${p.left}%`, width: p.w, height: p.w * 1.6, background: p.color,
          animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, transform: `rotate(${p.rot}deg)` }} />
      ))}
    </div>
  );
}

type Giro = { id?: number; premio: string; es_premio: number };

/** Pantalla completa para que el cliente gire en el teléfono del barbero. */
export function GirarRuleta({ cita, onCerrar }: { cita: { id: number; nombre: string }; onCerrar: (cambio: boolean) => void }) {
  const { datos, error } = useDatos<any>('/ruleta');
  const [casillas, setCasillas] = useState<Casilla[] | null>(null);
  const [giro, setGiro] = useState(0);
  const [fase, setFase] = useState<'listo' | 'girando' | 'fin'>('listo');
  const [resultado, setResultado] = useState<Giro | null>(null);
  const [fallo, setFallo] = useState('');
  const [entregado, setEntregado] = useState(false);
  const reloj = useRef<number>();
  const lento = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const DUR = lento ? 1200 : 5600;
  const nombre = cita.nombre.split(' ')[0];
  const lista = casillas ?? datos?.casillas ?? [];
  useEffect(() => () => window.clearTimeout(reloj.current), []);

  async function girar() {
    setFallo(''); setFase('girando');
    try {
      const r = await api(`/citas/${cita.id}/ruleta`, {});
      const l: Casilla[] = r.casillas;
      setCasillas(l);
      const s = rebanadas(l).find((x) => x.id === r.giro.premio_id)!;
      // Cae en un punto al azar dentro de la casilla ganadora, sin rozar los bordes
      const margen = Math.min(4, (s.a1 - s.a0) * 0.2);
      const destino = s.a0 + margen + Math.random() * (s.a1 - s.a0 - 2 * margen);
      const base = giro - (giro % 360);
      setGiro(base + 360 * (lento ? 2 : 7) + (360 - destino));
      setResultado(r.giro);
      reloj.current = window.setTimeout(terminar, DUR + 400);
    } catch (e: any) {
      setFase('listo');
      setFallo(e.message);
    }
  }
  function terminar() {
    window.clearTimeout(reloj.current);
    setFase((f) => { if (f === 'girando') navigator.vibrate?.([60, 40, 120]); return 'fin'; });
  }
  async function marcarEntregado() {
    if (!resultado?.id) return;
    try { await api(`/ruleta/giros/${resultado.id}/entregado`, {}); setEntregado(true); } catch (e: any) { setFallo(e.message); }
  }

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-fondo" role="dialog" aria-modal="true" aria-label="Ruleta de premios">
      <div className="relative mx-auto flex min-h-full max-w-md flex-col px-5 pb-8 pt-6">
        <div className="flex items-center justify-between">
          <span className="etiqueta">Ruleta de premios</span>
          {fase !== 'girando' && <button className="text-sm text-tenue underline" onClick={() => onCerrar(!!resultado)}>{fase === 'fin' ? 'Cerrar' : 'Ahora no'}</button>}
        </div>
        <h2 className="titulo mt-3 text-center text-4xl">{fase === 'fin' ? (resultado?.es_premio ? '¡Ganaste!' : '¡Casi!') : <>¡Suerte, <span className="cursiva normal-case">{nombre}</span>!</>}</h2>
        {fase !== 'fin' && <p className="mt-1 text-center text-tenue">Toca el botón y mira dónde para la flecha.</p>}
        {error && !datos && <div className="mt-6"><Aviso>{error.message}</Aviso></div>}
        {!datos && !error && <Cargando />}
        {datos && (<>
          <div className="mt-6"><Rueda casillas={lista} giro={giro} duracion={fase === 'listo' ? 0 : DUR} onFin={terminar} /></div>
          {fallo && <div className="mt-4"><Aviso>{fallo}</Aviso></div>}
          {fase !== 'fin' ? (
            <button className="btn btn-primario mt-8 !min-h-20 !text-2xl" disabled={fase === 'girando' || lista.length < 2} onClick={girar}>
              {fase === 'girando' ? 'Girando…' : 'Girar'}</button>
          ) : resultado && (
            <div className="mt-6 text-center">
              {resultado.es_premio ? (<>
                <div className="display text-5xl text-oro">{resultado.premio}</div>
                <p className="mt-2 text-tenue">Queda guardado en la cita de {nombre}.</p>
                {entregado ? <div className="mt-5"><Aviso tono="verde">Premio entregado.</Aviso></div>
                  : <button className="btn btn-secundario mt-5" onClick={marcarEntregado}>Ya se lo entregué</button>}
              </>) : (<>
                <div className="display text-4xl">{resultado.premio}</div>
                <p className="mt-2 text-tenue">Esta vez no tocó premio. ¡Suerte en tu próxima visita!</p>
              </>)}
              <button className="btn btn-primario mt-3" onClick={() => onCerrar(true)}>Listo</button>
            </div>
          )}
        </>)}
        {fase === 'fin' && resultado?.es_premio ? <Confeti /> : null}
      </div>
    </div>
  );
}

/** Lo que se ve de la ruleta en una cita del personal: botón para darla o el premio que ganó. */
export function PremioCita({ c, activa, onGirar, onCambio, grande = false }: {
  c: any; activa: boolean; onGirar: () => void; onCambio: () => void; grande?: boolean;
}) {
  const [ocupado, setOcupado] = useState(false);
  if (c.ruleta_id) {
    if (!c.ruleta_es_premio) return <div className={`${grande ? 'mt-3 text-base' : 'text-sm'} text-tenue`}>Ruleta: no le tocó premio.</div>;
    const cambiar = async () => { setOcupado(true); await api(`/ruleta/giros/${c.ruleta_id}/entregado`, { entregado: !c.ruleta_entregado }).catch(() => {}); setOcupado(false); onCambio(); };
    return (
      <div className={`${grande ? 'mt-3 rounded-xl border border-oro/50 bg-oro/[.08] px-4 py-3 text-base' : 'text-sm'}`}>
        <span className="text-oro">Ganó en la ruleta: <b>{c.ruleta_premio}</b></span>
        {c.ruleta_entregado ? <span className="text-verde"> · ✓ Entregado</span>
          : <> · <button className="font-semibold underline" disabled={ocupado} onClick={cambiar}>Marcar entregado</button></>}
      </div>
    );
  }
  if (!activa || !['en_atencion', 'terminada'].includes(c.estado)) return null;
  return grande
    ? <button className="btn btn-secundario mt-3 !border-oro !text-oro" onClick={onGirar}>Dar ruleta de premios</button>
    : <button className="text-sm font-semibold text-oro underline" onClick={onGirar}>Dar ruleta</button>;
}

const VACIA = { nombre: '', peso: 10, es_premio: true, limite: '', activo: true };

/** Panel del dueño: encender la ruleta, elegir premios y qué tan fácil sale cada uno, y ver quién ganó. */
export function RuletaAdmin() {
  const { datos, error, recargar } = useDatos<any>('/ruleta');
  const [editar, setEditar] = useState<any>(null);
  const [msj, setMsj] = useState('');
  const [fallo, setFallo] = useState('');
  const [ocupado, setOcupado] = useState(false);
  if (error && !datos) return <Aviso>{error.message}</Aviso>;
  if (!datos) return <Cargando />;
  const premios: any[] = datos.premios;
  const casillas: Casilla[] = datos.casillas;
  const total = casillas.reduce((s, x) => s + x.peso, 0) || 1;
  const giros: any[] = datos.giros;
  const pendientes = giros.filter((g) => g.es_premio && !g.entregado_en);

  async function encender(v: boolean) {
    setFallo(''); setMsj('');
    try { await api('/ruleta', { activa: v }, 'PUT'); setMsj(v ? 'Ruleta encendida. Ya puedes darla desde la agenda.' : 'Ruleta apagada.'); recargar(); }
    catch (e: any) { setFallo(e.message); }
  }
  async function ejemplo() {
    setOcupado(true); setFallo('');
    try {
      for (const p of [
        { nombre: 'Corte gratis', peso: 1 }, { nombre: 'Barba gratis', peso: 4 }, { nombre: 'Cejas gratis', peso: 10 },
        { nombre: 'Sigue intentando', peso: 40, es_premio: false },
      ]) await api('/ruleta/premios', p);
      setMsj('Listo: puse un ejemplo. Cámbialo a tu gusto y luego enciende la ruleta.');
      recargar();
    } catch (e: any) { setFallo(e.message); } finally { setOcupado(false); }
  }
  async function entregar(g: any) {
    await api(`/ruleta/giros/${g.id}/entregado`, { entregado: !g.entregado_en }).catch((e) => setFallo(e.message));
    recargar();
  }

  return (
    <div>
      <Carta>
        <Interruptor activo={datos.activa} onCambio={encender} etiqueta="Ruleta de premios"
          detalle={datos.activa ? 'Encendida: en cada cita aparece «Dar ruleta».' : 'Apagada: nadie puede darla y no aparece en la página.'} />
        <p className="mt-3 text-sm text-tenue">Tú decides a quién premiar. Cuando termines un corte, toca <b className="text-crema">Dar ruleta</b> en la cita y pásale el teléfono al cliente para que gire. Cada cita puede girar una sola vez y el premio queda guardado en su cita.</p>
      </Carta>
      {msj && <div className="mt-3"><Aviso tono="verde">{msj}</Aviso></div>}
      {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}

      {casillas.length >= 2 && (
        <div className="mt-5">
          <Rueda casillas={casillas} className="max-w-[17rem]" />
          <p className="mt-2 text-center text-xs text-tenue">Cada casilla ocupa lo que vale su probabilidad: los premios difíciles se ven chiquitos.</p>
        </div>
      )}

      <h2 className="titulo mt-6 text-3xl">Casillas</h2>
      {!premios.length && (
        <div className="mt-2">
          <p className="text-tenue">Aún no hay premios. Agrega los tuyos o empieza con un ejemplo y lo cambias.</p>
          <button className="btn btn-linea mt-3" disabled={ocupado} onClick={ejemplo}>Empezar con un ejemplo</button>
        </div>
      )}
      <ul className="mt-3 grid grid-cols-1 gap-2">
        {premios.map((p) => {
          const agotado = p.limite !== null && p.ganados >= p.limite;
          const sale = p.activo && !agotado ? casillas.find((x) => x.id === p.id) : null;
          const pct = sale ? (sale.peso / total) * 100 : 0;
          return (
            <li key={p.id}>
              <button className={`w-full rounded-xl border bg-carta p-3 text-left ${sale ? 'border-borde' : 'border-borde/50 opacity-60'}`}
                onClick={() => setEditar({ ...p, es_premio: !!p.es_premio, activo: !!p.activo, limite: p.limite ?? '' })}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className={`text-lg ${p.es_premio ? '' : 'text-tenue'}`}>{p.nombre}</span>
                  <span className="shrink-0 text-sm text-oro">{sale ? `${pct < 1 ? pct.toFixed(1) : Math.round(pct)}%` : !p.activo ? 'Apagada' : 'Agotado'}</span>
                </div>
                <div className="text-sm text-tenue">
                  {[facilidadDe(p.peso), sale ? `sale 1 de cada ${Math.max(1, Math.round(100 / pct))} giros` : '',
                    p.es_premio ? (p.limite !== null ? `${p.ganados} de ${p.limite} regalados` : `${p.ganados} regalados · sin límite`) : 'sin premio'].filter(Boolean).join(' · ')}
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button className="btn btn-primario !min-h-12 !text-sm" onClick={() => setEditar({ ...VACIA })}>+ Premio</button>
        <button className="btn btn-linea !min-h-12 !text-sm" onClick={() => setEditar({ ...VACIA, nombre: 'Sigue intentando', peso: 20, es_premio: false })}>+ Casilla sin premio</button>
      </div>

      <h2 className="titulo mt-8 text-3xl">Premios ganados</h2>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <Cifra titulo="Giros" valor={giros.length} nota={giros.length ? `${giros.filter((g) => g.es_premio).length} con premio` : undefined} />
        <Cifra titulo="Por entregar" valor={pendientes.length} />
      </div>
      {!giros.length && <p className="mt-3 text-tenue">Todavía nadie ha girado.</p>}
      <ul className="mt-3 grid grid-cols-1 gap-2">
        {giros.map((g) => (
          <li key={g.id} className="rounded-xl border border-borde bg-carta p-3">
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{g.nombre}</span>
              <span className="shrink-0 text-xs text-tenue">{fechaHN(g.creado_en)}</span>
            </div>
            <div className={g.es_premio ? 'text-oro' : 'text-tenue'}>{g.es_premio ? g.premio : `${g.premio} (sin premio)`}</div>
            <div className="mt-1 flex flex-wrap gap-x-3 text-sm text-tenue">
              <span>Cita {g.codigo}{g.autorizo ? ` · la dio ${g.autorizo}` : ''}</span>
              {g.es_premio ? (g.entregado_en
                ? <span className="text-verde">✓ Entregado <button className="text-tenue underline" onClick={() => entregar(g)}>deshacer</button></span>
                : <button className="font-semibold text-crema underline" onClick={() => entregar(g)}>Marcar entregado</button>) : null}
            </div>
          </li>
        ))}
      </ul>
      {editar && <EditarCasilla p={editar} onCerrar={(m) => { setEditar(null); if (m) setMsj(m); recargar(); }} />}
    </div>
  );
}

const fechaHN = (utc: string) => {
  const d = new Date(Date.parse(utc) - 6 * 3600e3).toISOString();
  const h = Number(d.slice(11, 13));
  return `${Number(d.slice(8, 10))}/${Number(d.slice(5, 7))} · ${h % 12 || 12}:${d.slice(14, 16)} ${h < 12 ? 'a. m.' : 'p. m.'}`;
};

function EditarCasilla({ p, onCerrar }: { p: any; onCerrar: (msj?: string) => void }) {
  const [f, setF] = useState(p);
  const [fallo, setFallo] = useState('');
  const [borrar, setBorrar] = useState(false);
  const set = (k: string, v: unknown) => setF({ ...f, [k]: v });
  async function guardar() {
    setFallo('');
    try {
      await api('/ruleta/premios', { ...f, limite: f.es_premio && String(f.limite).trim() !== '' ? Number(f.limite) : null });
      onCerrar(f.id ? 'Casilla guardada.' : 'Casilla agregada.');
    } catch (e: any) { setFallo(e.message); }
  }
  const elegido = FACILIDAD.some(([v]) => v === f.peso) ? f.peso : FACILIDAD.reduce((a, b) => (Math.abs(b[0] - f.peso) < Math.abs(a[0] - f.peso) ? b : a))[0];
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 p-3 sm:items-center" role="dialog" aria-modal="true" aria-label="Casilla de la ruleta">
      <div className="max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl border border-borde bg-carta p-5">
        <h2 className="titulo text-3xl">{f.id ? 'Editar casilla' : f.es_premio ? 'Nuevo premio' : 'Casilla sin premio'}</h2>
        <label className="mt-3 block text-sm text-tenue">{f.es_premio ? 'Premio' : 'Texto de la casilla'}
          <input className="campo mt-1" maxLength={40} value={f.nombre} onChange={(e) => set('nombre', e.target.value)} placeholder={f.es_premio ? 'Cejas gratis' : 'Sigue intentando'} />
        </label>
        <div className="mt-4 text-sm text-tenue">¿Qué tan fácil sale?</div>
        <div className="mt-1 grid grid-cols-1 gap-1.5">
          {FACILIDAD.map(([v, t]) => (
            <button key={v} aria-pressed={elegido === v} onClick={() => set('peso', v)}
              className={`rounded-xl border px-3 py-2.5 text-left ${elegido === v ? 'border-oro bg-oro/[.12]' : 'border-borde text-tenue'}`}>{t}</button>
          ))}
        </div>
        <label className="mt-4 flex items-center gap-3 text-base">
          <input type="checkbox" className="h-5 w-5 accent-[#c9a96a]" checked={!f.es_premio} onChange={(e) => set('es_premio', !e.target.checked)} />
          Esta casilla no tiene premio
        </label>
        {f.es_premio && (
          <label className="mt-3 block text-sm text-tenue">¿Cuántos puedes regalar en total? (vacío = sin límite)
            <input className="campo mt-1" inputMode="numeric" value={f.limite} placeholder="Sin límite" onChange={(e) => set('limite', e.target.value.replace(/\D/g, '').slice(0, 5))} />
            <span className="mt-1 block text-xs">Al llegar al límite, la casilla deja de salir sola.</span>
          </label>
        )}
        {f.id ? <div className="mt-3"><Interruptor activo={f.activo} onCambio={(v) => set('activo', v)} etiqueta="Activa" detalle="Apagada no aparece en la ruleta." /></div> : null}
        {fallo && <div className="mt-3"><Aviso>{fallo}</Aviso></div>}
        <button className="btn btn-primario mt-4" disabled={f.nombre.trim().length < 2} onClick={guardar}>Guardar</button>
        <button className="btn btn-linea mt-2" onClick={() => onCerrar()}>Volver</button>
        {f.id ? <button className="mt-3 w-full text-center text-sm text-rojo underline" onClick={() => setBorrar(true)}>Quitar casilla</button> : null}
      </div>
      {borrar && <Confirmar titulo="¿Quitar la casilla?" texto={`${f.nombre}. Si alguien ya la ganó, se apaga para guardar el historial.`} si="Sí, quitar" onNo={() => setBorrar(false)}
        onSi={async () => { const r = await api(`/ruleta/premios/${f.id}`, undefined, 'DELETE').catch(() => null); onCerrar(r?.apagada ? 'Casilla apagada (ya tenía ganadores).' : 'Casilla quitada.'); }} />}
    </div>
  );
}
