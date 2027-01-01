// Vallas rojas y blancas que cierran las calles que salen del circuito.
//
// Cada una va en la boca de su calle, como las pondría quien organiza una carrera: pasada la curva de los bordillos,
// donde la calle ya tiene su ancho de siempre, de fachada a fachada. Hasta la versión 0.26 iban en el primer sitio que
// quedaba a 0,9 m del pasillo de carrera, y el pasillo es más estrecho que la calzada que se ve: en los cruces quedaban en
// medio del asfalto, y las de dos calles de la misma esquina se cortaban en X justo por fuera de la curva.
//
// Primero se cierra cada calle de la red que sale de la pista. Después se comprueba de verdad, soltando un coche por todo
// el circuito (fugas.mjs), y se cierra cada sitio por el que aún se pueda ir: la otra calzada de una avenida con mediana,
// una rotonda que la red dibuja a medias, una isleta.
//
//   ponVallas({ red, aristas, nodos, pts, dirs, wl, wr, cerrado, statics, ground, terrain }) -> [[x0, z0, x1, z1], ...]
import { SURF } from '../../src/world/ground.js';
import { Fugas } from './fugas.mjs';
import { tramoDeValla } from '../../src/game/track.js';

const LEJOS = 45;            // m por la calle adelante: más allá no se cierra (el coche ya está fuera de la carrera)
const MARGEN = 1.6;          // m entre la valla y el pasillo de carrera, como mínimo
const RETRANQUEO = 1.5;      // m entre la valla y la línea del bordillo de la calle por la que se corre
const MEDIA = 15;            // m desde el centro de la calle hasta cada punta, como mucho
const ACERA_ABIERTA = 4;     // la valla sigue por la acera hasta la fachada; si no la hay (una plaza, un solar), esto
const DENTRO = 3;            // m que se mete en su calle, pasada la curva de los bordillos: el cruce entero queda libre
const HUECO = 0.32;          // m que se dejan alrededor de un árbol, un poste o un coche aparcado
const ESTRECHA = 2.5;        // m de calzada: por menos no cabe un coche (los pasos entre las dos mitades de una mediana)
const CORTA = 0.9;           // m: un trozo más corto no se pone
const FRENADA = 25;          // m que se dejan libres, si se puede, más allá de las dos puntas de una pista que no se cierra: a la
                             // meta se llega lanzado

const r2 = (v) => Math.round(v * 100) / 100;

export function ponVallas({ red, aristas, nodos, pts, dirs, wl, wr, cerrado, statics, ground, terrain }) {
  const M = pts.length, enRuta = new Set(aristas), nodoRuta = new Set(nodos);
  const calzada = (x, z) => { const k = ground.surface(x, z); return k === SURF.ASPHALT || k === SURF.PLATFORM; };

  // distancia desde (x, z) hacia (dx, dz) hasta la primera pared (fachada, muro, valla, seto): los árboles, los postes y
  // los coches no cuentan, porque la valla los rodea
  const S = statics.seg, SEGN = statics.SEGN;
  const pared = (x, z, dx, dz, max, vallas = null) => {
    const h = terrain.heightAt(x, z);
    let best = max;
    for (const i of statics.query(x + dx * max / 2, z + dz * max / 2, max / 2 + 1).seg) {
      const o = i * SEGN;
      if (S[o + 6] >= h + 1.3 || S[o + 7] <= h + 0.3) continue;
      const sx = S[o + 2] - S[o], sz = S[o + 3] - S[o + 1], den = dx * sz - dz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((S[o] - x) * sz - (S[o + 1] - z) * sx) / den, u = ((S[o] - x) * dz - (S[o + 1] - z) * dx) / den;
      if (t >= 0 && t < best && u >= 0 && u <= 1) best = t;
    }
    // (al cerrar lo que queda abierto, las vallas ya puestas también son pared: la nueva acaba en ellas)
    if (vallas) for (const v of vallas) { const t = corta(x, z, x + dx * max, z + dz * max, v.ax, v.az, v.bx, v.bz); if (t >= 0 && t * max < best) best = Math.max(0, t * max - 0.05); }
    return best;
  };
  // calzada seguida desde el centro de la calle hacia un lado; con `isletas` salta las de menos de ese ancho (la calle sigue
  // por el otro lado de la mediana)
  const bordillo = (x, z, dx, dz, max, isletas = 0) => {
    let d = 0;
    for (let q = 0.25; q <= max && q - d <= isletas + 0.25; q += 0.25) if (calzada(x + dx * q, z + dz * q)) d = q;
    return d;
  };

  // dónde está el bordillo de la calle por la que se corre, a la izquierda y a la derecha de cada punto del eje, como si no
  // hubiera cruces: en una bocacalle la calzada se abre, así que vale lo que mide de normal en los 35 m de antes y después
  const at = (i) => (cerrado ? (i + M) % M : Math.max(0, Math.min(M - 1, i)));
  const linea = [1, -1].map((sg) => {
    const b = pts.map(([x, z], i) => bordillo(x, z, dirs[i][1] * sg, -dirs[i][0] * sg, 12));
    return b.map((_, i) => { const v = []; for (let k = -14; k <= 14; k++) v.push(b[at(i + k)]); return v.sort((p, q) => p - q)[10]; });
  });

  // lo que le sobra al segmento hasta el borde del pasillo de carrera, en todo el circuito y no solo en este cruce (una
  // calle de veinte metros puede salir a otra por la que también se corre), y hasta la línea del bordillo
  const holgura = (ax, az, bx, bz) => {
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9, cx = (ax + bx) / 2, cz = (az + bz) / 2, R = Math.sqrt(l2) / 2 + 16;
    let h = Infinity, acera = Infinity;
    for (let j = 0; j < M; j++) {
      const [px, pz] = pts[j];
      if (Math.abs(px - cx) > R || Math.abs(pz - cz) > R) continue;
      const t = Math.max(0, Math.min(1, ((px - ax) * ex + (pz - az) * ez) / l2));
      const qx = ax + ex * t - px, qz = az + ez * t - pz, lado = qx * dirs[j][1] - qz * dirs[j][0];
      const d = Math.hypot(qx, qz);
      h = Math.min(h, d - (lado > 0 ? wl[j] : wr[j])); acera = Math.min(acera, d - linea[lado > 0 ? 0 : 1][j]);
      // dos puntos del eje están a 2,5 m: el segmento podría pasar entre ellos
      const k = cerrado ? (j + 1) % M : j + 1;
      if (k < M && corta(ax, az, bx, bz, px, pz, pts[k][0], pts[k][1]) >= 0) return { h: -Infinity, acera: -Infinity };
    }
    return { h, acera };
  };

  // la calle por la que sale la arista e0 desde el nudo n0, un punto por metro; se acaba si vuelve a la pista o no sigue
  const camino = (n0, e0) => {
    const out = [], cruces = [];
    let vuelve = false;
    let e = e0, cur = n0, s = 0;
    for (let guard = 0; guard < 80 && s < LEJOS; guard++) {
      const ed = red.edges[e], other = ed.a === cur ? ed.b : ed.a, a = red.nodes[cur], b = red.nodes[other], l = ed.len || 1e-6;
      const tx = (b.x - a.x) / l, tz = (b.z - a.z) / l;
      for (let d = Math.ceil(s) - s; d <= l; d += 1) out.push({ D: Math.round(s + d), x: a.x + tx * d, z: a.z + tz * d, tx, tz, ancho: ed.w + 2 * ed.park });
      s += l; cur = other;
      if (nodoRuta.has(other)) { vuelve = true; break; }
      const nexts = b.e.filter((x) => x !== e);
      if (!nexts.length) break;
      let mejor = nexts[0], bc = -2;
      for (const x of nexts) { const ex = red.edges[x], oo = red.nodes[ex.a === other ? ex.b : ex.a], ll = Math.hypot(oo.x - b.x, oo.z - b.z) || 1, c = ((oo.x - b.x) * tx + (oo.z - b.z) * tz) / ll; if (c > bc) { bc = c; mejor = x; } }
      if (nexts.length > 1) cruces.push({ s, nudo: other, otras: nexts.filter((x) => x !== mejor) });
      e = mejor;
    }
    // la dirección, de tres metros antes a tres después: la red tiene aristas de menos de un metro con cualquier rumbo
    for (let i = 0; i < out.length; i++) {
      const a = out[Math.max(0, i - 3)], b = out[Math.min(out.length - 1, i + 3)], l = Math.hypot(b.x - a.x, b.z - a.z);
      if (l > 0.5) { out[i].nx = -(b.z - a.z) / l; out[i].nz = (b.x - a.x) / l; } else { out[i].nx = -out[i].tz; out[i].nz = out[i].tx; }
    }
    return { puntos: out, cruces, vuelve };
  };

  const traza = process.env.TRAZA, nota = (por, nudo, puntos) => { if (traza && puntos.length > 12) console.log(`   sin valla (${por}): calle de ${puntos.length} m desde (${red.nodes[nudo].x.toFixed(0)}, ${red.nodes[nudo].z.toFixed(0)}) a (${puntos[puntos.length - 1].x.toFixed(0)}, ${puntos[puntos.length - 1].z.toFixed(0)})`); };
  const puestas = [];        // { ax, az, bx, bz, px, pz }: las puntas y el centro de su calle
  const calles = [];         // las que hay que cerrar: su recorrido y hasta qué metro
  const pendientes = [], vistas = new Set();
  for (const nd of nodos) if (red.nodes[nd].e.length >= 3) for (const e of red.nodes[nd].e) if (!enRuta.has(e)) pendientes.push({ nudo: nd, e, nivel: 0 });
  while (pendientes.length) {
    const { nudo, e, nivel } = pendientes.shift();
    // (con el nudo: una calle que une dos puntos de la pista se cierra por las dos puntas)
    if (vistas.has(nudo + ':' + e)) continue;
    vistas.add(nudo + ':' + e);
    const { puntos, cruces, vuelve } = camino(nudo, e);
    // un enlace dentro del mismo cruce, que sale de la pista y vuelve a ella en unos metros, no es una salida
    if (vuelve && puntos.length < 30) {
      if (nivel < 3) for (const c of cruces) for (const x of c.otras) if (!enRuta.has(x)) pendientes.push({ nudo: c.nudo, e: x, nivel: nivel + 1 });
      continue;
    }
    // el corte de cada metro: hasta dónde llega la calzada y hasta dónde la valla
    const cortes = (p) => {
      const tope = Math.min(MEDIA, p.ancho / 2 + 6);
      const pa = pared(p.x, p.z, p.nx, p.nz, MEDIA), pb = pared(p.x, p.z, -p.nx, -p.nz, MEDIA);
      const ca = Math.min(bordillo(p.x, p.z, p.nx, p.nz, tope, 3), pa), cb = Math.min(bordillo(p.x, p.z, -p.nx, -p.nz, tope, 3), pb);
      p.calz = ca + cb;
      p.a = pa < MEDIA ? pa : Math.min(MEDIA, ca + ACERA_ABIERTA);
      p.b = pb < MEDIA ? pb : Math.min(MEDIA, cb + ACERA_ABIERTA);
      p.cortas = [Math.min(pa, ca + 0.8), Math.min(pb, cb + 0.8)];
      // lo que de verdad es calzada, sin las isletas: con el centro de la calle en medio de un parterre no se cierra nada
      let n = 0;
      for (let q = -cb; q <= ca; q += 0.25) if (calzada(p.x + p.nx * q, p.z + p.nz * q)) n++;
      p.asfalto = n * 0.25;
    };
    puntos.forEach(cortes);
    // el ancho de siempre de la calle: el de su parte estrecha, sin contar la boca ni los cruces que tenga más allá
    const anchos = puntos.filter((p) => p.D >= 6 && p.calz > 1).map((p) => p.calz).sort((a, b) => a - b);
    const normal = anchos.length ? anchos[Math.floor(anchos.length * 0.3)] : 0;
    // (si la calle cruza la pista, porque el eje se ha apartado del nudo, se cierra al otro lado; pero solo ahí, junto al
    // nudo: la que vuelve a la pista cien metros más allá hay que cerrarla en esta punta)
    let cruza = 0;
    for (let i = 1; i < puntos.length && puntos[i].D <= 20; i++) for (let j = 0; j < (cerrado ? M : M - 1); j++) {
      const a = puntos[i - 1], b = puntos[i], c = pts[j], d = pts[at(j + 1)];
      if (Math.abs(c[0] - a.x) < 5 && Math.abs(c[1] - a.z) < 5 && corta(a.x, a.z, b.x, b.z, c[0], c[1], d[0], d[1]) >= 0) cruza = b.D;
    }
    const cabe = [], mira = () => puntos.forEach((p, i) => {
      if (p.D < 3 || p.D < cruza || p.asfalto < ESTRECHA) return;
      Object.assign(p, holgura(p.x + p.nx * p.a, p.z + p.nz * p.a, p.x - p.nx * p.b, p.z - p.nz * p.b));
      // pasada la curva de los bordillos la calle deja de estrecharse: hay esquinas con orejas, más estrechas que la calle
      // (y si se mide menos de la mitad de lo normal es que hay una isleta en medio: cerraría un solo carril)
      p.recta = p.calz <= normal + 1.5 && p.calz >= normal * 0.5 && puntos.slice(i + 1, i + 5).every((q) => q.calz > p.calz - 0.6);
      if (p.h >= MARGEN) cabe.push(p);
    });
    mira();
    // un ramal que se separa poco a poco de la pista: la valla, solo de bordillo a bordillo
    if (!cabe.length) { for (const p of puntos) [p.a, p.b] = p.cortas; mira(); cabe.forEach(alarga); }
    // en la boca, detrás del bordillo de la calle por la que se corre; si no tiene boca (una plaza, un descampado, una calle
    // muy en diagonal), donde más se le acerque
    let p = cabe.find((q) => q.recta && q.acera >= RETRANQUEO) || cabe.find((q) => q.acera >= RETRANQUEO && q.calz <= normal + 4)
      || cabe.find((q) => q.acera >= RETRANQUEO) || cabe.find((q) => q.acera >= 0) || cabe[0];
    // tres metros más adentro, y por ahí el sitio con menos árboles, postes y coches en medio
    const boca = p ? p.D : 0;
    let peor = Infinity;
    if (p) for (const q of cabe) {
      if (q.D < boca || q.D > boca + DENTRO + 5 || q.acera < Math.min(RETRANQUEO, p.acera) || q.calz > p.calz + 1) continue;
      const m = parte(q.x + q.nx * q.a, q.z + q.nz * q.a, q.x - q.nx * q.b, q.z - q.nz * q.b).tapado + 0.25 * Math.abs(q.D - boca - DENTRO);
      if (m < peor) { peor = m; p = q; }
    }
    // las calles que salen entre la pista y la valla también hay que cerrarlas; y si no cabe ninguna (la otra calzada de la
    // misma avenida, que va al lado de la pista), todas las que salen de ella
    for (const c of cruces) if ((!p || c.s < p.D) && nivel < 3) for (const x of c.otras) if (!enRuta.has(x)) pendientes.push({ nudo: c.nudo, e: x, nivel: nivel + 1 });
    if (!p) { nota('no cabe', nudo, puntos); continue; }
    const v = { ax: p.x + p.nx * p.a, az: p.z + p.nz * p.a, bx: p.x - p.nx * p.b, bz: p.z - p.nz * p.b, px: p.x, pz: p.z, nota: (p.recta ? 3 : 0) + Math.min(p.acera, 4) + Math.min(p.h, 4) };
    calles.push({ puntos, hasta: p.D + 12, v });
    puestas.push(v);
  }
  // las que sobran: en una rotonda o una explanada hay varias líneas de la red por el mismo asfalto y cada una pide su valla.
  // Cada calle que sale de la pista tiene que cruzarse con alguna; la que no le hace falta a ninguna se quita, y se empieza
  // por las peor puestas: fuera de la boca de su calle o más cerca de la pista
  const cierra = (v, c) => c.v === v || c.puntos.some((b, i) => i > 0 && b.D <= c.hasta && corta(v.ax, v.az, v.bx, v.bz, c.puntos[i - 1].x, c.puntos[i - 1].z, b.x, b.z) >= 0);
  for (const v of [...puestas].sort((a, b) => a.nota - b.nota)) {
    if (!calles.every((c) => !cierra(v, c) || puestas.some((q) => q !== v && cierra(q, c)))) continue;
    puestas.splice(puestas.indexOf(v), 1);
    if (traza) console.log(`   sobra (${v.px.toFixed(0)}, ${v.pz.toFixed(0)})`);
  }
  // dos vallas que se cortan: a cada una se le quita la punta que pasa de la otra
  for (let i = 0; i < puestas.length; i++) for (let j = i + 1; j < puestas.length; j++) {
    const a = puestas[i], b = puestas[j], t = corta(a.ax, a.az, a.bx, a.bz, b.ax, b.az, b.bx, b.bz);
    if (t < 0) continue;
    const x = a.ax + (a.bx - a.ax) * t, z = a.az + (a.bz - a.az) * t;
    for (const v of [a, b]) {
      const ex = v.bx - v.ax, ez = v.bz - v.az, l2 = ex * ex + ez * ez, tc = ((v.px - v.ax) * ex + (v.pz - v.az) * ez) / l2, tx = ((x - v.ax) * ex + (z - v.az) * ez) / l2;
      if (tx < tc) { v.ax = x; v.az = z; } else { v.bx = x; v.bz = z; }
    }
  }
  remata();
  const salida = [];
  for (const v of puestas) for (const [x0, z0, x1, z1] of parte(v.ax, v.az, v.bx, v.bz).partes) salida.push([r2(x0), r2(z0), r2(x1), r2(z1)]);
  return salida;

  // una valla que se ha quedado de bordillo a bordillo, cada punta por su lado hasta donde se pueda acercar a la pared: la
  // que da a la pista se queda corta, la otra no tiene por qué
  function alarga(p) {
    const cabeAsi = (a, b) => { const r = holgura(p.x + p.nx * a, p.z + p.nz * a, p.x - p.nx * b, p.z - p.nz * b); return r.h >= MARGEN && r.acera >= Math.min(p.acera, 0); };
    for (const [k, sg] of [['a', 1], ['b', -1]]) {
      const w = pared(p.x, p.z, p.nx * sg, p.nz * sg, MEDIA);
      if (w >= MEDIA) continue;
      for (let q = w; q > p[k] + 0.3; q -= 0.25) if (k === 'a' ? cabeAsi(q, p.b) : cabeAsi(p.a, q)) { p[k] = q; break; }
    }
  }

  // lo que queda abierto: se suelta un coche y, por donde se vaya, se cierra por el sitio más estrecho de su camino
  function remata() {
    if (ground.decks) ground.decks.along(pts.flatMap(([x, z]) => [x, z, 0, 0]), 4);
    const mapa = new Fugas({ pts, statics, ground }), alto = (x, z) => ground.height(x, z);
    const tramos = () => puestas.flatMap((v) => parte(v.ax, v.az, v.bx, v.bz).partes).map((b) => tramoDeValla(b, alto));
    for (let vuelta = 0; vuelta < 12; vuelta++) {
      const fugas = mapa.busca(tramos()), nuevas = [];
      for (const f of fugas) {
        // (dos fugas pueden salir por la misma boca)
        const cerrada = nuevas.some((v) => f.camino.some((p, i) => i > 0 && corta(f.camino[i - 1][0], f.camino[i - 1][1], p[0], p[1], v.ax, v.az, v.bx, v.bz) >= 0));
        const v = !cerrada && tapon(f.camino);
        if (v) { nuevas.push(v); puestas.push(v); }
      }
      if (traza) console.log(`   vuelta ${vuelta + 1}: ${fugas.length} fugas, ${nuevas.length} vallas más`);
      if (!nuevas.length) {
        for (const f of fugas) console.log(`   AVISO: queda una salida por (${f.camino[f.camino.length >> 1].map((v) => v.toFixed(0)).join(', ')}) hasta (${f.camino[f.camino.length - 1].map((v) => v.toFixed(0)).join(', ')})`);
        break;
      }
    }
  }
  function tapon(camino) {
    let mejor = null, menos = Infinity, primero = -1;
    for (let i = 0; i < camino.length; i += 2) {
      const [x, z] = camino[i];
      if (holgura(x, z, x, z).h < MARGEN) continue;
      if (primero < 0) primero = i;
      for (let g = 0; g < 16; g++) {
        const nx = Math.cos(g * Math.PI / 16), nz = Math.sin(g * Math.PI / 16);
        const lados = [1, -1].map((s) => { const w = pared(x, z, nx * s, nz * s, MEDIA, puestas); return w < MEDIA ? w : Math.min(MEDIA, bordillo(x, z, nx * s, nz * s, MEDIA) + ACERA_ABIERTA); });
        const v = { ax: x + nx * lados[0], az: z + nz * lados[0], bx: x - nx * lados[1], bz: z - nz * lados[1], px: x, pz: z }, r = holgura(v.ax, v.az, v.bx, v.bz);
        if (r.h < MARGEN) continue;
        // la más corta, detrás del bordillo de la pista y cerca de la boca
        const punta = cerrado ? Infinity : Math.min(Math.hypot(x - pts[0][0], z - pts[0][1]), Math.hypot(x - pts[M - 1][0], z - pts[M - 1][1]));
        const m = lados[0] + lados[1] + 3 * Math.max(0, RETRANQUEO - r.acera) + 0.15 * (i - primero) * 0.5 + 2 * Math.max(0, FRENADA - punta);
        if (m < menos) { menos = m; mejor = v; }
      }
    }
    return mejor;
  }

  // el segmento sin lo que tapan árboles, postes, papeleras y coches aparcados
  function parte(ax, az, bx, bz) {
    const l = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.round(l / 0.1)), partes = [];
    let desde = -1, tapado = 0;
    for (let i = 0; i <= n + 1; i++) {
      const t = i / n, libre = i <= n && !objeto(ax + (bx - ax) * t, az + (bz - az) * t);
      if (libre && desde < 0) desde = i;
      if (!libre && i <= n) tapado += l / n;
      if (!libre && desde >= 0) {
        const t0 = desde / n, t1 = (i - 1) / n;
        if ((t1 - t0) * l >= CORTA) partes.push([ax + (bx - ax) * t0, az + (bz - az) * t0, ax + (bx - ax) * t1, az + (bz - az) * t1]);
        desde = -1;
      }
    }
    return { partes, tapado };
  }
  function objeto(x, z) {
    const h = terrain.heightAt(x, z), q = statics.query(x, z, HUECO + 0.05), C = statics.cir, B = statics.box;
    for (const i of q.cir) { const o = i * statics.CIRN; if (C[o + 4] < h + 1 && C[o + 5] > h + 0.1 && Math.hypot(C[o] - x, C[o + 1] - z) < C[o + 2] + HUECO) return true; }
    for (const i of q.box) {
      const o = i * statics.BOXN; if (B[o + 7] >= h + 1 || B[o + 8] <= h + 0.1) continue;
      const dx = x - B[o], dz = z - B[o + 1];
      if (Math.abs(dx * B[o + 2] + dz * B[o + 3]) < B[o + 4] + HUECO && Math.abs(dz * B[o + 2] - dx * B[o + 3]) < B[o + 5] + HUECO) return true;
    }
    return false;
  }
}

// dónde corta el segmento a-b al c-d: 0..1 sobre a-b, o -1
export function corta(ax, az, bx, bz, cx, cz, dx, dz) {
  const rx = bx - ax, rz = bz - az, sx = dx - cx, sz = dz - cz, den = rx * sz - rz * sx;
  if (Math.abs(den) < 1e-9) return -1;
  const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * rz - (cz - az) * rx) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : -1;
}
