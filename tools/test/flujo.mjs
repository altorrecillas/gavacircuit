// El recorrido de verdad por los menús, con teclado, en un Chromium sin ventana: portada -> menú -> circuito -> coche ->
// carrera. Saca una captura de cada pantalla y avisa de los errores de la página.
//   node tools/test/flujo.mjs [nombre=flujo] [ancho=1600] [alto=900]      (necesita el servidor local en el puerto 8140)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [name = 'flujo', W = '1600', H = '900'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(t)) errs.push(t.slice(0, 300)); });
page.on('pageerror', (e) => errs.push('[excepción] ' + String(e.stack || e).slice(0, 600)));
await page.goto(base + '?q=' + (process.env.Q || 'alta'), { waitUntil: 'domcontentloaded' });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const estado = () => page.evaluate(() => { const g = window.__g; return g ? { estado: g.state, pantalla: g.ui.pantalla, sub: g.ui.pila && g.ui.pila.length ? g.ui.pila[g.ui.pila.length - 1].sub || g.ui.pila[g.ui.pila.length - 1].nombre || '' : '', sesion: g.session ? g.session.state : null } : null; }).catch(() => null);
const hasta = async (f, s = 120) => { for (let i = 0; i < s * 2; i++) { const e = await estado(); if (e && f(e)) return e; await espera(500); } return estado(); };
let k = 0;
const foto = async (que) => { await espera(1800); const f = path.join(OUT, `${name}_${String(k++).padStart(2, '0')}_${que}.jpg`); await page.screenshot({ path: f, type: 'jpeg', quality: 82 }); console.log(que, JSON.stringify(await estado())); };
await hasta((e) => e.estado === 'portada');
await foto('portada');
await page.keyboard.press('Enter');
await hasta((e) => e.pantalla === 'menu');
await foto('menu');
await page.keyboard.press('Enter');                      // primera opción del menú
await foto('circuito');
await page.keyboard.press('Enter');                      // el sitio que tiene el foco
await foto('recorrido');
await page.keyboard.press('Enter');                      // y su recorrido
await foto('coche');
await page.keyboard.press('Enter');                      // el coche elegido
await foto('salida');
await page.keyboard.press('Enter');                      // a la pista
const e = await hasta((x) => x.pantalla === 'hud' && x.sesion && x.sesion !== 'carga', 90);
await espera(6000);
await foto('carrera');
await page.keyboard.press('Escape');
await foto('pausa');
console.log(`errores: ${errs.length}`);
for (const x of errs.slice(0, 10)) console.log('  ' + x);
await browser.close();
