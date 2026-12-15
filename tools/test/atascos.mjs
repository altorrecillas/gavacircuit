// ¿Dónde se atascan los coches con todo lo que choca en el juego? Como el harness de modos_logica.mjs (mapa entero,
// pilotos automáticos), pero con los paneles de cheurones de las curvas (game/flechas.js) en las colisiones, que en el
// juego chocan y en las otras pruebas de Node no están. Corre una vuelta (o el tramo) con cuatro coches y apunta cada
// recolocación: dónde (s de la pista, x, z) y si hay un panel cerca, con lo que dista del pasillo de carrera.
// Así salió que en Can Tries – La Barceloneta los cuatro coches se quedaban parados contra los paneles de una curva
// cerrada de una calle estrecha (flechas.js: los paneles ya no pisan el pasillo).
//   node --import ./tools/test/three-hook.mjs tools/test/atascos.mjs [circuito|todos] [sinflechas]
import { cargarMapa, pistas, ponPista } from './mapa.mjs';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP, collideVehicles } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Race } from '../../src/game/race.js';
// (el panel dibuja su textura en un lienzo: en Node, uno de mentira que no pinta nada)
const ctx2d = new Proxy({}, { get: (t, k) => (k in t ? t[k] : (k === 'createLinearGradient' || k === 'createRadialGradient') ? () => ({ addColorStop() {} }) : k === 'measureText' ? () => ({ width: 10 }) : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
globalThis.document = globalThis.document || { createElement: () => ({ width: 0, height: 0, getContext: () => ctx2d, style: {} }) };
const { Flechas } = await import('../../src/game/flechas.js');

const [quien = 'todos', sin] = process.argv.slice(2);
const { statics, ground } = await cargarMapa({ despeje: true });
const QUIETO = { throttle: 0, brake: 1, angle: 0, hold: true };
let mal = 0;

function prueba(d) {
  const T = new Track(d);
  ponPista(T, statics, ground);
  const piloto = (sp, skill, seed) => {
    const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, sp.hw + 0.45, h + 0.3, h + 1.3, false); };
    return new Driver(T, sp, { skill, seed, free, grip: (x, z) => (ground.surface(x, z) === 2 ? sp.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });
  };
  const auto = piloto(CARS[0], 0.82, 3);           // el del jugador (game/session.js: this.auto)
  let fl = null;
  if (sin !== 'sinflechas') { fl = new Flechas(T, { ground, statics, driver: auto }); fl.visible = true; }
  const race = new Race(T, { mode: 'carrera', laps: 1 }), n = Math.min(4, T.grid.length);
  for (let i = 0; i < n; i++) {
    const sp = CARS[0], veh = new Vehicle(sp, ground, statics);
    race.add(veh, { name: 'P' + i, player: i === n - 1, driver: i === n - 1 ? auto : piloto(sp, 0.84 + 0.04 * i, 11 + i * 7) });
  }
  race.start(2);
  const atascos = [];
  let guard = 0;
  while (!race.cars.every((e) => e.finished) && guard++ < 120 * 400) {
    for (const e of race.cars) { const ctl = !race.go ? QUIETO : e.driver.control(e.veh, STEP, race.cars); e.veh.step(ctl, STEP); e.veh.impacts.length = 0; }
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) collideVehicles(race.cars[i].veh, race.cars[j].veh);
    race.step(STEP); race.events.length = 0;
    for (const e of race.cars) if (!e.finished && (e.off > 6 || e.veh.flipped > 3 || e.idle > 6)) {
      const v = e.veh, panel = fl ? fl.segs.find((g) => Math.hypot((g.x0 + g.x1) / 2 - v.pos.x, (g.z0 + g.z1) / 2 - v.pos.z) < 5) : null;
      atascos.push({ e: e.name, s: Math.round(e.s ?? 0), x: v.pos.x, z: v.pos.z, por: e.off > 6 ? 'fuera' : v.flipped > 3 ? 'vuelco' : 'parado', panel });
      race.reset(e);
    }
  }
  const llegan = race.cars.filter((e) => e.finished).length, conPanel = atascos.filter((a) => a.panel).length;
  console.log(`${d.id.padEnd(22)} ${(T.length / 1000).toFixed(2)} km · llegan ${llegan} de ${n} en ${race.t.toFixed(0)} s · ${atascos.length} recolocaciones (${conPanel} junto a un panel)${fl ? ` · ${fl.nPaneles} paneles (${fl.montados.length} sobre una valla, un muro o una fachada), ${fl.sinSitio.length} sin sitio` : ''}`);
  for (const a of atascos.slice(0, 6)) console.log(`    ${a.e} s=${a.s} (${a.x.toFixed(1)}, ${a.z.toFixed(1)}) ${a.por}${a.panel ? ' · junto a un panel' : ''}`);
  // DETALLE=1: cada panel junto a un atasco, respecto al eje más cercano (lat: a la izquierda, positivo) y el pasillo
  if (process.env.DETALLE) for (const g of new Set(atascos.map((a) => a.panel).filter(Boolean))) {
    const lado = (px, pz) => { let b = 0, bd = Infinity; for (let j = 0; j < T.n; j++) { const q = Math.hypot(T.x[j] - px, T.z[j] - pz); if (q < bd) { bd = q; b = j; } } const l = Math.hypot(T.tx[b], T.tz[b]) || 1; return `s ${T.s[b].toFixed(0)} lat ${(((px - T.x[b]) * T.tz[b] - (pz - T.z[b]) * T.tx[b]) / l).toFixed(2)} (izq ${T.wl[b].toFixed(1)}, der ${T.wr[b].toFixed(1)})`; };
    console.log(`    panel: centro ${lado((g.x0 + g.x1) / 2, (g.z0 + g.z1) / 2)} · puntas ${lado(g.x0, g.z0)} / ${lado(g.x1, g.z1)}`);
  }
  if (llegan < n) { mal++; console.log(`  FALLA: ${d.id}: no llegan todos`); }
  if (conPanel > 1) { mal++; console.log(`  FALLA: ${d.id}: coches parados contra los paneles de las curvas`); }
}

for (const d of pistas()) if (quien === 'todos' || d.id === quien) prueba(d);
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
process.exit(mal ? 1 : 0);
