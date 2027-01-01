// Un nombre, una cuenta: dos aparatos (dos navegadores sin nada en común) que se llaman igual, contra el servidor LOCAL de
// clasificaciones (npm --prefix server run dev, puerto 8788; nunca el publicado).
//   1) el primero se queda el nombre; al segundo se le dice que ya es de otra cuenta, y sale con el de serie;
//   2) el primero crea un código y el segundo lo escribe: un solo nombre, una fila por circuito, la mejor de los dos;
//   3) los récords (y la vuelta grabada) de cada uno aparecen en el otro;
//   4) cambiar el nombre en uno lo cambia en el otro; los códigos malos se explican; sin servidor, el juego sigue igual;
//   5) escribir mientras contesta el servidor, un nombre que no vale, un código ya usado aquí, y dejar la cuenta desde el
//      que se unió y desde el que la creó.
// Las vueltas se fabrican como en las pruebas del servidor (server/test/ayuda.js): no hay que correrlas.
//   node tools/test/cuentas.mjs      (necesita el juego en el 8140 y el servidor en el 8788)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { circuitosReales, envio, msNormal } from '../../server/test/ayuda.js';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8140/', API = 'http://127.0.0.1:8788';
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0; const errs = [];
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); return b; };
const salud = await fetch(API + '/api/salud').then((r) => r.json()).catch(() => null);
if (!salud || !salud.ok) { console.log('FALLA no está el servidor local en el 8788'); process.exit(1); }

const IP = '10.' + [0, 1, 2].map(() => Math.floor(Math.random() * 250)).join('.');
const sello = Date.now().toString(36).slice(-5), NOMBRE = 'Álex ' + sello, IGUAL = 'alex ' + sello.toUpperCase();
const cat = circuitosReales(), por = (id) => cat.lista.find((c) => c.id === id);
const C1 = por('centre'), C2 = por('diagonal'), C3 = por('bobiles');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', ...GL_ARGS] });
process.on('unhandledRejection', async (e) => { console.log('FALLA ' + String(e && e.stack || e).slice(0, 400)); await browser.close(); process.exit(1); });
async function aparato(quien, movil, nombre) {
  const ctx = await browser.createBrowserContext(), a = { quien };
  a.abre = async () => {
    if (a.page) await a.page.close();
    const page = a.page = await ctx.newPage();
    if (movil) await page.emulate({ viewport: { width: 844, height: 390, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
    else await page.setViewport({ width: 1280, height: 720 });
    // (una dirección distinta cada vez: el servidor deja 20 códigos por hora a cada una, y la prueba se repite más que eso)
    // Se pide desde aquí y se le da la respuesta: con una cabecera de más, el navegador preguntaría antes por CORS.
    const cdp = await page.createCDPSession();
    cdp.on('Fetch.requestPaused', async ({ requestId, request: q }) => {
      try {
        const r = await fetch(q.url, { method: q.method, headers: { Origin: 'http://127.0.0.1:8140', 'CF-Connecting-IP': IP }, body: q.postData });
        await cdp.send('Fetch.fulfillRequest', { requestId, responseCode: r.status, responseHeaders: [...r.headers].filter(([k]) => !/^(content-(encoding|length)|transfer-encoding)$/.test(k)).map(([name, value]) => ({ name, value })), body: Buffer.from(await r.arrayBuffer()).toString('base64') });
      } catch { cdp.send('Fetch.failRequest', { requestId, errorReason: 'ConnectionFailed' }).catch(() => {}); }
    });
    await cdp.send('Fetch.enable', { patterns: [{ urlPattern: API + '/*' }] });
    page.on('pageerror', (e) => errs.push(quien + ': ' + String(e.stack || e).slice(0, 300)));
    page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/net::ERR_|status of 4\d\d/.test(t)) errs.push(quien + ': ' + t.slice(0, 300)); });
    page.on('request', (r) => { if (/workers\.dev/.test(r.url())) errs.push(quien + ': ¡petición al servidor publicado! ' + r.url()); });
    // (como quien ya jugaba antes de que hubiera cuentas: el nombre está puesto y nadie lo ha preguntado)
    await page.evaluateOnNewDocument((n) => { if (!localStorage.getItem('gavacircuit.ajustes')) localStorage.setItem('gavacircuit.ajustes', JSON.stringify({ nombre: n, v: 2 })); }, nombre);
    await page.goto(BASE + '?q=low', { waitUntil: 'domcontentloaded' });
    for (let i = 0; i < 240; i++) { await espera(0.5); if (await a.ve(() => window.__g && window.__g.state).catch(() => null) === 'portada') break; }
    await a.ve(() => window.__g.ui._empezar());
    await espera(2.5);
  };
  a.ve = (f, ...x) => a.page.evaluate(f, ...x);
  a.hasta = async (f, s = 15, ...x) => { for (let i = 0; i < s * 5; i++) { const r = await a.ve(f, ...x); if (r) return r; await espera(0.2); } return null; };
  a.foto = async (n) => { await espera(0.5); await a.page.screenshot({ path: path.join(OUT, `cuentas_${n}.jpg`), type: 'jpeg', quality: 88 }); };
  a.cuenta = () => a.ve(() => { const g = window.__g; return { estado: g.cuenta.estado, nombre: g.settings.get('nombre'), ...g.cuenta.d, sub: g.ui.subpantalla, capa: (document.querySelector('.capa:not(.sale) h3') || {}).textContent || null, menu: (document.querySelector('.piloto-t') || {}).innerText }; });
  a.boton = (t) => a.ve((t) => { const capa = document.querySelector('.capa:not(.sale)'), b = [...(capa || document.querySelector('.pant.entra')).querySelectorAll('.bt')].find((x) => x.textContent.trim() === t); if (!b) return false; b.click(); return true; }, t);
  a.manda = async (c, ms, coche) => {
    const id = await a.ve(() => JSON.parse(localStorage.getItem('gavacircuit.id')));
    const r = await fetch(API + '/api/tiempo', { method: 'POST', headers: { Origin: 'http://127.0.0.1:8140', 'CF-Connecting-IP': '10.9.' + (Date.now() % 250) + '.' + (ms % 250) }, body: JSON.stringify(envio(c.id, c, { ms, quien: id, nombre, coche })) });
    return r.json();
  };
  return a;
}
process.on('uncaughtException', async (e) => { console.log('FALLA ' + String(e && e.stack || e).slice(0, 400)); await browser.close(); process.exit(1); });
const filas = async (c) => (await (await fetch(`${API}/api/clasificacion?circuito=${c.id}&limite=100`)).json()).tiempos.filter((t) => t.nombre === NOMBRE || t.nombre === IGUAL);
const pc = await aparato('ordenador', false, NOMBRE), movil = await aparato('móvil', true, IGUAL);

// 1) el mismo nombre en los dos
await pc.abre();
let e = await pc.hasta(() => window.__g.cuenta.estado === 'tuyo' && true);
ok(e, `1) el ordenador, al abrir el juego, se queda «${NOMBRE}»`);
const m1 = msNormal(C1) + 20000, m2 = msNormal(C2) + 20000, m3 = msNormal(C3) + 20000;
let r = await pc.manda(C1, m1, 'urbano'); ok(r.nombre === NOMBRE && !r.nombreOcupado, `   su vuelta en ${C1.id} sale a su nombre`);
r = await pc.manda(C3, m3, 'garraf');
await movil.abre();
e = await movil.hasta(() => window.__g.cuenta.estado === 'ocupado' && document.querySelector('.capa h3') && true);
let c = await movil.cuenta();
ok(e && c.capa, `   el móvil, con «${IGUAL}»: «${c.capa}»`);
await movil.foto('1_aviso');
r = await movil.manda(C1, m1 - 900, 'rambla');
ok(r.aceptado && r.nombreOcupado && /^Piloto [0-9A-F]{4}$/.test(r.nombre), `   su vuelta entra igual, como «${r.nombre}»`);
await movil.manda(C2, m2, 'rambla');
ok(await movil.boton('Arreglarlo'), '   «Arreglarlo»'); await espera(0.8);
c = await movil.cuenta(); ok(c.sub === 'cuenta', `   lleva a la cuenta (${c.sub})`);
await movil.foto('2_ocupado');

// 2) códigos: malos y bueno
const escribe = (a, t) => a.ve((t) => { const i = document.querySelector('.cu-cod input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); return i.value; }, t);
const dice = (a) => a.ve(() => document.querySelector('.cu-dice').textContent);
await escribe(movil, 'ab'); await movil.boton('Unir'); await espera(0.3); ok(/8 letras/.test(await dice(movil)), `2) un código a medias: «${await dice(movil)}»`);
await escribe(movil, 'abcd-2345'); await movil.boton('Unir'); await movil.hasta(() => /no vale/.test(document.querySelector('.cu-dice').textContent));
ok(/no vale/.test(await dice(movil)), `   uno inventado: «${await dice(movil)}»`);
await pc.ve(() => window.__g.ui.ir('cuenta')); await espera(0.6);
await pc.boton('Crear código');
const codigo = await pc.hasta(() => { const b = document.querySelector('.cu-codigo b'); return b && b.textContent; });
ok(/^[2-9A-Z]{4}-[2-9A-Z]{4}$/.test(codigo || ''), `   el ordenador crea ${codigo ? 'uno' : 'NADA'}: ${await pc.ve(() => (document.querySelector('.cu-codigo span') || {}).textContent)}`);
await pc.foto('3_codigo');
await escribe(movil, codigo.toLowerCase()); await movil.boton('Unir');
e = await movil.hasta(() => { const x = document.querySelector('.capa:not(.sale)'); return x && x.innerText.replace(/\s+/g, ' '); });
ok(e && e.toUpperCase().includes(NOMBRE.toUpperCase()), `   antes de unir lo explica: ${e}`);
await movil.foto('4_confirma');
await movil.boton('Unir');
await movil.hasta(() => /récord/.test(document.querySelector('.cu-dice').textContent), 20);
console.log('      ' + await dice(movil));
await movil.foto('5_unido');
c = await movil.cuenta();
ok(c.estado === 'tuyo' && c.nombre === NOMBRE && c.aparatos === 2 && c.tiempos === 3, `   el móvil ya es «${c.nombre}»: ${c.aparatos} aparatos, ${c.tiempos} circuitos`);
let f = await filas(C1); ok(f.length === 1 && f[0].ms === m1 - 900 && f[0].coche === 'rambla', `   en ${C1.id}, una sola fila, la mejor: ${f.map((x) => x.nombre + ' ' + x.ms).join()}`);
f = await filas(C2); ok(f.length === 1, `   la que solo tenía el móvil (${C2.id}) está a su nombre`);

// 3) los récords cruzan
const rec = (a, id) => a.ve(async (id) => { const r = window.__g.records.best(id); if (!r) return null; const { ghostStore } = await import('/src/game/ghost.js'); const g = await ghostStore.get(id, r.coche); return { ms: r.ms, coche: r.coche, sectores: r.sectores.length, grabada: !!(g && g.bytes && g.bytes.length > 100 && g.ms === r.ms) }; }, id);
e = await rec(movil, C3.id); ok(e && e.ms === m3 && e.coche === 'garraf' && e.grabada, `3) el récord del ordenador en ${C3.id}, en el móvil: ${JSON.stringify(e)}`);
await pc.abre(); await pc.hasta((id) => !!window.__g.records.best(id), 15, C2.id);
e = await rec(pc, C2.id); ok(e && e.ms === m2 && e.grabada, `   el del móvil en ${C2.id}, en el ordenador: ${JSON.stringify(e)}`);
e = await rec(pc, C1.id); ok(e && e.ms === m1 - 900, `   y en ${C1.id}, el mejor: ${e && e.ms}`);

// 4) un solo nombre para los dos, y una sala
await pc.ve(() => window.__g.ui.ir('ajustes')); await espera(0.6);
const NUEVO = 'Nuevo ' + sello;
await pc.ve((t) => { const i = document.querySelector('.cu-campo input'); i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); }, NUEVO);
await pc.hasta(() => window.__g.cuenta.estado === 'tuyo' && true); await pc.foto('6_ajustes');
await movil.abre(); await movil.hasta((n) => window.__g.settings.get('nombre') === n, 10, NUEVO);
c = await movil.cuenta(); ok(c.nombre === NUEVO && !c.capa, `4) cambiado en el ordenador, el móvil se llama «${c.nombre}»`);
// sin servidor: nada se para ni molesta
const sin = await movil.ve(async () => { const g = window.__g, f = window.fetch; window.fetch = () => Promise.reject(new Error('sin red')); g.ui.ajuste('nombre', 'Otro mas'); const r = await g.cuenta.repasa(), e = g.cuenta.estado, o = g.cuenta.visible('X'); window.fetch = f; g.ui.ajuste('nombre', g.cuenta.d.nombre); g.cuenta.pon(g.cuenta.d.nombre); return { r, e, o }; });
ok(sin.r === null && sin.e === 'sinred' && sin.o === 'Otro mas', `   sin conexión: ${JSON.stringify(sin)}`);

// 5) lo que se cruza: el servidor contesta a un nombre cuando ya se ha escrito otro
const lento = await pc.ve(async (n) => {
  const g = window.__g, f = window.fetch, c = g.cuenta, antes = c.d.nombre, pausa = (s) => new Promise((r) => setTimeout(r, s * 1000));
  window.fetch = async (...a) => { const r = await f(...a); if (String(a[0]).endsWith('/api/cuenta')) await pausa(1); return r; };
  g.ui.ajuste('nombre', n + 'X'); const p = c.repasa(); await pausa(0.3);      // va el de la X…
  g.ui.ajuste('nombre', antes); c.pon(antes); await p; await pausa(4);          // …y antes de que llegue se vuelve al de siempre
  window.fetch = f; const r = await c.repasa();
  return { pide: g.settings.get('nombre'), dice: r && r.nombre, estado: c.estado, antes };
}, NUEVO);
ok(lento.pide === NUEVO && lento.dice === NUEVO && lento.estado === 'tuyo', `5) se escribe y se borra deprisa: aquí «${lento.pide}», en el servidor «${lento.dice}»`);
const malo = await pc.ve(async (antes) => { const g = window.__g, c = g.cuenta; g.ui.ajuste('nombre', 'Piloto'); await c.repasa(); const r = { estado: c.estado, detalle: c.detalle, aparatos: c.d.aparatos, nombre: c.d.nombre }; g.ui.ajuste('nombre', antes); c.pon(antes); return r; }, NUEVO);
ok(malo.estado === 'mal' && malo.detalle && malo.aparatos === 2 && malo.nombre === NUEVO, `   uno que no vale: «${malo.detalle}», y la cuenta sigue como estaba`);
const sinNombre = await pc.ve(async (antes) => { const g = window.__g, c = g.cuenta; g.ui.ajuste('nombre', ''); await c.repasa(); return g.settings.get('nombre'); }, NUEVO);
ok(sinNombre === NUEVO, `   si se borra, vuelve el de la cuenta: «${sinNombre}»`);
// se pierde la respuesta a un nombre y se vuelve al de antes: manda el que se ha dejado puesto
const perdida = await pc.ve(async (antes, n) => {
  const g = window.__g, c = g.cuenta, f = window.fetch;
  window.fetch = async (...a) => { const r = await f(...a); if (String(a[0]).endsWith('/api/cuenta')) throw new Error('sin cobertura'); return r; };
  g.ui.ajuste('nombre', n); await c.repasa(); const e = c.estado;
  window.fetch = f; g.ui.ajuste('nombre', antes); c.pon(antes); await c.repasa();
  return { e, pide: g.settings.get('nombre'), dice: c.d.nombre, estado: c.estado };
}, NUEVO, NUEVO + 'Z');
ok(perdida.e === 'sinred' && perdida.pide === NUEVO && perdida.dice === NUEVO && perdida.estado === 'tuyo', `   sin la respuesta a otro nombre: ${JSON.stringify(perdida)}`);
// a medio escribir no se pide nada
await pc.ve(() => window.__g.ui.ir('ajustes')); await espera(0.8);
await pc.page.click('.pant.entra .cu-campo input'); await pc.page.keyboard.press('End');
await pc.page.keyboard.type('Y'); await espera(1.6);
const medio = await pc.ve(() => ({ hay: window.__g.settings.get('nombre'), cuenta: window.__g.cuenta.d.nombre, dice: document.querySelector('.pant.entra .cu-est').textContent }));
await pc.page.keyboard.press('Backspace'); await pc.page.keyboard.press('Enter'); await espera(0.8);
const fin = await pc.ve(() => ({ cuenta: window.__g.cuenta.d.nombre, estado: window.__g.cuenta.estado }));
ok(medio.hay === NUEVO + 'Y' && medio.cuenta === NUEVO && !medio.dice && fin.cuenta === NUEVO && fin.estado === 'tuyo', `   a medio escribir no se pide: ${JSON.stringify(medio)}, al acabar ${JSON.stringify(fin)}`);
await pc.page.click('.pant.entra .cu-campo input'); await pc.page.keyboard.press('End'); await pc.page.keyboard.type('W');
await pc.ve(() => window.__g.ui.atras()); await pc.hasta((n) => window.__g.cuenta.d.nombre === n, 6, NUEVO + 'W');
c = await pc.cuenta(); ok(c.nombre === NUEVO + 'W' && c.estado === 'tuyo', `   si se sale sin Intro, también se pide: «${c.nombre}»`);
await pc.ve((n) => { const g = window.__g; g.ui.ajuste('nombre', n); return g.cuenta.repasa(); }, NUEVO);
await movil.ve(() => window.__g.cuenta.repasa());
// un código de la propia cuenta
await pc.ve(() => window.__g.ui.ir('cuenta')); await espera(0.6);
await movil.ve(() => window.__g.ui.ir('cuenta')); await espera(1);
await pc.boton('Crear código'); const otro = await pc.hasta(() => { const b = document.querySelector('.cu-codigo b'); return b && b.textContent; });
await escribe(movil, otro); await movil.boton('Unir'); await movil.hasta(() => /ya es/.test(document.querySelector('.cu-dice').textContent));
ok(/ya es/.test(await dice(movil)) && !(await movil.ve(() => document.querySelector('.cu-dice').classList.contains('mal'))), `   un código de su misma cuenta: «${await dice(movil)}»`);
await movil.foto('7_ya');
// dejarla: el móvil se va solo, y el récord de aquí no se borra
ok(await movil.boton('Salir de esta cuenta'), '   el móvil: «Salir de esta cuenta»'); await espera(0.5); await movil.foto('8_salir');
await movil.boton('Salir'); await movil.hasta(() => /^Hecho/.test(document.querySelector('.cu-dice').textContent));
c = await movil.cuenta(); ok(c.nombre === '' && c.aparatos === 1 && c.titular, `   se queda sin nombre (${await dice(movil)})`);
e = await rec(movil, C3.id); ok(e && e.ms === m3, '   y con sus récords');
const aparte = await movil.ve(() => Object.values(window.__g.records.all()).map((r) => !!r.aparte)); ok(aparte.length === 3 && aparte.every(Boolean), `   que no se mandan como si fueran de la cuenta nueva (${aparte.join()})`);
await movil.foto('9_fuera');
const mira = () => pc.ve(async () => { const r = await window.__g.cuenta.repasa(); return [r.nombre, r.aparatos, r.tiempos, r.titular].join(); });
e = await mira(); ok(e === [NUEVO, 1, 3, true].join(), `   la cuenta sigue en el ordenador: ${e}`);
// y desde el que la creó se saca a los demás
// (con el código que sigue en su pantalla: que el móvil se fuera no lo ha gastado)
await escribe(movil, otro); await movil.boton('Unir'); await movil.hasta(() => !!document.querySelector('.capa:not(.sale)')); await movil.boton('Unir');
await movil.hasta(() => /ya es/.test(document.querySelector('.cu-dice').textContent)); await mira(); await espera(0.5);
ok(await pc.boton('Sacar el otro aparato'), '   el ordenador: «Sacar el otro aparato»'); await espera(0.5); await pc.foto('10_sacar');
await pc.boton('Sacar'); await pc.hasta(() => /^Hecho/.test(document.querySelector('.cu-dice').textContent));
e = await mira(); ok(e === [NUEVO, 1, 3, true].join(), `   se queda él solo: ${e}`);
await movil.ve(() => window.__g.cuenta.repasa()); c = await movil.cuenta();
ok(c.estado === 'ocupado' && c.aparatos === 1, `   y al móvil se le dice que ese nombre ya no es suyo (${c.estado})`);
// la ficha del piloto lleva siempre al perfil
await movil.ve(() => window.__g.ui.inicio()); await espera(0.6); await movil.ve(() => document.querySelector('.piloto').click()); await espera(0.6);
c = await movil.cuenta(); ok(c.sub === 'piloto', `   la ficha del piloto lleva al perfil (${c.sub})`);
ok(!errs.length, 'errores: ' + errs.length); for (const x of errs.slice(0, 8)) console.log('  ' + x);
console.log(`${mal} fallos`); await browser.close(); process.exit(mal ? 1 : 0);
