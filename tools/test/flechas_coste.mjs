// Lo que cuesta la ayuda de curvas (src/game/flechas.js): en una contrarreloj, con el coche en una curva, cuenta las
// llamadas de dibujo y los triángulos de un fotograma con la ayuda encendida y apagada, y el tiempo de crearla.
//   CIRCUITO=centre Q=high node tools/test/flechas_coste.mjs
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
await page.setViewport({ width: 1280, height: 720 });
const circ = process.env.CIRCUITO || 'centre';
await page.goto(`${process.env.BASE || 'http://127.0.0.1:8140/'}?directo=contrarreloj&circuito=${circ}&q=${process.env.Q || 'high'}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => { const s = window.__g && window.__g.session; return s && s.state === 'carrera' && s.race.t > 0.5; }, { timeout: 900000, polling: 250 });
const r = await page.evaluate(async () => {
  const g = window.__g, se = g.session, f = se.flechas, e = se.me, R = g.renderer;
  e.lastOn = f.curvas[0].a * 2.5 - 30; se.race.reset(e, 0); g.rig.snap = true;
  await new Promise((r) => setTimeout(r, 3000));
  // (todos los pases de un fotograma: sombras, prepase del SSAO, escena y posproceso)
  const raf = () => new Promise((r) => requestAnimationFrame(r)), auto = R.info.autoReset;
  const mide = async () => {
    const c = [], t = [];
    R.info.autoReset = false;
    for (let k = 0; k < 20; k++) {
      await raf(); R.info.reset(); await raf();
      c.push(R.info.render.calls); t.push(R.info.render.triangles);
    }
    R.info.autoReset = auto;
    c.sort((a, b) => a - b); t.sort((a, b) => a - b);
    return { llamadas: c[10], triangulos: t[10] };
  };
  const con = await mide();
  f.visible = false; const sin = await mide(); f.visible = true;
  const { Flechas } = await import('/src/game/flechas.js');
  const t0 = performance.now(); const otra = new Flechas(se.track, { ground: g.ground, statics: null, driver: se.auto }); const ms = performance.now() - t0; otra.dispose();
  const tri = (geo) => (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
  return { con, sin, crearMs: +ms.toFixed(1), geometria: { lineas: tri(f.geoL), caras: tri(f.geoP), cajas: f.cajas.count * 12 } };
});
console.log(`${circ}: con la ayuda ${r.con.llamadas} llamadas y ${r.con.triangulos} triángulos por fotograma; sin ella ${r.sin.llamadas} y ${r.sin.triangulos}`);
console.log(`geometría: ${r.geometria.lineas} triángulos de líneas, ${r.geometria.caras} de caras y ${r.geometria.cajas} de cajas · crearla: ${r.crearMs} ms (sin colisiones)`);
await browser.close();
