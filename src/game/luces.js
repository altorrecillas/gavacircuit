// Luces de los coches de noche y con lluvia (con el tiempo del mapa: world/weather.js).
//   · Faros que alumbran de verdad la calle: cada faro es un foco que entra en los materiales del mapa (y en los de los
//     coches) como una luz más, con su corte de cruce (ancho, plano por arriba, con la mancha clara abajo). El coche
//     del jugador lleva los dos; los rivales, uno solo por coche (el par de faros visto como una luz), los más cercanos
//     a la cámara, tantos como deje el nivel de calidad. El resplandor rojo de los pilotos y el freno, un foco corto
//     hacia atrás (solo el del jugador y el más cercano).
//   · Destellos: el halo de cada faro y piloto (más fuerte de frente) y sus reflejos alargados en el asfalto mojado.
//   · Estelas: con lluvia o de noche, los pilotos dejan una estela de luz roja que se desvanece (más larga al frenar).
//   · Un faro o un piloto roto (model.danos, game/danos.js) no luce ni alumbra.
// Todo se apaga de día y en seco (sin coste: ni focos en los materiales ni mallas que dibujar).
import * as THREE from 'three';
import { Q } from '../core/quality.js';
import { ADITIVO } from '../render/mezcla.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// cuántos focos de faros entran en los materiales (el jugador cuenta dos) y cuántos coches dejan estela
const FOCOS = { low: 2, medium: 5, high: 10, ultra: 10 };
const ESTELAS = { low: 0, medium: 4, high: 8, ultra: 8 };
const NP = 22;                    // puntos de cada estela
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _p = new THREE.Vector3(), _q = new THREE.Vector3();

// halos de faros y pilotos: cuadrados de cara a la cámara, con el brillo según se miren de frente
const HALO_V = /* glsl */`
attribute vec4 aP; attribute vec4 aC; attribute vec3 aD;
uniform float uPx;
varying vec2 vUv; varying vec3 vCol;
void main() {
  vec4 mv = viewMatrix * vec4(aP.xyz, 1.0);
  float dist = max(-mv.z, 0.1);
  vec3 toCam = normalize(cameraPosition - aP.xyz);
  float frente = pow(max(dot(toCam, aD), 0.0), 3.0);
  float s = max(aP.w * (0.5 + 1.6 * frente), uPx * dist * 3.0);
  float k = min(1.0, aP.w * aP.w / (s * s) * 4.0);
  vCol = aC.rgb * aC.w * (0.15 * smoothstep(-0.3, 0.2, dot(toCam, aD)) + frente) * k;   // (por detrás, nada)
  vUv = position.xy;
  mv.xyz += normalize(-mv.xyz) * 0.25;
  mv.xy += position.xy * s;
  gl_Position = projectionMatrix * mv;
  if (aC.w <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const HALO_F = /* glsl */`
varying vec2 vUv; varying vec3 vCol;
void main() {
  float r = length(vUv);
  float a = (exp(-r * r * 18.0) * 2.5 + exp(-r * 4.5) * 0.35) * (1.0 - smoothstep(0.75, 1.0, r));
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
// estelas: tiras de cara a la cámara, rojas, que se apagan hacia atrás
const ESTELA_V = /* glsl */`
attribute vec4 aE;            // x: lado (-1, 1), y: edad 0..1, z: brillo, w: ancho (m)
attribute vec3 aT;            // dirección de la tira en ese punto
varying float vL; varying float vA; varying float vK;
void main() {
  // de través en la imagen: la perpendicular de la tira en pantalla, como desplazamiento paralelo a la imagen
  vec4 v0 = viewMatrix * vec4(position, 1.0), v1 = viewMatrix * vec4(position + aT * 0.5, 1.0);
  vec2 s0 = v0.xy / max(-v0.z, 0.05), s1 = v1.xy / max(-v1.z, 0.05), sd = s1 - s0;
  float sl = length(sd);
  v0.xy += (sl > 1e-7 ? vec2(-sd.y, sd.x) / sl : vec2(1.0, 0.0)) * aE.x * aE.w;
  vL = aE.x; vA = aE.y; vK = aE.z;
  gl_Position = projectionMatrix * v0;
}`;
const ESTELA_F = /* glsl */`
uniform vec3 uCol;
varying float vL; varying float vA; varying float vK;
void main() {
  // (con el suavizado de bordes el punto cae a veces fuera de la tira y vA pasa de 1: la potencia de un negativo no es un
  // número, y quedaba un punto negro en la imagen; de noche, en la mitad de los fotogramas)
  float a = max(1.0 - vL * vL, 0.0) * pow(max(1.0 - vA, 0.0), 2.4) * vK;
  if (!(a >= 0.003)) discard;
  gl_FragColor = vec4(uCol * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Luces {
  constructor(scene, world, renderer) {
    this.world = world; this.weather = world.weather; this.renderer = renderer;
    const tier = Q.tier;
    this.nFocos = FOCOS[tier] ?? 6; this.nEstelas = ESTELAS[tier] ?? 4;
    this.on = 0;                         // 0..1: luces encendidas (noche o lluvia)
    this.group = new THREE.Group(); this.group.name = 'luces';
    scene.add(this.group);
    // halos: 4 por coche (2 faros, 2 pilotos), hasta 16 coches
    const NH = 64;
    const quad = new THREE.InstancedBufferGeometry();
    quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    quad.setIndex([0, 1, 2, 0, 2, 3]);
    this.hP = new THREE.InstancedBufferAttribute(new Float32Array(NH * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.hC = new THREE.InstancedBufferAttribute(new Float32Array(NH * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.hD = new THREE.InstancedBufferAttribute(new Float32Array(NH * 3), 3).setUsage(THREE.DynamicDrawUsage);
    quad.setAttribute('aP', this.hP); quad.setAttribute('aC', this.hC); quad.setAttribute('aD', this.hD);
    quad.instanceCount = 0;
    this.hMat = new THREE.ShaderMaterial({ vertexShader: HALO_V, fragmentShader: HALO_F, uniforms: { uPx: { value: 0.002 } },
      transparent: true, depthWrite: false, ...ADITIVO, fog: false });
    this.halos = new THREE.Mesh(quad, this.hMat);
    this.halos.frustumCulled = false; this.halos.renderOrder = 8; this.halos.visible = false;
    this.halos.userData.compilar = true;          // (world.compila lo compila aunque esté oculto)
    this.group.add(this.halos);
    this.NH = NH;
    // estelas: nEstelas coches x 2 pilotos x NP puntos x 2 vértices
    const NE = Math.max(1, this.nEstelas * 2);
    const nv = NE * NP * 2;
    const g = new THREE.BufferGeometry();
    this.eP = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.eE = new THREE.BufferAttribute(new Float32Array(nv * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.eT = new THREE.BufferAttribute(new Float32Array(nv * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.eP); g.setAttribute('aE', this.eE); g.setAttribute('aT', this.eT);
    const idx = [];
    for (let s = 0; s < NE; s++) for (let i = 0; i < NP - 1; i++) { const a = (s * NP + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    g.setIndex(idx);
    this.eMat = new THREE.ShaderMaterial({ vertexShader: ESTELA_V, fragmentShader: ESTELA_F, uniforms: { uCol: { value: new THREE.Color(1.0, 0.04, 0.02) } },
      transparent: true, depthWrite: false, ...ADITIVO, side: THREE.DoubleSide, fog: false });
    this.estelas = new THREE.Mesh(g, this.eMat);
    this.estelas.frustumCulled = false; this.estelas.renderOrder = 7; this.estelas.visible = false;
    this.estelas.userData.compilar = true;
    this.group.add(this.estelas);
    this.NE = NE;
    this.hist = new Map();        // modelo -> { pts: [[x,y,z,brillo] x NP por piloto], t }
    this.vistos = new WeakSet();
    this._luces = []; this._glints = [];
    this._lista = [];
  }

  // los materiales de un coche, con las luces del mundo (farolas, faros de los demás, suelo mojado)
  _prepara(model) {
    if (this.vistos.has(model) || !this.weather) return;
    this.vistos.add(model);
    // (solo los de la carrocería y las ruedas: la cabina, game/cabina.js, tiene su propia luz y no se moja)
    const mats = model.mats && model.mats.own ? model.mats.own : [];
    for (const m of mats) if (m && m.isMeshStandardMaterial && !m.transparent && !m.userData.wx) this.weather.patch(m, { porosity: '0.0', occlude: false, key: 'coche' });
  }

  // cada fotograma: coches = [{ model, veh? }], jugador = el modelo que lleva la cámara (o null), dt
  frame(dt, coches, jugador, camera) {
    const W = this.weather;
    if (!W) return;
    const night = W.night, rain = W.rainK, wet = W.wet;
    const objetivo = clamp(Math.max((night - 0.25) / 0.4, (rain - 0.2) / 0.4), 0, 1);
    this.on += (objetivo - this.on) * Math.min(1, dt * 3);
    if (objetivo === 0 && this.on < 0.01) this.on = 0;
    const on = this.on;
    // los materiales de cada coche, en cuanto aparece (también de día: así la noche no los vuelve a compilar)
    for (const c of coches) if (c.model && !c.model.ghost) this._prepara(c.model);
    const luces = this._luces; luces.length = 0;
    const glints = this._glints; glints.length = 0;
    if (on <= 0 || !coches.length) {
      if (this._habia) { W.setCarLights(luces); W.setGlints(glints); this._habia = false; }
      this.halos.visible = false; this.estelas.visible = false;
      return;
    }
    this._habia = true;
    const cam = camera.position;
    // por cercanía a la cámara; el jugador, el primero
    const L = this._lista; L.length = 0;
    for (const c of coches) {
      const m = c.model;
      if (!m || m.ghost || !m.group.visible) continue;
      L.push({ m, v: c.veh || null, d: m === jugador ? -1 : m.group.position.distanceToSquared(cam) });
    }
    L.sort((a, b) => a.d - b.d);
    const H = this.hP.array, C = this.hC.array, D = this.hD.array;
    let nh = 0, focos = 0, rojos = 0;
    const cabeza = new THREE.Color(1.0, 0.9, 0.76);
    const mojado = clamp((wet - 0.15) / 0.5, 0, 1);
    for (let k = 0; k < L.length; k++) {
      const { m, v } = L[k], gp = m.group, d = m.danos || null, spec = m.spec || {};
      gp.updateMatrixWorld();
      const q = gp.quaternion;
      _f.set(1, 0, 0).applyQuaternion(q);
      const heads = m.heads && m.heads.length ? m.heads : [new THREE.Vector3((spec.hl || 2.2) - 0.1, 0.62, -(spec.hw || 0.9) * 0.72), new THREE.Vector3((spec.hl || 2.2) - 0.1, 0.62, (spec.hw || 0.9) * 0.72)];
      const tails = m.tails || [];
      const gy = this.world.heightAt(gp.position.x, gp.position.z);
      const freno = m.brakeOn === true;
      const esJ = m === jugador;
      // el reflejo de una luz en el asfalto solo se ve desde donde alumbra: los faros, desde delante; los pilotos, desde detrás
      _q.subVectors(cam, gp.position); const dc = Math.hypot(_q.x, _q.z) || 1, fc = (_q.x * _f.x + _q.z * _f.z) / dc;
      const verH = THREE.MathUtils.smoothstep(fc, -0.1, 0.4), verT = THREE.MathUtils.smoothstep(-fc, -0.1, 0.4);
      // faros
      let fx = 0, fy = 0, fz = 0, nf = 0;
      for (let i = 0; i < heads.length && i < 4; i++) {
        const lado = heads[i].z < 0 ? 0 : 1;
        if (d && d.farosRotos && d.farosRotos[lado]) continue;
        _p.copy(heads[i]).applyMatrix4(gp.matrixWorld);
        fx += _p.x; fy += _p.y; fz += _p.z; nf++;
        if (esJ && focos < this.nFocos) {
          // el faro del jugador, uno a uno: un poco hacia abajo y hacia su lado
          _v.copy(_f).addScaledVector(_q.set(0, 1, 0), -0.035).normalize();
          luces.push({ x: _p.x, y: _p.y, z: _p.z, dx: _v.x, dy: _v.y, dz: _v.z, r: 700 * on * cabeza.r, g: 700 * on * cabeza.g, b: 700 * on * cabeza.b, range: 95, kind: 0, spread: 0.36 });
          focos++;
        }
        if (nh < this.NH) {
          H.set([_p.x, _p.y, _p.z, 0.16], nh * 4); C.set([cabeza.r, cabeza.g, cabeza.b, 5 * on], nh * 4); D.set([_f.x, _f.y, _f.z], nh * 3); nh++;
        }
        if (mojado > 0 && verH > 0 && glints.length < 40) glints.push({ x: _p.x, y: _p.y, z: _p.z, gy, r: cabeza.r * 0.6 * on * verH, g: cabeza.g * 0.6 * on * verH, b: cabeza.b * 0.6 * on * verH, size: 0.18, len: 0.7 });
      }
      if (!esJ && nf && focos + 1 <= this.nFocos) {
        // un rival: sus dos faros como un solo foco, más ancho
        _v.copy(_f).addScaledVector(_q.set(0, 1, 0), -0.035).normalize();
        const k2 = nf / 2;
        luces.push({ x: fx / nf, y: fy / nf, z: fz / nf, dx: _v.x, dy: _v.y, dz: _v.z, r: 900 * k2 * on * cabeza.r, g: 900 * k2 * on * cabeza.g, b: 900 * k2 * on * cabeza.b, range: 75, kind: 0, spread: 0.46 });
        focos++;
      }
      // pilotos (y el freno, más fuerte)
      let tx = 0, ty = 0, tz = 0, nt = 0;
      const rojo = freno ? 3.2 : 1;
      for (let i = 0; i < tails.length && i < 4; i++) {
        const lado = tails[i].z < 0 ? 0 : 1;
        if (d && d.pilotosRotos && d.pilotosRotos[lado]) continue;
        _p.copy(tails[i]).applyMatrix4(gp.matrixWorld);
        tx += _p.x; ty += _p.y; tz += _p.z; nt++;
        if (nh < this.NH) {
          H.set([_p.x, _p.y, _p.z, 0.12], nh * 4); C.set([1.0, 0.05, 0.02, 2.2 * rojo * on], nh * 4); D.set([-_f.x, -_f.y, -_f.z], nh * 3); nh++;
        }
        if (mojado > 0 && verT > 0 && glints.length < 44) glints.push({ x: _p.x, y: _p.y, z: _p.z, gy, r: 0.5 * rojo * on * verT, g: 0.02 * on * verT, b: 0.01 * on * verT, size: 0.14, len: 0.6 });
      }
      if (nt && rojos < (Q.tier === 'low' ? 1 : 2) && luces.length < 12) {
        _p.set(tx / nt, ty / nt, tz / nt).addScaledVector(_f, -0.15);
        luces.push({ x: _p.x, y: _p.y, z: _p.z, dx: -_f.x, dy: 0, dz: -_f.z, r: 1.6 * rojo * on, g: 0.05 * rojo * on, b: 0.02 * on, range: 7, kind: 1 });
        rojos++;
      }
      // estelas de los pilotos
      // (el coche que lleva la cámara, no: su estela pasaría por debajo de ella)
      if (k < this.nEstelas && nt && !esJ) this._estela(m, tails, d, gp, v, freno, dt);
    }
    W.setCarLights(luces.slice(0, 12));
    W.setGlints(glints);
    this.hP.needsUpdate = true; this.hC.needsUpdate = true; this.hD.needsUpdate = true;
    this.halos.geometry.instanceCount = nh; this.halos.visible = nh > 0;
    const el = this.renderer && this.renderer.domElement;
    this.hMat.uniforms.uPx.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov || 50) / 2) / ((el && el.height) || 720);
    // (las estelas son cosa de la noche; de día, con lluvia, apenas)
    this._pintaEstelas(L, on, night + 0.22 * rain * (1 - night));
  }

  // la estela de cada piloto: los últimos puntos por donde ha pasado (uno cada 1/60 s, como mucho)
  _estela(m, tails, d, gp, v, freno, dt) {
    let h = this.hist.get(m);
    if (!h) { h = { pts: [[], []], acc: 0, sp: 0 }; this.hist.set(m, h); }
    h.vivo = true;
    h.acc += dt;
    const nuevo = h.acc >= 1 / 60;
    if (nuevo) h.acc = 0;
    // (la velocidad, de cómo se mueve el modelo: así vale igual en carrera, en la repetición y con los rivales en línea)
    const gx = gp.position.x, gz = gp.position.z;
    if (h.gx !== undefined && dt > 0) { const u = Math.hypot(gx - h.gx, gz - h.gz) / dt; h.sp += ((u > 120 ? h.sp : u) - h.sp) * Math.min(1, dt * 8); }
    h.gx = gx; h.gz = gz;
    const sp = h.sp;
    for (let s = 0; s < 2; s++) {
      const t = tails[s] || tails[0], pts = h.pts[s];
      const lado = t.z < 0 ? 0 : 1;
      const roto = d && d.pilotosRotos && d.pilotosRotos[lado];
      _p.copy(t).applyMatrix4(gp.matrixWorld);
      const brillo = roto ? 0 : clamp((sp - 12) / 25, 0, 1) * (freno ? 2.4 : 1);
      // (un salto: reinicio en pista, la repetición yendo hacia atrás): la estela empieza de nuevo
      if (pts.length && (pts[0][0] - _p.x) ** 2 + (pts[0][2] - _p.z) ** 2 > 64) pts.length = 0;
      if (nuevo || !pts.length) { pts.unshift([_p.x, _p.y, _p.z, brillo]); if (pts.length > NP) pts.length = NP; }
      else { const p0 = pts[0]; p0[0] = _p.x; p0[1] = _p.y; p0[2] = _p.z; p0[3] = brillo; }
    }
  }

  _pintaEstelas(L, on, k) {
    const P = this.eP.array, E = this.eE.array, T = this.eT.array;
    let s = 0, algo = false;
    for (const [m, h] of this.hist) { if (!h.vivo) this.hist.delete(m); }
    for (let c = 0; c < L.length && c < this.nEstelas; c++) {
      const h = this.hist.get(L[c].m);
      if (!h) continue;
      for (let lado = 0; lado < 2 && s < this.NE; lado++, s++) {
        const pts = h.pts[lado];
        for (let i = 0; i < NP; i++) {
          const p = pts[Math.min(i, pts.length - 1)] || [0, -1e4, 0, 0], q = pts[Math.min(i + 1, pts.length - 1)] || p;
          let tx = p[0] - q[0], ty = p[1] - q[1], tz = p[2] - q[2];
          const l = Math.hypot(tx, ty, tz);
          if (l < 1e-4) { tx = 1; ty = 0; tz = 0; } else { tx /= l; ty /= l; tz /= l; }
          const b = i < pts.length ? p[3] * on * k * 0.45 : 0;
          if (b > 0) algo = true;
          for (let e = 0; e < 2; e++) {
            const o = ((s * NP + i) * 2 + e);
            P[o * 3] = p[0]; P[o * 3 + 1] = p[1]; P[o * 3 + 2] = p[2];
            E[o * 4] = e ? 1 : -1; E[o * 4 + 1] = i / (NP - 1); E[o * 4 + 2] = b; E[o * 4 + 3] = 0.05;
            T[o * 3] = tx; T[o * 3 + 1] = ty; T[o * 3 + 2] = tz;
          }
        }
      }
      h.vivo = false;
    }
    for (const h of this.hist.values()) h.vivo = false;
    // lo que sobra, apagado
    for (let r = s; r < this.NE; r++) for (let i = 0; i < NP * 2; i++) E[((r * NP) * 2 + i) * 4 + 2] = 0;
    this.eP.needsUpdate = true; this.eE.needsUpdate = true; this.eT.needsUpdate = true;
    this.estelas.visible = algo && this.nEstelas > 0;
  }

  apaga() {
    if (this.weather) { this.weather.setCarLights([]); this.weather.setGlints([]); }
    this.halos.visible = false; this.estelas.visible = false; this.hist.clear(); this.on = 0;
  }

  dispose() {
    this.apaga();
    this.group.removeFromParent();
    this.halos.geometry.dispose(); this.hMat.dispose(); this.estelas.geometry.dispose(); this.eMat.dispose();
  }
}
