// Lo común a los cuatro modos dentro de una sesión (game/session.js), con los ganchos de game/extras.js:
//   · se pone el primero de los complementos al montarse, para que sus resultados (la tabla, el puesto) estén
//     listos antes de que el perfil y el campeonato los lean;
//   · lleva el HUD propio del modo (ui/modos.js, ui.modosHud): estado por fotograma y carteles;
//   · los resultados se calculan una vez (se piden otra vez al volver de la repetición) y se guardan las marcas.
// Los modos solos (derrape, radares) corren sin rivales; en una copa (game/campeonato.js) los rivales de la
// parrilla tienen una puntuación simulada con su ritmo, para que la copa reparta puntos igual.
export class ModoSesion {
  constructor(s, id) {
    this.s = s; this.id = id; this.g = s.g;
    this.res = null;
    this.est = { modo: id };                 // lo que pinta el HUD del modo (un solo objeto, se reutiliza)
  }
  get vista() { const ui = this.g && this.g.ui; return (ui && ui.modosHud) || null; }
  get me() { return this.s.me; }
  get corriendo() { const s = this.s; return s.state === 'carrera' && !s.me.finished; }
  montar() {
    const E = this.s.extras, i = E.indexOf(this);
    if (i > 0) { E.splice(i, 1); E.unshift(this); }
    const v = this.vista; if (v) v.montar(this.id, this.datosHud());
  }
  datosHud() { return {}; }
  hud(h) { const v = this.vista; if (v) { this.pinta(h, this.est); v.frame(this.est); } }
  pinta() {}
  cartel(texto, tipo = 'info', o) { const v = this.vista; if (v) v.cartel(texto, tipo, o); }
  sonido(notas) {
    const a = this.g && this.g.audio, it = a && a.ctx && a.interfaz;
    if (!it || !it.nota) return;
    for (const n of notas) it.nota(n[0], n[1], n[2], n[3], n[4], n[5]);
  }
  resultados(r) {
    if (!this.res) this.res = this.cierra(r) || {};
    Object.assign(r, this.res);
  }
  cierra() { return null; }
  dispose() { const v = this.vista; if (v) v.quitar(this.id); }
}

// rivales simulados de una copa en un modo solo: { nombre, coche, puntos } por la parrilla (o.parrilla) con su ritmo.
// La semilla (la copa, la prueba y el rival) hace que repetir la prueba dé las mismas puntuaciones
export function rivalesSimulados(o, valor) {
  const par = Array.isArray(o.parrilla) ? o.parrilla : [];
  const c = o.campeonato || {}, base = String(c.copa || '') + ':' + (c.prueba || 0);
  return par.map((p) => {
    let h = 2166136261;
    for (const ch of base + ':' + (p.id || p.nombre)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); }
    const u = ((h >>> 0) % 10000) / 10000;           // 0..1
    return { nombre: p.nombre, coche: p.coche, color: p.color, valor: valor(p.ritmo || 0.9, u) };
  });
}
