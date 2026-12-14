// Tramos de una calle con su sentido (rumbo de brújula: 0 norte, 90 este, -90 oeste), ancho y clase: en las avenidas
// de dos calzadas dice dónde está cada una, para pasar el circuito por la ancha (punto de paso con radio 0).
//   node tools/circuitos/calzadas.mjs "Avinguda de Joan Carles"
import { cargarRed, sinAcentos } from './red.mjs';
const red = cargarRed({ clases: [2,3,4,5,6,7,8], unePuntas: true });
const q = sinAcentos(process.argv[2]);
const rows = [];
for (const e of red.edges) {
  if (!e.name || !sinAcentos(e.name).includes(q)) continue;
  const a = red.nodes[e.a], b = red.nodes[e.b];
  rows.push([ (a.x+b.x)/2, (a.z+b.z)/2, e.oneway ? (Math.atan2(b.x-a.x, -(b.z-a.z))*180/Math.PI).toFixed(0) : 'doble', e.w.toFixed(1), e.cls, e.len.toFixed(0), a, b ]);
}
rows.sort((p, q) => p[0] - q[0]);
for (const r of rows) { if (+r[5] < 8) continue; console.log(`(${r[0].toFixed(0)}, ${r[1].toFixed(0)}) rumbo ${r[2]} ancho ${r[3]} clase ${r[4]} largo ${r[5]} · nudos (${r[6].x.toFixed(0)}, ${r[6].z.toFixed(0)}) → (${r[7].x.toFixed(0)}, ${r[7].z.toFixed(0)})`); }
