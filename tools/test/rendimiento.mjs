// Dónde se va el tiempo de cada fotograma: abre el juego en un Chromium sin ventana, deja correr al piloto
// automático y mide los fps y los milisegundos de CPU de cada parte (sesión, mundo, reflejos, dibujado).
//   node tools/test/rendimiento.mjs ["consulta extra"] [segundos=12]
//   p. ej.  node tools/test/rendimiento.mjs "q=high&pr=1" 12
// Si los fps no cambian al bajar la resolución (pr=0.5), el límite es la CPU; si suben, la gráfica.
//   FRENO=4: el procesador frenado como el de un móvil · PARTES=1: lo que se lleva cada pieza del mundo (árboles, edificios…)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [extra = '', secs = '12', W = '1600', H = '900'] = process.argv.slice(2);
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const q = 'directo=contrarreloj&circuito=cantintorer&auto=1&sinui=1&coche=marina' + (extra ? '&' + extra : '');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: 1 });
const cdp = await page.createCDPSession();
if (+process.env.FRENO > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.FRENO });
await page.goto(base + '?' + q, { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 240; i++) {
  await new Promise((r) => setTimeout(r, 500));
  if (await page.evaluate(() => !!(window.__g && window.__g.session && window.__g.session.state === 'carrera' && window.__g.session.race.t > 2)).catch(() => false)) break;
}
await page.evaluate((PARTES) => {
  const g = window.__g, T = window.__T = { n: 0, t0: performance.now() };
  const wrap = (o, k, name) => { const f = o[k].bind(o); T[name] = 0; o[k] = (...a) => { const t = performance.now(); const r = f(...a); T[name] += performance.now() - t; return r; }; };
  // (los fotogramas, los que se dibujan: con el tope de 60 fps de core/frameCap.js no todas las llamadas de
  // requestAnimationFrame dibujan)
  const dib = g.world.render.bind(g.world); g.world.render = (...a) => { T.n++; return dib(...a); };
  wrap(g.world, 'update', 'mundo'); wrap(g.world, 'render', 'dibujo'); wrap(g.carEnv, 'update', 'reflejos'); wrap(g.fx, 'update', 'efectos');
  const s = g.session; wrap(s, 'frame', 'sesion');
  T.partes = [];
  if (PARTES) for (const k of ['terrain', 'groundDetail', 'grass', 'trees', 'buildings', 'streets', 'cars', 'props', 'landmarks', 'weather', 'atmo'])
    if (g.world[k] && typeof g.world[k].update === 'function') { wrap(g.world[k], 'update', 'w_' + k); T.partes.push(k); }
}, !!process.env.PARTES);
await new Promise((r) => setTimeout(r, +secs * 1000));
const r = await page.evaluate(() => {
  const T = window.__T, g = window.__g, dt = (performance.now() - T.t0) / 1000, n = T.n;
  const ms = (k) => +(T[k] / n).toFixed(2);
  return { fps: +(n / dt).toFixed(1), pr: +g.renderer.getPixelRatio().toFixed(2), llamadas: g.world.stats.calls, tri: +(g.world.stats.triangles / 1e6).toFixed(2),
    cpu_ms: { sesion: ms('sesion'), mundo: ms('mundo'), reflejos: ms('reflejos'), dibujo: ms('dibujo'), efectos: ms('efectos') },
    partes: T.partes.length ? Object.fromEntries(T.partes.map((k) => [k, ms('w_' + k)])) : undefined, gpu: g.renderer.getContext().getParameter(g.renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || 0x1F01) };
});
console.log(`[${extra}]`, JSON.stringify(r));
await browser.close();
