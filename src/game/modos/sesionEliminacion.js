// Eliminación: carrera con rivales en un circuito; en cada punto de eliminación cae el último (game/modos/
// eliminacion.js). Cuántos puntos por vuelta: uno en los sprints y uno por kilómetro largo en los circuitos, contados
// hacia atrás desde la meta final (el último duelo se decide en la meta y la primera eliminación llega cuando la
// parrilla ya se ha estirado), para que caiga alguien cada 40–70 s: lo bastante a menudo para no relajarse nunca y con
// tiempo para remontar entre una y otra.
// El eliminado sale limpio: deja de chocar al momento, frena, humea con el motor apagado y se desvanece en rojo
// (game/modos/vista.js); en la repetición ya no se ve. Si el eliminado es el jugador, la carrera se acaba ahí con su
// puesto. Los resultados llevan el orden de eliminación.
import { ModoSesion } from './base.js';
import { Eliminacion, Huecos } from './eliminacion.js';
import { SalidaVista } from './vista.js';
import { marcas } from './marcas.js';

const FRENA = { throttle: 0, brake: 0.45, angle: 0, handbrake: 0, nitro: false };
const porPuesto = (a, b) => a.place - b.place;

export class ModoEliminacion extends ModoSesion {
  constructor(s) {
    super(s, 'eliminacion');
    const T = s.track;
    this.el = T.closed && s.entries.length > 1 ? new Eliminacion(T, { coches: s.entries.length }) : null;
    if (this.el) s.race.laps = this.el.vueltas;
    this.huecos = new Huecos(T.length * Math.max(1, s.race.laps || 1) + 40);
    this.yoFuera = false;
    this.ultimoFuera = null; this.ultimoT = -9;
    this.zonaAvisada = false;
    this.k = 0;
    // el jugador eliminado: el piloto automático (el que lleva el coche tras la meta) solo frena hasta pararlo
    const auto = s.auto, c0 = auto.control.bind(auto);
    auto.control = (veh, dt, E) => {
      const c = c0(veh, dt, E);
      if (this.yoFuera) { c.throttle = 0; c.brake = veh.speed > 1 ? 0.4 : 1; c.nitro = false; c.handbrake = 0; }
      return c;
    };
    this.torre = [];                        // lo que pinta la torre de posiciones (objetos reutilizados)
  }
  datosHud() { return { coches: this.s.entries.length, rondas: this.el ? this.el.puntos.length : 0, vueltas: this.s.race.laps, porVuelta: this.el ? this.el.porVuelta : 0 }; }
  montar() {
    const s = this.s, g = s.g;
    const specs = s.entries.filter((e) => !e.player && !e.remote).map((e) => e.veh.spec);
    if (specs.length) this.salida = new SalidaVista(specs, { scene: g.scene, renderer: g.renderer, camera: g.camera, ground: g.ground, fx: g.fx });
    super.montar();
  }
  paso() {
    const s = this.s, race = s.race, E = s.entries;
    if (!this.el || !race.go) return;
    // los eliminados no vuelven a la pista ni cuentan como atascados
    for (const e of E) if (e.fuera && !e.player) { e.idle = 0; e.off = 0; }
    if ((this.k = (this.k + 1) % 4) === 0) this.huecos.paso(E, race.t);
    if (s.state !== 'carrera' || this.yoFuera) return;
    const x = this.el.paso(E, race.t);
    if (x) this._fuera(x);
  }
  _fuera(e) {
    const s = this.s, race = s.race, me = s.me, quedan = this.el.activos(s.entries).length;
    this.ultimoFuera = e; this.ultimoT = race.t;
    if (s.grab) s.grab.marca({ t: race.t, tipo: 'eliminado', nombre: e.name });
    if (e === me) {
      this.yoFuera = true;
      // la carrera se acaba aquí para el jugador, con su puesto
      if (!me.finished) { me.finished = true; me.total = Math.round(race.t * 1000) + (me.penalty || 0); race.events.push({ type: 'meta', e: me, t: race.t }); }
      this.cartel('Eliminado', 'fuera', { sub: 'Acabas ' + e.fuera.puesto + '.º' });
      this.sonido([[0, 64, 0.16, 0.2, 'zumbido', 0.2], [0.16, 57, 0.3, 0.2, 'zumbido', 0.2], [0.42, 52, 0.5, 0.16, 'zumbido', 0.2]]);
      return;
    }
    e.gone = true;
    // frena por su línea (ya no choca con nadie) mientras se desvanece
    if (e.driver) { const d = e.driver, c0 = d.control.bind(d); d.control = (veh, dt, E) => { const c = c0(veh, dt, E); c.throttle = 0; c.brake = veh.speed > 1 ? FRENA.brake : 1; c.nitro = false; c.handbrake = 0; return c; }; }
    if (this.salida) this.salida.sale(e);
    this.cartel('Eliminado: ' + e.name, 'elim', { sub: quedan > 1 ? 'Quedan ' + quedan : '' });
    this.sonido([[0, 74, 0.1, 0.18, 'metal', 0.25], [0.1, 67, 0.22, 0.18, 'metal', 0.3]]);
    // el último rival fuera: el jugador gana (si no ha cruzado ya la meta)
    if (quedan === 1 && !me.finished && !me.fuera) {
      me.finished = true; me.total = Math.round(race.t * 1000) + (me.penalty || 0);
      race.events.push({ type: 'meta', e: me, t: race.t });
      this.cartel('¡Último superviviente!', 'enorme');
    }
  }
  frame(dt) {
    if (this.salida) this.salida.frame(dt, this.g.camera && this.g.camera.position);
  }
  // el último en pista y la distancia de cada uno hasta el próximo punto
  pinta(h, e) {
    const s = this.s, el = this.el, me = s.me, t = s.race.t;
    if (!el) { e.activo = false; return; }
    e.activo = true;
    const A = el.activos(s.entries);
    e.quedan = A.length; e.total = s.entries.length;
    const sig = el.siguiente;
    e.ronda = el.ronda; e.rondas = el.puntos.length;
    if (sig !== this._sigC) { this._sigC = sig; this._puntoTxt = sig ? (sig.meta ? 'Meta' : 'Sector ' + this._sector(sig.gate)) : ''; }      // (el texto, solo al cambiar)
    e.punto = this._puntoTxt;
    e.puntoVuelta = sig ? sig.vuelta : 0;
    e.dist = sig && !me.fuera ? Math.max(0, sig.D - me.dist) : 0;
    e.yoFuera = this.yoFuera;
    e.zona = !this.yoFuera && s.state === 'carrera' && el.enZona(s.entries, me);
    // a cuánto va el de delante (cuando se va en la zona) o el último (cuando no)
    let ultimo = null, penult = null;
    for (const x of A) { if (!ultimo || x.dist < ultimo.dist) { penult = ultimo; ultimo = x; } else if (!penult || x.dist < penult.dist) penult = x; }
    e.peligro = ultimo && penult ? this.huecos.entre(penult, ultimo, t) : null;
    e.ultimo = ultimo ? ultimo.name : ''; e.penultimo = penult ? penult.name : '';
    e.fuera = this.ultimoFuera && t - this.ultimoT < 3 ? this.ultimoFuera.name : '';
    // el puesto entre los que siguen (session.js ya ha ordenado la carrera: e.place)
    if (!this.yoFuera) { let p = 1; for (const x of A) if (x !== me && x.place < me.place) p++; h.puesto = p; h.de = A.length; }
    else { h.puesto = me.fuera.puesto; h.de = s.entries.length; }
    // la torre: los que siguen por orden y, debajo, los eliminados (el último en caer, arriba)
    const O = this._ord || (this._ord = []);
    O.length = 0;
    for (const x of A) O.push(x);
    O.sort(porPuesto);
    for (let i = el.fuera.length - 1; i >= 0; i--) O.push(el.fuera[i].e);
    const L = this.torre, lider = O[0];
    let n = 0;
    for (const x of O) {
      const f = L[n] || (L[n] = {}); n++;
      f.nombre = x.name; f.color = x.color; f.yo = x === me; f.fuera = !!x.fuera; f.zona = !x.fuera && x === ultimo && A.length > 1;
      f.hueco = !x.fuera && x !== lider ? this.huecos.entre(lider, x, t) : null;
    }
    L.length = n;
    e.torre = L;
    // el aviso de zona, una vez por ronda
    if (e.zona && !this.zonaAvisada && e.dist < 400) { this.zonaAvisada = true; this.cartel('Zona de eliminación', 'zona'); }
    if (!e.zona) this.zonaAvisada = false;
  }
  _sector(gate) { const G = this.s.track.gates; let k = 1; for (let i = 1; i < G.length; i++) { if (G[i].sector) k++; if (G[i].n === gate) return k; } return k; }
  cierra(r) {
    const s = this.s, el = this.el, T = s.track, me = s.me;
    if (!el) return { modoRes: { tipo: 'eliminacion', sin: true } };
    const orden = el.clasificacion(s.entries);
    const tabla = orden.map((e) => ({
      nombre: e.name, coche: e.coche, color: e.color, yo: e === me, mejor: e.best, abandono: false,
      total: e.finished && !e.fuera ? e.total : null, eliminado: e.fuera ? { ronda: e.fuera.ronda, vuelta: e.fuera.punto.vuelta, punto: e.fuera.punto.meta ? 'Meta' : 'Sector ' + this._sector(e.fuera.punto.gate), t: Math.round(e.fuera.t * 1000) } : null,
    }));
    // (para el orden de la tabla en pantalla, lo que se tarda: los eliminados, cuando cayeron)
    for (const f of tabla) if (f.total == null) f.total = f.eliminado ? f.eliminado.t : r.total;
    const puesto = tabla.findIndex((f) => f.yo) + 1;
    const m = marcas.eliminacion(T.id, { puesto });
    return {
      tabla, puesto, de: tabla.length,
      modoRes: { tipo: 'eliminacion', puesto, record: m.record && puesto > 0, antes: m.antes, rondas: el.puntos.length, superadas: me.fuera ? me.fuera.ronda - 1 : el.ronda,
        orden: el.fuera.map((f) => ({ nombre: f.e.name, yo: f.e === me, ronda: f.ronda, vuelta: f.punto.vuelta, punto: f.punto.meta ? 'Meta' : 'Sector ' + this._sector(f.punto.gate), t: Math.round(f.t * 1000) })),
        ganador: tabla[0] ? tabla[0].nombre : '', yoFuera: !!me.fuera },
    };
  }
  dispose() {
    if (this.salida) this.salida.dispose();
    super.dispose();
  }
}
