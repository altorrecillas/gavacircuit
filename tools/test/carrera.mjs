// La lógica de carrera sobre el mapa real, sin navegador:
//  1) contrarreloj: el piloto automático da vueltas, se graba cada una como fantasma y se pasa por la validación
//     del servidor (server/src/validar.js), la misma que decidirá si un tiempo entra en la clasificación;
//  2) carrera: varios coches salen de la parrilla, se tocan, y se comprueba orden de llegada y tiempos.
//   node --import ./tools/test/three-hook.mjs tools/test/carrera.mjs [circuito|todos] [coche] [rivales=5]
//   DONDE=1 dice dónde se recoloca cada coche; SIGUE=P5 DESDE=100 sigue a ese coche cada medio segundo desde ese instante
import fs from 'node:fs';
import { cargarMapa, pistas, ponPista } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP, collideVehicles } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Race } from '../../src/game/race.js';
import { Recorder, GhostPlay, sampleOf } from '../../src/game/ghost.js';
import { prepararCircuitos } from '../../server/src/circuitos.js';
import { validarFantasma } from '../../server/src/validar.js';

const [cual = 'cantintorer', coche = 'urbano', nr = '5'] = process.argv.slice(2);
const { statics, ground } = await cargarMapa({ despeje: true });
const catalogo = prepararCircuitos(JSON.parse(fs.readFileSync(new URL('../../src/game/data/circuitos.json', import.meta.url))));
const fmt = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(3).padStart(6, '0')}`;
const spec = CARS.find((c) => c.id === coche);
let mal = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const piloto = (track, sp, skill, seed) => {
  const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, sp.hw + 0.45, h + 0.3, h + 1.3, false); };
  return new Driver(track, sp, { skill, seed, free, grip: (x, z) => (ground.surface(x, z) === 2 ? sp.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });
};

for (const d of pistas()) {
  if (cual !== 'todos' && d.id !== cual) continue;
  const track = new Track(d), cat = catalogo.porId.get(d.id);
  ponPista(track, statics, ground);

  // ---- 1) contrarreloj con fantasmas
  {
    const race = new Race(track, { mode: 'contrarreloj' });
    const veh = new Vehicle(spec, ground, statics), e = race.add(veh, { player: true, driver: piloto(track, spec, 1, 1) });
    race.start(1);
    const recs = [], hechas = [], st = {}, prev = {};
    let rec = null, tPrev = race.t, guard = 0, vueltas = track.closed ? 2 : 1;
    sampleOf(veh, prev); prev.t = race.t;
    while (hechas.length < vueltas && guard++ < 120 * 600) {
      const ctl = race.go ? e.driver.control(veh, STEP) : { throttle: 0, brake: 1, steer: 0 };
      veh.step(ctl, STEP); veh.impacts.length = 0;
      race.step(STEP);
      sampleOf(veh, st);
      for (const ev of race.events) {
        if (ev.type === 'linea') rec = new Recorder(ev.t, prev);
        else if (ev.type === 'vuelta') {
          rec.close(ev.ms); rec.lap = ev; recs.push(rec);
          rec = race.laps === 1 ? null : new Recorder(ev.t, prev);
        }
      }
      race.events.length = 0;
      if (rec) rec.push(race.t, st);
      for (let i = recs.length - 1; i >= 0; i--) if (recs[i].push(race.t, st)) { hechas.push(recs[i]); recs.splice(i, 1); }
      Object.assign(prev, st); prev.t = race.t;
      if (e.off > 6 || veh.flipped > 3) race.reset(e);
    }
    if (hechas.length < vueltas) fallo(`${d.id}: solo ${hechas.length} vueltas grabadas`);
    for (const r of hechas) {
      const ev = r.lap, bytes = r.bytes(), v = validarFantasma(bytes, cat, ev.ms);
      const suma = ev.sectors.reduce((a, b) => a + b, 0);
      const play = new GhostPlay(bytes), fin = play.at(ev.ms - 1);
      console.log(`  ${d.id} vuelta ${ev.lap}: ${fmt(ev.ms)} · sectores ${ev.sectors.map(fmt).join(' ')} · ${r.samples.length} muestras, ${bytes.length} bytes · servidor: ${v.ok ? 'válida' : v.error + ' — ' + v.detalle}`);
      if (!v.ok) fallo('el servidor rechaza el fantasma');
      if (suma !== ev.ms) fallo(`los sectores suman ${suma} y la vuelta ${ev.ms}`);
      if (ev.sectors.length !== cat.sectores) fallo(`${ev.sectors.length} sectores y el servidor espera ${cat.sectores}`);
      if (!ev.valid) fallo('vuelta marcada como no válida');
      if (!fin) fallo('el fantasma no se reproduce hasta el final');
      const t50 = play.timeAt(track.length / 2);
      if (!(t50 > ev.ms * 0.2 && t50 < ev.ms * 0.8)) fallo(`timeAt a media vuelta da ${t50}`);
    }
  }

  // ---- 2) carrera
  {
    const n = Math.min(+nr + 1, track.grid.length), laps = track.closed ? 2 : 1;
    const race = new Race(track, { mode: 'carrera', laps });
    for (let i = 0; i < n; i++) {
      const sp = i === 0 ? spec : CARS[i % CARS.length], veh = new Vehicle(sp, ground, statics);
      race.add(veh, { name: 'P' + i, player: i === 0, driver: piloto(track, sp, 0.86 + 0.14 * (i / Math.max(1, n - 1)), i + 7) });
    }
    race.start(2);
    let guard = 0, toques = 0, t0 = performance.now(), pasos = 0;
    const others = race.cars;
    while (race.state !== 'fin' && guard++ < 120 * 900) {
      for (const e of race.cars) {
        const ctl = race.go ? e.driver.control(e.veh, STEP, others) : { throttle: 0, brake: 1, steer: 0, hold: true };
        e.veh.step(ctl, STEP); e.veh.impacts.length = 0; pasos++;
      }
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (collideVehicles(race.cars[i].veh, race.cars[j].veh) > 1) toques++;
      race.step(STEP); race.events.length = 0;
      if (process.env.SIGUE && guard % 60 === 0) { const e = race.cars.find((c) => c.name === process.env.SIGUE); if (e && !e.finished && race.t > +(process.env.DESDE || 0)) console.log(`    ${race.t.toFixed(1)} s ${e.name} (${e.veh.pos.x.toFixed(1)}, ${e.veh.pos.z.toFixed(1)}) ${(e.veh.vel.length() * 3.6).toFixed(0)} km/h s ${e.s.toFixed(0)} lat ${e.lat.toFixed(1)} off ${e.off.toFixed(1)} idle ${e.idle.toFixed(1)} dist ${e.dist.toFixed(0)} mark ${e.mark.toFixed(0)}`); }
      for (const e of race.cars) if (!e.finished && (e.off > 6 || e.veh.flipped > 3 || e.idle > 6)) {
        // DONDE=1: dónde y por qué se recoloca cada coche (fuera de la pista, volcado o parado)
        if (process.env.DONDE) console.log(`    recoloca ${e.name} en (${e.veh.pos.x.toFixed(0)}, ${e.veh.pos.z.toFixed(0)}) a los ${race.t.toFixed(0)} s: ${e.off > 6 ? 'fuera de la pista' : e.veh.flipped > 3 ? 'volcado' : 'parado'}`);
        race.reset(e);
      }
    }
    const ms = performance.now() - t0, tabla = race.standings();
    console.log(`  ${d.id} carrera de ${n} a ${laps} vueltas: ${tabla.map((e) => `${e.place}º ${e.name} ${e.finished ? fmt(e.total) : 'no acaba'}${e.resets ? ' (' + e.resets + ' recolocaciones)' : ''}`).join(' · ')}`);
    console.log(`    ${toques} toques entre coches · ${(ms / pasos * 1000).toFixed(1)} µs por paso de coche · ${(race.t / (ms / 1000)).toFixed(1)}× tiempo real con ${n} coches`);
    if (race.state !== 'fin') fallo('la carrera no termina');
    for (let i = 1; i < tabla.length; i++) if (tabla[i].finished && tabla[i - 1].finished && tabla[i].total < tabla[i - 1].total) fallo('orden de llegada');
    if (tabla.some((e) => e.resets > 3)) fallo('demasiadas recolocaciones');
  }
}
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
