// Qué hay alrededor de un punto del mapa: obstáculos (tipo y distancia) y suelo en un corte transversal.
//   node --import ./tools/test/three-hook.mjs tools/circuitos/mira.mjs x z [radio = 8]
import { cargarMapa } from '../test/mapa.mjs';
const [x, z, r = 8] = process.argv.slice(2).map(Number);
const { statics, ground, terrain } = await cargarMapa();
const q = statics.query(x, z, r);
const K = ['fachada', 'muro', 'valla', 'barandilla', 'seto', 'barrera'];
const S = statics.seg, C = statics.cir, B = statics.box;
const out = [];
for (const i of q.seg) { const o = i * 8; const ex = S[o + 2] - S[o], ez = S[o + 3] - S[o + 1], l2 = ex * ex + ez * ez || 1e-9; const t = Math.max(0, Math.min(1, ((x - S[o]) * ex + (z - S[o + 1]) * ez) / l2)); const d = Math.hypot(x - S[o] - ex * t, z - S[o + 1] - ez * t); if (d < r) out.push([d, `${K[S[o + 4]]} h ${S[o + 5].toFixed(1)} y ${S[o + 6].toFixed(1)}–${S[o + 7].toFixed(1)}  (${S[o].toFixed(1)}, ${S[o + 1].toFixed(1)}) → (${S[o + 2].toFixed(1)}, ${S[o + 3].toFixed(1)})`]); }
for (const i of q.cir) { const o = i * 6; const d = Math.hypot(C[o] - x, C[o + 1] - z); if (d < r) out.push([d, `${['árbol', 'poste', 'mobiliario'][C[o + 3]]} r ${C[o + 2].toFixed(2)} (${C[o].toFixed(1)}, ${C[o + 1].toFixed(1)})`]); }
for (const i of q.box) { const o = i * 9; const d = Math.hypot(B[o] - x, B[o + 1] - z); if (d < r + 3) out.push([d, `${['coche', 'contenedor', 'marquesina', 'banco'][B[o + 6]]} ${(B[o + 4] * 2).toFixed(1)}×${(B[o + 5] * 2).toFixed(1)} (${B[o].toFixed(1)}, ${B[o + 1].toFixed(1)}) rumbo ${(Math.atan2(B[o + 3], B[o + 2]) * 57.3).toFixed(0)}°`]); }
out.sort((a, b) => a[0] - b[0]);
for (const [d, t] of out.slice(0, 14)) console.log(d.toFixed(1).padStart(5), 'm ', t);
let row = '';
for (let dx = -r; dx <= r; dx += 0.5) row += 'AaCP'[ground.surface(x + dx, z)]; console.log('suelo O→E :', row, ' (A asfalto, a acera, C campo, P plataforma)');
row = ''; for (let dz = -r; dz <= r; dz += 0.5) row += 'AaCP'[ground.surface(x, z + dz)]; console.log('suelo N→S :', row);
console.log('altura', terrain.heightAt(x, z).toFixed(2));
