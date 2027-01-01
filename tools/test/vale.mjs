// ¿Da por buenas el servidor de clasificaciones las mismas vueltas que el juego? Pilotos que conducen como personas (se
// abren en las curvas, frenan tarde, chocan, piden volver a la pista con la R) corren los circuitos con el coche del
// jugador, en contrarreloj y en carrera, y cada vuelta que el juego da por válida pasa por la validación del servidor
// (server/src/validar.js) tal como se envía. Ninguna debería caerse. No usa la red.
//   node --import ./tools/test/three-hook.mjs tools/test/vale.mjs [circuitos|todos] [pilotos=6]
import fs from 'node:fs';
import path from 'node:path';
import { cargarMapa, pistas, ponPista, ROOT } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Race } from '../../src/game/race.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP, gripK, giroK } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Recorder, sampleOf } from '../../src/game/ghost.js';
import { codificarFantasma } from '../../src/net/api.js';
import { prepararCircuitos } from '../../server/src/circuitos.js';
import { validarFantasma, LIMITES } from '../../server/src/validar.js';
if (process.env.MARGEN) LIMITES.MARGEN_LATERAL = +process.env.MARGEN;       // (para probar otra tolerancia en los controles)
const [cuales = 'todos', nP = '6'] = process.argv.slice(2);
// CATALOGO=fichero: valida contra otro circuitos.json (p. ej. el del servidor publicado, para ver si hace falta actualizarlo)
const cat = prepararCircuitos(JSON.parse(fs.readFileSync(process.env.CATALOGO || path.join(ROOT, 'src/game/data/circuitos.json'), 'utf8')));
const { statics, ground } = await cargarMapa({ despeje: true });
const azar = (s) => () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296);
let buenas = 0, caidas = 0; const por = {};
// ¿la admite el servidor? Y la misma vuelta al revés, que no la tiene que admitir. Con MARGENES=1, además, a partir de qué
// tolerancia en los controles entra cada vuelta rechazada y desde cuál se cuela una al revés
const PRUEBA = [1, 1.5, 2, 2.5, 3, 3.5, 4, 5, 6.1], entra = {}, cuela = {}; let reves = 0;
function juzga(r, c) {
  const b = r.bytes(), v = validarFantasma(b, c, r.ms), al = codificarFantasma([...r.samples].reverse(), r.ms);
  if (validarFantasma(al, c, r.ms).ok) reves++;
  if (process.env.MARGENES) {
    const m0 = LIMITES.MARGEN_LATERAL;
    const desde = (x) => { for (const m of PRUEBA) { LIMITES.MARGEN_LATERAL = m; if (validarFantasma(x, c, r.ms).ok) return m; } return 0; };
    if (!v.ok) { const m = desde(b); entra[m] = (entra[m] || 0) + 1; }
    const m = desde(al); if (m) { const k = m + ' ' + c.id; cuela[k] = (cuela[k] || 0) + 1; }
    LIMITES.MARGEN_LATERAL = m0;
  }
  return v;
}
for (const d of pistas()) {
  if (cuales !== 'todos' && !cuales.split(',').includes(d.id)) continue;
  const track = new Track(d); ponPista(track, statics, ground);
  const L = []; let b = 0;
  for (let p = 0; p < +nP; p++) {
    const spec = CARS[p % 4], rnd = azar(p * 977 + 13), modo = p % 2 ? 'carrera' : 'contrarreloj', pt = {};
    const free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
    const drv = new Driver(track, spec, { skill: 1, free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });
    for (let i = 0; i < track.n; i++) drv.v[i] *= 1.02 + 0.06 * p;                 // entra pasado en las curvas
    const race = new Race(track, { mode: modo, laps: modo === 'carrera' ? (track.closed ? 2 : 1) : track.closed ? 0 : 1 });
    const veh = new Vehicle(spec, ground, statics); veh.assist = { brake: false };
    const g0 = track.grid[modo === 'carrera' ? Math.min(5, track.grid.length - 1) : 0]; veh.place(g0.x, g0.z, g0.h);
    const me = race.add(veh, { player: true }), prev = {}, st = {};
    race.start(0.1); sampleOf(veh, prev); prev.t = race.t;
    let rec = null, recs = [], desvio = 0, tD = 0, tR = 25 + rnd() * 30, vueltas = 0, t = 0;
    while (t < 420 && vueltas < 2 && !me.finished) {
      t += STEP;
      const c = drv.control(veh, STEP), v = Math.abs(veh.speed), lim = Math.min(spec.steer.lock, Math.atan(spec.wb * spec.tyre.mu * gripK(v) * giroK(v) * 9.81 * 1.1 / Math.max(v, 5) ** 2) * 1.5 + 0.135 + Math.abs(veh.slipAngle) * 0.9);
      if ((tD -= STEP) < 0) { tD = 0.6 + rnd() * 2.5; desvio = (rnd() - 0.5) * 0.5; }          // y no lleva el volante fino
      const ctl = drv.reverse > 0 ? c : { throttle: c.throttle, brake: c.brake, steer: Math.max(-1, Math.min(1, c.angle / lim + desvio)) };
      veh.step(race.go ? ctl : { throttle: 0, brake: 1, steer: 0 }, STEP); veh.impacts.length = 0;
      race.step(STEP); sampleOf(veh, st);
      for (const ev of race.events) {
        if (ev.type === 'linea') rec = new Recorder(ev.t, prev);
        else if (ev.type === 'vuelta') { vueltas++; const r = rec; r.close(Recorder.desdeLinea(ev, r.t0).ms); r.lap = ev; if (ev.valid) recs.push(r); rec = me.finished ? null : new Recorder(ev.t, prev); }
      }
      race.events.length = 0;
      if (rec) rec.push(race.t, st);
      for (let i = recs.length - 1; i >= 0; i--) if (recs[i].push(race.t, st)) {
        const r = recs[i]; recs.splice(i, 1);
        const v = juzga(r, cat.porId.get(d.id));
        if (v.ok) { buenas++; b++; } else { caidas++; por[v.error] = (por[v.error] || 0) + 1; L.push(`${spec.id} ${modo}: ${v.error} · ${v.detalle}`); }
      }
      Object.assign(prev, st); prev.t = race.t;
      // la R: de vez en cuando, y si se queda parado o se sale
      if (race.go && !me.finished && (t > tR || me.idle > 4 || me.off > 5)) { race.reset(me, 6); tR = t + 40 + rnd() * 40; sampleOf(veh, prev); prev.t = race.t; }
    }
    // (las muestras de después de la meta)
    for (let k = 0; k < 40 && recs.length; k++) { t += STEP; veh.step({ throttle: 0, brake: 0.3, steer: 0 }, STEP); race.step(STEP); race.events.length = 0; sampleOf(veh, st); for (let i = recs.length - 1; i >= 0; i--) if (recs[i].push(race.t, st)) { const r = recs[i]; recs.splice(i, 1); const v = juzga(r, cat.porId.get(d.id)); if (v.ok) { buenas++; b++; } else { caidas++; por[v.error] = (por[v.error] || 0) + 1; L.push(`${spec.id} ${modo}: ${v.error} · ${v.detalle}`); } } Object.assign(prev, st); prev.t = race.t; }
  }
  console.log(`${d.id.padEnd(24)} ${b} admitidas, ${L.length} rechazadas`); for (const x of L) console.log('    ' + x);
}
console.log(`\n${buenas + caidas} vueltas válidas en el juego · el servidor admite ${buenas} y rechaza ${caidas}`, por);
if (process.env.MARGENES) console.log('las rechazadas entran con un margen de', entra, '\nal revés se cuelan desde', cuela);
if (reves) console.log(`FALLA: ${reves} vueltas al revés admitidas`);
// (pasar muy abierto por un control: el juego da 6 m de margen y el servidor 3, porque con más se colarían vueltas al
// revés. Cuando las farolas y los árboles paraban el coche se quedaban fuera 1 de 303; ahora que se rompen, quien se sale
// pasa más lejos de la calzada y son 8 de 311)
const otras = caidas - (por.fantasma_control || 0), mal = otras > 0 || reves > 0 || caidas > (buenas + caidas) * 0.04;
console.log(mal ? 'FALLA' : 'todo bien');
process.exitCode = mal ? 1 : 0;
