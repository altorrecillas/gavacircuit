// Por dónde se puede salir un coche del circuito: se inunda el mapa desde el eje de la pista con un disco del ancho de un
// coche, con los mismos obstáculos y las mismas alturas que la física del juego (edificios, muros, coches aparcados,
// pretiles y las vallas del circuito), y cada sitio por el que se llega a una calzada lejos de la pista es una fuga.
// Lo usan el generador de vallas (vallas.mjs), para cerrarlas, y la prueba (tools/test/vallas.mjs), para que no vuelvan.
//
//   const mapa = new Fugas({ pts, statics, ground });
//   mapa.busca(tramos)                 -> [{ m2, coste, camino: [[x, z], ...] }], de la más corta a la más larga
//   mapa.busca(tramos, { aceras: true })   también por aceras, plazas y solares, no solo por la calzada
// tramos: las vallas como las da Track.barrierSegs(alto), con sus alturas.
import { SURF } from '../../src/world/ground.js';

const RADIO = 0.95;          // m: medio coche
const CELDA = 0.5;
const LEJOS = 32;            // m del eje: a partir de aquí el coche se ha ido de la carrera
const TOPE = 37;             // hasta dónde se mira
const ESCALON = 0.6;         // m entre dos celdas: un desnivel así no se sube
const MINIMO = 15;           // m² de calzada a los que se llega: menos es un pico de una calle paralela
const LADO = 64, B = 6;      // celdas por cuadro
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

export class Fugas {
  constructor({ pts, statics, ground }) {
    Object.assign(this, { pts, statics, ground });
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    this.x0 = x0 - TOPE - 3; this.z0 = z0 - TOPE - 3;
    this.nx = Math.ceil((x1 + TOPE + 3 - this.x0) / CELDA / LADO) + 1; this.nz = Math.ceil((z1 + TOPE + 3 - this.z0) / CELDA / LADO) + 1;
    this.cuadros = new Array(this.nx * this.nz).fill(null);
    this.pretiles = ground.decks ? ground.decks.rails().map((r) => ({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], y0: r[4] - 0.6, y1: r[4] + r[5] })) : [];
  }

  // un cuadro de 32 m: distancia al eje, altura, tipo de suelo y lo que no deja pasar. Se hace cuando la inundación llega a
  // él, y vale para todas las veces que se busque (solo cambian las vallas)
  _cuadro(id) {
    let c = this.cuadros[id];
    if (c) return c;
    const { statics, ground } = this, T = LADO * LADO, cx0 = this.x0 + (id % this.nx) * LADO * CELDA, cz0 = this.z0 + Math.floor(id / this.nx) * LADO * CELDA;
    c = { x0: cx0, z0: cz0, hecho: false, dist: new Float32Array(T).fill(99), alto: new Float32Array(T), solido: new Uint8Array(T), calzada: new Uint8Array(T), valla: new Uint8Array(T), coste: new Float32Array(T), antes: new Int32Array(T) };
    const mx = cx0 + LADO * CELDA / 2, mz = cz0 + LADO * CELDA / 2, R = LADO * CELDA / 2;
    const cerca = this.pts.filter(([x, z]) => Math.abs(x - mx) < R + TOPE && Math.abs(z - mz) < R + TOPE);
    for (let l = 0; l < T; l++) {
      const x = cx0 + (l % LADO) * CELDA, z = cz0 + (l >> B) * CELDA;
      let d2 = 9801;
      for (const p of cerca) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < d2) d2 = d; }
      c.dist[l] = Math.sqrt(d2);
      if (c.dist[l] >= TOPE) continue;
      c.alto[l] = ground.height(x, z);
      const s = ground.surface(x, z); c.calzada[l] = s === SURF.ASPHALT || s === SURF.PLATFORM ? 1 : 0;
    }
    const q = statics.query(mx, mz, R + RADIO + 1), S = statics.seg, K = statics.box;
    for (const i of q.seg) { const o = i * statics.SEGN; this._raya(c, c.solido, S[o], S[o + 1], S[o + 2], S[o + 3], S[o + 6], S[o + 7]); }
    for (const e of this.pretiles) this._raya(c, c.solido, e.x0, e.z0, e.x1, e.z1, e.y0, e.y1);
    for (const i of q.box) {
      const o = i * statics.BOXN, fx = K[o + 2], fz = K[o + 3], hl = K[o + 4], hw = K[o + 5];
      if (K[o + 6] === 3) continue;                  // un banco no para a un coche
      const r = Math.hypot(hl, hw) + RADIO;
      this._celdas(c, K[o] - r, K[o + 1] - r, K[o] + r, K[o + 1] + r, (l, x, z) => {
        if (K[o + 7] >= c.alto[l] + 1.25 || K[o + 8] <= c.alto[l] + 0.3) return;
        const u = Math.max(0, Math.abs((x - K[o]) * fx + (z - K[o + 1]) * fz) - hl), v = Math.max(0, Math.abs((z - K[o + 1]) * fx - (x - K[o]) * fz) - hw);
        if (u * u + v * v < RADIO * RADIO) c.solido[l] = 1;
      });
    }
    return (this.cuadros[id] = c);
  }
  _celdas(c, ax, az, bx, bz, f) {
    const i0 = Math.max(0, Math.ceil((ax - c.x0) / CELDA)), i1 = Math.min(LADO - 1, Math.floor((bx - c.x0) / CELDA));
    const j0 = Math.max(0, Math.ceil((az - c.z0) / CELDA)), j1 = Math.min(LADO - 1, Math.floor((bz - c.z0) / CELDA));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f((j << B) | i, c.x0 + i * CELDA, c.z0 + j * CELDA);
  }
  // marca en un cuadro las celdas desde las que un coche tocaría el segmento
  _raya(c, donde, ax, az, bx, bz, y0, y1) {
    const ex = bx - ax, ez = bz - az, l2 = ex * ex + ez * ez || 1e-9;
    this._celdas(c, Math.min(ax, bx) - RADIO, Math.min(az, bz) - RADIO, Math.max(ax, bx) + RADIO, Math.max(az, bz) + RADIO, (l, x, z) => {
      if (donde[l] || y0 >= c.alto[l] + 1.25 || y1 <= c.alto[l] + 0.3) return;
      const t = Math.max(0, Math.min(1, ((x - ax) * ex + (z - az) * ez) / l2)), dx = x - ax - ex * t, dz = z - az - ez * t;
      if (dx * dx + dz * dz < RADIO * RADIO) donde[l] = 1;
    });
  }

  busca(tramos, { aceras = false } = {}) {
    // (Ground guarda solo los últimos cuadros del suelo; la inundación avanza a la vez por todo el circuito y los estaría
    // rehaciendo sin parar: mientras dura, que los guarde todos)
    const suelo = this.ground.tiles;
    Object.defineProperty(suelo, 'size', { configurable: true, get: () => 0 });
    try { return this._busca(tramos, aceras); } finally { delete suelo.size; }
  }
  _busca(tramos, aceras) {
    for (const c of this.cuadros) if (c) c.hecho = false;
    const W = this.nx * LADO, dame = (i, j) => {
      const c = this._cuadro((j >> B) * this.nx + (i >> B));
      if (!c.hecho) {
        c.hecho = true; c.coste.fill(Infinity); c.valla.fill(0);
        const m = LADO * CELDA + RADIO;
        for (const e of tramos) if (Math.max(e.x0, e.x1) > c.x0 - RADIO && Math.min(e.x0, e.x1) < c.x0 + m && Math.max(e.z0, e.z1) > c.z0 - RADIO && Math.min(e.z0, e.z1) < c.z0 + m) this._raya(c, c.valla, e.x0, e.z0, e.x1, e.z1, e.y0 ?? -Infinity, e.y1 ?? Infinity);
      }
      return c;
    };
    const colas = [[]], lejos = [];
    const mete = (k, coste) => { const q = Math.round(coste / CELDA); while (colas.length <= q) colas.push([]); colas[q].push(k); };
    for (const [x, z] of this.pts) {
      const i = Math.round((x - this.x0) / CELDA), j = Math.round((z - this.z0) / CELDA), c = dame(i, j), l = ((j & 63) << B) | (i & 63);
      c.coste[l] = 0; c.antes[l] = -1; mete(j * W + i, 0);
    }
    for (let q = 0; q < colas.length; q++) for (let u = 0; u < colas[q].length; u++) {
      const k = colas[q][u], i = k % W, j = (k - i) / W, c = dame(i, j), l = ((j & 63) << B) | (i & 63), coste = c.coste[l];
      if (Math.round(coste / CELDA) !== q) continue;             // ya se llegó por un camino más corto
      for (let m = 0; m < 8; m++) {
        const i2 = i + DX[m], j2 = j + DZ[m], d = dame(i2, j2), l2 = ((j2 & 63) << B) | (i2 & 63), nuevo = coste + (m < 4 ? CELDA : CELDA * 1.4142);
        if (nuevo >= d.coste[l2] - 1e-4 || d.dist[l2] >= TOPE || d.solido[l2] || d.valla[l2] || (!aceras && !d.calzada[l2]) || Math.abs(d.alto[l2] - c.alto[l]) > ESCALON) continue;
        if (d.coste[l2] === Infinity && d.dist[l2] >= LEJOS && d.calzada[l2]) lejos.push(j2 * W + i2);
        d.coste[l2] = nuevo; d.antes[l2] = k; mete(j2 * W + i2, nuevo);
      }
    }
    // cada mancha de calzada lejana a la que se ha llegado, con el camino más corto desde la pista
    const quedan = new Set(lejos), fugas = [], de = (k) => { const i = k % W, j = (k - i) / W; return [dame(i, j), ((j & 63) << B) | (i & 63), i, j]; };
    for (const k0 of lejos) {
      if (!quedan.delete(k0)) continue;
      const pila = [k0]; let n = 0, mejor = k0, cm = Infinity;
      while (pila.length) {
        const k = pila.pop(), [c, l] = de(k); n++;
        if (c.coste[l] < cm) { cm = c.coste[l]; mejor = k; }
        for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) if (quedan.delete(k + b * W + a)) pila.push(k + b * W + a);
      }
      if (n * CELDA * CELDA < MINIMO) continue;
      const camino = [];
      for (let k = mejor; k >= 0;) { const [c, l, i, j] = de(k); camino.push([this.x0 + i * CELDA, this.z0 + j * CELDA]); k = c.antes[l]; }
      fugas.push({ m2: n * CELDA * CELDA, coste: cm, camino: camino.reverse() });
    }
    return fugas.sort((a, b) => a.coste - b.coste);
  }
}
