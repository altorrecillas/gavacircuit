// Traza fina de un tramo de una vuelta del piloto automático: lo que manda el piloto y lo que hace el coche, cada 0,05 s.
//   node --import ./tools/test/three-hook.mjs tools/test/traza_fina.mjs <circuito> <coche> <desde s> <hasta s> [paso=0.05]
import { cargarMapa, pistas } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { carById } from '../../src/game/cars.js';
const [id, coche = 'urbano', t0 = '0', t1 = '10', paso = '0.05'] = process.argv.slice(2);
const { statics, ground } = await cargarMapa({ despeje: true });
const track = new Track(pistas().find((p) => p.id === id)), spec = carById(coche);
statics.extra = track.barrierSegs();
const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.terrain.heightAt(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
const veh = new Vehicle(spec, ground, statics), drv = new Driver(track, spec, { free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1) });
veh.place(track.grid[0].x, track.grid[0].z, track.grid[0].h);
let t = 0, k = 0; const cada = Math.max(1, Math.round(+paso / STEP));
console.log('   t     km/h  plan  gas freno  giro  guiñada deriva   lat  línea  curv·1000  carga del/tras  desliz del/tras  golpes');
while (t < +t1) {
  const c = drv.control(veh, STEP); veh.step(c, STEP); t += STEP; k++;
  const g = veh.impacts.length; veh.impacts.length = 0;
  if (t < +t0 || (k % cada && !g)) continue;
  const i = drv.hint, W = veh.wheels, f = W.filter((w) => w.front), r = W.filter((w) => !w.front);
  const sum = (a, q) => a.reduce((s, w) => s + (w[q] || 0), 0);
  const yaw = veh.ang ? veh.ang.y : 0;
  if (process.env.RUEDAS) { console.log(`${t.toFixed(3)} ${veh.kmh.toFixed(0)} km/h y ${veh.pos.y.toFixed(3)} vy ${veh.vel.y.toFixed(2)} · ` + W.map((w) => `${(w.s * 1000).toFixed(0).padStart(4)} mm ${(w.load / 1000).toFixed(1).padStart(4)} kN`).join(' | ')); continue; }
  console.log(`${t.toFixed(2).padStart(6)} ${veh.kmh.toFixed(0).padStart(5)} ${(drv.v[i] * 3.6).toFixed(0).padStart(5)} ${c.throttle.toFixed(2)} ${c.brake.toFixed(2)} ${(c.angle * 57.3).toFixed(1).padStart(6)} ${(yaw * 57.3).toFixed(0).padStart(6)} ${(veh.slipAngle * 57.3).toFixed(1).padStart(6)} ${drv.lat.toFixed(2).padStart(6)} ${drv.o[i].toFixed(2).padStart(6)} ${(drv.k[i] * 1000).toFixed(1).padStart(7)}   ${(sum(f, 'load') / 1000).toFixed(1)}/${(sum(r, 'load') / 1000).toFixed(1)} kN   ${(sum(f, 'slip') / 2 * 57.3).toFixed(1)}/${(sum(r, 'slip') / 2 * 57.3).toFixed(1)}°  ${g || ''}`);
}
