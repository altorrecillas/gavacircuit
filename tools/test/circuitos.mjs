// El menú de circuitos: una tarjeta por sitio y, dentro, sus recorridos con lo que es cada tipo. Lo recorre con el teclado
// (y tocando, en un móvil), comprueba a dónde lleva cada camino (carrera, punta a punta, eliminación, sala) y que nada se
// corta ni se sale, y guarda capturas en tools/test/capturas/circuitos_*.
//   node tools/test/circuitos.mjs [ancho=1280] [alto=720] [movil]      (necesita el juego en el 8140)
// 844×340 es un móvil con las barras del navegador puestas: lo más bajo que tiene que caber.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const [W = 1280, H = 720] = process.argv.slice(2, 4).map(Number), MOVIL = process.argv.includes('movil');
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0; const errs = [];
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); return b; };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
if (MOVIL) await page.emulate({ viewport: { width: W, height: H, deviceScaleFactor: 2, isMobile: true, hasTouch: true, isLandscape: true }, userAgent: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
else await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300)));
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/net::ERR_/.test(t)) errs.push(t.slice(0, 300)); });
await page.goto('http://127.0.0.1:8140/?q=low', { waitUntil: 'domcontentloaded' });
const ve = (f, ...a) => page.evaluate(f, ...a);
for (let i = 0; i < 240; i++) { await espera(0.5); if (await ve(() => window.__g && window.__g.state).catch(() => null) === 'portada') break; }
await ve(() => window.__g.ui._empezar()); await espera(1.5);
const foto = async (n) => { await espera(1.6); await page.screenshot({ path: path.join(OUT, `circuitos_${W}_${n}.jpg`), type: 'jpeg', quality: 88 }); };
const como = () => ve(() => {
  const g = window.__g, el = g.ui.actual.el, t = [...el.querySelectorAll('.tira .tarjeta')], s = el.querySelector('.tarjeta.sel');
  // lo que se corta: texto que no cabe en su caja, o cajas que se pisan o se salen de la pantalla
  const corta = [...el.querySelectorAll('.rec-t p, .rec-t b, .tarjeta-pie b, .zn-r span, .zn-r b, h2, .bt-t')].filter((x) => x.scrollWidth > x.clientWidth + 2 && getComputedStyle(x).display !== 'inline' || x.scrollHeight > x.clientHeight + 4 && getComputedStyle(x).overflow === 'hidden').map((x) => x.textContent.slice(0, 40));
  for (const r of el.querySelectorAll('.rec-t')) { const c = r.parentElement.getBoundingClientRect(); for (const x of r.children) { const b = x.getBoundingClientRect(); if (b.top < c.top || b.bottom > c.bottom) corta.push('se sale: ' + x.textContent.slice(0, 40)); } }
  const info = el.querySelector('.sel-info'), tira = el.querySelector('.tira'), cab = el.querySelector('.cab');
  const pisa = info && tira ? info.lastElementChild.getBoundingClientRect().bottom > tira.getBoundingClientRect().top + 1 || info.getBoundingClientRect().top < cab.getBoundingClientRect().bottom - 1 : false;
  return { sub: g.ui.subpantalla, n: t.length, sel: s && s.innerText.replace(/\s+/g, ' '), textos: t.map((x) => x.innerText.replace(/\s+/g, ' ')), h2: (el.querySelector('h2') || {}).textContent, cab: el.querySelector('.cab-tit').innerText.replace(/\s+/g, ' '), corta, pisa, circuito: g.settings.get('circuito'), info: info ? info.innerText : '', rutas: [...el.querySelectorAll('.zn-r')].map((x) => x.innerText.replace(/\s+/g, ' ')), lineas: el.querySelectorAll('.sel-mapa .tz-linea').length };
});
const bien = (e, t) => ok(!e.corta.length && !e.pisa, `   ${t}: nada se corta ni se pisa` + (e.corta.length ? ': ' + e.corta.join(' | ') : '') + (e.pisa ? ' (la información pisa la tira o la cabecera)' : ''));
// pulsar lo que tiene el foco: Intro, o tocarlo con el dedo
const pulsa = async () => { if (!MOVIL) await page.keyboard.press('Enter'); else { const c = await ve(() => { const r = window.__g.ui._foco.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await page.touchscreen.tap(...c); } await espera(0.7); };
const inicio = async () => { await ve(() => window.__g.ui.inicio()); await espera(0.5); };

// 1) los sitios
await ve(() => { const g = window.__g; g.settings.set('circuito', 'centre'); g.ui.modo = 'carrera'; g.ui.ir('circuito', { modo: 'carrera' }); });
await foto('1_sitios');
let e = await como();
ok(e.sub === 'circuito' && e.n === 12 && e.h2 === 'Centre', `los sitios: ${e.n} tarjetas, puesto «${e.h2}» (el último circuito elegido)`);
ok(e.rutas.length === 3 && e.lineas === 3, `   sus recorridos, en la lista y en el mapa: ${e.rutas.join(' | ')}`);
bien(e, 'los sitios');
// 2) el submenú, y de ahí al coche
await pulsa(); await foto('2_recorridos');
e = await como();
ok(e.sub === 'recorrido' && e.n === 3, `dentro del sitio: «${e.cab}»`);
ok(['Una vuelta corta', 'Una vuelta larga', 'De un sitio a otro'].every((t, i) => e.textos[i].includes(t)), `   cada tarjeta dice lo que es: ${e.textos.join(' | ')}`);
bien(e, 'los recorridos');
if (!MOVIL) { await page.keyboard.press('ArrowRight'); await espera(0.5); } else { const c = await ve(() => { const r = document.querySelectorAll('.tarjeta-rec')[1].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await page.touchscreen.tap(...c); await espera(0.5); }
e = await como(); ok(e.h2 === 'Centre – La Barceloneta', `   el segundo: «${e.h2}»`);
await pulsa(); e = await como();
ok(e.sub === 'coche' && e.circuito === 'centre-barceloneta', `   elegirlo lleva al coche, con «${e.circuito}»`);
await ve(() => window.__g.ui.atras()); await espera(0.4); const a1 = await como(); await ve(() => window.__g.ui.atras()); await espera(0.4); const a2 = await como();
ok(a1.sub === 'recorrido' && a2.sub === 'circuito', `   atrás, atrás: ${a1.sub}, ${a2.sub}`);
// 3) el que tiene cuatro, el que tiene uno y el nombre más largo
await inicio();
await ve(() => { window.__g.ui.ir('circuito', { modo: 'carrera', circuito: 'barceloneta' }); }); await espera(0.6); await pulsa(); await foto('3_cuatro');
e = await como(); ok(e.n === 4, `La Barceloneta: ${e.n} recorridos`); bien(e, 'cuatro recorridos');
await inicio();
await ve(() => { window.__g.ui.ir('circuito', { modo: 'carrera', circuito: 'gava' }); }); await foto('4_uno');
e = await como(); ok(/Dificultad/i.test(e.info) && /Tu récord/i.test(e.info) && /Récord mundial/i.test(e.info), '   con sus datos y sus marcas, como los demás');
ok(await ve(() => !!document.querySelector('.pant.entra .sel-tiempos .mt-ver')), '   y los mejores tiempos');
// cuando contesta el servidor se repinta (aquí, un resumen inventado)
await ve(() => { const u = window.__g.ui; u.red.resumen = { circuitos: [{ circuito: 'gava', total: 9, record: { ms: 140000, nombre: 'Nadie', coche: 'urbano' }, tuyo: { puesto: 2, ms: 150000 } }] }; const r = u.resumen; u.resumen = async () => u.red.resumen; u.ir('ajustes'); u.atras(); u.resumen = r; }); await espera(0.6);
e = await como(); ok(/2\.º/.test(e.info) && /2:20[.,]000/.test(e.info), '   con el puesto y el récord que diga el servidor al volver');
await ve(() => { window.__g.ui.red.resumen = undefined; });
ok(e.h2 === 'Gran Premi de Gavà', `un solo recorrido: «${e.h2}», ${e.rutas.join()}`); bien(e, 'el de un recorrido');
await pulsa(); e = await como(); ok(e.sub === 'coche' && e.circuito === 'gava', '   va directo al coche');
// todos los sitios, uno a uno
await inicio(); await ve(() => window.__g.ui.ir('circuito', { modo: 'carrera', circuito: 'centre' })); await espera(0.5);
const malos = [];
for (let i = 0; i < 12; i++) { await ve((k) => { const u = window.__g.ui; u.foco(u.actual.el.querySelectorAll('.tira .tarjeta')[k], { silencio: true }); }, i); await espera(0.25); const x = await como(); if (x.corta.length || x.pisa) malos.push(x.h2 + ': ' + (x.corta.join(' | ') || 'pisa')); }
ok(!malos.length, 'los doce sitios caben' + (malos.length ? ': ' + malos.join(' ; ') : ''));
// al volver de los recorridos con el dedo, el sitio elegido sigue a la vista en la tira
await inicio(); await ve(() => window.__g.ui.ir('circuito', { modo: 'carrera', circuito: 'canespinos' })); await espera(0.5);
await ve(() => [...document.querySelectorAll('.pant.entra .bt')].find((b) => /Elegir recorrido/.test(b.textContent)).click()); await espera(0.8);
await ve(() => window.__g.ui.atras()); await espera(0.6);
const asoma = await ve(() => { const t = document.querySelector('.pant.entra .tira').getBoundingClientRect(), b = document.querySelector('.pant.entra .tarjeta.sel').getBoundingClientRect(); return [b.left - t.left, t.right - b.right].map(Math.round); });
ok(Math.min(...asoma) >= -2, `al volver atrás, la tarjeta elegida se ve (le sobran ${asoma.join(' y ')} px por los lados)`);
// con las flechas, de la lista de recorridos a la tira: se cae en la tarjeta elegida, no en otra
if (!MOVIL) {
  await inicio(); await ve(() => window.__g.ui.ir('circuito', { modo: 'carrera', circuito: 'colomeres' })); await espera(0.5);
  const sitio = (await como()).h2;
  await page.keyboard.press('ArrowUp'); await espera(0.2); const sube = await ve(() => !window.__g.ui._foco.closest('.tira'));
  for (let i = 0; i < 6 && !(await ve(() => !!window.__g.ui._foco.closest('.tira'))); i++) { await page.keyboard.press('ArrowDown'); await espera(0.15); }
  e = await como(); ok(sube && e.h2 === sitio && await ve(() => window.__g.ui._foco.classList.contains('sel')), `arriba y abajo: sigue puesto «${e.h2}»`);
  // y la rueda del ratón mueve la tira (en una ventana estrecha: a lo ancho caben todas)
  await page.setViewport({ width: 900, height: 600, deviceScaleFactor: 1 }); await espera(0.5);
  const r = await ve(() => { const t = window.__g.ui.actual.el.querySelector('.tira'), b = t.getBoundingClientRect(); t.scrollLeft = 0; return { x: b.left + b.width / 2, y: b.top + b.height / 2, sobra: t.scrollWidth - t.clientWidth }; });
  await page.mouse.move(r.x, r.y); await page.mouse.wheel({ deltaY: 400 }); await espera(0.6);
  const va = await ve(() => window.__g.ui.actual.el.querySelector('.tira').scrollLeft);
  ok(r.sobra > 50 && va > Math.min(r.sobra, 400) / 2, `la rueda mueve la tira: ${Math.round(va)} de ${Math.round(r.sobra)} px`);
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  await page.mouse.move(2, 2); // (donde no haya tarjetas que se queden el foco al cambiar de pantalla)
}
// dos pantallas seguidas sin dar tiempo a que se vaya la primera
await inicio();
await ve(() => { const u = window.__g.ui; u.ir('circuito', { modo: 'carrera' }); u.atras(); u.ir('ajustes'); u.atras(); }); await espera(0.6);
ok(await ve(() => window.__g.ui.actual.el.isConnected && document.querySelectorAll('.escena > .pant, .pant').length === 1), 'yendo y volviendo deprisa no desaparece la pantalla');
// 4) los modos
for (const [modo, sub, n] of [['punta', 'circuito', 5], ['eliminacion', 'circuito', null]]) {
  await inicio(); await ve((m) => window.__g.ui.ir('modo-circuito', { modo: m }), modo); await foto('5_' + modo);
  e = await como(); ok(e.sub === sub && (n === null ? e.n > 8 : e.n === n), `${modo}: ${e.n} tarjetas`); bien(e, modo);
  if (modo === 'eliminacion') ok(e.textos.some((t) => /Ca n.Espinós/i.test(t)), '   el sitio que se queda con un solo circuito lleva su nombre');
  await pulsa(); e = await como();
  if (modo === 'eliminacion' && e.sub === 'recorrido') { await foto('6_elim_rec'); e = await como(); bien(e, 'recorridos de eliminación'); await pulsa(); e = await como(); }
  ok(e.sub === 'coche' && e.cab.toUpperCase().includes(modo === 'punta' ? 'PUNTA A PUNTA' : 'ELIMINACIÓN'), `   y de ahí a su coche (${e.cab})`);
}
// 5) desde una sala: al elegir se vuelve a la sala, no al paso de en medio
await inicio();
// (con un modo de antes puesto: no tiene que llevar a los circuitos de ese modo)
await ve(() => { const u = window.__g.ui; u.modo = 'derrape'; window.__conf = null; u.on('sala', (d) => { window.__conf = d; }); u.show('sala', { estado: 'dentro', anfitrion: true, codigo: 'PRUEBA', circuito: 'centre', vueltas: 3, max: 8, jugadores: [{ id: 1, nombre: 'Yo', coche: 'urbano', color: 0xffffff, yo: true, anfitrion: true }] }); });
await espera(0.8);
const hay = await ve(() => { const b = document.querySelector('[data-k="circuito"]'); if (!b) return false; b.click(); return true; }); await espera(0.6);
if (ok(hay, 'en una sala, «Cambiar circuito»')) {
  e = await como(); ok(e.n === 12 && /SALA/i.test(e.cab), `   los doce sitios, sin el modo de antes (${e.cab}, ${e.n})`);
  await pulsa(); e = await como(); ok(e.sub === 'recorrido', `   sitio y recorrido (${e.sub})`);
  await pulsa(); e = await ve(() => ({ sub: window.__g.ui.subpantalla, d: window.__conf, pila: window.__g.ui.pila.map((p) => p.id).join() }));
  ok(e.sub === 'sala' && e.d && e.d.accion === 'config' && !e.pila.includes('recorrido'), `   al elegir, otra vez en la sala (${e.pila}) con ${e.d && e.d.circuito}`);
}
ok(!errs.length, 'errores: ' + errs.length); for (const x of errs.slice(0, 6)) console.log('  ' + x);
console.log(`${mal} fallos`); await browser.close(); process.exit(mal ? 1 : 0);
