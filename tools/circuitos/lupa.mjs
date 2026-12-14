// Lupa: imagen de una zona del mapa tal como la ve el coche (suelo y todo lo sólido a su altura) con la pista encima.
//   gris oscuro calzada · gris claro acera · verde campo · azulado plataforma · negro sólido (muro, seto, árbol, coche…)
//   rojo eje de la pista · amarillo hasta dónde llega el ancho libre · azul vallas del circuito · cruces cada 10 m
//   node --import ./tools/test/three-hook.mjs tools/circuitos/lupa.mjs <circuito|-> <x> <z> [radio = 40] [px por metro = 6] [salida.png]
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { cargarMapa, pistas } from '../test/mapa.mjs';
import { SURF } from '../../src/world/ground.js';
import { ROOT } from './red.mjs';
const [id, xs, zs, rs = '40', es = '6', out = path.join(ROOT, 'tools/circuitos/planos', `lupa_${id}_${Math.round(+xs)}_${Math.round(+zs)}.png`)] = process.argv.slice(2);
const cx = +xs, cz = +zs, R = +rs, E = +es, W = Math.round(2 * R * E), H = W;
const { statics, ground, terrain } = await cargarMapa({ despeje: id !== '-' });
const px = Buffer.alloc(W * H * 3), pt = { x: 0, z: 0 };
const COL = { [SURF.ASPHALT]: [86, 90, 96], [SURF.SIDEWALK]: [188, 183, 170], [SURF.PLATFORM]: [120, 132, 150] };
for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
  const x = cx - R + (i + 0.5) / E, z = cz - R + (j + 0.5) / E, h = terrain.heightAt(x, z);
  pt.x = x; pt.z = z;
  const c = statics.pushOut(pt, 0.12, h + 0.3, h + 1.3, false) ? [16, 16, 16] : COL[ground.surface(x, z)] || [126, 152, 96];
  px[(j * W + i) * 3] = c[0]; px[(j * W + i) * 3 + 1] = c[1]; px[(j * W + i) * 3 + 2] = c[2];
}
const dot = (x, z, c, r = 1) => { const i0 = Math.round((x - cx + R) * E), j0 = Math.round((z - cz + R) * E); for (let j = j0 - r; j <= j0 + r; j++) for (let i = i0 - r; i <= i0 + r; i++) if (i >= 0 && j >= 0 && i < W && j < H) { px[(j * W + i) * 3] = c[0]; px[(j * W + i) * 3 + 1] = c[1]; px[(j * W + i) * 3 + 2] = c[2]; } };
const seg = (x0, z0, x1, z1, c, r = 1) => { const n = Math.ceil(Math.hypot(x1 - x0, z1 - z0) * E); for (let k = 0; k <= n; k++) dot(x0 + (x1 - x0) * k / n, z0 + (z1 - z0) * k / n, c, r); };
for (let x = Math.ceil((cx - R) / 10) * 10; x <= cx + R; x += 10) for (let z = Math.ceil((cz - R) / 10) * 10; z <= cz + R; z += 10) { seg(x - 0.4, z, x + 0.4, z, [255, 255, 255], 0); seg(x, z - 0.4, x, z + 0.4, [255, 255, 255], 0); }
const p = id !== '-' && pistas().find((q) => q.id === id);
if (p) {
  const L = p.linea, n = L.length / 4;
  for (let k = 0; k < n; k++) {
    const a = k * 4, b = ((k + 1) % n) * 4;
    if (Math.abs(L[a] - cx) > R + 20 || Math.abs(L[a + 1] - cz) > R + 20) continue;
    if (!p.cerrado && k === n - 1) continue;
    const dx = L[b] - L[a], dz = L[b + 1] - L[a + 1], l = Math.hypot(dx, dz) || 1, lx = dz / l, lz = -dx / l;
    seg(L[a], L[a + 1], L[b], L[b + 1], [235, 40, 40], 1);
    seg(L[a] + lx * L[a + 2], L[a + 1] + lz * L[a + 2], L[b] + lx * L[b + 2], L[b + 1] + lz * L[b + 2], [250, 215, 40], 0);
    seg(L[a] - lx * L[a + 3], L[a + 1] - lz * L[a + 3], L[b] - lx * L[b + 3], L[b + 1] - lz * L[b + 3], [250, 215, 40], 0);
  }
  for (const b of p.barreras) seg(b[0], b[1], b[2], b[3], [60, 130, 255], 1);
}
// PNG sin dependencias
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b) => { let c = -1; for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t, d) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let j = 0; j < H; j++) px.copy(raw, j * (W * 3 + 1) + 1, j * W * 3, (j + 1) * W * 3);
fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`escrito ${out} · ${W}×${H} px · esquina superior izquierda (${cx - R}, ${cz - R}), norte arriba`);
