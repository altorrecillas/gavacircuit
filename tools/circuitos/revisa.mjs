// Revisión del mapa bajo cada pista, sin navegador: ¿por dónde pasa el coche, el suelo es calzada y está limpio?
// Recorre el eje de cada pista (un punto cada 2,5 m) y mira un corte transversal del pasillo cada medio metro:
//   eje     tramos en que el eje va por acera, plataforma o campo (lo que pisa el piloto automático)
//   lengua  una acera que entra en la calzada de golpe (más de 1,2 m respecto a los 20 m de alrededor) en un tramo corto
//   isla    acera con calzada a los dos lados dentro del pasillo (isletas, medianas, refugios)
//   estrecho  menos de UMBRAL metros de calzada seguida a los lados del eje
//   sólido  algo que choca dentro del pasillo libre que dice la pista (pista anticuada respecto al mapa)
//   salto   cambio brusco de pendiente a lo largo del eje (rasante que hace despegar o golpear)
//   parrilla  un puesto de salida fuera de la calzada o pegado a algo
// Cada hallazgo sale con su distancia desde la salida y su posición, para mirarlo con lupa.mjs o en el juego.
//   node --import ./tools/test/three-hook.mjs tools/circuitos/revisa.mjs [circuito|todos] [UMBRAL=4.5]
//   JSON=fichero.json guarda los hallazgos
import fs from 'node:fs';
import { cargarMapa, pistas, ponPista } from '../test/mapa.mjs';
import { Track } from '../../src/game/track.js';
import { SURF } from '../../src/world/ground.js';

const [cual = 'todos', um = '4.5'] = process.argv.slice(2);
const UMBRAL = +um, PASO = 0.5;
const { statics, ground, terrain } = await cargarMapa({ despeje: true });
const NOM = { [SURF.ASPHALT]: 'calzada', [SURF.SIDEWALK]: 'acera', [SURF.OFFROAD]: 'campo', [SURF.PLATFORM]: 'plataforma' };
const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b[b.length >> 1]; };
const todo = [];
let total = 0;

for (const p of pistas().sort((a, b) => a.id.localeCompare(b.id))) {
  if (cual !== 'todos' && !cual.split(',').includes(p.id)) continue;
  const track = new Track(p);
  ponPista(track, statics, ground);
  const L = p.linea, n = L.length / 4, ds = p.paso || 2.5, H = [];
  const add = (tipo, k, texto, extra = {}) => H.push({ tipo, s: Math.round(k * ds), x: +L[k * 4].toFixed(1), z: +L[k * 4 + 1].toFixed(1), texto, ...extra });
  const idx = (k) => (p.cerrado ? ((k % n) + n) % n : Math.max(0, Math.min(n - 1, k)));
  // por punto: normal, calzada seguida a cada lado, tipo de suelo en el eje
  const aL = new Float32Array(n), aR = new Float32Array(n), eje = new Uint8Array(n), nx = new Float32Array(n), nz = new Float32Array(n), alt = new Float32Array(n);
  const pt = { x: 0, z: 0 };
  let solidos = 0, islas = [];
  for (let k = 0; k < n; k++) {
    const a = idx(k - 1) * 4, b = idx(k + 1) * 4, X = L[k * 4], Z = L[k * 4 + 1];
    const dx = L[b] - L[a], dz = L[b + 1] - L[a + 1], l = Math.hypot(dx, dz) || 1;
    const lx = dz / l, lz = -dx / l, izq = L[k * 4 + 2], der = L[k * 4 + 3];
    nx[k] = lx; nz[k] = lz; alt[k] = ground.level(X, Z);
    // el eje: el tipo que más sale entre -1 y +1 m
    const c = [0, 0, 0, 0];
    for (let o = -1; o <= 1; o += PASO) c[ground.surface(X + lx * o, Z + lz * o)]++;
    eje[k] = c.indexOf(Math.max(...c));
    // calzada seguida desde el eje hacia cada lado, hasta el borde libre de la pista
    const hasta = (sg, lim) => { let o = 0; while (o + PASO <= lim) { const s = ground.surface(X + lx * sg * (o + PASO), Z + lz * sg * (o + PASO)); if (s !== SURF.ASPHALT) break; o += PASO; } return o; };
    aL[k] = eje[k] === SURF.ASPHALT ? hasta(1, izq) : 0; aR[k] = eje[k] === SURF.ASPHALT ? hasta(-1, der) : 0;
    // islas: acera con calzada más allá, dentro del pasillo
    for (const [sg, lim, hastaO] of [[1, izq, aL[k]], [-1, der, aR[k]]]) {
      if (eje[k] !== SURF.ASPHALT || hastaO + PASO > lim - 1) continue;
      let ancho = 0, sigue = false;
      for (let o = hastaO + PASO; o <= lim; o += PASO) { const s = ground.surface(X + lx * sg * o, Z + lz * sg * o); if (s === SURF.ASPHALT) { sigue = lim - o >= 1.5; break; } ancho += PASO; }
      if (sigue && ancho <= 4) islas.push({ k, sg, o: hastaO + PASO, ancho });
    }
    // sólidos dentro del pasillo libre (con 40 cm de margen)
    for (let o = -(der - 0.4); o <= izq - 0.4; o += PASO) {
      pt.x = X + lx * o; pt.z = Z + lz * o;
      const h = terrain.heightAt(pt.x, pt.z);
      if (statics.pushOut(pt, 0.1, h + 0.3, h + 1.3, false)) { solidos++; if (solidos <= 400) add('sólido', k, `algo que choca a ${o.toFixed(1)} m del eje (pasillo ${izq.toFixed(1)} + ${der.toFixed(1)})`, { o }); break; }
    }
  }
  // tramos seguidos de una condición
  const tramos = (cond) => { const out = []; let ini = -1; for (let k = 0; k <= n; k++) { const v = k < n && cond(k); if (v && ini < 0) ini = k; if (!v && ini >= 0) { out.push([ini, k - 1]); ini = -1; } } return out; };
  // 1) el eje fuera de la calzada
  for (const [a, b] of tramos((k) => eje[k] !== SURF.ASPHALT)) {
    const t = {}; for (let k = a; k <= b; k++) t[NOM[eje[k]]] = (t[NOM[eje[k]]] || 0) + 1;
    add('eje', (a + b) >> 1, `el eje va ${((b - a + 1) * ds).toFixed(0)} m fuera de la calzada (${Object.entries(t).map(([q, c]) => q + ' ' + Math.round(c * ds) + ' m').join(', ')})`, { largo: (b - a + 1) * ds, desde: Math.round(a * ds) });
  }
  // 2) lenguas: la calzada de un lado pierde más de 1,2 m respecto a su entorno en un tramo corto
  for (const [arr, lado, sg] of [[aL, 'izquierda', 1], [aR, 'derecha', -1]]) {
    const V = 8;                                    // ±20 m
    const corta = (k) => { if (eje[k] !== SURF.ASPHALT) return false; const w = []; for (let j = -V; j <= V; j++) { const q = idx(k + j); if (eje[q] === SURF.ASPHALT) w.push(arr[q]); } return w.length > 6 && arr[k] < med(w) - 1.2; };
    for (const [a, b] of tramos(corta)) {
      if ((b - a + 1) * ds > 12.5) continue;        // un estrechamiento largo es de la calle, no una lengua
      const k = (a + b) >> 1, w = []; for (let j = -V; j <= V; j++) w.push(arr[idx(k + j)]);
      let mn = Infinity; for (let q = a; q <= b; q++) mn = Math.min(mn, arr[q]);
      const X = L[k * 4] + nx[k] * sg * (mn + PASO), Z = L[k * 4 + 1] + nz[k] * sg * (mn + PASO);
      add('lengua', k, `acera que entra ${(med(w) - mn).toFixed(1)} m en la calzada por la ${lado}, ${((b - a + 1) * ds).toFixed(1)} m de largo; queda a ${mn.toFixed(1)} m del eje`, { entra: +(med(w) - mn).toFixed(1), queda: mn, px: +X.toFixed(1), pz: +Z.toFixed(1) });
    }
  }
  // 3) islas dentro del pasillo, agrupadas
  { let g = null; const cierra = () => { if (g) add('isla', (g.a + g.b) >> 1, `acera de ${g.ancho.toFixed(1)} m con calzada a los dos lados, a ${g.o.toFixed(1)} m del eje por la ${g.sg > 0 ? 'izquierda' : 'derecha'}, ${((g.b - g.a + 1) * ds).toFixed(0)} m de largo`, { queda: g.o }); g = null; };
    for (const i of islas.sort((a, b) => a.sg - b.sg || a.k - b.k)) { if (g && g.sg === i.sg && i.k - g.b <= 2) { g.b = i.k; g.o = Math.min(g.o, i.o); g.ancho = Math.max(g.ancho, i.ancho); } else { cierra(); g = { a: i.k, b: i.k, sg: i.sg, o: i.o, ancho: i.ancho }; } }
    cierra(); }
  // 4) poca calzada
  for (const [a, b] of tramos((k) => eje[k] === SURF.ASPHALT && aL[k] + aR[k] < UMBRAL)) {
    let mn = Infinity, km = a; for (let k = a; k <= b; k++) if (aL[k] + aR[k] < mn) { mn = aL[k] + aR[k]; km = k; }
    add('estrecho', km, `${((b - a + 1) * ds).toFixed(0)} m con menos de ${UMBRAL} m de calzada (mínimo ${mn.toFixed(1)} m; pasillo libre ${(L[km * 4 + 2] + L[km * 4 + 3]).toFixed(1)} m)`, { minimo: mn, largo: (b - a + 1) * ds });
  }
  // 5) rasantes: cambio de pendiente entre los 5 m de antes y los 5 de después
  for (const [a, b] of tramos((k) => { if (!p.cerrado && (k < 2 || k > n - 3)) return false; const m0 = (alt[k] - alt[idx(k - 2)]) / (2 * ds), m1 = (alt[idx(k + 2)] - alt[k]) / (2 * ds); return Math.abs(m1 - m0) > 0.07; })) {
    let mx = 0, km = a; for (let k = a; k <= b; k++) { const d = (alt[idx(k + 2)] - alt[k]) / (2 * ds) - (alt[k] - alt[idx(k - 2)]) / (2 * ds); if (Math.abs(d) > Math.abs(mx)) { mx = d; km = k; } }
    add('salto', km, `${mx < 0 ? 'cambio de rasante' : 'badén'}: la pendiente cambia ${(Math.abs(mx) * 100).toFixed(0)} puntos en 10 m`, { cambio: +mx.toFixed(3) });
  }
  // 6) parrilla
  (p.parrilla || []).forEach((g, i) => {
    const s = ground.surface(g[0], g[1]); pt.x = g[0]; pt.z = g[1];
    const h = terrain.heightAt(g[0], g[1]), choca = statics.pushOut(pt, 1.1, h + 0.3, h + 1.3, false);
    if (s !== SURF.ASPHALT || choca) H.push({ tipo: 'parrilla', s: 0, x: g[0], z: g[1], texto: `puesto ${i + 1} ${s !== SURF.ASPHALT ? 'sobre ' + NOM[s] : ''}${choca ? ' pegado a algo que choca' : ''}` });
  });

  const cuenta = {}; for (const h of H) cuenta[h.tipo] = (cuenta[h.tipo] || 0) + 1;
  const fuera = tramos((k) => eje[k] !== SURF.ASPHALT).reduce((s, [a, b]) => s + (b - a + 1) * ds, 0);
  let wm = 0, wn = 0, wmin = Infinity; for (let k = 0; k < n; k++) if (eje[k] === SURF.ASPHALT) { wm += aL[k] + aR[k]; wn++; wmin = Math.min(wmin, aL[k] + aR[k]); }
  console.log(`\n${p.id} · ${p.longitud} m · calzada media ${(wm / wn).toFixed(1)} m, mínima ${wmin.toFixed(1)} m · eje fuera de la calzada ${fuera.toFixed(0)} m (${(100 * fuera / (n * ds)).toFixed(1)} %) · ${Object.entries(cuenta).map(([k, v]) => `${v} ${k}`).join(', ') || 'limpio'}`);
  for (const h of H.sort((a, b) => a.s - b.s)) console.log(`   ${String(h.s).padStart(5)} m  ${h.tipo.padEnd(8)} (${h.x}, ${h.z})  ${h.texto}`);
  total += H.length;
  todo.push({ id: p.id, longitud: p.longitud, fuera, hallazgos: H });
}
console.log(`\n${total} hallazgos`);
if (process.env.JSON) fs.writeFileSync(process.env.JSON, JSON.stringify(todo));
