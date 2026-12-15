// Los cuatro modos en el juego de verdad (navegador, mapa entero), con el piloto automático:
//  · eliminación: en cada punto cae el último de los que siguen (comprobado en el momento), el eliminado deja de
//    verse y de chocar, los resultados traen el orden de eliminación; y otra en la que el jugador va lento: cae el
//    primero y la carrera se le acaba con su puesto;
//  · derrape: un piloto de pruebas que derrapa con el freno de mano suma puntos y combos; un golpe pierde el combo;
//  · radares: cada medida es la velocidad del coche al cruzar la línea (entre la de antes y la de después del paso);
//  · punta a punta: un tramo nuevo de 3 km se corre entero; minimapa, mapa de la pausa y repetición; y una
//    contrarreloj en el mismo tramo, que guarda tiempo, fantasma y medalla.
// Mide lo que cuesta cada modo (sus ganchos por fotograma, en ms, y las llamadas de dibujo) y saca capturas del HUD y
// de los resultados en tools/test/capturas/modos_<modo>_<n>.png.
//   flock /tmp/claude-1000/gc-pruebas.lock nice -n 15 node tools/test/modos.mjs
//   MOVIL=1: teléfono (844×390 ×3): solo capturas del HUD de cada modo · SOLO=elim,fuera,derrape,radares,punta · BASE=url
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const { GL_ARGS } = await import(SHOT + 'gl.mjs');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'capturas');
fs.mkdirSync(OUT, { recursive: true });
const MOVIL = !!process.env.MOVIL, SUF = MOVIL ? '_movil' : '';
const SOLO = new Set((process.env.SOLO || 'elim,fuera,derrape,radares,punta').split(','));
const BASE = (process.env.BASE || 'http://127.0.0.1:8140/').replace(/\/?$/, '/');
const Q = process.env.Q || 'medium';
const vp = MOVIL ? { width: 844, height: 390, deviceScaleFactor: 3, hasTouch: true, isMobile: true } : { width: 1600, height: 900, deviceScaleFactor: 1 };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: [...GL_ARGS, '--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
const errores = [];
page.on('pageerror', (e) => errores.push(String(e.message || e).slice(0, 300)));
page.on('console', (m) => { if (m.type() === 'error' && !/api\/|workers\.dev|Failed to load resource|ERR_CONNECTION|CONTEXT_LOST|Context Lost/.test(m.text())) errores.push(m.text().slice(0, 300)); });
await page.setViewport(vp);
await page.evaluateOnNewDocument(() => { try { localStorage.removeItem('gavacircuit.perfil'); } catch (_) {} });
const espera = (s) => new Promise((r) => setTimeout(r, s * 1000));
let mal = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const t0 = Date.now();
const foto = async (nombre) => { const f = path.join(OUT, `modos_${nombre}${SUF}.png`); await page.screenshot({ path: f }); return f; };
const fotos = [];

// arranque: la primera carrera por la dirección (?directo=), las demás con __g.play() sin recargar el mapa
// (la eliminación en Gavà Mar, ancho para adelantar y con las tres eliminaciones en una vuelta, y con rivales fáciles:
// el piloto automático sale el último y tiene que sobrevivir para ver caer a todos los demás)
const primero = SOLO.has('elim') ? 'eliminacion&circuito=gavamar&rivales=3&dificultad=0' : SOLO.has('derrape') ? 'derrape&circuito=cantintorer&vueltas=1' : 'radares&circuito=cantintorer&vueltas=1';
await page.goto(`${BASE}?directo=${primero}&auto=1&q=${Q}`, { waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => { const s = window.__g && window.__g.session; return s && s.state === 'carrera'; }, { timeout: 900000, polling: 500 });
console.log(`en carrera a los ${((Date.now() - t0) / 1000).toFixed(0)} s`);

// en la página: el modo de la sesión, sus costes y lo que se vigila
await page.evaluate(() => {
  window.__m = {
    modo() { const s = window.__g.session; return s && s.extras.find((x) => x && x.id === s.o.modo); },
    // lo que cuestan los ganchos del modo (paso: cada paso de física; frame y hud: cada fotograma)
    mide() {
      const x = this.modo(), C = (this.coste = { ms: 0, f: 0, max: 0, fr: [], calls: 0, n: 0 });
      let enF = 0;
      for (const k of ['paso', 'frame', 'hud', 'evento']) {
        if (!x[k]) continue;
        const f0 = x[k].bind(x);
        x[k] = (...a) => { const t = performance.now(); const r = f0(...a); enF += performance.now() - t; return r; };
      }
      // llamadas de dibujo: la suma de todas las pasadas del fotograma (renderer.info se pone a cero en cada render)
      const s = window.__g.session, fr0 = s.frame.bind(s), R = window.__g.renderer;
      if (!R.__mide) { R.__mide = { n: 0 }; const r0 = R.render.bind(R); R.render = (...a) => { r0(...a); R.__mide.n += R.info.render.calls; }; }
      s.frame = (...a) => { const r = fr0(...a); C.ms += enF; C.max = Math.max(C.max, enF); C.fr.push(enF); C.f++; enF = 0; if (R.__mide.n) { C.calls += R.__mide.n; C.n++; } R.__mide.n = 0; return r; };
    },
    resumen() { const C = this.coste; const s = C.fr.slice().sort((a, b) => a - b); return { media: C.ms / Math.max(1, C.f), p95: s[Math.floor(s.length * 0.95)] || 0, max: C.max, calls: C.calls / Math.max(1, C.n), f: C.f }; },
  };
});
const costes = {};
const coste = async (modo) => { const c = await page.evaluate(() => window.__m.resumen()); costes[modo] = c; console.log(`  coste: ${c.media.toFixed(3)} ms por fotograma de media (p95 ${c.p95.toFixed(3)}, peor ${c.max.toFixed(2)}) en ${c.f} fotogramas · ${c.calls.toFixed(0)} llamadas de dibujo por fotograma`); };
const estado = () => page.evaluate(() => { const g = window.__g, s = g.session; return { g: g.state, s: s && s.state, t: s ? s.race.t : 0 }; });
// hasta los resultados; si el piloto automático se queda atascado, vuelve a la pista como lo haría el jugador (R)
let recolocaciones = 0;
const hastaResultados = async (tope) => {
  const t = Date.now();
  while ((Date.now() - t) / 1000 < tope) {
    const e = await estado(); if (e.g === 'resultado') return true;
    recolocaciones += await page.evaluate(() => { const s = window.__g.session, me = s && s.me; if (!me || s.state !== 'carrera' || me.finished || window.__g.state !== 'juego') return 0; if (me.off > 4 || me.idle > 4 || s.veh.flipped > 2) { s.resetPlayer(); return 1; } return 0; });
    await espera(1);
  }
  const d = await page.evaluate(() => { const s = window.__g.session, me = s.me; return { g: window.__g.state, s: s.state, dist: Math.round(me.dist), largo: Math.round(s.track.length), vuelta: me.lap, fin: !!me.finished, idle: +(me.idle || 0).toFixed(1), off: +(me.off || 0).toFixed(1), kmh: Math.round(s.veh.kmh), t: Math.round(s.race.t), otros: s.entries.filter((e) => e !== me).map((e) => (e.finished ? 'fin' : Math.round(e.dist))).join('/') }; });
  console.log('  sin resultados: ' + JSON.stringify(d) + ` · ${recolocaciones} recolocaciones del jugador`);
  return false;
};
const empieza = async (o) => {
  await page.evaluate((o) => { window.__g.play({ coche: 'urbano', color: 0, dificultad: 1, ...o }); }, o);
  await page.waitForFunction(() => { const s = window.__g.session; return s && s.state === 'carrera' && window.__g.state === 'juego'; }, { timeout: 120000, polling: 250 });
};
const resultados = () => page.evaluate(() => { const r = window.__g.session.results(); return { puesto: r.puesto, de: r.de, modoRes: r.modoRes, tabla: r.tabla.map((f) => ({ nombre: f.nombre, yo: f.yo, eliminado: f.eliminado || null, puntos: f.puntos })), solo: !!r.solo }; });
// la velocidad de la simulación respecto al reloj (con menos de 20 fps el juego va más lento que el tiempo real)
const ritmo = async (f) => { const a = await estado(), w = Date.now(); await f(); const b = await estado(); return (b.t - a.t) / ((Date.now() - w) / 1000); };

// ---------------------------------------------------------------- eliminación
if (SOLO.has('elim')) {
  console.log('== Eliminación (Gavà Mar, 4 coches)');
  if (!(await page.evaluate(() => window.__g.session.o.modo === 'eliminacion'))) await empieza({ modo: 'eliminacion', circuito: 'gavamar', rivales: 3, dificultad: 0 });
  await page.evaluate(() => {
    const x = window.__m.modo(), s = window.__g.session, F = (window.__m.fuera = []);
    // el piloto automático del jugador sale el último y va como un rival medio: con los rivales a un 88 % de su
    // ritmo (como en una copa fácil, o.parrilla ritmo) sobrevive y se ve caer a todos los demás
    for (const e of s.entries) if (e !== s.me && e.driver && e.driver.v) for (let k = 0; k < e.driver.v.length; k++) e.driver.v[k] *= 0.88;
    window.__m.mide();
    const f0 = x._fuera.bind(x);
    x._fuera = (e) => {
      const act = s.entries.filter((q) => !q.fuera || q === e), p = e.fuera.punto;
      const min = act.reduce((m, q) => (q.dist < m.dist ? q : m));
      F.push({ nombre: e.name, yo: e === s.me, ultimo: min === e, todos: act.every((q) => q === e || q.dist >= p.D), t: s.race.t, ronda: e.fuera.ronda });
      f0(e);
    };
  });
  const info = await page.evaluate(() => { const x = window.__m.modo(); return { vueltas: window.__g.session.race.laps, rondas: x.el.puntos.length, por: x.el.porVuelta }; });
  console.log(`  ${info.rondas} eliminaciones, ${info.vueltas} vueltas, ${info.por} por vuelta`);
  let vistas = 0;
  const v = await ritmo(async () => {
    const t = Date.now();
    while ((Date.now() - t) / 1000 < 400) {
      const e = await estado(); if (e.g === 'resultado') break;
      const F = await page.evaluate(() => window.__m.fuera.length);
      if (F > vistas) {
        vistas = F;
        if (vistas === 1) { await espera(0.4); fotos.push(await foto('eliminacion_cae')); }
        // el eliminado, 2 s después: no se ve, no choca (gone) y su fantasma rojo ya se ha ido
        await espera(2.2);
        const g = await page.evaluate(() => { const s = window.__g.session, F = window.__m.fuera, n = F[F.length - 1].nombre, e = s.entries.find((q) => q.name === n); return { yo: e === s.me, gone: !!e.gone, ve: e.model.group.visible, kmh: Math.round(e.veh.kmh) }; });
        if (!g.yo && (!g.gone || g.ve)) fallo(`el eliminado sigue en pista (gone ${g.gone}, se ve ${g.ve})`);
      }
      await espera(0.5);
    }
  });
  await coste('eliminacion');
  if (!(await hastaResultados(60))) fallo('la carrera de eliminación no acaba');
  const F = await page.evaluate(() => window.__m.fuera);
  console.log(`  eliminados: ${F.map((f) => `${f.nombre}${f.yo ? ' (tú)' : ''} a los ${f.t.toFixed(0)} s`).join(' · ')} · simulación a ${v.toFixed(2)}× el reloj`);
  if (F.some((f) => !f.ultimo || !f.todos)) fallo('alguna eliminación no fue del último');
  const r = await resultados();
  console.log(`  resultados: ${r.puesto}.º de ${r.de} · orden ${r.tabla.map((f) => f.nombre + (f.eliminado ? ' (R' + f.eliminado.ronda + ')' : '')).join(', ')}`);
  if (!r.modoRes || r.modoRes.tipo !== 'eliminacion') fallo('los resultados no traen la eliminación');
  else {
    if (r.modoRes.orden.map((o) => o.nombre).join() !== F.map((f) => f.nombre).join()) fallo('el orden de eliminación de los resultados no es el de la carrera');
    if (!r.modoRes.yoFuera && F.length !== info.rondas) fallo(`${F.length} eliminaciones de ${info.rondas}`);
    // si el eliminado eres tú, la carrera se acaba ahí y los que siguen en pista quedan por su puesto, sin eliminar
    // (y su puesto es el de los que quedaban en pista; detrás, los eliminados antes, por orden)
    if (r.modoRes.yoFuera) { const antes = F.filter((f) => !f.yo).length; if (r.puesto !== r.de - antes || !r.tabla.slice(r.puesto).every((f) => f.eliminado)) fallo(`el jugador eliminado acaba ${r.puesto}.º y quedaban ${r.de - antes}`); }
    else if (r.tabla.slice(1).some((f) => !f.eliminado)) fallo('en la tabla hay alguien detrás del ganador sin eliminar');
  }
  const filas = await page.evaluate(() => document.querySelectorAll('.md-re-elim .re-f').length);
  if (filas !== r.de) fallo(`la tabla de resultados tiene ${filas} filas de ${r.de}`);
  await espera(1.5); fotos.push(await foto('eliminacion_resultados'));
  // la repetición: los eliminados no salen después de caer
  await page.evaluate(() => window.__g.ui.emit('repeticion', { accion: 'ver' }));
  await espera(4);
  const rep = await page.evaluate(() => ({ g: window.__g.state, t: window.__g.replay && window.__g.replay.info ? window.__g.replay.info.t : null }));
  if (rep.g !== 'repeticion') fallo('la repetición no arranca');
  await page.evaluate(() => window.__g.ui.emit('repeticion', { accion: 'salir' }));
  await espera(1);
}
if (SOLO.has('fuera')) {
  console.log('== Eliminación con el jugador lento: cae el primero');
  await empieza({ modo: 'eliminacion', circuito: 'barceloneta', rivales: 3, vueltas: 3 });
  await page.evaluate(() => { const s = window.__g.session, c0 = s.auto.control.bind(s.auto); s.auto.control = (v, dt, E) => { const c = c0(v, dt, E); c.throttle *= 0.3; c.nitro = false; return c; }; });
  if (!(await hastaResultados(240))) fallo('la carrera no se acaba al eliminar al jugador');
  const r = await resultados();
  console.log(`  ${r.puesto}.º de ${r.de} · ${r.modoRes && r.modoRes.yoFuera ? 'eliminado en la ronda ' + (r.modoRes.superadas + 1) : 'no eliminado'}`);
  if (!(r.modoRes && r.modoRes.yoFuera && r.puesto === r.de)) fallo('el jugador eliminado no acaba último');
  await espera(1.5); fotos.push(await foto('eliminacion_fuera'));
}

// ---------------------------------------------------------------- derrape
if (SOLO.has('derrape')) {
  console.log('== Derrape (Can Tintorer, 1 vuelta, piloto que derrapa)');
  if (!(await page.evaluate(() => window.__g.session.o.modo === 'derrape' && window.__g.state === 'juego'))) await empieza({ modo: 'derrape', circuito: 'cantintorer', rivales: 0, vueltas: 1, vueltasFijas: true });
  await page.evaluate(async () => {
    const { derrapador } = await import('/tools/test/derrapador.mjs');
    const s = window.__g.session, x = window.__m.modo(), d = x.d, veh = s.veh, drv = s.auto;
    window.__m.mide();
    const ev = (window.__m.ev = {});
    const a0 = d.alEvento; d.alEvento = (t, o) => { ev[t] = (ev[t] || 0) + 1; if (t === 'pierde') ev.motivo = o.motivo; a0(t, o); };
    veh.assist = { brake: true };
    const piloto = { control: drv.control.bind(drv) }, bot = derrapador(piloto, veh.spec);
    // window.__m.recto: el piloto de pruebas deja de derrapar (conduce normal) y el combo se apunta al enderezar
    drv.control = (v, dt, E) => (window.__m.recto ? piloto.control(v, dt, E) : bot(v, dt, E));
  });
  // enderezar apunta el combo: con un combo de más de 150 puntos, el piloto de pruebas deja de derrapar 3,5 s (si en
  // ese rato choca y lo pierde, se prueba con el siguiente). Después, un golpe en pleno combo lo pierde: se espera a
  // tener otro combo con puntos y se le mete un golpe de 8 m/s
  let golpe = null, combo = false, banca = null, intentos = 0;
  const t = Date.now();
  while ((Date.now() - t) / 1000 < 240) {
    const e = await estado(); if (e.g === 'resultado') break;
    // el piloto de pruebas se puede quedar atascado contra un muro: vuelve a la pista como lo haría el jugador (R)
    const d = await page.evaluate(() => {
      const s = window.__g.session, me = s.me, x = window.__m.modo().d;
      if (s.state === 'carrera' && (me.off > 4 || me.idle > 4 || s.veh.flipped > 2)) { s.resetPlayer(); window.__m.ev.recoloca = (window.__m.ev.recoloca || 0) + 1; }
      return { combo: x.combo, mult: x.mult, enJuego: x.enJuego, puntos: x.puntos };
    });
    if (!combo && d.combo && d.mult >= 2) { combo = true; await espera(0.15); fotos.push(await foto('derrape_combo')); }
    if (!banca && intentos < 4 && d.combo && d.enJuego > 150) {
      intentos++;
      const b = await page.evaluate(() => {
        const x = window.__m.modo().d, ev = window.__m.ev, p0 = x.puntos, antes = x.enJuego, n0 = ev.banca || 0;
        window.__m.recto = true;
        return new Promise((r) => {
          let cartel = false;
          const mira = setInterval(() => { if (document.querySelector('.md-c-bien')) cartel = true; }, 100);
          setTimeout(() => { clearInterval(mira); window.__m.recto = false; r({ p0, p1: x.puntos, antes, banca: (ev.banca || 0) > n0, cartel }); }, 3500);
        });
      });
      console.log(`  enderezando con ${b.antes} pts en juego: ${b.banca ? 'apunta ' + (b.p1 - b.p0) : 'no apunta (lo perdió antes)'}${b.cartel ? ', con su cartel' : ''}`);
      if (b.banca) { banca = b; if (b.p1 <= b.p0) fallo('al enderezar no se suman los puntos'); if (!b.cartel) fallo('no sale el cartel del combo apuntado'); }
      continue;
    }
    if (!golpe && banca && combo && d.combo && d.enJuego > 150) {
      golpe = await page.evaluate(() => {
        const s = window.__g.session, x = window.__m.modo().d, v = s.veh, antes = x.enJuego, p0 = x.puntos, ev = window.__m.ev;
        v.impacts.push({ v: 8, kind: 1, x: v.pos.x, y: v.pos.y, z: v.pos.z, nx: 1, ny: 0, nz: 0, slide: 0 });
        return new Promise((r) => setTimeout(() => r({ antes, p0, p1: x.puntos, combo: x.combo, motivo: ev.motivo || null, cartel: !!document.querySelector('.md-c-pierde') }), 250));
      });
      console.log(`  golpe con ${golpe.antes} pts en juego: ${golpe.combo ? 'sigue el combo' : 'combo perdido'} (${golpe.motivo}), apuntados ${golpe.p0} → ${golpe.p1}${golpe.cartel ? ', con su cartel' : ''}`);
      if (golpe.combo || golpe.motivo !== 'golpe' || golpe.p1 !== golpe.p0) fallo('el golpe no pierde el combo');
      if (!golpe.cartel) fallo('no sale el cartel del combo perdido');
    }
    await espera(0.3);
  }
  await coste('derrape');
  if (!(await hastaResultados(60))) fallo('la prueba de derrape no acaba');
  if (!banca) fallo('no se llegó a apuntar un combo enderezando');
  if (!golpe) fallo('no se llegó a probar el golpe (sin combos)');
  const r = await resultados(), ev = await page.evaluate(() => window.__m.ev);
  const x = r.modoRes || {};
  console.log(`  ${x.puntos} puntos · medalla ${x.medalla} (${(x.umbrales || []).slice(1).join('/')}) · combo máx ×${x.combo} · ${x.combos} combos, ${x.perdidos} perdidos · ${x.tiempo ? x.tiempo.toFixed(1) : 0} s de lado · eventos ${Object.entries(ev).map(([k, v]) => k + ' ' + v).join(', ')}`);
  if (!(x.puntos > 0 && x.combos > 0)) fallo('el derrape no puntúa');
  if (!r.solo || r.de !== 1) fallo('el derrape no corre solo');
  const ok = await page.evaluate(() => !!document.querySelector('.md-re-meds') && !!document.querySelector('.md-re-pts'));
  if (!ok) fallo('los resultados del derrape no salen');
  await espera(1.5); fotos.push(await foto('derrape_resultados'));
}

// ---------------------------------------------------------------- radares
if (SOLO.has('radares')) {
  console.log('== Radares (Can Tintorer, 1 vuelta)');
  if (!(await page.evaluate(() => window.__g.session.o.modo === 'radares' && window.__g.state === 'juego'))) await empieza({ modo: 'radares', circuito: 'cantintorer', rivales: 0, vueltas: 1, vueltasFijas: true });
  const inf = await page.evaluate(() => {
    const x = window.__m.modo(), s = window.__g.session, v = s.veh, M = x.med, L = (window.__m.lect = []);
    window.__m.mide();
    let v0 = Math.hypot(v.vel.x, v.vel.z) * 3.6, vAntes = v0;
    const p0 = M.paso.bind(M);
    // la velocidad del coche antes y después de cada paso de física, para comparar con lo que mide el radar
    M.paso = (veh, dt, t) => { const v1 = Math.hypot(veh.vel.x, veh.vel.z) * 3.6; const r = p0(veh, dt, t); if (r) L.push({ i: r.i, kmh: r.kmh, lo: Math.min(vAntes, v1), hi: Math.max(vAntes, v1), veh: Math.round(veh.kmh * 10) / 10 }); vAntes = v1; return r; };
    void v0;
    const g = x.vista3d && x.vista3d.group; let tri = 0, mallas = 0;
    if (g) g.traverse((o) => { if (o.isMesh) { mallas++; const ge = o.geometry; tri += (ge.index ? ge.index.count : ge.attributes.position.count) / 3; } });
    return { n: x.radares.length, rectas: x.radares.map((r) => Math.round(r.recta)), ref: x.radares.map((r) => Math.round(r.ref)), mallas, tri: Math.round(tri), segs: x.vista3d ? x.vista3d.segs.length : 0 };
  });
  console.log(`  ${inf.n} radares en rectas de ${inf.rectas.join(', ')} m (previsto ${inf.ref.join(', ')} km/h) · 3D: ${inf.mallas} mallas, ${inf.tri} triángulos, ${inf.segs} tramos de choque`);
  // la foto: mirando al pórtico del primer radar, al pasar
  let vistaFoto = false;
  const t = Date.now();
  while ((Date.now() - t) / 1000 < 200) {
    const e = await estado(); if (e.g === 'resultado') break;
    const n = await page.evaluate(() => window.__m.lect.length);
    if (n >= 1 && !vistaFoto) { vistaFoto = true; await espera(0.3); fotos.push(await foto('radares_medida')); }
    await espera(0.4);
  }
  await coste('radares');
  if (!(await hastaResultados(60))) fallo('la prueba de radares no acaba');
  const L = await page.evaluate(() => window.__m.lect);
  console.log(`  medidas: ${L.map((l) => `R${l.i + 1} ${l.kmh.toFixed(1)} (coche ${l.lo.toFixed(1)}–${l.hi.toFixed(1)})`).join(' · ')}`);
  if (L.length !== inf.n) fallo(`${L.length} medidas de ${inf.n} radares`);
  if (L.some((l) => l.kmh < l.lo - 0.11 || l.kmh > l.hi + 0.11)) fallo('alguna medida no es la velocidad del coche al cruzar');
  const r = await resultados(), x = r.modoRes || {};
  const suma = Math.round(L.reduce((t, l) => t + l.kmh, 0) * 10) / 10;
  console.log(`  suma ${x.suma} km/h (las medidas suman ${suma}) · punta ${x.vmax}`);
  if (Math.abs((x.suma || 0) - suma) > 0.2) fallo('la suma de los resultados no es la de las medidas');
  await espera(1.5); fotos.push(await foto('radares_resultados'));
}

// ---------------------------------------------------------------- punta a punta
if (SOLO.has('punta')) {
  const ruta = process.env.RUTA || 'cantries-barceloneta';
  console.log(`== Punta a punta (${ruta}, 4 coches)`);
  await empieza({ modo: 'punta', circuito: ruta, rivales: 3, vueltas: 1 });
  await page.evaluate(() => window.__m.mide());
  await espera(20);
  fotos.push(await foto('punta_hud'));
  const mapa = await page.evaluate(() => { const h = window.__g.ui.hud; return { mini: !!h.elMapa && !h.elMapa.classList.contains('no'), plano: !!h.plano, ruta: !!h.ruta }; });
  if (!mapa.mini || !mapa.plano) fallo('sin minimapa en el tramo');
  // el mapa de la pausa
  await page.evaluate(() => window.__g.pause(true));
  await espera(1.5);
  const pz = await page.evaluate(() => { const c = document.querySelector('.gc-escena .pant:not(.sale) canvas'); return c ? { w: c.width, h: c.height } : null; });
  fotos.push(await foto('punta_pausa'));
  if (!pz || !pz.w) fallo('la pausa no pinta el mapa del tramo');
  await page.evaluate(() => window.__g.pause(false));
  if (!(await hastaResultados(400))) fallo('el tramo no se acaba');
  await coste('punta');
  const r = await resultados(), x = r.modoRes || {};
  const vtas = await page.evaluate(() => { const r = window.__g.session.results(); return { vueltas: r.vueltas.length, sectores: r.sectores.length, total: r.total }; });
  console.log(`  ${r.puesto}.º de ${r.de} · ${x.origen} → ${x.destino}, ${(x.largo / 1000).toFixed(2)} km · ${vtas.vueltas} vuelta, ${vtas.sectores} parciales`);
  if (vtas.vueltas !== 1 || !vtas.sectores) fallo('el tramo no tiene su vuelta y sus parciales');
  if (!x.origen || !x.destino) fallo('sin origen y destino del tramo');
  await espera(1.5); fotos.push(await foto('punta_resultados'));
  await page.evaluate(() => window.__g.ui.emit('repeticion', { accion: 'ver' }));
  await espera(4);
  const rep = await page.evaluate(() => window.__g.state);
  if (rep !== 'repeticion') fallo('la repetición del tramo no arranca');
  else fotos.push(await foto('punta_repeticion'));
  await page.evaluate(() => window.__g.ui.emit('repeticion', { accion: 'salir' }));
  await espera(1);
  // contrarreloj en el tramo: tiempo, fantasma y medalla del perfil
  if (!MOVIL) {
    console.log(`== Contrarreloj en ${ruta}`);
    await empieza({ modo: 'contrarreloj', circuito: ruta, rivales: 0, vueltas: 1 });
    if (!(await hastaResultados(400))) fallo('la contrarreloj del tramo no se acaba');
    const cr = await page.evaluate((id) => { const g = window.__g, r = g.session.results(), p = JSON.parse(localStorage.getItem('gavacircuit.perfil') || '{}'); return { ms: r.mejor, record: r.record, medallas: p.medallas ? p.medallas[id] : null, fantasma: !!(g.records && g.records.best && g.records.best(id)) }; }, ruta);
    console.log(`  ${cr.ms} ms · récord ${JSON.stringify(cr.record)} · medalla ${JSON.stringify(cr.medallas)} · marca guardada ${cr.fantasma}`);
    if (!cr.ms) fallo('la contrarreloj del tramo no da tiempo');
    if (!cr.fantasma) fallo('no se guarda la marca del tramo');
  }
}

console.log(`\ncapturas:\n  ${fotos.join('\n  ')}`);
console.log('costes (ms por fotograma de los ganchos del modo · llamadas de dibujo): ' + Object.entries(costes).map(([k, c]) => `${k} ${c.media.toFixed(3)} (p95 ${c.p95.toFixed(3)}) · ${c.calls.toFixed(0)}`).join(' · '));
if (errores.length) { console.log('errores en la página:\n  ' + [...new Set(errores)].slice(0, 12).join('\n  ')); mal += errores.length; }
console.log(`${((Date.now() - t0) / 1000).toFixed(0)} s · ` + (mal ? `FALLAN ${mal}` : 'todo bien'));
await browser.close();
process.exit(mal ? 1 : 0);
