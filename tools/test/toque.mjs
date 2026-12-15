// Lo nervioso que es el coche: un toque corto del volante con el teclado (80 y 150 ms) yendo recto, a varias velocidades.
// Cuánto cambia el rumbo, cuánto se desplaza de lado en 1 s, y si luego sigue recto (sin cabecear).
//   node --import ./tools/test/three-hook.mjs tools/test/toque.mjs
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Statics } from '../../src/world/collision.js';
const viejo = process.env.VIEJO;
const rampa = viejo ? (st, tgt, sp, s, dt) => { const f = Math.min(1, Math.abs(sp) / 60), r = (tgt === 0 ? 6.5 : 4.6 - 1.6 * f) * s; return st + Math.max(-r * dt, Math.min(r * dt, tgt - st)); } : (await import('../../src/game/volante.js')).rampaVolante;
const flat = { kind: 0, height() { this.kind = 0; return 0; }, normal(x, z, o) { return o.set(0, 1, 0); } };
const statics = new Statics(new Float32Array([1e4, 1e4, 1e4 + 1, 1e4, 0, 3, 0, 3]), new Float32Array(0), new Float32Array(0));
const G = 57.2958;
for (const spec of CARS) for (const kmh of [60, 100, 160, 200]) {
  const L = [];
  for (const ms of [80, 150]) {
    const v = new Vehicle(spec, flat, statics); v.assist = { brake: true }; v.place(0, 0, 0);
    for (let i = 0; i < 60 / STEP && v.kmh < kmh; i++) v.step({ throttle: 1, brake: 0, steer: 0 });
    const x0 = v.pos.x, h0 = v.heading; let st = 0, pasa = 0, hm = 0, fin = 0;
    for (let t = 0; t < 2; t += STEP) {
      st = rampa(st, t < ms / 1000 ? 1 : 0, v.speed, 1, STEP); v.step({ throttle: 0.6, brake: 0, steer: st }); v.impacts.length = 0;
      hm = Math.max(hm, (v.heading - h0) * G); if (t < 1) pasa = v.pos.z;
      if (t > 1) fin = Math.max(fin, Math.abs(v.ang.y) * G);
    }
    L.push(`${ms} ms: rumbo ${((v.heading - h0) * G).toFixed(1)}° (máx ${hm.toFixed(1)}°), de lado ${pasa.toFixed(2)} m/s, luego ${fin.toFixed(1)}°/s`);
  }
  console.log(`${spec.id} ${kmh}   ${L.join('   |   ')}`);
}
