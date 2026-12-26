// Gavà abierta · las balizas de las pruebas: una columna de luz en la salida de cada una (se ve desde lejos, por encima
// de los edificios, y de noche), con bandas que suben, del color de su tipo; en el suelo, el círculo donde se empieza
// (o el anillo de la zona de derrape), con un pulso. Durante una prueba, la de la llegada (blanca y ámbar) y las demás
// en tenue. Lejos, la columna se ensancha para no quedarse en menos de un píxel.
// Una malla instanciada para todas las columnas y otra, ya en su sitio y pegada al suelo, para todos los círculos.
//   const b = new Balizas(world, scene, pruebas);  b.frame(dt, camera, activa);  b.llegada(x, z) / b.llegada(null)
import * as THREE from 'three';
import { ADITIVO } from '../../render/mezcla.js';

export const COLOR_TIPO = { ruta: 0xf2b33d, derrape: 0xb05cff, radar: 0x19c8ff, guia: 0x7fe3ff, llegada: 0xfff3d6 };
const ALTURA = 150;

const VS_COL = /* glsl */`
attribute vec3 aColor; attribute float aK;
uniform float uTime;
varying vec3 vCol; varying float vK, vY, vF;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vCol = aColor; vK = aK; vY = position.y / ${ALTURA.toFixed(1)};
  vec4 base = modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  float d = distance(base.xz, cameraPosition.xz);
  float ancho = clamp(d / 260.0, 1.0, 7.0);
  vec4 wp = modelMatrix * instanceMatrix * vec4(position.x * ancho, position.y, position.z * ancho, 1.0);
  // de frente (el centro de la columna) más luz que por los bordes
  vec3 n = normalize(mat3(modelMatrix * instanceMatrix) * vec3(position.x, 0.0, position.z));
  vec3 v = normalize(cameraPosition - wp.xyz);
  vF = pow(abs(dot(n, v)), 1.6);
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`;
const FS_COL = /* glsl */`
uniform float uTime, uK;
varying vec3 vCol; varying float vK, vY, vF;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float bandas = 0.55 + 0.45 * smoothstep(0.35, 0.5, fract(vY * 18.0 - uTime * 0.55));
  float a = vK * vF * (1.0 - smoothstep(0.05, 1.0, vY)) * (0.35 + 0.65 * (1.0 - vY)) * bandas;
  a += vK * vF * 0.9 * (1.0 - smoothstep(0.0, 0.04, vY));           // el pie, más fuerte
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol * uK * a, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
const VS_ARO = /* glsl */`
attribute vec3 aColor; attribute float aR; attribute float aI;
varying vec3 vCol; varying float vR, vI;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() { vCol = aColor; vR = aR; vI = aI; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
const FS_ARO = /* glsl */`
uniform float uTime, uK; uniform float uVis[24];
varying vec3 vCol; varying float vR, vI;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  int i = int(vI + 0.5);
  float vis = 0.0;
  for (int k = 0; k < 24; k++) if (k == i) vis = uVis[k];
  // vR: 0 dentro … 1 en el borde del aro; un pulso que va hacia fuera
  float aro = smoothstep(0.82, 0.9, vR) * (1.0 - smoothstep(0.97, 1.0, vR));
  float pulso = smoothstep(0.0, 0.2, fract(vR * 1.2 - uTime * 0.6)) * (1.0 - smoothstep(0.2, 0.45, fract(vR * 1.2 - uTime * 0.6)));
  float a = vis * (aro * 0.85 + pulso * 0.22 * (1.0 - vR * 0.5) + 0.07);
  if (a < 0.004) discard;
  gl_FragColor = vec4(vCol * uK, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Balizas {
  // pruebas: [{ x, z, tipo, r? }] (las de ruta y derrape); la última columna es la de la llegada
  constructor(world, scene, pruebas) {
    this.world = world; this.scene = scene; this.lista = pruebas.slice(0, 22);
    const n = this.lista.length + 1;
    this.n = n;
    this.group = new THREE.Group(); this.group.name = 'balizas';
    // columnas
    const geo = new THREE.CylinderGeometry(1.1, 1.7, ALTURA, 18, 1, true);
    geo.translate(0, ALTURA / 2, 0);
    this.uCol = { uTime: { value: 0 }, uK: { value: 1 } };
    const mat = this.matCol = new THREE.ShaderMaterial({ vertexShader: VS_COL, fragmentShader: FS_COL, uniforms: this.uCol, transparent: true, depthWrite: false, ...ADITIVO, side: THREE.DoubleSide });
    const col = new THREE.InstancedMesh(geo, mat, n);
    this.aK = new THREE.InstancedBufferAttribute(new Float32Array(n), 1).setUsage(THREE.DynamicDrawUsage);
    const aC = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    geo.setAttribute('aK', this.aK); geo.setAttribute('aColor', aC);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    this.lista.forEach((d, i) => {
      m.makeTranslation(d.x, world.heightAt(d.x, d.z) - 0.5, d.z); col.setMatrixAt(i, m);
      c.setHex(COLOR_TIPO[d.tipo] || 0xffffff); aC.setXYZ(i, c.r, c.g, c.b); this.aK.setX(i, 1);
    });
    c.setHex(COLOR_TIPO.llegada); aC.setXYZ(n - 1, c.r, c.g, c.b); this.aK.setX(n - 1, 0);
    col.setMatrixAt(n - 1, m.makeTranslation(0, -1e4, 0));
    col.frustumCulled = false; col.renderOrder = 3; col.userData.compilar = true;
    this.col = col; this.group.add(col);
    // círculos en el suelo (el de la llegada, aparte: se mueve)
    this.uAro = { uTime: { value: 0 }, uK: { value: 1 }, uVis: { value: new Float32Array(24).fill(1) } };
    this.matAro = new THREE.ShaderMaterial({ vertexShader: VS_ARO, fragmentShader: FS_ARO, uniforms: this.uAro, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    this.aros = new THREE.Mesh(this._aros(this.lista.map((d, i) => ({ x: d.x, z: d.z, r: d.tipo === 'derrape' ? d.r + 3 : 7.5, tipo: d.tipo, i }))), this.matAro);
    this.aros.frustumCulled = false; this.aros.renderOrder = 2;
    this.group.add(this.aros);
    this.aroFin = null;
    this.uAro.uVis.value[23] = 1;
    scene.add(this.group);
    this.fin = null;
  }
  // los anillos pegados al suelo: un disco por baliza (aR de 0 a 1 hacia fuera)
  _aros(L) {
    const w = this.world, pos = [], col = [], r01 = [], ii = [], idx = [], c = new THREE.Color();
    for (const a of L) {
      const SEG = Math.max(40, Math.round(a.r * 2.2)), RAD = [0, 0.35, 0.7, 0.86, 0.94, 1];
      c.setHex(a.tipo === 'llegada' ? COLOR_TIPO.llegada : COLOR_TIPO[a.tipo] || 0xffffff);
      const o = pos.length / 3;
      for (let s = 0; s <= SEG; s++) {
        const t = s / SEG * Math.PI * 2, cx = Math.cos(t), sz = Math.sin(t);
        for (const k of RAD) {
          const x = a.x + cx * a.r * k, z = a.z + sz * a.r * k;
          pos.push(x, w.heightAt(x, z) + 0.06, z); col.push(c.r, c.g, c.b); r01.push(k); ii.push(a.i);
        }
      }
      const M = RAD.length;
      for (let s = 0; s < SEG; s++) for (let k = 0; k < M - 1; k++) {
        const p = o + s * M + k, q = p + M;
        idx.push(p, q, p + 1, p + 1, q, q + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aR', new THREE.Float32BufferAttribute(r01, 1));
    g.setAttribute('aI', new THREE.Float32BufferAttribute(ii, 1));
    g.setIndex(idx);
    return g;
  }
  // la llegada de la prueba en curso (null: sin llegada)
  llegada(x, z, r = 14) {
    if (this.aroFin) { this.group.remove(this.aroFin); this.aroFin.geometry.dispose(); this.aroFin = null; }
    const n = this.n - 1, m = new THREE.Matrix4();
    if (x == null) { this.col.setMatrixAt(n, m.makeTranslation(0, -1e4, 0)); this.aK.setX(n, 0); }
    else {
      this.col.setMatrixAt(n, m.makeTranslation(x, this.world.heightAt(x, z) - 0.5, z)); this.aK.setX(n, 1.25);
      this.aroFin = new THREE.Mesh(this._aros([{ x, z, r, tipo: 'llegada', i: 23 }]), this.matAro);
      this.aroFin.frustumCulled = false; this.aroFin.renderOrder = 2;
      this.group.add(this.aroFin);
    }
    this.col.instanceMatrix.needsUpdate = true; this.aK.needsUpdate = true;
    this.fin = x == null ? null : { x, z };
  }
  frame(dt, cam, activa) {
    this.uCol.uTime.value += dt; this.uAro.uTime.value += dt;
    const w = this.world, r = w.autoExp && w.atmo ? Math.max(0.25, w.atmo.exposure * w.autoExp.scale) : 1;
    // (de día, con el cielo claro, más fuerte; de noche, sin pasarse)
    const noche = w.weather ? w.weather.night : 0;
    this.uCol.uK.value = (1.6 - 0.9 * noche) / r; this.uAro.uK.value = (1.3 - 0.5 * noche) / r;
    // durante una prueba: la suya apagada y las demás tenues; la llegada, encendida
    const V = this.uAro.uVis.value;
    let cambia = false;
    this.lista.forEach((d, i) => {
      const k = !activa ? 1 : d === activa ? (d.tipo === 'derrape' ? 0.9 : 0) : 0.22, ka = !activa ? 1 : d === activa && d.tipo === 'derrape' ? 1 : 0;
      if (this.aK.getX(i) !== k) { this.aK.setX(i, k); cambia = true; }
      V[i] = ka;
    });
    const want = activa && activa.tipo === 'ruta' ? activa : null;
    if ((want ? want.id : null) !== (this._fin ? this._fin.id : null)) { this._fin = want; this.llegada(want ? want.fx : null, want ? want.fz : null); }
    if (cambia) this.aK.needsUpdate = true;
  }
  dispose() {
    this.scene.remove(this.group);
    this.col.geometry.dispose(); this.col.dispose(); this.matCol.dispose();
    this.aros.geometry.dispose(); this.matAro.dispose();
    if (this.aroFin) this.aroFin.geometry.dispose();
  }
}
