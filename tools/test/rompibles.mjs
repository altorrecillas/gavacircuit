// Lo que se rompe al chocar (game/rompibles.js), sin navegador: un coche se lanza contra farolas, semáforos, señales,
// árboles y matorrales de verdad del mapa. Todos se tienen que romper y caer al suelo sin parar ni desviar el coche, que
// solo pierde algo de velocidad; muros y fachadas lo paran igual que siempre. Y además: la repetición enseña en cada
// instante lo mismo que pasó, adelante y atrás; una hilera entera no lo deja parado; nada se queda roto al acabar.
//   node --import ./tools/test/three-hook.mjs tools/test/rompibles.mjs
import { cargarMapa } from './mapa.mjs';
import { Vehicle, STEP } from '../../src/game/vehicle.js';
import { CARS } from '../../src/game/cars.js';
import { Trees } from '../../src/world/trees.js';
import { SPECIES } from '../../src/world/treeGen.js';
import { Rompibles, ROMPIBLES } from '../../src/game/rompibles.js';
import { SEG } from '../../src/world/collision.js';
const { statics: S, ground, packs, terrain } = await cargarMapa({});
let mal = 0;
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); };
const spec = CARS[0];

// el mapa, con lo justo para romperlo: los árboles de verdad y el mobiliario sin sus modelos
const trees = new Trees(packs.tpack, terrain);
const D = packs.ppack.arrays.props, np = D.length / 6;
const props = { meta: packs.ppack.meta, types: packs.ppack.meta.types, data: D, first: packs.ppack.arrays.chunkFirst, count: packs.ppack.arrays.chunkCount, y: new Float32Array(np), hidden: new Uint8Array(np), hide(k, si = true) { this.hidden[k] = si ? 1 : 0; } };
for (let i = 0; i < np; i++) props.y[i] = terrain.heightAt(D[i * 6], D[i * 6 + 1]) + D[i * 6 + 5];
const apagadas = new Set(), weather = { setLamp(k, si) { if (si) apagadas.delete(k); else apagadas.add(k); } };
const world = { trees, props, statics: S, weather };
const camera = { position: { x: 1e6, y: 0, z: 0 }, getWorldDirection: (v) => v.set(1, 0, 0) };
function sesion() {
  const v = new Vehicle(spec, ground, S); v.assist = { brake: true };
  const me = { veh: v }, s = { g: { world, ground, camera }, entries: [me], me, veh: v, race: { t: 0 }, mode: 'carrera' };
  s.r = new Rompibles(s);
  return s;
}
// sitios con `antes` m libres y llanos delante del objeto y 14 detrás
function libre(x0, z0, x1, z1) {
  const y = ground.level(x0, z0), l = Math.hypot(x1 - x0, z1 - z0);
  for (const d of [-1.2, 0, 1.2]) { const nx = -(z1 - z0) / l * d, nz = (x1 - x0) / l * d; if (S.sweep(x0 + nx, z0 + nz, x1 + nx, z1 + nz, y + 0.2, y + 1.5, false, 3) < 1) return false; }
  // (llano a lo largo y de lado a lado: en una cuesta de lado el coche sale dando un bote)
  for (let k = 0; k <= 8; k++) {
    const x = x0 + (x1 - x0) * k / 8, z = z0 + (z1 - z0) * k / 8, nx = -(z1 - z0) / l, nz = (x1 - x0) / l;
    if (Math.abs(ground.level(x, z) - y) > 0.45 || Math.abs(ground.level(x + nx, z + nz) - ground.level(x - nx, z - nz)) > 0.16) return false;
  }
  return true;
}
const ANTES = 11;
function sitios(datos, Y, vale, cuantos, salto) {
  const L = [], n = datos.length / 6;
  for (let i = 0; i < n && L.length < cuantos; i += salto) {
    const o = i * 6; if (!vale(o)) continue;
    const x = datos[o], z = datos[o + 1];
    if (Math.abs(Y[i] - ground.level(x, z)) > 0.35) continue;
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4, c = Math.cos(a), s = Math.sin(a);
      if (libre(x - c * (ANTES + 3), z - s * (ANTES + 3), x + c * 16, z + s * 16)) { L.push({ x: x - c * ANTES, z: z - s * ANTES, h: a, i, ox: x, oz: z }); break; }
    }
  }
  return L;
}
function lanza(p, kmh, rompe = true) {
  const s = sesion(), v = s.veh, R = s.r, c = Math.cos(p.h), sn = Math.sin(p.h);
  v.place(p.x, p.z, p.h); v.vel.set(c * kmh / 3.6, 0, sn * kmh / 3.6);
  let golpe = 0, antes = 0, despues = 0, lejos = 0;
  for (let t = 0; t < 2 && lejos < ANTES + 9; t += STEP) {          // (lo que haya más allá no cuenta)
    s.race.t += STEP;
    const u = Math.hypot(v.vel.x, v.vel.z), n = R.roturas.length;
    v.step({ throttle: 0.4, brake: 0, steer: 0 });
    const w = Math.hypot(v.vel.x, v.vel.z);
    if (rompe) R.paso();
    if (R.roturas.length > n && !antes) { antes = w; despues = Math.hypot(v.vel.x, v.vel.z); }
    for (const im of v.impacts) golpe = Math.max(golpe, im.v); v.impacts.length = 0;
    lejos = (v.pos.x - p.x) * c + (v.pos.z - p.z) * sn;
  }
  return { s, R, golpe, antes, despues, lejos, lado: Math.abs(-(v.pos.x - p.x) * sn + (v.pos.z - p.z) * c) };
}
const pose = (r) => [r.gira, r.cae ? r.s : r.px, r.cae ? r.y : r.py, r.cae ? 0 : r.pz];

const suma = () => S.cir.reduce((a, x) => a + x, 0), suma0 = suma();
const casos = [];
for (const t of ['lamp_pole', 'lamp_rambla', 'tl_veh', 'tl_arm', 'tl_ped', 'sign', 'bus_pole', 'bus_totem', 'name_post', 'tl_box', 'bollard', 'bin', 'bench']) { const k = props.types.indexOf(t); casos.push([t, false, sitios(D, props.y, (o) => D[o + 3] === k, 8, 1)]); }
SPECIES.forEach((t, sp) => { const A = trees.data; casos.push([t, true, sitios(A, trees.y, (o) => A[o + 4] === sp && (sp === 7 ? A[o + 3] > 1 && A[o + 2] < 2 : A[o + 3] > 4), 8, sp === 7 ? 977 : 1)]); });
let peor = 0;
for (const [nombre, arbol, todos] of casos) {
  // (solo los sitios por los que ese coche pasa limpio cuando no hay nada que romper)
  const L = todos.filter((p) => { const q = lanza(p, 60, false); return q.golpe < 1 && q.lado < 1; });
  let rompe = 0, sigue = 0, recto = 0, caido = 0, igual = 0, pierde = 0, estorba = 0;
  for (const p of L) {
    const q = lanza(p, 60), r = q.R.roturas.find((x) => (arbol ? x.arbol === p.i : x.objetos && x.objetos.includes(p.i)));
    if (r) rompe++;
    if (q.golpe < 1 && q.lejos > ANTES + 8) sigue++;
    if (q.lado < 1.2) recto++;
    if (q.antes) pierde = Math.max(pierde, 1 - q.despues / q.antes);
    if (r) {
      // hasta que se queda quieto: en el suelo (o apoyado en algo), sin hundirse ni quedarse en el aire
      const A = {}, t0 = r.t;
      for (const tau of [0.3, 0.9, 1.7, 9]) { q.R._pon(t0 + tau, false); A[tau] = pose(r); }
      const y = r.cae ? r.y : r.py, suelo = ground.height(r.cae ? r.x + r.ux * r.s : r.px, r.cae ? r.z + r.uz * r.s : r.pz);
      if (r.fin && (r.cae ? r.gira > 0.5 && Math.abs(y - suelo) < 0.9 : Math.abs(y - suelo) < 1.6)) caido++;
      // la repetición: adelante y atrás, lo mismo
      q.R.empiezaRepeticion();
      let bien = true;
      for (const tau of [1.7, 0.3, 9, 0.9]) { q.R.repite(t0 + tau, 0); const B = pose(r); if (B.some((v, i) => Math.abs(v - A[tau][i]) > 1e-6)) bien = false; }
      q.R.repite(t0 - 0.1, 0); if (r.est || (arbol ? trees.hidden[p.i] : props.hidden[p.i])) bien = false;      // (antes del golpe, entero)
      q.R.acabaRepeticion();
      if (bien && r.est) igual++;
      // a las cámaras ya no les estorba lo roto (las colisiones del mapa; los bancos nunca lo hacen), y antes del golpe sí
      const y0 = r.yBase, tapa = () => S.sweep(p.ox - 0.6, p.oz, p.ox + 0.6, p.oz, y0 + 0.3, y0 + 1, true) < 1, roto = tapa();
      q.R.empiezaRepeticion(); q.R.repite(t0 - 0.1, 0); const sano = tapa(); q.R.acabaRepeticion();
      if ((roto && nombre !== 'bench') || (sano === false && nombre !== 'shrub' && nombre !== 'bench' && nombre !== 'name_post')) estorba++;
    }
    q.R.dispose();
  }
  peor = Math.max(peor, pierde);
  const n = L.length, quita = ROMPIBLES[arbol ? (nombre === 'shrub' ? 'matorral' : 'arbol') : nombre].frena[0];
  ok(n >= 3 && rompe === n && sigue === n && recto === n && caido === n && igual === n && !estorba,
    `${nombre.padEnd(12)} ${n} sitios · se rompen ${rompe} · el coche sigue ${sigue}, recto ${recto} · caen bien ${caido} · repetición igual ${igual} · estorban ${estorba} · pierde ${(pierde * 100).toFixed(1)} % (él solo, ${(quita * 100).toFixed(1)} %)`);
}
ok(peor <= 0.121, `como mucho se pierde de golpe un 12 % de la velocidad (${(peor * 100).toFixed(1)} %)`);
ok(!trees.hidden.some((x) => x) && !props.hidden.some((x) => x) && !apagadas.size && suma() === suma0, 'al acabar la sesión todo vuelve a estar en pie y las farolas, encendidas');

// junto a una pared, a cualquier velocidad: queda apoyado y quieto, sin pasar de la vertical hacia atrás ni meterse en el
// suelo (una farola de la prueba, con rumbos de todos lados, y todas las demás con una pared a menos de 6 m)
{
  let n = 0, mal2 = 0, junto = 0;
  const s = sesion(), R = s.r, v = s.veh, lamp = props.types.indexOf('lamp_pole'), luz2 = props.types.indexOf('lamp_rambla');
  for (let i = 0; i < np && n < 6000; i++) {
    const t = D[i * 6 + 3]; if (t !== lamp && t !== luz2) continue;
    const x = D[i * 6], z = D[i * 6 + 1];
    for (const [h, kmh] of [[0.1, 60], [1.7, 60], [3.3, 130], [4.9, 200]]) {
      const c = Math.cos(h), q = Math.sin(h);
      v.vel.set(c * kmh / 3.6, 0, q * kmh / 3.6); R.freno.clear();
      const r = R._rompe(-1 - i, v, x - c * 2, z - q * 2, null); n++;
      if (r.girFin < 0.5) { junto++; if (r.hunde < r.H * 0.8) mal2++; }
      let menos = 0; for (let tau = 0.1; tau <= 8; tau += 0.1) { R._pon(r.t + tau, false); menos = Math.min(menos, r.gira); }
      if (!r.fin || menos < -1e-6) mal2++;
      R._repone(r); R.roturas.length = 0;
    }
  }
  R.dispose();
  ok(junto > 20 && !mal2, `farolas junto a paredes: ${n} golpes (${junto} quedan casi de pie), ${mal2} no se quedan quietas`);
}
// dos cosas en el mismo sitio: cae como la más alta, se toque primero la que se toque
{
  const s = sesion(), R = s.r, v = s.veh, tipo = (t) => props.types.indexOf(t); let n = 0, mal2 = 0;
  v.vel.set(16, 0, 0);
  for (let i = 0; i < np; i++) {
    if (D[i * 6 + 3] !== tipo('sign') && D[i * 6 + 3] !== tipo('tl_box')) continue;
    let j = -1; R._cerca(props, D[i * 6], D[i * 6 + 1], 0.4, (k, o) => { if (D[o + 3] === tipo('lamp_pole')) j = k; }); if (j < 0) continue;
    R.freno.clear(); const r = R._rompe(-1 - i, v, D[i * 6] - 2, D[i * 6 + 1], null); n++;
    if (!r.cae || r.tipo !== 'lamp_pole' || r.H !== ROMPIBLES.lamp_pole.h || !props.hidden[j]) mal2++;
    R._repone(r); R.roturas.length = 0;
  }
  R.dispose(); ok(n > 20 && !mal2, `farolas con una señal o un armario pegados: ${n}, ${mal2} no caen como farolas`);
}
// en lo más tupido del monte no queda en pie nada por lo que pase el coche
{
  const s = sesion(), R = s.r, v = s.veh, c = Math.cos(0.3), q = Math.sin(0.3); let max = 0, quedan = 0;
  v.vel.set(c * 15, 0, q * 15);
  for (let d = -40; d < 40; d += 0.125) { const x = 1224 + c * d, z = -856 + q * d; R._mira(v, x, z, terrain.heightAt(x, z), 0.3, null); max = Math.max(max, R.coches.get(v).n); }
  for (let d = -38; d < 38; d += 2) R._cerca(trees, 1224 + c * d, -856 + q * d, 0.5, (k) => { if (!trees.hidden[k]) quedan++; });
  ok(R.roturas.length > 10 && quedan === 0, `monte tupido: ${max} cosas alrededor del coche, rompe ${R.roturas.length} y por donde pasa quedan en pie ${quedan}`);
  ok(R.roturas.every((r) => r.hunde >= (r.mata ? r.H : 0.9)), 'cada pieza baja lo bastante para desaparecer entera al hundirse');
  R.dispose();
}

// en Gavà abierta: lo que tira un coche del tráfico que va suelto también se rompe, y todo vuelve a su sitio cuando ha
// pasado un minuto y el jugador está lejos (antes no)
{
  const s = sesion(), R = s.r, i = props.data.findIndex((v, o) => o % 6 === 3 && v === props.types.indexOf('lamp_pole')) / 6 | 0, x = D[i * 6], z = D[i * 6 + 1];
  s.mode = 'libre'; s.veh.pos.x = x + 30; s.veh.pos.z = z;
  const d = { suelto: { y: props.y[i] }, pos: { x: x - 1, z }, vel: { x: 9, z: 0 }, heading: 0, spec: { hl: 2.1, hw: 0.9 } };
  s.trafico = { sueltos: [d] };
  R.paso(); const roto = props.hidden[i] === 1 && apagadas.has(i), frena = d.vel.x;
  const tras = (t, lejos) => { s.race.t = t; s.veh.pos.x = x + lejos; for (let k = 0; k < 3; k++) R.frame(1); return props.hidden[i] === 1; };
  d.pos.x += 500;
  const a = tras(30, 600), b = tras(90, 100), c = tras(95, 600);
  ok(roto && frena < 9 && frena > 8 && a && b && !c && !apagadas.has(i) && !R.roturas.length, `Gavà abierta: un coche suelto tira la farola (${roto}); sigue rota a los 30 s (${a}) y a los 90 s si se está cerca (${b}); lejos, vuelve (${!c})`);
  R.dispose();
}

// los muros paran igual que siempre
{
  const L = [], G = S.seg, n = G.length / 8;
  for (let i = 0; i < n && L.length < 20; i += 211) {
    const o = i * 8; if (G[o + 4] !== SEG.BUILDING && G[o + 4] !== SEG.WALL) continue;
    const ex = G[o + 2] - G[o], ez = G[o + 3] - G[o + 1], l = Math.hypot(ex, ez); if (l < 6) continue;
    const mx = (G[o] + G[o + 2]) / 2, mz = (G[o + 1] + G[o + 3]) / 2;
    for (const k of [1, -1]) { const nx = -ez / l * k, nz = ex / l * k, y = ground.level(mx + nx, mz + nz); if (G[o + 6] < y + 0.3 && G[o + 7] > y + 1.2 && libre(mx + nx * (ANTES + 3), mz + nz * (ANTES + 3), mx + nx * 0.5, mz + nz * 0.5)) { L.push({ x: mx + nx * ANTES, z: mz + nz * ANTES, h: Math.atan2(-nz, -nx) }); break; } }
  }
  const R = L.map((p) => { const q = lanza(p, 60); q.R.dispose(); return q; });
  ok(L.length >= 8 && R.every((q) => q.golpe > 2 && q.lejos < ANTES + 1), `muros y fachadas: ${L.length} sitios, paran ${R.filter((q) => q.golpe > 2 && q.lejos < ANTES + 1).length}`);
}
console.log(mal ? `FALLAN ${mal}` : 'todo bien');
process.exitCode = mal ? 1 : 0;
