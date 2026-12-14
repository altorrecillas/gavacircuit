import { cargarMapa } from './mapa.mjs';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { carById } from '../../src/game/cars.js';
const t0 = performance.now();
const { terrain, statics, ground } = await cargarMapa();
console.log('mapa en', (performance.now() - t0).toFixed(0), 'ms · segmentos', statics.nSeg, 'círculos', statics.nCir, 'cajas', statics.nBox, 'celdas', statics.nx, 'x', statics.nz);
const v = new Vehicle(carById(process.argv[2] || 'urbano'), ground, statics);
v.place(-387.6, -888.4, -0.66);
const t1 = performance.now();
for (let i = 0; i < 120 * 8; i++) { v.step({ throttle: 1 }); if (i % 120 === 119) console.log(`${(i + 1) / 120}s ${v.kmh.toFixed(0)} km/h x ${v.pos.x.toFixed(1)} z ${v.pos.z.toFixed(1)} y+${(v.pos.y - terrain.heightAt(v.pos.x, v.pos.z)).toFixed(2)} inclin ${(v.tilt * 57.3).toFixed(1)} suelo ${v.wheels.map((w) => w.surf).join('')} ruedas ${v.onGround} golpes ${v.impacts.length}`); v.impacts.length = 0; }
console.log('coste por paso', ((performance.now() - t1) / (120 * 8) * 1000).toFixed(1), 'µs');
