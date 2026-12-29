// Instrucciones de uso para clientes, barberos y el administrador.
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Logo, Pagina } from '../ui';

type Tema = { titulo: string; pasos: string[] };
const GUIAS: Record<'cliente' | 'barbero' | 'admin', { nombre: string; temas: Tema[] }> = {
  cliente: {
    nombre: 'Clientes',
    temas: [
      { titulo: 'Reservar una cita', pasos: [
        'Toca “Agendar mi cita” en el inicio, o toca un servicio o una promoción.',
        'Escribe tu nombre (y tu WhatsApp si quieres avisos por ahí).',
        'Elige uno o varios servicios. Si eliges Colocho, escoge el tipo: colocho, ondulación o semiondulación.',
        'Elige un barbero o “Cualquier barbero”, el día y la hora. Solo ves horas libres.',
        'Revisa el total y el tiempo, escribe una nota si quieres, elige cómo vas a pagar y toca “Reservar mi cita”.',
      ] },
      { titulo: 'Tu código QR', pasos: [
        'Al reservar ves tu cita con un código QR. Guarda esa pantalla o entra a “Mi cuenta”.',
        'Al llegar, muéstrale el QR al barbero: lo escanea y quedas recibido.',
      ] },
      { titulo: 'Cambiar o cancelar', pasos: [
        'Abre tu cita y toca “Cambiar hora” o “Cancelar mi cita”.',
        'La barbería puede pedir que lo hagas con cierta anticipación; lo ves escrito en tu cita.',
        'Si llegas tarde pasados los minutos de tolerancia, la hora se pierde y recuperarla tiene un recargo.',
      ] },
      { titulo: 'Tu cuenta', pasos: [
        'Crea tu cuenta con tu número y una contraseña. Las citas que ya hiciste con ese número aparecen solas.',
        'Ahí ves tus próximas citas con su QR, tu historial, tus pagos y eliges tu barbero favorito.',
        '¿Olvidaste la contraseña? Te enviamos un código a tu correo, o la barbería te da una temporal.',
        'Activa los avisos para recibir la confirmación, el recordatorio, los cambios y las promociones.',
      ] },
      { titulo: 'Calificar', pasos: ['Cuando termina tu servicio, abre tu cita y califica a tu barbero con estrellas y un comentario.'] },
    ],
  },
  barbero: {
    nombre: 'Barberos',
    temas: [
      { titulo: 'Entrar', pasos: ['Abre “Soy barbero” (o escanea el QR de un cliente), elige tu nombre y escribe tu PIN.'] },
      { titulo: 'Recibir al cliente con el QR', pasos: [
        'En tu agenda toca “Escanear QR del cliente”, o escanéalo con la cámara del teléfono.',
        'Ves la reserva: cliente, servicios, hora y notas.',
        'Toca CONFIRMAR LLEGADA, luego INICIAR ATENCIÓN y al final COMPLETADA.',
        'Si el código es de una cita cancelada, ya atendida o no existe, la pantalla te lo dice. La llegada no se puede marcar dos veces.',
      ] },
      { titulo: 'Tu agenda', pasos: [
        'Ves tus citas del día, la semana o el mes con su estado: Pendiente, Confirmada, Cliente llegó, En atención, Completada, Cancelada o No asistió.',
        'Puedes agregar un cliente sin cita (“Cliente sin cita”) si tienes ese permiso.',
        '“No llegó” se usa cuando pasaron los minutos de tolerancia.',
      ] },
      { titulo: 'Cobrar', pasos: ['Al completar, toca “Cobrar” y elige efectivo, tarjeta o transferencia. Puedes registrar anticipos.'] },
      { titulo: 'Ruleta de premios', pasos: ['Si el dueño la encendió, en la cita aparece “Dar ruleta”. Tú decides a quién darla: tócala y pásale el teléfono al cliente para que gire. Cada cita gira una sola vez y el premio queda guardado; marca “Entregado” cuando se lo des.'] },
      { titulo: 'Mis números', pasos: ['En la pestaña “Mis números” ves cuántos clientes atendiste, tus ventas, tu comisión, tus calificaciones y tu historial.'] },
    ],
  },
  admin: {
    nombre: 'Administrador',
    temas: [
      { titulo: 'Entrar', pasos: ['Abre “Soy el dueño” y entra con tu correo (te llega un código) o con tu huella / Face ID si la activaste.'] },
      { titulo: 'Servicios y precios', pasos: [
        'Configuración → Servicios: nombre, foto, descripción, precio, duración, opciones (como los tipos de colocho) y qué barberos lo hacen.',
        'Para pausar un servicio apaga “Disponible” y escribe el aviso (por ejemplo, “Sin tinte esta semana”). Decide si se muestra con el aviso o se oculta.',
      ] },
      { titulo: 'Barberos', pasos: [
        'Configuración → Equipo: agrega, edita, desactiva o elimina barberos; foto, descripción, especialidades, PIN, comisión y permisos.',
        'Cada barbero puede tener su propio horario; si no, usa el general.',
        'Vacaciones y días libres: Configuración → Días libres. Un feriado de toda la barbería cierra la agenda ese día.',
      ] },
      { titulo: 'Agenda y citas', pasos: [
        'Agenda: vista por día, semana o mes y por barbero.',
        'Toca una cita para confirmarla, moverla de hora, cambiar de barbero, escribir notas o cancelarla. El sistema no deja crear dos citas a la misma hora.',
        'Si “Confirmar automáticamente” está apagado, las citas nuevas llegan como Pendiente y las confirmas tú.',
      ] },
      { titulo: 'Caja', pasos: [
        'Caja: cobros por efectivo, tarjeta y transferencia, anticipos, devoluciones, gastos, comisiones y ganancia del día, la semana o el mes.',
        'También ves las citas completadas que quedaron sin pagar.',
      ] },
      { titulo: 'Promociones, galería y reseñas', pasos: [
        'Promociones: porcentaje, monto, precio especial o combo; con fechas, para clientes frecuentes y con foto. Se aplica sola la que más conviene al cliente.',
        'Galería: sube fotos de trabajos; puedes asignarlas a un barbero.',
        'Reseñas: ocúltalas o vuelve a mostrarlas.',
      ] },
      { titulo: 'Ruleta de premios', pasos: [
        'En la pestaña “Ruleta” agrega los premios y casillas sin premio, y elige qué tan fácil sale cada uno (de muy fácil a muy difícil). Tú ves el porcentaje de cada casilla; el cliente ve todas del mismo tamaño.',
        'Puedes poner un límite: por ejemplo, solo 3 cortes gratis en total. Al llegar al límite, esa casilla deja de salir.',
        'Enciéndela y, al terminar un corte, toca “Dar ruleta” en la cita del cliente que quieras premiar. No sale sola: tú decides.',
        'En “Premios ganados” ves quién ganó qué y cuáles faltan por entregar.',
      ] },
      { titulo: 'Inventario', pasos: ['Registra productos, compras, uso y ajustes. Te avisamos cuando un producto baja de su mínimo.'] },
      { titulo: 'Reportes', pasos: ['Reportes por fechas: citas, ventas, servicios más pedidos, barberos, clientes frecuentes, horas y días con más movimiento. Descárgalos en Excel (CSV).'] },
      { titulo: 'Avisos y configuración', pasos: [
        'Configuración → Avisos: cuánto antes se manda el recordatorio y el texto de cada mensaje.',
        'Configuración → Reservas: política de cancelación, métodos de pago y confirmación automática.',
        'Configuración → Marca: nombre, logo, color, teléfono, dirección y redes.',
      ] },
      { titulo: 'Seguridad', pasos: [
        'Cada barbero entra con su PIN y solo ve lo que sus permisos le dejan.',
        'Configuración → Seguridad: historial de cambios (quién cambió qué) y descarga de un respaldo completo.',
      ] },
    ],
  },
};

export default function Ayuda() {
  const [quien, setQuien] = useState<keyof typeof GUIAS>('cliente');
  const g = GUIAS[quien];
  return (
    <Pagina>
      <div className="flex items-center justify-between"><Logo /><Link to="/" className="text-sm text-tenue underline">Inicio</Link></div>
      <div className="mt-8 text-center">
        <div className="etiqueta">Ayuda</div>
        <h1 className="titulo mt-2 text-4xl">Cómo se usa</h1>
      </div>
      <div className="mt-6 grid grid-cols-3 gap-1 rounded-full border border-borde p-1" role="tablist">
        {(Object.keys(GUIAS) as (keyof typeof GUIAS)[]).map((k) => (
          <button key={k} role="tab" aria-selected={quien === k} className={`pestana py-2.5 ${quien === k ? 'bg-crema text-fondo' : 'text-tenue'}`} onClick={() => setQuien(k)}>{GUIAS[k].nombre}</button>
        ))}
      </div>
      <div className="mt-6 grid gap-3">
        {g.temas.map((t) => (
          <details key={t.titulo} className="rounded-2xl bg-carta px-5 py-4">
            <summary className="display cursor-pointer text-2xl">{t.titulo}</summary>
            <ol className="mt-3 grid list-decimal gap-2 pl-5 text-crema/85">{t.pasos.map((p) => <li key={p}>{p}</li>)}</ol>
          </details>
        ))}
      </div>
    </Pagina>
  );
}
