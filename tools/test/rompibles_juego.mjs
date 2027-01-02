// Lo que se rompe al chocar, en el juego de verdad (game/rompibles.js; la física y los sitios los prueba rompibles.mjs):
//   1) de noche, el coche se lleva por delante un árbol, una farola, una señal y un matorral de la orilla del circuito: se
//      quitan del mapa, cae su pieza, la farola se apaga, no cuenta como golpe y no hay que compilar ningún sombreador;
//   2) la repetición los enseña en pie antes de cada golpe y rotos después, adelante y atrás;
//   3) al reiniciar, todo vuelve a estar en pie y encendido, y no se queda ninguna pieza en la escena;
//   4) el fotograma con las piezas en el suelo no cuesta más que antes de romperlas.
//   node tools/test/rompibles_juego.mjs [low|medium|high]        (necesita el juego en el 8140)
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas'); fs.mkdirSync(OUT, { recursive: true });
const q = process.argv[2] || 'medium', espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0; const errs = [];
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--mute-audio', '--window-size=1280,720', ...GL_ARGS] });
const page = await browser.newPage(); await page.setViewport({ width: 1280, height: 720, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errs.push(String(e.stack || e).slice(0, 400)));
page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/net::ERR_/.test(t)) errs.push(t.slice(0, 400)); });
await page.goto(`http://127.0.0.1:8140/?q=${q}&directo=carrera&circuito=bobiles&coche=rambla&rivales=2&vueltas=3&hora=noche`, { waitUntil: 'domcontentloaded' });
const lista = () => page.waitForFunction(() => { const g = window.__g, s = g && g.session; return g && g.state === 'juego' && s && s.state === 'carrera'; }, { timeout: 180000, polling: 300 }).catch(async (e) => {
  // (la carrera no empieza: dónde se ha quedado, para saber si es el juego o la gráfica, que la comparten otras pruebas)
  const d = await page.evaluate(() => { const g = window.__g, s = g && g.session; return { estado: g && g.state, carrera: s && s.state, texto: document.body.innerText.slice(0, 200), sinGrafica: !!(g && g.renderer && g.renderer.getContext().isContextLost()) }; }).catch((x) => String(x));
  console.log('FALLA la carrera no empieza: ' + JSON.stringify(d)); for (const x of errs.slice(0, 6)) console.log('  ' + x); throw e;
});
await lista(); await espera(1);

// 1) los más cercanos a la pista de cada clase, con sitio para entrarles
const r = await page.evaluate(async () => {
  const g = window.__g, s = g.session, v = s.veh, R = s.rompibles, tr = s.track, T = g.world.trees, P = g.world.props, W = g.world.weather, st = g.world.statics;
  const raf = (n = 1) => new Promise((ok) => { const f = () => (--n < 0 ? ok() : requestAnimationFrame(f)); f(); });
  const coste = async (n) => { const t = []; let a = performance.now(); for (let i = 0; i < n; i++) { await raf(); const b = performance.now(); t.push(b - a); a = b; } t.sort((x, y) => x - y); return t[n >> 1]; };
  const busca = (datos, Y, vale) => {
    let m = null;
    for (let k = 0; k < datos.length / 6; k++) {
      const o = k * 6; if (!vale(o)) continue;
      const x = datos[o], z = datos[o + 1]; if (Math.hypot(x - v.pos.x, z - v.pos.z) > 900) continue;
      const L = tr.locate(x, z, -1), b = Math.abs(L.lat) - (L.lat > 0 ? tr.wl[L.i] : tr.wr[L.i]); if (b > 7 || (m && b > m.b)) continue;
      const q1 = tr.at(L.s, {}), x1 = q1.x, z1 = q1.z, q2 = tr.at(L.s + 2, {}), h = Math.atan2(q2.z - z1, q2.x - x1), c = Math.cos(h), n = Math.sin(h);
      if (st.sweep(x - c * 6, z - n * 6, x + c * 8, z + n * 8, Y[k] + 0.2, Y[k] + 1.4, false, 3) < 1) continue;
      m = { k, x, z, b, h };
    }
    return m;
  };
  const A = T.data, D = P.data, tipo = (t) => P.types.indexOf(t);
  const S = { arbol: busca(A, T.y, (o) => A[o + 4] !== 7 && A[o + 3] > 4), farola: busca(D, P.y, (o) => D[o + 3] === tipo('lamp_pole') || D[o + 3] === tipo('lamp_rambla')), senal: busca(D, P.y, (o) => D[o + 3] === tipo('sign')), matorral: busca(A, T.y, (o) => A[o + 4] === 7 && A[o + 3] > 1 && A[o + 2] < 1.6) };
  const out = { hay: Object.fromEntries(Object.entries(S).map(([k, x]) => [k, !!x])) };
  const luz = () => { const i = W._lampProp.indexOf(S.farola.k), B = W._lampB.array; return B[i * 4] + B[i * 4 + 1] + B[i * 4 + 2]; };
  out.luzAntes = luz();
  out.antes = await coste(70);
  let golpes = 0;
  const imp = v.impacts.push; v.impacts.push = function (x) { golpes++; return imp.call(this, x); };
  const prog = new Set(g.renderer.info.programs);
  for (const k in S) {
    const o = S[k]; if (!o) continue;
    const c = Math.cos(o.h), n = Math.sin(o.h);
    v.place(o.x - c * 3.4, o.z - n * 3.4, o.h); v.vel.set(c * 15, 0, n * 15);
    await raf(26);
    o.r = R.roturas.find((x) => (k === 'arbol' || k === 'matorral' ? x.arbol === o.k : x.objetos && x.objetos.includes(o.k)));
    o.roto = !!o.r && (k === 'arbol' || k === 'matorral' ? T.hidden[o.k] : P.hidden[o.k]) === 1;
    o.pieza = !!(o.r && o.r.pieza);
  }
  v.vel.set(0, 0, 0);
  await raf(90);
  out.casos = Object.fromEntries(Object.entries(S).map(([k, o]) => [k, o && { roto: o.roto, pieza: o.pieza, t: o.r && o.r.t, fin: o.r && o.r.fin }]));
  out.luzDespues = luz(); out.golpes = golpes;
  // (sombreadores nuevos que usa alguna pieza rota; los de los coches al cambiar de detalle no son de esto)
  const suyos = new Set();
  g.scene.traverse((o) => { if (/^rotos?_/.test(o.name) && o.material) for (const m of [o.material, o.customDepthMaterial]) { const q = m && g.renderer.properties.get(m).programs; if (q) for (const p of q.values()) suyos.add(p); } });
  const nuevos = g.renderer.info.programs.filter((p) => !prog.has(p));
  out.nuevos = nuevos.filter((p) => suyos.has(p)).length; out.otros = nuevos.map((p) => p.name + '/' + p.type);
  out.despues = await coste(70); out.rotas = R.roturas.length;
  out.danos = s.danos ? { zonas: Object.values(s.danos.coches.find((c) => c.e === s.me).zona).reduce((x, y) => x + y, 0), marcas: s.danos.eventos.filter((e) => e.leve).length } : null;
  // 2) la repetición, con la carrera parada
  const { Repeticion } = await import('/src/game/repeticion.js');
  s.paused = true; await raf(2);
  const rep = new Repeticion(s, g); out.rep = rep.ok;
  const mal = [];
  if (rep.ok) {
    const V = Object.entries(S).filter(([, o]) => o && o.r);
    const en = (t) => { rep.t = t; rep.pausa = true; s.rompibles.repite(t, 0); for (const [k, o] of V) { const a = k === 'arbol' || k === 'matorral', roto = (a ? T : P).hidden[o.k] === 1; if (roto !== t >= o.r.t) mal.push(`${k} en ${t.toFixed(2)}`); } };
    for (const [, o] of V) { en(o.r.t - 0.05); en(o.r.t + 0.05); en(o.r.t + 1.5); }
    for (const [, o] of V) { en(o.r.t + 0.6); en(o.r.t - 0.4); }
    rep.dispose();
    for (const [k, o] of V) if ((k === 'arbol' || k === 'matorral' ? T : P).hidden[o.k] !== 1) mal.push(`${k} al salir`);
  }
  out.repMal = mal;
  s.paused = false;
  window.__S = S;
  return out;
});
await page.screenshot({ path: path.join(OUT, `rompibles_${q}.jpg`), type: 'jpeg', quality: 85 });
ok(Object.values(r.hay).every(Boolean), `hay de todo en la orilla: ${JSON.stringify(r.hay)}`);
ok(Object.values(r.casos).every((c) => c && c.roto && c.pieza && c.fin), `se rompen, caen y se quedan quietos: ${JSON.stringify(r.casos)}`);
ok(r.luzAntes > 0 && r.luzDespues === 0, `la farola se apaga (${r.luzAntes.toFixed(2)} → ${r.luzDespues})`);
ok(r.golpes === 0, `no cuentan como golpes (${r.golpes})`);
ok(r.danos && r.danos.zonas === 0 && r.danos.marcas > 0, `en el coche solo dejan marcas (${JSON.stringify(r.danos)})`);
ok(r.nuevos === 0, `ningún sombreador nuevo para lo roto (${r.nuevos}; de otras cosas: ${r.otros.join(', ') || 'ninguno'})`);
ok(r.rep && !r.repMal.length, `la repetición, en cada instante como pasó ${r.repMal.join(', ')}`);
ok(r.despues < r.antes * 1.25 + 2, `el fotograma: ${r.antes.toFixed(1)} ms antes, ${r.despues.toFixed(1)} ms con ${r.rotas} cosas rotas`);

// 3) reiniciar
await page.evaluate(() => { window.__vieja = window.__g.session; window.__g.ui.emit('reiniciar'); });
await page.waitForFunction(() => window.__g.session && window.__g.session !== window.__vieja, { timeout: 60000, polling: 200 }); await lista();
const f = await page.evaluate(() => {
  const g = window.__g, T = g.world.trees, P = g.world.props, W = g.world.weather, S = window.__S, i = W._lampProp.indexOf(S.farola.k), B = W._lampB.array;
  let n = 0; g.scene.traverse((o) => { if (/^roto_/.test(o.name) || (/^rotos_/.test(o.name) && o.isMesh && o.visible)) n++; });
  return { ocultos: T.hidden.reduce((a, x) => a + x, 0) + P.hidden.reduce((a, x) => a + x, 0), luz: B[i * 4] + B[i * 4 + 1] + B[i * 4 + 2], piezas: n, rotas: g.session.rompibles.roturas.length };
});
ok(f.ocultos === 0 && f.piezas === 0 && Math.abs(f.luz - r.luzAntes) < 1e-6, `al reiniciar, todo en pie y encendido (${JSON.stringify(f)})`);
await browser.close();
console.log(`errores: ${errs.length}`); for (const x of errs.slice(0, 6)) console.log('  ' + x);
console.log(mal || errs.length ? `FALLAN ${mal}` : 'todo bien');
process.exit(mal || errs.length ? 1 : 0);
