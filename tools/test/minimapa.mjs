// El minimapa con el plano de Gavà (src/world/townMap.js + src/ui/hud.js): corre una carrera con el piloto
// automático y, por el camino, saca recortes del minimapa con el circuito entero (norte arriba) y con el que gira con
// el coche, apunta la calle y el barrio que pone debajo y mide lo que cuesta pintarlo.
// Recortes en tools/test/capturas/mini_<circuito>_<vista>_<n>.png.
//   CIRCUITO=cantintorer node tools/test/minimapa.mjs [fotos=6]
//   MOVIL=1: pantalla de teléfono (844×390 ×3, calidad media) · Q=low|medium|high · BASE=url
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [nFotos = '6'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const MOVIL = !!process.env.MOVIL, circ = process.env.CIRCUITO || 'cantintorer';
const vp = MOVIL ? { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { width: 1600, height: 900, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(m.text())) errores.push(m.text().slice(0, 300)); });
await page.setViewport(vp);
const url = `${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=carrera&circuito=${circ}&vueltas=1&rivales=2&auto=1&q=${process.env.Q || 'medium'}`;
await page.goto(url, { waitUntil: 'domcontentloaded' });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const t0 = Date.now();
await page.waitForFunction(() => { const s = window.__g && window.__g.session; return s && s.state === 'carrera'; }, { timeout: 900000, polling: 500 });
const plano = await page.evaluate(() => { const p = window.__g.ui.hud.plano; return p ? { etiquetas: p.labels.length, calles: p.roads.length / p.RS } : null; });
if (!plano) { fallo('el HUD no tiene el plano de la ciudad'); await browser.close(); process.exit(1); }
console.log(`${circ}: en carrera a los ${((Date.now() - t0) / 1000).toFixed(0)} s · plano con ${plano.calles} tramos de calle y ${plano.etiquetas} nombres`);
// lo que cuesta: cada pintada del minimapa, y la de los trozos nuevos del plano
await page.evaluate(() => {
  const hud = window.__g.ui.hud, pl = hud.plano, M = (window.__mini = { pinta: [], prep: [] });
  const p0 = hud._pintaMapa.bind(hud), q0 = pl.prepare.bind(pl);
  hud._pintaMapa = (...a) => { const t = performance.now(); p0(...a); M.pinta.push(performance.now() - t); };
  pl.prepare = (...a) => { const t = performance.now(); const r = q0(...a); M.prep.push(performance.now() - t); return r; };
});
const recorte = async (nombre) => {
  const r = await page.evaluate(() => {
    const a = document.querySelector('.h-mapa').getBoundingClientRect(), b = document.querySelector('.h-calle');
    const c = b && b.classList.contains('ver') ? b.getBoundingClientRect() : a;
    const x0 = Math.min(a.left, c.left), y0 = Math.min(a.top, c.top), x1 = Math.max(a.right, c.right), y1 = Math.max(a.bottom, c.bottom);
    return { x: Math.max(0, x0 - 8), y: Math.max(0, y0 - 8), width: x1 - x0 + 16, height: y1 - y0 + 16 };
  });
  await page.screenshot({ path: path.join(OUT, nombre), clip: r });
};
const estado = () => page.evaluate(() => {
  const hud = window.__g.ui.hud, me = window.__g.session.me.veh.pos, s = window.__g.session;
  return { calle: hud.tCalle.data, zona: hud.tZona.data, ver: hud.elCalle.classList.contains('ver'), x: Math.round(me.x), z: Math.round(me.z), kmh: Math.round(s.veh.kmh), fin: window.__g.state !== 'juego' || s.state !== 'carrera' };
});
const resumen = async (vista) => {
  const M = await page.evaluate(() => { const M = window.__mini, o = { n: M.pinta.length, med: 0, max: 0, prep: 0, prepMax: 0 }; const s = [...M.pinta].sort((a, b) => a - b); o.med = s[Math.floor(s.length / 2)] || 0; o.p95 = s[Math.floor(s.length * 0.95)] || 0; o.max = s[s.length - 1] || 0; o.prepMax = Math.max(0, ...M.prep); M.pinta.length = 0; M.prep.length = 0; return o; });
  console.log(`  ${vista}: ${M.n} pintadas, mediana ${M.med.toFixed(2)} ms, p95 ${M.p95.toFixed(2)} ms, la peor ${M.max.toFixed(1)} ms (trozos del plano: la peor ${M.prepMax.toFixed(1)} ms)`);
  if (M.p95 > 6) fallo(`el minimapa (${vista}) cuesta demasiado: p95 ${M.p95.toFixed(1)} ms`);
};
// 1) el circuito entero: cuánto tarda en estar todo el plano
const tPl = Date.now();
await page.waitForFunction(() => !!window.__g.ui.hud._fondoKey, { timeout: 30000, polling: 100 }).catch(() => fallo('el plano del circuito entero no se completa'));
console.log(`  plano del circuito entero completo en ${((Date.now() - tPl) / 1000).toFixed(1)} s`);
const n = +nFotos;
for (let i = 0; i < Math.ceil(n / 2); i++) {
  await espera(i ? 5 : 1.5);
  const e = await estado();
  if (e.fin) break;
  await recorte(`mini_${circ}_norte_${i}${MOVIL ? '_movil' : ''}.png`);
  console.log(`  norte ${i}: (${e.x}, ${e.z}) ${e.kmh} km/h · «${e.calle}» · «${e.zona}»${e.ver ? '' : ' (sin enseñar)'}`);
}
await resumen('circuito entero');
// 2) el que gira con el coche
await page.evaluate(() => window.__g.ui.hud.alAjuste('minimapaGiro', true));
const vistas = [];
for (let i = 0; i < n; i++) {
  await espera(i ? 4 : 2);
  const e = await estado();
  if (e.fin) break;
  await recorte(`mini_${circ}_giro_${i}${MOVIL ? '_movil' : ''}.png`);
  vistas.push(e);
  console.log(`  giro ${i}: (${e.x}, ${e.z}) ${e.kmh} km/h · «${e.calle}» · «${e.zona}»${e.ver ? '' : ' (sin enseñar)'}`);
}
await resumen('girando con el coche');
if (!vistas.some((v) => v.ver && v.calle)) fallo('no pone nunca el nombre de la calle');
await page.screenshot({ path: path.join(OUT, `mini_${circ}_pantalla${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 84 });
await page.evaluate(() => window.__g.ui.hud.alAjuste('minimapaGiro', false));
const mem = await page.evaluate(() => { const p = window.__g.ui.hud.plano; return { trozos: p.tiles.size, caminos: p.paths.size }; });
console.log(`  en memoria: ${mem.trozos} trozos del plano (${(mem.trozos * 258 * 258 * 4 / 1048576).toFixed(1)} MB) y ${mem.caminos} trazos`);
console.log(`errores de consola: ${errores.length} ${errores.slice(0, 5).join(' | ')}`);
if (errores.length) mal++;
console.log(mal ? `${mal} cosas mal` : 'todo bien');
await browser.close();
process.exit(mal ? 1 : 0);
