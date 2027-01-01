// El juego visto desde un móvil o una tableta. Emula el dispositivo (tamaño, densidad de píxeles, pantalla táctil y
// agente de usuario) en un Chromium sin ventana, recorre portada → menú → circuito → coche → salida → carrera → pausa
// TOCANDO la pantalla, y guarda una captura de cada paso en tools/test/capturas/. En cada pantalla revisa además lo
// que suele fallar en pantallas pequeñas: cosas que se salen de la pantalla o se cortan, botones difíciles de
// acertar con el dedo (menos de 40 px) y letra ilegible (menos de 9 px).
//   node tools/test/movil.mjs [dispositivo=movil] [nombre=<dispositivo>]        (servidor local en el puerto 8140)
//   dispositivos: movil (844×390 ×3), movil-pequeno (667×375 ×2), movil-ancho (932×430 ×3), movil-vertical (390×844 ×3),
//                 tableta (1180×820 ×2), tableta-vertical (820×1180 ×2)
//   Q=low|medium|high   calidad (por defecto medium, la de un móvil reciente)      PANTALLAS=1  también Ajustes,
//   Clasificación y Créditos      LISTA=1  todos los avisos, no solo los ocho primeros de cada pantalla
//   ESTILO='css'  prueba un estilo añadido sin tocar style.css      BASE=https://…  otra dirección (la web publicada)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');

const ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const TABLETA = 'Mozilla/5.0 (Linux; Android 14; Pixel Tablet) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const DISPOSITIVOS = {
  movil: { w: 844, h: 390, dpr: 3, ua: ANDROID },
  'movil-pequeno': { w: 667, h: 375, dpr: 2, ua: ANDROID },
  'movil-ancho': { w: 932, h: 430, dpr: 3, ua: ANDROID },
  'movil-vertical': { w: 390, h: 844, dpr: 3, ua: ANDROID },
  tableta: { w: 1180, h: 820, dpr: 2, ua: TABLETA },
  'tableta-vertical': { w: 820, h: 1180, dpr: 2, ua: TABLETA },
};
const [disp = 'movil', name = disp] = process.argv.slice(2);
const D = DISPOSITIVOS[disp];
if (!D) { console.log('dispositivos: ' + Object.keys(DISPOSITIVOS).join(', ')); process.exit(1); }
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${D.w},${D.h}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.emulate({ viewport: { width: D.w, height: D.h, deviceScaleFactor: D.dpr, isMobile: true, hasTouch: true, isLandscape: D.w > D.h }, userAgent: D.ua });
const errs = [];
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(t)) errs.push(t.slice(0, 300)); });
page.on('pageerror', (e) => errs.push('[excepción] ' + String(e.stack || e).slice(0, 600)));
await page.goto(base + '?q=' + (process.env.Q || 'medium'), { waitUntil: 'domcontentloaded' });
if (process.env.ESTILO) await page.addStyleTag({ content: process.env.ESTILO });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const estado = () => page.evaluate(() => {
  const g = window.__g; if (!g) return null;
  const p = g.ui.pila && g.ui.pila.length ? g.ui.pila[g.ui.pila.length - 1] : null;
  return { estado: g.state, pantalla: g.ui.pantalla, sub: p ? p.sub || p.nombre || p.id || '' : '', sesion: g.session ? g.session.state : null, tactil: g.ui.tactil, calidad: g.world && g.world.stats ? undefined : undefined };
}).catch(() => null);
const hasta = async (f, s = 120) => { for (let i = 0; i < s * 2; i++) { const e = await estado(); if (e && f(e)) return e; await espera(500); } return estado(); };

// ---- lo que se ve mal en una pantalla pequeña
const revisa = () => page.evaluate(() => {
  const W = innerWidth, H = innerHeight, out = { fuera: [], pequenos: [], letra: [], desborde: document.documentElement.scrollWidth > W + 1 || document.documentElement.scrollHeight > H + 1 };
  const ui = document.getElementById('ui');
  const visible = (el) => {
    for (let e = el; e && e !== document.body; e = e.parentElement) { const s = getComputedStyle(e); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity < 0.05) return false; }
    const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1;
  };
  const nombre = (el) => (el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '')) + (el.dataset && el.dataset.ctl ? `[${el.dataset.ctl}]` : '');
  // recortado por un antepasado con desplazamiento: no cuenta como fuera de pantalla (se llega deslizando)
  const enLista = (el) => { for (let e = el.parentElement; e && e !== ui; e = e.parentElement) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowX + s.overflowY)) return true; } return false; };
  for (const el of ui.querySelectorAll('[data-f], [data-ctl], button')) {
    if (!visible(el)) continue;
    const r = el.getBoundingClientRect();
    if (!enLista(el) && (r.left < -1 || r.top < -1 || r.right > W + 1 || r.bottom > H + 1)) out.fuera.push(`${nombre(el)} ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`);
    // un botón pequeño puede tener más sitio para el dedo que lo que se ve (un ::after que sobresale)
    const a = getComputedStyle(el, '::after'), sobra = (v) => (a.content !== 'none' && a.position === 'absolute' && parseFloat(v) < 0 ? -parseFloat(v) : 0);
    const an = r.width + sobra(a.left) + sobra(a.right), al = r.height + sobra(a.top) + sobra(a.bottom);
    if (Math.min(an, al) < 40 && r.right > 0 && r.bottom > 0 && r.left < W && r.top < H) out.pequenos.push(`${nombre(el)} ${Math.round(an)}×${Math.round(al)}`);
  }
  const w = document.createTreeWalker(ui, NodeFilter.SHOW_TEXT);
  const vistos = new Set();
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!n.nodeValue.trim()) continue;
    const el = n.parentElement; if (!el || vistos.has(el) || !visible(el)) continue; vistos.add(el);
    const r = el.getBoundingClientRect();
    if (r.right < 0 || r.bottom < 0 || r.left > W || r.top > H) continue;
    const px = parseFloat(getComputedStyle(el).fontSize);
    if (px < 9) out.letra.push(`${el.parentElement ? nombre(el.parentElement) + ' > ' : ''}${nombre(el)} ${px.toFixed(1)} px «${n.nodeValue.trim().slice(0, 24)}»`);
    else if (!enLista(el) && (r.left < -2 || r.right > W + 2 || r.top < -2 || r.bottom > H + 2)) out.fuera.push(`texto ${nombre(el)} «${n.nodeValue.trim().slice(0, 24)}» ${Math.round(r.left)},${Math.round(r.top)} ${Math.round(r.width)}×${Math.round(r.height)}`);
  }
  return out;
});
let k = 0, avisos = 0;
const foto = async (que, pausa = 1800) => {
  await espera(pausa);
  const f = path.join(OUT, `${name}_${String(k++).padStart(2, '0')}_${que}.jpg`);
  // la captura sale a 1600 px de ancho como mucho: se lee igual y no pesa megas
  await page.screenshot({ path: f, type: 'jpeg', quality: 84, clip: { x: 0, y: 0, width: D.w, height: D.h, scale: Math.min(1, 1600 / (D.w * D.dpr), 1600 / (D.h * D.dpr)) * 1 } });
  const r = await revisa();
  console.log(`${que.padEnd(10)} ${JSON.stringify(await estado())}`);
  const di = (t, l) => { if (l.length) { avisos += l.length; console.log(`   ${t} (${l.length}): ${[...new Set(l)].slice(0, process.env.LISTA ? 999 : 8).join(' · ')}`); } };
  if (r.desborde) { avisos++; console.log('   la página se desborda (aparecería una barra de desplazamiento)'); }
  di('fuera de la pantalla', r.fuera); di('botones de menos de 40 px', r.pequenos); di('letra de menos de 9 px', r.letra);
};
// tocar el elemento que tiene el foco de la interfaz (como pulsar Intro), o el que diga el selector
const centro = (sel) => page.evaluate((s) => {
  const g = window.__g, el = s ? document.querySelector(s) : g.ui._foco; if (!el) return null;
  const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2];
}, sel || null);
const toca = async (sel) => { const c = await centro(sel); if (!c) { console.log('   no hay nada que tocar' + (sel ? ' en ' + sel : '')); return false; } await page.touchscreen.tap(c[0], c[1]); return true; };

const vertical = D.h > D.w;
await hasta((e) => e.estado === 'portada');
await foto('portada');
if (vertical) {            // en vertical el juego pide girar el dispositivo: basta con ver el aviso
  console.log(`avisos: ${avisos} · errores: ${errs.length}`); for (const x of errs.slice(0, 10)) console.log('  ' + x);
  await browser.close(); process.exit(0);
}
await page.touchscreen.tap(D.w / 2, D.h / 2);
await hasta((e) => e.pantalla === 'menu');
await foto('menu');
if (process.env.PANTALLAS) {
  for (const [que, txt] of [['ajustes', 'Ajustes'], ['clasif', 'Clasificaci'], ['creditos', 'Créditos']]) {
    const ok = await page.evaluate((t) => { const el = [...document.querySelectorAll('.menu-lista [data-f]')].find((e) => e.textContent.includes(t)); if (!el) return null; const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, txt);
    if (!ok) continue;
    await page.touchscreen.tap(ok[0], ok[1]);
    await foto(que);
    await page.evaluate(() => window.__g.ui.atras && window.__g.ui.atras());
    await espera(900);
  }
}
await page.evaluate(() => { const g = window.__g; g.ui.foco(document.querySelector('.menu-lista [data-f]'), { silencio: true }); });
await toca();                                            // primera opción del menú
await foto('circuito');
await toca();                                            // el sitio elegido
await foto('recorrido');
await toca();                                            // y su recorrido
await foto('coche');
await toca();
await foto('salida');
await toca();
await hasta((x) => x.pantalla === 'hud' && x.sesion && x.sesion !== 'carga', 120);
await hasta((x) => x.sesion === 'carrera', 30);
// conducir con el dedo: pedal del gas pulsado y un toque de volante
const gas = await centro('[data-ctl="gas"]');
if (gas) {
  await page.touchscreen.touchStart(gas[0], gas[1]);
  await espera(5000);
  await foto('carrera', 0);
  await page.touchscreen.touchEnd();
  const v = await page.evaluate(() => Math.round(window.__g.session.veh.kmh));
  console.log(`   con el pedal táctil pulsado 5 s: ${v} km/h`);
} else { console.log('   no hay pedal táctil'); await foto('carrera', 5000); }
await toca('.tc[aria-label="Pausa"]');
await foto('pausa');
console.log(`avisos: ${avisos} · errores: ${errs.length}`);
for (const x of errs.slice(0, 10)) console.log('  ' + x);
await browser.close();
