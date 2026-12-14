// La red de calles del mapa como grafo, para trazar circuitos: nudos (vértices compartidos entre calles), aristas
// (tramos entre vértices consecutivos) y un índice de nombres.
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePack } from '../../src/core/gpack.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const sinAcentos = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export function cargarRed({ clases = [1, 2, 3, 4, 5, 6, 7, 8, 9], puentes = false, unePuntas = false, enlaces = [] } = {}) {
  const b = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'assets/map/vectors.bin.gz')));
  const v = parsePack(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  const P = v.arrays.pts, R = v.arrays.roads, names = v.meta.names;
  const ok = new Set(clases);
  const nodes = [], edges = [], roads = [];
  // nudos: los vértices a menos de 0,8 m son el mismo (las calles del mapa no comparten vértice exacto en los cruces)
  const grid = new Map();
  const node = (x, z) => {
    const cx = Math.floor(x), cz = Math.floor(z);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const l = grid.get(i + ':' + j);
      if (l) for (const k of l) if ((nodes[k].x - x) ** 2 + (nodes[k].z - z) ** 2 < 0.64) return k;
    }
    const k = nodes.length; nodes.push({ x, z, e: [] });
    const key = cx + ':' + cz; (grid.get(key) || grid.set(key, []).get(key)).push(k);
    return k;
  };
  const used = [];
  for (let i = 0; i < R.length / 10; i++) {
    const s = R[i * 10], n = R[i * 10 + 1], cls = R[i * 10 + 2], w = R[i * 10 + 3] / 100, park = R[i * 10 + 4] / 100, flags = R[i * 10 + 6], lanes = R[i * 10 + 7], layer = R[i * 10 + 8], ni = R[i * 10 + 9];
    const name = ni >= 0 ? names[ni] : '';
    const road = { i, cls, w, park, flags, lanes, layer, name, pts: [] };
    for (let k = s; k < s + n; k++) road.pts.push([P[k * 2], P[k * 2 + 1]]);
    roads.push(road);
    if (!ok.has(cls) || n < 2) continue;
    if (!puentes && ((flags & 6) || layer !== 0)) continue;
    road.cuts = road.pts.map(() => []);          // por tramo: cortes { t, x, z } donde otra calle lo cruza o acaba en él
    used.push(road);
  }
  // cruces: donde dos calles se cortan (o una acaba a menos de 4 m de la otra) se parte el tramo
  const EXT = 4, CELL = 25, cells = new Map();
  used.forEach((r, ri) => {
    for (let k = 0; k < r.pts.length - 1; k++) {
      const a = r.pts[k], c = r.pts[k + 1];
      const i0 = Math.floor((Math.min(a[0], c[0]) - EXT) / CELL), i1 = Math.floor((Math.max(a[0], c[0]) + EXT) / CELL), j0 = Math.floor((Math.min(a[1], c[1]) - EXT) / CELL), j1 = Math.floor((Math.max(a[1], c[1]) + EXT) / CELL);
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) { const key = i + ':' + j; (cells.get(key) || cells.set(key, []).get(key)).push(ri * 4096 + k); }
    }
  });
  const done = new Set();
  for (const list of cells.values()) for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
    const A = list[p], B = list[q], ra = Math.floor(A / 4096), rb = Math.floor(B / 4096);
    if (ra === rb) continue;
    const pk = A < B ? A + '|' + B : B + '|' + A;
    if (done.has(pk)) continue; done.add(pk);
    const r1 = used[ra], r2 = used[rb], k1 = A % 4096, k2 = B % 4096;
    const a = r1.pts[k1], c = r1.pts[k1 + 1], d = r2.pts[k2], f = r2.pts[k2 + 1];
    const rx = c[0] - a[0], rz = c[1] - a[1], sx = f[0] - d[0], sz = f[1] - d[1];
    const den = rx * sz - rz * sx, l1 = Math.hypot(rx, rz), l2 = Math.hypot(sx, sz);
    if (Math.abs(den) < 1e-6 * l1 * l2 || l1 < 1e-6 || l2 < 1e-6) continue;
    const t = ((d[0] - a[0]) * sz - (d[1] - a[1]) * sx) / den, u = ((d[0] - a[0]) * rz - (d[1] - a[1]) * rx) / den;
    // un tramo solo se alarga por el extremo en que su calle termina
    const lo1 = k1 === 0 ? -EXT / l1 : 0, hi1 = k1 === r1.pts.length - 2 ? 1 + EXT / l1 : 1;
    const lo2 = k2 === 0 ? -EXT / l2 : 0, hi2 = k2 === r2.pts.length - 2 ? 1 + EXT / l2 : 1;
    if (t < lo1 || t > hi1 || u < lo2 || u > hi2) continue;
    if ((t < 0 || t > 1) && (u < 0 || u > 1)) continue;         // dos puntas que solo se tocarían alargando las dos
    const x = a[0] + rx * t, z = a[1] + rz * t;
    r1.cuts[k1].push({ t, x, z }); r2.cuts[k2].push({ t: u, x, z });
  }
  for (const r of used) {
    const chain = [];
    for (let k = 0; k < r.pts.length - 1; k++) {
      const cuts = r.cuts[k].sort((p, q) => p.t - q.t);
      for (const c of cuts) if (c.t < 0) chain.push(node(c.x, c.z));
      chain.push(node(r.pts[k][0], r.pts[k][1]));
      for (const c of cuts) if (c.t >= 0 && c.t <= 1) chain.push(node(c.x, c.z));
      if (k === r.pts.length - 2) { chain.push(node(r.pts[k + 1][0], r.pts[k + 1][1])); for (const c of cuts) if (c.t > 1) chain.push(node(c.x, c.z)); }
    }
    for (let k = 0; k < chain.length - 1; k++) {
      const a = chain[k], c = chain[k + 1];
      if (a === c) continue;
      const len = Math.hypot(nodes[c].x - nodes[a].x, nodes[c].z - nodes[a].z);
      if (nodes[a].e.some((e) => (edges[e].a === c || edges[e].b === c))) continue;      // ya unidos
      const e = edges.length;
      edges.push({ a, b: c, len, road: r.i, w: r.w, park: r.park, cls: r.cls, name: r.name, oneway: !!(r.flags & 8) });
      nodes[a].e.push(e); nodes[c].e.push(e);
    }
    delete r.cuts;
  }
  // puntas sueltas: el mapa parte una calle donde cambia de ancho y a veces deja 1–2 m entre el final de un trozo y el
  // principio del siguiente (más de los 0,8 m con que se funden los vértices). Una punta (nudo con una sola arista) a
  // menos de 2,5 m de otro nudo se une a él con un tramo corto; si no, la calle queda cortada para el trazador aunque
  // en el mapa sea continua. Solo si se pide (unePuntas): los circuitos trazados antes conservan su recorrido.
  if (unePuntas) {
    const sueltas = [];
    nodes.forEach((n, i) => { if (n.e.length === 1) sueltas.push(i); });
    for (const i of sueltas) {
      const ni = nodes[i];
      if (ni.e.length !== 1) continue;
      const ei = edges[ni.e[0]], vecino = ei.a === i ? ei.b : ei.a;
      const cx = Math.floor(ni.x), cz = Math.floor(ni.z);
      let best = -1, bd = 2.5 * 2.5;
      for (let a = cx - 3; a <= cx + 3; a++) for (let c = cz - 3; c <= cz + 3; c++) for (const j of grid.get(a + ':' + c) || []) {
        if (j === i || j === vecino || !nodes[j].e.length) continue;
        const d = (nodes[j].x - ni.x) ** 2 + (nodes[j].z - ni.z) ** 2;
        if (d < bd) { bd = d; best = j; }
      }
      if (best < 0) continue;
      const ej = edges[nodes[best].e[0]];
      const e = edges.length;
      edges.push({ a: i, b: best, len: Math.sqrt(bd), road: ei.road, w: Math.min(ei.w, ej.w), park: Math.min(ei.park, ej.park), cls: Math.max(ei.cls, ej.cls), name: ei.name || ej.name, oneway: false });
      ni.e.push(e); nodes[best].e.push(e);
    }
  }
  // enlaces a mano: donde al mapa le falta un trozo de calzada (la entrada de una rotonda, por ejemplo) y la calle queda
  // cortada para el trazador aunque en la calle se pase. Cada uno une los dos nudos más cercanos a sus extremos.
  for (const [x0, z0, x1, z1] of enlaces) {
    const cerca = (x, z) => { let b = -1, bd = 36; nodes.forEach((n, i) => { if (!n.e.length) return; const d = (n.x - x) ** 2 + (n.z - z) ** 2; if (d < bd) { bd = d; b = i; } }); return b; };
    const a = cerca(x0, z0), c = cerca(x1, z1);
    if (a < 0 || c < 0 || a === c) { console.log(`   enlace (${x0}, ${z0}) – (${x1}, ${z1}): no hay nudo a menos de 6 m de algún extremo`); continue; }
    const ea = edges[nodes[a].e[0]], ec = edges[nodes[c].e[0]], e = edges.length;
    edges.push({ a, b: c, len: Math.hypot(nodes[a].x - nodes[c].x, nodes[a].z - nodes[c].z), road: ea.road, w: Math.min(ea.w, ec.w), park: 0, cls: Math.max(ea.cls, ec.cls), name: ea.name || ec.name, oneway: false });
    nodes[a].e.push(e); nodes[c].e.push(e);
  }
  return { nodes, edges, roads, names };
}

// el nudo más cercano a (x, z) entre los que tocan una calle que cumple el filtro
export function nudoCerca(red, x, z, filtro = null, max = 400) {
  let best = -1, bd = max * max;
  for (let i = 0; i < red.nodes.length; i++) {
    const n = red.nodes[i], d = (n.x - x) ** 2 + (n.z - z) ** 2;
    if (d >= bd) continue;
    if (filtro && !n.e.some((e) => filtro(red.edges[e]))) continue;
    bd = d; best = i;
  }
  return best;
}

// puntos de una calle por nombre (trozo del nombre, sin acentos): devuelve sus vértices
export function calle(red, nombre) {
  const q = sinAcentos(nombre);
  const out = [];
  for (const r of red.roads) if (r.name && sinAcentos(r.name).includes(q)) out.push(r);
  return out;
}

// ruta más corta (A*) entre dos nudos; coste = longitud × penalización por estrechez y clase, más un coste por giro
// brusco. `evita` = conjunto de aristas ya usadas (un circuito no pasa dos veces por la misma calle).
// `to` puede ser un nudo o un conjunto de nudos (se llega al primero que se alcance); `llega` = arista por la que se
// llegó a `from` (para no dar media vuelta al encadenar tramos).
export function ruta(red, from, to, { evita = null, anchoMin = 4.5, giro = 30, prohibidos = null, llega = -1, contramano = 1.1 } = {}) {
  const N = red.nodes, E = red.edges;
  // estado = (nudo, arista de llegada) para poder penalizar giros
  const dist = new Map(), prev = new Map();
  const heap = [];
  const push = (f, g, n, e) => { heap.push([f, g, n, e]); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= heap[i][0]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; i = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let i = 0; for (;;) { let l = i * 2 + 1, r = l + 1, m = i; if (l < heap.length && heap[l][0] < heap[m][0]) m = l; if (r < heap.length && heap[r][0] < heap[m][0]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; i = m; } } return top; };
  const goal = to instanceof Set ? to : new Set([to]);
  let gx = 0, gz = 0, gr = 0;
  for (const g of goal) { gx += N[g].x / goal.size; gz += N[g].z / goal.size; }
  for (const g of goal) gr = Math.max(gr, Math.hypot(N[g].x - gx, N[g].z - gz));
  const h = (n) => Math.max(0, Math.hypot(N[n].x - gx, N[n].z - gz) - gr);
  const k0 = from + ':' + llega;
  dist.set(k0, 0); push(h(from), 0, from, llega);
  while (heap.length) {
    const [, g, n, ein] = pop();
    const kk = n + ':' + ein;
    if (g > dist.get(kk) + 1e-9) continue;
    if (goal.has(n) && (n !== from || g > 0)) {
      const path = [n]; let k = kk;
      const es = [];
      while (prev.has(k)) { const p = prev.get(k); es.push(p.e); path.push(p.n); k = p.k; }
      return { nodes: path.reverse(), edges: es.reverse(), cost: g };
    }
    for (const e of N[n].e) {
      const ed = E[e];
      if (prohibidos && prohibidos.has(e)) continue;
      const m = ed.a === n ? ed.b : ed.a;
      let c = ed.len;
      if (ed.w < anchoMin) c *= 1 + (anchoMin - ed.w) * 1.5;
      if (ed.cls === 7) c *= 1.6; else if (ed.cls >= 8) c *= 1.4;
      if (evita && evita.has(e)) c *= 12;
      if (ed.oneway && ed.b === n) c *= contramano;           // a contramano: la calle está cerrada al tráfico, casi da igual
      if (e === ein) c += 900;                                   // media vuelta por donde se vino: último recurso
      else if (ein >= 0) {
        const pe = E[ein], o = pe.a === n ? pe.b : pe.a;
        const ax = N[n].x - N[o].x, az = N[n].z - N[o].z, bx = N[m].x - N[n].x, bz = N[m].z - N[n].z;
        const cos = (ax * bx + az * bz) / (Math.hypot(ax, az) * Math.hypot(bx, bz) + 1e-9);
        if (cos < 0.5) c += giro * (0.5 - cos);                // giros de más de 60°
        if (cos < -0.7) c += 400;                              // media vuelta: no
      }
      const ng = g + c, nk = m + ':' + e;
      if (ng < (dist.get(nk) ?? Infinity)) { dist.set(nk, ng); prev.set(nk, { k: kk, n, e }); push(ng + h(m), ng, m, e); }
    }
  }
  return null;
}
