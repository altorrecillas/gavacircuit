// Cámaras: persecución (cerca y lejos), capó, parachoques e interior (desde los ojos del piloto, con la cabina de
// game/cabina.js), la órbita del menú y la de la parrilla de salida.
// La de persecución va detrás de hacia donde se MUEVE el coche (así un derrape se ve de lado), se abre con la
// velocidad, tiembla con los golpes y no atraviesa edificios.
import * as THREE from 'three';
import { SIN_POSTES } from './vehicle.js';

const _f = new THREE.Vector3(), _u = new THREE.Vector3(), _t = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Quaternion();
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const CAM_MODES = [
  // sobre: la persecución va al menos tanto por encima del techo de cada coche (así se ve la calle por encima de él, y no
  // solo el coche); ahead: a qué punto por delante del coche mira
  { id: 'cerca', nombre: 'Persecución', dist: 5.0, h: 1.48, sobre: 0.6, ahead: 2.6, look: 0.9, fov: 66 },
  { id: 'lejos', nombre: 'Persecución lejana', dist: 7.8, h: 2.5, look: 1.0, fov: 60 },
  { id: 'capo', nombre: 'Capó', hood: [0.35, 1.02], fov: 68 },
  { id: 'morro', nombre: 'Parachoques', hood: [1.75, 0.5], fov: 74 },
  // desde dentro: el punto lo da la cabina de cada coche (v.ojo = [delante, alto, derecha]); sin cabina, como la del capó
  { id: 'interior', nombre: 'Interior', cabina: true, hood: [0.35, 1.02], fov: 62 },
];
const NEAR = 0.25, NEAR_DENTRO = 0.07;                 // dentro, el volante queda a dos palmos
const FASES = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];   // comienzos que prueba faseLibre, del preferido al último

export class CameraRig {
  constructor(camera, world, settings) {
    this.cam = camera; this.world = world; this.settings = settings;
    this.mode = 0; this.yaw = 0; this.dist = 6; this.shake = 0; this.fov = 60; this.h = 2;
    this.pos = new THREE.Vector3(); this.look = new THREE.Vector3();
    this.t = 0; this.snap = true; this.back = 0;
    this.head = new THREE.Vector3(); this.headYaw = 0; this.dentro = false;
    this.mira = { yaw: 0, pitch: 0 };              // dentro: hacia dónde se gira la cabeza (rad; + = a la izquierda, arriba)
  }
  _near(n) { if (this.cam.near !== n) { this.cam.near = n; this.cam.updateProjectionMatrix(); } }
  setMode(i) { this.mode = ((i % CAM_MODES.length) + CAM_MODES.length) % CAM_MODES.length; this.snap = true; return CAM_MODES[this.mode]; }
  next() { return this.setMode(this.mode + 1); }
  kick(v) { this.shake = Math.min(1, this.shake + v); }

  // detrás del coche v (game/vehicle.js)
  follow(v, dt, lookBack = false) {
    const m = CAM_MODES[this.mode], cam = this.cam, s = v.spec;
    this.t += dt;
    _f.set(1, 0, 0).applyQuaternion(v.quat); _u.set(0, 1, 0).applyQuaternion(v.quat);
    const heading = Math.atan2(_f.z, _f.x);
    const sp = Math.hypot(v.vel.x, v.vel.z);
    const fovK = clamp(sp / 75, 0, 1);
    const fovUser = this.settings ? this.settings.get('fov') : 0;
    this.shake = Math.max(0, this.shake - dt * 2.2);
    const rough = v.onGround ? clamp(sp / 80, 0, 1) * 0.012 + (v.wheels[0].surf === 2 || v.wheels[2].surf === 2 ? clamp(sp / 25, 0, 1) * 0.03 : 0) : 0;
    const sh = this.shake * 0.22 + rough;
    const jx = Math.sin(this.t * 47.1) * sh, jy = Math.sin(this.t * 61.7 + 1.3) * sh * 0.8;
    this.dentro = !!(m.cabina && v.ojo);
    const capo = !this.dentro && m.hood && m.id !== 'morro' && !lookBack ? v.spec.hoodCam : null;
    this._near(this.dentro || capo ? NEAR_DENTRO : NEAR);       // (a un palmo del capó: con el de siempre se veía el motor a través de la chapa)
    if (this.dentro) {
      // los ojos del piloto. La cabeza se va con las fuerzas (hacia delante al frenar, hacia fuera en las curvas), mira un
      // poco hacia donde gira el coche y amortigua el traqueteo; al mirar atrás se asoma entre los asientos
      const o = v.ojo, k = this.snap ? 1 : 1 - Math.exp(-7 * dt);
      // v.ojoAtras = [delante, alto]: los coches que no dejan ver nada por dentro (un asiento central con su reposacabezas
      // detrás) miran atrás por la cámara de la cola, de golpe
      const cola = v.ojoAtras;
      this.back = this.snap || cola ? (lookBack ? 1 : 0) : damp(this.back, lookBack ? 1 : 0, 10, dt);
      const b = this.back, e = b * b * (3 - 2 * b);
      this.head.x += (clamp(-v.gLong, -1.4, 1.4) * 0.024 - this.head.x) * k;
      this.head.z += (clamp(v.gLat, -1.6, 1.6) * 0.016 - this.head.z) * k;
      this.head.y += (clamp(v.onGround ? 0 : -0.02, -0.03, 0.03) - this.head.y) * k;
      const giro = clamp(-v.steerAngle * 0.22 * clamp(sp / 12, 0, 1), -0.16, 0.16);
      this.headYaw += (giro - this.headYaw) * (this.snap ? 1 : 1 - Math.exp(-4 * dt));
      if (cola && e > 0.5) _p.set(cola[0] - s.cgX, cola[1] - s.cgH + jy * 0.25, 0).applyQuaternion(v.quat).add(v.pos);
      else _p.set(o[0] + this.head.x - 0.10 * e - s.cgX, o[1] + this.head.y + 0.015 * e - s.cgH + jy * 0.25, o[2] * (1 - 0.8 * e) + this.head.z).applyQuaternion(v.quat).add(v.pos);
      cam.position.copy(_p);
      cam.quaternion.copy(v.quat).multiply(_q.setFromAxisAngle(_t.set(0, 1, 0), -Math.PI / 2 + (this.headYaw + this.mira.yaw) * (1 - e) - Math.PI * e));
      if (this.mira.pitch) cam.rotateX(this.mira.pitch * (1 - e));
      cam.rotateZ(clamp(v.gLat, -1.5, 1.5) * 0.006 * (1 - e));
      this.fov = damp(this.fov, m.fov + fovUser + fovK * 6 + (v.nitroK || 0) * 6, 5, dt);
      this.snap = false;
    } else if (m.hood) {
      // sobre el capó: el punto de cada coche, delante del parabrisas (hoodCam en cars.js o hood_cam en los extras del
      // modelo); mirando atrás, el de siempre, que desde encima del capó solo se vería el parabrisas propio
      const hood = capo || m.hood;
      _p.set(hood[0] - s.cgX, hood[1] - s.cgH, 0).applyQuaternion(v.quat).add(v.pos);
      cam.position.copy(_p); cam.position.y += jy * 0.4;
      cam.quaternion.copy(v.quat).multiply(_q.setFromAxisAngle(_t.set(0, 1, 0), lookBack ? Math.PI / 2 : -Math.PI / 2));
      this.fov = damp(this.fov, m.fov + fovUser + fovK * 10 + (v.nitroK || 0) * 8, 5, dt);
      this.snap = false;
    } else {
      // rumbo de la cámara: entre el del coche y el de su movimiento
      let aim = heading;
      if (sp > 4 && v.speed > 0) aim = heading + clamp(wrap(Math.atan2(v.vel.z, v.vel.x) - heading), -0.9, 0.9) * 0.62;
      if (v.speed < -2) aim = heading;                       // marcha atrás: la cámara no gira
      if (this.snap) { this.yaw = aim; this.dist = m.dist; this.h = m.h; }
      this.yaw += wrap(aim - this.yaw) * (1 - Math.exp(-(3.2 + sp * 0.07) * dt));
      this.back = damp(this.back, lookBack ? 1 : 0, 14, dt);
      const yaw = this.yaw + this.back * Math.PI;
      const nk = v.nitroK || 0;                              // con nitro la cámara se queda atrás y abre el ángulo
      const wantD = m.dist * (1 + fovK * 0.16 + nk * 0.14) - clamp(v.gLong, -1, 1) * 0.35;
      this.dist = damp(this.dist, wantD, 4, dt);
      const cx = v.pos.x, cz = v.pos.z, cy = v.pos.y - s.cgH;
      let d = this.dist;
      // que no se meta en un edificio: se acorta hasta ver el coche
      const st = this.world.statics;
      const dx = -Math.cos(yaw), dz = -Math.sin(yaw);
      const yLo = cy + 0.9, yHi = cy + 3;                        // lo que tapa la vista entre el coche y la cámara
      const omite = SIN_POSTES;                                  // (lo que el coche se lleva por delante tampoco acerca la cámara)
      if (st.blocked(cx, cz, cx + dx * (d + 0.5), cz + dz * (d + 0.5), yLo, yHi, omite)) {
        let lo = 1.2, hi = d;
        for (let i = 0; i < 5; i++) { const mid = (lo + hi) / 2; if (st.blocked(cx, cz, cx + dx * (mid + 0.5), cz + dz * (mid + 0.5), yLo, yHi, omite)) hi = mid; else lo = mid; }
        d = lo;
      }
      this._d = this.snap ? d : d < (this._d || d) ? d : damp(this._d, d, 3, dt);
      d = this._d;
      // alto: el de la cámara o, si es más, el del techo de este coche y un margen, para ver la calle por encima de él
      const hBase = m.sobre ? Math.max(m.h, (s.height || 1.3) + m.sobre) : m.h;
      const hh = hBase * (0.75 + 0.25 * d / m.dist);
      _p.set(cx + dx * d, 0, cz + dz * d);
      const ground = this.world.heightAt(_p.x, _p.z);
      const wantY = Math.max(cy + hh, ground + 0.7);
      this.h = this.snap ? wantY : damp(this.h, wantY, 9, dt);
      _p.y = Math.max(this.h, ground + 0.6);
      cam.position.set(_p.x + jx * -dz, _p.y + jy, _p.z + jx * dx);
      const ahead = m.ahead ?? 2.2;
      this.look.set(cx + Math.cos(yaw) * ahead * (1 - 2 * this.back), cy + m.look + 0.25, cz + Math.sin(yaw) * ahead * (1 - 2 * this.back));
      cam.up.set(0, 1, 0);
      cam.lookAt(this.look);
      // algo de balanceo con la fuerza lateral
      cam.rotateZ(clamp(-v.gLat, -1.5, 1.5) * 0.012);
      this.fov = damp(this.fov, m.fov + fovUser + fovK * 13 + this.shake * 2 + nk * 9, nk > 0.5 ? 7 : 4, dt);
      this.snap = false;
    }
    if (Math.abs(cam.fov - this.fov) > 0.02) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }

  // órbita lenta alrededor de un punto (menú, garaje, podio, presentación y llegada de la carrera). choca: que no se
  // meta en un edificio ni se quede detrás de un muro; se acerca hasta ver el punto, como la de persecución
  orbit(center, t, { dist = 6.2, h = 1.5, speed = 0.12, phase = 0, fov = 40, lookH = 0.62, choca = false } = {}, dt = 0.016) {
    const cam = this.cam, a = phase + t * speed;
    this.dentro = false; this._near(NEAR);
    let d = dist;
    if (choca && this.world.statics) {
      const st = this.world.statics, dx = Math.cos(a), dz = Math.sin(a), yLo = center.y + 0.9, yHi = center.y + 3;
      if (st.blocked(center.x, center.z, center.x + dx * (d + 0.5), center.z + dz * (d + 0.5), yLo, yHi)) {
        let lo = 1.6, hi = d;
        for (let i = 0; i < 5; i++) { const mid = (lo + hi) / 2; if (st.blocked(center.x, center.z, center.x + dx * (mid + 0.5), center.z + dz * (mid + 0.5), yLo, yHi)) hi = mid; else lo = mid; }
        d = lo;
      }
      // se acerca en el acto y se aleja despacio (sin saltos al dejar atrás la esquina)
      this._od = this.snap || this._od === undefined || d < this._od ? d : damp(this._od, d, 2.5, dt);
      d = this._od;
    }
    _p.set(center.x + Math.cos(a) * d, 0, center.z + Math.sin(a) * d);
    const ground = this.world.heightAt(_p.x, _p.z);
    _p.y = Math.max(center.y + h, ground + 0.5);
    // (al acercarse por algo que tapa, va directa: deslizándose hacia el punto nuevo cruzaría la fachada o el muro)
    if (this.snap || (choca && d < this._odPrev - 0.05)) cam.position.copy(_p); else cam.position.lerp(_p, 1 - Math.exp(-5 * dt));
    this._odPrev = d;
    this.look.set(center.x, center.y + lookH, center.z);
    cam.up.set(0, 1, 0); cam.lookAt(this.look);
    this.fov = this.snap ? fov : damp(this.fov, fov, 4, dt);
    if (Math.abs(cam.fov - this.fov) > 0.02) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
    this.snap = false;
  }

  // dónde empezar una vuelta de cámara alrededor de center que barre `barrido` radianes a `dist` metros: de unos
  // cuantos comienzos, el más cercano al pedido (phase) desde el que nada tapa el punto en todo el barrido (los
  // edificios y muros de world.statics); si no hay ninguno limpio, el menos tapado. En una calle estrecha, la vuelta
  // de la presentación se metía en las fachadas: tools/test/vista.mjs
  faseLibre(center, phase, barrido, dist) {
    const st = this.world.statics;
    if (!st) return phase;
    const yLo = center.y + 0.9, yHi = center.y + 3;
    let mejor = phase, menos = Infinity;
    for (const off of FASES) {
      let n = 0;
      for (let i = 0; i <= 10; i++) {
        const a = phase + off + barrido * i / 10;
        if (st.blocked(center.x, center.z, center.x + Math.cos(a) * (dist + 0.5), center.z + Math.sin(a) * (dist + 0.5), yLo, yHi)) n++;
      }
      if (n === 0) return phase + off;
      if (n < menos) { menos = n; mejor = phase + off; }
    }
    return mejor;
  }

  // de un plano a otro con suavidad (presentación del circuito): pose = { pos:[x,y,z], look:[x,y,z], fov }
  pose(a, b, k) {
    const cam = this.cam, e = k * k * (3 - 2 * k);
    this.dentro = false; this._near(NEAR);
    cam.position.set(a.pos[0] + (b.pos[0] - a.pos[0]) * e, a.pos[1] + (b.pos[1] - a.pos[1]) * e, a.pos[2] + (b.pos[2] - a.pos[2]) * e);
    this.look.set(a.look[0] + (b.look[0] - a.look[0]) * e, a.look[1] + (b.look[1] - a.look[1]) * e, a.look[2] + (b.look[2] - a.look[2]) * e);
    const g = this.world.heightAt(cam.position.x, cam.position.z);
    if (cam.position.y < g + 0.6) cam.position.y = g + 0.6;
    cam.up.set(0, 1, 0); cam.lookAt(this.look);
    this.fov = a.fov + (b.fov - a.fov) * e;
    cam.fov = this.fov; cam.updateProjectionMatrix();
    this.snap = true;
  }
}
