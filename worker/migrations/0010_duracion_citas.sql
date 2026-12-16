-- Duración de las citas configurable: general, por barbero y por servicio.
-- Cada cita guarda su propia duración y hora de fin, así un cambio de configuración no mueve las citas ya agendadas.

-- Cada cuánto se ofrecen horarios (NULL = igual que la duración de la cita) y si la duración sale de los servicios
ALTER TABLE barberia ADD COLUMN intervalo_min INTEGER;
ALTER TABLE barberia ADD COLUMN duracion_por_servicio INTEGER NOT NULL DEFAULT 0;
-- NULL = usa la duración general
ALTER TABLE barberos ADD COLUMN duracion_cita_min INTEGER;
-- NULL = usa la duración del barbero o la general
ALTER TABLE servicios ADD COLUMN duracion_min INTEGER;

ALTER TABLE citas ADD COLUMN duracion_min INTEGER;
ALTER TABLE citas ADD COLUMN fin TEXT;
ALTER TABLE bloqueos ADD COLUMN fin TEXT;

-- Las citas y pausas que ya existen conservan la duración con la que se agendaron
UPDATE citas SET duracion_min = (SELECT duracion_cita_min FROM barberia WHERE id = 1) WHERE duracion_min IS NULL;
UPDATE citas SET fin = strftime('%Y-%m-%dT%H:%M', inicio, '+' || duracion_min || ' minutes') WHERE fin IS NULL;
UPDATE bloqueos SET fin = strftime('%Y-%m-%dT%H:%M', inicio, '+' || (SELECT duracion_cita_min FROM barberia WHERE id = 1) || ' minutes') WHERE fin IS NULL;

CREATE INDEX IF NOT EXISTS ix_citas_barbero_inicio ON citas(barbero_id, inicio);

-- Red de seguridad: si una cita o pausa llega sin hora de fin, o se cambia su hora, la fin se calcula sola
CREATE TRIGGER IF NOT EXISTS tr_citas_fin_nueva AFTER INSERT ON citas
WHEN NEW.fin IS NULL OR NEW.duracion_min IS NULL
BEGIN
  UPDATE citas SET
    duracion_min = COALESCE(NEW.duracion_min, (SELECT duracion_cita_min FROM barberia WHERE id = 1)),
    fin = strftime('%Y-%m-%dT%H:%M', NEW.inicio, '+' || COALESCE(NEW.duracion_min, (SELECT duracion_cita_min FROM barberia WHERE id = 1)) || ' minutes')
  WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS tr_citas_fin_movida AFTER UPDATE OF inicio ON citas
WHEN NEW.inicio IS NOT OLD.inicio
BEGIN
  UPDATE citas SET fin = strftime('%Y-%m-%dT%H:%M', NEW.inicio, '+' || COALESCE(NEW.duracion_min, 60) || ' minutes') WHERE id = NEW.id;
END;

CREATE TRIGGER IF NOT EXISTS tr_bloqueos_fin AFTER INSERT ON bloqueos
WHEN NEW.fin IS NULL
BEGIN
  UPDATE bloqueos SET fin = strftime('%Y-%m-%dT%H:%M', NEW.inicio, '+' || COALESCE(
    (SELECT duracion_cita_min FROM barberos WHERE id = NEW.barbero_id),
    (SELECT duracion_cita_min FROM barberia WHERE id = 1)) || ' minutes')
  WHERE barbero_id = NEW.barbero_id AND inicio = NEW.inicio;
END;
