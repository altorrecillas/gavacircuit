// Radares de velocidad: un radar es una línea a través de la calzada (posición, dirección de la marcha y ancho) que
// mide la velocidad de verdad de quien la cruza hacia delante, interpolada al instante del cruce dentro del paso de
// física. Sin three.js ni DOM (el pórtico se dibuja en game/modos/vista.js): sirve en un circuito y en la conducción
// libre por Gavà.
//
//   const r = new Radar({ x, z, dx, dz, ancho: 14, nombre: 'Avinguda del Mar' });
//   const m = new Medidor([r, …]);        uno por coche
//   const l = m.paso(veh);                 cada paso de física: null, o { radar, i, kmh, t } al cruzar uno
//   colocarRadares(track, driver)          los radares de un circuito: en sus rectas más largas, donde el piloto
//                                          automático va más deprisa

export class Radar {
  constructor({ x, z, dx, dz, ancho = 14, nombre = '', id = 0, s = 0, ref = 0, recta = 0 }) {
    const l = Math.hypot(dx, dz) || 1;
    this.x = x; this.z = z; this.dx = dx / l; this.dz = dz / l; this.half = ancho / 2; this.nombre = nombre; this.id = id;
    this.s = s;               // dónde cae sobre la pista (m), si es de un circuito
    this.ref = ref;           // km/h a los que pasa el piloto automático (la vara de medir)
    this.recta = recta;       // metros de recta antes del radar
  }
  // ¿el paso de (x0, z0) a (x1, z1) cruza la línea hacia delante? fracción del paso (0..1) o -1
  cruza(x0, z0, x1, z1) {
    const d0 = (x0 - this.x) * this.dx + (z0 - this.z) * this.dz, d1 = (x1 - this.x) * this.dx + (z1 - this.z) * this.dz;
    if (!(d0 < 0 && d1 >= 0)) return -1;
    const f = d0 / (d0 - d1), cx = x0 + (x1 - x0) * f, cz = z0 + (z1 - z0) * f;
    const lat = (cx - this.x) * this.dz - (cz - this.z) * this.dx;
    return Math.abs(lat) <= this.half ? f : -1;
  }
}

// lo que mide un coche al pasar por una lista de radares
export class Medidor {
  constructor(radares) { this.radares = radares; this.px = NaN; this.pz = 0; this.pv = 0; this.t = 0; this.lectura = { radar: null, i: -1, kmh: 0, t: 0 }; }
  reinicia() { this.px = NaN; }
  // tras cada paso de física del coche; t: el reloj de quien lo lleve (para apuntar cuándo)
  paso(veh, dt = 1 / 120, t = 0) {
    const x = veh.pos.x, z = veh.pos.z, v = Math.hypot(veh.vel.x, veh.vel.z);
    const x0 = this.px, z0 = this.pz, v0 = this.pv;
    this.px = x; this.pz = z; this.pv = v; this.t = t;
    if (x0 !== x0) return null;                                    // (NaN: el primer paso)
    // un salto de más de 20 m (de vuelta a la pista) no es un cruce
    if ((x - x0) * (x - x0) + (z - z0) * (z - z0) > 400) return null;
    const R = this.radares;
    for (let i = 0; i < R.length; i++) {
      const f = R[i].cruza(x0, z0, x, z);
      if (f < 0) continue;
      const L = this.lectura;
      L.radar = R[i]; L.i = i; L.kmh = Math.round((v0 + (v - v0) * f) * 36) / 10; L.t = t - dt * (1 - f);
      return L;
    }
    return null;
  }
}

// ---------------------------------------------------------------- dónde van en un circuito
// Rectas: tramos donde la línea del piloto automático no gira más de lo que gira una curva de 450 m de radio. En cada
// una, el radar va donde el plan de velocidades del piloto (driver.v, m/s) llega más alto, a 30 m de cualquier control
// de paso (no encima del arco de salida ni de una línea de sector). Se eligen las de más velocidad, separadas.
export function colocarRadares(track, driver, { n = 0, sep = 0, spec = null } = {}) {
  const T = track, L = T.length;
  if (!n) n = !T.closed ? (L > 2600 ? 4 : 3) : L < 1300 ? 2 : L < 2600 ? 3 : 4;
  if (!sep) sep = Math.min(320, L / (n + 1));
  const v = velocidadReal(T, driver, spec || driver.spec);
  // si el circuito no tiene rectas largas, se afloja lo que se pide (más curva, rectas más cortas, menos separación)
  let el = [];
  for (const [kMax, largo, f] of [[1 / 450, 90, 1], [1 / 250, 60, 0.75], [1 / 140, 35, 0.5]]) {
    el = _elige(T, driver.k, v, n, sep * f, kMax, largo);
    if (el.length >= Math.min(n, 2)) break;
  }
  return el.map((c, j) => {
    const i = c.i;
    // el centro, a medio camino entre los dos bordes libres; el ancho, todo el pasillo y un poco más
    const off = (T.wl[i] - T.wr[i]) / 2;
    return new Radar({ id: j, x: T.x[i] + T.tz[i] * off, z: T.z[i] - T.tx[i] * off, dx: T.tx[i], dz: T.tz[i], ancho: T.wl[i] + T.wr[i] + 8,
      s: c.s, ref: Math.round(c.v * 3.6), recta: Math.round(c.largo), nombre: 'Radar ' + (j + 1) });
  });
}
function _elige(T, k, v, n, sep, kMax, minLargo) {
  const N = T.n, L = T.length;
  const recto = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    let m = 0; for (let q = -3; q <= 3; q++) m = Math.max(m, Math.abs(k[T.idx(i + q)]));
    recto[i] = m < kMax ? 1 : 0;
  }
  const gatesS = T.gates.map((g) => g.s);
  const lejos = (s) => gatesS.every((gs) => Math.abs(T.ahead(gs, s)) > 30);
  const fin = T.closed ? N : N - 1;
  // tramos rectos (en un circuito, el que cruza el final de la lista sigue al principio)
  const tramos = [];
  let i0 = -1;
  let ini = 0;
  if (T.closed) { while (ini < N && recto[ini]) ini++; if (ini >= N) ini = 0; }
  for (let c = 0; c <= fin; c++) {
    const i = T.closed ? (ini + c) % N : c, en = c < fin && recto[i];
    if (en && i0 < 0) i0 = c;
    if ((!en || c === fin) && i0 >= 0) { tramos.push([i0, c]); i0 = -1; }
  }
  const cand = [];
  for (const [a, b] of tramos) {
    const largo = (b - a) * (L / N);
    if (largo < minLargo) continue;
    let best = -1, bv = 0;
    for (let c = a + Math.min(12, Math.floor((b - a) / 2)); c < b; c++) {
      const i = T.closed ? (ini + c) % N : c, s = T.s[i];
      if (!T.closed && (s < 150 || s > L - 60)) continue;
      if (T.closed && Math.abs(T.ahead(gatesS[0], s)) < 70) continue;
      if (!lejos(s)) continue;
      if (v[i] > bv) { bv = v[i]; best = i; }
    }
    if (best >= 0) cand.push({ i: best, s: T.s[best], v: bv, largo });
  }
  cand.sort((p, q) => q.v - p.v);
  const elegidos = [];
  for (const c of cand) {
    if (elegidos.length >= n) break;
    if (elegidos.some((e) => Math.abs(T.ahead(e.s, c.s)) < sep)) continue;
    elegidos.push(c);
  }
  // en el orden en que se pasan desde la salida
  const s0 = gatesS[0];
  elegidos.sort((p, q) => (T.closed ? ((p.s - s0) % L + L) % L - ((q.s - s0) % L + L) % L : p.s - q.s));
  return elegidos;
}

// el plan de velocidades del piloto (driver.v) solo mira las curvas y las frenadas: en las rectas pone el tope.
// Esto le añade lo que el coche puede acelerar de verdad (potencia, rozamiento con el aire, la punta de su ficha),
// desde parado en la salida de un tramo y lanzado en un circuito (dos pasadas). m/s por punto de la pista
export function velocidadReal(track, driver, spec) {
  const T = track, N = T.n, px = driver.px, pz = driver.pz, v = driver.v, out = new Float32Array(N);
  const f = spec.ficha || {}, P = (f.cv || 300) * 735.5 * 0.82, m = spec.mass || 1300, cda = (spec.aero && spec.aero.cda) || 0.9;
  const top = (f.punta || 240) / 3.6, aMax = ((spec.tyre && spec.tyre.mu) || 1.1) * 9.81 * 0.55;
  let u = T.closed ? v[0] : 0;
  for (let pass = 0; pass < (T.closed ? 2 : 1); pass++) for (let i = 0; i < N; i++) {
    const j = T.closed ? (i + 1) % N : Math.min(N - 1, i + 1);
    out[i] = u = Math.min(u, v[i], top);
    if (j === i) break;
    const ds = Math.hypot(px[j] - px[i], pz[j] - pz[i]);
    const a = Math.min(aMax, P / (m * Math.max(u, 4))) - 0.5 * 1.225 * cda * u * u / m - 0.012 * 9.81;
    u = Math.sqrt(Math.max(0, u * u + 2 * Math.max(0, a) * ds));
  }
  return out;
}

// vueltas de una prueba de radares: dos en un circuito, una pasada en un tramo
export const vueltasRadares = (c) => (c.cerrado ? 2 : 1);
// suma de referencia (km/h) del piloto automático en una prueba (para los rivales simulados de una copa)
export const sumaRef = (radares, vueltas) => radares.reduce((t, r) => t + r.ref, 0) * vueltas;
