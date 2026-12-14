// La aplicación instalable, de verdad, en un Chromium sin ventana: que el navegador la dé por instalable (manifiesto,
// iconos y service worker), que el service worker guarde el juego y que, cortada la red, el juego vuelva a abrir.
//   node tools/test/pwa.mjs            (servidor local en el puerto 8140; registra sw.js con ?sw=1)
//   BASE=https://gavacircuit.torrecillas.cat/ node tools/test/pwa.mjs       contra la web publicada
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
import http from 'node:http';
const origen = process.env.BASE || 'http://127.0.0.1:8140/';
const local = /127\.0\.0\.1|localhost/.test(origen);
// En local la página se pide a través de un intermediario de esta prueba (se cierra al acabar): reenvía todo al
// servidor del juego y, cuando se le dice, entrega un sw.js distinto para ensayar el paso a una versión nueva.
let swNuevo = false, puente = null;
if (local) {
  puente = http.createServer((req, res) => {
    const r = http.request(origen.replace(/\/$/, '') + req.url, { method: req.method, headers: { ...req.headers, host: new URL(origen).host } }, (o) => {
      if (swNuevo && req.url.split('?')[0] === '/sw.js') {
        const t = []; o.on('data', (d) => t.push(d));
        o.on('end', () => { const b = Buffer.from(Buffer.concat(t).toString().replace(/const HUELLA = "[^"]*"/, 'const HUELLA = "prueba00"')); res.writeHead(200, { ...o.headers, 'content-length': b.length }); res.end(b); });
      } else { res.writeHead(o.statusCode, o.headers); o.pipe(res); }
    });
    r.on('error', () => { res.writeHead(502); res.end(); });
    req.pipe(r);
  });
  await new Promise((f) => puente.listen(0, '127.0.0.1', f));
}
const base = local ? `http://127.0.0.1:${puente.address().port}/` : origen;
const url = base + (local ? '?sw=1&q=low' : '?q=low');
let mal = 0;
const di = (ok, t) => { if (!ok) mal++; console.log((ok ? 'ok   ' : 'FALLA ') + t); };
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720', ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const errs = [];
page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300)));
const estado = () => page.evaluate(() => (window.__g ? window.__g.state : null)).catch(() => null);
const hastaPortada = async (s = 150) => { for (let i = 0; i < s * 2; i++) { if ((await estado()) === 'portada') return true; await espera(500); } return false; };

// ---- 1. primera visita: el juego arranca y el service worker se instala y toma la página
await page.goto(url, { waitUntil: 'domcontentloaded' });
di(await hastaPortada(), 'primera visita: el juego llega a la portada');
const sw = await page.evaluate(async () => {
  const r = await navigator.serviceWorker.ready;
  for (let i = 0; i < 100 && !navigator.serviceWorker.controller; i++) await new Promise((f) => setTimeout(f, 200));
  const v = await new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = (e) => res(e.data); r.active.postMessage({ tipo: 'version' }, [c.port2]); setTimeout(() => res(null), 3000); });
  return { activo: !!r.active, controla: !!navigator.serviceWorker.controller, v };
});
di(sw.activo && sw.controla, `service worker activo y al mando de la página${sw.v ? ' · versión ' + sw.v.version + ' · huella ' + sw.v.huella : ''}`);
const config = fs.readFileSync(path.join(RAIZ, 'src/game/config.js'), 'utf8').match(/VERSION = '([^']+)'/)[1];
if (local) di(sw.v && sw.v.version === config, `la versión del service worker es la del juego (${config})`);
const enMenu = await page.evaluate(() => { const g = window.__g; return g.ui.version; });
di(local ? enMenu === config : !!enMenu, `la interfaz enseña la versión v${enMenu}`);

// ---- 2. instalable según el navegador
const cdp = await page.createCDPSession();
const man = await cdp.send('Page.getAppManifest');
let m = null; try { m = JSON.parse(man.data); } catch (_) {}
di(!!m && !man.errors.length, 'manifiesto leído sin errores' + (man.errors.length ? ': ' + man.errors.map((e) => e.message).join('; ') : ''));
if (m) {
  di(m.display === 'fullscreen' && m.orientation === 'landscape', `se abre a pantalla completa y apaisado (${m.display}, ${m.orientation})`);
  for (const ic of m.icons) {
    const r = await page.evaluate(async (src) => { const b = await (await fetch(src)).blob(); const i = await createImageBitmap(b); return i.width + 'x' + i.height; }, ic.src);
    di(r === ic.sizes, `icono ${ic.src} ${r} (${ic.purpose})`);
  }
}
const inst = await cdp.send('Page.getInstallabilityErrors');
const graves = (inst.installabilityErrors || []).filter((e) => !/in-incognito|platform-not-supported|not-from-secure-origin/.test(e.errorId));
di(!graves.length, 'el navegador la da por instalable' + (graves.length ? ': ' + graves.map((e) => e.errorId).join(', ') : ''));

// ---- 3. segunda visita: todo pasa por el service worker y se queda guardado
const cuenta = () => page.evaluate(async () => { const c = await caches.open('gc-juego'); const ks = await c.keys(); let b = 0; for (const k of ks) { const r = await c.match(k); b += +(r.headers.get('content-length') || 0); } return { n: ks.length, mb: b / 1e6 }; });
const c1 = await cuenta();
await page.reload({ waitUntil: 'domcontentloaded' });
di(await hastaPortada(), 'segunda visita: llega a la portada');
const c2 = await cuenta();
di(c1.n >= 100 && c2.n > c1.n, `guardado al instalar: ${c1.n} ficheros (${c1.mb.toFixed(1)} MB) · tras la segunda visita: ${c2.n} (${c2.mb.toFixed(0)} MB)`);

// ---- 4. sin red: el juego abre igual, y se puede empezar una contrarreloj
await page.setOfflineMode(true);
const t0 = Date.now();
await page.reload({ waitUntil: 'domcontentloaded' });
di(await hastaPortada(90), `sin conexión: llega a la portada en ${((Date.now() - t0) / 1000).toFixed(1)} s`);
await page.evaluate(() => window.__g.ui.emit('empezar', {}));
await espera(1500);
const menu = await page.evaluate(() => ({ pantalla: window.__g.ui.pantalla, ver: (document.querySelector('.menu-ver') || {}).textContent || '' }));
di(menu.pantalla === 'menu' && /^v\d+\.\d+\.\d+/.test(menu.ver), `sin conexión: menú con la versión en la esquina («${menu.ver}»)`);
await page.setOfflineMode(false);

// ---- 5. sale una versión nueva: se descarga sola, espera, y el botón «Actualizar» del menú pasa a ella
if (local) {
  swNuevo = true;
  await page.reload({ waitUntil: 'domcontentloaded' });
  di(await hastaPortada(90), 'con una versión nueva publicada: el juego abre con la que tenía');
  // El juego pregunta por la versión nueva al abrirse y al volver a su pestaña. Este navegador sin ventana aplaza esa
  // comprobación mientras la página dibuja sin parar (le pasa a cualquier página con un bucle de dibujo, no solo al
  // juego), así que se hace lo que haría un jugador: irse un momento a otra pestaña y volver.
  const otra = await browser.newPage();
  await otra.bringToFront();
  let espera1 = false;
  for (let i = 0; i < 180 && !espera1; i++) { espera1 = await page.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration(); return !!(r && r.waiting); }); if (!espera1) await espera(500); }
  await page.bringToFront(); await otra.close();
  di(espera1, 'la versión nueva se descarga y se queda esperando (no cambia nada a mitad de partida)');
  await page.evaluate(() => window.__g.ui.emit('empezar', {}));
  await espera(1500);
  const boton = await page.evaluate(() => { const b = document.querySelector('.menu-app.nueva'); return b ? b.textContent : null; });
  di(boton === 'Actualizar', `el menú ofrece «${boton}» junto a la versión`);
  const nav = page.waitForNavigation({ waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => null);
  await page.evaluate(() => document.querySelector('.menu-app.nueva').click());
  di(!!(await nav), 'al pulsarlo, el juego se recarga');
  di(await hastaPortada(90), 'y vuelve a la portada');
  const v2 = await page.evaluate(async () => { const r = await navigator.serviceWorker.ready; return new Promise((res) => { const c = new MessageChannel(); c.port1.onmessage = (e) => res(e.data); r.active.postMessage({ tipo: 'version' }, [c.port2]); setTimeout(() => res(null), 3000); }); });
  di(v2 && v2.huella === 'prueba00', `ya manda la versión nueva (huella ${v2 && v2.huella})`);
  const sinBoton = await page.evaluate(async () => { window.__g.ui.emit('empezar', {}); await new Promise((f) => setTimeout(f, 1200)); return !document.querySelector('.menu-app.nueva'); });
  di(sinBoton, 'y el botón de actualizar desaparece');
}

console.log(mal ? `FALLAN ${mal}` : 'todo bien');
for (const e of errs.slice(0, 6)) console.log('  [excepción] ' + e);
await browser.close();
if (puente) puente.close();
process.exit(mal ? 1 : 0);
