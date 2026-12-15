// Lo que se encuentra el jugador con las ayudas, en el juego de verdad:
//   1) quien abre el juego por primera vez tiene la ayuda de trazada puesta y el modo fácil quitado;
//   2) quien ya jugaba (ajustes guardados con la trazada quitada, como venía antes) la recibe puesta una vez; si la quita, se queda quitada;
//   3) el interruptor «Modo fácil» sale en Ajustes y en la salida, cambia el récord que se enseña y llega al coche, también en la pausa.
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
const lee = (p) => p.evaluate(() => { const g = window.__g, s = g.session; return { traza: g.settings.get('ayudaTrazada'), facil: g.settings.get('facil'), linea: !!(s && s.view && s.view.line), coche: !!(s && s.veh && s.veh.facil), sesion: !!(s && s.facil), record: s && s.record ? s.record.ms : null }; });
const foto = (p, n) => p.screenshot({ path: path.join(OUT, `ayudas_${n}.jpg`), type: 'jpeg', quality: 88 });

// 1) jugador nuevo
let ctx = await browser.createBrowserContext();
let p = await abre(ctx, '&directo=contrarreloj&circuito=barceloneta&coche=rambla');
let e = await lee(p);
ok(e.traza === true && e.linea, 'jugador nuevo: la trazada viene puesta y se ve la línea');
ok(e.facil === false && !e.coche, 'jugador nuevo: el modo fácil viene quitado');
for (let i = 0; i < 40; i++) { await espera(0.5); if (await p.evaluate(() => window.__g.session.state === 'carrera')) break; }
await espera(1); await foto(p, 'trazada');
await ctx.close();

// 2) jugador de antes, y 3) el modo fácil
ctx = await browser.createBrowserContext();
p = await abre(ctx, '', { nombre: 'Prueba', ayudaTrazada: false, volumen: 0.5 });
e = await lee(p); ok(e.traza === true, 'jugador de antes: la recibe puesta');
await p.evaluate(() => window.__g.ui.ajuste('ayudaTrazada', false));
await p.evaluate(() => { localStorage.setItem('gavacircuit.records', JSON.stringify({ 'barceloneta|rambla': { ms: 31000, sectores: [10000, 10000, 11000], fecha: 1 } })); localStorage.setItem('gavacircuit.records.facil', JSON.stringify({ 'barceloneta|rambla': { ms: 29000, sectores: [9000, 10000, 10000], fecha: 1 } })); });
await p.close();
p = await abre(ctx, '');
e = await lee(p); ok(e.traza === false, 'si la quita, se queda quitada al volver a abrir el juego');
await p.evaluate(() => { const g = window.__g; if (g.state === 'portada') g.ui._empezar ? g.ui._empezar() : g.ui.emit('empezar'); }); await espera(1);
const fila = (t) => p.evaluate((t) => { const f = Array.from(document.querySelectorAll('.fila-int')).find((x) => x.textContent.includes(t)); if (!f) return null; f.click(); return f.classList.contains('on'); }, t);
const rec = () => p.evaluate(() => document.querySelector('.res-marca').innerText.replace(/\s+/g, ' '));
await p.evaluate(() => window.__g.ui.ir('salida', { modo: 'contrarreloj', circuito: 'barceloneta', coche: 'rambla' })); await espera(1.5);
const r0 = await rec(), on = await fila('Modo fácil'); await espera(0.5); const r1 = await rec();
ok(on === true && /31[.,]0/.test(r0) && /29[.,]0/.test(r1) && /f[aá]cil/i.test(r1), `salida: el interruptor cambia el récord (${r0} → ${r1})`);
await foto(p, 'salida');
await p.evaluate(() => window.__g.ui.ir('ajustes')); await espera(1.5); await foto(p, 'ajustes');
ok(await p.evaluate(() => { const f = Array.from(document.querySelectorAll('.fila-int')).find((x) => x.textContent.includes('Modo fácil')); return !!f && f.classList.contains('on'); }), 'Ajustes: sale puesto');
await p.close();
p = await abre(ctx, '&directo=contrarreloj&circuito=barceloneta&coche=rambla');
e = await lee(p); ok(e.coche && e.sesion && e.record === 29000, 'en la pista, el coche va en modo fácil y con su récord');
await p.evaluate(() => window.__g.ui.ajuste('facil', false)); e = await lee(p);
ok(!e.coche && e.sesion, 'quitado en la pausa: el coche vuelve a chocar y los tiempos de esta salida siguen aparte');
await p.close();
p = await abre(ctx, '&directo=contrarreloj&circuito=barceloneta&coche=rambla');
e = await lee(p); ok(!e.coche && !e.sesion && e.record === 31000, 'al volver a salir, todo normal');
await p.evaluate(() => window.__g.ui.ajuste('facil', true)); e = await lee(p);
ok(e.coche && e.sesion && e.record === 29000, 'puesto en la pausa: se aplica enseguida y pasa a sus récords');
await browser.close();
console.log(`errores: ${errs.length}`); for (const x of errs.slice(0, 8)) console.log('  ' + x);
console.log(mal || errs.length ? `FALLAN ${mal}` : 'todo bien');
process.exit(mal || errs.length ? 1 : 0);
