// El paso de la versión publicada a esta, en un Chromium sin ventana y con las dos versiones de verdad. Lo que se vigila:
// que quien tiene guardada la anterior no se quede a medias cuando su código viejo recibe los ficheros nuevos de la web.
//   1) primera y única visita con la versión publicada: su service worker guarda el código, pero no los coches;
//   2) se publica esta: el juego se abre con el código guardado (el viejo) y la web nueva, y tiene que llegar a la portada,
//      con los coches y las cabinas de verdad;
//   3) con los coches ya guardados, esta versión se descarga y trae los suyos; se corta la red, y el botón «Actualizar»
//      pasa a ella, que abre con todos sus modelos.
//   node tools/test/actualiza.mjs [referencia de git = origin/main]        (necesita el juego en el 8140)
//   ROMPE=1 …   la web nueva sirve estropeados los coches que pide la versión vieja: la prueba tiene que fallar en el paso 2
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), JUEGO = 'http://127.0.0.1:8140';
const REF = process.argv[2] || 'origin/main';
const git = (...a) => new Promise((ok) => execFile('git', ['-C', RAIZ, ...a], { encoding: 'buffer', maxBuffer: 1 << 28 }, (e, o) => ok(e ? null : o)));
const MIME = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json; charset=utf-8', webp: 'image/webp', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', glb: 'model/gltf-binary', webmanifest: 'application/manifest+json', woff2: 'font/woff2', wasm: 'application/wasm' };
const version = (t) => (String(t).match(/VERSION = '([^']+)'/) || [])[1];
const VIEJA = version(await git('show', REF + ':src/game/config.js')), NUEVA = version(fs.readFileSync(path.join(RAIZ, 'src/game/config.js')));
if (VIEJA === NUEVA) { console.log(`${REF} ya es la ${NUEVA}: nada que comprobar`); process.exit(0); }
// los modelos de coche de cada versión, sacados de la lista de su service worker
const lista = (t) => Object.keys(JSON.parse(String(t).match(/const ARCHIVOS = (\{.*?\});/)[1])).filter((r) => /^assets\/models\/.*cars.*\.glb$/.test(r));
const DE_VIEJA = lista(await git('show', REF + ':sw.js')), DE_NUEVA = lista(fs.readFileSync(path.join(RAIZ, 'sw.js')));
let mal = 0, publicada = false, caida = false; const pedidos = new Set();
const di = (ok, t) => { if (!ok) mal++; console.log((ok ? 'ok   ' : 'FALLA ') + t); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// la web: primero lo que hay en REF (sacado de git) y, al publicar, lo que hay en la carpeta (el servidor de desarrollo).
// La ortofoto de 10 cm no está en git: siempre del servidor de desarrollo
const web = http.createServer(async (req, res) => {
  if (caida) return req.socket.destroy();
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1) || 'index.html';
  if (publicada) pedidos.add(ruta);
  if (!publicada && !ruta.startsWith('assets/map/ortho_hi/')) {
    const b = await git('show', `${REF}:${ruta}`);
    res.writeHead(b ? 200 : 404, { 'content-type': MIME[ruta.split('.').pop()] || 'application/octet-stream', 'cache-control': 'no-store', 'content-length': b ? b.length : 0 });
    return res.end(b || undefined);
  }
  if (process.env.ROMPE && DE_VIEJA.includes(ruta)) { res.writeHead(200, { 'content-type': MIME.glb }); return res.end('esto no es un modelo'); }
  http.get(`${JUEGO}/${ruta}`, (o) => { res.writeHead(o.statusCode, o.headers); o.pipe(res); }).on('error', () => { res.writeHead(502); res.end(); });
});
await new Promise((ok) => web.listen(0, '127.0.0.1', ok));
const url = `http://127.0.0.1:${web.address().port}/?sw=1&q=low`;
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--mute-audio', '--window-size=1280,720', ...GL_ARGS] });
const errs = []; let page;
const abre = async () => {
  const vieja = page; page = await browser.newPage(); if (vieja) await vieja.close();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 260)));
  page.on('console', (m) => { if (/sin modelos de coche|no car models|sin cabina/.test(m.text())) errs.push(m.text().slice(0, 260)); });
  await page.goto(url, { waitUntil: 'domcontentloaded' });
};
const portada = async (s) => { for (let i = 0; i < s * 2; i++) { if ((await page.evaluate(() => (window.__g ? window.__g.state : null)).catch(() => null)) === 'portada') return true; await espera(500); } return false; };
const coches = () => page.evaluate(async () => {
  const m = await import('/src/game/carModel.js'), c = await import('/src/game/cabina.js'), cfg = await import('/src/game/config.js');
  const lib = await m.loadCarLibrary(); await c.loadInteriors();
  return { version: cfg.VERSION, coches: lib.ready ? Object.keys(lib.cars).length : 0 };
}).catch((e) => ({ error: String(e).slice(0, 200) }));

await abre();
di(await portada(90), `primera visita, con la ${VIEJA}: llega a la portada`);
const g = await page.evaluate(async () => {
  await navigator.serviceWorker.ready; for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((f) => setTimeout(f, 200));
  const ks = (await (await caches.open('gc-juego')).keys()).map((k) => new URL(k.url).pathname);
  return { manda: !!navigator.serviceWorker.controller, n: ks.length, glb: ks.filter((k) => k.endsWith('.glb')).length };
});
di(g.manda && !g.glb, `su service worker guarda ${g.n} ficheros, y ninguno es un modelo (${g.glb})`);

publicada = true; errs.length = 0;
await abre();
di(await portada(process.env.ROMPE ? 40 : 90), `publicada la ${NUEVA}, se abre con el código guardado y llega a la portada`);
const a = await coches();
di(a.version === VIEJA && a.coches === 4 && !errs.length, `es la ${a.version} con ${a.coches} coches de verdad${errs.length ? ' · ' + errs[0] : ''}`);
di(DE_VIEJA.every((r) => pedidos.has(r)), `y sus ${DE_VIEJA.length} ficheros de coches los ha pedido a la web nueva`);

if (!mal) {
  const otra = await browser.newPage(); await otra.bringToFront();          // (irse a otra pestaña y volver: ver pwa.mjs)
  let hay = false;
  for (let i = 0; i < 120 && !hay; i++) { hay = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.waiting); }); if (!hay) await espera(500); }
  await page.bringToFront(); await otra.close();
  const guardados = await page.evaluate(async () => (await (await caches.open('gc-juego')).keys()).map((k) => new URL(k.url).pathname.slice(1)));
  di(hay && DE_NUEVA.every((r) => guardados.includes(r)), `la ${NUEVA} se descarga y espera, con sus ${DE_NUEVA.length} ficheros de coches ya guardados`);
  caida = true; web.closeAllConnections();                                 // (desde aquí, sin red)
  await page.evaluate(() => window.__g.ui.emit('empezar', {})); await espera(1500);
  const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
  await page.evaluate(() => document.querySelector('.menu-app.nueva').click()).catch(() => {});
  di(!!(await nav) && await portada(90), 'sin red, el botón «Actualizar» recarga y llega a la portada');
  const b = await coches();
  di(b.version === NUEVA && b.coches === 4 && !errs.length, `es la ${b.version} con ${b.coches} coches de verdad${errs.length ? ' · ' + errs[0] : ''}`);
}
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
await browser.close(); web.close(); web.closeAllConnections();
process.exit(mal ? 1 : 0);
