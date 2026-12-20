// Traza de los segundos anteriores al primer golpe (o a un tiempo dado) de una vuelta del piloto automático.
//   node --import ./tools/test/three-hook.mjs tools/test/traza.mjs <circuito> [coche=urbano] [golpe=1] [segundos=5]
//   Cuentan los golpes de más de 2 m/s; MINV=0 cuenta también los roces (los que suma vuelta.mjs).
import { cargarMapa, pistas, ponPista } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { carById } from '../../src/game/cars.js';
const [id, coche = 'urbano', cual = '1', seg = '5'] = process.argv.slice(2);
const { statics, ground } = await cargarMapa({ despeje: true });
const track = new Track(pistas().find((p) => p.id === id)), spec = carById(coche);
ponPista(track, statics, ground);
const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
const veh = new Vehicle(spec, ground, statics), drv = new Driver(track, spec, { skill: 1, free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });   // como vuelta.mjs
veh.place(track.grid[0].x, track.grid[0].z, track.grid[0].h);
const log = []; let n = 0, t = 0, quieto = 0;
while (t < 900) {
  const c = drv.control(veh, STEP); veh.step(c, STEP); t += STEP;
  if (Math.round(t / STEP) % 30 === 0) {
    const i = drv.hint;
    log.push(`${t.toFixed(2)}s (${veh.pos.x.toFixed(1)}, ${veh.pos.z.toFixed(1)}) ${veh.kmh.toFixed(0)} km/h obj ${(drv.v[i] * 3.6).toFixed(0)} · lat ${drv.lat.toFixed(2)} línea ${drv.o[i].toFixed(2)} ancho ${track.wl[i].toFixed(1)}/${track.wr[i].toFixed(1)} · gas ${c.throttle.toFixed(2)} freno ${c.brake.toFixed(2)} giro ${(c.angle * 57.3).toFixed(1)}° deriva ${(veh.slipAngle * 57.3).toFixed(0)}° suelo ${veh.wheels.map((w) => w.surf).join('')} ruedas ${veh.onGround} y+${(veh.pos.y - ground.terrain.heightAt(veh.pos.x, veh.pos.z)).toFixed(2)}`);
    if (log.length > +seg * 4) log.shift();
  }
  quieto = veh.kmh < 4 && t > 6 ? quieto + STEP : 0;
  if ((quieto > 3 || drv.lost > 3 || veh.flipped > 3) && cual === "atasco") { console.log(`perdido ${drv.lost.toFixed(1)} volcado ${veh.flipped.toFixed(1)} inclinación ${(veh.tilt * 57.3).toFixed(0)}°`); console.log(log.join('\n')); console.log(`ATASCADO en (${veh.pos.x.toFixed(1)}, ${veh.pos.z.toFixed(1)}) a los ${t.toFixed(1)} s`); break; }
  if (veh.impacts.length) { const im = veh.impacts[0]; veh.impacts.length = 0; if (im.v > +(process.env.MINV ?? 2) && ++n >= +cual) { console.log(log.join('\n')); console.log(`GOLPE a ${im.v.toFixed(1)} m/s con tipo ${im.kind} en (${im.x.toFixed(1)}, ${im.z.toFixed(1)}) a los ${t.toFixed(2)} s`); break; } }
}
