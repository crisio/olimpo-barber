import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { L, api, diaTexto, duracion, minutosEntre, rangoTexto, token } from '../api';
import { VerComprobante } from '../Agenda';
import Escaner from '../Escaner';
import { Aviso, Cargando, Logo, Pagina, useDatos } from '../ui';
import { CambiarPin, Entrar } from './Barbero';

/**
 * Lo que abre el QR de la cita del cliente. El barbero lo escanea con la cámara de su teléfono:
 * si no ha entrado, aquí mismo pone su PIN; luego marca con un toque que el cliente llegó.
 */
export default function Recepcion() {
  const { codigo: crudo = '' } = useParams();
  const codigo = crudo.toUpperCase();
  const { datos: pub, error: errPub, recargar: recargarPub } = useDatos<any>(`/citas/${codigo}`);
  const [dentro, setDentro] = useState(!!token.leer());
  const { datos: yo, error, recargar } = useDatos<any>(dentro ? '/auth/yo' : null);
  if (dentro && error?.estado === 401) { token.guardar(null); setDentro(false); }

  if (errPub && !pub) return (
    <Pagina><Logo />
      <div className="mt-6"><Aviso>No encontramos la cita {codigo}. Revisa el código con el cliente.</Aviso></div>
      <Link to="/barbero" className="btn btn-primario mt-4">Ir a la agenda</Link>
    </Pagina>
  );
  const c = pub?.cita;
  if (!dentro) return (
    <Entrar onListo={() => setDentro(true)} elegido={c?.barbero_id}
      arriba={<Tarjeta pub={pub} codigo={codigo} nota="Entra con tu PIN para recibir a este cliente." />}
      abajo={<p className="mt-6 text-center text-sm text-tenue">¿Eres el cliente? <Link className="underline" to={`/c/${codigo}`}>Ver tu cita</Link></p>} />
  );
  if (yo?.cambiar_pin) return <CambiarPin onListo={recargar} />;
  if (error && !yo) return <Pagina><Logo /><div className="mt-6"><Aviso>{error.message}</Aviso></div></Pagina>;
  if (!yo || !pub) return <Pagina><Logo /><Cargando /></Pagina>;
  return <Recibir key={codigo} codigo={codigo} yo={yo} pub={pub} recargarPub={recargarPub} onSalir={() => { token.guardar(null); setDentro(false); }} />;
}

/** Quién es el cliente y a qué hora viene (solo lo que ya muestra su propia cita). */
function Tarjeta({ pub, codigo, nota, nombre }: { pub: any; codigo: string; nota?: string; nombre?: string }) {
  const c = pub?.cita;
  return (
    <section className="mt-5 rounded-2xl border !border-oro/60 bg-oro/[.06] p-4">
      <div className="flex items-baseline justify-between gap-2">
        <span className="etiqueta">Recibir cliente</span>
        <span className="display text-xl tracking-[.18em] text-tenue">{codigo}</span>
      </div>
      {c ? (<>
        <div className="display mt-1 text-4xl leading-tight">{nombre || c.nombre_publico}</div>
        <div className="mt-1 text-lg first-letter:uppercase">{diaTexto(c.inicio.slice(0, 10), pub.ahora.slice(0, 10))} · {rangoTexto(c.inicio, c.fin)}</div>
        <div className="text-tenue">Con {c.barbero} · {c.servicios.map((s: any) => s.nombre).join(' + ')}</div>
      </>) : <Cargando />}
      {nota && <p className="mt-3 border-t border-borde pt-3 text-sm text-tenue">{nota}</p>}
    </section>
  );
}

function Recibir({ codigo, yo, pub, recargarPub, onSalir }: { codigo: string; yo: any; pub: any; recargarPub: () => Promise<void>; onSalir: () => void }) {
  const c = pub.cita;
  const ahora: string = pub.ahora, hoy = ahora.slice(0, 10), dia = c.inicio.slice(0, 10);
  const ajena = yo.rol === 'barbero' && c.barbero_id !== yo.barbero_id;
  const ruta = !ajena && c.estado !== 'cancelada' ? `/agenda?fecha=${dia}&barbero=${c.barbero_id}` : null;
  const { datos: ag, error, recargar } = useDatos<any>(ruta, 15000);
  const [ocupado, setOcupado] = useState(false);
  const [fallo, setFallo] = useState('');
  const [hecho, setHecho] = useState('');
  const [captura, setCaptura] = useState(false);
  const [escanear, setEscanear] = useState(false);
  // La sesión venció: vuelve a pedir el PIN
  useEffect(() => { if (error?.estado === 401) onSalir(); }, [error, onSalir]);

  const cita = ag?.citas.find((x: any) => x.codigo === codigo);
  const enSilla = ag?.citas.find((x: any) => x.estado === 'en_atencion' && x.codigo !== codigo && x.barbero_id === c.barbero_id);
  const nombre: string = cita?.nombre || c.nombre_publico;
  const primero = (n: string) => n.split(' ')[0];
  const estado: string = cita?.estado ?? c.estado;
  const faltan = minutosEntre(ahora, c.inicio);
  const tol: number = ag?.barberia?.tolerancia_min ?? pub.barberia.tolerancia_min;
  const llegada = faltan > 5 ? `Llegó ${duracion(faltan)} antes de su hora.` : faltan >= -5 ? 'Llegó a tiempo.'
    : faltan + tol > 0 ? `Llegó ${-faltan} min tarde, dentro de la tolerancia.` : `Llegó ${-faltan} min tarde: ya pasó la tolerancia de ${tol} min.`;

  async function hacer(pasos: [number, string][], listo: string) {
    setOcupado(true); setFallo('');
    try {
      for (const [id, accion] of pasos) await api(`/citas/${id}/accion`, { accion });
      setHecho(listo); navigator.vibrate?.(80);
    } catch (e: any) { setFallo(e.message); }
    finally { await Promise.all([recargar(), recargarPub()]); setOcupado(false); }
  }

  return (
    <Pagina>
      <div className="flex items-center justify-between">
        <Logo />
        <Link to="/barbero" className="text-sm text-tenue underline">Mi agenda</Link>
      </div>
      <Tarjeta pub={pub} codigo={codigo} nombre={cita?.nombre} />

      <div className="mt-4" aria-live="polite">
        {hecho && <div className="mb-3"><Aviso tono="verde">{hecho}</Aviso></div>}
        {fallo && <div className="mb-3"><Aviso>{fallo}</Aviso></div>}
      </div>

      {ajena ? (
        <div className="rounded-2xl border border-borde bg-carta p-4">
          <div className="display text-3xl">Esta cita es con {c.barbero}</div>
          <p className="mt-1 text-tenue">Solo {c.barbero} o el dueño pueden recibirla.</p>
          <button className="btn btn-linea mt-4" onClick={onSalir}>Soy {c.barbero} · Entrar con mi PIN</button>
        </div>
      ) : estado === 'cancelada' ? (
        <Aviso>Esta cita fue cancelada.</Aviso>
      ) : !ag ? <Cargando /> : !cita ? (
        <Aviso>No encontramos esta cita en la agenda de {dia === hoy ? 'hoy' : diaTexto(dia, hoy)}.</Aviso>
      ) : (<>
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-2xl border border-borde bg-carta p-4">
          <dt className="text-tenue">Total</dt><dd className="display text-right text-3xl text-oro">{L(cita.total_l)}</dd>
          {cita.duracion_min ? (<><dt className="text-tenue">Duración</dt><dd className="text-right font-semibold">{duracion(cita.duracion_min)}</dd></>) : null}
          {cita.recargo_l > 0 && (<><dt className="text-tenue">Recargo</dt><dd className="text-right font-semibold">{L(cita.recargo_l)}</dd></>)}
          <dt className="text-tenue">Cliente</dt>
          <dd className="text-right font-semibold">{cita.visitas > 0 ? `${cita.visitas} ${cita.visitas === 1 ? 'visita' : 'visitas'}` : 'Primera vez'}
            {cita.no_llegadas > 0 && <span className="text-rojo"> · faltó {cita.no_llegadas} {cita.no_llegadas === 1 ? 'vez' : 'veces'}</span>}</dd>
        </dl>
        {cita.con_comprobante ? (
          <button className="mt-2 flex w-full items-center gap-2 rounded-xl border border-verde bg-verde/15 px-4 py-3 text-lg font-semibold" onClick={() => setCaptura(true)}>🧾 Pagó por transferencia · Ver captura</button>
        ) : null}

        <div className="mt-4">
          {estado === 'agendada' && dia > hoy && <Aviso>Esta cita es para {diaTexto(dia, hoy)}. Se recibe ese día.</Aviso>}
          {estado === 'agendada' && dia < hoy && <Aviso>Esta cita era para el {diaTexto(dia, hoy)}.</Aviso>}
          {estado === 'agendada' && dia === hoy && (<>
            <p className="mb-3 text-center text-lg">{llegada}</p>
            {enSilla ? (<>
              <p className="mb-2 text-center text-tenue">En la silla está <b className="text-crema">{enSilla.nombre}</b>.</p>
              <button className="btn btn-exito !min-h-24 !text-2xl" disabled={ocupado}
                onClick={() => hacer([[enSilla.id, 'termine'], [cita.id, 'llego']], `Listo: terminaste con ${primero(enSilla.nombre)} y ${primero(nombre)} ya está en la silla.`)}>
                Terminé con {primero(enSilla.nombre)} · Empezar con {primero(nombre)}</button>
              <p className="mt-2 text-center text-sm text-tenue">¿Todavía no terminas? Vuelve a escanear su QR cuando termines.</p>
            </>) : (
              <button className="btn btn-exito !min-h-24 !text-2xl" disabled={ocupado}
                onClick={() => hacer([[cita.id, 'llego']], `Listo: ${primero(nombre)} ya está en la silla.`)}>Llegó · Empezar</button>
            )}
          </>)}
          {estado === 'en_atencion' && (<>
            {!hecho && <Aviso tono="verde">{primero(nombre)} ya está en la silla.</Aviso>}
            <button className="btn btn-secundario mt-3 !min-h-24 !text-2xl" disabled={ocupado}
              onClick={() => hacer([[cita.id, 'termine']], `Listo: terminaste con ${primero(nombre)}.`)}>Terminé</button>
          </>)}
          {estado === 'terminada' && !hecho && <Aviso tono="verde">{primero(nombre)} ya fue atendido.</Aviso>}
          {estado === 'no_llego' && (
            cita.recuperada ? <Aviso>Esta cita se marcó como “no llegó” y ya se recuperó en otra hora.</Aviso>
            : dia !== hoy ? <Aviso>Esta cita se marcó como “no llegó”.</Aviso>
            : (<>
              <Aviso>Esta cita se marcó como “no llegó”.</Aviso>
              <button className="btn btn-exito mt-3 !min-h-20 !text-2xl" disabled={ocupado || !!enSilla}
                onClick={() => hacer([[cita.id, 'deshacer'], [cita.id, 'llego']], `Listo: ${primero(nombre)} ya está en la silla.`)}>Sí llegó · Empezar</button>
              {enSilla && <p className="mt-2 text-center text-sm text-tenue">Primero termina con {primero(enSilla.nombre)}.</p>}
            </>)
          )}
        </div>
      </>)}

      <div className="mt-6 grid grid-cols-2 gap-2">
        <button className="btn btn-linea !border-oro !text-oro" onClick={() => setEscanear(true)}>Escanear otro</button>
        <Link to="/barbero" className="btn btn-linea">Ir a la agenda</Link>
      </div>
      {captura && cita && <VerComprobante cita={cita} onCerrar={() => setCaptura(false)} />}
      {escanear && <Escaner onCerrar={() => { setEscanear(false); setHecho(''); setFallo(''); }} />}
    </Pagina>
  );
}
