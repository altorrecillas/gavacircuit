// Gavá Circuit · la resolución después de una carrera con la gráfica ocupada por otro programa, en el juego de verdad.
// Los tiempos de fotograma que ve el regulador (core/sceneGovernor.js) son de mentira y salen de la resolución a la que se
// está dibujando, así no depende de lo ocupada que esté la máquina; el lienzo, los búferes y las carreras son los de
// siempre. La lógica, con muchos más casos y sin navegador, en resolucion_logica.mjs.
//   1) ocupada (28 ms a tope): baja; 2) libre (7 ms, pantalla de 144 Hz): vuelve al tope; 3) recargada (otro día): sigue en él
//   node tools/test/resolucion_ocupada.mjs [calidad=medium]      (servidor de desarrollo en BASE o el 8140)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/', q = process.argv[2] || 'medium';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', protocolTimeout: 900000, args: [...GL_ARGS, '--no-sandbox', '--mute-audio', '--window-size=1280,720'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|:878\d|workers\.dev|Failed to load resource|ERR_CONNECTION/.test(m.text())) errores.push(m.text()); });
let mal = 0;
const mira = (ok, t) => { if (!ok) mal++; console.log(`${ok ? 'bien ' : 'FALLA'} ${t}`); };
async function abre() {
  await page.goto(`${BASE}?auto=1&q=${q}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__g && window.__g.state === 'portada', { timeout: 300000, polling: 200 });
  await page.evaluate(() => {
    const g = window.__g, gv = g.governor, up = gv.update.bind(gv), set = gv.set.bind(gv);
    window.__ms = 7; window.__res = []; window.__suma = 0;
    let reloj = performance.now();
    // (ocho fotogramas de mentira por cada uno de verdad: con la máquina cargada salen pocos y tardaba cinco minutos)
    gv.update = () => { for (let i = 0; i < 8; i++) { const d = Math.max(1000 / 144, window.__ms * (0.15 + 0.85 * gv.pr * gv.pr)); reloj += d; if (g.renderer && window.__g.state === 'juego') window.__suma += d; up(d, reloj); } };
    gv.set = (pr) => { window.__res.push([window.__g.state, +pr.toFixed(2)]); set(pr); };
  });
  await page.keyboard.press('Enter'); await espera(1500);
}
// una carrera de `seg` segundos de los del regulador
async function carrera(ms, seg) {
  await page.evaluate((m) => { const g = window.__g; window.__ms = m; window.__res.length = 0; window.__suma = 0;
    g.play({ modo: 'carrera', circuito: 'cantintorer', coche: g.settings.get('coche'), vueltas: 3, rivales: 1, dificultad: 1, hora: 'tarde', clima: 'despejado' }); }, ms);
  await page.waitForFunction((s) => window.__g.state === 'juego' && window.__suma > s * 1000, { timeout: 240000, polling: 100 }, seg);
  const r = await page.evaluate(() => { const g = window.__g, c = g.renderer.domElement; return { pr: g.governor.pr, real: g.renderer.getPixelRatio(), ancho: c.width, tope: g.governor.cap, res: window.__res.slice(), mem: localStorage.getItem('gavacircuit.resolucion') }; });
  console.log(`     ${ms} ms: ${r.pr.toFixed(2)} (lienzo ${r.ancho}) · ${r.res.map((x) => x.join(' ')).join(', ') || 'sin cambios'} · ${r.mem || 'nada'}`);
  return r;
}
await abre();
await page.evaluate(() => localStorage.removeItem('gavacircuit.resolucion'));
const a = await carrera(28, 40);
mira(a.pr < 0.8 && a.mem, `ocupada: ${a.pr.toFixed(2)}, guardado`);
const b = await carrera(7, 26);
mira(b.pr > b.tope - 0.01 && Math.abs(b.real - b.pr) < 1e-6 && b.ancho === Math.floor(1280 * b.pr), `libre: vuelve a ${b.pr.toFixed(2)} (lienzo de ${b.ancho})`);
mira(b.res.filter(([s]) => s !== 'cargando').length <= 1, 'con un cambio a la vista como mucho');
await abre();
const c = await carrera(7, 6);
mira(c.pr > c.tope - 0.01 && !c.res.length, `recargada: ${c.pr.toFixed(2)}, sin cambios`);
mira(!errores.length, 'errores de consola: ' + errores.length + (errores.length ? ' · ' + errores.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(mal ? `${mal} fallos` : 'todo bien');
process.exitCode = mal ? 1 : 0;
