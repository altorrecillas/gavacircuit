// Lo que se encuentra el jugador con las ayudas, en el juego de verdad:
//   1) quien abre el juego por primera vez tiene la ayuda de trazada puesta;
//   2) quien ya jugaba (ajustes guardados con la trazada quitada, como venía antes) la recibe puesta una vez; si la quita, se queda quitada;
//      igual con la cámara: se empieza con la persecución lejana, también quien tenía la cercana de antes, pero no quien
//      juega desde el capó, el parachoques o dentro;
//   3) el «Modo fácil» ya no existe (las farolas y los árboles se rompen siempre, tools/test/rompibles.mjs): no sale en
//      ninguna pantalla, y quien lo usaba conserva sus récords y su fantasma, juntos con los demás (el mejor de cada uno).
//   node tools/test/ayudas.mjs        (necesita el juego en el 8140)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0; const errs = [];
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720', ...GL_ARGS] });
async function abre(ctx, query, guardado) {
  const page = await ctx.newPage(); await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300)));
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/net::ERR_/.test(t)) errs.push(t.slice(0, 300)); });
  if (guardado) await page.evaluateOnNewDocument((a) => { if (!localStorage.getItem('gavacircuit.ajustes')) localStorage.setItem('gavacircuit.ajustes', JSON.stringify(a)); }, guardado);
  await page.goto('http://127.0.0.1:8140/?q=low' + query, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 300; i++) { await espera(0.5); const s = await page.evaluate(() => { const g = window.__g; return g && (g.state === 'juego' ? g.session && g.session.state !== 'montando' : g.state === 'portada' || g.state === 'menu'); }).catch(() => false); if (s) break; }
  return page;
}
const lee = (p) => p.evaluate(() => { const g = window.__g, s = g.session; return { traza: g.settings.get('ayudaTrazada'), cam: g.rig.mode, linea: !!(s && s.view && s.view.line), record: s && s.record ? s.record.ms : null }; });
const foto = (p, n) => p.screenshot({ path: path.join(OUT, `ayudas_${n}.jpg`), type: 'jpeg', quality: 88 });

// 1) jugador nuevo
let ctx = await browser.createBrowserContext();
let p = await abre(ctx, '&directo=contrarreloj&circuito=barceloneta&coche=rambla');
let e = await lee(p);
ok(e.traza === true && e.linea, 'jugador nuevo: la trazada viene puesta y se ve la línea');
ok(e.cam === 1, `jugador nuevo: corre con la persecución lejana (cámara ${e.cam})`);
for (let i = 0; i < 40; i++) { await espera(0.5); if (await p.evaluate(() => window.__g.session.state === 'carrera')) break; }
await espera(1); await foto(p, 'trazada');
await ctx.close();

// 2) jugador de antes, y 3) sus récords del modo fácil
ctx = await browser.createBrowserContext();
p = await abre(ctx, '', { nombre: 'Prueba', ayudaTrazada: false, volumen: 0.5, camara: 0 });
e = await lee(p); ok(e.traza === true, 'jugador de antes: la recibe puesta');
ok(e.cam === 1, `jugador de antes, con la cámara cercana: pasa a la lejana (cámara ${e.cam})`);
await p.evaluate(() => window.__g.ui.ajuste('camara', 0));
await p.evaluate(() => window.__g.ui.ajuste('ayudaTrazada', false));
await p.evaluate(() => {
  const r = (ms) => ({ ms, sectores: [10000, 10000, ms - 20000], fecha: 1 });
  localStorage.setItem('gavacircuit.records', JSON.stringify({ 'barceloneta|rambla': r(31000), 'centre|rambla': r(61000) }));
  localStorage.setItem('gavacircuit.records.facil', JSON.stringify({ 'barceloneta|rambla': r(29000), 'centre|rambla': r(65000), 'gavamar|urbano': r(80000) }));
});
await p.close();
p = await abre(ctx, '');
e = await lee(p); ok(e.traza === false, 'si la quita, se queda quitada al volver a abrir el juego');
ok(e.cam === 0, `si vuelve a la cámara cercana, se queda en ella (cámara ${e.cam})`);
await p.evaluate(() => { const g = window.__g; if (g.state === 'portada') g.ui._empezar ? g.ui._empezar() : g.ui.emit('empezar'); }); await espera(1);
const G = await p.evaluate(() => { const r = window.__g.records; return { mejor: r.get('barceloneta', 'rambla'), normal: r.get('centre', 'rambla'), solo: r.get('gavamar', 'urbano'), viejo: localStorage.getItem('gavacircuit.records.facil') }; });
ok(G.mejor.ms === 29000 && G.mejor.aparte && G.normal.ms === 61000 && !G.normal.aparte && G.solo.ms === 80000 && G.viejo === null, 'los récords de los dos modos, juntos: queda el mejor de cada circuito y coche');
const texto = () => p.evaluate(() => document.body.innerText);
await p.evaluate(() => window.__g.ui.ir('salida', { modo: 'contrarreloj', circuito: 'barceloneta', coche: 'rambla' })); await espera(1.5);
const r0 = await p.evaluate(() => document.querySelector('.res-marca').innerText.replace(/\s+/g, ' '));
ok(/29[.,]0/.test(r0) && !/modo f[aá]cil/i.test(await texto()), `salida: sale ese récord y no hay modo fácil (${r0})`);
await foto(p, 'salida');
await p.evaluate(() => window.__g.ui.ir('ajustes')); await espera(1.5); await foto(p, 'ajustes');
ok(!/modo f[aá]cil/i.test(await texto()), 'Ajustes: no hay modo fácil');
await p.close();
p = await abre(ctx, '&directo=contrarreloj&circuito=barceloneta&coche=rambla');
e = await lee(p); ok(e.record === 29000, 'en la pista, corre contra ese récord');
await ctx.close();
ctx = await browser.createBrowserContext();
p = await abre(ctx, '', { nombre: 'Prueba', v: 2, camara: 2 });
e = await lee(p); ok(e.cam === 2, `quien juega desde el capó sigue en el capó (cámara ${e.cam})`);
await browser.close();
console.log(`errores: ${errs.length}`); for (const x of errs.slice(0, 8)) console.log('  ' + x);
console.log(mal || errs.length ? `FALLAN ${mal}` : 'todo bien');
process.exit(mal || errs.length ? 1 : 0);
