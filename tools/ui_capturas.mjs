// Capturas de todas las pantallas de la interfaz (tools/ui_demo.html) a varios tamaños, con comprobaciones automáticas:
// errores de consola, cosas que se salen de la pantalla, textos cortados, botones que se pisan, y una prueba de
// navegación con teclado y mando.
//   node tools/dev_server.mjs 8142 &
//   node tools/ui_capturas.mjs [--base=http://127.0.0.1:8142] [--tam=1920x1080,1280x720,1024x768t,844x390] [--solo=menu,hud-carrera] [--teclado] [--sin-capturas]
//   (tamaño acabado en «t» = pantalla táctil; con cada tamaño táctil se prueba también el aviso de girar en vertical)
// Deja las imágenes en tools/ui_capturas/<ancho>x<alto>/<pantalla>.png y un resumen en tools/ui_capturas/informe.json.
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;

const arg = (k, d) => { const a = process.argv.find((x) => x.startsWith('--' + k + '=')); return a ? a.slice(k.length + 3) : d; };
const BASE = arg('base', 'http://127.0.0.1:8142').replace(/\/+$/, '');
// un tamaño acabado en «t» es de pantalla táctil (tableta); los de 540 de alto o menos lo son siempre (móvil apaisado)
const TAM = arg('tam', '1920x1080,1280x720,1024x768t,844x390').split(',').map((t) => { const [w, h] = t.replace(/t$/, '').split('x').map(Number); return [w, h, /t$/.test(t) || h <= 540]; });
const SOLO = arg('solo', '').split(',').filter(Boolean);
// --letra=Familia: fuerza otra letra en los títulos (la demo la acepta con ?letra=) y deja las capturas en <tamaño>-<familia>
const LETRA = arg('letra', '');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ui_capturas');
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// nombre de la captura, consulta de la demo y, si hace falta, algo que hacer en la página antes de la foto
const PANTALLAS = [
  ['carga', 'pantalla=carga&p=0.62'],
  ['carga-circuito', 'pantalla=carga-circuito&circuito=centre'],
  ['portada', 'pantalla=portada'],
  ['menu', 'pantalla=menu'],
  ['menu-sin-conexion', 'pantalla=menu&red=off'],
  ['menu-instalar', 'pantalla=menu&pwa=instalable'],
  ['menu-actualizar', 'pantalla=menu&pwa=actualizacion'],
  ['menu-instalar-ios', 'pantalla=menu&pwa=manual', () => { document.querySelector('.menu-app').click(); }],
  ['circuito', 'pantalla=circuito'],
  ['circuito-largo', 'pantalla=circuito&circuito=barceloneta-bobiles'],
  ['coche', 'pantalla=coche'],
  ['salida-contrarreloj', 'pantalla=salida'],
  ['salida-carrera', 'pantalla=salida&modo=carrera'],
  ['garaje', 'pantalla=garaje'],
  ['ajustes-juego', 'pantalla=ajustes&pest=juego'],
  ['ajustes-imagen', 'pantalla=ajustes&pest=imagen'],
  ['ajustes-sonido', 'pantalla=ajustes&pest=sonido'],
  ['ajustes-mandos', 'pantalla=ajustes&pest=mandos'],
  ['creditos', 'pantalla=creditos'],
  ['clasificaciones', 'pantalla=clasificaciones'],
  ['clasificaciones-sin-conexion', 'pantalla=clasificaciones&red=off', null, 900],
  ['online', 'pantalla=online'],
  ['sala-anfitrion', 'pantalla=sala'],
  ['sala-invitado', 'pantalla=sala&anfitrion=0'],
  ['sala-conectando', 'pantalla=sala&estado=conectando'],
  ['sala-error', 'pantalla=sala&estado=error'],
  ['hud-salida', 'pantalla=hud&modo=carrera', () => { const d = window.__demo; d.sim.t = -1.4; d.sim.cuenta = null; }],
  ['hud-contrarreloj', 'pantalla=hud&t=38'],
  ['hud-parcial', 'pantalla=hud&t=31', () => { const d = window.__demo; d.ui.hud.parcial({ sector: 0, ms: 17482, delta: -312, tipo: 'record' }); d.ui.hud.aviso('Nuevo récord personal', 'record'); }],
  ['hud-carrera', 'pantalla=hud&modo=carrera&t=33'],
  ['hud-nitro', 'pantalla=hud&modo=carrera&t=24', () => { const d = window.__demo; d.sim.yo.nitro = 0.7; d.input.keys.add('ShiftLeft'); }],
  ['hud-rebufo', 'pantalla=hud&modo=carrera&t=18&rebufo=0.7'],
  ['hud-derrape', 'pantalla=hud&modo=carrera&t=26&derrape=48&tactil=1'],
  ['hud-sin-nitro-contramano', 'pantalla=hud&t=20&nitro=0&contramano=1'],
  ['hud-minimapa-giro', 'pantalla=hud&modo=carrera&t=40', () => { window.__demo.ui.ajuste('minimapaGiro', true); }],
  ['hud-tactil', 'pantalla=hud&modo=carrera&t=28&tactil=1'],
  ['pausa', 'pantalla=pausa'],
  ['pausa-carrera', 'pantalla=pausa&modo=carrera'],
  ['confirmar', 'pantalla=confirmar&modo=carrera'],
  ['resultado-contrarreloj', 'pantalla=resultado', null, 2200],
  ['resultado-sin-record', 'pantalla=resultado&record=0&red=off', null, 2200],
  ['resultado-carrera', 'pantalla=resultado&modo=carrera&vueltas=3'],
  ['repeticion-carrera', 'pantalla=repeticion&modo=carrera&vueltas=3', null, 1400],
  ['repeticion-lenta', 'pantalla=repeticion&modo=carrera&vueltas=3&lento=1', () => { window.__demo.ui.emit('repeticion', { accion: 'camara' }); }, 1400],
  ['repeticion-contrarreloj', 'pantalla=repeticion', null, 1400],
  ['repeticion-limpia', 'pantalla=repeticion&modo=carrera&vueltas=3', null, 4600],
  // perfil del piloto y campeonato (ui/perfil.js, ui/campeonato.js)
  ['piloto', 'pantalla=piloto'],
  ['piloto-medallas', 'pantalla=piloto&pest=medallas'],
  ['piloto-logros', 'pantalla=piloto&pest=logros'],
  ['piloto-premios', 'pantalla=piloto&pest=premios'],
  ['piloto-nuevo', 'pantalla=piloto&perfil=nuevo'],
  ['campeonato', 'pantalla=campeonato'],
  ['campeonato-cerrada', 'pantalla=campeonato&copa=granpremi'],
  ['campeonato-nuevo', 'pantalla=campeonato&perfil=nuevo'],
  ['copa-salida', 'pantalla=copa-salida&copa=centre'],
  ['copa', 'pantalla=copa&copa=centre'],
  ['podio', 'pantalla=podio&copa=cantintorer', null, 1900],
  ['resultado-copa', 'pantalla=resultado-copa', null, 2400],
  ['resultado-copa-final', 'pantalla=resultado-copa&final=1', null, 2400],
  ['hud-logro', 'pantalla=hud&modo=carrera&t=33', () => { const d = window.__demo; d.perfil.emit('logro', d.LOGROS.find((l) => l.id === 'adelanta')); }],
  ['hud-medalla', 'pantalla=hud&t=38', () => { const d = window.__demo; d.perfil.emit('medalla', { circuito: 'cantintorer', n: 3, antes: 1, ms: 43874, coche: 'urbano', nombre: 'Can Tintorer' }); }],
  // los modos (ui/modos.js, tools/ui_demo_modos.mjs)
  ['modos', 'pantalla=modos'],
  ['modo-circuito', 'pantalla=modo-circuito&modo=derrape&circuito=cantintorer', null, 1700],
  ['modo-salida', 'pantalla=modo-salida&modo=eliminacion&circuito=centre'],
  ['modo-salida-punta', 'pantalla=modo-salida&modo=punta&circuito=cantries-barceloneta'],
  ['hud-eliminacion', 'pantalla=hud&modo=eliminacion&circuito=centre&rivales=5&t=40', () => { window.__demo.ui.modosHud.cartel('Eliminado: Jordi', 'elim', { sub: 'Quedan 5' }); }],
  ['hud-eliminacion-zona', 'pantalla=hud&modo=eliminacion&circuito=centre&rivales=5&t=40&zona=1'],
  ['hud-derrape-puntos', 'pantalla=hud&modo=derrape&circuito=cantintorer&t=30', () => { window.__demo.ui.modosHud.cartel('¡Gran derrape!', 'gran', { sub: '+2.840' }); window.__demo.ui.modosHud.cartel('Combo ×4', 'combo'); }],
  ['hud-radares', 'pantalla=hud&modo=radares&circuito=cantintorer&t=24', () => { window.__demo.ui.modosHud.radar({ i: 1, kmh: 164.3, antes: 158.1, mejora: true, vuelta: 1 }); }],
  ['hud-punta', 'pantalla=hud&modo=punta&circuito=cantries-barceloneta&rivales=5&t=60'],
  ['resultado-eliminacion', 'pantalla=resultado&modo=eliminacion&circuito=centre&rivales=5&vueltas=3', null, 2200],
  ['resultado-derrape', 'pantalla=resultado&modo=derrape&circuito=cantintorer&vueltas=2', null, 2200],
  ['resultado-radares', 'pantalla=resultado&modo=radares&circuito=cantintorer&vueltas=2', null, 2200],
  ['resultado-punta', 'pantalla=resultado&modo=punta&circuito=cantries-barceloneta&rivales=5', null, 2200],
  // Gavà abierta (ui/libre.js, tools/ui_demo_libre.mjs)
  ['libre-coche', 'pantalla=libre'],
  ['libre-salida', 'pantalla=libre-salida'],
  ['hud-libre', 'pantalla=hud&modo=libre&t=30'],
  ['hud-libre-cerca', 'pantalla=hud&modo=libre&t=20&fase=cerca&cartel=multa'],
  ['hud-libre-guia', 'pantalla=hud&modo=libre&t=20&fase=guia&cartel=radar'],
  ['hud-libre-resultado', 'pantalla=hud&modo=libre&t=20&fase=nada&cartel=resultado'],
  ['pausa-libre', 'pantalla=pausa&modo=libre'],
  ['libre-pruebas', 'pantalla=libre-pruebas'],
];

// lo que se mira en cada pantalla, dentro de la página
function revisar() {
  const W = innerWidth, H = innerHeight, out = [];
  const raiz = document.getElementById('ui');
  const nombre = (el) => (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.tagName.toLowerCase()) + (el.textContent ? ' «' + el.textContent.trim().slice(0, 28) + '»' : '');
  const visible = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest('.sale');
  const recortado = (el) => { for (let p = el.parentElement; p && p !== raiz; p = p.parentElement) { const o = getComputedStyle(p); if (o.overflowX !== 'visible' || o.overflowY !== 'visible') return true; } return false; };
  const zonas = raiz.querySelectorAll('.gc-escena *, .gc-hud.ver *, .gc-pie *');
  for (const el of zonas) {
    if (el instanceof SVGElement || el.closest('.carga-fondo') || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if ((r.right > W + 2 || r.left < -2 || r.bottom > H + 2 || r.top < -2) && !recortado(el) && !el.matches('.pant, .capa, .hud, .tactil, .h-centro, .h-vel, .h-vel canvas, .menu-op, .menu-op *, .menu-lista, .pausa-panel')) out.push('FUERA ' + nombre(el) + ' [' + [r.left, r.top, r.right, r.bottom].map(Math.round) + ']');
    const cs = getComputedStyle(el);
    if (el.scrollWidth > el.clientWidth + 1 && cs.overflowX === 'hidden' && cs.textOverflow === 'ellipsis') out.push('ELIPSIS ' + nombre(el));
    // también lo que se corta por alto: un nombre a dos líneas como mucho (-webkit-line-clamp) que necesitaba tres
    else if (cs.webkitLineClamp && cs.webkitLineClamp !== 'none' && el.scrollHeight > el.clientHeight + 2) out.push('ELIPSIS ' + nombre(el));
    if (el.childElementCount === 0 && el.textContent.trim() && cs.whiteSpace === 'nowrap' && el.scrollWidth > el.clientWidth + 2 && cs.display !== 'inline' && cs.overflowX === 'visible' && !recortado(el)) out.push('DESBORDA ' + nombre(el));
  }
  // cajas que se pisan: lo enfocable entre sí y los bloques del HUD entre sí
  const pisa = (lista, etiqueta, margen = 3) => {
    // una caja inclinada (skewX) ocupa más ancho en su rectángulo que a media altura: se le quita esa holgura, o dos pestañas paralelas «se pisan»
    const caja = (el) => { const r = el.getBoundingClientRect(), m = new DOMMatrixReadOnly(getComputedStyle(el).transform), q = Math.min(r.width * 0.4, Math.abs(m.c) * r.height / 2); return { left: r.left + q, right: r.right - q, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; };
    const rs = lista.filter(visible).map((el) => [el, caja(el)]).filter(([, r]) => r.width > 2 && r.height > 2);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      const [a, ra] = rs[i], [b, rb] = rs[j];
      if (a.contains(b) || b.contains(a)) continue;
      const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left), h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
      if (w > margen && h > margen) out.push(etiqueta + ' ' + nombre(a) + ' ↔ ' + nombre(b) + ' (' + Math.round(w) + '×' + Math.round(h) + ')');
    }
  };
  const act = raiz.querySelector('.gc-escena > .pant:not(.sale)');
  if (act) {
    const capa = act.querySelector('.capa');
    pisa(Array.from((capa || act).querySelectorAll('[data-f]')).filter((el) => !recortado(el)), 'PISA', 6);
    pisa(Array.from(act.querySelectorAll('.cab > *, .sel-info, .sel-mapa, .coche-lado, .salida-op, .salida-res, .menu-logo, .menu-lista, .menu-lado, .portada-centro, .portada-pulsa, .portada-pie, .carga-logo, .carga-circ, .carga-pie, .re-izq, .re-vueltas, .re-der, .re-acc, .cl-circ, .cl-tabla, .on-ops, .on-lado, .sala-izq, .sala-jug, .sala-acc, .aj-filas, .aj-lado, .pest, .tira, .cred-logo, .cred-cols')), 'BLOQUES');
    const pie = raiz.querySelector('.gc-pie');
    if (pie && pie.childElementCount && visible(pie)) pisa([pie, ...act.querySelectorAll('.tira, .re-acc, .sala-acc, .menu-lado, .salida-res, .salida-op, .aj-filas, .aj-lado, .cl-tabla, .cl-circ, .on-ops, .on-lado, .cred-cols, .sel-info, .coche-lado, .menu-lista, .menu-desc')], 'PIE');
  }
  const hud = raiz.querySelector('.gc-hud.ver:not(.pausa)');
  if (hud) pisa(Array.from(hud.querySelectorAll('.h-tl, .h-tc, .h-tr, .h-mapa, .h-kmh, .h-marcha, .h-parcial.ver, .h-aviso.ver, .h-sem.ver, .h-contra.ver, .tc, .md-pts, .md-suma, .md-elim, .md-ruta, .md-huecos, .md-combo.ver, .md-sig.ver, .md-lect.ver, .md-carteles, .lb-prueba.ver, .lb-gps.ver, .lb-infr, .lb-aviso.ver, .lb-res.ver, .lb-radar.ver')), 'HUD', 2);
  return out;
}

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--disable-gpu', '--hide-scrollbars'] });
const informe = { fecha: new Date().toISOString(), base: BASE, errores: [], avisos: {}, capturas: 0, teclado: null };
let fallos = 0;

// con qué tipo de letra del sistema se han pintado los títulos (las capturas dependen de él: no se cargan fuentes)
const fuentes = informe.fuentes = {};
async function fuenteDe(page) {
  try {
    const cdp = await page.createCDPSession();
    await cdp.send('DOM.enable'); await cdp.send('CSS.enable');
    const { root } = await cdp.send('DOM.getDocument');
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '.gc-escena b, .gc-hud b' });
    const f = nodeId ? (await cdp.send('CSS.getPlatformFontsForNode', { nodeId })).fonts.map((x) => x.postScriptName || x.familyName).join(', ') : '?';
    await cdp.detach();
    return f;
  } catch (e) { return '? ' + e.message; }
}

async function abrir(page, consulta, quien) {
  page.removeAllListeners('console'); page.removeAllListeners('pageerror'); page.removeAllListeners('requestfailed'); page.removeAllListeners('response');
  const err = (t) => { informe.errores.push(quien + ': ' + t); fallos++; console.log('  ERROR ' + quien + ': ' + t); };
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') err('[' + m.type() + '] ' + m.text().slice(0, 300)); });
  page.on('pageerror', (e) => err('[excepción] ' + String(e && e.stack ? e.stack : e).slice(0, 400)));
  page.on('requestfailed', (r) => err('[petición] ' + r.url() + ' ' + (r.failure() ? r.failure().errorText : '')));
  page.on('response', (r) => { if (r.status() >= 400) err('[' + r.status() + '] ' + r.url()); });
  await page.goto(BASE + '/tools/ui_demo.html?' + consulta, { waitUntil: 'load' });
  await page.waitForFunction('window.__demo && window.__demo.listo', { timeout: 20000 });
}

if (!process.argv.includes('--sin-capturas')) {
  for (const [W, H, movil] of TAM) {
    const dir = path.join(OUT, W + 'x' + H + (LETRA ? '-' + LETRA.toLowerCase().replace(/[^a-z0-9]+/g, '') : ''));
    fs.mkdirSync(dir, { recursive: true });
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 1, hasTouch: movil, isMobile: movil });
    await page.evaluateOnNewDocument(() => { try { localStorage.clear(); } catch (_) {} });      // cada pantalla, con el perfil de la demo recién hecho
    for (const [nombre, consulta, antes, pausa] of PANTALLAS) {
      if (SOLO.length && !SOLO.includes(nombre)) continue;
      const quien = W + 'x' + H + ' ' + nombre;
      try {
        await abrir(page, consulta + (movil && !/tactil=/.test(consulta) ? '&tactil=1' : '') + (LETRA ? '&letra=' + encodeURIComponent(LETRA) : ''), quien);
        if (antes) await page.evaluate(antes);
        await espera(pausa || 1300);
        await page.screenshot({ path: path.join(dir, nombre + '.png') });
        informe.capturas++;
        const av = await page.evaluate(revisar);
        if (!fuentes[W + 'x' + H]) fuentes[W + 'x' + H] = await fuenteDe(page);
        if (av.length) { informe.avisos[quien] = av; console.log(quien + '\n    ' + av.join('\n    ')); } else console.log(quien + ' · bien');
      } catch (e) { informe.errores.push(quien + ': ' + e.message); fallos++; console.log('  FALLO ' + quien + ': ' + e.message); }
    }
    // móvil o tableta en vertical: debe salir el aviso de girar
    if (movil && (!SOLO.length || SOLO.includes('gira'))) {
      await page.setViewport({ width: H, height: W, deviceScaleFactor: 1, hasTouch: true, isMobile: true });
      await abrir(page, 'pantalla=menu&tactil=1', 'gira');
      await espera(800);
      await page.screenshot({ path: path.join(dir, 'gira.png') });
      const ok = await page.evaluate(() => getComputedStyle(document.querySelector('.gc-gira')).display !== 'none');
      if (!ok) { informe.errores.push('gira: no sale el aviso de girar el móvil'); fallos++; }
      console.log('gira · ' + (ok ? 'bien' : 'NO SALE'));
      informe.capturas++;
    }
    await page.close();
  }
}

// ---------------------------------------------------------------- navegación con teclado y con mando
if (process.argv.includes('--teclado')) {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
  const pasos = [];
  const est = () => page.evaluate(() => { const u = window.__demo.ui, f = u._foco; return { pantalla: u.pantalla, sub: u.subpantalla, foco: f ? f.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) : null, capa: !!(u.actual && u.actual.capa), entrada: u.entrada, estado: window.__demo.estado }; });
  const tecla = async (k, n = 1) => { for (let i = 0; i < n; i++) { await page.keyboard.press(k); await espera(60); } await espera(320); };
  const mando = async (...b) => { for (const x of b) { await page.evaluate((y) => window.__demo.ui.navegar([y]), x); await espera(60); } await espera(320); };
  const comprueba = async (que, cond) => { const e = await est(); const ok = !!cond(e); pasos.push({ que, ok, e }); if (!ok) fallos++; console.log((ok ? '  bien  ' : '  MAL   ') + que + '  ' + JSON.stringify(e)); };
  await abrir(page, 'pantalla=portada', 'teclado');
  await espera(600);
  await comprueba('portada montada', (e) => e.pantalla === 'portada');
  await tecla('Enter');
  await comprueba('cualquier tecla en la portada abre el menú', (e) => e.pantalla === 'menu' && e.sub === 'principal' && /Contrarreloj/.test(e.foco));
  await tecla('ArrowDown');
  await comprueba('flecha abajo: Carrera', (e) => /Carrera/.test(e.foco));
  await tecla('ArrowDown', 6);
  await comprueba('seis abajo: Créditos', (e) => /Créditos/.test(e.foco));
  await tecla('ArrowRight');
  await comprueba('derecha: salta a las tarjetas del lado', (e) => e.sub === 'principal' && !/Créditos/.test(e.foco));
  await tecla('ArrowLeft');
  await comprueba('izquierda: vuelve a la lista del menú', (e) => /^0\d/.test(e.foco || ''));
  for (let i = 0; i < 9 && !/Contrarreloj/.test((await est()).foco || ''); i++) await tecla('ArrowUp');
  await comprueba('arriba hasta el principio: Contrarreloj', (e) => /Contrarreloj/.test(e.foco));
  await tecla('Enter');
  await comprueba('Intro: elegir circuito', (e) => e.sub === 'circuito');
  // la tira se abre en el último circuito jugado: dos a la derecha son dos tarjetas más allá
  const tarjeta = () => page.evaluate(() => { const f = window.__demo.ui._foco; return f && f.classList.contains('tarjeta') ? [...f.parentElement.children].indexOf(f) : -1; });
  let n0 = -1;
  for (let i = 0; i < 20 && n0 < 0; i++) { n0 = await tarjeta(); if (n0 < 0) await espera(100); }
  await tecla('ArrowRight', 2);
  const n2 = await tarjeta();
  await comprueba(`dos a la derecha: de la tarjeta ${n0 + 1} a la ${n0 + 3}`, () => n0 >= 0 && n2 === n0 + 2);
  await tecla('ArrowUp');
  await comprueba('arriba: botón «Elegir coche»', (e) => /Elegir coche/.test(e.foco));
  await tecla('ArrowDown'); await tecla('Enter');
  await comprueba('Intro: elegir coche', (e) => e.sub === 'coche');
  await tecla('ArrowRight');
  await comprueba('derecha: segundo coche', (e) => e.sub === 'coche' && /Rambla/.test(e.foco));
  await tecla('ArrowUp', 2);
  await comprueba('arriba: llega a los colores o al botón', (e) => e.sub === 'coche' && !/Rambla GT.*Gran/.test(e.foco || ''));
  await tecla('Escape');
  await comprueba('Escape: vuelve a circuito', (e) => e.sub === 'circuito');
  await tecla('Enter'); await tecla('Enter');
  await comprueba('dos Intro: salida', (e) => e.sub === 'salida' && /A la pista/.test(e.foco));
  await tecla('ArrowLeft'); await tecla('ArrowUp', 6);
  await comprueba('en las filas de la sesión', (e) => e.sub === 'salida' && !/A la pista/.test(e.foco));
  await tecla('ArrowDown', 2); await tecla('ArrowRight');
  await comprueba('derecha en una fila cambia el valor y no se va', (e) => e.sub === 'salida' && !/A la pista/.test(e.foco));
  await tecla('ArrowDown', 6); await tecla('ArrowRight'); await tecla('Enter');
  await espera(2400);
  await comprueba('«A la pista»: carga y HUD', (e) => e.pantalla === 'hud' && e.estado === 'juego');
  await espera(4500);
  await tecla('Escape');
  await comprueba('Escape en carrera: pausa', (e) => e.pantalla === 'pausa' && /Continuar/.test(e.foco));
  await tecla('ArrowDown', 2); await tecla('Enter');
  await comprueba('Ajustes desde la pausa', (e) => e.pantalla === 'pausa' && e.sub === 'ajustes');
  await tecla('KeyE');
  const pest = await page.evaluate(() => (document.querySelector('.p-ajustes') || { dataset: {} }).dataset.pest);
  await comprueba('E cambia de pestaña (' + pest + ')', () => pest === 'imagen');
  await tecla('Escape');
  await comprueba('Escape: vuelve a la pausa', (e) => e.pantalla === 'pausa' && e.sub === 'pausa');
  await tecla('Escape');
  await comprueba('Escape: continúa', (e) => e.pantalla === 'hud');
  await tecla('KeyP');
  await comprueba('P: pausa', (e) => e.pantalla === 'pausa');
  await tecla('KeyP');
  await comprueba('P otra vez: continúa', (e) => e.pantalla === 'hud');
  await tecla('Escape'); await tecla('ArrowDown', 3); await tecla('Enter');
  await comprueba('Terminar sesión pide confirmación', (e) => e.pantalla === 'pausa' && e.capa && /Cancelar/.test(e.foco));
  await tecla('ArrowLeft'); await tecla('ArrowDown');
  await comprueba('el foco no sale de la confirmación', (e) => e.capa && /Cancelar|Terminar/.test(e.foco));
  await tecla('Escape');
  await comprueba('Escape cierra la confirmación', (e) => e.pantalla === 'pausa' && !e.capa);
  await tecla('Enter'); await tecla('ArrowRight'); await tecla('Enter');
  await comprueba('Terminar: al menú (sin vueltas) o a resultados', (e) => e.pantalla === 'menu' || e.pantalla === 'resultado');
  // mando: cruceta (12–15), A (0), B (1), LB/RB (4/5)
  await abrir(page, 'pantalla=menu', 'mando');
  await espera(500);
  await mando(13, 13, 13, 13);
  await comprueba('mando: cuatro abajo, Clasificaciones', (e) => /Clasificaciones/.test(e.foco) && e.entrada === 'mando');
  await mando(0);
  await comprueba('mando: A abre Clasificaciones', (e) => e.sub === 'clasificaciones');
  await mando(5);
  const chip = await page.evaluate(() => (document.querySelector('.chip.sel') || { textContent: '' }).textContent);
  await comprueba('mando: RB cambia el filtro de coche (' + chip + ')', () => chip !== 'Todos');
  await mando(1);
  await comprueba('mando: B vuelve', (e) => e.sub === 'principal');
  await mando(13, 0);
  await comprueba('mando: Garaje', (e) => e.sub === 'garaje');
  await mando(1, 13, 0, 5, 5);
  const p2 = await page.evaluate(() => (document.querySelector('.p-ajustes') || { dataset: {} }).dataset.pest);
  await comprueba('mando: Ajustes y RB dos veces (' + p2 + ')', (e) => e.sub === 'ajustes' && p2 === 'sonido');
  await mando(15, 15);
  const vol = await page.evaluate(() => window.__demo.settings.get('volGeneral'));
  await comprueba('mando: derecha sube el volumen general (' + vol + ')', (e) => vol > 0.8 && /Volumen general/.test(e.foco));
  await mando(13, 13, 13, 13, 14, 14);
  const mus = await page.evaluate(() => window.__demo.settings.get('musicaCarrera'));
  await comprueba('mando: cuatro abajo e izquierda baja la música en carrera (' + mus + ')', (e) => mus < 0.6 && /Música en carrera/.test(e.foco));
  informe.teclado = pasos;
  await page.close();
}

await browser.close();
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, 'informe.json'), JSON.stringify(informe, null, 1));
for (const [t, f] of Object.entries(fuentes)) console.log('letra de los títulos a ' + t + ': ' + f);
console.log(`\n${informe.capturas} capturas en ${OUT} · ${informe.errores.length} errores · ${Object.keys(informe.avisos).length} pantallas con avisos`);
process.exit(fallos ? 1 : 0);
