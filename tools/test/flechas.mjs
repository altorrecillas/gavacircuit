// Las flechas de curva (src/game/flechas.js) vistas desde la cámara de juego: arranca una contrarreloj, pone el coche
// parado a 70, 40 y 15 m de la entrada de unas curvas y a la entrada de cada una, y saca una captura de cada sitio en
// tools/test/capturas/flechas_<circuito>_<curva>_<metros>.jpg. Dice también qué curvas ha encontrado en el circuito,
// a cuánto se llega a cada una, a cuánto se pasa y cuántos metros de frenada hacen falta (de ahí su color).
//   CIRCUITO=centre Q=high node tools/test/flechas.mjs [curvas=3] [primera=0]
//   MOVIL=1: pantalla de teléfono (844×390 ×3, calidad media si no se dice otra) · SIN=1: con las flechas apagadas
//   HORA=atardecer|manana|mediodia|tarde · CAM=0..4 (cámara)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [nCurvas = '3', primera = '0'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const MOVIL = !!process.env.MOVIL, circ = process.env.CIRCUITO || 'centre';
const vp = MOVIL ? { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { width: 1280, height: 720, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION/.test(m.text())) errores.push(m.text().slice(0, 300)); });
await page.setViewport(vp);
await page.evaluateOnNewDocument((hora, cam) => {
  try { const k = 'gavacircuit.ajustes', v = JSON.parse(localStorage.getItem(k) || '{}'); if (hora) v.hora = hora; if (cam !== '') v.camara = +cam; localStorage.setItem(k, JSON.stringify(v)); } catch (_) {}
}, process.env.HORA || '', process.env.CAM ?? '');
const q = process.env.Q || (MOVIL ? 'medium' : 'high');
await page.goto(`${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=contrarreloj&circuito=${circ}&q=${q}`, { waitUntil: 'domcontentloaded' });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
await page.waitForFunction(() => { const s = window.__g && window.__g.session; return s && s.state === 'carrera' && s.race.t > 0.5; }, { timeout: 900000, polling: 250 });
const info = await page.evaluate((sin) => {
  const s = window.__g.session, f = s.flechas;
  if (sin) f.visible = false;
  return { sinSitio: f.sinSitio.length, paneles: f.nPaneles, metros: f.metrosLinea, largo: s.track.length, curvas: f.curvas.map((c) => ({ a: c.a, ang: Math.round(c.ang * 57.3), r: Math.round(c.r), kmh: Math.round(c.v * 3.6), llega: Math.round(c.vin * 3.6), frena: Math.round(c.frena), sev: c.sev })) };
}, !!process.env.SIN);
console.log(`${circ}: ${info.curvas.length} curvas, ${info.metros} m de líneas y ${info.paneles} paneles en ${Math.round(info.largo)} m de pista${info.sinSitio ? ` (${info.sinSitio} paneles sin sitio)` : ''}`);
for (const [i, c] of info.curvas.entries()) console.log(`  ${i}: ${c.ang > 0 ? 'izquierda' : 'derecha'} ${Math.abs(c.ang)}° radio ${c.r} m, se llega a ${c.llega} y se pasa a ${c.kmh} km/h (${c.frena} m de frenada): ${['amarilla', 'ámbar', 'roja'][c.sev]}`);
const fotos = [];
for (let ci = +primera; ci < Math.min(info.curvas.length, +primera + +nCurvas); ci++) {
  for (const d of [70, 40, 15, 0]) {
    const s = info.curvas[ci].a * 2.5 - d;
    await page.evaluate((s) => {
      const g = window.__g, se = g.session, e = se.me;
      e.lastOn = s; se.race.reset(e, 0); g.rig.snap = true;
    }, s);
    // la ciudad alrededor del sitio nuevo, y unos fotogramas para que la cámara se asiente
    for (let k = 0; k < 60; k++) { await espera(0.25); if (await page.evaluate(() => { const g = window.__g, p = g.session.veh.pos; return g.world.readyAround(p.x, p.z, 160); })) break; }
    await espera(1.2);
    if (process.env.DEPURA) console.log(JSON.stringify(await page.evaluate(() => { const f = window.__g.session.flechas, u = f.u; return { visible: f.group.visible, enEscena: !!f.group.parent && !!f.group.parent.parent, cocheS: +u.uCarS.value.toFixed(1), t: +u.uTime.value.toFixed(1), programas: window.__g.renderer.info.programs.length }; })));
    const f = path.join(OUT, `flechas_${circ}_${ci}_${d}${process.env.SIN ? '_sin' : ''}${MOVIL ? '_movil' : ''}.jpg`);
    await page.screenshot({ path: f, type: 'jpeg', quality: 86 });
    fotos.push(f);
  }
}
console.log('capturas:', fotos.length, '→', OUT);
console.log('errores de consola:', errores.length, errores.slice(0, 3).join(' | '));
await browser.close();
