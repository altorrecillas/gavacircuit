// Gavà abierta sin navegador, sobre el mapa real (el de las pruebas: tools/test/mapa.mjs, con el despeje de los
// circuitos): la red de calles (libre/red.js), las salidas, cada prueba del catálogo en su sitio (colocarPruebas), las
// maniobras de cada ruta con los nombres de las calles y cada ruta conducida entera por el piloto automático de los
// circuitos con el tope de velocidad de libre/piloto.js (sin tráfico ni semáforos), para ver que se puede hacer sin
// atascarse y qué medalla saca (las medallas salen del tiempo de la ruta a la velocidad de cada calle).
//   node --import ./tools/test/three-hook.mjs tools/test/libre_logica.mjs [id de ruta]
import { cargarMapa } from './mapa.mjs';
import { redDe, colocarPruebas, aparcadosEnCarril, Ruta, pistaDeRuta } from '../../src/game/libre/red.js';
import { PRUEBAS, SALIDAS } from '../../src/game/libre/catalogo.js';
import { Track } from '../../src/game/track.js';
import { Driver } from '../../src/game/driver.js';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';

const solo = process.argv[2] || '';
const { terrain, statics, ground, packs, decks } = await cargarMapa({ despeje: true });
const world = { statics, terrain, decks, heightAt: terrain.heightAt, props: { meta: packs.ppack.meta, data: packs.ppack.arrays.props }, cars: { meta: packs.cpack.meta, data: packs.cpack.arrays.cars } };
let mal = 0, avisos = 0;
const fallo = (m) => { mal++; console.log('  FALLA: ' + m); };
const fmt = (ms) => `${Math.floor(ms / 60000)}:${((ms % 60000) / 1000).toFixed(1).padStart(4, '0')}`;
const MED = ['sin medalla', 'bronce', 'plata', 'oro', 'platino'];

let t = performance.now();
const red = redDe(world);
const quitados = aparcadosEnCarril(world, red, true);
console.log(`red de calles: ${Math.round(performance.now() - t)} ms · ${red.nEdges} tramos · ${quitados} aparcados quitados de los carriles`);

// ---- las salidas: en un carril, cerca de donde dice el catálogo
const q = {};
for (const [id, s] of Object.entries(SALIDAS)) {
  const c = red.nearestLane(s.x, s.z, 0, 0, 120, q, { cars: true });
  if (!c) { fallo(`salida ${id} sin calle`); continue; }
  const d = Math.hypot(c.x - s.x, c.z - s.z);
  console.log(`salida ${s.nombre}: «${c.name}» a ${d.toFixed(0)} m`);
  if (d > 40) fallo(`la salida ${id} queda a ${d.toFixed(0)} m de su calle`);
}

// ---- las pruebas en su sitio
const lista = PRUEBAS.map((d) => ({ ...d, ok: true })), radares = [];
t = performance.now();
colocarPruebas(red, lista, radares);
console.log(`\npruebas colocadas en ${Math.round(performance.now() - t)} ms: ${lista.filter((d) => d.ok).length} de ${lista.length}`);
for (const d of lista) {
  if (!d.ok) { fallo(`${d.tipo} ${d.id} «${d.nombre}» no encuentra calle o ruta`); continue; }
  if (d.tipo === 'ruta') console.log(`  ruta ${d.id}: desde «${d.calle}» · ${(d.largo / 1000).toFixed(2)} km · referencia ${fmt(d.ref * 1000)} · oro ${fmt(d.umbrales[3])}`);
  else if (d.tipo === 'radar') {
    const off = Math.abs((d.x - d.a[0]) * (d.b[1] - d.a[1]) - (d.z - d.a[1]) * (d.b[0] - d.a[0])) / Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
    console.log(`  radar ${d.id}: límite ${d.limite} km/h · ancho ${(d.radar.half * 2).toFixed(0)} m · a ${off.toFixed(1)} m de su recta · bronce ${d.umbrales[1]} km/h`);
    if (off > 25) fallo(`el radar ${d.id} se ha ido de su recta`);
  } else {
    const c = red.nearestLane(d.x, d.z, 0, 0, d.r, q, { cars: true });
    console.log(`  derrape ${d.id}: r ${d.r} m · ${c ? '«' + c.name + '» a ' + Math.hypot(c.x - d.x, c.z - d.z).toFixed(0) + ' m del centro' : 'SIN CALLE'} · oro ${d.umbrales[3]}`);
    if (!c) fallo(`la zona ${d.id} no tiene calle dentro`);
  }
}

// ---- cada ruta, conducida
const sp = CARS.find((c) => c.id === 'marina') || CARS[0];
const pt = { x: 0, z: 0 }, free = (x, z) => { pt.x = x; pt.z = z; const h = ground.level(x, z); return !statics.pushOut(pt, sp.hw + 0.35, h + 0.3, h + 1.3, false); };
console.log(`\nrutas conducidas (${sp.nombre || sp.id}, piloto con tope ×1,25 de la velocidad de cada calle, sin tráfico):`);
for (const d of lista) {
  if (d.tipo !== 'ruta' || !d.ok || (solo && d.id !== solo)) continue;
  const r = red.route(d.x, d.z, d.fx, d.fz, { cars: true, hx: d.hx, hz: d.hz });
  const ruta = new Ruta(red, r, { destino: d.destino });
  const man = ruta.man.filter((m) => m.tipo !== 'llegada');
  const sinNombre = man.filter((m) => !m.calle).length;
  console.log(`  ${d.id} «${d.nombre}»: ${man.length} maniobras (${sinNombre} sin nombre de calle) · ${man.slice(0, 4).map((m) => m.tipo + '→' + (m.calle || '?')).join(', ')}…`);
  const drv = new Driver(new Track(pistaDeRuta(red, ruta, { id: 'auto' })), sp, { skill: 0.82, seed: 7, free, alto: (x, z) => ground.level(x, z), circuito: false });
  drv.useNitro = false;
  const veh = new Vehicle(sp, ground, statics);
  veh.place(d.x, d.z, Math.atan2(d.hz, d.hx));
  const av = {};
  let tt = 0, lim = 14, tl = 0, atasco = 0, golpes = 0, resets = 0, lleg = false, sMax = 0, tAv = 0;
  const donde = [];
  const t0 = performance.now();
  while (tt < 1800) {
    if ((tl -= STEP) <= 0) {
      tl = 0.25;
      const c = red.nearestLane(veh.pos.x, veh.pos.z, Math.cos(veh.heading), Math.sin(veh.heading), 8, q, { cars: true });
      lim = c ? Math.max(8, red.edgeSpeed[c.edge] * 1.25) : 14;
    }
    const c = drv.control(veh, STEP, null), v = Math.abs(veh.speed);
    if (v > lim + 0.4) { c.throttle = 0; c.brake = Math.min(1, Math.max(0.08, (v - lim) * 0.35)); c.nitro = false; }
    else if (v > lim - 1.5) c.throttle = Math.min(c.throttle, 0.3);
    veh.step(c, STEP);
    for (const im of veh.impacts) if (im.v > 3) { golpes++; if (golpes <= 3 || golpes % 200 === 0) donde.push(`${Math.round(im.x)},${Math.round(im.z)} a ${im.v.toFixed(0)} m/s (${(av.s ?? 0).toFixed(0)} m)`); }
    veh.impacts.length = 0;
    tt += STEP;
    if (v < 0.5) atasco += STEP; else atasco = 0;
    // sin avanzar por la ruta en 20 s (dando vueltas o empujando algo): también atascado
    if ((tAv += STEP) > 1) { tAv = 0; ruta.avance(veh.pos.x, veh.pos.z, av); if (av.s > sMax + 10) { sMax = av.s; atasco = Math.min(atasco, 0); veh._tq = tt; } else if (tt - (veh._tq ?? 0) > 20) { atasco = 99; veh._tq = tt; } }
    if (atasco > 8 || veh.flipped > 3) {
      // como la R del juego: de vuelta a la ruta, un poco más adelante
      resets++; atasco = 0;
      ruta.avance(veh.pos.x, veh.pos.z, av);
      donde.push(`atascado en ${Math.round(veh.pos.x)},${Math.round(veh.pos.z)} (${av.s.toFixed(0)} m de la ruta, a ${av.d.toFixed(1)} m de la línea)`);
      const i = Math.min(ruta.n - 2, av.i + 4);
      veh.place(ruta.gx[i], ruta.gz[i], Math.atan2(ruta.gz[i + 1] - ruta.gz[i], ruta.gx[i + 1] - ruta.gx[i]));
    }
    if (Math.hypot(veh.pos.x - d.fx, veh.pos.z - d.fz) < 14) { lleg = true; break; }
  }
  const ms = tt * 1000, m = d.umbrales.reduce((b, u, i) => (i && ms <= u ? i : b), 0);
  console.log(`    ${lleg ? 'llega' : 'NO LLEGA'} en ${fmt(ms)} (${MED[m]}; bronce ${fmt(d.umbrales[1])}, oro ${fmt(d.umbrales[3])}) · ${golpes} golpes · ${resets} vueltas a la calle · ${Math.round(performance.now() - t0)} ms de cálculo`);
  if (donde.length) console.log('    ' + donde.slice(0, 8).join(' · '));
  if (!lleg) fallo(`el piloto no acaba la ruta ${d.id}`);
  // (atascos: casi siempre algo fijo en medio del carril que el mapa no aparta: un seto o un muro sobre el eje del OSM,
  // un contenedor; GavaNite tools/review/trafico/carriles.mjs los lista. Se avisa; falla si no llega)
  else if (resets > 2) { avisos++; console.log(`  AVISO: la ruta ${d.id} atasca al piloto ${resets} veces (lo que hay en medio, arriba)`); }
}
console.log(mal ? `\n${mal} cosas mal` : `\ntodo bien${avisos ? ' (' + avisos + ' avisos)' : ''}`);
process.exit(mal ? 1 : 0);
