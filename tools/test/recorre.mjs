// Recorrido visual de una pista: coloca el coche del jugador en puntos de la pista (cada tantos metros, o en las
// distancias que se digan) y saca una foto desde la cámara de carrera en cada uno. Junta las fotos en hojas de
// contactos numeradas con la distancia desde la salida, para revisar el mapa calle a calle sin conducir.
//   node tools/test/recorre.mjs <circuito> [paso en metros = 60 | lista "120,480,733"] [calidad = high] [nombre]
//   HORA=noche CLIMA=lluvia · ALTO=1 añade una vista desde arriba de cada punto · POR_HOJA=12 · ANCHO=640
// Necesita el servidor local (8140). Las hojas quedan en tools/test/capturas/recorre_<nombre>_NN.jpg
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [circuito = 'cantintorer', paso = '60', q = 'high', nombre = circuito] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const W = +(process.env.ANCHO || 640), H = Math.round(W * 9 / 16), POR = +(process.env.POR_HOJA || 12), COLS = +(process.env.COLS || 4);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300)));
let extra = '';
if (process.env.HORA) extra += '&hora=' + process.env.HORA;
if (process.env.CLIMA) extra += '&clima=' + process.env.CLIMA;
await page.goto(`${base}?directo=contrarreloj&circuito=${circuito}&coche=${process.env.COCHE || 'rambla'}&q=${q}&sinui=1${extra}`, { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 240; i++) { await espera(500); if (await page.evaluate(() => { const g = window.__g, s = g && g.session; return !!s && (s.state === 'carrera' || s.state === 'cuenta' || s.state === 'previa'); }).catch(() => false)) break; }
await espera(5000);
const largo = await page.evaluate(() => window.__g.session.track.length);
const puntos = paso.includes(',') || +paso > 400 && process.env.LISTA ? paso.split(',').map(Number) : Array.from({ length: Math.ceil(largo / +paso) }, (_, k) => k * +paso);
console.log(`${circuito}: ${Math.round(largo)} m, ${puntos.length} puntos`);
const fotos = [];
for (const s of puntos) {
  const d = await page.evaluate((sd) => {
    const g = window.__g, S = g.session, T = S.track, p = T.at(sd), h = Math.atan2(p.tz, p.tx);
    const off = (p.wl - p.wr) / 2, x = p.x + p.tz * off, z = p.z - p.tx * off;
    S.veh.place(x, z, h); if (S.veh.vel) S.veh.vel.set(0, 0, 0);
    S.me.lastOn = sd; S.me.idle = 0; S.me.off = 0;
    g.rig.snap = true;
    return { x: +x.toFixed(1), z: +z.toFixed(1) };
  }, s);
  // el mapa se carga por radio alrededor de la cámara: se espera a que deje de llegar geometría
  let antes = -1;
  for (let i = 0; i < 16; i++) { await espera(450); const t = await page.evaluate(() => { const w = window.__g.world; return (w.stats && w.stats.triangles) || 0; }); if (t === antes && i > 2) break; antes = t; }
  await page.evaluate(() => { const S = window.__g.session; S.me.idle = 0; S.me.off = 0; });
  const b = await page.screenshot({ type: 'jpeg', quality: 84 });
  fotos.push({ s, ...d, b64: Buffer.from(b).toString('base64') });
  if (process.env.SUELTAS) fs.writeFileSync(path.join(OUT, `recorre_${nombre}_s${Math.round(s)}.jpg`), b);
}
// hojas de contactos
const hoja = await browser.newPage();
const tw = Math.round(W * (process.env.ESCALA ? +process.env.ESCALA : 0.62)), th = Math.round(tw * 9 / 16);
let n = 0;
for (let i = 0; i < fotos.length; i += POR) {
  const g = fotos.slice(i, i + POR), filas = Math.ceil(g.length / COLS);
  await hoja.setViewport({ width: COLS * tw, height: filas * th, deviceScaleFactor: 1 });
  await hoja.setContent(`<body style="margin:0;background:#000;display:grid;grid-template-columns:repeat(${COLS},${tw}px);font:700 15px sans-serif">${g.map((f) => `<div style="position:relative;width:${tw}px;height:${th}px"><img src="data:image/jpeg;base64,${f.b64}" style="width:100%;height:100%"><span style="position:absolute;left:4px;top:3px;color:#ff0;text-shadow:0 0 3px #000,0 0 3px #000">${Math.round(f.s)} m · ${f.x}, ${f.z}</span></div>`).join('')}</body>`);
  await hoja.evaluate(() => Promise.all(Array.from(document.images).map((m) => m.decode().catch(() => 0))));
  const f = path.join(OUT, `recorre_${nombre}_${String(n++).padStart(2, '0')}.jpg`);
  await hoja.screenshot({ path: f, type: 'jpeg', quality: 86 });
  console.log('  ' + f);
}
await browser.close();
if (errs.length) { console.log('errores:', errs.length); for (const e of errs.slice(0, 5)) console.log('  ' + e); }
