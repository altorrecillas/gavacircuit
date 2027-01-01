// Girar deslizando el dedo (móvil y tableta): sin flechas en pantalla, se toca en cualquier sitio que no sea un botón
// y se desliza a izquierda o derecha (game/input.js, DEDO). Emula un teléfono apaisado con pantalla táctil, arranca una
// contrarreloj y conduce con DOS dedos a la vez, como se juega: uno en el pedal del gas y otro deslizando. Comprueba:
//   · que ya no hay botones de girar y que la zona del dedo cubre la pantalla por debajo de los botones
//   · cuánto gira según lo que se desliza (medio recorrido, a fondo, a la izquierda) y que el coche gira de verdad
//   · que si el dedo se pasa del recorrido, al volver gira en el acto hacia el otro lado (el punto de partida le sigue)
//   · que al levantar el dedo el volante vuelve al centro, y el gas sigue pisado mientras tanto
//   · que un dedo que empieza en un botón y se arrastra no gira; con dos dedos en la zona gira el primero y, al
//     levantarlo, el otro sigue desde donde está
//   · que la pausa suelta el dedo, que el aviso «Desliza para girar» se va al deslizar y que «Girar inclinando el
//     móvil» quita la zona; y que no hay errores
//   node tools/test/deslizar.mjs [movil|tableta]      (servidor local en el puerto 8140; BASE=… otra dirección)
// Deja dos capturas en tools/test/capturas/: deslizar-<dispositivo>-aviso.png (antes de tocar) y deslizar-<dispositivo>.png
// (girando a fondo, con la guía del dedo)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const { radioDedo, giroDedo } = await import('../../src/game/input.js');

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const TABLETA = 'Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DISP = { movil: { w: 844, h: 390, dpr: 2, ua: ANDROID }, tableta: { w: 1180, h: 820, dpr: 1, ua: TABLETA } };
const disp = process.argv[2] || 'movil', D = DISP[disp];
if (!D) { console.log('dispositivos: ' + Object.keys(DISP).join(', ')); process.exit(1); }
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let fallos = 0;
const di = (ok, que) => { if (!ok) fallos++; console.log((ok ? 'ok   ' : 'FALLA ') + que); };
const f2 = (v) => (v == null ? '—' : (+v).toFixed(2));

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${D.w},${D.h}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.emulate({ viewport: { width: D.w, height: D.h, deviceScaleFactor: D.dpr, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: D.ua });
// la vibración del teléfono, apuntada en vez de vibrar (Android: navigator.vibrate)
await page.evaluateOnNewDocument(() => { window.__vibra = []; navigator.vibrate = (p) => { window.__vibra.push([performance.now(), p]); return true; }; });
const errs = [];
page.on('console', (m) => { if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED|api\/|workers\.dev|Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 300)); });
page.on('pageerror', (e) => errs.push('[excepción] ' + String(e.stack || e).slice(0, 600)));
await page.goto(`${BASE}?directo=contrarreloj&circuito=cantintorer&q=low`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__g && window.__g.session && window.__g.session.state === 'carrera' && window.__g.session.race.t > 0.5, { timeout: 300000, polling: 300 });

const estado = () => page.evaluate(() => {
  const g = window.__g, t = g.input.touch, v = g.session.veh;
  return { swipe: t.swipe, on: t.swipeOn, gas: t.gas, steer: v.steer, kmh: v.kmh, heading: v.heading };
});
const r = radioDedo(D.w, D.h);
console.log(`${disp} ${D.w}×${D.h}: a fondo deslizando ${r.toFixed(0)} px`);

// 1. lo que hay en pantalla
const pant = await page.evaluate(() => {
  const z = document.querySelector('.tc-zona'), zr = z && z.getBoundingClientRect(), tac = document.querySelector('.tactil');
  const gas = document.querySelector('[data-ctl="gas"]'), gr = gas && gas.getBoundingClientRect();
  const enGas = gr ? document.elementFromPoint(gr.left + gr.width / 2, gr.top + gr.height / 2) : null;
  const enIzq = document.elementFromPoint(innerWidth * 0.25, innerHeight * 0.6), enCentro = document.elementFromPoint(innerWidth * 0.5, innerHeight * 0.5);
  return {
    tactil: window.__g.ui.tactil, ver: !!tac && getComputedStyle(tac).display !== 'none',
    flechas: document.querySelectorAll('[data-ctl="left"], [data-ctl="right"], .tc-dir').length,
    zona: zr ? [zr.left, zr.top, zr.width, zr.height] : null,
    gasEncima: !!enGas && !!enGas.closest('[data-ctl="gas"]'), izq: !!enIzq && enIzq.classList.contains('tc-zona'), centro: !!enCentro && enCentro.classList.contains('tc-zona'),
    // el deslizar no se ve: la zona es transparente y no hay guía ni aviso
    invisible: !!z && getComputedStyle(z).backgroundColor.replace(/\s/g, '') === 'rgba(0,0,0,0)' && !getComputedStyle(z).backgroundImage.includes('gradient')
      && !document.querySelector('.tc-guia, .tc-pista') && z.childElementCount === 0,
    // el velocímetro, arriba al lado de las vueltas
    vel: (() => { const v = document.querySelector('.h-vel'), vt = document.querySelector('.h-vta'); if (!v || !vt) return null; const a = v.getBoundingClientRect(), b = vt.getBoundingClientRect();
      return { dentro: !!v.closest('.h-tl'), arriba: a.top < innerHeight * 0.12 && a.bottom < innerHeight * 0.45, junto: a.left >= b.right - 2 && a.left - b.right < 40, w: a.width, top: a.top, izq: a.left - b.right }; })(),
    gasXY: gr ? [gr.left + gr.width / 2, gr.top + gr.height / 2] : null,
  };
});
di(pant.tactil && pant.ver, 'mandos táctiles a la vista');
di(pant.flechas === 0, `sin botones de girar (${pant.flechas})`);
di(!!pant.zona && pant.zona[0] <= 0 && pant.zona[1] <= 0 && pant.zona[2] >= D.w - 1 && pant.zona[3] >= D.h - 1, `la zona del dedo cubre la pantalla (${pant.zona && pant.zona.map((x) => Math.round(x)).join('×')})`);
di(pant.izq && pant.centro, 'tocar a la izquierda y en el centro cae en la zona del dedo');
di(pant.gasEncima, 'el pedal del gas queda por encima de la zona');
di(pant.invisible, 'el deslizar no se ve: zona transparente, sin guía ni aviso');
di(!!pant.vel && pant.vel.dentro && pant.vel.arriba && pant.vel.junto, `el velocímetro va arriba, al lado de las vueltas (${pant.vel ? `${Math.round(pant.vel.w)} px, a ${Math.round(pant.vel.top)} px del borde de arriba y ${Math.round(pant.vel.izq)} px de las vueltas` : 'no está'})`);
await page.screenshot({ path: path.join(OUT, `deslizar-${disp}-inicio.png`) });

// 2. dos dedos: gas y girar
const gas = await page.touchscreen.touchStart(pant.gasXY[0], pant.gasXY[1]);
await espera(2500);
const e0 = await estado();
di(e0.gas && e0.kmh > 15, `con el pedal pisado: ${Math.round(e0.kmh)} km/h`);
const x0 = Math.round(D.w * 0.3), y0 = Math.round(D.h * 0.6);
const dedo = await page.touchscreen.touchStart(x0, y0);
// el navegador entrega los movimientos del dedo con el fotograma siguiente: al acabar se espera un poco, o lo que se lea
// a continuación puede ser aún el penúltimo paso
const desliza = async (h, a, b, pasos = 8) => {
  for (let i = 1; i <= pasos; i++) { await h.move(a[0] + (b[0] - a[0]) * i / pasos, a[1] + (b[1] - a[1]) * i / pasos); await espera(16); }
  await espera(80);
};
const e1 = await estado();
di(e1.on && Math.abs(e1.swipe) < 0.01 && e1.gas, `al apoyar el dedo: no gira aún (${f2(e1.swipe)}) y el gas sigue pisado`);
await desliza(dedo, [x0, y0], [x0 + r / 2, y0 - 6]);
const e2 = await estado(), esperado = giroDedo(Math.round(x0 + r / 2) - x0, r);
di(Math.abs(e2.swipe - esperado) < 0.03, `medio recorrido a la derecha: volante ${f2(e2.swipe)} (esperado ${f2(esperado)})`);
await desliza(dedo, [x0 + r / 2, y0 - 6], [x0 + r, y0 - 4]);
const h0 = e2.heading;
await espera(700);
const e3 = await estado();
di(e3.swipe > 0.99, `a fondo a la derecha: ${f2(e3.swipe)}`);
di(e3.steer > 0.3, `el coche gira a la derecha: dirección ${f2(e3.steer)}, rumbo ${f2(e3.heading - h0)} rad`);
await page.screenshot({ path: path.join(OUT, `deslizar-${disp}.png`) });
// pasarse del recorrido y volver: gira en el acto hacia el otro lado
await desliza(dedo, [x0 + r, y0 - 4], [x0 + r + 70, y0 - 4], 4);
await desliza(dedo, [x0 + r + 70, y0 - 4], [x0 + r + 40, y0 - 4], 3);
const e4 = await estado(), esp4 = giroDedo(r - 30, r);
di(Math.abs(e4.swipe - esp4) < 0.03, `pasarse 70 px y volver 30: ${f2(e4.swipe)} (esperado ${f2(esp4)}: el punto de partida siguió al dedo)`);
await desliza(dedo, [x0 + r + 40, y0 - 4], [x0 + r + 40 - 2 * r - 20, y0], 10);
await espera(700);
const e5 = await estado();
di(e5.swipe < -0.99 && e5.steer < -0.3, `a fondo a la izquierda: volante ${f2(e5.swipe)}, dirección ${f2(e5.steer)}`);
await dedo.end();
const e6 = await estado();
await espera(400);
const e7 = await estado();
di(!e6.on && e6.swipe === 0, 'al levantar el dedo: no gira');
di(Math.abs(e7.steer) < 0.08 && e7.gas, `el volante vuelve al centro (${f2(e7.steer)}) y el gas sigue pisado`);
await gas.end();

// 3. un dedo que empieza en el pedal y se arrastra no gira
const arr = await page.touchscreen.touchStart(pant.gasXY[0], pant.gasXY[1]);
await desliza(arr, pant.gasXY, [pant.gasXY[0] - r * 2, pant.gasXY[1]]);
const e8 = await estado();
di(!e8.on && e8.swipe === 0, `arrastrar desde el pedal no gira (${f2(e8.swipe)})`);
await arr.end();

// 4. dos dedos en la zona: gira el primero; al levantarlo, el otro sigue desde donde está
const a = await page.touchscreen.touchStart(x0, y0), b = await page.touchscreen.touchStart(x0 + 200, y0 - 60);
await desliza(b, [x0 + 200, y0 - 60], [x0 + 200 + r, y0 - 60], 4);
const e9 = await estado();
di(e9.on && Math.abs(e9.swipe) < 0.01, `el segundo dedo no manda mientras el primero sigue (${f2(e9.swipe)})`);
await desliza(a, [x0, y0], [x0 - r / 2, y0], 4);
const e10 = await estado();
di(e10.swipe < -0.2, `el primero sí: ${f2(e10.swipe)}`);
await a.end();
const e11 = await estado();
di(e11.on && Math.abs(e11.swipe) < 0.01, `al levantar el primero, el segundo empieza desde donde está (${f2(e11.swipe)})`);
await desliza(b, [x0 + 200 + r, y0 - 60], [x0 + 200 + r * 1.5, y0 - 60], 4);
const e12 = await estado();
di(e12.swipe > 0.2, `y gira con él: ${f2(e12.swipe)}`);

// 5. la pausa suelta el dedo
await page.evaluate(() => window.__g.pause(true));
await espera(200);
const e13 = await estado();
di(!e13.on && e13.swipe === 0, 'la pausa suelta el dedo');
await b.end();
await page.evaluate(() => window.__g.pause(false));
await espera(300);

// 6. «Girar inclinando el móvil» quita la zona del dedo (y la vuelve a poner)
const incl = await page.evaluate(async () => {
  const g = window.__g, z = document.querySelector('.tc-zona');
  g.settings.set('inclinar', true); g.ui.hud.alAjuste('inclinar', true);
  await new Promise((r) => setTimeout(r, 50));
  const con = getComputedStyle(z).display;
  g.settings.set('inclinar', false); g.ui.hud.alAjuste('inclinar', false);
  await new Promise((r) => setTimeout(r, 50));
  return [con, getComputedStyle(z).display];
});
di(incl[0] === 'none' && incl[1] !== 'none', `con «Girar inclinando el móvil» no hay zona del dedo (${incl.join(' → ')})`);

// 7. vibración en los golpes (game/input.js, rumble): un toque corto, más largo cuanto más fuerte, no más de uno cada
// 0,15 s, y nada con el ajuste «Vibración» quitado
const vib = await page.evaluate(async () => {
  const g = window.__g, inp = g.input, V = window.__vibra, espera = (ms) => new Promise((r) => setTimeout(r, ms));
  const enCarrera = V.length, deSerie = g.settings.get('vibracion');
  await espera(300);
  V.length = 0;
  inp.rumble(1, 0.5, 160); inp.rumble(1, 0.5, 160);
  const fuerte = V.map((v) => v[1]);
  await espera(300);
  inp.rumble(0.2, 0.5, 160);
  const flojo = V.slice(fuerte.length).map((v) => v[1]);
  await espera(300);
  g.settings.set('vibracion', false); inp.rumble(1, 0.5, 160); g.settings.set('vibracion', true);
  return { enCarrera, deSerie, kind: inp.kind, fuerte, flojo, quitada: V.length - fuerte.length - flojo.length };
});
di(vib.deSerie === true, `la vibración viene puesta de serie (${vib.deSerie})`);
di(vib.kind === 'touch' && vib.fuerte.length === 1 && vib.fuerte[0] === 55, `golpe fuerte: una vibración de ${vib.fuerte.join(', ') || '—'} ms (la segunda, enseguida, no)`);
di(vib.flojo.length === 1 && vib.flojo[0] === 23, `golpe flojo: ${vib.flojo.join(', ') || '—'} ms`);
di(vib.quitada === 0, 'con «Vibración» quitado, no vibra');
console.log(`  (vibraciones de verdad durante la prueba, por los golpes: ${vib.enCarrera})`);

di(errs.length === 0, `errores: ${errs.length}`);
for (const x of errs.slice(0, 8)) console.log('  ' + x);
console.log(`capturas: tools/test/capturas/deslizar-${disp}-inicio.png y deslizar-${disp}.png`);
console.log(fallos ? `${fallos} FALLOS` : 'todo bien');
await browser.close();
process.exit(fallos ? 1 : 0);
