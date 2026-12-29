import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import QRCode from 'qrcode';
import { DEMO, L, METODOS, api, cuandoTexto, cuenta, diaTexto, duracion, estadoCita, hora12, memoria, minutosEntre, rangoTexto, serviciosTexto } from '../api';
import { Aviso, Cargando, Confirmar, Logo, Pagina, SelectorHora, useDatos } from '../ui';
import Transferencia from '../Transferencia';

function avisar() {
  try {
    navigator.vibrate?.([200, 100, 200]);
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctx(), o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.value = 880; g.gain.value = 0.15; o.connect(g); g.connect(ctx.destination);
    o.start(); o.stop(ctx.currentTime + 0.35);
  } catch { /* el navegador puede bloquear el sonido */ }
}

export default function Cita() {
  const { codigo = '' } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const { datos, error, recargar } = useDatos<any>(`/citas/${codigo}`, 20000);
  const [dialogo, setDialogo] = useState(false);
  const [recuperando, setRecuperando] = useState(false);
  const [nueva, setNueva] = useState<string | null>(null);
  const [fallo, setFallo] = useState('');
  const [moviendo, setMoviendo] = useState(false);
  const [qr, setQr] = useState('');
  const fase = useRef('');
  // El QR lleva a la recepción: el barbero lo escanea con su cámara, entra con su PIN si hace falta y marca que llegó
  useEffect(() => {
    QRCode.toDataURL(`${location.origin}${import.meta.env.BASE_URL}r/${codigo.toUpperCase()}`, { width: 480, margin: 2, errorCorrectionLevel: 'M' })
      .then(setQr).catch(() => {});
  }, [codigo]);

  const c = datos?.cita, ahora: string = datos?.ahora ?? '';
  const faltan = c ? minutosEntre(ahora, c.inicio) : 0;
  // Se buscan horas con la misma duración de esta cita, sin que choque consigo misma
  const { datos: disp } = useDatos<any>(c?.estado === 'agendada' && faltan > 0 ? `/disponibilidad?fecha=${c.inicio.slice(0, 10)}${c.duracion_min ? `&duracion=${c.duracion_min}&excepto=${c.codigo}` : ''}` : null, 30000);
  const antes = c && disp?.horas.find((h: any) => h.barberos.length && h.inicio < c.inicio);
  const faseActual = !c ? '' : c.estado !== 'agendada' ? c.estado : faltan <= 0 ? 'ya' : faltan <= 60 ? 'cerca' : 'lejos';
  useEffect(() => {
    if (faseActual && fase.current && fase.current !== faseActual) avisar();
    fase.current = faseActual;
  }, [faseActual]);

  if (error && !datos) return (
    <Pagina><Logo /><div className="mt-6"><Aviso>{error.message}</Aviso></div>
      <Link to="/" className="btn btn-primario mt-4" onClick={() => memoria.guardar('ty_cita', null)}>Ir al inicio</Link></Pagina>
  );
  if (!c) return <Pagina><Logo /><Cargando /></Pagina>;
  const b = datos.barberia;
  const servicios = serviciosTexto(c.servicios);
  const est = estadoCita(c);
  const recibido = c.estado === 'agendada' && !!c.llego_en;
  const tolerancia = b.tolerancia_min + faltan; // minutos de tolerancia que quedan cuando ya empezó
  const wa = b.whatsapp_numero && `https://wa.me/${b.whatsapp_numero}?text=${encodeURIComponent(`Hola, reservé una cita en ${b.nombre}.\n${c.nombre_publico} · ${cuandoTexto(c.inicio, ahora)} · ${servicios}\nCódigo ${c.codigo}`)}`;

  async function cancelar() {
    setDialogo(false);
    try { await api(`/citas/${codigo}/cancelar`, {}); recargar(); } catch (e: any) { setFallo(e.message); }
  }
  async function mover(inicio: string | null) {
    if (!inicio) return;
    try { await api(`/citas/${codigo}/mover`, { inicio }); setMoviendo(false); setNueva(null); setFallo(''); recargar(); }
    catch (e: any) { setFallo(e.message); setNueva(null); }
  }
  async function recuperar() {
    try {
      const r = await api(`/citas/${codigo}/recuperar`, { inicio: nueva });
      memoria.guardar('ty_cita', r.codigo);
      setRecuperando(false); setNueva(null);
      nav(`/c/${r.codigo}?nueva=1`, { replace: true });
    } catch (e: any) { setFallo(e.message); setNueva(null); }
  }

  const tono = c.estado === 'agendada' ? (faltan <= 0 ? '!border-rojo/70 bg-rojo/10' : faltan <= 60 ? '!border-oro/60 bg-oro/[.06]' : 'bg-carta') :
    c.estado === 'en_atencion' ? '!border-verde/70 bg-verde/10' : 'bg-carta';

  return (
    <Pagina>
      <Logo />
      {fallo && <div className="mt-4"><Aviso>{fallo}</Aviso></div>}
      {params.get('nueva') && c.estado === 'agendada' && (
        <div className="mt-4"><Aviso tono="verde"><b>¡Listo, {c.nombre_publico}!</b> Tu cita quedó reservada. Guarda esta pantalla.</Aviso></div>
      )}

      <div className="mt-4 flex items-center justify-between">
        <span className={`rounded-full border px-3 py-1 text-xs uppercase tracking-[.18em] ${est.tono === 'verde' ? 'border-verde/60 text-verde' : est.tono === 'rojo' ? 'border-rojo/60 text-rojo' : est.tono === 'oro' ? 'border-oro/60 text-oro' : 'border-borde text-tenue'}`}>{est.texto}</span>
        {(datos.version ?? 0) >= 6 && <Link to="/cuenta" className="text-xs uppercase tracking-[.18em] text-tenue underline-offset-4 hover:underline">{cuenta.leer() ? 'Mis citas' : 'Guardar en mi cuenta'}</Link>}
      </div>
      {est.clave === 'pendiente' && <div className="mt-3"><Aviso tono="info">La barbería todavía no confirma tu cita. Te avisamos en cuanto la confirme.</Aviso></div>}

      <section className={`mt-3 rounded-2xl border border-borde p-5 text-center ${recibido ? '!border-verde/70 bg-verde/10' : tono}`} aria-live="polite">
        {recibido && (<><div className="display text-5xl">Ya te recibimos</div><div className="mt-2 text-lg">En un momento {c.barbero} te atiende.</div></>)}
        {!recibido && c.estado === 'agendada' && faltan > 60 && (<>
          <div className="etiqueta">Tu cita con {c.barbero}</div>
          <div className="display mt-3 text-5xl leading-tight first-letter:uppercase">{cuandoTexto(c.inicio, ahora).replace(' · ', ' ')}</div>
          <div className="mt-2 text-lg">Faltan ≈ {duracion(faltan)}</div>
        </>)}
        {!recibido && c.estado === 'agendada' && faltan > 0 && faltan <= 60 && (<>
          <div className="etiqueta">Ya casi</div><div className="display mt-2 text-4xl">Ve saliendo</div>
          <div className="display mt-2 text-7xl text-oro">{hora12(c.inicio.slice(11))}</div>
          <div className="mt-2 text-lg">Faltan {duracion(faltan)} · {c.barbero} te espera</div>
          <div className="mt-2 text-sm opacity-90">Llega puntual: después de {b.tolerancia_min} min pierdes la hora y recuperarla cuesta {L(b.recargo_l)} más.</div>
        </>)}
        {!recibido && c.estado === 'agendada' && faltan <= 0 && (<>
          <div className="display text-4xl">Tu hora ya empezó</div>
          <div className="display mt-2 text-6xl text-oro">{tolerancia > 0 ? `${tolerancia} min` : 'Tiempo agotado'}</div>
          <div className="mt-2 text-lg">{tolerancia > 0 ? `de tolerancia. Avísale a ${c.barbero} cuando llegues.` : `Pasaron los ${b.tolerancia_min} min de tolerancia.`}</div>
          <div className="mt-3 rounded-xl border border-rojo/40 px-3 py-2 text-sm">{tolerancia > 0 ? `Si pasas de ${b.tolerancia_min} min pierdes la hora, y recuperarla cuesta ${L(b.recargo_l)} más.` : `Vas tarde: si pierdes la hora, recuperarla cuesta ${L(b.recargo_l)} más.`}</div>
        </>)}
        {c.estado === 'en_atencion' && (<><div className="display text-5xl">Estás en la silla</div><div className="mt-2 text-lg">{c.barbero} te está atendiendo.</div></>)}
        {c.estado === 'terminada' && (<><div className="display text-5xl">Gracias, <span className="cursiva">{c.nombre_publico}</span></div><div className="mt-2 text-lg text-tenue">Te esperamos en tu próximo corte.</div></>)}
        {c.estado === 'cancelada' && (<><div className="display text-5xl">Cita cancelada</div><div className="mt-2 text-lg text-tenue">La hora quedó libre para alguien más.</div></>)}
        {c.estado === 'no_llego' && (<>
          <div className="display text-5xl text-rojo">Perdiste tu hora</div>
          <div className="mt-2 text-lg">Pasaron los {b.tolerancia_min} minutos de tolerancia.</div>
          {!c.recuperada && <div className="mt-1 text-tenue">Puedes recuperarla en otra hora con un recargo de {L(b.recargo_l)}.</div>}
        </>)}
      </section>

      {c.estado === 'agendada' && (
        <div className="mt-3 h-1 overflow-hidden rounded-full bg-carta" aria-hidden="true">
          <div className="h-full rounded-full bg-oro" style={{ width: `${Math.min(100, Math.max(6, 100 - (faltan / 180) * 100))}%` }} />
        </div>
      )}

      <div className="ticket mt-4 p-4">
        <div className="flex items-baseline justify-between">
          <span className="etiqueta">Código</span>
          <span className="display text-4xl tracking-[.18em]">{c.codigo}</span>
        </div>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 border-t border-borde pt-3">
          <dt className="text-tenue">Cliente</dt><dd className="text-right font-semibold">{c.nombre_publico}</dd>
          <dt className="text-tenue">Cuándo</dt><dd className="text-right font-semibold first-letter:uppercase">{diaTexto(c.inicio.slice(0, 10), ahora.slice(0, 10))} · {rangoTexto(c.inicio, c.fin)}</dd>
          {c.duracion_min ? (<><dt className="text-tenue">Duración</dt><dd className="text-right font-semibold">{duracion(c.duracion_min)}</dd></>) : null}
          <dt className="text-tenue">Barbero</dt><dd className="text-right font-semibold">{c.barbero}</dd>
          <dt className="text-tenue">Servicio</dt><dd className="text-right font-semibold">{servicios}</dd>
          {c.notas && (<><dt className="text-tenue">Notas</dt><dd className="text-right">{c.notas}</dd></>)}
          {c.metodo_pago && (<><dt className="text-tenue">Pago</dt><dd className="text-right font-semibold">{METODOS[c.metodo_pago] ?? c.metodo_pago}</dd></>)}
          {c.descuento_l > 0 && (<><dt className="text-tenue">Descuento</dt><dd className="text-right font-semibold text-verde">−{L(c.descuento_l)}{c.promocion?.nombre ? ` · ${c.promocion.nombre}` : ''}</dd></>)}
          {c.recargo_l > 0 && (<><dt className="text-tenue">Recargo</dt><dd className="text-right font-semibold">{L(c.recargo_l)}</dd></>)}
          <dt className="text-tenue">Total</dt><dd className="display text-right text-3xl text-oro">{L(c.total_l)}</dd>
          {c.pagado_l > 0 && (<><dt className="text-tenue">Pagado</dt><dd className="text-right font-semibold">{L(c.pagado_l)}{c.pagado_l >= c.total_l ? ' · ✓' : ` · faltan ${L(c.total_l - c.pagado_l)}`}</dd></>)}
        </dl>
        <p className="mt-3 text-sm text-tenue">{b.nombre} · {b.direccion}{b.direccion && (<>{' · '}<a className="underline" target="_blank" rel="noopener noreferrer"
          href={b.mapa_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.nombre}, ${b.direccion}`)}`}>Cómo llegar</a></>)}</p>
        {qr && c.estado === 'agendada' && !c.llego_en && (
          <div className="mt-3 border-t border-borde pt-4 text-center">
            <div className="etiqueta">Al llegar</div>
            <img src={qr} alt={`Código QR de la cita ${c.codigo}`} className="mx-auto mt-2 h-48 w-48 rounded-xl bg-white p-2" />
            <p className="mt-2 text-sm text-tenue">Muéstrale este QR a {c.barbero}: lo escanea con la cámara de su teléfono y quedas recibido.</p>
          </div>
        )}
      </div>

      {antes && !moviendo && !c.llego_en && (
        <div className="mt-4 rounded-2xl border border-verde bg-verde/15 p-4">
          <div className="font-semibold">Hay una hora libre antes que la tuya</div>
          <button className="btn btn-exito mt-2" onClick={() => mover(antes.inicio)}>Adelantar a las {hora12(antes.hora)}</button>
        </div>
      )}
      {c.ruleta?.es_premio ? (
        <div className="mt-4 rounded-2xl border border-oro/60 bg-oro/[.08] p-4 text-center">
          <div className="etiqueta">Ruleta de premios</div>
          <div className="display mt-2 text-4xl text-oro">{c.ruleta.premio}</div>
          <p className="mt-1 text-sm text-tenue">{c.ruleta.entregado_en ? '¡Ya es tuyo! Gracias por tu visita.' : `Lo ganaste en esta cita. Pídeselo a ${c.barbero} mostrándole esta pantalla.`}</p>
        </div>
      ) : null}
      {c.estado === 'terminada' && <Calificar codigo={c.codigo} barbero={c.barbero} resena={c.resena} onListo={recargar} />}

      {c.estado === 'agendada' && !c.llego_en && faltan > 0 && (
        moviendo ? (
          <div className="mt-5">
            <h2 className="titulo text-3xl">Elige la nueva hora</h2>
            <div className="mt-3"><SelectorHora hoy={ahora.slice(0, 10)} dias={b.dias_anticipacion} horario={b.horario} barbero={null} valor={nueva} onElegir={(i) => setNueva(i)}
              duracion={c.duracion_min} excepto={c.codigo} /></div>
            {c.duracion_min ? <p className="mt-2 text-center text-sm text-tenue">Tu cita conserva su duración: {duracion(c.duracion_min)}.</p> : null}
            <button className="btn btn-secundario mt-4" disabled={!nueva} onClick={() => mover(nueva)}>Cambiar mi cita</button>
            <button className="btn btn-linea mt-2" onClick={() => { setMoviendo(false); setNueva(null); }}>Dejarla como está</button>
          </div>
        ) : <button className="btn btn-linea mt-4" onClick={() => setMoviendo(true)}>Cambiar hora</button>
      )}

      {c.estado === 'agendada' && wa && (
        c.con_whatsapp
          ? <a href={wa} className="btn btn-linea mt-4">Escribir a la barbería por WhatsApp</a>
          : <><a href={wa} className="btn btn-exito mt-4">Confirmar por WhatsApp</a>
              <p className="mt-2 text-center text-sm text-tenue">Se abre tu WhatsApp con un mensaje listo para la barbería. Envíalo y te recordamos la cita por ahí.</p></>
      )}

      {['agendada', 'en_atencion', 'terminada'].includes(c.estado) && (c.estado !== 'terminada' || c.con_comprobante) && (
        <Transferencia b={b} total={c.total_l} codigo={c.codigo} detalle={cuandoTexto(c.inicio, ahora)}
          puedeSubir={DEMO || (datos.version ?? 1) >= 4} conComprobante={!!c.con_comprobante} onSubido={recargar} />
      )}

      {c.estado === 'no_llego' && !c.recuperada && (
        recuperando ? (
          <div className="mt-5">
            <h2 className="titulo text-3xl">Elige tu nueva hora</h2>
            <div className="mt-3"><SelectorHora hoy={ahora.slice(0, 10)} dias={b.dias_anticipacion} horario={b.horario} barbero={null} valor={nueva} onElegir={(i) => setNueva(i)}
              servicios={c.servicios.map((s: any) => s.id)} /></div>
            <button className="btn btn-primario mt-4" disabled={!nueva} onClick={recuperar}>Recuperar por {L(c.total_l + b.recargo_l)}</button>
            <p className="mt-2 text-center text-sm text-tenue">Incluye {L(b.recargo_l)} de recargo. Se paga en la barbería.</p>
          </div>
        ) : <button className="btn btn-primario mt-4" onClick={() => setRecuperando(true)}>Recuperar mi cita (+{L(b.recargo_l)})</button>
      )}

      {['terminada', 'cancelada'].includes(c.estado) || (c.estado === 'no_llego' && c.recuperada)
        ? <Link to="/agendar" className="btn btn-primario mt-4" onClick={() => memoria.guardar('ty_cita', null)}>Agendar otra cita</Link> : null}
      {c.estado === 'agendada' && !c.llego_en && (<>
        {(b.politica_cancelacion || b.cancelar_antes_min > 0) && (
          <p className="mt-6 text-center text-sm text-tenue">{b.politica_cancelacion || `Puedes cancelar o cambiar tu cita hasta ${duracion(b.cancelar_antes_min)} antes.`}</p>
        )}
        <button className="btn btn-linea mt-3 text-tenue" onClick={() => setDialogo(true)}>Cancelar mi cita</button>
      </>)}

      <p className="mt-8 text-center text-xs text-tenue">Usamos tu nombre para llamarte y tu teléfono solo para avisarte. No lo compartimos ni lo mostramos en pantallas.</p>
      {dialogo && <Confirmar titulo="¿Cancelar tu cita?" texto={`Se libera tu hora del ${cuandoTexto(c.inicio, ahora)}.`} si="Sí, cancelar" onSi={cancelar} onNo={() => setDialogo(false)} />}
    </Pagina>
  );
}

/** Al terminar, el cliente califica a su barbero (una vez por cita). */
function Calificar({ codigo, barbero, resena, onListo }: { codigo: string; barbero: string; resena?: { estrellas: number; comentario?: string } | null; onListo: () => void }) {
  const [n, setN] = useState(0);
  const [texto, setTexto] = useState('');
  const [error, setError] = useState('');
  const [enviando, setEnviando] = useState(false);
  if (resena) return (
    <div className="mt-4 rounded-2xl bg-carta p-5 text-center">
      <div className="etiqueta">Tu calificación</div>
      <div className="mt-2 text-3xl text-oro">{'★'.repeat(resena.estrellas)}<span className="text-borde">{'★'.repeat(5 - resena.estrellas)}</span></div>
      {resena.comentario && <p className="cursiva mt-2 text-lg">“{resena.comentario}”</p>}
      <p className="mt-2 text-sm text-tenue">¡Gracias por tu opinión!</p>
    </div>
  );
  async function enviar() {
    setEnviando(true); setError('');
    try { await api(`/citas/${codigo}/resena`, { estrellas: n, comentario: texto.trim() || undefined }); onListo(); }
    catch (e: any) { setError(e.message); } finally { setEnviando(false); }
  }
  return (
    <div className="mt-4 rounded-2xl border border-oro/40 bg-oro/[.05] p-5 text-center">
      <div className="etiqueta">¿Cómo te fue?</div>
      <h2 className="display mt-2 text-3xl">Califica a {barbero}</h2>
      <div className="mt-3 flex justify-center gap-1" role="radiogroup" aria-label="Estrellas">
        {[1, 2, 3, 4, 5].map((i) => (
          <button key={i} role="radio" aria-checked={n === i} aria-label={`${i} ${i === 1 ? 'estrella' : 'estrellas'}`} onClick={() => setN(i)}
            className={`px-1 text-5xl leading-none transition-colors ${i <= n ? 'text-oro' : 'text-borde'}`}>★</button>
        ))}
      </div>
      <textarea className="campo mt-4 min-h-20 text-left" maxLength={300} value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Cuéntanos (opcional)" aria-label="Comentario" />
      {error && <div className="mt-3"><Aviso>{error}</Aviso></div>}
      <button className="btn btn-primario mt-4" disabled={!n || enviando} onClick={enviar}>{enviando ? 'Enviando…' : 'Enviar calificación'}</button>
    </div>
  );
}
