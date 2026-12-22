// Dificultad de los rivales (game/dificultad.js), sin navegador y sobre el mapa real: la vuelta lanzada del piloto
// automático con los mandos de cada q, frente a la referencia de las medallas (data/referencias.js).
//   node --import ./tools/test/three-hook.mjs tools/test/dificultad.mjs tabla      mide q = 0…1 en todos los circuitos
//        y coches y escribe src/game/data/ritmos.js (hay que volver a pasarlo si cambian la física, los coches, los
//        circuitos o mandos(); después, las referencias: tools/circuitos/referencias.mjs)
//   node --import ./tools/test/three-hook.mjs tools/test/dificultad.mjs [comprueba] [circuito,…]
//        el más rápido y el más lento de cada nivel: ¿van al ritmo de su medalla, y se nota el paso de un nivel a otro?
//   node --import ./tools/test/three-hook.mjs tools/test/dificultad.mjs carreras [circuito,…] [coche]
//        carreras enteras con cinco rivales y la goma (como game/session.js): un «jugador» que va al ritmo de cada
//        medalla sale el último en cada nivel; ¿en qué puesto acaba? (cada nivel, un puesto más atrás que el anterior)
import fs from 'node:fs';
import path from 'node:path';
import { cargarMapa, pistas, ponPista, ROOT } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP, collideVehicles } from '../../src/game/vehicle.js';
import { Race } from '../../src/game/race.js';
import { CARS } from '../../src/game/cars.js';
import { REFERENCIAS } from '../../src/game/data/referencias.js';
import { NIVELES, mandos, qDe, vueltaRival, goma } from '../../src/game/dificultad.js';

const [que = 'comprueba', cuales = 'todos', coches = 'todos'] = process.argv.slice(2);
const { statics, ground } = await cargarMapa({ despeje: true });
const PISTAS = pistas().filter((d) => (cuales === 'todos' || cuales.split(',').includes(d.id)) && REFERENCIAS.circuitos[d.id]);
const COCHES = CARS.filter((c) => coches === 'todos' || coches.split(',').includes(c.id));
const media = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);

// la vuelta lanzada (la segunda en un circuito; la pasada entera en un tramo) con unos mandos: { t (s), golpes }
function vuelta(track, spec, m) {
  const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
  const veh = new Vehicle(spec, ground, statics);
  const drv = new Driver(track, spec, { skill: m.habilidad, free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) }).ajusta(m);
  const g0 = track.grid[0]; veh.place(g0.x, g0.z, g0.h);
  const laps = track.closed ? 2 : 1, G = track.gates;
  let t = 0, next = 0, lap = -1, tLap = 0, golpes = 0, px = veh.pos.x, pz = veh.pos.z;
  const times = [];
  while (t < 90 + laps * track.length / 4 && times.length < laps) {
    veh.step(drv.control(veh, STEP), STEP); t += STEP;
    if (times.length === laps - 1) golpes += veh.impacts.length;
    veh.impacts.length = 0;
    const f = track.crosses(G[next], px, pz, veh.pos.x, veh.pos.z);
    if (f >= 0) {
      const tc = t - STEP * (1 - f);
      if (next === 0 && lap < 0) { lap = 0; tLap = tc; }
      else if (track.closed && next === 0) { times.push(tc - tLap); tLap = tc; lap++; }
      else if (!track.closed && next === G.length - 1) times.push(tc - tLap);
      next = (next + 1) % G.length;
    }
    px = veh.pos.x; pz = veh.pos.z;
  }
  return { t: times.length === laps ? times[laps - 1] : null, golpes };
}

// lo que tarda, en veces la referencia, con los mandos m: media de circuitos y coches (y la peor y la mejor)
const pistasMontadas = PISTAS.map((d) => { const track = new Track(d); return { d, track }; });
function mide(m) {
  const r = [], porCoche = {};
  let golpes = 0, sin = 0;
  for (const { d, track } of pistasMontadas) {
    ponPista(track, statics, ground);
    for (const spec of COCHES) {
      const ref = REFERENCIAS.circuitos[d.id][spec.id] / 1000;
      const v = vuelta(track, spec, m);
      if (!v.t) { sin++; continue; }
      r.push(v.t / ref); (porCoche[spec.id] ||= []).push(v.t / ref); golpes += v.golpes;
    }
  }
  return { k: media(r), min: Math.min(...r), max: Math.max(...r), golpes, sin, porCoche: Object.fromEntries(Object.entries(porCoche).map(([k, a]) => [k, media(a)])) };
}
const f3 = (x) => x.toFixed(3);

// una carrera: el jugador (un piloto automático con el ritmo `paso`) sale el último tras n rivales del nivel nv; la
// goma, como en game/session.js. Devuelve su puesto (y si la carrera ha terminado)
function carrera(track, spec, nv, paso, n = 5, seed = 1) {
  const race = new Race(track, { mode: 'carrera', laps: track.closed ? 3 : 1 });
  const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, spec.hw + 0.45, h + 0.3, h + 1.3, false); };
  const piloto = (m, sd) => new Driver(track, spec, { skill: m.habilidad, seed: sd, free, grip: (x, z) => (ground.surface(x, z) === 2 ? spec.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) }).ajusta(m);
  for (let i = 0; i < n; i++) race.add(new Vehicle(spec, ground, statics), { name: 'R' + i, driver: piloto(mandos(qDe(vueltaRival(nv, i, n))), 11 + i * 7 + seed), slot: i });
  const me = race.add(new Vehicle(spec, ground, statics), { name: 'yo', player: true, driver: piloto(mandos(qDe(paso)), 3 + seed), slot: n });
  race.start(2);
  const E = race.cars;
  let guard = 0;
  while (race.state !== 'fin' && !me.finished && guard++ < 120 * 900) {
    for (const e of E) {
      if (e !== me) e.driver.goma = race.go && !me.finished && !e.finished ? goma(nv, e.dist - me.dist) : 0;
      // (el jugador no espera a que le dejen sitio: va por su trazada y, si hace falta, pasa tocando, como una persona;
      // el piloto automático, con los demás, se queda detrás en cuanto no cabe)
      const ctl = race.go ? e.driver.control(e.veh, STEP, e === me ? null : E) : { throttle: 0, brake: 1, steer: 0, hold: true };
      e.veh.step(ctl, STEP); e.veh.impacts.length = 0;
    }
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) collideVehicles(E[i].veh, E[j].veh);
    race.step(STEP); race.events.length = 0;
    // el rebufo, como en game/session.js (_substep): pegado detrás de otro (4–26 m, en su línea) frena menos el aire
    if (guard % 6 === 0) for (const e of E) {
      let k = 0;
      if (race.go && e.veh.speed > 22) for (const o of E) {
        if (o === e || o.s === undefined || e.s === undefined) continue;
        const gap = track.ahead(e.s, o.s);
        if (gap > 4 && gap < 26 && Math.abs(o.lat - e.lat) < 1.4) k = Math.max(k, 1 - (gap - 4) / 22);
      }
      e.veh.draft += (k - e.veh.draft) * 0.2;
    }
    for (const e of E) if (!e.finished && (e.off > 6 || e.veh.flipped > 3 || e.idle > 6)) race.reset(e);
  }
  return me.finished ? E.filter((e) => e.finished && e.total < me.total).length + 1 : null;
}

if (que === 'carreras') {
  // el «jugador»: al ritmo de cada medalla (el platino, como el mejor piloto automático: no puede ir más rápido que él)
  const JUG = [['novato', 1.26], ['principiante', 1.2], ['bronce', 1.12], ['plata', 1.06], ['oro', 1.02], ['platino', 1.0]];
  const spec = COCHES[0];
  const tabla = JUG.map(() => NIVELES.map(() => []));
  for (const { d, track } of pistasMontadas) {
    ponPista(track, statics, ground);
    const fila = [];
    JUG.forEach(([, paso], j) => NIVELES.forEach((nv, k) => { const p = carrera(track, spec, nv, paso, 5, d.id.length); tabla[j][k].push(p ?? 6); fila.push(p ?? '–'); }));
    console.log(`${d.id.padEnd(17)} ${JUG.map(([n], j) => n.slice(0, 5) + ' ' + fila.slice(j * NIVELES.length, (j + 1) * NIVELES.length).join(' ')).join(' · ')}`);
  }
  console.log(`\npuesto medio (de 6, saliendo el último) · ${NIVELES.map((x) => x.t).join(' / ')}`);
  let mal = 0;
  JUG.forEach(([n], j) => {
    const pm = tabla[j].map(media), gana = tabla[j].map((a) => a.filter((p) => p === 1).length);
    console.log(`  ${n.padEnd(13)} ${pm.map((x) => x.toFixed(1).padStart(4)).join('  ')}   victorias ${gana.join(' / ')} de ${tabla[j][0].length}`);
    // con cada nivel, igual o más atrás (medio puesto de margen por la suerte de las carreras)
    for (let k = 1; k < pm.length; k++) if (pm[k] < pm[k - 1] - 0.5) { mal++; console.log(`  FALLA ${n}: en ${NIVELES[k].t} acaba mejor que en ${NIVELES[k - 1].t}`); }
  });
  // lo que se busca (con margen: en calles estrechas los toques entre coches dan y quitan puestos): un principiante
  // (más lento que el bronce) sube al podio en fácil y gana alguna, y en normal no; con ritmo de plata se gana en
  // normal y con el de oro, en difícil; y de fácil a leyenda, quien va a ritmo de medalla lo nota (abajo)
  const pm = (j, k) => media(tabla[j][k]), gana = (j, k) => tabla[j][k].filter((p) => p === 1).length;
  const mira = (ok, texto) => { if (!ok) mal++; console.log(`  ${ok ? 'bien ' : 'FALLA'} ${texto}`); };
  mira(pm(1, 0) <= 3 && gana(1, 0) >= 1, `un principiante, en fácil: puesto medio ${pm(1, 0).toFixed(1)}, ${gana(1, 0)} victorias`);
  mira(pm(1, 1) >= 4, `un principiante, en normal: puesto medio ${pm(1, 1).toFixed(1)}`);
  mira(pm(3, 1) <= 2.5, `con ritmo de plata, en normal: puesto medio ${pm(3, 1).toFixed(1)}`);
  mira(pm(4, 2) <= 2.7, `con ritmo de oro, en difícil: puesto medio ${pm(4, 2).toFixed(1)}`);
  // (de fácil a leyenda se tiene que notar: al menos 1,5 puestos peor y, sin ritmo de platino, ninguna victoria en
  // leyenda; con ritmo de oro se queda en un 2,8 de media porque el último de leyenda va más lento que el oro)
  for (const j of [2, 3, 4]) mira(pm(j, 3) - pm(j, 0) >= 1.5 && gana(j, 3) === 0, `con ritmo de ${JUG[j][0]}, de fácil a leyenda: del ${pm(j, 0).toFixed(1)} al ${pm(j, 3).toFixed(1)}, ${gana(j, 3)} victorias en leyenda`);
  console.log(mal ? `${mal} cosas mal` : 'todo bien');
  process.exitCode = mal ? 1 : 0;
} else if (que === 'tabla') {
  const Q = [], V = [];
  for (let q = 0; q <= 1.0001; q += 0.1) {
    const m = mandos(q), r = mide(m);
    console.log(`q ${q.toFixed(1)} · plan ${m.plan.toFixed(3)} gas ${m.gas.toFixed(2)} ${m.nitro ? 'nitro' : 'sin nitro'} hab ${m.habilidad.toFixed(2)} → ${f3(r.k)} (${f3(r.min)}–${f3(r.max)}) · ${Object.entries(r.porCoche).map(([k, v]) => k + ' ' + f3(v)).join(' ')} · golpes ${r.golpes}${r.sin ? ' · SIN VUELTA ' + r.sin : ''}`);
    Q.push(+q.toFixed(2)); V.push(+r.k.toFixed(4));
  }
  // (la tabla tiene que crecer con q para poder invertirla: si no, se aplana)
  for (let i = 1; i < V.length; i++) if (V[i] < V[i - 1] + 0.001) V[i] = +(V[i - 1] + 0.001).toFixed(4);
  const out = path.join(ROOT, 'src/game/data/ritmos.js');
  fs.writeFileSync(out, `// Generado por tools/test/dificultad.mjs (no se edita a mano): lo que tarda la vuelta lanzada de un rival según su q
// (game/dificultad.js, mandos), en veces la referencia de las medallas; media de ${PISTAS.length} circuitos y ${COCHES.length} coches.
export const RITMOS = { fecha: '${new Date().toISOString().slice(0, 10)}', q: ${JSON.stringify(Q)}, vuelta: ${JSON.stringify(V)} };
`);
  console.log('escrito ' + path.relative(ROOT, out));
} else {
  // cada nivel: el rival más rápido y el más lento de una parrilla de seis
  let mal = 0;
  const res = [];
  for (const nv of NIVELES) {
    const quiere = [vueltaRival(nv, 0, 6), vueltaRival(nv, 5, 6)];
    const r = quiere.map((v) => mide(mandos(qDe(v))));
    res.push(r);
    const ok = r.every((x, i) => Math.abs(x.k - quiere[i]) < 0.02 && !x.sin);
    if (!ok) mal++;
    console.log(`${ok ? 'bien ' : 'FALLA'} ${nv.t.padEnd(8)} el más rápido ${f3(r[0].k)} (pide ${f3(quiere[0])}; de ${f3(r[0].min)} a ${f3(r[0].max)}) · el más lento ${f3(r[1].k)} (pide ${f3(quiere[1])}) · golpes ${r[0].golpes + r[1].golpes}${r[0].sin + r[1].sin ? ' · sin vuelta ' + (r[0].sin + r[1].sin) : ''}`);
  }
  // de un nivel al siguiente, el más rápido gana al menos un 3 % por vuelta
  for (let i = 1; i < res.length; i++) {
    const d = res[i - 1][0].k - res[i][0].k;
    if (d < 0.03) { mal++; console.log(`FALLA de ${NIVELES[i - 1].t} a ${NIVELES[i].t} solo cambia un ${(d * 100).toFixed(1)} % por vuelta`); }
    else console.log(`bien  de ${NIVELES[i - 1].t} a ${NIVELES[i].t}: ${(d * 100).toFixed(1)} % por vuelta`);
  }
  console.log(mal ? `${mal} cosas mal` : 'todo bien');
  process.exitCode = mal ? 1 : 0;
}
