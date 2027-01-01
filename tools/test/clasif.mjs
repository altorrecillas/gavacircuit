// Las clasificaciones de verdad, de punta a punta, con varios pilotos (cada uno en su navegador) contra el servidor LOCAL
// de clasificaciones (npm --prefix server run dev, puerto 8788): nunca toca el publicado.
//   1) Ana corre una contrarreloj (conduce el piloto automático) y su vuelta entra en la tabla;
//   2) Bruno, en otro navegador, la ve en Clasificaciones; corre él y Ana ve la suya;
//   3) Carla se queda sin conexión antes de acabar la vuelta: queda pendiente, se cierra el juego y al abrirlo otra vez
//      sale sola; los demás la ven;
//   4) el reto de hoy tiene su propia tabla;   5) un récord del modo fácil de antes no se envía, pero las vueltas de ahora sí.
//   6) una vuelta de CARRERA también cuenta, y se ve al elegir circuito sin entrar en Clasificaciones;
//   7) una vuelta en la que se ha pedido volver a la pista (la R) también entra.
//   node tools/test/clasif.mjs        (necesita el juego en el 8140 y el servidor en el 8788)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8140/', API = 'http://127.0.0.1:8788', W = 1280, H = 720, C = process.env.CIRCUITO || 'barceloneta';
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
const sello = Date.now().toString(36).slice(-4).toUpperCase();
let mal = 0; const errs = [];
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); return b; };
const tabla = async (c) => (await (await fetch(`${API}/api/clasificacion?circuito=${c}&limite=100`)).json()).tiempos;
const salud = await fetch(API + '/api/salud').then((r) => r.json()).catch(() => null);
if (!salud || !salud.ok) { console.log('FALLA no está el servidor local en el 8788'); process.exit(1); }

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, ...GL_ARGS] });
async function piloto(nombre, ajustes = {}) {
  const ctx = await browser.createBrowserContext(), p = { nombre, ctx, page: null };
  p.abre = async (query = '') => {
    if (p.page) await p.page.close();
    const page = p.page = await ctx.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
    page.on('pageerror', (e) => errs.push(nombre + ': ' + String(e.stack || e).slice(0, 300)));
    page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/net::ERR_/.test(t)) errs.push(nombre + ': ' + t.slice(0, 300)); });
    page.on('request', (r) => { if (/workers\.dev/.test(r.url())) errs.push(nombre + ': ¡petición al servidor publicado! ' + r.url()); });
    await page.evaluateOnNewDocument((a) => { if (!localStorage.getItem('gavacircuit.ajustes')) localStorage.setItem('gavacircuit.ajustes', JSON.stringify(a)); }, { nombre, ...ajustes });
    await page.goto(BASE + '?q=low' + query, { waitUntil: 'domcontentloaded' });
    for (let i = 0; i < 240; i++) { await espera(0.5); const s = await page.evaluate(() => window.__g && window.__g.state).catch(() => null); if (s === 'portada' || s === 'menu' || s === 'juego') break; }
  };
  p.ve = (f, ...a) => p.page.evaluate(f, ...a);
  // corre (el piloto automático lleva el coche, ?auto=1) hasta que la vuelta tenga el estado de red que se espera
  p.hasta = async (estados, s = 150) => { let e = null; for (let i = 0; i < s * 2; i++) { await espera(0.5); e = await p.ve(() => { const x = window.__g.session; return x && x.onlineState; }); if (e && estados.includes(e.estado)) break; } return e; };
  p.clasif = async (foto, idx = null) => {
    await p.ve(() => { const g = window.__g; if (g.state === 'portada') g.ui._empezar ? g.ui._empezar() : g.ui.emit('empezar'); });
    await espera(1);
    await p.ve((c) => { window.__g.ui.ir('clasificaciones', { circuito: c }); }, C);
    await espera(3);
    if (idx !== null) { await p.ve((i) => document.querySelectorAll('.cl-c')[i].click(), idx); await espera(2.5); }
    if (foto) await p.page.screenshot({ path: path.join(OUT, `clasif_${foto}.jpg`), type: 'jpeg', quality: 88 });
    return p.ve(() => Array.from(document.querySelectorAll('.cl-filas .cl-f:not(.cl-cabf)')).map((f) => f.innerText.replace(/\s+/g, ' ').trim()));
  };
  return p;
}
const nA = 'Ana ' + sello, nB = 'Bruno ' + sello, nC = 'Carla ' + sello;
const A = await piloto(nA), B = await piloto(nB, { coche: 'rambla' }), D = await piloto(nC, { coche: 'garraf' });

// 1) Ana
await A.abre(`&directo=contrarreloj&circuito=${C}&coche=urbano&auto=1`);
let e = await A.hasta(['aceptado', 'rechazado', 'pendiente']);
ok(e && e.estado === 'aceptado', `1) Ana acaba una vuelta y el servidor la guarda: ${JSON.stringify(e)}`);
let t = await tabla(C), a = t.find((x) => x.nombre === nA);
ok(!!a && a.fantasma !== false, `   en la base de datos: ${a ? `${a.puesto}.º ${a.nombre}, ${a.coche}, ${a.ms} ms` : 'no está'}`);

// 2) Bruno ve la de Ana, y Ana la de Bruno
await B.abre();
let f = await B.clasif('1_bruno_antes');
ok(f.some((x) => x.includes(nA)), `2) Bruno, sin haber corrido, ve el tiempo de Ana en Clasificaciones: ${f.length} filas`);
await B.abre(`&directo=contrarreloj&circuito=${C}&coche=rambla&auto=1`);
e = await B.hasta(['aceptado', 'rechazado', 'pendiente']);
ok(e && e.estado === 'aceptado', `   Bruno corre y entra: ${JSON.stringify(e)}`);
const fant = await B.ve(() => window.__g.session.ghosts.filter((g) => g.info.mundial).map((g) => g.info.nombre));
ok(fant.length === 1, `   y en la pista ve el fantasma del récord mundial: ${fant.join()}`);
await A.abre();
f = await A.clasif('2_ana');
ok(f.some((x) => x.includes(nB)) && f.some((x) => x.includes(nA) && /tú/i.test(x)), `   Ana vuelve a entrar y ve a los dos, con su fila marcada: ${f.slice(0, 4).join(' | ')}`);

// 3) Carla, sin conexión
await D.abre(`&directo=contrarreloj&circuito=${C}&coche=garraf&auto=1`);
await espera(8);
await D.page.setOfflineMode(true);
e = await D.hasta(['aceptado', 'rechazado', 'pendiente']);
const pend = await D.ve(() => window.__g.envios.pendientes);
ok(e && e.estado === 'pendiente' && pend === 1, `3) Carla acaba la vuelta sin conexión: ${JSON.stringify(e)}, ${pend} pendiente`);
ok(!(await tabla(C)).some((x) => x.nombre === nC), '   todavía no está en la tabla');
await D.abre();                                // se cierra la página y se abre otra, ya con red
await espera(9);
t = (await tabla(C)).find((x) => x.nombre === nC);
ok(!!t && (await D.ve(() => window.__g.envios.pendientes)) === 0, `   al volver a abrir el juego sale sola: ${t ? `${t.puesto}.º ${t.nombre}, ${t.ms} ms` : 'no está'}`);
f = await B.abre().then(() => B.clasif('3_bruno_despues'));
ok(f.some((x) => x.includes(nC)), '   y Bruno ya la ve');

// 4) el reto de hoy
const reto = await (await fetch(API + '/api/diario')).json();
await A.ve((d) => { const g = window.__g; g.play({ modo: 'contrarreloj', circuito: d.circuito, coche: d.coche, vueltas: 3, rivales: 0, reto: { id: d.id, fecha: d.fecha } }); }, reto);
await espera(5);
await A.ve(() => { const g = window.__g; const iv = setInterval(() => { const s = g.session; if (!s || s.state !== 'carrera') return; clearInterval(iv); const r = g.input.read.bind(g.input); g.input.read = (...x) => { const c = r(...x), q = s.auto.control(s.veh, 1 / 60, s.entries); return { ...c, ...q, steer: undefined }; }; }, 200); });
let visto = null;
for (let i = 0; i < 600; i++) { await espera(0.5); visto = (await tabla(reto.id)).find((x) => x.nombre === nA); if (visto) break; }
ok(!!visto, `4) Ana corre el reto de hoy (${reto.circuito}, ${reto.coche}) y entra en su tabla: ${visto ? visto.ms + ' ms' : 'no está; estado ' + JSON.stringify(await A.ve(() => ({ s: window.__g.session.state, o: window.__g.session.onlineState, v: window.__g.session.me.laps })))}`);
// (la racha del reto del día, game/perfil.js: la primera vuelta válida del reto de hoy la empieza y queda guardada)
const racha = await A.ve(() => { const d = JSON.parse(localStorage.getItem('gavacircuit.perfil') || '{}'); return { reto: d.reto || null, retos: d.stats ? d.stats.retos : null }; });
ok(!!racha.reto && racha.reto.ultima === reto.fecha && racha.reto.racha === 1 && racha.retos === 1, `   y empieza su racha del reto: ${JSON.stringify(racha)}`);
f = await B.abre().then(() => B.clasif('4_reto', 0));
ok(f.some((x) => x.includes(nA)), `   Bruno la ve en «Reto de hoy»: ${f.slice(0, 3).join(' | ')}`);

// 5) quien traía un récord del modo fácil de antes (se guardaba aparte, sin ir a la clasificación): lo conserva, no se
// manda, y la vuelta que hace ahora entra aunque no lo mejore
const E = await piloto('Eva ' + sello);
await E.abre();
await E.ve((c) => localStorage.setItem('gavacircuit.records.facil', JSON.stringify({ [c + '|urbano']: { ms: 9000, sectores: [3000, 3000, 3000], fecha: 1 } })), C);
await E.abre(`&directo=contrarreloj&circuito=${C}&coche=urbano&auto=1`);
e = await E.hasta(['aceptado', 'rechazado', 'pendiente'], 300);
t = (await tabla(C)).find((x) => x.nombre === 'Eva ' + sello);
const mia = await E.ve((c) => window.__g.records.best(c), C);
ok(e && e.estado === 'aceptado' && !!t && t.ms > 9000 && mia && mia.ms === 9000, `5) con un récord del modo fácil de antes (9000 ms, se queda en el dispositivo), entra la vuelta de ahora: ${t ? t.ms + ' ms' : JSON.stringify(e)}`);

// 6) Fede corre una carrera de dos vueltas
const nF = 'Fede ' + sello, F = await piloto(nF);
await F.abre(`&directo=carrera&circuito=${C}&coche=marina&vueltas=2&rivales=2&auto=1`);
e = await F.hasta(['aceptado', 'rechazado', 'pendiente'], 300);
t = (await tabla(C)).find((x) => x.nombre === nF);
ok(e && e.estado === 'aceptado' && !!t, `6) Fede corre una CARRERA y su mejor vuelta entra en la tabla: ${t ? `${t.puesto}.º, ${t.ms} ms` : JSON.stringify(e)}`);
for (let i = 0; i < 40; i++) { await espera(0.5); if (await F.ve(() => window.__g.ui.pantalla === 'resultado')) break; }
await espera(2.5);
const mini = await F.ve(() => { const x = document.querySelector('.re-mini'); return x && x.innerText.replace(/\s+/g, ' ').trim(); });
ok(!!mini && /de \d+/.test(mini), `   y en los resultados de la carrera ve su puesto mundial: ${mini}`);
await F.page.screenshot({ path: path.join(OUT, 'clasif_6_carrera.jpg'), type: 'jpeg', quality: 88 });
await B.abre();
await B.ve(() => { const g = window.__g; if (g.state === 'portada') g.ui._empezar ? g.ui._empezar() : g.ui.emit('empezar'); });
await espera(1);
await B.ve((c) => window.__g.ui.ir('recorrido', { modo: 'carrera', circuito: c, lista: window.__g.circuitos }), C);
await espera(3);
f = await B.ve(() => Array.from(document.querySelectorAll('.sel-tiempos .mt-f')).map((x) => x.innerText.replace(/\s+/g, ' ').trim()));
const top = (await tabla(C)).slice(0, 4).map((x) => x.nombre);
ok(f.length >= 4 && top.every((n) => f.some((x) => x.includes(n))), `   Bruno, al elegir circuito, ve los mejores tiempos de todos: ${f.join(' | ')}`);
await B.page.screenshot({ path: path.join(OUT, 'clasif_6_circuito.jpg'), type: 'jpeg', quality: 88 });
await B.ve(() => document.querySelector('.mt-ver').click());
await espera(2.5);
f = await B.ve((c) => ({ sub: window.__g.ui.subpantalla, filas: Array.from(document.querySelectorAll('.cl-filas .cl-f:not(.cl-cabf)')).map((x) => x.innerText.replace(/\s+/g, ' ').trim()) }), C);
ok(f.sub === 'clasificaciones' && f.filas.some((x) => x.includes(nF)), `   y «Ver clasificación» le abre la tabla entera, con Fede: ${f.filas.length} filas`);

// 7) Gema pide volver a la pista a media vuelta, dos veces
const nG = 'Gema ' + sello, G = await piloto(nG);
await G.abre(`&directo=contrarreloj&circuito=${C}&coche=rambla&auto=1`);
let erres = 0;
for (let i = 0; i < 400 && erres < 2; i++) { await espera(0.25); erres += await G.ve((n) => { const s = window.__g.session; if (!s || !s.rec || s.rec.samples.length < 120 * (n + 1)) return 0; s.resetPlayer(); return 1; }, erres); }
e = await G.hasta(['aceptado', 'rechazado', 'pendiente'], 200);
t = (await tabla(C)).find((x) => x.nombre === nG);
ok(erres === 2 && e && e.estado === 'aceptado' && !!t, `7) Gema vuelve a la pista ${erres} veces con la R y su vuelta entra igual: ${t ? `${t.puesto}.º, ${t.ms} ms` : JSON.stringify(e)}`);

await browser.close();
console.log(`errores: ${errs.length}`); for (const x of errs.slice(0, 10)) console.log('  ' + x);
console.log(mal ? `${mal} fallos` : 'todo bien');
process.exit(mal || errs.length ? 1 : 0);
