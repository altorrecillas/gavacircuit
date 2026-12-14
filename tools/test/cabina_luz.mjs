// La luz de la cabina, variante a variante: arranca una contrarreloj (el coche se queda en la salida), se mete dentro y
// saca una captura por cada trozo de JS que se le pase (se aplican uno tras otro, sin deshacer el anterior), con la media
// de color de unas zonas fijas (montante, techo, salpicadero, calle). Para comparar calidades y ajustar ganancias.
//   Q=medium node tools/test/cabina_luz.mjs [coche=urbano] [nombre=luz] ["js 1" "js 2" ...]
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [coche = 'urbano', name = 'luz', ...js] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 900;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
page.on('pageerror', (e) => console.log('[excepción] ' + String(e.stack || e).slice(0, 400)));
await page.goto(`${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=contrarreloj&circuito=${process.env.CIRCUITO || 'cantintorer'}&coche=${coche}&q=${process.env.Q || 'ultra'}${process.env.EXTRA ? '&' + process.env.EXTRA : ''}`, { waitUntil: 'domcontentloaded' });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
for (let i = 0; i < 240; i++) { await espera(0.5); if (await page.evaluate(() => { const g = window.__g, c = g && g.session && g.session.cabina; return !!(c && c.ready); }).catch(() => false)) break; }
await espera(5);
await page.evaluate(() => { const r = window.__g.rig; r.setMode(4); });
const fotos = [];
for (let k = 0; k <= js.length; k++) {
  if (k) console.log(k, js[k - 1].slice(0, 110), '→', await page.evaluate(js[k - 1]).catch((e) => 'ERROR ' + e.message));
  await espera(2.2);
  const f = path.join(OUT, `${name}_${k}.jpg`);
  await page.screenshot({ path: f, type: 'jpeg', quality: 88 });
  fotos.push(f);
  console.log(k, 'exp', await page.evaluate(() => +window.__g.world.autoExp.scale.toFixed(2)));
}
await browser.close();
console.log(execFileSync('python3', ['-c', `
from PIL import Image
fs = ${JSON.stringify(fotos)}
Z = dict(montante=(0.20, 0.25, 0.24, 0.45), techo=(0.35, 0.02, 0.5, 0.05), salpicadero=(0.55, 0.60, 0.70, 0.63), calle=(0.45, 0.50, 0.60, 0.56), volante=(0.30, 0.62, 0.33, 0.70))
ims = [Image.open(f).convert('RGB') for f in fs]
w, h = ims[0].size
for i, im in enumerate(ims):
    print(i, ' '.join('%s %s' % (k, tuple(int(sum(c) / len(c)) for c in zip(*im.crop((int(z[0] * w), int(z[1] * h), int(z[2] * w), int(z[3] * h))).getdata()))) for k, z in Z.items()))
w2, h2 = w // 2, h // 2
sheet = Image.new('RGB', (w2 * 2, h2 * ((len(ims) + 1) // 2)))
for i, im in enumerate(ims):
    sheet.paste(im.resize((w2, h2), Image.LANCZOS), ((i % 2) * w2, (i // 2) * h2))
sheet.save('${OUT}/${name}_hoja.jpg', quality=88)
print('hoja: ${OUT}/${name}_hoja.jpg')
`], { env: { ...process.env, PYTHONPATH: '/media/alejandro/WDBLACK4T/GavaNite/tools/pylibs' } }).toString());
