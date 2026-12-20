// ¿Dónde corre menos el piloto automático tras rehacer un circuito? Compara, punto a punto, la velocidad que el piloto
// prevé (su línea dentro del pasillo y lo que le deja el agarre) entre las pistas de una carpeta de antes y las de
// ahora, y dice los tramos donde baja: sirve para ver si un cambio del generador (o del mapa) ha metido una chicane
// donde había una recta. No da vueltas: solo planifica.
//   node --import ./tools/test/three-hook.mjs tools/circuitos/compara_ritmo.mjs <carpeta de pistas de antes> [circuito|todos] [coche=urbano]
//   (la carpeta de antes: p. ej. git worktree, o `git show HEAD:src/game/data/pistas/x.json` volcado a una carpeta)
import fs from 'node:fs';
import path from 'node:path';
import { cargarMapa, pistas, ponPista } from '../test/mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { CARS } from '../../src/game/cars.js';
const [antes, cual = 'todos', coche = 'urbano'] = process.argv.slice(2);
if (!antes) { console.error('falta la carpeta de pistas de antes'); process.exit(2); }
const { statics, ground } = await cargarMapa({ despeje: true });
const spec = CARS.find((c) => c.id === coche) || CARS[0];
const monta = (d) => {
  const track = new Track(d); ponPista(track, statics, ground);
  const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
  const drv = new Driver(track, spec, { skill: 1, free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });
  return { track, drv };
};
let total = 0;
for (const d of pistas()) {
  if (cual !== 'todos' && d.id !== cual) continue;
  const f = path.join(antes, d.id + '.json'); if (!fs.existsSync(f)) { console.log(`${d.id}: no estaba`); continue; }
  const A = monta(JSON.parse(fs.readFileSync(f, 'utf8'))), vA = Float32Array.from(A.drv.v), kA = Float32Array.from(A.drv.k), TA = A.track;
  const xA = Float32Array.from(TA.x), zA = Float32Array.from(TA.z), wlA = Float32Array.from(TA.wl), wrA = Float32Array.from(TA.wr), nA = TA.n;
  const B = monta(d), T = B.track, vB = B.drv.v, kB = B.drv.k;
  const tiempo = (v, n, paso) => { let t = 0; for (let i = 0; i < n; i++) t += paso / Math.max(3, v[i]); return t; };
  const tA = tiempo(vA, nA, TA.length / nA), tB = tiempo(vB, T.n, T.length / T.n);
  // el punto de antes más cercano a cada punto de ahora (buscando cerca del anterior)
  const tramos = []; let j = 0, abierto = null;
  for (let i = 0; i < T.n; i++) {
    let bj = -1, bd = 36;
    for (let q = -12; q <= 12; q++) { const w = ((j + q) % nA + nA) % nA, dd = (xA[w] - T.x[i]) ** 2 + (zA[w] - T.z[i]) ** 2; if (dd < bd) { bd = dd; bj = w; } }
    if (bj < 0) { for (let w = 0; w < nA; w++) { const dd = (xA[w] - T.x[i]) ** 2 + (zA[w] - T.z[i]) ** 2; if (dd < bd) { bd = dd; bj = w; } } }
    if (bj < 0) { abierto = null; continue; }
    j = bj;
    const baja = vB[i] < vA[bj] * 0.85 && vA[bj] - vB[i] > 3;
    if (!baja) { abierto = null; continue; }
    if (!abierto) tramos.push(abierto = { i0: i, i1: i, peor: i, jp: bj });
    abierto.i1 = i; if (vA[bj] - vB[i] > vA[abierto.jp] - vB[abierto.peor]) { abierto.peor = i; abierto.jp = bj; }
  }
  console.log(`${d.id.padEnd(24)} previsto ${tA.toFixed(1)} → ${tB.toFixed(1)} s (${tB >= tA ? '+' : ''}${(tB - tA).toFixed(1)}) · ${tramos.length} tramos más lentos`);
  for (const t of tramos.sort((a, b) => (vA[b.jp] - vB[b.peor]) - (vA[a.jp] - vB[a.peor])).slice(0, +(process.env.FILAS || 6))) {
    const i = t.peor, q = t.jp, R = (k) => (Math.abs(k) > 1e-4 ? (1 / Math.abs(k)).toFixed(0) + ' m' : 'recta');
    console.log(`    (${T.x[i].toFixed(0)}, ${T.z[i].toFixed(0)}) ${((t.i1 - t.i0 + 1) * T.length / T.n).toFixed(0)} m · ${(vA[q] * 3.6).toFixed(0)} → ${(vB[i] * 3.6).toFixed(0)} km/h · radio de la línea ${R(kA[q])} → ${R(kB[i])} · ancho ${wlA[q].toFixed(1)}/${wrA[q].toFixed(1)} → ${T.wl[i].toFixed(1)}/${T.wr[i].toFixed(1)}`);
  }
  total += tB - tA;
}
console.log(`\nen total ${total >= 0 ? '+' : ''}${total.toFixed(1)} s previstos`);
