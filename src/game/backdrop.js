// El fondo de los menús es el propio juego: un dron que recorre el circuito elegido desde el aire, o el coche
// elegido, parado en la parrilla, con la cámara girando despacio a su alrededor.
import * as THREE from 'three';
import { CarModel } from './carModel.js';
import { carById } from './cars.js';

const damp = (a, b, k, dt) => a + (b - a) * (1 - Math.exp(-k * dt));
const _p = new THREE.Vector3(), _l = new THREE.Vector3();

export class Backdrop {
  constructor(g, trackOf) {
    this.g = g; this.trackOf = trackOf;       // trackOf(id) → Track
    this.kind = 'dron'; this.track = null; this.s = 0; this.snap = true;
    this.model = null; this.car = ''; this.color = 0; this.t = 0; this.wide = true;
    this.look = new THREE.Vector3(); this.fov = 50;
    this.center = new THREE.Vector3();
    this.active = true;
  }

  // v = { tipo: 'portada'|'menu'|'coche'|'circuito'|'ninguna', coche, color, circuito }
  set(v) {
    const g = this.g, st = g.settings;
    if (v.tipo === 'ninguna') return;
    this.active = true;
    const id = v.circuito || this.circuit || st.get('circuito') || this.def;
    const tr = this.trackOf(id) || this.trackOf(this.def);
    const changed = tr !== this.track;
    if (v.tipo === 'portada' || v.tipo === 'circuito') {
      const kind = v.tipo === 'portada' ? 'portada' : 'dron';
      if (changed || this.kind !== kind) { this.track = tr; this.s = tr.gates[0].s + 20; this.snap = true; g.world.request(tr.x[0], tr.z[0]); }
      this.kind = kind; this.circuit = tr.id;
      this._car(null);
    } else {
      if (changed || this.kind !== 'coche') { this.track = tr; this.snap = true; g.world.request(tr.grid[0].x, tr.grid[0].z); }
      this.kind = 'coche'; this.wide = v.tipo === 'menu'; this.circuit = tr.id;
      const coche = v.coche || st.get('coche') || 'urbano', spec = carById(coche) || carById('urbano');
      const cols = st.get('color') || {}, color = v.color ?? cols[spec.id] ?? spec.colores[0];
      this._car(spec, color);
    }
  }

  // spec null: sin coche (en la portada y con el dron se oculta y se guarda para volver al menú; quita: se libera)
  _car(spec, color, quita = false) {
    const g = this.g;
    if (!spec) {
      if (this.model && quita) { this._templa(); this.model.dispose(); this.model = null; this.car = ''; }
      else if (this.model && !this.warm) this.model.group.visible = false;
      return;
    }
    if (this.car !== spec.id) {
      if (this.model) { this._templa(); this.model.dispose(); }
      this.model = new CarModel(spec, color, { world: g.world }); g.scene.add(this.model.group);
      this.car = spec.id; this.color = color;
    } else if (this.color !== color) { this.model.setColor(color); this.color = color; }
    this.model.group.visible = true;
    // sobre la calle tal como es: altura e inclinación según el suelo bajo los dos ejes y los dos lados
    const s = this.track.grid[0], G = g.ground, c = Math.cos(s.h), n = Math.sin(s.h), a = spec.wb / 2, b = spec.trackF / 2;
    const hF = G.height(s.x + c * a, s.z + n * a), hR = G.height(s.x - c * a, s.z - n * a);
    const hL = G.height(s.x + n * b, s.z - c * b), hD = G.height(s.x - n * b, s.z + c * b);
    const y = (hF + hR) / 2;
    this.model.syncSample({ x: s.x, y, z: s.z, yaw: s.h, steer: 0.35, pitch: Math.atan2(hF - hR, spec.wb), roll: Math.atan2(hL - hD, spec.trackF) }, 0);
    this.center.set(s.x, y, s.z);
  }

  hide() { this.active = false; this._car(null, 0, true); this.kind = 'dron'; this.snap = true; }

  // Con la pantalla de carga aún delante: el coche del menú se hace ya y se dibuja tres fotogramas detrás de ella
  // (sin recortarlo por la vista), así la gráfica compila sus materiales y sube su geometría y sus texturas, y el
  // toque que lleva de la portada al menú no tiene que hacerlo (unos 200 ms con el procesador de un móvil:
  // tools/test/fluidez.mjs). Luego se oculta hasta que lo pida el menú.
  prepara() {
    const st = this.g.settings;
    const spec = carById(st.get('coche') || 'urbano') || carById('urbano'), cols = st.get('color') || {}, color = cols[spec.id] ?? spec.colores[0];
    const tr = this.trackOf(st.get('circuito') || this.def) || this.trackOf(this.def), antes = this.track;
    this.track = tr; this._car(spec, color); this.track = antes;
    const fc = [];
    this.model.group.traverse((o) => { if (o.isMesh) { fc.push([o, o.frustumCulled]); o.frustumCulled = false; } });
    this.warm = { frames: 3, fc };
  }
  _templa() {
    const w = this.warm; if (!w) return;
    for (const [o, f] of w.fc) o.frustumCulled = f;
    this.warm = null;
    if (this.model && this.kind !== 'coche') this.model.group.visible = false;
  }

  // el punto que debe alumbrar el mapa de sombras
  get focus() { return this.kind === 'coche' ? this.center : this.look; }

  update(dt, cam) {
    if (this.warm && --this.warm.frames < 0) this._templa();
    if (!this.active || !this.track) return;
    if (cam.near !== 0.25) { cam.near = 0.25; cam.updateProjectionMatrix(); }      // (al salir desde la cabina o el capó se quedaba en 7 cm)
    const g = this.g, T = this.track;
    this.t += dt;
    if (this.kind === 'coche') {
      // órbita lenta; si una fachada tapa, la cámara se acerca
      const wide = this.wide, a = this.t * (wide ? 0.07 : 0.11) + 0.6, dist = wide ? 8.2 : 6.3, c = this.center;
      const dx = Math.cos(a), dz = Math.sin(a);
      const f = g.world.statics.sweep(c.x, c.z, c.x + dx * (dist + 0.6), c.z + dz * (dist + 0.6), c.y + 1.0, c.y + 3, false);
      const want = Math.max(3.4, Math.min(dist, f * (dist + 0.6) - 0.5));
      this.dist = this.snap ? want : damp(this.dist ?? want, want, want < this.dist ? 6 : 1.5, dt);
      const h = (wide ? 2.0 : 1.35) * (0.7 + 0.3 * this.dist / dist);
      _p.set(c.x + dx * this.dist, 0, c.z + dz * this.dist);
      _p.y = Math.max(c.y + h, g.world.heightAt(_p.x, _p.z) + 0.5);
      if (this.snap) cam.position.copy(_p); else cam.position.lerp(_p, 1 - Math.exp(-6 * dt));
      this.look.set(c.x, c.y + (wide ? 0.9 : 0.62), c.z);
      cam.up.set(0, 1, 0); cam.lookAt(this.look);
      this.fov = this.snap ? (wide ? 46 : 38) : damp(this.fov, wide ? 46 : 38, 3, dt);
    } else {
      // dron: sigue el eje de la pista por el aire, mirando por delante
      const title = this.kind === 'portada', sp = title ? 13 : 30, H = title ? 34 : 46, back = title ? 26 : 34, ahead = title ? 60 : 85;
      this.s += sp * dt;
      const p = T.at(this.s - back), q = T.at(this.s + ahead);
      const gy = Math.max(g.world.heightAt(p.x, p.z), g.world.heightAt(q.x, q.z));
      const sway = title ? Math.sin(this.t * 0.13) * 14 : 0;
      _p.set(p.x + p.tz * sway, gy + H, p.z - p.tx * sway);
      _l.set(q.x, g.world.heightAt(q.x, q.z) + 2, q.z);
      if (this.snap) { cam.position.copy(_p); this.look.copy(_l); }
      else { cam.position.lerp(_p, 1 - Math.exp(-1.6 * dt)); this.look.lerp(_l, 1 - Math.exp(-1.4 * dt)); }
      cam.up.set(0, 1, 0); cam.lookAt(this.look);
      this.fov = this.snap ? (title ? 46 : 52) : damp(this.fov, title ? 46 : 52, 3, dt);
    }
    this.snap = false;
    if (Math.abs(cam.fov - this.fov) > 0.02) { cam.fov = this.fov; cam.updateProjectionMatrix(); }
  }
}
