// Los coches del juego: cuatro deportivos propios, sin marca (assets/models/racecars.min.glb, tools/blender/build_racecars.py).
// Medidas en metros, masas en kg, par en N·m. La física (game/vehicle.js) lee esto tal cual; el menú enseña las
// cuatro barras de «stats», que salen de pruebas en llano (tools/test/fisica.mjs).
const deg = Math.PI / 180;

const BASE = {
  height: 1.35, yawInertia: 0.9, rollK: 0.5, eff: 0.9, shiftTime: 0.16, reverse: 3.3,
  susp: { freqF: 2.1, freqR: 2.2, zeta: 0.6, bump: 0.085, arbF: 14000, arbR: 9000 },
  // C da forma a la curva de agarre lateral: delante cae tras el pico (subvira al pasarse), detrás casi no cae (la
  // trasera avisa y se recupera); couple = cuánto agarre lateral se come la tracción o la frenada
  tyre: { mu: 1.3, B: 11, rearB: 1.1, C: 1.32, rearC: 1.14, rear: 1.05, loadSens: 0.1, couple: 0.6, lockLat: 0.5, rolling: 0.012, offroad: 0.68 },
  tc: 1,
  brakes: { force: 0, bias: 0.62 },
  aero: { cda: 0.66, cla: 0.5, balance: -0.03 },
  steer: { lock: 34 * deg, rate: 2.6 },
};
const car = (o) => {
  const c = { ...BASE, ...o, susp: { ...BASE.susp, ...o.susp }, tyre: { ...BASE.tyre, ...o.tyre }, brakes: { ...BASE.brakes, ...o.brakes },
    aero: { ...BASE.aero, ...o.aero }, steer: { ...BASE.steer, ...o.steer } };
  if (!c.brakes.force) c.brakes.force = c.mass * 9.81 * 1.45;
  if (c.esc === undefined) c.esc = c.drive === 'R' ? 1 : c.drive === 'A' ? 0.6 : 0.35;      // control de estabilidad (0 = sin él)
  return c;
};

export const CARS = [
  car({
    ficha: { cv: 250, punta: 230, cero100: 6.0, peso: 1240, barras: { velocidad: 0.55, aceleracion: 0.6, agarre: 0.62, facilidad: 0.95 } },
    id: 'urbano', nombre: 'Urbano Uno', clase: 'Utilitario de tres puertas', traccion: 'Delantera',
    desc: 'Pequeño, negro y con las ruedas en las esquinas. Perdona errores y es el mejor para aprenderse las calles.',
    mass: 1240, wb: 2.47, trackF: 1.46, trackR: 1.47, wheelR: 0.305, wheelW: 0.185, hl: 1.82, hw: 0.845, cgH: 0.50, cgX: 0.14, height: 1.41,
    drive: 'F',
    engine: { torque: 330, idle: 900, launch: 3600, redline: 7000, braking: 0.1, curve: [[1000, 0.6], [2200, 0.88], [3200, 1], [5200, 0.97], [6400, 0.84], [7000, 0.72]] },
    gears: [3.42, 2.11, 1.48, 1.14, 0.92, 0.76], final: 3.88,
    tyre: { mu: 1.26, rear: 1.07 },
    aero: { cda: 0.98, cla: 0.42 },
    // negro entero (techo y retrovisores incluidos), cristales tintados y llantas de aleación plateadas
    colores: [0x08090b, 0xd21f2b, 0xf4f4f1, 0x1c3f8f, 0x2f9e58, 0xf2b33d],
    color2: 0x08090b, llanta: 0xc6c9ce, llantaPintada: true, pinza: 0x2c2e33, cristal: { color: 0x010203, opacidad: 0.975, reflejo: 0.28 },
  }),
  car({
    ficha: { cv: 390, punta: 265, cero100: 5.2, peso: 1420, barras: { velocidad: 0.72, aceleracion: 0.72, agarre: 0.68, facilidad: 0.6 } },
    id: 'rambla', nombre: 'Rambla GT', clase: 'Gran turismo', traccion: 'Trasera',
    desc: 'Motor delante, empuje detrás. Rápido en recta y con una trasera que hay que respetar.',
    mass: 1420, wb: 2.70, trackF: 1.58, trackR: 1.60, wheelR: 0.335, wheelW: 0.255, hl: 2.26, hw: 0.95, cgH: 0.47, cgX: 0.04, height: 1.27, hoodCam: [0.72, 1.07],
    drive: 'R', tc: 0.9,
    engine: { torque: 470, idle: 850, launch: 3400, redline: 7200, braking: 0.11, curve: [[1000, 0.58], [2400, 0.86], [3800, 1], [5600, 0.98], [6600, 0.88], [7200, 0.76]] },
    gears: [3.30, 2.05, 1.46, 1.13, 0.91, 0.75], final: 3.55,
    tyre: { mu: 1.3, rear: 1.05 },
    aero: { cda: 0.96, cla: 0.55 },
    colores: [0x1d4e89, 0xb81d24, 0xdfe3e6, 0x1b1e22, 0x5c6b73, 0xe0a020],
  }),
  car({
    ficha: { cv: 330, punta: 241, cero100: 4.3, peso: 1300, barras: { velocidad: 0.6, aceleracion: 0.88, agarre: 0.7, facilidad: 0.85 } },
    id: 'garraf', nombre: 'Garraf RS', clase: 'Coupé de tracción total', traccion: 'Total',
    desc: 'Tracción total y suspensión larga. Sale disparado de las curvas y no teme a la tierra.',
    mass: 1300, wb: 2.55, trackF: 1.60, trackR: 1.60, wheelR: 0.335, wheelW: 0.235, hl: 2.13, hw: 0.96, cgH: 0.54, cgX: 0.10, height: 1.33, hoodCam: [0.80, 1.09],
    drive: 'A', frontShare: 0.42,
    engine: { torque: 440, idle: 950, launch: 4200, redline: 7000, braking: 0.1, curve: [[1000, 0.55], [2400, 0.9], [3400, 1], [5200, 0.96], [6300, 0.84], [7000, 0.72]] },
    gears: [3.50, 2.22, 1.58, 1.22, 0.98, 0.80], final: 4.10,
    susp: { freqF: 1.85, freqR: 1.95, zeta: 0.62, bump: 0.12, arbF: 11000, arbR: 8000 },
    tyre: { mu: 1.28, offroad: 0.86, rear: 1.03 },
    aero: { cda: 1.15, cla: 0.6 },
    colores: [0xf4f4f1, 0x1c5fd0, 0xe24a1a, 0x16191d, 0xf2c230, 0x2a7d4f],
  }),
  car({
    ficha: { cv: 605, punta: 315, cero100: 4.4, peso: 1380, barras: { velocidad: 1, aceleracion: 0.9, agarre: 0.95, facilidad: 0.4 } },
    id: 'marina', nombre: 'Marina Hyper', clase: 'Hiperdeportivo', traccion: 'Trasera',
    desc: 'Motor central y carga aerodinámica. El más rápido, y el que menos perdona.',
    mass: 1380, wb: 2.68, trackF: 1.66, trackR: 1.64, wheelR: 0.345, wheelW: 0.285, hl: 2.30, hw: 1.00, cgH: 0.43, cgX: -0.12, height: 1.13, hoodCam: [1.06, 0.91],
    drive: 'R', tc: 0.88,
    engine: { torque: 620, idle: 950, launch: 3800, redline: 8200, braking: 0.12, curve: [[1000, 0.5], [3000, 0.84], [4600, 1], [6600, 0.98], [7600, 0.9], [8200, 0.78]] },
    gears: [3.10, 2.10, 1.56, 1.22, 0.99, 0.82, 0.69], final: 3.60,
    susp: { freqF: 2.5, freqR: 2.6, zeta: 0.65, bump: 0.07, arbF: 20000, arbR: 13000 },
    tyre: { mu: 1.42, rear: 1.06, B: 12.5 },
    aero: { cda: 0.92, cla: 1.5, balance: -0.05 },
    colores: [0xf2b33d, 0xc8102e, 0x10151c, 0xe9ecef, 0x0e7c86, 0x6a3fb5],
  }),
];
export const carById = (id) => CARS.find((c) => c.id === id) || CARS[0];
