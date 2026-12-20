// Perfil del piloto (src/game/perfil.js, src/ui/perfil.js): primero la lógica sin navegador (medallas, niveles, logros,
// lo que se guarda) y después sesiones de verdad con el piloto automático en un Chromium sin ventana: una carrera
// (estadísticas, la primera medalla, logros que saltan en carrera con su cartel, el bloque de experiencia en los
// resultados), una contrarreloj de dos vueltas (récords y medallas al momento) y una carrera abandonada a medias.
//   flock /tmp/claude-1000/gc-pruebas.lock nice -n 15 node tools/test/perfil.mjs [logica]     (servidor en el 8140)
//   Q=low|medium|high · BASE=url · CIRCUITO=cantintorer
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let mal = 0;
const ok = (cond, que) => { if (cond) console.log('  bien  ' + que); else { mal++; console.log('  MAL   ' + que); } };

// ---------------------------------------------------------------- 1) la lógica, en node
globalThis.localStorage = { m: {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
const P = await import(pathToFileURL(path.join(ROOT, 'src/game/perfil.js')).href);
const { REFERENCIAS } = await import(pathToFileURL(path.join(ROOT, 'src/game/data/referencias.js')).href);
const { perfil, LOGROS, MEDALLAS, medallaDe, xpNivel, NIVEL_MAX, TITULOS, PINTURAS, Perfil } = P;
console.log('lógica');
const ids = new Set(LOGROS.map((l) => l.id));
ok(LOGROS.length >= 30 && ids.size === LOGROS.length, `${LOGROS.length} logros con nombre propio, sin repetir`);
ok(LOGROS.every((l) => l.nombre && l.desc && l.ico && l.xp > 0 && typeof l.valor === 'function'), 'todos con nombre, descripción, icono, experiencia y su cuenta');
ok(LOGROS.filter((l) => l.pintura).every((l) => PINTURAS.find((p) => p.id === l.pintura)), 'las pinturas que dan los logros existen');
const nCirc = Object.keys(REFERENCIAS.circuitos).length;
// (tantos como circuitos haya en el índice: 22 desde los tramos de punta a punta)
const nIndice = JSON.parse((await import('node:fs')).readFileSync(path.join(ROOT, 'src/game/data/circuitos.json'), 'utf8')).circuitos.length;
ok(nCirc === nIndice && Object.values(REFERENCIAS.circuitos).every((f) => ['urbano', 'rambla', 'garraf', 'marina'].every((k) => f[k] > 20000)), `referencias de medalla para los ${nCirc} circuitos y los 4 coches`);
// las medallas: cada una a su tiempo, y una vuelta más lenta que el bronce no da nada
const R = 43193;
ok(medallaDe(R * 1.13, R) === 0 && medallaDe(R * 1.11, R) === 1 && medallaDe(R * 1.05, R) === 2 && medallaDe(R * 1.015, R) === 3 && medallaDe(R * 0.985, R) === 4, 'bronce ≤ 112 %, plata ≤ 106 %, oro ≤ 102 %, platino ≤ 99 % de la referencia');
ok(MEDALLAS[1].k > MEDALLAS[2].k && MEDALLAS[2].k > MEDALLAS[3].k && MEDALLAS[3].k > MEDALLAS[4].k, 'cada medalla pide más que la anterior');
// niveles
let xp = 0; for (let n = 1; n < NIVEL_MAX; n++) xp += xpNivel(n);
ok(perfil.nivel(0).nivel === 1 && perfil.nivel(249).nivel === 1 && perfil.nivel(250).nivel === 2 && perfil.nivel(xp).nivel === NIVEL_MAX && perfil.nivel(xp * 3).nivel === NIVEL_MAX, `niveles del 1 al ${NIVEL_MAX} (${xp} XP en total)`);
ok(perfil.nivel(0).titulo === 'Novato de barrio' && perfil.nivel(xp).titulo === 'Leyenda de Gavà' && TITULOS.length >= 10, 'títulos de «Novato de barrio» a «Leyenda de Gavà»');
const k = perfil.nivel(250 + 100); ok(Math.abs(k.k - 100 / xpNivel(2)) < 1e-9, 'la barra del nivel avanza con la experiencia');
// una vuelta: mejora la marca y la medalla, y queda guardada
const v1 = perfil.vuelta('cantintorer', 'urbano', Math.round(REFERENCIAS.circuitos.cantintorer.urbano * 1.05));
const v2 = perfil.vuelta('cantintorer', 'urbano', Math.round(REFERENCIAS.circuitos.cantintorer.urbano * 1.08));
ok(v1.nueva && v1.medalla === 2 && !v2.nueva && !v2.mejora && perfil.medalla('cantintorer') === 2, 'una vuelta de plata da plata; otra peor no la quita');
const nuevos = perfil.revisa(perfil.suma({ carreras: 1, metros: 12000 }));
ok(nuevos.some((l) => l.id === 'primera') && nuevos.some((l) => l.id === 'km10') && perfil.conseguido('primera'), 'los logros salen al llegar a su cuenta (' + nuevos.map((l) => l.nombre).join(', ') + ')');
ok(perfil.revisa(perfil.suma({ carreras: 1, metros: 12000 })).length === 0, 'y no salen dos veces');
perfil.guardar();
const otro = new Perfil();
ok(otro.medalla('cantintorer') === 2 && otro.conseguido('primera') && otro.d.xp === perfil.d.xp, 'todo queda guardado en el dispositivo');
// los récords de contrarreloj de antes del perfil también dan medalla
localStorage.removeItem('gavacircuit.perfil');
localStorage.setItem('gavacircuit.records', JSON.stringify({ 'bobiles|rambla': { ms: Math.round(REFERENCIAS.circuitos.bobiles.rambla * 1.01) } }));
ok(new Perfil().medalla('bobiles') === 3, 'un récord guardado antes del perfil ya cuenta para la medalla (oro)');
// el reto del día: una vez por día, la racha crece si el anterior fue la víspera y se corta si se salta un día
{
  const p = new Perfil(); p.reemplazar(null);
  const x0 = p.d.xp;
  const a = p.retoHecho('2026-12-10'), a2 = p.retoHecho('2026-12-10'), b = p.retoHecho('2026-12-11'), c = p.retoHecho('2026-12-12');
  ok(a && a.racha === 1 && a.xp === 40 && a2 === null && b.racha === 2 && b.xp === 60 && c.racha === 3 && c.xp === 80, 'reto del día: cuenta una vez por día y la racha crece día a día (40, 60, 80 XP)');
  ok(p.rachaReto('2026-12-12').racha === 3 && p.rachaReto('2026-12-12').hoy && p.rachaReto('2026-12-13').racha === 3 && !p.rachaReto('2026-12-13').hoy && p.rachaReto('2026-12-14').racha === 0,
    'la racha sigue en pie al día siguiente (falta el de hoy) y se apaga si pasa un día entero sin correr');
  const viejo = p.retoHecho('2026-12-11'), d = p.retoHecho('2026-12-15');
  ok(viejo === null && d.racha === 1 && d.mejor === 3 && p.d.stats.retos === 4 && p.d.stats.retoRacha === 3, 'un reto anterior al último no cuenta; tras saltarse días la racha vuelve a 1 y queda la mejor (3)');
  ok(p.retoHecho('ayer') === null && p.retoHecho(undefined) === null && p.d.xp === x0, 'una fecha que no es un día no cuenta (y la experiencia la suma quien apunta la sesión)');
  for (const f of ['2026-12-16', '2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23']) p.retoHecho(f);
  const n = p.revisa().map((l) => l.id);
  ok(P.XP_RETO(7) === 160 && P.XP_RETO(30) === 160 && n.includes('reto3') && n.includes('reto7'), 'desde el séptimo día seguido, 160 XP por reto; saltan los logros de tres y de siete días');
  p.reemplazar(null);
}
if (process.argv.includes('logica')) { console.log(mal ? `\n${mal} fallos` : '\ntodo bien'); process.exit(mal ? 1 : 0); }

// ---------------------------------------------------------------- 2) sesiones de verdad
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/', Q = process.env.Q || 'low', CIRC = process.env.CIRCUITO || 'cantintorer';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(m.text())) errores.push(m.text().slice(0, 300)); });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
const hasta = async (f, seg, que) => { const t0 = Date.now(); for (;;) { const v = await page.evaluate(f).catch(() => null); if (v) return v; if (Date.now() - t0 > seg * 1000) { console.log('  (se acaba el tiempo esperando: ' + que + ')'); return null; } await espera(0.5); } };
const t0 = Date.now();
await page.goto(`${BASE}?directo=carrera&circuito=${CIRC}&vueltas=1&rivales=3&auto=1&q=${Q}`, { waitUntil: 'domcontentloaded' });
await hasta(() => window.__g && window.__g.session && window.__g.session.state === 'carrera', 900, 'la salida');
console.log(`\ncarrera de una vuelta en ${CIRC} (piloto automático) · en pista a los ${((Date.now() - t0) / 1000).toFixed(0)} s`);
// lo que se ve en pantalla: los carteles que salen y los avisos del perfil
await page.evaluate(async () => {
  const { perfil } = await import('/src/game/perfil.js');
  const L = (window.__pf = { logros: [], medallas: [], niveles: [], carteles: [] });
  perfil.on('logro', (l) => L.logros.push(l.id));
  perfil.on('medalla', (m) => L.medallas.push(m.n));
  perfil.on('nivel', (n) => L.niveles.push(n.nivel));
  const capa = document.querySelector('.gc-logros');
  new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.classList && n.classList.contains('cartel')) L.carteles.push({ texto: n.textContent.trim().slice(0, 60), hud: window.__g.ui.pantalla === 'hud' }); }).observe(capa, { childList: true });
});
await hasta(() => window.__g.state === 'resultado', 900, 'los resultados');
await espera(2.5);
const c1 = await page.evaluate(async () => {
  const { perfil, medallaDe } = await import('/src/game/perfil.js');
  const s = window.__g.session, d = perfil.d, re = document.querySelector('.re-pil');
  return { st: d.stats, xp: d.xp, circ: d.circuitos[s.track.id], coche: d.coches[s.spec.id], best: s.me.best, mejor: d.mejores[s.track.id + '|' + s.spec.id], medalla: perfil.medalla(s.track.id),
    esperada: medallaDe(s.me.best, perfil.referencia(s.track.id, s.spec.id)), puesto: s.me.place, de: s.entries.length, largo: s.track.length || 0,
    pil: re ? re.textContent.replace(/\s+/g, ' ').trim() : null, logros: Object.keys(d.logros), pf: window.__pf };
});
console.log(`  ${c1.puesto}.º de ${c1.de} · ${(c1.st.metros / 1000).toFixed(2)} km · ${c1.st.tiempo.toFixed(1)} s · punta ${c1.st.vmax.toFixed(0)} km/h · derrape ${c1.st.derrape.toFixed(0)} m (el más largo ${c1.st.derrapeMax.toFixed(0)}) · ${c1.st.adelantamientos} adelantamientos · ${c1.st.golpes} golpes · nitro ${c1.st.nitro.toFixed(1)} s`);
console.log(`  vuelta ${c1.best} ms · medalla ${c1.medalla} · ${c1.xp} XP · logros: ${c1.logros.join(', ')} · carteles: ${c1.pf.carteles.map((c) => c.texto.slice(0, 30) + (c.hud ? ' (en carrera)' : '')).join(' | ')}`);
ok(c1.st.carreras === 1 && c1.circ === 1 && c1.coche === 1, 'cuenta una carrera, el circuito y el coche');
ok(c1.st.metros > 900 && c1.st.tiempo > 20 && c1.st.vmax > 50, 'kilómetros, tiempo al volante y velocidad punta');
ok(c1.st.victorias === (c1.puesto === 1 ? 1 : 0) && c1.st.podios === (c1.puesto <= 3 ? 1 : 0), 'victoria y podio según el puesto');
ok(!c1.best || (c1.mejor === c1.best && c1.medalla === c1.esperada), 'la mejor vuelta y su medalla (' + c1.medalla + ') quedan en el perfil');
ok(c1.logros.includes('primera') && c1.pf.logros.includes('primera'), 'logro «Luz verde» conseguido y anunciado');
ok(c1.pf.carteles.length >= 1, 'sale el cartel en pantalla (' + c1.pf.carteles.length + ')');
ok(c1.xp > 0 && c1.pil && /XP/.test(c1.pil), 'experiencia y bloque del nivel en los resultados (' + (c1.pil || '—') + ')');

// contrarreloj de dos vueltas: récords y medallas en el momento
console.log('\ncontrarreloj de dos vueltas');
await page.evaluate(() => window.__g.play({ modo: 'contrarreloj', circuito: window.__g.session ? window.__g.session.track.id : 'cantintorer', coche: 'urbano', vueltas: 0, rivales: 0, dificultad: 1 }));
await hasta(() => window.__g.session && window.__g.session.state === 'carrera' && window.__g.state === 'juego', 900, 'la salida de la contrarreloj');
await hasta(() => window.__g.session.me.laps.length >= 2, 900, 'dos vueltas');
await espera(1);
const c2a = await page.evaluate(async () => { const { perfil } = await import('/src/game/perfil.js'); return { st: { ...perfil.d.stats }, logros: Object.keys(perfil.d.logros), medalla: perfil.medalla(window.__g.session.track.id), laps: window.__g.session.me.laps.map((l) => l.ms ?? l) }; });
await page.evaluate(() => window.__g.ui.emit('salir', {}));
await hasta(() => window.__g.state === 'resultado', 60, 'los resultados de la contrarreloj');
await espera(1.5);
const c2 = await page.evaluate(async () => { const { perfil } = await import('/src/game/perfil.js'); const re = document.querySelector('.re-pil'); return { st: perfil.d.stats, medalla: perfil.medalla(window.__g.session.track.id), pf: window.__pf, pil: re ? re.textContent.replace(/\s+/g, ' ').trim() : null }; });
console.log(`  vueltas ${JSON.stringify(c2a.laps)} · récords ${c2.st.records} · medalla ${c2.medalla} · medallas anunciadas ${JSON.stringify(c2.pf.medallas)}`);
ok(c2.st.sesiones === 1 && c2.st.vueltas >= c1.st.vueltas + 1, 'cuenta la sesión de contrarreloj y sus vueltas');
ok(c2.medalla >= c1.medalla, 'la medalla no baja nunca');
ok(c2.pf.medallas.length === 0 || c2.pf.medallas[c2.pf.medallas.length - 1] === c2.medalla, 'cada medalla nueva se anuncia al cerrar la vuelta');
ok(c2.st.records === 0 || c2a.logros.includes('record'), 'un récord batido da «Contra el reloj» en el momento');
ok(!!c2.pil, 'bloque del nivel también en los resultados de la contrarreloj');

// una carrera abandonada a medias: suma kilómetros y un abandono, no una carrera
console.log('\ncarrera abandonada');
await page.evaluate(() => window.__g.play({ modo: 'carrera', circuito: window.__g.session.track.id, coche: 'urbano', vueltas: 1, rivales: 2, dificultad: 1 }));
await hasta(() => window.__g.session && window.__g.session.state === 'carrera' && window.__g.state === 'juego', 900, 'la salida');
await hasta(() => window.__g.session.veh.speed > 12, 120, 'que arranque');
await espera(3);
await page.evaluate(() => window.__g.toMenu());
await espera(1);
const c3 = await page.evaluate(async () => { const { perfil } = await import('/src/game/perfil.js'); return { st: perfil.d.stats, menu: window.__g.ui.pantalla }; });
ok(c3.st.carreras === c1.st.carreras && c3.st.abandonos === 1 && c3.st.metros > c2.st.metros, 'cuenta el abandono y los metros, no una carrera');
// la página del piloto con lo de verdad
await page.evaluate(() => window.__g.ui.ir('piloto'));
await espera(1.2);
const pag = await page.evaluate(() => ({ sub: window.__g.ui.subpantalla, datos: document.querySelectorAll('.pil-dato').length, niv: (document.querySelector('.pil-id') || {}).textContent }));
ok(pag.sub === 'piloto' && pag.datos >= 12, 'la página del piloto se abre con sus estadísticas (' + pag.datos + ')');
ok(errores.length === 0, 'sin errores en la página' + (errores.length ? ': ' + errores.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(mal ? `\n${mal} fallos` : '\ntodo bien');
process.exit(mal ? 1 : 0);
