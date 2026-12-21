// Gavá Circuit · de qué se componen las llamadas de dibujo de un fotograma en carrera: las cuenta por pasada (a qué
// textura se dibuja) y por objeto, con sus triángulos, para saber qué agrupar o qué dejar de dibujar.
//   node tools/test/llamadas.mjs ["consulta extra" = q=medium] [circuito = cantintorer]      MODO=carrera con rivales · FILAS=28
// «vacías»: llamadas de mallas con instancias y ninguna que dibujar (three las prepara y las lanza igual).
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const [extra = 'q=medium', circuito = 'cantintorer', W = '1600', H = '900'] = process.argv.slice(2);
const base = process.env.BASE || 'http://127.0.0.1:8140/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', `--window-size=${W},${H}`, ...GL_ARGS] });
const page = await browser.newPage();
await page.setViewport({ width: +W, height: +H, deviceScaleFactor: 1 });
await page.goto(`${base}?directo=${process.env.MODO || 'contrarreloj'}&circuito=${circuito}&auto=1&sinui=1&coche=marina&${extra}`, { waitUntil: 'domcontentloaded' });
for (let i = 0; i < 240; i++) {
  await new Promise((r) => setTimeout(r, 500));
  if (await page.evaluate(() => !!(window.__g && window.__g.session && window.__g.session.state === 'carrera' && window.__g.session.race.t > 6)).catch(() => false)) break;
}
const r = await page.evaluate(async () => {
  const g = window.__g, R = g.renderer, f0 = R.renderBufferDirect.bind(R);
  const por = new Map(); let cuadros = 0, vacias = 0;
  const nombre = (o) => { let n = o.name || ''; for (let p = o.parent; p && !n; p = p.parent) n = p.name ? p.name + '/…' : ''; return n || (o.material && (o.material.name || o.material.type)) || o.type; };
  R.renderBufferDirect = (camera, scene, geometry, material, object, group) => {
    const rt = R.getRenderTarget(), pasada = rt ? `${rt.width}×${rt.height}${rt.depthTexture ? ' z' : ''}${material.isMeshDepthMaterial || material.isMeshDistanceMaterial ? ' sombra' : ''}` : 'pantalla';
    const k = pasada + ' | ' + nombre(object).replace(/[-_]?\d+([,_.-]\d+)*$/, '#');
    const e = por.get(k) || por.set(k, { n: 0, tri: 0 }).get(k);
    const cuenta = group ? group.count : (geometry.index ? geometry.index.count : (geometry.attributes.position ? geometry.attributes.position.count : 0));
    e.n++; e.tri += (cuenta / 3) * (object.isInstancedMesh ? object.count : 1);
    if (object.isInstancedMesh && object.count === 0) vacias++;
    return f0(camera, scene, geometry, material, object, group);
  };
  await new Promise((ok) => { const f = () => { if (++cuadros >= 30) ok(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
  R.renderBufferDirect = f0;
  return { cuadros, vacias: vacias / cuadros, filas: [...por].map(([k, v]) => [k, +(v.n / cuadros).toFixed(1), Math.round(v.tri / cuadros)]) };
});
await browser.close();
const pas = new Map();
for (const [k, n, t] of r.filas) { const p = k.split(' | ')[0]; const e = pas.get(p) || pas.set(p, [0, 0]).get(p); e[0] += n; e[1] += t; }
console.log(`[${extra}] ${circuito} · por fotograma (media de ${r.cuadros}) · ${r.vacias.toFixed(0)} llamadas vacías`);
for (const [p, [n, t]] of [...pas].sort((a, b) => b[1][0] - a[1][0])) console.log(`  pasada ${p.padEnd(22)} ${n.toFixed(0).padStart(5)} llamadas  ${(t / 1e6).toFixed(2)} M tri`);
console.log('  — objetos con más llamadas —');
for (const [k, n, t] of r.filas.sort((a, b) => b[1] - a[1]).slice(0, +(process.env.FILAS || 28))) console.log(`  ${n.toFixed(1).padStart(6)}  ${(t / 1e6).toFixed(2).padStart(5)} M  ${k}`);
