// Gavá Circuit · fluidez al empezar la partida: desde el menú se pide una carrera (como el botón de la interfaz) y se
// mide cada fotograma de la carga, la previa (la cámara que gira alrededor del coche), la cuenta atrás y los primeros
// 20 s de carrera con el piloto automático, en dos tramos (0–10 s y 10–20 s; el segundo es la referencia: ya no
// empieza nada). De cada tirón (fotograma de más del doble de lo normal y de al menos 25 ms) dice qué pasó en él:
// lo que se fue en subir texturas y búferes a la gráfica, en compilar sombreadores (y cuántos programas nuevos), en
// cada parte del mundo, en la sesión y en el HUD, y si la resolución dinámica cambió el tamaño del lienzo.
//
//   node tools/test/arranque.mjs [movil|ordenador] [freno] [calidad]     (servidor de desarrollo en BASE o el 8140)
//     movil: 844×390 ×3, agente de un Android, procesador frenado ×4 (freno), calidad media
//     ordenador: 1600×900, sin freno, calidad alta
//   CIRCUITO=cantintorer · RIVALES=5 · TRAZA=1 cada tirón con lo que pasó · EXTRA='&pr=1' más parámetros
//   PROGRAMAS=1 cada programa nuevo (sombreador compilado) con su fase, su nombre y lo que lo distingue
//   JSON=1 al final, el resumen en una línea (para comparar antes y después)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const aparato = process.argv[2] || 'movil', movil = aparato !== 'ordenador';
const FRENO = +(process.argv[3] || (movil ? 4 : 1)), q = process.argv[4] || (movil ? 'medium' : 'high');
const CIRCUITO = process.env.CIRCUITO || 'cantintorer', RIVALES = +(process.env.RIVALES ?? 5), EXTRA = process.env.EXTRA || '';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio', `--window-size=${movil ? '844,390' : '1600,900'}`] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource/.test(m.text())) errores.push(m.text()); });
if (movil) await page.emulate({ viewport: { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true, isLandscape: true }, userAgent: ANDROID });
else await page.setViewport({ width: 1600, height: 900, deviceScaleFactor: 1 });
const cdp = await page.createCDPSession();
if (FRENO > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: FRENO });

// el medidor, antes de que cargue nada: un rAF propio (registrado antes que el del juego) apunta cada fotograma con lo
// que se hizo desde el anterior; las llamadas de WebGL que suben datos o compilan van cronometradas
await page.evaluateOnNewDocument(() => {
  const M = window.__arr = { fase: 'inicio', fr: [], largas: [], partes: {}, gl: {}, marca: null, c: {} };
  const raf = () => {
    requestAnimationFrame(raf);
    const g = window.__g, s = g && g.session;
    if (g && M.fase !== 'inicio') {
      M.fase = g.state === 'cargando' ? 'carga' : !s ? M.fase : s.state === 'previa' ? 'previa' : s.state === 'cuenta' ? 'cuenta'
        : s.state === 'carrera' ? (s.race.t < 10 ? 'carrera 0-10' : s.race.t < 20 ? 'carrera 10-20' : 'fin') : M.fase;
    }
    // los programas nuevos (sombreadores compilados) desde el fotograma anterior: su nombre y lo que los distingue
    const pr = g && g.renderer && g.renderer.info.programs;
    if (pr && M.fase !== 'inicio') {
      if (M.nProg === undefined) M.nProg = pr.length;
      for (let i = M.nProg; i < pr.length; i++) (M.nuevos ||= []).push([M.fase, pr[i].name || '', (pr[i].cacheKey || '').slice(0, 400)]);
      M.nProg = pr.length;
    }
    M.fr.push([M.fase, performance.now(), M.c]); M.c = {};
  };
  requestAnimationFrame(raf);
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) M.largas.push([M.fase, e.startTime, e.duration, M.marca]); }).observe({ type: 'longtask', buffered: true }); } catch (_) {}
  const P = WebGL2RenderingContext.prototype;
  const envuelve = (nombres, tipo) => {
    for (const n of nombres) {
      const f = P[n]; if (!f) continue;
      P[n] = function (...a) {
        const s = performance.now();
        try { return f.apply(this, a); } finally {
          const d = performance.now() - s, k = M.fase + '·' + tipo, o = M.gl[k] ||= { n: 0, ms: 0, max: 0 };
          o.n++; o.ms += d; if (d > o.max) o.max = d; M.c[tipo] = (M.c[tipo] || 0) + d;
        }
      };
    }
  };
  envuelve(['texImage2D', 'texSubImage2D', 'compressedTexImage2D', 'compressedTexSubImage2D', 'texImage3D', 'texSubImage3D', 'texStorage2D', 'texStorage3D', 'generateMipmap'], 'texturas');
  envuelve(['bufferData', 'bufferSubData'], 'búferes');
  envuelve(['compileShader', 'linkProgram', 'getProgramParameter', 'getShaderParameter', 'getProgramInfoLog', 'getShaderInfoLog', 'getUniformLocation', 'getActiveUniform', 'getActiveAttrib', 'getAttribLocation', 'getUniformBlockIndex'], 'sombreadores');
  envuelve(['readPixels', 'clientWaitSync', 'getBufferSubData', 'finish'], 'esperas');
  envuelve(['renderbufferStorageMultisample', 'renderbufferStorage', 'framebufferTexture2D'], 'lienzo');
});
const t0 = Date.now();
await page.goto(`${BASE}?auto=1&q=${q}${EXTRA}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__g && window.__g.state === 'portada', { timeout: 600000, polling: 100 });
const tCarga = (Date.now() - t0) / 1000;
await espera(3000);
await page.touchscreen.tap(422, 200).catch(() => page.mouse.click(422, 200));
await page.waitForFunction(() => window.__g.state === 'menu', { timeout: 60000, polling: 100 });
await espera(5000);

// partes: cada pieza del mundo, el dibujo, la sesión (el coche, los rivales, el sonido), el HUD, lo que llega de los
// workers; y cada cambio de resolución
await page.evaluate(() => {
  const M = window.__arr, g = window.__g, w = g.world;
  const mide = (obj, k, nombre) => {
    if (!obj || typeof obj[k] !== 'function') return;
    const f = obj[k].bind(obj);
    obj[k] = (...a) => {
      const s = performance.now(), antes = M.marca; M.marca = nombre;
      try { return f(...a); } finally {
        const d = performance.now() - s; M.marca = antes;
        const p = M.partes[M.fase + '·' + nombre] ||= { n: 0, total: 0, max: 0 }; p.n++; p.total += d; if (d > p.max) p.max = d;
        (M.c.partes ||= {})[nombre] = (M.c.partes[nombre] || 0) + d;
      }
    };
  };
  for (const k of ['terrain', 'buildings', 'streets', 'trees', 'cars', 'props', 'landmarks', 'water', 'groundDetail', 'grass', 'atmo']) if (w[k]) mide(w[k], 'update', k);
  mide(w, 'render', 'dibujo');
  for (const k of ['buildings', 'streets']) { const wk = w[k] && w[k].worker; if (wk && wk.onmessage) { const o = { f: wk.onmessage }; mide(o, 'f', k + '·llega'); wk.onmessage = o.f; } }
  mide(g.ui.hud, 'frame', 'hud'); mide(g.ui, 'show', 'pantalla');
  if (g.governor) { const s = g.governor.set.bind(g.governor); M.escalones = []; g.governor.set = (pr) => { M.escalones.push([M.fase, performance.now(), pr]); M.c.escalon = pr; s(pr); }; }
  // la sesión se crea al pedir la carrera: se engancha su frame en cuanto exista
  const engancha = () => { const s = g.session; if (s && !s.__medida) { s.__medida = true; mide(s, 'frame', 'sesión'); } else setTimeout(engancha, 5); };
  engancha();
  M.foto = (que) => { const i = g.renderer.info; (M.fotos ||= []).push([que, performance.now(), i.programs ? i.programs.length : 0, i.memory.textures, i.memory.geometries, w.buildings.chunks.size]); };
  M.foto('menú');
  M.fase = 'pide';
});
// pedir la carrera, como el botón «Correr» de la interfaz
await page.evaluate((c, r) => { const g = window.__g; g.play({ modo: 'carrera', circuito: c, coche: g.settings.get('coche'), vueltas: 3, rivales: r, dificultad: 1, hora: 'tarde', clima: 'despejado' }); }, CIRCUITO, RIVALES);
// fotos de lo que hay en cada cambio de fase
await page.evaluate(() => {
  const M = window.__arr; let ult = M.fase;
  const mira = () => { if (M.fase !== ult) { ult = M.fase; M.foto(ult); } if (M.fase !== 'fin') requestAnimationFrame(mira); };
  requestAnimationFrame(mira);
});
await page.waitForFunction(() => window.__arr.fase === 'fin', { timeout: 600000, polling: 250 });
const M = await page.evaluate(() => { const M = window.__arr; M.foto('final'); return { fr: M.fr, largas: M.largas, partes: M.partes, gl: M.gl, escalones: M.escalones || [], fotos: M.fotos, nuevos: M.nuevos || [], pr: window.__g.renderer.getPixelRatio() }; });
await browser.close();

// ---- informe
const fases = ['pide', 'carga', 'previa', 'cuenta', 'carrera 0-10', 'carrera 10-20'];
console.log(`${aparato} · ${movil ? '844×390 ×3' : '1600×900'} · procesador ×${FRENO} · calidad ${q} · ${CIRCUITO} con ${RIVALES} rivales · carga del juego ${tCarga.toFixed(0)} s · resolución final ${M.pr.toFixed(2)}`);
const resumen = {};
const rec = (v) => (v || 0).toFixed(0);
for (const f of fases) {
  const idx = []; for (let i = 1; i < M.fr.length; i++) if (M.fr[i][0] === f && M.fr[i - 1][0] === f) idx.push(i);
  if (idx.length < 2) continue;
  const d = idx.map((i) => M.fr[i][1] - M.fr[i - 1][1]);
  const o = d.slice().sort((a, b) => a - b), pc = (p) => o[Math.min(o.length - 1, Math.floor(p * o.length))];
  const med = pc(0.5), umbral = Math.max(25, 2 * med);
  const tir = idx.filter((i, k) => d[k] > umbral);
  const dur = idx.reduce((s, i, k) => s + d[k], 0) / 1000, perdido = d.reduce((s, x) => s + Math.max(0, x - med), 0);
  resumen[f] = { s: +dur.toFixed(2), fps: +(d.length / dur).toFixed(1), mediana: +med.toFixed(1), p95: +pc(0.95).toFixed(1), p99: +pc(0.99).toFixed(1), max: Math.round(o[o.length - 1]), tirones: tir.length, perdidoMs: Math.round(perdido) };
  console.log(`  ${f.padEnd(13)} ${String(d.length).padStart(4)} fotogramas en ${dur.toFixed(1)} s · ${resumen[f].fps} fps · mediana ${med.toFixed(1)} ms · p95 ${pc(0.95).toFixed(0)} · p99 ${pc(0.99).toFixed(0)} · máx ${o[o.length - 1].toFixed(0)} ms · tirones ${tir.length} · perdido ${(perdido / 1000).toFixed(2)} s`);
  if (process.env.TRAZA) for (const i of tir) {
    const c = M.fr[i][2], p = c.partes || {}, top = Object.entries(p).sort((a, b) => b[1] - a[1]).filter((x) => x[1] > 1).map(([k, v]) => `${k} ${rec(v)}`).join(', ');
    const gl = ['texturas', 'búferes', 'sombreadores', 'esperas', 'lienzo'].filter((k) => c[k] > 0.5).map((k) => `${k} ${rec(c[k])}`).join(', ');
    console.log(`      ${(M.fr[i][1] / 1000).toFixed(2)} s  ${(M.fr[i][1] - M.fr[i - 1][1]).toFixed(0)} ms · ${top || '—'}${gl ? ' · gráfica: ' + gl : ''}${c.escalon ? ` · RESOLUCIÓN → ${(+c.escalon).toFixed(2)}` : ''}`);
  }
}
console.log('  gráfica por fase (ms en total / la llamada más larga):');
for (const f of fases) {
  const l = Object.entries(M.gl).filter(([k]) => k.startsWith(f + '·')).map(([k, o]) => `${k.split('·')[1]} ${o.ms.toFixed(0)} / ${o.max.toFixed(0)}`);
  if (l.length) console.log(`    ${f.padEnd(13)} ${l.join(' · ')}`);
}
console.log('  programas, texturas, geometrías y manzanas al entrar en cada fase:');
for (const [que, , prog, tex, geo, man] of M.fotos) console.log(`    ${que.padEnd(13)} ${prog} programas · ${tex} texturas · ${geo} geometrías · ${man} manzanas`);
if (process.env.PROGRAMAS) {
  console.log('  programas nuevos (fase · nombre · claves):');
  for (const [f, n, k] of M.nuevos) console.log(`    ${f.padEnd(13)} ${n} · ${k}`);
} else {
  const por = {}; for (const [f, n] of M.nuevos) (por[f] ||= []).push(n || '?');
  for (const f of fases) if (por[f]) console.log(`  programas nuevos en ${f}: ${por[f].length} · ${[...new Set(por[f])].join(', ')}`);
}
for (const f of fases) {
  const l = M.largas.filter((x) => x[0] === f);
  if (!l.length) continue;
  const por = {};
  for (const [, , d, m] of l) { const k = m || 'fuera del bucle'; (por[k] ||= [0, 0]); por[k][0]++; por[k][1] += d; }
  console.log(`  tareas largas en ${f}: ${l.length}, ${(l.reduce((s, x) => s + x[2], 0)).toFixed(0)} ms · ` + Object.entries(por).sort((a, b) => b[1][1] - a[1][1]).map(([k, [n, ms]]) => `${k} ${n}× ${ms.toFixed(0)} ms`).join(' · '));
}
console.log('  partes (media / máx en ms):');
for (const [k, p] of Object.entries(M.partes).sort((a, b) => b[1].max - a[1].max)) if (p.max > 8) console.log(`    ${k.padEnd(28)} ${(p.total / p.n).toFixed(2).padStart(6)} / ${p.max.toFixed(0).padStart(4)}  (${p.n})`);
if (M.escalones.length) console.log('  cambios de resolución: ' + M.escalones.map(([f, t, pr]) => `${f} ${(t / 1000).toFixed(1)} s → ${(+pr).toFixed(2)}`).join(' · '));
console.log('  errores de consola: ' + errores.length + (errores.length ? ' · ' + errores.slice(0, 3).join(' | ') : ''));
if (process.env.JSON) console.log(JSON.stringify(resumen));
