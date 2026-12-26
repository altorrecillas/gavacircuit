// Gavá Circuit · prueba de «pantalla en negro»: ningún fotograma puede acabar con el lienzo vacío.
//
// Cambiar el tamaño de un lienzo WebGL lo borra. Si eso pasa después de haber dibujado el fotograma (la resolución
// dinámica bajando o subiendo un escalón, el móvil girando, la barra del navegador apareciendo), lo que se enseña es
// un lienzo negro hasta el siguiente dibujo, y ese siguiente dibujo tarda porque tiene que reservar otra vez los
// búferes del posproceso: en un teléfono, un parpadeo negro de décimas de segundo. Esta prueba fuerza esos cambios
// en plena carrera (escalones de la resolución dinámica, giro del dispositivo, cambio de tamaño de la ventana) y mira
// el lienzo al final de cada fotograma, justo lo que el navegador va a enseñar. También pierde y recupera el contexto
// WebGL: mientras no hay imagen el juego tiene que quedar en pausa, y al volver, seguir dibujando.
//
//   node tools/test/negro.mjs [calidad=medium]        (servidor de desarrollo en BASE o http://127.0.0.1:8140/)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const q = process.argv[2] || 'medium';
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let fallos = 0;
const di = (ok, que) => { if (!ok) fallos++; console.log((ok ? 'ok   ' : 'FALLA ') + que); };

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', protocolTimeout: 900000, args: [...GL_ARGS, '--no-sandbox'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource/.test(m.text())) errores.push(m.text()); });
await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
await page.goto(`${BASE}?directo=contrarreloj&auto=1&q=${q}&circuito=cantintorer`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__g && window.__g.state === 'juego' && window.__g.session && window.__g.session.state === 'carrera', { timeout: 240000 });
await espera(4000);

// el vigilante: después del fotograma del juego (se registra siempre detrás de él), copia el lienzo a 32×18 y mira si
// hay algo dibujado. Un lienzo recién borrado es todo ceros.
await page.evaluate(() => {
  const cv = document.getElementById('c'), m = document.createElement('canvas'); m.width = 32; m.height = 18;
  const x = m.getContext('2d', { willReadFrequently: true });
  const v = window.__negro = { fotogramas: 0, vacios: 0, enPerdida: 0, tamanos: new Set(), lento: 0, ultimo: performance.now() };
  const mira = () => {
    requestAnimationFrame(mira);
    const ahora = performance.now(); v.lento = Math.max(v.lento, ahora - v.ultimo); v.ultimo = ahora;
    v.fotogramas++; v.tamanos.add(cv.width + 'x' + cv.height);
    x.clearRect(0, 0, 32, 18); x.drawImage(cv, 0, 0, 32, 18);
    const d = x.getImageData(0, 0, 32, 18).data;
    let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2];
    if (s < 32 * 18 * 3 * 2) { if (window.__g.world.ctxLost) v.enPerdida++; else v.vacios++; }
  };
  requestAnimationFrame(mira);
});
const lee = () => page.evaluate(() => { const v = window.__negro, o = { fotogramas: v.fotogramas, vacios: v.vacios, enPerdida: v.enPerdida, tamanos: [...v.tamanos], lento: Math.round(v.lento) }; v.fotogramas = v.vacios = v.enPerdida = 0; v.tamanos.clear(); v.lento = 0; return o; });

await espera(1500);
let r = await lee();
di(r.fotogramas > 10 && r.vacios === 0, `en carrera, sin tocar nada: ${r.fotogramas} fotogramas, ${r.vacios} vacíos`);

// 1. escalones de la resolución dinámica: se le hace creer al regulador que el juego va a 25 fps (baja un escalón, ve
//    que no gana nada y lo deshace) y luego, un nivel más abajo, que va a 200 (sube de una vez al tope)
const hay = await page.evaluate(() => {
  const gv = window.__g.governor; if (!gv) return false;
  const real = gv.update.bind(gv); gv.__real = real; gv.__n = 0;
  const set = gv.set.bind(gv); gv.set = (pr) => { gv.__n++; set(pr); };
  // (varios fotogramas de mentira por cada uno de verdad: con la máquina cargada salen pocos y no se acababa nunca)
  gv.update = (dt, now) => { if (!window.__finge) return real(dt, now); for (let t = 0; t < 80; t += window.__finge) real(window.__finge, now); };
  gv.mem = null; gv.restart(); localStorage.removeItem('gavacircuit.resolucion'); gv.mem = null; gv.restart(); gv.set(gv.cap); gv.__n = 0;
  window.__finge = 40; return true;
});
if (!hay) di(false, 'no hay regulador de resolución (¿?pr= en la dirección?)');
else {
  // (con la máquina cargada salen pocos fotogramas y las ventanas del regulador tardan más: se espera a los escalones, no a un reloj)
  const escalones = (n) => page.waitForFunction((k) => window.__g.governor.__n >= k, { timeout: 45000, polling: 200 }, n).catch(() => {});
  await escalones(2); await espera(1500);
  await page.evaluate(() => { const gv = window.__g.governor; gv.set(gv.cap * 0.72); window.__finge = 5; });
  await escalones(4); await espera(1500);
  await page.evaluate(() => { window.__finge = 0; });
  r = await lee();
  const pasos = await page.evaluate(() => window.__g.governor.__n);
  di(pasos >= 4, `la resolución dinámica ha dado ${pasos} escalones (${r.tamanos.join(', ')})`);
  di(r.vacios === 0, `con esos escalones: ${r.fotogramas} fotogramas, ${r.vacios} vacíos · el fotograma más largo, ${r.lento} ms`);
}

// 2. girar el dispositivo y cambiar el tamaño de la ventana
for (const [w, h] of [[390, 844], [844, 390], [780, 360], [844, 390]]) { await page.setViewport({ width: w, height: h, deviceScaleFactor: 3, hasTouch: true, isMobile: true }); await espera(700); }
r = await lee();
di(r.vacios === 0, `girando y cambiando de tamaño: ${r.fotogramas} fotogramas, ${r.vacios} vacíos (${r.tamanos.join(', ')})`);
// (en vertical sale el aviso de girar el móvil, que tapa la pista: la carrera tiene que haberse quedado en pausa)
di(await page.evaluate(() => window.__g.session.paused && window.__g.ui.pantalla === 'pausa'), 'al ponerse en vertical la carrera queda en pausa');
await page.evaluate(() => window.__g.pause(false));
await espera(600);

// 3. contexto WebGL perdido y recuperado en plena carrera
const antes = await page.evaluate(() => { const g = window.__g, s = g.session; return { pausa: s.paused, estado: g.state }; });
await page.evaluate(() => { const gl = window.__g.renderer.getContext(); window.__ext = gl.getExtension('WEBGL_lose_context'); window.__ext.loseContext(); });
await espera(900);
const perdido = await page.evaluate(() => { const g = window.__g, s = g.session; return { perdido: g.world.ctxLost, pausa: s.paused, pantalla: g.ui.pantalla, aviso: !!document.querySelector('.sin-imagen') }; });
di(perdido.perdido, 'el contexto WebGL se ha perdido');
di(!antes.pausa && perdido.pausa, `sin imagen, la carrera queda en pausa (pantalla «${perdido.pantalla}»)`);
await page.evaluate(() => window.__ext.restoreContext());
await espera(2500);
const vuelto = await page.evaluate(() => { const g = window.__g, s = g.session; return { perdido: g.world.ctxLost, pausa: s.paused }; });
di(!vuelto.perdido, 'el contexto vuelve');
await lee();
await page.evaluate(() => window.__g.pause(false));
await espera(2500);
r = await lee();
const kmh = await page.evaluate(() => Math.round(window.__g.session.veh.kmh));
di(r.vacios === 0 && r.fotogramas > 10, `tras recuperarlo y seguir: ${r.fotogramas} fotogramas, ${r.vacios} vacíos · el coche va a ${kmh} km/h`);

// 4. y si no vuelve: a los 12 s se dice, con un botón para reintentar (no se recarga sin permiso)
await page.evaluate(() => window.__ext.loseContext());
await page.waitForFunction(() => document.querySelector('.sin-imagen button'), { timeout: 25000, polling: 200 }).catch(() => {});
const boton = await page.evaluate(() => { const b = document.querySelector('.sin-imagen button'); if (!b) return null; const r = b.getBoundingClientRect(); return { texto: b.textContent, pulsable: document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === b }; });
di(boton && boton.pulsable, `si la imagen no vuelve, sale el aviso con el botón «${boton ? boton.texto : '—'}»`);
await page.evaluate(() => window.__ext.restoreContext());
await espera(1500);
di(await page.evaluate(() => document.querySelector('.sin-imagen').hidden && !window.__g.world.ctxLost), 'y si acaba volviendo, el aviso se quita');

const graves = errores.filter((e) => !/WebGL context lost|CONTEXT_LOST|context is lost/i.test(e));
di(graves.length === 0, `errores de consola: ${graves.length}` + (graves.length ? '\n   ' + graves.slice(0, 4).join('\n   ') : ''));
console.log(fallos ? `FALLAN ${fallos}` : 'todo bien');
await browser.close();
process.exit(fallos ? 1 : 0);
