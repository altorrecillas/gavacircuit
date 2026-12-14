// La vista interior en un Chromium sin ventana: arranca una contrarreloj con el piloto automático, se mete en la cabina y
// saca una tira de capturas (parado en la salida, en marcha, mirando a los lados, abajo y atrás, y una desde fuera para
// comparar la exposición), con la escala del fotómetro en cada una.
//   node tools/test/cabina.mjs [coche=urbano] [circuito=cantintorer] [nombre=cabina] [ancho=1600] [alto=900]
// Q=ultra|high|medium|low elige la calidad; EXTRA='a=1&b=2' añade parámetros. Necesita el servidor local (8140).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [coche = 'urbano', circuito = 'cantintorer', name = 'cabina', W = '1600', H = '900'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /sin interfaz|sin cabinas|context lost/i.test(t)) errs.push(`[${m.type()}] ${t.slice(0, 300)}`); });
page.on('pageerror', (e) => errs.push('[excepción] ' + String(e.stack || e).slice(0, 600)));
const q = `directo=contrarreloj&circuito=${circuito}&coche=${coche}&auto=1&fps=1&q=${process.env.Q || 'ultra'}${process.env.EXTRA ? '&' + process.env.EXTRA : ''}`;
await page.goto(base + '?' + q, { waitUntil: 'domcontentloaded' });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
const estado = () => page.evaluate(() => {
  const g = window.__g; if (!g || !g.session) return null;
  const s = g.session, c = s.cabina;
  return { estado: s.state, kmh: Math.round(s.veh.kmh), cabina: !!(c && c.ready), dentro: g.rig.dentro, exp: +g.world.autoExp.scale.toFixed(2), llamadas: g.world.stats.calls, tri: g.world.stats.triangles };
}).catch(() => null);
for (let i = 0; i < 240; i++) { await espera(0.5); const e = await estado(); if (e && e.cabina) break; }
const foto = async (k, rotulo, pre) => {
  if (pre) await page.evaluate(pre);
  await espera(1.6);
  await page.screenshot({ path: path.join(OUT, `${name}_${k}.jpg`), type: 'jpeg', quality: 86 });
  console.log(k, rotulo, JSON.stringify(await estado()));
};
const modo = (i, yaw = 0, pitch = 0) => `(() => { const r = window.__g.rig; r.setMode(${i}); r.mira.yaw = ${yaw}; r.mira.pitch = ${pitch}; })()`;
await espera(3.5);                                    // la presentación y la cuenta atrás
await foto(0, 'salida', modo(4));
await espera(5);
await foto(1, 'en marcha', modo(4));
await foto(2, 'izquierda', modo(4, 1.0, -0.12));
await foto(3, 'derecha', modo(4, -1.1, -0.18));
await foto(4, 'abajo', modo(4, -0.28, -0.52));
await foto(5, 'atrás', `(() => { const r = window.__g.rig; r.mira.yaw = 0; r.mira.pitch = 0; window.__atras = true; const f = r.follow.bind(r); r.follow = (v, dt) => f(v, dt, window.__atras); })()`);
await foto(6, 'fuera', `(() => { window.__atras = false; window.__g.rig.setMode(0); })()`);
await espera(2.5);
await foto(7, 'dentro otra vez', modo(4));
const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 2000) res(n / 2); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
console.log(`fps ${fps.toFixed(0)} · errores: ${errs.length}`);
for (const e of errs.slice(0, 12)) console.log('  ' + e);
await browser.close();
// la tira
try {
  const { execFileSync } = await import('node:child_process');
  execFileSync('python3', ['-c', `
from PIL import Image
import sys
fs = ['${OUT}/${name}_%d.jpg' % k for k in range(8)]
ims = [Image.open(f).convert('RGB') for f in fs]
w, h = ims[0].size
w2, h2 = w // 2, h // 2
sheet = Image.new('RGB', (w2 * 2, h2 * 4))
for i, im in enumerate(ims):
    sheet.paste(im.resize((w2, h2), Image.LANCZOS), ((i % 2) * w2, (i // 2) * h2))
sheet.save('${OUT}/${name}_hoja.jpg', quality=88)
`]);
  console.log('tira:', `${OUT}/${name}_hoja.jpg`);
} catch (e) { console.log('sin tira:', e.message.slice(0, 200)); }
