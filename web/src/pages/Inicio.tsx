import { Link, useNavigate } from 'react-router-dom';
import { useEffect } from 'react';
import { L, cuandoTexto, cuenta, diaSemana, diaTexto, duracion, hora12, memoria, sumarDias } from '../api';
import { Aviso, Cargando, Logo, Pagina, useDatos } from '../ui';
import Transferencia from '../Transferencia';
import { Foto, Galeria, Nota, Resena, Retrato, TarjetaPromo, fechaCorta } from '../catalogo';

export function estadoHorario(horario: Record<string, [string, string] | null>, ahora: string) {
  const hoy = ahora.slice(0, 10), hm = ahora.slice(11);
  const r = horario[String(diaSemana(hoy))];
  if (r && hm >= r[0] && hm < r[1]) return { abierto: true, texto: `Abierto hasta ${hora12(r[1])}` };
  if (r && hm < r[0]) return { abierto: false, texto: `Cerrado · abre hoy ${hora12(r[0])}` };
  for (let i = 1; i <= 7; i++) {
    const f = sumarDias(hoy, i), s = horario[String(diaSemana(f))];
    if (s) return { abierto: false, texto: `Cerrado · abre ${i === 1 ? 'mañana' : ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'][diaSemana(f)]} ${hora12(s[0])}` };
  }
  return { abierto: false, texto: 'Cerrado' };
}

export default function Inicio() {
  const nav = useNavigate();
  const { datos, error } = useDatos<any>('/barberia', 30000);
  const miCita = memoria.leer('ty_cita');
  const { datos: mia } = useDatos<any>(miCita ? `/citas/${miCita}` : null);
  useEffect(() => {
    // Al volver a escanear el QR, regresa a su cita si sigue viva
    if (mia?.cita && ['agendada', 'en_atencion'].includes(mia.cita.estado) && !sessionStorage.getItem('ty_visto')) {
      sessionStorage.setItem('ty_visto', '1');
      nav(`/c/${mia.cita.codigo}`);
    }
  }, [mia, nav]);

  if (error && !datos) return <Pagina><Logo /><div className="mt-6"><Aviso>{error.message}</Aviso></div></Pagina>;
  if (!datos) return <Pagina><Logo /><Cargando /></Pagina>;
  const { barberia: b, servicios, proxima_libre, ahora } = datos;
  const promos: any[] = datos.promociones ?? [], fotos: any[] = datos.galeria ?? [], resenas: any[] = datos.resenas ?? [];
  const barberos: any[] = datos.barberos ?? [];
  const cerrados: any[] = (datos.cerrados ?? []).filter((x: any) => x.desde <= sumarDias(ahora.slice(0, 10), 14));
  const conCuenta = !!cuenta.leer();
  const v6 = (datos.version ?? 0) >= 6; // cuentas y perfiles llegan con la API nueva
  const h = estadoHorario(b.horario, ahora);
  const viva = mia?.cita && ['agendada', 'en_atencion', 'no_llego'].includes(mia.cita.estado) && !mia.cita.recuperada;

  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  // Lo que dura una cita: por servicio, según el barbero o la misma para todos
  const durs = [...new Set<number>((datos.barberos ?? []).map((x: any) => x.duracion_cita_min || b.duracion_cita_min))].sort((x, y) => x - y);
  const cuantoDura = b.duracion_por_servicio ? 'La duración depende de los servicios que elijas; la ves al escoger la hora.'
    : durs.length > 1 ? `Cada cita dura de ${duracion(durs[0])} a ${duracion(durs[durs.length - 1])}, según el barbero.`
    : `Cada cita dura ${duracion(durs[0] ?? b.duracion_cita_min)}.`;
  const pasos = [
    `Eliges día y hora${b.anticipacion_min ? `, al menos ${b.anticipacion_min >= 60 ? `${b.anticipacion_min / 60} h` : `${b.anticipacion_min} min`} antes` : ''}. ${cuantoDura}`,
    `Llegas puntual: te esperamos ${b.tolerancia_min} minutos.`,
    '¿No puedes ir? Cancelas desde tu cita y la hora queda libre para alguien más.',
    `Pasados los ${b.tolerancia_min} minutos la hora se pierde; recuperarla tiene un recargo de ${L(b.recargo_l)}.`,
  ];

  return (
    <Pagina>
      <div className="flex justify-end">
        {v6 && <Link to="/cuenta" className="text-xs uppercase tracking-[.2em] text-tenue underline-offset-4 hover:underline">{conCuenta ? 'Mi cuenta' : 'Entrar'}</Link>}
      </div>
      <header className="pt-1 text-center">
        <Logo grande />
        {b.descripcion && <p className="cursiva mx-auto mt-6 max-w-xs text-2xl leading-snug text-crema/90">{b.descripcion}</p>}
        <div className="mt-6 flex flex-col items-center gap-1.5 text-sm">
          <span className="flex items-center gap-2 tracking-wide">
            <span className={`inline-block h-1.5 w-1.5 rounded-full ${h.abierto ? 'bg-verde' : 'bg-rojo'}`} aria-hidden="true" />{h.texto}
          </span>
          {b.direccion && (
            <span className="text-tenue">
              {b.direccion}{' · '}
              <a className="underline decoration-oro/60 underline-offset-4" target="_blank" rel="noopener noreferrer"
                href={b.mapa_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.nombre}, ${b.direccion}`)}`}>Cómo llegar</a>
            </span>
          )}
        </div>
      </header>

      {viva && (
        <Link to={`/c/${mia.cita.codigo}`} className="mt-8 block rounded-2xl border border-oro/40 bg-oro/[.06] px-5 py-4 text-center">
          <div className="etiqueta">Tu cita</div>
          <div className="display mt-2 text-3xl">{cap(cuandoTexto(mia.cita.inicio, ahora))}</div>
          <div className="mt-1 text-sm text-tenue">Ver mi cita →</div>
        </Link>
      )}

      <section className="mt-12 text-center" aria-labelledby="titulo-agenda">
        <div className="etiqueta">Reserva en línea</div>
        <h1 id="titulo-agenda" className="titulo mt-3 whitespace-nowrap text-[2.05rem] leading-none">Agenda tu cita</h1>
        <p className="cursiva mt-3 text-xl text-tenue">Elige tu hora y llega directo, sin esperar.</p>

        <div className="mt-8 rounded-2xl bg-carta px-5 py-7">
          <div className="text-[.7rem] uppercase tracking-[.3em] text-tenue">Próxima hora libre</div>
          {!b.agenda_abierta ? <div className="display mt-3 text-4xl text-rojo">Agenda cerrada</div>
            : proxima_libre ? (<>
              <div className="display mt-3 text-6xl">{hora12(proxima_libre.slice(11))}</div>
              <div className="mt-2 text-lg tracking-wide text-crema/80">{cap(diaTexto(proxima_libre.slice(0, 10), ahora.slice(0, 10)))}</div>
            </>)
            : <div className="display mt-3 text-4xl">Sin horas esta semana</div>}
        </div>
        <Link to="/agendar" className={`btn btn-primario mt-4 !min-h-16 ${b.agenda_abierta ? '' : 'pointer-events-none opacity-40'}`} aria-disabled={!b.agenda_abierta}>
          Agendar mi cita
        </Link>
        <p className="mt-4 text-[.7rem] uppercase tracking-[.22em] text-tenue">Gratis · sin descargar nada · cuenta opcional</p>
        {cerrados.map((x) => (
          <div key={x.desde} className="mt-3"><Aviso tono="info">Cerrado {x.desde === x.hasta ? `el ${fechaCorta(x.desde)}` : `del ${fechaCorta(x.desde)} al ${fechaCorta(x.hasta)}`}{x.motivo ? ` · ${x.motivo}` : ''}</Aviso></div>
        ))}
      </section>

      {promos.length > 0 && (
        <section className="mt-16" aria-labelledby="titulo-promos">
          <div className="text-center">
            <div className="etiqueta">Ofertas</div>
            <h2 id="titulo-promos" className="titulo mt-2 text-3xl">Promociones</h2>
          </div>
          <div className="mt-6 grid gap-3">
            {promos.map((p) => <TarjetaPromo key={p.id} p={p} servicios={servicios}
              onAgendar={b.agenda_abierta ? () => nav(`/agendar${p.servicios?.length ? `?servicios=${p.servicios.join(',')}` : ''}`) : undefined} />)}
          </div>
        </section>
      )}

      {datos.ruleta?.premios?.length > 0 && (
        <section className="mt-16 rounded-2xl border border-oro/40 bg-oro/[.05] px-5 py-6 text-center" aria-labelledby="titulo-ruleta">
          <div className="etiqueta">Sorpresa</div>
          <h2 id="titulo-ruleta" className="titulo mt-2 text-3xl">Ruleta de premios</h2>
          <p className="mt-2 text-tenue">Al terminar tu corte, tu barbero puede regalarte un giro. Puedes ganar:</p>
          <p className="display mt-2 text-2xl text-oro">{datos.ruleta.premios.join(' · ')}</p>
        </section>
      )}

      <section className="mt-16" aria-labelledby="titulo-servicios">
        <div className="text-center">
          <div className="etiqueta">Servicios</div>
          <h2 id="titulo-servicios" className="titulo mt-2 text-3xl">Nuestra carta</h2>
        </div>
        <ul className="mt-6 grid gap-2">
          {servicios.map((s: any) => {
            const pausado = s.disponible === 0;
            const info = [b.duracion_por_servicio && s.duracion_min ? duracion(s.duracion_min) : '', s.opciones?.length ? s.opciones.join(' · ') : ''].filter(Boolean).join(' · ');
            const cuerpo = (<>
              {s.foto_key && <Foto clave={s.foto_key} alt={s.nombre} className={`h-20 w-20 shrink-0 rounded-xl ${pausado ? 'opacity-40 grayscale' : ''}`} />}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <div className={`display text-[1.6rem] ${pausado ? 'text-tenue' : ''}`}>{s.nombre}</div>
                  <div className={`display shrink-0 text-[1.6rem] ${pausado ? 'text-tenue line-through' : 'text-oro'}`}>{L(s.precio_l)}</div>
                </div>
                {s.descripcion && <div className="mt-1 text-sm text-crema/80">{s.descripcion}</div>}
                {info && <div className="mt-1 text-xs uppercase tracking-[.14em] text-tenue">{info}</div>}
                {pausado && <div className="mt-2 text-sm text-oro">{s.aviso || 'No disponible por el momento.'}</div>}
              </div>
            </>);
            return (
              <li key={s.id}>
                {pausado || !b.agenda_abierta
                  ? <div className="flex items-start gap-4 rounded-2xl bg-carta px-5 py-4">{cuerpo}</div>
                  : <Link to={`/agendar?servicios=${s.id}`} className="flex items-start gap-4 rounded-2xl bg-carta px-5 py-4 transition-colors hover:bg-carta/70">{cuerpo}</Link>}
              </li>
            );
          })}
        </ul>
      </section>

      {barberos.length > 0 && (
        <section className="mt-16" aria-labelledby="titulo-equipo">
          <div className="text-center">
            <div className="etiqueta">El equipo</div>
            <h2 id="titulo-equipo" className="titulo mt-2 text-3xl">Nuestros barberos</h2>
          </div>
          <ul className="mt-6 grid gap-2">
            {barberos.map((x) => (
              <li key={x.id}>
                <Link to={v6 ? `/equipo/${x.id}` : `/agendar?barbero=${x.id}`} className="flex items-center gap-4 rounded-2xl bg-carta px-5 py-4">
                  <Retrato clave={x.foto_key} nombre={x.nombre} />
                  <div className="min-w-0 flex-1">
                    <div className="display text-2xl">{x.nombre}{x.apodo ? <span className="cursiva text-tenue"> “{x.apodo}”</span> : null}</div>
                    {x.especialidades && <div className="truncate text-sm text-tenue">{x.especialidades}</div>}
                    <Nota promedio={x.promedio} cuantas={x.resenas} />
                  </div>
                  <span className="text-tenue" aria-hidden="true">›</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      {fotos.length > 0 && (
        <section className="mt-16" aria-labelledby="titulo-galeria">
          <div className="text-center">
            <div className="etiqueta">Trabajos</div>
            <h2 id="titulo-galeria" className="titulo mt-2 text-3xl">Galería</h2>
          </div>
          <div className="mt-6"><Galeria fotos={fotos} /></div>
        </section>
      )}

      {resenas.length > 0 && (
        <section className="mt-16" aria-labelledby="titulo-resenas">
          <div className="text-center">
            <div className="etiqueta">Opiniones</div>
            <h2 id="titulo-resenas" className="titulo mt-2 text-3xl">Lo que dicen</h2>
          </div>
          <ul className="mt-6 grid gap-2">
            {resenas.slice(0, 6).map((r, i) => <Resena key={i} r={{ ...r, barbero: barberos.find((x) => x.id === r.barbero_id)?.nombre }} />)}
          </ul>
        </section>
      )}

      <Transferencia b={b} />

      <section className="mt-16" aria-labelledby="titulo-pasos">
        <div className="text-center">
          <div className="etiqueta">Cómo funciona</div>
          <h2 id="titulo-pasos" className="titulo mt-2 text-3xl">Así de simple</h2>
        </div>
        <ol className="mt-7 grid gap-6">
          {pasos.map((t, i) => (
            <li key={i} className="flex gap-5">
              <span className="display w-10 shrink-0 text-3xl text-oro">{String(i + 1).padStart(2, '0')}</span>
              <span className="pt-1 text-base leading-relaxed text-crema/85">{t}</span>
            </li>
          ))}
        </ol>
      </section>

      <Contacto b={b} />

      <footer className="mt-20 text-center">
        <div className="marca text-sm uppercase tracking-[.4em] text-crema/70">{b.nombre}</div>
        <nav className="mt-4 flex flex-wrap justify-center gap-x-6 gap-y-2 text-xs uppercase tracking-[.18em] text-tenue">
          {v6 && <Link to="/cuenta">Mi cuenta</Link>}
          <Link to="/ayuda">Ayuda</Link>
          <Link to="/privacidad">Privacidad</Link>
          <Link to="/barbero">Soy barbero</Link>
          <Link to="/dueno">Soy el dueño</Link>
        </nav>
      </footer>
    </Pagina>
  );
}

/** WhatsApp y redes sociales del negocio, si el dueño los configuró. */
function Contacto({ b }: { b: any }) {
  const redes = [
    b.telefono && { texto: 'Llamar', url: `tel:+504${String(b.telefono).replace(/\D/g, '')}` },
    b.whatsapp_numero && { texto: 'WhatsApp', url: `https://wa.me/${b.whatsapp_numero}` },
    b.instagram && { texto: 'Instagram', url: `https://instagram.com/${b.instagram}` },
    b.facebook && { texto: 'Facebook', url: /^https?:\/\//.test(b.facebook) ? b.facebook : `https://facebook.com/${b.facebook}` },
    b.tiktok && { texto: 'TikTok', url: `https://www.tiktok.com/@${b.tiktok}` },
  ].filter(Boolean) as { texto: string; url: string }[];
  if (!redes.length) return null;
  return (
    <section className="mt-16 text-center" aria-labelledby="titulo-redes">
      <div className="etiqueta">Contacto</div>
      <h2 id="titulo-redes" className="titulo mt-2 text-3xl">Escríbenos</h2>
      {b.telefono && <p className="mt-2 text-tenue">Teléfono +504 {b.telefono}</p>}
      <div className="mt-6 grid grid-cols-2 gap-2">
        {redes.map((r) => (
          <a key={r.texto} href={r.url} target="_blank" rel="noopener noreferrer" className="btn btn-linea !min-h-12">{r.texto}</a>
        ))}
      </div>
    </section>
  );
}
