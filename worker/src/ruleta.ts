// Ruleta de premios: el barbero decide, al terminar un corte, si le da al cliente un giro.
// El resultado lo sortea el servidor según qué tan fácil es cada casilla; la web solo lo anima.
import { App, C, err, cuerpo, dueno, personal, auditar, quien, texto } from './comun';
import { utc } from './lib';

const peso = (v: unknown) => Math.min(100, Math.max(1, Math.round(Number(v)) || 10));
const limite = (v: unknown) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : null;
};

/** Casillas que hoy pueden salir: activas y con existencias. */
async function casillas(c: C) {
  const l = (await c.env.DB.prepare(
    `SELECT p.id, p.nombre, p.peso, p.es_premio, p.limite,
       (SELECT COUNT(*) FROM ruleta_giros g WHERE g.premio_id = p.id) AS ganados
     FROM ruleta_premios p WHERE p.activo = 1 ORDER BY p.orden, p.id`).all<any>()).results;
  return l.filter((p) => p.limite === null || p.ganados < p.limite)
    .map((p) => ({ id: p.id, nombre: p.nombre, peso: p.peso, es_premio: p.es_premio }));
}

/** Sorteo con pesos y números aleatorios del sistema (no predecibles desde el navegador). */
function sortear<T extends { peso: number }>(l: T[]): T {
  const total = l.reduce((s, x) => s + x.peso, 0);
  const r = crypto.getRandomValues(new Uint32Array(1))[0] / 2 ** 32 * total;
  let acc = 0;
  for (const x of l) { acc += x.peso; if (r < acc) return x; }
  return l[l.length - 1];
}

export function rutasRuleta(app: App) {
  // Configuración y premios ganados (el personal la ve; solo el dueño la cambia)
  app.get('/api/ruleta', personal, async (c) => {
    const [b, premios, giros] = await Promise.all([
      c.env.DB.prepare('SELECT ruleta_activa FROM barberia WHERE id = 1').first<any>(),
      c.env.DB.prepare(`SELECT p.*, (SELECT COUNT(*) FROM ruleta_giros g WHERE g.premio_id = p.id) AS ganados
        FROM ruleta_premios p ORDER BY p.orden, p.id`).all<any>(),
      c.env.DB.prepare(`SELECT g.id, g.cita_id, g.premio, g.es_premio, g.autorizo, g.creado_en, g.entregado_en, g.entrego,
          ci.codigo, ci.nombre, ci.inicio, ci.barbero_id
        FROM ruleta_giros g JOIN citas ci ON ci.id = g.cita_id ORDER BY g.id DESC LIMIT 60`).all<any>(),
    ]);
    const s = c.get('sesion');
    return c.json({
      activa: !!b?.ruleta_activa, premios: premios.results, casillas: await casillas(c),
      giros: giros.results.filter((g: any) => s.rol === 'dueno' || g.barbero_id === s.barbero_id),
    });
  });

  app.put('/api/ruleta', dueno, async (c) => {
    const d = await cuerpo(c);
    const activa = d.activa ? 1 : 0;
    if (activa && (await casillas(c)).length < 2) return err(c, 'Agrega al menos dos casillas activas antes de encender la ruleta.');
    await c.env.DB.prepare('UPDATE barberia SET ruleta_activa = ? WHERE id = 1').bind(activa).run();
    await auditar(c, activa ? 'Encendió la ruleta de premios' : 'Apagó la ruleta de premios');
    return c.json({ ok: true });
  });

  app.post('/api/ruleta/premios', dueno, async (c) => {
    const d = await cuerpo(c);
    const nombre = texto(d.nombre, 40);
    if (nombre.length < 2) return err(c, 'Escribe el nombre del premio.');
    const datos = [nombre, peso(d.peso), d.es_premio === false || d.es_premio === 0 ? 0 : 1, limite(d.limite), d.activo === false || d.activo === 0 ? 0 : 1];
    if (d.id) {
      const r = await c.env.DB.prepare('UPDATE ruleta_premios SET nombre = ?, peso = ?, es_premio = ?, limite = ?, activo = ? WHERE id = ?').bind(...datos, Number(d.id)).run();
      if (!r.meta.changes) return err(c, 'Esa casilla ya no existe.', 404);
      await auditar(c, 'Cambió una casilla de la ruleta', nombre);
      return c.json({ ok: true, id: Number(d.id) });
    }
    const orden = (await c.env.DB.prepare('SELECT COALESCE(MAX(orden), 0) + 1 AS n FROM ruleta_premios').first<any>())?.n ?? 1;
    const r = await c.env.DB.prepare('INSERT INTO ruleta_premios (nombre, peso, es_premio, limite, activo, orden, creado_en) VALUES (?,?,?,?,?,?,?)')
      .bind(...datos, orden, utc()).run();
    await auditar(c, 'Agregó una casilla a la ruleta', nombre);
    return c.json({ ok: true, id: r.meta.last_row_id });
  });

  // Si ya se ganó alguna vez se apaga en vez de borrarse, para no perder el historial
  app.delete('/api/ruleta/premios/:id', dueno, async (c) => {
    const id = Number(c.req.param('id'));
    const p = await c.env.DB.prepare('SELECT nombre FROM ruleta_premios WHERE id = ?').bind(id).first<any>();
    if (!p) return err(c, 'Esa casilla ya no existe.', 404);
    const usada = await c.env.DB.prepare('SELECT 1 FROM ruleta_giros WHERE premio_id = ? LIMIT 1').bind(id).first();
    if (usada) await c.env.DB.prepare('UPDATE ruleta_premios SET activo = 0 WHERE id = ?').bind(id).run();
    else await c.env.DB.prepare('DELETE FROM ruleta_premios WHERE id = ?').bind(id).run();
    await auditar(c, usada ? 'Apagó una casilla de la ruleta' : 'Borró una casilla de la ruleta', p.nombre);
    return c.json({ ok: true, apagada: !!usada });
  });

  // El barbero le da el giro a un cliente: una sola vez por cita
  app.post('/api/citas/:id/ruleta', personal, async (c) => {
    const s = c.get('sesion');
    const b = await c.env.DB.prepare('SELECT ruleta_activa FROM barberia WHERE id = 1').first<any>();
    if (!b?.ruleta_activa) return err(c, 'La ruleta está apagada. Enciéndela en Configuración → Ruleta de premios.');
    const cita = await c.env.DB.prepare('SELECT id, codigo, nombre, barbero_id, estado FROM citas WHERE id = ?').bind(Number(c.req.param('id'))).first<any>();
    if (!cita) return err(c, 'Esa cita ya no existe.', 404);
    if (s.rol === 'barbero' && cita.barbero_id !== s.barbero_id) return err(c, 'Esa cita es de otro barbero.', 403);
    if (!['en_atencion', 'terminada'].includes(cita.estado)) return err(c, 'La ruleta se da cuando el cliente está en atención o ya terminó.');
    const previo = await c.env.DB.prepare('SELECT * FROM ruleta_giros WHERE cita_id = ?').bind(cita.id).first<any>();
    if (previo) return err(c, `Este cliente ya giró la ruleta: ${previo.es_premio ? `ganó ${previo.premio}` : 'no le tocó premio'}.`, 409, { giro: previo });
    const lista = await casillas(c);
    if (lista.length < 2) return err(c, 'La ruleta necesita al menos dos casillas con existencias.');
    const sale = sortear(lista);
    const autorizo = await quien(c);
    const r = await c.env.DB.prepare('INSERT INTO ruleta_giros (cita_id, premio_id, premio, es_premio, autorizo, creado_en) VALUES (?,?,?,?,?,?) ON CONFLICT(cita_id) DO NOTHING')
      .bind(cita.id, sale.id, sale.nombre, sale.es_premio, autorizo, utc()).run();
    if (!r.meta.changes) return err(c, 'Este cliente ya giró la ruleta.', 409);
    await auditar(c, 'Dio un giro de la ruleta', `${cita.nombre} · ${cita.codigo} · ${sale.es_premio ? sale.nombre : 'sin premio'}`);
    return c.json({ ok: true, giro: { id: r.meta.last_row_id, premio_id: sale.id, premio: sale.nombre, es_premio: sale.es_premio }, casillas: lista });
  });

  app.post('/api/ruleta/giros/:id/entregado', personal, async (c) => {
    const s = c.get('sesion');
    const d = await cuerpo(c);
    const g = await c.env.DB.prepare('SELECT g.*, ci.barbero_id, ci.codigo, ci.nombre FROM ruleta_giros g JOIN citas ci ON ci.id = g.cita_id WHERE g.id = ?')
      .bind(Number(c.req.param('id'))).first<any>();
    if (!g) return err(c, 'Ese premio ya no existe.', 404);
    if (s.rol === 'barbero' && g.barbero_id !== s.barbero_id) return err(c, 'Ese premio es de un cliente de otro barbero.', 403);
    if (!g.es_premio) return err(c, 'Ese giro no tuvo premio.');
    const entregado = d.entregado !== false;
    await c.env.DB.prepare('UPDATE ruleta_giros SET entregado_en = ?, entrego = ? WHERE id = ?')
      .bind(entregado ? utc() : null, entregado ? await quien(c) : null, g.id).run();
    await auditar(c, entregado ? 'Entregó un premio de la ruleta' : 'Desmarcó un premio entregado', `${g.nombre} · ${g.codigo} · ${g.premio}`);
    return c.json({ ok: true });
  });
}

/** Lo que el cliente ve en el inicio: solo los nombres de los premios (sin probabilidades). */
export async function ruletaPublica(c: C) {
  const b = await c.env.DB.prepare('SELECT ruleta_activa FROM barberia WHERE id = 1').first<any>().catch(() => null);
  if (!b?.ruleta_activa) return null;
  const l = await casillas(c).catch(() => []);
  return { premios: l.filter((x) => x.es_premio).map((x) => x.nombre) };
}
