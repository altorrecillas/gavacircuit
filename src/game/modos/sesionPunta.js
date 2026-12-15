// Punta a punta de Gavà: carrera con rivales por un tramo de una punta a otra de la ciudad (los tramos del índice de
// circuitos: tipo «tramo», una sola pasada). Es una carrera normal (game/race.js ya cuenta un tramo como una vuelta);
// esto pone el HUD del recorrido (de dónde a dónde, la tira con todos los coches, lo que falta y a cuánto van el de
// delante y el de detrás) y guarda el mejor tiempo de cada ruta.
import { ModoSesion } from './base.js';
import { Huecos } from './eliminacion.js';
import { marcas } from './marcas.js';

export class ModoPunta extends ModoSesion {
  constructor(s) {
    super(s, 'punta');
    const T = s.track;
    this.L = T.closed ? T.length * Math.max(1, s.race.laps || 1) : T.length;
    // de la línea de salida a la de meta (el tramo sigue unos metros más allá de la meta, para frenar)
    const G = T.gates;
    this.meta = T.closed ? this.L : Math.max(100, G[G.length - 1].s - G[0].s);
    this.huecos = new Huecos(this.meta + 60);
    this.k = 0;
    const m = marcas.de('punta', T.id);
    this.marca = m ? m.ms : 0;
    this.coches = [];
    const nom = (s.o.circuitoInfo && s.o.circuitoInfo.nombre) || '';
    const partes = nom.split(/\s+[–-]\s+/);
    // de dónde a dónde: el barrio de la salida y el de la meta (el plano de la ciudad), o el nombre de la ruta
    const pl = s.g.world && s.g.world.plan, a = G[0], b = G[G.length - 1];
    const area = (x, z) => { try { const r = pl && pl.areaAt ? pl.areaAt(x, z) : null; return r ? r.name : ''; } catch (_) { return ''; } };
    this.origen = partes.length > 1 ? partes[0] : area(a.x, a.z) || 'Salida';
    this.destino = partes.length > 1 ? partes[partes.length - 1] : area(b.x, b.z) || 'Meta';
  }
  datosHud() { return { origen: this.origen, destino: this.destino, largo: this.meta, marca: this.marca }; }
  paso() {
    const s = this.s;
    if (!s.race.go) return;
    if ((this.k = (this.k + 1) % 4) === 0) this.huecos.paso(s.entries, s.race.t);
  }
  pinta(h, e) {
    const s = this.s, me = s.me, t = s.race.t, M = this.meta, L = this.coches;
    let n = 0, delante = null, detras = null;
    for (const x of s.entries) {
      if (x.gone) continue;
      const c = L[n] || (L[n] = {}); n++;
      c.k = Math.max(0, Math.min(1, x.finished ? 1 : x.dist / M)); c.color = x.color; c.yo = x === me; c.nombre = x.name;
      if (x === me) continue;
      if (x.place === me.place - 1) delante = x;
      if (x.place === me.place + 1) detras = x;
    }
    L.length = n;
    e.coches = L;
    e.falta = me.finished ? 0 : Math.max(0, M - me.dist);
    e.k = Math.max(0, Math.min(1, me.dist / M));
    e.delante = delante ? delante.name : ''; e.detras = detras ? detras.name : '';
    e.hDelante = delante ? this.huecos.entre(delante, me, t) : null;
    e.hDetras = detras ? this.huecos.entre(me, detras, t) : null;
    e.marca = this.marca;
    e.origen = this.origen; e.destino = this.destino;
  }
  cierra(r) {
    const s = this.s, T = s.track, me = s.me;
    const m = me.finished && r.puesto ? marcas.punta(T.id, { ms: r.total, puesto: r.puesto, coche: s.spec.id }) : { record: false, antes: this.marca };
    return { modoRes: { tipo: 'punta', origen: this.origen, destino: this.destino, largo: Math.round(this.meta), record: !!m.record, antes: m.antes || 0, ms: me.finished ? r.total : 0 } };
  }
}
