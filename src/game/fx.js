// Efectos: humo de neumático y polvo, chispas de los golpes y los roces, trozos de cristal, humo del motor roto y las
// marcas negras que deja la goma en el asfalto. Todo con memoria fija (sin crear nada por fotograma): partículas en
// nubes de puntos, las chispas en trazos que se estiran con su velocidad (una sola llamada de dibujo para todas) y las
// marcas en una malla que se va reescribiendo en anillo.
import * as THREE from 'three';
import { ADITIVO } from '../render/mezcla.js';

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
  // tono: 0 humo blanco, 1 polvo; de 2 a 3, del vapor al humo negro (motor roto)
  vec3 base = vT < 1.5 ? mix(vec3(0.7), uDust, vT) : mix(vec3(0.6), vec3(0.016, 0.015, 0.014), vT - 2.0);
  vec3 col = base * uLight * (0.82 + 0.3 * (0.5 - p.y));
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
// Lucen por sí mismas: de noche (uExpI < 1), con todo lo demás a oscuras, se bajan para que las estelas no se hagan
// listones naranjas; de día se ven igual que siempre
const FRAG_FLAME = /* glsl */`
uniform float uExpI;
varying float vA; varying float vR; varying float vT;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = smoothstep(1.0, 0.0, d); a *= a;
  if (a * vA < 0.004) discard;
  vec3 flame = mix(vec3(0.10, 0.32, 1.0), vec3(0.72, 0.9, 1.0), smoothstep(0.25, 0.95, vA)) * 16.0;
  vec3 col = mix(flame, vec3(1.0, 0.10, 0.04) * 7.0, vT) * uExpI;
  gl_FragColor = vec4(col * a * vA, a * vA);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// hojas y astillas de lo que se rompe (game/rompibles.js): tono 0 a 1, hoja, del verde oscuro al claro; 2 a 3, astilla de
// madera. Dan vueltas al caer: se ven de canto y de plano
const FRAG_HOJA = /* glsl */`
uniform vec3 uLight;
varying float vA; varying float vR; varying float vT;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float g = vR * 5.0, c = cos(g), s = sin(g); p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) * 2.0;
  float ancho = vT < 1.5 ? 0.14 + 0.46 * abs(cos(vR * 7.0)) : 0.16;
  if (length(vec2(p.x, p.y / (ancho * (1.0 - 0.35 * p.x)))) > 1.0) discard;
  vec3 base = vT < 1.5 ? mix(vec3(0.035, 0.065, 0.014), vec3(0.17, 0.2, 0.05), vT) : mix(vec3(0.2, 0.13, 0.07), vec3(0.5, 0.37, 0.2), vT - 2.0);
  gl_FragColor = vec4(base * uLight * (0.7 + 0.5 * abs(sin(vR * 7.0))), min(1.0, vA * 4.0));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// chispas en trazos: cada una, un cuadrilátero (instancia) que va de donde está a donde estaba hace uLargo segundos,
// en la pantalla, con un grosor mínimo de píxel y medio. aChi: x grosor (m), y brillo, z calor (1 blanca → 0 roja;
// negativo = trozo de cristal)
const VERT_TRAZO = /* glsl */`
attribute vec2 aEsq;
attribute vec3 aPos;
attribute vec3 aVel;
attribute vec4 aChi;
uniform float uLargo;
uniform vec2 uRes;
varying float vA; varying float vT; varying vec2 vE;
void main() {
  mat4 pm = projectionMatrix * modelViewMatrix;
  vec4 a = pm * vec4(aPos, 1.0);
  vec4 b = pm * vec4(aPos - aVel * uLargo * aChi.w, 1.0);
  if (b.w < 0.05) b = a;
  vec2 sa = a.xy / a.w * uRes * 0.5, sb = b.xy / b.w * uRes * 0.5;
  vec2 d = sa - sb; float L = length(d);
  // la estela, como mucho un 7 % del alto de la pantalla (de cerca y deprisa no se hace un listón)
  float Lmax = uRes.y * 0.07;
  if (L > Lmax) { sb = sa - d * (Lmax / L); b.xy = sb / (uRes * 0.5) * b.w; L = Lmax; }
  vec2 dir = L > 0.01 ? d / L : vec2(1.0, 0.0), nr = vec2(-dir.y, dir.x);
  // grosor de verdad (mm) en píxeles, entre 0,6 y 1,8: una chispa más fina que un píxel se dibuja de uno, más tenue
  float wr = aChi.x * projectionMatrix[1][1] * uRes.y * 0.5 / a.w;
  float wa = clamp(wr, 0.9, 1.8);
  vec4 P = aEsq.y > 0.5 ? b : a;
  vec2 off = nr * aEsq.x * wa + dir * (aEsq.y > 0.5 ? -wa * 0.5 : wa);
  P.xy += off / (uRes * 0.5) * P.w;
  gl_Position = P;
  // un trazo largo reparte su luz (lo que se mueve deprisa deja una estela más tenue) y uno fino, menos
  vA = aChi.y * clamp(8.0 * wa / (L + 8.0 * wa), 0.5, 1.0) * clamp(wr / 0.9, 0.65, 1.0);
  vT = aChi.z; vE = aEsq;
}`;
// la chispa: blanca amarilla en la punta (lo más caliente), naranja y roja hacia la cola, que ya se ha enfriado. Luce
// por sí misma: su brillo en pantalla casi no depende de la exposición (uExpI = 1 / exposición^0,85), así que de día se
// ve naranja (y no un trazo blanco quemado ni nada) y de noche destaca por lo oscuro que está todo lo demás
const FRAG_TRAZO = /* glsl */`
uniform float uExpI;
varying float vA; varying float vT; varying vec2 vE;
vec3 calor(float h) {
  vec3 c = mix(vec3(0.55, 0.04, 0.0), vec3(1.0, 0.28, 0.02), smoothstep(0.0, 0.4, h));
  c = mix(c, vec3(1.0, 0.62, 0.16), smoothstep(0.35, 0.75, h));
  return mix(c, vec3(1.0, 0.9, 0.62), smoothstep(0.75, 1.0, h));
}
void main() {
  float across = 1.0 - vE.x * vE.x;
  float t = vE.y;                                                 // 0 la punta, 1 la cola
  float a = across * across * (1.0 - 0.85 * t * t) * vA;
  if (a < 0.004) discard;
  vec3 col;
  if (vT < 0.0) col = vec3(0.82, 0.9, 1.0) * 1.1 * uExpI;                            // cristal: un destello frío
  else { float h = vT * (1.0 - 0.45 * t); col = calor(h) * (1.2 + 5.5 * h * h) * uExpI; }
  gl_FragColor = vec4(col * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Trazos {
  constructor(n) {
    this.n = n; this.head = 0; this.alive = 0;
    this.p = new Float32Array(n * 3); this.v = new Float32Array(n * 3); this.age = new Float32Array(n).fill(1e9); this.life = new Float32Array(n);
    this.w = new Float32Array(n); this.b0 = new Float32Array(n); this.heat = new Float32Array(n); this.floor = new Float32Array(n); this.drag = new Float32Array(n); this.botes = new Uint8Array(n);
    const g = this.geo = new THREE.InstancedBufferGeometry();
    g.setAttribute('aEsq', new THREE.Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2));
    g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    g.setIndex([0, 1, 2, 1, 3, 2]);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aVel = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aChi = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aPos', this.aPos); g.setAttribute('aVel', this.aVel); g.setAttribute('aChi', this.aChi);
    g.instanceCount = 0;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT_TRAZO, fragmentShader: FRAG_TRAZO, transparent: true, depthWrite: false, ...ADITIVO, side: THREE.DoubleSide,
      uniforms: { uLargo: { value: 0.035 }, uRes: { value: new THREE.Vector2(1280, 720) }, uExpI: { value: 1 } },
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.visible = false;
  }
  // una chispa en (x, y, z) con velocidad (vx, vy, vz): vida (s), grosor (m), brillo, calor (negativo: cristal), suelo
  spawn(x, y, z, vx, vy, vz, life, w, b, heat, floor, drag = 0.9) {
    const i = this.head; this.head = (i + 1) % this.n;
    this.p[i * 3] = x; this.p[i * 3 + 1] = y; this.p[i * 3 + 2] = z;
    this.v[i * 3] = vx; this.v[i * 3 + 1] = vy; this.v[i * 3 + 2] = vz;
    this.age[i] = 0; this.life[i] = life; this.w[i] = w; this.b0[i] = b; this.heat[i] = heat; this.floor[i] = floor; this.drag[i] = drag; this.botes[i] = 0;
  }
  update(dt) {
    const { n, p, v, age, life } = this, P = this.aPos.array, Vv = this.aVel.array, C = this.aChi.array;
    let k = 0;
    for (let i = 0; i < n; i++) {
      if (age[i] >= life[i]) continue;
      age[i] += dt;
      if (age[i] >= life[i]) continue;
      const vidrio = this.heat[i] < 0, d = Math.exp(-this.drag[i] * dt);
      v[i * 3] *= d; v[i * 3 + 2] *= d; v[i * 3 + 1] = v[i * 3 + 1] * d - 9.81 * dt;
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt;
      // rebota en el suelo, perdiendo velocidad; al cabo de unos botes se queda quieta, apagándose
      if (p[i * 3 + 1] < this.floor[i] + 0.01) {
        p[i * 3 + 1] = this.floor[i] + 0.01;
        if (v[i * 3 + 1] < 0) {
          const bo = ++this.botes[i];
          const e = bo > 3 ? 0 : (vidrio ? 0.25 : 0.42) * (0.6 + 0.6 * Math.random());
          v[i * 3 + 1] *= -e; v[i * 3] *= 0.55 + 0.2 * Math.random(); v[i * 3 + 2] *= 0.55 + 0.2 * Math.random();
          if (!vidrio) this.heat[i] *= 0.82;
        }
      }
      const u = age[i] / life[i];
      const h = vidrio ? this.heat[i] : this.heat[i] * (1 - u * 0.75);
      P[k * 3] = p[i * 3]; P[k * 3 + 1] = p[i * 3 + 1]; P[k * 3 + 2] = p[i * 3 + 2];
      Vv[k * 3] = v[i * 3]; Vv[k * 3 + 1] = v[i * 3 + 1]; Vv[k * 3 + 2] = v[i * 3 + 2];
      C[k * 4] = this.w[i]; C[k * 4 + 1] = this.b0[i] * (u < 0.6 ? 1 : 1 - (u - 0.6) / 0.4) * (vidrio ? 0.35 + 0.65 * Math.pow(Math.abs(Math.sin(age[i] * 23 + i * 1.7)), 6) : 1); C[k * 4 + 2] = h; C[k * 4 + 3] = vidrio ? 0.18 : 1;
      k++;
    }
    if (k || this.alive) { this.aPos.needsUpdate = true; this.aVel.needsUpdate = true; this.aChi.needsUpdate = true; this.aPos.addUpdateRange(0, k * 3); this.aVel.addUpdateRange(0, k * 3); this.aChi.addUpdateRange(0, k * 4); }
    this.geo.instanceCount = k; this.alive = k; this.mesh.visible = k > 0;
  }
  clear() { this.age.fill(1e9); this.geo.instanceCount = 0; this.alive = 0; this.mesh.visible = false; }
}

class Cloud {
  constructor(n, frag, additive) {
    this.n = n; this.head = 0; this.alive = 0;
    this.pos = new Float32Array(n * 3); this.data = new Float32Array(n * 4);
    this.vel = new Float32Array(n * 3); this.life = new Float32Array(n); this.age = new Float32Array(n).fill(1e9);
    this.size0 = new Float32Array(n); this.grow = new Float32Array(n); this.a0 = new Float32Array(n); this.grav = new Float32Array(n); this.drag = new Float32Array(n);
    this.suelo = new Float32Array(n);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aData', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: frag, transparent: true, depthWrite: false,
      ...(additive ? ADITIVO : { blending: THREE.NormalBlending }),
      uniforms: { uScale: { value: 600 }, uLight: { value: new THREE.Color(1, 1, 1) }, uDust: { value: new THREE.Color(0.52, 0.43, 0.3) } },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 6;
  }
  // (suelo: la altura en la que se posa; por defecto, ninguna)
  spawn(x, y, z, vx, vy, vz, life, size, grow, alpha, tone = 0, grav = 0, drag = 1.5, suelo = -1e9) {
    const i = this.head; this.head = (i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.size0[i] = size; this.grow[i] = grow; this.a0[i] = alpha; this.grav[i] = grav; this.drag[i] = drag; this.suelo[i] = suelo;
    this.data[i * 4 + 2] = Math.random() * 6.28; this.data[i * 4 + 3] = tone;
  }
  update(dt) {
    const { n, pos, vel, data, age, life } = this;
    let alive = 0;
    for (let i = 0; i < n; i++) {
      if (age[i] >= life[i]) { if (data[i * 4 + 1] !== 0) data[i * 4 + 1] = 0; continue; }
      age[i] += dt; alive++;
      const k = age[i] / life[i], d = Math.exp(-this.drag[i] * dt);
      vel[i * 3] *= d; vel[i * 3 + 2] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - this.grav[i] * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      const posada = pos[i * 3 + 1] < this.suelo[i] + 0.03;
      if (posada) { pos[i * 3 + 1] = this.suelo[i] + 0.03; vel[i * 3] = vel[i * 3 + 1] = vel[i * 3 + 2] = 0; }
      data[i * 4] = this.size0[i] + this.grow[i] * k;
      data[i * 4 + 1] = k >= 1 ? 0 : this.a0[i] * (k < 0.12 ? k / 0.12 : 1 - (k - 0.12) / 0.88);
      if (!posada) data[i * 4 + 2] += dt * 0.5;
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
    this.sparks = new Cloud(particles > 300 ? 120 : 60, FRAG_SPARK, true);        // destellos de los golpes
    this.trazos = new Trazos(particles > 300 ? 700 : 220);                       // chispas y trozos de cristal
    this.hojasC = new Cloud(particles > 300 ? 360 : 120, FRAG_HOJA, false);       // hojas y astillas
    this.flames = new Cloud(particles > 300 ? 1400 : 500, FRAG_FLAME, true);
    this.flames.mat.uniforms.uExpI = { value: 1 };
    this.skids = new Skids(skids);
    this.group = new THREE.Group(); this.group.name = 'fx';
    this.group.add(this.skids.mesh, this.smoke.points, this.hojasC.points, this.sparks.points, this.flames.points, this.trazos.mesh);
    this.mucho = particles > 300;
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

  // un golpe: chispas contra lo duro (salen despedidas de la pared, sobre todo hacia donde iba el coche, con un
  // destello en el punto), hojas/polvo contra lo blando. im = { v, x, y, z, kind, nx, nz } (game/vehicle.js)
  impact(im, vel) {
    if (!this.enabled) return;
    const hard = im.kind !== 4 && im.kind !== 5, v = im.v || 0;
    if (!hard) {
      const n = Math.min(14, 3 + Math.round(v * 1.1));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.28, sp = 1 + Math.random() * (1.5 + v * 0.3);
        this.smoke.spawn(im.x, im.y + 0.3, im.z, Math.cos(a) * sp * 0.4 + (vel ? vel.x * 0.15 : 0), 0.8 + Math.random(), Math.sin(a) * sp * 0.4 + (vel ? vel.z * 0.15 : 0), 0.7 + Math.random() * 0.5, 0.5, 1.8, 0.3, im.kind === 4 ? 0.8 : 0.1, 0, 2);
      }
      return;
    }
    const n = Math.min(this.mucho ? 46 : 18, 6 + Math.round(v * (this.mucho ? 2.6 : 1.2)));
    this.chispas(im.x, im.y + 0.15, im.z, vel ? vel.x : 0, vel ? vel.z : 0, im.nx || 0, im.nz || 0, n, 1.4 + v * 0.32);
    this.sparks.spawn(im.x, im.y + 0.35, im.z, 0, 0, 0, 0.09, 0.9 + v * 0.05, 0.4, 1, 0.9, 0, 0);
  }
  // n chispas desde (x, y, z) de algo que va a (vx, vz) contra una pared de normal (nx, nz) (hacia fuera de ella):
  // salen con buena parte de la velocidad del coche, despedidas de la pared y hacia arriba, y rebotan en el suelo
  chispas(x, y, z, vx, vz, nx, nz, n, fuerza = 2, roce = false) {
    if (!this.enabled || n <= 0) return;
    const T = this.trazos, gy = this.ground.height(x, z);
    const hay = nx * nx + nz * nz > 0.01;
    for (let i = 0; i < n; i++) {
      // se arrancan contra la pared o el suelo: salen con poco de la velocidad del coche (se quedan atrás) y despedidas
      const k = 0.12 + Math.random() * 0.4, sp = fuerza * (0.5 + Math.random());
      let dx, dz;
      // (de un golpe rebotan despedidas de la pared; de un roce salen casi rasantes, a lo largo de ella)
      if (hay) { const t = (Math.random() - 0.5) * 2.4, o = roce ? (Math.random() - 0.25) * 0.4 : 1; dx = nx * sp * o + -nz * t * sp * 0.5; dz = nz * sp * o + nx * t * sp * 0.5; }
      else { const a = Math.random() * 6.28; dx = Math.cos(a) * sp; dz = Math.sin(a) * sp; }
      T.spawn(x + (Math.random() - 0.5) * 0.2, y + Math.random() * 0.35, z + (Math.random() - 0.5) * 0.2,
        vx * k + dx, 0.5 + Math.random() * (1.0 + fuerza * 0.45), vz * k + dz,
        Math.random() < 0.15 ? 0.5 + Math.random() * 0.4 : 0.15 + Math.random() * 0.3, 0.0012 + Math.random() * 0.0018, 0.8 + Math.random() * 0.45, 0.7 + Math.random() * 0.3, gy, 1.2 + Math.random() * 1.2);
    }
  }
  // roce continuo contra un muro (cada fotograma mientras dura): k 0..1, cuántas chispas
  scrape(x, y, z, vx, vz, k, nx = 0, nz = 0) {
    if (!this.enabled) return;
    const n = Math.floor(k * (this.mucho ? 8 : 3) + Math.random());
    if (n > 0) this.chispas(x, y + 0.1, z, vx, vz, nx, nz, n, 1.2, true);
  }
  // trozos de cristal de un faro o una ventanilla que revientan
  cristales(x, y, z, vx, vz, n) {
    if (!this.enabled) return;
    const T = this.trazos, gy = this.ground.height(x, z);
    n = Math.min(n, this.mucho ? n : 8);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, sp = 0.8 + Math.random() * 2.6;
      T.spawn(x + (Math.random() - 0.5) * 0.3, y + (Math.random() - 0.5) * 0.15, z + (Math.random() - 0.5) * 0.3,
        vx * 0.6 + Math.cos(a) * sp, 0.4 + Math.random() * 2.2, vz * 0.6 + Math.sin(a) * sp, 0.6 + Math.random() * 0.9, 0.003 + Math.random() * 0.004, 0.3 + Math.random() * 0.3, -1, gy, 1.1);
    }
  }
  // hojas de un árbol o un matorral que se rompe: n hojas desde una copa de ese radio y medio alto, con algo de la velocidad
  // (vx, vz) del golpe; revolotean hasta el suelo
  hojas(x, y, z, vx, vz, n, radio, alto) {
    if (!this.enabled) return;
    const gy = this.ground.height(x, z), j = () => Math.random() - 0.5;
    n = this.mucho ? n : Math.ceil(n * 0.4);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = Math.sqrt(Math.random()) * radio, k = 0.3 + Math.random() * 0.9;
      this.hojasC.spawn(x + Math.cos(a) * r, Math.max(gy + 0.1, y + j() * 2 * alto), z + Math.sin(a) * r, vx * k + Math.cos(a) * 1.4 + j() * 1.5, 0.6 + Math.random() * 2.2, vz * k + Math.sin(a) * 1.4 + j() * 1.5,
        1.6 + Math.random() * 2.2, 0.07 + Math.random() * 0.07, 0, 1, Math.random(), 3.4, 1.7, gy);
    }
  }
  // astillas del tronco que se parte
  astillas(x, y, z, vx, vz, n) {
    if (!this.enabled) return;
    const gy = this.ground.height(x, z), j = () => Math.random() - 0.5;
    n = this.mucho ? n : Math.ceil(n * 0.4);
    for (let i = 0; i < n; i++) {
      const k = 0.2 + Math.random() * 0.9;
      this.hojasC.spawn(x + j() * 0.3, y + j() * 0.2, z + j() * 0.3, vx * k + j() * 4, 1 + Math.random() * 3, vz * k + j() * 4, 0.9 + Math.random() * 1.6, 0.06 + Math.random() * 0.14, 0, 1, 2 + Math.random(), 9.8, 0.5, gy);
    }
  }
  // una nube de polvo del suelo, de n bocanadas
  polvo(x, y, z, vx, vz, n, radio = 1) {
    if (!this.enabled) return;
    n = this.mucho ? n : Math.ceil(n * 0.5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = Math.random() * radio;
      this.smoke.spawn(x + Math.cos(a) * r, y, z + Math.sin(a) * r, vx + Math.cos(a) * 1.1, 0.4 + Math.random() * 0.7, vz + Math.sin(a) * 1.1, 0.8 + Math.random() * 0.8, 0.5, 2, 0.22, 1, -0.1, 1.6);
    }
  }
  // humo del motor roto: k 0..1, cuánto; oscuro 0..1, de vapor blanco a humo negro
  motor(x, y, z, vx, vz, k, oscuro) {
    if (!this.enabled) return;
    const j = () => Math.random() - 0.5;
    this.smoke.spawn(x + j() * 0.4, y, z + j() * 0.4, vx * 0.55 + j() * 0.6, 0.9 + Math.random() * 0.8 * (1 + k), vz * 0.55 + j() * 0.6,
      1.1 + Math.random() * 1.2, 0.3 + 0.25 * k, 2.2 + 1.8 * k, 0.1 + 0.2 * k, 2 + oscuro, -0.5, 1.6);
  }

  update(dt, camera, renderer) {
    // luz del humo: la del sol y el cielo de este momento
    const at = this.world.atmo, u = this.smoke.mat.uniforms;
    if (at) {
      // (de noche, el cielo apenas alumbra: el humo no puede brillar como de día; game/clima.js)
      const wx = this.world.weather, noche = wx ? wx.night : 0;
      const s = at.sun.intensity * 0.3 + 0.35 * (1 - 0.93 * noche);
      u.uLight.value.setRGB(s * (0.75 + 0.25 * at.sun.color.r), s * (0.75 + 0.25 * at.sun.color.g), s * (0.75 + 0.25 * at.sun.color.b));
    }
    this.hojasC.mat.uniforms.uLight.value.copy(u.uLight.value).multiplyScalar(2.2);
    const h = renderer.domElement.height;
    const scale = h / (2 * Math.tan(camera.fov * Math.PI / 360));
    u.uScale.value = scale; this.hojasC.mat.uniforms.uScale.value = scale; this.sparks.mat.uniforms.uScale.value = scale; this.flames.mat.uniforms.uScale.value = scale;
    this.trazos.mat.uniforms.uRes.value.set(renderer.domElement.width, h);
    this.trazos.mat.uniforms.uExpI.value = Math.pow(Math.max(0.05, renderer.toneMappingExposure), -0.85);
    { const w = this.world && this.world.weather; this.flames.mat.uniforms.uExpI.value = 1 - 0.65 * (w ? w.night : 0); }
    this.smoke.update(dt);
    this.hojasC.update(dt);
    this.sparks.update(dt);
    if (dt > 0) this.trazos.update(dt);
    this.flames.update(dt);
    this.tick++;
    this.skids.flush();
  }

  clear() { this.skids.clear(); this.smoke.age.fill(1e9); this.hojasC.age.fill(1e9); this.sparks.age.fill(1e9); this.flames.age.fill(1e9); this.trazos.clear(); this.cars.clear(); }
}
