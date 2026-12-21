// Gavá Circuit · prueba del tope de 60 fotogramas por segundo (src/core/frameCap.js).
//
// Un Chromium sin ventana no tiene pantalla de verdad, así que la página recibe una pantalla de mentira: antes de
// que arranque el juego, requestAnimationFrame se cambia por uno que salta cada 1000/HZ ms con la hora del refresco
// (si llega tarde, la del último refresco, como una pantalla de verdad). En una contrarreloj con el piloto automático
// se cuentan los fotogramas que el juego dibuja de verdad (world.render) durante unos segundos:
//   · a 120 Hz sin tope (?fps=0), lo que da de sí esta máquina (la referencia: si no llega a 60, la prueba lo dice);
//   · a 60 Hz con el tope: no se pierde ninguno (lo mismo que sin tope, hasta 60);
//   · a 90, 120 y 144 Hz con el tope: como mucho 60, y no menos de lo que daba la máquina (hasta 57);
//   · a 120 Hz con ?fps=30: 30.
//   node tools/test/tope_fps.mjs [calidad=low] [segundos=6]      (servidor de desarrollo en BASE o http://127.0.0.1:8140/)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const [q = 'low', secs = '6'] = process.argv.slice(2);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let fallos = 0;
const di = (ok, que) => { if (!ok) fallos++; console.log((ok ? 'ok   ' : 'FALLA ') + que); };

function pantalla(hz) {
  const periodo = 1000 / hz, t0 = performance.now();
  let cola = [], ids = 0, reloj = 0, ultimo = -1;
  const refresco = () => Math.floor((performance.now() - t0) / periodo);
  const espera = (k) => { reloj = setTimeout(salta, Math.max(1, Math.ceil(t0 + k * periodo - performance.now()))); };
  const salta = () => {
    reloj = 0;
    const k = refresco();
    if (k <= ultimo) { espera(ultimo + 1); return; }     // (un temporizador que salta un pelo antes: el mismo refresco)
    ultimo = k;
    const ts = t0 + k * periodo, toca = cola;
    cola = [];
    for (const [, f] of toca) { try { f(ts); } catch (e) { setTimeout(() => { throw e; }); } }
  };
  window.requestAnimationFrame = (f) => { cola.push([++ids, f]); if (!reloj) espera(Math.max(ultimo, refresco()) + 1); return ids; };
  window.cancelAnimationFrame = (id) => { cola = cola.filter((e) => e[0] !== id); };
}

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new',
  args: [...GL_ARGS, '--no-sandbox', '--window-size=960,540', '--disable-gpu-vsync', '--disable-frame-rate-limit'] });
const errores = [];
async function mide(hz, extra) {
  const page = await browser.newPage();
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource/.test(m.text())) errores.push(m.text()); });
  await page.setViewport({ width: 960, height: 540, deviceScaleFactor: 1 });
  await page.evaluateOnNewDocument(pantalla, hz);
  await page.goto(`${BASE}?directo=contrarreloj&circuito=cantintorer&auto=1&sinui=1&q=${q}&pr=1${extra}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__g && window.__g.session && window.__g.session.state === 'carrera' && window.__g.session.race.t > 2, { timeout: 300000, polling: 500 });
  await espera(1500);
  const r = await page.evaluate((secs) => new Promise((res) => {
    const w = window.__g.world, f = w.render.bind(w);
    let n = 0, llamadas = 0, sigue = true;
    w.render = (...a) => { n++; return f(...a); };
    const cuenta = () => { llamadas++; if (sigue) requestAnimationFrame(cuenta); }; requestAnimationFrame(cuenta);
    setTimeout(() => { sigue = false; w.render = f; res({ fps: n / secs, raf: llamadas / secs }); }, secs * 1000);
  }), +secs);
  await page.close();
  return r;
}
const linea = (que, r) => `${que}: dibuja ${r.fps.toFixed(1)} fps (requestAnimationFrame ${r.raf.toFixed(0)}/s)`;

const ref = await mide(120, '&fps=0');
console.log('     ' + linea('a 120 Hz sin tope, lo que da esta máquina', ref));
di(ref.fps > 62, `la máquina pasa de 60 sin tope (${ref.fps.toFixed(1)}): si no, el tope no se puede ver`);
const suelo = Math.min(57, ref.fps * 0.95);
const r60 = await mide(60, '');
di(r60.fps >= Math.min(57, ref.fps * 0.93) && r60.fps <= 61, linea('a 60 Hz con el tope, sin perder ninguno', r60));
for (const hz of [90, 120, 144]) {
  const r = await mide(hz, '');
  di(r.fps <= 61 && r.fps >= suelo - (hz === 144 ? 1 : 0), linea(`a ${hz} Hz con el tope, como mucho 60`, r));
}
const r30 = await mide(120, '&fps=30');
di(r30.fps >= 28.5 && r30.fps <= 31, linea('a 120 Hz con ?fps=30', r30));
di(!errores.length, `sin errores en la consola${errores.length ? ': ' + errores.slice(0, 3).join(' | ') : ''}`);
await browser.close();
console.log(`${fallos} fallos`);
process.exit(fallos ? 1 : 0);
