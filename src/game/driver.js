// Piloto automático: traza la mejor línea dentro del ancho libre de la pista, calcula a qué velocidad se puede pasar
// por cada punto con el agarre del coche y la sigue. Lo usan los rivales de las carreras y las pruebas de circuitos.
//   const d = new Driver(track, spec, { skill: 0.9 });
//   const ctl = d.control(vehicle, dt, others);       // { throttle, brake, angle, handbrake }
const G = 9.81, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export class Driver {
  // free(x, z): ¿cabe el coche centrado en ese punto? (opcional: la línea se comprueba contra lo sólido del mapa)
  // grip(x, z): agarre del suelo en ese punto respecto al asfalto (1 = asfalto; opcional)
  constructor(track, spec, { skill = 1, seed = 1, margin = 0.55, free = null, grip = null } = {}) {
    this.track = track; this.spec = spec; this.skill = skill; this.free = free; this.grip = grip;
    this.hint = -1; this.side = 0; this.stuck = 0; this.reverse = 0; this.lost = 0;
    this.ctl = { throttle: 0, brake: 0, angle: 0, steer: 0, handbrake: false };
    this.nOn = false; this.nFrom = 0.6; this.useNitro = true;
    this.rnd = (() => { let s = seed * 2654435761 >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 >>> 0) / 4294967296); })();
    this.wobble = this.rnd() * 6.28;
    this.plan(margin);
  }

  // línea de carrera (goma elástica dentro del pasillo) y velocidad por punto
  plan(margin) {
    const T = this.track, n = T.n, s = this.spec, half = s.hw + margin;
    const o = this.o = new Float32Array(n), lo = new Float32Array(n), hi = new Float32Array(n);
    for (let i = 0; i < n; i++) { hi[i] = Math.max(0, T.wl[i] - half); lo[i] = -Math.max(0, T.wr[i] - half); }
    const px = this.px = new Float32Array(n), pz = this.pz = new Float32Array(n);
    const put = (i) => { px[i] = T.x[i] + T.tz[i] * o[i]; pz[i] = T.z[i] - T.tx[i] * o[i]; };
    for (let i = 0; i < n; i++) put(i);
    for (const m of [12, 6, 3, 1]) for (let it = 0; it < 70; it++) for (let i = 0; i < n; i++) {
      if (!T.closed && (i < m || i >= n - m)) continue;
      const a = T.idx(i - m), b = T.idx(i + m);
      const mx = (px[a] + px[b]) / 2 - T.x[i], mz = (pz[a] + pz[b]) / 2 - T.z[i];
      o[i] = clamp(o[i] + 0.6 * ((mx * T.tz[i] - mz * T.tx[i]) - o[i]), lo[i], hi[i]);
      put(i);
    }
    // la línea no puede rozar nada: donde lo hace, se vuelve hacia el eje de la pista (que está comprobado)
    if (this.free) for (let round = 0; round < 10; round++) {
      let bad = 0;
      for (let i = 0; i < n; i++) {
        const j = T.idx(i + 1);
        if (!o[i] && !o[j]) continue;
        let ok = this.free(px[i], pz[i]);
        for (let t = 1; ok && t < 3; t++) ok = this.free(px[i] + (px[j] - px[i]) * t / 3, pz[i] + (pz[j] - pz[i]) * t / 3);
        if (ok) continue;
        bad++;
        for (let q = i - 4; q <= i + 5; q++) { const w = T.idx(q); o[w] = Math.abs(o[w]) < 0.2 ? 0 : o[w] * 0.5; put(w); }
      }
      if (!bad) break;
    }
    // curvatura de la línea (tres puntos separados 5 m) y velocidad máxima en curva con la carga aerodinámica
    const k = this.k = new Float32Array(n), v = this.v = new Float32Array(n);
    const mu = s.tyre.mu * 0.87 * (0.8 + 0.2 * this.skill), c = 0.5 * 1.225 * (s.aero.cla || 0) / s.mass;
    const vtop = 95;
    for (let i = 0; i < n; i++) {
      const a = T.idx(i - 2), b = T.idx(i + 2);
      const ax = px[i] - px[a], az = pz[i] - pz[a], bx = px[b] - px[i], bz = pz[b] - pz[i], cx = px[b] - px[a], cz = pz[b] - pz[a];
      const la = Math.hypot(ax, az), lb = Math.hypot(bx, bz), lc = Math.hypot(cx, cz);
      k[i] = la * lb * lc > 1e-6 ? 2 * (ax * bz - az * bx) / (la * lb * lc) : 0;
    }
    for (let i = 0; i < n; i++) {
      const kk = (Math.abs(k[T.idx(i - 1)]) + Math.abs(k[i]) * 2 + Math.abs(k[T.idx(i + 1)])) / 4;
      const m = this.grip ? mu * this.grip(px[i], pz[i]) : mu, den = kk - m * c;
      v[i] = den > 1e-5 ? Math.min(vtop, Math.sqrt(m * G / den)) : vtop;
    }
    if (!T.closed) { const e = Math.min(n - 1, T.gates[T.gates.length - 1].i + 12); for (let i = e; i < n; i++) v[i] = Math.min(v[i], Math.max(6, v[e] * (1 - (i - e) / Math.max(1, n - 1 - e)))); }
    // frenada: hacia atrás, lo que da el agarre menos lo que ya se gasta en girar
    const aB = s.tyre.mu * G * 0.8 * (0.75 + 0.25 * this.skill);
    for (let pass = 0; pass < (T.closed ? 2 : 1); pass++) for (let q = n - 2; q >= (T.closed ? -1 : 0); q--) {
      const i = T.idx(q), j = T.idx(q + 1);
      if (!T.closed && j === i) continue;
      const ds = Math.hypot(px[j] - px[i], pz[j] - pz[i]);
      const gr = this.grip ? this.grip(px[i], pz[i]) : 1;
      const lat = Math.min(0.95, v[i] * v[i] * Math.abs(k[i]) / (mu * gr * G));
      const a = aB * gr * Math.sqrt(1 - lat * lat) + 0.5 * 1.225 * s.aero.cda * v[j] * v[j] / s.mass;
      v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * a * ds));
    }
  }

  // punto de la línea a d metros por delante del índice i (fracción t)
  _target(i, t, d, out) {
    const T = this.track, n = T.n;
    let rest = d + t * (T.s[i + 1] - T.s[i]), q = i;
    for (let guard = 0; guard < 200; guard++) {
      const l = T.s[q + 1] - T.s[q] || 2.5;
      if (rest <= l || (!T.closed && q >= n - 2)) {
        const j = T.closed ? (q + 1) % n : Math.min(n - 1, q + 1), f = clamp(rest / l, 0, 1.5);
        out.x = this.px[q] + (this.px[j] - this.px[q]) * f; out.z = this.pz[q] + (this.pz[j] - this.pz[q]) * f; out.i = q;
        return out;
      }
      rest -= l; q = T.closed ? (q + 1) % n : q + 1;
    }
    return out;
  }

  // others: los coches de la carrera (las entradas de game/race.js: { veh, s, lat }), para no comérselos y buscar
  // hueco; el propio coche puede ir en la lista
  control(veh, dt, others = null) {
    const T = this.track, s = this.spec, c = this.ctl, loc = T.locate(veh.pos.x, veh.pos.z, this.hint, 16, this._loc ||= {});
    this.hint = loc.i; this.s = loc.s; this.lat = loc.lat;
    const sp = veh.speed, v = Math.abs(sp);
    // velocidad del plan un poco por delante (0,22 s): se frena a tiempo, no cuando ya se va pasado
    const ia = T.idx(loc.i + Math.round(v * 0.22 / 2.5));
    let vt = Math.min(this.v[loc.i] + (this.v[T.idx(loc.i + 1)] - this.v[loc.i]) * loc.t, this.v[ia]);
    // los demás: frenar si no hay hueco, apartarse para pasar
    let want = 0, queue = false, traffic = false;
    if (others) {
      const i = loc.i, wl = T.wl[i], wr = T.wr[i], hw = s.hw, need = 2 * hw + 0.55, line = this.o[i];
      let best = Infinity;
      for (const o of others) {
        if (o.veh === veh || o.s === undefined || o.gone) continue;
        const os = Math.max(0, o.speed ?? o.veh.speed);
        const gap = T.ahead(loc.s, o.s), dl = o.lat - loc.lat, len = 4.7;
        if (gap > 0.5 && gap < 9 + v * 0.9 && Math.abs(dl) < 2.3) {
          if (gap > best) continue;
          best = gap;
          if (gap < 22) traffic = true;                                                 // con un coche justo delante no se gasta nitro
          // sitio a cada lado del otro coche, dentro del ancho libre de la pista
          const right = o.lat - hw + wr, left = wl - (o.lat + hw);
          const side = right >= left ? -1 : 1, room = Math.max(right, left);
          const slow = os < 2.5;
          if ((room >= need || (slow && room >= 2 * hw + 0.15)) && v - os > -1.5) {
            want = o.lat + side * (2 * hw + 0.6) - line;                              // cabe: se abre para pasar
            if (room < need + 0.4) vt = Math.min(vt, os + 6);                         // justo: sin prisa
          } else vt = Math.min(vt, Math.max(0, os + (gap - len - 1.1) * 0.8));        // no cabe: a su rueda, sin tocarlo
          if (gap < len + 1.4 && Math.abs(dl) < 1.7) queue = true;
        } else if (Math.abs(gap) <= len && Math.abs(dl) < 2.4 && want === 0) want = (dl > 0 ? -0.9 : 0.9);      // al lado: dejar sitio
      }
    }
    this.side += clamp(want - this.side, -2.2 * dt, 2.2 * dt);
    // punto al que apuntar
    const Ld = clamp(4.5 + v * 0.34, 5.5, 34), tg = this._target(loc.i, loc.t, Ld, this._tg ||= {});
    this.wobble += dt * 0.7;
    const off = this.side + (1 - this.skill) * 1.2 * Math.sin(this.wobble);
    let txx = tg.x, tzz = tg.z;
    if (off) { const i = tg.i, lim = clamp(this.o[i] + off, -Math.max(0, T.wr[i] - s.hw - 0.3), Math.max(0, T.wl[i] - s.hw - 0.3)) - this.o[i]; txx += T.tz[i] * lim; tzz -= T.tx[i] * lim; }
    const h = veh.heading, dx = txx - veh.pos.x, dz = tzz - veh.pos.z;
    const fwd = dx * Math.cos(h) + dz * Math.sin(h), right = -dx * Math.sin(h) + dz * Math.cos(h);
    const d2 = fwd * fwd + right * right || 1;
    c.angle = Math.atan(s.wb * 2 * right / d2);
    c.steer = undefined; c.handbrake = false; c.nitro = false;
    // gas y freno
    if (this.reverse > 0) {                                     // desatascarse: marcha atrás girando al revés
      this.reverse -= dt; c.throttle = 0; c.brake = 0.7; c.angle = -c.angle;
      if (this.reverse <= 0) this.stuck = 0;
      return c;
    }
    if (fwd < 0 && v < 6) { c.throttle = 0.5; c.brake = 0; c.angle = right > 0 ? 0.6 : -0.6; }      // de espaldas: girar en redondo
    else if (v > vt + 0.3) { c.throttle = 0; c.brake = clamp((v - vt) * 0.75, 0.05, 1); }
    else { c.brake = 0; c.throttle = clamp((vt - v) * 0.5 + 0.12, 0, 1); }
    // el gas entra según se deshace el volante: el agarre que se gasta en girar no está para traccionar (con mucha
    // potencia, a fondo y con el volante metido la trasera se cruza a la salida de cada curva lenta)
    if (c.throttle > 0 && v > 5) {
      const use = Math.min(1, v * v * Math.abs(Math.tan(c.angle)) / (s.wb * s.tyre.mu * G));
      c.throttle *= Math.max(0.3, Math.sqrt(1 - use * use));
    }
    const sa = Math.abs(veh.slipAngle);
    if (sa > 0.14 && v > 8) c.throttle *= clamp(1 - (sa - 0.14) * 5, 0.1, 1);
    if (sa > 0.05 && v > 12 && c.brake > 0) c.brake *= clamp(1 - (sa - 0.05) * 5, 0.25, 1);      // ya se cruza: soltar freno
    if (sp < -0.5 && c.brake === 0) { c.throttle = 1; }
    // nitro: a ráfagas, en recta y con margen hasta la siguiente frenada
    // (solo si dentro de 1,4 s el plan sigue pidiendo más velocidad de la que se lleva: nada de llegar pasado a la frenada)
    const clear = c.throttle > 0.95 && vt - v > 7 && Math.abs(c.angle) < 0.07 && v > 14 && sa < 0.06 && !queue && !traffic && this.v[T.idx(loc.i + Math.round(v * 1.4 / 2.5))] > v + 4;
    if (!this.nOn) { if (clear && veh.nitro > this.nFrom) this.nOn = true; }
    else if (!clear || veh.nitro <= 0.02) { this.nOn = false; this.nFrom = 0.5 + 0.45 * this.rnd(); }
    c.nitro = this.nOn && this.useNitro;
    // atascado contra algo
    if (v < 1.2 && c.throttle > 0.3 && !queue) { this.stuck += dt; if (this.stuck > 1.3) { this.reverse = 1.1; } } else if (v > 3) this.stuck = 0;
    this.lost = loc.d2 > 30 * 30 ? this.lost + dt : 0;
    return c;
  }
}
