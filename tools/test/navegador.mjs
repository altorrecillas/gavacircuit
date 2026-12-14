// El juego en un Chromium sin ventana (con la gráfica de verdad): arranca una sesión directa, deja que el piloto
// automático conduzca y saca capturas y el estado de la carrera. Para ver que todo encaja sin abrir el navegador.
//   node tools/test/navegador.mjs "<consulta>" [segundos=40] [nombre=prueba] [ancho=1600] [alto=900]
//   p. ej.  node tools/test/navegador.mjs "directo=contrarreloj&circuito=cantintorer&auto=1&fps=1" 60 crono
// Necesita el servidor local (node tools/dev_server.mjs 8140). GL=gpu|vulkan|swiftshader elige la gráfica.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [query = 'directo=contrarreloj&auto=1&fps=1', secs = '40', name = 'prueba', W = '1600', H = '900'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: 1 });
const errs = [];
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' || /sin interfaz|sin sonido|context lost/i.test(t)) errs.push(`[${m.type()}] ${t.slice(0, 300)}`); else if (process.env.LOG) console.log('  consola:', t.slice(0, 200)); });
page.on('pageerror', (e) => errs.push('[excepción] ' + String(e.stack || e).slice(0, 600)));
page.on('requestfailed', (r) => { if (!/ortho_hi|8788|8787/.test(r.url())) errs.push('[red] ' + r.url().slice(-80) + ' ' + (r.failure()?.errorText || '')); });
const t0 = Date.now();
await page.goto(base + '?' + query, { waitUntil: 'domcontentloaded' });
const estado = () => page.evaluate(() => {
  const g = window.__g; if (!g) return null;
  const s = g.session, r = g.world.stats;
  return { estado: g.state, pantalla: g.ui.pantalla, llamadas: r.calls, tri: r.triangles, sesion: s ? { estado: s.state, t: +s.race.t.toFixed(1), kmh: Math.round(s.veh.kmh), vuelta: s.me.lap, vueltas: s.me.laps, mejor: s.me.best, puesto: s.me.place, de: s.entries.length, x: Math.round(s.veh.pos.x), z: Math.round(s.veh.pos.z), resets: s.me.resets, fantasmas: s.ghosts.length, online: s.onlineState } : null };
}).catch(() => null);
let listo = false;
for (let i = 0; i < 240 && !listo; i++) { await new Promise((r) => setTimeout(r, 500)); const e = await estado(); listo = !!e && e.estado !== 'carga' && e.estado !== 'cargando'; }
console.log(`listo en ${((Date.now() - t0) / 1000).toFixed(1)} s:`, JSON.stringify(await estado()));
// ANTES='código': se ejecuta en la página cuando la sesión está lista (p. ej. para forzar el nitro en las capturas)
if (process.env.ANTES) await page.evaluate(process.env.ANTES);
const cada = Math.max(2, +secs / 6);
for (let k = 0; k * cada < +secs; k++) {
  await new Promise((r) => setTimeout(r, cada * 1000));
  const f = path.join(OUT, `${name}_${String(k).padStart(2, '0')}.jpg`);
  await page.screenshot({ path: f, type: 'jpeg', quality: 82 });
  console.log(`${((k + 1) * cada).toFixed(0)} s`, JSON.stringify(await estado()));
}
const fps = await page.evaluate(() => new Promise((res) => { let n = 0; const t = performance.now(); const f = () => { n++; if (performance.now() - t > 2000) res(n / 2); else requestAnimationFrame(f); }; requestAnimationFrame(f); }));
console.log(`fps ${fps.toFixed(0)} · errores: ${errs.length}`);
for (const e of errs.slice(0, 12)) console.log('  ' + e);
await browser.close();
