// El tiempo de cada carrera: la hora (también de noche) y el clima (despejado, lluvia o al azar), sobre el tiempo del
// mapa (world/weather.js, del motor de Gavá City: cielo de noche, farolas, ventanas encendidas, suelo mojado y
// charcos, cortina de lluvia, rayos). Aquí va lo que es del juego:
//   · qué tiempo hace: el de los ajustes o el de la prueba (el campeonato pasa { hora, clima } a play()). «Al azar»
//     se decide al salir a la pista, y al reiniciar la carrera se repite el mismo;
//   · las luces de los coches (game/luces.js) y el agua que levantan las ruedas;
//   · las gotas en el objetivo de la cámara y, desde dentro, en el parabrisas, con su limpia (game/post.js);
//   · el sonido: la lluvia, los neumáticos en mojado, los truenos (game/audio/lluvia.js);
//   · con lluvia los neumáticos agarran menos (veh.gripMul) y los rivales lo saben: frenan antes y van más despacio
//     por las curvas (su velocidad de paso, multiplicada por √agarre).
// La presentación de la carrera y la repetición tienen el mismo tiempo: es del mundo, no de la sesión.
//   const clima = new Clima(g);
//   clima.pon({ hora, clima }, instantaneo)        // al arrancar, al cambiarlo en los menús, al salir a la pista
//   clima.frame(dt, { coches, jugador, dentro, carrera })   // cada fotograma, antes de world.update
import * as THREE from 'three';
import { Q } from '../core/quality.js';
import { registrar } from './extras.js';
import { Luces } from './luces.js';
import { weatherUniforms, WX_NL } from '../world/weather.js';

// la posición del sol de cada hora (elevación, acimut en grados); de noche, la del anochecer (el cielo es el de noche)
export const HORAS_SOL = { manana: [30, 105], mediodia: [56, 172], tarde: [20, 246], atardecer: [9, 262], noche: [9, 262] };
export const CLIMAS = [{ v: 'despejado', t: 'Despejado' }, { v: 'lluvia', t: 'Lluvia' }, { v: 'azar', t: 'Al azar' }];
export const AGARRE_LLUVIA = 0.82;
const PROB_LLUVIA = 0.35;             // «Al azar»: lo que llueve en Gavà… algo más, que es un juego

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// los limpias de cada coche, en fracciones de una imagen 16:9 (x desde la izquierda, y desde abajo): pivote del brazo
// izquierdo, del derecho, altura de los pivotes (bajo el borde del parabrisas, tapados por el salpicadero) y largo del
// brazo (en alto de imagen). Medidos en la vista interior de cada coche para que ningún brazo pase por las ventanillas,
// tampoco en lo más alto del barrido; el Marina, con el asiento en el centro y el parabrisas estrecho, lleva uno solo
const LIMPIAS = {
  urbano: [0.47, 0.84, 0.37, 0.47],
  garraf: [0.44, 0.80, 0.37, 0.47],
  rambla: [0.50, 0.85, 0.38, 0.46],
  marina: [0.43, 0.43, 0.37, 0.30],
};
export const resuelveClima = (c) => (c === 'lluvia' ? 'lluvia' : c === 'azar' ? (Math.random() < PROB_LLUVIA ? 'lluvia' : 'despejado') : 'despejado');

let activo = null;                    // el Clima del juego (para el complemento de la sesión)

// ---- el agua que levantan las ruedas: nubes de puntos, iluminadas como la lluvia (cielo, farolas y faros)
const ROCIO_V = /* glsl */`
attribute vec4 aD;            // x: tamaño (m), y: opacidad, z: giro
uniform float uScale; uniform vec3 uAmb;
uniform sampler2D uLampMap; uniform vec4 uLampInfo;
uniform vec4 uCarLP[${WX_NL}]; uniform vec4 uCarLD[${WX_NL}]; uniform vec4 uCarLC[${WX_NL}]; uniform int uCarLN;
varying float vA; varying float vR; varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(uScale * aD.x / max(0.1, -mv.z), 360.0);
  // (pegado a la cámara se apaga: una nube a un palmo del objetivo taparía media imagen)
  vA = aD.y * smoothstep(1.5, 5.0, -mv.z); vR = aD.z;
  vec3 col = uAmb;
  vec2 luv = (position.xz - uLampInfo.xy) * uLampInfo.z;
  if (uLampInfo.w > 0.0 && all(greaterThan(luv, vec2(0.0))) && all(lessThan(luv, vec2(1.0)))) col += textureLod(uLampMap, luv, 0.0).rgb * uLampInfo.w * 0.35;
  // los faros de detrás, a través del agua (la niebla que levanta el de delante se enciende)
  for (int i = 0; i < ${WX_NL}; i++) {
    if (i >= uCarLN) break;
    vec4 P = uCarLP[i], D = uCarLD[i];
    if (D.w > 1.5) continue;
    vec3 d = position - P.xyz; float d2 = dot(d, d); float z = dot(d, D.xyz);
    if (z <= 0.05 || d2 > P.w * P.w) continue;
    // (al cuadrado a mano: pow() de un número negativo no está definido, y en algunas gráficas no da un número)
    float lat = dot(d, normalize(vec3(-D.z, 0.0, D.x))) / z, an = uCarLC[i].w;
    float beam = D.w < 0.5 ? exp(-lat * lat / (an * an * 2.0)) : 1.0;
    col += uCarLC[i].rgb * beam * 0.006 / (d2 + 2.0);
  }
  vCol = col;
  if (aD.y <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
}`;
const ROCIO_F = /* glsl */`
varying float vA; varying float vR; varying vec3 vCol;
void main() {
  vec2 p = gl_PointCoord - 0.5;
  float c = cos(vR), s = sin(vR); p = vec2(p.x * c - p.y * s, p.x * s + p.y * c);
  float d = length(p) * 2.0;
  float n = sin(p.x * 19.0 + vR * 3.0) * sin(p.y * 15.0 - vR * 2.0) * 0.14;
  float a = smoothstep(1.0, 0.2 + n, d) * vA;
  if (a < 0.003) discard;
  gl_FragColor = vec4(vCol, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

class Rocio {
  constructor(n) {
    this.n = n; this.head = 0; this.alive = 0;
    this.pos = new Float32Array(n * 3); this.data = new Float32Array(n * 4); this.vel = new Float32Array(n * 3);
    this.life = new Float32Array(n); this.age = new Float32Array(n).fill(1e9); this.s0 = new Float32Array(n); this.a0 = new Float32Array(n);
    const g = this.geo = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aD', new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage));
    const U = weatherUniforms;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: ROCIO_V, fragmentShader: ROCIO_F, transparent: true, depthWrite: false,
      uniforms: { uScale: { value: 600 }, uAmb: { value: new THREE.Vector3(0.5, 0.5, 0.5) }, uLampMap: U.uLampMap, uLampInfo: U.uLampInfo, uCarLP: U.uCarLP, uCarLD: U.uCarLD, uCarLC: U.uCarLC, uCarLN: U.uCarLN },
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false; this.points.renderOrder = 6; this.points.visible = false;
    this.points.userData.compilar = true;
  }
  spawn(x, y, z, vx, vy, vz, life, size, alpha) {
    const i = this.head; this.head = (i + 1) % this.n;
    this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z;
    this.vel[i * 3] = vx; this.vel[i * 3 + 1] = vy; this.vel[i * 3 + 2] = vz;
    this.life[i] = life; this.age[i] = 0; this.s0[i] = size; this.a0[i] = alpha;
    this.data[i * 4 + 2] = Math.random() * 6.28;
  }
  update(dt) {
    const { n, pos, vel, data, age, life } = this;
    let alive = 0;
    const d = Math.exp(-2.4 * dt);
    for (let i = 0; i < n; i++) {
      if (age[i] >= life[i]) { if (data[i * 4 + 1] !== 0) data[i * 4 + 1] = 0; continue; }
      age[i] += dt; alive++;
      const k = Math.min(1, age[i] / life[i]);
      vel[i * 3] *= d; vel[i * 3 + 2] *= d; vel[i * 3 + 1] = vel[i * 3 + 1] * d - 2.5 * dt;
      pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
      data[i * 4] = this.s0[i] * (1 + 3.2 * k);
      data[i * 4 + 1] = k >= 1 ? 0 : this.a0[i] * (k < 0.1 ? k / 0.1 : 1 - (k - 0.1) / 0.9);
      data[i * 4 + 2] += dt * 0.6;
    }
    if (alive || this.alive) { this.geo.attributes.position.needsUpdate = true; this.geo.attributes.aD.needsUpdate = true; }
    this.alive = alive; this.points.visible = alive > 0;
  }
  clear() { this.age.fill(1e9); this.data.fill(0); this.alive = 0; this.points.visible = false; }
}

const _w = new THREE.Vector3(), _f = new THREE.Vector3(), _r = new THREE.Vector3();

export class Clima {
  constructor(g) {
    this.g = g; this.world = g.world; this.weather = g.world.weather || null;
    this.hora = 'tarde'; this.clima = 'despejado';
    this.luces = this.weather ? new Luces(g.scene, g.world, g.renderer) : null;
    // el agua de las ruedas: en calidad baja, sin
    const nR = { low: 0, medium: 700, high: 1400, ultra: 1600 }[Q.tier] ?? 700;
    this.rocio = nR && this.weather ? new Rocio(nR) : null;
    if (this.rocio) g.scene.add(this.rocio.points);
    this.coches = new Map();            // modelo -> { x, z, acc } (para la velocidad y el ritmo del rocío)
    this.lente = 0; this.vidrio = 0; this.fase = 0; this.limpiaOn = false; this.t = 0; this.corre = 0;
    this._sonido = -1;
    if (this.weather) this.weather.onLightning = (retardo, fuerza) => { if (g.audio && g.audio.trueno) g.audio.trueno(retardo, fuerza); };
    activo = this;
  }
  get noche() { return this.weather ? this.weather.night : 0; }
  get lluvia() { return this.weather ? this.weather.rainK : 0; }
  get llueve() { return this.clima === 'lluvia'; }

  // la hora y el clima ('despejado' | 'lluvia'; 'azar' se decide aquí). Devuelve el clima que ha salido
  pon({ hora, clima } = {}, instantaneo = false) {
    if (hora) {
      const s = HORAS_SOL[hora] || HORAS_SOL.tarde;
      if (hora !== this.hora || instantaneo) this.world.setSun(s[0], s[1]);
      this.hora = hora;
    }
    if (clima) this.clima = resuelveClima(clima);
    const rain = this.clima === 'lluvia' ? 1 : 0;
    if (this.weather) this.weather.set({ night: this.hora === 'noche' ? 1 : 0, rain, lightning: rain > 0, instant: instantaneo });
    return this.clima;
  }

  // cada fotograma. o = { coches: [{ model, veh? }], jugador (el modelo que lleva la cámara), dentro (vista interior
  // mirando adelante), carrera (en carrera o en la repetición: gotas en el objetivo) }
  frame(dt, o = {}) {
    const W = this.weather;
    if (!W) return;
    this.t += dt;
    const g = this.g, coches = o.coches || [], cam = g.camera;
    if (this.luces) this.luces.frame(dt, coches, o.jugador || null, cam);
    const rain = W.rainK, wet = W.wet;
    // el rocío de las ruedas
    if (this.rocio) {
      if (wet > 0.2) for (const c of coches) this._rocio(c.model, dt, wet, rain, cam);
      if (this.rocio.alive || wet > 0.2) {
        this.rocio.update(dt);
        const h = g.renderer.domElement.height;
        this.rocio.mat.uniforms.uScale.value = h / (2 * Math.tan(cam.fov * Math.PI / 360));
        const at = this.world.atmo, k = at && at.hemi ? at.hemi.intensity * 0.7 : 0.2;
        this.rocio.mat.uniforms.uAmb.value.set(0.8 * k + W.flash * 0.6, 0.82 * k + W.flash * 0.6, 0.86 * k + W.flash * 0.7);
      }
    }
    // gotas en el cristal: en el objetivo (desde fuera, en carrera) o en el parabrisas (desde dentro, con el limpia)
    const post = g.post, ae = this.world.autoExp;
    // el suelo mojado dice en su alfa cuánto espeja, para los reflejos del posproceso (sin posproceso, nada)
    W.reflOut = !!(post && post.enabled && W.wet > 0.02);
    const dentro = !!o.dentro && !!(ae && ae.window);
    const kl = Math.min(1, dt * 1.5);
    this.lente += ((o.carrera && !dentro ? rain * 0.9 : 0) - this.lente) * kl;
    this.vidrio = dentro ? rain : 0;                        // (al cambiar de cámara se cambia de golpe: fuera no hay parabrisas)
    if (this.lente < 0.002) this.lente = 0;
    if (this.vidrio < 0.002) this.vidrio = 0;
    // el limpia: en marcha mientras llueve (y hasta acabar el barrido)
    const fase0 = this.fase;
    if (rain > 0.1 || (this.fase > 0.02 && this.fase < 0.98)) this.fase = (this.fase + dt / 1.5) % 1;
    if (dentro && g.audio && g.audio.limpia && ((fase0 < 0.5 && this.fase >= 0.5) || this.fase < fase0)) g.audio.limpia();
    if (post && post.lluvia) {
      const L = post.lluvia;
      L.lente = this.lente; L.vidrio = this.vidrio; L.t = this.t % 1000; L.fase = this.fase;
      // las gotas del cristal corren con la marcha (desde unos 30 km/h; del todo a 130)
      let v = 0;
      for (const c of coches) if (c.model === o.jugador && c.veh) { v = Math.abs(c.veh.speed || 0); break; }
      this.corre += (clamp((v - 8) / 28, 0, 1) - this.corre) * Math.min(1, dt * 2);
      L.corre = this.corre;
      // los reflejos largos de las luces en el suelo mojado (en el posproceso): más de noche
      L.reflejo = W.wet * (0.7 + 1.2 * W.night);
      if (dentro) {
        const w = ae.window;
        L.rect.set(w[0], w[1], w[2], w[3]);
        // (con otra proporción que 16:9 el parabrisas ocupa otra fracción del ancho, como la ventana del fotómetro)
        const lp = LIMPIAS[o.jugador && o.jugador.spec && o.jugador.spec.id] || LIMPIAS.urbano;
        const el = g.renderer && g.renderer.domElement, k = el && el.height ? (16 / 9) / (el.width / el.height) : 1;
        L.limpia.set(0.5 + (lp[0] - 0.5) * k, 0.5 + (lp[1] - 0.5) * k, lp[2], lp[3]);
      }
    }
    // el sonido: lluvia y suelo (solo cuando cambia de verdad)
    if (g.audio && g.audio.tiempo) {
      const s = Math.round(rain * 50) + Math.round(wet * 50) * 100;
      if (s !== this._sonido) { this._sonido = s; g.audio.tiempo(rain, wet); }
    }
  }

  // el agua que levanta un coche: tras cada rueda que pisa el suelo, según lo deprisa que va y lo mojado que está
  _rocio(m, dt, wet, rain, cam) {
    if (!m || m.ghost || !m.group.visible || !m.wheels) return;
    const gp = m.group.position;
    let st = this.coches.get(m);
    if (!st) { st = { x: gp.x, y: gp.y, z: gp.z, acc: [0, 0, 0, 0], vx: 0, vz: 0 }; this.coches.set(m, st); }
    if (dt <= 0) return;
    const vx = (gp.x - st.x) / dt, vz = (gp.z - st.z) / dt;
    st.x = gp.x; st.y = gp.y; st.z = gp.z;
    if (vx * vx + vz * vz > 120 * 120) { st.vx = 0; st.vz = 0; return; }        // (un salto: reinicio, repetición)
    st.vx += (vx - st.vx) * Math.min(1, dt * 10); st.vz += (vz - st.vz) * Math.min(1, dt * 10);
    const sp = Math.hypot(st.vx, st.vz);
    if (sp < 4) return;
    const d2 = gp.distanceToSquared(cam.position);
    if (d2 > 110 * 110) return;
    const lejos = d2 > 45 * 45;
    const k = clamp((sp - 4) / 32, 0, 1) * clamp((wet - 0.2) / 0.5, 0, 1);
    const q = m.group.quaternion, s = m.spec || {};
    _f.set(1, 0, 0).applyQuaternion(q); _r.set(0, 0, 1).applyQuaternion(q);
    const R = this.rocio, wr = s.wheelR || 0.33;
    for (let i = 0; i < 4; i++) {
      const wh = m.wheels[i];
      if (!wh || (lejos && i < 2)) continue;
      const rate = k * (i < 2 ? 14 : 46) * (lejos ? 0.5 : 1);
      st.acc[i] += rate * dt;
      if (st.acc[i] < 1) continue;
      wh.pivot.getWorldPosition(_w);
      const gy = _w.y - wr, lado = wh.right ? 1 : -1;
      while (st.acc[i] >= 1) {
        st.acc[i] -= 1;
        const j = () => Math.random() - 0.5;
        const up = 0.6 + Math.random() * 1.6;
        const back = -(1.2 + Math.random() * 2.2), side = lado * (0.4 + Math.random() * 1.2);
        R.spawn(_w.x - _f.x * wr * 0.9 + j() * 0.2, gy + 0.12, _w.z - _f.z * wr * 0.9 + j() * 0.2,
          st.vx * 0.62 + _f.x * back + _r.x * side, up, st.vz * 0.62 + _f.z * back + _r.z * side,
          0.45 + Math.random() * 0.5, 0.3 + Math.random() * 0.2, (0.02 + 0.045 * k) * (0.7 + 0.3 * rain));
      }
    }
  }

  // al cerrar la sesión: fuera las luces y el rocío de sus coches
  limpiar() {
    this.coches.clear();
    if (this.rocio) this.rocio.clear();
    if (this.luces) this.luces.apaga();
  }
}

// en la carrera: con lluvia, menos agarre para todos, y los rivales (y el piloto automático) lo tienen en cuenta
registrar((s) => {
  if (!activo || !activo.llueve) return null;
  return {
    montar() {
      const k = Math.sqrt(AGARRE_LLUVIA);
      for (const e of s.entries || []) {
        if (e.veh) e.veh.gripMul = AGARRE_LLUVIA;
        if (e.driver && e.driver.v) { const v = e.driver.v; for (let i = 0; i < v.length; i++) v[i] *= k; }
      }
      if (s.auto && s.auto.v) { const v = s.auto.v; for (let i = 0; i < v.length; i++) v[i] *= k; }
    },
    dispose() { if (activo) activo.limpiar(); },
  };
});
