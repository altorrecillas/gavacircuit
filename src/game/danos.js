// Daños de los coches. Cada coche lleva la cuenta de lo que se ha llevado en cinco zonas (morro, trasera, lado
// izquierdo, lado derecho y techo), sumando la fuerza y la dirección de cada golpe contra el mapa y contra los otros
// coches (Vehicle.alGolpe, en cuanto pasa, a 120 pasos por segundo), y de ahí sale lo que se ve (CarModel: abolladuras
// donde fue el golpe, rayones y pintura levantada que crecen, faros y pilotos que se apagan, cristales agrietados y
// rotos, piezas que se sueltan y salen volando hasta posarse en el suelo, humo del motor) y, con «Daños: Con efecto»
// (Ajustes › Juego), lo que nota el coche: tira hacia un lado y pierde algo de punta y de aceleración (como mucho un 15 %).
// También las chispas de los roces de todos los coches (contra muros, vallas y otros coches) salen de aquí.
// Cada golpe se apunta con su instante de la carrera: la repetición (game/repeticion.js) los vuelve a aplicar tal cual
// (repite) y enseña los daños como pasaron. Todo se repara al reiniciar o al empezar otra carrera (otra sesión).
// En calidad baja no hay piezas volando ni humo.
//   ajuste 'danos': 'visual' (por defecto) | 'efecto' | 'off'
import * as THREE from 'three';
import { registrar } from './extras.js';
import { Q } from '../core/quality.js';
import { vidriosDe, enVentanilla, DANO } from './carModel.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const azar = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
// cuánto abolla cada cosa contra la que se choca (tipos de obstáculo de game/vehicle.js; 20+ = otro coche)
const DURO = (k) => (k >= 20 ? 1.15 : k === 10 ? 1.05 : k === 11 ? 0.95 : k === 4 ? 0.12 : k === 5 ? 0.55 : k === 3 ? 0.85 : k === 2 ? 0.7 : 1);
export const DANOS = {
  umbral: 2.6,         // m/s de cambio de velocidad en el golpe a partir de los que abolla
  escala: 15,          // m/s más allá del umbral para un golpe «entero» (fuerza 1)
  zona: 0.5,           // lo que sube la zona golpeada por cada golpe entero
  tiro: 0.003,         // con efecto: lo que se desalinean las ruedas delanteras con el morro destrozado (rad)
  par: 0.15,           // con efecto: el par que se pierde como mucho
  aire: 0.1,           // con efecto: lo que más frena el aire la carrocería rota, como mucho
  vida: 12,            // segundos que se queda una pieza suelta en el suelo
  piezas: { low: 0, medium: 8, high: 14, ultra: 16 },
};
const ZONAS = ['morro', 'trasera', 'izq', 'der', 'techo'];
const _v = new THREE.Vector3(), _q2 = new THREE.Quaternion(), _c = new THREE.Vector3(), ARRIBA = new THREE.Vector3(0, 1, 0);

// ---------------------------------------------------------------------------------------------- un coche
class Coche {
  constructor(D, e, i) {
    this.D = D; this.e = e; this.i = i; this.m = e.model; this.sp = e.veh.spec;
    this.vid = vidriosDe(this.sp.id) || [null, null, null, null];
    this.sub = { dv: 0, slide: 0 };
    this.n = 0;                                 // golpes apuntados (semilla de lo que varía de uno a otro)
    this.reset();
  }
  reset() {
    this.zona = { morro: 0, trasera: 0, izq: 0, der: 0, techo: 0 };
    this.abs = [];                              // abolladuras: { c, r, u, d, raya, chip, sem }
    this.roce = [{ x0: 0, x1: 0, k: 0, y: 0 }, { x0: 0, x1: 0, k: 0, y: 0 }];
    this.faros = [false, false]; this.pilotos = [false, false];
    this.vidrio = [0, 1, 2, 3].map(() => ({ c: [0, 0, 0], n: 0 }));
    this.fuera = [0, 0, 0, 0, 0, 0];            // piezas (CarModel.piezas) que ya no están
    this.retro = [0, 0];                        // roce acumulado junto a cada retrovisor
    this.tiro = 0;
    this.ult = { t: -9, e: 0 };
    this.techoD = -1;
    const m = this.m;
    m.danoReset();
    this.subir = true;
  }
  get total() { const z = this.zona; return z.morro + z.trasera + z.izq + z.der + z.techo; }

  // en el sistema del modelo (x delante desde el centro de la batalla, z a la derecha): punto y dirección del mundo
  local(x, z, nx, nz, out) {
    const v = this.e.veh, h = v.heading, c = Math.cos(h), s = Math.sin(h), dx = x - v.pos.x, dz = z - v.pos.z;
    out.lx = dx * c + dz * s + this.sp.cgX; out.lz = -dx * s + dz * c;
    out.ux = nx * c + nz * s; out.uz = -nx * s + nz * c;
    return out;
  }

  // ---- un golpe (en vivo y en la repetición: lo mismo da lo mismo). ev = { lx, lz, ux, uz, e, kind, slide, n, ... }
  golpe(ev, vivo) {
    const sp = this.sp, L = sp.hl, W = sp.hw, H = sp.height || 1.35, m = this.m;
    let e = ev.e;
    if (ev.leve) {
      // un poste o un árbol que se ha roto: una marca en la chapa y nada más (no gasta la zona, no rompe luces ni piezas)
      const l = Math.hypot(ev.ux, ev.uz) || 1, x = clamp(ev.lx, -L, L), z = clamp(ev.lz, -W, W);
      this._abolla(x, 0.42 * H, z, 0.2 + e, ev.ux / l, -0.05, ev.uz / l, 0.012 + 0.1 * e, 0.25, 0.1, azar(this.i, ev.n) * 50, true);
      this.subir = true;
      return;
    }
    const ax = Math.abs(ev.ux), az = Math.abs(ev.uz), frontal = ax > az * 0.9;
    const zona = frontal ? (ev.lx > 0 ? 'morro' : 'trasera') : (ev.lz < 0 ? 'izq' : 'der');
    this.zona[zona] = Math.min(1, this.zona[zona] + e * DANOS.zona);
    // dónde: en la caja del coche, a la altura del paragolpes (de frente) o de media puerta (de lado)
    const j = azar(this.i * 7 + ev.n, 3.3) - 0.5;
    const cx = clamp(ev.lx, -L, L), cz = clamp(ev.lz, -W, W);
    const cy = clamp((frontal ? 0.36 : 0.4) * H, 0.34, 0.58) + j * 0.12;
    const ul = Math.hypot(ev.ux, ev.uz) || 1, ux = ev.ux / ul, uz = ev.uz / ul;
    const r = 0.3 + 0.36 * Math.min(e, 1.3), d = Math.min(0.24, 0.025 + 0.13 * e);
    // rayones sobre todo si el golpe arrastra (de refilón); de lleno, más abolladura y pintura saltada que rayas
    const raya = clamp(0.12 + e * 0.35 + (ev.slide || 0) / 18, 0, 1) * clamp(e * 2.5, 0.3, 1), chip = clamp((e - 0.22) * 1.3, 0, 1);
    this._abolla(cx - ux * r * 0.1, cy, cz - uz * r * 0.1, r, ux, -0.08, uz, d, raya, chip, azar(this.i, ev.n) * 50);
    // las ruedas delanteras, desalineadas (con efecto el coche tira hacia ese lado)
    if (ev.lx > 0.1 * L) this.tiro = clamp(this.tiro + e * 0.7 * (frontal ? clamp(ev.lz / W, -1, 1) : Math.sign(ev.lz)), -1, 1);
    // faros y pilotos: los que caen dentro del golpe se rompen
    const luces = (lista, rotas, fuerte) => {
      lista.forEach((p, k) => {
        const lado = p.z < 0 ? 0 : 1;
        if (rotas[lado] || e < fuerte) return;
        if (Math.hypot(p.x - cx, p.z - cz) < r + 0.12) { rotas[lado] = true; if (vivo !== undefined) this.D.rompe('faro', this, p, ev); }
      });
    };
    if (zona === 'morro' || (ev.lx > L - 0.6)) luces(m.heads.length ? m.heads : [{ x: L - 0.2, z: -W * 0.7 }, { x: L - 0.2, z: W * 0.7 }], this.faros, frontal ? 0.2 : 0.4);
    if (zona === 'trasera' || (ev.lx < -L + 0.6)) luces(m.tails, this.pilotos, frontal ? 0.2 : 0.4);
    // cristales
    const V = this.vid;
    // (de frente, el parabrisas aguanta: se agrieta con un golpe fuerte y se rompe con otro)
    if (zona === 'morro' && e > 0.5) this._grieta(0, (e - 0.4) * 1.3, clamp(cz, -0.4, 0.4), vivo, ev);
    else if (zona === 'trasera' && e > 0.5) this._grieta(1, (e - 0.4) * 1.4, clamp(cz, -0.4, 0.4), vivo, ev);
    else if ((zona === 'izq' || zona === 'der') && e > 0.5) {
      // (las ventanillas son templadas: no se agrietan, revientan)
      const k = zona === 'izq' ? 2 : 3, b = V[k];
      if (b && cx > b.min[0] - 0.3 && cx < b.max[0] + 0.3) this._grieta(k, 2, cx, vivo, ev);
    }
    // piezas que se sueltan
    const P = m.piezas, sem = azar(this.i * 3 + ev.n, 9.1) * 0.12;
    const suelta = (k) => { if (P[k] && !this.fuera[k]) { this.fuera[k] = 1; m.ponPieza(k, 1); if (vivo !== undefined) this.D.vuela(this, k, ev, vivo); } };
    if (zona === 'morro' && this.zona.morro >= 0.5 - sem && e >= 0.36 - sem) suelta(0);
    if (zona === 'trasera' && this.zona.trasera >= 0.5 - sem && e >= 0.36 - sem) suelta(1);
    if (zona === 'morro' && this.fuera[0] && this.zona.morro >= 0.86 - sem && e >= 0.5) suelta(2);
    if (zona === 'trasera' && this.zona.trasera >= 0.72 - sem && e >= 0.48) suelta(3);
    if (zona === 'izq' || zona === 'der') {
      const k = zona === 'izq' ? 4 : 5, pz = P[k];
      if (pz && pz.min && e >= 0.22 && cx > pz.min[0] - 0.55 && cx < pz.max[0] + 0.55) suelta(k);
    }
    this.subir = true;
  }
  // (leve: las marcas de lo que se rompe ocupan como mucho tres sitios, para que quepan los golpes de verdad)
  _abolla(cx, cy, cz, r, ux, uy, uz, d, raya, chip, sem, leve = false) {
    const A = this.abs, lleno = A.length >= DANO.abolladuras || (leve && A.filter((a) => a.leve).length >= 3);
    let best = -1, bd = 1e9;
    for (let k = 0; k < A.length; k++) {
      const a = A[k], dist = Math.hypot(a.c[0] - cx, a.c[1] - cy, a.c[2] - cz);
      if (dist < bd && a.u[0] * ux + a.u[2] * uz > 0.3) { bd = dist; best = k; }
    }
    if (best >= 0 && (bd < 0.55 * Math.max(r, A[best].r) || lleno)) {
      // otra vez en el mismo sitio: la abolladura se hace más honda y algo más grande
      const a = A[best], w = d / (d + a.d);
      for (let k = 0; k < 3; k++) a.c[k] += ((k === 0 ? cx : k === 1 ? cy : cz) - a.c[k]) * w * 0.5;
      a.u[0] += (ux - a.u[0]) * w; a.u[1] += (uy - a.u[1]) * w; a.u[2] += (uz - a.u[2]) * w;
      const l = Math.hypot(a.u[0], a.u[1], a.u[2]) || 1; a.u[0] /= l; a.u[1] /= l; a.u[2] /= l;
      a.d = Math.min(0.27, Math.hypot(a.d, d) + 0.25 * Math.min(a.d, d));
      a.r = Math.min(0.95, Math.max(a.r, r) + 0.04);
      a.raya = Math.min(1, Math.max(a.raya, raya) + 0.1); a.chip = Math.min(1, Math.max(a.chip, chip) + 0.08);
      if (!leve) a.leve = false;
    } else if (!lleno) A.push({ c: [cx, cy, cz], r, u: [ux, uy, uz], d, raya, chip, sem, leve });
    else if (!leve) {
      // sin sitio y sin ninguna en esa cara: ocupa el de la menos honda (el techo tiene el suyo)
      let k = -1;
      for (let i = 0; i < A.length; i++) if (i !== this.techoD && (k < 0 || A[i].d < A[k].d)) k = i;
      if (k >= 0 && A[k].d < d) A[k] = { c: [cx, cy, cz], r, u: [ux, uy, uz], d, raya, chip, sem, leve };
    }
  }
  _grieta(k, sube, pos, vivo, ev) {
    const b = this.vid[k], G = this.vidrio[k];
    if (!b) return;
    const antes = G.n;
    if (!G.n) {
      // de dónde sale la grieta: en el cristal, hacia el lado del golpe
      if (k <= 1) { const t = 0.38 + 0.2 * azar(this.i, ev.n + k); G.c = [k === 0 ? b.max[0] - t * (b.max[0] - b.min[0]) : b.min[0] + t * (b.max[0] - b.min[0]), b.min[1] + t * (b.max[1] - b.min[1]), clamp(pos, b.min[2] * 0.75, b.max[2] * 0.75)]; }
      else {
        // en la ventanilla más cercana al golpe (revienta esa y no las otras del mismo lado)
        const y = b.min[1] + 0.45 * (b.max[1] - b.min[1]), v = enVentanilla(this.sp.id, k - 2, pos, y) || [clamp(pos, b.min[0] + 0.15, b.max[0] - 0.15), y];
        G.c = [v[0], v[1], k === 2 ? b.min[2] : b.max[2]];
      }
    }
    G.n = k >= 2 ? 2 : Math.min(2, G.n + Math.min(1.2, sube));
    if (G.n >= 1.6) G.n = 2;
    if (vivo !== undefined && G.n >= 2 && antes < 2) this.D.rompe('cristal', this, { x: G.c[0], y: G.c[1], z: G.c[2] }, ev);
  }
  // un roce a lo largo de un lado (0 izq, 1 der): rayones donde roza, y el retrovisor que se lleva
  roza(ev, vivo) {
    const R = this.roce[ev.lado], H = this.sp.height || 1.35;
    if (R.k <= 0) { R.x0 = ev.x0; R.x1 = ev.x1; R.y = clamp(0.4 * H, 0.38, 0.6); }
    else { R.x0 = Math.min(R.x0, ev.x0); R.x1 = Math.max(R.x1, ev.x1); }
    R.k = Math.min(1.6, R.k + ev.inc);
    const z = ev.lado ? 'der' : 'izq';
    this.zona[z] = Math.min(1, this.zona[z] + ev.inc * 0.12);
    if (ev.retro > 0) {
      this.retro[ev.lado] += ev.retro;
      const k = 4 + ev.lado;
      if (this.retro[ev.lado] >= 1 && !this.fuera[k] && this.m.piezas[k]) { this.fuera[k] = 1; this.m.ponPieza(k, 1); if (vivo !== undefined) this.D.vuela(this, k, ev, vivo); }
    }
    this.subir = true;
  }
  // el techo contra el suelo (vuelco)
  techo(ev) {
    const H = this.sp.height || 1.35;
    this.zona.techo = Math.min(1, this.zona.techo + ev.inc);
    if (this.techoD < 0) { this.techoD = this.abs.length < DANO.abolladuras ? this.abs.length : 0; this.abs[this.techoD] = { c: [-0.15, H + 0.05, 0], r: 0.75, u: [0, -1, 0], d: 0, raya: 0, chip: 0, sem: 7 }; }
    const a = this.abs[this.techoD];
    a.d = Math.min(0.16, a.d + ev.inc * 0.16); a.raya = Math.min(1, a.raya + ev.inc * 1.5); a.chip = Math.min(1, a.chip + ev.inc * 0.8);
    if (this.zona.techo > 0.35) { this._grieta(0, ev.inc * 3, 0, false, ev); this._grieta(1, ev.inc * 3, 0, false, ev); }
    this.subir = true;
  }

  // ---- de la cuenta a los uniformes del modelo (solo cuando cambia algo)
  sube() {
    if (!this.subir) return;
    this.subir = false;
    const m = this.m, A = this.abs;
    for (let k = 0; k < DANO.abolladuras; k++) {
      const a = A[k];
      if (a) m.ponAbolladura(k, a.c[0], a.c[1], a.c[2], a.r, a.u[0], a.u[1], a.u[2], a.d, a.raya, a.chip, a.sem);
      else m.ponAbolladura(k, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0);
    }
    for (let l = 0; l < 2; l++) { const R = this.roce[l]; m.ponRoce(l, R.x0, R.x1, R.k, R.y); }
    m.ponLuces(this.faros[0], this.faros[1], this.pilotos[0], this.pilotos[1]);
    for (let k = 0; k < 4; k++) { const G = this.vidrio[k]; m.ponCristal(k, G.c[0], G.c[1], G.c[2], G.n); }
    for (let k = 0; k < 6; k++) m.ponPieza(k, this.fuera[k]);
    const d = m.danos; for (const z of ZONAS) d[z] = this.zona[z];
  }
  // con efecto: lo que nota el coche
  efecto(si) {
    const v = this.e.veh, z = this.zona;
    if (!si) { v.danoTiro = 0; v.danoPar = 1; v.danoAire = 1; return; }
    v.danoTiro = this.tiro * clamp(z.morro * 1.4 + (z.izq + z.der) * 0.3, 0, 1) * DANOS.tiro;
    v.danoPar = 1 - DANOS.par * clamp(z.morro * 0.6 + z.trasera * 0.15 + (z.izq + z.der) * 0.1 + z.techo * 0.1, 0, 1);
    v.danoAire = 1 + DANOS.aire * clamp(this.total / 2.2, 0, 1);
  }
}

// ---------------------------------------------------------------------------------------------- la sesión
export class Danos {
  constructor(s) {
    this.s = s; this.g = s.g;
    this.coches = []; this.eventos = []; this.vuelan = []; this._pre = [];
    this.modo = 'visual'; this.rep = false; this.tRep = null;
    this.maxPiezas = DANOS.piezas[Q.tier] ?? 8;
    this.humo = Q.tier !== 'low';
    s.danos = this;
  }
  montar() {
    const s = this.s;
    s.entries.forEach((e, i) => {
      if (!e.model || !e.model.danoU) return;
      const c = new Coche(this, e, i);
      this.coches.push(c);
      e.veh.alGolpe = (dv, x, y, z, nx, nz, kind, slide, otro) => {
        const S = c.sub;
        if (dv > S.dv) { S.dv = dv; S.x = x; S.y = y; S.z = z; S.nx = nx; S.nz = nz; S.kind = kind; S.otro = otro; }
        if (slide > S.slide) { S.slide = slide; S.sx = x; S.sy = y; S.sz = z; S.snx = nx; S.snz = nz; S.skind = kind; S.sotro = otro; }
      };
      c.ch = { k: 0, x: 0, y: 0, z: 0, nx: 0, nz: 0 };
      c.hum = 0; c.rT = 0; c.rAcc = null;
    });
    // el parabrisas por dentro (vista interior): sus grietas también se ven desde el asiento
    if (s.me && s.me.model && s.me.model.cristalPorDentro) s.me.model.cristalPorDentro();
    this._ajuste(true);
    this.listo = this._precompila();
  }
  // las piezas que se pueden soltar, preparadas antes de la carrera: su geometría y sus sombreadores, compilados con el
  // mismo destino que el dibujo de verdad. Si no, el primer golpe fuerte se para a cortar la carrocería y a compilar.
  // La pantalla de carga espera a que acabe (this.listo, en main.js): antes se hacía durante la presentación y crear
  // esos programas, unos 25, paraba su primer fotograma 0,2 s (tools/test/arranque.mjs)
  async _precompila() {
    const g = this.g, r = g.renderer, w = g.world;
    if (!this.maxPiezas || !r || typeof r.compileAsync !== 'function') return;
    const grp = new THREE.Group(), vistos = new Set();
    for (const c of this.coches) {
      if (vistos.has(c.sp.id)) continue;
      vistos.add(c.sp.id);
      for (let k = 0; k < 6; k++) {
        await new Promise((ok) => setTimeout(ok, 0));
        if (this.muerto) return;
        const pz = c.m.soltar(k);
        if (pz) { this._pre.push(pz); grp.add(pz.grupo); }
      }
    }
    if (!grp.children.length || w.ctxLost) return;
    grp.updateMatrixWorld(true);
    const p = w.post && w.post.enabled ? w.post : null, antes = r.getRenderTarget();
    let prom = null;
    try {
      r.setRenderTarget(p ? p.target() : null);
      if (r.extensions.has('KHR_parallel_shader_compile')) prom = r.compileAsync(grp, g.camera, g.scene);
      else r.compile(grp, g.camera, g.scene);
    } catch (e) { /* sin compilar de antemano: se compilará al soltarse */ } finally { r.setRenderTarget(antes); }
    if (prom) await prom.catch(() => {});
  }
  _ajuste(primero) {
    const st = this.g.settings, m = (st && st.get('danos')) || 'visual';
    if (m === this.modo && !primero) return;
    const antes = this.modo;
    this.modo = m;
    for (const c of this.coches) {
      c.m.danoActivo(m !== 'off');
      if (m === 'off' && antes !== 'off') { c.reset(); c.leves = 0; c.efecto(false); }
      c.efecto(m === 'efecto');
    }
    if (m === 'off') this._limpiaVuelan(false);
  }

  // ---- cada paso de la física: los golpes y roces de este paso
  paso(dt) {
    if (this.rep) return;
    if (((this._k = (this._k || 0) + 1) & 15) === 0) this._ajuste();
    if (this.modo === 'off') { for (const c of this.coches) { c.sub.dv = 0; c.sub.slide = 0; } return; }
    const t = this.s.race.t;
    for (const c of this.coches) {
      const S = c.sub, v = c.e.veh;
      if (S.dv > 0) {
        const car = S.kind >= 20;
        let e = ((S.dv * (car ? 1.25 : 1)) - DANOS.umbral) / DANOS.escala * DURO(S.kind);
        // una ráfaga de contactos es un solo golpe: en sus 0,15 s solo cuenta lo que pasa del más fuerte
        if (e > 0 && t - c.ult.t < 0.15) { if (e <= c.ult.e) e = 0; else { const x = e; e -= c.ult.e; c.ult.e = x; c.ult.t = t; } }
        else if (e > 0) { c.ult.e = e; c.ult.t = t; }
        if (e > 0.01) {
          const ev = c.local(S.x, S.z, S.nx, S.nz, { t, i: c.i, k: 'g' });
          ev.e = Math.min(1.6, e); ev.kind = S.kind; ev.slide = S.slide; ev.n = c.n++; ev.dv = S.dv;
          ev.wx = S.x; ev.wy = S.y; ev.wz = S.z; ev.nx = S.nx; ev.nz = S.nz; ev.vx = v.vel.x; ev.vz = v.vel.z;
          ev.chispa = !(car && S.otro && S.otro._danoI < c.i);
          this.eventos.push(ev);
          c.golpe(ev, true);
          if (ev.chispa && c.e !== this.s.me && S.dv > 2.5 && S.kind !== 4 && S.kind !== 5) this._chispaGolpe(c, ev);
        }
      }
      if (S.slide > 3) this._roce(c, S, t, dt);
      S.dv = 0; S.slide = 0;
      // el techo contra el suelo (dado la vuelta)
      if (v.tilt > 1.25 && Math.hypot(v.vel.x, v.vel.z) > 2) {
        const gy = v.ground.height(v.pos.x, v.pos.z);
        if (v.pos.y - gy < (c.sp.height || 1.35) * 0.95) {
          const ev = { t, i: c.i, k: 'v', inc: dt * 0.6 * clamp(Math.hypot(v.vel.x, v.vel.z) / 12, 0.3, 1.5), n: c.n };
          this.eventos.push(ev); c.techo(ev);
          c.ch.k = Math.max(c.ch.k, 0.8); _v.set(0, -1, 0).applyQuaternion(v.quat);
          c.ch.x = v.pos.x - _v.x * 0.6; c.ch.y = gy - 0.1; c.ch.z = v.pos.z - _v.z * 0.6; c.ch.nx = 0; c.ch.nz = 0;
        }
      }
      if (c.subir) { c.sube(); c.efecto(this.modo === 'efecto'); }
    }
  }
  // la marca que deja lo que se rompe al pasar (game/rompibles.js): unas pocas por coche, que no se vaya deshaciendo solo de
  // tirar señales
  leve(veh, x, z, nx, nz, kind, e) {
    const c = this.coches.find((q) => q.e.veh === veh);
    if (!c || this.rep || this.modo === 'off' || c.leves >= 9) return;
    c.leves = (c.leves || 0) + 1;
    const ev = c.local(x, z, nx, nz, { t: this.s.race.t, i: c.i, k: 'g', leve: true, e, kind, n: c.n++ });
    this.eventos.push(ev); c.golpe(ev, true); c.sube();
  }
  _roce(c, S, t, dt) {
    const v = c.e.veh, L = c.sp.hl, W = c.sp.hw;
    const o = c.local(S.sx, S.sz, S.snx, S.snz, {});
    const k = S.slide * dt * 0.02 * DURO(S.skind);
    // chispas (las del coche del jugador contra el mapa ya las pone la sesión a veces; estas son las de seguido)
    const hard = S.skind !== 4 && S.skind !== 5, chispa = hard && !(S.skind >= 20 && S.sotro && S.sotro._danoI < c.i);
    if (chispa) { const q = clamp(S.slide / 22, 0.15, 1); if (q > c.ch.k) { c.ch.k = q; c.ch.x = S.sx; c.ch.y = S.sy; c.ch.z = S.sz; c.ch.nx = S.snx; c.ch.nz = S.snz; } }
    if (c.e === this.s.me && hard) this._roceSon = Math.max(this._roceSon || 0, clamp(S.slide / 25, 0.1, 1));
    if (Math.abs(o.uz) < 0.55 || Math.abs(o.lz) < W * 0.55) return;          // roces de frente: solo chispas
    const lado = o.lz < 0 ? 0 : 1;
    // se junta lo de 1/20 s y se apunta de una vez (la repetición lo vuelve a aplicar)
    let A = c.rAcc;
    if (!A || A.lado !== lado) { if (A) this._flushRoce(c); A = c.rAcc = { t, i: c.i, k: 'r', lado, x0: o.lx - 0.3, x1: o.lx + 0.3, inc: 0, retro: 0, n: c.n }; }
    A.x0 = Math.min(A.x0, clamp(o.lx, -L, L) - 0.3); A.x1 = Math.max(A.x1, clamp(o.lx, -L, L) + 0.3); A.inc += k;
    const pz = c.m.piezas[4 + lado];
    if (pz && pz.min && hard && S.slide > 5 && o.lx > pz.min[0] - 0.35 && o.lx < pz.max[0] + 0.35) A.retro += dt * S.slide / 9;
    A.wx = S.sx; A.wy = S.sy; A.wz = S.sz; A.vx = v.vel.x; A.vz = v.vel.z; A.nx = S.snx; A.nz = S.snz; A.lx = o.lx; A.lz = o.lz; A.ux = o.ux; A.uz = o.uz;
    if (t - A.t >= 0.05) this._flushRoce(c);
  }
  _flushRoce(c) {
    const A = c.rAcc; c.rAcc = null;
    if (!A || A.inc <= 0) return;
    A.e = 0.3; A.n = c.n++;
    this.eventos.push(A);
    c.roza(A, true);
  }

  // ---- cada fotograma: chispas, humo, piezas en el aire, sonido del roce
  frame(dt) {
    if (this.rep) return;
    for (const c of this.coches) if (c.rAcc && this.s.race.t - c.rAcc.t >= 0.05) this._flushRoce(c);
    const fx = this.g.fx, cam = this.g.camera.position;
    for (const c of this.coches) {
      const ch = c.ch, v = c.e.veh;
      if (ch.k > 0 && dt > 0) {
        if ((ch.x - cam.x) ** 2 + (ch.z - cam.z) ** 2 < 90 * 90) fx.scrape(ch.x, ch.y, ch.z, v.vel.x, v.vel.z, ch.k, ch.nx, ch.nz);
        ch.k = 0;
      }
      if (dt > 0 && this.humo && this.modo !== 'off') this._humoMotor(c, dt, v.vel.x, v.vel.z);
    }
    if (this._roceSon) { if (this.g.audio) this.g.audio.roce(this._roceSon); this._roceSon = 0; }
    this._mueve(dt);
  }
  hud(h) {
    const me = this.s.me && this.coches.find((c) => c.e === this.s.me);
    if (!me) return;
    const d = h.danos || (h.danos = {});
    for (const z of ZONAS) d[z] = me.zona[z];
    d.modo = this.modo;
  }
  resultados(r) {
    const me = this.s.me && this.coches.find((c) => c.e === this.s.me);
    if (me) r.danos = { ...me.zona, golpes: this.eventos.filter((e) => e.i === me.i && e.k === 'g' && !e.leve).length };
  }
  dispose() {
    for (const c of this.coches) { if (c.e.veh.alGolpe) c.e.veh.alGolpe = null; c.efecto(false); }
    this._limpiaVuelan(true);
    this.muerto = true;
    for (const pz of this._pre) pz.dispose();
    this._pre.length = 0;
    if (this.s.danos === this) this.s.danos = null;
  }

  _humoMotor(c, dt, vx, vz) {
    const z = c.zona.morro;
    if (z < 0.55 || !c.m.group.visible) return;
    const g = c.m.group, cam = this.g.camera.position;
    if (g.position.distanceToSquared(cam) > 70 * 70) return;
    c.hum += dt * (z - 0.5) * 18;
    if (c.hum < 1) return;
    const H = c.sp.height || 1.35, L = c.sp.hl;
    while (c.hum >= 1) {
      c.hum -= 1;
      _v.set(L * 0.55 + (Math.random() - 0.5) * 0.5, H * 0.56, (Math.random() - 0.5) * 0.6).applyQuaternion(g.quaternion).add(g.position);
      this.g.fx.motor(_v.x, _v.y, _v.z, vx, vz, clamp((z - 0.55) * 2.2, 0, 1), clamp((z - 0.82) * 5, 0, 1));
    }
  }
  _chispaGolpe(c, ev) {
    const cam = this.g.camera.position;
    if ((ev.wx - cam.x) ** 2 + (ev.wz - cam.z) ** 2 > 90 * 90) return;
    this.g.fx.chispas(ev.wx, ev.wy + 0.1, ev.wz, ev.vx, ev.vz, ev.nx, ev.nz, Math.min(30, 6 + Math.round(ev.dv * 1.6)), 1.4 + ev.dv * 0.25);
  }

  // un faro o un cristal que revienta: trozos de cristal y su ruido (p en el sistema del coche)
  rompe(tipo, c, p, ev) {
    const g = c.m.group;
    _v.set(p.x, p.y ?? 0.6, p.z).applyQuaternion(g.quaternion).add(g.position);
    const cam = this.g.camera.position;
    if (_v.distanceToSquared(cam) < 90 * 90) this.g.fx.cristales(_v.x, _v.y, _v.z, ev.vx || 0, ev.vz || 0, tipo === 'cristal' ? 26 : 12);
    const a = this.g.audio;
    if (a && a.rompe && _v.distanceToSquared(cam) < 60 * 60) a.rompe(tipo, tipo === 'cristal' ? 1 : 0.6, _v.x, _v.y, _v.z);
  }

  // ---- piezas sueltas: una copia de la pieza (CarModel.soltar) con una física sencilla hasta que se posa
  vuela(c, k, ev, vivo) {
    if (!this.maxPiezas || this.modo === 'off') return;
    const g = c.m.group, cam = this.g.camera.position;
    if (g.position.distanceToSquared(cam) > 160 * 160) return;
    const pz = c.m.soltar(k);
    if (!pz) return;
    while (this.vuelan.length >= this.maxPiezas) this._quita(0);
    g.updateMatrixWorld();
    const pos = pz.centro.clone().applyMatrix4(g.matrixWorld);
    pz.grupo.position.copy(pos); pz.grupo.quaternion.copy(g.quaternion);
    this.g.scene.add(pz.grupo);
    // sale con el coche, despedida hacia fuera de donde estaba y hacia arriba, dando vueltas
    const h = (q) => azar(c.i * 13 + (ev.n || 0) + k, q) - 0.5;
    const out = _c.set(pz.centro.x, 0, pz.centro.z).normalize().applyQuaternion(g.quaternion);
    const e = clamp(ev.e || 0.3, 0.2, 1.4), retro = k >= 4;
    const vel = new THREE.Vector3((ev.vx || 0) * (retro ? 0.65 : 0.8), 0, (ev.vz || 0) * (retro ? 0.65 : 0.8))
      .addScaledVector(out, (retro ? 1.5 : 2) + e * 3 + h(1) * 2).add(_v.set(h(2) * 2.5, (retro ? 1.2 : 2) + e * 3 + h(3), h(4) * 2.5));
    const w = new THREE.Vector3(h(5), h(6), h(7)).multiplyScalar((retro ? 22 : 10) + e * 8);
    const ext = [pz.min[0] - pz.centro.x, pz.max[0] - pz.centro.x, pz.min[1] - pz.centro.y, pz.max[1] - pz.centro.y, pz.min[2] - pz.centro.z, pz.max[2] - pz.centro.z];
    this.vuelan.push({ pz, pos, vel, w, ext, pts: pz.pts, t: 0, quieto: 0, rep: !vivo, botes: 0, qFin: null });
  }
  // lo más bajo de la pieza, desde su centro, con el giro q (con sus puntos; si no, las esquinas de su caja)
  _bajo(o, q) {
    let lo = 1e9;
    const P = o.pts;
    if (P && P.length) {
      // solo la altura: la fila de en medio de la matriz de giro
      const x = q.x, y = q.y, z = q.z, w = q.w;
      const m0 = 2 * (x * y + w * z), m1 = 1 - 2 * (x * x + z * z), m2 = 2 * (y * z - w * x);
      for (let i = 0; i < P.length; i += 3) { const h = m0 * P[i] + m1 * P[i + 1] + m2 * P[i + 2]; if (h < lo) lo = h; }
      return lo;
    }
    for (let a = 0; a < 2; a++) for (let b = 2; b < 4; b++) for (let d = 4; d < 6; d++) {
      _c.set(o.ext[a], o.ext[b], o.ext[d]).applyQuaternion(q);
      if (_c.y < lo) lo = _c.y;
    }
    return lo;
  }
  _mueve(dt) {
    if (!this.vuelan.length || dt <= 0) return;
    const ground = this.g.ground, st = this.g.world.statics, pt = { x: 0, z: 0 };
    for (let i = this.vuelan.length - 1; i >= 0; i--) {
      const o = this.vuelan[i], G = o.pz.grupo, q = G.quaternion;
      o.t += dt;
      if (o.quieto > DANOS.vida) {
        // al rato se hunde en el suelo y desaparece
        o.pos.y -= dt * 0.25; G.position.copy(o.pos);
        if (o.quieto > DANOS.vida + 1.6) { this._quita(i); continue; }
        o.quieto += dt; continue;
      }
      if (o.quieto > 0) {
        o.quieto += dt;
        // se asienta tumbada sobre su cara más ancha (el lado más corto de su caja, en vertical)
        if (!o.qFin) {
          const e = o.ext, dx = e[1] - e[0], dy = e[3] - e[2], dz = e[5] - e[4];
          const eje = dx <= dy && dx <= dz ? _c.set(1, 0, 0) : dy <= dz ? _c.set(0, 1, 0) : _c.set(0, 0, 1);
          eje.applyQuaternion(q); if (eje.y < 0) eje.negate();
          o.qFin = new THREE.Quaternion().setFromUnitVectors(eje, ARRIBA).multiply(q);
        }
        q.slerp(o.qFin, Math.min(1, dt * 5));
        const gy = ground.height(o.pos.x, o.pos.z);
        o.pos.y += (gy - this._bajo(o, q) + 0.005 - o.pos.y) * Math.min(1, dt * 10);
        G.position.copy(o.pos);
        continue;
      }
      o.vel.y -= 9.81 * dt;
      o.vel.multiplyScalar(Math.exp(-0.25 * dt));
      o.pos.addScaledVector(o.vel, dt);
      // contra las paredes: rebota
      pt.x = o.pos.x; pt.z = o.pos.z;
      if (st && st.pushOut && st.pushOut(pt, 0.25, o.pos.y - 0.2, o.pos.y + 0.2, false)) { o.pos.x = pt.x; o.pos.z = pt.z; o.vel.x *= -0.3; o.vel.z *= -0.3; }
      const wl = o.w.length();
      if (wl > 1e-3) { _q2.setFromAxisAngle(_v.copy(o.w).divideScalar(wl), wl * dt); q.premultiply(_q2); }
      const gy = ground.height(o.pos.x, o.pos.z), lo = this._bajo(o, q);
      if (o.pos.y + lo < gy) {
        o.pos.y = gy - lo;
        if (o.vel.y < 0) {
          const fuerte = -o.vel.y;
          o.vel.y = fuerte > 1.2 ? fuerte * 0.32 : 0; o.vel.x *= 0.6; o.vel.z *= 0.6; o.w.multiplyScalar(0.55);
          o.botes++;
          if (fuerte > 2.5 && o.botes < 4) this._golpePieza(o, fuerte);
          if (Math.hypot(o.vel.x, o.vel.z) < 0.6 && o.vel.y < 0.5) o.quieto = 1e-3;
        }
        // por el suelo se va frenando
        o.vel.x *= Math.exp(-3 * dt); o.vel.z *= Math.exp(-3 * dt); o.w.multiplyScalar(Math.exp(-2.5 * dt));
        if (Math.hypot(o.vel.x, o.vel.z) < 0.4) o.quieto = 1e-3;
      }
      G.position.copy(o.pos);
      if (o.t > 8 && !o.quieto) o.quieto = 1e-3;
    }
  }
  _golpePieza(o, v) {
    const a = this.g.audio, cam = this.g.camera.position;
    if (a && a.rompe && o.pos.distanceToSquared(cam) < 50 * 50) a.rompe('pieza', clamp(v / 8, 0.15, 1), o.pos.x, o.pos.y, o.pos.z);
    if (v > 4) this.g.fx.chispas(o.pos.x, o.pos.y, o.pos.z, o.vel.x, o.vel.z, 0, 0, 4, 1);
  }
  _quita(i) { const o = this.vuelan[i]; o.pz.dispose(); this.vuelan.splice(i, 1); }
  _limpiaVuelan(todas) {
    for (let i = this.vuelan.length - 1; i >= 0; i--) if (todas || this.vuelan[i].rep || this.modo === 'off') this._quita(i);
  }

  // ---------------------------------------------------------------------------------------------- repetición
  // al abrirla: las piezas de la carrera se esconden (la repetición suelta las suyas cuando pasa el golpe)
  empiezaRepeticion() {
    this.rep = true; this.tRep = null;
    for (const o of this.vuelan) o.pz.grupo.visible = false;
  }
  // cada fotograma de la repetición: el daño de cada coche en el instante t (dt = lo que ha avanzado)
  repite(t, dt, poses) {
    if (this.modo === 'off') return;
    const E = this.eventos;
    const salto = this.tRep === null || t < this.tRep - 1e-6 || t - this.tRep > 0.6;
    if (salto) {
      // desde el principio, sin efectos, hasta t
      for (let i = this.vuelan.length - 1; i >= 0; i--) if (this.vuelan[i].rep) this._quita(i);
      for (const c of this.coches) c.reset();
      for (const ev of E) { if (ev.t > t) break; this._aplica(ev, undefined); }
    } else {
      for (const ev of E) {
        if (ev.t <= this.tRep) continue;
        if (ev.t > t) break;
        this._aplica(ev, false);
        this._efectoRep(ev);
      }
    }
    this.tRep = t;
    for (const c of this.coches) if (c.subir) c.sube();
    if (dt > 0) {
      if (this.humo) for (const c of this.coches) {
        const p = poses && poses[c.i];
        if (p && p.vis) this._humoMotor(c, dt, p.vx || 0, p.vz || 0);
      }
      this._mueve(dt);
    }
  }
  _aplica(ev, vivo) {
    const c = this.coches.find((x) => x.i === ev.i);
    if (!c) return;
    if (ev.k === 'g') c.golpe(ev, vivo); else if (ev.k === 'r') c.roza(ev, vivo); else if (ev.k === 'v') c.techo(ev);
  }
  _efectoRep(ev) {
    const fx = this.g.fx, cam = this.g.camera.position;
    if ((ev.wx - cam.x) ** 2 + (ev.wz - cam.z) ** 2 > 120 * 120) return;
    if (ev.k === 'g' && ev.chispa && ev.dv > 2 && ev.kind !== 4 && ev.kind !== 5) {
      this._chispaGolpe(this.coches.find((x) => x.i === ev.i), ev);
      if (this.g.audio && ev.dv > 2.5) this.g.audio.golpe(ev.dv, ev.kind, ev.wx, ev.wy, ev.wz);
    } else if (ev.k === 'r' && ev.wx !== undefined) fx.scrape(ev.wx, ev.wy, ev.wz, ev.vx, ev.vz, 1, ev.nx, ev.nz);
  }
  // al salir: los daños de la carrera, como estaban
  acabaRepeticion() {
    this.rep = false; this.tRep = null;
    for (let i = this.vuelan.length - 1; i >= 0; i--) { const o = this.vuelan[i]; if (o.rep) this._quita(i); else o.pz.grupo.visible = true; }
    for (const c of this.coches) { c.reset(); }
    for (const ev of this.eventos) this._aplica(ev, undefined);
    for (const c of this.coches) { c.sube(); c.efecto(this.modo === 'efecto'); }
  }
}

registrar((s) => {
  const d = new Danos(s);
  // (para no repartir chispas dos veces entre dos coches que se rozan: cada coche sabe su número)
  s.entries.forEach((e, i) => { e.veh._danoI = i; });
  return d;
});
