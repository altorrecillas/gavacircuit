// Pruebas de la física en llano (sin mapa): aceleración, punta, frenada, agarre lateral y que el coche se queda quieto.
//   node --import ./tools/test/three-hook.mjs tools/test/fisica.mjs [coche]
import * as THREE from 'three';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Statics } from '../../src/world/collision.js';

const flat = { kind: 0, height() { this.kind = 0; return 0; }, normal(x, z, o) { return o.set(0, 1, 0); } };
const statics = new Statics(new Float32Array([1e4, 1e4, 1e4 + 1, 1e4, 0, 3, 0, 3]), new Float32Array(0), new Float32Array(0));
const only = process.argv[2];
const clampS = (x) => Math.max(-1, Math.min(1, x));
const run = (v, secs, ctl, each) => { const n = Math.round(secs / STEP); for (let i = 0; i < n; i++) { const c = typeof ctl === 'function' ? ctl(i * STEP) : ctl; v.step(c); if (each && each(i * STEP) === false) return i * STEP; } return secs; };

for (const spec of CARS) {
  if (only && spec.id !== only) continue;
  const out = { coche: spec.id };
  let v = new Vehicle(spec, flat, statics);
  // reposo: 3 s sin tocar nada
  v.place(0, 0, 0); run(v, 3, {});
  out.reposo = `y ${v.pos.y.toFixed(3)} (cg ${spec.cgH}) v ${v.vel.length().toFixed(4)} comp ${v.wheels.map(w => w.comp.toFixed(3)).join('/')}`;
  // 0-100 y 0-200, 400 m
  v = new Vehicle(spec, flat, statics); v.place(0, 0, 0); run(v, 1, { brake: 1 });
  let t100 = null, t200 = null, t400 = null, t = 0;
  run(v, 40, { throttle: 1 }, (tt) => { t = tt; if (t100 === null && v.kmh >= 100) t100 = tt; if (t200 === null && v.kmh >= 200) t200 = tt; if (t400 === null && v.pos.x >= 400) t400 = tt; });
  out['0-100'] = t100?.toFixed(2); out['0-200'] = t200?.toFixed(2); out['400m'] = t400?.toFixed(2);
  run(v, 40, { throttle: 1 });
  out.punta = v.kmh.toFixed(0) + ' km/h en ' + v.gear + 'ª a ' + v.rpm.toFixed(0) + ' rpm';
  out.deriva = `z ${v.pos.z.toFixed(2)} m tras ${(v.pos.x / 1000).toFixed(1)} km`;
  // frenada 100-0
  v = new Vehicle(spec, flat, statics); v.place(0, 0, 0);
  run(v, 30, { throttle: 1 }, () => v.kmh < 100);
  const x0 = v.pos.x; const tb = run(v, 10, { brake: 1 }, () => v.kmh > 1);
  out.frenada = `${(v.pos.x - x0).toFixed(1)} m en ${tb.toFixed(2)} s`;
  // agarre: círculo a velocidad creciente con el volante fijo; g lateral máxima sostenida
  let gmax = 0;
  for (const kmh of [60, 90, 120, 160]) {
    v = new Vehicle(spec, flat, statics); v.place(0, 0, 0);
    run(v, 30, { throttle: 1 }, () => v.kmh < kmh);
    let acc = 0, n = 0, roll = 0;
    run(v, 6, (tt) => ({ throttle: v.kmh < kmh ? 1 : 0.15, steer: Math.min(1, tt * 1.5) }), (tt) => { if (tt > 3) { acc += Math.abs(v.gLat); n++; roll = Math.max(roll, v.tilt); } });
    gmax = Math.max(gmax, acc / n);
    out['g@' + kmh] = (acc / n).toFixed(2) + ` balanceo ${(roll * 57.3).toFixed(1)}°` + (Math.abs(v.slipAngle) > 0.35 ? ' (derrapa ' + (v.slipAngle * 57.3).toFixed(0) + '°)' : '') + ` ${v.kmh.toFixed(0)} km/h`;
  }
  // cambio de carril brusco a 130: ¿se recupera?
  v = new Vehicle(spec, flat, statics); v.place(0, 0, 0);
  run(v, 30, { throttle: 1 }, () => v.kmh < 130);
  let maxSlip = 0;
  run(v, 5, (tt) => ({ throttle: 0.5, steer: tt < 0.5 ? 1 : tt < 1.0 ? -1 : 0 }), () => { maxSlip = Math.max(maxSlip, Math.abs(v.slipAngle)); });
  out.esquiva = `deriva máx ${(maxSlip * 57.3).toFixed(0)}°, al final ${(v.slipAngle * 57.3).toFixed(1)}° a ${v.kmh.toFixed(0)} km/h, inclinación ${(v.tilt * 57.3).toFixed(1)}°`;
  // freno de mano a 80 con volante: debe derrapar
  v = new Vehicle(spec, flat, statics); v.place(0, 0, 0);
  run(v, 30, { throttle: 1 }, () => v.kmh < 80);
  maxSlip = 0;
  run(v, 0.7, { steer: 1, handbrake: true }, () => { maxSlip = Math.max(maxSlip, Math.abs(v.slipAngle)); });
  const s1 = maxSlip; let tRec = null;
  run(v, 4, (tt) => ({ steer: clampS(-v.slipAngle * 3), throttle: 0.6 }), (tt) => { maxSlip = Math.max(maxSlip, Math.abs(v.slipAngle)); if (tRec === null && tt > 0.3 && Math.abs(v.slipAngle) < 0.06) tRec = tt; });
  out.frenoMano = `deriva ${(s1 * 57.3).toFixed(0)}° al soltar, máx ${(maxSlip * 57.3).toFixed(0)}°, recuperado en ${tRec === null ? 'NO' : tRec.toFixed(2) + ' s'} a ${v.kmh.toFixed(0)} km/h`;
  // salida de curva a fondo en 2ª: ¿trompo?
  v = new Vehicle(spec, flat, statics); v.place(0, 0, 0);
  run(v, 30, { throttle: 1 }, () => v.kmh < 55);
  maxSlip = 0;
  run(v, 4, (tt) => ({ throttle: 1, steer: tt < 2 ? 0.8 : 0 }), () => { maxSlip = Math.max(maxSlip, Math.abs(v.slipAngle)); });
  out.salidaAFondo = `deriva máx ${(maxSlip * 57.3).toFixed(0)}°, al final ${(v.slipAngle * 57.3).toFixed(1)}° a ${v.kmh.toFixed(0)} km/h`;
  // marcha atrás
  v = new Vehicle(spec, flat, statics); v.place(0, 0, 0);
  run(v, 3, { brake: 1 });
  out.atras = `${v.kmh.toFixed(0)} km/h (x ${v.pos.x.toFixed(1)})`;
  console.log(JSON.stringify(out, null, 1));
}
