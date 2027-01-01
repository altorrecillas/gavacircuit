// Un D1 de mentira sobre el SQLite de Node, con las migraciones puestas: para probar src/cuentas.js sin arrancar el
// servidor y con la hora que haga falta.
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";

export function d1() {
  const db = new DatabaseSync(":memory:");
  const dir = new URL("../migrations/", import.meta.url);
  for (const f of fs.readdirSync(dir).sort()) db.exec(fs.readFileSync(new URL(f, dir), "utf8"));
  const consulta = (sql, args = []) => ({
    bind: (...a) => consulta(sql, a),
    _corre() {
      const s = db.prepare(sql);
      // (D1 numera los parámetros: el mismo ?1 puede salir varias veces)
      if (/^\s*(SELECT|WITH)|RETURNING/i.test(sql)) return { results: s.all(...args), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(s.run(...args).changes) } };
    },
    async all() { return this._corre(); },
    async run() { return this._corre(); },
    async first() { return this._corre().results[0] ?? null; },
  });
  return {
    db,
    prepare: (sql) => consulta(sql),
    async batch(lote) {
      db.exec("BEGIN");
      try { const r = lote.map((q) => q._corre()); db.exec("COMMIT"); return r; } catch (e) { db.exec("ROLLBACK"); throw e; }
    },
  };
}
