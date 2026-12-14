// Dibuja la red de calles (y circuitos encima) en un PNG, para elegir recorridos y revisarlos.
//   node tools/circuitos/dibuja.mjs salida.png x0 z0 x1 z1 [escala px/m = 0.5] [circuito.json ...]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { cargarRed, ROOT } from './red.mjs';

export async function dibuja(out, [x0, z0, x1, z1], esc = 0.5, { pistas = [], nombres = true, marcas = [] } = {}) {
  const red = cargarRed({ clases: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], puentes: true });
  const W = Math.round((x1 - x0) * esc), H = Math.round((z1 - z0) * esc);
  const X = (x) => ((x - x0) * esc).toFixed(1), Z = (z) => ((z - z0) * esc).toFixed(1);
  const col = { 1: '#b55', 2: '#b75', 3: '#555', 4: '#555', 5: '#555', 6: '#777', 7: '#aaa', 8: '#8a8', 9: '#8a8', 10: '#cdc', 11: '#cb9' };
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#f4f1ea"/>`;
  const labels = [];
  for (const r of red.roads) {
    if (!col[r.cls]) continue;
    let inside = false;
    for (const p of r.pts) if (p[0] >= x0 && p[0] <= x1 && p[1] >= z0 && p[1] <= z1) { inside = true; break; }
    if (!inside) continue;
    const bridge = (r.flags & 6) || r.layer !== 0;
    s += `<polyline fill="none" stroke="${bridge ? '#c3c' : col[r.cls]}" stroke-width="${Math.max(0.6, (r.cls >= 10 ? 1.2 : r.w) * esc).toFixed(1)}" stroke-linecap="round" stroke-linejoin="round" points="${r.pts.map((p) => X(p[0]) + ',' + Z(p[1])).join(' ')}"/>`;
    if (nombres && r.name && r.cls <= 9) {
      let L = 0; for (let k = 1; k < r.pts.length; k++) L += Math.hypot(r.pts[k][0] - r.pts[k - 1][0], r.pts[k][1] - r.pts[k - 1][1]);
      if (L * esc > 70) { const m = r.pts[r.pts.length >> 1], a = r.pts[Math.max(0, (r.pts.length >> 1) - 1)]; labels.push({ x: m[0], z: m[1], ang: Math.atan2(m[1] - a[1], m[0] - a[0]), t: r.name.replace(/^(Carrer|Avinguda|Carretera|Passeig|Rambla|Camí|Plaça) (de la |de les |de l'|dels |del |de |d')?/, (m0, a0) => ({ Carrer: 'C.', Avinguda: 'Av.', Carretera: 'Ctra.', Passeig: 'Pg.', Rambla: 'Rbla.', Camí: 'Camí', Plaça: 'Pl.' }[a0] + ' ')), L }); }
    }
  }
  const palette = ['#e6194b', '#1f77ff', '#10a040', '#f58231', '#911eb4', '#00a6a6', '#b8860b', '#e040a0'];
  pistas.forEach((p, i) => {
    const L = p.linea, pts = [];
    for (let k = 0; k < L.length; k += 4) pts.push(X(L[k]) + ',' + Z(L[k + 1]));
    s += `<polyline fill="none" stroke="${palette[i % palette.length]}" stroke-opacity="0.75" stroke-width="${Math.max(3, 9 * esc)}" stroke-linejoin="round" points="${pts.join(' ')}${p.cerrado ? ' ' + pts[0] : ''}"/>`;
    for (const [j, c] of (p.controles || []).entries()) s += `<line x1="${X(c.x - c.dz * c.ancho / 2)}" y1="${Z(c.z + c.dx * c.ancho / 2)}" x2="${X(c.x + c.dz * c.ancho / 2)}" y2="${Z(c.z - c.dx * c.ancho / 2)}" stroke="${j === 0 ? '#000' : c.sector ? '#06c' : '#fff'}" stroke-width="${j === 0 ? 4 : 2}"/>`;
    for (const b of p.barreras || []) s += `<line x1="${X(b[0])}" y1="${Z(b[1])}" x2="${X(b[2])}" y2="${Z(b[3])}" stroke="#d00" stroke-width="2"/>`;
    for (const g of p.parrilla || []) s += `<circle cx="${X(g[0])}" cy="${Z(g[1])}" r="2.5" fill="#000"/>`;
    const c0 = p.controles && p.controles[0];
    if (c0) s += `<text x="${X(c0.x)}" y="${Z(c0.z)}" font-size="15" font-weight="700" fill="${palette[i % palette.length]}" stroke="#fff" stroke-width="3" paint-order="stroke">${p.nombre} · ${(p.longitud / 1000).toFixed(2)} km</text>`;
  });
  for (const m of marcas) s += `<circle cx="${X(m[0])}" cy="${Z(m[1])}" r="5" fill="none" stroke="#00f" stroke-width="2"/><text x="${X(m[0])}" y="${Z(m[1])}" dx="7" font-size="12" fill="#00f">${m[2] ?? ''}</text>`;
  labels.sort((a, b) => b.L - a.L);
  const used = [];
  for (const l of labels) {
    const px = (l.x - x0) * esc, pz = (l.z - z0) * esc;
    if (px < 0 || pz < 0 || px > W || pz > H) continue;
    if (used.some((u) => Math.abs(u[0] - px) < 60 && Math.abs(u[1] - pz) < 11)) continue;
    used.push([px, pz]);
    let a = l.ang * 180 / Math.PI; if (a > 90) a -= 180; if (a < -90) a += 180;
    s += `<text transform="translate(${px.toFixed(0)},${pz.toFixed(0)}) rotate(${a.toFixed(0)})" font-size="10" font-family="sans-serif" text-anchor="middle" fill="#123" stroke="#fff" stroke-width="2.5" paint-order="stroke">${l.t.replace(/&/g, '&amp;')}</text>`;
  }
  // rejilla de 500 m con coordenadas
  for (let x = Math.ceil(x0 / 500) * 500; x <= x1; x += 500) s += `<line x1="${X(x)}" y1="0" x2="${X(x)}" y2="${H}" stroke="#09f" stroke-opacity="0.25"/><text x="${X(x)}" y="11" font-size="10" fill="#06c">x ${x}</text>`;
  for (let z = Math.ceil(z0 / 500) * 500; z <= z1; z += 500) s += `<line x1="0" y1="${Z(z)}" x2="${W}" y2="${Z(z)}" stroke="#09f" stroke-opacity="0.25"/><text x="2" y="${Z(z)}" font-size="10" fill="#06c">z ${z}</text>`;
  s += '</svg>';
  const require = createRequire(path.join(ROOT, '../GavaNite/tools/review/shot/x.js'));
  const puppeteer = require('puppeteer-core');
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H });
  await page.setContent(`<body style="margin:0">${s}</body>`);
  await page.screenshot({ path: out, type: out.endsWith('.jpg') ? 'jpeg' : 'png', ...(out.endsWith('.jpg') ? { quality: 80 } : {}) });
  await browser.close();
}

if (process.argv[1] && process.argv[1].endsWith('dibuja.mjs')) {
  const [out, x0, z0, x1, z1, esc, ...files] = process.argv.slice(2);
  const pistas = files.map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  await dibuja(out, [+x0, +z0, +x1, +z1], +(esc || 0.5), { pistas });
  console.log('escrito', out);
}
