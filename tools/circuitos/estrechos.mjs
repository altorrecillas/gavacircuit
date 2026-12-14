// Dónde se estrecha una pista: tramos seguidos con menos ancho libre que el umbral (izquierda + derecha del eje).
//   node tools/circuitos/estrechos.mjs <circuito> [umbral en metros = 5]
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './red.mjs';
const [id, um = '5'] = process.argv.slice(2);
const p = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/game/data/pistas', id + '.json'), 'utf8'));
const L = p.linea, n = L.length / 4, U = +um;
let run = null; const runs = [];
for (let i = 0; i < n; i++) {
  const w = L[i * 4 + 2] + L[i * 4 + 3];
  if (w < U) { if (!run) runs.push(run = { i0: i, i1: i, min: w, im: i }); run.i1 = i; if (w < run.min) { run.min = w; run.im = i; } }
  else run = null;
}
let tot = 0, wsum = 0;
for (let i = 0; i < n; i++) wsum += L[i * 4 + 2] + L[i * 4 + 3];
console.log(`${id}: ${(p.longitud / 1000).toFixed(2)} km · ancho libre medio ${(wsum / n).toFixed(1)} m`);
for (const r of runs) {
  const len = (r.i1 - r.i0 + 1) * p.longitud / n; tot += len;
  console.log(`  m ${String(Math.round(r.i0 * p.longitud / n)).padStart(5)}–${String(Math.round(r.i1 * p.longitud / n)).padEnd(5)} ${len.toFixed(0).padStart(4)} m  mínimo ${r.min.toFixed(1)} m en (${L[r.im * 4].toFixed(0)}, ${L[r.im * 4 + 1].toFixed(0)})`);
}
console.log(`  en total ${tot.toFixed(0)} m con menos de ${U} m (${(100 * tot / p.longitud).toFixed(0)} %)`);
