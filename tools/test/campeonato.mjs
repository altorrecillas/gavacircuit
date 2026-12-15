// Modo campeonato (src/game/campeonato.js, src/ui/campeonato.js): primero la lógica sin navegador (puntos,
// clasificación con flechas, parrilla, premios, copas que se abren, repetir, abandonar, guardar y seguir, un modo
// nuevo) y después la Copa Can Tintorer de verdad en un Chromium sin ventana, por los menús y con el piloto
// automático: empezar la copa, correr la primera prueba, recargar la página y seguir, repetir una prueba, salir a
// medias de otra, terminar la copa y ver el podio.
//   flock /tmp/claude-1000/gc-pruebas.lock nice -n 15 node tools/test/campeonato.mjs [logica]      (servidor en el 8140)
//   Q=low|medium|high · BASE=url
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
const AQUI = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(AQUI, '../..');
let mal = 0;
const ok = (cond, que) => { if (cond) console.log('  bien  ' + que); else { mal++; console.log('  MAL   ' + que); } };

// ---------------------------------------------------------------- 1) la lógica, en node
globalThis.localStorage = { m: {}, getItem(k) { return k in this.m ? this.m[k] : null; }, setItem(k, v) { this.m[k] = String(v); }, removeItem(k) { delete this.m[k]; } };
const { perfil } = await import(pathToFileURL(path.join(ROOT, 'src/game/perfil.js')).href);
const C = await import(pathToFileURL(path.join(ROOT, 'src/game/campeonato.js')).href);
const { campeonato, Campeonato, COPAS, PUNTOS, MODOS, registrarModo, copaDe } = C;
const circuitos = JSON.parse(fs.readFileSync(path.join(ROOT, 'src/game/data/circuitos.json'), 'utf8')).circuitos;
console.log('lógica');
ok(COPAS.length >= 4 && COPAS[COPAS.length - 1].final, `${COPAS.length} copas, la última es la final (${COPAS.map((c) => c.nombre).join(', ')})`);
ok(COPAS.every((c) => c.pruebas.length >= 3 && c.pruebas.length <= 5 && c.pruebas.every((p) => circuitos.find((x) => x.id === p.circuito) && MODOS[p.modo || 'carrera'])), 'de 3 a 5 pruebas cada una, con circuitos que existen');
ok(COPAS.every((c) => c.rivales.length >= 3 && c.rivales.length <= 7 && c.rivales.every((r) => r.nombre && r.coche && r.color != null && r.ritmo > 0 && r.ritmo <= 1)), 'parrillas fijas de 3 a 7 rivales con nombre, coche, color y ritmo');
ok(COPAS.some((c) => c.pruebas.some((p) => p.hora === 'noche')) && COPAS.some((c) => c.pruebas.some((p) => p.clima === 'lluvia')), 'hay pruebas de noche y con lluvia');
const ritmo = COPAS.map((c) => c.rivales.reduce((t, r) => t + r.ritmo, 0) / c.rivales.length);
ok(ritmo.every((r, i) => i === 0 || r > ritmo[i - 1]), 'cada copa, más difícil que la anterior (ritmo medio ' + ritmo.map((r) => r.toFixed(3)).join(' → ') + ')');
ok(campeonato.abierta(COPAS[0].id) && COPAS.slice(1).every((c) => !campeonato.abierta(c.id)), 'al principio solo está abierta la primera copa');
// una prueba de mentira: la sesión es { o } y los resultados, { tabla, puesto, de }
const corre = (cp, puesto, rapida = 0) => {
  const o = cp.opciones(cp === campeonato ? o0.copa : o0.copa);
  const tabla = o.parrilla.map((p, i) => ({ nombre: p.nombre, coche: p.coche, total: 100000 + i * 1000, mejor: 40000 + i * 100, yo: false }));
  tabla.splice(puesto - 1, 0, { nombre: 'Yo', coche: o.coche, total: 1, mejor: rapida ? 39000 : 45000, yo: true });
  tabla.forEach((f, i) => { f.total = 100000 + i * 1000; });
  const r = { tabla, puesto, de: tabla.length };
  const ses = { o };
  for (const f of perfil.cierres) f(ses, r, { xp: () => {} });
  return { r, o };
};
const o0 = { copa: COPAS[0].id };
const c0 = COPAS[0];
campeonato.empezar(c0.id, { coche: 'marina', color: 0x123456, dif: 1 });
ok(campeonato.enCurso(c0.id).coche === c0.coches[0], 'la copa obliga a su categoría de coche (' + c0.coches.join(', ') + ')');
const op = campeonato.opciones(c0.id);
ok(op.modo === 'carrera' && op.circuito === c0.pruebas[0].circuito && op.vueltas === c0.pruebas[0].vueltas && op.hora === c0.pruebas[0].hora && op.campeonato.copa === c0.id && op.campeonato.prueba === 0,
  'las opciones de la prueba: modo, circuito, vueltas, hora y la copa');
ok(op.parrilla.length === c0.rivales.length && op.rivales === op.parrilla.length && op.parrilla.every((p, i) => i === 0 || p.ritmo <= op.parrilla[i - 1].ritmo), 'la primera parrilla sale del más rápido al más lento');
const a = corre(campeonato, 2, 1);
ok(a.r.campeonato && a.r.campeonato.puntos === PUNTOS[1] + C.PUNTOS_VUELTA && a.r.campeonato.vuelta, `2.º con la vuelta rápida: ${a.r.campeonato.puntos} puntos`);
const t1 = campeonato.clasificacion(c0.id);
ok(t1.filas[0].puntos === PUNTOS[0] && t1.filas.find((f) => f.yo).pos === 2 && t1.filas.every((f) => f.cambio === 0), 'clasificación tras la primera prueba, sin flechas todavía');
const par2 = campeonato.parrilla(c0.id);
ok(par2[0].id === t1.filas.find((f) => !f.yo).id && par2.every((p, i) => i === 0 || p.ritmo >= op.parrilla[op.parrilla.length - 1].ritmo), 'la segunda parrilla sale por la clasificación');
ok(par2[0].ritmo > op.parrilla.find((p) => p.id === par2[0].id).ritmo, 'y los rivales aprietan algo más');
// repetir la prueba: se borra su resultado
const b = corre(campeonato, 1);
ok(!campeonato.deshacer(c0.id, 0) && campeonato.enCurso(c0.id).resultados.length === 2, 'no se puede deshacer una prueba que no sea la última');
ok(campeonato.enCurso(c0.id).prueba === 2 && campeonato.deshacer(c0.id, 1) && campeonato.enCurso(c0.id).prueba === 1 && campeonato.enCurso(c0.id).resultados.length === 1, 'repetir una prueba borra solo ese resultado');
const b2 = corre(campeonato, 1);
const t2 = campeonato.clasificacion(c0.id);
const yo2 = t2.filas.find((f) => f.yo);
ok(yo2.pos === 1 && yo2.cambio === 1 && t2.filas.reduce((s, f) => s + f.cambio, 0) === 0, 'tras ganar la segunda: 1.º, sube un puesto (las flechas suman cero)');
// guardar y seguir otro día
const otro = new Campeonato();
ok(otro.enCurso(c0.id).prueba === 2 && otro.clasificacion(c0.id).filas.find((f) => f.yo).puntos === yo2.puntos, 'la copa queda guardada y sigue igual en otra sesión');
// la sesión que no toca (una prueba vieja) no se apunta
ok(campeonato.anotar({ o: { ...a.o } }, a.r) === null, 'unos resultados de una prueba que no toca no se apuntan');
const c = corre(campeonato, 1);
ok(c.r.campeonato.fin && c.r.campeonato.final.pos === 1 && c.r.campeonato.premios.some((p) => p.tipo === 'titulo') && c.r.campeonato.premios.some((p) => p.tipo === 'pintura') && c.r.campeonato.premios.some((p) => p.tipo === 'copa'),
  'copa ganada: título, pintura y la copa siguiente (' + c.r.campeonato.premios.map((p) => p.nombre).join(', ') + ')');
ok(campeonato.abierta(COPAS[1].id) && !campeonato.abierta(COPAS[2].id), 'se abre la segunda copa y solo esa');
ok(perfil.d.stats.copas === 1 && perfil.d.stats.copasGanadas === 1 && perfil.pinturasExtra().length === 1 && perfil.titulos().some((t) => t.nombre === c0.premio.titulo.nombre), 'el perfil apunta la copa, el título y la pintura');
ok(campeonato.estado(c0.id) === 'terminada' && campeonato.opciones(c0.id) === null, 'terminada: no hay más pruebas');
const x2 = campeonato.empezar(c0.id, { coche: 'urbano', color: 0, dif: 2 });
ok(x2.prueba === 0 && campeonato.historial(c0.id).mejor === 1 && campeonato.parrilla(c0.id).every((p) => p.ritmo <= 1), 'se puede correr otra vez en difícil (sin pasar del ritmo del mejor) y el historial se queda');
campeonato.abandonar(c0.id);
ok(campeonato.estado(c0.id) === 'nueva' && campeonato.historial(c0.id).ganadas === 1, 'abandonar borra la copa en curso, no el historial');
// el jugador con el mismo coche y color que un rival: el rival corre con otro color de su coche
{
  const r0 = c0.rivales[0];
  campeonato.empezar(c0.id, { coche: r0.coche, color: r0.color, dif: 1 });
  const pa = campeonato.parrilla(c0.id), cl = campeonato.clasificacion(c0.id).filas.find((f) => f.id === r0.id);
  ok(pa.every((r) => r.coche !== r0.coche || r.color !== r0.color) && cl.color === pa.find((r) => r.id === r0.id).color, 'ningún rival lleva tu mismo coche y color (' + r0.nombre + ' se pinta de otro)');
  campeonato.abandonar(c0.id);
}
// un modo nuevo dentro de una copa: se registra y se pone en una prueba
registrarModo('eliminacion', { nombre: 'Eliminación', texto: (p) => p.vueltas + ' vueltas, cae el último', opciones: (p) => ({ modo: 'eliminacion', vueltas: p.vueltas }),
  clasificar: (r) => r.tabla.slice().reverse() });
const prueba = { circuito: 'centre', modo: 'eliminacion', vueltas: 5, hora: 'noche', clima: 'lluvia' };
COPAS[0].pruebas.push(prueba);
campeonato.empezar(c0.id, { coche: 'urbano', color: 0, dif: 1 });
const e = campeonato.enCurso(c0.id); e.prueba = COPAS[0].pruebas.length - 1; e.resultados = COPAS[0].pruebas.slice(0, -1).map(() => ({ filas: [] }));
const oe = campeonato.opciones(c0.id);
ok(oe.modo === 'eliminacion' && oe.vueltas === 5 && oe.hora === 'noche' && oe.clima === 'lluvia', 'un modo nuevo entra en una copa con registrarModo y una línea en COPAS');
COPAS[0].pruebas.pop(); campeonato.abandonar(c0.id);
if (process.argv.includes('logica')) { console.log(mal ? `\n${mal} fallos` : '\ntodo bien'); process.exit(mal ? 1 : 0); }

// ---------------------------------------------------------------- 2) la copa de verdad, por los menús
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/', Q = process.env.Q || 'low';
const OUT = path.join(AQUI, 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(m.text())) errores.push(m.text().slice(0, 300)); });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
const hasta = async (f, seg, que) => { const t0 = Date.now(); for (;;) { const v = await page.evaluate(f).catch(() => null); if (v) return v; if (Date.now() - t0 > seg * 1000) { console.log('  (se acaba el tiempo esperando: ' + que + ')'); return null; } await espera(0.5); } };
const pulsa = (sel, txt) => page.evaluate((s, t) => { const el = [...document.querySelectorAll(s)].find((x) => x.isConnected && !x.closest('.sale') && (!t || x.textContent.includes(t))); if (el) el.click(); return !!el; }, sel, txt);
const foto = async (n) => { await page.screenshot({ path: path.join(OUT, 'campeonato_' + n + '.jpg'), type: 'jpeg', quality: 80 }); };
const estado = () => page.evaluate(async () => { const { campeonato } = await import('/src/game/campeonato.js'); const e = campeonato.enCurso('cantintorer'); return e ? { prueba: e.prueba, n: e.resultados.length, fin: e.fin } : null; });
const arranca = async () => {
  await page.goto(BASE + '?auto=1&q=' + Q, { waitUntil: 'domcontentloaded' });
  await hasta(() => window.__g && window.__g.state === 'portada', 900, 'la portada');
  await page.keyboard.press('Enter');
  await hasta(() => window.__g.ui.pantalla === 'menu', 30, 'el menú');
  // pruebas cortas: una vuelta por prueba
  await page.evaluate(async () => { const { campeonato } = await import('/src/game/campeonato.js'); campeonato.maxVueltas = 1; });
  await espera(0.8);
};
const carrera = async (que) => {
  await hasta(() => window.__g.state === 'juego' && window.__g.session && window.__g.session.state === 'carrera', 900, 'la salida de ' + que);
  const s = await page.evaluate(() => { const s = window.__g.session; return { circ: s.track.id, hora: s.o.hora, clima: s.o.clima || null, vueltas: s.race.laps, rivales: s.entries.filter((e) => e !== s.me).map((e) => ({ n: e.name, k: e.coche, c: e.color })) }; });
  return s;
};
const resultados = async (que) => { await hasta(() => window.__g.state === 'resultado', 900, 'los resultados de ' + que); await espera(2.2); };
const tCopa = Date.now();
await arranca();
console.log(`\nla Copa Can Tintorer por los menús · juego listo a los ${((Date.now() - tCopa) / 1000).toFixed(0)} s`);
ok(await pulsa('.menu-op', 'Campeonato'), 'el menú principal tiene «Campeonato»');
await espera(0.8);
const lista = await page.evaluate(() => ({ sub: window.__g.ui.subpantalla, copas: [...document.querySelectorAll('.cp-copa')].map((x) => x.className.includes('cerrada')) }));
ok(lista.sub === 'campeonato' && lista.copas.length === COPAS.length && !lista.copas[0] && lista.copas.slice(1).every(Boolean), 'la lista de copas: la primera abierta y el resto cerradas');
await pulsa('.cp-acc .bt-pral'); await espera(0.8);
ok(await page.evaluate(() => window.__g.ui.subpantalla === 'copa-salida'), '«Empezar la copa»: dificultad, coche y color');
await pulsa('.cs-info .bt-pral'); await espera(0.9);
const pc = await page.evaluate(() => ({ sub: window.__g.ui.subpantalla, filas: document.querySelectorAll('.cp-tfs .cp-tf').length }));
ok(pc.sub === 'copa' && pc.filas === COPAS[0].rivales.length + 1, 'la copa empieza: parrilla de ' + pc.filas + ' pilotos y la primera prueba');
await foto('1_copa');
await pulsa('.cp-sig .bt-pral');
const s1 = await carrera('la prueba 1');
const cr = COPAS[0].rivales;
ok(s1 && s1.circ === COPAS[0].pruebas[0].circuito && s1.vueltas === 1 && s1.hora === COPAS[0].pruebas[0].hora, `prueba 1 en ${s1 && s1.circ} (${s1 && s1.hora}), a una vuelta`);
ok(s1 && s1.rivales.length === cr.length && s1.rivales.every((r) => { const x = cr.find((y) => y.nombre === r.n); return x && x.coche === r.k && x.color === r.c; }), 'los rivales de la copa, con su nombre, su coche y su color');
await resultados('la prueba 1');
const r1 = await page.evaluate(() => ({ copa: (document.querySelector('.re-copa') || {}).textContent, pts: document.querySelectorAll('.re-pts').length, filas: document.querySelectorAll('.re-tabla .re-f').length,
  botones: [...document.querySelectorAll('.re-acc .bt')].map((b) => b.textContent.trim()) }));
const e1 = await estado();
ok(e1 && e1.n === 1 && e1.prueba === 1, 'la prueba queda apuntada en la copa');
ok(r1.copa && /\+\d+/.test(r1.copa) && r1.pts === r1.filas, 'resultados: los puntos de la prueba y de cada piloto (' + (r1.copa || '').replace(/\s+/g, ' ').trim() + ')');
ok(r1.botones[0] === 'Siguiente prueba' && r1.botones.includes('Repetir prueba') && r1.botones.includes('Menú principal') && !r1.botones.includes('Otro circuito'), 'botones de la copa: ' + r1.botones.join(' · '));
await foto('2_resultado');
// guardar y seguir otro día: se recarga la página entera
console.log('\nse recarga la página');
await arranca();
await pulsa('.menu-op', 'Campeonato'); await espera(0.8);
const sig = await page.evaluate(() => ({ tarjeta: (document.querySelector('.cp-copa.sel') || {}).textContent, boton: (document.querySelector('.cp-acc .bt-pral') || {}).textContent }));
ok(/Prueba 2 de 3/.test(sig.tarjeta || '') && /prueba 2/.test(sig.boton || ''), 'la copa sigue donde se dejó (' + (sig.boton || '').trim() + ')');
await pulsa('.cp-acc .bt-pral'); await espera(0.9);
const tab = await page.evaluate(() => [...document.querySelectorAll('.cp-tfs .cp-tf')].map((f) => +f.querySelector('.cp-tt b').textContent));
ok(tab.length === cr.length + 1 && tab.every((p, i) => i === 0 || p <= tab[i - 1]) && tab.reduce((a, b) => a + b, 0) >= PUNTOS.slice(0, tab.length).reduce((a, b) => a + b, 0), 'la clasificación con los puntos de la primera prueba: ' + tab.join(' · '));
await pulsa('.cp-sig .bt-pral');
await carrera('la prueba 2');
await resultados('la prueba 2');
const e2 = await estado();
ok(e2 && e2.n === 2 && e2.prueba === 2, 'segunda prueba apuntada');
// repetir la prueba: se borra su resultado y se corre otra vez; salir a medias no apunta nada
await pulsa('.re-acc .bt', 'Repetir prueba'); await espera(0.5);
await pulsa('.capa .bt-pral'); await espera(0.8);
const e2b = await estado();
ok(e2b && e2b.n === 1 && e2b.prueba === 1, '«Repetir prueba» borra el resultado de la prueba 2');
await carrera('la prueba 2 otra vez');
await espera(4);
await page.evaluate(() => { window.__g.pause(true); });
await espera(0.6);
await pulsa('.menu-op', 'Salir'); await espera(0.4);
await pulsa('.capa .bt-pral'); await espera(1.2);
const e2c = await estado();
const enMenu = await page.evaluate(() => window.__g.ui.pantalla === 'menu' && window.__g.state === 'menu');
ok(enMenu && e2c && e2c.n === 1 && e2c.prueba === 1, 'salir a medias de una prueba: al menú, y la copa espera en esa misma prueba');
await pulsa('.menu-op', 'Campeonato'); await espera(0.8);
await pulsa('.cp-acc .bt-pral'); await espera(0.8);
await pulsa('.cp-sig .bt-pral');
await carrera('la prueba 2 (otra vez)');
await resultados('la prueba 2 (otra vez)');
await pulsa('.re-acc .bt-pral', 'Siguiente prueba'); await espera(1);
const flechas = await page.evaluate(() => ({ sub: window.__g.ui.subpantalla, sube: document.querySelectorAll('.cp-tfs .cp-sube').length, baja: document.querySelectorAll('.cp-tfs .cp-baja').length, igual: document.querySelectorAll('.cp-tfs .cp-igual').length }));
ok(flechas.sub === 'copa' && flechas.sube + flechas.baja + flechas.igual === cr.length + 1, `«Siguiente prueba»: la clasificación con flechas (${flechas.sube} suben, ${flechas.baja} bajan)`);
await foto('3_clasificacion');
await pulsa('.cp-sig .bt-pral');
const s3 = await carrera('la prueba 3');
ok(s3 && s3.circ === COPAS[0].pruebas[2].circuito && s3.hora === COPAS[0].pruebas[2].hora, 'la tercera prueba, ' + (s3 && s3.circ) + ' al ' + (s3 && s3.hora));
await resultados('la prueba 3');
const r3 = await page.evaluate(() => [...document.querySelectorAll('.re-acc .bt')].map((b) => b.textContent.trim()));
ok(r3[0] === 'Ver el podio', 'la última prueba lleva al podio');
await pulsa('.re-acc .bt-pral'); await espera(1.8);
const pd = await page.evaluate(async () => {
  const { campeonato } = await import('/src/game/campeonato.js'); const { perfil } = await import('/src/game/perfil.js');
  const h = campeonato.historial('cantintorer');
  return { sub: window.__g.ui.subpantalla, podio: [...document.querySelectorAll('.pd-e .pd-n')].map((x) => x.textContent), tit: (document.querySelector('.pd-tit') || {}).textContent, h, abierta: campeonato.abierta('centre'), st: perfil.d.stats,
    pinturas: perfil.pinturasExtra().map((p) => p.id) };
});
console.log('  podio: ' + pd.podio.join(' · ') + ' · ' + (pd.tit || '').replace(/\s+/g, ' ').trim());
ok(pd.sub === 'podio' && pd.podio.length === 3, 'el podio con los tres primeros');
ok(pd.h && pd.h.veces === 1 && pd.abierta === (pd.h.mejor <= 3), `copa terminada ${pd.h && pd.h.mejor}.ª: la Copa Centre ${pd.abierta ? 'se abre' : 'sigue cerrada'}`);
ok(pd.st.copas === 1 && pd.st.copasGanadas === (pd.h && pd.h.mejor === 1 ? 1 : 0) && pd.pinturas.includes('teja') === (pd.h && pd.h.mejor === 1), 'el perfil apunta la copa (y la pintura si se gana)');
await foto('4_podio');
await pulsa('.cab-atras'); await espera(0.8);
ok(await page.evaluate(() => window.__g.ui.subpantalla === 'campeonato'), 'atrás desde el podio: la lista de copas');
ok(errores.length === 0, 'sin errores en la página' + (errores.length ? ': ' + errores.slice(0, 3).join(' | ') : ''));
console.log(`(${((Date.now() - tCopa) / 1000).toFixed(0)} s)`);
await browser.close();
console.log(mal ? `\n${mal} fallos` : '\ntodo bien');
process.exit(mal ? 1 : 0);
