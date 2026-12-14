// La carrera: quién cruza qué control y cuándo. Vueltas de línea a línea medidas dentro del paso de física (al
// milisegundo), sectores, vueltas anuladas por saltarse un control, sentido contrario, salida de pista, posiciones
// y recolocación sobre la pista. Sin three.js ni DOM: la misma lógica corre en las pruebas de Node.
//
//   contrarreloj  el reloj de cada vuelta arranca al cruzar la línea de salida; circuito cerrado: vueltas sin fin;
//                 tramo abierto: una pasada de la salida a la meta
//   carrera       el reloj arranca con el semáforo; gana quien completa antes las vueltas
//
// Los controles van como en el servidor (server/src/circuitos.js): se sale por el 0 y hay que cruzar 1, 2, …, y al
// final la meta (el 0 otra vez en un circuito cerrado, el último en un tramo abierto). Sectores: los controles
// intermedios marcados `sector`, más el que acaba en la meta. Todo se mide con el origen del modelo del coche (el
// centro de la batalla), que es también lo que guarda el fantasma.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// origen del modelo (en el suelo, centro de la batalla) de un coche de game/vehicle.js
export function origin(v, out) {
  const s = v.spec, q = v.quat, x = -s.cgX, y = -s.cgH;
  // (x, y, 0) girado por q
  const ix = q.w * x - q.z * y, iy = q.w * y + q.z * x, iz = q.x * y - q.y * x, iw = -q.x * x - q.y * y;
  out.x = v.pos.x + ix * q.w - iw * q.x - iy * q.z + iz * q.y;
  out.y = v.pos.y + iy * q.w - iw * q.y - iz * q.x + ix * q.z;
  out.z = v.pos.z + iz * q.w - iw * q.z - ix * q.y + iy * q.x;
  return out;
}
const _o = { x: 0, y: 0, z: 0 };

export class Race {
  constructor(track, { mode = 'contrarreloj', laps = 0, countdown = 3.4 } = {}) {
    this.track = track; this.mode = mode;
    this.laps = !track.closed ? 1 : mode === 'carrera' ? (laps || track.laps) : 0;      // 0 = sin límite
    const G = track.gates, last = G.length - 1;
    this.order = []; for (let k = 1; k <= last; k++) this.order.push(k);
    if (track.closed) this.order.push(0);
    this.nSectors = this.order.slice(0, -1).filter((k) => G[k].sector).length + 1;
    this.cars = []; this.events = [];
    this.t = -countdown; this.state = 'parrilla';
    this.s0 = G[0].s;
  }

  // un coche más, en el siguiente hueco de la parrilla (o en `slot`)
  add(veh, { name = '', player = false, driver = null, coche = veh.spec.id, color = 0xffffff, slot = this.cars.length, remote = false } = {}) {
    const T = this.track, g = T.grid[Math.min(slot, T.grid.length - 1)];
    veh.place(g.x, g.z, g.h);
    const e = {
      id: this.cars.length, veh, name, player, driver, coche, color, slot, remote,
      next: -1, lap: 0, lapT0: 0, splits: [], laps: [], best: null, bestSectors: null, last: null, lastSectors: null,
      cut: false, cuts: 0, penalty: 0, finished: false, total: 0, place: this.cars.length + 1,
      dist: 0, hint: -1, s: 0, lat: 0, off: 0, wrong: 0, wrongWay: false, lastOn: 0, lost: 0, px: 0, pz: 0, vmax: 0, resets: 0, idle: 0, mark: 0,
    };
    origin(veh, _o); e.px = _o.x; e.pz = _o.z;
    const L = T.locate(_o.x, _o.z, -1);
    e.hint = L.i; e.s = e.lastOn = L.s; e.lat = L.lat;
    e.dist = T.closed ? T.ahead(this.s0, L.s) : L.s - this.s0;       // negativa: detrás de la línea
    this.cars.push(e);
    return e;
  }

  // empieza la cuenta atrás (los coches, quietos en la parrilla)
  start(countdown) { if (countdown !== undefined) this.t = -countdown; this.state = 'cuenta'; }
  get running() { return this.state === 'carrera'; }
  // ¿pueden moverse los coches?
  get go() { return this.t >= 0 && this.state !== 'parrilla'; }

  // después de mover los coches un paso de física
  step(dt) {
    const T = this.track, G = T.gates, order = this.order, t0 = this.t, ev = this.events;
    if (this.state === 'parrilla') return;
    this.t += dt;
    if (this.state === 'cuenta' && this.t >= 0) { this.state = 'carrera'; ev.push({ type: 'salida' }); }
    for (const e of this.cars) {
      const v = e.veh;
      if (e.remote) { e.px = v.pos.x; e.pz = v.pos.z; continue; }
      origin(v, _o);
      const x0 = e.px, z0 = e.pz, x1 = _o.x, z1 = _o.z; e.px = x1; e.pz = z1;
      // dónde está sobre la pista
      let L = T.locate(x1, z1, e.hint, 14);
      if (L.d2 > 45 * 45) { e.lost += dt; if (e.lost > 0.5) { L = T.locate(x1, z1, -1); e.lost = 0; } } else e.lost = 0;
      const ds = T.closed ? T.ahead(e.s, L.s) : L.s - e.s;
      if (Math.abs(ds) < 40) e.dist += ds;
      e.hint = L.i; e.s = L.s; e.lat = L.lat;
      const i = L.i, w = (L.lat > 0 ? T.wl[i] : T.wr[i]) + 2.5;
      const vt = v.vel.x * T.tx[i] + v.vel.z * T.tz[i];
      e.wrong = vt < -3 ? e.wrong + dt : Math.max(0, e.wrong - dt * 3);
      e.wrongWay = e.wrong > 1.2;
      if (Math.abs(L.lat) <= w && L.d2 < (w + 1) * (w + 1)) { e.off = 0; if (!e.wrongWay && vt > -1) e.lastOn = L.s; } else e.off += dt;
      if (v.kmh > e.vmax) e.vmax = v.kmh;
      // sin avanzar: segundos que lleva sin ganar 6 m de pista (atascado contra algo o contra otro coche)
      if (e.dist > e.mark + 6 || e.dist < e.mark - 30) { e.mark = e.dist; e.idle = 0; } else if (this.state === 'carrera' && !e.finished) e.idle += dt;
      if (this.state !== 'carrera' || e.finished) continue;

      if (e.next < 0) {                                   // aún no ha cruzado la línea de salida
        const f = T.crosses(G[0], x0, z0, x1, z1);
        if (f >= 0) {
          const tc = t0 + f * dt;
          e.next = 0; e.lap = 1; e.lapT0 = this.mode === 'carrera' ? 0 : tc; e.splits = []; e.cut = false;
          ev.push({ type: 'linea', e, t: tc });
        }
        continue;
      }
      for (let a = 0; a < 3 && e.next + a < order.length; a++) {
        const f = T.crosses(G[order[e.next + a]], x0, z0, x1, z1);
        if (f < 0) continue;
        const tc = t0 + f * dt, ms = Math.round((tc - e.lapT0) * 1000);
        if (a > 0) { e.cut = true; e.cuts++; ev.push({ type: 'corte', e }); }
        // los controles saltados que cerraban sector cuentan con este mismo tiempo
        for (let q = e.next; q <= e.next + a; q++) {
          const gi = order[q], fin = q === order.length - 1;
          if (!fin && G[gi].sector) {
            e.splits.push(ms);
            const k = e.splits.length - 1, sec = ms - (k ? e.splits[k - 1] : 0);
            if (q === e.next + a) ev.push({ type: 'sector', e, sector: k, ms: sec, split: ms, t: tc });
          }
        }
        e.next += a + 1;
        if (e.next >= order.length) this._lap(e, tc, ms);
        break;
      }
    }
  }

  _lap(e, tc, ms) {
    const ev = this.events, sp = e.splits, sectors = [];
    for (let k = 0; k < sp.length; k++) sectors.push(sp[k] - (k ? sp[k - 1] : 0));
    sectors.push(ms - (sp.length ? sp[sp.length - 1] : 0));
    const valid = !e.cut && sectors.length === this.nSectors && sectors.every((s) => s > 0);
    const prevBest = e.best, prevSectors = e.bestSectors;
    e.laps.push(ms); e.last = ms; e.lastSectors = sectors;
    const improved = valid && (e.best === null || ms < e.best);
    if (improved) { e.best = ms; e.bestSectors = sectors; }
    if (e.cut && this.mode === 'carrera') e.penalty += 5000;
    ev.push({ type: 'sector', e, sector: sectors.length - 1, ms: sectors[sectors.length - 1], split: ms, t: tc, last: true });
    ev.push({ type: 'vuelta', e, lap: e.lap, ms, sectors, valid, improved, prevBest, prevSectors, t: tc });
    if (this.laps && e.lap >= this.laps) {
      e.finished = true;
      e.total = (this.mode === 'carrera' ? Math.round(tc * 1000) : e.laps.reduce((a, b) => a + b, 0)) + e.penalty;
      ev.push({ type: 'meta', e, t: tc });
      if (this.cars.every((c) => c.finished || c.remote)) this.state = 'fin';
    } else { e.lap++; e.next = 0; e.lapT0 = tc; e.splits = []; e.cut = false; }
  }

  // tiempo de la vuelta en curso de un coche, en ms (0 si aún no ha cruzado la salida)
  lapTime(e) { return e.next < 0 ? 0 : e.finished ? e.last : Math.max(0, Math.round((this.t - e.lapT0) * 1000)); }

  // posiciones: primero quien ha acabado (por tiempo), luego por distancia recorrida
  standings() {
    const l = this.cars.slice().sort((a, b) => (a.finished && b.finished ? a.total - b.total : a.finished ? -1 : b.finished ? 1 : b.dist - a.dist));
    for (let i = 0; i < l.length; i++) l[i].place = i + 1;
    return l;
  }

  // tiempo estimado de quien aún no ha acabado cuando se corta la carrera (a su ritmo medio)
  estimate(e) {
    if (e.finished) return e.total;
    const L = this.track.length, total = L * (this.laps || 1), done = clamp(e.dist, 1, total - 1);
    const pace = this.t > 1 ? done / this.t : 20;
    return Math.round((this.t + (total - done) / Math.max(8, pace)) * 1000) + e.penalty;
  }

  // de vuelta a la pista: el último punto por el que pasó bien, parado y mirando hacia delante
  reset(e, back = 4) {
    const T = this.track, p = T.at(e.lastOn - back), h = Math.atan2(p.tz, p.tx);
    // al centro del ancho libre
    const off = (p.wl - p.wr) / 2, x = p.x + p.tz * off, z = p.z - p.tx * off;
    e.veh.place(x, z, h);
    origin(e.veh, _o); e.px = _o.x; e.pz = _o.z;
    const L = T.locate(_o.x, _o.z, -1);
    e.hint = L.i; e.off = 0; e.wrong = 0; e.wrongWay = false; e.resets++; e.idle = 0;
    // la distancia recorrida no avanza por recolocarse
    const ds = T.closed ? T.ahead(e.s, L.s) : L.s - e.s;
    e.dist += ds; e.s = L.s; e.mark = e.dist;
    if (e.driver) { e.driver.hint = -1; e.driver.stuck = 0; e.driver.reverse = 0; }
    return { x, z, h };
  }
}
