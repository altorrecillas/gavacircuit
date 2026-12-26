// Gavá Circuit · la resolución dinámica al empezar las carreras en un móvil (core/sceneGovernor.js, con
// memoria «gavacircuit.resolucion»). Cada cambio de resolución rehace el lienzo y los búferes del posproceso: en un
// móvil es un tirón que se ve. Se corren cuatro carreras con el piloto automático y se apunta cada cambio, con su fase
// (carga, que no se ve, previa, cuenta o carrera) hasta los 40 s de carrera:
//   1) la primera de la sesión; 2) otra seguida; 3) tras recargar la página (otro día), con la memoria; 4) tras
//   recargar sin la memoria (como antes de tenerla). Bien si la primera deja guardado su nivel y con memoria no hay
//   más de un cambio a la vista ni más que sin ella.
//   node tools/test/resolucion.mjs [freno=4] [calidad=medium]      (servidor de desarrollo en BASE o el 8140)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const FRENO = +(process.argv[2] || 4), q = process.argv[3] || 'medium', CIRCUITO = process.env.CIRCUITO || 'cantintorer';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', protocolTimeout: 900000, args: [...GL_ARGS, '--no-sandbox', '--mute-audio', '--window-size=844,390'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource/.test(m.text())) errores.push(m.text()); });
await page.emulate({ viewport: { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true, isLandscape: true }, userAgent: ANDROID });
const cdp = await page.createCDPSession();
if (FRENO > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: FRENO });

async function abre() {
  await page.goto(`${BASE}?auto=1&q=${q}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__g && window.__g.state === 'portada', { timeout: 600000, polling: 100 });
  // cada cambio de resolución, con la fase en que pasa
  await page.evaluate(() => {
    const g = window.__g, gv = g.governor, s0 = gv.set.bind(gv);
    window.__res = [];
    gv.set = (pr) => {
      const s = g.session, f = g.state === 'cargando' ? 'carga' : !s ? g.state : s.state === 'carrera' ? 'carrera ' + s.race.t.toFixed(0) + ' s' : s.state;
      window.__res.push([f, +pr.toFixed(2)]); s0(pr);
    };
  });
  await espera(2500);
  await page.touchscreen.tap(422, 200).catch(() => page.mouse.click(422, 200));
  await page.waitForFunction(() => window.__g.state === 'menu', { timeout: 60000, polling: 100 });
  await espera(3000);
}
async function carrera(nombre) {
  await page.evaluate(() => { window.__res.length = 0; });
  const pr0 = await page.evaluate(() => window.__g.governor.pr);
  await page.evaluate((c) => { const g = window.__g; g.play({ modo: 'carrera', circuito: c, coche: g.settings.get('coche'), vueltas: 3, rivales: 5, dificultad: 1, hora: 'tarde', clima: 'despejado' }); }, CIRCUITO);
  await page.waitForFunction(() => { const s = window.__g.session; return s && s.state === 'carrera' && s.race.t > 40; }, { timeout: 600000, polling: 250 });
  const r = await page.evaluate(() => ({ res: window.__res.slice(), pr: window.__g.governor.pr, mem: localStorage.getItem('gavacircuit.resolucion') }));
  const vistos = r.res.filter(([f]) => f !== 'carga');
  console.log(`${nombre.padEnd(34)} ${pr0.toFixed(2)} → ${r.pr.toFixed(2)} · ${r.res.length} cambios, ${vistos.length} a la vista${r.res.length ? ': ' + r.res.map(([f, p]) => `${f} → ${p}`).join(' · ') : ''}`);
  console.log(`${''.padEnd(34)} memoria: ${r.mem || 'nada'}`);
  return { vistos: vistos.length, mem: r.mem };
}

await abre();
const a = await carrera('1) la primera de la sesión');
const b = await carrera('2) otra seguida');
await abre();
const c = await carrera('3) recargada, con memoria');
await page.evaluate(() => localStorage.removeItem('gavacircuit.resolucion'));
await abre();
const d = await carrera('4) recargada, sin memoria');
await browser.close();
let mal = 0;
const mira = (ok, t) => { if (!ok) mal++; console.log(`  ${ok ? 'bien ' : 'FALLA'} ${t}`); };
mira(!!a.mem, 'la primera carrera deja guardado su nivel');
mira(b.vistos <= 1, `la carrera seguida, ${b.vistos} cambios a la vista`);
mira(c.vistos <= 1 && c.vistos <= d.vistos, `al volver con memoria, ${c.vistos} cambios a la vista (sin ella, ${d.vistos})`);
mira(!errores.length, 'errores de consola: ' + errores.length + (errores.length ? ' · ' + errores.slice(0, 3).join(' | ') : ''));
console.log(mal ? `${mal} cosas mal` : 'todo bien');
process.exitCode = mal ? 1 : 0;
