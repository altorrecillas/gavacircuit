// La pista en marcha: eje (cada 2,5 m), ancho libre a cada lado, controles de paso, parrilla y vallas, a partir de
// src/game/data/pistas/<id>.json (lo genera tools/circuitos/construye.mjs). Sin three.js: sirve igual en Node.
//   lado izquierdo = (tz, -tx) con el eje avanzando por (tx, tz); `lat` positivo = a la izquierda del eje
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Track {
  constructor(d) {
    this.d = d; this.id = d.id; this.nombre = d.nombre; this.closed = !!d.cerrado; this.laps = this.closed ? (d.vueltas || 1) : 1;
    const L = d.linea, n = this.n = L.length >> 2, closed = this.closed;
    const x = this.x = new Float32Array(n), z = this.z = new Float32Array(n), wl = this.wl = new Float32Array(n), wr = this.wr = new Float32Array(n);
    for (let i = 0; i < n; i++) { x[i] = L[i * 4]; z[i] = L[i * 4 + 1]; wl[i] = L[i * 4 + 2]; wr[i] = L[i * 4 + 3]; }
    const s = this.s = new Float32Array(n + 1);
    for (let i = 0; i < n; i++) { const j = closed ? (i + 1) % n : Math.min(n - 1, i + 1); s[i + 1] = s[i] + Math.hypot(x[j] - x[i], z[j] - z[i]); }
    this.length = closed ? s[n] : s[n - 1];
    this.nseg = closed ? n : n - 1;
    const tx = this.tx = new Float32Array(n), tz = this.tz = new Float32Array(n), k = this.k = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.idx(i - 1), b = this.idx(i + 1), dx = x[b] - x[a], dz = z[b] - z[a], l = Math.hypot(dx, dz) || 1;
      tx[i] = dx / l; tz[i] = dz / l;
    }
    // curvatura con signo (positiva = el eje gira a la izquierda), suavizada
    const raw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = this.idx(i - 2), b = this.idx(i + 2);
      const cr = tx[a] * tz[b] - tz[a] * tx[b], dt = tx[a] * tx[b] + tz[a] * tz[b];
      const ds = Math.max(1, Math.abs(this._ds(a, b)));
      raw[i] = -Math.atan2(cr, dt) / ds;                      // girar a la izquierda = el rumbo (x este, z sur) decrece
    }
    for (let i = 0; i < n; i++) k[i] = (raw[this.idx(i - 1)] + raw[i] * 2 + raw[this.idx(i + 1)]) / 4;
    this.loc = { i: 0, t: 0, s: 0, lat: 0, d2: 0 };
    // controles: un segmento a través de la pista. Va holgado (6 m más por lado que el pasillo): está para que no se
    // ataje por otra calle, no para anular la vuelta de quien se abre por el arcén o el campo en una salida de pista.
    // half = medio ancho con el que cuenta el paso; vis = el del pasillo, para dibujar el arco
    this.gates = d.controles.map((g, gi) => {
      const l = Math.hypot(g.dx, g.dz) || 1, o = { x: g.x, z: g.z, dx: g.dx / l, dz: g.dz / l, half: g.ancho / 2 + 6, vis: g.ancho / 2 + 1, sector: !!g.sector, n: gi };
      o.s = this.locate(g.x, g.z, -1).s; o.i = this.loc.i;
      return o;
    });
    this.grid = d.parrilla.map((p) => ({ x: p[0], z: p[1], h: p[2] }));
    this.barriers = d.barreras;
    // sectores: los controles marcados y la meta
    this.sectorGates = this.gates.filter((g, i) => i > 0 && g.sector).map((g) => g.n);
  }

  idx(i) { const n = this.n; return this.closed ? ((i % n) + n) % n : clamp(i, 0, n - 1); }
  _ds(a, b) { let d = this.s[b] - this.s[a]; if (this.closed) { const L = this.length; if (d > L / 2) d -= L; else if (d < -L / 2) d += L; } return d; }
  // distancia a lo largo de la pista de a hasta b (b delante de a: positiva)
  ahead(sa, sb) { let d = sb - sa; if (this.closed) { const L = this.length; d = ((d % L) + L) % L; if (d > L / 2) d -= L; } return d; }

  // el punto de la pista más cercano a (px, pz). hint = índice de la vez anterior (-1: buscar en toda la pista)
  locate(px, pz, hint = -1, span = 14, out = this.loc) {
    const { x, z, n } = this;
    if (hint < 0) {
      let bd = Infinity; hint = 0;
      for (let i = 0; i < n; i++) { const d = (x[i] - px) ** 2 + (z[i] - pz) ** 2; if (d < bd) { bd = d; hint = i; } }
      span = 3;
    }
    let best = Infinity;
    for (let q = hint - span; q <= hint + span; q++) {
      if (!this.closed && (q < 0 || q >= n - 1)) continue;
      const i = this.idx(q), j = this.closed ? (i + 1) % n : i + 1;
      const ex = x[j] - x[i], ez = z[j] - z[i], l2 = ex * ex + ez * ez || 1;
      const t = clamp(((px - x[i]) * ex + (pz - z[i]) * ez) / l2, 0, 1);
      const cx = x[i] + ex * t, cz = z[i] + ez * t, d2 = (px - cx) ** 2 + (pz - cz) ** 2;
      if (d2 < best) {
        best = d2; const l = Math.sqrt(l2);
        out.i = i; out.t = t; out.s = this.s[i] + t * l; out.d2 = d2;
        out.lat = ((px - cx) * ez - (pz - cz) * ex) / l;
      }
    }
    return out;
  }

  // punto del eje a la distancia s (da la vuelta en un circuito): out = { x, z, tx, tz, i, wl, wr }
  at(sd, out = {}) {
    const L = this.length, n = this.n, S = this.s;
    sd = this.closed ? ((sd % L) + L) % L : clamp(sd, 0, L);
    let lo = 0, hi = this.nseg - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (S[m] <= sd) lo = m; else hi = m - 1; }
    const i = lo, j = this.closed ? (i + 1) % n : Math.min(n - 1, i + 1), l = S[i + 1] - S[i] || 1, t = clamp((sd - S[i]) / l, 0, 1);
    out.x = this.x[i] + (this.x[j] - this.x[i]) * t; out.z = this.z[i] + (this.z[j] - this.z[i]) * t;
    out.tx = this.tx[i] + (this.tx[j] - this.tx[i]) * t; out.tz = this.tz[i] + (this.tz[j] - this.tz[i]) * t;
    out.wl = this.wl[i] + (this.wl[j] - this.wl[i]) * t; out.wr = this.wr[i] + (this.wr[j] - this.wr[i]) * t;
    out.i = i; out.t = t;
    return out;
  }

  // ¿el paso de (x0, z0) a (x1, z1) cruza el control g hacia delante? Devuelve la fracción del paso (0..1) o -1
  crosses(g, x0, z0, x1, z1) {
    const d0 = (x0 - g.x) * g.dx + (z0 - g.z) * g.dz, d1 = (x1 - g.x) * g.dx + (z1 - g.z) * g.dz;
    if (!(d0 < 0 && d1 >= 0)) return -1;
    const f = d0 / (d0 - d1), cx = x0 + (x1 - x0) * f, cz = z0 + (z1 - z0) * f;
    const lat = (cx - g.x) * g.dz - (cz - g.z) * g.dx;
    return Math.abs(lat) <= g.half ? f : -1;
  }

  // vallas para las colisiones del mapa (statics.extra); alto(x, z): el suelo
  barrierSegs(alto) { return this.barriers.map((b) => tramoDeValla(b, alto)); }
}

// una valla [x0, z0, x1, z1] como obstáculo. En una cuesta choca desde lo más bajo de su suelo hasta lo más alto: se dibuja
// siguiendo la pendiente, y con la altura de su centro (hasta la 0.26) una de 25 m se atravesaba por la punta de arriba.
// Un solo segmento y no uno cada dos metros, porque un coche tocaría tres a la vez y lo empujaría cada uno.
export const ALTO_VALLA = 0.95;
export function tramoDeValla([x0, z0, x1, z1], alto) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0)));
  let a = Infinity, b = -Infinity;
  for (let i = 0; i <= n; i++) { const y = alto(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n); a = Math.min(a, y); b = Math.max(b, y); }
  return { x0, z0, x1, z1, kind: 5, y0: a - 1.5, y1: b + ALTO_VALLA, valla: true };
}
