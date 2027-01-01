// Gavà abierta · el tráfico de la ciudad (world/traffic.js) con el coche del jugador dentro.
//   · El jugador es un coche externo para el tráfico: los demás le frenan, se apartan y le pitan.
//   · Choques: cada coche del tráfico cercano tiene un doble para la física del juego (pos, vel, giro, medidas, masa:
//     lo que pide collideVehicles de game/vehicle.js), que sigue su caja interpolada en cada paso de física. Un toque
//     suave no lo saca de su carril (el jugador rebota como contra un coche que frena); un golpe de verdad sí
//     (traffic.loosen): desde ese momento es un coche suelto, con su propia física sencilla (resbala, gira, frena, choca
//     contra el mapa, contra el jugador y contra los demás) y sus luces de emergencia, hasta que el tráfico lo retira.
//   · Golpes del jugador: el impulso y los daños (veh.alGolpe, game/danos.js), chispas, ruido, cámara y vibración
//     (los pone la sesión con lo que deja aquí: golpe, punto).
//   · Bocinas sintetizadas (game/libre/claxon.js), luces de noche y con lluvia, y los motores de los cuatro coches
//     más cercanos en la mezcla del sonido.
//   const t = new TraficoLibre(g, red, { densidad });  await t.montar();
//   t.frame(dt, veh)              antes de los pasos de física: mueve el tráfico y prepara los dobles
//   t.paso(veh, k, n)             en cada paso de física (k de n en este fotograma): choques
//   t.despues(dt)                 después: las poses de los coches sueltos
import { Traffic, loadTrafficModels, TRAFFIC_TIERS, BOX } from '../../world/traffic.js';
import { propUniforms } from '../../world/props.js';
import { contacts } from '../../world/collision.js';
import { collideVehicles, STEP, SIN_POSTES } from '../vehicle.js';
import { Q } from '../../core/quality.js';
import { Claxon } from './claxon.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const N_DOBLES = 10;           // coches del tráfico cerca del jugador con doble para la física
const ALCANCE = 9;             // m de holgura (más lo que se recorre en el fotograma) para tener doble
const SUELTA = 2.0;            // m/s que gana un coche en un golpe para salirse de su carril
const MASA = [1050, 1250, 1430, 1720, 1880];      // por tipo de coche del tráfico (city, hatch, sedan, suv, van)
const N_SUELTOS = 12;
const AUDIO_N = 4, AUDIO_R = 55;
let MODELOS = null;

function doble() {
  return {
    pos: { x: 0, y: 0, z: 0 }, vel: { x: 0, y: 0, z: 0 }, ang: { x: 0, y: 0, z: 0 }, heading: 0,
    spec: { hl: 2.2, hw: 0.9, cgX: 0, cgH: 0.55, mass: 1300 }, I: { y: 2400 },
    i: -1, activo: false, suelto: null,
    // lo que se lleva del golpe del paso (collideVehicles llama a alGolpe con el punto y la normal)
    gdv: 0, gx: 0, gy: 0, gz: 0, gnx: 0, gnz: 0, gsl: 0,
    alGolpe: null,
  };
}

// separación entre dos cajas orientadas en planta (centro, dirección y medios largo y ancho): la mayor de las cuatro
// proyecciones; negativa, lo que se meten (más de 10 m: no cuenta)
function sepCajas(ax, az, afx, afz, ahl, ahw, bx, bz, bfx, bfz, bhl, bhw) {
  const dx = bx - ax, dz = bz - az;
  if (dx * dx + dz * dz > 100) return Infinity;
  let sep = -Infinity;
  for (let e = 0; e < 4; e++) {
    const ux = e === 0 ? afx : e === 1 ? -afz : e === 2 ? bfx : -bfz, uz = e === 0 ? afz : e === 1 ? afx : e === 2 ? bfz : bfx;
    const ra = ahl * Math.abs(afx * ux + afz * uz) + ahw * Math.abs(-afz * ux + afx * uz);
    const rb = bhl * Math.abs(bfx * ux + bfz * uz) + bhw * Math.abs(-bfz * ux + bfx * uz);
    sep = Math.max(sep, Math.abs(dx * ux + dz * uz) - ra - rb);
  }
  return sep;
}

export class TraficoLibre {
  constructor(g, red, { densidad = 1 } = {}) {
    this.g = g; this.red = red; this.densidad = densidad;
    this.t = null;
    const golpeDe = (d) => (dv, x, y, z, nx, nz, kind, slide) => {
      if (dv > d.gdv) { d.gdv = dv; d.gx = x; d.gy = y; d.gz = z; d.gnx = nx; d.gnz = nz; }
      if (slide > d.gsl) d.gsl = slide;
    };
    // dobles de los coches que siguen en su carril (cerca del jugador) y de los sueltos, cada uno con su reserva
    this.dobles = Array.from({ length: N_DOBLES }, doble);
    this.poolS = Array.from({ length: N_SUELTOS }, doble);
    for (const d of this.dobles.concat(this.poolS)) d.alGolpe = golpeDe(d);
    this.sueltos = [];           // los dobles de poolS en uso (d.suelto: su estado)
    this.golpe = 0;              // el golpe más fuerte del jugador contra un coche del tráfico en este fotograma (m/s)
    this.punto = { x: 0, y: 0, z: 0, nx: 0, nz: 0, v: 0, kind: 20, slide: 0 };
    this.roce = 0;
    this.choques = 0; this.golpes = 0; this.soltados = 0;   // para las pruebas
    this.ext = [{ x: 0, z: 0, y: 0, hx: 1, hz: 0, v: 0, len: 4.3, wid: 1.8 }];
    this.audio = []; this._ids = null;
    this._ejes = new Float32Array(9);
    this.claxon = null;
  }

  async montar() {
    const g = this.g, w = g.world;
    const tier = TRAFFIC_TIERS[Q.tier] || TRAFFIC_TIERS.medium;
    const n = Math.max(0, Math.round(tier.count * this.densidad));
    if (!n) return this;
    const modelos = await (MODELOS || (MODELOS = loadTrafficModels('assets/models/cars.glb')));
    const t = this.t = new Traffic(this.red, { scene: g.scene, models: modelos, count: n, radius: tier.radius, signalTime: () => propUniforms.uTime.value });
    t.camera = g.camera;
    if (t.group) {
      t.group.traverse((o) => { const m = o.material; if (o.isMesh && m && !Array.isArray(m) && m.isMeshStandardMaterial && !(m.alphaTest > 0) && !m.transparent && w.addAO) w.addAO(m); });
      if (w.weather) w.weather.patchScene(t.group);
    }
    const N = t.max;
    this.prevX = new Float32Array(N); this.prevZ = new Float32Array(N); this.prevHx = new Float32Array(N); this.prevHz = new Float32Array(N);
    this.prevOk = new Uint8Array(N);
    this._ids = Array.from({ length: N }, (_, i) => 't' + i);
    this.claxon = new Claxon(g.audio);
    t.onHorn = (x, y, z, i) => this.claxon.toca(x, y + 0.8, z, i);
    return this;
  }
  get activo() { return !!this.t; }
  get n() { return this.t ? this.t.count : 0; }

  // ---- cada fotograma, antes de la física. luces: 0..1 (de noche, con lluvia)
  frame(dt, veh, luces) {
    const t = this.t;
    if (!t) return;
    this.golpe = 0; this.roce = 0; this.punto.v = 0;
    const B = t.boxes;
    // dónde estaba cada coche al acabar el fotograma anterior (para interpolar en los pasos de física)
    for (let k = 0; k < t.count; k++) {
      const o = k * BOX, i = B[o + 9];
      this.prevX[i] = B[o]; this.prevZ[i] = B[o + 2]; this.prevHx[i] = B[o + 3]; this.prevHz[i] = B[o + 4]; this.prevOk[i] = 1;
    }
    const e = this.ext[0], h = veh.heading, sp = veh.spec;
    e.x = veh.pos.x; e.z = veh.pos.z; e.y = veh.pos.y - sp.cgH; e.hx = Math.cos(h); e.hz = Math.sin(h);
    e.v = Math.hypot(veh.vel.x, veh.vel.z); e.len = sp.hl * 2; e.wid = sp.hw * 2;
    t.lights = luces;
    t.update(dt, veh.pos, this.ext);
    // los sueltos que el tráfico ya ha retirado (lejos o fuera de la vista) dejan de llevarse
    for (let s = this.sueltos.length - 1; s >= 0; s--) {
      const d = this.sueltos[s], c = t.cars[d.i];
      if (!c.alive || !c.loose) { d.activo = false; d.suelto = null; d.i = -1; this.sueltos.splice(s, 1); }
    }
    // dobles: los coches en su carril que pueden tocar al jugador en este fotograma
    const v = Math.hypot(veh.vel.x, veh.vel.z), R = sp.hl + 2.6 + ALCANCE + v * dt * 2;
    let nd = 0;
    for (let k = 0; k < t.count && nd < N_DOBLES; k++) {
      const o = k * BOX, i = B[o + 9], c = t.cars[i];
      // (un coche que reaparece en otro sitio con el mismo número no viene de donde estaba el otro)
      if (!this.prevOk[i] || (this.prevX[i] - B[o]) ** 2 + (this.prevZ[i] - B[o + 2]) ** 2 > 100) { this.prevX[i] = B[o]; this.prevZ[i] = B[o + 2]; this.prevHx[i] = B[o + 3]; this.prevHz[i] = B[o + 4]; }
      if (c.loose) continue;
      const dx = B[o] - veh.pos.x, dz = B[o + 2] - veh.pos.z;
      if (dx * dx + dz * dz > R * R || Math.abs(B[o + 1] - (veh.pos.y - sp.cgH)) > 3) continue;
      this._ponDoble(this.dobles[nd++], i, B, o, c);
    }
    for (let q = nd; q < N_DOBLES; q++) { this.dobles[q].activo = false; this.dobles[q].i = -1; }
    this.prevOk.fill(0);
    if (this.claxon) this.claxon.oyente(this.g.camera);
  }
  _ponDoble(d, i, B, o, c) {
    d.i = i; d.activo = true; d.suelto = null;
    d.spec.hl = B[o + 5]; d.spec.hw = B[o + 6];
    d.spec.mass = MASA[c.type] || 1300;
    d.I.y = d.spec.mass / 3 * (d.spec.hl * d.spec.hl + d.spec.hw * d.spec.hw);
    d.ang.y = 0;
  }

  // ---- cada paso de física (k de n pasos en este fotograma)
  paso(veh, k, n) {
    const t = this.t;
    if (!t) return;
    const f = n > 0 ? (k + 1) / n : 1;
    for (const d of this.dobles) {
      if (!d.activo) continue;
      // el coche en su carril: interpolado entre su caja de antes y la de ahora
      const i = d.i, c = t.cars[i];
      if (!c.alive || c.loose) { d.activo = false; continue; }
      const x0 = this.prevX[i], z0 = this.prevZ[i];
      d.pos.x = x0 + (c.x - x0) * f; d.pos.z = z0 + (c.z - z0) * f; d.pos.y = c.y + 0.55;
      let hx = this.prevHx[i] + (c.hx - this.prevHx[i]) * f, hz = this.prevHz[i] + (c.hz - this.prevHz[i]) * f;
      const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
      d.heading = Math.atan2(hz, hx);
      d.vel.x = c.hx * c.v; d.vel.z = c.hz * c.v; d.ang.y = 0;
    }
    const S = this.sueltos;
    for (let a = 0; a < S.length; a++) this._fisicaSuelto(S[a], STEP);
    // el jugador contra cada coche cercano y contra los sueltos
    for (const d of this.dobles) if (d.activo) this._choque(veh, d);
    for (let a = 0; a < S.length; a++) this._choque(veh, S[a]);
    // los sueltos entre sí y contra los coches de su carril (que no ceden: como un muro que frena)
    for (let a = 0; a < S.length; a++) {
      const da = S[a];
      for (let b = a + 1; b < S.length; b++) collideVehicles(da, S[b]);
      for (const d of this.dobles) if (d.activo) this._contraFijo(da, d);
    }
  }
  _choque(veh, d) {
    const px = d.pos.x, pz = d.pos.z, vx = d.vel.x, vz = d.vel.z, w = d.ang.y;
    d.gdv = 0; d.gsl = 0;
    const hit = collideVehicles(veh, d);
    if (!(hit > 0) && !(d.gsl > 0)) return;
    if (hit > 0) this.choques++;
    if (!d.suelto && hit > 0) {
      const dv = Math.hypot(d.vel.x - vx, d.vel.z - vz);
      if (dv > SUELTA && this._suelta(d)) { /* desde aquí es un suelto: ya lleva su velocidad del golpe */ }
      else {
        // un toque: el coche sigue en su carril (frena, porque ve al jugador); el jugador se lleva toda la separación
        // y el rebote de un coche que no cede
        const m = d.spec.mass / veh.spec.mass;
        veh.pos.x -= d.pos.x - px; veh.pos.z -= d.pos.z - pz;
        veh.vel.x -= (d.vel.x - vx) * m; veh.vel.z -= (d.vel.z - vz) * m;
        d.pos.x = px; d.pos.z = pz; d.vel.x = vx; d.vel.z = vz; d.ang.y = w;
      }
    }
    if (hit > this.golpe) { this.golpe = hit; const P = this.punto; P.x = d.gx; P.y = d.gy; P.z = d.gz; P.nx = -d.gnx; P.nz = -d.gnz; P.v = hit; }
    if (d.gsl > 3) this.roce = Math.max(this.roce, clamp(d.gsl / 25, 0.1, 1));
    if (hit > 3) this.golpes++;
  }
  // un suelto contra un coche que sigue en su carril: solo se mueve el suelto
  _contraFijo(a, d) {
    const px = d.pos.x, pz = d.pos.z, vx = d.vel.x, vz = d.vel.z;
    const m = d.spec.mass, I = d.I.y;
    d.spec.mass = 1e6; d.I.y = 1e9;
    collideVehicles(a, d);
    d.spec.mass = m; d.I.y = I;
    d.pos.x = px; d.pos.z = pz; d.vel.x = vx; d.vel.z = vz; d.ang.y = 0;
  }
  // sale de su carril (traffic.loosen): desde aquí lo mueve la física del juego, con su propio doble
  _suelta(d) {
    const t = this.t;
    let s = null;
    for (const q of this.poolS) if (!q.suelto) { s = q; break; }
    if (!s) {
      // sin sitio: el más viejo deja de moverse (se queda donde está hasta que el tráfico lo retire)
      s = this.sueltos.shift(); s.suelto = null; s.activo = false;
    }
    const c = t.loosen(d.i);
    if (!c) return false;
    s.i = d.i; s.activo = true;
    s.pos.x = d.pos.x; s.pos.y = d.pos.y; s.pos.z = d.pos.z; s.vel.x = d.vel.x; s.vel.z = d.vel.z; s.ang.y = d.ang.y; s.heading = d.heading;
    s.spec.hl = d.spec.hl; s.spec.hw = d.spec.hw; s.spec.mass = d.spec.mass; s.I.y = d.I.y;
    s.gdv = d.gdv; s.gx = d.gx; s.gy = d.gy; s.gz = d.gz; s.gnx = d.gnx; s.gnz = d.gnz; s.gsl = d.gsl;
    s.suelto = { frenaT: 0.4, pitch: 0, roll: 0, y: c.y, quieto: 0 };
    this.sueltos.push(s);
    d.activo = false; d.i = -1;
    this.soltados++;
    return true;
  }
  // física de un coche suelto: neumáticos que frenan y resbalan, giro que se apaga, el suelo y lo sólido del mapa
  _fisicaSuelto(d, dt) {
    const S = d.suelto, w = this.g.world, h = d.heading;
    const fx = Math.cos(h), fz = Math.sin(h), rx = -fz, rz = fx;
    let vf = d.vel.x * fx + d.vel.z * fz, vr = d.vel.x * rx + d.vel.z * rz;
    // quien lo lleva frena (tras un instante); de lado, el neumático agarra lo que da (~0,85 g)
    S.frenaT -= dt;
    const af = S.frenaT > 0 ? 1.2 : 6.5, ar = 8.3;
    vf -= Math.sign(vf) * Math.min(Math.abs(vf), af * dt);
    vr -= Math.sign(vr) * Math.min(Math.abs(vr), ar * dt);
    d.vel.x = fx * vf + rx * vr; d.vel.z = fz * vf + rz * vr;
    // el giro: lo frenan los neumáticos (más cuanto menos resbala de lado)
    d.ang.y *= Math.exp(-(1.6 + 2.5 / (1 + Math.abs(vr))) * dt);
    if (Math.abs(d.ang.y) < 0.02 && Math.abs(vf) + Math.abs(vr) < 0.05) { d.ang.y = 0; d.vel.x = 0; d.vel.z = 0; }
    d.pos.x += d.vel.x * dt; d.pos.z += d.vel.z * dt; d.heading = h + d.ang.y * dt;
    // el suelo, apoyado en sus cuatro lados (cabeceo y balanceo), con algo de suspensión
    const hl = d.spec.hl, hw = d.spec.hw, nfx = Math.cos(d.heading), nfz = Math.sin(d.heading);
    const yf = w.heightAt(d.pos.x + nfx * hl * 0.7, d.pos.z + nfz * hl * 0.7), yb = w.heightAt(d.pos.x - nfx * hl * 0.7, d.pos.z - nfz * hl * 0.7);
    const yl = w.heightAt(d.pos.x - nfz * hw * 0.8, d.pos.z + nfx * hw * 0.8), yr = w.heightAt(d.pos.x + nfz * hw * 0.8, d.pos.z - nfx * hw * 0.8);
    S.y += ((yf + yb + yl + yr) / 4 - S.y) * Math.min(1, dt * 30);
    S.pitch = Math.atan2(yf - yb, hl * 1.4); S.roll = Math.atan2(yl - yr, hw * 1.6);
    d.pos.y = S.y + 0.55;
    // lo sólido del mapa: fuera de las paredes y sin la velocidad contra ellas
    const C = contacts(w.statics, d.pos.x, d.pos.z, nfx, nfz, hl, hw, S.y + 0.3, S.y + 1.3, false, SIN_POSTES);
    for (let q = 0; q < C.n; q++) {
      const nx = C.nx[q], nz = C.nz[q], pen = Math.min(C.d[q], 0.6);
      d.pos.x += nx * pen; d.pos.z += nz * pen;
      const vn = d.vel.x * nx + d.vel.z * nz;
      if (vn < 0) {
        d.vel.x -= 1.3 * vn * nx; d.vel.z -= 1.3 * vn * nz;
        const rxp = C.px[q] - d.pos.x, rzp = C.pz[q] - d.pos.z;
        d.ang.y += clamp((rzp * nx - rxp * nz) * -vn * 0.25, -2, 2);
      }
    }
    S.quieto = Math.abs(vf) + Math.abs(vr) < 0.2 && Math.abs(d.ang.y) < 0.05 ? S.quieto + dt : 0;
  }

  // ---- después de la física: las poses de los sueltos para el tráfico (su caja, su dibujo)
  despues() {
    const t = this.t;
    if (!t) return;
    const E = this._ejes;
    for (const d of this.sueltos) {
      const S = d.suelto, h = d.heading, cp = Math.cos(S.pitch), sp = Math.sin(S.pitch), cr = Math.cos(S.roll), sr = Math.sin(S.roll);
      const fx = Math.cos(h), fz = Math.sin(h);
      // adelante (con el cabeceo), derecha (con el balanceo) y arriba = derecha × adelante (x este, z sur, y arriba)
      E[0] = fx * cp; E[1] = sp; E[2] = fz * cp;
      E[6] = -fz * cr; E[7] = -sr; E[8] = fx * cr;
      E[3] = E[7] * E[2] - E[8] * E[1]; E[4] = E[8] * E[0] - E[6] * E[2]; E[5] = E[6] * E[1] - E[7] * E[0];
      const l = Math.hypot(E[3], E[4], E[5]) || 1; E[3] /= l; E[4] /= l; E[5] /= l;
      t.setPose(d.i, d.pos.x, S.y, d.pos.z, E, Math.hypot(d.vel.x, d.vel.z));
    }
  }

  // ---- los coches más cercanos para el sonido de los motores (game/audio.js)
  sonido(lista, oyente) {
    const t = this.t;
    if (!t) return lista;
    const B = t.boxes, A = this.audio, ox = oyente.x, oz = oyente.z;
    // los AUDIO_N más cercanos dentro de AUDIO_R (sin ordenar toda la lista: inserción en un hueco fijo)
    let n = 0;
    const best = this._best || (this._best = new Int32Array(AUDIO_N)), bd = this._bd || (this._bd = new Float32Array(AUDIO_N));
    for (let k = 0; k < t.count; k++) {
      const o = k * BOX, d2 = (B[o] - ox) ** 2 + (B[o + 2] - oz) ** 2;
      if (d2 > AUDIO_R * AUDIO_R) continue;
      let j = n < AUDIO_N ? n++ : AUDIO_N;
      if (j === AUDIO_N) { if (d2 >= bd[AUDIO_N - 1]) continue; j = AUDIO_N - 1; }
      while (j > 0 && bd[j - 1] > d2) { bd[j] = bd[j - 1]; best[j] = best[j - 1]; j--; }
      bd[j] = d2; best[j] = k;
    }
    for (let q = 0; q < n; q++) {
      const o = best[q] * BOX, i = B[o + 9], c = t.cars[i], a = A[q] || (A[q] = { id: '', coche: 'urbano', yo: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, rpm: 0, redline: 6500, gas: 0, freno: 0, marcha: 1, kmh: 0, derrape: 0, suelo: 0, ruedas: 4, nitro: 0, cruce: 0 });
      const v = B[o + 8], marcha = Math.min(5, 1 + Math.floor(v / 6.5)), dentro = (v - (marcha - 1) * 6.5) / 6.5;
      a.id = this._ids[i]; a.x = B[o]; a.y = B[o + 1] + 0.5; a.z = B[o + 2]; a.vx = B[o + 3] * v; a.vz = B[o + 4] * v;
      a.gas = c.loose ? 0 : clamp((c.a || 0) / 1.7, 0, 1) * 0.7 + (v > 0.5 ? 0.15 : 0);
      a.freno = c.brake ? 1 : 0; a.marcha = marcha; a.kmh = v * 3.6;
      a.rpm = c.loose ? 800 : 850 + clamp(dentro, 0, 1) * 2300 + a.gas * 500;
      lista.push(a);
    }
    return lista;
  }

  // para las pruebas: la menor distancia entre la caja del jugador y la de un coche del tráfico (negativa: se pisan)
  // (para las pruebas) la separación más pequeña entre el jugador y el tráfico: los coches en su carril por su caja,
  // los sueltos por donde los ha dejado su física en este paso (su caja del tráfico es la del fotograma anterior)
  holgura(veh) {
    const t = this.t;
    if (!t) return Infinity;
    const B = t.boxes, h = veh.heading, fx = Math.cos(h), fz = Math.sin(h), s = veh.spec;
    const cx = veh.pos.x - fx * s.cgX, cz = veh.pos.z - fz * s.cgX;
    let m = Infinity;
    for (let k = 0; k < t.count; k++) {
      const o = k * BOX;
      if (t.cars[B[o + 9]].loose) continue;
      const g = sepCajas(cx, cz, fx, fz, s.hl, s.hw, B[o], B[o + 2], B[o + 3], B[o + 4], B[o + 5], B[o + 6]);
      if (g < m) m = g;
    }
    for (const d of this.sueltos) {
      const g = sepCajas(cx, cz, fx, fz, s.hl, s.hw, d.pos.x, d.pos.z, Math.cos(d.heading), Math.sin(d.heading), d.spec.hl, d.spec.hw);
      if (g < m) m = g;
    }
    return m;
  }

  dispose() {
    if (this.t) { this.t.dispose(); this.t = null; }
    if (this.claxon) this.claxon.dispose();
    this.sueltos.length = 0;
  }
}
