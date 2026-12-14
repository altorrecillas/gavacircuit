// Pruebas de giro y derrape en llano (sin mapa): cuánto sitio hace falta para dar un giro de 90° llegando a cada
// velocidad, con agarre y derrapando, cuánto se cruza el coche, cuánta velocidad pierde y si sale del derrape recto y
// sin latigazo. Sirve para ajustar DRIFT y GRIP (game/vehicle.js) con números en vez de a ojo.
//   node --import ./tools/test/three-hook.mjs tools/test/derrape.mjs [coche|todos] [--traza]
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Statics } from '../../src/world/collision.js';

const flat = { kind: 0, height() { this.kind = 0; return 0; }, normal(x, z, o) { return o.set(0, 1, 0); } };
const statics = new Statics(new Float32Array([1e4, 1e4, 1e4 + 1, 1e4, 0, 3, 0, 3]), new Float32Array(0), new Float32Array(0));
const args = process.argv.slice(2), only = args.find((a) => !a.startsWith('--')), traza = args.includes('--traza');
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), deg = 180 / Math.PI;
let fallos = 0;

// lanza el coche a `kmh` y hace un giro a la derecha: `modo` = 'agarre' (solo volante, soltando gas), 'freno' (toque de
// freno + volante: conducción «Derrape»), 'mano' (freno de mano + volante). El volante se suelta cuando el rumbo de la
// velocidad ha girado `giro` grados. Devuelve lo que ha hecho falta.
function curva(spec, kmh, modo, giro = 90, assist = { brake: true }) {
  const v = new Vehicle(spec, flat, statics); v.assist = assist; v.place(0, 0, 0);
  let guard = 0; while (v.kmh < kmh && guard++ < 6000) v.step({ throttle: 1, steer: 0 });
  const x0 = v.pos.x, z0 = v.pos.z, v0 = v.kmh;
  let t = 0, tGiro = null, xG = 0, zG = 0, vG = 0, cruzMax = 0, vMin = v0, tRecto = null, cruzTras = 0, vueltas = 0, soltado = null, hPrev = v.heading, girado = 0, fuera = false;
  const log = [];
  while (t < 9) {
    const curso = Math.atan2(v.vel.z, v.vel.x);
    let ctl;
    if (soltado === null) {
      const steer = Math.min(1, t * 6);
      if (modo === 'agarre') ctl = { steer, throttle: v.kmh > kmh * 0.75 ? 0.3 : 0.7 };
      else if (modo === 'freno') ctl = { steer, brake: t < 0.3 ? 1 : 0, throttle: t < 0.3 ? 0 : 1 };
      else ctl = { steer, handbrake: t < 0.3, throttle: 1 };
      if (curso >= giro / deg * 0.97) { soltado = t; tGiro = t; xG = v.pos.x - x0; zG = v.pos.z - z0; vG = v.kmh; }
    } else ctl = { steer: 0, throttle: 1 };
    v.step(ctl); t += STEP;
    girado += wrap(v.heading - hPrev); hPrev = v.heading;
    const cruz = Math.abs(v.driftAng);
    if (soltado === null) { cruzMax = Math.max(cruzMax, cruz); vMin = Math.min(vMin, v.kmh); }
    else {
      const dt = t - soltado;
      if (dt > 0.15) cruzTras = Math.max(cruzTras, Math.abs(wrap(v.heading - giro / deg)) > 0 ? cruz : 0);
      if (tRecto === null && dt > 0.2 && cruz < 0.05 && Math.abs(v.ang.y) < 0.15) tRecto = dt;
      if (tRecto !== null && cruz > 0.2) fuera = true;                    // latigazo después de haberse enderezado
    }
    if (Math.abs(girado) > 4.2) vueltas = 1;                                // trompo
    if (traza && Math.round(t / STEP) % 12 === 0) log.push(`${t.toFixed(2)} v ${v.kmh.toFixed(0)} cruz ${(v.driftAng * deg).toFixed(0)}° vol ${(v.steerAngle * deg).toFixed(0)}° D ${v.drift.toFixed(2)} gLat ${v.gLat.toFixed(2)}`);
  }
  return { v0, tGiro, xG, zG, vG, cruzMax: cruzMax * deg, vMin, tRecto, fuera, vueltas, vFin: v.kmh, rumboFin: wrap(v.heading) * deg, log };
}

for (const spec of CARS) {
  if (only && only !== 'todos' && spec.id !== only) continue;
  console.log(`\n== ${spec.nombre} (${spec.traccion.toLowerCase()})`);
  for (const kmh of [60, 90, 120, 160]) {
    const base = curva(spec, kmh, 'agarre', 90, null), a = curva(spec, kmh, 'agarre'), f = curva(spec, kmh, 'freno'), m = curva(spec, kmh, 'mano');
    const fila = (n, r) => r.tGiro === null ? `  ${n.padEnd(22)} no llega a girar 90°` + (r.vueltas ? ' (trompo)' : '') :
      `  ${n.padEnd(22)} 90° en ${r.tGiro.toFixed(2)} s · avanza ${r.xG.toFixed(0)} m y se abre ${r.zG.toFixed(0)} m · sale a ${r.vG.toFixed(0)} km/h · cruzado hasta ${r.cruzMax.toFixed(0)}° · recto en ${r.tRecto === null ? 'NO' : r.tRecto.toFixed(2) + ' s'}${r.fuera ? ' · LATIGAZO' : ''}${r.vueltas ? ' · TROMPO' : ''}`;
    console.log(` a ${kmh} km/h`);
    console.log(fila('rival (sin ayudas)', base)); console.log(fila('jugador, agarre', a)); console.log(fila('jugador, freno+volante', f)); console.log(fila('jugador, freno de mano', m));
    if (traza) console.log(f.log.join('\n'));
    for (const [n, r] of [['agarre', a], ['freno', f], ['mano', m]]) {
      if (r.vueltas) { fallos++; console.log(`  FALLA ${n}: trompo`); }
      if (r.tGiro !== null && (r.tRecto === null || r.tRecto > 1.6)) { fallos++; console.log(`  FALLA ${n}: no se endereza al soltar`); }
      if (r.fuera) { fallos++; console.log(`  FALLA ${n}: latigazo al salir`); }
    }
    if (f.tGiro !== null && a.tGiro !== null && kmh >= 90 && !(f.xG < a.xG * 0.97)) { fallos++; console.log('  FALLA: derrapar no cierra la curva más que ir agarrado'); }
    if (f.tGiro !== null && !(f.cruzMax > 12)) { fallos++; console.log('  FALLA: el coche casi no se cruza'); }
  }
  // un derrape largo sostenido 4 s a 110: ángulo estable y velocidad
  const v = new Vehicle(spec, flat, statics); v.assist = { brake: true }; v.place(0, 0, 0);
  let g = 0; while (v.kmh < 110 && g++ < 6000) v.step({ throttle: 1 });
  let t = 0, mn = Infinity, mx = 0, s = 0, n = 0;
  while (t < 4) { v.step({ steer: 1, brake: t < 0.25 ? 1 : 0, throttle: t < 0.25 ? 0 : 1 }); t += STEP; if (t > 1.2) { const c = Math.abs(v.driftAng) * deg; mn = Math.min(mn, c); mx = Math.max(mx, c); s += c; n++; } }
  console.log(` derrape sostenido 4 s desde 110 km/h: cruzado ${(s / n).toFixed(0)}° (entre ${mn.toFixed(0)}° y ${mx.toFixed(0)}°), acaba a ${v.kmh.toFixed(0)} km/h, nitro ${(v.nitro * 100).toFixed(0)} %`);
  if (mx - mn > 16 || s / n < 15) { fallos++; console.log('  FALLA: el ángulo del derrape sostenido no es estable'); }
  // sin tocar el freno ni el freno de mano no hay derrape asistido
  const w = new Vehicle(spec, flat, statics); w.assist = { brake: false }; w.place(0, 0, 0);
  g = 0; while (w.kmh < 110 && g++ < 6000) w.step({ throttle: 1 });
  let dMax = 0; t = 0; while (t < 2) { w.step({ steer: 1, brake: t < 0.3 ? 1 : 0, throttle: 0.5 }); t += STEP; dMax = Math.max(dMax, w.drift); }
  if (dMax > 0) { fallos++; console.log('  FALLA: en conducción «Agarre» el freno no debe iniciar el derrape'); }
}
console.log(fallos ? `\nFALLAN ${fallos}` : '\ntodo bien');
process.exit(fallos ? 1 : 0);
