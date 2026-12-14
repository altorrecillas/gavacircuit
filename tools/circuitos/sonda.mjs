// Qué cruce de la red hay cerca de cada punto: node sonda.mjs x z [x z ...]  → nudo, distancia y calles que salen
import { cargarRed } from './red.mjs';
const red = await cargarRed({ clases: [2, 3, 4, 5, 6, 7, 8] });
const a = process.argv.slice(2).map(Number);
for (let i = 0; i + 1 < a.length; i += 2) {
  const x = a[i], z = a[i + 1];
  const cerca = [];
  for (let n = 0; n < red.nodes.length; n++) { const p = red.nodes[n]; const d = Math.hypot(p.x - x, p.z - z); if (d < 60 && red.nodes[n].e.length >= 3) cerca.push([d, n]); }
  cerca.sort((p, q) => p[0] - q[0]);
  console.log(`== ${x}, ${z}`);
  for (const [d, n] of cerca.slice(0, 4)) {
    const p = red.nodes[n];
    console.log(`  ${d.toFixed(0).padStart(3)} m  (${p.x.toFixed(0)}, ${p.z.toFixed(0)})  ` + red.nodes[n].e.map((e) => { const ed = red.edges[e]; const o = red.nodes[ed.a === n ? ed.b : ed.a]; return `${ed.name || 'sin nombre'} ${ed.w.toFixed(1)}m${ed.oneway ? '→' : ''} hacia ${(Math.atan2(o.z - p.z, o.x - p.x) * 57.3).toFixed(0)}°`; }).join(' · '));
  }
}
