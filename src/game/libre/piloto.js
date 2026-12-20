// Gavà abierta · el piloto automático (?auto=1, para tools/test/libre.mjs y las capturas): va por las calles con el
// piloto de los circuitos (game/driver.js) sobre la ruta como pista (libre/red.js: pistaDeRuta), sin pasar de la
// velocidad de cada calle más un margen, frena detrás de los coches del tráfico y en los semáforos en rojo.
// Hace una vuelta larga: va a la salida de una prueba de punta a punta, para en el círculo, la corre siguiendo la
// guía y sigue con la siguiente. Con ?prueba=<id> empieza por esa.
//   const p = new PilotoLibre(sesion);  p.control(veh, dt) → { throttle, brake, angle, handbrake, nitro }
//   p.forzado = { throttle, brake, steer }   (las pruebas: manda esto en vez de conducir)
import { Driver } from '../driver.js';
import { Track } from '../track.js';
import { pistaDeRuta, Ruta } from './red.js';
import { signalState, LIGHT } from '../../world/roadGraph.js';
import { propUniforms } from '../../world/props.js';

const COCHES = { cars: true };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const BOX = 10;

export class PilotoLibre {
  constructor(s) {
    this.s = s; this.red = s.red;
    this.d = null; this.ruta = null; this.meta = null;
    this.forzado = null;
    this.margen = 1.25;                // × la velocidad de la calle
    this.cola = [];                    // las pruebas por hacer, en orden
    this.q = {}; this.tLim = 0; this.lim = 14;
    this.ctl = { throttle: 0, brake: 1, angle: 0, steer: undefined, handbrake: false, nitro: false };
    this.estado = 'ir';                // ir (a una salida) · parar · prueba · paseo
    this.motivo = '';                  // por qué frena (para las pruebas)
    this.tRe = 0;
    // sin avanzar por la ruta: como la R del jugador, pero un poco más adelante en la ruta (un contenedor o un seto
    // en medio del carril, que el mapa no aparta: GavaNite tools/review/trafico/carriles.mjs)
    this.sMax = 0; this.tAv = 0; this.tSin = 0; this.av = {}; this.recolocado = 0;
    this.tCoche = 0;                   // s parado detrás de un coche que no se mueve
  }
  _plan(ruta) {
    this.sMax = 0; this.tSin = 0;
    const s = this.s, w = s.g.world, st = w.statics, sp = s.spec, pt = { x: 0, z: 0 };
    const free = (x, z) => { pt.x = x; pt.z = z; const h = w.heightAt(x, z); return !st.pushOut(pt, sp.hw + 0.35, h + 0.3, h + 1.3, false); };
    this.ruta = ruta;
    this.d = new Driver(new Track(pistaDeRuta(this.red, ruta, { id: 'auto' })), sp, { skill: 0.82, seed: 7, free, alto: (x, z) => s.g.ground.level(x, z), circuito: false });
    this.d.useNitro = false;
    // con lluvia (game/clima.js: veh.gripMul), el plan más despacio, como el de los circuitos
    const k = Math.sqrt(s.veh.gripMul || 1);
    if (k < 1) { const v = this.d.v; for (let i = 0; i < v.length; i++) v[i] *= k; }
  }
  _a(x, z) {
    const v = this.s.veh, r = this.red.route(v.pos.x, v.pos.z, x, z, { cars: true, hx: Math.cos(v.heading), hz: Math.sin(v.heading) });
    if (!r || r.length < 5) return false;
    this._plan(new Ruta(this.red, r));
    this.meta = { x, z };
    return true;
  }
  _siguiente() {
    const P = this.s.pruebas;
    if (!this.cola.length) {
      const L = P.lista.filter((d) => d.tipo === 'ruta'), pide = this.s.params.get('prueba'), i0 = Math.max(0, L.findIndex((d) => d.id === pide));
      for (let k = 0; k < L.length; k++) this.cola.push(L[(i0 + k) % L.length]);
    }
    const d = this.cola.shift();
    this.objetivo = d;
    this.estado = 'ir';
    if (!this._a(d.x, d.z)) { this.estado = 'paseo'; this.d = null; }
  }

  _recoloca(veh, i0, m = 15) {
    const R = this.ruta, s1 = R.s[Math.min(R.n - 1, i0)] + m;
    let i = i0; while (i < R.n - 2 && R.s[i] < s1) i++;
    veh.place(R.gx[i], R.gz[i], Math.atan2(R.gz[i + 1] - R.gz[i], R.gx[i + 1] - R.gx[i]));
    this.s.g.rig.snap = true;
    this.tSin = 0; this.sMax = R.s[i]; this.recolocado++;
    this.d.stuck = 0;
  }
  control(veh, dt) {
    if (this.forzado) { const c = this.ctl, f = this.forzado; c.hold = false; c.throttle = f.throttle || 0; c.brake = f.brake || 0; c.angle = f.angle ?? (f.steer || 0) * 0.5; c.handbrake = !!f.handbrake; c.nitro = false; return c; }
    const s = this.s, P = s.pruebas, c0 = this.ctl;
    // una prueba que no era la que buscaba (pasó por su círculo o su rotonda): fuera, y a la suya
    if (P.activa && this.objetivo && P.activa.def !== this.objetivo && this.estado === 'ir') P.abandona();
    const A = P.activa;
    // una prueba en marcha: la cuenta atrás, quieto; luego, su ruta (y la nueva si se recalcula)
    if (A && A.def.tipo === 'ruta') {
      if (A.fase === 'cuenta') { c0.throttle = 0; c0.brake = 1; c0.hold = true; c0.angle = 0; c0.handbrake = false; c0.nitro = false; return c0; }
      if (this.ruta !== A.ruta) { this._plan(A.ruta); this.estado = 'prueba'; }
    } else if (this.estado === 'prueba' || !this.d) this._siguiente();
    // (parado se frena con `hold`, como en la parrilla: frenar parado es la marcha atrás, vehicle.js)
    if (!this.d) { c0.throttle = 0; c0.brake = 1; c0.hold = true; c0.angle = 0; return c0; }
    const c = this.d.control(veh, dt, null);
    c.hold = false;
    const v = Math.abs(veh.speed), x = veh.pos.x, z = veh.pos.z, hx = Math.cos(veh.heading), hz = Math.sin(veh.heading);
    // el tope: la velocidad de la calle (cuatro veces por segundo)
    if ((this.tLim -= dt) <= 0) {
      this.tLim = 0.25;
      const q = this.red.nearestLane(x, z, hx, hz, 8, this.q, COCHES);
      this.lim = q ? Math.max(8, this.red.edgeSpeed[q.edge] * this.margen) : 14;
    }
    let vt = this.lim, suelto = false;
    this.motivo = '';
    // los coches de delante (los del tráfico y los sueltos tras un golpe)
    const T = s.trafico, B = T.t ? T.t.boxes : null, n = T.t ? T.t.count : 0, hw = s.spec.hw, hl = s.spec.hl;
    for (let i = 0; i < n; i++) {
      const o = i * BOX, dx = B[o] - x, dz = B[o + 2] - z;
      if (dx * dx + dz * dz > 70 * 70) continue;
      const f = dx * hx + dz * hz, lat = -dx * hz + dz * hx;
      if (f < 0 || Math.abs(lat) > hw + B[o + 6] + 0.7) continue;
      const gap = f - hl - B[o + 5], os = Math.max(0, B[o + 8] * (B[o + 3] * hx + B[o + 4] * hz));
      const vmax = Math.max(0, os + (gap - 3) * 0.7);
      if (vmax < vt) { vt = vmax; this.motivo = 'coche'; suelto = T.t.cars[B[o + 9]].loose; }
    }
    // los semáforos: la línea de parada que viene (libre/infracciones.js), si está en rojo o ámbar y se puede parar
    const pa = s.infr && s.infr.parada;
    if (pa) {
      const d = (pa.x - x) * pa.hx + (pa.z - z) * pa.hz - hl - 0.8, st = signalState(pa.phase, propUniforms.uTime.value);
      if (d > -1 && st !== LIGHT.GREEN && (st === LIGHT.RED || v * v / (2 * 5) < d)) {
        const vmax = Math.max(0, Math.sqrt(Math.max(0, 2 * 4 * d)) - 0.5);
        if (vmax < vt) { vt = vmax; this.motivo = 'semáforo'; }
      }
    }
    // la salida de una prueba: parar dentro del círculo
    const m = this.meta;
    if (this.estado === 'ir' && m) {
      const dm = Math.hypot(m.x - x, m.z - z);
      if (dm < 60) { const vmax = dm < 3.5 ? 0 : Math.sqrt(2 * 3 * Math.max(0, dm - 3)); if (vmax < vt) { vt = vmax; this.motivo = 'salida'; } }
      if (dm < 6 && v < 0.6) this.estado = 'parar';
    }
    if (this.motivo) this.d.stuck = 0;          // (esperando no es estar atascado)
    // parado detrás de un coche que no se mueve (el que se ha soltado de un golpe y se ha quedado en el carril, o un
    // atasco que no se deshace): al rato, como haría la R, un poco más allá en la ruta
    if (this.motivo === 'coche' && v < 0.5 && this.ruta) {
      if ((this.tCoche += dt) > (suelto ? 6 : 45)) { this.tCoche = 0; this._recoloca(veh, this.ruta.avance(x, z, this.av).i, 30); }
    } else this.tCoche = 0;
    // atascado: 15 s sin avanzar 10 m por la ruta (sin contar lo que se espera en semáforos y detrás de coches)
    if ((this.tAv += dt) > 1 && this.ruta) {
      this.tAv = 0;
      const a = this.ruta.avance(x, z, this.av);
      if (a.s > this.sMax + 10) { this.sMax = a.s; this.tSin = 0; } else if (!this.motivo && this.estado !== 'parar') this.tSin += 1;
      if (this.tSin > 15) this._recoloca(veh, a.i);
    }
    if (this.estado === 'parar') { c.throttle = 0; c.brake = 1; c.hold = v < 1; c.nitro = false; if (!A && (this.tRe += dt) > 4) { this.tRe = 0; this._siguiente(); } return c; }
    this.tRe = 0;
    // (el plan del piloto ya ha decidido gas o freno: aquí solo se le pone techo)
    if (v > vt + 0.4) { c.throttle = 0; c.brake = clamp((v - vt) * 0.35, 0.08, 1); c.nitro = false; }
    else if (vt < 0.3 && v < 1) { c.throttle = 0; c.brake = 1; c.hold = true; }
    else if (v > vt - 1.5) c.throttle = Math.min(c.throttle, 0.3);
    // al final de la ruta sin prueba: otra
    if (this.estado === 'paseo' && this.d.lost > 3) this.d = null;
    return c;
  }
}
