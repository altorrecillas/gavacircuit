// El coche que se ve: carrocería, cuatro ruedas que giran, suben y bajan con la suspensión y viran, pinzas de freno
// fijas, alerón móvil (se levanta al frenar fuerte), luces LED que deslumbran (el resplandor lo pone game/post.js),
// pintura metalizada con barniz y escamas, fibra de carbono, cristales tintados que reflejan la calle
// (game/reflejos.js) y la mancha de sombra bajo el coche.
// Los modelos salen de assets/models/racecars.glb (tools/blender/build_racecars.py): por coche,
//   rc_<id>_body_lod0 / _lod1    carrocería (origen en el suelo, en el centro de la batalla; +X delante)
//   rc_<id>_wheel_lod0 / _lod1   rueda izquierda (origen en el buje, eje a lo largo de Z)
//   rc_<id>_caliper_lod0         pinza de la rueda izquierda (origen en el buje; no gira)          [opcional]
//   rc_<id>_wing_lod0            alerón móvil, con el origen en su eje de giro                    [opcional]
// y en los «extras» de la carrocería: faros, pilotos, escapes y el eje del alerón (en metros: [delante, lateral, alto]).
// Si falta el fichero (o un coche), se monta uno de cajas con las mismas medidas: el juego funciona igual.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { FlakesTexture } from 'three/addons/textures/FlakesTexture.js';

const lib = { ready: false, cars: {}, blob: null, uv: false };
// brillo de cada luz (HDR: por encima de ~3 deslumbra con el resplandor)
export const LUZ = { faro: 16, led: 26, piloto: 3.2, freno: 44, frenoOff: 1.0, atras: 12, intermitente: 0.2 };
// la pintura: base metalizada bajo una capa de barniz
export const PINTURA = { metalness: 0.62, roughness: 0.36, clearcoat: 1, clearcoatRoughness: 0.03, escamas: 0.16, repeticion: 14 };

// ---- texturas hechas aquí (nada se descarga)
const tex = {};
function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
function texFlakes() {
  if (tex.flakes) return tex.flakes;
  const t = tex.flakes = new THREE.CanvasTexture(new FlakesTexture(512, 512));
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(PINTURA.repeticion, PINTURA.repeticion); t.anisotropy = 4;
  return t;
}
// sarga de fibra de carbono 2x2: cada mecha con su brillo (clara por un lado, oscura por el otro)
function texCarbon() {
  if (tex.carbon) return tex.carbon;
  const n = 8, px = 16, c = canvas(n * px, n * px), g = c.getContext('2d');
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const warp = ((i + j) >> 1 & 1) === 0, x = i * px, y = j * px;
    const gr = warp ? g.createLinearGradient(x, y, x + px, y) : g.createLinearGradient(x, y, x, y + px);
    const a = warp ? 54 : 30, b = warp ? 20 : 12;
    gr.addColorStop(0, `rgb(${b},${b},${b + 2})`); gr.addColorStop(0.5, `rgb(${a},${a},${a + 3})`); gr.addColorStop(1, `rgb(${b},${b},${b + 2})`);
    g.fillStyle = gr; g.fillRect(x, y, px, px);
  }
  const t = tex.carbon = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(26, 26); t.anisotropy = 8;
  return t;
}
// neumático: u da la vuelta a la rueda, v va de flanco a flanco (banda de rodadura en 0,3–0,7)
function texTyre() {
  if (tex.tyre) return tex.tyre;
  const W = 1024, H = 256, c = canvas(W, H), g = c.getContext('2d');
  g.fillStyle = '#7d7d7d'; g.fillRect(0, 0, W, H);                       // altura media
  const y0 = H * 0.3, y1 = H * 0.7;
  g.fillStyle = '#a2a2a2'; g.fillRect(0, y0, W, y1 - y0);                  // la banda sobresale
  g.fillStyle = '#2a2a2a';
  for (const f of [0.4, 0.5, 0.6]) g.fillRect(0, H * f - 3, W, 6);          // surcos a lo largo
  g.lineWidth = 4; g.strokeStyle = '#333';
  for (let i = 0; i < 48; i++) {                                          // tacos en espiga hacia los hombros
    const x = (i + 0.5) * W / 48;
    g.beginPath(); g.moveTo(x - 9, y0 + 2); g.lineTo(x + 5, H * 0.4 - 4); g.stroke();
    g.beginPath(); g.moveTo(x - 9, y1 - 2); g.lineTo(x + 5, H * 0.6 + 4); g.stroke();
  }
  g.fillStyle = '#bdbdbd'; g.font = 'italic 900 34px Arial, sans-serif'; g.textBaseline = 'middle';
  for (const [y, flip] of [[H * 0.15, false], [H * 0.85, true]]) {         // rótulos de los flancos
    for (let k = 0; k < 4; k++) {
      g.save(); g.translate(k * W / 4 + 20, y); if (flip) { g.translate(216, 0); g.scale(-1, -1); }
      g.fillText(k & 1 ? 'ZR · GARRAF R' : 'GAVÀ SPORT', 0, 0); g.restore();
    }
    g.fillStyle = '#929292'; g.fillRect(0, y + (flip ? -30 : 26), W, 3); g.fillStyle = '#bdbdbd';
  }
  const t = tex.tyre = new THREE.CanvasTexture(c);
  t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
function texPlate(text = 'GAVÀ·GC') {
  const key = 'plate_' + text;
  if (tex[key]) return tex[key];
  const c = canvas(512, 128), g = c.getContext('2d');
  g.fillStyle = '#f3f4f2'; g.fillRect(0, 0, 512, 128);
  g.strokeStyle = '#15171a'; g.lineWidth = 8; g.strokeRect(4, 4, 504, 120);
  g.fillStyle = '#1c3f9e'; g.fillRect(8, 8, 58, 112);
  g.fillStyle = '#ffd400'; g.font = 'bold 30px Arial, sans-serif'; g.textAlign = 'center'; g.fillText('GC', 37, 104);
  g.fillStyle = '#15171a'; g.font = '900 84px "Arial Narrow", Arial, sans-serif'; g.textBaseline = 'middle';
  g.fillText(text.slice(0, 9).toUpperCase(), 287, 68, 410);
  const t = tex[key] = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  return t;
}

// cristal: lo que refleja no se vuelve transparente con él (el reflejo del cielo tapa el interior, como en la calle)
function glassy(m, gain = 1.5) {
  m.premultipliedAlpha = true;
  m.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', `{
  float a0 = diffuseColor.a;
  float sl = clamp( dot( totalSpecular, vec3( 0.3333 ) ) * ${gain.toFixed(2)}, 0.0, 1.0 );
  diffuseColor.a = clamp( a0 + sl * ( 1.0 - a0 ), 0.001, 1.0 );
  outgoingLight = ( ( totalDiffuse + totalEmissiveRadiance ) * a0 + totalSpecular ) / diffuseColor.a;
}
#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'glassy' + gain;
  return m;
}

export function tuneMaterial(m, uv) {
  const n = m.name.replace(/\.\d+$/, '');
  const phys = (o) => { const p = new THREE.MeshPhysicalMaterial(o); p.name = n; return p; };
  const std = (o) => { const p = new THREE.MeshStandardMaterial(o); p.name = n; return p; };
  const glow = (color, emissive, k) => std({ color, emissive, emissiveIntensity: k, roughness: 0.3, metalness: 0 });
  let out;
  if (n === 'paint' || n === 'paint2') {
    out = phys({ color: n === 'paint' ? m.color : 0x0d0e11, metalness: PINTURA.metalness, roughness: PINTURA.roughness, clearcoat: PINTURA.clearcoat, clearcoatRoughness: PINTURA.clearcoatRoughness });
    if (uv) { out.normalMap = texFlakes(); out.normalScale.set(PINTURA.escamas, PINTURA.escamas); }
  } else if (n === 'carbon') {
    out = phys({ color: 0xa8a8a8, metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1 });
    if (uv) out.map = texCarbon(); else out.color.setHex(0x16171a);
  } else if (n === 'glass') {
    // con la exposición del juego, lo que deja pasar un cristal se ve muy claro: de serie deja pasar poco, como en la calle
    out = glassy(phys({ color: 0x04070a, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.95, depthWrite: false, ior: 1.52 }), 1.6);
  }
  else if (n === 'lightglass') out = glassy(phys({ color: 0xffffff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.06, depthWrite: false, ior: 1.5 }), 1.3);
  else if (n === 'frit') out = phys({ color: 0x050506, metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 });
  else if (n === 'chrome') out = std({ color: 0xe6e9ec, metalness: 1, roughness: 0.08 });
  else if (n === 'trim') out = std({ color: 0x0b0c0e, metalness: 0.05, roughness: 0.58 });
  else if (n === 'grille') out = std({ color: 0x08090a, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide });
  else if (n === 'interior') out = std({ color: 0x15161a, metalness: 0, roughness: 0.75 });
  else if (n === 'tyre') { out = std({ color: 0x0a0a0b, metalness: 0, roughness: 0.86 }); if (uv) { out.bumpMap = texTyre(); out.bumpScale = 1.6; out.roughnessMap = null; } }
  else if (n === 'rim') out = std({ color: m.color, metalness: 1, roughness: 0.24 });
  else if (n === 'disc') out = std({ color: 0x8a8d91, metalness: 1, roughness: 0.38 });
  else if (n === 'caliper') out = phys({ color: 0xd21f2b, metalness: 0.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
  else if (n === 'exhaust') out = std({ color: 0x9a9da1, metalness: 1, roughness: 0.22 });
  else if (n === 'headlight') out = glow(0xf2f4f5, 0xfff4e0, LUZ.faro);
  else if (n === 'led') out = glow(0xffffff, 0xdcebff, LUZ.led);
  else if (n === 'taillight') out = glow(0x3a0303, 0xff1408, LUZ.piloto);
  else if (n === 'brakelight') out = glow(0x3a0303, 0xff1408, LUZ.frenoOff);
  else if (n === 'reverselight') out = glow(0xd8dadc, 0xffffff, 0);
  else if (n === 'indicator') out = glow(0xb85f0c, 0xff8a10, LUZ.intermitente);
  else if (n === 'plate') { out = std({ color: 0xffffff, metalness: 0, roughness: 0.5 }); if (uv) out.map = texPlate(); }
  else { out = m; out.name = n; }
  // cuánto reflejan el entorno (game/reflejos.js) frente a lo medido
  out.userData.envGain = n === 'glass' ? 0.7 : n === 'carbon' ? 0.45 : n === 'tyre' || n === 'interior' || n === 'trim' ? 0.7 : 1;
  return out;
}

// la sombra de contacto: plano de l × w metros para una huella de medio largo hl y medio ancho hw (esquinas de radio r)
const BLOB = { hl: 2.2, hw: 0.96, r: 0.45, l: 6.3, w: 3.82, dark: 0.84, in: -0.08, out: 0.8 };

export async function loadCarLibrary(url = 'assets/models/racecars.glb') {
  // la sombra de contacto bajo el coche: la huella del coche (rectángulo de esquinas redondas) oscura por dentro y que se
  // deshace unos 80 cm hacia fuera. Se calcula en metros sobre un plano de BLOB.l × BLOB.w (ver CarModel) y vale para todos.
  // (textura de datos en gris que multiplica lo que hay debajo: blanco no cambia nada, oscuro sombrea)
  const px = new Uint8Array(128 * 64 * 4);
  const smooth = (e0, e1, x) => { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < 64; j++) for (let i = 0; i < 128; i++) {
    const x = Math.abs((i + 0.5) / 128 - 0.5) * BLOB.l, y = Math.abs((j + 0.5) / 64 - 0.5) * BLOB.w;
    const qx = x - (BLOB.hl - BLOB.r), qy = y - (BLOB.hw - BLOB.r);
    const d = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - BLOB.r;       // distancia al borde de la huella
    const v = Math.round(255 * (1 - BLOB.dark * (1 - smooth(BLOB.in, BLOB.out, d)))), k = (j * 128 + i) * 4;
    px[k] = px[k + 1] = px[k + 2] = v; px[k + 3] = 255;
  }
  lib.blob = new THREE.DataTexture(px, 128, 64, THREE.RGBAFormat);
  lib.blob.magFilter = lib.blob.minFilter = THREE.LinearFilter; lib.blob.needsUpdate = true;
  try {
    const gltf = await new GLTFLoader().loadAsync(url);
    const found = [];
    gltf.scene.traverse((o) => {
      const m = /^rc_([a-z0-9]+)_(body|wheel|caliper|wing)_lod(\d)$/.exec(o.name);
      if (!m) return;
      const e = lib.cars[m[1]] ||= { body: [], wheel: [], caliper: [], wing: [], extras: null };
      e[m[2]][+m[3]] = o;
      if (m[2] === 'body' && m[3] === '0') e.extras = o.userData;
      found.push(o);
    });
    // con UV en la pintura (modelos nuevos) van las escamas, la trama del carbono y el dibujo del neumático
    for (const o of found) o.traverse((q) => { if (q.isMesh && /^paint/.test(q.material.name || '') && q.geometry.attributes.uv) lib.uv = true; });
    const seen = new Map();
    for (const o of found) o.traverse((q) => {
      if (!q.isMesh) return;
      const fix = (mat) => { if (!seen.has(mat)) seen.set(mat, tuneMaterial(mat, lib.uv && !!q.geometry.attributes.uv)); return seen.get(mat); };
      q.material = Array.isArray(q.material) ? q.material.map(fix) : fix(q.material);
    });
    lib.ready = Object.keys(lib.cars).length > 0;
  } catch (e) { console.warn('sin modelos de coche (' + url + '): se usan los de cajas', e.message || e); }
  return lib;
}

// un coche de cajas con las medidas de la ficha
function placeholder(spec) {
  const mat = (n, o) => { const m = new THREE.MeshStandardMaterial(o); m.name = n; return tuneMaterial(m, false); };
  const paint = mat('paint', { color: 0xcc2222 }), glass = mat('glass', {}), trim = mat('trim', {}), tyre = mat('tyre', {}), rim = mat('rim', { color: 0xb8bcc0 });
  const tail = mat('brakelight', {}), head = mat('headlight', {});
  const body = new THREE.Group();
  const L = spec.hl * 2, W = spec.hw * 2, H = spec.height;
  const add = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); body.add(o); return o; };
  add(new THREE.BoxGeometry(L, H * 0.42, W), paint, 0, 0.16 + H * 0.21, 0);
  add(new THREE.BoxGeometry(L * 0.5, H * 0.36, W * 0.84), glass, -L * 0.06, 0.16 + H * 0.42 + H * 0.18, 0);
  add(new THREE.BoxGeometry(L * 0.46, 0.04, W * 0.8), paint, -L * 0.06, 0.16 + H * 0.42 + H * 0.37, 0);
  add(new THREE.BoxGeometry(0.06, 0.1, W * 0.86), tail, -L / 2 - 0.01, 0.16 + H * 0.3, 0);
  add(new THREE.BoxGeometry(0.06, 0.1, W * 0.86), head, L / 2 + 0.01, 0.16 + H * 0.26, 0);
  add(new THREE.BoxGeometry(L * 0.98, 0.1, W * 0.98), trim, 0, 0.19, 0);
  const wheel = new THREE.Group();
  const t = new THREE.Mesh(new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, spec.wheelW, 20), tyre); t.rotation.x = Math.PI / 2; wheel.add(t);
  const r = new THREE.Mesh(new THREE.CylinderGeometry(spec.wheelR * 0.62, spec.wheelR * 0.62, spec.wheelW * 1.02, 10), rim); r.rotation.x = Math.PI / 2; wheel.add(r);
  return { body: [body, body], wheel: [wheel, wheel], caliper: [], wing: [], extras: null };
}

// de los «extras» ([delante, lateral, alto], como en Blender) al sistema del juego (x delante, y arriba, z lateral)
const v3 = (a, o = 0) => new THREE.Vector3(a[o], a[o + 2], -a[o + 1]);
const OWN = new Set(['paint', 'paint2', 'brakelight', 'reverselight', 'rim', 'caliper']);
const GHOST = { glass: 0.1, lightglass: 0.0, def: 0.28 };

export class CarModel {
  constructor(spec, color = 0xcc2222, { ghost = false, world = null } = {}) {
    this.spec = spec; this.ghost = ghost;
    const src = lib.cars[spec.id] || placeholder(spec);
    this.env = !ghost && world && world.carEnv ? world.carEnv : null;
    this.group = new THREE.Group();
    this.group.name = 'car_' + spec.id;
    this.mats = { paint: [], brake: [], reverse: [], all: [], own: [] };
    const cloned = new Map();
    const own = (m) => {
      if (cloned.has(m)) return cloned.get(m);
      let c = m;
      const n = m.name;
      if (ghost) {
        c = new THREE.MeshBasicMaterial({ color: n === 'glass' || n === 'tyre' ? 0x0c2a3a : 0x7fd8ff, transparent: true, opacity: GHOST[n] ?? GHOST.def, depthWrite: false, fog: true });
        c.name = n; c.visible = n !== 'lightglass';
      } else if (OWN.has(n)) {
        c = m.clone(); c.name = n; c.userData = { ...m.userData };
        this.mats.own.push(c);
        if (n === 'paint') this.mats.paint.push(c);
        else if (n === 'paint2') { if (spec.color2 != null) c.color.setHex(spec.color2); }
        else if (n === 'brakelight') this.mats.brake.push(c);
        else if (n === 'reverselight') this.mats.reverse.push(c);
        else if (n === 'rim') {
          if (spec.llanta != null) c.color.setHex(spec.llanta);
          if (spec.llantaPintada) { c.metalness = 0.62; c.roughness = 0.34; }           // aleación pintada, no metal pulido
        }
        else if (n === 'caliper') { if (spec.pinza != null) c.color.setHex(spec.pinza); }
      }
      else if (n === 'glass' && spec.cristal) {                                          // cristales tintados de este coche
        c = m.clone(); c.name = n; c.userData = { ...m.userData };
        c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey;
        if (spec.cristal.color != null) c.color.setHex(spec.cristal.color);
        if (spec.cristal.opacidad != null) c.opacity = spec.cristal.opacidad;
        if (spec.cristal.reflejo != null) c.userData.envGain = spec.cristal.reflejo;
        this.mats.own.push(c);
      }
      if (!ghost && world && c.isMeshStandardMaterial && !c.transparent) world.addAO(c);
      if (this.env && c.isMeshStandardMaterial) this.env.use(c);
      cloned.set(m, c); this.mats.all.push(c);
      return c;
    };
    const inst = (o, shadow) => {
      const c = o.clone(true);
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1);
      c.traverse((q) => {
        if (!q.isMesh) return;
        q.material = Array.isArray(q.material) ? q.material.map(own) : own(q.material);
        const tr = q.material.transparent;
        q.castShadow = shadow && !ghost && !tr; q.receiveShadow = !ghost && !tr;
        if (ghost) q.renderOrder = 5; else if (tr) q.renderOrder = q.material.name === 'lightglass' ? 4 : 3;
      });
      return c;
    };
    // carrocería: dos niveles de detalle
    this.body = new THREE.Group();
    this.bodyLod = [inst(src.body[0], true), src.body[1] && src.body[1] !== src.body[0] ? inst(src.body[1], true) : null];
    this.body.add(this.bodyLod[0]); if (this.bodyLod[1]) { this.body.add(this.bodyLod[1]); this.bodyLod[1].visible = false; }
    this.group.add(this.body);
    const ex = src.extras || {};
    // alerón móvil
    this.wing = null; this.wingA = 0;
    if (src.wing[0]) {
      const w = inst(src.wing[0], true), piv = new THREE.Group();
      piv.position.copy(ex.wing_hinge ? v3(ex.wing_hinge) : src.wing[0].position);
      piv.add(w); this.body.add(piv);
      this.wing = piv; this.wingAxis = ex.wing_axis ? v3(ex.wing_axis).normalize() : new THREE.Vector3(0, 0, 1);
      this.wingMax = (ex.wing_max ?? 26) * Math.PI / 180;
    }
    // ruedas: pivote (posición y dirección) -> giro -> malla (las derechas, vueltas del revés); la pinza va en el pivote
    this.wheels = [];
    const pos = [[spec.wb / 2, -spec.trackF / 2], [spec.wb / 2, spec.trackF / 2], [-spec.wb / 2, -spec.trackR / 2], [-spec.wb / 2, spec.trackR / 2]];
    for (let i = 0; i < 4; i++) {
      const pivot = new THREE.Group(), spin = new THREE.Group();
      const lods = [inst(src.wheel[0], true), src.wheel[1] && src.wheel[1] !== src.wheel[0] ? inst(src.wheel[1], false) : null];
      for (const l of lods) if (l) { if (i & 1) l.rotation.y = Math.PI; spin.add(l); }
      if (lods[1]) lods[1].visible = false;
      pivot.add(spin);
      let cal = null;
      if (src.caliper[0]) { cal = inst(src.caliper[0], false); if (i & 1) cal.rotation.x = Math.PI; pivot.add(cal); }
      this.group.add(pivot);
      pivot.position.set(pos[i][0], spec.wheelR, pos[i][1]);
      this.wheels.push({ pivot, spin, lods, cal, right: !!(i & 1) });
    }
    // dónde están las cosas, en el sistema del coche (para las llamas del nitro y las estelas de los pilotos)
    const L = spec.hl;
    const list = (a) => (Array.isArray(a) && a.length && !Array.isArray(a[0]) ? [a] : a || []);
    this.exhausts = list(ex.exhausts).map((e) => ({ pos: v3(e), dir: e.length >= 6 ? v3(e, 3).normalize() : new THREE.Vector3(-1, 0, 0) }));
    if (!this.exhausts.length) this.exhausts = [{ pos: new THREE.Vector3(-L + 0.05, 0.3, -0.32), dir: new THREE.Vector3(-1, 0, 0) }, { pos: new THREE.Vector3(-L + 0.05, 0.3, 0.32), dir: new THREE.Vector3(-1, 0, 0) }];
    this.tails = list(ex.brake_bar || ex.taillights).map((e) => v3(e));
    if (this.tails.length < 2) this.tails = [new THREE.Vector3(-L, 0.72, -spec.hw * 0.78), new THREE.Vector3(-L, 0.72, spec.hw * 0.78)];
    this.heads = list(ex.headlights).map((e) => v3(e));
    // sombra de contacto
    if (!ghost) {
      const blob = new THREE.Mesh(new THREE.PlaneGeometry(BLOB.l * spec.hl / BLOB.hl, BLOB.w * spec.hw / BLOB.hw),
        new THREE.MeshBasicMaterial({ map: lib.blob, transparent: true, blending: THREE.MultiplyBlending, premultipliedAlpha: true, depthWrite: false, fog: false, toneMapped: false }));
      blob.rotation.x = -Math.PI / 2; blob.position.y = 0.055; blob.renderOrder = 2;
      this.blob = blob; this.group.add(blob);
    }
    this.lod = 0; this.brakeOn = -1; this.revOn = -1;
    this.setColor(color);
  }

  setColor(hex) { this.color = hex; for (const m of this.mats.paint) m.color.setHex(hex); }
  setOpacity(a) { if (this.ghost) for (const m of this.mats.all) m.opacity = (GHOST[m.name] ?? GHOST.def) * a; }

  setLod(l) {
    if (l === this.lod) return;
    this.lod = l;
    if (this.bodyLod[1]) { this.bodyLod[0].visible = l === 0; this.bodyLod[1].visible = l === 1; }
    for (const w of this.wheels) { if (w.lods[1]) { w.lods[0].visible = l === 0; w.lods[1].visible = l === 1; } if (w.cal) w.cal.visible = l === 0; }
    if (this.wing && this.bodyLod[1]) this.wing.visible = l === 0;
  }

  // el alerón: sube al frenar fuerte yendo deprisa (freno aerodinámico)
  _wing(up, dt) {
    if (!this.wing) return;
    const k = 1 - Math.exp(-(up > this.wingA ? 9 : 4) * dt);
    this.wingA += (up - this.wingA) * k;
    this.wing.quaternion.setFromAxisAngle(this.wingAxis, -this.wingA * this.wingMax);
  }

  // desde la física
  syncVehicle(v, camPos, dt = 1 / 60) {
    const s = this.spec, g = this.group;
    g.quaternion.copy(v.quat);
    g.position.set(-s.cgX, -s.cgH, 0).applyQuaternion(v.quat).add(v.pos);
    for (let i = 0; i < 4; i++) {
      const w = v.wheels[i], m = this.wheels[i];
      m.pivot.position.y = s.wheelR + w.bump - w.s;
      m.pivot.rotation.y = w.front ? -v.steerAngle : 0;
      m.spin.rotation.z = -w.rot;
    }
    const braking = v.brake > 0.05 && !v.reverse || (v.reverse && v.throttle < 0.05 && v.brake > 0.05);
    this.lights(braking, v.reverse);
    this._wing(braking && v.brake > 0.35 && v.speed > 22 ? 1 : 0, dt);
    if (camPos) this.setLod(camPos.distanceToSquared(g.position) > 45 * 45 ? 1 : 0);
  }

  // desde una muestra (fantasma, rival en línea): posición del origen del modelo ya en el suelo
  syncSample(p, dt = 0) {
    const g = this.group, s = this.spec;
    g.position.set(p.x, p.y, p.z);
    g.rotation.set(0, 0, 0);
    g.quaternion.setFromEuler(_e.set(p.roll || 0, -p.yaw, p.pitch || 0, 'YZX'));
    this._rot = (this._rot || 0) + (p.speed || 0) / s.wheelR * dt;
    for (let i = 0; i < 4; i++) {
      const m = this.wheels[i];
      m.pivot.position.y = s.wheelR;
      m.pivot.rotation.y = i < 2 ? -(p.steer || 0) * s.steer.lock * 0.5 : 0;
      m.spin.rotation.z = -this._rot;
    }
    this.lights(!!p.brake, !!p.reverse);
    this._wing(p.brake && (p.speed || 0) > 22 ? 1 : 0, dt || 1 / 60);
  }

  lights(brake, reverse) {
    if (this.ghost) return;
    if (brake !== this.brakeOn) { this.brakeOn = brake; for (const m of this.mats.brake) m.emissiveIntensity = brake ? LUZ.freno : LUZ.frenoOff; }
    if (reverse !== this.revOn) { this.revOn = reverse; for (const m of this.mats.reverse) m.emissiveIntensity = reverse ? LUZ.atras : 0; }
  }

  dispose() {
    this.group.removeFromParent();
    for (const m of this.ghost ? this.mats.all : this.mats.own) { if (this.env) this.env.drop(m); m.dispose(); }
  }
}
const _e = new THREE.Euler();
