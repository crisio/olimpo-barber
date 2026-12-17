// Perfil público de un barbero: foto, especialidades, servicios que hace, horario, días libres, reseñas y trabajos.
import { Fragment } from 'react';
import { Link, useParams } from 'react-router-dom';
import { L, hora12 } from '../api';
import { Aviso, Cargando, Logo, Pagina, useDatos } from '../ui';
import { Galeria, Nota, Resena, Retrato, fechaCorta } from '../catalogo';

const DIAS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
/** El horario puede venir como [abre, cierra] o como lista de tramos [[a, b], [c, d]]. */
function textoDia(v: any) {
  if (!v) return 'Descansa';
  const tramos: [string, string][] = Array.isArray(v[0]) ? v : [v];
  return tramos.map(([a, b]) => `${hora12(a)} a ${hora12(b)}`).join(' y ');
}

export default function Equipo() {
  const { id = '' } = useParams();
  const { datos, error } = useDatos<any>(`/equipo/${Number(id) || 0}`);
  const { datos: gen } = useDatos<any>('/barberia');
  if (error && !datos) return <Pagina><Logo /><div className="mt-6"><Aviso>{error.message}</Aviso></div><Link to="/" className="btn btn-linea mt-4">Volver</Link></Pagina>;
  if (!datos) return <Pagina><Logo /><Cargando /></Pagina>;
  const b = datos.barbero;
  const horario = b.horario ?? gen?.barberia?.horario ?? null;
  return (
    <Pagina>
      <div className="flex items-center justify-between"><Logo /><Link to="/" className="text-sm text-tenue underline">Inicio</Link></div>
      <header className="mt-8 flex flex-col items-center text-center">
        <Retrato clave={b.foto_key} nombre={b.nombre} className="h-32 w-32" />
        <div className="etiqueta mt-5">Barbero</div>
        <h1 className="titulo mt-2 text-4xl">{b.nombre}</h1>
        {b.apodo && <div className="cursiva mt-1 text-2xl text-tenue">“{b.apodo}”</div>}
        <div className="mt-2"><Nota promedio={datos.promedio} cuantas={datos.cuantas} /></div>
        {datos.trabajos > 0 && <div className="mt-1 text-sm text-tenue">{datos.trabajos} {datos.trabajos === 1 ? 'cliente atendido' : 'clientes atendidos'}</div>}
      </header>
      {b.descripcion && <p className="cursiva mx-auto mt-6 max-w-sm text-center text-xl leading-snug text-crema/90">{b.descripcion}</p>}
      {b.especialidades && (
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {String(b.especialidades).split(/[,·]/).map((x: string) => x.trim()).filter(Boolean).map((x: string) => (
            <span key={x} className="rounded-full border border-oro/40 px-3 py-1 text-xs uppercase tracking-[.14em] text-oro">{x}</span>
          ))}
        </div>
      )}

      <Link to={`/agendar?barbero=${b.id}`} className="btn btn-primario mt-8">Agendar con {b.nombre}</Link>

      {datos.dias_libres?.length > 0 && (
        <div className="mt-4 grid gap-2">
          {datos.dias_libres.map((x: any, i: number) => (
            <Aviso key={i} tono="info">No atiende {x.desde === x.hasta ? `el ${fechaCorta(x.desde)}` : `del ${fechaCorta(x.desde)} al ${fechaCorta(x.hasta)}`}{x.motivo ? ` · ${x.motivo}` : ''}</Aviso>
          ))}
        </div>
      )}

      <section className="mt-12">
        <h2 className="etiqueta text-center">Servicios</h2>
        <ul className="mt-4 grid gap-1.5">
          {datos.servicios.map((s: any) => (
            <li key={s.id} className="flex items-baseline justify-between rounded-xl bg-carta px-4 py-3">
              <span className="display text-xl">{s.nombre}</span><span className="display text-xl text-oro">{L(s.precio_l)}</span>
            </li>
          ))}
        </ul>
      </section>

      {horario && (
        <section className="mt-12">
          <h2 className="etiqueta text-center">Horario</h2>
          <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 rounded-2xl bg-carta px-5 py-4 text-sm">
            {[1, 2, 3, 4, 5, 6, 0].map((d) => (
              <Fragment key={d}>
                <dt className="text-tenue">{DIAS[d]}</dt>
                <dd className={`text-right ${horario[String(d)] ? '' : 'text-tenue'}`}>{textoDia(horario[String(d)])}</dd>
              </Fragment>
            ))}
          </dl>
        </section>
      )}

      {datos.fotos.length > 0 && (
        <section className="mt-12">
          <h2 className="etiqueta text-center">Sus trabajos</h2>
          <div className="mt-4"><Galeria fotos={datos.fotos} /></div>
        </section>
      )}

      {datos.resenas.length > 0 && (
        <section className="mt-12">
          <h2 className="etiqueta text-center">Reseñas</h2>
          <ul className="mt-4 grid gap-2">{datos.resenas.map((r: any, i: number) => <Resena key={i} r={r} />)}</ul>
        </section>
      )}
    </Pagina>
  );
}
