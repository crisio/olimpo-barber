import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { DEMO, api, token } from '../api';
import Agenda from '../Agenda';
import CompartirQR from '../CompartirQR';
import Notificaciones from '../Notificaciones';
import { MisNumeros } from '../Personal';
import { Aviso, Cargando, Logo, Pagina, useDatos } from '../ui';

export default function Barbero() {
  const [dentro, setDentro] = useState(!!token.leer());
  const { datos: yo, error, recargar } = useDatos<any>(dentro ? '/auth/yo' : null);
  const [vista, setVista] = useState<'agenda' | 'numeros' | 'qr'>('agenda');
  if (dentro && error?.estado === 401) { token.guardar(null); setDentro(false); }
  if (!dentro) return <Entrar onListo={() => setDentro(true)} />;
  if (yo?.cambiar_pin) return <CambiarPin onListo={recargar} />;
  return (
    <Pagina>
      <div className="flex items-center justify-between">
        <Logo />
        <button className="text-sm text-tenue underline" onClick={async () => { await api('/auth/salir', {}).catch(() => {}); token.guardar(null); setDentro(false); }}>Salir</button>
      </div>
      {yo && (
        <div className="mt-4 flex gap-2">
          <button aria-pressed={vista === 'agenda'} onClick={() => setVista('agenda')} className={`pestana flex-1 border py-2 ${vista === 'agenda' ? 'border-crema bg-crema text-fondo' : 'border-borde'}`}>Agenda</button>
          {(yo.version ?? 0) >= 6 && yo.atiende && yo.permisos?.ver_ganancias !== false && (
            <button aria-pressed={vista === 'numeros'} onClick={() => setVista('numeros')} className={`pestana flex-1 border py-2 ${vista === 'numeros' ? 'border-crema bg-crema text-fondo' : 'border-borde'}`}>Mis números</button>
          )}
          <button aria-pressed={vista === 'qr'} onClick={() => setVista('qr')} className={`pestana flex-1 border py-2 ${vista === 'qr' ? 'border-crema bg-crema text-fondo' : 'border-borde'}`}>Mi QR</button>
          {yo.rol === 'dueno' && <Link to="/dueno" className="pestana flex-1 border border-oro py-2 text-center text-oro">Panel</Link>}
        </div>
      )}
      <div className="mt-4">
        {!yo ? <Cargando /> : vista === 'agenda' ? <><Notificaciones /><Agenda rol={yo.rol} yo={yo} /></>
          : vista === 'numeros' ? <MisNumeros barbero={yo.barbero_id} />
          : <CompartirQR barberoId={yo.atiende ? yo.barbero_id : null} />}
      </div>
    </Pagina>
  );
}

/** Pantalla obligatoria cuando se entró con un PIN temporal. */
export function CambiarPin({ onListo }: { onListo: () => void }) {
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [fallo, setFallo] = useState('');
  const largoOk = a.length === 6;
  async function guardar(e: React.FormEvent) {
    e.preventDefault();
    if (a !== b) { setFallo('Los dos PIN no coinciden.'); return; }
    try { await api('/auth/cambiar-pin', { pin: a }); onListo(); } catch (x: any) { setFallo(x.message); }
  }
  const campo = (id: string, etiqueta: string, v: string, set: (s: string) => void) => (
    <label className="mt-4 block text-sm text-tenue" htmlFor={id}>{etiqueta}
      <input id={id} type="password" inputMode="numeric" autoComplete="new-password" maxLength={6} className="campo titulo mt-1 text-center !text-4xl tracking-[.4em]" value={v} onChange={(e) => { set(e.target.value.replace(/\D/g, '')); setFallo(''); }} />
    </label>
  );
  return (
    <Pagina>
      <Logo />
      <form className="mt-6" onSubmit={guardar}>
        <div className="etiqueta">Primera vez</div><h1 className="display mt-1 text-4xl">Crea tu PIN</h1>
        <p className="mt-2 text-tenue">Entraste con un PIN temporal. Elige uno nuevo de 6 números que solo tú conozcas.</p>
        {fallo && <div className="mt-4"><Aviso>{fallo}</Aviso></div>}
        {campo('pin-nuevo', 'PIN nuevo', a, setA)}
        {campo('pin-repetir', 'Repite el PIN', b, setB)}
        <button className="btn btn-primario mt-6" disabled={!largoOk || b.length !== a.length}>Guardar mi PIN</button>
      </form>
    </Pagina>
  );
}

/** Entrada del equipo: ¿quién eres? y PIN. `arriba` y `abajo` permiten darle contexto (por ejemplo, al recibir un cliente). */
export function Entrar({ onListo, arriba, abajo, elegido }: { onListo: () => void; arriba?: ReactNode; abajo?: ReactNode; elegido?: number }) {
  const { datos } = useDatos<any>('/barberia');
  // undefined: todavía no elige (se propone `elegido`, p. ej. el barbero de la cita); null: volvió a la lista
  const [eleccion, setQuien] = useState<any>(undefined);
  const quien = eleccion === undefined ? (datos?.personal ?? datos?.barberos ?? []).find((b: any) => b.id === elegido) ?? null : eleccion;
  const [pin, setPin] = useState('');
  const [fallo, setFallo] = useState('');
  async function probar(p: string) {
    try { const r = await api('/auth/pin', { barbero_id: quien.id, pin: p }); token.guardar(r.token); onListo(); }
    catch (e: any) { setFallo(e.message); setPin(''); }
  }
  function tecla(d: string) {
    setFallo('');
    const largo = 6; // todos los PIN son de 6 números
    const p = (pin + d).slice(0, largo);
    setPin(p);
    if (p.length === largo) probar(p);
  }
  return (
    <Pagina>
      <Logo />
      {arriba}
      {!datos ? <Cargando /> : !quien ? (
        <div className="mt-6">
          <div className="etiqueta">Equipo</div><h1 className="display mt-1 text-4xl">¿Quién eres?</h1>
          <div className="mt-4 grid gap-3">
            {(datos.personal ?? datos.barberos).map((b: any) => (
              <button key={b.id} className="btn btn-linea !min-h-20 !font-titulo !font-medium !normal-case !tracking-normal !text-2xl" onClick={() => setQuien(b)}>{b.nombre}</button>
            ))}
          </div>
          {abajo ?? <p className="mt-6 text-center text-sm text-tenue"><Link className="underline" to="/dueno">Soy el dueño</Link> · <Link className="underline" to="/">Inicio</Link></p>}
        </div>
      ) : (
        <div className="mt-6">
          <div className="etiqueta">Entrada</div><h1 className="display mt-1 text-4xl">PIN de {quien.apodo || quien.nombre}</h1>
          <div className="mt-4 flex justify-center gap-3" aria-label={`${pin.length} de 6 dígitos`}>
            {[0, 1, 2, 3, 4, 5].map((i) => <div key={i} className={`h-5 w-5 rounded-full border border-crema ${i < pin.length ? 'bg-crema' : ''}`} />)}
          </div>
          {fallo && <div className="mt-4"><Aviso>{fallo}</Aviso></div>}
          <div className="mt-5 grid grid-cols-3 gap-2" data-sin-registro>
            {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => <button key={d} className="btn btn-linea !min-h-20 !text-4xl" onClick={() => tecla(d)}>{d}</button>)}
            <button className="btn btn-linea !min-h-20" onClick={() => { setQuien(null); setPin(''); setFallo(''); }}>Atrás</button>
            <button className="btn btn-linea !min-h-20 !text-4xl" onClick={() => tecla('0')}>0</button>
            <button className="btn btn-linea !min-h-20" onClick={() => setPin(pin.slice(0, -1))}>Borrar</button>
          </div>
          <p className="mt-4 text-center text-sm text-tenue">{DEMO ? 'En la demostración el PIN es 111111.' : '¿No tienes PIN? Pídeselo al dueño.'}</p>
        </div>
      )}
    </Pagina>
  );
}
