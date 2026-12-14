// Vueltas de prueba con el piloto automático sobre el mapa real, sin navegador: ¿se puede dar la vuelta a cada
// circuito con cada coche sin quedarse atascado? Da el tiempo por vuelta, la punta, los golpes y dónde se atasca.
//   node --import ./tools/test/three-hook.mjs tools/test/vuelta.mjs [circuito|todos] [coche|todos] [vueltas=2] [habilidad=1]
import { cargarMapa, pistas, ponPista } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';

const [cual = 'todos', coche = 'urbano', nv = '2', hab = '1'] = process.argv.slice(2);
const { statics, ground } = await cargarMapa({ despeje: true });
const fmt = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
let mal = 0;
for (const d of pistas()) {
  if (cual !== 'todos' && d.id !== cual) continue;
  const track = new Track(d);
  ponPista(track, statics, ground);
  for (const spec of CARS) {
    if (coche !== 'todos' && spec.id !== coche) continue;
    const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
    const veh = new Vehicle(spec, ground, statics), drv = new Driver(track, spec, { skill: +hab, free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });
    const g0 = track.grid[0];
    veh.place(g0.x, g0.z, g0.h);
    const laps = track.closed ? +nv : 1, G = track.gates, last = track.closed ? G[0] : G[G.length - 1];
    let t = 0, next = 0, lap = -1, tLap = 0, vmax = 0, golpes = 0, fuerte = 0, atascos = [], resets = 0, quiet = 0, fuera = 0;
    const times = [], donde = new Map();
    let px = veh.pos.x, pz = veh.pos.z;
    const limit = 60 + laps * track.length / 6;
    while (t < limit && times.length < laps) {
      const ctl = drv.control(veh, STEP);
      veh.step(ctl, STEP); t += STEP;
      for (const im of veh.impacts) {
        golpes++; if (im.v > 6) fuerte++;
        if (process.env.DONDE) { const k = `${(Math.round(im.x / 6) * 6)},${(Math.round(im.z / 6) * 6)} tipo ${im.kind}`; donde.set(k, (donde.get(k) || 0) + 1); }
      }
      veh.impacts.length = 0;
      vmax = Math.max(vmax, veh.kmh);
      const k = ground.surface(veh.pos.x, veh.pos.z); if (k === 1 || k === 2) fuera += STEP;
      // controles en orden
      const g = G[next], f = track.crosses(g, px, pz, veh.pos.x, veh.pos.z);
      if (f >= 0) {
        const tc = t - STEP * (1 - f);
        if (next === 0 && lap < 0) { lap = 0; tLap = tc; }
        else if (track.closed && next === 0) { times.push(tc - tLap); tLap = tc; lap++; }
        else if (!track.closed && next === G.length - 1) times.push(tc - tLap);
        next = (next + 1) % G.length;
      }
      px = veh.pos.x; pz = veh.pos.z;
      // atascado más de 5 s o perdido: se anota y se recoloca en el eje
      quiet = veh.kmh < 4 ? quiet + STEP : 0;
      if (quiet > 5 || drv.lost > 3 || veh.flipped > 3) {
        atascos.push(`${veh.pos.x.toFixed(0)},${veh.pos.z.toFixed(0)}`); resets++; quiet = 0;
        const p = track.at(drv.s + 12);
        veh.place(p.x, p.z, Math.atan2(p.tz, p.tx)); drv.hint = -1; drv.stuck = 0; drv.reverse = 0;
        if (resets > 6) break;
      }
    }
    const ok = times.length === laps && resets === 0;
    if (!ok) mal++;
    if (process.env.DONDE) console.log('  golpes en: ' + [...donde].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k} ×${n}`).join(' · '));
    console.log(`${ok ? 'ok  ' : 'FALLA'} ${d.id.padEnd(11)} ${spec.id.padEnd(7)} ${times.map(fmt).join('  ') || 'sin vuelta'} · punta ${vmax.toFixed(0)} km/h · media ${(times.length ? track.length / times[times.length - 1] * 3.6 : 0).toFixed(0)} km/h · golpes ${golpes} (${fuerte} fuertes) · fuera del asfalto ${fuera.toFixed(1)} s` + (atascos.length ? ` · atascado en ${atascos.join('  ')}` : ''));
  }
}
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
