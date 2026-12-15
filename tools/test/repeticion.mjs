// La repetición (src/game/repeticion.js): corre una carrera corta con el piloto automático, abre «Ver repetición» desde
// los resultados y la recorre con cada plano. Saca capturas en tools/test/capturas/rep_<circuito>_<plano>_<n>.jpg,
// dice qué planos ha puesto el realizador automático, cuántas cámaras de pista ha encontrado, cuánto se ha grabado
// y si al salir se vuelve a los resultados con todo en su sitio.
//   CIRCUITO=cantintorer node tools/test/repeticion.mjs [rivales=3]
//   MOVIL=1: pantalla de teléfono (844×390 ×3, calidad media) · MODO=contrarreloj · Q=low|medium|high · BASE=url
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [rivales = '3'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const MOVIL = !!process.env.MOVIL, circ = process.env.CIRCUITO || 'cantintorer', modo = process.env.MODO || 'carrera';
const vp = MOVIL ? { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { width: 1280, height: 720, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(m.text())) errores.push(m.text().slice(0, 300)); });
await page.setViewport(vp);
const q = process.env.Q || (MOVIL ? 'medium' : 'medium');
const url = `${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=${modo}&circuito=${circ}&vueltas=1&rivales=${rivales}&auto=1&q=${q}`;
await page.goto(url, { waitUntil: 'domcontentloaded' });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const t0 = Date.now();
await page.waitForFunction(() => { const s = window.__g && window.__g.session; return s && s.state === 'carrera'; }, { timeout: 900000, polling: 500 });
console.log(`${circ} (${modo}): en carrera a los ${((Date.now() - t0) / 1000).toFixed(0)} s`);
if (modo === 'contrarreloj') {
  // una vuelta y a los resultados
  await page.waitForFunction(() => window.__g.session.me.laps.length >= 1, { timeout: 1200000, polling: 1000 });
  await page.evaluate(() => window.__g.ui.emit('salir', {}));
}
await page.waitForFunction(() => window.__g.state === 'resultado', { timeout: 1800000, polling: 1000 });
console.log(`  resultados a los ${((Date.now() - t0) / 1000).toFixed(0)} s`);
await espera(1.5);
// el botón está en la pantalla de resultados
const boton = await page.evaluate(() => { const b = [...document.querySelectorAll('.re-acc .bt')].find((x) => /repetición|vuelta/i.test(x.textContent)); return b ? b.textContent : null; });
if (!boton) fallo('no hay botón de repetición en los resultados'); else console.log(`  botón: «${boton}»`);
await page.screenshot({ path: path.join(OUT, `rep_${circ}_resultados${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 84 });
await page.evaluate(() => { const b = [...document.querySelectorAll('.re-acc .bt')].find((x) => /repetición|vuelta/i.test(x.textContent)); if (b) b.click(); });
await page.waitForFunction(() => window.__g.state === 'repeticion' && window.__g.replay, { timeout: 20000, polling: 200 });
const datos = await page.evaluate(() => {
  const r = window.__g.replay, gb = r.grab;
  return { dur: r.b - r.a, a: r.a, b: r.b, meta: r.meta, muestras: gb.muestras, coches: gb.n, MB: (gb.trozos.length * gb.trozos[0].byteLength / 1048576).toFixed(1), marcas: gb.marcas.map((m) => m.tipo) };
});
console.log(`  repetición de ${datos.dur.toFixed(1)} s (de ${datos.a.toFixed(1)} a ${datos.b.toFixed(1)}, meta ${datos.meta === null ? '—' : datos.meta.toFixed(1)}), ${datos.coches} coches, ${datos.muestras} muestras, ${datos.MB} MB, marcas: ${datos.marcas.join(', ')}`);
if (datos.dur < 5) fallo('la repetición dura muy poco');

// 1) el realizador automático, de principio a fin a doble velocidad, anotando los planos
const planos = {};
let fotos = 0;
await page.evaluate(() => { window.__g.replay.vel = 2; });
const tIni = Date.now();
let ultimo = '', n = 0;
for (;;) {
  const st = await page.evaluate(() => { const r = window.__g.replay; return r ? { t: r.t - r.a, fin: r.fin, plano: r.plano && r.plano.tipo, lento: r.lento, foco: r.poses[r.foco], fps: 0 } : null; });
  if (!st) { fallo('la repetición se ha cerrado sola'); break; }
  if (st.plano && st.plano !== ultimo) { planos[st.plano] = (planos[st.plano] || 0) + 1; ultimo = st.plano; if (n < 14) { await page.screenshot({ path: path.join(OUT, `rep_${circ}_auto_${String(n).padStart(2, '0')}_${st.plano}${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 84 }); n++; fotos++; } }
  if (st.lento < 0.5 && !planos.lento) { planos.lento = 1; await page.screenshot({ path: path.join(OUT, `rep_${circ}_meta${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 86 }); fotos++; }
  if (st.fin) break;
  if (Date.now() - tIni > 900000) { fallo('la repetición no llega al final'); break; }
  await espera(0.4);
}
console.log(`  realizador: ${Object.entries(planos).map(([k, v]) => `${k} ×${v}`).join(', ')} en ${((Date.now() - tIni) / 1000).toFixed(0)} s`);
const spots = await page.evaluate(() => { const r = window.__g.replay; let si = 0, no = 0; for (const [k, v] of r.spots) if (typeof k === 'number') { if (v) si++; else no++; } return { si, no }; });
console.log(`  cámaras de pista: ${spots.si} puestas, ${spots.no} sitios sin hueco`);
if (!planos.pista) fallo('el realizador no ha puesto ninguna cámara de pista');
// lo que cuesta: buscar una cámara de pista y un fotograma de la repetición (sin dibujar)
const coste = await page.evaluate(() => {
  const r = window.__g.replay, t0 = r.t;
  let a = performance.now(), n = 0;
  for (let j = 1000; j < 1012; j++) { r.spots.delete(j); r._haz(((j * 28) % r.T.length), j); n++; }
  const spot = (performance.now() - a) / n;
  r.accion('ir', 0.4); r.pausa = false;
  a = performance.now();
  for (let k = 0; k < 120; k++) r.frame(1 / 60);
  const fot = (performance.now() - a) / 120;
  r.t = t0;
  return { spot: spot.toFixed(2), fot: fot.toFixed(2) };
});
console.log(`  coste: ${coste.spot} ms por cámara de pista buscada, ${coste.fot} ms por fotograma de la repetición (sin dibujar)`);

// 1b) las cámaras de pista que ha encontrado, cada una con el coche llegando (a medio camino de lo que se ve hacia atrás)
const nSpots = +(process.env.SPOTS ?? 8);
const lista = await page.evaluate((n) => {
  const r = window.__g.replay, out = [];
  for (const [k, v] of r.spots) if (v && typeof k === 'number') out.push({ k, s: v.s, a: v.a, b: v.b, h: +v.h.toFixed(1) });
  out.sort((x, y) => x.s - y.s);
  const paso = Math.max(1, Math.floor(out.length / n));
  return out.filter((_, i) => i % paso === 0).slice(0, n);
}, nSpots);
for (const sp of lista) {
  const ok = await page.evaluate((k) => {
    const r = window.__g.replay, spot = r.spots.get(k), T = r.T, o = {};
    // el instante en que el coche que se sigue pasa a media distancia de la cámara
    let mejor = null, md = Infinity;
    for (let t = r.a; t < r.b; t += 0.1) { r.grab.lee(r.foco, t, o, r.L); const d = Math.abs(T.ahead(o.s, spot.s) - spot.a * 0.5); if (d < md) { md = d; mejor = t; } }
    if (mejor === null || md > 15) return false;
    r.modo = 'pista'; r.t = mejor; r.fin = false; r.pausa = true;
    r.plano = { tipo: 'pista', t: 0, dur: 99, tapado: 0, mira: 0, spot }; r.snap = true;
    return true;
  }, sp.k);
  if (!ok) continue;
  for (let k = 0; k < 30; k++) { await espera(0.3); if (await page.evaluate(() => { const g = window.__g, p = g.replay.focusPos; return g.world.readyAround(p.x, p.z, 120); })) break; }
  await espera(1);
  await page.screenshot({ path: path.join(OUT, `rep_${circ}_spot_${String(sp.k).padStart(3, '0')}${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 84 });
  fotos++;
}
if (lista.length) console.log(`  vistas de ${lista.length} cámaras de pista: ${lista.map((x) => `${Math.round(x.s)} m (−${x.a}/+${x.b}, ${x.h} m)`).join(', ')}`);
await page.evaluate(() => { const r = window.__g.replay; r.pausa = false; r.modo = 'auto'; r.plano = null; });

// 2) cada plano a mano, en dos momentos de la carrera
for (const tipo of ['pista', 'persecucion', 'helicoptero', 'lateral', 'rueda', 'morro']) {
  for (const u of [0.35, 0.7]) {
    await page.evaluate((tipo, u) => { const r = window.__g.replay; r.modo = tipo; r.accion('ir', u); r.pausa = false; r.fin = false; r.vel = 1; }, tipo, u);
    for (let k = 0; k < 30; k++) { await espera(0.3); if (await page.evaluate(() => { const g = window.__g, p = g.replay.focusPos; return g.world.readyAround(p.x, p.z, 120); })) break; }
    await espera(1.4);
    const pl = await page.evaluate(() => { const r = window.__g.replay; return r.plano && r.plano.tipo; });
    await page.screenshot({ path: path.join(OUT, `rep_${circ}_${tipo}_${Math.round(u * 100)}${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 84 });
    fotos++;
    if (pl !== tipo) console.log(`  (${tipo} a ${Math.round(u * 100)} %: no cabía, puesto ${pl})`);
  }
}
// 3) los mandos: pausa, velocidad, cámara, coche, saltos
const mandos = await page.evaluate(async () => {
  const g = window.__g, r = g.replay, ui = g.ui, e = (accion, valor) => ui.emit('repeticion', { accion, valor });
  const o = {};
  r.modo = 'auto'; e('reinicia'); e('pausa'); o.pausa = r.pausa; e('pausa'); o.sigue = !r.pausa;
  e('velocidad'); o.vel = r.vel; e('velocidad'); e('velocidad'); e('velocidad');
  e('camara'); o.cam = r.modo; for (let i = 0; i < 6; i++) e('camara'); o.camVuelta = r.modo;
  const f0 = r.foco; e('foco', 1); o.foco = r.foco !== f0 || r.E.length === 1; e('foco', -1);
  const t1 = r.t; e('salta', 10); o.salta = Math.abs(r.t - Math.min(r.b, t1 + 10)) < 0.05;
  o.botones = document.querySelectorAll('.p-rep .rep-b').length;
  o.foco1 = document.querySelector('.p-rep .rep-b.foco') ? document.querySelector('.p-rep .rep-b.foco').title : null;
  return o;
});
console.log(`  mandos: ${JSON.stringify(mandos)}`);
if (!mandos.pausa || !mandos.sigue) fallo('la pausa no va');
if (mandos.vel !== 2) fallo('la velocidad no cambia');
if (mandos.cam !== 'pista' || mandos.camVuelta !== 'auto') fallo('el cambio de cámara no da la vuelta');
if (!mandos.salta) fallo('el salto de 10 s no va');
// los mandos se esconden solos
await page.evaluate(() => { const r = window.__g.replay; r.pausa = false; r.fin = false; r.accion('ir', 0.2); });
await espera(5);
const quieto = await page.evaluate(() => document.querySelector('.p-rep').classList.contains('quieto'));
if (!quieto) fallo('los mandos no se esconden'); else console.log('  mandos escondidos tras 3 s sin tocar nada');
await page.screenshot({ path: path.join(OUT, `rep_${circ}_limpia${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 86 });
await page.keyboard.press('KeyX');
await espera(0.4);
const vuelve = await page.evaluate(() => !document.querySelector('.p-rep').classList.contains('quieto'));
if (!vuelve) fallo('una tecla no saca los mandos');
await page.screenshot({ path: path.join(OUT, `rep_${circ}_mandos${MOVIL ? '_movil' : ''}.jpg`), type: 'jpeg', quality: 86 });
// 4) salir con Esc: a los resultados, con el foco en «Ver repetición», y la carrera sigue moviéndose detrás
await page.keyboard.press('Escape');
await espera(1);
const fuera = await page.evaluate(() => {
  const g = window.__g, s = g.session, f = document.querySelector('.p-resultado .bt.foco');
  return { state: g.state, replay: !!g.replay, foco: f ? f.textContent : null, up: g.camera.up.toArray().join(','), near: g.camera.near, fantasmas: s.ghosts.length };
});
console.log(`  al salir: ${JSON.stringify(fuera)}`);
if (fuera.state !== 'resultado' || fuera.replay) fallo('al salir no se vuelve a los resultados');
if (!/repetición|vuelta/i.test(fuera.foco || '')) fallo('el foco no vuelve a «Ver repetición»');
if (fuera.up !== '0,1,0') fallo('la cámara se queda torcida');
await espera(1.5);
const p0 = await page.evaluate(() => window.__g.session.me.model.group.position.toArray());
await espera(1);
const p1 = await page.evaluate(() => window.__g.session.me.model.group.position.toArray());
console.log(`  la carrera sigue detrás: el coche se mueve ${Math.hypot(p1[0] - p0[0], p1[2] - p0[2]).toFixed(1)} m en 1 s`);
// y se puede volver a entrar
await page.evaluate(() => window.__g.ui.emit('repeticion', { accion: 'ver' }));
await espera(1);
if (await page.evaluate(() => window.__g.state) !== 'repeticion') fallo('no se puede volver a ver');
await page.evaluate(() => window.__g.ui.emit('repeticion', { accion: 'salir' }));
console.log('capturas:', fotos + 4, '→', OUT);
console.log('errores de consola:', errores.length, errores.slice(0, 3).join(' | '));
console.log(mal ? `${mal} fallos` : 'todo bien');
await browser.close();
