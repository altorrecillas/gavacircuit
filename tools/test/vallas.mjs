// Las vallas de los circuitos (las rojas y blancas que cierran las calles): que ninguna se meta en la pista ni corte a otra,
// y que por ninguna calzada se pueda ir un coche de la carrera (tools/circuitos/fugas.mjs: se suelta uno por todo el
// circuito, con los choques y las alturas del juego). Sin navegador.
//   node --import ./tools/test/three-hook.mjs tools/test/vallas.mjs [id,id… | todos]
//   HOJA=carpeta: además, un plano de cada grupo de vallas en <carpeta>/<id>.png (rojo, el eje; amarillo, el pasillo de
//   carrera; magenta, las vallas), para mirarlas todas de un vistazo
// Con «todos» se reparte en varios procesos (PROCESOS, seis si no se dice).
import fs from 'node:fs';
import zlib from 'node:zlib';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { cargarMapa, pistas } from './mapa.mjs';
import { SURF } from '../../src/world/ground.js';
import { corta } from '../circuitos/vallas.mjs';
import { Fugas } from '../circuitos/fugas.mjs';
import { Track } from '../../src/game/track.js';

const PASILLO = 1.5;         // m de una valla al pasillo de carrera, como mínimo
const EN_CALZADA = 4;        // vallas de un circuito que pisan la calzada por la que se corre: en las avenidas abiertas no hay
                             // bordillo que diga dónde acaba, y en el centro son cuatro
const quiere = process.argv[2] || 'todos';

if (quiere === 'todos') {
  const ids = pistas().sort((a, b) => b.linea.length - a.linea.length).map((p) => p.id);
  const n = Math.min(+process.env.PROCESOS || 6, Math.max(1, os.cpus().length - 2)), lotes = Array.from({ length: n }, () => []);
  ids.forEach((id, i) => lotes[i % (2 * n) < n ? i % n : n - 1 - (i % n)].push(id));
  const yo = fileURLToPath(import.meta.url), hook = new URL('./three-hook.mjs', import.meta.url).href;
  const r = await Promise.all(lotes.map((l) => new Promise((ya) => {
    const p = spawn(process.execPath, ['--import', hook, yo, l.join(',')], { stdio: ['ignore', 'pipe', 'inherit'] });
    let t = ''; p.stdout.on('data', (d) => { t += d; }); p.on('close', (c) => ya({ t, c }));
  })));
  const lineas = r.flatMap((x) => x.t.split('\n')).filter((l) => l && !/^\d+ fallos/.test(l)).sort((a, b) => a.slice(6).localeCompare(b.slice(6)));
  console.log(lineas.join('\n'));
  const mal = lineas.filter((l) => l.startsWith('FALLA')).length + r.filter((x) => x.c !== 0 && x.c !== 1).length;
  console.log(`${lineas.length} circuitos, ${mal} fallos`);
  process.exit(mal || lineas.length !== ids.length ? 1 : 0);
}

const { statics, ground, terrain } = await cargarMapa({ despeje: true });
const calzada = (x, z) => { const k = ground.surface(x, z); return k === SURF.ASPHALT || k === SURF.PLATFORM; };
let mal = 0;
for (const P of pistas().filter((p) => quiere.split(',').includes(p.id))) {
  const L = P.linea, M = L.length / 4, V = P.barreras, at = (i) => (P.cerrado ? (i + M) % M : Math.max(0, Math.min(M - 1, i)));
  const N = Array.from({ length: M }, (_, i) => { const a = at(i - 1) * 4, b = at(i + 1) * 4, l = Math.hypot(L[b] - L[a], L[b + 1] - L[a + 1]) || 1; return [(L[b + 1] - L[a + 1]) / l, -(L[b] - L[a]) / l]; });
  // hasta dónde llega la calzada a cada lado del eje, sin contar las bocas de las calles (lo normal en los 35 m de alrededor)
  const borde = [1, -1].map((sg) => {
    const r = N.map(([nx, nz], i) => { let d = 0; while (d < 12 && calzada(L[i * 4] + nx * sg * (d + 0.25), L[i * 4 + 1] + nz * sg * (d + 0.25))) d += 0.25; return d; });
    return r.map((_, i) => { const v = []; for (let k = -14; k <= 14; k++) v.push(r[at(i + k)]); return v.sort((a, b) => a - b)[10]; });
  });
  let cerca = Infinity, enX = 0, pisan = 0, cruzan = 0;
  const malas = [];
  V.forEach((b, i) => {
    const l = Math.hypot(b[2] - b[0], b[3] - b[1]), n = Math.ceil(l / 0.5);
    let minimo = Infinity, dentro = 0;
    for (let k = 0; k <= n; k++) {
      const x = b[0] + (b[2] - b[0]) * k / n, z = b[1] + (b[3] - b[1]) * k / n;
      let d2 = Infinity, j = 0;
      for (let m = 0; m < M; m++) { const d = (L[m * 4] - x) ** 2 + (L[m * 4 + 1] - z) ** 2; if (d < d2) { d2 = d; j = m; } }
      const d = Math.sqrt(d2), lado = (x - L[j * 4]) * N[j][0] + (z - L[j * 4 + 1]) * N[j][1] > 0 ? 0 : 1;
      minimo = Math.min(minimo, d - L[j * 4 + 2 + lado]);
      if (d < borde[lado][j] + 0.3 && calzada(x, z)) dentro += l / n;
    }
    for (let m = 0; m < (P.cerrado ? M : M - 1); m++) { const p = m * 4, q = at(m + 1) * 4; if (corta(...b, L[p], L[p + 1], L[q], L[q + 1]) >= 0) cruzan++; }
    for (let c = 0; c < i; c++) { const t = corta(...b, ...V[c]), u = corta(...V[c], ...b); if (t > 0.03 && t < 0.97 && u > 0.03 && u < 0.97) { enX++; malas.push(b); } }
    cerca = Math.min(cerca, minimo);
    if (minimo < PASILLO) malas.push(b);
    if (dentro > 0.6) pisan++;
  });
  if (ground.decks) ground.decks.along(L, 4);
  const ejes = []; for (let i = 0; i < M; i++) ejes.push([L[i * 4], L[i * 4 + 1]]);
  const fugas = new Fugas({ pts: ejes, statics, ground }).busca(new Track(P).barrierSegs((x, z) => ground.height(x, z)));
  const bien = !enX && !cruzan && cerca >= PASILLO && pisan <= EN_CALZADA && V.length > 0 && !fugas.length;
  if (!bien) mal++;
  console.log(`${bien ? 'ok    ' : 'FALLA '}${P.id.padEnd(23)} ${String(V.length).padStart(3)} vallas, la más cercana a ${cerca.toFixed(1)} m del pasillo, ${enX} en X, ${cruzan} cruzan la pista, ${pisan} pisan su calzada, ${fugas.length} salidas abiertas${malas.length ? ': ' + malas.map((b) => `(${b[0].toFixed(0)}, ${b[1].toFixed(0)})`).join(' ') : ''}${fugas.map((f) => ` hacia (${f.camino.at(-1).map((v) => v.toFixed(0)).join(', ')})`).join('')}`);
  if (process.env.HOJA) hoja(P, N, at, path.join(process.env.HOJA, P.id + '.png'));
}
console.log(`${mal} fallos`);
process.exit(mal ? 1 : 0);

// un recuadro de 52 m por cada grupo de vallas
function hoja(P, N, at, salida) {
  const L = P.linea, M = L.length / 4, E = 5, R = 26, T = 2 * R * E, pt = { x: 0, z: 0 }, grupos = [];
  for (const q of P.barreras) { const x = (q[0] + q[2]) / 2, z = (q[1] + q[3]) / 2; if (!grupos.some((c) => Math.hypot(c[0] - x, c[1] - z) < 20)) grupos.push([x, z]); }
  const cols = Math.min(7, grupos.length), W = cols * (T + 4), H = Math.ceil(grupos.length / cols) * (T + 4), px = Buffer.alloc(W * H * 3, 255);
  grupos.forEach(([cx, cz], g) => {
    const ox = (g % cols) * (T + 4), oy = Math.floor(g / cols) * (T + 4);
    const pon = (i, j, c) => { if (i >= 0 && j >= 0 && i < T && j < T) px.set(c, ((oy + j) * W + ox + i) * 3); };
    const raya = (x0, z0, x1, z1, c, r) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * E) || 1; for (let k = 0; k <= n; k++) { const i0 = Math.round((x0 + (x1 - x0) * k / n - cx + R) * E), j0 = Math.round((z0 + (z1 - z0) * k / n - cz + R) * E); for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) pon(i, j, c); } };
    for (let j = 0; j < T; j++) for (let i = 0; i < T; i++) {
      pt.x = cx - R + (i + 0.5) / E; pt.z = cz - R + (j + 0.5) / E;
      const k = ground.surface(pt.x, pt.z), h = terrain.heightAt(pt.x, pt.z);
      pon(i, j, statics.pushOut(pt, 0.12, h + 0.3, h + 1.3, false) ? [16, 16, 16] : k === SURF.ASPHALT ? [92, 96, 102] : k === 1 ? [190, 186, 174] : k === SURF.PLATFORM ? [130, 142, 160] : [132, 158, 104]);
    }
    for (let m = 0; m < (P.cerrado ? M : M - 1); m++) {
      const p = m * 4, k = at(m + 1), q = k * 4;
      if (Math.abs(L[p] - cx) > R + 6 || Math.abs(L[p + 1] - cz) > R + 6) continue;
      raya(L[p], L[p + 1], L[q], L[q + 1], [235, 40, 40], 1);
      for (const [sg, w] of [[1, 2], [-1, 3]]) raya(L[p] + N[m][0] * sg * L[p + w], L[p + 1] + N[m][1] * sg * L[p + w], L[q] + N[k][0] * sg * L[q + w], L[q + 1] + N[k][1] * sg * L[q + w], [250, 215, 40], 0);
    }
    for (const q of P.barreras) raya(...q, [255, 0, 200], 1);
  });
  const crc = (b) => { let c = -1; for (const v of b) { c ^= v; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; } return (c ^ -1) >>> 0; };
  const trozo = (t, d) => { const l = Buffer.alloc(4), c = Buffer.alloc(4), td = Buffer.concat([Buffer.from(t), d]); l.writeUInt32BE(d.length); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const cab = Buffer.alloc(13), filas = Buffer.alloc((W * 3 + 1) * H); cab.writeUInt32BE(W, 0); cab.writeUInt32BE(H, 4); cab[8] = 8; cab[9] = 2;
  for (let j = 0; j < H; j++) px.copy(filas, j * (W * 3 + 1) + 1, j * W * 3, (j + 1) * W * 3);
  fs.mkdirSync(path.dirname(salida), { recursive: true });
  fs.writeFileSync(salida, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), trozo('IHDR', cab), trozo('IDAT', zlib.deflateSync(filas)), trozo('IEND', Buffer.alloc(0))]));
}
