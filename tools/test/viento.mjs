// El viento en los árboles (world/trees.js, WIND_GLSL): que la sombra que dejan en la calle se mueva con ellos, que con el
// viento a cero esté todo quieto y que por debajo de un metro no se mueva nada (el tocón de un árbol roto casa con él).
// La cámara, quieta en una calle con plátanos de Les Colomeres, y el reloj de los árboles, puesto a mano.
//   node tools/test/viento.mjs [low|medium|high]        (necesita el juego en el 8140)
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const q = process.argv[2] || 'medium', BASE = process.env.BASE || 'http://127.0.0.1:8140/';
let fallos = 0; const errores = [];
const di = (ok, t) => { console.log((ok ? '  bien  ' : '  FALLA ') + t); if (!ok) fallos++; };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--mute-audio', '--window-size=1280,720', ...GL_ARGS] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errores.push(String(e.stack || e).slice(0, 300)));
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/net::ERR_|workers\.dev/.test(t)) errores.push(t.slice(0, 300)); });
await page.goto(`${BASE}?q=${q}&directo=contrarreloj&circuito=colomeres&coche=rambla&hora=tarde&sw=0&pr=1`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => { const g = window.__g; return g && g.session && g.session.state === 'carrera'; }, { timeout: 180000, polling: 300 });
const r = await page.evaluate(async () => {
  const g = window.__g, W = g.world, gl = g.renderer.getContext(), { treeUniforms: U } = await import('/src/world/trees.js');
  const x = -1889.02, z = -1758.55, y = W.terrain.heightAt(x, z), update = W.update.bind(W), render = W.render.bind(W);
  let hora = 10, pide = null;
  W.update = (c, dt, t) => {
    c.position.set(x, y + 3.2, z); c.up.set(0, 1, 0); c.lookAt(-1866.98, y - 1, -1764.94); c.fov = 60; c.updateProjectionMatrix(); c.updateMatrixWorld();
    update(c, dt, t, null); U.uTime.value = hora;
  };
  W.render = (dt) => {
    render(dt);
    if (!pide) return;
    // la mitad de abajo de la imagen: la calzada y las aceras, con las sombras de las copas
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight >> 1, p = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h * 0.72 | 0, gl.RGBA, gl.UNSIGNED_BYTE, p); const f = pide; pide = null; f(p);
  };
  const foto = async (t, viento) => { hora = t; U.uWind.value = viento; await new Promise((ok) => setTimeout(ok, 350)); return new Promise((ok) => { pide = ok; }); };
  const cambia = (a, b) => { let n = 0, m = 0; for (let i = 0; i < a.length; i += 4) { if (!a[i + 3] && !b[i + 3]) continue; m++; if (Math.abs(a[i + 1] - b[i + 1]) > 10) n++; } return n / m * 100; };
  await new Promise((ok) => setTimeout(ok, 2500));
  const out = { viento: U.uWind.value, con: [], sin: [] };
  for (const [a, b] of [[10, 11.4], [23, 24.2], [51, 52.3]]) { out.con.push(cambia(await foto(a, 1), await foto(b, 1))); out.sin.push(cambia(await foto(a, 0), await foto(b, 0))); }
  // lo que se mueve un punto del tronco, con las cuentas del propio sombreador sacadas de su texto: nada por debajo de 1 m
  const V = W.trees.meshes.flat().find((e) => e.trunk).trunk, sh = { uniforms: {}, vertexShader: '#include <begin_vertex>', fragmentShader: '' };
  V.customDepthMaterial.onBeforeCompile(sh);
  out.pie = /max\(p\.y - 1\.0, 0\.0\)[\s\S]*if \(h <= 0\.0/.test(sh.vertexShader); out.mismo = sh.uniforms.uTime === U.uTime && sh.uniforms.uWind === U.uWind;
  return out;
});
const pc = (v) => v.map((n) => n.toFixed(1) + ' %').join(', ');
di(r.viento === 1, 'el viento viene puesto');
di(Math.min(...r.con) > 2, `con viento, la sombra de la calle se mueve: cambia el ${pc(r.con)}`);
di(Math.max(...r.sin) < Math.min(...r.con) / 4, `sin viento, quieta: cambia el ${pc(r.sin)}`);
di(r.pie && r.mismo, 'la pasada de sombras usa el mismo viento y el mismo reloj, y por debajo de 1 m no mueve nada');
di(!errores.length, 'sin errores' + (errores.length ? ': ' + errores.slice(0, 3).join(' | ') : ''));
await browser.close();
console.log(fallos + ' fallos');
process.exit(fallos ? 1 : 0);
