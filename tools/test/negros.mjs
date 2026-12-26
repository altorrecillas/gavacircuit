// Gavá Circuit · prueba de «los coches se ponen negros» (visto en un OnePlus 12, calidad alta, el 26-12-2026).
// Los reflejos de los coches (game/reflejos.js) salen de una foto de la calle en la que están los otros coches, con sus
// reflejos: un solo píxel que no fuera un número se repartía por todo el mapa filtrado y volvía a entrar en la foto
// siguiente, y los coches se quedaban negros el resto de la carrera. Aquí se mete a propósito un píxel así (NaN y luego
// infinito) en dos vueltas de la foto, se quita, y se mira que ni el mapa filtrado ni la imagen se contagian. Después, con
// el material de three sin revisar, se comprueba que la prueba sabe fallar.
// También: un punto así en la escena no deja una raya negra con el desenfoque de velocidad (game/post.js), y una carrera de
// noche no los tiene (las estelas de los pilotos los daban en la mitad de los fotogramas) ni marca como suelo mojado lo que
// está seco (las luces sumaban su alfa: render/mezcla.js, del mapa).
//   node tools/test/negros.mjs        (servidor de desarrollo en BASE o el 8140; una sola partida: alta gasta 1 GB de gráfica)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', protocolTimeout: 900000, args: [...GL_ARGS, '--no-sandbox', '--mute-audio', '--window-size=640,360'] });
const page = await browser.newPage();
await page.setViewport({ width: 640, height: 360, deviceScaleFactor: 1 });
const errores = [];
page.on('pageerror', (e) => errores.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|:878\d|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(m.text())) errores.push(m.text()); });
let mal = 0;
const mira = (ok, t) => { if (!ok) mal++; console.log(`${ok ? 'bien ' : 'FALLA'} ${t}`); };
await page.goto(`${BASE}?auto=1&q=high&pr=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__g && window.__g.state === 'portada', { timeout: 300000, polling: 200 });
await page.keyboard.press('Enter'); await new Promise((r) => setTimeout(r, 800));
await page.evaluate(() => { const g = window.__g; g.play({ modo: 'carrera', circuito: 'tintorer-tries', coche: g.settings.get('coche'), vueltas: 3, rivales: 5, dificultad: 1, hora: 'tarde', clima: 'despejado' }); });
await page.waitForFunction(() => window.__g.state === 'juego' && (window.__g.carEnv.texture || window.__g.world.ctxLost), { timeout: 240000, polling: 100 });
if (await page.evaluate(() => window.__g.world.ctxLost)) { console.log('FALLA la gráfica se ha quedado sin memoria: otro programa la ocupa (nvidia-smi); repetir'); await browser.close(); process.exit(1); }
await page.evaluate(async () => {
  const T = await import(new URL('./vendor/three/build/three.module.js', location.href));
  const g = window.__g, E = g.carEnv, r = g.renderer, up = E.update.bind(E);
  const cuenta = (rt, w, h, cara) => { const b = new Uint16Array(w * h * 4); r.readRenderTargetPixels(rt, 0, 0, w, h, b, cara); let malos = 0, max = 0, marcados = 0;
    for (let i = 0; i < b.length; i += 4) { let m = 0; if ((b[i + 3] & 0x7fff) > 0x4066 && !(b[i + 3] & 0x8000)) marcados++; for (let k = 0; k < 3; k++) { const v = b[i + k] & 0x7fff; if (v >= 0x7c00) m = 1; else if (v > max) max = v; } malos += m; } return { malos, marcados, max: max >> 10 ? 2 ** ((max >> 10) - 15) * (1 + (max & 1023) / 1024) : 0 }; };
  window.__cuentaRT = cuenta;
  const mat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { z: { value: 0 }, inf: { value: 0 } },
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: 'uniform float z, inf; void main() { gl_FragColor = vec4( vec3( inf > 0.5 ? 1.0 / z : sqrt( z - 1.0 ) ), 1.0 ); }' });
  const cubo = new T.Mesh(new T.BoxGeometry(0.5, 0.5, 0.5), mat); cubo.frustumCulled = false;
  E.perFrame = 1;
  let vueltas = 0, foto = 0;
  E.update = (c, h) => {
    if (cubo.parent) { cubo.position.set(c.x, c.y + 6, c.z); cubo.updateMatrixWorld(); }
    const a = E.face; up(c, h);
    if (a !== 5 || E.face !== 0) return;
    vueltas++; if (cubo.parent) for (let f = 0; f < 6; f++) foto += cuenta(E.cube, E.size, E.size, f).malos;
  };
  const hasta = (n) => new Promise((ok) => { const v = vueltas + n, m = () => (vueltas >= v ? ok() : requestAnimationFrame(m)); m(); });
  // mete el píxel durante dos vueltas de la foto, lo quita y mira cinco vueltas después
  window.__prueba = async (inf, original) => {
    if (E.pmrem._cubemapMaterial) window.__mio ||= E.pmrem._cubemapMaterial;
    E.pmrem._cubemapMaterial = original ? null : window.__mio;       // (sin material puesto, three usa el suyo)
    mat.uniforms.inf.value = inf ? 1 : 0; foto = 0;
    g.scene.add(cubo); await hasta(2); g.scene.remove(cubo); const entro = foto;
    const durante = cuenta(E.out, E.out.width, E.out.height); await hasta(5);
    const p = g.post, fin = cuenta(E.out, E.out.width, E.out.height), img = cuenta(p.rt, p.w, p.h);
    return { entro, durante: durante.malos, despues: fin.malos, max: fin.max, imagen: img.malos, pct: 100 * img.malos / (p.w * p.h) };
  };
  // la misma foto, filtrada con el material de three y con el revisado: en condiciones normales, el mismo reflejo
  window.__igual = () => {
    const lee = (m) => { E.pmrem._cubemapMaterial = m; const o = E.pmrem.fromCubemap(E.cube.texture), b = new Uint16Array(o.width * o.height * 4); r.readRenderTargetPixels(o, 0, 0, o.width, o.height, b); o.dispose(); return b; };
    const val = (h) => (h >> 10 ? 2 ** ((h >> 10) - 15) * (1 + (h & 1023) / 1024) : h / 1024 * 2 ** -14);
    const mio = E.pmrem._cubemapMaterial, prev = r.getRenderTarget(), A = lee(null), B = lee(mio); r.setRenderTarget(prev);
    let d = 0, t = 0; for (let i = 0; i < A.length; i++) if ((i & 3) !== 3) { const a = val(A[i] & 0x7fff); d += Math.abs(a - val(B[i] & 0x7fff)); t += a; }
    return { dif: 100 * d / t, luz: t };
  };
  // vuelve a dejar limpio el reflejo (después de la prueba con el material de three): una foto sin los coches
  window.__limpia = async () => { E.pmrem._cubemapMaterial = window.__mio; await hasta(3); return cuenta(E.out, E.out.width, E.out.height).malos; };
});
const dice = (r) => `en la foto ${r.entro} píxeles · en el reflejo ${r.durante}, cinco vueltas después ${r.despues} · en la imagen ${r.imagen} (${r.pct.toFixed(1)} %)`;
const ig = await page.evaluate(() => window.__igual());
mira(ig.luz > 100 && ig.dif < 0.5, `sin píxeles inválidos el reflejo es el mismo que con el material de three (${ig.dif.toFixed(3)} % de diferencia)`);
for (const inf of [false, true]) {
  const r = await page.evaluate((i) => window.__prueba(i, false), inf), n = inf ? 'infinito' : 'NaN';
  mira(r.entro > 0, `${n}: el píxel inválido entra en la foto`);
  mira(!r.durante && !r.despues && !r.imagen && r.max <= 256, `${n}: ${dice(r)} · máximo ${r.max.toFixed(0)}`);
}
const m = await page.evaluate(() => window.__prueba(false, true));
mira(m.durante > 0, `con el material de three el reflejo sí se ensucia (la prueba sabe fallar): ${dice(m)}`);
// (segunda barrera: los materiales ya no escriben píxeles inválidos, render/pixelSano.js, y el reflejo sucio no vuelve a entrar)
mira(!m.despues && !m.imagen, 'y aun así se cura solo en cinco vueltas');
await page.evaluate(() => window.__limpia());
// un punto que no es un número en la escena, con el desenfoque de velocidad puesto: lo que se ve en pantalla. El mismo
// fotograma dos veces (una copia de la escena con el punto y otra sin él), que la carrera no se para
const raya = await page.evaluate(async () => {
  const T = await import(new URL('./vendor/three/build/three.module.js', location.href));
  const p = window.__g.post, r = window.__g.renderer, fin = p.finish.bind(p), w = p.w, h = p.h;
  const copia = new T.ShaderMaterial({ depthTest: false, depthWrite: false, toneMapped: false, uniforms: { t: { value: null }, z: { value: 0 }, mala: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }',
    fragmentShader: 'uniform sampler2D t; uniform float z, mala; varying vec2 vUv; void main() { vec4 c = texture2D( t, vUv ); c.rgb = max( c.rgb, 0.3 ); if ( mala > 0.5 && abs( vUv.x - 0.8 ) < 0.008 && abs( vUv.y - 0.7 ) < 0.014 ) c.rgb = vec3( sqrt( z - 1.0 ) ); gl_FragColor = c; }' });
  const hdr = new T.WebGLRenderTarget(w, h, { type: T.HalfFloatType, depthBuffer: false }), sal = new T.WebGLRenderTarget(w, h, { depthBuffer: false }), b = new Uint8Array(w * h * 4);
  return new Promise((ok) => { p.finish = () => { p.finish = fin; fin();
    const u = p.mFinal.uniforms, R = {}, blur = u.uBlur.value; copia.uniforms.t.value = p.rt.texture; u.uBlur.value = 0.25;
    for (const mala of [0, 1]) { copia.uniforms.mala.value = mala; p._pass(copia, hdr); if (mala) R.puntos = window.__cuentaRT(hdr, w, h).malos; u.tScene.value = hdr.texture; p._pass(p.mFinal, sal);
      r.readRenderTargetPixels(sal, 0, 0, w, h, b); let n = 0; for (let i = 0; i < b.length; i += 4) if (b[i] + b[i + 1] + b[i + 2] < 24) n++; R[mala ? 'con' : 'sin'] = n; }
    u.uBlur.value = blur; r.setRenderTarget(null); hdr.dispose(); sal.dispose(); copia.dispose(); ok(R); }; });
});
mira(raya.puntos > 10 && raya.con - raya.sin <= raya.puntos, `un punto inválido en la escena (${raya.puntos} píxeles) no se estira con la velocidad: ${raya.con - raya.sin} píxeles negros de más en pantalla`);
// una carrera de noche, en seco, tal cual
await page.evaluate(() => { const g = window.__g; g.play({ modo: 'carrera', circuito: 'centre', coche: g.settings.get('coche'), vueltas: 3, rivales: 5, dificultad: 1, hora: 'noche', clima: 'despejado' }); });
await page.waitForFunction(() => window.__g.state === 'cargando', { timeout: 60000, polling: 20 }).catch(() => {});
await page.waitForFunction(() => window.__g.state === 'juego' && window.__g.session.state === 'carrera', { timeout: 240000, polling: 100 });
const noche = await page.evaluate(() => new Promise((ok) => {
  const p = window.__g.post, fin = p.finish.bind(p), R = { n: 0, malos: 0, mojado: 0 }, t0 = performance.now(); let k = 0;
  p.finish = () => { if (k++ % 3 === 0) { const c = window.__cuentaRT(p.rt, p.w, p.h); R.n++; R.malos += c.malos > 0; R.mojado = Math.max(R.mojado, c.marcados); } fin(); const t = performance.now() - t0; if ((t > 12000 && R.n > 30) || t > 60000) { p.finish = fin; ok(R); } };
}));
mira(noche.n > 30 && !noche.malos, `de noche: ${noche.malos} de ${noche.n} fotogramas con píxeles inválidos`);
mira(!noche.mojado, `de noche en seco: ${noche.mojado} píxeles marcados como suelo mojado`);
mira(!errores.length, 'errores de consola: ' + errores.length + (errores.length ? ' · ' + errores.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(mal ? `${mal} fallos` : 'todo bien');
process.exitCode = mal ? 1 : 0;
