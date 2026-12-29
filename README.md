# TurnoYa · Olimpo Barber

Citas en línea para Olimpo Barber. El cliente escanea un QR, elige día y hora, y llega directo, sin esperar en la barbería. Funciona desde el celular (iPhone o Android) y la computadora, sin instalar nada; la cuenta del cliente es opcional.

## Cómo funciona

- **Citas de 1 hora.** El cliente elige servicio (Corte L 150, Barba L 100, Cejas L 50), barbero y hora.
- **Horario** de 10:00 a.m. a 9:00 p.m.; de 12:00 a 1:00 p.m. es almuerzo y no se reserva. Se reserva al menos 1 hora antes.
- **Cancelar o cambiar hora.** Al liberarse una hora, quienes tienen cita más tarde ese día ven el botón para adelantarla (y reciben aviso por WhatsApp si está conectado).
- **10 minutos de tolerancia.** Pasado ese tiempo el barbero puede marcar "No llegó".
- **Recargo para recuperar.** Quien perdió su hora puede tomar otra pagando un recargo (L 50 por defecto).
- Todo se cambia desde el teléfono en **Panel → Configuración**: logo, nombre, datos del negocio, precios, horario, equipo y usuarios con correo.

| Ruta | Para quién | Qué hace |
|---|---|---|
| `/` | Cliente | Inicio: horario, próxima hora libre, servicios y precios |
| `/agendar` | Cliente | Reserva en 4 pasos |
| `/c/CODIGO` | Cliente | Su cita: estado, QR, cuenta regresiva, ticket, cancelar o cambiar según la política, recuperar, calificar al terminar |
| `/cuenta` | Cliente | Cuenta opcional: entrar, crear, recuperar contraseña por correo, próximas citas con su QR, historial, pagos, barbero favorito, avisos en el teléfono |
| `/equipo/ID` | Cliente | Perfil del barbero: foto, especialidades, servicios, horario, días libres, reseñas y trabajos |
| `/r/CODIGO` | Personal | Al escanear el QR: Confirmar llegada → Iniciar atención → Completada → Cobrar |
| `/ayuda` | Todos | Instrucciones de uso para clientes, barberos y administrador |
| `/barbero` | Barbero | Entra con PIN. Botones: Llegó, Terminé, No llegó, Pausa. Agrega clientes a mano. Pestaña **Mi QR** con la imagen para estados de WhatsApp. Si es administrador también entra al panel |
| `/dueno` | Dueño | Entra con código por correo o Face ID. Panel, agenda, configuración, clientes, WhatsApp, cartel QR |
| `/pantalla` | TV | Agenda del día en vivo, solo nombre e inicial |
| `/privacidad` | Todos | Aviso de privacidad |

## Piezas

| Pieza | Tecnología | Carpeta |
|---|---|---|
| Web (PWA) | React + Vite + TypeScript + Tailwind, en GitHub Pages | `web/` |
| API | Cloudflare Worker (Hono) | `worker/` |
| Base de datos | Cloudflare D1 (`turnoya`) | `worker/migrations/` |
| Archivos | Cloudflare R2 (`turnoya-archivos`), fotos de barberos | — |
| Correo de acceso | Resend | — |
| Face ID / huella | Passkeys (WebAuthn) | — |
| Anti-bots | Cloudflare Turnstile (opcional) | — |
| Despliegue | GitHub Actions | `.github/workflows/deploy.yml` |

## Modo demostración

Si la web se publica sin la variable `API_URL`, funciona sola con datos de ejemplo guardados en el navegador, para revisar el diseño. Muestra una franja azul que lo indica. PIN de barbero: `111111`. Dueño: cualquier correo; el código aparece ya escrito.

La guía para conectar Cloudflare paso a paso está en [`docs/CONFIGURAR-CLOUDFLARE.md`](docs/CONFIGURAR-CLOUDFLARE.md).

## Probar en tu computadora

Necesitas Node 22.

```bash
# Terminal 1: API con base local y datos de ejemplo
cd worker
npm install
cp .dev.vars.example .dev.vars
npm run db:local
npm run dev            # http://localhost:8787

# Terminal 2: web
cd web
npm install
cp .env.example .env.local
npm run dev            # http://localhost:5173
```

Accesos de ejemplo (solo en local):

- Barbero: "Edison" con PIN `111111`, "Kevin Mejía" con PIN `222222`.
- Dueño: correo `dueno@ejemplo.com`. En local no se envía correo; el código aparece ya escrito en la pantalla.
- Citas de ejemplo: `/c/DEMD5` (próxima), `/c/DEMC4` (en la silla), `/c/DEMF7` (perdida, para probar el recargo).

En local se usa el mismo horario real (10:00 a.m. a 9:00 p.m.), así que fuera de ese horario solo verás horas para el día siguiente.

## Publicar

La base D1 `turnoya` ya existe en la cuenta de Cloudflare, con el esquema y la configuración de Olimpo Barber cargados. Falta lo siguiente.

### 1. Secretos y variables en GitHub

En el repositorio: **Settings → Secrets and variables → Actions**.

Secretos:

| Nombre | Qué es |
|---|---|
| `CLOUDFLARE_API_TOKEN` | Token de Cloudflare con permisos: Workers Scripts (editar), D1 (editar), R2 (editar) |
| `CLOUDFLARE_ACCOUNT_ID` | ID de la cuenta de Cloudflare |

Variables:

| Nombre | Ejemplo | Qué es |
|---|---|---|
| `API_URL` | `https://api-turnoya.pensolabs.com` | Dirección pública del Worker |
| `DOMINIO_WEB` | `olimpobarberclub.pensolabs.com` | Dominio de la web. Vacío = se publica en `crisio.github.io/olimpo-barber` |
| `TURNSTILE_SITEKEY` | — | Opcional. Clave pública de Turnstile |

Además, en **Settings → Pages**, elige **Source: GitHub Actions**.

### 2. Dominio

1. En `worker/wrangler.toml` descomenta `routes` y pon el subdominio de la API. Cambia también `ORIGEN_WEB` (dirección completa de la web) y `RP_ID` (solo el dominio de la web, sin `https://`). Face ID depende de que `RP_ID` coincida con el dominio de la web.
2. En Cloudflare DNS crea un `CNAME` del subdominio de la web hacia `crisio.github.io`, sin proxy (nube gris).
3. Cambia `RESEND_FROM` por un remitente de un dominio verificado en Resend.

### 3. Secretos del Worker

Desde `worker/`, con `npx wrangler secret put NOMBRE`:

| Nombre | Obligatorio | Qué es |
|---|---|---|
| `OWNER_EMAIL` | Sí | Correo del dueño. Solo este correo puede entrar al panel. Varios separados por coma |
| `RESEND_API_KEY` | Sí | Clave de Resend para enviar el código de acceso |
| `TURNSTILE_SECRET` | No | Clave secreta de Turnstile. Sin ella no se pide verificación |
| `WA_TOKEN` | No | Token permanente de la API de WhatsApp Business (Meta) |
| `WA_PHONE_ID` | No | ID del número de teléfono en Meta |
| `WA_VERIFY_TOKEN` | No | Texto que inventas tú para verificar el webhook |
| `WA_APP_SECRET` | No | Secreto de la app de Meta; valida que los mensajes vienen de Meta |
| `WA_PLANTILLA_RECORDATORIO` | No | Nombre de una plantilla aprobada, con 3 variables: nombre, cuándo, barbero |

### 4. Desplegar

Cada cambio en `main` despliega solo: aplica migraciones de D1, publica el Worker y publica la web.

### 5. Primer ingreso

1. Entra a `/dueno` con el correo de `OWNER_EMAIL` y el código que llega por correo.
2. Toca "Activar Face ID o huella" para no depender del correo.
3. En **Configuración** revisa horario y dirección, pon el número de WhatsApp de la barbería y asigna un PIN a cada barbero. Sin PIN, el barbero no puede entrar.
4. En **Cartel** imprime el QR.

## Módulos del negocio (API v6)

| Dónde | Qué hace |
|---|---|
| Servicios | Foto, descripción, precio, duración, quién lo hace, opciones (p. ej. Colocho: colocho, ondulación o semiondulación, mismo precio), disponible o «temporalmente no disponible» con mensaje, mostrarlo u ocultarlo |
| Estados de la cita | Pendiente, Confirmada, Cliente llegó, En atención, Completada, Cancelada, Cliente no asistió. La llegada no se marca dos veces; un código cancelado o inválido muestra el aviso |
| Agenda | Día, semana y mes, por barbero o todos. Crear, cambiar hora o barbero, cancelar, confirmar, cliente sin cita (walk-in) |
| Caja | Cobros en efectivo, tarjeta o transferencia; anticipos, pendientes y devoluciones; gastos, comisiones y ganancia |
| Promociones | Porcentaje, monto fijo, precio especial, combos, por temporada (fechas) y para clientes frecuentes; enviarlas a los clientes |
| Galería y reseñas | Fotos de trabajos por barbero; calificaciones de 1 a 5 con comentario, que el administrador puede ocultar |
| Inventario | Productos, compras, uso, ajuste, existencia, valor en bodega y alerta de poco stock |
| Reportes | Por periodo: citas, ventas, ticket promedio, servicios, barberos, clientes frecuentes, horas y días con más citas; descarga en CSV |
| Barbero | **Mis números**: atendidos, ventas, comisión, calificación e historial. Permisos por persona (crear citas, cobrar, ver ganancias, ver clientes) |
| Seguridad | Historial de cambios (quién cambió qué) y respaldo descargable de toda la información |
| Ruleta de premios (API v7) | El dueño elige los premios, qué tan fácil sale cada uno (peso) y un límite opcional. Al terminar un corte, el barbero decide si le da un giro al cliente, que gira en el teléfono del barbero. Una vez por cita; el servidor sortea el premio y queda guardado en la cita, con «Entregado». Ante el cliente todas las casillas se ven del mismo tamaño; los porcentajes solo los ve el personal |

La web nueva funciona también con la API anterior: las pestañas y opciones nuevas aparecen solas cuando la API publicada es la v6 (y la ruleta, con la v7 y la migración `0012_ruleta.sql`).

## Configuración desde el teléfono

En **Panel → Configuración** el dueño, o cualquier administrador, cambia:

| Sección | Qué se cambia |
|---|---|
| Aceptar citas nuevas | Abre o cierra la agenda con un toque |
| Logo y nombre | Sube el logo desde la galería (se achica en el teléfono antes de subir), lo quita para volver al emblema original, nombre del negocio y textos del logo, con vista previa. Se aplica en toda la app, el cartel, el QR para estados, la pestaña del navegador y los mensajes |
| Datos del negocio | Bienvenida, dirección, enlace de Google Maps, WhatsApp, Instagram, Facebook y TikTok. Aparecen en la página de inicio |
| Precios y servicios | Precio, nombre y descripción de cada servicio, agregar, esconder, ordenar y eliminar, y el recargo por recuperar. Las citas ya agendadas conservan su precio |
| Cuentas para transferencias | Cuentas de cualquier banco o billetera (tipo, moneda, número, a nombre de quién, nota). Los clientes las ven en el inicio y en su cita con botones para copiar el número, abrir la app de su banco y enviar el comprobante por WhatsApp |
| Horario y reglas | Días y horas, almuerzo, duración de la cita, tolerancia y anticipación |
| Equipo | Agregar personas, nombre, apodo, foto, WhatsApp, PIN (temporal o fijo), si atiende clientes, si es administrador, desactivar y eliminar (solo si nunca tuvo citas) |
| Usuarios con correo | Dar o quitar acceso al panel a otros correos. Si Resend está configurado, les llega un correo con el enlace. Los correos de `OWNER_EMAIL` no se pueden quitar desde aquí |
| Logo y nombre → Color | Color de acento de toda la app |
| Datos del negocio → Teléfono | Número para llamadas, con botón Llamar en el inicio |
| Equipo (cada persona) | Descripción, especialidades, horario propio por día, comisión % y permisos |
| Vacaciones y feriados | Días que cierra toda la barbería o que un barbero no viene; avisa si hay citas en esos días |
| Reservas y pagos | Confirmar las citas solas o a mano, hasta cuánto antes se puede cancelar o cambiar, política de cancelación, métodos de pago aceptados |
| Avisos a clientes | Cuánto antes va el recordatorio y el texto de cada aviso (reservada, confirmada, recordatorio, cambio, cancelada) |
| Seguridad y respaldo | Historial de cambios y descarga del respaldo |

**Comprobante de pago**: desde la pantalla de su cita el cliente sube la captura de la transferencia (o la manda por WhatsApp si la barbería tiene número). Al barbero de la cita y a los administradores les llega un aviso y en la agenda ven «Pagó por transferencia · Ver captura». La imagen es privada: solo se ve con sesión y se borra a los 90 días.

Una página web no puede abrir la app de un banco directo en la pantalla de transferir, porque los bancos no publican ese enlace (Banco Atlántida, por ejemplo, no declara enlaces directos a su app en su sitio). El botón «Abrir la app de mi banco» lleva a la ficha de la app en Play Store o App Store, que muestra **Abrir** si ya está instalada; en computadora abre el sitio del banco. Los identificadores están en `web/src/bancos.ts`.

Un administrador no puede quitarse su propio acceso ni borrarse a sí mismo. Si la API publicada es anterior a esta pantalla, Configuración lo avisa y deja guardar solo lo que esa API entiende.

## Instalar como app

La web es una PWA. A quien la abre en el navegador del teléfono le sale, a los pocos segundos, un aviso **Instala la app** (no sale mientras agenda, en la TV ni si ya está instalada):

- **Android con Chrome o Edge**: el botón abre la ventana nativa de instalación.
- **iPhone y otros navegadores**: una guía de 3 pasos con una flecha que señala el botón del navegador (Compartir → Agregar a inicio → Agregar).
- **Dentro de Instagram, Facebook o TikTok**: explica cómo abrir la página en el navegador y deja copiar el enlace.

«Ahora no» lo esconde 7 días. Está en `web/src/InstalarApp.tsx`.

## Avisos al personal

Cuando un cliente reserva, cancela o cambia su cita, el barbero de esa cita y los administradores reciben:

- **Notificación en el celular** (push del navegador). Se activa una vez por dispositivo desde la agenda, con el botón **Activar notificaciones**. En iPhone hay que añadir antes la página a la pantalla de inicio y abrirla desde ese icono. Las claves de envío se generan solas y se guardan en D1; no hay nada que configurar.
- **WhatsApp al barbero**, si en Ajustes tiene su número y la API de WhatsApp está conectada. Aplica la misma regla de las 24 horas: sin una plantilla aprobada (`WA_PLANTILLA_PERSONAL`, con 3 variables: título, detalle, código) solo sale si el barbero le escribió al número de la barbería en las últimas 24 horas.
- **Mensaje del propio cliente**: al terminar de reservar, el botón **Confirmar por WhatsApp** abre el WhatsApp del cliente con un mensaje hacia el número de la barbería que lleva nombre, hora, servicio y código. Llega directo al WhatsApp Business de la barbería y no depende de la API.

## WhatsApp

Sin credenciales de Meta la app trabaja en **modo de prueba**: no envía nada y deja cada mensaje en la bitácora del panel (pestaña WhatsApp), donde también se puede simular que un cliente escribe.

El flujo está pensado para no pagar por mensaje:

1. En la pantalla de su cita, el cliente toca "Avisarme por WhatsApp". Se abre su WhatsApp con un mensaje hacia la barbería que lleva su código.
2. El Worker recibe ese mensaje, vincula el teléfono con la cita y responde con la confirmación.
3. Durante las 24 horas siguientes los avisos salen como texto libre. Un cron revisa cada 5 minutos y envía el recordatorio cerca de 1 hora antes de la cita.

Límites que conviene conocer:

- Fuera de esas 24 horas Meta solo permite plantillas aprobadas, que se cobran por mensaje. Si una cita se agendó con más de un día de anticipación y no hay plantilla, el recordatorio no sale y queda en la bitácora como "fuera de las 24 h".
- El respaldo siempre disponible y gratis es el botón "Avisarle por WhatsApp" de la vista del barbero, que abre su propio WhatsApp con el mensaje escrito.
- Los precios de Meta cambian; revísalos antes de activar plantillas.

Para conectar: crea una app en Meta for Developers con el producto WhatsApp, registra el número, apunta el webhook a `https://TU-API/api/whatsapp/webhook` con tu `WA_VERIFY_TOKEN`, suscribe el campo `messages` y carga los secretos de la tabla anterior. Un número que ya se usa en la app normal de WhatsApp Business no puede usarse a la vez en la API sin el proceso de coexistencia de Meta; lo más simple es un número aparte.

## Acceso del personal

- **Barbero**: entra en `/barbero` con su PIN de 6 números.
- **Administrador**: un barbero marcado como administrador ve además el botón **Panel**. También puede existir un administrador que no atiende clientes: entra con PIN pero no aparece para agendar.
- **PIN temporal**: quien entra con un PIN marcado como temporal debe crear uno nuevo antes de poder hacer nada más.
- **Dueño por correo**: sigue disponible con código de Resend y Face ID. Además de `OWNER_EMAIL`, puede entrar cualquier correo agregado en **Configuración → Usuarios con correo**.

## Datos y privacidad

- **Registro de uso**: se guarda cada toque en botones y enlaces (texto del botón, pantalla y hora), con el nombre del personal si hay sesión o un identificador anónimo del navegador si no. Una página web no puede leer la MAC del equipo. No se registra lo que se escribe ni las teclas del PIN. Se ve en **Panel → Actividad** y se borra a los 90 días.
- El teléfono solo lo ve el personal con sesión iniciada. Las rutas públicas devuelven nombre e inicial, nunca teléfonos.
- El teléfono se borra solo 90 días después de la última cita.
- El cliente deja de recibir avisos respondiendo `BAJA`.
- Los PIN y los códigos de acceso se guardan con hash, y hay límite de intentos.

## Pendiente

- Pago en línea con tarjeta. Hoy se registra en la caja lo cobrado en la barbería o por transferencia.
- Actualización instantánea con WebSocket. Hoy las pantallas se refrescan solas cada 15 a 30 segundos.
- Cobro del recargo en línea. Hoy se suma al total y se paga en la barbería.
