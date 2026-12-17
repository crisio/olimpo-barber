import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { ErrorApi, L, METODOS, api, cuenta, metodosDe, diaTexto, dispositivo, duracion, memoria, minutosEntre, rangoTexto, telLocal } from '../api';
import { Aviso, Cargando, Logo, Pagina, SelectorHora, useDatos } from '../ui';
import { Foto, Nota, Retrato } from '../catalogo';
import { mejorPromo } from '../promos';

const SITEKEY = import.meta.env.VITE_TURNSTILE_SITEKEY as string | undefined;

function Turnstile({ onToken }: { onToken: (t: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!SITEKEY) return;
    const pintar = () => (window as any).turnstile?.render(ref.current, { sitekey: SITEKEY, theme: 'dark', callback: onToken });
    if ((window as any).turnstile) { pintar(); return; }
    const s = document.createElement('script');
    s.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    s.async = true; s.onload = pintar;
    document.head.appendChild(s);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return SITEKEY ? <div ref={ref} className="mt-4 flex justify-center" /> : null;
}

export default function Agendar() {
  const nav = useNavigate();
  const { datos } = useDatos<any>('/barberia');
  const conCuenta = !!cuenta.leer();
  const { datos: mia, error: sinCuenta } = useDatos<any>(conCuenta ? '/cuenta' : null);
  const [params] = useSearchParams();
  const [paso, setPaso] = useState(1);
  const [nombre, setNombre] = useState(memoria.leer('ty_nombre') ?? '');
  const [tel, setTel] = useState('');
  const [servicios, setServicios] = useState<number[]>(() => (params.get('servicios') ?? '').split(',').map(Number).filter(Boolean));
  const [opciones, setOpciones] = useState<Record<number, string>>({});
  const [barbero, setBarbero] = useState<number | null>(Number(params.get('barbero')) || null);
  const [inicio, setInicio] = useState<string | null>(null);
  const [fin, setFin] = useState<string | null>(null);
  const [notas, setNotas] = useState('');
  const [metodo, setMetodo] = useState<string | null>(null);
  const [ts, setTs] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { window.scrollTo(0, 0); setError(''); }, [paso]);
  // Con cuenta, sus datos ya están: nombre, teléfono y barbero favorito
  useEffect(() => {
    const cu = mia?.cuenta;
    if (!cu) return;
    setNombre((n) => n || cu.nombre);
    setTel((t) => t || telLocal(cu.telefono));
    if (!params.get('barbero') && cu.barbero_favorito) setBarbero(cu.barbero_favorito);
  }, [mia]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (sinCuenta && (sinCuenta as any).estado === 401) cuenta.guardar(null); }, [sinCuenta]);

  if (!datos) return <Pagina><Logo /><Cargando /></Pagina>;
  const { barberia: b, ahora } = datos;
  const catalogo: any[] = datos.servicios;
  const elegidos = catalogo.filter((s) => servicios.includes(s.id) && s.disponible !== 0);
  // Solo los barberos que hacen todos los servicios elegidos (sin lista = todos los hacen)
  const barberos = (datos.barberos as any[]).filter((x) => elegidos.every((s) => !Array.isArray(s.barberos) || !s.barberos.length || s.barberos.includes(x.id)));
  if (barbero && datos.barberos.length && !barberos.some((x) => x.id === barbero)) setBarbero(null);
  const subtotal = elegidos.reduce((t: number, s: any) => t + s.precio_l, 0);
  const fecha = (inicio ?? ahora).slice(0, 10);
  const promo = elegidos.length ? mejorPromo(datos.promociones ?? [], elegidos, fecha, mia?.visitas ?? 0) : null;
  const total = subtotal - (promo?.descuento_l ?? 0);
  const faltaOpcion = elegidos.find((s) => s.opciones?.length && !opciones[s.id]);
  const telOk = tel.replace(/\D/g, '').length === 0 || tel.replace(/\D/g, '').length === 8;
  const nombreBarbero = barbero ? barberos.find((x: any) => x.id === barbero)?.nombre : 'Cualquier barbero';
  const metodos = metodosDe(b);
  const v6 = (datos.version ?? 0) >= 6; // pago, notas y cuentas llegan con la API nueva
  // Si el negocio decide la duración por servicio, se muestra lo que tarda cada uno (cuando la tiene)
  const porServicio = !!b.duracion_por_servicio;
  const minutosElegidos = porServicio && elegidos.length && elegidos.every((s: any) => s.duracion_min)
    ? elegidos.reduce((t: number, s: any) => t + s.duracion_min, 0) : 0;
  const elegirHora = (i: string | null, f?: string | null) => { setInicio(i); setFin(i ? f ?? null : null); };
  const nombreServicio = (s: any) => (opciones[s.id] ? `${s.nombre} (${opciones[s.id]})` : s.nombre);

  async function confirmar() {
    setEnviando(true); setError('');
    try {
      const r = await api('/citas', {
        nombre, telefono: tel || undefined, servicios: elegidos.map((s) => s.id), opciones, barbero_id: barbero, inicio,
        notas: notas.trim() || undefined, metodo_pago: metodo ?? undefined, dispositivo: dispositivo(), turnstile: ts,
      });
      memoria.guardar('ty_cita', r.codigo); memoria.guardar('ty_nombre', nombre);
      nav(`/c/${r.codigo}?nueva=1`, { replace: true });
    } catch (e) {
      const x = e as ErrorApi;
      if (x.datos?.codigo) { memoria.guardar('ty_cita', x.datos.codigo); nav(`/c/${x.datos.codigo}`, { replace: true }); return; }
      setError(x.message);
      if (x.estado === 409) { elegirHora(null); setPaso(3); }
    } finally { setEnviando(false); }
  }

  return (
    <Pagina>
      <div className="flex items-center justify-between">
        <Logo />
        <Link to="/" className="text-sm text-tenue underline">Salir</Link>
      </div>
      <div className="mt-4" role="progressbar" aria-valuemin={1} aria-valuemax={4} aria-valuenow={paso} aria-label={`Paso ${paso} de 4`}>
        <div className="h-1 overflow-hidden rounded-full bg-carta"><div className="h-full rounded-full bg-crema transition-all" style={{ width: `${paso * 25}%` }} /></div>
        <div className="mt-1 text-sm text-tenue">Paso {paso} de 4</div>
      </div>

      {error && <div className="mt-4"><Aviso>{error}</Aviso></div>}

      {paso === 1 && (
        <form className="mt-5" onSubmit={(e) => { e.preventDefault(); if (nombre.trim().length >= 2 && telOk) setPaso(2); }}>
          <div className="etiqueta">Tus datos</div><h1 className="display mt-1 text-4xl">{mia?.cuenta ? `Hola, ${mia.cuenta.nombre.split(' ')[0]}` : '¿Cómo te llamas?'}</h1>
          {!conCuenta && v6 && (
            <p className="mt-2 text-sm text-tenue">¿Tienes cuenta? <Link className="text-oro underline" to="/cuenta?volver=/agendar">Entra</Link> y tus citas quedan guardadas.</p>
          )}
          <label className="mt-5 block text-sm text-tenue" htmlFor="nombre">Nombre y apellido</label>
          <input id="nombre" className="campo mt-1" autoComplete="name" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Óscar López" />
          <label className="mt-4 block text-sm text-tenue" htmlFor="tel">WhatsApp (opcional)</label>
          <div className="mt-1 flex gap-2">
            <span className="campo !w-auto text-tenue">+504</span>
            <input id="tel" className="campo" inputMode="numeric" autoComplete="tel-national" maxLength={9} value={tel} onChange={(e) => setTel(e.target.value.replace(/[^\d-]/g, ''))} placeholder="9999-9999" aria-invalid={!telOk} />
          </div>
          {!telOk && <p className="mt-1 text-sm text-rojo">El número debe tener 8 dígitos.</p>}
          <p className="mt-2 text-sm text-tenue">Solo para avisarte de tu cita. Lo borramos a los 90 días. <Link className="underline" to="/privacidad">Aviso de privacidad</Link></p>
          <button className="btn btn-primario mt-6" disabled={nombre.trim().length < 2 || !telOk}>Siguiente</button>
        </form>
      )}

      {paso === 2 && (
        <div className="mt-5">
          <div className="etiqueta">Servicios</div><h1 className="display mt-1 text-4xl">¿Qué te haces?</h1>
          <p className="mt-1 text-tenue">Puedes elegir más de uno.</p>
          <div className="mt-4 grid gap-3">
            {catalogo.map((s: any) => {
              const pausado = s.disponible === 0;
              const on = !pausado && servicios.includes(s.id);
              return (
                <div key={s.id} className={`overflow-hidden rounded-2xl border transition-colors ${on ? 'border-oro bg-oro/[.08]' : 'border-borde bg-carta'} ${pausado ? 'opacity-60' : ''}`}>
                  <button aria-pressed={on} disabled={pausado} onClick={() => setServicios(on ? servicios.filter((x) => x !== s.id) : [...servicios, s.id])}
                    className="flex w-full items-center gap-3 p-4 text-left disabled:cursor-not-allowed">
                    {s.foto_key && <Foto clave={s.foto_key} alt="" className="h-14 w-14 shrink-0 rounded-lg" />}
                    <div className="min-w-0 flex-1">
                      <div className="display text-2xl">{s.nombre}</div>
                      <div className="text-sm text-tenue">{pausado ? (s.aviso || 'No disponible por el momento.') : [s.descripcion, porServicio && s.duracion_min ? duracion(s.duracion_min) : ''].filter(Boolean).join(' · ')}</div>
                    </div>
                    <div className="shrink-0 pl-2 text-right"><div className="display text-2xl text-oro">{L(s.precio_l)}</div><div className="text-xs uppercase tracking-[.14em] text-tenue">{pausado ? 'Pausado' : on ? '✓ Elegido' : 'Elegir'}</div></div>
                  </button>
                  {on && s.opciones?.length > 0 && (
                    <div className="border-t border-oro/30 px-4 pb-4 pt-3">
                      <div className="text-sm text-tenue">¿Cuál {s.nombre.toLowerCase()} quieres? Mismo precio y tiempo.</div>
                      <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={`Tipo de ${s.nombre}`}>
                        {s.opciones.map((o: string) => (
                          <button key={o} role="radio" aria-checked={opciones[s.id] === o} onClick={() => setOpciones({ ...opciones, [s.id]: o })}
                            className={`rounded-full border px-4 py-2 text-sm ${opciones[s.id] === o ? 'border-oro bg-oro text-fondo' : 'border-borde'}`}>{o}</button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {promo && <div className="mt-4"><Aviso tono="verde">Promoción <b>{promo.promo.nombre}</b>: ahorras {L(promo.descuento_l)}.</Aviso></div>}
          <div className="mt-4 flex items-center justify-between text-lg">
            <span className="text-tenue">Total{minutosElegidos ? ` · ${duracion(minutosElegidos)}` : ''}</span>
            <span className="text-right">{promo && <span className="mr-2 text-base text-tenue line-through">{L(subtotal)}</span>}<span className="display text-3xl text-oro">{L(total)}</span></span>
          </div>
          {faltaOpcion && <p className="mt-2 text-sm text-oro">Elige el tipo de {faltaOpcion.nombre.toLowerCase()}.</p>}
          <button className="btn btn-primario mt-4" disabled={!elegidos.length || !!faltaOpcion} onClick={() => setPaso(3)}>Siguiente</button>
          <button className="btn btn-linea mt-2" onClick={() => setPaso(1)}>Atrás</button>
        </div>
      )}

      {paso === 3 && (
        <div className="mt-5">
          <div className="etiqueta">Fecha y barbero</div><h1 className="display mt-1 text-4xl">¿Cuándo y con quién?</h1>
          {barberos.length > 1 && (
            <div className="mt-4 grid gap-2">
              {[{ id: null, nombre: 'Cualquier barbero', apodo: 'Más horas para elegir' }, ...barberos].map((x: any) => (
                <button key={x.id ?? 0} aria-pressed={barbero === x.id} onClick={() => { setBarbero(x.id); elegirHora(null); }}
                  className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left transition-colors ${barbero === x.id ? 'border-oro bg-oro/[.08]' : 'border-borde bg-carta'}`}>
                  {x.id && <Retrato clave={x.foto_key} nombre={x.nombre} className="h-11 w-11" />}
                  <div className="min-w-0 flex-1">
                    <div className="display text-2xl">{x.nombre}{x.id && mia?.cuenta?.barbero_favorito === x.id ? <span className="ml-2 text-sm text-oro">★ Tu favorito</span> : null}</div>
                    {x.apodo && <div className="text-sm text-tenue">{x.id ? `“${x.apodo}”` : x.apodo}</div>}
                    {x.id && <Nota promedio={x.promedio} cuantas={x.resenas} />}
                  </div>
                </button>
              ))}
            </div>
          )}
          {barberos.length === 0 && <div className="mt-4"><Aviso tono="info">Ningún barbero hace todos esos servicios juntos. Vuelve atrás y quita alguno.</Aviso></div>}
          <div className="mt-5">
            <SelectorHora hoy={ahora.slice(0, 10)} dias={b.dias_anticipacion} horario={b.horario} barbero={barbero} valor={inicio} onElegir={elegirHora} servicios={elegidos.map((s) => s.id)} />
          </div>
          <button className="btn btn-primario mt-5" disabled={!inicio} onClick={() => setPaso(4)}>Siguiente</button>
          <button className="btn btn-linea mt-2" onClick={() => setPaso(2)}>Atrás</button>
        </div>
      )}

      {paso === 4 && inicio && (
        <div className="mt-5">
          <div className="etiqueta">Último paso</div><h1 className="display mt-1 text-4xl">Confirma tu cita</h1>
          <div className="ticket mt-4 p-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-base">
              <dt className="text-tenue">Nombre</dt><dd className="text-right font-semibold">{nombre}</dd>
              <dt className="text-tenue">Cuándo</dt><dd className="display text-right text-2xl first-letter:uppercase">{diaTexto(inicio.slice(0, 10), ahora.slice(0, 10))} · {rangoTexto(inicio, fin)}</dd>
              {fin && (<><dt className="text-tenue">Duración</dt><dd className="text-right font-semibold">{duracion(minutosEntre(inicio, fin))}</dd></>)}
              <dt className="text-tenue">Barbero</dt><dd className="text-right font-semibold">{nombreBarbero}</dd>
              <dt className="text-tenue">Servicio</dt><dd className="text-right font-semibold">{elegidos.map(nombreServicio).join(' + ')}</dd>
              {promo && (<><dt className="text-tenue">Descuento</dt><dd className="text-right font-semibold text-verde">−{L(promo.descuento_l)} · {promo.promo.nombre}</dd></>)}
              <dt className="text-tenue">Total</dt><dd className="display text-right text-3xl text-oro">{L(total)}</dd>
            </dl>
          </div>

          {v6 && (<>
          <div className="mt-5">
            <div className="text-sm text-tenue">¿Cómo vas a pagar? (opcional)</div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {metodos.map((m) => (
                <button key={m} aria-pressed={metodo === m} onClick={() => setMetodo(metodo === m ? null : m)}
                  className={`rounded-xl border px-2 py-3 text-sm ${metodo === m ? 'border-oro bg-oro/[.1] text-crema' : 'border-borde text-tenue'}`}>{METODOS[m] ?? m}</button>
              ))}
            </div>
            <p className="mt-1 text-xs text-tenue">Se paga en la barbería{metodos.includes('transferencia') ? '; si transfieres, en tu cita verás las cuentas y podrás subir la captura' : ''}.</p>
          </div>

          <label className="mt-5 block text-sm text-tenue" htmlFor="notas">Algo que el barbero deba saber (opcional)</label>
          <textarea id="notas" className="campo mt-1 min-h-20" maxLength={300} value={notas} onChange={(e) => setNotas(e.target.value)} placeholder="Ej.: bajo de los lados, traigo foto de referencia" />
          </>)}

          <p className="mt-4 text-sm text-tenue">Llega puntual. Te esperamos {b.tolerancia_min} minutos; después la hora se pierde y recuperarla tiene un recargo de {L(b.recargo_l)}.</p>
          {(b.politica_cancelacion || b.cancelar_antes_min > 0) && (
            <p className="mt-2 text-sm text-tenue">{b.politica_cancelacion || `Puedes cancelar o cambiar tu cita hasta ${duracion(b.cancelar_antes_min)} antes.`}</p>
          )}
          <Turnstile onToken={setTs} />
          <button className="btn btn-primario mt-5 !min-h-[4.5rem]" disabled={enviando || (!!SITEKEY && !ts)} onClick={confirmar}>
            {enviando ? 'Reservando…' : 'Reservar mi cita'}
          </button>
          <button className="btn btn-linea mt-2" onClick={() => setPaso(3)}>Atrás</button>
        </div>
      )}
    </Pagina>
  );
}
