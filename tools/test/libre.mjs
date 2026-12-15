// Gavà abierta (src/game/libre.js): entra con el piloto automático (?directo=libre&auto=1) y comprueba, por partes,
//   · que el tráfico circula (coches que se mueven por las calles) y que ninguno atraviesa al jugador (separación
//     mínima entre las cajas, medida en cada fotograma),
//   · que un choque contra un coche del tráfico abolla (daños) y lo suelta con su física,
//   · que una prueba de punta a punta se completa siguiendo la guía (el piloto va hasta la salida, para en el círculo,
//     cuenta atrás, ruta y llegada con su marca en el perfil),
//   · lo que cuesta el mapa a 150 km/h (el coche llevado por una ruta larga: tiempos de fotograma, tirones y el coste
//     de world.update), con tráfico,
//   · de noche con lluvia (luces del tráfico encendidas, agarre de lluvia),
// y saca capturas en tools/test/capturas/libre_*.png.
//   flock /tmp/claude-1000/gc-pruebas.lock nice -n 15 node tools/test/libre.mjs
//   MOVIL=1 pantalla de teléfono (844×390 ×3, táctil) · Q=low|medium|high · PARTES=trafico,choque,prueba,rapido,noche
//   PRUEBA=mines la prueba que se corre · BASE=url
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const MOVIL = !!process.env.MOVIL, Q = process.env.Q || 'medium', PRUEBA = process.env.PRUEBA || 'mines';
const PARTES = new Set((process.env.PARTES || 'trafico,choque,prueba,rapido,noche').split(','));
const suf = MOVIL ? '_movil' : '';
const vp = MOVIL ? { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { width: 1600, height: 900, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => { const t = String(e.message || e).slice(0, 300); errores.push(t); console.log('  ERROR de página: ' + t); });
page.on('console', (m) => {
  const t = m.text();
  if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(t)) { errores.push(t.slice(0, 300)); console.log('  ERROR de consola: ' + t.slice(0, 300)); }
});
await page.setViewport(vp);
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const ok = (m) => console.log('  bien: ' + m);
const foto = async (n) => { const p = path.join(OUT, `libre_${n}${suf}.png`); await page.screenshot({ path: p }); console.log('  captura ' + p); };

// cada fotograma: el intervalo, lo que cuesta world.update y la separación mínima entre el jugador y el tráfico
await page.evaluateOnNewDocument(() => {
  const M = window.__lb = { t: [], wu: [], tc: [], acc: 0, holgura: Infinity, solapes: 0, peor: null, medir: false };
  const raf = () => { requestAnimationFrame(raf); if (M.medir) M.t.push(performance.now()); };
  requestAnimationFrame(raf);
});
const url = `${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=libre&auto=1&q=${Q}&prueba=${PRUEBA}&salida=catalunya&hora=mediodia&clima=despejado`;
const t0 = Date.now();
await page.goto(url, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => { const s = window.__g && window.__g.session; return s && s.state === 'carrera'; }, { timeout: +(process.env.T_CARGA || 600) * 1000, polling: 500 })
  .catch(async () => { console.log('  FALLA: no llega a conducir · ' + await page.evaluate(() => JSON.stringify({ estado: window.__g && window.__g.state, sesion: window.__g && window.__g.session && window.__g.session.state }))); console.log(errores.join('\n')); await browser.close(); process.exit(1); });
const info = await page.evaluate(() => {
  const g = window.__g, s = g.session, M = window.__lb;
  // en cada paso de física, tras el tráfico: ¿se meten las cajas una en otra?
  const p0 = s.trafico.paso.bind(s.trafico);
  s.trafico.paso = (veh, k, n) => {
    const t0 = performance.now();
    p0(veh, k, n);
    M.acc += performance.now() - t0;
    // (no mientras el coche va llevado a mano a 150 km/h: pasa a través de todo)
    if (k !== n - 1 || M.llevado) return;
    const hg = s.trafico.holgura(veh);
    if (hg < M.holgura) M.holgura = hg;
    if (hg < -0.3) { M.solapes++; if (!M.peor || hg < M.peor.h) M.peor = { h: +hg.toFixed(2), x: Math.round(veh.pos.x), z: Math.round(veh.pos.z), v: Math.round(veh.kmh) }; }
  };
  // lo que cuesta el tráfico en cada fotograma: sus pasos de física más su fotograma (modelos, luces, bocinas)
  const f0 = s.trafico.frame.bind(s.trafico);
  s.trafico.frame = (...a) => { const t0 = performance.now(); const r = f0(...a); M.acc += performance.now() - t0; if (M.medir) M.tc.push(M.acc); M.acc = 0; return r; };
  const w = g.world, u0 = w.update.bind(w);
  w.update = (...a) => { const t = performance.now(); const r = u0(...a); if (M.medir) M.wu.push(performance.now() - t); return r; };
  return { costes: s.costes, coches: s.trafico.t ? s.trafico.t.max : 0, pruebas: s.pruebas.lista.length, aparcados: s.aparcados, nivel: s.g.settings && window.__g.renderer ? null : null };
});
console.log(`Gavà abierta${MOVIL ? ' (móvil)' : ''}, calidad ${Q}: en marcha a los ${((Date.now() - t0) / 1000).toFixed(0)} s · ${info.coches} coches de tráfico · ${info.pruebas} pruebas · ${info.aparcados} aparcados quitados de los carriles`);
if (info.costes) console.log('  montaje: ' + Object.entries(info.costes).map(([k, v]) => k + ' ' + v + ' ms').join(' · '));
const estado = () => page.evaluate(() => {
  const s = window.__g.session, v = s.veh, T = s.trafico.t, P = s.pruebas, A = P.activa;
  let vivos = 0, mueven = 0, vm = 0;
  for (let i = 0; i < T.max; i++) { const c = T.cars[i]; if (!c.alive) continue; vivos++; if (c.v > 1) { mueven++; vm += c.v; } }
  const dz = s.extras.find((x) => x.coches && x.coches[0] && x.coches[0].zona);
  const zona = dz ? Object.values(dz.coches[0].zona).reduce((a, b) => a + b, 0) : -1;
  return { x: Math.round(v.pos.x), z: Math.round(v.pos.z), kmh: Math.round(v.kmh), vivos, mueven, vm: mueven ? vm / mueven : 0, choques: s.trafico.choques, golpes: s.trafico.golpes, soltados: s.trafico.soltados,
    sueltos: s.trafico.sueltos.length, zona, prueba: A ? A.def.id + ':' + A.fase : null, hechas: P.hechas.map((h) => h.id + '=' + h.v + '/' + h.medalla), calle: window.__g.ui.hud.calle,
    auto: s.auto.estado + (s.auto.motivo ? '(' + s.auto.motivo + ')' : ''), infr: s.infr.total, luces: T.lights, metros: Math.round(s.metros), claxon: s.trafico.claxon ? s.trafico.claxon.n : 0 };
});
const medir = async (seg) => {
  await page.evaluate(() => { const M = window.__lb; M.t.length = 0; M.wu.length = 0; M.tc.length = 0; M.medir = true; });
  await espera(seg);
  return page.evaluate(() => {
    const M = window.__lb; M.medir = false;
    const d = []; for (let i = 1; i < M.t.length; i++) d.push(M.t[i] - M.t[i - 1]);
    const s = [...d].sort((a, b) => a - b), q = (k) => s[Math.min(s.length - 1, Math.floor(s.length * k))] || 0;
    const med = q(0.5), saltos = d.filter((x) => x > Math.max(2 * med, 50)).length;
    const w = [...M.wu].sort((a, b) => a - b), wq = (k) => w[Math.min(w.length - 1, Math.floor(w.length * k))] || 0;
    const c = [...M.tc].sort((a, b) => a - b), cq = (k) => c[Math.min(c.length - 1, Math.floor(c.length * k))] || 0;
    return { n: d.length, fps: d.length / (d.reduce((a, b) => a + b, 0) / 1000 || 1), med, p95: q(0.95), p99: q(0.99), max: s[s.length - 1] || 0, saltos, wMed: wq(0.5), wP95: wq(0.95), wMax: w[w.length - 1] || 0, cMed: cq(0.5), cP95: cq(0.95) };
  });
};
const linea = (m) => `${m.fps.toFixed(0)} fps · fotograma mediana ${m.med.toFixed(1)} ms, p95 ${m.p95.toFixed(1)}, p99 ${m.p99.toFixed(1)}, peor ${m.max.toFixed(0)} · ${m.saltos} tirones · world.update mediana ${m.wMed.toFixed(2)} ms, p95 ${m.wP95.toFixed(2)}, peor ${m.wMax.toFixed(1)} · tráfico mediana ${m.cMed.toFixed(2)} ms, p95 ${m.cP95.toFixed(2)}`;

// ---- 1) el tráfico circula y no atraviesa al jugador
if (PARTES.has('trafico')) {
  console.log('tráfico');
  const a = await estado();
  const m = await medir(12);
  const b = await estado();
  console.log(`  ${b.vivos} coches vivos, ${b.mueven} en marcha a ${(b.vm * 3.6).toFixed(0)} km/h de media · el jugador en (${b.x}, ${b.z}) a ${b.kmh} km/h por «${b.calle}» · piloto: ${b.auto}`);
  console.log('  ' + linea(m));
  if (b.vivos < 5) fallo('casi no hay tráfico (' + b.vivos + ' coches)');
  if (b.mueven < b.vivos * 0.3) fallo('el tráfico no circula: ' + b.mueven + ' de ' + b.vivos + ' en marcha');
  else ok('el tráfico circula');
  if (Math.hypot(b.x - a.x, b.z - a.z) < 20) fallo('el piloto automático no avanza');
  await foto('trafico');
}

// ---- 2) un choque contra un coche del tráfico abolla y lo suelta
if (PARTES.has('choque')) {
  console.log('choque');
  const antes = await estado();
  const r = await page.evaluate(() => {
    const s = window.__g.session, T = s.trafico.t, v = s.veh;
    // el coche del tráfico más cercano que vaya en marcha por una recta: el jugador, 22 m detrás y lanzado contra él
    let best = -1, bd = Infinity;
    for (let i = 0; i < T.max; i++) { const c = T.cars[i]; if (!c.alive || c.loose || c.v < 3) continue; const d = Math.hypot(c.x - v.pos.x, c.z - v.pos.z); if (d < bd) { bd = d; best = i; } }
    if (best < 0) return null;
    const c = T.cars[best];
    v.place(c.x - c.hx * 22, c.z - c.hz * 22, Math.atan2(c.hz, c.hx));
    v.vel.x = c.hx * 19; v.vel.z = c.hz * 19;
    s.auto.forzado = { throttle: 1, brake: 0, angle: 0 };
    window.__g.rig.snap = true;
    return { i: best, x: Math.round(c.x), z: Math.round(c.z) };
  });
  if (!r) fallo('no hay ningún coche del tráfico en marcha para chocar');
  else {
    await espera(2.2);
    await foto('choque');
    await espera(1.5);
    const d = await estado();
    await page.evaluate(() => { const s = window.__g.session; s.auto.forzado = null; s.resetPlayer(); });
    console.log(`  contra el coche ${r.i} en (${r.x}, ${r.z}): ${d.choques - antes.choques} contactos, ${d.golpes - antes.golpes} golpes, ${d.soltados - antes.soltados} sueltos · daño ${antes.zona.toFixed(2)} → ${d.zona.toFixed(2)}`);
    if (d.golpes <= antes.golpes) fallo('el choque no se ha notado');
    if (!(d.zona > antes.zona + 0.05)) fallo('el choque no abolla el coche');
    else ok('el choque abolla el coche');
    if (d.soltados <= antes.soltados) fallo('el coche golpeado no se ha soltado');
    else ok('el coche golpeado sale con su física');
  }
}

// ---- 3) una prueba de punta a punta, entera
if (PARTES.has('prueba')) {
  console.log('prueba de punta a punta: ' + PRUEBA);
  const tP = Date.now();
  let e = await estado(), visto = false, fotoG = false, fotoS = false;
  const T_MAX = +(process.env.T_PRUEBA || 420);
  while ((Date.now() - tP) / 1000 < T_MAX) {
    await espera(2);
    e = await estado();
    if (e.prueba && !visto) { visto = true; console.log(`  empieza a los ${((Date.now() - tP) / 1000).toFixed(0)} s en (${e.x}, ${e.z})`); }
    if (!fotoS && e.prueba && e.prueba.endsWith(':cuenta')) { fotoS = true; await foto('salida'); }
    if (!fotoG && e.prueba && e.prueba.endsWith(':curso') && (Date.now() - tP) / 1000 > 0) {
      const t = await page.evaluate(() => { const A = window.__g.session.pruebas.activa; return A ? A.ms : 0; });
      if (t > 12000) { fotoG = true; await foto('guia'); }
    }
    if (e.hechas.some((h) => h.startsWith(PRUEBA + '='))) break;
    if (((Date.now() - tP) / 1000) % 30 < 2) console.log(`  … (${e.x}, ${e.z}) ${e.kmh} km/h · ${e.prueba || 'sin prueba'} · piloto ${e.auto} · «${e.calle}»`);
  }
  const h = e.hechas.find((x) => x.startsWith(PRUEBA + '='));
  if (!h) fallo(`la prueba ${PRUEBA} no se completa en ${T_MAX} s (${e.prueba || 'sin empezar'}, piloto ${e.auto})`);
  else {
    const [, v] = h.split('='), [ms, med] = v.split('/');
    const marca = await page.evaluate((id) => (window.__g.session.pruebas.porId(id) || {}).umbrales, PRUEBA);
    ok(`prueba completada en ${(ms / 1000).toFixed(1)} s, medalla ${med} (umbrales ${marca.slice(1).map((x) => (x / 1000).toFixed(0)).join(' / ')} s)`);
    const guardada = await page.evaluate((id) => { const d = JSON.parse(localStorage.getItem('gavacircuit.perfil') || '{}'); return d.libre && d.libre[id]; }, PRUEBA);
    if (!guardada) fallo('la marca no se ha guardado en el perfil'); else ok('marca guardada en el perfil');
    await espera(1);
    await foto('resultado');
  }
  console.log(`  infracciones por el camino: ${e.infr} · bocinazos ${e.claxon} · ${e.metros} m recorridos`);
}

// ---- 4) el mapa a 150 km/h, con el tráfico
if (PARTES.has('rapido')) {
  console.log('a 150 km/h');
  const r = await page.evaluate(() => {
    const s = window.__g.session, R = s.red;
    // una ruta larga y rápida: de la plaça de Catalunya al mar por la autovía, y el coche llevado por ella
    const ruta = R.route(-1222, -1905, 1500, 2250, { cars: true });
    if (!ruta) return null;
    const P = ruta.points, n = P.length >> 1, S = new Float32Array(n);
    for (let i = 1; i < n; i++) S[i] = S[i - 1] + Math.hypot(P[i * 2] - P[i * 2 - 2], P[i * 2 + 1] - P[i * 2 - 1]);
    const L = window.__lb.lleva = { P, S, n, s: 0, v: 150 / 3.6, j: 0 };
    window.__lb.llevado = true;
    s.auto.forzado = { throttle: 0, brake: 0, angle: 0 };
    const f0 = s.frame.bind(s);
    s.frame = (dt, ctl) => {
      if (L.s < S[n - 1] - 5) {
        L.s += L.v * dt;
        while (L.j < n - 2 && S[L.j + 1] < L.s) L.j++;
        const j = L.j, t = Math.min(1, (L.s - S[j]) / Math.max(0.01, S[j + 1] - S[j]));
        const x = P[j * 2] + (P[j * 2 + 2] - P[j * 2]) * t, z = P[j * 2 + 1] + (P[j * 2 + 3] - P[j * 2 + 1]) * t;
        const hx = P[j * 2 + 2] - P[j * 2], hz = P[j * 2 + 3] - P[j * 2 + 1], h = Math.atan2(hz, hx);
        s.veh.place(x, z, h); s.veh.vel.x = Math.cos(h) * L.v; s.veh.vel.z = Math.sin(h) * L.v;
      }
      f0(dt, ctl);
    };
    window.__g.rig.snap = true;
    return { largo: Math.round(S[n - 1]) };
  });
  if (!r) fallo('no hay ruta larga para ir a 150 km/h');
  else {
    const m = await medir(Math.min(55, r.largo / 41.7 - 2));
    const e = await estado();
    console.log(`  ${r.largo} m de ruta, el coche llevado a 150 km/h hasta (${e.x}, ${e.z}) «${e.calle}»`);
    console.log('  ' + linea(m));
    if (m.saltos > Math.max(6, m.n * 0.02)) fallo(`demasiados tirones a 150 km/h: ${m.saltos}`);
    else ok('el mapa aguanta a 150 km/h');
    await foto('rapido');
    await page.evaluate(() => { const s = window.__g.session; delete s.frame; s.auto.forzado = null; s.auto.d = null; s.resetPlayer(); window.__lb.llevado = false; });
  }
}

// ---- 5) de noche con lluvia
if (PARTES.has('noche')) {
  console.log('de noche con lluvia');
  await page.evaluate(() => { window.__g.clima.pon({ hora: 'noche', clima: 'lluvia' }, true); });
  await espera(7);
  const e = await estado();
  const lluvia = await page.evaluate(() => { const w = window.__g.world.weather; return w ? { lluvia: +(w.rainK || 0).toFixed(2), noche: +(w.night || 0).toFixed(2) } : null; });
  console.log(`  noche ${lluvia && lluvia.noche} · lluvia ${lluvia && lluvia.lluvia} · luces del tráfico ${e.luces.toFixed(2)} · ${e.vivos} coches · ${e.kmh} km/h`);
  if (!(e.luces > 0.6)) fallo('el tráfico no enciende las luces de noche');
  else ok('el tráfico lleva las luces encendidas');
  const m = await medir(8);
  console.log('  ' + linea(m));
  await foto('noche');
}

const M = await page.evaluate(() => ({ h: window.__lb.holgura, n: window.__lb.solapes, peor: window.__lb.peor }));
console.log(`separación mínima con el tráfico: ${M.h == null ? 'ningún coche a menos de 10 m' : M.h.toFixed(2) + ' m'} · ${M.n} pasos con las cajas metidas más de 30 cm${M.peor ? ' (la peor: ' + JSON.stringify(M.peor) + ')' : ''}`);
if (M.n > 3) fallo('el tráfico atraviesa al jugador');
console.log(`errores de consola: ${errores.length} ${errores.slice(0, 5).join(' | ')}`);
if (errores.length) mal++;
console.log(mal ? `${mal} cosas mal` : 'todo bien');
await browser.close();
process.exit(mal ? 1 : 0);
