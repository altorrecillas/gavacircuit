// Radares de velocidad en un circuito: solo, con las vueltas fijas (dos en un circuito, una pasada en un tramo). Los
// radares van en las rectas más largas, donde más se corre (game/modos/radares.js); la puntuación es la suma de las
// velocidades medidas en cada paso. Por qué la suma y no una carrera con premio por radar: depende solo de lo que
// hace el jugador (se puede comparar de un día para otro y con el coche que sea), cada radar cuenta igual y se ve al
// momento lo que se gana apurando una frenada o saliendo mejor de la curva de antes. Las marcas se guardan por
// circuito: la mejor suma y la mejor velocidad de cada radar.
import { ModoSesion, rivalesSimulados } from './base.js';
import { Medidor, colocarRadares, vueltasRadares, sumaRef } from './radares.js';
import { RadarVista } from './vista.js';
import { marcas } from './marcas.js';

export class ModoRadares extends ModoSesion {
  constructor(s) {
    super(s, 'radares');
    const T = s.track, info = s.o.circuitoInfo || { cerrado: T.closed };
    this.vueltas = T.closed ? (s.o.vueltas > 0 && (s.o.campeonato || s.o.vueltasFijas) ? s.o.vueltas : vueltasRadares(info)) : 1;
    if (T.closed) s.race.laps = this.vueltas;
    this.radares = colocarRadares(T, s.auto, { spec: s.spec });
    this.med = new Medidor(this.radares);
    const m = marcas.de('radares', T.id);
    this.marcaSuma = m ? m.suma : 0;
    this.marca = this.radares.map((r, i) => (m && m.radar && m.radar[i]) || 0);
    this.lecturas = [];                       // [{ i, kmh, vuelta, mejora }] en orden
    this.mejores = this.radares.map(() => 0); // de esta sesión
    this.suma = 0; this.ultima = null; this.ultimaT = -9;
    this.vista3d = null;
  }
  datosHud() { return { radares: this.radares.map((r, i) => ({ nombre: r.nombre, marca: this.marca[i], recta: r.recta })), vueltas: this.vueltas, marcaSuma: this.marcaSuma, pasos: this.radares.length * this.vueltas }; }
  montar() {
    const s = this.s, w = s.g.world;
    if (this.radares.length) {
      this.vista3d = new RadarVista(this.radares, { ground: s.g.ground, statics: w.statics, world: w });
      for (let i = 0; i < this.radares.length; i++) this.vista3d.panel(i, null, this.marca[i]);
      (s.view && s.view.group ? s.view.group : s.g.scene).add(this.vista3d.group);
      w.statics.extra.push(...this.vista3d.segs);
    }
    super.montar();
  }
  paso(dt) {
    if (!this.corriendo) { this.med.reinicia(); return; }
    const l = this.med.paso(this.s.veh, dt, this.s.race.t);
    if (l) this._mide(l);
  }
  _mide(l) {
    const i = l.i, kmh = l.kmh, me = this.me, prev = Math.max(this.marca[i], this.mejores[i]);
    const mejora = kmh > prev;
    if (kmh > this.mejores[i]) this.mejores[i] = kmh;
    this.suma += kmh;
    const x = { i, kmh, vuelta: Math.max(1, me.lap), mejora, antes: prev };
    this.lecturas.push(x);
    this.ultima = x; this.ultimaT = this.s.race.t;
    // (el panel se repinta en el fotograma siguiente: así el lienzo, el sonido y el HUD no caen en el mismo fotograma)
    if (this.vista3d) { const q = this._pend || (this._pend = { i: 0, kmh: 0, mejora: false, prev: 0, ya: true }); q.i = i; q.kmh = kmh; q.mejora = mejora; q.prev = prev; q.ya = false; }
    this.sonido(mejora ? [[0, 88, 0.06, 0.2], [0.07, 95, 0.18, 0.22, 'campana', 0.35]] : [[0, 88, 0.06, 0.18], [0.08, 88, 0.06, 0.16]]);
    const v = this.vista; if (v && v.radar) v.radar(x, this.radares[i]);
  }
  frame(dt) {
    if (this.vista3d) this.vista3d.frame(dt, this.g.camera && this.g.camera.position);
    const q = this._pend;
    if (q && !q.ya && this.vista3d) { q.ya = true; this.vista3d.panel(q.i, q, q.prev); this.vista3d.destello(q.i); const rp = this._rp || (this._rp = { i: 0, t: 0 }); rp.i = q.i; rp.t = 4; this._reposo = rp; return; }
    // el panel vuelve a su reposo unos segundos después
    const r = this._reposo;
    if (r && dt > 0 && (r.t -= dt) <= 0) { this._reposo = null; if (this.vista3d) this.vista3d.panel(r.i, null, Math.max(this.marca[r.i], this.mejores[r.i])); }
  }
  // el próximo radar y lo que falta (por la pista)
  _siguiente() {
    const me = this.me, T = this.s.track, R = this.radares;
    if (!R.length) return null;
    let best = null, bd = Infinity;
    for (let i = 0; i < R.length; i++) {
      let d = T.ahead(me.s, R[i].s);
      if (T.closed && d < 0) d += T.length;
      if (d < -3 || d >= bd) continue;
      bd = d; best = i;
    }
    if (best === null) return null;
    // en la última vuelta de un circuito no quedan los que ya se han pasado
    if (T.closed && me.lap >= this.vueltas && me.dist + bd > T.length * this.vueltas + 1) return null;
    const o = this._sig || (this._sig = { i: 0, d: 0 });      // (un solo objeto: se pide en cada fotograma)
    o.i = best; o.d = Math.max(0, bd);
    return o;
  }
  pinta(h, e) {
    const sg = this.s.state === 'carrera' && !this.me.finished ? this._siguiente() : null;
    e.suma = this.suma; e.n = this.lecturas.length; e.de = this.radares.length * this.vueltas;
    e.sig = sg ? sg.i : -1; e.dist = sg ? sg.d : 0;
    e.marca = sg ? Math.max(this.marca[sg.i], this.mejores[sg.i]) : 0;
    e.marcaSuma = this.marcaSuma;
    e.ultima = this.ultima && this.s.race.t - this.ultimaT < 3.2 ? this.ultima : null;
    e.vuelta = h.vuelta; e.vueltas = h.vueltas;
  }
  cierra() {
    const s = this.s, T = s.track, fin = !!s.me.finished;
    const suma = Math.round(this.suma * 10) / 10;
    const m = fin ? marcas.radares(T.id, { suma, coche: s.spec.id, mejores: this.mejores }) : { record: false, antes: this.marcaSuma, radarAntes: this.marca };
    const ref = sumaRef(this.radares, this.vueltas);
    const yo = { nombre: s.me.name, coche: s.spec.id, color: s.me.color, total: suma, puntos: suma, mejor: null, yo: true, abandono: !fin };
    // en una copa: cada rival pasa por los radares a la velocidad de su ritmo (la del piloto automático por su ritmo), ±2 %
    const riv = rivalesSimulados(s.o, (ritmo, u) => Math.round(ref * ritmo * (0.98 + 0.04 * u) * 10) / 10)
      .map((x) => ({ nombre: x.nombre, coche: x.coche, color: x.color, total: x.valor, puntos: x.valor, mejor: null, yo: false, abandono: false }));
    const tabla = [yo, ...riv].sort((a, b) => (a.abandono ? 1 : 0) - (b.abandono ? 1 : 0) || b.puntos - a.puntos);
    return {
      solo: true, tabla, puesto: tabla.indexOf(yo) + 1, de: tabla.length,
      modoRes: { tipo: 'radares', suma, record: !!m.record, antes: m.antes || 0, ref,
        radares: this.radares.map((r, i) => ({ nombre: r.nombre, mejor: this.mejores[i], antes: (m.radarAntes && m.radarAntes[i]) || 0, recta: r.recta, ref: r.ref })),
        lecturas: this.lecturas.map((x) => ({ i: x.i, kmh: x.kmh, vuelta: x.vuelta, mejora: x.mejora })), vmax: Math.max(0, ...this.mejores), acabado: fin },
    };
  }
  dispose() {
    if (this.vista3d) this.vista3d.dispose();
    super.dispose();
  }
}
