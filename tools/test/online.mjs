// Carrera en línea de verdad: dos navegadores sin ventana entran en la misma sala (servidor de salas local en
// 8787), el anfitrión da la salida y los dos corren con el piloto automático. Se comprueba que cada uno ve al otro
// donde el otro dice estar, que la salida es simultánea y que los dos acaban con la misma clasificación.
//   node tools/test/online.mjs [circuito=bruguers] [vueltas=1]
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [circuito = 'bruguers', vueltas = '1'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--window-size=1280,720', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...GL_ARGS] });
const errs = [];
const abrir = async (nombre, q) => {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error' && !/404|ERR_CONNECTION_REFUSED/.test(m.text())) errs.push(`[${nombre}] ${m.text().slice(0, 300)}`); });
  page.on('pageerror', (e) => errs.push(`[${nombre} excepción] ${String(e.stack || e).slice(0, 500)}`));
  await page.goto(base + '?' + q, { waitUntil: 'domcontentloaded' });
  await page.evaluate((n) => { try { const k = 'gavacircuit.ajustes', v = JSON.parse(localStorage.getItem(k) || '{}'); v.nombre = n; localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} }, nombre);
  await page.reload({ waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 240; i++) { await espera(500); if (await page.evaluate(() => !!window.__g && window.__g.state !== 'carga').catch(() => false)) break; }
  return page;
};
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (page, fn, s = 60, arg) => { for (let i = 0; i < s * 4; i++) { if (await page.evaluate(fn, arg).catch(() => false)) return true; await espera(250); } return false; };
let mal = 0; const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };

const A = await abrir('Ana', 'sinui=1&auto=1&fps=1&coche=urbano'), B = await abrir('Berto', 'sinui=1&auto=1&fps=1&coche=garraf');
console.log('dos navegadores listos');
await A.evaluate((c, v) => { const g = window.__g; g.settings.set('circuito', c); g.settings.set('vueltas', +v); g.settings.set('coche', 'urbano'); return g.salaAccion({ accion: 'crear' }); }, circuito, vueltas);
if (!await hasta(A, () => window.__g.sala && window.__g.sala.estado === 'dentro', 20)) fallo('A no entra en la sala: ' + await A.evaluate(() => window.__g.sala && window.__g.sala.mensaje));
const codigo = await A.evaluate(() => window.__g.sala.codigo);
console.log('sala', codigo);
await B.evaluate((c) => { const g = window.__g; g.settings.set('coche', 'garraf'); return g.salaAccion({ accion: 'unirse', codigo: c }); }, codigo);
if (!await hasta(B, () => window.__g.sala && window.__g.sala.estado === 'dentro' && window.__g.sala.jugadores.size === 1, 20)) fallo('B no entra');
if (!await hasta(A, () => window.__g.sala.jugadores.size === 1 && [...window.__g.sala.jugadores.values()][0].coche === 'garraf', 20)) fallo('A no ve a B con su coche');
console.log('  A ve:', JSON.stringify(await A.evaluate(() => window.__g.sala.vista())).slice(0, 400));
console.log('  B ve:', JSON.stringify(await B.evaluate(() => window.__g.sala.vista())).slice(0, 400));
await B.evaluate(() => window.__g.salaAccion({ accion: 'listo', listo: true }));
await A.evaluate(() => window.__g.salaAccion({ accion: 'empezar' }));
const enCarrera = () => window.__g.session && window.__g.session.state === 'carrera';
const [ra, rb] = await Promise.all([hasta(A, enCarrera, 90), hasta(B, enCarrera, 90)]);
if (!ra || !rb) fallo(`no arrancan los dos: A ${ra} B ${rb}`);
const foto = () => window.__g.session ? (() => { const s = window.__g.session, o = s.entries.find((e) => e.remote); return { t: +s.race.t.toFixed(2), yo: [+s.veh.pos.x.toFixed(1), +s.veh.pos.z.toFixed(1)], kmh: Math.round(s.veh.kmh), otro: o ? [+o.veh.pos.x.toFixed(1), +o.veh.pos.z.toFixed(1)] : null, puesto: s.me.place, fin: s.me.finished, otroFin: o && o.finished, n: s.entries.length }; })() : null;
let peor = 0;
for (let k = 0; k < 40; k++) {
  await espera(3000);
  const [a, b] = await Promise.all([A.evaluate(foto), B.evaluate(foto)]);
  if (!a || !b) break;
  // lo que A cree de B frente a lo que B dice de sí mismo (con el retraso de red, unos metros a esa velocidad)
  const dA = Math.hypot(a.otro[0] - b.yo[0], a.otro[1] - b.yo[1]), dB = Math.hypot(b.otro[0] - a.yo[0], b.otro[1] - a.yo[1]);
  const tol = 6 + Math.max(a.kmh, b.kmh) / 3.6 * 0.45;
  if (!a.fin && !b.fin) { peor = Math.max(peor, dA, dB); if (dA > tol || dB > tol) fallo(`a los ${a.t} s: A ve a B a ${dA.toFixed(1)} m de donde está, B ve a A a ${dB.toFixed(1)} m (tolerancia ${tol.toFixed(1)})`); }
  if (k % 3 === 0) console.log(`  t ${a.t}/${b.t} s · A ${a.kmh} km/h ${a.puesto}.º · B ${b.kmh} km/h ${b.puesto}.º · error de posición ${dA.toFixed(1)} / ${dB.toFixed(1)} m`);
  if (k === 2) { await A.screenshot({ path: path.join(OUT, 'online_A.jpg'), type: 'jpeg', quality: 80 }); await B.screenshot({ path: path.join(OUT, 'online_B.jpg'), type: 'jpeg', quality: 80 }); }
  if (Math.abs(a.t - b.t) > 1.5 && !a.fin && !b.fin) fallo(`relojes separados ${Math.abs(a.t - b.t).toFixed(2)} s`);
  if (a.fin && b.fin && a.otroFin && b.otroFin) break;
}
const tabla = (p) => p.evaluate(() => { const s = window.__g.session; return s ? s.results().tabla.map((r) => `${r.nombre} ${r.total}${r.abandono ? ' (abandono)' : ''}`) : null; });
const [ta, tb] = [await tabla(A), await tabla(B)];
console.log('  clasificación en A:', ta && ta.join(' · ')); console.log('  clasificación en B:', tb && tb.join(' · '));
if (!ta || !tb || ta.join() !== tb.join()) fallo('las dos clasificaciones no coinciden');
console.log(`peor error de posición ${peor.toFixed(1)} m · errores de consola: ${errs.length}`);
for (const e of errs.slice(0, 10)) console.log('  ' + e);
await browser.close();
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
