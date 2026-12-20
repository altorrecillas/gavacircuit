// Cuánto y con qué rapidez gira el coche del jugador (con el teclado: el volante de game/input.js), en llano y en seco.
// Por coche y velocidad de entrada, girando a fondo: lo que tarda en girar 45° y 90°, lo que avanza mientras (m: la calle
// que necesita para doblar una esquina), el radio de la curva y si la trasera se va. Con tres maneras de llevar el pedal:
// manteniendo la velocidad, con el gas a fondo (lo normal con teclado o en el móvil) y soltándolo.
//   node --import ./tools/test/three-hook.mjs tools/test/giro.mjs [coche|todos] [json]
//   CHIVATO=1: falla si algún coche se pasa de vueltas (trompo) o no se endereza al soltar el volante
//   GIRO=1.4: con el ajuste «Giro del coche» en ese valor (de serie, 1)
import fs from 'node:fs';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Statics } from '../../src/world/collision.js';
import { rampaVolante } from '../../src/game/volante.js';

const flat = { kind: 0, height() { this.kind = 0; return 0; }, normal(x, z, o) { return o.set(0, 1, 0); } };
const statics = new Statics(new Float32Array([1e4, 1e4, 1e4 + 1, 1e4, 0, 3, 0, 3]), new Float32Array(0), new Float32Array(0));
const [cual = 'todos', json] = process.argv.slice(2);
const G = 57.2958, salida = {};
let mal = 0;
const lanza = (spec, kmh, asistido = true) => {
  const v = new Vehicle(spec, flat, statics); v.assist = asistido ? { brake: true, giro: +process.env.GIRO || 1 } : null; v.place(0, 0, 0);
  for (let i = 0; i < 60 / STEP && v.kmh < kmh; i++) v.step({ throttle: 1, brake: 0, steer: 0 });
  return v;
};
for (const spec of CARS) {
  if (cual !== 'todos' && spec.id !== cual) continue;
  console.log(`\n${spec.id}   entrada   pedal        45°     90°    avance 90°   radio   km/h a 90°  g lat  deriva`);
  for (const kmh of [30, 50, 70, 90, 120, 160, 200]) for (const pedal of ['mantiene', 'a fondo', 'suelta']) {
    const v = lanza(spec, kmh), h0 = v.heading, x0 = v.pos.x, z0 = v.pos.z;
    let st = 0, giro = 0, hPrev = h0, t45 = null, t90 = null, av = null, vel = null, der = 0, gl = 0, n = 0, rMin = 1e9;
    const rumbo = (dt) => { let d = v.heading - hPrev; d = Math.atan2(Math.sin(d), Math.cos(d)); giro += d; hPrev = v.heading; return d / dt; };
    for (let t = 0; t < 12; t += STEP) {
      st = rampaVolante(st, 1, v.speed, 1, STEP);
      v.step({ throttle: pedal === 'a fondo' ? 1 : pedal === 'suelta' ? 0 : v.kmh < kmh ? 1 : 0.1, brake: 0, steer: st });
      v.impacts.length = 0;
      rumbo(STEP);
      der = Math.max(der, Math.abs(v.slipAngle));
      if (t45 === null && giro * G >= 45) t45 = t;
      if (t > 0.35 && t90 === null) { gl += Math.abs(v.gLat); n++; const r = Math.hypot(v.vel.x, v.vel.z) / Math.max(1e-3, Math.abs(v.ang.y)); rMin = Math.min(rMin, r); }
      if (giro * G >= 90) { t90 = t; av = v.pos.x - x0; vel = v.kmh; break; }
    }
    // soltar el volante: se tiene que enderezar solo
    let resto = 0;
    if (t90 !== null) { for (let t = 0; t < 1.5; t += STEP) { st = rampaVolante(st, 0, v.speed, 1, STEP); v.step({ throttle: 0.4, brake: 0, steer: st }); v.impacts.length = 0; } resto = Math.abs(v.ang.y) * G; }
    const trompo = der > 0.6 || resto > 12;
    if (trompo) mal++;
    (salida[spec.id] ||= {})[kmh + '|' + pedal] = { t45, t90, avance: av, radio: rMin, vel, g: gl / Math.max(1, n), deriva: der * G, resto };
    const f = (x, d = 2, w = 6) => (x === null || x > 1e8 ? '—' : x.toFixed(d)).padStart(w);
    console.log(`${''.padEnd(spec.id.length)}   ${String(kmh).padStart(4)}      ${pedal.padEnd(9)} ${f(t45)} s ${f(t90)} s ${f(av, 1)} m   ${f(rMin, 1)} m   ${f(vel, 0, 5)}     ${f(gl / Math.max(1, n))}  ${f(der * G, 0, 4)}°${trompo ? '  ← trompo o no se endereza (' + resto.toFixed(0) + '°/s)' : ''}`);
  }
}
if (json) fs.writeFileSync(json, JSON.stringify(salida));
if (process.env.CHIVATO) { console.log(mal ? `\n${mal} fallos` : '\ntodo bien'); process.exit(mal ? 1 : 0); }
