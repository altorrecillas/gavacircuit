// Efectos: humo de neumático y polvo, chispas de los golpes y las marcas negras que deja la goma en el asfalto.
// Todo con memoria fija (sin crear nada por fotograma): partículas en dos nubes de puntos y las marcas en una
// malla que se va reescribiendo en anillo.
import * as THREE from 'three';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const VERT = /* glsl */`
attribute vec4 aData;      // x: tamaño (m), y: opacidad, z: giro, w: tono
uniform float uScale;
varying float vA; varying float vR; varying float vT;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(uScale * aData.x / max(0.1, -mv.z), 420.0);
  vA = aData.y; vR = aData.z; vT = aData.w;
}`;
const FRAG_SMOKE = /* glsl */`
uniform vec3 uLight; uniform vec3 uDust;
varying float vA; varying float vR; varying float vT;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vR), s = sin(vR); p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  float d = length(p) * 2.0;
  // nube: borde blando y algo de grano para que no parezca un disco
  float n = sin(p.x * 17.0 + vR * 3.0) * sin(p.y * 13.0 - vR * 2.0) * 0.12;
  float a = smoothstep(1.0, 0.25 + n, d) * vA;
  if (a < 0.004) discard;
  vec3 col = mix(vec3(0.7), uDust, vT) * uLight * (0.82 + 0.3 * (0.5 - p.y));
  gl_FragColor = vec4(col, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const FRAG_SPARK = /* glsl */`
varying float vA; varying float vR; varying float vT;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d) * vA;
  if (a < 0.01) discard;
  gl_FragColor = vec4(mix(vec3(1.0, 0.55, 0.12), vec3(1.0, 0.92, 0.7), vT) * 6.0 * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// llamas del nitro (tono 0: del blanco azulado al azul eléctrico) y estelas de los pilotos (tono 1: rojo)
const FRAG_FLAME = /* glsl */`
varying float vA; varying float vR; varying float vT;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d); a *= a;
  if (a * vA < 0.004) discard;
  vec3 flame = mix(vec3(0.10, 0.32, 1.0), vec3(0.72, 0.9, 1.0), smoothstep(0.25, 0.95, vA)) * 16.0;
  vec3 col = mix(flame, vec3(1.0, 0.10, 0.04) * 7.0, vT);
  gl_FragColor = vec4(col * a * vA, a * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Cloud {
  constructor(n, frag, additive) {
    this.n = n; this.head = 0; this.alive = 0;
    this.pos = new Float32Array(n * 3); this.data = new Float32Array(n * 4);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.age = new Float32Array(n).fill(1e9);
    this.size0 = new Float32Array(n); this.grow = new Float32Array(n); this.a0 = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: frag, transparent: true, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
      uniforms: { uScale: { value: 600 }, uLight: { value: new THREE.Color(1, 1, 1) }, uDust: { value: new THREE.Color(0.52, 0.43, 0.3) } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 6;
  }
  spawn(x, y, z, vx, vy, vz, life, size, grow, alpha, tone = 0, grav = 0, drag = 1.5) {
    const i = this.head; this.head = (i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.size0[i] = size; this.grow[i] = grow; this.a0[i] = alpha; this.grav[i] = grav; this.drag[i] = drag;
    this.data[i * 4 + 2] = Math.random() * 6.28; this.data[i * 4 + 3] = tone;
  }
  update(dt, groundY) {
    const { n, pos, vel, data, age, life } = this;
    let alive = 0;
    for (let i = 0; i < n; i++) {
      if (age[i] >= life[i]) { if (data[i * 4 + 1] !== 0) data[i * 4 + 1] = 0; continue; }
      age[i] += dt; alive++;
      const k = age[i] / life[i], d = Math.exp(-this.drag[i] * dt);
      vel[i * 3] *= d; vel[i * 3 + 2] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - this.grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      if (this.grav[i] > 0 && groundY !== undefined && pos[i * 3 + 1] < groundY + 0.03) { pos[i * 3 + 1] = groundY + 0.03; vel[i * 3 + 1] *= -0.35; }
      data[i * 4] = this.size0[i] + this.grow[i] * k;
      data[i * 4 + 1] = k >= 1 ? 0 : this.a0[i] * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88);
      data[i * 4 + 2] += dt * 0.5;
    }
    if (alive || this.alive) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aData.needsUpdate = true; }
    this.alive = alive; this.points.visible = alive > 0;
  }
}

// marcas de goma: una tira por rueda, hecha de cuadriláteros que se reciclan
class Skids {
  constructor(n = 4096) {
    this.n = n; this.head = 0;
    this.pos = new Float32Array(n * 12); this.col = new Float32Array(n * 16);
    const idx = new Uint32Array(n * 6);
    for (let i = 0; i < n; i++) idx.set([i * 4, i * 4 + 2, i * 4 + 1, i * 4 + 1, i * 4 + 2, i * 4 + 3], i * 6);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.mat = new THREE.MeshBasicMaterial({ color: 0x000000, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2.5, polygonOffsetUnits: -5, fog: false });
    this.mesh = new THREE.Mesh(g, this.mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
    this.dirty = false;
  }
  // un tramo de (ax,ay,az)-(bx,by,bz) [borde izquierdo anterior ... ] con opacidades a0 → a1
  quad(l0, r0, l1, r1, a0, a1) {
    const i = this.head; this.head = (i + 1) % this.n;
    const p = this.pos, c = this.col, o = i * 12, q = i * 16;
    p[o] = l0[0]; p[o + 1] = l0[1]; p[o + 2] = l0[2]; p[o + 3] = r0[0]; p[o + 4] = r0[1]; p[o + 5] = r0[2];
    p[o + 6] = l1[0]; p[o + 7] = l1[1]; p[o + 8] = l1[2]; p[o + 9] = r1[0]; p[o + 10] = r1[1]; p[o + 11] = r1[2];
    c[q + 3] = a0; c[q + 7] = a0; c[q + 11] = a1; c[q + 15] = a1;
    this.dirty = true;
  }
  flush() { if (this.dirty) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.color.needsUpdate = true; this.dirty = false; } }
  clear() { this.col.fill(0); this.pos.fill(0); this.dirty = true; this.flush(); }
}

const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _w = new THREE.Vector3(), _u = new THREE.Vector3();

export class FX {
  constructor(scene, world, ground, { particles = 500, skids = 4096 } = {}) {
    this.world = world; this.ground = ground;
    this.smoke = new Cloud(particles, FRAG_SMOKE, false);
    this.sparks = new Cloud(160, FRAG_SPARK, true);
    this.flames = new Cloud(particles > 300 ? 1400 : 500, FRAG_FLAME, true);
    this.skids = new Skids(skids);
    this.group = new THREE.Group(); this.group.name = 'fx';
    this.group.add(this.skids.mesh, this.smoke.points, this.sparks.points, this.flames.points);
    scene.add(this.group);
    this.cars = new Map();        // por coche: estado de las cuatro marcas y contadores de emisión
    this.enabled = true; this.tick = 0;
  }

  _state(v) {
    let s = this.cars.get(v);
    if (!s) { s = { w: [0, 1, 2, 3].map(() => ({ on: false, l: [0, 0, 0], r: [0, 0, 0], a: 0, acc: 0 })) }; this.cars.set(v, s); }
    return s;
  }
  forget(v) { this.cars.delete(v); }

  // un coche (game/vehicle.js) este fotograma: marcas y humo según lo que derrapa cada rueda
  car(v, dt, detail = true) {
    if (!this.enabled) return;
    const st = this._state(v), s = v.spec;
    _f.set(1, 0, 0).applyQuaternion(v.quat); _r.set(0, 0, 1).applyQuaternion(v.quat); _u.set(0, 1, 0).applyQuaternion(v.quat);
    const sp = Math.hypot(v.vel.x, v.vel.z);
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i], m = st.w[i];
      const grounded = w.load > 50;
      const skid = grounded ? w.skid || 0 : 0;
      // punto de contacto de la rueda
      _w.copy(v.pos).addScaledVector(_f, w.x).addScaledVector(_r, w.z).addScaledVector(_u, -s.cgH + 0.02);
      const gy = this.ground.height(_w.x, _w.z);
      const surf = this.ground.kind;
      const mark = skid > 0.32 && surf !== 2 && sp > 2.5;
      if (mark) {
        const a = clamp((skid - 0.32) * 1.5, 0.08, 0.62), hw = s.wheelW * 0.5;
        // ancho de la marca, perpendicular a como se mueve la rueda
        let dx = v.vel.x, dz = v.vel.z; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
        const lx = _w.x + dz * hw, lz = _w.z - dx * hw, rx = _w.x - dz * hw, rz = _w.z + dx * hw, y = gy + 0.018;
        if (m.on) {
          const d2 = (lx - m.l[0]) ** 2 + (lz - m.l[2]) ** 2;
          if (d2 > 0.3 * 0.3) {
            if (d2 < 9) this.skids.quad(m.l, m.r, [lx, y, lz], [rx, y, rz], m.a, a);
            m.l[0] = lx; m.l[1] = y; m.l[2] = lz; m.r[0] = rx; m.r[1] = y; m.r[2] = rz; m.a = a;
          }
        } else { m.on = true; m.l[0] = lx; m.l[1] = y; m.l[2] = lz; m.r[0] = rx; m.r[1] = y; m.r[2] = rz; m.a = 0; }
      } else m.on = false;
      if (!detail) continue;
      // humo blanco en asfalto, polvo en tierra
      const dust = surf === 2 && grounded && sp > 4;
      const rate = dust ? clamp(sp / 14, 0.3, 1.6) * 22 : skid > 0.45 && sp > 3 ? (skid - 0.4) * 60 : 0;
      m.acc += rate * dt;
      while (m.acc >= 1) {
        m.acc -= 1;
        const j = () => (Math.random() - 0.5);
        if (dust) this.smoke.spawn(_w.x + j() * 0.3, gy + 0.15, _w.z + j() * 0.3, v.vel.x * 0.25 + j() * 1.2, 0.6 + Math.random() * 0.9, v.vel.z * 0.25 + j() * 1.2, 1.1 + Math.random() * 0.8, 0.7, 3.2, 0.34, 1, -0.2, 1.2);
        else this.smoke.spawn(_w.x + j() * 0.2, gy + 0.12, _w.z + j() * 0.2, v.vel.x * 0.18 + j() * 0.9, 0.5 + Math.random() * 0.8, v.vel.z * 0.18 + j() * 0.9, 0.9 + Math.random() * 0.9, 0.55, 2.8, 0.2 + skid * 0.22, surf === 2 ? 1 : 0, -0.35, 1.4);
      }
    }
  }

  // un golpe: chispas contra lo duro, hojas/polvo contra lo blando
  // nitro encendido: llamas azules en los escapes y la estela roja de los pilotos. model = game/carModel.js (da los
  // puntos en el sistema del coche), k = 0..1 (v.nitroK), full = coche del jugador (más partículas). Las partículas
  // rellenan el tramo entre donde estaba cada punto en el fotograma anterior y donde está ahora: sin huecos ni
  // cuentas de collar aunque la física vaya a pasos fijos.
  nitro(model, v, dt, k, full = true) {
    if (!this.enabled || dt <= 0) return;
    const F = this.flames, g = model.group, q = g.quaternion, vx = v.vel.x, vy = v.vel.y, vz = v.vel.z;
    const st = this._state(v), prev = st.nitroPrev || (st.nitroPrev = []), fresh = st.nitroTick !== this.tick - 1;
    st.nitroTick = this.tick;
    const nf = full ? 7 : 3, nt = full ? 9 : 3;
    let j = 0;
    const seg = () => {                                 // _w = punto de ahora; deja el de antes en _u
      const p = prev[j] || (prev[j] = new THREE.Vector3()); j++;
      if (fresh || p.distanceToSquared(_w) > 16) p.copy(_w).addScaledVector(v.vel, -dt);
      _u.copy(p); p.copy(_w);
    };
    for (const e of model.exhausts) {
      _w.copy(e.pos).applyQuaternion(q).add(g.position); seg();
      _f.copy(e.dir).applyQuaternion(q);
      for (let i = 0; i < nf; i++) {
        const t = Math.random(), sp = 9 + Math.random() * 9, r = 0.5;
        F.spawn(_w.x + (_u.x - _w.x) * t, _w.y + (_u.y - _w.y) * t, _w.z + (_u.z - _w.z) * t,
          vx * 0.93 + _f.x * sp + (Math.random() - 0.5) * r, vy * 0.93 + _f.y * sp + (Math.random() - 0.5) * r, vz * 0.93 + _f.z * sp + (Math.random() - 0.5) * r,
          0.08 + Math.random() * 0.09, 0.27 + 0.1 * k, -0.2, 0.95 * k, 0, 0, 0.5);
      }
    }
    for (const p of model.tails) {
      _w.copy(p).applyQuaternion(q).add(g.position); seg();
      for (let i = 0; i < nt; i++) {
        const t = (i + Math.random()) / nt;
        F.spawn(_w.x + (_u.x - _w.x) * t, _w.y + (_u.y - _w.y) * t, _w.z + (_u.z - _w.z) * t, vx * 0.05, 0, vz * 0.05, 0.16 + 0.1 * k, 0.1, -0.04, 0.5 * k, 1, 0, 0.2);
      }
    }
  }

  impact(im, vel) {
    if (!this.enabled) return;
    const n = Math.min(26, 4 + Math.round(im.v * 2.2)), hard = im.kind !== 4 && im.kind !== 5;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, sp = 1.5 + Math.random() * (2 + im.v * 0.55);
      const vx = Math.cos(a) * sp + (vel ? vel.x * 0.35 : 0), vz = Math.sin(a) * sp + (vel ? vel.z * 0.35 : 0);
      if (hard) this.sparks.spawn(im.x, im.y + 0.1 + Math.random() * 0.4, im.z, vx, 1 + Math.random() * 3.5, vz, 0.25 + Math.random() * 0.5, 0.07 + Math.random() * 0.07, -0.03, 1, Math.random(), 9.8, 0.6);
      else if (i % 2 === 0) this.smoke.spawn(im.x, im.y + 0.3, im.z, vx * 0.4, 0.8 + Math.random(), vz * 0.4, 0.7 + Math.random() * 0.5, 0.5, 1.8, 0.3, im.kind === 4 ? 0.8 : 0.1, 0, 2);
    }
  }
  // roce continuo contra un muro
  scrape(x, y, z, vx, vz, k) {
    if (!this.enabled || Math.random() > k) return;
    this.sparks.spawn(x, y + 0.25 + Math.random() * 0.3, z, -vx * 0.3 + (Math.random() - 0.5) * 3, 0.5 + Math.random() * 2, -vz * 0.3 + (Math.random() - 0.5) * 3, 0.2 + Math.random() * 0.3, 0.06, -0.02, 1, Math.random(), 9.8, 0.5);
  }

  update(dt, camera, renderer) {
    // luz del humo: la del sol y el cielo de este momento
    const at = this.world.atmo, u = this.smoke.mat.uniforms;
    if (at) {
      const s = at.sun.intensity * 0.3 + 0.35;
      u.uLight.value.setRGB(s * (0.75 + 0.25 * at.sun.color.r), s * (0.75 + 0.25 * at.sun.color.g), s * (0.75 + 0.25 * at.sun.color.b));
    }
    const h = renderer.domElement.height;
    const scale = h / (2 * Math.tan(camera.fov * Math.PI / 360));
    u.uScale.value = scale; this.sparks.mat.uniforms.uScale.value = scale; this.flames.mat.uniforms.uScale.value = scale;
    this.smoke.update(dt);
    this.sparks.update(dt);
    this.flames.update(dt);
    this.tick++;
    this.skids.flush();
  }

  clear() { this.skids.clear(); this.smoke.age.fill(1e9); this.sparks.age.fill(1e9); this.flames.age.fill(1e9); this.cars.clear(); }
}
