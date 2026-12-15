// Eliminación: en cada punto de eliminación (la meta en cada vuelta y, en los circuitos largos, también algunas
// líneas de sector) queda fuera el último que pasa: en cuanto todos menos uno lo han cruzado, el que falta está
// eliminado. Gana el último que queda. Sin three.js ni DOM: la lógica corre igual en las pruebas de Node.
//
//   const el = new Eliminacion(track, { coches: 6 });          (o porVuelta: cuántas eliminaciones por vuelta)
//   el.vueltas                    las vueltas que hacen falta para eliminar a todos menos uno
//   el.paso(entradas)             tras cada paso de la carrera (game/race.js): la entrada eliminada o null
//   el.fuera                      [{ e, ronda, t, punto }] por orden de eliminación
//   el.siguiente                  { ronda, D, punto } el próximo punto de eliminación (D: distancia desde la salida)
//
// Las distancias son las de game/race.js (e.dist: metros recorridos desde la línea de salida). Así cuenta lo que se
// ha avanzado de verdad por la pista: volver a la pista con R no hace ganar terreno.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// cuántas eliminaciones por vuelta: una en los sprints; en los circuitos, una cada kilómetro largo (como mucho tantas
// como sectores tenga), para que caiga alguien cada 40–70 s
export function porVueltaDe(longitud, nSectores = 1) {
  const k = longitud < 1500 ? 1 : clamp(Math.round(longitud / 1000), 1, 4);
  return clamp(k, 1, Math.max(1, nSectores));
}
// sectores por vuelta de un circuito del índice (src/game/data/circuitos.json)
export const sectoresDe = (c) => (c.controles || []).filter((g, i) => i > 0 && g.sector).length + 1;
export const vueltasEliminacion = (c, coches) => (c.cerrado ? Math.max(1, Math.ceil((coches - 1) / porVueltaDe(c.longitud, sectoresDe(c)))) : 1);

export class Eliminacion {
  constructor(track, { coches = 6, porVuelta = 0 } = {}) {
    this.track = track; this.n = coches;
    const L = track.length, G = track.gates, s0 = G[0].s;
    // líneas de sector (sin la de salida, que es la meta de cada vuelta) y lo que distan de la salida
    const sec = G.filter((g, i) => i > 0 && g.sector).map((g) => ({ g, d: ((g.s - s0) % L + L) % L })).sort((a, b) => a.d - b.d);
    const k = porVuelta || porVueltaDe(L, sec.length + 1);
    // los k − 1 sectores más cerca de las fracciones j/k de la vuelta, sin repetir
    const usados = [];
    for (let j = 1; j < k; j++) {
      let best = null, bd = Infinity;
      for (const x of sec) { if (usados.includes(x)) continue; const d = Math.abs(x.d - j * L / k); if (d < bd) { bd = d; best = x; } }
      if (best) usados.push(best);
    }
    usados.sort((a, b) => a.d - b.d);
    // en una vuelta: los sectores elegidos y la meta. Se cuentan hacia atrás desde la meta de la última vuelta: el
    // último duelo se decide en la meta y la primera vuelta (con la parrilla aún junta) lleva menos eliminaciones
    this.porVuelta = usados.length + 1;
    const vuelta = usados.map((x) => ({ d: x.d, gate: x.g.n, meta: false })).concat([{ d: L, gate: 0, meta: true }]);
    const P = Math.max(0, coches - 1), kv = vuelta.length;
    this.vueltas = track.closed ? Math.max(1, Math.ceil(P / kv)) : 1;
    this.puntos = [];
    for (let q = 0; q < P; q++) {
      const l = this.vueltas - 1 - Math.floor(q / kv), p = vuelta[kv - 1 - (q % kv)];
      this.puntos.push({ D: l * L + p.d, gate: p.gate, meta: p.meta, vuelta: l + 1 });
    }
    this.puntos.reverse();
    this.puntos.forEach((p, i) => { p.ronda = i + 1; });
    this.ronda = 0;                // rondas ya resueltas
    this.fuera = [];
    this._act = [];
  }
  get siguiente() { return this.puntos[this.ronda] || null; }
  get terminada() { return this.ronda >= this.puntos.length; }
  // las entradas que siguen en carrera (sin las eliminadas), en el orden de la lista
  activos(E, out = this._act) {
    out.length = 0;
    for (let i = 0; i < E.length; i++) if (!E[i].fuera) out.push(E[i]);
    return out;
  }
  // tras cada paso de la carrera: comprueba el punto en curso y devuelve la entrada eliminada (o null)
  paso(E, t = 0) {
    const p = this.siguiente;
    if (!p) return null;
    const A = this.activos(E);
    if (A.length < 2) { this.ronda = this.puntos.length; return null; }
    let pasan = 0, ultimo = null;
    for (const e of A) { if (e.dist >= p.D) pasan++; if (!ultimo || e.dist < ultimo.dist) ultimo = e; }
    if (pasan < A.length - 1) return null;
    ultimo.fuera = { ronda: p.ronda, t, punto: p, puesto: A.length };
    this.fuera.push({ e: ultimo, ronda: p.ronda, t, punto: p, puesto: A.length });
    this.ronda++;
    return ultimo;
  }
  // ¿e está en la zona de eliminación? (es el último de los que siguen)
  enZona(E, e) {
    if (e.fuera || this.terminada) return false;
    const A = this.activos(E);
    if (A.length < 2) return false;
    let ultimo = null; for (const x of A) if (!ultimo || x.dist < ultimo.dist) ultimo = x;
    return ultimo === e;
  }
  // orden final: los que siguen (por lo recorrido; quien ha acabado la carrera, por su tiempo) y detrás los eliminados,
  // del último en caer al primero
  clasificacion(E) {
    const vivos = this.activos(E, []).sort((a, b) => (a.finished && b.finished ? a.total - b.total : a.finished ? -1 : b.finished ? 1 : b.dist - a.dist));
    return vivos.concat(this.fuera.slice().reverse().map((f) => f.e));
  }
}

// ---------------------------------------------------------------- diferencias de tiempo entre coches
// Cada coche apunta cuándo pasa por cada marca de 10 m (la primera vez). La diferencia entre dos coches es lo que tardó
// el de detrás en llegar a donde está desde que el de delante pasó por ahí, como en la tele.
export class Huecos {
  constructor(largo, cada = 10) { this.cada = cada; this.n = Math.ceil(largo / cada) + 4; this.t = new Map(); }
  paso(E, t) {
    for (let i = 0; i < E.length; i++) {
      const e = E[i];
      if (e.dist < 0) continue;
      let a = this.t.get(e);
      if (!a) { a = { m: new Float32Array(this.n).fill(-1), k: 0 }; this.t.set(e, a); }
      const k = Math.min(this.n - 1, Math.floor(e.dist / this.cada));
      while (a.k <= k) a.m[a.k++] = t;
    }
  }
  // segundos que lleva b de retraso sobre a (a delante); null si no se sabe
  entre(a, b, t) {
    const A = this.t.get(a);
    if (!A || b.dist < 0) return null;
    const k = Math.min(this.n - 1, Math.floor(b.dist / this.cada));
    if (k >= A.k || A.m[k] < 0) return null;
    return Math.max(0, t - A.m[k]);
  }
}
