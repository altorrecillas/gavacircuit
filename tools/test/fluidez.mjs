// Gavá Circuit · fluidez en el móvil: la pantalla de carga, la portada (el dron sobre el circuito), el toque que
// empieza y el menú, con el procesador frenado como el de un teléfono. Mide cada fotograma (la mediana, los
// percentiles y los «saltos»: fotogramas que tardan más del doble de lo normal o más de 50 ms), las tareas largas del
// hilo principal y a qué se deben, y cuánto tarda en oírse algo desde el toque.
//
//   node tools/test/fluidez.mjs [freno=4] [calidad=medium]      (servidor de desarrollo en BASE o http://127.0.0.1:8140/)
//   SEG=20 segundos de portada medidos · TRAZA=1 lista cada salto y cada tarea larga con lo que estaba haciendo
//   EXTRA='&pr=1.7' más parámetros en la dirección (con pr fijo no hay resolución dinámica)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const FRENO = +(process.argv[2] || 4), q = process.argv[3] || 'medium', SEG = +(process.env.SEG || 20), EXTRA = process.env.EXTRA || '';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio', '--autoplay-policy=user-gesture-required'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource/.test(m.text())) errores.push(m.text()); });
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
const cdp = await page.createCDPSession();
await cdp.send('Emulation.setCPUThrottlingRate', { rate: FRENO });

// el medidor: cada fotograma del navegador (rAF propio, registrado antes que el del juego), las tareas largas y, dentro
// del bucle del juego, cuánto se va en cada parte. Se instala antes de que cargue nada.
await page.evaluateOnNewDocument(() => {
  const M = window.__flu = { fase: 'carga', t: [], largas: [], partes: {}, marca: null };
  const raf = () => { requestAnimationFrame(raf); M.t.push([M.fase, performance.now()]); };
  requestAnimationFrame(raf);
  try {
    new PerformanceObserver((l) => { for (const e of l.getEntries()) M.largas.push([M.fase, e.startTime, e.duration, M.marca]); }).observe({ type: 'longtask', buffered: true });
  } catch (_) {}
});
const t0 = Date.now();
await page.goto(`${BASE}?q=${q}${EXTRA}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__g && window.__g.state === 'portada', { timeout: 600000, polling: 50 });
const tCarga = (Date.now() - t0) / 1000;

// partes del bucle: mundo (update), dibujo (render), dron, regulador de resolución, y lo que construyen las manzanas
await page.evaluate(() => {
  const M = window.__flu, g = window.__g, w = g.world;
  const mide = (obj, k, nombre) => {
    const f = obj[k].bind(obj);
    obj[k] = (...a) => { const s = performance.now(); M.marca = nombre; try { return f(...a); } finally { const d = performance.now() - s; M.marca = null; const p = M.partes[M.fase + '·' + nombre] ||= { n: 0, total: 0, max: 0, lentas: 0 }; p.n++; p.total += d; if (d > p.max) p.max = d; if (d > 16) p.lentas++; } };
  };
  for (const k of ['terrain', 'buildings', 'streets', 'trees', 'cars', 'props', 'landmarks', 'water']) if (w[k] && w[k].update) mide(w[k], 'update', k);
  if (w.groundDetail) mide(w.groundDetail, 'update', 'ortofoto');
  if (w.grass) mide(w.grass, 'update', 'cesped');
  mide(w.atmo, 'update', 'sombras');
  mide(w, 'render', 'dibujo');
  // lo que llega de los workers (manzanas y calles construidas): se monta en el hilo principal, fuera del bucle
  for (const k of ['buildings', 'streets']) { const wk = w[k] && w[k].worker; if (wk && wk.onmessage) { const o = { f: wk.onmessage }; mide(o, 'f', k + '·llega'); wk.onmessage = o.f; } }
  mide(g.backdrop, 'update', 'dron');
  if (g.governor) { const s = g.governor.set.bind(g.governor); M.escalones = []; g.governor.set = (pr) => { M.escalones.push([M.fase, performance.now(), pr]); s(pr); }; }
  if (g.audio && g.audio.unlock) { mide(g.audio, 'unlock', 'sonido·montar'); mide(g.audio, 'musica', 'sonido·música'); }
  mide(g.ui, 'show', 'pantalla'); mide(g.backdrop, 'set', 'fondo');
  M.chunks0 = w.buildings.chunks.size;
  M.fase = 'portada';
});
await espera(SEG * 1000);

// el toque que empieza: un toque de verdad (gesto del usuario) en el centro de la pantalla. Dentro de la página se
// apunta el instante del toque (el evento, no lo que tarda la prueba en mandarlo) y, cada 4 ms, si ya sale sonido:
// un analizador a la salida de la mezcla (si el sonido aún no existe, se engancha en cuanto exista)
await page.evaluate(() => {
  const M = window.__flu, a = window.__g.audio, S = M.son = { t0: null, tCtx: null, tCorre: null, tSuena: null };
  addEventListener('pointerdown', (e) => { if (S.t0 === null) S.t0 = performance.now(); }, { capture: true });
  let an = null; const buf = new Float32Array(512);
  const mira = () => {
    if (S.t0 === null) return;
    const ahora = performance.now() - S.t0;
    if (!a.ctx) return;
    if (S.tCtx === null) S.tCtx = ahora;
    if (S.tCorre === null && a.ctx.state === 'running') S.tCorre = ahora;
    if (!an) { an = a.ctx.createAnalyser(); an.fftSize = 512; a.salida.connect(an); }
    an.getFloatTimeDomainData(buf);
    let q = 0; for (const v of buf) q += v * v;
    if (S.tSuena === null && Math.sqrt(q / buf.length) > 0.003) { S.tSuena = ahora; S.lat = Math.round(((a.ctx.baseLatency || 0) + (a.ctx.outputLatency || 0)) * 1000); }
    if (ahora > 3000 || S.tSuena !== null) clearInterval(M.reloj);
  };
  // (con el procesador frenado los temporizadores esperan detrás de la entrada y de los fotogramas: se mira también
  // en cada fotograma y al cambiar de estado el contexto)
  M.reloj = setInterval(mira, 4);
  const cadaFotograma = () => { mira(); if (S.tSuena === null && (S.t0 === null || performance.now() - S.t0 < 3000)) requestAnimationFrame(cadaFotograma); };
  requestAnimationFrame(cadaFotograma);
  if (a.ctx) { S.antes = a.ctx.state; a.ctx.addEventListener('statechange', mira); }
  // Chromium sin pantalla deja sonar sin gesto; un móvil no: el contexto sigue en pausa hasta que el usuario levanta
  // el dedo (pointerup o touchend activan la página; tocar, pointerdown, no). Se imita: el contexto se pone en pausa
  // y resume() solo vale con la página activada por un gesto.
  if (a.ctx && a.ctx.state === 'running' && navigator.userActivation) {
    const r0 = a.ctx.resume.bind(a.ctx); S.negados = 0;
    a.ctx.resume = () => { if (!navigator.userActivation.isActive) { S.negados++; return Promise.resolve(); } return r0(); };
    a.ctx.suspend().then(() => { S.antes = 'en pausa, como en un móvil'; });
  }
  M.fase = 'toque';
});
await page.touchscreen.tap(422, 200);
await espera(3200);
const suena = await page.evaluate(() => { const S = window.__flu.son, r = (v) => (v === null ? null : Math.round(v)); return { antes: S.antes, negados: S.negados, sinContexto: S.tCtx === null, tCtx: r(S.tCtx), tCorre: r(S.tCorre), tSuena: r(S.tSuena), latencia: S.lat }; });
await page.evaluate(() => { window.__flu.fase = 'menu'; });
await espera(6000);
const M = await page.evaluate(() => { const M = window.__flu, w = window.__g.world; return { t: M.t, largas: M.largas, partes: M.partes, escalones: M.escalones || [], chunks: [M.chunks0, w.buildings.chunks.size], estado: window.__g.state, pr: window.__g.renderer.getPixelRatio() }; });
await browser.close();

// ---- informe
const fases = ['carga', 'portada', 'toque', 'menu'];
console.log(`móvil emulado 844x390 ×3 · procesador frenado ×${FRENO} · calidad ${q} · carga ${tCarga.toFixed(1)} s · resolución final ${M.pr.toFixed(2)} · manzanas construidas ${M.chunks[0]} → ${M.chunks[1]}`);
const resumen = {};
for (const f of fases) {
  const ts = M.t.filter((x) => x[0] === f).map((x) => x[1]);
  const d = []; for (let i = 1; i < ts.length; i++) d.push(ts[i] - ts[i - 1]);
  if (d.length < 3) continue;
  const o = d.slice().sort((a, b) => a - b), pc = (p) => o[Math.min(o.length - 1, Math.floor(p * o.length))];
  const med = pc(0.5), saltos = d.filter((x) => x > Math.max(50, 2 * med)).length, perdido = d.reduce((s, x) => s + Math.max(0, x - med), 0) / 1000;
  const dur = (ts[ts.length - 1] - ts[0]) / 1000;
  resumen[f] = { fotogramas: d.length, fps: +(d.length / dur).toFixed(1), mediana: +med.toFixed(1), p95: +pc(0.95).toFixed(1), p99: +pc(0.99).toFixed(1), max: +o[o.length - 1].toFixed(0), saltos, saltosPorMin: +(saltos / dur * 60).toFixed(1) };
  if (process.env.TRAZA) { const l = []; for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] > Math.max(50, 2 * med)) l.push(`${(ts[i - 1] / 1000).toFixed(2)} s ${(ts[i] - ts[i - 1]).toFixed(0)} ms`); if (l.length) console.log(`      saltos en ${f}: ` + l.join(' · ')); }
  console.log(`  ${f.padEnd(8)} ${String(d.length).padStart(5)} fotogramas · ${resumen[f].fps} fps · mediana ${med.toFixed(1)} ms · p95 ${pc(0.95).toFixed(0)} · p99 ${pc(0.99).toFixed(0)} · máx ${o[o.length - 1].toFixed(0)} ms · saltos ${saltos} (${resumen[f].saltosPorMin}/min) · tiempo perdido en tirones ${perdido.toFixed(1)} s`);
}
for (const f of fases) {
  const l = M.largas.filter((x) => x[0] === f);
  if (!l.length) continue;
  const por = {};
  for (const [, , d, m] of l) { const k = m || 'fuera del bucle'; (por[k] ||= [0, 0]); por[k][0]++; por[k][1] += d; }
  console.log(`  tareas largas en ${f}: ${l.length}, ${(l.reduce((s, x) => s + x[2], 0)).toFixed(0)} ms · ` + Object.entries(por).sort((a, b) => b[1][1] - a[1][1]).map(([k, [n, ms]]) => `${k} ${n}× ${ms.toFixed(0)} ms`).join(' · '));
  if (process.env.TRAZA) for (const [, s, d, m] of l) console.log(`      ${(s / 1000).toFixed(2)} s  ${d.toFixed(0)} ms  ${m || ''}`);
}
console.log('  partes del bucle (media / máx en ms, veces por encima de 16 ms):');
for (const [k, p] of Object.entries(M.partes).sort((a, b) => b[1].total - a[1].total)) if (p.total > 20 || p.max > 16) console.log(`    ${k.padEnd(26)} ${(p.total / p.n).toFixed(2).padStart(6)} / ${p.max.toFixed(0).padStart(4)}  ×${p.lentas}  (${p.n})`);
if (M.escalones.length) console.log('  escalones de resolución: ' + M.escalones.map(([f, t, pr]) => `${f} ${(t / 1000).toFixed(1)} s → ${(+pr).toFixed(2)}`).join(' · '));
console.log('  sonido: ' + (suena.sinContexto ? 'no se creó el contexto' : `contexto ${suena.antes ? 'ya creado (' + suena.antes + ')' : 'sin crear'} al tocar${suena.negados ? ` (${suena.negados} intentos de arrancarlo antes del gesto)` : ''} · desde el toque: contexto a los ${suena.tCtx} ms · en marcha a los ${suena.tCorre ?? '—'} ms · sale sonido a los ${suena.tSuena ?? '—'} ms${suena.latencia != null ? ` (más ${suena.latencia} ms de latencia de salida)` : ''}`));
console.log('  errores de consola: ' + errores.length + (errores.length ? ' · ' + errores.slice(0, 3).join(' | ') : ''));
if (process.env.JSON) console.log(JSON.stringify({ resumen, suena }));
