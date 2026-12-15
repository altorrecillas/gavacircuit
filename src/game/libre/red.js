// Gavà abierta · la red de calles del mapa (world/roadGraph.js) para la conducción libre: se construye una sola vez,
// la primera vez que se entra en el modo, con lo que el mundo guarda de los paquetes del mapa (el motor ya se ha
// quedado los suyos: world.statics.roads, world.props, world.cars), y se reutiliza en las siguientes sesiones.
//   const red = redDe(world);              el grafo (unos 230 ms la primera vez; un móvil, más)
//   aparcadosEnCarril(world, red, true)    fuera los coches «aparcados» que están en medio de un carril (coches que
//                                          circulaban al tomar el LiDAR): no se dibujan ni chocan; false los devuelve
//   const r = new Ruta(red, red.route(…))  un camino con su línea guía, sus maniobras (giros, rotondas) y su avance
//   pistaDeRuta(red, r)                    la ruta como una pista de game/track.js (pasillo: el carril de la derecha
//                                          en las calles de doble sentido), para el piloto automático (game/driver.js)
//   colocarPruebas(red, lista, radares)    cada prueba de libre/catalogo.js en su sitio de las calles, con sus
//                                          referencias y medallas (sin three.js: también la usa tools/test/libre_logica.mjs)
import { buildRoadGraph, ROAD_FLAG } from '../../world/roadGraph.js';
import { Radar } from '../modos/radares.js';

// medallas de las rutas: tiempo respecto al de la ruta a la velocidad de cada calle (bronce … platino). Calibradas
// con tools/test/libre_logica.mjs: el piloto automático, sin pasar de 1,25 veces la velocidad de cada calle y sin
// tráfico, hace las rutas limpias en 0,64–0,70 del tiempo de referencia (oro justo); el platino pide ir bastante más
// deprisa que eso. Las de las zonas de derrape: puntos en 45 s, más en las rotondas más grandes
export const K_RUTA = [0, 0.95, 0.8, 0.66, 0.54];
export const PUNTOS_DERRAPE = [0, 2500, 6000, 11000, 18000];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let RED = null;

export function redDe(world) {
  if (RED && RED.world === world) return RED.g;
  const st = world.statics, R = st.roads;
  if (!R) throw new Error('el mundo no guarda la red de calles (world.statics.roads)');
  // (los paquetes, rehechos con lo que se guardó de ellos: el de vectores, de las colisiones; props y coches aparcados,
  // de sus dueños en el motor, ya sin lo que el despeje de los circuitos quitó)
  const vpack = { meta: { names: R.names, strides: { roads: 10 }, roadClasses: R.classes }, arrays: { pts: R.pts, roads: R.roads } };
  const ppack = { meta: world.props.meta, arrays: { props: world.props.data } };
  const cpack = { meta: world.cars.meta, arrays: { cars: world.cars.data } };
  const g = buildRoadGraph(vpack, ppack, { heightAt: (x, z) => world.terrain.heightAt(x, z), decks: world.decks && world.decks.heightAt ? world.decks : null, parked: cpack, statics: st });
  RED = { world, g };
  return g;
}

// el sitio de cada prueba en las calles: la salida de las rutas en su carril (con el sentido de la marcha) y su tiempo
// de referencia; los radares en el último cuarto de su recta, en los dos sentidos (radares[] recibe el de ida de cada
// uno; d.radarB es el de vuelta). Las que no encuentran calle quedan con d.ok = false.
export function colocarPruebas(R, lista, radares = []) {
  const q = {}, p = {};
  for (const d of lista) {
    if (d.tipo === 'ruta') {
      const a = R.nearestLane(d.desde[0], d.desde[1], 0, 0, 80, q, { cars: true });
      if (!a) { d.ok = false; continue; }
      R.lanePoint(a.group, a.lane, clamp(a.u, 4, Math.max(4, R.pieceLen(a.group) - 4)), p);
      d.x = p.x; d.z = p.z; d.hx = p.hx; d.hz = p.hz; d.calle = a.name;
      // la llegada: la calle más cercana al sitio (un mercado o un parque pueden quedar dentro de la manzana)
      let b = null;
      for (let rr = 80; !b && rr <= 320; rr *= 2) b = R.nearestLane(d.hasta[0], d.hasta[1], 0, 0, rr, q, { cars: true });
      if (!b) { d.ok = false; continue; }
      d.fx = b.x; d.fz = b.z;
      const r = R.route(d.x, d.z, d.fx, d.fz, { cars: true, hx: d.hx, hz: d.hz });
      if (!r) { d.ok = false; continue; }
      d.ref = r.time; d.largo = r.length;
      d.umbrales = K_RUTA.map((k) => (k ? Math.round(r.time * k * 1000 / 100) * 100 : 0));
    } else if (d.tipo === 'derrape') {
      const k = Math.sqrt(clamp(d.r / 33, 0.7, 2));
      d.umbrales = PUNTOS_DERRAPE.map((x) => Math.round(x * k / 500) * 500);
    } else if (d.tipo === 'radar') {
      const dx = d.b[0] - d.a[0], dz = d.b[1] - d.a[1], L = Math.hypot(dx, dz) || 1, ux = dx / L, uz = dz / L;
      const px = d.a[0] + dx * 0.72, pz = d.a[1] + dz * 0.72;
      const f = R.nearestLane(px, pz, ux, uz, 40, q, { cars: true });
      if (!f) { d.ok = false; continue; }
      const fx0 = f.x, fz0 = f.z, e = f.edge, limite = R.edgeSpeed[e] * 3.6;
      const g = R.nearestLane(px, pz, -ux, -uz, 40, p, { cars: true });
      const junto = g && Math.hypot(g.x - fx0, g.z - fz0) < 30;
      const cx = junto ? (fx0 + g.x) / 2 : fx0, cz = junto ? (fz0 + g.z) / 2 : fz0;
      const ancho = Math.max(12, (g ? Math.hypot(g.x - fx0, g.z - fz0) : 0) + R.edgeW[e] + 6);
      d.x = cx; d.z = cz; d.limite = Math.round(limite);
      d.umbrales = [0, d.limite + 30, d.limite + 60, d.limite + 90, d.limite + 120];
      d.radar = new Radar({ x: cx, z: cz, dx: ux, dz: uz, ancho, nombre: d.nombre, id: radares.length });
      d.radarB = new Radar({ x: cx, z: cz, dx: -ux, dz: -uz, ancho, nombre: d.nombre, id: radares.length });
      d.iRadar = radares.length;
      radares.push(d.radar);
    }
  }
  return lista;
}

export function aparcadosEnCarril(world, red, quitar) {
  const L = red.parkedInLanes;
  if (!L || !L.length) return 0;
  if (world.cars && world.cars.setHidden) world.cars.setHidden(quitar ? L : null);
  if (world.statics && world.statics.setParkedSolid) world.statics.setParkedSolid(L, !quitar);
  return L.length;
}

// ---------------------------------------------------------------- una ruta
// maniobra: { s (m desde la salida), tipo: 'izq' | 'der' | 'ligIzq' | 'ligDer' | 'rotonda' | 'llegada', salida (n.º de
// salida en una rotonda), calle (la calle a la que se entra) }
export class Ruta {
  constructor(red, r, { destino = '' } = {}) {
    this.red = red; this.r = r; this.destino = destino;
    const P = r.points, n = P.length >> 1;
    this.n = n; this.length = r.length; this.time = r.time;
    // distancia acumulada y la línea guía por el centro del carril que toca (world/roadGraph.js: laneOffset, que ya
    // se aparta de los coches aparcados): en las calles de doble sentido, el de la derecha más cercano al eje; en las
    // de un solo sentido y las estrechas, el centro del paso que dejan los aparcados. El desplazamiento se suaviza a lo
    // largo de la ruta (±9 m) para que no salte al cambiar de tramo, y en los cruces se queda el que traía.
    // wl, wr: el pasillo del carril (m a cada lado de la guía), para el piloto automático (pistaDeRuta)
    const s = this.s = new Float32Array(n), gx = this.gx = new Float32Array(n), gz = this.gz = new Float32Array(n);
    const dl = new Float32Array(n), wl = this.wl = new Float32Array(n), wr = this.wr = new Float32Array(n);
    const nx = new Float32Array(n), nz = new Float32Array(n);
    const c = {};
    let dl0 = 0, wl0 = 1.6, wr0 = 1.6;
    for (let i = 0; i < n; i++) {
      const px = P[i * 2], pz = P[i * 2 + 1];
      if (i) s[i] = s[i - 1] + Math.hypot(px - P[i * 2 - 2], pz - P[i * 2 - 1]);
      const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1);
      let hx = P[b * 2] - P[a * 2], hz = P[b * 2 + 1] - P[a * 2 + 1]; const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
      nx[i] = -hz; nz[i] = hx;
      const q = red.nearestLane(px, pz, hx, hz, 6, c, { cars: true });
      if (q && q.hx * hx + q.hz * hz > 0.8) {
        const e = q.edge, g = q.group, nl = red.groupLanes[g], lw = red.edgeLaneW[e];
        const dos = red.groupLanes[g ^ 1] > 0 && !red.edgeNarrow[e];
        const off = dos ? red.laneOffset(g, 0) : red.laneOffset(g, (nl - 1) / 2);
        // (x, z) del punto de la ruta respecto al eje de la calle, hacia la derecha de su sentido
        const rx = -q.hz, rz = q.hx, lado = (px - q.x) * rx + (pz - q.z) * rz + red.laneOffset(g, q.lane);
        dl0 = clamp(off - lado, -3.5, 3.5);
        if (dos) { wl0 = lw / 2; wr0 = (nl - 0.5) * lw; } else { wl0 = wr0 = (nl * lw) / 2; }
      }
      dl[i] = dl0; wl[i] = wl0; wr[i] = wr0;
    }
    for (let i = 0, j0 = 0, j1 = 0, acc = 0; i < n; i++) {
      while (j1 < n && s[j1] <= s[i] + 9) acc += dl[j1++];
      while (s[j0] < s[i] - 9) acc -= dl[j0++];
      const d = acc / Math.max(1, j1 - j0);
      gx[i] = P[i * 2] + nx[i] * d; gz[i] = P[i * 2 + 1] + nz[i] * d;
    }
    this.man = this._maniobras();
    this.hint = 0;
  }

  // el punto de la ruta más cercano a (x, z), buscando cerca del de la vez anterior: { i, s, d (distancia) }
  avance(x, z, out = this._av || (this._av = { i: 0, s: 0, d: 0 })) {
    const P = this.r.points, n = this.n;
    let i0 = Math.max(0, this.hint - 30), i1 = Math.min(n - 2, this.hint + 60);
    let best = Infinity, bi = this.hint, bt = 0;
    for (let pass = 0; pass < 2; pass++) {
      for (let i = i0; i <= i1; i++) {
        const ax = P[i * 2], az = P[i * 2 + 1], ex = P[i * 2 + 2] - ax, ez = P[i * 2 + 3] - az, l2 = ex * ex + ez * ez || 1;
        const t = clamp(((x - ax) * ex + (z - az) * ez) / l2, 0, 1), dx = ax + ex * t - x, dz = az + ez * t - z, d2 = dx * dx + dz * dz;
        if (d2 < best) { best = d2; bi = i; bt = t; }
      }
      if (best < 60 * 60 || (i0 === 0 && i1 === n - 2)) break;
      i0 = 0; i1 = n - 2;                                 // perdido: en toda la ruta
    }
    this.hint = bi;
    out.i = bi; out.s = this.s[bi] + (this.s[Math.min(n - 1, bi + 1)] - this.s[bi]) * bt; out.d = Math.sqrt(best);
    return out;
  }
  // la próxima maniobra después de s (o null)
  siguiente(s) { for (const m of this.man) if (m.s > s - 4) return m; return null; }

  _maniobras() {
    const g = this.red, r = this.r, G = r.groups, P = r.points, n = this.n, S = this.s, out = [];
    const RB = ROAD_FLAG.ROUNDABOUT, nombre = (e) => (g.edgeName[e] >= 0 ? g.names[g.edgeName[e]] : '');
    // la calle a la que se va desde el tramo q: la suya o, si no tiene nombre (un ramal, el enlace de una rotonda), la
    // primera con nombre que sigue por la ruta en menos de 250 m
    const calleDesde = (q) => {
      for (let w = q, d = 0; w < G.length && d < 250; d += g.edgeLen[G[w] >> 1], w++) { const t = nombre(G[w] >> 1); if (t) return t; }
      return '';
    };
    let k = 0;
    // (el nudo de cada cambio de tramo, en orden: el punto de la ruta más cercano, más allá del anterior)
    const indiceDe = (nd) => {
      const x = g.nodeX[nd], z = g.nodeZ[nd];
      let bi = -1, bd = 9;
      for (let i = k; i < Math.min(n, k + 800); i++) {
        const d = (P[i * 2] - x) ** 2 + (P[i * 2 + 1] - z) ** 2;
        if (d < bd) { bd = d; bi = i; } else if (bi >= 0 && d > 400) break;
      }
      if (bi >= 0) k = bi;
      return bi;
    };
    const dirEn = (i, d, o) => {                        // rumbo medio a d metros de i (d < 0: hacia atrás)
      let j = i;
      if (d < 0) while (j > 0 && S[i] - S[j] < -d) j--; else while (j < n - 1 && S[j] - S[i] < d) j++;
      const dx = d < 0 ? P[i * 2] - P[j * 2] : P[j * 2] - P[i * 2], dz = d < 0 ? P[i * 2 + 1] - P[j * 2 + 1] : P[j * 2 + 1] - P[i * 2 + 1], l = Math.hypot(dx, dz) || 1;
      o[0] = dx / l; o[1] = dz / l; return o;
    };
    const a = [0, 0], b = [0, 0];
    for (let q = 0; q < G.length - 1; q++) {
      const nd = g.groupEnd(G[q]), eIn = G[q] >> 1, eOut = G[q + 1] >> 1;
      const i = indiceDe(nd);
      if (i < 0) continue;
      const enRot = !!(g.edgeFlags[eOut] & RB);
      if (g.edgeFlags[eIn] & RB) continue;                       // dentro de la rotonda: se dijo al entrar
      if (enRot) {
        // la salida: cuántos nudos con otra calle para coches por la que salir se pasan antes de la nuestra
        let salida = 0, w = q + 1;
        while (w < G.length && (g.edgeFlags[G[w] >> 1] & RB)) {
          const n2 = g.groupEnd(G[w]);
          if (w + 1 < G.length && !(g.edgeFlags[G[w + 1] >> 1] & RB)) { salida++; break; }
          for (let l = g.nodeLeg0[n2]; l < g.nodeLeg0[n2 + 1]; l++) {
            const e = g.legEdge[l], go = e * 2 + (g.legEnd[l] ? 1 : 0);
            if (!(g.edgeFlags[e] & RB) && g.groupCars[go]) { salida++; break; }
          }
          w++;
        }
        const calle = calleDesde(Math.min(w + 1, G.length - 1));
        out.push({ s: S[i], tipo: 'rotonda', salida: Math.max(1, salida), calle });
        continue;
      }
      dirEn(i, -8, a); dirEn(i, 8, b);
      const cross = a[0] * b[1] - a[1] * b[0], dot = a[0] * b[0] + a[1] * b[1], ang = Math.atan2(cross, dot);
      const grado = g.nodeLeg0[nd + 1] - g.nodeLeg0[nd], mismo = g.edgeName[eIn] === g.edgeName[eOut] && g.edgeName[eIn] >= 0;
      if (Math.abs(ang) < 0.35) continue;
      if (grado < 3 && Math.abs(ang) < 1.0) continue;             // una curva de la calle, sin cruce
      if (mismo && Math.abs(ang) < 0.8) continue;
      const tipo = Math.abs(ang) < 0.8 ? (ang > 0 ? 'ligDer' : 'ligIzq') : ang > 0 ? 'der' : 'izq';
      out.push({ s: S[i], tipo, calle: calleDesde(q + 1) });
    }
    out.push({ s: this.length, tipo: 'llegada', calle: this.destino });
    return out;
  }
}

// la ruta como pista para el piloto automático (game/track.js): eje cada 2,5 m y el pasillo por el que puede ir
export function pistaDeRuta(red, ruta, { id = 'ruta', nombre = '' } = {}) {
  const X = ruta.gx, Z = ruta.gz, S = ruta.s, n = ruta.n, L = ruta.length, linea = [];
  let j = 0;
  // el eje, la línea guía (el centro del carril) y el pasillo, el del carril con un margen
  for (let d = 0; d <= L + 0.01; d += 2.5) {
    while (j < n - 2 && S[j + 1] < d) j++;
    const l = S[j + 1] - S[j] || 1, t = clamp((d - S[j]) / l, 0, 1);
    const x = X[j] + (X[j + 1] - X[j]) * t, z = Z[j] + (Z[j + 1] - Z[j]) * t;
    linea.push(+x.toFixed(2), +z.toFixed(2), +(Math.max(ruta.wl[j], 1.2) + 0.15).toFixed(2), +(Math.max(ruta.wr[j], 1.2) + 0.15).toFixed(2));
  }
  const m = linea.length >> 2, g0 = [linea[0], linea[1]], g1 = [linea[(m - 1) * 4], linea[(m - 1) * 4 + 1]];
  const dir = (i, k) => { const a = Math.max(0, Math.min(m - 1, i)), b = Math.max(0, Math.min(m - 1, k)); return [linea[b * 4] - linea[a * 4], linea[b * 4 + 1] - linea[a * 4 + 1]]; };
  const d0 = dir(0, 2), d1 = dir(m - 3, m - 1);
  return {
    id, nombre, cerrado: false, linea,
    controles: [{ x: g0[0], z: g0[1], dx: d0[0], dz: d0[1], ancho: 12 }, { x: g1[0], z: g1[1], dx: d1[0], dz: d1[1], ancho: 12 }],
    parrilla: [[g0[0], g0[1], Math.atan2(d0[1], d0[0])]], barreras: [],
  };
}
