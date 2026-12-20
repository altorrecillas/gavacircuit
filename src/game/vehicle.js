// Física de un coche: un sólido rígido en 3D sobre cuatro ruedas con suspensión por rayo.
//   - cada rueda lanza un rayo hacia abajo desde su anclaje; muelle + amortiguador + tope dan la carga
//   - el neumático empuja según cuánto desliza (curva tipo Pacejka en lateral, elipse de adherencia con la tracción)
//   - motor con curva de par, embrague al salir, cambio automático con corte, tracción delantera / trasera / total
//   - aerodinámica (resistencia y carga), barras estabilizadoras
//   - choques con lo fijo del mapa en planta (world/collision.js, del motor del mapa) con impulso y rozamiento
// Paso fijo (STEP); todo determinista: los mismos mandos dan la misma vuelta.
//
// Marco del coche: +X delante, +Y arriba, +Z derecha (como los modelos .glb). En el mapa, un rumbo h mira a
// (cos h, sin h) en (x, z): es un giro de −h alrededor de Y.
import * as THREE from 'three';
import { contacts, boxBox, CIR } from '../world/collision.js';
import { SURF } from '../world/ground.js';

export const STEP = 1 / 120;
// nitro: segundos que dura el depósito, segundos en recargarse solo, recarga extra por derrapar y por volar (1/s),
// par extra del motor, empujón (m/s²) y cuánto sube la velocidad punta
export const NITRO = { dura: 3.4, recarga: 20, derrape: 0.11, aire: 0.16, rebufo: 0.07, par: 0.35, empuje: 3.4, punta: 1.11 };
const G = 9.81, RHO = 1.2;
// Agarre «de juego»: a velocidad de calle (hasta ~60 km/h) los neumáticos agarran bastante más que unos de verdad, para
// que una esquina se pueda tomar con decisión; de ahí va bajando hasta el agarre real a unos 210 km/h, donde ya manda la
// carga aerodinámica. Vale para todos los coches (los rivales calculan con él su velocidad de paso: game/driver.js).
export const GRIP = { extra: 0.42, v0: 16, v1: 58 };
export function gripK(v) { const t = clamp((v - GRIP.v0) / (GRIP.v1 - GRIP.v0), 0, 1); return 1 + GRIP.extra * (1 - t * t * (3 - 2 * t)); }
// Derrape asistido (solo el coche del jugador: veh.assist = { brake }): con el freno de mano y el volante girado, o
// tocando el freno mientras se gira si assist.brake (conducción «Derrape»), la trasera pierde agarre, el coche se cruza
// hasta un ángulo que se gobierna con el volante (más volante, más cruzado; soltarlo lo endereza) y las ruedas
// delanteras contravolantean solas. Mientras dura, una ayuda cierra la trazada y sostiene la velocidad: derrapar sirve
// para pasar las curvas cerradas, no solo para lucirse. No hay control de estabilidad mientras se derrapa.
//   rear / front: agarre de cada eje · ang: ángulo sin volante y lo que añade el volante a fondo (rad) · kp, kd: lo
//   que tira el coche hacia ese ángulo · kick: empujón de guiñada al entrar (rad/s², durante kickT s) · cent: ayuda
//   centrípeta sin volante y con él a fondo (g) · keep: empuje que compensa lo que frena deslizar (m/s² con gas) ·
//   rMin: radio más cerrado que deja trazar la ayuda (m) · armT: lo que hay que sostener freno y volante para que entre (s)
export const DRIFT = { vMin: 9, vBrake: 13, rear: 0.64, front: 1.08, ang: [0.27, 0.27], kp: 11, kd: 4.2, kick: 4.2, kickT: 0.24, cent: [0.3, 1.5], keep: 0.5, rMin: 7, armT: 0.09 };
// Giro del coche del jugador (veh.assist): los circuitos son calles, con esquinas de noventa grados, y casi siempre se
// conduce con teclas o con el dedo, a todo o nada y con el gas pisado. Las ruedas agarran de lado bastante más que las de
// los rivales (a velocidad de calle, algo menos según se va más rápido), el gas apenas abre la trazada y el morro va
// enseguida hacia donde apunta el volante. Derrapando (DRIFT) no hay agarre de más: lo que cierra la curva es la ayuda del
// derrape. Se mide con tools/test/giro.mjs, toque.mjs y derrape.mjs (y lo que puntúa derrapar, con modos_logica.mjs).
//   lado: agarre lateral de más, por debajo de v0 y por encima de v1 (m/s) · gas: lo que se come el gas (o el freno) del
//   agarre lateral, respecto a lo normal · morro: lo deprisa que el coche coge el giro que piden las ruedas (1/s) ·
//   dir: lo deprisa que giran las ruedas delanteras, respecto a lo normal
export const GIRO = { lado: [0.55, 0.25], v0: 22, v1: 62, gas: 0.35, morro: 7, dir: 2 };
// El ajuste «Giro del coche» (veh.assist.giro, de 0,6 a 1,6; 1 = lo de arriba) escala, en el coche del jugador, el agarre
// lateral de más, lo que giran las ruedas a cada velocidad, el tope de las ruedas a poca velocidad (hasta 44°, para las
// horquillas) y lo deprisa que el morro coge el giro. Es como la puesta a punto de un coche: lo tiene todo el que quiera
// y los tiempos cuentan igual.
export const giroAjuste = (as) => clamp((as && as.giro) || 1, 0.6, 1.6);
export const giroK = (v) => { const t = clamp((v - GIRO.v0) / (GIRO.v1 - GIRO.v0), 0, 1); return 1 + lerp(GIRO.lado[0], GIRO.lado[1], t * t * (3 - 2 * t)); };
// Modo fácil (veh.facil): los árboles y los postes (farolas, semáforos) no paran el coche, pasa a través. Lo demás
// (edificios, muros, vallas, coches) sigue siendo sólido.
export const SIN_POSTES = 1 << CIR.TREE | 1 << CIR.POLE;
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const V = () => new THREE.Vector3();
const _f = V(), _r = V(), _u = V(), _d = V(), _n = V(), _hp = V(), _c = V(), _vc = V(), _fw = V(), _sw = V(), _F = V(), _T = V(), _a = V(), _b = V(), _arm = V(), _pn = V();
const _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;

export class Vehicle {
  constructor(spec, ground, statics) {
    this.spec = spec; this.ground = ground; this.statics = statics;
    this.pos = V(); this.quat = new THREE.Quaternion(); this.vel = V(); this.ang = V();
    const s = spec, m = s.mass;
    // inercias de una caja con las medidas del coche (algo más ágil en guiñada: masas centradas)
    const L = s.hl * 2, W = s.hw * 2, H = s.height || 1.35;
    this.I = V().set(m / 12 * (W * W + H * H) * 1.25, m / 12 * (L * L + W * W) * (s.yawInertia || 0.9), m / 12 * (L * L + H * H) * 1.15);
    const xf = s.wb / 2 - s.cgX, xr = -s.wb / 2 - s.cgX;                 // ejes respecto al centro de gravedad
    const loadF = m * G * (-xr) / s.wb / 2, loadR = m * G * xf / s.wb / 2;   // carga estática por rueda
    const mk = (x, z, front) => {
      const load = front ? loadF : loadR, ms = load / G;
      const f = front ? s.susp.freqF : s.susp.freqR;
      const k = ms * (2 * Math.PI * f) ** 2, c = 2 * s.susp.zeta * Math.sqrt(k * ms);
      const xs = load / k;                                               // lo que cede el muelle en parado
      return {
        front, x, z, r: s.wheelR, k, c, load0: load, bump: s.susp.bump, free: s.susp.bump + xs,
        top: V().set(x, s.wheelR - s.cgH + s.susp.bump, z),            // anclaje (marco del coche, desde el c. de g.)
        s: s.susp.bump, sPrev: s.susp.bump, comp: xs, load: load, contact: false, surf: 0,
        steer: 0, rot: 0, omega: 0, spin: 0, slip: 0, slipLong: 0, skid: 0, fx: 0, fy: 0,
        cx: 0, cy: 0, cz: 0,
      };
    };
    this.wheels = [mk(xf, -s.trackF / 2, true), mk(xf, s.trackF / 2, true), mk(xr, -s.trackR / 2, false), mk(xr, s.trackR / 2, false)];
    this.frontShare = s.drive === 'F' ? 1 : s.drive === 'R' ? 0 : (s.frontShare ?? 0.42);
    this.gear = 1; this.rpm = s.engine.idle; this.shift = 0; this.sinceShift = 1; this.reverse = false;
    this.throttle = 0; this.brake = 0; this.steer = 0; this.steerAngle = 0; this.handbrake = false;
    this.speed = 0; this.kmh = 0; this.slipAngle = 0; this.air = 0; this.onGround = 4; this.gLat = 0; this.gLong = 0;
    this.impacts = [];                 // { v, x, y, z, kind, slide, nx, nz } de este paso de juego (quien los lee, los vacía)
    // cada contacto de este coche, en cuanto pasa (game/danos.js): alGolpe(dv, x, y, z, nx, nz, kind, slide, otro) con dv =
    // el cambio de velocidad del golpe (m/s), (nx, nz) = hacia dónde empuja al coche, slide = lo que resbala a lo largo
    // (m/s) y otro = el Vehicle contra el que choca (si es un coche)
    this.alGolpe = null;
    // agarre de todas las ruedas (1 = seco; el clima lo baja con lluvia) y lo que hacen los daños con «Daños: Con efecto»
    // (game/danos.js): danoTiro = las ruedas delanteras desalineadas (rad, + derecha: el coche tira hacia ese lado),
    // danoPar = el par del motor que queda, danoAire = cuánto más frena el aire la carrocería rota
    this.gripMul = 1; this.danoTiro = 0; this.danoPar = 1; this.danoAire = 1;
    this.tilt = 0; this.flipped = 0;
    this.limiter = false; this.boost = 0;
    // nitro: un depósito (0..1) que se vacía en NITRO.dura segundos y se rellena solo, más deprisa derrapando o en el aire
    this.nitro = 1; this.nitroOn = false; this.nitroK = 0; this.nitroLock = false;
    this.draft = 0;                    // rebufo 0..1 (lo pone la sesión): menos resistencia del aire y más recarga de nitro
    // el coche del jugador: assist = { brake: bool } (lo pone la sesión; los rivales no llevan). drift = cuánto derrape
    // asistido hay ahora (0..1), driftDir = hacia qué lado gira (+1 derecha), driftAng = lo que va cruzado (rad, con signo)
    this.assist = null; this.drifting = false; this.drift = 0; this.driftDir = 0; this.driftKick = 0; this.driftOut = 0; this.driftT = 0; this.driftAng = 0; this.driftArm = 0;
    this.course = 0; this.courseRate = 0;
    this.vMax = ((s.ficha && s.ficha.punta) || 280) / 3.6;
    this.heading = 0;
  }

  // deja el coche parado sobre el suelo en (x, z) mirando al rumbo h
  place(x, z, h) {
    this.quat.setFromAxisAngle(_u.set(0, 1, 0), -h);
    // inclinado según el terreno bajo los dos ejes
    const s = this.spec, g = this.ground;
    const fx = Math.cos(h), fz = Math.sin(h);
    const hF = g.height(x + fx * s.wb / 2, z + fz * s.wb / 2), hR = g.height(x - fx * s.wb / 2, z - fz * s.wb / 2);
    const pitch = Math.atan2(hF - hR, s.wb);
    _q.setFromAxisAngle(_r.set(0, 0, 1), pitch);
    this.quat.multiply(_q);
    this.pos.set(x, (hF + hR) / 2 + s.cgH + 0.02, z);
    this.vel.set(0, 0, 0); this.ang.set(0, 0, 0);
    for (const w of this.wheels) { w.s = w.sPrev = w.bump; w.omega = 0; w.spin = 0; w.rot = 0; w.steer = 0; w.skid = 0; }
    this.gear = 1; this.rpm = s.engine.idle; this.shift = 0; this.reverse = false; this.steerAngle = 0;
    this.air = 0; this.flipped = 0; this.heading = h; this.speed = 0; this.kmh = 0;
    this.nitroOn = false; this.nitroK = 0;
    this.drifting = false; this.drift = 0; this.driftDir = 0; this.driftKick = 0; this.driftOut = 0; this.driftT = 0; this.driftAng = 0; this.driftArm = 0;
    this.course = h; this.courseRate = 0;
    this.impacts.length = 0;
  }

  torqueAt(rpm) {
    const c = this.spec.engine.curve;
    if (rpm <= c[0][0]) return c[0][1];
    for (let i = 1; i < c.length; i++) if (rpm <= c[i][0]) return lerp(c[i - 1][1], c[i][1], (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0]));
    return c[c.length - 1][1];
  }

  // un paso de STEP segundos con los mandos ctl = { throttle 0..1, brake 0..1, steer −1..1 (derecha +), handbrake }
  step(ctl, dt = STEP) {
    const s = this.spec, W = this.wheels, m = s.mass;
    _m.makeRotationFromQuaternion(this.quat);
    const e = _m.elements;
    _f.set(e[0], e[1], e[2]); _u.set(e[4], e[5], e[6]); _r.set(e[8], e[9], e[10]);
    let penMax = 0;
    const vF = this.vel.dot(_f), vR = this.vel.dot(_r);
    this.speed = vF; this.kmh = Math.abs(vF) * 3.6;
    const vAbs = Math.hypot(this.vel.x, this.vel.z);
    this.slipAngle = vAbs > 3 ? Math.atan2(vR, Math.abs(vF)) : 0;

    // ---- mandos: marcha atrás cuando se frena parado
    let thr = clamp(ctl.throttle || 0, 0, 1), brk = clamp(ctl.brake || 0, 0, 1);
    // en la parrilla (ctl.hold): frenado y con el embrague pisado; el gas solo sube de vueltas el motor
    const hold = !!ctl.hold;
    if (hold) { brk = 1; this.reverse = false; }
    else if (!this.reverse && brk > 0.1 && thr < 0.1 && vF < 0.8 && this.onGround) this.reverse = true;
    else if (this.reverse && thr > 0.1 && vF > -0.8) { this.reverse = false; this.gear = 1; }
    if (this.reverse) { const t = thr; thr = brk; brk = t; }
    // ---- nitro
    if (this.nitro <= 0) this.nitroLock = true; else if (this.nitro > 0.12) this.nitroLock = false;
    const nOn = !!ctl.nitro && !hold && !this.reverse && thr > 0.5 && !this.nitroLock && this.nitro > 0;
    this.nitroOn = nOn;
    if (nOn) this.nitro = Math.max(0, this.nitro - dt / NITRO.dura);
    else if (!hold) {
      const drift = vAbs > 12 ? clamp((Math.abs(this.slipAngle) - 0.14) / 0.3, 0, 1) : 0;
      this.nitro = Math.min(1, this.nitro + dt * (1 / NITRO.recarga + drift * NITRO.derrape + (this.air > 0.25 && vAbs > 10 ? NITRO.aire : 0) + this.draft * NITRO.rebufo));
    }
    this.nitroK += ((nOn ? 1 : 0) - this.nitroK) * Math.min(1, dt * (nOn ? 9 : 4));
    this.boost = this.nitroK * NITRO.par;
    // ---- hacia dónde va el coche (rumbo de su velocidad) y lo cruzado que va respecto a él
    const hNow = Math.atan2(_f.z, _f.x), course = vAbs > 2 ? Math.atan2(this.vel.z, this.vel.x) : hNow;
    this.courseRate += (clamp(wrapPi(course - this.course) / dt, -4, 4) - this.courseRate) * Math.min(1, dt * 25);
    this.course = course;
    const cross = vAbs > 3 && vF > 0 ? wrapPi(hNow - course) : 0;       // + = el morro a la derecha de por donde va
    this.driftAng = cross;
    // ---- derrape asistido: cuándo empieza y cuándo acaba
    const as = ctl.steer !== undefined ? this.assist : null, sIn = as ? clamp(ctl.steer, -1, 1) : ctl.steer !== undefined ? clamp(ctl.steer, -1, 1) : 0;
    const gk = gripK(vAbs);
    let D = 0;
    if (as) {
      const dirIn = Math.abs(sIn) > 0.2 ? Math.sign(sIn) : 0, hand = !!ctl.handbrake;
      let quiere = !hold && !this.reverse && vF > 0 && this.onGround >= 2 && dirIn !== 0 && vAbs > DRIFT.vMin && (hand || (as.brake && brk > 0.3 && vAbs > DRIFT.vBrake));
      // (con el freno hay que sostenerlo un instante: un toque de volante frenando en recta no cruza el coche)
      this.driftArm = quiere ? this.driftArm + dt : 0;
      if (quiere && !hand && this.driftArm < DRIFT.armT) quiere = false;
      if (!this.drifting) {
        if (quiere) { this.drifting = true; this.driftDir = dirIn; this.driftKick = DRIFT.kickT; this.driftOut = 0; this.driftT = 0; }
      } else {
        this.driftT += dt;
        const contra = dirIn === -this.driftDir;
        // al otro lado con el freno puesto: se encadena el derrape contrario
        if (quiere && contra && this.driftT > 0.4) { this.driftDir = dirIn; this.driftKick = DRIFT.kickT * 1.3; this.driftT = 0; this.driftOut = 0; }
        else {
          // se acaba al soltar el volante (o al llevarlo al otro lado), al quedarse sin velocidad o al despegar
          this.driftOut = dirIn !== this.driftDir && !hand ? this.driftOut + dt : 0;
          if (vAbs < 6 || vF < 0 || this.driftOut > (contra ? 0.1 : 0.28) || this.air > 0.35 || hold || this.reverse) this.drifting = false;
        }
      }
      this.drift += ((this.drifting ? 1 : 0) - this.drift) * Math.min(1, dt * (this.drifting ? 8 : 2.6));
      if (!this.drifting && this.drift < 0.02) this.drift = 0;
      this.driftKick = Math.max(0, this.driftKick - dt);
      D = this.drift;
    }
    // control de estabilidad: si la trasera se va (deriva de más de 6°), se corta gas hasta que vuelve
    if (s.esc && vAbs > 7 && !ctl.handbrake && D < 0.05) { const a = Math.abs(this.slipAngle); if (a > 0.1) thr *= clamp(1 - (a - 0.1) * 5 * s.esc, 0.12, 1); }
    this.throttle = thr; this.brake = brk; this.handbrake = !!ctl.handbrake;
    // el freno de mano de siempre (traseras bloqueadas) queda para ir despacio o sin girar; con derrape asistido no bloquea
    const handLock = this.handbrake && D < 0.3;

    // ---- dirección: cuanto más rápido, menos giro (lo justo para pasar algo del pico de agarre), más el contravolante.
    // El jugador llega hasta el pico de agarre de las ruedas delanteras; los rivales se quedan un poco antes.
    const ga = giroAjuste(as);                                  // (el ajuste «Giro del coche»)
    const gi = as ? 1 + (giroK(vAbs) - 1) * (1 - D) * ga : 1;  // (el giro de más del jugador)
    const amax = s.tyre.mu * gk * gi * G * 1.1;
    const lock = as ? s.steer.lock * clamp(ga, 0.85, 1.3) : s.steer.lock;
    let lim = Math.atan(s.wb * amax / Math.max(vAbs, 5) ** 2) * (as ? 1.5 * ga : 1.35) + (as ? 0.135 * ga : 0.085);
    lim = Math.min(lock, lim + Math.abs(this.slipAngle) * 0.9);
    // (un piloto automático manda el ángulo: ctl.angle, en radianes, positivo a la derecha)
    let target = ctl.angle !== undefined && ctl.steer === undefined ? clamp(ctl.angle, -lim, lim) : sIn * lim;
    // derrapando: las ruedas apuntan hacia donde va el coche (contravolante) más lo que haga falta para llevarlo al
    // ángulo que pide el volante: volante hacia la curva = más cruzado; sin volante = se endereza
    let driftGoal = 0;
    if (D > 0) {
      const into = this.drifting ? clamp(sIn * this.driftDir, -1, 1) : 0;
      driftGoal = this.drifting ? this.driftDir * clamp(DRIFT.ang[0] + DRIFT.ang[1] * into, 0.06, 0.62) : 0;
      const u = clamp((driftGoal - cross) * 1.15, -0.22, 0.26);
      target += (clamp(-cross + u, -lock, lock) - target) * D;
    }
    const rate = s.steer.rate * (as ? Math.max(GIRO.dir, 1.3 + 1.5 * D) : 1) * dt;
    this.steerAngle += clamp(target - this.steerAngle, -rate, rate);
    this.steer = clamp(this.steerAngle / lock, -1, 1);

    // ---- motor y cambio
    const ratio = this.reverse ? -s.reverse : s.gears[this.gear - 1];
    const total = ratio * s.final;
    let wDriven = 0, nDriven = 0;
    for (const w of W) { const share = w.front ? this.frontShare : 1 - this.frontShare; if (share > 0) { wDriven += w.omega; nDriven++; } }
    wDriven /= nDriven || 1;
    const rpmWheels = Math.abs(wDriven * total) * 60 / (2 * Math.PI);
    const en = s.engine;
    const launch = en.idle + thr * (en.launch - en.idle);
    let rpm, slipping = false;
    if (hold) { rpm = en.idle + thr * (en.redline * 0.86 - en.idle); slipping = true; }
    else if (rpmWheels < launch && (this.gear === 1 || this.reverse)) { rpm = launch; slipping = true; } else rpm = rpmWheels;
    this.limiter = rpm >= en.redline;
    rpm = Math.min(rpm, en.redline + 150);
    this.sinceShift += dt;
    let cut = false;
    if (this.shift > 0) { this.shift -= dt; cut = true; }
    else if (!this.reverse && this.onGround >= 2) {
      const up = en.redline * (0.86 + 0.09 * thr), kick = thr > 0.85;
      if (rpmWheels > up && this.gear < s.gears.length && this.sinceShift > 0.35 && thr > 0.15) { this.gear++; this.shift = s.shiftTime; this.sinceShift = 0; cut = true; }
      else if (this.gear > 1 && this.sinceShift > 0.5) {
        const lower = rpmWheels * s.gears[this.gear - 2] / s.gears[this.gear - 1];
        if (lower < en.redline * (kick ? 0.8 : 0.52)) { this.gear--; this.shift = s.shiftTime * 0.7; this.sinceShift = 0; cut = true; }
      }
    }
    // el cuentavueltas no salta: sigue a las ruedas con algo de inercia
    this.rpm += (Math.max(en.idle, rpm) - this.rpm) * Math.min(1, dt * (cut ? 9 : 18));
    let tq = 0;
    if (!cut && !this.limiter && !hold) tq = thr * this.torqueAt(rpm) * en.torque * (1 + this.boost) * this.danoPar;
    if (!slipping && thr < 0.05) tq -= en.braking * en.torque * clamp(rpm / en.redline, 0, 1);      // freno motor
    const driveTotal = tq * total * s.eff;                     // par en las ruedas (con signo: marcha atrás negativo)

    // ---- ruedas
    _T.set(0, 0, 0); _F.set(0, -m * G, 0);
    _d.copy(_u).negate();
    let ground = 0, compL = [0, 0, 0, 0];
    const g = this.ground;
    const fl = Math.hypot(_f.x, _f.z) || 1, rdx = _f.x / fl, rdz = _f.z / fl;      // hacia dónde ruedan las ruedas
    for (let i = 0; i < 4; i++) {
      const w = W[i];
      // anclaje en el mundo
      _hp.copy(w.top).applyQuaternion(this.quat).add(this.pos);
      // el suelo bajo la rueda en su posición de reposo
      const px = _hp.x + _d.x * (w.bump + w.r), pz = _hp.z + _d.z * (w.bump + w.r);
      const hg = g.roll ? g.roll(px, pz, rdx, rdz) : g.height(px, pz); w.surf = g.kind;      // sin los pliegues del terreno
      g.normal(px, pz, _n);
      // distancia por el rayo hasta el plano del suelo
      const den = -_d.dot(_n);
      let t = den > 0.2 ? ((_hp.x - px) * _n.x + (_hp.y - hg) * _n.y + (_hp.z - pz) * _n.z) / den : 1e3;
      let sLen = t - w.r;                                  // longitud de la suspensión
      // rueda hundida en un talud o un bordillo alto: en vez de un muelle disparatado, el coche se saca del suelo y
      // pierde la velocidad con que entraba en él
      if (sLen < -0.12 && sLen > -1e2) { const pen = Math.min(0.6, -sLen - 0.12); if (pen > penMax) { penMax = pen; _pn.copy(_n); } sLen = -0.12; }
      w.contact = sLen < w.free;
      if (!w.contact) { sLen = w.free; }
      const sv = clamp((w.sPrev - sLen) / dt, -6, 6);      // velocidad de compresión
      w.sPrev = sLen; w.s = sLen;
      w.cx = _hp.x + _d.x * (sLen + w.r); w.cy = _hp.y + _d.y * (sLen + w.r); w.cz = _hp.z + _d.z * (sLen + w.r);
      if (!w.contact) { w.load = 0; w.comp = 0; w.fx = w.fy = 0; w.slip *= 0.9; w.skid *= 0.9; compL[i] = 0; continue; }
      ground++;
      const x = w.free - sLen;
      let Fs = w.k * x + w.c * sv;
      if (sLen < 0) Fs += w.k * 6 * -sLen + w.c * 2 * Math.max(0, sv);       // tope
      w.comp = x; compL[i] = x;
      w.load = clamp(Fs, 0, m * G * 2.4);                  // como mucho 2,4 g por rueda
    }
    // estabilizadoras: pasan carga de la rueda más hundida a la otra del mismo eje
    for (let a = 0; a < 2; a++) {
      const l = W[a * 2], r = W[a * 2 + 1];
      if (!l.contact && !r.contact) continue;
      const k = a ? s.susp.arbR : s.susp.arbF, d = k * (compL[a * 2] - compL[a * 2 + 1]);
      if (l.contact) l.load = Math.max(0, l.load + d);
      if (r.contact) r.load = Math.max(0, r.load - d);
    }
    let gripSum = 0, latSum = 0, longSum = 0;
    for (let i = 0; i < 4; i++) {
      const w = W[i];
      const share = (w.front ? this.frontShare : 1 - this.frontShare) / 2;
      if (!w.contact) {
        // en el aire la rueda gira libre: la motriz se embala, las demás se frenan poco a poco
        const tgt = share > 0 && thr > 0.1 ? (en.redline / 60 * 2 * Math.PI) / Math.abs(total) * Math.sign(total) * thr : w.omega * 0.995;
        w.omega += (tgt - w.omega) * Math.min(1, dt * 3);
        if (brk > 0.1 || (handLock && !w.front)) w.omega *= 0.9;
        w.rot += w.omega * dt;
        continue;
      }
      const hg = w.cy;
      _c.set(w.cx, hg, w.cz);
      g.normal(w.cx, w.cz, _n);
      // fuerza del muelle, por la normal del suelo
      _a.copy(_n).multiplyScalar(w.load);
      _F.add(_a);
      _arm.subVectors(_c, this.pos);
      _T.add(_b.crossVectors(_arm, _a));
      // direcciones del neumático en el plano del suelo
      const st = w.front ? this.steerAngle + this.danoTiro : 0;
      _fw.copy(_f).multiplyScalar(Math.cos(st)).addScaledVector(_r, Math.sin(st));
      _fw.addScaledVector(_n, -_fw.dot(_n)).normalize();
      _sw.crossVectors(_fw, _n);
      _vc.crossVectors(this.ang, _arm).add(this.vel);
      const vl = _vc.dot(_fw), vs = _vc.dot(_sw);
      // adherencia según el suelo y la carga (un neumático muy cargado agarra algo menos por kilo)
      const surf = w.surf;
      let mu = s.tyre.mu * gk * this.gripMul * (surf === SURF.OFFROAD ? s.tyre.offroad : surf === SURF.SIDEWALK ? 0.94 : surf === SURF.PLATFORM ? 0.97 : 1) * (w.front ? 1 : s.tyre.rear);
      mu *= clamp(1 - s.tyre.loadSens * (w.load / w.load0 - 1), 0.7, 1.15);
      const Fmax = mu * w.load;
      const FmaxLat = Fmax * gi * (D > 0 ? 1 + ((w.front ? DRIFT.front : DRIFT.rear) - 1) * D : 1);      // derrapando, la trasera suelta
      const mw = w.load / G;                                        // masa que carga la rueda (para no pasarse)
      // ---- longitudinal
      let Fx = driveTotal * share / w.r;
      // control de tracción: el motor no pide más de lo que el neumático puede dar (deja algo de patinada, para el humo)
      let over = 0;
      if (Math.abs(Fx) > Fmax * s.tc) { over = Math.abs(Fx) / (Fmax + 1e-6) - s.tc; Fx = Math.sign(Fx) * Fmax * s.tc; }
      const locked = handLock && !w.front;
      let Fb = brk * s.brakes.force * (w.front ? s.brakes.bias : 1 - s.brakes.bias) / 2 + s.tyre.rolling * w.load * (surf === SURF.OFFROAD ? 4 : 1);
      if (locked) Fb = Fmax * 1.2;
      // ABS con reparto electrónico: ninguna rueda frena hasta bloquearse, y las traseras (que al frenar se quedan sin
      // peso) se guardan agarre lateral para que la trasera no adelante al morro. Sin esto el eje trasero se saturaba
      // antes que el delantero y, a fondo desde la punta, el coche se cruzaba solo.
      else if (s.abs !== 0) Fb = Math.min(Fb, Fmax * (w.front ? 0.95 : 0.7));
      Fb = Math.min(Fb, Math.abs(vl) * mw / dt + (Fx * vl > 0 ? Math.abs(Fx) : 0));   // un freno para, no empuja hacia atrás
      Fx -= Math.sign(vl) * Fb;
      // ---- lateral: curva con pico y caída suave
      const alpha = Math.atan2(vs, Math.max(Math.abs(vl), 2.5));
      const B = w.front ? s.tyre.B : s.tyre.B * (s.tyre.rearB || 1);
      let Fy = -FmaxLat * Math.sin((w.front ? s.tyre.C : s.tyre.rearC) * Math.atan(B * alpha));
      Fy = clamp(Fy, -Math.abs(vs) * mw / dt, Math.abs(vs) * mw / dt);
      // ---- elipse de adherencia: lo que se gasta en traccionar o frenar se quita del lateral
      if (Math.abs(Fx) > Fmax) Fx = Math.sign(Fx) * Fmax;
      const used = Math.min(1, Math.abs(Fx) / (Fmax + 1e-6));
      let lat = Math.sqrt(Math.max(0, 1 - used * used * s.tyre.couple * (as ? lerp(GIRO.gas, 1, D) : 1)));
      if (locked) lat = Math.min(lat, s.tyre.lockLat);
      Fy *= lat;
      w.fx = Fx; w.fy = Fy;
      // giro de la rueda: sigue al suelo; si el motor pide más de lo que agarra, patina
      const wGround = vl / w.r;
      if (locked) w.omega = lerp(w.omega, 0, Math.min(1, dt * 30));
      else {
        const spinTarget = over > 0 && share > 0 ? clamp(over * 14, 0, 28) * Math.sign(driveTotal) : 0;
        w.spin += (spinTarget - w.spin) * Math.min(1, dt * (spinTarget ? 4 : 9));
        w.omega = wGround + w.spin;
      }
      w.rot += w.omega * dt;
      const slipLong = Math.abs(w.omega * w.r - vl);
      w.slipLong = slipLong;
      w.slip = Math.abs(alpha);
      const sk = clamp((Math.abs(vs) - 1.6) / 5, 0, 1) + clamp((slipLong - 2) / 6, 0, 1);
      w.skid += (Math.min(1, sk) * clamp(w.load / w.load0, 0, 1.5) - w.skid) * Math.min(1, dt * 12);
      // fuerzas del neumático, aplicadas algo por encima del suelo (menos balanceo que en la realidad: más estable)
      _a.copy(_fw).multiplyScalar(Fx).addScaledVector(_sw, Fy);
      _F.add(_a);
      _arm.addScaledVector(_u, s.cgH * s.rollK);
      _T.add(_b.crossVectors(_arm, _a));
      gripSum += Fmax; latSum += Fy; longSum += Fx;
    }
    this.onGround = ground;
    this.gLat = latSum / (m * G); this.gLong = longSum / (m * G);

    // ---- aerodinámica
    const v2 = vF * Math.abs(vF);
    // el empujón del nitro: una fuerza hacia delante que se apaga al acercarse a la punta con nitro
    if (this.nitroK > 0.01 && ground >= 2) _F.addScaledVector(_f, m * NITRO.empuje * this.nitroK * clamp((this.vMax * NITRO.punta - vF) / 9, 0, 1));
    _F.addScaledVector(_f, -0.5 * RHO * s.aero.cda * this.danoAire * (1 - 0.3 * this.draft) * v2);
    _F.addScaledVector(_r, -0.5 * RHO * s.aero.cda * 2.2 * vR * Math.abs(vR));
    const down = 0.5 * RHO * s.aero.cla * vF * vF;
    _F.addScaledVector(_u, -down);
    _T.add(_b.crossVectors(_a.copy(_f).multiplyScalar(s.aero.balance * s.wb), _arm.copy(_u).multiplyScalar(-down)));

    // ---- control de estabilidad: si el coche gira sobre sí mismo más de lo que las ruedas pueden sostener a esa
    // velocidad (está haciendo un trompo), se frena ese giro, como hace el ESP frenando una rueda. Con el freno de
    // mano se desconecta: derrapar a propósito sigue siendo cosa del piloto.
    if (D > 0 && ground >= 2) {
      // guiñada hacia el ángulo pedido (y el empujón de entrada), una fuerza hacia dentro de la curva que cierra la
      // trazada, y con gas, un empuje que compensa parte de lo que frena ir deslizando
      const hRate = -this.ang.dot(_u);                                   // + = girando a la derecha
      let acc = DRIFT.kp * (driftGoal - cross) - DRIFT.kd * (hRate - this.courseRate);
      if (this.driftKick > 0 && this.drifting) acc += this.driftDir * DRIFT.kick;
      _T.addScaledVector(_u, -this.I.y * clamp(acc, -9, 9) * D);
      if (this.drifting && vAbs > 4) {
        const into = Math.max(0, sIn * this.driftDir), k = clamp((vAbs - 6) / 8, 0, 1) * clamp(Math.abs(cross) / 0.16, 0, 1);
        const ac = Math.min((DRIFT.cent[0] + (DRIFT.cent[1] - DRIFT.cent[0]) * into) * G * gk * k, vAbs * vAbs / DRIFT.rMin) * D * this.driftDir;
        _F.x += -this.vel.z / vAbs * m * ac; _F.z += this.vel.x / vAbs * m * ac;
        const keep = DRIFT.keep * thr * D * clamp(Math.abs(cross) / 0.25, 0, 1) * clamp((this.vMax - vAbs) / 8, 0, 1);
        _F.x += this.vel.x / vAbs * m * keep; _F.z += this.vel.z / vAbs * m * keep;
      }
    }
    if (as && ground >= 2 && vF > 3 && !handLock && D < 1) {
      // el morro va a por el giro que piden las ruedas, hasta donde da el agarre (y al soltar el volante, se endereza)
      const pide = clamp(vF * Math.tan(this.steerAngle) / s.wb, -amax * this.gripMul / vAbs, amax * this.gripMul / vAbs);
      _T.addScaledVector(_u, -this.I.y * clamp(GIRO.morro * Math.sqrt(ga) * (pide + this.ang.dot(_u)), -9, 9) * (1 - D) * Math.min(1, (vF - 3) / 3));
    }
    if (s.esc && ground >= 2 && vAbs > 8 && !this.handbrake && D < 0.05) {
      const yaw = this.ang.dot(_u), lim = 1.2 * s.tyre.mu * gk * gi * G / vAbs, ex = Math.abs(yaw) - lim;
      if (ex > 0) _T.addScaledVector(_u, -Math.sign(yaw) * ex * this.I.y * 9 * s.esc);
    }
    // ---- en el aire o muy inclinado: una mano que lo endereza (nadie quiere acabar la carrera boca abajo)
    this.tilt = Math.acos(clamp(_u.y, -1, 1));
    if (ground === 0) this.air += dt; else this.air = 0;
    if (ground < 2 || this.tilt > 0.55) {
      _a.crossVectors(_u, _b.set(0, 1, 0));                        // eje para volver a poner arriba hacia arriba
      const k = ground === 0 ? 5 : 16;
      _T.addScaledVector(_a, this.I.x * k);
      _T.addScaledVector(this.ang, -this.I.x * (ground === 0 ? 0.6 : 2.5));
    }
    this.flipped = this.tilt > 1.3 ? this.flipped + dt : 0;

    // ---- integración
    this.vel.addScaledVector(_F, dt / m);
    // par al marco del coche, con el término giroscópico
    _q.copy(this.quat).invert();
    _a.copy(_T).applyQuaternion(_q); _b.copy(this.ang).applyQuaternion(_q);
    const I = this.I;
    const gx = (I.y - I.z) * _b.y * _b.z, gy = (I.z - I.x) * _b.z * _b.x, gz = (I.x - I.y) * _b.x * _b.y;
    _b.x += (_a.x + gx) / I.x * dt; _b.y += (_a.y + gy) / I.y * dt; _b.z += (_a.z + gz) / I.z * dt;
    _b.multiplyScalar(1 - 0.02 * dt * 60 * 0.1);
    this.ang.copy(_b).applyQuaternion(this.quat);
    const al = this.ang.length();
    if (al > 12) this.ang.multiplyScalar(12 / al);
    this.pos.addScaledVector(this.vel, dt);
    _q.set(this.ang.x * dt * 0.5, this.ang.y * dt * 0.5, this.ang.z * dt * 0.5, 0).multiply(this.quat);
    this.quat.x += _q.x; this.quat.y += _q.y; this.quat.z += _q.z; this.quat.w += _q.w;
    this.quat.normalize();
    if (penMax > 0) { this.pos.addScaledVector(_pn, penMax * 0.5); const vn = this.vel.dot(_pn); if (vn < 0) this.vel.addScaledVector(_pn, -vn); }
    // nunca bajo tierra (un salto que acaba en una pared de bancal)
    const floor = g.height(this.pos.x, this.pos.z) + 0.18;
    if (this.pos.y < floor) { this.pos.y = floor; if (this.vel.y < 0) this.vel.y *= -0.1; }

    this._collide();
    this.heading = Math.atan2(_f.z, _f.x);
  }

  // choques con edificios, muros, árboles, farolas y coches aparcados: en planta, con la caja del coche
  _collide() {
    const s = this.spec;
    _m.makeRotationFromQuaternion(this.quat);
    const e = _m.elements;
    let fx = e[0], fz = e[2];
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    // el centro de la caja es el centro del coche, no el de gravedad
    const ox = -s.cgX;
    // lo que queda a la altura de la carrocería: un murete de 25 cm se pisa, un voladizo se pasa por debajo
    const y0 = this.pos.y - s.cgH;
    const C = contacts(this.statics, this.pos.x + fx * ox, this.pos.z + fz * ox, fx, fz, s.hl, s.hw, y0 + 0.3, y0 + 1.25, false, this.facil ? SIN_POSTES : 0);
    if (!C.n) return;
    const m = s.mass, Iy = this.I.y;
    for (let i = 0; i < C.n; i++) {
      const nx = C.nx[i], nz = C.nz[i], kind = C.kind[i];
      const soft = kind === 4 ? 0.5 : 1;                         // un seto frena, no rebota
      // separar
      this.pos.x += nx * C.d[i] * 0.8 * soft; this.pos.z += nz * C.d[i] * 0.8 * soft;
      const rx = C.px[i] - this.pos.x, rz = C.pz[i] - this.pos.z;
      // velocidad del punto de contacto (solo guiñada)
      const wy = this.ang.y;
      const vx = this.vel.x + wy * rz, vz = this.vel.z - wy * rx;
      const vn = vx * nx + vz * nz;
      if (vn >= 0) {
        // ya se separa, pero sigue pegado a la pared y resbalando a lo largo: un roce (chispas, rayones)
        const vs = Math.abs(vz * nx - vx * nz);
        if (vs > 3 && this.alGolpe) this.alGolpe(0, C.px[i], this.pos.y, C.pz[i], nx, nz, kind, vs, null);
        continue;
      }
      const rn = rz * nx - rx * nz;                                // (r × n)·y
      const k = 1 / m + rn * rn / Iy;
      const rest = kind === 4 ? 0 : kind >= 20 ? 0.12 : 0.18;
      const j = -(1 + rest) * vn / k;
      this.vel.x += j * nx / m; this.vel.z += j * nz / m;
      this.ang.y += j * rn / Iy;
      // rozamiento contra la pared
      const tx = -nz, tz = nx;
      const vt = vx * tx + vz * tz;
      const rt = rz * tx - rx * tz;
      const kt = 1 / m + rt * rt / Iy;
      const mu = kind === 4 ? 0.9 : kind === 2 || kind === 3 ? 0.28 : 0.38;
      const jt = clamp(-vt / kt, -mu * j, mu * j);
      this.vel.x += jt * tx / m; this.vel.z += jt * tz / m;
      this.ang.y += jt * rt / Iy;
      if (-vn > 0.8) this.impacts.push({ v: -vn, x: C.px[i], y: this.pos.y, z: C.pz[i], kind, slide: Math.abs(vt), nx, nz });
      if (this.alGolpe) this.alGolpe(j / m, C.px[i], this.pos.y, C.pz[i], nx, nz, kind, Math.abs(vt), null);
    }
  }
}

// dos coches que se tocan: se separan y se reparten el golpe (en planta). Devuelve la velocidad de choque o 0.
const _bb = { nx: 0, nz: 0, d: 0, px: 0, pz: 0 };
export function collideVehicles(a, b) {
  const dx = a.pos.x - b.pos.x, dz = a.pos.z - b.pos.z;
  const R = a.spec.hl + b.spec.hl + 0.6;
  if (dx * dx + dz * dz > R * R || Math.abs(a.pos.y - b.pos.y) > 1.6) return 0;
  const ha = a.heading, hb = b.heading;
  const afx = Math.cos(ha), afz = Math.sin(ha), bfx = Math.cos(hb), bfz = Math.sin(hb);
  const ax = a.pos.x - afx * a.spec.cgX, az = a.pos.z - afz * a.spec.cgX, bx = b.pos.x - bfx * b.spec.cgX, bz = b.pos.z - bfz * b.spec.cgX;
  if (!boxBox(ax, az, afx, afz, a.spec.hl, a.spec.hw, bx, bz, bfx, bfz, b.spec.hl, b.spec.hw, _bb)) return 0;
  const nx = _bb.nx, nz = _bb.nz, ma = a.spec.mass, mb = b.spec.mass;
  const wa = mb / (ma + mb), wb = ma / (ma + mb);
  a.pos.x += nx * _bb.d * wa; a.pos.z += nz * _bb.d * wa;
  b.pos.x -= nx * _bb.d * wb; b.pos.z -= nz * _bb.d * wb;
  const rax = _bb.px - a.pos.x, raz = _bb.pz - a.pos.z, rbx = _bb.px - b.pos.x, rbz = _bb.pz - b.pos.z;
  const vax = a.vel.x + a.ang.y * raz, vaz = a.vel.z - a.ang.y * rax, vbx = b.vel.x + b.ang.y * rbz, vbz = b.vel.z - b.ang.y * rbx;
  const vn = (vax - vbx) * nx + (vaz - vbz) * nz;
  // lo que resbala uno contra otro (para los rayones y las chispas de game/danos.js)
  const vt = Math.abs((vax - vbx) * -nz + (vaz - vbz) * nx);
  if (vn >= 0) {
    if (vt > 2.5) { if (a.alGolpe) a.alGolpe(0, _bb.px, a.pos.y, _bb.pz, nx, nz, 20, vt, b); if (b.alGolpe) b.alGolpe(0, _bb.px, b.pos.y, _bb.pz, -nx, -nz, 20, vt, a); }
    return 0;
  }
  const rna = raz * nx - rax * nz, rnb = rbz * nx - rbx * nz;
  // el golpe empuja más que hace girar (SPIN: cuánto del giro físico se aplica): un toque no manda a nadie a hacer un trompo
  const SPIN = 0.4, Ia = a.I.y / SPIN, Ib = b.I.y / SPIN;
  const k = 1 / ma + 1 / mb + rna * rna / Ia + rnb * rnb / Ib;
  const j = -(1 + 0.25) * vn / k;
  a.vel.x += j * nx / ma; a.vel.z += j * nz / ma; a.ang.y += j * rna / Ia;
  b.vel.x -= j * nx / mb; b.vel.z -= j * nz / mb; b.ang.y -= j * rnb / Ib;
  if (a.alGolpe) a.alGolpe(j / ma, _bb.px, a.pos.y, _bb.pz, nx, nz, 20, vt, b);
  if (b.alGolpe) b.alGolpe(j / mb, _bb.px, b.pos.y, _bb.pz, -nx, -nz, 20, vt, a);
  return -vn;
}
