// Construye los circuitos del juego sobre las calles reales del mapa.
//   node --import ./tools/test/three-hook.mjs tools/circuitos/construye.mjs [id ...] [--plano]
// Lee tools/circuitos/definiciones.mjs (por dónde pasa cada circuito) y escribe, por circuito,
//   src/game/data/pistas/<id>.json   eje de la pista cada 2,5 m con el ancho libre a cada lado, controles de paso,
//                                    vallas que cierran las bocacalles, parrilla de salida
// y el índice src/game/data/circuitos.json (lo comparten el juego y el servidor de clasificaciones).
// Con --plano dibuja además tools/circuitos/planos/<id>.jpg.
import fs from 'node:fs';
import path from 'node:path';
import { cargarRed, nudoCerca, ruta, sinAcentos, ROOT } from './red.mjs';
import { cargarMapa } from '../test/mapa.mjs';
import { SURF } from '../../src/world/ground.js';
import { DEFINICIONES, ENLACES } from './definiciones.mjs';

const PASO = 2.5;
const args = process.argv.slice(2);
const plano = args.includes('--plano');
const solo = args.filter((a) => !a.startsWith('--'));
const redBase = cargarRed({ clases: [2, 3, 4, 5, 6, 7, 8] });   // sin calles peatonales (9): ramblas y paseos con bancos y árboles
const redUnida = cargarRed({ clases: [2, 3, 4, 5, 6, 7, 8], unePuntas: true, enlaces: ENLACES });   // con las calles partidas por el mapa unidas (def.unePuntas)
let red = redBase;
const { terrain, statics, ground } = await cargarMapa();

// ---- rayo contra lo sólido del mapa a la altura de un coche: distancia hasta el primer obstáculo (o max)
function rayo(x, z, dx, dz, max) {
  const h = terrain.heightAt(x, z);
  return statics.sweep(x, z, x + dx * max, z + dz * max, h + 0.3, h + 1.3, false) * max;
}
// ¿se puede rodar por (x, z)? Calzada o plataforma, y nada sólido a menos de 0,45 m
const CLR = 0.45, _pt = { x: 0, z: 0 };
function rodable(x, z, todoAsfalto) {
  if (!todoAsfalto) { const k = ground.surface(x, z); if (k !== SURF.ASPHALT && k !== SURF.PLATFORM) return false; }
  const h = terrain.heightAt(x, z);
  _pt.x = x; _pt.z = z;
  return !statics.pushOut(_pt, CLR, h + 0.3, h + 1.3, false);
}

function construye(def) {
  const aviso = [];
  red = def.unePuntas ? redUnida : redBase;
  // ---- 1. puntos de paso: cada uno es una zona (los nudos a menos de 25 m, de la calle pedida si se nombra)
  const way = def.paso.map((w, wi) => {
    const [name, x, z] = typeof w[0] === 'string' ? w : [null, w[0], w[1]];
    const q = name && sinAcentos(name);
    const filtro = q ? (e) => e.name && sinAcentos(e.name).includes(q) : (e) => e.cls <= 8;
    const near = nudoCerca(red, x, z, filtro, 500);
    if (near < 0) throw new Error(`${def.id}: no hay calle cerca de ${JSON.stringify(w)}`);
    const set = new Set([near]);
    // (también los que están a 12 m del más cercano: las carreteras de dos carriles son dos líneas sin unir)
    if (wi > 0 && w[3] !== 0) { const r = w[3] ?? 25, c = red.nodes[near]; red.nodes.forEach((n, i) => { if (n.e.length >= 2 && ((n.x - x) ** 2 + (n.z - z) ** 2 < r * r || (n.x - c.x) ** 2 + (n.z - c.z) ** 2 < 144) && n.e.some((e) => filtro(red.edges[e]))) set.add(i); }); }
    return { near, set };
  });
  // ---- 2. ruta
  const usados = new Set(); let nodos = [way[0].near]; const aristas = [];
  const tramos = def.cerrado ? way.length : way.length - 1;
  let cur = way[0].near, llega = -1;
  for (let i = 0; i < tramos; i++) {
    const last = def.cerrado && i === tramos - 1;
    const r = ruta(red, cur, last ? way[0].near : way[i + 1].set, { evita: usados, anchoMin: def.anchoMin ?? 5, llega });
    if (!r) throw new Error(`${def.id}: sin ruta entre los puntos ${i} y ${i + 1}`);
    if (process.env.TRAZA) console.log(`  ${def.id} tramo ${i}: ${r.edges.reduce((t, e) => t + red.edges[e].len, 0).toFixed(0)} m de (${red.nodes[cur].x.toFixed(0)}, ${red.nodes[cur].z.toFixed(0)}) a (${red.nodes[r.nodes[r.nodes.length - 1]].x.toFixed(0)}, ${red.nodes[r.nodes[r.nodes.length - 1]].z.toFixed(0)})`);
    for (const e of r.edges) { if (usados.has(e)) aviso.push('repite un tramo de ' + (red.edges[e].name || 'calle sin nombre')); usados.add(e); aristas.push(e); }
    nodos = nodos.concat(r.nodes.slice(1));
    cur = r.nodes[r.nodes.length - 1]; llega = r.edges[r.edges.length - 1];
  }
  for (let i = 1; i < aristas.length; i++) if (aristas[i] === aristas[i - 1]) { const e = red.edges[aristas[i]], n0 = red.nodes[e.a]; aviso.push(`MEDIA VUELTA en (${n0.x.toFixed(0)}, ${n0.z.toFixed(0)}): la ruta va y vuelve por ${e.name || 'la misma calle'}`); }
  if (def.cerrado) nodos.pop();
  const seen = new Map();
  nodos.forEach((n, i) => { if (seen.has(n)) aviso.push(`pasa dos veces por el nudo (${red.nodes[n].x.toFixed(0)}, ${red.nodes[n].z.toFixed(0)})`); seen.set(n, i); });
  // ---- 3. eje: remuestreo cada PASO y suavizado sin salirse de la calzada
  const raw = nodos.map((n) => [red.nodes[n].x, red.nodes[n].z]);
  const N0 = raw.length, closed = def.cerrado;
  const cum = [0];
  for (let i = 1; i <= (closed ? N0 : N0 - 1); i++) { const a = raw[i - 1], b = raw[i % N0]; cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const total0 = cum[cum.length - 1];
  const n = Math.round(total0 / PASO);
  let pts = [];
  { let k = 0; for (let i = 0; i < (closed ? n : n + 1); i++) { const s = i * total0 / n; while (k < cum.length - 2 && cum[k + 1] < s) k++; const a = raw[k % N0], b = raw[(k + 1) % N0], t = (s - cum[k]) / (cum[k + 1] - cum[k] || 1); pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]); } }
  let M = pts.length; const base = pts.map((p) => p.slice());
  const at = (i) => (closed ? ((i % M) + M) % M : Math.max(0, Math.min(M - 1, i)));
  const dmax = def.suaviza ?? 2.2;
  for (let it = 0; it < 60; it++) {
    const nx = pts.map((p, i) => {
      if (!closed && (i === 0 || i === M - 1)) return p;
      const a = pts[at(i - 1)], b = pts[at(i + 1)];
      let x = p[0] + 0.5 * ((a[0] + b[0]) / 2 - p[0]), z = p[1] + 0.5 * ((a[1] + b[1]) / 2 - p[1]);
      const dx = x - base[i][0], dz = z - base[i][1], d = Math.hypot(dx, dz);
      if (d > dmax) { x = base[i][0] + dx / d * dmax; z = base[i][1] + dz / d * dmax; }
      return [x, z];
    });
    pts = nx;
  }
  // ---- despeje: como en un circuito urbano de verdad, la calle se cierra y se vacía. Los coches aparcados y los
  // contenedores que están sobre la calzada a menos de 9 m del eje se retiran (el juego los quita del mapa al
  // arrancar: world.js) y aquí dejan de contar como obstáculo.
  const quitados = new Map();
  {
    const B = statics.box, BN = statics.BOXN;
    for (let i = 0; i < M; i += 2) {
      const q = statics.query(pts[i][0], pts[i][1], 9.5);
      for (const b of q.box) {
        const o = b * BN;
        if (quitados.has(b) || B[o + 6] > 1) continue;                    // solo coches (0) y contenedores (1)
        if ((B[o] - pts[i][0]) ** 2 + (B[o + 1] - pts[i][1]) ** 2 > 81) continue;
        const k = ground.surface(B[o], B[o + 1]);
        if (!def.todoAsfalto && k !== SURF.ASPHALT && k !== SURF.PLATFORM) continue;
        quitados.set(b, [B[o + 7], B[o + 8]]);
        B[o + 7] = 1e9; B[o + 8] = -1e9;                                  // sin altura: ninguna consulta lo ve
      }
    }
  }
  // ---- 4. pasillo: en cada punto, un corte transversal de ±9 m dice por dónde se puede rodar (calzada o plataforma
  // sin obstáculos). Si el eje de la calle cae en una mediana con árboles, la pista se pasa al carril (el de la derecha
  // si hay dos), sin cambiar de lado de un punto al siguiente.
  const HALF = 9, DS = 0.25, NS = Math.round(HALF / DS) * 2 + 1;
  const dirOf = () => pts.map((p, i) => { const a = pts[at(i - 1)], b = pts[at(i + 1)]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  const corte = (x, z, lx, lz) => {
    const out = new Uint8Array(NS);
    for (let k = 0; k < NS; k++) { const o = (k - (NS - 1) / 2) * DS; out[k] = rodable(x + lx * o, z + lz * o, def.todoAsfalto) ? 1 : 0; }
    return out;
  };
  let dir = dirOf();
  if (!def.sinPasillo) {
    // el paso real por el asfalto: sobre una rejilla de 0,5 m, el camino más barato a lo largo de la ruta (a menos de
    // 12 m de ella) por donde cabe un coche, centrado en la calzada; rodea isletas, medianas y jardineras. La acera
    // solo se pisa si no hay otra (un paso elevado que cruza la calle).
    const CELL = 0.5;
    // coste de una celda: 0 = no cabe un coche (algo sólido a menos de 0,95 m); si no, el del suelo (1 calzada,
    // 7 acera, 14 campo) por el de pasar cerca de algo sólido (hasta 2,4 m): se prefiere ir holgado y solo se pasa
    // justo donde no hay otra
    const cache = new Map();
    const CERCA = [[2.4, 1], [1.9, 1.6], [1.5, 3], [1.15, 7], [0.95, 20]];
    const cellCost = (ix, iz) => {
      const key = (ix + 20000) * 65536 + (iz + 20000);
      let c = cache.get(key);
      if (c !== undefined) return c;
      const x = ix * CELL, z = iz * CELL, h = terrain.heightAt(x, z);
      let f = 0;
      for (const [r, m] of CERCA) { _pt.x = x; _pt.z = z; if (!statics.pushOut(_pt, r, h + 0.3, h + 1.3, false)) { f = m; break; } }
      if (!f) c = 0;
      else if (def.todoAsfalto) c = f;
      else { const k = ground.surface(x, z); c = f * (k === SURF.ASPHALT || k === SURF.PLATFORM ? 1 : k === SURF.SIDEWALK ? 7 : 14); }
      cache.set(key, c);
      return c;
    };
    const suelo = (ix, iz) => def.todoAsfalto || ((k) => k === SURF.ASPHALT || k === SURF.PLATFORM)(ground.surface(ix * CELL, iz * CELL));
    // estados = (celda, pasada): la misma celda cuenta dos veces si la ruta pasa junto a ella en dos momentos
    // distintos (la salida de un circuito, los dos lados de una rambla); solo se enlazan estados de avance parecido,
    // así el camino sigue la ruta de principio a fin y no ataja ni se mete en fondos de saco.
    const R = 12, KSAME = 16, KLINK = 10, end = closed ? M : M - 1;
    const byCell = new Map(), SX = [], SZ = [], SPI = [], SD = [];
    const keyOf = (ix, iz) => (ix + 20000) * 65536 + (iz + 20000);
    const rr = Math.ceil(R / CELL);
    for (let i = 0; i <= end; i++) {
      const p = pts[at(i)], ci = Math.round(p[0] / CELL), cj = Math.round(p[1] / CELL);
      for (let j = cj - rr; j <= cj + rr; j++) for (let ii = ci - rr; ii <= ci + rr; ii++) {
        const d = Math.hypot(ii * CELL - p[0], j * CELL - p[1]);
        if (d > R) continue;
        const key = keyOf(ii, j);
        let list = byCell.get(key);
        if (!list) byCell.set(key, list = []);
        let e = -1;
        for (const q of list) if (Math.abs(SPI[q] - i) <= KSAME) { e = q; break; }
        if (e < 0) { e = SX.length; SX.push(ii); SZ.push(j); SPI.push(i); SD.push(d); list.push(e); }
        else if (d < SD[e]) { SD[e] = d; SPI[e] = i; }
      }
    }
    const NSt = SX.length;
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    const neigh = (e, dir) => { const l = byCell.get(keyOf(SX[e] + DI[dir], SZ[e] + DJ[dir])); if (l) for (const q of l) if (Math.abs(SPI[q] - SPI[e]) <= KLINK) return q; return -1; };
    let path = null, sinPaso = true;
    for (const rad of [0.95]) {
      const cost = new Float32Array(NSt), road = new Uint8Array(NSt);
      for (let e = 0; e < NSt; e++) { cost[e] = cellCost(SX[e], SZ[e]); road[e] = cost[e] && suelo(SX[e], SZ[e]) ? 1 : 0; }
      // distancia (en celdas, hasta 6) a lo que no es calzada libre
      const clr = new Float32Array(NSt).fill(6);
      { let q = []; for (let e = 0; e < NSt; e++) if (!road[e]) { clr[e] = 0; q.push(e); }
        while (q.length) { const nq = []; for (const e of q) for (let d = 0; d < 8; d++) { const m = neigh(e, d); if (m < 0) continue; const v = clr[e] + (d < 4 ? 1 : 1.414); if (v < clr[m] - 1e-3) { clr[m] = v; nq.push(m); } } q = nq; } }
      const weight = (e) => cost[e] * (1 + 2.5 * Math.max(0, 1 - clr[e] * CELL / 2.5)) + 0.03 * SD[e];
      // salida: la mejor celda junto al primer punto; meta: la misma celda en la pasada final (circuito) o el corte final
      const near = (x, z, r, pi) => { let be = -1, bw = Infinity; const ci = Math.round(x / CELL), cj = Math.round(z / CELL), n = Math.ceil(r / CELL); for (let j = cj - n; j <= cj + n; j++) for (let i = ci - n; i <= ci + n; i++) { const l = byCell.get(keyOf(i, j)); if (!l) continue; for (const e of l) { if (!cost[e] || Math.abs(SPI[e] - pi) > KLINK) continue; const w = weight(e) + 0.15 * Math.hypot(i - ci, j - cj) * CELL; if (w < bw) { bw = w; be = e; } } } return be; };
      const start = near(pts[0][0], pts[0][1], 9, 0);
      if (start < 0) continue;
      const goal = new Uint8Array(NSt);
      if (closed) { const l = byCell.get(keyOf(SX[start], SZ[start])); for (const e of l) if (e !== start && Math.abs(SPI[e] - end) <= KLINK) goal[e] = 1; }
      else { const p = pts[M - 1], pv = pts[M - 2], l = Math.hypot(p[0] - pv[0], p[1] - pv[1]) || 1, dx = (p[0] - pv[0]) / l, dz = (p[1] - pv[1]) / l; for (let o = -9; o <= 9; o += CELL / 2) { const ls = byCell.get(keyOf(Math.round((p[0] + dz * o) / CELL), Math.round((p[1] - dx * o) / CELL))); if (ls) for (const e of ls) if (cost[e] && Math.abs(SPI[e] - end) <= KLINK) goal[e] = 1; } }
      const dist = new Float64Array(NSt).fill(Infinity), prev = new Int32Array(NSt).fill(-1);
      const hd = [], hk = [];                                    // montículo binario (distancia, estado)
      const push = (d, k) => { let i = hd.length; hd.push(d); hk.push(k); while (i > 0) { const pp = (i - 1) >> 1; if (hd[pp] <= d) break; hd[i] = hd[pp]; hk[i] = hk[pp]; i = pp; } hd[i] = d; hk[i] = k; };
      const pop = () => { const k = hk[0], ld = hd.pop(), lk = hk.pop(), n = hd.length; if (n) { let i = 0; for (;;) { let c = i * 2 + 1; if (c >= n) break; if (c + 1 < n && hd[c + 1] < hd[c]) c++; if (hd[c] >= ld) break; hd[i] = hd[c]; hk[i] = hk[c]; i = c; } hd[i] = ld; hk[i] = lk; } return k; };
      dist[start] = 0; push(0, start);
      let found = -1;
      while (hd.length) {
        const d = hd[0], e = pop();
        if (d > dist[e]) continue;
        if (goal[e]) { found = e; break; }
        const we = weight(e);
        for (let dir = 0; dir < 8; dir++) {
          const m = neigh(e, dir);
          if (m < 0 || !cost[m]) continue;
          if (dir >= 4 && (!cellCost(SX[e] + DI[dir], SZ[e]) || !cellCost(SX[e], SZ[e] + DJ[dir]))) continue;      // sin cortar esquinas
          const nd = d + (dir < 4 ? 1 : 1.414) * (we + weight(m)) / 2;
          if (nd < dist[m]) { dist[m] = nd; prev[m] = e; push(nd, m); }
        }
      }
      if (found < 0) { if (process.env.TRAZA) { let far = 0; for (let e = 0; e < NSt; e++) if (dist[e] < Infinity && SPI[e] > far) far = SPI[e]; const pf = pts[at(far)]; console.log(`  ${def.id}: sin paso con holgura ${rad}; se llega hasta (${pf[0].toFixed(0)}, ${pf[1].toFixed(0)})`);
        for (let i = far - 8; i <= far + 24; i += 2) { const p0 = pts[at(i)], q0 = pts[at(i + 1)], l = Math.hypot(q0[0] - p0[0], q0[1] - p0[1]) || 1, lx = (q0[1] - p0[1]) / l, lz = -(q0[0] - p0[0]) / l; let row = ''; for (let o = -10; o <= 10; o += 0.5) { const ix = Math.round((p0[0] + lx * o) / CELL), iz = Math.round((p0[1] + lz * o) / CELL), ls = byCell.get(keyOf(ix, iz)); let ch = ' '; if (ls) { const e = ls.find((q) => Math.abs(SPI[q] - i) <= KLINK); ch = e === undefined ? '?' : !cost[e] ? '#' : dist[e] < Infinity ? (road[e] ? 'o' : 'O') : (road[e] ? '.' : 'a'); } row += ch; } console.log(`   ${String(i).padStart(5)} (${p0[0].toFixed(0)}, ${p0[1].toFixed(0)}) ${row}`); } } continue; }
      path = [];
      for (let e = found; e >= 0; e = prev[e]) path.push([SX[e] * CELL, SZ[e] * CELL, cost[e]]);
      path.reverse();
      sinPaso = false;
      { const justo = path.filter((c) => c[2] >= 7 && c[2] % 7 !== 0 || c[2] === 20).length; if (justo) aviso.push(`${(justo * CELL).toFixed(0)} m de paso justo (algo a menos de 1,5 m del eje)`); }
      break;
    }
    if (sinPaso) throw new Error(`${def.id}: la ruta está cortada (no hay paso por la calzada)`);
    if (closed) path.pop();
    // remuestreo cada PASO y suavizado sin meterse en lo que no es calzada libre
    const P = path.length, pc = [0];
    for (let i = 1; i <= (closed ? P : P - 1); i++) { const u = path[i - 1], v = path[i % P]; pc.push(pc[i - 1] + Math.hypot(v[0] - u[0], v[1] - u[1])); }
    const totalP = pc[pc.length - 1], nn = Math.round(totalP / PASO);
    const res = [];
    { let k = 0; for (let i = 0; i < (closed ? nn : nn + 1); i++) { const sd = i * totalP / nn; while (k < pc.length - 2 && pc[k + 1] < sd) k++; const u = path[k % P], v = path[(k + 1) % P], t = (sd - pc[k]) / (pc[k + 1] - pc[k] || 1); res.push([u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t]); } }
    M = res.length;
    const costAt = (x, z) => cellCost(Math.round(x / CELL), Math.round(z / CELL));
    const segOk = (u, v, lim) => { for (const t of [0.2, 0.4, 0.6, 0.8]) { const c = costAt(u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t); if (!c || c > lim) return false; } return true; };
    const anchor = res.map((p) => p.slice()), c0 = res.map((p) => costAt(p[0], p[1]));
    pts = res;
    for (let it = 0; it < 80; it++) for (let i = 0; i < M; i++) {
      if (!closed && (i === 0 || i === M - 1)) continue;
      const u = pts[at(i - 1)], v = pts[at(i + 1)], p = pts[i];
      let x = p[0] + 0.5 * ((u[0] + v[0]) / 2 - p[0]), z = p[1] + 0.5 * ((u[1] + v[1]) / 2 - p[1]);
      const dx = x - anchor[i][0], dz = z - anchor[i][1], d = Math.hypot(dx, dz);
      if (d > 2.0) { x = anchor[i][0] + dx / d * 2.0; z = anchor[i][1] + dz / d * 2.0; }
      const c = costAt(x, z);
      if (c === 0 || c > c0[i]) continue;                         // no se mete en un obstáculo ni se sube a la acera
      const lim = Math.max(c0[i], c0[at(i - 1)], c0[at(i + 1)]);
      if (c0[i] && (!segOk(u, [x, z], lim) || !segOk([x, z], v, lim))) continue;      // ni pasa rozando uno entre dos puntos
      pts[i] = [x, z];
    }
    dir = dirOf();
    const acera = pts.filter((p) => !suelo(Math.round(p[0] / CELL), Math.round(p[1] / CELL))).length;
    if (acera) aviso.push(`${(acera * PASO).toFixed(0)} m por acera o fuera de la calzada`);
  }
  const MAXW = def.anchoMax ?? 7.5;
  let wl = [], wr = [];
  for (let i = 0; i < M; i++) {
    // cinco cortes por punto (cada 0,6 m a lo largo): un saliente de acera de metro y medio cabe entero entre dos
    // puntos del eje y no se veía; el pasillo era más ancho de lo que es y los coches lo pisaban a toda velocidad
    const [x, z] = pts[i], [dx, dz] = dir[i], mid = (NS - 1) / 2;
    let L = Infinity, R = Infinity;
    for (let q = -2; q <= 2; q++) {
      const c = corte(x + dx * q * PASO / 4, z + dz * q * PASO / 4, dz, -dx);
      let l = 0, r = 0;
      if (c[mid]) { while (mid + l + 1 < NS && c[mid + l + 1]) l++; while (mid - r - 1 >= 0 && c[mid - r - 1]) r++; }
      L = Math.min(L, l); R = Math.min(R, r);
    }
    wl.push(Math.min(MAXW, L * DS)); wr.push(Math.min(MAXW, R * DS));
  }
  // el ensanche de un cruce no cuenta: mínimo en ±7,5 m y media en ±5 m
  const minf = (a) => a.map((_, i) => { let m = Infinity; for (let k = -3; k <= 3; k++) m = Math.min(m, a[at(i + k)]); return m; });
  const avg = (a) => a.map((_, i) => { let s = 0; for (let k = -2; k <= 2; k++) s += a[at(i + k)]; return s / 5; });
  const bloqueados = wl.reduce((n, v, i) => n + (v + wr[i] < 2.2 ? 1 : 0), 0);
  if (bloqueados) aviso.push(`${bloqueados} puntos (${(bloqueados * PASO).toFixed(0)} m) con menos de 2,2 m libres`);
  wl = avg(minf(wl)).map((v) => Math.max(1.0, v)); wr = avg(minf(wr)).map((v) => Math.max(1.0, v));
  // ---- 5. longitud y salida
  const S = [0];
  for (let i = 1; i < M; i++) S.push(S[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const L = closed ? S[M - 1] + Math.hypot(pts[0][0] - pts[M - 1][0], pts[0][1] - pts[M - 1][1]) : S[M - 1];
  // el punto 0 de la línea pasa a ser la salida
  let i0 = 0;
  if (def.salida) { let bd = Infinity; for (let i = 0; i < M; i++) { const d = (pts[i][0] - def.salida[0]) ** 2 + (pts[i][1] - def.salida[1]) ** 2; if (d < bd) { bd = d; i0 = i; } } }
  if (!closed) i0 = 0;
  const rot = (a) => a.slice(i0).concat(a.slice(0, i0));
  pts = rot(pts); const dirs = rot(dir); wl = rot(wl); wr = rot(wr);
  const s = [0];
  for (let i = 1; i < M; i++) s.push(s[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const idxAt = (d) => { if (closed) d = ((d % L) + L) % L; let lo = 0, hi = M - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m] <= d) lo = m; else hi = m - 1; } return lo; };
  // ---- 6. controles de paso: la salida, uno cada ~220 m donde la pista va recta, sectores a 1/3 y 2/3
  const curv = pts.map((_, i) => { const a = dirs[at(i - 2)], b = dirs[at(i + 2)]; return Math.abs(a[0] * b[1] - a[1] * b[0]); });
  const salidaS = closed ? 0 : (def.rodadura ?? 70);
  const metaS = closed ? L : L - (def.frenada ?? 90);
  const tramo = metaS - salidaS;
  const nG = Math.max(3, Math.round(tramo / (def.cadaControl ?? 220)));
  const gates = [];
  for (let g = 0; g < (closed ? nG : nG + 1); g++) {
    let d = salidaS + tramo * g / nG, i = idxAt(d);
    if (g > 0 && !(g === nG && !closed)) { let bi = i, bc = Infinity; for (let k = -10; k <= 10; k++) { const j = at(i + k); if (curv[j] < bc - 1e-6) { bc = curv[j]; bi = j; } } i = bi; }
    const half = (wl[i] + wr[i]) / 2, off = (wr[i] - wl[i]) / 2;         // centro del pasillo
    const lx = dirs[i][1], lz = -dirs[i][0];
    const r = (v) => Math.round(v * 100) / 100;
    gates.push({ x: r(pts[i][0] - lx * off), z: r(pts[i][1] - lz * off), dx: r(dirs[i][0]), dz: r(dirs[i][1]), ancho: r(Math.min(26, half * 2 + 7)), sector: false, i });
  }
  const g1 = Math.round(nG / 3), g2 = Math.round(nG * 2 / 3);
  if (gates[g1]) gates[g1].sector = true; if (gates[g2]) gates[g2].sector = true;
  // ---- 7. vallas en las bocacalles
  const enRuta = new Set(aristas), nodoRuta = new Set(nodos);
  const barreras = [];
  const lejosDePista = (ax, az, bx, bz, iNear) => {       // ¿el segmento queda fuera del pasillo de la pista?
    for (let k = -30; k <= 30; k++) {
      const j = closed ? at(iNear + k) : iNear + k; if (j < 0 || j >= M) continue;
      const [px, pz] = pts[j];
      const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9;
      const t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / l2));
      const d = Math.hypot(px - ax - ex * t, pz - az - ez * t);
      const lx = dirs[j][1], lz = -dirs[j][0], lado = (ax + ex * t - px) * lx + (az + ez * t - pz) * lz;
      if (d < (lado > 0 ? wl[j] : wr[j]) + 0.9) return false;
    }
    return true;
  };
  const nearIdx = (x, z) => { let b = 0, bd = Infinity; for (let i = 0; i < M; i++) { const d = (pts[i][0] - x) ** 2 + (pts[i][1] - z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  for (const nd of nodos) {
    const node = red.nodes[nd];
    if (node.e.length < 3) continue;
    const iNear = nearIdx(node.x, node.z);
    for (const e0 of node.e) {
      if (enRuta.has(e0)) continue;
      // por la bocacalle adelante hasta D metros (pasando nudos intermedios sin desviarse)
      for (let D = 6; D <= 42; D += 3) {
        let e = e0, cur = nd, left = D, px = node.x, pz = node.z, tx = 0, tz = 0, ok = true, w = red.edges[e0].w, park = red.edges[e0].park;
        for (let guard = 0; guard < 60; guard++) {
          const ed = red.edges[e], other = ed.a === cur ? ed.b : ed.a, o = red.nodes[other];
          const l = ed.len; tx = (o.x - red.nodes[cur].x) / l; tz = (o.z - red.nodes[cur].z) / l;
          if (left <= l) { px = red.nodes[cur].x + tx * left; pz = red.nodes[cur].z + tz * left; break; }
          left -= l; cur = other;
          if (nodoRuta.has(other)) { ok = false; break; }                // la bocacalle vuelve a la pista: se queda corta
          const nexts = o.e.filter((x) => x !== e);
          if (!nexts.length) { ok = false; break; }                      // calle sin salida más corta que D: no hace falta valla
          // seguir por la más recta
          let bestE = nexts[0], bc = -2;
          for (const x of nexts) { const ex = red.edges[x], oo = red.nodes[ex.a === other ? ex.b : ex.a]; const ll = Math.hypot(oo.x - o.x, oo.z - o.z) || 1; const c = ((oo.x - o.x) * tx + (oo.z - o.z) * tz) / ll; if (c > bc) { bc = c; bestE = x; } }
          e = bestE;
        }
        if (!ok) break;
        const nx = -tz, nz = tx;
        const half = Math.min(12, w / 2 + park + 3.2);
        const a = Math.min(half, rayo(px, pz, nx, nz, half + 0.5)), b = Math.min(half, rayo(px, pz, -nx, -nz, half + 0.5));
        const ax = px + nx * a, az = pz + nz * a, bx = px - nx * b, bz = pz - nz * b;
        if (!lejosDePista(ax, az, bx, bz, iNear)) continue;
        // no cerrar donde ya hay una valla casi encima (dos calzadas de la misma calle)
        if (barreras.some((q) => Math.hypot((q[0] + q[2]) / 2 - px, (q[1] + q[3]) / 2 - pz) < 3)) break;
        const r = (v) => Math.round(v * 100) / 100;
        barreras.push([r(ax), r(az), r(bx), r(bz)]);
        break;
      }
    }
  }
  // ---- 8. parrilla: 8 puestos en dos filas al tresbolillo, detrás de la línea
  const parrilla = [];
  for (let k = 0; k < 8; k++) {
    const d = salidaS - (7 + (k >> 1) * 8 + (k & 1) * 4), i = idxAt(d);
    const lx = dirs[i][1], lz = -dirs[i][0];
    const mid = (wr[i] - wl[i]) / 2, lane = Math.min(1.9, (wl[i] + wr[i]) / 2 - 1.3);
    const off = -mid + (k & 1 ? -lane : lane);              // puesto 0 a la izquierda
    parrilla.push([+(pts[i][0] + lx * off).toFixed(2), +(pts[i][1] + lz * off).toFixed(2), +Math.atan2(dirs[i][1], dirs[i][0]).toFixed(4)]);
  }
  // ---- 9. datos
  const despeje = [];
  { const B = statics.box, BN = statics.BOXN; for (const [b, y] of quitados) { const o = b * BN; despeje.push([+B[o].toFixed(1), +B[o + 1].toFixed(1)]); B[o + 7] = y[0]; B[o + 8] = y[1]; } }
  const linea = [];
  for (let i = 0; i < M; i++) linea.push(+pts[i][0].toFixed(2), +pts[i][1].toFixed(2), +wl[i].toFixed(2), +wr[i].toFixed(2));
  let hmin = Infinity, hmax = -Infinity, sube = 0, prev = null;
  // los puentes por los que pasa cuentan con su tablero, no con el hueco que el relieve tiene debajo
  if (ground.decks) { const fl = []; for (let i = 0; i < M; i++) fl.push(pts[i][0], pts[i][1]); ground.decks.along(fl, 2); }
  for (let i = 0; i < M; i++) { const h = ground.level(pts[i][0], pts[i][1]); hmin = Math.min(hmin, h); hmax = Math.max(hmax, h); if (prev !== null && h > prev) sube += h - prev; prev = h; }
  const calles = [];
  for (const e of aristas) { const nm = red.edges[e].name; if (nm && calles[calles.length - 1] !== nm && !calles.includes(nm)) calles.push(nm); }
  const longitud = Math.round(closed ? L : metaS - salidaS);
  const pista = {
    id: def.id, tipo: def.tipo || (closed ? 'sprint' : 'tramo'), nombre: def.nombre, lugar: def.lugar, descripcion: def.descripcion, dificultad: def.dificultad, cerrado: closed,
    longitud, vueltas: closed ? def.vueltas : 1, paso: PASO, desnivel: Math.round(hmax - hmin), sube: Math.round(sube), calles,
    todoAsfalto: !!def.todoAsfalto,
    linea, controles: gates.map(({ i, ...g }) => g), barreras, parrilla, despeje,
  };
  const anchoMin = Math.min(...wl.map((v, i) => v + wr[i]));
  const iMin = wl.findIndex((v, i) => v + wr[i] === anchoMin);
  console.log(`${def.id.padEnd(12)} ${(longitud / 1000).toFixed(2)} km · ${gates.length} controles · ${barreras.length} vallas · ancho libre ${anchoMin.toFixed(1)}–${Math.max(...wl.map((v, i) => v + wr[i])).toFixed(1)} m (mínimo en ${pts[iMin][0].toFixed(0)}, ${pts[iMin][1].toFixed(0)}) · desnivel ${pista.desnivel} m · ${despeje.length} coches y contenedores retirados · ${calles.slice(0, 6).join(' → ')}${calles.length > 6 ? ' …' : ''}`);
  for (const a of [...new Set(aviso)]) console.log('   AVISO:', a);
  return pista;
}

const dir = path.join(ROOT, 'src/game/data/pistas');
fs.mkdirSync(dir, { recursive: true });
const idxFile = path.join(ROOT, 'src/game/data/circuitos.json');
const hechas = [];
for (const def of DEFINICIONES) {
  const f = path.join(dir, def.id + '.json');
  // los que no se rehacen se leen como están; sus textos, tipo y vueltas se ponen al día con la definición (no cambian la pista)
  if (solo.length && !solo.includes(def.id)) {
    if (!fs.existsSync(f)) continue;
    const p = JSON.parse(fs.readFileSync(f, 'utf8')), antes = JSON.stringify(p);
    Object.assign(p, { tipo: def.tipo || (p.cerrado ? 'sprint' : 'tramo'), nombre: def.nombre, lugar: def.lugar, descripcion: def.descripcion, dificultad: def.dificultad, vueltas: p.cerrado ? def.vueltas : 1 });
    if (JSON.stringify(p) !== antes) fs.writeFileSync(f, JSON.stringify(p));
    hechas.push(p); continue;
  }
  let p;
  try { p = construye(def); } catch (e) { console.log('ERROR', e.message); continue; }
  fs.writeFileSync(f, JSON.stringify(p));
  hechas.push(p);
  if (plano) {
    const { dibuja } = await import('./dibuja.mjs');
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < p.linea.length; i += 4) { x0 = Math.min(x0, p.linea[i]); x1 = Math.max(x1, p.linea[i]); z0 = Math.min(z0, p.linea[i + 1]); z1 = Math.max(z1, p.linea[i + 1]); }
    const esc = Math.min(1.1, 1050 / Math.max(x1 - x0 + 160, z1 - z0 + 160));
    await dibuja(path.join(ROOT, 'tools/circuitos/planos', p.id + '.jpg'), [x0 - 80, z0 - 80, x1 + 80, z1 + 80], esc, { pistas: [p] });
  }
}
fs.writeFileSync(idxFile, JSON.stringify({
  version: 1,
  circuitos: hechas.map((p) => ({ id: p.id, tipo: p.tipo, nombre: p.nombre, lugar: p.lugar, descripcion: p.descripcion, dificultad: p.dificultad, cerrado: p.cerrado, longitud: p.longitud, vueltas: p.vueltas, desnivel: p.desnivel, controles: p.controles })),
}, null, 1));
console.log('índice:', path.relative(ROOT, idxFile), '·', hechas.length, 'circuitos');
