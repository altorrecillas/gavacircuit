// Sonido de Gava Circuit · motores.
//
// Un motor de cuatro tiempos repite su ciclo cada dos vueltas de cigüeñal: su sonido es una suma de armónicos de
// rpm/120 Hz. Aquí cada coche tiene dibujado ese ciclo en el tiempo (una explosión por cilindro, con su orden de
// encendido y sus desigualdades: de ahí salen el borboteo del V8, el ronquido del rally o el aullido del V10), se
// pasa a tabla de ondas (PeriodicWave) y un oscilador la recorre a rpm/120 Hz. Lo que evita el «zumbido de sinte»:
//   - dos tablas en fase, una en carga (explosiones secas, muchos armónicos) y otra en retención (blandas y más
//     desiguales), mezcladas con el gas
//   - resonancias fijas (escape, admisión, carrocería): los armónicos suben con las vueltas y las atraviesan
//   - saturación suave, más apretada cuanto más gas, y un pasa-bajos que se abre con el gas y con las vueltas
//   - ruido de admisión/escape troceado por las propias explosiones
//   - temblor aleatorio de tono (ningún ciclo es igual a otro), vaivén al ralentí y gorgoteo en retención
//   - corte de inyección en la línea roja, bache y golpe en cada cambio, petardeo al soltar gas, turbo y descarga
//   - nitro: soplido y silbido de gas a presión, una capa grave de empuje, y el motor más abierto y lleno
// El coche del jugador lleva la voz rica (MotorRico); los demás, una barata (MotorSimple) con su tabla ya saturada,
// paneo, distancia y Doppler.
import { carById } from '../cars.js';
import { clamp, lerp, paso, Par, azar, curvaSaturar, paneo, espacial } from './util.js';

// cil: [fase en el ciclo 0..1, fuerza] de cada explosión · pulso: [caída, subida] en fracción de ciclo, en carga y en
// retención · formantes: [Hz, Q, dB] (dos antes y dos después de la saturación) · tono: corte del pasa-bajos
// [sin gas al ralentí, sin gas arriba, a fondo al ralentí, a fondo arriba] · empuje: nivel hacia la saturación
// [sin gas, a fondo] · ruido: cuánto ruido de admisión y dónde (Hz, de ralentí a línea roja)
const V8 = [1, 0.6, 0.6, 1, 0.6, 1, 1, 0.6];                 // bancadas I D D I D I I D: cigüeñal en cruz
export const MOTORES = {
  // Urbano Uno · cuatro en línea atmosférico de altas vueltas: explosiones regulares, timbre limpio y rasgado arriba
  urbano: {
    cil: [[0, 1], [0.254, 0.88], [0.497, 0.96], [0.755, 0.84]],
    pulso: { carga: [0.024, 0.0045], ret: [0.06, 0.02] },
    formantes: [[210, 1.0, 4], [540, 1.4, 6], [1350, 1.2, 5], [2900, 1.0, 4]],
    tono: [420, 950, 1800, 5600], empuje: [0.14, 0.42], asim: 0.22,
    ruido: 2.2, ruidoF: [500, 1800], temblor: 9, gorgoteo: 0.45, nivel: 1.2, cambio: 0.1,
    petardeo: { desde: 0.55, ritmo: 4, dura: 0.5, fuerza: 0.3, f: [600, 1800] },
  },
  // Rambla GT · V8 delantero con cigüeñal en cruz: cada bancada enciende a intervalos desiguales (su borboteo grave
  // abajo) y arriba ladra como un gran turismo
  rambla: {
    cil: V8.map((g, i) => [i / 8, g]),
    pulso: { carga: [0.029, 0.006], ret: [0.07, 0.022] },
    formantes: [[105, 1.0, 6], [260, 1.2, 5], [700, 1.0, 3.5], [1900, 0.9, 3]],
    tono: [330, 740, 1400, 4400], empuje: [0.16, 0.5], asim: 0.3,
    ruido: 1.6, ruidoF: [350, 1200], temblor: 11, gorgoteo: 0.6, nivel: 0.82, cambio: 0.11,
    petardeo: { desde: 0.5, ritmo: 5, dura: 0.9, fuerza: 0.5, f: [150, 700] },
  },
  // Garraf RS · cuatro cilindros turbo de tracción total: colectores desiguales (ronquido a media frecuencia), silbido
  // de turbo, válvula de descarga al soltar gas y petardeo
  garraf: {
    cil: [[0, 1], [0.275, 0.7], [0.5, 0.95], [0.775, 0.66]],
    pulso: { carga: [0.031, 0.007], ret: [0.065, 0.02] },
    formantes: [[150, 1.1, 5], [410, 1.4, 5], [1000, 1.2, 4], [2400, 1.0, 3.5]],
    tono: [380, 850, 1600, 5000], empuje: [0.16, 0.5], asim: 0.3,
    ruido: 2.0, ruidoF: [450, 1500], temblor: 12, gorgoteo: 0.55, nivel: 1, cambio: 0.09,
    turbo: { f: [1700, 5200], nivel: 0.05 },
    petardeo: { desde: 0.45, ritmo: 11, dura: 1.1, fuerza: 0.55, f: [300, 2200] },
  },
  // Marina Hyper · V10 de motor central: muchas explosiones muy secas, agudo y afilado; cada bancada (5 cilindros) da
  // el aullido
  marina: {
    cil: Array.from({ length: 10 }, (_, i) => [i / 10, i % 2 ? 0.72 : 1]),
    pulso: { carga: [0.011, 0.0025], ret: [0.03, 0.01] },
    formantes: [[330, 1.2, 3], [800, 1.5, 6], [1900, 1.3, 6], [3600, 1.0, 5]],
    tono: [520, 1300, 2400, 7200], empuje: [0.12, 0.38], asim: 0.18,
    ruido: 1.6, ruidoF: [700, 2400], temblor: 8, gorgoteo: 0.4, nivel: 1, cambio: 0.07,
    petardeo: { desde: 0.5, ritmo: 6, dura: 0.5, fuerza: 0.35, f: [900, 2800] },
  },
};
const defDe = (coche) => MOTORES[coche] || MOTORES.urbano;

// ---- tablas de ondas -------------------------------------------------------------------------------------------
const N = 2048, ARM = 400;                                   // muestras del ciclo y armónicos que se guardan
let COS = null, SIN = null;
// el ciclo en el tiempo: una explosión (sube de golpe, cae exponencial) por cilindro
function ciclo(def, modo, semilla) {
  const x = new Float64Array(N), [w, r] = def.pulso[modo], rnd = azar(semilla);
  for (const [fase, fuerza] of def.cil) {
    const g = modo === 'ret' ? fuerza * (0.55 + 0.9 * rnd()) : fuerza;       // en retención, cada cilindro a su aire
    const i0 = fase * N;
    for (let n = 0; n < N; n++) { let d = (n - i0) / N; d -= Math.floor(d); x[n] += g * (Math.exp(-d / w) - Math.exp(-d / r)); }
  }
  return normal(x);
}
function normal(x) {                                         // sin continua y con pico 1
  let m = 0, p = 0;
  for (let n = 0; n < N; n++) m += x[n];
  m /= N;
  for (let n = 0; n < N; n++) { x[n] -= m; p = Math.max(p, Math.abs(x[n])); }
  for (let n = 0; n < N; n++) x[n] /= p;
  return x;
}
function aOnda(ctx, x) {                                     // serie de Fourier del ciclo → PeriodicWave (y su valor eficaz)
  if (!COS) { COS = new Float64Array(N); SIN = new Float64Array(N); for (let i = 0; i < N; i++) { COS[i] = Math.cos(2 * Math.PI * i / N); SIN[i] = Math.sin(2 * Math.PI * i / N); } }
  const re = new Float32Array(ARM + 1), im = new Float32Array(ARM + 1);
  let e = 0;
  for (let n = 0; n < N; n++) e += x[n] * x[n];
  for (let h = 1; h <= ARM; h++) {
    let a = 0, b = 0;
    for (let n = 0, j = 0; n < N; n++, j = (j + h) & (N - 1)) { a += x[n] * COS[j]; b += x[n] * SIN[j]; }
    re[h] = a * 2 / N; im[h] = b * 2 / N;
  }
  // (el ciclo ya tiene pico 1: con la normalización del navegador o sin ella sale igual; Safari viejo ignora la opción)
  return { onda: ctx.createPeriodicWave(re, im, { disableNormalization: true }), rms: Math.sqrt(e / N) };
}
const cache = new WeakMap();
export function tablasMotor(ctx, coche) {
  let porCtx = cache.get(ctx);
  if (!porCtx) cache.set(ctx, porCtx = {});
  const id = MOTORES[coche] ? coche : 'urbano';
  if (!porCtx[id]) {
    const def = MOTORES[id], semilla = 100 + Object.keys(MOTORES).indexOf(id);
    const xc = ciclo(def, 'carga', semilla), xr = ciclo(def, 'ret', semilla);
    // para los coches lejanos: el ciclo en carga ya saturado (los armónicos que la voz rica saca de su WaveShaper)
    const xl = new Float64Array(N);
    for (let n = 0; n < N; n++) xl[n] = Math.tanh(2.4 * xc[n] * (xc[n] > 0 ? 1 + def.asim : 1 - def.asim));
    porCtx[id] = { carga: aOnda(ctx, xc), ret: aOnda(ctx, xr), lejos: aOnda(ctx, normal(xl)) };
  }
  return porCtx[id];
}

// Nitro. El juego da su intensidad 0..1 (ya suavizada); el sonido entra de golpe (lleno en unos 60 ms) y sale en unos
// 250 ms. `calor` sube mientras dura (el silbido va subiendo de tono); arranca / corta avisan del momento justo.
function envNitro(n) { n = n || {}; n.prev = 0; n.E = 0; n.calor = 0; n.armado = true; n.lleno = false; n.arranca = false; n.corta = false; return n; }
function sigueNitro(n, valor, dt) {
  const x = valor > 0 ? Math.min(1, +valor) : 0, d = x - n.prev;                // si no viene (undefined), como 0
  n.prev = x; n.arranca = n.corta = false;
  const quiere = d > 1e-3 ? Math.min(1, x / 0.4) : d < -1e-3 || x < 0.98 ? x * x : 1;
  n.E += (quiere - n.E) * Math.min(1, dt * 60);
  if (n.E < 1e-3) n.E = 0;
  n.calor += ((x > 0.3 ? 1 : 0) - n.calor) * Math.min(1, dt * (x > 0.3 ? 0.9 : 4));
  if (x < 0.05) n.armado = true;
  else if (x > 0.5 && n.armado) { n.armado = false; n.arranca = true; }
  if (x > 0.9) n.lleno = true;
  else if (x < 0.5 && n.lleno) { n.lleno = false; n.corta = true; }
  return n.E;
}

const filtro = (ctx, tipo, f, q, db) => { const b = ctx.createBiquadFilter(); b.type = tipo; b.frequency.value = f; if (q !== undefined) b.Q.value = q; if (db !== undefined) b.gain.value = db; return b; };
const GAN14 = 1 / Math.sqrt(1 + (14 / 11) * (14 / 11));      // atenuación a 14 m: hasta ahí el coche propio suena entero
const F_LIM = 13.5;                                          // cortes de inyección por segundo en la línea roja

// ---- la voz rica: el coche que se conduce ----------------------------------------------------------------------
export class MotorRico {
  constructor(ctx, com, salida) {
    this.ctx = ctx; this.com = com;
    const g = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const o = this.osc = [];
    const osc = (tipo, f) => { const n = ctx.createOscillator(); if (tipo) n.type = tipo; n.frequency.value = f; o.push(n); return n; };
    // el ciclo: dos osciladores en fase (mismo arranque, mismas órdenes de frecuencia)
    this.oC = osc(null, 8); this.oR = osc(null, 8);
    this.gC = g(); this.gR = g();
    const mez = g(1);
    this.f = [0, 1, 2, 3].map(() => filtro(ctx, 'peaking', 500, 1, 0));
    this.fN = filtro(ctx, 'peaking', 2100, 0.8, 0);            // presencia: solo sube con el nitro
    this.emp = g(0.2);
    this.sat = ctx.createWaveShaper(); this.sat.oversample = '2x';
    this.lp = filtro(ctx, 'lowpass', 1000, 0.6); this.lp2 = filtro(ctx, 'lowpass', 1000, 0.9);          // 24 dB por octava
    const hp = filtro(ctx, 'highpass', 26, 0.7);
    this.cor = g(1); this.niv = g(0); this.esp = g(0);
    this.pan = paneo(ctx);
    this.oC.connect(this.gC).connect(mez); this.oR.connect(this.gR).connect(mez);
    mez.connect(this.f[0]).connect(this.f[1]).connect(this.emp).connect(this.sat).connect(this.f[2]).connect(this.f[3]).connect(this.fN).connect(this.lp).connect(this.lp2)
      .connect(hp).connect(this.cor).connect(this.niv).connect(this.esp).connect(this.pan.nodo).connect(salida);
    // ruido de admisión y escape, troceado por las explosiones (entra antes del pasa-bajos de tono)
    this.bpR = filtro(ctx, 'bandpass', 800, 0.7);
    const amR = g(0.3); this.gAM = g(0.9); this.gRu = g(0);
    com.blanco.connect(this.bpR).connect(amR).connect(this.gRu).connect(this.lp);
    this.oC.connect(this.gAM).connect(amR.gain);
    // temblor de tono (rápido), vaivén del ralentí (lento) y gorgoteo en retención
    this.jit = g(); this.vai = g(); this.bur = g(); this.des = g();
    com.rapida.connect(this.jit); com.lenta.connect(this.vai); com.rapida.connect(this.bur); com.rapida.connect(this.des);
    for (const n of [this.oC, this.oR]) { this.jit.connect(n.detune); this.vai.connect(n.detune); }
    this.bur.connect(this.gR.gain); this.des.connect(this.gC.gain);                 // ninguna explosión es igual a la anterior
    // corte de inyección: una onda cuadrada suavizada que abre y cierra el sonido (y le baja un pelo el tono)
    const lfo = osc('square', F_LIM), lfoLP = filtro(ctx, 'lowpass', 70, 0.5);
    this.limA = g(); this.limD = g();
    lfo.connect(lfoLP); lfoLP.connect(this.limA).connect(this.cor.gain);
    lfoLP.connect(this.limD); for (const n of [this.oC, this.oR]) this.limD.connect(n.detune);
    // turbo: silbido (seno que sube con la presión) y soplo (ruido en esa banda)
    this.oT = osc('sine', 2000); this.gT = g();
    this.bpT = filtro(ctx, 'bandpass', 2000, 5); this.gTs = g();
    const jT = g(18); com.rapida.connect(jT).connect(this.oT.detune);
    this.oT.connect(this.gT).connect(this.esp);
    com.blanco.connect(this.bpT).connect(this.gTs).connect(this.esp);
    // válvula de descarga: soplido que cae de tono, con aleteo
    this.bpV = filtro(ctx, 'bandpass', 3000, 1.6); this.gV = g();
    const oV = osc('sine', 21); this.gVa = g();
    com.blanco.connect(this.bpV).connect(this.gV).connect(this.esp);
    oV.connect(this.gVa).connect(this.gV.gain);
    // petardeo: dos voces de ruido que se turnan
    this.pet = [0, 1].map(() => { const bp = filtro(ctx, 'bandpass', 800, 1.4), gg = g(); com.blanco.connect(bp).connect(gg).connect(this.esp); return { bp, g: gg }; });
    this.iPet = 0;
    // golpe mecánico del cambio
    this.oG = osc('sine', 80); this.gG = g();
    this.oG.connect(this.gG).connect(this.esp);
    // nitro: soplido (ruido agudo), silbido (banda muy estrecha que sube), empuje (rumor grave con resonancia) y el
    // «fuuush» de arranque (ruido que cae de tono)
    this.bpN = filtro(ctx, 'bandpass', 5000, 0.9); this.gN = g();
    this.bpNs = filtro(ctx, 'bandpass', 2800, 16); this.gNs = g();
    this.lpNe = filtro(ctx, 'lowpass', 110, 1.6); this.gNe = g();
    this.bpNf = filtro(ctx, 'bandpass', 5000, 1.1); this.gNf = g();
    com.blanco.connect(this.bpN).connect(this.gN).connect(this.esp);
    com.blanco.connect(this.bpNs).connect(this.gNs).connect(this.esp);
    com.rosa.connect(this.lpNe).connect(this.gNe).connect(this.esp);
    com.blanco.connect(this.bpNf).connect(this.gNf).connect(this.esp);
    const jN = g(60); com.rapida.connect(jN).connect(this.bpNs.frequency);
    for (const n of o) n.start();
    // parámetros con memoria
    const P = (p, v) => new Par(p, v);
    this.p = {
      fC: P(this.oC.frequency, 8), fR: P(this.oR.frequency, 8), gC: P(this.gC.gain, 0), gR: P(this.gR.gain, 0), emp: P(this.emp.gain, 0.2),
      lp: P(this.lp.frequency, 1000), lp2: P(this.lp2.frequency, 1000), des: P(this.des.gain, 0), niv: P(this.niv.gain, 0), esp: P(this.esp.gain, 0), bpR: P(this.bpR.frequency, 800), ru: P(this.gRu.gain, 0),
      jit: P(this.jit.gain, 0), vai: P(this.vai.gain, 0), bur: P(this.bur.gain, 0), cor: P(this.cor.gain, 1), limA: P(this.limA.gain, 0),
      limD: P(this.limD.gain, 0), fT: P(this.oT.frequency, 2000), gT: P(this.gT.gain, 0), bpT: P(this.bpT.frequency, 2000), gTs: P(this.gTs.gain, 0),
      gN: P(this.gN.gain, 0), bpN: P(this.bpN.frequency, 5000), gNs: P(this.gNs.gain, 0), bpNs: P(this.bpNs.frequency, 2800), gNe: P(this.gNe.gain, 0), fN: P(this.fN.gain, 0),
    };
    this.rnd = azar(99);
    this.e = { gan: 1, pan: 0, doppler: 1, d: 0, frente: 1 };
    this.coche = null; this.def = null;
    this.reinicia();
  }
  reinicia() { this.marcha = null; this.corte = 0; this.carga = 0; this.cargaAlta = 0; this.petardeo = 0; this.soplo = 0; this.tGas = -9; this.tDescarga = -9; this.tPet = -9; this.nit = envNitro(this.nit); }
  // pone el motor de un coche: tablas, resonancias, saturación
  configura(coche) {
    const d = this.def = defDe(coche), T = tablasMotor(this.ctx, coche), spec = carById(coche);
    this.coche = coche; this.idle = spec.engine.idle; this.redline = spec.engine.redline;
    this.oC.setPeriodicWave(T.carga.onda); this.oR.setPeriodicWave(T.ret.onda);
    this.kC = 1 / T.carga.rms; this.kR = 0.85 / T.ret.rms;   // las dos tablas, al mismo valor eficaz
    d.formantes.forEach(([f, q, db], i) => { const b = this.f[i]; b.frequency.value = f; b.Q.value = q; b.gain.value = db; });
    this.sat.curve = curvaSaturar(3, 2049, d.asim);
    this.reinicia();
  }
  // c = datos del coche en este fotograma; oy = oyente
  frame(t, dt, c, oy) {
    const d = this.def, p = this.p, e = espacial(oy, c.x, c.y, c.z, c.vx, c.vz, 160, this.e);
    const red = c.redline || this.redline, rpm = clamp(c.rpm || this.idle, 300, red * 1.08), rn = rpm / red, gas = clamp(c.gas || 0, 0, 1);
    // con la cámara pegada al coche no hay distancia, paneo ni Doppler; de lejos (repetición), sí
    const k = paso(14, 32, e.d), dop = 1 + (e.doppler - 1) * k;
    if (this.marcha !== c.marcha) {
      if (this.marcha !== null && c.marcha > 0 && this.marcha > 0 && (c.kmh || 0) > 6) this.cambia(t, c.marcha > this.marcha, rn);
      this.marcha = c.marcha;
    }
    this.corte = Math.max(0, this.corte - dt);
    const ral = 1 - paso(this.idle * 1.25, this.idle * 2.2, rpm);            // 1 al ralentí
    const obj = this.corte > 0 ? 0 : Math.max(gas, 0.22 * ral);
    this.carga += (obj - this.carga) * Math.min(1, dt * (obj > this.carga ? 28 : 14));
    const L = this.carga, lim = rpm >= red - 50 && gas > 0.35;
    // nitro: E = cuánto suena (entra en unos 60 ms, sale en unos 250)
    const ni = this.nit, E = sigueNitro(ni, c.nitro, dt);
    if (ni.arranca) this.fuuush(t, 1);
    if (ni.corta) for (let i = 0, n = 2 + (this.rnd() * 2 | 0); i < n; i++) this.petardo(t + 0.03 + i * (0.05 + 0.04 * this.rnd()), 0.5 + 0.4 * this.rnd());

    const f = rpm / 120 * dop;
    p.fC.a(f, t, 0.016); p.fR.a(f, t, 0.016);
    p.gC.a(Math.pow(L, 0.7) * this.kC, t, 0.012);
    p.gR.a(Math.pow(1 - L, 1.3) * this.kR, t, 0.012);
    p.emp.a(lerp(d.empuje[0], d.empuje[1], L) * (1 + 0.25 * E), t, 0.02);
    // (con nitro el motor se abre de agudos y se llena)
    const fc = lerp(lerp(d.tono[0], d.tono[1], rn), lerp(d.tono[2], d.tono[3], rn), Math.pow(L, 1.4)) * (1 + 0.3 * E);
    p.lp.a(fc, t, 0.02); p.lp2.a(fc, t, 0.02);
    p.des.a(0.14 * this.kC * Math.pow(L, 0.7), t, 0.05);
    p.niv.a(d.nivel * (0.6 + 0.4 * L) * (0.5 + 0.5 * Math.pow(rn, 0.8)) * (1 - 0.08 * E), t, 0.02);     // (más lleno, no más alto: el pico no sube)
    p.esp.a(Math.min(1, e.gan / GAN14), t, 0.05);
    this.pan.pan.a(e.pan * k, t, 0.05);
    p.bpR.a(lerp(d.ruidoF[0], d.ruidoF[1], rn), t, 0.05);
    p.ru.a(d.ruido * (0.08 + 0.92 * L * L) * (0.3 + 0.7 * rn) * (1 + 0.6 * E), t, 0.02);
    p.jit.a(d.temblor * (1 + 1.4 * (1 - L)), t, 0.05);
    p.vai.a(20 * ral, t, 0.1);
    p.bur.a(d.gorgoteo * this.kR * (1 - L) * (1 - L) * paso(0.25, 0.55, rn), t, 0.05);
    p.cor.a(lim ? 0.6 : 1, t, 0.008); p.limA.a(lim ? 0.4 : 0, t, 0.008); p.limD.a(lim ? 22 : 0, t, 0.008);

    if (E > 0 || p.gN.v !== 0) {
      p.gN.a(1.15 * E, t, 0.012); p.gNs.a(7 * E, t, 0.012); p.gNe.a(0.9 * E, t, 0.02); p.fN.a(4 * E, t, 0.03);
      p.bpN.a((5000 + 1600 * ni.calor) * dop, t, 0.05); p.bpNs.a((2700 + 700 * ni.calor) * dop, t, 0.05);
    }
    // turbo: la presión sube con calma y cae deprisa
    if (d.turbo) {
      const quiere = this.corte > 0 ? 0 : gas * paso(0.22, 0.5, rn);
      this.soplo += (quiere - this.soplo) * Math.min(1, dt * (quiere > this.soplo ? 2.4 : 7));
      const s = this.soplo, ft = lerp(d.turbo.f[0], d.turbo.f[1], Math.pow(s, 0.6)) * dop;
      p.fT.a(ft, t, 0.03); p.bpT.a(ft * 0.92, t, 0.03);
      p.gT.a(d.turbo.nivel * s * s, t, 0.03); p.gTs.a(d.turbo.nivel * 3 * Math.pow(s, 1.5), t, 0.03);
      if (gas > 0.5) this.tGas = t;
      else if (gas < 0.15 && t - this.tGas < 0.15 && s > 0.4) this.descarga(t, s);
    } else if (p.gT.v !== 0) { p.gT.a(0, t, 0.03); p.gTs.a(0, t, 0.03); }

    // petardeo: al soltar gas viniendo de carga y alto de vueltas, unos cuantos estampidos a destiempo
    const pt = d.petardeo;
    if (gas > 0.5) this.cargaAlta = Math.min(1, this.cargaAlta + dt * 2.5); else if (gas > 0.08) this.cargaAlta = Math.max(0, this.cargaAlta - dt);
    if (gas < 0.08 && this.cargaAlta > 0.4 && rn > pt.desde) { this.petardeo = pt.dura * (0.5 + this.rnd()) * this.cargaAlta; this.cargaAlta = 0; }
    if (this.petardeo > 0) {
      this.petardeo -= dt;
      if (gas > 0.2 || rn < pt.desde * 0.7) this.petardeo = 0;
      else if (this.rnd() < pt.ritmo * dt && t - this.tPet > 0.035) this.petardo(t + this.rnd() * dt, 0.45 + 0.55 * this.rnd());
    }
  }
  // cambio de marcha: un instante sin carga, el golpe de la caja y, si hay turbo soplando, la descarga
  cambia(t, sube, rn) {
    const d = this.def, fuerte = this.carga > 0.6;
    this.corte = sube ? d.cambio : d.cambio * 0.6;
    this.golpeCaja(t, sube ? 0.5 : 0.35);
    if (d.turbo && this.soplo > 0.4) this.descarga(t, this.soplo);
    else if (sube && fuerte && rn > 0.6 && this.rnd() < 0.7) this.petardo(t + 0.04, 0.8);
  }
  petardo(t, fuerza) {
    const d = this.def.petardeo, v = this.pet[this.iPet ^= 1], gg = v.g.gain, a = fuerza * d.fuerza * 5;
    this.tPet = t;
    v.bp.frequency.setValueAtTime(lerp(d.f[0], d.f[1], this.rnd()), t);
    gg.cancelScheduledValues(t); gg.setValueAtTime(0, t); gg.linearRampToValueAtTime(a, t + 0.0015); gg.setTargetAtTime(0, t + 0.0015, lerp(0.01, 0.028, this.rnd()));
  }
  descarga(t, fuerza) {
    if (t - this.tDescarga < 0.3) return;
    this.tDescarga = t; this.tGas = -9; this.soplo *= 0.3;
    const f = this.bpV.frequency, gg = this.gV.gain, m = this.gVa.gain, a = 0.42 * fuerza;
    f.cancelScheduledValues(t); f.setValueAtTime(4400, t); f.exponentialRampToValueAtTime(1500, t + 0.3);
    gg.cancelScheduledValues(t); gg.setValueAtTime(0, t); gg.linearRampToValueAtTime(a, t + 0.012); gg.setTargetAtTime(0, t + 0.05, 0.1);
    m.cancelScheduledValues(t); m.setValueAtTime(0, t); m.linearRampToValueAtTime(a * 0.75, t + 0.05); m.setTargetAtTime(0, t + 0.09, 0.11);
  }
  // el arranque del nitro: un soplido que cae de tono
  fuuush(t, a) {
    const f = this.bpNf.frequency, gg = this.gNf.gain;
    f.cancelScheduledValues(t); f.setValueAtTime(7500, t); f.exponentialRampToValueAtTime(1700, t + 0.3);
    gg.cancelScheduledValues(t); gg.setValueAtTime(0, t); gg.linearRampToValueAtTime(0.5 * a, t + 0.018); gg.setTargetAtTime(0, t + 0.05, 0.085);
  }
  golpeCaja(t, a) {
    const f = this.oG.frequency, gg = this.gG.gain;
    f.cancelScheduledValues(t); f.setValueAtTime(125, t); f.exponentialRampToValueAtTime(55, t + 0.06);
    gg.cancelScheduledValues(t); gg.setValueAtTime(0, t); gg.linearRampToValueAtTime(a * 0.22, t + 0.004); gg.setTargetAtTime(0, t + 0.004, 0.028);
  }
  calla(t) { this.p.esp.a(0, t, 0.05); }
  destruye() { for (const n of this.osc) { try { n.stop(); } catch (_) {} n.disconnect(); } this.pan.nodo.disconnect(); }
}

// ---- la voz barata: los demás coches ---------------------------------------------------------------------------
export class MotorSimple {
  constructor(ctx, com, salida) {
    this.ctx = ctx;
    this.o = ctx.createOscillator(); this.o.frequency.value = 10;
    this.fm = filtro(ctx, 'peaking', 500, 1, 5);
    this.lp = filtro(ctx, 'lowpass', 1000, 0.9);
    this.g = ctx.createGain(); this.g.gain.value = 0;
    this.pan = paneo(ctx);
    const jit = ctx.createGain(); jit.gain.value = 12;
    com.rapida.connect(jit).connect(this.o.detune);
    this.o.connect(this.fm).connect(this.lp).connect(this.g).connect(this.pan.nodo).connect(salida);
    // nitro del rival: solo el soplido, con su distancia y su paneo
    this.bpN = filtro(ctx, 'bandpass', 3800, 0.7); this.gN = ctx.createGain(); this.gN.gain.value = 0;
    this.toma = com.blanco; com.blanco.connect(this.bpN).connect(this.gN).connect(this.pan.nodo);
    this.o.start();
    this.p = { f: new Par(this.o.frequency, 10), lp: new Par(this.lp.frequency, 1000), g: new Par(this.g.gain, 0), gN: new Par(this.gN.gain, 0) };
    this.nit = envNitro();
    this.e = { gan: 0, pan: 0, doppler: 1, d: 0, frente: 1 };
    this.id = null; this.coche = null; this.visto = 0; this.libre = -9; this.fase = Math.random();
  }
  configura(coche) {
    const d = this.def = defDe(coche), T = tablasMotor(this.ctx, coche), spec = carById(coche);
    this.coche = coche; this.idle = spec.engine.idle; this.redline = spec.engine.redline;
    this.o.setPeriodicWave(T.lejos.onda); this.k = 0.3 / T.lejos.rms;
    const [f, q, db] = d.formantes[1];
    this.fm.frequency.value = f; this.fm.Q.value = q; this.fm.gain.value = db;
    this.reinicia();
  }
  reinicia() { this.marcha = null; this.corte = 0; this.carga = 0; envNitro(this.nit); }
  frame(t, dt, c, oy, lejos) {
    const d = this.def, p = this.p, e = espacial(oy, c.x, c.y, c.z, c.vx, c.vz, lejos, this.e);
    const red = c.redline || this.redline, rpm = clamp(c.rpm || this.idle, 300, red * 1.08), rn = rpm / red, gas = clamp(c.gas || 0, 0, 1);
    if (this.marcha !== c.marcha) { if (this.marcha !== null && c.marcha > 0 && this.marcha > 0) this.corte = d.cambio; this.marcha = c.marcha; }
    this.corte = Math.max(0, this.corte - dt);
    const ral = 1 - paso(this.idle * 1.25, this.idle * 2.2, rpm);
    let obj = this.corte > 0 ? 0 : Math.max(gas, 0.22 * ral);
    if (rpm >= red - 50 && gas > 0.35 && (t * F_LIM + this.fase) % 1 < 0.5) obj = 0;       // corte de inyección, a ojo
    this.carga += (obj - this.carga) * Math.min(1, dt * (obj > this.carga ? 28 : 14));
    const L = this.carga, E = sigueNitro(this.nit, c.nitro, dt);
    p.f.a(rpm / 120 * e.doppler, t, 0.02);
    // de lejos llegan menos agudos; con nitro, el motor se abre
    p.lp.a(lerp(lerp(d.tono[0], d.tono[1], rn), lerp(d.tono[2], d.tono[3], rn), Math.pow(L, 1.4)) * (1 - 0.55 * paso(8, lejos, e.d)) * (1 + 0.35 * E), t, 0.03);
    p.g.a(d.nivel * this.k * (0.3 + 0.7 * Math.pow(L, 0.8)) * (0.5 + 0.5 * Math.pow(rn, 0.8)) * (1 + 0.15 * E) * e.gan, t, 0.03);
    p.gN.a(0.45 * E * e.gan, t, 0.015);
    this.pan.pan.a(e.pan, t, 0.04);
  }
  calla(t) { this.p.g.a(0, t, 0.05); this.p.gN.a(0, t, 0.05); }
  destruye() { try { this.o.stop(); } catch (_) {} this.o.disconnect(); try { this.toma.disconnect(this.bpN); } catch (_) {} this.pan.nodo.disconnect(); }
}

// ---- todos los motores de la carrera ---------------------------------------------------------------------------
const MAX_SIMPLES = 8, LEJOS = 120;
export class Motores {
  constructor(ctx, com, salida) {
    this.ctx = ctx; this.com = com; this.salida = salida;
    this.rico = null; this.simples = []; this.porId = new Map(); this.gen = 0; this.cola = []; this.oy = null;
    this.cerca = (a, b) => { const o = this.oy; return ((a.x - o.x) ** 2 + (a.z - o.z) ** 2) - ((b.x - o.x) ** 2 + (b.z - o.z) ** 2); };
  }
  frame(t, dt, oy, coches) {
    const gen = ++this.gen, cola = this.cola;
    let yo = null;
    cola.length = 0;
    for (let i = 0; i < coches.length; i++) { const c = coches[i]; if (c.yo && !yo) yo = c; else cola.push(c); }
    // el jugador
    if (yo) {
      if (!this.rico) this.rico = new MotorRico(this.ctx, this.com, this.salida);
      if (this.rico.coche !== yo.coche) this.rico.configura(yo.coche);
      this.rico.frame(t, dt, yo, oy);
      this.rico.suena = true;
    } else if (this.rico && this.rico.suena) { this.rico.calla(t); this.rico.suena = false; this.rico.reinicia(); }
    // los demás: si no caben, los más cercanos
    if (cola.length > MAX_SIMPLES) { this.oy = oy; cola.sort(this.cerca); cola.length = MAX_SIMPLES; }
    for (let i = 0; i < cola.length; i++) {
      const c = cola[i];
      let v = this.porId.get(c.id);
      if (!v) {
        v = this.libre(t);
        if (!v) continue;
        v.id = c.id; this.porId.set(c.id, v);
        if (v.coche !== c.coche) v.configura(c.coche); else v.reinicia();
      } else if (v.coche !== c.coche) v.configura(c.coche);
      v.visto = gen;
      v.frame(t, dt, c, oy, LEJOS);
    }
    // los que ya no vienen se apagan con un fundido corto y su voz queda libre
    for (let i = 0; i < this.simples.length; i++) {
      const v = this.simples[i];
      if (v.id !== null && v.visto !== gen) { v.calla(t); this.porId.delete(v.id); v.id = null; v.libre = t + 0.25; }
    }
  }
  libre(t) {                                                 // la voz que lleva más tiempo callada (o una nueva)
    let m = null;
    for (const v of this.simples) if (v.id === null && (!m || v.libre < m.libre)) m = v;
    if (m && (m.libre <= t || this.simples.length >= MAX_SIMPLES)) return m;
    if (this.simples.length < MAX_SIMPLES) { const v = new MotorSimple(this.ctx, this.com, this.salida); this.simples.push(v); return v; }
    return m;
  }
  silencio(t) {
    if (this.rico) { this.rico.calla(t); this.rico.suena = false; this.rico.reinicia(); }
    for (const v of this.simples) { if (v.id !== null) { v.calla(t); v.id = null; v.libre = t + 0.25; } }
    this.porId.clear();
  }
  destruye() { if (this.rico) this.rico.destruye(); for (const v of this.simples) v.destruye(); this.simples.length = 0; this.rico = null; this.porId.clear(); }
}
