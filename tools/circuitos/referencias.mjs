// Tiempos de referencia de las medallas (src/game/perfil.js): la vuelta lanzada del piloto automático con su mejor
// habilidad (game/driver.js, skill 1) en cada circuito y con cada coche, sobre el mapa real y sin navegador. En un
// circuito cerrado es la segunda vuelta (la primera sale parada); en un tramo, la pasada entera. Escribe
// src/game/data/referencias.js. Hay que volver a pasarlo cuando cambien los circuitos, los coches o la física.
//   node --import ./tools/test/three-hook.mjs tools/circuitos/referencias.mjs [circuito|todos]
// También guarda k: cuánto más tarda de verdad una vuelta que la suma de distancia / velocidad del plan del piloto
// automático con el que la sesión da la trazada ideal (skill 0,82). Con k, el juego estima la referencia de un
// circuito nuevo que aún no está en la tabla.
import fs from 'node:fs';
import path from 'node:path';
import { cargarMapa, pistas, ponPista, ROOT } from '../test/mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';

const [cual = 'todos'] = process.argv.slice(2);
const OUT = path.join(ROOT, 'src/game/data/referencias.js');
const cfg = fs.readFileSync(path.join(ROOT, 'src/game/config.js'), 'utf8');
const FISICA = (cfg.match(/FISICA = '([^']+)'/) || [])[1] || '?';
const { statics, ground } = await cargarMapa({ despeje: true });
const previo = fs.existsSync(OUT) ? (await import(OUT + '?t=' + Date.now())).REFERENCIAS : null;
const tabla = cual === 'todos' || !previo ? {} : { ...previo.circuitos };
const ks = [];

// suma de distancia / velocidad del plan entre la línea de salida y la meta (lo que estima el juego)
export function tiempoPlan(drv, track) {
  const G = track.gates, n = track.n;
  let i0 = G[0].i, i1 = track.closed ? G[0].i + n : G[G.length - 1].i, t = 0;
  for (let q = i0; q < i1; q++) {
    const a = track.idx(q), b = track.idx(q + 1);
    t += Math.hypot(drv.px[b] - drv.px[a], drv.pz[b] - drv.pz[a]) / Math.max(4, drv.v[a]);
  }
  return t;
}

for (const d of pistas()) {
  if (cual !== 'todos' && d.id !== cual) continue;
  const track = new Track(d);
  ponPista(track, statics, ground);
  const fila = {};
  for (const spec of CARS) {
    const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
    const op = { free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) };
    const veh = new Vehicle(spec, ground, statics), drv = new Driver(track, spec, { skill: 1, ...op });
    const g0 = track.grid[0];
    veh.place(g0.x, g0.z, g0.h);
    const G = track.gates, laps = track.closed ? 2 : 1;
    let t = 0, next = 0, lap = -1, tLap = 0, px = veh.pos.x, pz = veh.pos.z, quiet = 0, resets = 0;
    const times = [];
    while (t < 60 + laps * track.length / 6 && times.length < laps) {
      veh.step(drv.control(veh, STEP), STEP); t += STEP; veh.impacts.length = 0;
      const f = track.crosses(G[next], px, pz, veh.pos.x, veh.pos.z);
      if (f >= 0) {
        const tc = t - STEP * (1 - f);
        if (next === 0 && lap < 0) { lap = 0; tLap = tc; }
        else if (track.closed && next === 0) { times.push(tc - tLap); tLap = tc; lap++; }
        else if (!track.closed && next === G.length - 1) times.push(tc - tLap);
        next = (next + 1) % G.length;
      }
      px = veh.pos.x; pz = veh.pos.z;
      quiet = veh.kmh < 4 ? quiet + STEP : 0;
      if (quiet > 5 || veh.flipped > 3) { resets++; quiet = 0; const p = track.at(drv.s + 12); veh.place(p.x, p.z, Math.atan2(p.tz, p.tx)); drv.hint = -1; }
    }
    if (times.length < laps || resets) { console.log(`FALLA ${d.id} ${spec.id}: ${times.length}/${laps} vueltas, ${resets} recolocaciones (sin referencia)`); continue; }
    const ms = Math.round(times[times.length - 1] * 1000);
    fila[spec.id] = ms;
    // el plan del piloto de la trazada ideal de la sesión (session.js: this.auto, skill 0,82)
    const plan = tiempoPlan(new Driver(track, spec, { skill: 0.82, ...op }), track);
    ks.push(ms / 1000 / plan);
    console.log(`${d.id.padEnd(22)} ${spec.id.padEnd(7)} ${(ms / 1000).toFixed(2).padStart(7)} s · plan ${plan.toFixed(2)} s · k ${(ms / 1000 / plan).toFixed(3)}`);
  }
  tabla[d.id] = fila;
}
// el piloto automático a veces pierde tiempo con un coche en un circuito (un roce, una curva que se le atraganta) y su
// vuelta quedaría como una referencia demasiado fácil: cada coche se compara con lo que suele tardar respecto a los
// demás (la mediana de todos los circuitos) y, si va más de un 1,5 % lento, su referencia es la que le tocaría
const med = (l) => { const a = l.slice().sort((x, y) => x - y); return a.length ? a[(a.length - 1) >> 1] : NaN; };      // (con cuatro, la segunda: con dos vueltas malas la mediana de arriba sería una de ellas)
const ids = CARS.map((c) => c.id), base = ids[0];
const factor = Object.fromEntries(ids.map((c) => [c, med(Object.values(tabla).filter((f) => f[c] && f[base]).map((f) => f[c] / f[base]))]));
for (const [id, f] of Object.entries(tabla)) {
  const b = med(ids.filter((c) => f[c] && factor[c]).map((c) => f[c] / factor[c]));
  for (const c of ids) {
    if (!f[c] || !isFinite(b)) continue;
    const debe = Math.round(b * factor[c]);
    if (f[c] > debe * 1.015) { console.log(`  ${id} ${c}: ${(f[c] / 1000).toFixed(2)} s → ${(debe / 1000).toFixed(2)} s (el automático perdió tiempo)`); f[c] = debe; }
  }
}
console.log('  factor de cada coche: ' + ids.map((c) => `${c} ${factor[c].toFixed(3)}`).join(' · '));
ks.sort((a, b) => a - b);
const k = ks.length ? +ks[ks.length >> 1].toFixed(4) : (previo ? previo.k : 1.1);
const orden = Object.keys(tabla).sort();
const cuerpo = orden.map((id) => `    ${JSON.stringify(id)}: ${JSON.stringify(tabla[id])},`).join('\n');
fs.writeFileSync(OUT, `// Generado por tools/circuitos/referencias.mjs (no se edita a mano): la vuelta lanzada del piloto automático con su
// mejor habilidad, en ms, por circuito y coche. Son la referencia de las medallas (game/perfil.js). k: cuánto más
// tarda una vuelta de verdad que la suma de distancia / velocidad del plan de la trazada ideal (para estimar la
// referencia de un circuito que no esté en la tabla).
export const REFERENCIAS = {
  fisica: ${JSON.stringify(FISICA)},
  fecha: ${JSON.stringify(new Date().toISOString().slice(0, 10))},
  k: ${k},
  circuitos: {
${cuerpo}
  },
};
`);
console.log(`\n${orden.length} circuitos · k ${k} · escrito ${path.relative(ROOT, OUT)}`);
