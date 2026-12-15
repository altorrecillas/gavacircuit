// Gavà abierta · la guía: la ruta pintada en el asfalto delante del coche, como la de un navegador: una cinta por el
// carril de la derecha con cheurones que avanzan hacia donde hay que ir, que nace un poco por delante del coche y se
// apaga a lo lejos. Una sola malla con sitio fijo (no se crea nada al moverse): se rellena con los puntos de la ruta
// (libre/red.js: Ruta) desde donde va el coche cada vez que avanza un tramo.
//   const g = new Guia(world, scene);  g.pon(ruta, color);  g.frame(dt, veh);  g.quita();  g.dispose();
import * as THREE from 'three';

const N = 150;               // puntos de la cinta (cada 3 m de la ruta: unos 450 m por delante)
const ANCHO = 1.35;          // m (medio ancho)
const ALTO = 0.07;           // m sobre el asfalto

const VS = /* glsl */`
attribute float aS;
varying vec2 vUv; varying float vS;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vUv = uv; vS = aS;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  #include <logdepthbuf_vertex>
}`;
const FS = /* glsl */`
uniform vec3 uColor; uniform float uTime, uK, uS0, uS1;
varying vec2 vUv; varying float vS;
#include <common>
#include <logdepthbuf_pars_fragment>
void main() {
  #include <logdepthbuf_fragment>
  float u = abs(vUv.x - 0.5) * 2.0;                    // 0 en el centro, 1 en el borde
  // cheurones que avanzan (uno cada 4,5 m), con el borde de la cinta marcado
  float f = fract((vS - u * 1.4) / 4.5 - uTime * 1.6);
  float chev = smoothstep(0.0, 0.08, f) * (1.0 - smoothstep(0.34, 0.46, f));
  float borde = smoothstep(0.72, 0.86, u) * (1.0 - smoothstep(0.93, 1.0, u));
  float a = max(chev * (1.0 - smoothstep(0.78, 0.9, u)) * 0.85, borde * 0.7) + 0.12 * (1.0 - u);
  // nace a unos metros del coche y se apaga a lo lejos
  a *= smoothstep(uS0 + 3.0, uS0 + 12.0, vS) * (1.0 - smoothstep(uS1 - 90.0, uS1, vS));
  if (a < 0.01) discard;
  gl_FragColor = vec4(uColor * uK * (0.7 + 0.6 * chev), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Guia {
  constructor(world, scene) {
    this.world = world; this.scene = scene;
    this.ruta = null; this.i0 = -1;
    const g = this.geo = new THREE.BufferGeometry();
    this.pos = new Float32Array(N * 2 * 3); this.sA = new Float32Array(N * 2);
    const uv = new Float32Array(N * 2 * 2), idx = [];
    for (let i = 0; i < N; i++) { uv[i * 4] = 0; uv[i * 4 + 1] = 0; uv[i * 4 + 2] = 1; uv[i * 4 + 3] = 0; if (i < N - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aS', new THREE.BufferAttribute(this.sA, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      uniforms: { uColor: { value: new THREE.Color(0xf2b33d) }, uTime: { value: 0 }, uK: { value: 1 }, uS0: { value: 0 }, uS1: { value: 1e9 } },
    });
    this.mesh = new THREE.Mesh(g, this.mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 2; this.mesh.visible = false; this.mesh.name = 'guia';
    this.mesh.userData.compilar = true;          // (world.compila: el sombreador, de antemano aunque no se vea)
    scene.add(this.mesh);
    this._av = { i: 0, s: 0, d: 0 };
  }
  pon(ruta, color = 0xf2b33d) {
    this.ruta = ruta; this.i0 = -1;
    this.mat.uniforms.uColor.value.setHex(color);
    this.mesh.visible = !!ruta;
  }
  quita() { this.ruta = null; this.mesh.visible = false; this.geo.setDrawRange(0, 0); }

  frame(dt, veh) {
    const R = this.ruta;
    if (!R) return;
    const U = this.mat.uniforms;
    U.uTime.value += dt;
    // brillo constante en pantalla, la exposición sea la que sea (de noche la imagen se aclara mucho)
    const r = this.world.autoExp && this.world.atmo ? Math.max(0.25, this.world.atmo.exposure * this.world.autoExp.scale) : 1;
    U.uK.value = 1.25 / r;
    const av = R.avance(veh.pos.x, veh.pos.z, this._av);
    U.uS0.value = av.s;
    const i0 = Math.max(0, av.i - 1);
    if (i0 === this.i0) return;
    this.i0 = i0;
    const n = Math.min(N, R.n - i0);
    const P = this.pos, S = this.sA, gx = R.gx, gz = R.gz, w = this.world;
    for (let k = 0; k < n; k++) {
      const i = i0 + k, a = Math.max(0, i - 1), b = Math.min(R.n - 1, i + 1);
      let tx = gx[b] - gx[a], tz = gz[b] - gz[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const lx = tz * ANCHO, lz = -tx * ANCHO, x = gx[i], z = gz[i];
      const xa = x + lx, za = z + lz, xb = x - lx, zb = z - lz;
      P[k * 6] = xa; P[k * 6 + 1] = w.heightAt(xa, za) + ALTO; P[k * 6 + 2] = za;
      P[k * 6 + 3] = xb; P[k * 6 + 4] = w.heightAt(xb, zb) + ALTO; P[k * 6 + 5] = zb;
      S[k * 2] = S[k * 2 + 1] = R.s[i];
    }
    U.uS1.value = n > 1 ? R.s[i0 + n - 1] + (i0 + n >= R.n ? 90 : 0) : av.s;
    const p = this.geo.attributes.position, s = this.geo.attributes.aS;
    p.needsUpdate = true; s.needsUpdate = true;
    p.clearUpdateRanges(); s.clearUpdateRanges();
    p.addUpdateRange(0, n * 6); s.addUpdateRange(0, n * 2);
    this.geo.setDrawRange(0, Math.max(0, n - 1) * 6);
  }
  dispose() { this.scene.remove(this.mesh); this.geo.dispose(); this.mat.dispose(); }
}
