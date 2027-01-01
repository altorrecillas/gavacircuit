// Repetición de la carrera. La sesión graba veinte veces por segundo cómo va cada coche (Grabadora: desde la cuenta
// atrás hasta unos segundos después de la meta) y desde la pantalla de resultados se vuelve a ver con planos de
// televisión (Repeticion): cámaras fijas al borde de la pista que siguen al coche con el teleobjetivo, persecución,
// helicóptero, una cámara que lo acompaña de lado y otras pegadas a la carrocería. Un realizador automático va
// cortando de un plano a otro y la llegada a la meta se ve a cámara lenta.
// Los coches se mueven solo con su modelo (CarModel.syncSample), sin física: la carrera sigue donde estaba al salir.
// Los motores suenan con lo grabado (vueltas, gas, marcha), las ruedas echan humo donde derraparon y el nitro se ve.
import * as THREE from 'three';
import { sampleOf } from './ghost.js';

export const HZ = 20;
const P = 1 / HZ;
const TROZO = HZ * 60;                // un minuto por trozo
const MAX_TROZOS = 30;                // media hora como mucho: lo más viejo se tira
// datos de cada coche en cada muestra
const X = 0, Y = 1, Z = 2, YAW = 3, PIT = 4, ROL = 5, DIR = 6, VX = 7, VZ = 8, RPM = 9, GAS = 10, BITS = 11, SKID = 12, NIT = 13, PUESTO = 14, VUELTA = 15, MARCHA = 16, S = 17, CRUCE = 18;
const F = 19;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const damp = (a, b, k, dt) => b + (a - b) * Math.exp(-k * dt);
const dampAng = (a, b, k, dt) => b + wrap(a - b) * Math.exp(-k * dt);
const _s = {};

// ---------------------------------------------------------------------------------------------------- grabación
export class Grabadora {
  constructor(entries) {
    this.E = entries; this.n = entries.length;
    this.t0 = null; this.k = 0; this.c0 = 0; this.trozos = []; this.cuenta = 0;
    this.marcas = [];                 // { t, tipo: 'vuelta' | 'meta', ms, valida }
    this.hasta = Infinity;            // deja de grabar a partir de este instante de la carrera
  }
  get tIni() { return this.t0 === null ? 0 : this.t0 + this.c0 * TROZO * P; }
  get tFin() { return this.t0 === null ? 0 : this.t0 + (this.k - 1) * P; }
  get muestras() { return this.k - this.c0 * TROZO; }
  marca(m) { this.marcas.push(m); }
  // cada paso de la física (120 por segundo): una muestra de cada seis
  paso(t) {
    if (t > this.hasta || this.cuenta++ % 6) return;
    if (this.t0 === null) this.t0 = t;
    let c = Math.floor(this.k / TROZO) - this.c0;
    if (c >= this.trozos.length) {
      let A = null;
      if (this.trozos.length >= MAX_TROZOS) { A = this.trozos.shift(); this.c0++; c--; }
      this.trozos.push(A || new Float32Array(TROZO * this.n * F));
    }
    const A = this.trozos[c], o0 = (this.k % TROZO) * this.n * F;
    for (let i = 0; i < this.n; i++) {
      const e = this.E[i], v = e.veh, o = o0 + i * F;
      sampleOf(v, _s);
      A[o + X] = _s.x; A[o + Y] = _s.y; A[o + Z] = _s.z; A[o + YAW] = _s.yaw; A[o + PIT] = _s.pitch * Math.PI / 180; A[o + ROL] = _s.roll * Math.PI / 180; A[o + DIR] = _s.steer;
      A[o + VX] = v.vel.x; A[o + VZ] = v.vel.z; A[o + RPM] = v.rpm; A[o + GAS] = v.throttle;
      let sk = 0, surf = 0;
      for (const w of v.wheels) { if (w.load > 50 && w.skid > sk) sk = w.skid; if (w.surf > surf && w.surf < 3) surf = w.surf; }
      const ruedas = e.remote ? 4 : Math.min(4, v.onGround | 0), visto = !e.gone && (!e.remote || e.model.group.visible);
      A[o + BITS] = (v.brake > 0.05 ? 1 : 0) | (v.reverse ? 2 : 0) | (surf << 2) | (ruedas << 4) | (visto ? 128 : 0);
      A[o + SKID] = sk; A[o + NIT] = v.nitroK || 0; A[o + PUESTO] = e.place || 0; A[o + VUELTA] = e.lap || 0;
      A[o + MARCHA] = v.reverse ? -1 : v.gear || 0; A[o + S] = e.s || 0; A[o + CRUCE] = Math.abs(v.driftAng || 0);
    }
    this.k++;
  }
  // cómo iba el coche i en el instante t de la carrera (entre dos muestras: la posición sigue la curva que marcan sus
  // velocidades, no la recta entre los dos puntos)
  lee(i, t, o, L = 0) {
    const kmin = this.c0 * TROZO, kmax = this.k - 1;
    const f = clamp((t - this.t0) / P, kmin, kmax);
    const ka = Math.min(Math.floor(f), Math.max(kmin, kmax - 1)), kb = Math.min(ka + 1, kmax), u = clamp(f - ka, 0, 1);
    const A = this.trozos[Math.floor(ka / TROZO) - this.c0], a = ((ka % TROZO) * this.n + i) * F;
    const B = this.trozos[Math.floor(kb / TROZO) - this.c0], b = ((kb % TROZO) * this.n + i) * F;
    const xa = A[a + X], za = A[a + Z], xb = B[b + X], zb = B[b + Z];
    const va = Math.hypot(A[a + VX], A[a + VZ]), vb = Math.hypot(B[b + VX], B[b + VZ]);
    // un salto (de vuelta a la pista): de una muestra a la otra, sin curva
    const salto = (xb - xa) ** 2 + (zb - za) ** 2 > (Math.max(va, vb) * P * 1.7 + 2) ** 2;
    if (salto) {
      const C = u < 0.5 ? A : B, c = u < 0.5 ? a : b;
      o.x = C[c + X]; o.y = C[c + Y]; o.z = C[c + Z];
    } else {
      const u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
      o.x = h00 * xa + h10 * P * A[a + VX] + h01 * xb + h11 * P * B[b + VX];
      o.z = h00 * za + h10 * P * A[a + VZ] + h01 * zb + h11 * P * B[b + VZ];
      o.y = A[a + Y] + (B[b + Y] - A[a + Y]) * u;
    }
    const m = (j) => A[a + j] + (B[b + j] - A[a + j]) * u;
    o.yaw = A[a + YAW] + wrap(B[b + YAW] - A[a + YAW]) * u; o.h = o.yaw;
    o.pitch = m(PIT); o.roll = m(ROL); o.steer = m(DIR);
    o.vx = m(VX); o.vz = m(VZ); o.rpm = m(RPM); o.gas = m(GAS); o.skid = m(SKID); o.nitro = m(NIT); o.cruce = m(CRUCE);
    const C = u < 0.5 ? A : B, c = u < 0.5 ? a : b, bits = C[c + BITS];
    o.brake = !!(bits & 1); o.reverse = !!(bits & 2); o.suelo = (bits >> 2) & 3; o.ruedas = (bits >> 4) & 7; o.vis = !!(bits & 128);
    o.kmh = Math.hypot(o.vx, o.vz) * 3.6; o.speed = (o.reverse ? -1 : 1) * Math.hypot(o.vx, o.vz);
    o.puesto = C[c + PUESTO]; o.vuelta = C[c + VUELTA]; o.marcha = C[c + MARCHA];
    let ds = B[b + S] - A[a + S];
    if (L > 0) { if (ds > L / 2) ds -= L; else if (ds < -L / 2) ds += L; }
    o.s = A[a + S] + (Math.abs(ds) < 40 ? ds * u : 0);
    if (L > 0) o.s = ((o.s % L) + L) % L;
    return o;
  }
}

// ---------------------------------------------------------------------------------------------------- planos
export const PLANOS = [
  { id: 'auto', nombre: 'Realización automática' },
  { id: 'pista', nombre: 'Cámaras de pista' },
  { id: 'persecucion', nombre: 'Persecución' },
  { id: 'helicoptero', nombre: 'Helicóptero' },
  { id: 'lateral', nombre: 'Travelling' },
  { id: 'rueda', nombre: 'Cámara de rueda' },
  { id: 'morro', nombre: 'Cámara de morro' },
];
const NOMBRE = Object.fromEntries(PLANOS.map((p) => [p.id, p.nombre]));
NOMBRE.pista = 'Cámara de pista';
export const VELOCIDADES = [0.25, 0.5, 1, 2];
const PASO_CAM = 28;                  // una cámara de pista posible cada 28 m
const NADA = [];
const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Quaternion();
const _A = {}, _B = {}, _pt = { x: 0, z: 0 };
// número pseudoaleatorio fijo para cada cámara (la misma repetición pone las cámaras en el mismo sitio)
const azar = (j, k) => { const x = Math.sin(j * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };

export class Repeticion {
  // s: la sesión (game/session.js); g: lo común del juego
  constructor(s, g) {
    this.s = s; this.g = g; this.grab = s.grab; this.T = s.track;
    this.cam = g.camera; this.world = g.world; this.st = g.world.statics; this.ground = g.ground;
    const E = this.E = s.entries, gb = this.grab;
    this.ok = !!gb && gb.muestras > HZ * 2;
    if (!this.ok) return;
    this.yo = Math.max(0, E.indexOf(s.me)); this.foco = this.yo;
    this.L = this.T.closed ? this.T.length : 0;
    // qué se repite: la carrera entera, desde el semáforo hasta un poco después de la meta, o en contrarreloj la mejor vuelta
    let a = Math.max(gb.tIni, -3.3), b = gb.tFin, meta = null;
    const mias = gb.marcas;
    if (s.mode === 'contrarreloj') {
      const vs = mias.filter((m) => m.tipo === 'vuelta' && m.t - m.ms / 1000 >= gb.tIni);
      const v = vs.filter((m) => m.valida).sort((x, y) => x.ms - y.ms)[0] || vs[vs.length - 1];
      if (v) { a = v.t - v.ms / 1000 - 2.5; b = v.t + 4; meta = v.t; }
    } else {
      const m = mias.find((x) => x.tipo === 'meta');
      if (m) { b = m.t + 5; meta = m.t; }
    }
    this.a = Math.max(a, gb.tIni); this.b = Math.min(b, gb.tFin);
    this.meta = meta !== null && meta > this.a && meta < this.b ? meta : null;
    this.t = this.a; this.vel = 1; this.pausa = false; this.fin = false; this.lento = 1; this.dtr = 0;
    this.modo = 'auto'; this.plano = null; this.snap = true; this.anim = 0; this.cortes = 0;
    this.poses = E.map(() => ({}));
    // lo que tapa la vista de las vallas de la pista: solo los paneles de las curvas (las vallas son bajas)
    const flechas = s.flechas && s.flechas.visible;
    this.altos = flechas ? s.flechas.segs : NADA;
    if (s._spotsFlechas !== flechas) { s._spotsRep = null; s._spotsFlechas = flechas; }
    this.spots = s._spotsRep || (s._spotsRep = new Map());          // las cámaras de pista ya buscadas, para la próxima
    this.proxies = s._proxiesRep || (s._proxiesRep = E.map(() => ({ vel: new THREE.Vector3() })));
    this.humo = E.map(() => [0, 0, 0, 0]);
    this.audio = []; this.oido = {}; this.aim = new THREE.Vector3(); this.pos = new THREE.Vector3();
    this.focusPos = new THREE.Vector3();
    this.fov = 50; this.luces = null;
    // marcas de la línea de tiempo: las vueltas del jugador y la meta
    const D = this.b - this.a;
    this.marcasT = mias.filter((m) => m.t > this.a && m.t < this.b).map((m) => ({ u: (m.t - this.a) / D, tipo: m.tipo }));
    this.info = { t: 0, dur: D, pausa: false, fin: false, vel: 1, plano: '', modo: NOMBRE.auto, varios: E.length > 1, marcas: this.marcasT, foco: {} };
    for (const gh of s.ghosts) gh.model.group.visible = false;
    g.audio.pausa(false);
    this._poses();
    if (s.danos) { s.danos.empiezaRepeticion(); s.danos.repite(this.t, 0, this.poses); }   // los daños, como iban (game/danos.js)
    if (s.rompibles) { s.rompibles.empiezaRepeticion(); s.rompibles.repite(this.t, 0); }   // y lo que se rompió (game/rompibles.js)
  }

  // ---- mandos
  accion(a, valor) {
    if (a === 'pausa') {
      if (this.fin) { this.t = this.a; this.fin = false; this.pausa = false; this._corta(); } else this.pausa = !this.pausa;
      this.g.audio.pausa(this.pausa);
    } else if (a === 'velocidad') {
      const i = VELOCIDADES.indexOf(this.vel);
      this.vel = VELOCIDADES[(i + 1) % VELOCIDADES.length];
    } else if (a === 'camara') {
      const i = PLANOS.findIndex((p) => p.id === this.modo);
      this.modo = PLANOS[(i + (valor === -1 ? PLANOS.length - 1 : 1)) % PLANOS.length].id;
      this._corta();
    } else if (a === 'foco') {
      const n = this.E.length;
      for (let k = 1; k < n; k++) {
        const j = (this.foco + (valor === -1 ? n - k : k)) % n;
        if (this.poses[j].vis) { this.foco = j; break; }
      }
      this._corta();
    } else if (a === 'salta') {
      this.t = clamp(this.t + (valor || 0), this.a, this.b);
      this.fin = false; this._corta();
    } else if (a === 'ir') {
      this.t = this.a + clamp(+valor || 0, 0, 1) * (this.b - this.a);
      this.fin = false; this._corta();
    } else if (a === 'reinicia') {
      this.t = this.a; this.fin = false; this.pausa = false; this.g.audio.pausa(false); this._corta();
    }
  }
  _corta() { this.plano = null; this.snap = true; }

  // ---- cada fotograma
  frame(dt) {
    const { g } = this;
    // cámara lenta en la llegada (solo con el realizador y siguiendo al jugador)
    let lento = 1;
    if (this.meta !== null && this.modo === 'auto' && this.foco === this.yo) {
      const d = this.t - this.meta;
      lento = d < -0.55 || d > 0.95 ? 1 : d < -0.3 ? 1 - 0.72 * (d + 0.55) / 0.25 : d > 0.7 ? 0.28 + 0.72 * (d - 0.7) / 0.25 : 0.28;
    }
    this.lento = lento;
    const dtr = this.dtr = this.pausa ? 0 : dt * this.vel * lento;
    this.t += dtr;
    if (this.t >= this.b) { this.t = this.b; if (!this.fin) { this.fin = true; this.pausa = true; g.audio.pausa(true); } }
    this.anim += dtr;
    if (this.meta !== null && this.t < this.meta - 2.5) this.metaHecha = false;      // (otra vez, al volver atrás)
    this._poses(dtr);
    this._semaforo();
    const p = this.poses[this.foco];
    if (this.s.flechas) this.s.flechas.update(this.anim, p.s);
    this._camara(dtr, p);
    this._lod();
    if (this.s.danos) this.s.danos.repite(this.t, dtr, this.poses);
    if (this.s.rompibles) this.s.rompibles.repite(this.t, dtr);
    this._efectos(dtr);
    if (!this.pausa) this._sonido(dtr);
    this.focusPos.set(p.x, p.y, p.z);
    this._info(p);
  }

  _poses(dt = 0) {
    const E = this.E;
    for (let i = 0; i < E.length; i++) {
      const p = this.grab.lee(i, this.t, this.poses[i], this.L), m = E[i].model;
      m.group.visible = p.vis;
      if (p.vis) m.syncSample(p, dt);
    }
  }

  // el semáforo de la salida, como iba en ese momento
  _semaforo() {
    const t = this.t, c = t < -3 ? -2 : t < 0 ? Math.ceil(-t) : t < 1.4 ? 0 : -1;
    if (c === this.luces) return;
    this.luces = c;
    const v = this.s.view;
    if (c >= 0 || c === -2) v.setLights(c > 0 ? (4 - c) * 2 - 1 : 0, c === 0); else v.setLights(0);
  }

  // detalle de cada coche según lo grande que se ve (con el teleobjetivo, uno lejano se ve de cerca)
  _lod() {
    const cam = this.cam, k = Math.tan(this.cam.fov * Math.PI / 360) / Math.tan(33 * Math.PI / 180);
    for (const e of this.E) if (e.model.group.visible) e.model.setLod(e.model.group.position.distanceTo(cam.position) * k > (e.model.lod === 1 ? 40.5 : 45) ? 1 : 0);
  }

  // humo de las ruedas donde derraparon y llamas del nitro
  _efectos(dt) {
    const fx = this.g.fx;
    if (!fx.enabled || dt <= 0) return;
    const cam = this.cam.position;
    for (let i = 0; i < this.E.length; i++) {
      const p = this.poses[i], m = this.E[i].model;
      if (!p.vis || m.group.position.distanceToSquared(cam) > 150 * 150) continue;
      const sp = Math.hypot(p.vx, p.vz), acc = this.humo[i], g = m.group;
      const polvo = p.suelo === 2 && p.ruedas > 0 && sp > 4, rate = polvo ? clamp(sp / 14, 0.3, 1.6) * 22 : p.skid > 0.45 && sp > 3 ? (p.skid - 0.4) * 60 : 0;
      for (let w = 0; w < 4 && rate > 0; w++) {
        if (w < 2 && !polvo && p.skid < 0.7) continue;            // humo, sobre todo de las traseras
        acc[w] += rate * dt;
        if (acc[w] < 1) continue;
        _w.copy(m.wheels[w].pivot.position).applyQuaternion(g.quaternion).add(g.position);
        const gy = this.ground.height(_w.x, _w.z);
        while (acc[w] >= 1) {
          acc[w] -= 1;
          const j = () => Math.random() - 0.5;
          if (polvo) fx.smoke.spawn(_w.x + j() * 0.3, gy + 0.15, _w.z + j() * 0.3, p.vx * 0.25 + j() * 1.2, 0.6 + Math.random() * 0.9, p.vz * 0.25 + j() * 1.2, 1.1 + Math.random() * 0.8, 0.7, 3.2, 0.34, 1, -0.2, 1.2);
          else fx.smoke.spawn(_w.x + j() * 0.2, gy + 0.12, _w.z + j() * 0.2, p.vx * 0.18 + j() * 0.9, 0.5 + Math.random() * 0.8, p.vz * 0.18 + j() * 0.9, 0.9 + Math.random() * 0.9, 0.55, 2.8, 0.2 + p.skid * 0.22, 0, -0.35, 1.4);
        }
      }
      if (p.nitro > 0.04) {
        const px = this.proxies[i]; px.vel.set(p.vx, 0, p.vz);
        fx.nitro(m, px, dt, p.nitro, i === this.foco);
      }
    }
  }

  _sonido(dt) {
    const A = this.audio, E = this.E, cam = this.cam, k = this.lento < 1 ? 0.62 + 0.38 * this.lento : 1;
    let n = 0;
    for (let i = 0; i < E.length; i++) {
      const p = this.poses[i], e = E[i];
      if (!p.vis) continue;
      const a = A[n] || (A[n] = {}); n++;
      const sp = e.veh.spec, idle = sp.engine.idle || 900;
      a.id = 'c' + e.id; a.coche = e.coche; a.yo = i === this.foco;
      a.x = p.x; a.y = p.y + 0.5; a.z = p.z; a.vx = p.vx; a.vz = p.vz;
      a.rpm = Math.max(idle, p.rpm * k); a.redline = sp.engine.redline; a.gas = p.gas; a.freno = p.brake ? 1 : 0;
      a.marcha = p.marcha < 0 ? 'R' : p.marcha; a.kmh = p.kmh; a.derrape = p.skid; a.suelo = p.suelo; a.ruedas = p.ruedas; a.nitro = p.nitro; a.cruce = p.cruce;
    }
    A.length = n;
    const o = this.oido;
    cam.getWorldDirection(_v); const l = Math.hypot(_v.x, _v.z) || 1;
    const corte = this.cortado || o.x === undefined || dt <= 0;
    o.vx = corte ? 0 : clamp((cam.position.x - o.x) / dt, -70, 70); o.vz = corte ? 0 : clamp((cam.position.z - o.z) / dt, -70, 70);
    o.x = cam.position.x; o.y = cam.position.y; o.z = cam.position.z; o.fx = _v.x / l; o.fz = _v.z / l;
    this.cortado = false;
    this.g.audio.frame(Math.max(dt, 1e-3), o, A);
  }

  _info(p) {
    const I = this.info, e = this.E[this.foco], f = I.foco;
    I.t = this.t - this.a; I.pausa = this.pausa; I.fin = this.fin; I.vel = this.vel; I.lento = this.lento < 0.99;
    I.plano = this.plano ? NOMBRE[this.plano.tipo] : ''; I.modo = NOMBRE[this.modo];
    f.nombre = e.name; f.coche = e.coche; f.color = e.color; f.yo = this.foco === this.yo;
    f.puesto = this.s.mode === 'contrarreloj' ? 0 : p.puesto; f.de = this.E.filter((x) => !x.gone).length;
    f.vuelta = clamp(p.vuelta || 1, 1, this.s.race.laps); f.vueltas = this.s.race.laps; f.kmh = Math.round(p.kmh);
    // en contrarreloj, el crono de la vuelta que se repite
    f.crono = this.meta !== null && this.s.mode === 'contrarreloj' ? clamp((this.t - (this.meta - this.lapMs())) * 1000, 0, this.lapMs() * 1000) : null;
  }
  lapMs() { const v = this.grab.marcas.find((m) => m.tipo === 'vuelta' && m.t === this.meta); return v ? v.ms / 1000 : 0; }

  // ---------------------------------------------------------------------------------------------- el realizador
  _camara(dt, p) {
    const pl = this.plano;
    if (!pl || this._acabado(pl, p)) { this._siguiente(p); this.cortado = true; this.cortes++; }
    this.plano.t += dt;
    this._prepara(p);
    const cam = this.cam, sn = this.snap;
    this['_' + this.plano.tipo](dt, p, this.plano, sn);
    if (Math.abs(cam.fov - this.fov) > 0.02) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    this.snap = false;
  }

  // ¿se acaba el plano? (el coche ha pasado de largo, ya no se ve o ya ha durado lo suyo)
  _acabado(pl, p) {
    if (this.pausa && pl.t > 0) return false;
    if (pl.tapado > 0.4) return true;
    if (this.modo === 'auto') {
      // la salida y la llegada mandan
      if (pl.fase === 'parrilla' && this.t > -0.25) return true;
      if (this.meta !== null && this.foco === this.yo && !this.metaHecha && this.t > this.meta - 2.4 && this.t < this.meta + 1) return true;
      if (pl.meta && this.t > this.meta + 3) return true;
      if (pl.tipo !== 'pista' && pl.t > pl.dur) return true;
    } else if (pl.tipo !== this.modo && pl.t > pl.dur) return true;     // el plano de recambio, mientras el elegido no cabe
    if (pl.tipo === 'pista') {
      const d = this.T.ahead(p.s, pl.spot.s);        // lo que le falta al coche para llegar a la cámara
      if (!pl.meta && (d < -pl.spot.b || d > pl.spot.a + 25)) return true;      // la de meta lo sigue mientras se aleja
      if (this.modo === 'auto' && pl.t > 11 && !pl.meta) return true;
    }
    return false;
  }

  _siguiente(p) {
    const ant = this.plano ? this.plano.tipo : null;
    const nuevo = (tipo, o = {}) => ({ tipo, t: 0, dur: 3.6 + Math.random() * 2.2, tapado: 0, mira: 0, ...o });
    if (this.modo !== 'auto') {
      if (this.modo === 'pista') { const sp = this._buscaPista(p.s); if (sp) { this.plano = nuevo('pista', { spot: sp }); this.snap = true; return; } }
      else if (this._puede(this.modo, p)) { this.plano = nuevo(this.modo); this.snap = true; return; }
      this.plano = nuevo('persecucion', { dur: 1.5 }); this.snap = true; return;
    }
    // la salida: el helicóptero sobre la parrilla mientras se encienden las luces
    if (this.t < -0.6) { this.plano = nuevo('helicoptero', { fase: 'parrilla', r: 17, alt: 8.5, giro: 0.05 }); this.snap = true; return; }
    // la llegada: una cámara de pista junto a la línea, a cámara lenta
    if (this.meta !== null && this.foco === this.yo && this.t > this.meta - 2.4 && this.t < this.meta + 1.2) {
      if (!this.metaHecha) {
        this.metaHecha = true;
        const sm = this.grab.lee(this.yo, this.meta, _A, this.L).s;
        let sp = null;
        for (const [d, k] of [[14, 'meta'], [24, 'meta2'], [6, 'meta3'], [34, 'meta4']]) if ((sp = this._spotEn(sm + d, k))) break;
        if (sp) { this.plano = nuevo('pista', { spot: sp, meta: true }); this.snap = true; return; }
      }
      // sin sitio junto a la línea (o si se tapa), la persecución: se ve el arco de meta por delante
      this.plano = nuevo('persecucion', { meta: true, dur: 99 }); this.snap = true; return;
    }
    // lo demás, al azar con pesos: sobre todo cámaras de pista, sin repetir el mismo plano seguido
    const sp = Math.hypot(p.vx, p.vz);
    const w = { pista: 5.5, persecucion: 1.3, helicoptero: 1.0, lateral: sp > 8 ? 1.4 : 0.2, rueda: sp > 12 ? 1.1 : 0, morro: 0.9 };
    if (ant && ant !== 'pista') w[ant] = 0; else if (ant === 'pista') w.pista = 2.6;
    if (this.cortes < 3) w.helicoptero = 0;
    for (let intento = 0; intento < 6; intento++) {
      let tot = 0; for (const k in w) tot += w[k];
      if (tot <= 0) break;
      let r = Math.random() * tot, tipo = 'persecucion';
      for (const k in w) { r -= w[k]; if (r <= 0) { tipo = k; break; } }
      w[tipo] = 0;
      if (tipo === 'pista') { const s2 = this._buscaPista(p.s); if (s2) { this.plano = nuevo('pista', { spot: s2 }); this.snap = true; return; } continue; }
      if (this._puede(tipo, p)) { this.plano = nuevo(tipo); this.snap = true; return; }
    }
    this.plano = nuevo('persecucion'); this.snap = true;
  }

  // las cámaras que van con el coche: ¿caben sin meterse en una pared?
  _puede(tipo, p) {
    if (tipo === 'helicoptero') return !!this._heliSitio(p, {});
    if (tipo === 'rueda') {
      // con otro coche pegado al lado (la parrilla, un adelantamiento) la cámara quedaría encajada entre los dos
      for (let i = 0; i < this.E.length; i++) { const o = this.poses[i]; if (i !== this.foco && o.vis && (o.x - p.x) ** 2 + (o.z - p.z) ** 2 < 4.5 * 4.5) return false; }
      return true;
    }
    const f = this._fwd(p);
    if (tipo === 'morro') return this._libre(p.x, p.y, p.z, p.x + f.x * 4.5, p.z + f.z * 4.5, 0.4, 1.2);
    if (tipo === 'lateral') {
      const l = this._ladoFuera(p); const lx = -f.z * l, lz = f.x * l;
      return this._libre(p.x, p.y, p.z, p.x + lx * 3, p.z + lz * 3, 0.5, 1.4);
    }
    return true;
  }

  _prepara(p) {
    // las cámaras de pista que vienen se buscan poco a poco, una por fotograma
    const j0 = Math.ceil((p.s + 10) / PASO_CAM);
    for (let j = j0; j < j0 + 5; j++) if (!this.spots.has(this._j(j))) { this._spot(this._j(j)); break; }
  }

  _fwd(p) { _B.x = Math.cos(p.yaw); _B.z = Math.sin(p.yaw); return _B; }
  // por fuera de la curva que viene (+1 izquierda)
  _ladoFuera(p) {
    let k = 0; for (let d = 0; d <= 40; d += 8) k += this._k(p.s + d);
    return k > 0.004 ? -1 : k < -0.004 ? 1 : (this.cortes & 1 ? 1 : -1);
  }
  _k(s) { this.T.at(this._s(s), _A); return this.T.k[_A.i]; }
  _s(s) { const L = this.T.length; return this.T.closed ? ((s % L) + L) % L : clamp(s, 0, L); }
  _j(j) { if (!this.T.closed) return j; const n = Math.max(1, Math.floor(this.T.length / PASO_CAM)); return ((j % n) + n) % n; }

  // ¿se puede ir en línea recta de a hasta b sin chocar? (alturas sobre el suelo de a)
  _libre(ax, ay, az, bx, bz, h0, h1, vallas = true) {
    const st = this.st, ex = st.extra;
    if (!vallas) st.extra = NADA;
    const f = st.sweep(ax, az, bx, bz, ay + h0, ay + h1, false);
    st.extra = ex;
    return f >= 1;
  }
  _barre(ax, ay, az, bx, bz, h0, h1) {
    const st = this.st, ex = st.extra; st.extra = this.altos;
    const f = st.sweep(ax, az, bx, bz, ay + h0, ay + h1, false);
    st.extra = ex; return f;
  }
  // ¿se ve el punto b desde a? En tramos, cada uno con sus alturas (las vallas de la pista no tapan; sus paneles, sí)
  _vista(ax, ay, az, bx, by, bz) {
    const st = this.st, ex = st.extra; st.extra = this.altos;
    let ok = true;
    const n = Math.abs(by - ay) > 6 ? 6 : 3;
    for (let i = 0; i < n && ok; i++) {
      const u0 = i / n, u1 = (i + 1) / n, y0 = ay + (by - ay) * u0, y1 = ay + (by - ay) * u1;
      if (st.sweep(ax + (bx - ax) * u0, az + (bz - az) * u0, ax + (bx - ax) * u1, az + (bz - az) * u1, Math.min(y0, y1), Math.max(y0, y1), false) < 1) ok = false;
    }
    st.extra = ex;
    return ok && !this._copas(ax, ay, az, bx, by, bz);
  }
  // ¿pasa la línea por la copa de un árbol? (en las colisiones solo está el tronco: la copa se estima con su altura)
  _copas(ax, ay, az, bx, by, bz) {
    const st = this.st, dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz;
    if (l2 < 1) return false;
    const q = st.query((ax + bx) / 2, (az + bz) / 2, Math.max(Math.abs(dx), Math.abs(dz)) / 2 + 5), C = st.cir, N = st.CIRN;
    for (const i of q.cir) {
      const o = i * N;
      if (C[o + 3] !== 0) continue;                                     // CIR.TREE
      const y0 = C[o + 4], tronco = C[o + 5] - y0, alto = tronco / 0.45, r = Math.min(4, Math.max(1.4, alto * 0.28));
      const cx = C[o], cz = C[o + 1];
      const t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cz - az) * dz) / l2));
      const px = ax + dx * t - cx, pz = az + dz * t - cz, y = ay + (by - ay) * t;
      if (px * px + pz * pz < r * r * 0.7 && y > y0 + tronco * 1.05 && y < y0 + alto) return true;
    }
    return false;
  }

  // ---- cámaras de pista
  _buscaPista(s) {
    const j0 = Math.ceil((s + 8) / PASO_CAM), ult = this.plano && this.plano.spot;
    for (let j = j0; j < j0 + 5; j++) {
      const sp = this._spot(this._j(j));
      if (!sp || sp === ult) continue;
      const d = this.T.ahead(s, sp.s);
      if (d > 0 && d <= Math.min(sp.a - 6, 75)) return sp;
    }
    return null;
  }
  _spot(j) {
    if (this.spots.has(j)) return this.spots.get(j);
    let r = null;
    try { r = this._haz(j * PASO_CAM, j); } catch (e) { r = null; }
    this.spots.set(j, r);
    return r;
  }
  _spotEn(s, clave) {
    if (this.spots.has(clave)) return this.spots.get(clave);
    let r = null;
    try { r = this._haz(this._s(s), 999, true); } catch (e) { r = null; }
    this.spots.set(clave, r);
    return r;
  }
  // busca dónde poner una cámara en el punto s de la pista: por fuera de la curva que viene, apartada de la calzada, sin
  // meterse en una fachada ni junto a un árbol, fuera de cualquier otro tramo del circuito, y desde la que se vea bien
  // el coche que llega (a metros) y el que se va (b metros)
  _haz(s, j, cerca = false) {
    const T = this.T, st = this.st, W = this.world;
    if (!T.closed && (s < 0 || s > T.length)) return null;
    let k = 0; for (let d = -20; d <= 50; d += 5) k += this._k(s + d);
    const fuera = Math.abs(k) > 0.01 ? (k > 0 ? -1 : 1) : (j & 1 ? 1 : -1);
    for (const lado of [fuera, -fuera]) {
      for (let intento = 0; intento < 2; intento++) {
        T.at(s, _A);
        const cx = _A.x, cz = _A.z, lx = _A.tz * lado, lz = -_A.tx * lado, half = lado > 0 ? _A.wl : _A.wr;
        const yC = W.heightAt(cx, cz);
        const r1 = azar(j, intento * 2 + (lado > 0 ? 0 : 7)), r2 = azar(j, intento * 2 + 1 + (lado > 0 ? 0 : 7));
        let d = half + (cerca ? 1.6 : 2.2) + r1 * (cerca ? 2.5 : 5.5);
        let h = cerca ? 1.3 : 1.3 + r2 * 2.4;                 // por encima de los arbustos, que no están en las colisiones
        const f = this._barre(cx, yC, cz, cx + lx * d, cz + lz * d, 0.3, h + 0.6);
        if (f < 1) d = d * f - 0.8;
        if (d < half + 1.0) continue;
        const px = cx + lx * d, pz = cz + lz * d, y = W.heightAt(px, pz);
        // al pie de un terraplén o bajo un puente, la calzada queda por encima de la cámara: no se ve nada
        if (y < this.ground.height(cx, cz) - 1) continue;
        _pt.x = px; _pt.z = pz;
        if (st.pushOut(_pt, 1.9, y + 0.2, y + h + 1, true)) { _pt.x = px; _pt.z = pz; continue; }
        if (h > 1.8) { _pt.x = px; _pt.z = pz; if (st.pushOut(_pt, 3.8, y + 0.2, y + h + 2, true)) h = 1.3; }   // bajo las copas de los árboles
        // fuera de cualquier otro tramo del circuito (en una horquilla, la otra calzada pasa al lado)
        const Lc = T.locate(px, pz, -1), wc = Math.max(T.wl[Lc.i], T.wr[Lc.i]);
        if (Lc.d2 < (wc + 1.4) ** 2) continue;
        const cy = y + h;
        // el tramo que se ve, hacia atrás y hacia delante; un tronco o una farola pueden tapar un punto suelto
        const tramo = (signo, hasta) => { let r = 0, fallos = 0; for (let e = 6; e <= hasta; e += 6) { if (this._ve(px, cy, pz, s + signo * e)) { r = e; fallos = 0; } else if (++fallos > 1) break; } return r; };
        if (!this._ve(px, cy, pz, s)) continue;
        const a = tramo(-1, 132), b = tramo(1, 72);
        if (a < 24 || a + b < 40) continue;
        return { x: px, y: cy, z: pz, s, a, b, h };
      }
    }
    return null;
  }
  _ve(cx, cy, cz, s) {
    const T = this.T;
    if (!T.closed && (s < 0 || s > T.length)) return false;
    T.at(this._s(s), _B);
    return this._vista(cx, cy, cz, _B.x, this.world.heightAt(_B.x, _B.z) + 1.0, _B.z);
  }

  // ---- cada tipo de plano: deja la cámara colocada
  _mira(x, y, z, k, dt, sn) {
    if (sn) this.aim.set(x, y, z);
    else { const a = 1 - Math.exp(-k * dt); this.aim.x += (x - this.aim.x) * a; this.aim.y += (y - this.aim.y) * a; this.aim.z += (z - this.aim.z) * a; }
  }
  _pon(x, y, z, k, dt, sn) {
    if (sn || k <= 0) this.pos.set(x, y, z);
    else { const a = 1 - Math.exp(-k * dt); this.pos.x += (x - this.pos.x) * a; this.pos.y += (y - this.pos.y) * a; this.pos.z += (z - this.pos.z) * a; }
    this.cam.position.copy(this.pos);
  }
  _fov(f, k, dt, sn) { this.fov = sn ? f : damp(this.fov, f, k, dt); }
  _arriba() { this.cam.up.set(0, 1, 0); this._near(0.25); }
  _near(n) { if (this.cam.near !== n) { this.cam.near = n; this.cam.updateProjectionMatrix(); } }
  // si deja de verse el coche un rato, el plano se acaba
  _tapa(pl, p, dt) {
    pl.mira -= dt;
    if (pl.mira > 0) return;
    pl.mira = 0.2;
    const c = this.cam.position;
    pl.tapado = this._vista(c.x, c.y, c.z, p.x, p.y + 0.9, p.z) ? 0 : pl.tapado + 0.2;
  }

  _pista(dt, p, pl, sn) {
    const sp = pl.spot, c = this.cam;
    this._arriba();
    this._pon(sp.x, sp.y, sp.z, 0, dt, true);
    // el operador sigue al coche con un poco de retraso y un pulso que no es de trípode
    const t = this.anim;
    this._mira(p.x + p.vx * 0.12, p.y + 0.75 + Math.sin(t * 1.3) * 0.03, p.z + p.vz * 0.12, 7, dt, sn);
    _v.copy(this.aim); _v.x += Math.sin(t * 0.9) * 0.04;
    c.lookAt(_v);
    // teleobjetivo: el coche ocupa más o menos lo mismo en la imagen esté lejos o cerca
    const d = Math.max(3, Math.hypot(sp.x - p.x, sp.y - p.y - 0.75, sp.z - p.z));
    this._fov(clamp(2 * Math.atan((pl.meta ? 5.2 : 3.9) / d) * 180 / Math.PI, 7, 52), 3.5, dt, sn);
    this._tapa(pl, p, dt);
  }

  _persecucion(dt, p, pl, sn) {
    this._arriba();
    const v = Math.hypot(p.vx, p.vz), dir = v > 4 ? Math.atan2(p.vz, p.vx) : p.yaw;
    pl.h = sn || pl.h === undefined ? dir : dampAng(pl.h, dir, 3, dt);
    const ch = Math.cos(pl.h), sh = Math.sin(pl.h), dist = 7.4;
    let tx = p.x - ch * dist, tz = p.z - sh * dist;
    const f = this._barre(p.x, p.y, p.z, tx, tz, 0.6, 2.8);
    if (f < 1) { const k = Math.max(0.3, f - 0.1); tx = p.x + (tx - p.x) * k; tz = p.z + (tz - p.z) * k; }
    this._pon(tx, Math.max(p.y + 2.25, this.world.heightAt(tx, tz) + 0.6), tz, 12, dt, sn);
    this._mira(p.x + ch * 3.5, p.y + 0.9, p.z + sh * 3.5, 14, dt, sn);
    this.cam.lookAt(this.aim);
    this._fov(58 + clamp(v / 75, 0, 1) * 6, 4, dt, sn);
  }

  // un sitio para el helicóptero desde el que se vea el coche: prueba alrededor y a varias alturas
  _heliSitio(p, pl) {
    const r = pl.r || 24, alt0 = pl.alt || 16, base = p.yaw + Math.PI + (Math.random() < 0.5 ? 1 : -1) * (0.7 + Math.random() * 0.9);
    for (const alt of [alt0, alt0 + 9, alt0 + 18]) {
      for (let k = 0; k < 10; k++) {
        const th = base + (k & 1 ? 1 : -1) * Math.ceil(k / 2) * 0.62;
        const x = p.x + Math.cos(th) * r, z = p.z + Math.sin(th) * r, y = Math.max(p.y + alt, this.world.heightAt(x, z) + 4);
        // y que siga viéndose un poco más allá, por donde va a ir
        const x2 = p.x + p.vx * 1.5, z2 = p.z + p.vz * 1.5;
        if (this._vista(x, y, z, p.x, p.y + 0.9, p.z) && this._vista(x, y, z, x2, p.y + 0.9, z2)) return { th, alt: y - p.y };
      }
    }
    return null;
  }

  _helicoptero(dt, p, pl, sn) {
    this._arriba();
    if (pl.th === undefined) {
      pl.r = pl.r || 24; pl.alt = pl.alt || 16;
      const si = this._heliSitio(p, pl);
      pl.th = si ? si.th : p.yaw + Math.PI; pl.alt = si ? si.alt : pl.alt + 20;
      pl.giro = (pl.giro ?? 0.1) * (Math.random() < 0.5 ? 1 : -1);
      pl.ax = p.x; pl.az = p.z; pl.ay = p.y;
    }
    // el helicóptero va detrás del coche con su inercia y dando la vuelta despacio
    const k = sn ? 1 : 1 - Math.exp(-1.6 * dt);
    pl.ax += (p.x - pl.ax) * k; pl.az += (p.z - pl.az) * k; pl.ay += (p.y - pl.ay) * k;
    pl.th += pl.giro * dt;
    this._pon(pl.ax + Math.cos(pl.th) * pl.r, pl.ay + pl.alt, pl.az + Math.sin(pl.th) * pl.r, 0, dt, true);
    this._mira(p.x, p.y + 0.6, p.z, 6, dt, sn);
    this.cam.lookAt(this.aim);
    const d = Math.hypot(pl.r, pl.alt);
    this._fov(clamp(2 * Math.atan((pl.fase === 'parrilla' ? 9 : 6.5) / d) * 180 / Math.PI, 14, 48), 3, dt, sn);
    this._tapa(pl, p, dt);
    if (pl.tapado > 0.1 && !pl.subido) { pl.alt += 10; pl.tapado = 0; pl.subido = true; }       // sube una vez; si sigue tapado, se corta
  }

  _lateral(dt, p, pl, sn) {
    this._arriba();
    if (pl.lado === undefined) { pl.lado = this._ladoFuera(p); pl.off = 4.6; pl.fw = 0.6 + Math.random() * 2.4; }
    const v = Math.hypot(p.vx, p.vz), dir = v > 4 ? Math.atan2(p.vz, p.vx) : p.yaw;
    pl.h = sn || pl.h === undefined ? dir : dampAng(pl.h, dir, 4, dt);
    const ch = Math.cos(pl.h), sh = Math.sin(pl.h), lx = sh * pl.lado, lz = -ch * pl.lado;
    // se aparta lo que dejan las paredes y las vallas
    let off = 4.6;
    const f = this.st.sweep(p.x, p.z, p.x + lx * off, p.z + lz * off, p.y + 0.4, p.y + 1.6, false);
    if (f < 1) off = off * f - 0.5;
    if (off < 1.8) { pl.tapado = 1; off = 1.8; }
    pl.off = sn ? off : damp(pl.off, off, off < pl.off ? 14 : 2, dt);
    this._pon(p.x + ch * pl.fw + lx * pl.off, p.y + 0.95, p.z + sh * pl.fw + lz * pl.off, 0, dt, true);
    this._mira(p.x + ch * 0.4, p.y + 0.6, p.z + sh * 0.4, 16, dt, sn);
    this.cam.lookAt(this.aim);
    this._fov(48, 4, dt, sn);
  }

  // pegada a la carrocería, detrás de una rueda trasera y a ras de suelo, mirando hacia delante
  _rueda(dt, p, pl, sn) {
    const m = this.E[this.foco].model, g = m.group, s = m.spec;
    if (pl.w === undefined) pl.w = this._ladoFuera(p) > 0 ? 2 : 3;
    const w = m.wheels[pl.w].pivot.position, lado = Math.sign(w.z) || 1;
    _w.set(w.x - 0.95, 0.44, w.z + lado * (s.wheelW * 0.5 + 0.52)).applyQuaternion(g.quaternion).add(g.position);
    this._pon(_w.x, _w.y, _w.z, 0, dt, true);
    _v.set(w.x + 40, 0.25, w.z + lado * 0.1).applyQuaternion(g.quaternion).add(g.position);
    this.aim.copy(_v);
    this.cam.up.set(0, 1, 0).applyQuaternion(g.quaternion);
    this._near(0.08);
    this.cam.lookAt(this.aim);
    this._fov(66, 4, dt, sn);
    if (!this._libre(p.x, p.y, p.z, _w.x, _w.z, 0.2, 0.6)) pl.tapado = 1;
  }

  // delante del morro, mirando atrás: el coche viene hacia la cámara y detrás se ven los que le siguen
  _morro(dt, p, pl, sn) {
    const m = this.E[this.foco].model, g = m.group, s = m.spec;
    _w.set(s.hl + 2.3, 0.78, 0).applyQuaternion(g.quaternion).add(g.position);
    this._pon(_w.x, _w.y, _w.z, 0, dt, true);
    _v.set(-2.4, 0.6, 0).applyQuaternion(g.quaternion).add(g.position);
    this.aim.copy(_v);
    _q.copy(g.quaternion);
    this.cam.up.set(0, 1, 0).applyQuaternion(_q);
    this._near(0.1);
    this.cam.lookAt(this.aim);
    this._fov(54, 4, dt, sn);
    if (!this._libre(p.x, p.y, p.z, _w.x, _w.z, 0.4, 1.2)) pl.tapado = 1;
  }

  // al salir: el semáforo, la cámara y los fantasmas como estaban (los coches los vuelve a poner la sesión)
  dispose() {
    if (!this.ok) return;
    if (this.s.danos) this.s.danos.acabaRepeticion();
    if (this.s.rompibles) this.s.rompibles.acabaRepeticion();
    this.cam.up.set(0, 1, 0); this._near(0.25);
    this.s.view.setLights(0);
    this.g.audio.pausa(false);
  }
}
