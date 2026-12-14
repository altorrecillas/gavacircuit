// Ruta entre dos puntos de la red, tramo a tramo (para entender por dónde quiere ir el trazador y por qué).
//   node tools/circuitos/ruta.mjs x0 z0 x1 z1 [anchoMin = 5] [filtro de nombre de calle para los extremos]
import { cargarRed, nudoCerca, ruta, sinAcentos } from './red.mjs';
import { ENLACES } from './definiciones.mjs';
const [x0, z0, x1, z1, am = 5] = process.argv.slice(2, 7).map(Number);
const q = process.argv[7] && sinAcentos(process.argv[7]);
const red = cargarRed({ clases: [2, 3, 4, 5, 6, 7, 8], unePuntas: !!process.env.UNE, enlaces: process.env.UNE ? ENLACES : [] });
const f = q ? (e) => e.name && sinAcentos(e.name).includes(q) : (e) => e.cls <= 8;
const a = nudoCerca(red, x0, z0, f, 500), b = nudoCerca(red, x1, z1, f, 500);
const r = ruta(red, a, b, { anchoMin: am });
if (!r) { console.log('sin ruta'); process.exit(); }
let len = 0, prev = null, acc = 0;
const N = red.nodes, E = red.edges;
for (let i = 0; i < r.edges.length; i++) {
  const e = E[r.edges[i]], n = N[r.nodes[i]], contra = e.oneway && e.b === r.nodes[i];
  const k = (e.name || 'sin nombre') + (contra ? ' (contramano)' : '') + ' · ancho ' + e.w.toFixed(1) + ' · clase ' + e.cls;
  if (k !== prev) { if (prev) console.log(`  ${acc.toFixed(0).padStart(5)} m  ${prev}`); console.log(`(${n.x.toFixed(0)}, ${n.z.toFixed(0)})`); prev = k; acc = 0; }
  acc += e.len; len += e.len;
}
console.log(`  ${acc.toFixed(0).padStart(5)} m  ${prev}`);
const z = N[r.nodes[r.nodes.length - 1]];
console.log(`(${z.x.toFixed(0)}, ${z.z.toFixed(0)})   total ${len.toFixed(0)} m · coste ${r.cost.toFixed(0)}`);
