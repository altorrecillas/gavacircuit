// Gavá Circuit · la calidad gráfica cambiada desde la pausa. Dice «Se aplica al volver al menú» y hasta la 0.24.0 no se
// aplicaba hasta recargar la página a mano. Con los menús de verdad (teclado), en un Chromium sin ventana:
//   carrera  1) cambiada en la pausa, la carrera sigue y con la calidad de antes; 2) al salir al menú el juego se recarga
//            solo y ya va con la nueva; 3) cambiada y vuelta a dejar como estaba, no se recarga
//   copa     al volver de una prueba de copa: tras la recarga y el toque de la portada, la pantalla que tocaba y con esa
//            copa; lo mismo «Otro circuito» de los resultados; y los carteles de logro que no habían salido, salen
//   sala     en línea, ni tocarla al salir otra carrera ni volver a la sala la recarga (se saldría de ella); al salir de la sala, sí
//   reto     la vuelta que vale para el circuito y para el reto de hoy queda apuntada en los dos aunque la red no conteste
//            (la recarga llega antes que la respuesta)
//   node tools/test/calidad_pausa.mjs [carrera] [reto] [copa] [sala]      (todas si no se dice; servidor de desarrollo en BASE o el 8140)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const pide = process.argv.slice(2), toca = (n) => !pide.length || pide.includes(n);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', protocolTimeout: 900000, args: [...GL_ARGS, '--no-sandbox', '--mute-audio', '--window-size=1280,720'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|:878\d|workers\.dev|Failed to load resource|ERR_CONNECTION|WebSocket/.test(m.text())) errores.push(m.text()); });
let mal = 0;
const mira = (ok, t) => { if (!ok) mal++; console.log(`${ok ? 'bien ' : 'FALLA'} ${t}`); };

const listo = () => page.waitForFunction(() => window.__g && window.__g.state === 'portada', { timeout: 300000, polling: 200 });
const mide = () => page.evaluate(async () => { const g = window.__g, { Q } = await import('/src/core/quality.js');
  return { tier: Q.tier, ajuste: g.settings.get('calidad'), estado: g.state, pantalla: g.ui.pantalla, sub: g.ui.subpantalla, marca: !!window.__marca, texto: (document.querySelector('.p-carga .carga-fase') || {}).textContent || '' }; });
const menu = async () => { await page.keyboard.press('Enter'); await page.waitForFunction(() => window.__g.ui.pantalla === 'menu', { timeout: 30000 }); await espera(400); };
async function abre(calidad) {
  await page.goto(BASE + 'MAPA_VERSION.txt', { waitUntil: 'domcontentloaded' }).catch(() => {});
  await page.evaluate((c) => { const k = 'gavacircuit.ajustes', a = JSON.parse(localStorage.getItem(k) || '{}'); localStorage.setItem(k, JSON.stringify({ ...a, v: 2, calidad: c })); sessionStorage.clear(); }, calidad);
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await listo(); await espera(500);
  await page.evaluate(() => { window.__marca = 1; });     // (desaparece si la página se recarga)
  await menu();
}
async function corre() {
  await page.evaluate(() => { const g = window.__g; g.play({ modo: 'carrera', circuito: 'cantintorer', coche: g.settings.get('coche'), vueltas: 1, rivales: 1, dificultad: 1, hora: 'tarde', clima: 'despejado' }); });
  await page.waitForFunction(() => { const s = window.__g.session; return window.__g.state === 'juego' && s && s.state === 'carrera'; }, { timeout: 180000, polling: 200 });
}
// Escape → Ajustes › Imagen → la calidad, tantos pasos a la derecha → Escape (sin esperar al 1,4 s de la confirmación)
async function cambia(pasos) {
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__g.ui.pantalla === 'pausa', { timeout: 10000 });
  await page.evaluate(() => { window.__g.ui.ir('ajustes', { pest: 'imagen' }); });
  await espera(350);
  const nota = await page.evaluate(() => { const f = [...document.querySelectorAll('.p-ajustes .fila-sel')].find((x) => /Calidad/.test(x.textContent)); window.__g.ui.foco(f); return f.querySelector('small').textContent; });
  for (let i = 0; i < Math.abs(pasos); i++) { await page.keyboard.press(pasos > 0 ? 'ArrowRight' : 'ArrowLeft'); await espera(80); }
  await page.keyboard.press('Escape'); await espera(350);
  return nota;
}
const sigue = async () => { await page.keyboard.press('Escape'); await page.waitForFunction(() => window.__g.ui.pantalla === 'hud', { timeout: 10000 }); };
// «Salir al menú» y «Salir», pulsando los botones de la pausa
async function sale() {
  await page.evaluate(() => { [...document.querySelectorAll('.p-pausa .menu-op')].find((x) => /Salir al menú|Volver a la sala/.test(x.textContent)).click(); });
  await espera(300);
  await page.evaluate(() => { document.querySelector('.p-pausa .capa .bt-pral').click(); });
}
// ¿se recarga? (la marca de la página se va) y, si se recarga, hasta la portada
async function recargada(ms = 5000) {
  const t = Date.now();
  while (Date.now() - t < ms) { const m = await page.evaluate(() => window.__marca).catch(() => null); if (m === undefined) { await listo(); await espera(500); await page.evaluate(() => { window.__marca = 1; }); return true; } await espera(60); }
  return false;
}

if (toca('carrera')) {
  await abre('low'); await corre();
  const nota = await cambia(+1), a = await mide();
  mira(/volver al menú/.test(nota) && a.ajuste === 'medium' && a.tier === 'low' && a.marca, `en la pausa: «${nota}» · elegida ${a.ajuste}, sigue en ${a.tier}`);
  await sigue(); await espera(1200);
  const b = await mide(); mira(b.estado === 'juego' && b.marca && b.tier === 'low', 'la carrera sigue como estaba');
  await page.keyboard.press('Escape'); await page.waitForFunction(() => window.__g.ui.pantalla === 'pausa', { timeout: 10000 }); await espera(300);
  await page.evaluate(() => { window.__g.ui.modo = 'carrera'; });
  await sale(); await espera(120);
  const c = await mide().catch(() => null), r = await recargada(), d = await mide();
  mira(!c || (c.pantalla === 'carga' && /Recargando/.test(c.texto)), `al salir al menú avisa: ${c ? c.pantalla + ' «' + c.texto + '»' : '(ya recargando)'}`);
  mira(r && d.tier === 'medium' && d.ajuste === 'medium', `se recarga sola y va en ${d.tier}`);
  await menu(); const e = await mide(), modo = await page.evaluate(() => window.__g.ui.modo);
  mira((e.sub === 'principal' || e.pantalla === 'menu') && modo === 'carrera', `tras la portada, el menú (${e.sub}), con el modo que tenía (${modo})`);
  await corre(); await cambia(+1); await sigue(); await cambia(-1);
  const f = await mide(); await sale();
  const r2 = await recargada(3000), g = await mide();
  mira(f.ajuste === 'medium' && !r2 && g.pantalla === 'menu', `cambiada y dejada como estaba (${f.ajuste}): no se recarga, ${g.pantalla}`);
}
if (toca('reto')) {
  // una vuelta que es récord del circuito y mejor del reto de hoy, con una red que no contesta: las dos quedan en la lista
  await page.goto(BASE, { waitUntil: 'domcontentloaded' }); await listo();
  const cola = await page.evaluate(async () => {
    const { Session } = await import('/src/game/session.js'), { Envios } = await import('/src/game/envios.js');
    const antes = localStorage.getItem('gavacircuit.envios'); localStorage.removeItem('gavacircuit.envios');
    const g = window.__g, envios = new Envios({ api: { identidad: () => ({ jugador: 'prueba' }), enviarTiempo: () => new Promise(() => {}) }, settings: g.settings, records: null });
    Session.prototype._envia.call({ g: { envios, ui: { resultadoOnline() {}, hud: { aviso() {} } } }, track: { id: 'centre' }, spec: { id: 'urbano' }, o: { reto: { id: 'diario-prueba' } } }, { ms: 85000, sectors: [30000, 30000, 25000] }, new Uint8Array([1, 2, 3]), true);
    await new Promise((r) => setTimeout(r, 1500));
    const c = Object.keys(JSON.parse(localStorage.getItem('gavacircuit.envios') || '{"cola":{}}').cola);
    if (antes) localStorage.setItem('gavacircuit.envios', antes); else localStorage.removeItem('gavacircuit.envios');
    return c;
  });
  mira(cola.includes('centre') && cola.includes('diario-prueba'), `con la red parada, la vuelta queda apuntada en: ${cola.join(', ') || 'nada'}`);
}
if (toca('copa')) {
  await abre('low'); await corre(); await cambia(+1);
  // una copa en curso que no es la primera, y dos carteles en cola en el momento de salir
  const nombre = await page.evaluate(async () => {
    const { campeonato, copaDe } = await import('/src/game/campeonato.js'), g = window.__g;
    campeonato.d.copas.cantintorer = { mejor: 1 }; campeonato.empezar('centre');
    g.ui.cartel({ titulo: 'Cartel uno' }); g.ui.cartel({ titulo: 'Cartel <b>dos</b>' });
    g.ui.emit('siguiente', { accion: 'copa', copa: 'centre' });
    return copaDe('centre').nombre;
  });
  const r = await recargada(); await menu(); const a = await mide();
  const t = await page.evaluate(() => document.querySelector('#ui, body').innerText);
  mira(r && a.tier === 'medium' && a.sub === 'copa' && t.toUpperCase().includes(nombre.toUpperCase()), `de vuelta de una copa: recargada en ${a.tier} y enseña «${a.sub}» (${nombre})`);
  const cartel = () => page.evaluate(() => (document.querySelector('.gc-logros .cartel b') || {}).textContent || ''), c1 = await cartel();
  await page.waitForFunction((x) => { const b = document.querySelector('.gc-logros .cartel b'); return b && b.textContent !== x; }, { timeout: 9000 }, c1).catch(() => {});
  const c2 = await cartel(); mira(c1 === 'Cartel uno' && c2 === 'Cartel <b>dos</b>', `los carteles que faltaban por ver: «${c1}», «${c2}»`);
  const s = await page.evaluate(() => sessionStorage.getItem('gavacircuit.vuelta')); mira(s === null, 'y no queda apuntado para otra vez');
  await corre(); await cambia(+1);
  await page.evaluate(() => { const u = window.__g.ui; u.modo = 'carrera'; u._tras = 'otro'; u.emit('siguiente', { accion: 'otro' }); });
  const r2 = await recargada(); await menu(); const o = await mide(), modo = await page.evaluate(() => window.__g.ui.modo);
  mira(r2 && o.tier === 'high' && o.sub === 'circuito' && modo === 'carrera', `«Otro circuito»: recargada en ${o.tier} y enseña «${o.sub}» de ${modo}`);
}
if (toca('sala')) {
  await abre('low');
  // una sala sin servidor: la conexión, de mentira, con este jugador de anfitrión; lo demás es el juego de verdad
  await page.evaluate(async () => {
    const g = window.__g; await g.salaAccion({ accion: 'crear' }).catch(() => {});
    const s = g.sala; if (s.partida) s.partida.cerrar();
    s.partida = { id: 'yo', anfitrionId: 'yo', esAnfitrion: true, jugadores: new Map(), enviar() {}, estado() {}, cerrar() {} }; s.estado = 'dentro'; s.setConfig({ circuito: 'cantintorer', vueltas: 1 });
  });
  const enPista = () => page.waitForFunction(() => { const s = window.__g.session; return window.__g.state === 'juego' && s && s.online && s.state === 'carrera'; }, { timeout: 180000, polling: 200 });
  await page.evaluate(() => window.__g.sala.empezar()); await enPista();
  // la calidad, recién tocada en la pausa cuando el anfitrión da otra salida: el juego pasa a cargar y Ajustes se cierra
  await page.keyboard.press('Escape'); await page.waitForFunction(() => window.__g.ui.pantalla === 'pausa', { timeout: 10000 });
  await page.evaluate(() => { window.__g.ui.ir('ajustes', { pest: 'imagen' }); }); await espera(350);
  await page.evaluate(() => { const f = [...document.querySelectorAll('.p-ajustes .fila-sel')].find((x) => /Calidad/.test(x.textContent)); window.__g.ui.foco(f); });
  await page.keyboard.press('ArrowRight'); await espera(80);
  await page.evaluate(() => { const s = window.__g.sala; s.fase = 'sala'; s.empezar(); });
  const r0 = await recargada(2500); if (!r0) await enPista();
  const c = await mide(); mira(!r0 && c.ajuste === 'medium' && c.tier === 'low', `otra salida nada más tocarla: no se recarga y se corre (${c.estado}, elegida ${c.ajuste}, en ${c.tier})`);
  await page.evaluate(() => { window.__g.ui.emit('siguiente', { accion: 'menu' }); });
  const r1 = await recargada(2500), a = await mide(), dentro = await page.evaluate(() => !!(window.__g.sala && window.__g.sala.partida));
  mira(!r1 && a.pantalla === 'sala' && dentro, `volver a la sala no la recarga (${a.pantalla}${dentro ? ', dentro' : ', FUERA'})`);
  await page.keyboard.press('Escape'); await espera(200);
  await page.evaluate(() => { const b = document.querySelector('.capa .bt-pral'); if (b) b.click(); });
  const r = await recargada(), b = await mide();
  mira(r && b.tier === 'medium', `al salir de la sala se recarga y va en ${b.tier}`);
}
mira(!errores.length, 'errores de consola: ' + errores.length + (errores.length ? ' · ' + errores.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(mal ? `${mal} fallos` : 'todo bien');
process.exitCode = mal ? 1 : 0;
