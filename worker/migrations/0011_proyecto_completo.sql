-- Proyecto completo de Olimpo Barber: catálogo con fotos y opciones, perfiles de barberos, estados de la cita,
-- cuentas de clientes, caja, promociones, galería, reseñas, inventario e historial de cambios.
-- Solo agrega: ninguna columna ni tabla existente cambia, así la versión anterior de la API sigue funcionando.

-- ---------- Servicios ----------
ALTER TABLE servicios ADD COLUMN foto_key TEXT;
ALTER TABLE servicios ADD COLUMN opciones TEXT;                 -- JSON ["Colocho","Ondulación","Semiondulación"]: el cliente elige una
ALTER TABLE servicios ADD COLUMN barberos TEXT;                 -- JSON [ids] de quién lo hace; NULL = todos
ALTER TABLE servicios ADD COLUMN disponible INTEGER NOT NULL DEFAULT 1;            -- 0 = temporalmente no disponible
ALTER TABLE servicios ADD COLUMN aviso TEXT;                    -- lo que ve el cliente cuando no está disponible
ALTER TABLE servicios ADD COLUMN mostrar_no_disponible INTEGER NOT NULL DEFAULT 1; -- 1 = sigue en el catálogo con el aviso; 0 = desaparece

-- ---------- Barberos ----------
ALTER TABLE barberos ADD COLUMN descripcion TEXT NOT NULL DEFAULT '';
ALTER TABLE barberos ADD COLUMN especialidades TEXT NOT NULL DEFAULT '';
ALTER TABLE barberos ADD COLUMN horario TEXT;                   -- JSON como barberia.horario; NULL = el de la barbería
ALTER TABLE barberos ADD COLUMN comision_pct INTEGER NOT NULL DEFAULT 0;
ALTER TABLE barberos ADD COLUMN permisos TEXT;                  -- JSON {crear_citas, cobrar, ver_ganancias, ver_clientes}; NULL = los de siempre

-- Vacaciones, días de descanso y feriados. barbero_id NULL = toda la barbería cerrada
CREATE TABLE dias_libres (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  barbero_id INTEGER REFERENCES barberos(id),
  desde TEXT NOT NULL,                -- YYYY-MM-DD
  hasta TEXT NOT NULL,                -- YYYY-MM-DD (incluido)
  motivo TEXT NOT NULL DEFAULT '',
  creado_en TEXT NOT NULL
);
CREATE INDEX ix_dias_libres ON dias_libres(desde, hasta);

-- ---------- Configuración del negocio ----------
ALTER TABLE barberia ADD COLUMN confirmar_auto INTEGER NOT NULL DEFAULT 1;    -- 0 = cada cita llega como pendiente
ALTER TABLE barberia ADD COLUMN politica_cancelacion TEXT NOT NULL DEFAULT '';
ALTER TABLE barberia ADD COLUMN cancelar_antes_min INTEGER NOT NULL DEFAULT 0;  -- el cliente cancela o cambia hasta X min antes
ALTER TABLE barberia ADD COLUMN recordatorio_min INTEGER NOT NULL DEFAULT 60;   -- cuánto antes se envía el recordatorio
ALTER TABLE barberia ADD COLUMN mensajes TEXT NOT NULL DEFAULT '{}';            -- textos de los avisos al cliente
ALTER TABLE barberia ADD COLUMN color TEXT;                                     -- color de acento; NULL = dorado
ALTER TABLE barberia ADD COLUMN metodos_pago TEXT NOT NULL DEFAULT '["efectivo","tarjeta","transferencia"]';
ALTER TABLE barberia ADD COLUMN telefono TEXT;                                  -- número para llamar (puede ser distinto del WhatsApp)

-- ---------- Citas ----------
ALTER TABLE citas ADD COLUMN notas TEXT;                        -- observaciones del cliente
ALTER TABLE citas ADD COLUMN metodo_pago TEXT;                  -- cómo dijo que va a pagar: efectivo, tarjeta, transferencia
ALTER TABLE citas ADD COLUMN confirmada_en TEXT;                -- NULL = pendiente de confirmar
ALTER TABLE citas ADD COLUMN atencion_en TEXT;                  -- cuándo empezó la atención (llego_en = cuándo llegó)
ALTER TABLE citas ADD COLUMN cuenta_id INTEGER;                 -- cuenta del cliente que reservó
ALTER TABLE citas ADD COLUMN descuento_l INTEGER NOT NULL DEFAULT 0;
ALTER TABLE citas ADD COLUMN promocion TEXT;                    -- JSON {id, nombre}
ALTER TABLE citas ADD COLUMN cambios_en TEXT;                   -- última vez que el negocio la cambió (para avisar al cliente)

-- Las citas que ya existen quedan confirmadas; las que ya estaban en la silla empezaron cuando llegaron
UPDATE citas SET confirmada_en = creado_en WHERE confirmada_en IS NULL;
UPDATE citas SET atencion_en = llego_en WHERE atencion_en IS NULL AND estado IN ('en_atencion', 'terminada');

-- Si el negocio confirma solo (lo normal), toda cita nueva nace confirmada
CREATE TRIGGER IF NOT EXISTS tr_citas_confirmar AFTER INSERT ON citas
WHEN NEW.confirmada_en IS NULL AND COALESCE((SELECT confirmar_auto FROM barberia WHERE id = 1), 1) = 1
BEGIN
  UPDATE citas SET confirmada_en = NEW.creado_en WHERE id = NEW.id;
END;

-- ---------- Cuentas de clientes ----------
CREATE TABLE cuentas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  telefono TEXT NOT NULL UNIQUE,      -- con 504
  email TEXT UNIQUE,
  clave_hash TEXT NOT NULL,           -- 'sal:hash' PBKDF2
  foto_key TEXT,
  barbero_favorito INTEGER REFERENCES barberos(id),
  creado_en TEXT NOT NULL
);
CREATE TABLE sesiones_cuenta (
  token_hash TEXT PRIMARY KEY,
  cuenta_id INTEGER NOT NULL REFERENCES cuentas(id),
  expira_en TEXT NOT NULL
);
CREATE TABLE codigos_cuenta (
  cuenta_id INTEGER PRIMARY KEY REFERENCES cuentas(id),
  codigo_hash TEXT NOT NULL,
  expira_en TEXT NOT NULL
);
-- Notificaciones push al teléfono del cliente
ALTER TABLE suscripciones_push ADD COLUMN cuenta_id INTEGER;

-- ---------- Caja ----------
CREATE TABLE pagos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cita_id INTEGER REFERENCES citas(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('pago', 'anticipo', 'devolucion')),
  metodo TEXT NOT NULL CHECK (metodo IN ('efectivo', 'tarjeta', 'transferencia')),
  monto_l INTEGER NOT NULL CHECK (monto_l > 0),
  nota TEXT NOT NULL DEFAULT '',
  barbero_id INTEGER REFERENCES barberos(id),   -- de quién fue el trabajo
  registrado_por TEXT NOT NULL,
  fecha TEXT NOT NULL,                -- hora local YYYY-MM-DDTHH:MM
  creado_en TEXT NOT NULL
);
CREATE INDEX ix_pagos_fecha ON pagos(fecha);
CREATE INDEX ix_pagos_cita ON pagos(cita_id);
CREATE TABLE gastos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  fecha TEXT NOT NULL,                -- YYYY-MM-DD
  concepto TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT 'otros',
  monto_l INTEGER NOT NULL CHECK (monto_l > 0),
  registrado_por TEXT NOT NULL,
  creado_en TEXT NOT NULL
);
CREATE INDEX ix_gastos_fecha ON gastos(fecha);

-- ---------- Promociones ----------
CREATE TABLE promociones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  tipo TEXT NOT NULL CHECK (tipo IN ('porcentaje', 'monto', 'precio', 'combo')),
  valor INTEGER NOT NULL,             -- % de descuento, lempiras de descuento, precio especial o precio del combo
  servicios TEXT NOT NULL DEFAULT '[]', -- JSON [ids]; vacío = todos (porcentaje y monto)
  desde TEXT,                         -- YYYY-MM-DD; NULL = desde ya
  hasta TEXT,                         -- YYYY-MM-DD; NULL = sin fin
  condiciones TEXT NOT NULL DEFAULT '',
  min_visitas INTEGER NOT NULL DEFAULT 0, -- para clientes frecuentes
  activa INTEGER NOT NULL DEFAULT 1,
  foto_key TEXT,
  orden INTEGER NOT NULL DEFAULT 0,
  creado_en TEXT NOT NULL
);

-- ---------- Galería de trabajos ----------
CREATE TABLE galeria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  foto_key TEXT NOT NULL,
  descripcion TEXT NOT NULL DEFAULT '',
  barbero_id INTEGER REFERENCES barberos(id),
  orden INTEGER NOT NULL DEFAULT 0,
  creado_en TEXT NOT NULL
);

-- ---------- Reseñas ----------
CREATE TABLE resenas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cita_id INTEGER NOT NULL UNIQUE REFERENCES citas(id),
  barbero_id INTEGER NOT NULL REFERENCES barberos(id),
  estrellas INTEGER NOT NULL CHECK (estrellas BETWEEN 1 AND 5),
  comentario TEXT NOT NULL DEFAULT '',
  nombre_publico TEXT NOT NULL,
  visible INTEGER NOT NULL DEFAULT 1,
  creado_en TEXT NOT NULL
);
CREATE INDEX ix_resenas_barbero ON resenas(barbero_id, visible);

-- ---------- Inventario ----------
CREATE TABLE productos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  categoria TEXT NOT NULL DEFAULT 'otros',
  unidad TEXT NOT NULL DEFAULT 'unidades',
  existencia REAL NOT NULL DEFAULT 0,
  minimo REAL NOT NULL DEFAULT 0,     -- alerta cuando la existencia llega aquí
  costo_l INTEGER NOT NULL DEFAULT 0, -- costo por unidad
  activo INTEGER NOT NULL DEFAULT 1,
  creado_en TEXT NOT NULL
);
CREATE TABLE movimientos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  producto_id INTEGER NOT NULL REFERENCES productos(id),
  tipo TEXT NOT NULL CHECK (tipo IN ('compra', 'uso', 'ajuste')),
  cantidad REAL NOT NULL,             -- positiva al comprar, negativa al usar; en ajuste, la diferencia
  costo_l INTEGER NOT NULL DEFAULT 0, -- total pagado en una compra
  nota TEXT NOT NULL DEFAULT '',
  registrado_por TEXT NOT NULL,
  creado_en TEXT NOT NULL
);
CREATE INDEX ix_mov_producto ON movimientos(producto_id, id);

-- ---------- Historial de cambios ----------
CREATE TABLE auditoria (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  quien TEXT NOT NULL,
  accion TEXT NOT NULL,
  detalle TEXT NOT NULL DEFAULT '',
  creado_en TEXT NOT NULL
);
CREATE INDEX ix_auditoria ON auditoria(creado_en);
