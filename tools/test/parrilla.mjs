// Gavá Circuit · foto de la parrilla de salida (los ocho coches quietos durante la cuenta atrás): sirve para comparar
// a ojo un cambio en los coches, sus sombras o su nivel de detalle, porque la imagen es la misma de una vez a otra.
//   node tools/test/parrilla.mjs [nombre = parrilla] [calidad = high] [circuito = bobiles] [ancho = 1600] [alto = 900]
// Deja tools/test/capturas/<nombre>.jpg y dice cuántas llamadas de dibujo y triángulos lleva el fotograma.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [nombre = 'parrilla', q = 'high', circuito = 'bobiles', W = '1600', H = '900'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.message || e)));
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: 1 });
await page.goto(`${base}?directo=carrera&circuito=${circuito}&rivales=7&coche=marina&sinui=1&q=${q}&pr=1${process.env.EXTRA || ''}`, { waitUntil: 'domcontentloaded' });
let listo = false;
for (let i = 0; i < 240 && !listo; i++) {
  await new Promise((r) => setTimeout(r, 500));
  listo = await page.evaluate(() => !!(window.__g && window.__g.session && window.__g.session.state === 'cuenta')).catch(() => false);
}
if (!listo) { console.log('FALLA: no llegó a la cuenta atrás', errores.slice(0, 3)); await browser.close(); process.exit(1); }
// la cuenta se para para que dé tiempo a que se asienten la exposición, las sombras y la geometría cercana
await page.evaluate(() => { window.__g.session.paused = true; });
await new Promise((r) => setTimeout(r, +(process.env.ESPERA || 6000)));
const st = await page.evaluate(() => ({ llamadas: window.__g.world.stats.calls, tri: +(window.__g.world.stats.triangles / 1e6).toFixed(2) }));
const f = path.join(OUT, nombre + '.jpg');
await page.screenshot({ path: f, type: 'jpeg', quality: 90 });
console.log(`${f} · ${q} · ${st.llamadas} llamadas · ${st.tri} M tri${errores.length ? ' · errores: ' + errores.length + ' ' + errores[0] : ''}`);
await browser.close();
