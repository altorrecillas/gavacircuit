// Dónde se corta una calle en la red: trozos de la calle que no están unidos entre sí (puentes sin dibujar, huecos del
// mapa) y la distancia entre las puntas más cercanas de cada trozo y el siguiente. Sirve para escribir los ENLACES.
//   node tools/circuitos/cortes.mjs "<trozo del nombre>" [UNE=1 para unir puntas y aplicar los ENLACES ya escritos]
import { cargarRed } from './red.mjs';
import { ENLACES } from './definiciones.mjs';
const nombre = (process.argv[2] || '').toLowerCase();
if (!nombre) { console.log('uso: node tools/circuitos/cortes.mjs "<trozo del nombre>"'); process.exit(1); }
const une = !!process.env.UNE;
const red = cargarRed({ clases: [2, 3, 4, 5, 6, 7, 8], unePuntas: une, enlaces: une ? ENLACES : [] });
const mias = red.edges.map((e, i) => i).filter((i) => (red.edges[i].name || '').toLowerCase().includes(nombre));
if (!mias.length) { console.log('ninguna calle con ese nombre'); process.exit(1); }
// componentes: dos aristas de la calle van juntas si se llega de una a otra por la red sin alejarse más de 60 m de la calle
const comp = new Map(); let n = 0;
const nodosMios = new Set(); for (const i of mias) { nodosMios.add(red.edges[i].a); nodosMios.add(red.edges[i].b); }
const cerca = (k) => { const p = red.nodes[k]; for (const m of nodosMios) { const q = red.nodes[m]; if (Math.hypot(p.x - q.x, p.z - q.z) < 60) return true; } return false; };
const visto = new Map();
for (const s of nodosMios) {
  if (visto.has(s)) continue;
  const cola = [s]; visto.set(s, n);
  while (cola.length) { const k = cola.pop(); for (const ei of red.nodes[k].e) { const e = red.edges[ei], o = e.a === k ? e.b : e.a; if (!visto.has(o) && (nodosMios.has(o) || cerca(o))) { visto.set(o, n); cola.push(o); } } }
  n++;
}
const grupos = [];
for (let c = 0; c < n; c++) {
  const ns = [...nodosMios].filter((k) => visto.get(k) === c); if (!ns.length) continue;
  let largo = 0; for (const i of mias) if (visto.get(red.edges[i].a) === c) largo += red.edges[i].len ?? Math.hypot(red.nodes[red.edges[i].a].x - red.nodes[red.edges[i].b].x, red.nodes[red.edges[i].a].z - red.nodes[red.edges[i].b].z);
  const zs = ns.map((k) => red.nodes[k].z), xs = ns.map((k) => red.nodes[k].x);
  grupos.push({ ns, largo, x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) });
}
const ancho = Math.max(...grupos.map((g) => g.x1 - g.x0)), alto = Math.max(...grupos.map((g) => g.z1 - g.z0));
grupos.sort((a, b) => (alto >= ancho ? a.z0 - b.z0 : a.x0 - b.x0));
console.log(`${grupos.length} trozo(s) sueltos de «${process.argv[2]}»${une ? ' (con puntas unidas y ENLACES)' : ''}`);
grupos.forEach((g, i) => {
  console.log(`  ${i + 1}. ${Math.round(g.largo)} m · de (${Math.round(g.x0)}, ${Math.round(g.z0)}) a (${Math.round(g.x1)}, ${Math.round(g.z1)})`);
  const sig = grupos[i + 1]; if (!sig) return;
  let mejor = [1e9];
  for (const a of g.ns) for (const b of sig.ns) { const p = red.nodes[a], q = red.nodes[b], d = Math.hypot(p.x - q.x, p.z - q.z); if (d < mejor[0]) mejor = [d, p, q]; }
  console.log(`     hueco de ${mejor[0].toFixed(0)} m hasta el siguiente: [${Math.round(mejor[1].x)}, ${Math.round(mejor[1].z)}, ${Math.round(mejor[2].x)}, ${Math.round(mejor[2].z)}]`);
});
