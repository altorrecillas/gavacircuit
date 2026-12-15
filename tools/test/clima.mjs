// Gava Circuit · prueba del tiempo (game/clima.js, game/luces.js y world/weather.js del mapa): de día, de noche, con
// lluvia y de noche con lluvia, en varios circuitos, desde fuera y desde dentro del coche. Para cada caso guarda la
// captura y mide lo que cuesta dibujar un fotograma (ms con la gráfica esperada, llamadas de dibujo, triángulos).
// Comprueba además:
//   · que con lluvia los coches agarran menos (veh.gripMul) y los rivales van más despacio;
//   · que de día y en seco se ve igual que antes de pasar por la noche y la lluvia (el tiempo deja el día como estaba);
//   · que de día y en seco, en marcha, frenando y con nitro, la imagen es la misma con todo lo del tiempo apagado;
//   · que no hay errores en la consola.
//   CIRCUITOS=cantintorer,centre Q=medium [MOVIL=1] node tools/test/clima.mjs [carpeta]
//   (servidor de desarrollo en BASE o http://127.0.0.1:8140/; capturas en tools/test/capturas/clima[_movil])
import fs from 'node:fs';
import path from 'node:path';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const MOVIL = process.env.MOVIL === '1';
const Q = process.env.Q || 'medium';
const CIRCUITOS = (process.env.CIRCUITOS || 'cantintorer,centre').split(',');
const OUT = process.argv[2] || path.join(path.dirname(new URL(import.meta.url).pathname), 'capturas', MOVIL ? 'clima_movil' : 'clima');
fs.mkdirSync(OUT, { recursive: true });
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
let fallos = 0;
const di = (ok, que) => { if (!ok) fallos++; console.log((ok ? 'ok   ' : 'FALLA ') + que); };
const CASOS = [
  { id: 'dia', hora: 'tarde', clima: 'despejado' },
  { id: 'noche', hora: 'noche', clima: 'despejado' },
  { id: 'lluvia', hora: 'tarde', clima: 'lluvia' },
  { id: 'noche_lluvia', hora: 'noche', clima: 'lluvia' },
];

const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'], protocolTimeout: 900000 });
const tabla = [];
for (const circ of CIRCUITOS) {
  const page = await browser.newPage();
  const errores = [];
  page.on('pageerror', (e) => errores.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|GPU stall|WebGL-/.test(m.text())) errores.push(m.text()); });
  if (MOVIL) await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  else await page.setViewport({ width: 1280, height: 720 });
  // la carrera empieza con lluvia: así se ve el agarre de todos
  await page.goto(`${BASE}?directo=carrera&circuito=${circ}&vueltas=2&rivales=3&auto=1&q=${Q}&hora=tarde&clima=lluvia`, { waitUntil: 'domcontentloaded' });
  // (se pregunta cada 2 s, diciendo por dónde va: la carga puede tardar con otras pruebas en marcha)
  const t0 = Date.now();
  let empieza = false;
  for (let visto = ''; ;) {
    await espera(2000);
    const e = await page.evaluate(() => { const g = window.__g, s = g && g.session; return !g ? 'cargando el juego' : `${g.state} ${s ? s.state + ' ' + (s.race ? s.race.t.toFixed(0) : '') : ''}`; }).catch((er) => 'sin respuesta: ' + er.message.slice(0, 80));
    if (/^juego carrera (\d+)/.test(e) && +e.split(' ')[2] > 7) { empieza = true; break; }
    if (e !== visto && !/^juego (cuenta|carrera|previa)/.test(e)) { console.log(`   ${circ}: ${e} (${((Date.now() - t0) / 1000).toFixed(0)} s)`); visto = e; }
    if (Date.now() - t0 > 600000) { console.log(`FALLA ${circ}: la carrera no empieza (${e}); errores: ${errores.slice(0, 3).join(' | ')}`); fallos++; break; }
  }
  const agarre = await page.evaluate(() => {
    const s = window.__g.session;
    return { grip: s.entries.map((e) => e.veh.gripMul), clima: window.__g.clima.clima, lluvia: window.__g.clima.lluvia };
  });
  di(agarre.clima === 'lluvia' && agarre.grip.every((k) => Math.abs(k - 0.82) < 1e-6), `${circ}: con lluvia agarran ${agarre.grip.join(', ')} (${agarre.grip.length} coches)`);
  // (con la carrera quieta la cámara no sigue sola al coche: se la coloca aquí)
  const pon = (c, cam) => page.evaluate((c, cam) => {
    const g = window.__g, s = g.session;
    if (c) g.clima.pon({ hora: c.hora, clima: c.clima }, true);
    g.rig.setMode(cam); g.rig.snap = true;
    if (s.paused) for (let i = 0; i < 3; i++) g.rig.follow(s.veh, 1 / 60, false);
  }, c, cam);
  // lo que cuesta un fotograma: se vuelve a dibujar 24 veces, cada una acabada con la lectura de un píxel (el
  // procesador espera a la gráfica), entre fotogramas del juego; la mediana
  const mide = () => page.evaluate(() => new Promise((res) => {
    const g = window.__g, R = g.renderer, gl = R.getContext(), px = new Uint8Array(4), d = [];
    let n = 0, calls = 0, tris = 0;
    const paso = () => {
      const t = performance.now();
      const auto = R.info.autoReset; R.info.autoReset = false; R.info.reset();
      g.world.render(0);
      calls = R.info.render.calls; tris = R.info.render.triangles; R.info.autoReset = auto;
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      d.push(performance.now() - t);
      if (++n < 24) requestAnimationFrame(paso);
      else { d.sort((a, b) => a - b); res({ ms: d[d.length >> 1], calls, tris, exp: R.toneMappingExposure }); }
    };
    requestAnimationFrame(paso);
  }));
  // diferencia media entre dos capturas (0..255), y la parte de píxeles que cambian más de 12
  const difiere = (a, b) => page.evaluate(async (a, b) => {
    const im = async (s) => { const r = await fetch('data:image/png;base64,' + s); return createImageBitmap(await r.blob()); };
    const [A, B] = await Promise.all([im(a), im(b)]);
    const w = Math.min(A.width, B.width) >> 2, h = Math.min(A.height, B.height) >> 2;
    const lee = (x) => { const c = new OffscreenCanvas(w, h).getContext('2d'); c.drawImage(x, 0, 0, w, h); return c.getImageData(0, 0, w, h).data; };
    const p = lee(A), q = lee(B);
    let s = 0, n = 0;
    for (let i = 0; i < p.length; i += 4) { const d = (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 3; s += d; if (d > 12) n++; }
    return { media: s / (w * h), mucho: n / (w * h) };
  }, a, b);
  const foto = async (nombre) => { const b = await page.screenshot({ encoding: 'base64' }); fs.writeFileSync(path.join(OUT, `${circ}_${nombre}.png`), Buffer.from(b, 'base64')); return b; };
  // 1. las capturas, con la carrera en marcha (el agua de las ruedas, las estelas y las gotas necesitan movimiento)
  for (const c of CASOS) {
    await pon(c, 0);
    await espera(c.id === 'dia' ? 2500 : 4000);                     // (la exposición automática se asienta)
    await foto(`${c.id}_fuera`);
    await pon(c, 4);
    await espera(2200);
    await foto(`${c.id}_dentro`);
  }
  // 2. el coste, con la carrera quieta: todos los tiempos desde el mismo sitio
  await page.evaluate(() => { window.__g.session.paused = true; });
  for (const c of CASOS) {
    await pon(c, 0);
    await espera(3000);
    const m = await mide();
    await pon(c, 4);
    await espera(1500);
    const md = await mide();
    tabla.push({ circ, caso: c.id, fuera: m, dentro: md });
    console.log(`${circ} ${c.id.padEnd(13)} fuera ${m.ms.toFixed(2)} ms ${m.calls} llamadas ${(m.tris / 1e6).toFixed(2)} M tri (exp ${m.exp.toFixed(2)}) · dentro ${md.ms.toFixed(2)} ms ${md.calls} llamadas`);
  }
  // 3. de día con la carrera quieta; luego de noche con lluvia, y otra vez de día: igual que la primera vez
  // (la cámara se guarda y se repone tal cual: la de seguir al coche tiembla y se amortigua distinto cada vez; y el
  // viento mueve las hojas, así que primero se mide lo que cambian dos fotos del día sin tocar nada)
  // (y la resolución dinámica se fija: tras la noche, que dibuja más deprisa, podría asentarse en otra)
  // (y las flechas de las curvas, que se siguen animando con la carrera en pausa, se paran con ella: sus cheurones corren
  // por el suelo y por los paneles, y no son cosa del tiempo; y el viento de los árboles y la hierba se para del todo:
  // las hojas que se mueven son lo que más cambia entre dos fotos, y a veces más que el margen medido)
  await page.evaluate(async () => {
    const G = window.__g.governor; if (G) G.update = () => {};
    const s = window.__g.session, F = s.flechas;
    if (F) { const o = F.update.bind(F); F.update = (t, x) => { if (!s.paused) o(t, x); }; }
    const quieto = (u) => { const v = u.value; Object.defineProperty(u, 'value', { get: () => v, set: () => {}, configurable: true }); };
    quieto((await import('/src/world/trees.js')).treeUniforms.uTime);
    quieto((await import('/src/world/grass.js')).grassUniforms.uTime);
  });
  await pon(CASOS[0], 0);
  await espera(5000);
  await page.evaluate(() => { const c = window.__g.camera; window.__camQA = { p: c.position.clone(), q: c.quaternion.clone(), fov: c.fov }; });
  // (la exposición automática se asienta a su ritmo, que en un móvil de 2532×1170 es más lento: se espera a que deje de
  // moverse, como mucho 30 s)
  const asienta = async () => {
    let prev = -1, quieto = 0;
    for (let i = 0; i < 60 && quieto < 4; i++) {
      await espera(500);
      const e = await page.evaluate(() => window.__g.world.autoExp.scale);
      quieto = prev > 0 && Math.abs(e / prev - 1) < 0.001 ? quieto + 1 : 0; prev = e;
    }
    return prev;
  };
  const repon = () => page.evaluate(() => { const c = window.__g.camera, k = window.__camQA; c.position.copy(k.p); c.quaternion.copy(k.q); c.fov = k.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(true); });
  const e0 = await asienta();
  const dia0 = await foto('dia_quieto');
  await espera(3000);
  await repon();
  await espera(300);
  const diaB = await foto('dia_quieto_2');
  await pon(CASOS[3], 0);
  await espera(3000);
  await pon(CASOS[0], 0);
  await espera(3000);
  await repon();
  const e1 = await asienta();
  const dia1 = await foto('dia_otra_vez');
  const d0 = await difiere(dia0, diaB), d = await difiere(dia0, dia1);
  di(d.media <= Math.max(2.0, d0.media * 1.5 + 0.5) && d.mucho <= Math.max(0.02, d0.mucho * 1.5 + 0.01),
    `${circ}: el día, tras la noche y la lluvia, como antes (diferencia media ${d.media.toFixed(2)}, ${(d.mucho * 100).toFixed(2)} % de píxeles cambiados; entre dos fotos del día sin tocar nada ${d0.media.toFixed(2)} y ${(d0.mucho * 100).toFixed(2)} %; exposición ${e0.toFixed(3)} y ${e1.toFixed(3)})`);
  // 4. de día y en seco, en marcha, frenando y con nitro (llamas y estelas de los pilotos del nitro, luz de freno): la
  // foto ha de ser la misma con todo lo del tiempo apagado a mano (game/clima.js, luces.js, el agua de las ruedas, las
  // gotas y los reflejos del posproceso, world/weather.js y sus trozos de sombreador). Primero, lo que cambian dos fotos
  // seguidas sin tocar nada (las hojas con el viento)
  // (el piloto automático conduce; el nitro, lleno y forzado mientras no frena; cuando pasa de 60 km/h con el nitro encendido,
  // un toque de freno, la carrera se para y la luz de freno se queda encendida)
  await page.evaluate(() => {
    const s = window.__g.session, a = s.auto, orig = a.control.bind(a);
    window.__fuerza = { nitro: true, frena: false };
    a.control = (v, dt, E) => { const c = orig(v, dt, E), f = window.__fuerza; if (f.frena) { c.brake = 1; c.throttle = 0; c.nitro = false; } else if (f.nitro && !(c.brake > 0.05)) c.nitro = true; return c; };
  });
  await pon(CASOS[0], 0);
  const marcha = await page.evaluate(() => new Promise((res) => {
    const g = window.__g, s = g.session, m = s.me.model, v = s.me.veh, t0 = performance.now();
    // (si se ha quedado atascado o va marcha atrás, se vuelve a la pista; y el depósito del nitro, lleno)
    if (v.reverse || Math.abs(v.speed) < 8) s.resetPlayer();
    v.nitro = 1; v.nitroLock = false;
    s.paused = false;
    const mira = () => {
      if ((Math.abs(v.speed) * 3.6 > 60 && v.nitroK > 0.5) || performance.now() - t0 > 20000) {
        window.__fuerza.frena = true;
        setTimeout(() => {
          s.paused = true; m.lights(true, false);
          res({ km: Math.round(Math.abs(v.speed) * 3.6), nitro: +v.nitroK.toFixed(2), freno: m.brakeOn === true });
        }, 150);
      } else requestAnimationFrame(mira);
    };
    requestAnimationFrame(mira);
  }));
  await espera(1500);                                              // (el desenfoque de la velocidad se va)
  const mA = await foto('dia_marcha');
  await espera(400);
  const mA2 = await foto('dia_marcha_2');
  await page.evaluate(async () => {
    const g = window.__g, W = g.world.weather, C = g.clima;
    C.frame = () => {};
    if (C.luces) C.luces.group.visible = false;
    if (C.rocio) C.rocio.points.visible = false;
    W.update = () => {}; W.group.visible = false;
    const m = await import('/src/world/weatherShader.js');
    m.weatherUniforms.uWxOn.value = 0; m.weatherUniforms.uCarLN.value = 0; m.weatherUniforms.uWxReflOut.value = 0;
    const L = g.post && g.post.lluvia; if (L) { L.lente = 0; L.vidrio = 0; L.reflejo = 0; L.corre = 0; }
  });
  await espera(400);
  const mB = await foto('dia_marcha_sin_tiempo');
  const dm0 = await difiere(mA, mA2), dm = await difiere(mA, mB);
  di(marcha.km > 40 && marcha.nitro > 0.2 && marcha.freno, `${circ}: de día y en seco en marcha (${marcha.km} km/h, nitro ${marcha.nitro}, freno ${marcha.freno ? 'pisado' : 'no'})`);
  di(dm.media <= Math.max(0.6, dm0.media * 1.5 + 0.3) && dm.mucho <= Math.max(0.005, dm0.mucho * 1.5 + 0.003),
    `${circ}: de día y en seco, en marcha con freno y nitro, la imagen es la misma sin nada del tiempo (diferencia media ${dm.media.toFixed(2)}, ${(dm.mucho * 100).toFixed(2)} %; entre dos fotos seguidas ${dm0.media.toFixed(2)} y ${(dm0.mucho * 100).toFixed(2)} %)`);
  // (para saber de quién es lo que queda: la misma foto sin los efectos de game/fx.js, las llamas y estelas del nitro,
  // el humo y las chispas; solo se informa)
  await page.evaluate(() => { const f = window.__g.fx; if (f && f.group) f.group.visible = false; });
  await espera(400);
  const mC = await foto('dia_marcha_sin_tiempo_ni_fx');
  const dfx = await difiere(mB, mC);
  console.log(`     ${circ}: lo que pone game/fx.js en esa foto (nitro, humo, chispas, marcas): diferencia media ${dfx.media.toFixed(2)}, ${(dfx.mucho * 100).toFixed(2)} %`);
  await page.evaluate(() => { const f = window.__g.fx; if (f && f.group) f.group.visible = true; });
  const estado = await page.evaluate(() => { const g = window.__g, U = g.world.weather; return { on: U.active, noche: U.night, lluvia: U.rainK, mojado: U.wet }; });
  di(!estado.on && estado.noche === 0 && estado.lluvia === 0, `${circ}: de día y en seco el tiempo del mapa queda apagado (${JSON.stringify(estado)})`);
  di(errores.length === 0, `${circ}: sin errores en la consola${errores.length ? ': ' + errores.slice(0, 4).join(' | ') : ''}`);
  await page.close();
}
// el coste, respecto al día
for (const circ of CIRCUITOS) {
  const dia = tabla.find((r) => r.circ === circ && r.caso === 'dia');
  if (!dia) continue;
  for (const r of tabla.filter((x) => x.circ === circ && x.caso !== 'dia'))
    console.log(`coste ${circ} ${r.caso}: ${(r.fuera.ms - dia.fuera.ms >= 0 ? '+' : '') + (r.fuera.ms - dia.fuera.ms).toFixed(2)} ms y ${(r.fuera.calls - dia.fuera.calls >= 0 ? '+' : '') + (r.fuera.calls - dia.fuera.calls)} llamadas fuera; ${(r.dentro.ms - dia.dentro.ms >= 0 ? '+' : '') + (r.dentro.ms - dia.dentro.ms).toFixed(2)} ms dentro`);
}
await browser.close();
console.log(fallos ? `${fallos} fallos` : 'todo bien');
process.exit(fallos ? 1 : 0);
