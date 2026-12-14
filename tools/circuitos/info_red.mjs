// Resumen de la red: calles con nombre más largas y anchas (para elegir por dónde pasan los circuitos).
import { cargarRed } from './red.mjs';
const red = cargarRed({ clases: [3, 4, 5, 6, 7, 8, 9] });
let j3 = 0; for (const n of red.nodes) if (n.e.length >= 3) j3++;
console.log('nudos', red.nodes.length, 'aristas', red.edges.length, 'cruces', j3);
const by = new Map();
for (const e of red.edges) {
  if (!e.name) continue;
  const o = by.get(e.name) || { len: 0, w: 0, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9, cls: {} };
  o.len += e.len; o.w += e.w * e.len; o.cls[e.cls] = 1;
  const a = red.nodes[e.a]; o.x0 = Math.min(o.x0, a.x); o.x1 = Math.max(o.x1, a.x); o.z0 = Math.min(o.z0, a.z); o.z1 = Math.max(o.z1, a.z);
  by.set(e.name, o);
}
const rows = [...by].filter(([, o]) => o.len > +(process.argv[2] || 450)).sort((a, b) => b[1].len - a[1].len);
for (const [n, o] of rows) console.log(`${n.padEnd(46)} ${(o.len).toFixed(0).padStart(5)} m  ancho ${(o.w / o.len).toFixed(1).padStart(4)}  x ${o.x0.toFixed(0)}..${o.x1.toFixed(0)}  z ${o.z0.toFixed(0)}..${o.z1.toFixed(0)}  cls ${Object.keys(o.cls).join(',')}`);
