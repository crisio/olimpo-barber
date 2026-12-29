-- Ruleta de premios: al terminar un corte, el barbero decide si le da al cliente un giro.
-- Solo agrega tablas y una columna; no cambia datos existentes.

ALTER TABLE barberia ADD COLUMN ruleta_activa INTEGER NOT NULL DEFAULT 0;   -- 1 = el personal puede dar giros

CREATE TABLE IF NOT EXISTS ruleta_premios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nombre TEXT NOT NULL,
  peso INTEGER NOT NULL DEFAULT 10,          -- qué tan fácil sale: 40 muy fácil … 1 muy difícil
  es_premio INTEGER NOT NULL DEFAULT 1,      -- 0 = casilla sin premio ("Sigue intentando")
  limite INTEGER,                            -- cuántos se pueden ganar en total; NULL = sin límite
  activo INTEGER NOT NULL DEFAULT 1,
  orden INTEGER NOT NULL DEFAULT 0,
  creado_en TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ruleta_giros (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  cita_id INTEGER NOT NULL UNIQUE,           -- un solo giro por cita
  premio_id INTEGER,
  premio TEXT NOT NULL,                      -- el nombre tal como estaba al ganarlo
  es_premio INTEGER NOT NULL,
  autorizo TEXT,                             -- quién dio el giro
  creado_en TEXT NOT NULL,
  entregado_en TEXT,
  entrego TEXT
);
CREATE INDEX IF NOT EXISTS ix_ruleta_giros_premio ON ruleta_giros (premio_id);
