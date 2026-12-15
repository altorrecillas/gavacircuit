// Gavà abierta · infracciones: un contador para reírse, sin castigo. Se apuntan
//   · saltarse un semáforo en rojo (la línea de parada de world/roadGraph.js, con la misma fase que enseñan las luces),
//   · ir por el carril contrario o contra dirección en una calle de sentido único (un rato y deprisa),
//   · ir muy por encima de la velocidad de la calle (una vez por calle),
// y la racha limpia: los kilómetros seguidos sin ninguna (el reto «Conductor ejemplar» del perfil).
// Se mira diez veces por segundo, con el carril bajo el coche.
import { signalState, LIGHT } from '../../world/roadGraph.js';
import { propUniforms } from '../../world/props.js';

const COCHES = { cars: true };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const NOMBRE_INFR = { rojo: 'Semáforo en rojo', contra: 'Dirección contraria', velocidad: 'Exceso de velocidad' };

export class Infracciones {
  constructor(s) {
    this.s = s; this.red = s.red;
    this.total = 0; this.cuenta = { rojo: 0, contra: 0, velocidad: 0 };
    this.racha = 0; this.rachaMax = 0;           // m sin infracciones
    this.contramano = false;
    this.ultima = null;                          // { tipo, t, n }
    this.t = 0; this.k = 0;
    this.qA = {}; this.qB = {}; this.p = {};
    this.parada = null;                          // la línea de parada que viene: { x, z, hx, hz, phase }
    this._parada = { x: 0, z: 0, hx: 0, hz: 0, phase: 0, g: -1, u: 0 };
    this.contraT = 0; this.velT = 0; this.velEdge = -1; this.ultEdgeMulta = -1;
    this.lado = 0;
  }
  frame(dt) {
    const s = this.s, v = s.veh;
    const vel = Math.hypot(v.vel.x, v.vel.z);
    this.racha += vel * dt;
    if (this.racha > this.rachaMax) this.rachaMax = this.racha;
    this.t += dt;
    if (this.t < 0.1) return;
    const T = this.t; this.t = 0;
    const R = this.red, x = v.pos.x, z = v.pos.z, hx = Math.cos(v.heading), hz = Math.sin(v.heading);
    const a = R.nearestLane(x, z, hx, hz, 6, this.qA, COCHES);
    // ---- dirección contraria: el carril más cercano va al revés y el nuestro (si lo hay) queda más lejos
    const b = R.nearestLane(x, z, 0, 0, 4, this.qB, COCHES);
    const contra = vel > 4.5 && !!b && b.hx * hx + b.hz * hz < -0.5 && (!a || a.dist > b.dist + 1.2) && b.dist < 2.6;
    this.contraT = contra ? this.contraT + T : Math.max(0, this.contraT - T * 2);
    const antes = this.contramano;
    this.contramano = this.contraT > 0.8;
    if (this.contramano && !antes) this._apunta('contra');
    // ---- semáforos: la próxima línea de parada de nuestro carril (hasta 40 m), y si se cruza en rojo
    if (a) {
      const P = this._parada, stops = R.stopsOf(a.group);
      let next = null;
      for (const st of stops) if (st.u >= a.u - 0.5 && st.u - a.u < 40) { next = st; break; }
      if (next && (P.g !== a.group || Math.abs(P.u - next.u) > 0.5)) {
        R.lanePoint(a.group, a.lane, next.u, this.p);
        P.x = this.p.x; P.z = this.p.z; P.hx = this.p.hx; P.hz = this.p.hz; P.phase = next.phase; P.g = a.group; P.u = next.u;
        this.parada = P;
      }
      // ---- velocidad: muy por encima de la de la calle (un 40 % y 15 km/h más), un par de segundos
      const lim = R.edgeSpeed[a.edge];
      const pasa = lim > 0 && vel > lim * 1.4 + 15 / 3.6;
      if (pasa && a.edge === this.velEdge) this.velT += T; else { this.velT = pasa ? T : 0; this.velEdge = a.edge; }
      if (this.velT > 2 && this.ultEdgeMulta !== a.edge) { this.ultEdgeMulta = a.edge; this._apunta('velocidad', Math.round(lim * 3.6)); }
    }
    const P = this.parada;
    if (P) {
      const d = (x - P.x) * P.hx + (z - P.z) * P.hz, lat = Math.abs(-(x - P.x) * P.hz + (z - P.z) * P.hx);
      if (d > 0 && this.lado < 0 && lat < 8 && vel > 2) {
        if (signalState(P.phase, propUniforms.uTime.value) === LIGHT.RED) this._apunta('rojo');
        this.parada = null; P.g = -1;
      } else if (d > 25 || lat > 20 || d < -60) { this.parada = null; P.g = -1; }
      this.lado = d > 0 ? 1 : -1;
    } else this.lado = 0;
  }
  _apunta(tipo, dato) {
    this.total++; this.cuenta[tipo]++;
    this.racha = 0;
    this.ultima = { tipo, t: this.s.race.t, n: this.total, dato };
    const lh = this.s.g.ui.libreHud;
    if (lh) lh.infraccion(this.ultima, this);
  }
  dispose() {}
}
export { clamp };
