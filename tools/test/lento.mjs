// Dónde pierde el tiempo el piloto automático: avanza el coche por el circuito y escribe una línea cada vez que va
// mucho más despacio que su objetivo durante un rato (posición, velocidad, objetivo, superficie y mandos) y cada vez
// que cruza un control por fuera de su ancho (esa vuelta no contaría: en vuelta.mjs sale como una vuelta el doble de larga).
//   node --import ./tools/test/three-hook.mjs tools/test/lento.mjs <circuito> [coche=urbano] [segundos=400]
import { cargarMapa, pistas } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { carById } from '../../src/game/cars.js';
const [id, coche = 'urbano', seg = '400'] = process.argv.slice(2);
const F = (v, n) => (typeof v === 'number' ? v.toFixed(n) : '?');
const { statics, ground } = await cargarMapa({ despeje: true });
const track = new Track(pistas().find((p) => p.id === id)), spec = carById(coche);
statics.extra = track.barrierSegs();
const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.terrain.heightAt(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
const veh = new Vehicle(spec, ground, statics), drv = new Driver(track, spec, { free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1) });
veh.place(track.grid[0].x, track.grid[0].z, track.grid[0].h);
let t = 0, lento = 0, ult = -9, px = veh.pos.x, pz = veh.pos.z, sig = 0, vuelta = 0;
const G = track.gates;
while (t < +seg) {
  const c = drv.control(veh, STEP); veh.step(c, STEP); t += STEP;
  // controles: el que toca, y cualquiera que se cruce por fuera de su ancho (vuelta que no contaría)
  for (let k = 0; k < G.length; k++) {
    const g = G[k], d0 = (px - g.x) * g.dx + (pz - g.z) * g.dz, d1 = (veh.pos.x - g.x) * g.dx + (veh.pos.z - g.z) * g.dz;
    if (!(d0 < 0 && d1 >= 0)) continue;
    const f = d0 / (d0 - d1), cx = px + (veh.pos.x - px) * f, cz = pz + (veh.pos.z - pz) * f, lat = (cx - g.x) * g.dz - (cz - g.z) * g.dx;
    if (Math.abs(lat) > g.half && Math.abs(lat) < g.half + 25) console.log(`${t.toFixed(1)} s · vuelta ${vuelta} · control ${k} de ${G.length} cruzado POR FUERA: a ${lat.toFixed(1)} m del centro (medio ancho ${g.half.toFixed(1)}) en (${cx.toFixed(1)}, ${cz.toFixed(1)}) a ${veh.kmh.toFixed(0)} km/h, suelo ${ground.surface(cx, cz)}`);
    else if (Math.abs(lat) <= g.half && k === sig) { sig = (sig + 1) % G.length; if (k === 0) vuelta++; }
  }
  px = veh.pos.x; pz = veh.pos.z;
  const i = drv.hint, obj = drv.v[i] * 3.6;
  lento = veh.kmh < Math.min(25, obj * 0.4) && t > 5 ? lento + STEP : 0;
  if (lento > 1.5 && t - ult > 2) {
    ult = t;
    console.log(`${t.toFixed(1)} s · punto ${i}/${drv.v.length} (${veh.pos.x.toFixed(1)}, ${veh.pos.z.toFixed(1)}) · ${veh.kmh.toFixed(0)} km/h de ${obj.toFixed(0)} · suelo ${ground.surface(veh.pos.x, veh.pos.z)} · gas ${F(c.throttle, 2)} freno ${F(c.brake, 2)} volante ${F(c.steer, 2)} marcha ${veh.reverse ? 'R' : veh.gear} rpm ${F(veh.rpm, 0)} · lat ${F(drv.lat, 2)} perdido ${F(drv.lost, 1)} inclinación ${F((veh.tilt || 0) * 57.3, 0)}° · estado ${drv.mode || drv.state || ''}`);
  }
}
console.log('fin a', t.toFixed(0), 's');
