// Detalle de un punto de una pista en texto, 1 carácter = 1 m (norte arriba):
//   # sólido (muro, valla, seto, árbol, coche)   a acera   . calzada   P plataforma   , campo   0-9 eje de la pista (decenas de metros)
//   node --import ./tools/test/three-hook.mjs tools/circuitos/detalle.mjs <circuito> <x> <z> [radio=30]
import { cargarMapa, pistas } from '../test/mapa.mjs';
import { Track } from '../../src/game/track.js';
const [id, xs, zs, rs = '30'] = process.argv.slice(2);
const { statics, ground, terrain } = await cargarMapa({ despeje: true });
const d = pistas().find((p) => p.id === id), T = new Track(d), cx = Math.round(+xs), cz = Math.round(+zs), R = +rs;
const eje = new Map();
for (let s = 0; s < T.length; s += 0.5) { const p = T.at(s); eje.set(Math.round(p.x) + ':' + Math.round(p.z), String(Math.floor(s / 10) % 10)); }
const bar = new Set();
for (const b of d.barreras) for (let t = 0; t <= 1; t += 0.05) bar.add(Math.round(b[0] + (b[2] - b[0]) * t) + ':' + Math.round(b[1] + (b[3] - b[1]) * t));
const pt = { x: 0, z: 0 };
console.log(`${id} alrededor de (${cx}, ${cz}); arriba z = ${cz - R}, izquierda x = ${cx - R}`);
for (let z = cz - R; z <= cz + R; z++) {
  let row = '';
  for (let x = cx - R; x <= cx + R; x++) {
    const k = x + ':' + z;
    if (eje.has(k)) { row += eje.get(k); continue; }
    if (bar.has(k)) { row += '='; continue; }
    const h = terrain.heightAt(x, z); pt.x = x; pt.z = z;
    if (statics.pushOut(pt, 0.5, h + 0.3, h + 1.3, false)) { row += '#'; continue; }
    const s = ground.surface(x, z);
    row += s === 0 ? '.' : s === 1 ? 'a' : s === 3 ? 'P' : ',';
  }
  console.log(row);
}
