// El sol en la pintura (brilloSol en src/game/carModel.js y la calle pintada de src/game/reflejos.js): con el sol bajo y de
// cara, el techo de un coche negro salía blanco desde la persecución, en todas las calidades. Pone el Urbano negro en una
// calle despejada, mirando al sol de la tarde, y mide en la imagen cuánto del techo sale quemado y lo claro que queda; y
// de noche, que la carrocería no sea una silueta (en media y baja, el reflejo no llevaba farolas).
//   node tools/test/brillo.mjs [high,medium,low]        (medio minuto; BASE=url para otra versión)
// Capturas en tools/test/capturas/brillo_<calidad>_<hora>.jpg. Necesita el servidor local (8140).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const BASE = process.env.BASE || 'http://127.0.0.1:8140/', CALIDADES = (process.argv[2] || 'high,medium,low').split(',');
// topes: parte del techo quemada (los tres colores por encima de 245) y claridad media (0..255) de día; de noche, lo que
// tiene que poner el reflejo en el techo (la claridad con él menos la que queda sin él)
// (la 0.28: quemado entre 0,5 y 0,73, claridad entre 229 y 250; ahora, 0 y entre 110 y 190; un techo negro tampoco vale)
const TOPE = { quemado: 0.02, claro: 200, oscuro: 60, noche: 1.5 };
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let fallos = 0;
const di = (ok, t) => { console.log((ok ? '  bien  ' : '  FALLA ') + t); if (!ok) fallos++; };

async function mide(q, hora) {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--mute-audio', '--window-size=1280,720', ...GL_ARGS] });
  try {
    const p = await b.newPage();
    await p.setViewport({ width: 1280, height: 720 });
    await p.goto(`${BASE}?q=${q}&directo=contrarreloj&circuito=colomeres&coche=urbano&hora=${hora}&sw=0&pr=1`, { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__g && window.__g.session && window.__g.session.state === 'carrera', { timeout: 60000, polling: 300 });
    await p.addStyleTag({ content: 'body>*:not(canvas):not(:has(canvas)){visibility:hidden!important}' });
    // sin casas ni árboles que tapen el sol (de noche se quedan: dan las farolas); el coche, de cara al sol; y la cámara
    // de la persecución lejana, puesta a mano donde el mundo reparte la cámara
    await p.evaluate((hora) => {
      const g = window.__g, W = g.world, v = g.session.me.veh, d = W.atmo.sunDir;
      if (hora !== 'noche') for (const k of ['buildings', 'trees', 'props', 'cars']) { const o = W[k] && (W[k].group || W[k].mesh); if (o) o.visible = false; }
      const L = Math.hypot(d.x, d.z), f = [d.x / L, d.z / L];
      if (hora !== 'noche') v.quat.setFromAxisAngle({ x: 0, y: 1, z: 0 }, Math.atan2(-f[1], f[0]));
      else { const h = v.heading ?? v.yaw ?? v.h; f[0] = Math.cos(h); f[1] = Math.sin(h); }
      v.vel.set(0, 0, 0);
      const en = (a, l, u) => [v.pos.x + f[0] * a - f[1] * l, v.pos.y + u, v.pos.z + f[1] * a + f[0] * l];
      window.__en = en;
      const u = W.update.bind(W);
      W.update = (c, dt, t) => { c.position.set(...en(-6.6, 0, 2.35)); c.up.set(0, 1, 0); c.lookAt(...en(1.2, 0, 0.75)); c.fov = 46; c.updateProjectionMatrix(); c.updateMatrixWorld(); u(c, dt, t, null); };
    }, hora);
    await espera(4);
    fs.writeFileSync(path.join(OUT, `brillo_${q}_${hora}.jpg`), await p.screenshot({ type: 'jpeg', quality: 88 }));
    const r = await techo(p);
    if (hora !== 'noche') return r;
    await p.evaluate(() => { const e = window.__g.session.me.model.env; e.pintura = 0; e._set(null); });
    await espera(0.5);
    return { ...r, sin: (await techo(p)).claro };
  } finally { await b.close(); }
}
// lo que ocupa el techo en la imagen (un rectángulo del coche, en metros desde el centro del chasis), y cómo sale
async function techo(p) {
  const foto = await p.screenshot({ type: 'png', encoding: 'base64' });
  return await p.evaluate(async (foto) => {
    const g = window.__g, c = g.camera, V = g.camera.position.constructor;
    const caja = [[-0.9, -0.4, 0.93], [-0.9, 0.4, 0.93], [0.1, 0.4, 0.95], [0.1, -0.4, 0.95]];
    const pts = caja.map((q) => { const v = new V(...window.__en(...q)).project(c); return [(v.x + 1) * 640, (1 - v.y) * 360]; });
    const im = await createImageBitmap(await (await fetch('data:image/png;base64,' + foto)).blob()), k = new OffscreenCanvas(1280, 720).getContext('2d');
    k.drawImage(im, 0, 0);
    const D = k.getImageData(0, 0, 1280, 720).data, dentro = (x, y) => { let s = 0; for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4], z = Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])); if (s && z && z !== s) return false; s = s || z; } return true; };
    let n = 0, quemado = 0, claro = 0;
    for (let y = 0; y < 720; y++) for (let x = 0; x < 1280; x++) if (dentro(x, y)) {
      const i = (y * 1280 + x) * 4;
      n++; claro += D[i] * 0.2126 + D[i + 1] * 0.7152 + D[i + 2] * 0.0722;
      if (Math.min(D[i], D[i + 1], D[i + 2]) > 245) quemado++;
    }
    return { n, quemado: quemado / n, claro: claro / n };
  }, foto);
}

// (de tres en tres, para no cargar la gráfica)
const casos = [...CALIDADES.map((q) => [q, 'tarde']), ...CALIDADES.filter((q) => q === 'medium' || q === 'low').map((q) => [q, 'noche'])], res = [];
for (let i = 0; i < casos.length; i += 3) res.push(...await Promise.all(casos.slice(i, i + 3).map(([q, h]) => mide(q, h))));
casos.forEach(([q, h], i) => {
  const r = res[i];
  if (h === 'tarde') di(r.n > 2000 && r.quemado <= TOPE.quemado && r.claro <= TOPE.claro && r.claro >= TOPE.oscuro, `${q}, sol de cara: techo quemado ${(r.quemado * 100).toFixed(1)} % (como mucho ${TOPE.quemado * 100}), claridad ${r.claro.toFixed(0)} (entre ${TOPE.oscuro} y ${TOPE.claro}), ${r.n} píxeles`);
  else di(r.n > 2000 && r.claro - r.sin >= TOPE.noche, `${q}, de noche: el techo refleja la calle alumbrada, claridad ${r.claro.toFixed(1)} y ${r.sin.toFixed(1)} sin el reflejo (al menos ${TOPE.noche} de diferencia)`);
});
console.log(fallos ? `${fallos} fallos` : 'brillo: bien');
process.exit(fallos ? 1 : 0);
