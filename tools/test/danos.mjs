// Daños de los coches (src/game/danos.js): corre una carrera con el piloto automático y, al poco de la salida, provoca
// golpes de verdad (la física del juego, sin atajos): alcanza por detrás a un rival, otro le embiste de lado, choca de
// frente contra la pared más cercana, da marcha atrás contra otra y roza un muro de lado. Saca capturas del coche desde
// varios lados antes y después (y desde dentro, por el parabrisas), comprueba lo que ha quedado apuntado (zonas, faros,
// cristales, piezas sueltas), mide lo que cuesta (ms por fotograma, llamadas de dibujo) y, al acabar la carrera, abre
// la repetición para ver que los daños salen como pasaron (antes del golpe, sano; después, roto) y que al salir vuelven
// los de la carrera.
// Capturas en tools/test/capturas/danos_<qué>[_movil].jpg.
//   flock /tmp/claude-1000/gc-pruebas.lock nice -n 15 node tools/test/danos.mjs [coche=urbano]
//   MOVIL=1: pantalla de teléfono (844×390 ×3, calidad media) · Q=low|medium|high · REP=0: sin repetición · BASE=url
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [coche = 'urbano'] = process.argv.slice(2);
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const MOVIL = !!process.env.MOVIL, Q = process.env.Q || 'medium', REP = process.env.REP !== '0';
const sufijo = (MOVIL ? '_movil' : '') + (Q !== 'medium' ? '_' + Q : '');
const vp = MOVIL ? { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { width: 1280, height: 720, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.stack || e.message || e).slice(0, 600)));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(m.text())) errores.push(m.text().slice(0, 600)); });
await page.setViewport(vp);
const url = `${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=carrera&circuito=cantintorer&vueltas=1&rivales=3&auto=1&q=${Q}&coche=${coche}`;
await page.goto(url, { waitUntil: 'domcontentloaded' });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const t0 = Date.now();
await page.waitForFunction(() => { const s = window.__g && window.__g.session; return s && s.state === 'carrera' && s.race.t > 1.5; }, { timeout: 900000, polling: 300 });
console.log(`danos (${coche}, ${Q}${MOVIL ? ', móvil' : ''}): en carrera a los ${((Date.now() - t0) / 1000).toFixed(0)} s`);

// ---- utilidades dentro de la página
await page.evaluate(() => {
  const g = window.__g, T = (window.__t = {});
  T.s = () => g.session;
  T.D = () => g.session.danos;
  T.yo = () => g.session.me;
  T.rivales = () => g.session.entries.filter((e) => !e.player);
  // la cámara quieta mirando al coche e desde (ángulo respecto a su morro, distancia, altura)
  T.mira = (e, ang, dist, alto, fov = 38) => {
    const m = e.model.group, h = e.veh.heading, a = h + ang, c = g.camera;
    const L = e.veh.spec.hl, st = g.world.statics;
    // si algo tapa (una valla, un árbol), más cerca
    let d = dist;
    for (; d > 2.6; d -= 0.4) if (st.sweep(m.position.x, m.position.z, m.position.x + Math.cos(a) * d, m.position.z + Math.sin(a) * d, m.position.y + 0.2, m.position.y + alto, true) >= 1) break;
    c.position.set(m.position.x + Math.cos(a) * d, m.position.y + alto, m.position.z + Math.sin(a) * d);
    c.up.set(0, 1, 0);
    c.lookAt(m.position.x + Math.cos(h) * L * 0.08, m.position.y + 0.62, m.position.z + Math.sin(h) * L * 0.08);
    c.fov = fov; c.near = 0.1; c.updateProjectionMatrix();
  };
  // pone al coche e en (x, z) mirando a h con velocidad v (m/s, en su eje) y lateral vl
  T.pon = (e, x, z, h, v = 0, vl = 0) => {
    const veh = e.veh; veh.place(x, z, h);
    veh.vel.set(Math.cos(h) * v - Math.sin(h) * vl, 0, Math.sin(h) * v + Math.cos(h) * vl);
    veh.speed = Math.abs(v); veh.gear = v < 0 ? 1 : 3; veh.rpm = 4000;
  };
  // la pared más cercana desde (x, z), a la altura de los coches: { d, ang, x, z }
  T.pared = (x, z, y, min = 5, max = 35) => {
    const st = g.world.statics; let best = null;
    for (let k = 0; k < 48; k++) {
      const a = k / 48 * Math.PI * 2, bx = x + Math.cos(a) * max, bz = z + Math.sin(a) * max;
      const t = st.sweep(x, z, bx, bz, y - 0.2, y + 0.4, false), d = t * max;
      if (t < 1 && d > min && (!best || d < best.d)) best = { d, ang: a, x: x + Math.cos(a) * d, z: z + Math.sin(a) * d };
    }
    return best;
  };
  T.estado = (e) => {
    const d = e.model.danos, c = T.D().coches.find((x) => x.e === e);
    return { zonas: { morro: +d.morro.toFixed(2), trasera: +d.trasera.toFixed(2), izq: +d.izq.toFixed(2), der: +d.der.toFixed(2), techo: +d.techo.toFixed(2) },
      faros: d.farosRotos.slice(), pilotos: d.pilotosRotos.slice(), cristales: d.cristales.slice(), piezas: Object.keys(d.piezas).filter((k) => d.piezas[k]),
      abolladuras: c ? c.abs.length : 0, roce: c ? c.roce.map((r) => +r.k.toFixed(2)) : [], tiro: e.veh.danoTiro, par: e.veh.danoPar, aire: e.veh.danoAire };
  };
  T.eventos = (e) => { const i = g.session.entries.indexOf(e); return T.D().eventos.filter((v) => v.i === i).map((v) => v.k + (v.k === 'g' ? `(${v.kind},${v.e.toFixed(2)})` : '')); };
  // lo que cuesta: tiempos de paso y frame del módulo y del fotograma entero
  const D = T.D(), p0 = D.paso.bind(D), f0 = D.frame.bind(D);
  T.ms = { paso: [], frame: [], fot: [] };
  D.paso = (dt) => { const t = performance.now(); p0(dt); T.ms.paso.push(performance.now() - t); };
  D.frame = (dt) => { const t = performance.now(); f0(dt); T.ms.frame.push(performance.now() - t); };
  let tl = performance.now();
  const tic = () => { const t = performance.now(); T.ms.fot.push(t - tl); tl = t; if (!T.paraTic) requestAnimationFrame(tic); };
  requestAnimationFrame(tic);
  T.mide = () => {
    const q = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length * p)] || 0; };
    const sum = (a) => a.reduce((x, y) => x + y, 0);
    const n = T.ms.fot.length, o = { fot: n, fotMed: q(T.ms.fot, 0.5), fotP95: q(T.ms.fot, 0.95), pasoMed: q(T.ms.paso, 0.5), pasoMax: q(T.ms.paso, 1 - 1e-9), frameMed: q(T.ms.frame, 0.5), frameMax: q(T.ms.frame, 1 - 1e-9), porFot: n ? (sum(T.ms.paso) + sum(T.ms.frame)) / n : 0, llamadas: g.world.stats.calls, tri: g.world.stats.triangles, vuelan: T.D().vuelan.length, trazos: g.fx.trazos.alive };
    T.ms.paso.length = 0; T.ms.frame.length = 0; T.ms.fot.length = 0;
    return o;
  };
  T.ui = (si) => { const u = document.getElementById('ui'); if (u) u.style.opacity = si ? '' : '0'; };
  // un muro largo y recto (fachada o tapia) cerca de (x, z): { p (punto de en medio), t (a lo largo), n (hacia fuera), d, largo }
  T.muro = (x, z, y, rmax = 90) => {
    const st = g.world.statics, q = st.query(x, z, rmax), S = st.seg, ids = q.seg.slice();
    let best = null;
    for (const i of ids) {
      const o = i * 8, k = S[o + 4];
      if (k > 1 || S[o + 6] > y - 0.2 || S[o + 7] < y + 0.8) continue;
      const ax = S[o], az = S[o + 1], bx = S[o + 2], bz = S[o + 3], L = Math.hypot(bx - ax, bz - az);
      if (L < 24) continue;
      const tx = (bx - ax) / L, tz = (bz - az) / L, mx = (ax + bx) / 2, mz = (az + bz) / 2;
      let nx = -tz, nz = tx;
      if ((x - mx) * nx + (z - mz) * nz < 0) { nx = -nx; nz = -nz; }
      // un tramo de 20 m con 9 m libres delante (sin árboles, farolas, coches aparcados ni otras paredes)
      for (let u0 = -L / 2 + 11; u0 <= L / 2 - 11; u0 += 5) {
        let libre = true;
        for (let u = u0 - 10; u <= u0 + 10 && libre; u += 2.5) {
          const px = mx + tx * u, pz = mz + tz * u;
          if (st.sweep(px + nx * 9, pz + nz * 9, px + nx * 0.25, pz + nz * 0.25, y - 0.3, y + 0.8, true) < 1) libre = false;
        }
        if (!libre) continue;
        const px = mx + tx * u0, pz = mz + tz * u0, d = Math.hypot(px - x, pz - z);
        if (!best || d < best.d) best = { p: [px, pz], t: [tx, tz], n: [nx, nz], d, largo: L, kind: k };
      }
    }
    return best;
  };
});
const listo = async () => { for (let k = 0; k < 40; k++) { if (await page.evaluate(() => { const p = window.__g.session.me.veh.pos; return window.__g.world.readyAround(p.x, p.z, 80); })) return; await espera(0.25); } };
const foto = async (nombre, js) => {
  await page.evaluate(js);
  await espera(0.9);
  await page.evaluate(js);
  await espera(0.25);
  await page.screenshot({ path: path.join(OUT, `danos_${nombre}${sufijo}.jpg`), type: 'jpeg', quality: 86 });
};
// de cerca (fov 38) y a la distancia y con el ángulo de la cámara de persecución (pers_, fov 66)
const LADOS = [['delante_izq', -0.75, 5.2, 1.5], ['delante_der', 0.8, 5.2, 1.3], ['detras', Math.PI - 0.55, 5.6, 1.6], ['lado_izq', -Math.PI / 2, 5.4, 1.1], ['lado_der', Math.PI / 2, 5.4, 1.1], ['arriba', 0.35, 4.2, 4.2],
  ['pers_delante_izq', -0.8, 5.6, 2.0, 66], ['pers_detras', Math.PI - 0.35, 5.6, 2.0, 66]];
// sano = true: cada foto, también con los daños apagados en el mismo instante y desde el mismo sitio (_sano): lo que
// cambia entre las dos es solo lo que ponen los daños (el resto, la pintura con sus reflejos, es del coche)
const rondaFotos = async (cuando, lados = LADOS, sano = false) => {
  await page.evaluate(() => { window.__t.s().paused = true; window.__t.ui(false); });
  await listo();
  for (const [n, a, d, h, fov = 38] of lados) {
    const js = `window.__t.mira(window.__t.yo(), ${a}, ${d}, ${h}, ${fov})`;
    await foto(`${cuando}_${n}`, js);
    if (sano) {
      await page.evaluate(() => { const K = window.__t.yo().model.danoU.uDanoK.value; window.__t.K = K.clone(); K.set(0, 0, 0, 0); });
      await foto(`${cuando}_${n}_sano`, js);
      await page.evaluate(() => window.__t.yo().model.danoU.uDanoK.value.copy(window.__t.K));
    }
  }
  await page.evaluate(() => window.__t.ui(true));
};

// ---- 1) antes: el coche sano (y lo que cuesta sin daños)
await espera(2);
const costeAntes = await page.evaluate(() => window.__t.mide());
await rondaFotos('antes', MOVIL ? LADOS.slice(0, 2) : LADOS.slice(0, 3));

// ---- 2) los golpes
const golpe = async (nombre, js, seg = 0.9) => {
  await page.evaluate(js);
  await page.evaluate(() => { window.__t.s().paused = false; });
  await espera(seg);
  const r = await page.evaluate(() => ({ yo: window.__t.estado(window.__t.yo()), ev: window.__t.eventos(window.__t.yo()) }));
  console.log(`  ${nombre}: ${r.ev.slice(-6).join(' ')} → ${JSON.stringify(r.yo.zonas)}`);
  return r;
};
// a) por detrás contra un rival parado (5,5 m delante, a 26 m/s)
const g1 = await golpe('alcance a un rival', `(() => { const T = window.__t, yo = T.yo(), r = T.rivales()[0], v = yo.veh, h = v.heading;
  T.pon(r, v.pos.x + Math.cos(h) * 6.5, v.pos.z + Math.sin(h) * 6.5, h, 0); T.pon(yo, v.pos.x, v.pos.z, h, 26); })()`);
const rivalTrasera = await page.evaluate(() => window.__t.estado(window.__t.rivales()[0]).zonas.trasera);
if (!(g1.yo.zonas.morro > 0.15)) fallo(`el alcance no ha abollado el morro (${g1.yo.zonas.morro})`);
if (!(rivalTrasera > 0.15)) fallo(`al rival alcanzado no se le ha abollado la trasera (${rivalTrasera})`);
// b) un rival le embiste por la izquierda (a 17 m/s)
const g2 = await golpe('embestida por la izquierda', `(() => { const T = window.__t, yo = T.yo(), r = T.rivales()[1], v = yo.veh, h = v.heading;
  // (el rival del alcance, lejos: que no esté en medio)
  const r0 = T.rivales()[0]; T.pon(r0, v.pos.x - Math.cos(h) * 25, v.pos.z - Math.sin(h) * 25, h, 0);
  T.pon(yo, v.pos.x + Math.cos(h) * 8, v.pos.z + Math.sin(h) * 8, h, 0);
  const x = v.pos.x + Math.sin(h) * 3.4 - Math.cos(h) * 0.3, z = v.pos.z - Math.cos(h) * 3.4 - Math.sin(h) * 0.3; T.pon(r, x, z, h + 1.4, 21);
  // (su piloto automático lo apartaría: durante el golpe, recto y a fondo)
  const d = r.driver, c0 = d.control; d.control = () => ({ throttle: 1, brake: 0, steer: 0, handbrake: false, nitro: false });
  setTimeout(() => { d.control = c0; }, 700); })()`);
if (!(g2.yo.zonas.izq > 0.1)) fallo(`la embestida no ha abollado el lado izquierdo (${g2.yo.zonas.izq})`);
// c) de frente contra un muro (fachada o tapia larga, a 22 m/s), d) marcha atrás contra él (a 13 m/s) y e) rozándolo
const muro = await page.evaluate(() => { const v = window.__t.yo().veh; return window.__t.muro(v.pos.x, v.pos.z, v.pos.y); });
if (!muro) fallo('no hay ningún muro largo cerca');
else {
  const M = JSON.stringify(muro);
  await golpe(`de frente contra un muro (tipo ${muro.kind}, ${muro.largo.toFixed(0)} m, a ${muro.d.toFixed(0)} m)`, `(() => { const T = window.__t, yo = T.yo(), m = ${M};
    T.pon(yo, m.p[0] + m.n[0] * 7 - m.t[0] * 5, m.p[1] + m.n[1] * 7 - m.t[1] * 5, Math.atan2(-m.n[1], -m.n[0]), 22); })()`, 1.2);
  const g4 = await golpe('marcha atrás contra el muro', `(() => { const T = window.__t, yo = T.yo(), m = ${M};
    T.pon(yo, m.p[0] + m.n[0] * 6.5 + m.t[0] * 3, m.p[1] + m.n[1] * 6.5 + m.t[1] * 3, Math.atan2(m.n[1], m.n[0]), -13); })()`, 1.2);
  if (!(g4.yo.zonas.trasera > 0.1)) fallo(`la marcha atrás no ha abollado la trasera (${g4.yo.zonas.trasera})`);
  // rozando el muro con el lado derecho, deprisa: chispas (foto en pleno roce, de cerca) y rayones
  await page.evaluate((m) => {
    const T = window.__t, yo = T.yo();
    // a lo largo del muro, con el muro a la derecha: derecha = (-sin h, cos h) = -n
    let tx = m.t[0], tz = m.t[1];
    if (-tz * -m.n[0] + tx * -m.n[1] < 0) { tx = -tx; tz = -tz; }
    // un poco girado hacia el muro, para que siga apretando contra él
    const h0 = Math.atan2(tz, tx), hw = yo.veh.spec.hw, h = h0 + 0.06 * Math.sign(-Math.sin(h0) * -m.n[0] + Math.cos(h0) * -m.n[1]);
    T.pon(yo, m.p[0] + m.n[0] * (hw + 0.25) - tx * 12, m.p[1] + m.n[1] * (hw + 0.25) - tz * 12, h, 22, 2.5);
    // el piloto automático lo apartaría del muro: mientras dura el roce, gas y el volante un poco hacia el muro
    const au = T.s().auto; window.__autoCtl = au.control;
    window.__tRoce = T.s().race.t;
    au.control = () => ({ throttle: 0.85, brake: 0, steer: 0.1, handbrake: false, nitro: false });
    T.s().paused = false;
  }, muro);
  for (let k = 0; k < 6; k++) {
    await espera(0.12);
    // la cámara, por detrás y a la izquierda, para ver el lado que roza contra el muro
    await page.evaluate((k) => { const T = window.__t, yo = T.yo(); T.s().paused = true; T.ui(false); if (k < 3) T.mira(yo, Math.PI + 0.35, 6.5, 2.6, 50); else T.mira(yo, -0.5, 6, 1.9, 50); }, k);
    if (k === 2 || k === 4) { await espera(0.25); await page.screenshot({ path: path.join(OUT, `danos_roce${k === 2 ? '' : '_delante'}${sufijo}.jpg`), type: 'jpeg', quality: 86 }); }
    await page.evaluate(() => { const T = window.__t; T.ui(true); T.s().paused = false; });
  }
  // 1,2 s de juego, no de reloj: con la máquina cargada pasaba medio segundo de juego y el coche casi no llegaba a rozar
  await page.waitForFunction(() => window.__g.session.race.t - window.__tRoce > 1.2, { timeout: 60000, polling: 50 });
  await page.evaluate(() => { window.__t.s().auto.control = window.__autoCtl; });
  const r = await page.evaluate(() => ({ yo: window.__t.estado(window.__t.yo()), trazos: window.__g.fx.trazos.alive }));
  console.log(`  roce por la derecha: rayones ${JSON.stringify(r.yo.roce)}, chispas vivas ${r.trazos}`);
  if (process.env.DEBUG) console.log(await page.evaluate(() => JSON.stringify(window.__t.D().eventos.filter((e) => e.k === 'r' && e.i === window.__g.session.entries.indexOf(window.__t.yo())).slice(-8).map((e) => [e.lado, +e.inc.toFixed(3), +e.lx.toFixed(2), +e.lz.toFixed(2), +e.uz.toFixed(2)]))));
  if (!(r.yo.roce[1] > 0.1)) fallo(`el roce no ha rayado el lado derecho (${r.yo.roce[1]})`);
}
await espera(0.6);
const despues = await page.evaluate(() => window.__t.estado(window.__t.yo()));
console.log(`  después: ${JSON.stringify(despues)}`);
if (!despues.faros.some(Boolean)) fallo('ningún faro roto tras el alcance y el choque de frente');
if (!despues.piezas.length) fallo('no se ha soltado ninguna pieza');
if (despues.abolladuras < 3) fallo(`pocas abolladuras (${despues.abolladuras})`);
const vuelan = await page.evaluate(() => window.__t.D().vuelan.map((o) => ({ n: o.pz.grupo.name, y: +o.pos.y.toFixed(2), quieto: o.quieto > 0 })));
console.log(`  piezas por el suelo: ${vuelan.map((o) => o.n.replace('pieza_', '') + (o.quieto ? '' : ' (en el aire)')).join(', ') || '—'}`);
if (Q === 'low' && vuelan.length) fallo(`en calidad baja no debería haber piezas sueltas (${vuelan.length})`);
if (Q !== 'low' && !vuelan.length) fallo('no ha salido volando ninguna pieza');
// las piezas, posadas en el suelo (no hundidas ni flotando)
await espera(2.5);
const posadas = await page.evaluate(() => window.__t.D().vuelan.map((o) => { const g = window.__g.ground.height(o.pos.x, o.pos.z), lo = window.__t.D()._bajo(o, o.pz.grupo.quaternion); return +(o.pos.y + lo - g).toFixed(3); }));
if (posadas.some((d) => Math.abs(d) > 0.08)) fallo(`piezas que no tocan el suelo: ${posadas.join(', ')}`);
// el coche, en la pista otra vez, para las fotos y para acabar la carrera
await page.evaluate(() => { window.__t.s().resetPlayer(); });
await espera(1.2);
const costeDespues = await page.evaluate(() => window.__t.mide());
await rondaFotos('despues', MOVIL ? [LADOS[0], LADOS[1], LADOS[2], LADOS[6]] : LADOS, !MOVIL);
// llamadas de dibujo con la misma vista (la última foto, parado): con las piezas sueltas, sin ellas y con los daños
// apagados (las abolladuras, rayones, grietas y luces rotas no añaden ninguna: van en los sombreadores de siempre)
const llamadas = await page.evaluate(async () => {
  const T = window.__t, g = window.__g, D = T.D(), fr = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  T.ui(false);
  await fr(); const con = g.world.stats.calls;
  for (const o of D.vuelan) o.pz.grupo.visible = false;
  await fr(); const sin = g.world.stats.calls;
  for (const c of D.coches) c.m.danoActivo(false);
  await fr(); const apagados = g.world.stats.calls;
  for (const c of D.coches) c.m.danoActivo(true);
  for (const o of D.vuelan) o.pz.grupo.visible = true;
  T.ui(true);
  return { con, sin, apagados, piezas: D.vuelan.length };
});
console.log(`  llamadas de dibujo (misma vista): ${llamadas.con} con ${llamadas.piezas} piezas sueltas, ${llamadas.sin} sin ellas, ${llamadas.apagados} con los daños apagados`);
if (llamadas.sin !== llamadas.apagados) fallo(`los daños de la carrocería añaden llamadas de dibujo (${llamadas.sin} frente a ${llamadas.apagados})`);
// las piezas sueltas, de cerca
const pz = await page.evaluate(() => { const o = window.__t.D().vuelan[0]; return o ? { x: o.pos.x, y: o.pos.y, z: o.pos.z } : null; });
if (pz && !MOVIL) await foto('pieza', `(() => { const c = window.__g.camera; c.position.set(${pz.x} + 2.2, ${pz.y} + 1.4, ${pz.z} + 2.2); c.lookAt(${pz.x}, ${pz.y}, ${pz.z}); c.fov = 40; c.updateProjectionMatrix(); })()`);
// desde dentro: el parabrisas
await page.evaluate(() => { const g = window.__g; g.rig.setMode(4); g.rig.snap = true; g.rig.mira.yaw = 0; g.rig.mira.pitch = 0; window.__t.s().paused = false; });
await espera(1.2);
await page.evaluate(() => { window.__t.s().paused = true; window.__t.ui(false); });
await espera(0.6);
await page.screenshot({ path: path.join(OUT, `danos_dentro${sufijo}.jpg`), type: 'jpeg', quality: 86 });
await page.evaluate(() => { const g = window.__g; window.__t.ui(true); g.rig.setMode(0); g.rig.snap = true; window.__t.s().paused = false; });
// las chispas de un roce, de cerca: el coche en marcha con un roce seguido por la derecha (solo las chispas, sin
// física: fx.scrape en el morro derecho, cada fotograma), una foto con la cámara de persecución y otra, parado todo,
// desde detrás a la derecha, donde salen
await page.evaluate(() => {
  const g = window.__g, T = window.__t, v = T.yo().veh;
  T.ui(false); T.chis = true;
  const paso = () => {
    if (!T.chis) return;
    const h = v.heading, rx = -Math.sin(h), rz = Math.cos(h), fx = Math.cos(h), fz = Math.sin(h), W = v.spec.hw, L = v.spec.hl;
    if (v.speed > 3) g.fx.scrape(v.pos.x + rx * (W + 0.02) + fx * L * 0.45, v.pos.y + 0.32, v.pos.z + rz * (W + 0.02) + fz * L * 0.45, v.vel.x, v.vel.z, 1, -rx, -rz);
    requestAnimationFrame(paso);
  };
  requestAnimationFrame(paso);
});
await espera(2.5);
await page.screenshot({ path: path.join(OUT, `danos_chispas_pers${sufijo}.jpg`), type: 'jpeg', quality: 86 });
await page.evaluate(() => { const T = window.__t; T.chis = false; T.s().paused = true; T.mira(T.yo(), Math.PI / 2 + 0.6, 4.6, 1.0, 50); });
await espera(0.3);
await page.evaluate(() => { const T = window.__t; T.mira(T.yo(), Math.PI / 2 + 0.6, 4.6, 1.0, 50); });
await page.screenshot({ path: path.join(OUT, `danos_chispas${sufijo}.jpg`), type: 'jpeg', quality: 86 });
await page.evaluate(() => { const g = window.__g; window.__t.ui(true); g.rig.setMode(0); g.rig.snap = true; window.__t.s().paused = false; });

// ---- 3) lo que cuesta
await espera(3);
const coste = await page.evaluate(() => window.__t.mide());
const f = (o) => `fotograma ${o.fotMed.toFixed(1)} ms (p95 ${o.fotP95.toFixed(1)}), daños ${o.porFot.toFixed(3)} ms por fotograma (paso ${o.pasoMed.toFixed(3)}/${o.pasoMax.toFixed(2)} ms, frame ${o.frameMed.toFixed(3)}/${o.frameMax.toFixed(2)} ms), ${o.llamadas} llamadas, ${(o.tri / 1000).toFixed(0)}k triángulos, ${o.vuelan} piezas, ${o.trazos} chispas`;
console.log(`  coste sin daños: ${f(costeAntes)}`);
console.log(`  coste con daños: ${f(coste)}`);
if (coste.porFot > 0.6) fallo(`los daños cuestan demasiado: ${coste.porFot.toFixed(2)} ms por fotograma`);
void costeDespues;

// ---- 4) el ajuste: con efecto el coche lo nota; desactivados, todo como nuevo
const efecto = await page.evaluate(async () => {
  const g = window.__g, T = window.__t, st = g.settings, antes = st.get('danos');
  st.set('danos', 'efecto'); T.D()._ajuste();
  const e = T.estado(T.yo());
  st.set('danos', antes); T.D()._ajuste();
  const v = T.estado(T.yo());
  return { e, v };
});
console.log(`  con efecto: tiro ${(efecto.e.tiro * 1000).toFixed(2)} mrad, par ×${efecto.e.par.toFixed(3)}, aire ×${efecto.e.aire.toFixed(3)} · visuales: par ×${efecto.v.par}`);
if (!(efecto.e.par < 1 && efecto.e.par >= 0.85 - 1e-6 && efecto.e.aire > 1)) fallo('«Con efecto» no cambia el coche (o lo cambia más de un 15 %)');
if (efecto.v.par !== 1 || efecto.v.tiro !== 0) fallo('«Visuales» deja el coche tocado');

// ---- 5) la repetición
if (REP) {
  await page.evaluate(() => { window.__t.paraTic = true; });
  await page.waitForFunction(() => window.__g.state === 'resultado', { timeout: 1800000, polling: 1000 });
  console.log(`  resultados a los ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  await espera(1);
  // (los daños se leen en el mismo instante de entrar y de salir: detrás de los resultados la carrera sigue, y un roce de
  // más entre una lectura y otra parecía un fallo de la repetición)
  const vivo = await page.evaluate(() => { const e = window.__t.estado(window.__t.yo()); window.__g.ui.emit('repeticion', { accion: 'ver' }); return e; });
  await page.waitForFunction(() => window.__g.state === 'repeticion' && window.__g.replay, { timeout: 20000, polling: 200 });
  const t1 = await page.evaluate(() => { const D = window.__t.D(), E = D.eventos.filter((e) => e.i === window.__g.session.entries.indexOf(window.__t.yo()) && e.k === 'g'); return E.length ? E[0].t : null; });
  const ir = async (t, pausa = true) => page.evaluate((t, pausa) => { const r = window.__g.replay; r.accion('ir', (t - r.a) / (r.b - r.a)); r.pausa = pausa; r.fin = false; }, t, pausa);
  await ir(t1 - 1.5); await espera(0.6);
  const sano = await page.evaluate(() => window.__t.estado(window.__t.yo()));
  if (sano.abolladuras || sano.piezas.length || sano.faros.some(Boolean)) fallo(`en la repetición, antes del primer golpe el coche ya está roto: ${JSON.stringify(sano)}`);
  // hacia delante, a velocidad normal: el golpe pasa (con sus chispas y sus piezas)
  await ir(t1 - 0.4, false);
  await page.evaluate(() => { window.__g.replay.modo = 'persecucion'; window.__g.replay._corta(); });
  await espera(0.75);
  await page.screenshot({ path: path.join(OUT, `danos_repeticion_golpe${sufijo}.jpg`), type: 'jpeg', quality: 86 });
  await espera(3);
  const roto = await page.evaluate(() => ({ e: window.__t.estado(window.__t.yo()), vuelan: window.__t.D().vuelan.filter((o) => o.rep).length }));
  console.log(`  repetición: antes del golpe ${JSON.stringify(sano.zonas)} · después ${JSON.stringify(roto.e.zonas)}, ${roto.vuelan} piezas sueltas en la repetición`);
  if (!(roto.e.zonas.morro > 0.15)) fallo('en la repetición el golpe no abolla el coche');
  await page.screenshot({ path: path.join(OUT, `danos_repeticion${sufijo}.jpg`), type: 'jpeg', quality: 86 });
  const fuera = await page.evaluate(() => { window.__g.ui.emit('repeticion', { accion: 'salir' }); return { st: window.__g.state, e: window.__t.estado(window.__t.yo()), rep: window.__t.D() ? window.__t.D().vuelan.filter((o) => o.rep).length : -1 }; });
  await espera(0.5);
  if (fuera.st !== 'resultado') fallo('al salir de la repetición no se vuelve a los resultados');
  if (JSON.stringify(fuera.e.zonas) !== JSON.stringify(vivo.zonas) || fuera.e.abolladuras !== vivo.abolladuras || fuera.rep) fallo(`al salir de la repetición los daños no son los de la carrera: ${JSON.stringify(fuera.e.zonas)} / ${JSON.stringify(vivo.zonas)} · abolladuras ${fuera.e.abolladuras} / ${vivo.abolladuras} · piezas de la repetición ${fuera.rep}`);
}

const err = [...new Set(errores)];
if (err.length) { fallo(`${err.length} errores en la consola`); for (const e of err.slice(0, 8)) console.log('    ' + e); }
console.log(mal ? `danos: ${mal} fallos` : 'danos: bien');
await browser.close();
process.exit(mal ? 1 : 0);
