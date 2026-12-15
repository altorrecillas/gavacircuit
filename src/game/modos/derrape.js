// Derrape por puntos: puntúa los derrapes de un coche cualquiera de game/vehicle.js (el del jugador en un circuito, o
// en la conducción libre por Gavà). Sin three.js ni DOM: sirve igual en Node.
//
//   const d = new Derrape({ muro: muroPorPista(track, entrada), otros: () => coches, alEvento: (tipo, datos) => … });
//   d.paso(veh, dt)        cada paso de física, después de mover el coche (lee veh.vel, veh.driftAng, veh.impacts…)
//   d.fotograma()          cada fotograma, si quien lleva la sesión vacía veh.impacts (game/session.js lo hace)
//   d.golpe(v)             un golpe que no llega por veh.impacts (contra otro coche, por ejemplo), en m/s
//   d.fin()                se acaba la prueba: el combo que está en marcha se apunta (si no se ha perdido)
//   d.puntos               lo apuntado · d.enJuego lo que vale el combo en marcha (sin apuntar) · d.barra 0..1 lo que queda
//                          para enlazar el siguiente derrape antes de que el combo se cierre
//
// Cómo se puntúa: mientras el coche va cruzado (más de 10° entre el morro y por donde va, a más de 30 km/h y con las
// ruedas en el suelo) suma puntos por segundo según el ángulo (lo justo cuenta poco; de 30° en adelante, a tope), la
// velocidad y lo que dura el derrape seguido (hasta un 50 % más a partir de los 4 s); derrapar con un muro o un rival
// a menos de metro y pico multiplica por 1,5 cada uno. Los puntos van al combo en marcha, cada uno por el multiplicador
// que hay al ganarlo, y el combo se apunta cuando se endereza demasiado rato (la barra se vacía en 2,2 s; el doble de
// deprisa yendo despacio). El multiplicador sube (hasta ×10) al enlazar un derrape con el siguiente sin que se vacíe la
// barra o al cambiar de lado sin enderezar; un derrape largo, solo, lo sube cada 2,5 s hasta ×5. Un golpe (contra un muro, una valla o un coche) o un trompo pierden el combo entero
// (y hasta 1,2 s después no se puntúa: lo que queda cruzado del golpe no empieza otro combo).
// Eventos (alEvento): empieza · enlace (mult) · mult (mult) · gran (puntos) · enorme · eterno · cruzado · muro · rival
//                     banca (puntos, mult) · pierde (puntos, motivo: 'golpe' | 'trompo')
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

export const DERRAPE = {
  angMin: 0.17,       // rad (10°): por debajo no es derrape
  angTope: 0.52,      // rad (30°): ángulo que puntúa a tope
  vMin: 8.5,          // m/s (30 km/h)
  base: 420,          // puntos por segundo a 30° y 80 km/h
  ventana: 2.2,       // s para enlazar el siguiente derrape (la barra del combo)
  multMax: 10,
  minEnlace: 120,     // puntos de un derrape para que el siguiente suba el multiplicador
  cadaSeg: 2.5,       // s de derrape seguido que suben el multiplicador…
  multLargo: 5,       // …hasta aquí (más arriba solo se llega enlazando derrapes)
  muro: 1.3,          // m entre el costado del coche y el muro: «rozando el muro»
  rival: 1.6,         // m entre carrocerías: «puerta con puerta»
  golpe: 3.2,         // m/s: un golpe así pierde el combo
  pausa: 1.2,         // s sin puntuar después de perder un combo (el coche aún va cruzado del golpe o del trompo)
  trompo: 1.75,       // rad (100°): trompo
  gran: 2500, enorme: 6000, eterno: 5,
};

// distancia al muro por los lados con el pasillo libre de la pista (game/track.js: wl, wr), sin coste: para un coche
// que corre un circuito. e: la entrada de game/race.js (hint, lat)
export function muroPorPista(track, e) {
  return (veh) => {
    const i = e.hint; if (i < 0) return Infinity;
    const s = veh.spec, a = Math.abs(veh.driftAng || 0), lado = s.hw * Math.cos(a) + s.hl * 0.75 * Math.sin(a);
    return Math.min(track.wl[i] - e.lat, track.wr[i] + e.lat) - lado;
  };
}
// lo mismo con las colisiones del mapa (world.statics): dos rayos a los lados, a la altura de la carrocería. Para la
// conducción libre, fuera de un circuito
export function muroPorMapa(statics, ground, alcance = 4) {
  return (veh) => {
    const s = veh.spec, h = veh.heading, lx = Math.sin(h), lz = -Math.cos(h), x = veh.pos.x, z = veh.pos.z;
    const y = ground ? ground.height(x, z) : veh.pos.y - s.cgH;
    const a = Math.abs(veh.driftAng || 0), lado = s.hw * Math.cos(a) + s.hl * 0.75 * Math.sin(a), r = lado + alcance;
    const fi = statics.sweep(x, z, x + lx * r, z + lz * r, y + 0.25, y + 1.2, false), fd = statics.sweep(x, z, x - lx * r, z - lz * r, y + 0.25, y + 1.2, false);
    return Math.min(fi, fd) * r - lado;
  };
}

export class Derrape {
  // muro(veh): metros libres entre el costado del coche y lo sólido más cercano (Infinity si no se sabe)
  // otros(): los demás coches (Vehicle o entradas con .veh) para el «puerta con puerta»; alEvento(tipo, datos)
  constructor({ muro = null, otros = null, alEvento = null, cfg = null } = {}) {
    this.muro = muro; this.otros = otros; this.alEvento = alEvento; this.C = { ...DERRAPE, ...(cfg || {}) };
    this.reiniciar();
  }
  reiniciar() {
    this.puntos = 0; this.pendiente = 0; this.mult = 1; this.barra = 0; this.combo = false;
    this.derrapando = false; this.dir = 0; this.tDer = 0; this.tSeg = 0; this.ptsDer = 0; this.ultimoDer = 0;
    this.angulo = 0; this.cercaMuro = false; this.cercaRival = false; this.k = 0; this.ki = 0;
    this.avisos = 0;                     // lo ya avisado en este derrape (bits)
    this.tAng = 0; this.tPausa = 0;
    // para las estadísticas
    this.mejorCombo = 1; this.mejorBanco = 0; this.combos = 0; this.perdidos = 0; this.tTotal = 0; this.derrapeMax = 0; this.metros = 0;
    this.acabado = false;
  }
  get enJuego() { return this.combo ? Math.round(this.pendiente) : 0; }
  _ev(tipo, datos) { if (this.alEvento) this.alEvento(tipo, datos || null); }

  paso(veh, dt) {
    if (this.acabado) return;
    const C = this.C;
    // golpes contra el mapa (veh.impacts se va llenando en cada paso hasta que la sesión lo vacía)
    const im = veh.impacts;
    if (im) { if (im.length < this.ki) this.ki = 0; for (; this.ki < im.length; this.ki++) if (im[this.ki].v > C.golpe) this.golpe(im[this.ki].v); }
    const vx = veh.vel.x, vz = veh.vel.z, v = Math.hypot(vx, vz), a = Math.abs(veh.driftAng || 0), lado = Math.sign(veh.driftAng || 0);
    this.angulo = a;
    if (a >= C.trompo && v > 4 && this.combo) { this._pierde('trompo'); return; }
    // recién perdido un combo: un momento sin puntuar (lo que queda del golpe no empieza otro combo)
    if (this.tPausa > 0) { this.tPausa -= dt; return; }
    const derrapa = veh.onGround >= 2 && v > C.vMin && a > C.angMin && a < C.trompo && veh.speed > 0;
    // muros y rivales cerca: cuatro veces por segundo… de cada treinta pasos de física, uno
    if (derrapa && (this.k++ % 6) === 0) {
      const dm = this.muro ? this.muro(veh) : Infinity;
      this.cercaMuro = dm < C.muro;
      this.cercaRival = false;
      const L = this.otros ? this.otros() : null;
      if (L) for (let i = 0; i < L.length; i++) {
        const o = L[i], ov = o.veh || o;
        if (ov === veh || o.gone) continue;
        const d = Math.hypot(ov.pos.x - veh.pos.x, ov.pos.z - veh.pos.z) - (veh.spec.hw + ov.spec.hw) - 0.6;
        if (d < C.rival && Math.abs(ov.pos.y - veh.pos.y) < 2) { this.cercaRival = true; break; }
      }
      if (this.cercaMuro && !(this.avisos & 1)) { this.avisos |= 1; this._ev('muro'); }
      if (this.cercaRival && !(this.avisos & 2)) { this.avisos |= 2; this._ev('rival'); }
    }
    if (derrapa) {
      if (!this.derrapando) {
        this.derrapando = true; this.dir = lado; this.tDer = 0; this.tSeg = 0; this.ptsDer = 0; this.avisos = 0; this.tAng = 0;
        if (this.combo) { if (this.ultimoDer >= C.minEnlace) this._sube('enlace'); }
        else { this.combo = true; this.pendiente = 0; this.mult = 1; }
        this._ev('empieza');
      } else if (lado && lado !== this.dir && a > C.angMin * 1.4) {
        // de un lado al otro sin enderezar: enlace
        this.dir = lado;
        if (this.ptsDer >= C.minEnlace) this._sube('enlace');
        this.ultimoDer = this.ptsDer; this.ptsDer = 0; this.tSeg = 0;
      }
      const angF = Math.pow(clamp((a - C.angMin * 0.6) / (C.angTope - C.angMin * 0.6), 0, 1.5), 0.8);
      const spdF = clamp(v * 3.6 / 80, 0.35, 2.2);
      const durF = 1 + 0.5 * clamp(this.tDer / 4, 0, 1);
      const prox = 1 + (this.cercaMuro ? 0.5 : 0) + (this.cercaRival ? 0.5 : 0);
      const p = C.base * angF * spdF * durF * prox * dt;
      this.ptsDer += p; this.pendiente += p * this.mult; this.tDer += dt; this.tSeg += dt; this.tTotal += dt; this.metros += v * dt;
      this.barra = 1;
      if (this.tSeg >= C.cadaSeg) { this.tSeg -= C.cadaSeg; if (this.mult < C.multLargo) this._sube('largo'); }
      if (this.ptsDer >= C.gran && !(this.avisos & 4)) { this.avisos |= 4; this._ev('gran', { puntos: Math.round(this.ptsDer) }); }
      if (this.ptsDer >= C.enorme && !(this.avisos & 8)) { this.avisos |= 8; this._ev('enorme', { puntos: Math.round(this.ptsDer) }); }
      if (this.tDer >= C.eterno && !(this.avisos & 16)) { this.avisos |= 16; this._ev('eterno', { s: this.tDer }); }
      this.tAng = a > 0.87 ? this.tAng + dt : 0;                              // más de 50° medio segundo
      if (this.tAng > 0.5 && !(this.avisos & 32)) { this.avisos |= 32; this._ev('cruzado'); }
      if (this.tDer > this.derrapeMax) this.derrapeMax = this.tDer;
    } else {
      if (this.derrapando) { this.derrapando = false; this.ultimoDer = this.ptsDer; this.cercaMuro = false; this.cercaRival = false; }
      if (this.combo) {
        this.barra -= dt / C.ventana * (v < C.vMin ? 2 : 1);
        if (this.barra <= 0) this._banca();
      }
    }
  }
  fotograma() { this.ki = 0; }
  golpe(v) { if (this.combo && v > this.C.golpe) this._pierde('golpe'); }
  fin() {
    if (this.combo) this._banca();
    this.acabado = true;
    return this.puntos;
  }

  _sube(motivo) {
    if (this.mult >= this.C.multMax) return;
    this.mult++;
    if (this.mult > this.mejorCombo) this.mejorCombo = this.mult;
    this._ev(motivo === 'enlace' ? 'enlace' : 'mult', { mult: this.mult });
  }
  _banca() {
    const p = Math.round(this.pendiente), m = this.mult;
    this.puntos += p; this.combos++;
    if (p > this.mejorBanco) this.mejorBanco = p;
    this._fuera();
    if (p > 0) this._ev('banca', { puntos: p, mult: m });
  }
  _pierde(motivo) {
    const p = Math.round(this.pendiente);
    this.perdidos++;
    this._fuera();
    this.tPausa = this.C.pausa;
    this._ev('pierde', { puntos: p, motivo });
  }
  _fuera() { this.combo = false; this.pendiente = 0; this.mult = 1; this.barra = 0; this.ultimoDer = 0; this.derrapando = false; this.ptsDer = 0; this.tSeg = 0; this.avisos = 0; }
}

// ---------------------------------------------------------------- medallas de un circuito
// Lo que se puede derrapar en un circuito: lo que gira la pista en sus curvas (las de menos de 150 m de radio), en
// radianes, por las vueltas que se dan. Las medallas piden puntos por radián de curva (calibrado con el piloto de
// pruebas de tools/test/modos.mjs, que derrapa en cada curva con el freno y el volante).
export const PUNTOS_RADIAN = [0, 300, 700, 1400, 2600];
export function curvasDe(track) {
  let t = 0;
  const n = track.n, k = track.k, s = track.s;
  for (let i = 0; i < n - (track.closed ? 0 : 1); i++) {
    const kk = Math.abs(k[i]); if (kk < 1 / 150) continue;
    const ds = track.closed && i === n - 1 ? track.length - s[i] : s[i + 1] - s[i];
    t += kk * ds;
  }
  return t;
}
// puntos que pide cada medalla: [0, bronce, plata, oro, platino]
export function umbralesDerrape(track, vueltas = 1) {
  const c = curvasDe(track) * Math.max(1, vueltas);
  return PUNTOS_RADIAN.map((k) => (k ? Math.max(500, Math.round(c * k / 500) * 500) : 0));
}
export function medallaDerrape(puntos, umbrales) { let m = 0; for (let i = 1; i < umbrales.length; i++) if (puntos >= umbrales[i]) m = i; return m; }
// vueltas de una prueba de derrape: dos en los sprints, una en los circuitos largos y en los tramos
export const vueltasDerrape = (c) => (!c.cerrado ? 1 : c.longitud < 1700 ? 2 : 1);
