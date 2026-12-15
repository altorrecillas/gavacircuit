// Los cristales del coche que se conduce, vistos desde fuera: por cada coche y cada hora da una vuelta alrededor con la
// cámara y cuenta los píxeles de la imagen HDR que no son un número o son infinitos (en pantalla, puntos negros con un
// halo blanco alrededor: los bordes del interior a través de la luna). Tiene que haber cero.
//   node tools/test/luna.mjs [nombre=luna] [coches=urbano,rambla,garraf,marina]       Q=high HORAS=tarde,noche MODO=libre
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [name = 'luna', lista = 'urbano,rambla,garraf,marina'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const W = 1600, H = 900, espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let malos = 0; const errs = [];
for (const coche of lista.split(',')) for (const hora of (process.env.HORAS || 'tarde,noche').split(',')) {
  const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', `--window-size=${W},${H}`, ...GL_ARGS] });
  const page = await browser.newPage();
  await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });
  page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 300)));
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/ERR_CONNECTION_REFUSED/.test(t)) errs.push(t.slice(0, 300)); });
  await page.goto(`${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=${process.env.MODO || 'libre'}&coche=${coche}&hora=${hora}&q=${process.env.Q || 'high'}`, { waitUntil: 'domcontentloaded' });
  for (let i = 0; i < 240; i++) { await espera(0.5); if (await page.evaluate(() => { const g = window.__g, c = g && g.session && g.session.cabina; return !!(c && c.ready && g.state === 'juego'); }).catch(() => false)) break; }
  await espera(5);
  // se cuenta justo después de dibujar la escena y antes del paso final; la cámara da la vuelta al coche
  const r = await page.evaluate(async () => {
    const g = window.__g, v = g.session.veh, post = g.post || g.rig.post || g.world.post, R = g.renderer, out = [];
    if (!post) return { falta: 'post', hay: Object.keys(g).join() };
    const fin = post.finish.bind(post), tick = () => new Promise((res) => requestAnimationFrame(res));
    const cam = g.camera, upd = g.rig.follow.bind(g.rig);
    let ang = 0, alto = 1.6, dist = 4.2, cuenta = null;
    g.rig.follow = (...a) => { upd(...a); const h = v.heading + ang; cam.position.set(v.pos.x + Math.cos(h) * dist, v.pos.y + alto, v.pos.z + Math.sin(h) * dist); cam.lookAt(v.pos.x, v.pos.y + 0.45, v.pos.z); cam.updateMatrixWorld(); };
    post.finish = () => {
      if (cuenta) {
        const w = post.w, hh = post.h, buf = new Uint16Array(w * hh * 4); let n = 0, rojo = 0;
        R.readRenderTargetPixels(post.rt, 0, 0, w, hh, buf);
        for (let i = 0; i < buf.length; i += 4) if ((buf[i] & 0x7c00) === 0x7c00 || (buf[i + 1] & 0x7c00) === 0x7c00 || (buf[i + 2] & 0x7c00) === 0x7c00) n++; else if (buf[i] & 0x8000 && buf[i] !== 0x8000) rojo++;
        const c = cuenta; cuenta = null; c({ n, negativos: rojo });
      }
      fin();
    };
    for (const a of [Math.PI, Math.PI * 0.85, Math.PI * 0.5, 0, -0.4, -Math.PI * 0.5]) for (const y of [0.9, 1.6]) {
      ang = a; alto = y; await tick(); await tick(); await tick();
      const c = await new Promise((res) => { cuenta = res; });
      out.push({ ang: Math.round(a * 57.3), alto: y, ...c });
    }
    window.__vista = async (a, y, d) => { ang = a; alto = y; dist = d; for (let i = 0; i < 12; i++) await tick(); };
    return { out };
  });
  for (const [lado, a, y, d] of [['detras', Math.PI * 0.97, 1.35, 3.6], ['delante', 0.12, 1.1, 3.8]]) {
    await page.evaluate((...v) => window.__vista && window.__vista(...v), a, y, d);
    await page.screenshot({ path: path.join(OUT, `${name}_${coche}_${hora}_${lado}.jpg`), type: 'jpeg', quality: 92, clip: { x: 400, y: 150, width: 800, height: 600 } });
  }
  const n = r.out ? r.out.reduce((s, x) => s + x.n, 0) : NaN;
  if (!(n === 0)) malos++;
  console.log(`${n === 0 ? 'ok   ' : 'FALLA'} ${coche} ${hora}: ${n} píxeles sin valor en 12 vistas`, r.out ? r.out.filter((x) => x.n).map((x) => `${x.ang}°/${x.alto}m: ${x.n}`).join('  ') : JSON.stringify(r));
  await browser.close();
}
console.log(`errores: ${errs.length}`); for (const e of errs.slice(0, 8)) console.log('  ' + e);
console.log(malos ? `${malos} fallos` : 'todo bien');
process.exit(malos || errs.length ? 1 : 0);
