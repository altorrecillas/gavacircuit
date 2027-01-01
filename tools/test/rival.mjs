// El fantasma del rival (game/session.js, _buscaRival), de punta a punta contra el servidor LOCAL de clasificaciones
// (npm --prefix server run dev, puerto 8788; nunca toca el publicado), cada piloto en su navegador:
//   1) con la tabla del circuito como esté, Rita (sin tiempo) corre: su rival es el último de la tabla, o nadie si está
//      vacía; al acabar la vuelta entra en la tabla y su rival pasa a ser quien tiene justo delante;
//   2) Saúl corre más despacio (coche lento y gas cortado): su rival es quien tiene delante en la tabla, se ve en la
//      pista como fantasma rojo (o es el dorado, si el de delante es el récord mundial) y sale en los resultados;
//   3) con «Fantasma de tu rival» apagado no hay rival;   4) en carrera no hay fantasmas.
//   node tools/test/rival.mjs        (necesita el juego en el 8140 y el servidor en el 8788)   CIRCUITO=angelaroca
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const BASE = 'http://127.0.0.1:8140/', API = 'http://127.0.0.1:8788', W = 1280, H = 720, C = process.env.CIRCUITO || 'angelaroca';
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
const sello = Date.now().toString(36).slice(-4).toUpperCase();
let mal = 0; const errs = [];
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); return b; };
const tabla = async () => (await (await fetch(`${API}/api/clasificacion?circuito=${C}&limite=100`)).json()).tiempos || [];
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
  // lo que hay del rival en la sesión
  p.rival = () => p.ve(() => { const s = window.__g.session; if (!s) return null; const r = s.rival;
    return { estado: s.state, rival: r && { id: r.id, nombre: r.nombre, puesto: r.puesto, ms: r.ms, fantasma: r.fantasma, batido: r.batido }, batidos: s.batidos.slice(),
      rojos: s.ghosts.filter((g) => g.info.rival && !g.info.mundial).length, dorados: s.ghosts.filter((g) => g.info.mundial).length, doradoRival: s.ghosts.some((g) => g.info.mundial && g.info.rival),
      online: s.onlineState || null }; });
  p.hasta = async (f, s = 150) => { let e = null; for (let i = 0; i < s * 2; i++) { await espera(0.5); e = await p.rival(); if (e && f(e)) break; } return e; };
  return p;
}
const puestoDe = (t, nombre) => t.find((x) => x.nombre === nombre);

// 1) Rita, sin tiempo: el último de la tabla (o nadie); después, quien queda justo delante
const antes = await tabla(), ultimo = antes[antes.length - 1] || null;
console.log(`circuito ${C}: ${antes.length} tiempos en el servidor local${ultimo ? `, el último ${ultimo.nombre} (${ultimo.ms} ms)` : ''}`);
const nR = 'Rita ' + sello, R = await piloto(nR);
await R.abre(`&directo=contrarreloj&circuito=${C}&coche=marina&auto=1`);
let e = await R.hasta((x) => x.estado === 'carrera' && (x.rival || !ultimo), 60);
await espera(3);
e = await R.rival();
if (ultimo) {
  ok(e.rival && e.rival.id === ultimo.id, `1) Rita, sin tiempo, tiene de rival al último de la tabla: ${e.rival ? `${e.rival.nombre} (${e.rival.puesto}.º)` : 'nadie'}`);
  const esMundial = antes.length === 1;
  ok(e.rival && e.rival.fantasma && (esMundial ? e.doradoRival && e.rojos === 0 : e.rojos === 1), `   y lo ve en la pista: ${e.rojos} rojo(s), ${e.dorados} dorado(s)${e.doradoRival ? ' (el dorado es el rival)' : ''}`);
} else ok(!e.rival && e.rojos === 0, '1) con la tabla vacía Rita no tiene rival');
await R.page.screenshot({ path: path.join(OUT, 'rival_1_pista.jpg'), type: 'jpeg', quality: 88 });
e = await R.hasta((x) => x.online && ['aceptado', 'rechazado', 'pendiente'].includes(x.online.estado));
ok(e.online && e.online.estado === 'aceptado', `   su vuelta entra en la tabla: ${JSON.stringify(e.online)}`);
await espera(5);
e = await R.rival();
let t = await tabla(), yo = puestoDe(t, nR), delante = yo && yo.puesto > 1 ? t.find((x) => x.puesto === yo.puesto - 1) : null;
if (ultimo && yo && yo.ms < ultimo.ms) ok(e.batidos.includes(ultimo.nombre), `   ha superado a ${ultimo.nombre}: ${e.batidos.join(', ') || 'a nadie'}`);
ok(delante ? e.rival && e.rival.id === delante.id : !e.rival, `   ahora es ${yo ? yo.puesto + '.ª' : '?'} y su rival es quien tiene delante: ${e.rival ? `${e.rival.nombre} (${e.rival.puesto}.º)` : 'nadie'}${delante ? '' : ' (va la primera)'}`);

// 2) Saúl, más lento que Rita: su rival es quien tenga delante
// (Rita deja de correr: si no, mejora su vuelta mientras se mira la de Saúl y la tabla cambia a mitad de la comprobación)
await R.page.close();
const nS = 'Saúl ' + sello, S = await piloto(nS);
await S.abre(`&directo=contrarreloj&circuito=${C}&coche=urbano&auto=1`);
await S.hasta((x) => x.estado === 'carrera', 60);
// gas cortado al 70 % para que quede por detrás de quien corre a fondo
await S.ve(() => { const s = window.__g.session, v = s.veh, st = v.step.bind(v); v.step = (c, dt, ...r) => { if (c && c.throttle > 0.7) c.throttle = 0.7; return st(c, dt, ...r); }; });
e = await S.hasta((x) => x.online && ['aceptado', 'rechazado', 'pendiente'].includes(x.online.estado), 240);
ok(e.online && e.online.estado === 'aceptado', `2) Saúl corre y entra: ${JSON.stringify(e.online)}`);
await espera(5);
e = await S.rival();
t = await tabla(); yo = puestoDe(t, nS); delante = yo && yo.puesto > 1 ? t.find((x) => x.puesto === yo.puesto - 1) : null;
ok(delante ? e.rival && e.rival.id === delante.id && e.rival.fantasma : !e.rival, `   es ${yo ? yo.puesto + '.º' : '?'} de ${t.length} y su rival es ${e.rival ? `${e.rival.nombre} (${e.rival.puesto}.º)` : 'nadie'}; delante en la tabla: ${delante ? delante.nombre : 'nadie'}`);
if (delante) ok(delante.puesto === 1 ? e.doradoRival && e.rojos === 0 : e.rojos === 1, `   en la pista: ${e.rojos} rojo(s), ${e.dorados} dorado(s)${e.doradoRival ? ' (el dorado es el rival)' : ''}`);
// el resumen del menú trae a ese mismo rival («a 0,35 s de …» bajo «Tu puesto» en el selector de circuitos)
const rs = await S.ve(async (c) => { const r = await window.__g.api.resumen(); const f = r && r.circuitos ? r.circuitos.find((x) => x.circuito === c) : null; return f ? f.tuyo : null; }, C);
ok(rs && (delante ? rs.delante && rs.delante.nombre === delante.nombre && rs.delante.ms === delante.ms : rs.delante === null),
  `   en el resumen del menú: puesto ${rs ? rs.puesto : '?'}, delante ${rs && rs.delante ? `${rs.delante.nombre} a ${((rs.ms - rs.delante.ms) / 1000).toFixed(3)} s` : 'nadie'}`);
// los resultados: se acaba la contrarreloj y sale el rival con lo que falta
await S.ve(() => { const s = window.__g.session; s.me.finished = true; s.state = 'fin'; s.finT = 0; });
await espera(6);
const res = await S.ve(() => { const x = document.querySelectorAll('.re-riv'); return Array.from(x).map((n) => n.innerText.replace(/\s+/g, ' ').trim()); });
ok(delante ? res.some((x) => x.includes(delante.nombre)) : true, `   en los resultados: ${res.join(' | ') || '(nada)'}`);
await S.page.screenshot({ path: path.join(OUT, 'rival_2_resultado.jpg'), type: 'jpeg', quality: 88 });

// 2b) Uma, más lenta todavía: delante tiene a Saúl, que no es el récord: fantasma rojo, y el dorado aparte
const nU = 'Uma ' + sello, U = await piloto(nU);
await U.abre(`&directo=contrarreloj&circuito=${C}&coche=urbano&auto=1`);
await U.hasta((x) => x.estado === 'carrera', 60);
await U.ve(() => { const s = window.__g.session, v = s.veh, st = v.step.bind(v); v.step = (c, dt, ...r) => { if (c && c.throttle > 0.5) c.throttle = 0.5; return st(c, dt, ...r); }; });
e = await U.hasta((x) => x.online && ['aceptado', 'rechazado', 'pendiente'].includes(x.online.estado), 300);
ok(e.online && e.online.estado === 'aceptado', `2b) Uma corre y entra: ${JSON.stringify(e.online)}`);
await espera(5);
e = await U.rival();
t = await tabla(); yo = puestoDe(t, nU); delante = yo && yo.puesto > 1 ? t.find((x) => x.puesto === yo.puesto - 1) : null;
ok(delante && e.rival && e.rival.id === delante.id, `   es ${yo ? yo.puesto + '.ª' : '?'} de ${t.length} y su rival es ${e.rival ? `${e.rival.nombre} (${e.rival.puesto}.º)` : 'nadie'}; delante en la tabla: ${delante ? delante.nombre : 'nadie'}`);
if (delante && delante.puesto > 1) ok(e.rojos === 1 && e.dorados === 1 && !e.doradoRival, `   en la pista: ${e.rojos} rojo(s) y ${e.dorados} dorado(s), cada uno el suyo`);
await espera(4);
await U.page.screenshot({ path: path.join(OUT, 'rival_2b_pista.jpg'), type: 'jpeg', quality: 88 });

// 3) apagado en Ajustes
const T = await piloto('Teo ' + sello, { fantasmaRival: false });
await T.abre(`&directo=contrarreloj&circuito=${C}&coche=rambla&auto=1`);
await T.hasta((x) => x.estado === 'carrera', 60);
await espera(6);
e = await T.rival();
ok(!e.rival && e.rojos === 0 && !e.doradoRival, `3) con «Fantasma de tu rival» apagado no hay rival (dorados: ${e.dorados})`);

// 4) en carrera no hay fantasmas
await T.abre(`&directo=carrera&circuito=${C}&coche=rambla&vueltas=1&rivales=2&auto=1`);
await T.hasta((x) => x.estado === 'carrera', 60);
await espera(5);
e = await T.rival();
ok(!e.rival && e.rojos === 0 && e.dorados === 0, '4) en carrera no hay rival ni fantasmas');

await browser.close();
if (errs.length) { mal += errs.length; console.log('ERRORES\n' + errs.join('\n')); }
console.log(mal ? `\n${mal} fallo(s)` : '\ntodo bien');
process.exit(mal ? 1 : 0);
