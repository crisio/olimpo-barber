// Cuenta del cliente: entrar, crear cuenta, recuperar la contraseña y, ya dentro, sus citas, pagos,
// barbero favorito, avisos en el teléfono y sus datos.
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { DEMO, ErrorApi, L, METODOS, api, cuandoTexto, cuenta, estadoCita, serviciosTexto, telLocal } from '../api';
import { Aviso, Cargando, Logo, Pagina, useDatos } from '../ui';
import { Retrato, fechaCorta } from '../catalogo';

export default function Cuenta() {
  const [hay, setHay] = useState(!!cuenta.leer());
  return hay ? <MiCuenta onSalir={() => setHay(false)} /> : <Entrar onListo={() => setHay(true)} />;
}


function Entrar({ onListo }: { onListo: () => void }) {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [modo, setModo] = useState<'entrar' | 'crear' | 'olvide' | 'codigo'>('entrar');
  const [usuario, setUsuario] = useState('');
  const [clave, setClave] = useState('');
  const [nombre, setNombre] = useState('');
  const [tel, setTel] = useState('');
  const [email, setEmail] = useState('');
  const [codigo, setCodigo] = useState('');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [enviando, setEnviando] = useState(false);
  useEffect(() => { setError(''); }, [modo]);

  const listo = (t: string) => {
    cuenta.guardar(t);
    const volver = params.get('volver');
    if (volver && volver.startsWith('/')) nav(volver, { replace: true }); else onListo();
  };
  async function enviar(e: React.FormEvent) {
    e.preventDefault(); setEnviando(true); setError(''); setInfo('');
    try {
      if (modo === 'entrar') listo((await api('/cuenta/entrar', { usuario, clave })).token);
      else if (modo === 'crear') listo((await api('/cuenta/registro', { nombre, telefono: tel, email: email || undefined, clave })).token);
      else if (modo === 'olvide') {
        const r = await api('/cuenta/recuperar', { usuario });
        setModo('codigo');
        setInfo(r.correo ? `Te enviamos un código de 6 números a ${r.correo}.${r.codigo_dev ? ` (Prueba: ${r.codigo_dev})` : ''}` :
          'Tu cuenta no tiene correo. Pídele a la barbería una contraseña temporal y cámbiala al entrar.');
      } else {
        await api('/cuenta/restablecer', { usuario, codigo, clave });
        setModo('entrar'); setClave(''); setInfo('Listo. Entra con tu nueva contraseña.');
      }
    } catch (x) { setError((x as ErrorApi).message); } finally { setEnviando(false); }
  }

  const titulo = { entrar: 'Entra a tu cuenta', crear: 'Crea tu cuenta', olvide: 'Recupera tu contraseña', codigo: 'Nueva contraseña' }[modo];
  return (
    <Pagina>
      <div className="flex items-center justify-between"><Logo /><Link to="/" className="text-sm text-tenue underline">Inicio</Link></div>
      <div className="mt-8 text-center">
        <div className="etiqueta">Mi cuenta</div>
        <h1 className="titulo mt-2 text-4xl">{titulo}</h1>
        {modo === 'crear' && <p className="cursiva mt-2 text-xl text-tenue">Tus citas, tus pagos y tu barbero favorito en un solo lugar.</p>}
      </div>
      {(modo === 'entrar' || modo === 'crear') && (
        <div className="mt-6 grid grid-cols-2 gap-1 rounded-full border border-borde p-1">
          {(['entrar', 'crear'] as const).map((m) => (
            <button key={m} className={`pestana py-2.5 ${modo === m ? 'bg-crema text-fondo' : 'text-tenue'}`} onClick={() => setModo(m)}>{m === 'entrar' ? 'Entrar' : 'Crear cuenta'}</button>
          ))}
        </div>
      )}
      {info && <div className="mt-4"><Aviso tono="verde">{info}</Aviso></div>}
      {error && <div className="mt-4"><Aviso>{error}</Aviso></div>}
      <form className="mt-5 grid gap-1" onSubmit={enviar}>
        {modo === 'crear' && (<>
          <label className="text-sm text-tenue" htmlFor="c-nombre">Nombre y apellido</label>
          <input id="c-nombre" className="campo" autoComplete="name" maxLength={40} value={nombre} onChange={(e) => setNombre(e.target.value)} />
          <label className="mt-3 text-sm text-tenue" htmlFor="c-tel">Número de celular</label>
          <div className="flex gap-2"><span className="campo !w-auto text-tenue">+504</span>
            <input id="c-tel" className="campo" inputMode="numeric" autoComplete="tel-national" maxLength={9} value={tel} onChange={(e) => setTel(e.target.value.replace(/[^\d-]/g, ''))} placeholder="9999-9999" /></div>
          <label className="mt-3 text-sm text-tenue" htmlFor="c-email">Correo (opcional, para recuperar tu contraseña)</label>
          <input id="c-email" className="campo" type="email" autoComplete="email" maxLength={80} value={email} onChange={(e) => setEmail(e.target.value)} />
        </>)}
        {modo !== 'crear' && (<>
          <label className="text-sm text-tenue" htmlFor="c-usuario">Tu número o tu correo</label>
          <input id="c-usuario" className="campo" autoComplete="username" maxLength={80} value={usuario} onChange={(e) => setUsuario(e.target.value)} placeholder="9999-9999" disabled={modo === 'codigo'} />
        </>)}
        {modo === 'codigo' && (<>
          <label className="mt-3 text-sm text-tenue" htmlFor="c-codigo">Código</label>
          <input id="c-codigo" className="campo tracking-[.4em]" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={codigo} onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ''))} />
        </>)}
        {modo !== 'olvide' && (<>
          <label className="mt-3 text-sm text-tenue" htmlFor="c-clave">{modo === 'codigo' ? 'Nueva contraseña' : 'Contraseña'}</label>
          <input id="c-clave" className="campo" type="password" autoComplete={modo === 'entrar' ? 'current-password' : 'new-password'} maxLength={72} value={clave} onChange={(e) => setClave(e.target.value)} />
          {modo !== 'entrar' && <p className="text-xs text-tenue">Al menos 6 caracteres.</p>}
        </>)}
        <button className="btn btn-primario mt-5" disabled={enviando || DEMO}>
          {enviando ? 'Un momento…' : { entrar: 'Entrar', crear: 'Crear mi cuenta', olvide: 'Enviarme un código', codigo: 'Guardar contraseña' }[modo]}
        </button>
        {DEMO && <p className="mt-2 text-center text-sm text-tenue">Las cuentas no funcionan en la demostración.</p>}
      </form>
      {modo === 'entrar' && <button className="mt-4 w-full text-center text-sm text-tenue underline" onClick={() => setModo('olvide')}>Olvidé mi contraseña</button>}
      {(modo === 'olvide' || modo === 'codigo') && <button className="mt-4 w-full text-center text-sm text-tenue underline" onClick={() => setModo('entrar')}>Volver</button>}
      {modo === 'crear' && <p className="mt-4 text-center text-xs text-tenue">Si ya reservaste con ese número, tus citas aparecen solas en tu cuenta. <Link className="underline" to="/privacidad">Aviso de privacidad</Link></p>}
    </Pagina>
  );
}

function MiCuenta({ onSalir }: { onSalir: () => void }) {
  const { datos, error, recargar } = useDatos<any>('/cuenta', 30000);
  const { datos: gen } = useDatos<any>('/barberia');
  const [editar, setEditar] = useState(false);
  const [msj, setMsj] = useState('');
  useEffect(() => {
    if (error && (error as ErrorApi).estado === 401) { cuenta.guardar(null); onSalir(); }
  }, [error, onSalir]);
  if (!datos) return <Pagina><Logo />{error ? <div className="mt-6"><Aviso>{error.message}</Aviso></div> : <Cargando />}</Pagina>;
  const { cuenta: cu, proximas, historial, pagos, visitas, ahora } = datos;
  const barberos: any[] = gen?.barberos ?? [];
  const masVisitado = barberos.find((x) => x.id === datos.barbero_mas_visitado);

  async function salir() {
    await api('/cuenta/salir', {}).catch(() => {});
    cuenta.guardar(null); onSalir();
  }
  async function favorito(id: number | null) {
    try { await api('/cuenta', { barbero_favorito: id }, 'PUT'); recargar(); setMsj('Guardado tu barbero favorito.'); }
    catch (e: any) { setMsj(e.message); }
  }

  return (
    <Pagina>
      <div className="flex items-center justify-between"><Logo /><Link to="/" className="text-sm text-tenue underline">Inicio</Link></div>
      <header className="mt-8 text-center">
        <div className="etiqueta">Mi cuenta</div>
        <h1 className="titulo mt-2 text-4xl">{cu.nombre}</h1>
        <p className="mt-1 text-tenue">+504 {telLocal(cu.telefono)}{cu.email ? ` · ${cu.email}` : ''}</p>
        <p className="mt-1 text-sm text-tenue">{visitas} {visitas === 1 ? 'visita' : 'visitas'}{masVisitado ? ` · vas más con ${masVisitado.nombre}` : ''}</p>
      </header>
      {msj && <div className="mt-4"><Aviso tono="verde">{msj}</Aviso></div>}

      <Link to="/agendar" className="btn btn-primario mt-6">Agendar una cita</Link>

      <section className="mt-10">
        <h2 className="etiqueta">Próximas citas</h2>
        {proximas.length === 0 && <p className="mt-3 text-tenue">No tienes citas pendientes.</p>}
        <ul className="mt-3 grid grid-cols-1 gap-2">
          {proximas.map((c: any) => <FilaCita key={c.codigo} c={c} ahora={ahora} />)}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="etiqueta">Barbero favorito</h2>
        <p className="mt-1 text-sm text-tenue">Lo elegimos por ti al agendar.</p>
        <div className="mt-3 grid gap-2">
          {barberos.map((x) => (
            <button key={x.id} aria-pressed={cu.barbero_favorito === x.id} onClick={() => favorito(cu.barbero_favorito === x.id ? null : x.id)}
              className={`flex items-center gap-3 rounded-xl border px-4 py-3 text-left ${cu.barbero_favorito === x.id ? 'border-oro bg-oro/[.08]' : 'border-borde bg-carta'}`}>
              <Retrato clave={x.foto_key} nombre={x.nombre} className="h-10 w-10" />
              <span className="display flex-1 text-xl">{x.nombre}</span>
              <span className={cu.barbero_favorito === x.id ? 'text-oro' : 'text-borde'}>★</span>
            </button>
          ))}
        </div>
      </section>

      <AvisosCuenta />

      {historial.length > 0 && (
        <section className="mt-10">
          <h2 className="etiqueta">Historial</h2>
          <ul className="mt-3 grid grid-cols-1 gap-2">{historial.map((c: any) => <FilaCita key={c.codigo} c={c} ahora={ahora} />)}</ul>
        </section>
      )}

      {pagos.length > 0 && (
        <section className="mt-10">
          <h2 className="etiqueta">Mis pagos</h2>
          <ul className="mt-3 divide-y divide-borde rounded-2xl bg-carta px-4">
            {pagos.map((p: any) => (
              <li key={p.id} className="flex items-center justify-between py-3 text-sm">
                <span>{fechaCorta(p.fecha)} · {METODOS[p.metodo] ?? p.metodo}{p.tipo === 'anticipo' ? ' · anticipo' : p.tipo === 'devolucion' ? ' · devolución' : ''}
                  <Link className="ml-2 text-tenue underline" to={`/c/${p.codigo}`}>{p.codigo}</Link></span>
                <span className={`display text-xl ${p.tipo === 'devolucion' ? 'text-rojo' : 'text-oro'}`}>{p.tipo === 'devolucion' ? '−' : ''}{L(p.monto_l)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-10">
        {editar ? <EditarDatos cu={cu} onListo={(m) => { setEditar(false); setMsj(m); recargar(); }} onCancelar={() => setEditar(false)} />
          : <button className="btn btn-linea" onClick={() => setEditar(true)}>Cambiar mis datos o contraseña</button>}
        <button className="btn btn-linea mt-2 text-tenue" onClick={salir}>Salir de mi cuenta</button>
      </section>
    </Pagina>
  );
}

function FilaCita({ c, ahora }: { c: any; ahora: string }) {
  const e = estadoCita(c);
  const color = e.tono === 'verde' ? 'text-verde' : e.tono === 'rojo' ? 'text-rojo' : e.tono === 'oro' ? 'text-oro' : 'text-tenue';
  return (
    <li>
      <Link to={`/c/${c.codigo}`} className="block rounded-2xl bg-carta px-4 py-3">
        <div className="flex items-center justify-between gap-3">
          <span className="display text-xl first-letter:uppercase">{cuandoTexto(c.inicio, ahora)}</span>
          <span className={`text-xs uppercase tracking-[.16em] ${color}`}>{e.texto}</span>
        </div>
        <div className="mt-1 flex items-center justify-between gap-3 text-sm text-tenue">
          <span className="truncate">{serviciosTexto(c.servicios)} · {c.barbero}</span>
          <span className="shrink-0">{L(c.total_l)}</span>
        </div>
        {c.estado === 'terminada' && !c.mi_resena && <div className="mt-1 text-sm text-oro">Califica tu visita →</div>}
        {['agendada', 'en_atencion'].includes(c.estado) && <div className="mt-1 text-sm text-oro">Ver mi QR →</div>}
      </Link>
    </li>
  );
}

function EditarDatos({ cu, onListo, onCancelar }: { cu: any; onListo: (m: string) => void; onCancelar: () => void }) {
  const [nombre, setNombre] = useState(cu.nombre);
  const [email, setEmail] = useState(cu.email ?? '');
  const [actual, setActual] = useState('');
  const [nueva, setNueva] = useState('');
  const [error, setError] = useState('');
  async function guardar(e: React.FormEvent) {
    e.preventDefault(); setError('');
    try {
      await api('/cuenta', { nombre, email, ...(nueva ? { clave_actual: actual, clave_nueva: nueva } : {}) }, 'PUT');
      onListo(nueva ? 'Datos y contraseña guardados.' : 'Datos guardados.');
    } catch (x: any) { setError(x.message); }
  }
  return (
    <form className="grid gap-1 rounded-2xl bg-carta p-5" onSubmit={guardar}>
      <label className="text-sm text-tenue" htmlFor="e-nombre">Nombre</label>
      <input id="e-nombre" className="campo" value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} />
      <label className="mt-3 text-sm text-tenue" htmlFor="e-email">Correo</label>
      <input id="e-email" className="campo" type="email" value={email} maxLength={80} onChange={(e) => setEmail(e.target.value)} />
      <div className="mt-4 text-sm text-tenue">Cambiar contraseña (opcional)</div>
      <input className="campo" type="password" autoComplete="current-password" placeholder="Contraseña actual" aria-label="Contraseña actual" value={actual} onChange={(e) => setActual(e.target.value)} />
      <input className="campo mt-2" type="password" autoComplete="new-password" placeholder="Nueva contraseña" aria-label="Nueva contraseña" value={nueva} onChange={(e) => setNueva(e.target.value)} />
      {error && <div className="mt-3"><Aviso>{error}</Aviso></div>}
      <button className="btn btn-primario mt-4">Guardar</button>
      <button type="button" className="btn btn-linea mt-2" onClick={onCancelar}>Cancelar</button>
    </form>
  );
}

/** Avisos en el teléfono: confirmación, recordatorio, cambios y promociones. */
function AvisosCuenta() {
  const [estado, setEstado] = useState<'no' | 'apagadas' | 'activas' | 'bloqueadas' | 'ios'>('no');
  const [msj, setMsj] = useState('');
  useEffect(() => {
    (async () => {
      const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
      const instalada = window.matchMedia('(display-mode: standalone)').matches || (navigator as any).standalone === true;
      if (ios && !instalada) return setEstado('ios');
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (!reg || !('PushManager' in window) || !('Notification' in window)) return;
      if (Notification.permission === 'denied') return setEstado('bloqueadas');
      const sub = await reg.pushManager.getSubscription();
      setEstado(sub && Notification.permission === 'granted' ? 'activas' : 'apagadas');
    })().catch(() => {});
  }, []);
  async function activar() {
    setMsj('');
    try {
      if ((await Notification.requestPermission()) !== 'granted') { setEstado('bloqueadas'); return; }
      const reg = (await navigator.serviceWorker.getRegistration())!;
      const { clave } = await api('/cuenta/push/clave');
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: clave }));
      await api('/cuenta/push/suscribir', sub.toJSON());
      setEstado('activas');
    } catch (e: any) { setMsj(e?.message || 'No se pudo activar en este teléfono.'); }
  }
  if (estado === 'no' || DEMO) return null;
  return (
    <section className="mt-10 rounded-2xl border border-borde p-5">
      <h2 className="etiqueta">Avisos en este teléfono</h2>
      {estado === 'activas' && <p className="mt-2 text-sm">✓ Activados. Te avisamos cuando confirmen tu cita, antes de tu hora, si cambia algo y de las promociones.</p>}
      {estado === 'apagadas' && (<>
        <p className="mt-2 text-sm text-tenue">Recibe la confirmación, el recordatorio antes de tu hora, los cambios y las promociones.</p>
        <button className="btn btn-secundario mt-3 !min-h-12" onClick={activar}>Activar avisos</button>
      </>)}
      {estado === 'bloqueadas' && <p className="mt-2 text-sm text-tenue">Los avisos están bloqueados en los ajustes del navegador para este sitio.</p>}
      {estado === 'ios' && <p className="mt-2 text-sm text-tenue">En iPhone, primero agrega la app a tu pantalla de inicio (Compartir → Agregar a inicio) y ábrela desde ahí.</p>}
      {msj && <div className="mt-3"><Aviso>{msj}</Aviso></div>}
    </section>
  );
}
