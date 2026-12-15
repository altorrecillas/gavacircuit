// La lógica de los modos (src/game/modos/) sobre el mapa real, sin navegador y más deprisa que el tiempo real:
//  1) eliminación: parrillas de pilotos automáticos; en cada punto cae justo el último de los que siguen, cuando todos
//     los demás lo han cruzado, el ganador acaba la carrera y el orden de eliminación es el de la clasificación;
//  2) derrape: un piloto de pruebas que derrapa con el freno de mano en cada curva (con el derrape asistido del
//     jugador) suma puntos y combos; un golpe pierde el combo entero y enderezar mucho rato lo cierra y lo apunta.
//     Calibra las medallas: puntos por radián de curva de cada circuito (PUNTOS_RADIAN en game/modos/derrape.js);
//  3) radares: los de cada circuito están en sus rectas más largas, y cada medida es la velocidad real del coche al
//     cruzar la línea (entre la de antes y la de después del paso de física);
//  4) punta a punta: cada tramo abierto se corre entero con una parrilla y todos llegan a la meta.
//   node --import ./tools/test/three-hook.mjs tools/test/modos_logica.mjs [elim,derrape,radares,punta] [circuito]
import fs from 'node:fs';
import { cargarMapa, pistas, ponPista } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP, collideVehicles } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Race } from '../../src/game/race.js';
import { Eliminacion, Huecos, vueltasEliminacion } from '../../src/game/modos/eliminacion.js';
import { Derrape, muroPorPista, curvasDe, umbralesDerrape, medallaDerrape, PUNTOS_RADIAN } from '../../src/game/modos/derrape.js';
import { colocarRadares, Medidor, velocidadReal } from '../../src/game/modos/radares.js';
import { derrapador } from './derrapador.mjs';

const [quePrueba = 'elim,derrape,radares,punta', soloCircuito] = process.argv.slice(2);
const hacer = new Set(quePrueba.split(','));
const { statics, ground } = await cargarMapa({ despeje: true });
const info = JSON.parse(fs.readFileSync(new URL('../../src/game/data/circuitos.json', import.meta.url))).circuitos;
const infoDe = (id) => info.find((c) => c.id === id);
const P = pistas().filter((d) => !soloCircuito || d.id === soloCircuito);
const fmt = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
let mal = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const piloto = (track, sp, skill, seed) => {
  const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, sp.hw + 0.45, h + 0.3, h + 1.3, false); };
  return new Driver(track, sp, { skill, seed, free, grip: (x, z) => (ground.surface(x, z) === 2 ? sp.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });
};
const QUIETO = { throttle: 0, brake: 1, angle: 0, hold: true };
const FRENA = { throttle: 0, brake: 0.45, angle: 0, handbrake: 0 };
// una parrilla de n coches; paso(race) tras cada paso de la carrera; para cuando fin(race) o pasa el tiempo
function parrilla(track, n, laps, skill0 = 0.86) {
  const race = new Race(track, { mode: 'carrera', laps });
  for (let i = 0; i < n; i++) {
    const sp = CARS[i % CARS.length], veh = new Vehicle(sp, ground, statics);
    race.add(veh, { name: 'P' + i, player: i === 0, driver: piloto(track, sp, skill0 + (1 - skill0) * (i / Math.max(1, n - 1)), i + 11) });
  }
  race.start(2);
  return race;
}
function corre(race, { paso, fin, tope = 900, fuera = () => false }) {
  const n = race.cars.length;
  let guard = 0;
  const t0 = performance.now();
  while (!fin(race) && guard++ < 120 * tope) {
    for (const e of race.cars) {
      const ctl = !race.go ? QUIETO : fuera(e) ? FRENA : e.driver.control(e.veh, STEP, race.cars);
      e.veh.step(ctl, STEP); e.veh.impacts.length = 0;
    }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (!fuera(race.cars[i]) && !fuera(race.cars[j])) collideVehicles(race.cars[i].veh, race.cars[j].veh);
    race.step(STEP);
    if (paso) paso(race);
    race.events.length = 0;
    for (const e of race.cars) if (!e.finished && !fuera(e) && (e.off > 6 || e.veh.flipped > 3 || e.idle > 6)) race.reset(e);
  }
  return { ms: performance.now() - t0, t: race.t };
}

// ---------------------------------------------------------------- 1) eliminación
if (hacer.has('elim')) {
  console.log('== Eliminación');
  const ids = soloCircuito ? [soloCircuito] : ['barceloneta', 'cantintorer', 'centre', 'gavamar'];
  for (const id of ids) {
    const d = P.find((x) => x.id === id); if (!d) continue;
    const track = new Track(d), c = infoDe(id); if (!track.closed) continue;
    ponPista(track, statics, ground);
    const n = Math.min(6, track.grid.length);
    const el = new Eliminacion(track, { coches: n });
    if (el.vueltas !== vueltasEliminacion(c, n)) fallo(`${id}: ${el.vueltas} vueltas y el menú dice ${vueltasEliminacion(c, n)}`);
    const race = parrilla(track, n, el.vueltas), huecos = new Huecos(track.length * el.vueltas + 40);
    const ultimo = el.puntos[el.puntos.length - 1];
    if (!ultimo.meta || Math.abs(ultimo.D - el.vueltas * track.length) > 1) fallo(`${id}: la última eliminación no es en la meta final`);
    let malElegido = 0, fuera = 0;
    const r = corre(race, {
      fuera: (e) => !!e.fuera,
      paso: (R) => {
        huecos.paso(R.cars, R.t);
        if (!R.go) return;
        const p = el.siguiente;
        const antes = p ? el.activos(R.cars, []).map((e) => ({ e, dist: e.dist })) : null;
        const x = el.paso(R.cars, R.t);
        if (!x) return;
        fuera++;
        // el eliminado es el que menos ha recorrido de los que seguían, y todos los demás han cruzado el punto
        const min = antes.reduce((m, a) => (a.dist < m.dist ? a : m));
        const otros = antes.filter((a) => a.e !== x);
        if (min.e !== x || otros.some((a) => a.dist < p.D)) malElegido++;
        const hu = otros.length ? huecos.entre(otros.reduce((m, a) => (a.dist < m.dist ? a : m)).e, x, R.t) : null;
        console.log(`    ronda ${p.ronda} (${p.meta ? 'meta' : 'sector'} de la vuelta ${p.vuelta}) a los ${R.t.toFixed(1)} s: fuera ${x.name}${hu != null ? ' a ' + hu.toFixed(1) + ' s del penúltimo' : ''}`);
      },
      fin: (R) => el.terminada && R.cars.some((e) => !e.fuera && e.finished),
    });
    const tabla = el.clasificacion(race.cars), gana = tabla[0];
    const ts = el.fuera.map((f) => f.t), gaps = ts.slice(1).map((t, i) => t - ts[i]);
    console.log(`  ${id}: ${n} coches, ${el.vueltas} vueltas, ${el.porVuelta} por vuelta · gana ${gana.name} en ${fmt(gana.total)} · ${el.fuera.length} eliminados · entre eliminaciones ${gaps.length ? Math.min(...gaps).toFixed(0) + '–' + Math.max(...gaps).toFixed(0) + ' s' : '—'} · ${(r.t / (r.ms / 1000)).toFixed(0)}× tiempo real`);
    if (fuera !== n - 1) fallo(`${id}: ${fuera} eliminados de ${n - 1}`);
    if (malElegido) fallo(`${id}: ${malElegido} eliminaciones no fueron del último`);
    if (!gana.finished) fallo(`${id}: el ganador no acaba la carrera`);
    if (tabla.length !== n || new Set(tabla).size !== n) fallo(`${id}: la clasificación no tiene a todos una vez`);
    if (tabla.slice(1).some((e, i) => e !== el.fuera[el.fuera.length - 1 - i].e)) fallo(`${id}: el orden de la clasificación no es el inverso de las eliminaciones`);
  }
}

// ---------------------------------------------------------------- 2) derrape
// el piloto de pruebas que derrapa en cada curva: tools/test/derrapador.mjs
if (hacer.has('derrape')) {
  console.log('== Derrape');
  const porRad = [];
  let totalPts = 0, conCombo = 0, pistasDer = 0;
  for (const d of P) {
    const track = new Track(d), c = infoDe(d.id);
    if (d.id === 'avmar') continue;
    ponPista(track, statics, ground);
    const race = new Race(track, { mode: 'carrera', laps: 1 });
    const sp = CARS[0], veh = new Vehicle(sp, ground, statics);
    veh.assist = { brake: true };
    const e = race.add(veh, { name: 'yo', player: true });
    const ev = {};
    const der = new Derrape({ muro: muroPorPista(track, e), alEvento: (t) => { ev[t] = (ev[t] || 0) + 1; } });
    const bot = derrapador(piloto(track, sp, 1, 3), sp);
    race.start(1);
    let guard = 0, multMax = 1;
    while (!e.finished && guard++ < 120 * 400) {
      const ctl = race.go ? bot(veh, STEP) : QUIETO;
      veh.step(ctl, STEP);
      race.step(STEP);
      if (race.go) der.paso(veh, STEP);
      veh.impacts.length = 0; der.fotograma();
      race.events.length = 0;
      if (der.mult > multMax) multMax = der.mult;
      if (e.off > 6 || veh.flipped > 3 || e.idle > 6) race.reset(e);
    }
    der.fin();
    const rad = curvasDe(track), U = umbralesDerrape(track, 1), m = medallaDerrape(der.puntos, U);
    porRad.push(der.puntos / rad);
    console.log(`  ${d.id.padEnd(22)} ${String(Math.round(der.puntos)).padStart(6)} pts en ${fmt(e.total || race.t * 1000)} · ${rad.toFixed(1)} rad de curva → ${(der.puntos / rad).toFixed(0)} pts/rad · medalla ${m} (${U.slice(1).join('/')}) · combo máx ×${der.mejorCombo} · ${der.combos} combos, ${der.perdidos} perdidos · ${der.tTotal.toFixed(0)} s de lado · resets ${e.resets}`);
    // (que el piloto de pruebas choque y pierda sus combos es cosa suya: lo que se mira es que el derrape se cuente)
    if (der.tTotal < 1 || der.combos + der.perdidos < 1) fallo(`${d.id}: no cuenta ningún derrape`);
    totalPts += der.puntos; conCombo += der.combos > 0 ? 1 : 0; pistasDer++;
  }
  if (conCombo < pistasDer * 0.6) fallo(`solo ${conCombo} de ${pistasDer} circuitos con algún combo apuntado`);
  const ord = porRad.slice().sort((a, b) => a - b);
  console.log(`  puntos por radián del piloto de pruebas: mediana ${ord[Math.floor(ord.length / 2)].toFixed(0)}, de ${ord[0].toFixed(0)} a ${ord[ord.length - 1].toFixed(0)} · medallas a ${PUNTOS_RADIAN.slice(1).join(' / ')}`);
  // un golpe pierde el combo; enderezar mucho rato lo cierra y lo apunta
  {
    const sp = CARS[0], veh = { vel: { x: 20, z: 0 }, driftAng: 0.4, onGround: 4, speed: 20, impacts: [], pos: { x: 0, y: 0, z: 0 }, spec: sp };
    const ev = [], der = new Derrape({ alEvento: (t, x) => ev.push([t, x]) });
    for (let i = 0; i < 240; i++) der.paso(veh, STEP);            // 2 s de lado
    const enJuego = der.enJuego;
    veh.impacts.push({ v: 6, kind: 1 }); der.paso(veh, STEP);
    const pierde = ev.find((x) => x[0] === 'pierde');
    if (!(enJuego > 0 && pierde && pierde[1].motivo === 'golpe' && der.puntos === 0 && !der.combo)) fallo('un golpe no pierde el combo');
    veh.impacts.length = 0; der.fotograma();
    for (let i = 0; i < 240; i++) der.paso(veh, STEP);
    const pend = der.enJuego; veh.driftAng = 0;
    for (let i = 0; i < 120 * 2.1; i++) der.paso(veh, STEP);
    const medio = der.combo;
    for (let i = 0; i < 120 * 0.3; i++) der.paso(veh, STEP);
    const banca = ev.find((x) => x[0] === 'banca');
    if (!(medio && !der.combo && banca && Math.abs(der.puntos - pend) <= 1)) fallo(`enderezar no cierra el combo a su tiempo (${medio}, ${der.combo}, ${der.puntos} / ${pend})`);
    // un toque suave no lo pierde; el otro lado sin enderezar sube el multiplicador
    veh.driftAng = 0.4; for (let i = 0; i < 120; i++) der.paso(veh, STEP);
    veh.impacts.push({ v: 2, kind: 1 }); der.paso(veh, STEP);
    const m0 = der.mult; veh.driftAng = -0.4; for (let i = 0; i < 12; i++) der.paso(veh, STEP);
    if (!der.combo) fallo('un roce suave pierde el combo');
    if (der.mult !== m0 + 1) fallo(`cambiar de lado no sube el multiplicador (${m0} → ${der.mult})`);
    console.log(`  golpe: pierde ${pierde ? pierde[1].puntos : '?'} pts en juego · enderezar 2,2 s: apunta ${banca ? banca[1].puntos : '?'} · el otro lado: ×${m0} → ×${der.mult}`);
  }
}

// ---------------------------------------------------------------- 3) radares
if (hacer.has('radares')) {
  console.log('== Radares');
  for (const d of P) {
    const track = new Track(d);
    ponPista(track, statics, ground);
    const sp = CARS[1], drv = piloto(track, sp, 1, 5);
    const R = colocarRadares(track, drv, { spec: sp });
    if (R.length < 2) fallo(`${d.id}: solo ${R.length} radares`);
    const race = new Race(track, { mode: 'carrera', laps: 1 });
    const veh = new Vehicle(sp, ground, statics), e = race.add(veh, { name: 'yo', player: true, driver: drv });
    const med = new Medidor(R), L = [];
    race.start(1);
    let guard = 0, peor = 0;
    while (!e.finished && guard++ < 120 * 400) {
      const v0 = Math.hypot(veh.vel.x, veh.vel.z) * 3.6;
      veh.step(race.go ? drv.control(veh, STEP) : QUIETO, STEP); veh.impacts.length = 0;
      race.step(STEP); race.events.length = 0;
      const x = med.paso(veh, STEP, race.t);
      if (x) {
        const v1 = Math.hypot(veh.vel.x, veh.vel.z) * 3.6, lo = Math.min(v0, v1) - 0.11, hi = Math.max(v0, v1) + 0.11;
        if (x.kmh < lo || x.kmh > hi) peor++;
        L.push({ i: x.i, kmh: x.kmh, ref: x.radar.ref });
      }
      if (e.off > 6 || veh.flipped > 3 || e.idle > 6) race.reset(e);
    }
    const vista = R.map((r) => `${Math.round(r.recta)} m→${r.ref.toFixed(0)}`).join(', ');
    const medidas = L.map((l) => `${l.kmh.toFixed(0)}/${l.ref.toFixed(0)}`).join(' ');
    console.log(`  ${d.id.padEnd(22)} ${R.length} radares (recta→previsto km/h: ${vista}) · medido/previsto ${medidas}`);
    if (L.length !== R.length) fallo(`${d.id}: ${L.length} medidas de ${R.length} radares en una vuelta`);
    if (peor) fallo(`${d.id}: ${peor} medidas fuera de la velocidad del coche al cruzar`);
    // en las rectas: separados y ordenados desde la salida
    for (let i = 1; i < R.length; i++) if (!(R[i].s > R[i - 1].s)) fallo(`${d.id}: radares desordenados`);
    // velocidad prevista razonable
    const vr = velocidadReal(track, drv, sp);
    if (R.some((r) => !(r.ref > 50 && r.ref <= sp.ficha.punta + 1))) fallo(`${d.id}: velocidad prevista fuera de rango`);
    if (!vr || !vr.length) fallo(`${d.id}: sin perfil de velocidad`);
  }
}

// ---------------------------------------------------------------- 4) punta a punta
if (hacer.has('punta')) {
  console.log('== Punta a punta');
  for (const d of P) {
    const track = new Track(d);
    if (track.closed) continue;
    ponPista(track, statics, ground);
    const n = Math.min(6, track.grid.length), race = parrilla(track, n, 1);
    const r = corre(race, { fin: (R) => R.state === 'fin' || R.cars.every((e) => e.finished), tope: 600 });
    const tabla = race.standings(), acaban = tabla.filter((e) => e.finished).length, resets = tabla.reduce((t, e) => t + e.resets, 0);
    console.log(`  ${d.id.padEnd(22)} ${(track.length / 1000).toFixed(2)} km · ${n} coches · llegan ${acaban} · gana ${tabla[0].name} en ${fmt(tabla[0].total)} · el último en ${fmt(tabla[tabla.length - 1].total)} · ${resets} recolocaciones · ${(r.t / (r.ms / 1000)).toFixed(0)}× tiempo real`);
    if (acaban !== n) fallo(`${d.id}: solo llegan ${acaban} de ${n}`);
    if (tabla.some((e) => e.resets > 3)) fallo(`${d.id}: demasiadas recolocaciones`);
  }
}
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
process.exit(mal ? 1 : 0);
