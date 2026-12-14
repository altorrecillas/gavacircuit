// Calles con nombre dentro de un rectángulo: clase, ancho, longitud dentro y de dónde a dónde van (para elegir los
// puntos de paso de un circuito).   node tools/circuitos/calles.mjs x0 z0 x1 z1 [largo mínimo = 80]
import { cargarRed } from './red.mjs';
const [x0, z0, x1, z1, min = 80] = process.argv.slice(2).map(Number);
const red = cargarRed({ clases: [2, 3, 4, 5, 6, 7, 8, 9] });
const by = new Map();
for (const e of red.edges) {
  const a = red.nodes[e.a], b = red.nodes[e.b];
  const mx = (a.x + b.x) / 2, mz = (a.z + b.z) / 2;
  if (mx < x0 || mx > x1 || mz < z0 || mz > z1) continue;
  const k = (e.name || '(sin nombre)') + ' · clase ' + e.cls;
  const o = by.get(k) || { len: 0, w: 0, pts: [] };
  o.len += e.len; o.w += e.w * e.len; o.pts.push([a.x, a.z], [b.x, b.z]); by.set(k, o);
}
for (const [k, o] of [...by].filter(([, o]) => o.len >= min).sort((p, q) => q[1].len - p[1].len)) {
  // extremos: los dos puntos más alejados entre sí
  let best = 0, A = o.pts[0], B = o.pts[0];
  for (const p of o.pts) for (const q of o.pts) { const d = (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2; if (d > best) { best = d; A = p; B = q; } }
  console.log(`${k.padEnd(52)} ${o.len.toFixed(0).padStart(5)} m  ancho ${(o.w / o.len).toFixed(1).padStart(4)}  (${A[0].toFixed(0)}, ${A[1].toFixed(0)}) ↔ (${B[0].toFixed(0)}, ${B[1].toFixed(0)})`);
}
