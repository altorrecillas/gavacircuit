// Diagnóstico de la sombra de contacto: prueba variantes del material del plano bajo el coche de la vitrina y recorta
// la zona del coche en cada una.   node tools/test/sombra.mjs
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--window-size=1600,900', ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
page.on('console', (m) => { if (/sombra|error|Error/i.test(m.text())) console.log('  [' + m.type() + '] ' + m.text().slice(0, 1200)); });
await page.goto('http://127.0.0.1:8140/?q=ultra', { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 240; i++) { await new Promise((r) => setTimeout(r, 500)); const e = await page.evaluate(() => window.__g?.state).catch(() => null); if (e && e !== 'carga' && e !== 'cargando') break; }
await page.evaluate(() => { const g = window.__g; if (g.ui.root) g.ui.root.style.display = 'none'; g.backdrop.set({ tipo: 'coche', coche: 'marina', color: 0xc8102e }); });
await new Promise((r) => setTimeout(r, 5000));
const variantes = {
  a_en_su_sitio: '',
  b_desplazada: 'b.position.z += 2.6;',
};
for (const [k, js] of Object.entries(variantes)) {
  await page.evaluate((js) => { const g = window.__g, b = g.backdrop.model.blob; window.__T = window.__T || b.material.map; new Function('b', 'T', js)(b, window.__T); }, js);
  await new Promise((r) => setTimeout(r, 1200));
  await page.screenshot({ path: path.join(OUT, `sombra_${k}.jpg`), type: 'jpeg', quality: 85, clip: { x: 200, y: 250, width: 1200, height: 600 } });
}
await browser.close();
