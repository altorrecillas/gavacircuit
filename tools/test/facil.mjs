// Modo fácil (veh.facil): el coche se lanza a 60 km/h contra farolas, árboles y muros de verdad del mapa. Sin él, la
// farola y el árbol lo paran; con él, pasa a través sin golpe. Los muros y fachadas paran siempre.
//   node --import ./tools/test/three-hook.mjs tools/test/facil.mjs
import { cargarMapa } from './mapa.mjs';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { CIR, SEG } from '../../src/world/collision.js';
const { statics: S, ground } = await cargarMapa({});
let mal = 0;
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); };
const spec = CARS[0], llega = 15;
// sitios con 15 m libres y llanos delante del obstáculo y 8 detrás (para los postes)
const libre = (x0, z0, x1, z1) => { const y = ground.level(x0, z0); for (const d of [-1.2, 0, 1.2]) { const l = Math.hypot(x1 - x0, z1 - z0), nx = -(z1 - z0) / l * d, nz = (x1 - x0) / l * d; if (S.sweep(x0 + nx, z0 + nz, x1 + nx, z1 + nz, y + 0.2, y + 1.3, false) < 1) return false; } return Math.abs(ground.level(x1, z1) - y) < 0.35; };
function postes(tipo, cuantos) {
  const L = [], C = S.cir, n = C.length / 6;
  for (let i = 0; i < n && L.length < cuantos; i += 7) {
    const o = i * 6; if (C[o + 3] !== tipo || C[o + 2] < 0.08) continue;
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, c = Math.cos(a), s = Math.sin(a), x = C[o], z = C[o + 1];
      if (Math.abs(C[o + 4] - ground.level(x, z)) > 0.4) continue;
      if (libre(x - c * (llega + 4), z - s * (llega + 4), x - c * 0.8, z - s * 0.8) && libre(x + c * 0.8, z + s * 0.8, x + c * 9, z + s * 9)) { L.push({ x: x - c * llega, z: z - s * llega, h: a, d: llega }); break; }
    }
  }
  return L;
}
function muros(cuantos) {
  const L = [], G = S.seg, n = G.length / 8;
  for (let i = 0; i < n && L.length < cuantos; i += 211) {
    const o = i * 8; if (G[o + 4] !== SEG.BUILDING && G[o + 4] !== SEG.WALL) continue;
    const ex = G[o + 2] - G[o], ez = G[o + 3] - G[o + 1], l = Math.hypot(ex, ez); if (l < 6) continue;
    const mx = (G[o] + G[o + 2]) / 2, mz = (G[o + 1] + G[o + 3]) / 2;
    for (const s of [1, -1]) { const nx = -ez / l * s, nz = ex / l * s; if (G[o + 6] < ground.level(mx + nx, mz + nz) + 0.3 && G[o + 7] > ground.level(mx + nx, mz + nz) + 1.2 && libre(mx + nx * (llega + 4), mz + nz * (llega + 4), mx + nx * 0.5, mz + nz * 0.5)) { L.push({ x: mx + nx * llega, z: mz + nz * llega, h: Math.atan2(-nz, -nx), d: llega }); break; } }
  }
  return L;
}
function lanza(p, facil) {
  const v = new Vehicle(spec, ground, S); v.assist = { brake: true }; v.facil = facil; v.place(p.x, p.z, p.h);
  v.vel.set(Math.cos(p.h) * 16.7, 0, Math.sin(p.h) * 16.7);
  let golpe = 0, lejos = 0;
  for (let t = 0; t < 1.35; t += STEP) {
    v.step({ throttle: 0.4, brake: 0, steer: 0 });
    for (const im of v.impacts) golpe = Math.max(golpe, im.v); v.impacts.length = 0;
    lejos = Math.max(lejos, (v.pos.x - p.x) * Math.cos(p.h) + (v.pos.z - p.z) * Math.sin(p.h));
    if (lejos > p.d + 5) break;              // (ya ha pasado: lo que haya más allá no cuenta)
  }
  return { golpe, pasa: lejos > p.d + 2.5, kmh: v.kmh };
}
for (const [nombre, L, atraviesa] of [['farolas y semáforos', postes(CIR.POLE, 20), true], ['árboles', postes(CIR.TREE, 20), true], ['muros y fachadas', muros(20), false]]) {
  const a = L.map((p) => lanza(p, false)), b = L.map((p) => lanza(p, true)), n = L.length;
  console.log(`${nombre}: ${n} sitios · normal: pasan ${a.filter((r) => r.pasa).length}, golpes ${a.filter((r) => r.golpe > 2).length} · fácil: pasan ${b.filter((r) => r.pasa).length}, golpes ${b.filter((r) => r.golpe > 2).length}`);
  ok(n >= 8, 'hay sitios suficientes para probarlo');
  ok(a.filter((r) => r.golpe > 2).length >= n * 0.9, 'en normal, golpean');
  if (atraviesa) ok(b.every((r) => r.pasa && r.golpe < 2), 'en modo fácil, el coche pasa a través sin golpe');
  else ok(b.filter((r) => r.golpe > 2).length >= n * 0.9 && !b.some((r) => r.pasa), 'en modo fácil siguen parando el coche');
}
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
process.exitCode = mal ? 1 : 0;
