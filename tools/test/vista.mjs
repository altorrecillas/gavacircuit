// Gavá City · la vista despejada: que nada tape el coche que se mira.
//  1. La vuelta de cámara de la presentación (la que da alrededor del coche en la parrilla antes de la cuenta atrás), en
//     cada puesto de salida de cada circuito, con la cámara de verdad (game/camera.js): antes, desde un lado fijo y sin
//     chocar; ahora, desde el lado despejado (faseLibre) y acercándose si algo tapa (orbit con choca). Cuenta el tiempo
//     con un edificio o un muro entre la cámara y el coche, y (para saber) con una copa por medio o con la cámara dentro
//     de una (eso lo resuelven las hojas que se aclaran, world/trees.js).
//  2. Las hojas que se aclaran: la cámara dentro de la copa de un árbol junto a la salida, mirando al coche, con las
//     hojas pintadas de verde puro (uMask): cuánto verde hay alrededor del coche con el aclarado y sin él. Captura las dos.
//
//   node tools/test/vista.mjs [circuito …]      (servidor de desarrollo en BASE o el 8140; sin circuitos, todos)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
import fs from 'node:fs';
import path from 'node:path';
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const OUT = path.resolve('tools/test/capturas'); fs.mkdirSync(OUT, { recursive: true });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let fallos = 0;
const di = (ok, txt) => { console.log((ok ? '  bien  ' : '  FALLA ') + txt); if (!ok) fallos++; };

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource/.test(m.text())) errores.push(m.text()); });
await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
await page.goto(`${BASE}?auto=1&q=high`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__g && window.__g.state === 'portada', { timeout: 600000, polling: 200 });
await espera(1500);
await page.mouse.click(640, 360);
await page.waitForFunction(() => window.__g.state === 'menu', { timeout: 60000, polling: 100 });

// las copas, como elipsoides (radio medido, de la base de la copa a la punta: como las ajusta world/trees.js)
await page.evaluate(() => {
  const T = window.__g.world.trees, D = T.data, st = T.meta.stride, Y = T.y, dims = T.dims, N = T.N;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
  for (let i = 0; i < N; i++) { const x = D[i * st], z = D[i * st + 1]; if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z; }
  const C = 10, W = Math.ceil((x1 - x0) / C) + 1, H = Math.ceil((z1 - z0) / C) + 1;
  const ini = new Int32Array(W * H + 1), cell = new Int32Array(N);
  const cx = new Float32Array(N), cz = new Float32Array(N), R = new Float32Array(N), yc = new Float32Array(N), hy = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const o = i * st, x = D[o], z = D[o + 1], r = D[o + 2], h = D[o + 3], dm = dims[D[o + 4] | 0], y = Y[i];
    let base, top, rad;
    if (dm.y0 > 0.5) { const sx = clamp(r / dm.rc, 0.22, 2.6), hh = h > 0 ? h : dm.h * sx, kk = clamp((hh / sx - (dm.h - dm.y0)) / dm.y0, 0.35, 3.5); base = y + dm.y0 * kk * sx; top = y + (dm.h + dm.y0 * (kk - 1)) * sx; rad = dm.rc * sx; }
    else { const sx = clamp(r / dm.rc, 0.3, 2.0), sy = clamp((h > 0 ? h : dm.h) / dm.h, 0.3, 2.4); base = y; top = y + dm.h * sy; rad = dm.rc * sx; }
    cx[i] = x; cz[i] = z; R[i] = rad; yc[i] = (base + top) / 2; hy[i] = Math.max(0.3, (top - base) / 2);
    const c = Math.floor((x - x0) / C) + Math.floor((z - z0) / C) * W; cell[i] = c; ini[c + 1]++;
  }
  for (let c = 0; c < W * H; c++) ini[c + 1] += ini[c];
  const pos = ini.slice(), ord = new Int32Array(N);
  for (let i = 0; i < N; i++) ord[pos[cell[i]]++] = i;
  const copa = (px, py, pz) => {
    const gx = Math.floor((px - x0) / C), gz = Math.floor((pz - z0) / C);
    for (let j = gz - 1; j <= gz + 1; j++) for (let i = gx - 1; i <= gx + 1; i++) {
      if (i < 0 || j < 0 || i >= W || j >= H) continue;
      const c = i + j * W;
      for (let k = ini[c]; k < ini[c + 1]; k++) { const t = ord[k], dx = (px - cx[t]) / R[t], dz = (pz - cz[t]) / R[t], dy = (py - yc[t]) / hy[t]; if (dx * dx + dy * dy + dz * dz < 0.8) return t + 1; }
    }
    return 0;
  };
  window.__vista = { copa, cx, cz, R, yc, hy };
});

// 1. la vuelta de la presentación, antes y ahora
const ids = process.argv.slice(2).length ? process.argv.slice(2) : await page.evaluate(() => [...window.__g.circuitos].map((c) => c.id));
const r = await page.evaluate((ids) => {
  const g = window.__g, W = g.world, st = W.statics, V = window.__vista, out = [];
  const Rig = g.rig.constructor, Cam = g.camera.constructor;
  const seg = (a, b) => { for (let i = 1; i <= 10; i++) { const t = i / 11 * 0.95; if (V.copa(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)) return true; } return false; };
  for (const id of ids) {
    const T = g.trackOf(id); if (!T) continue;
    const o = { id, n: 0, antes: 0, ahora: 0, peorAntes: 0, peorAhora: 0, copaAhora: 0, dentroAhora: 0 };
    for (const p of T.grid || []) {
      const y = W.heightAt(p.x, p.z), focus = { x: p.x, y, z: p.z }, coche = { x: p.x, y: y + 0.8, z: p.z };
      const rig = new Rig(new Cam(42, 16 / 9, 0.25, 4000), W, g.settings);
      const fase = rig.faseLibre(focus, p.h + 2.4, 0.55 * 2.8, 7.2);
      let a = 0, b = 0, m = 0;
      for (let t = 0; t <= 2.6 + 1e-6; t += 1 / 30) {
        // antes: lado fijo, sin chocar
        const ang = p.h + 2.4 + t * 0.55, x = p.x + Math.cos(ang) * 7.2, z = p.z + Math.sin(ang) * 7.2;
        if (st.blocked(p.x, p.z, x, z, y + 0.9, y + 3)) a++;
        // ahora: la cámara de verdad
        rig.orbit(focus, t, { dist: 7.2, h: 1.7, speed: 0.55, phase: fase, fov: 42, choca: true }, 1 / 30);
        const c = rig.cam.position;
        if (st.blocked(p.x, p.z, c.x, c.z, y + 0.9, y + 3)) b++;
        if (seg(c, coche)) o.copaAhora++;
        if (V.copa(c.x, c.y, c.z)) o.dentroAhora++;
        m++;
      }
      o.n += m; o.antes += a; o.ahora += b; o.peorAntes = Math.max(o.peorAntes, a / m); o.peorAhora = Math.max(o.peorAhora, b / m);
    }
    out.push(o);
  }
  return out;
}, ids);
const pc = (a, b = 1) => (100 * a / Math.max(1e-9, b)).toFixed(1).padStart(5) + ' %';
console.log('vuelta de la presentación: tiempo con un edificio o un muro entre la cámara y el coche (en el peor puesto de salida)');
let N = 0, A = 0, B = 0, CO = 0, DE = 0, peor = 0;
for (const o of r) {
  console.log(`  ${o.id.padEnd(24)} antes ${pc(o.antes, o.n)} (${pc(o.peorAntes)}) · ahora ${pc(o.ahora, o.n)} (${pc(o.peorAhora)}) · copa por medio ${pc(o.copaAhora, o.n)} · cámara en una copa ${pc(o.dentroAhora, o.n)}`);
  N += o.n; A += o.antes; B += o.ahora; CO += o.copaAhora; DE += o.dentroAhora; peor = Math.max(peor, o.peorAhora);
}
console.log(`  ${'todos'.padEnd(24)} antes ${pc(A, N)} · ahora ${pc(B, N)} · copa por medio ${pc(CO, N)} · cámara en una copa ${pc(DE, N)}`);
di(B / N <= 0.005 && peor <= 0.08, `la vuelta de la presentación casi nunca tiene el coche tapado: ${pc(B, N)} del tiempo, ${pc(peor)} en el peor puesto`);

// 2. las hojas que se aclaran: una carrera en un circuito con una copa junto a la salida
const circ = process.env.CIRCUITO || 'cantries-barceloneta';
await page.evaluate((circuito) => { const g = window.__g; g.play({ modo: 'contrarreloj', circuito, coche: g.settings.get('coche'), vueltas: 1, rivales: 0, dificultad: 1, hora: 'mediodia', clima: 'despejado' }); }, circ);
await page.waitForFunction(() => window.__g.session && window.__g.session.state === 'carrera', { timeout: 600000, polling: 200 });
await espera(1500);
const sitio = await page.evaluate(async () => {
  const g = window.__g, s = g.session, V = window.__vista, W = g.world;
  s.paused = true;                                          // (quieto y sin el menú de pausa: la cámara ya no la mueve el juego)
  document.querySelectorAll('.hud, .tactil').forEach((e) => { e.style.visibility = 'hidden'; });
  // la copa más cercana al coche (a 4–12 m) con su centro a 2–7 m del suelo: la cámara, dentro, mirando al coche
  const p = s.me.model.group.position, y = W.heightAt(p.x, p.z);
  let best = -1, bd = 1e9;
  for (let i = 0; i < V.cx.length; i++) {
    const d = Math.hypot(V.cx[i] - p.x, V.cz[i] - p.z); if (d < 4 || d > 12) continue;
    const hc = V.yc[i] - y; if (hc < 2 || hc > 7 || V.R[i] < 1.5) continue;
    if (d < bd) { bd = d; best = i; }
  }
  if (best < 0) return null;
  const cam = g.camera;
  cam.position.set(V.cx[best], V.yc[best], V.cz[best]); cam.lookAt(p.x, y + 0.8, p.z); cam.fov = 60; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  const v = cam.position.clone().set(p.x, y + 0.8, p.z).project(cam);
  return { d: bd, r: V.R[best], h: V.yc[best] - y, sx: (v.x + 1) / 2, sy: (1 - v.y) / 2 };
});
di(!!sitio, sitio ? `cámara dentro de una copa a ${sitio.d.toFixed(1)} m del coche (radio ${sitio.r.toFixed(1)} m, a ${sitio.h.toFixed(1)} m del suelo)` : 'no hay ninguna copa junto a la salida (prueba otro CIRCUITO=)');
if (sitio) {
  const verde = async (nombre) => {
    await espera(600);
    const png = await page.screenshot({ encoding: 'base64' });
    fs.writeFileSync(path.join(OUT, nombre), Buffer.from(png, 'base64'));
    return page.evaluate(async (b64, sx, sy) => {
      const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      const x = c.getContext('2d'); x.drawImage(img, 0, 0);
      const w = Math.round(img.width * 0.07), h = Math.round(img.height * 0.09), x0 = Math.round(sx * img.width - w / 2), y0 = Math.round(sy * img.height - h / 2);
      const d = x.getImageData(Math.max(0, x0), Math.max(0, y0), w, h).data;
      let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i + 1] > 140 && d[i] < 90 && d[i + 2] < 90) n++;
      return n / (d.length / 4);
    }, png, sitio.sx, sitio.sy);
  };
  const T = await page.evaluate(async () => { const m = await import('/src/world/trees.js'); window.__tu = m.treeUniforms; m.treeUniforms.uMask.value = 1; return true; });
  const con = await verde('vista-hojas-con.png');
  await page.evaluate(() => {
    const u = window.__tu;
    Object.defineProperty(u.uNearFade, 'value', { get: () => 0, set: () => {}, configurable: true });
    u.uFocus.value = { x: 0, y: 0, z: 0, w: 0, set() { return this; } };
  });
  const sin = await verde('vista-hojas-sin.png');
  di(T && sin > 0.5 && con < sin * 0.35, `alrededor del coche, hojas: ${pc(sin)} sin aclarar, ${pc(con)} aclaradas (capturas vista-hojas-sin.png y vista-hojas-con.png, las hojas en verde)`);
  // lo que cuesta, aquí dentro de la copa (donde más hojas pasan por el tramado): un dibujo entero, sin posproceso, con
  // la gráfica esperada (mediana de 31), con el aclarado y sin él
  const coste = await page.evaluate((foco) => {
    const g = window.__g, r = g.renderer, gl = r.getContext(), px = new Uint8Array(4), u = window.__tu;
    u.uMask.value = 0;
    const once = () => { const t0 = performance.now(); r.render(g.scene, g.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t0; };
    const med = () => { const a = []; for (let i = 0; i < 31; i++) a.push(once()); a.sort((x, y) => x - y); return a[15]; };
    once(); const sin = med();
    Object.assign(u.uFocus.value, foco); Object.defineProperty(u.uNearFade, 'value', { value: 2.0, writable: true, configurable: true });
    once(); const con = med();
    return { sin: +sin.toFixed(2), con: +con.toFixed(2) };
  }, await page.evaluate(() => { const p = window.__g.session.me.model.group.position; return { x: p.x, y: p.y + 0.8, z: p.z, w: 1.5 }; }));
  console.log(`  (un dibujo con la cámara dentro de la copa: ${coste.con} ms con el aclarado, ${coste.sin} ms sin él)`);
}
di(errores.length === 0, `errores de consola: ${errores.length}${errores.length ? ' · ' + errores.slice(0, 3).join(' | ') : ''}`);
console.log(fallos ? `${fallos} fallos` : 'todo bien');
await browser.close();
process.exit(fallos ? 1 : 0);
