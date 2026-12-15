// Vueltas fantasma: se graba la vuelta del jugador (una muestra cada 100 ms desde que cruza la línea, formato GCF1
// de net/api.js, el mismo que valida el servidor), se guarda la mejor en el navegador (IndexedDB) y se reproduce
// como un coche translúcido, la propia o la de otro jugador bajada de la clasificación.
import { PERIODO_FANTASMA, marcas, codificarFantasma, decodificarFantasma } from '../net/api.js';
import { origin } from './race.js';

const P = PERIODO_FANTASMA / 1000;
const RAD = Math.PI / 180;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// estado de un coche (game/vehicle.js) para una muestra: origen del modelo, rumbo, cabeceo y balanceo en grados
export function sampleOf(v, out = {}) {
  origin(v, out);
  const q = v.quat;
  // ángulos de Euler YZX (los que usa CarModel.syncSample): y = -rumbo, z = cabeceo, x = balanceo
  const m11 = 1 - 2 * (q.y * q.y + q.z * q.z), m21 = 2 * (q.x * q.y + q.w * q.z), m31 = 2 * (q.x * q.z - q.w * q.y);
  const m22 = 1 - 2 * (q.x * q.x + q.z * q.z), m23 = 2 * (q.y * q.z - q.w * q.x);
  out.yaw = -Math.atan2(-m31, m11);
  out.pitch = Math.asin(Math.max(-1, Math.min(1, m21))) / RAD;
  out.roll = Math.atan2(-m23, m22) / RAD;
  out.steer = v.steer;
  out.flags = marcas({ freno: v.brake > 0.05, frenoMano: v.handbrake, marchaAtras: v.reverse, derrape: Math.abs(v.slipAngle) > 0.2, marcha: v.gear });
  return out;
}

// Los saltos de una vuelta: al pedir volver a la pista (la R) el coche cambia de sitio de golpe, y el servidor no admite
// más de 10,8 m entre dos muestras (lo toma por trampa), así que rechazaba vueltas buenas. El salto se reparte entre las
// décimas de antes: en la grabación, el coche vuelve a la pista deslizándose. El tiempo de la vuelta no cambia.
const SALTO = 10.2, PASO = 9;
export function alisa(L) {
  let hay = 0;
  for (let i = 1; i < L.length; i++) {
    const b = L[i];
    if (Math.hypot(b.x - L[i - 1].x, b.z - L[i - 1].z) <= SALTO) continue;
    let k = 1; while (k < i && Math.hypot(b.x - L[i - k].x, b.z - L[i - k].z) / k > PASO) k++;
    const a = L[i - k]; hay++;
    for (let q = 1; q < k; q++) {
      const f = q / k, m = L[i - k + q];
      L[i - k + q] = { ...m, x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, z: a.z + (b.z - a.z) * f, yaw: a.yaw + wrap(b.yaw - a.yaw) * f, pitch: 0, roll: 0 };
    }
  }
  return hay;
}
// lo mismo con una vuelta ya guardada (bytes GCF1): la misma si no tiene saltos
export function alisaBytes(bytes) {
  const d = decodificarFantasma(bytes);
  return d && alisa(d.muestras) ? codificarFantasma(d.muestras, d.ms) : bytes;
}

// Graba una vuelta. El reloj `t` es el de la carrera, en segundos; `t0`, el instante en que se cruzó la línea.
export class Recorder {
  constructor(t0, prev = null) { this.t0 = t0; this.samples = []; this.prev = prev ? { ...prev } : null; this.need = Infinity; this.done = false; this.ms = 0; }
  // estado en el instante t (de sampleOf). Devuelve true cuando la vuelta ya está completa.
  push(t, st) {
    const p = this.prev;
    for (;;) {
      if (this.samples.length >= this.need) { this.done = true; break; }
      const ts = this.t0 + this.samples.length * P;
      if (ts > t) break;
      if (!p || t <= p.t) this.samples.push({ ...st });
      else {
        const k = Math.max(0, Math.min(1, (ts - p.t) / (t - p.t)));
        this.samples.push({
          x: p.x + (st.x - p.x) * k, y: p.y + (st.y - p.y) * k, z: p.z + (st.z - p.z) * k,
          yaw: p.yaw + wrap(st.yaw - p.yaw) * k, pitch: p.pitch + (st.pitch - p.pitch) * k, roll: p.roll + (st.roll - p.roll) * k,
          steer: p.steer + (st.steer - p.steer) * k, flags: st.flags,
        });
      }
    }
    if (!this.prev) this.prev = {};
    Object.assign(this.prev, st); this.prev.t = t;
    if (this.samples.length >= this.need) this.done = true;
    return this.done;
  }
  // la vuelta ha acabado con `ms` milisegundos: faltan las muestras hasta pasar la meta
  close(ms) { this.ms = ms; this.need = Math.ceil(ms / PERIODO_FANTASMA) + 1; if (this.samples.length >= this.need) { this.samples.length = this.need; this.done = true; } }
  bytes() { alisa(this.samples); return codificarFantasma(this.samples, this.ms); }
  // la vuelta tal como va a la clasificación: desde que se cruzó la línea. (En carrera, el tiempo de la primera vuelta
  // cuenta desde el semáforo, con lo que se tarda en llegar a la línea desde la parrilla.)
  static desdeLinea(ev, t0) {
    const ms = Math.round((ev.t - t0) * 1000), sectors = ev.sectors.slice();
    if (sectors.length) sectors[0] -= ev.ms - ms;
    return { ms, sectors };
  }
}

// Reproduce un fantasma: at(ms desde la salida) da la pose para CarModel.syncSample.
export class GhostPlay {
  constructor(bytes, info = {}) {
    const d = bytes instanceof Uint8Array || bytes instanceof ArrayBuffer ? decodificarFantasma(bytes) : bytes;
    this.ok = !!d && d.muestras.length > 1;
    this.m = d ? d.muestras : []; this.ms = d ? d.ms : 0; this.period = d ? d.periodo : PERIODO_FANTASMA;
    this.info = info;
    this.pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, steer: 0, speed: 0, brake: false, reverse: false, h: 0 };
    // distancia recorrida en cada muestra (para la diferencia de tiempo en vivo)
    this.dist = new Float32Array(this.m.length);
    for (let i = 1; i < this.m.length; i++) this.dist[i] = this.dist[i - 1] + Math.hypot(this.m[i].x - this.m[i - 1].x, this.m[i].z - this.m[i - 1].z);
  }
  // pose en el instante ms; devuelve null si la vuelta aún no ha empezado o ya terminó
  at(ms) {
    const m = this.m, f = ms / this.period, i = Math.floor(f);
    if (!this.ok || ms < 0 || i >= m.length - 1) return null;
    const a = m[i], b = m[i + 1], k = f - i, o = this.pose;
    o.x = a.x + (b.x - a.x) * k; o.y = a.y + (b.y - a.y) * k; o.z = a.z + (b.z - a.z) * k;
    o.yaw = a.yaw + wrap(b.yaw - a.yaw) * k; o.h = o.yaw;
    o.pitch = (a.pitch + (b.pitch - a.pitch) * k) * RAD; o.roll = (a.roll + (b.roll - a.roll) * k) * RAD;
    o.steer = a.steer + (b.steer - a.steer) * k;
    o.speed = Math.hypot(b.x - a.x, b.z - a.z) / (this.period / 1000);
    o.brake = !!(a.flags & 1); o.reverse = !!(a.flags & 4);
    return o;
  }
  // tabla de ritmo sobre una pista: ms en que el fantasma llevaba recorridos k·paso metros de pista desde la salida
  pace(track, step = 10) {
    const m = this.m, out = [];
    if (m.length < 2) return new Float32Array(0);
    let L = track.locate(m[0].x, m[0].z, -1), hint = L.i, s = L.s, d = 0, k = 0;
    for (let i = 1; i < m.length; i++) {
      L = track.locate(m[i].x, m[i].z, hint, 14); hint = L.i;
      const ds = track.closed ? track.ahead(s, L.s) : L.s - s; s = L.s;
      const d1 = d + ds;
      while (k * step <= d1) { out.push(ds > 1e-6 ? (i - 1 + (k * step - d) / ds) * this.period : i * this.period); k++; }
      d = d1;
    }
    return Float32Array.from(out);
  }
  // ¿cuánto tardó el fantasma en llegar a la distancia d desde la salida? (ms)
  timeAt(d) {
    const D = this.dist, n = D.length;
    if (n < 2) return 0;
    let lo = this._i || 0;
    if (D[lo] > d) lo = 0;
    while (lo < n - 2 && D[lo + 1] < d) lo++;
    this._i = lo;
    const seg = D[lo + 1] - D[lo];
    return (lo + (seg > 1e-6 ? Math.max(0, Math.min(1, (d - D[lo]) / seg)) : 0)) * this.period;
  }
}

// ---------------------------------------------------------------- almacén (IndexedDB): la mejor vuelta propia
const DB = 'gavacircuit', STORE = 'fantasmas';
function open() {
  return new Promise((res, rej) => {
    if (typeof indexedDB === 'undefined') { rej(new Error('sin IndexedDB')); return; }
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
  });
}
export const ghostStore = {
  key: (circuito, coche) => circuito + '|' + coche,
  async put(circuito, coche, bytes, meta = {}) {
    try {
      const db = await open();
      await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).put({ bytes, ...meta }, this.key(circuito, coche)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      db.close(); return true;
    } catch (_) { return false; }
  },
  async get(circuito, coche) {
    try {
      const db = await open();
      const v = await new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get(this.key(circuito, coche)); r.onsuccess = () => res(r.result || null); r.onerror = () => rej(r.error); });
      db.close(); return v;
    } catch (_) { return null; }
  },
  async del(circuito, coche) {
    try {
      const db = await open();
      await new Promise((res, rej) => { const tx = db.transaction(STORE, 'readwrite'); tx.objectStore(STORE).delete(this.key(circuito, coche)); tx.oncomplete = res; tx.onerror = () => rej(tx.error); });
      db.close(); return true;
    } catch (_) { return false; }
  },
};
