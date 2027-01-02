// El coche que se ve: carrocería, cuatro ruedas que giran, suben y bajan con la suspensión y viran, pinzas de freno
// fijas, alerón móvil (se levanta al frenar fuerte), luces LED que deslumbran (el resplandor lo pone game/post.js),
// pintura metalizada con barniz y escamas, fibra de carbono, cristales tintados que reflejan la calle
// (game/reflejos.js), la mancha de sombra bajo el coche y los daños (abolladuras, rayones, luces y cristales rotos y
// piezas que se sueltan: ver más abajo y game/danos.js).
// Los modelos salen de assets/models/racecars.min.glb (tools/blender/build_racecars.py): por coche,
//   rc_<id>_body_lod0 / _lod1    carrocería (origen en el suelo, en el centro de la batalla; +X delante)
//   rc_<id>_wheel_lod0 / _lod1   rueda izquierda (origen en el buje, eje a lo largo de Z)
//   rc_<id>_caliper_lod0         pinza de la rueda izquierda (origen en el buje; no gira)          [opcional]
//   rc_<id>_wing_lod0            alerón móvil, con el origen en su eje de giro                    [opcional]
// y en los «extras» de la carrocería: faros, pilotos, escapes y el eje del alerón (en metros: [delante, lateral, alto]).
// Si falta el fichero (o un coche), se monta uno de cajas con las mismas medidas: el juego funciona igual.
import * as THREE from 'three';
import { loadGLB } from '../core/gltf.js';
import { FlakesTexture } from 'three/addons/textures/FlakesTexture.js';
import { Q } from '../core/quality.js';
import { topeSol } from './reflejos.js';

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

// el sol en la pintura. Lo que brilla de un coche al sol es su barniz: un destello pequeño y vivo. La base metalizada de
// debajo es rugosa, y con el sol bajo y de cara devolvía casi toda la luz (a ras, todo refleja como un espejo) por el
// techo entero: un coche negro salía blanco y su resplandor tapaba la pista. Aquí la base solo devuelve a ras lo que da
// su propio color, y los dos reflejos directos tienen un tope que sigue a la exposición de la cámara (topeSol, en
// reflejos.js): el destello se ve y brilla un poco, pero no ciega. Lo mismo el cielo de alrededor del sol, que visto a
// ras en el techo salía casi tan blanco como el sol: lo que pasa de media luz se va comprimiendo hasta su tope.
const BRILLO = { base: 0.55, barniz: 2.6, cielo: 0.3, llanta: 0.5 };             // topes, en veces el blanco de la imagen
function brilloSol(m, base = BRILLO.base) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTopeSol = topeSol;
    sh.fragmentShader = `uniform float uTopeSol;
vec3 topado( vec3 c, float t ) { return c / ( 1.0 + max( c.r, max( c.g, c.b ) ) / t ); }
vec3 rodilla( vec3 c, float t ) { float m = max( c.r, max( c.g, c.b ) ), k = 0.4 * t, e = m - k; return e > 0.0 ? c * ( k + e / ( 1.0 + e / ( t - k ) ) ) / m : c; }
` + sh.fragmentShader.replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	material.specularF90 = min( material.specularF90, 3.0 * max( material.specularColorBlended.r, max( material.specularColorBlended.g, material.specularColorBlended.b ) ) );`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
	reflectedLight.directSpecular = topado( reflectedLight.directSpecular, ${base.toFixed(2)} * uTopeSol );
	#ifdef USE_CLEARCOAT
	clearcoatSpecularDirect = topado( clearcoatSpecularDirect, ${BRILLO.barniz.toFixed(2)} * uTopeSol );
	clearcoatSpecularIndirect = rodilla( clearcoatSpecularIndirect, ${BRILLO.cielo.toFixed(2)} * uTopeSol );
	#endif`);
  };
  m.customProgramCacheKey = () => 'brilloSol' + base;
  return m;
}

export function tuneMaterial(m, uv) {
  const n = m.name.replace(/\.\d+$/, '');
  const phys = (o) => { const p = new THREE.MeshPhysicalMaterial(o); p.name = n; return p; };
  const std = (o) => { const p = new THREE.MeshStandardMaterial(o); p.name = n; return p; };
  const glow = (color, emissive, k) => std({ color, emissive, emissiveIntensity: k, roughness: 0.3, metalness: 0 });
  let out;
  if (n === 'paint' || n === 'paint2') {
    out = phys({ color: n === 'paint' ? m.color : 0x0d0e11, metalness: PINTURA.metalness, roughness: PINTURA.roughness, clearcoat: PINTURA.clearcoat, clearcoatRoughness: PINTURA.clearcoatRoughness, specularIntensity: 0.3 });
    brilloSol(out);
    if (uv) { out.normalMap = texFlakes(); out.normalScale.set(PINTURA.escamas, PINTURA.escamas); }
  } else if (n === 'carbon') {
    out = phys({ color: 0xa8a8a8, metalness: 0.2, roughness: 0.42, clearcoat: 1, clearcoatRoughness: 0.1 });
    if (uv) out.map = texCarbon(); else out.color.setHex(0x16171a);
  } else if (n === 'glass') {
    // con la exposición del juego, lo que deja pasar un cristal se ve muy claro: de serie deja pasar poco, como en la calle
    out = glassy(phys({ color: 0x04070a, metalness: 0, roughness: 0.02, transparent: true, opacity: 0.95, depthWrite: false, ior: 1.52 }), 1.6);
  }
  else if (n === 'lightglass') out = glassy(phys({ color: 0xffffff, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.06, depthWrite: false, ior: 1.5 }), 1.3);
  else if (n === 'frit') out = brilloSol(phys({ color: 0x050506, metalness: 0, roughness: 0.06, clearcoat: 1, clearcoatRoughness: 0.03 }));
  else if (n === 'chrome') out = std({ color: 0xe6e9ec, metalness: 1, roughness: 0.08 });
  else if (n === 'trim') out = std({ color: 0x0b0c0e, metalness: 0.05, roughness: 0.58 });
  else if (n === 'grille') out = std({ color: 0x08090a, metalness: 0.5, roughness: 0.5, side: THREE.DoubleSide });
  else if (n === 'interior') out = std({ color: 0x15161a, metalness: 0, roughness: 0.75 });
  else if (n === 'tyre') { out = std({ color: 0x0a0a0b, metalness: 0, roughness: 0.86 }); if (uv) { out.bumpMap = texTyre(); out.bumpScale = 1.6; out.roughnessMap = null; } }
  else if (n === 'rim') out = brilloSol(std({ color: m.color, metalness: 1, roughness: 0.24 }), BRILLO.llanta);
  else if (n === 'disc') out = std({ color: 0x8a8d91, metalness: 1, roughness: 0.38 });
  else if (n === 'caliper') out = phys({ color: 0xd21f2b, metalness: 0.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.1 });
  else if (n === 'exhaust') out = std({ color: 0x9a9da1, metalness: 1, roughness: 0.22 });
  else if (n === 'headlight') out = glow(0xf2f4f5, 0xfff4e0, LUZ.faro);
  else if (n === 'led') out = glow(0xffffff, 0xdcebff, LUZ.led);
  else if (n === 'taillight') out = glow(0x3a0303, 0xff1408, LUZ.piloto);
  else if (n === 'brakelight') out = glow(0x3a0303, 0xff1408, LUZ.frenoOff);
  else if (n === 'reverselight') out = glow(0xd8dadc, 0xffffff, 0);
  else if (n === 'indicator') out = glow(0xb85f0c, 0xff8a10, LUZ.intermitente);
  else if (n === 'plate') { out = std({ color: 0xb4b5b2, metalness: 0, roughness: 0.55 }); if (uv) out.map = texPlate(); }
  else { out = m; out.name = n; }
  // cuánto reflejan el entorno (game/reflejos.js) frente a lo medido
  out.userData.envGain = n === 'glass' ? 0.7 : n === 'carbon' ? 0.45 : n === 'tyre' || n === 'interior' || n === 'trim' ? 0.7 : 1;
  return out;
}

// la sombra de contacto: plano de l × w metros para una huella de medio largo hl y medio ancho hw (esquinas de radio r)
const BLOB = { hl: 2.2, hw: 0.96, r: 0.45, l: 6.3, w: 3.82, dark: 0.84, in: -0.08, out: 0.8 };

// los modelos traen la matrícula sin coordenadas de textura (todos sus vértices en el mismo punto: salía una placa gris,
// sin letras). Se ponen aquí: cada placa, de lado a lado y de abajo arriba, al derecho vista desde fuera
function uvMatricula(g) {
  const p = g.attributes.position, uv = new Float32Array(p.count * 2);
  for (const s of [-1, 1]) {
    let z0 = 1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (let i = 0; i < p.count; i++) if (p.getX(i) * s > 0) { z0 = Math.min(z0, p.getZ(i)); z1 = Math.max(z1, p.getZ(i)); y0 = Math.min(y0, p.getY(i)); y1 = Math.max(y1, p.getY(i)); }
    if (!(z1 > z0 && y1 > y0)) continue;
    for (let i = 0; i < p.count; i++) if (p.getX(i) * s > 0) {
      const k = (p.getZ(i) - z0) / (z1 - z0);
      uv[i * 2] = s < 0 ? k : 1 - k; uv[i * 2 + 1] = (p.getY(i) - y0) / (y1 - y0);
    }
  }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
}

export async function loadCarLibrary(url = 'assets/models/racecars.min.glb') {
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
    // (es el archivo más grande de la carga: con un corte de red de un momento se corría toda la visita con coches de cajas)
    let gltf;
    for (let i = 0; !gltf; i++) {
      try { gltf = await loadGLB(url); } catch (e) { if (i === 2) throw e; await new Promise((r) => setTimeout(r, i ? 2500 : 800)); }
    }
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
      if ((q.material.name || '') === 'plate') uvMatricula(q.geometry);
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


// ---------------------------------------------------------------------------------------------- daños (game/danos.js)
// Lo que se ve de los daños va en los sombreadores de los materiales de cada coche, sin mallas ni llamadas de dibujo
// nuevas: las abolladuras mueven los vértices (y tuercen sus normales) dentro de la esfera de cada golpe, con arrugas y
// pliegues; los rayones, la pintura levantada, los faros que se apagan y los cristales agrietados se pintan por píxel.
// Las piezas que se sueltan (paragolpes, capó, alerón, retrovisores) se hunden en la carrocería, que enseña lo de debajo
// en oscuro, y salen volando como una copia de sus triángulos (CarModel.soltar).
export const DANO = { abolladuras: 8, piezas: 6 };
// a qué piezas puede pertenecer cada material: 1 paragolpes, 2 capó, 4 retrovisor, 8 alerón
export const MASCARA = { paint: 1 | 2 | 8, paint2: 1 | 2 | 4 | 8, carbon: 1 | 2 | 8, trim: 1 | 2 | 4 | 8, grille: 1 | 2, frit: 2, plate: 1, chrome: 1 | 4, exhaust: 1,
  headlight: 1, led: 1, taillight: 1, brakelight: 1, reverselight: 1, indicator: 1, lightglass: 1, mirror: 4 };
export const TIPO_BIT = [1, 2, 4, 8];        // tipos de pieza: 0 paragolpes, 1 capó, 2 retrovisor, 3 alerón
const CAT = { paint: 'pintura', paint2: 'pintura', carbon: 'pintura', glass: 'cristal', lightglass: 'tulipa',
  headlight: 'luz', led: 'luz', taillight: 'luz', brakelight: 'luz', reverselight: 'luz', indicator: 'luz' };
// las piezas de cada coche, en su sistema (x delante, y arriba, z derecha): caja [mín] [máx], tipo y, para el capó,
// cuánto tiene que mirar hacia arriba la cara (ny). Los retrovisores salen de los modelos (tools/blender/rc_parts.py)
const PIEZAS = {
  // (en el Urbano el «alerón» es la antena del techo)
  urbano: { parDel: [[1.515, 0.1, -1], [1.95, 0.532, 1]], parTras: [[-1.9, 0.1, -1], [-1.525, 0.609, 1]], capo: [[0.925, 0.7, -0.7], [1.79, 1.06, 0.7]],
    aleron: [[-1.24, 1.412, -0.06], [-1.08, 1.65, 0.06]], retro: [[0.312, 0.82, 0.765], [0.575, 1.062, 1.012]] },
  rambla: { parDel: [[1.95, 0.08, -1.1], [2.32, 0.535, 1.1]], parTras: [[-2.29, 0.08, -1.1], [-1.95, 0.685, 1.1]], capo: [[0.74, 0.62, -0.72], [2.05, 0.96, 0.72]],
    aleron: null, retro: [[0.42, 0.84, 0.8], [0.555, 1.025, 1.12]] },
  garraf: { parDel: [[1.8, 0.1, -1.05], [2.25, 0.5, 1.05]], parTras: [[-2.16, 0.1, -1.05], [-1.8, 0.75, 1.05]], capo: [[0.8, 0.72, -0.7], [2.0, 1.06, 0.7]],
    aleron: [[-1.82, 1.36, -0.75], [-1.28, 1.57, 0.75]], retro: [[0.52, 0.91, 0.785], [0.655, 1.075, 1.075]] },
  marina: { parDel: [[2.05, 0.05, -1.1], [2.4, 0.42, 1.1]], parTras: [[-2.36, 0.05, -1.1], [-2.0, 0.7, 1.1]], capo: [[1.1, 0.5, -0.7], [2.12, 0.92, 0.7]],
    aleron: 'pieza', retro: [[0.66, 0.69, 0.825], [0.785, 0.87, 1.145]] },
};
export const NOMBRES_PIEZA = ['parDel', 'parTras', 'capo', 'aleron', 'retroIzq', 'retroDer'];
// las cajas de las piezas de un coche: [{ nombre, tipo, min, max, ny }] (las que no tiene, null)
export function piezasDe(spec) {
  const P = PIEZAS[spec.id] || {}, L = spec.hl, W = spec.hw + 0.12, H = spec.height || 1.35;
  const def = {
    parDel: [[L - 0.36, 0.08, -W], [L + 0.12, H * 0.36, W]], parTras: [[-L - 0.12, 0.08, -W], [-L + 0.32, H * 0.45, W]],
    capo: [[0.9, H * 0.52, -W + 0.3], [L - 0.15, H * 0.8, W - 0.3]], aleron: null, retro: null,
  };
  const caja = (k) => (P[k] !== undefined ? P[k] : def[k]);
  const out = [];
  const mk = (nombre, tipo, c, ny = -2) => out.push(c && Array.isArray(c) ? { nombre, tipo, min: c[0].slice(), max: c[1].slice(), ny } : c === 'pieza' ? { nombre, tipo, min: null, max: null, ny, objeto: true } : null);
  mk('parDel', 0, caja('parDel')); mk('parTras', 0, caja('parTras')); mk('capo', 1, caja('capo'), 0.5);
  mk('aleron', 3, caja('aleron'));
  const r = caja('retro');
  mk('retroIzq', 2, r ? [[r[0][0], r[0][1], -r[1][2]], [r[1][0], r[1][1], -r[0][2]]] : null);
  mk('retroDer', 2, r ? [[r[0][0], r[0][1], r[0][2]], [r[1][0], r[1][1], r[1][2]]] : null);
  return out;
}

// los uniformes de daño de un coche (todos sus materiales comparten estos mismos objetos)
export function uniformesDano() {
  const N = DANO.abolladuras;
  return {
    uDanoK: { value: new THREE.Vector4(0, 0, 0, 0) },        // x: desgaste, y: hay piezas fuera, z: hay cristales rotos, w: activo
    uDanoC: { value: new Float32Array(N * 4) },              // abolladura: centro (xyz) y radio
    uDanoD: { value: new Float32Array(N * 4) },              // abolladura: hacia dónde empuja (xyz) y hondura (m)
    uDanoS: { value: new Float32Array(N * 4) },              // abolladura: rayones, pintura levantada, semilla, —
    uDanoR: { value: new Float32Array(8) },                  // roces de los lados (izq, der): desde x, hasta x, cuánto, altura
    uDanoB: { value: new Float32Array(DANO.piezas * 8) },    // piezas: mín (xyz) + tipo, máx (xyz) + ny mínimo
    uDanoP: { value: new Float32Array(8) },                  // cuánto le falta de cada pieza (0..1)
    uDanoL: { value: new THREE.Vector4(0, 0, 0, 0) },        // faro izq, faro der, piloto izq, piloto der rotos
    uDanoG: { value: new Float32Array(16) },                 // cristales (delantero, trasero, izq, der): centro de la grieta y nivel (1 agrietado, 2 roto)
    uDanoPz: { value: 0 },                                   // 1 = una pieza ya suelta: sin las máscaras de las piezas
    uDanoVt: { value: null },                                // las ventanillas vistas de lado: distancia al marco (bordesVidrio)
    uDanoVb: { value: new Float32Array(8) },                 // y su caja (x0, y0, x1, y1) por lado (izq, der)
  };
}

const GLSL_COMUN = /* glsl */`
uniform vec4 uDanoK;
uniform vec4 uDanoC[${DANO.abolladuras}];
uniform vec4 uDanoD[${DANO.abolladuras}];
uniform vec4 uDanoS[${DANO.abolladuras}];
uniform vec4 uDanoR[2];
uniform vec4 uDanoB[${DANO.piezas * 2}];
uniform float uDanoP[8];
uniform vec4 uDanoL;
uniform vec4 uDanoG[4];
uniform float uDanoPz;
varying vec3 vDanoP;
varying vec3 vDanoN;
varying float vDanoH;
`;
const GLSL_RUIDO = /* glsl */`
float danoHash( vec3 p ) { p = fract( p * 0.3183099 + 0.1 ); p *= 17.0; return fract( p.x * p.y * p.z * ( p.x + p.y + p.z ) ); }
float danoRuido( vec3 p ) {
	vec3 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( mix( danoHash( i ), danoHash( i + vec3( 1, 0, 0 ) ), f.x ), mix( danoHash( i + vec3( 0, 1, 0 ) ), danoHash( i + vec3( 1, 1, 0 ) ), f.x ), f.y ),
		mix( mix( danoHash( i + vec3( 0, 0, 1 ) ), danoHash( i + vec3( 1, 0, 1 ) ), f.x ), mix( danoHash( i + vec3( 0, 1, 1 ) ), danoHash( i + vec3( 1, 1, 1 ) ), f.x ), f.y ), f.z );
}
`;
// abolladuras y piezas fuera, en el sistema del modelo (antes de calcular la normal de la vista)
const GLSL_VERTICE = (mascara, luz) => /* glsl */`
	vDanoP = position; vDanoN = objectNormal; vDanoH = 0.0;
	vec3 danoOff = vec3( 0.0 );
	if ( uDanoK.w > 0.5 ) {
		vec3 dG = vec3( 0.0 );
		for ( int i = 0; i < ${DANO.abolladuras}; i ++ ) {
			vec4 D = uDanoD[ i ];
			if ( D.w <= 0.0 ) continue;
			vec4 C = uDanoC[ i ];
			vec3 q = position - C.xyz;
			float ir2 = 1.0 / ( C.w * C.w ), r2 = dot( q, q ) * ir2;
			if ( r2 >= 1.0 ) continue;
			float a = 1.0 - r2, f = a * a;
			vec3 df = - 4.0 * a * ir2 * q;
			// la chapa no se hunde lisa: arrugas que dependen del sitio
			float fi = float( i );
			vec3 A = vec3( 7.3, 11.1, 9.7 ) + fi * vec3( 1.7, - 1.3, 0.9 ), B = vec3( - 10.3, 6.1, 12.9 ) + fi * vec3( - 0.7, 1.9, - 1.1 );
			float pa = dot( position, A ) + fi, pb = dot( position, B ) - fi * 0.7;
			float sa = sin( pa ), ca = cos( pa ), sb = sin( pb ), cb = cos( pb );
			float cr = 0.7 + 0.42 * sa * sb;
			vec3 dcr = 0.42 * ( ca * sb * A + sa * cb * B );
			float h = D.w * f * cr;
			vec3 gh = D.w * ( df * cr + f * dcr * 0.45 );          // (las arrugas, más suaves en la luz que en la forma)
			float un = dot( D.xyz, objectNormal );
			danoOff += D.xyz * h;
			dG += gh * un;
			// lo que queda de lado al golpe (el capó en un golpe de frente) se dobla en pliegues
			float par = 1.0 - abs( un ), ph = dot( position, D.xyz ) * 23.0 + fi * 2.1;
			float bk = 0.34 * par * sin( ph );
			danoOff += objectNormal * h * bk;
			dG += gh * bk + D.xyz * ( h * 0.34 * par * cos( ph ) * 23.0 );
		}
		dG -= objectNormal * dot( dG, objectNormal );
		objectNormal = normalize( objectNormal - dG * 1.15 );         // (algo más de lo justo: que la luz las marque)
		// las piezas que ya no están: lo de debajo, hundido (y las luces que iban en ellas, fuera)
		if ( uDanoK.y > 0.5 && uDanoPz < 0.5 ) {
			for ( int k = 0; k < ${DANO.piezas}; k ++ ) {
				float det = uDanoP[ k ];
				if ( det <= 0.0 ) continue;
				vec4 b0 = uDanoB[ k * 2 ], b1 = uDanoB[ k * 2 + 1 ];
				int tipo = int( b0.w + 0.5 );
				int bit = tipo == 0 ? 1 : tipo == 1 ? 2 : tipo == 2 ? 4 : 8;
				if ( ( ${mascara} & bit ) == 0 || vDanoN.y < b1.w ) continue;
				vec3 e0 = position - b0.xyz, e1 = b1.xyz - position;
				float m = min( min( min( e0.x, e1.x ), min( e0.y, e1.y ) ), min( e0.z, e1.z ) );
				float w = smoothstep( 0.0, 0.025, m ) * det;
				if ( w <= 0.0 ) continue;
				vec3 cen = ( b0.xyz + b1.xyz ) * 0.5;
				if ( tipo == 2 ) {
					vec3 an = vec3( cen.x, cen.y - 0.02, abs( b0.z ) < abs( b1.z ) ? b0.z : b1.z );
					danoOff += ( an - position ) * 0.93 * w;
				} else if ( tipo == 3 ) {
					danoOff += vec3( 0.0, ( b0.y - position.y ) * 0.9, ( cen.z - position.z ) * 0.15 ) * w;
				} else if ( ${luz ? 'true' : 'false'} ) {
					danoOff += ( cen - position ) * w;
				} else {
					float hu = danoRuido( position * 3.7 + float( k ) * 5.0 );
					danoOff -= vDanoN * ( tipo == 1 ? 0.07 + 0.08 * hu : 0.05 + 0.05 * hu ) * w;
				}
				vDanoH = max( vDanoH, w );
			}
		}
	}`;
// rayones, pintura levantada y lo de debajo de las piezas que faltan (gris oscuro). Salen tres cantidades: raya (el
// barniz rayado: la pintura algo más clara y mate), base (hasta la imprimación: gris mate) y chip (hasta la chapa)
const GLSL_MARCAS = /* glsl */`
void danoMarcas( vec3 p, vec3 n, out float raya, out float chip, out float base ) {
	raya = 0.0; chip = 0.0; base = 0.0;
	// w: cuánto se ha rozado aquí (rayas); wc: cuánto se ha llevado de lleno (desconchones). Los dos caen desde el
	// centro de cada golpe hacia fuera, con el borde irregular
	float w = 0.0, wc = 0.0;
	for ( int i = 0; i < ${DANO.abolladuras}; i ++ ) {
		vec4 S = uDanoS[ i ];
		if ( S.x + S.y <= 0.0 ) continue;
		vec4 C = uDanoC[ i ];
		float d = length( p - C.xyz ) / ( C.w * 1.15 );
		if ( d > 1.25 ) continue;                                  // lejos de esta abolladura: ni el ruido
		d += 0.34 * ( danoRuido( p * 4.3 + S.z ) - 0.5 ) + 0.12 * ( danoRuido( p * 13.0 + S.z ) - 0.5 );
		float k = 1.0 - smoothstep( 0.15, 1.0, d );
		w = max( w, k * sqrt( k ) * S.x ); wc = max( wc, k * k * S.y );
	}
	for ( int s = 0; s < 2; s ++ ) {
		vec4 R = uDanoR[ s ];
		if ( R.z <= 0.0 ) continue;
		float lado = s == 0 ? - 1.0 : 1.0;
		if ( p.z * lado < 0.1 || n.z * lado < 0.1 ) continue;
		float kx = smoothstep( R.x - 0.15, R.x + 0.1, p.x ) * ( 1.0 - smoothstep( R.y - 0.1, R.y + 0.15, p.x ) );
		kx *= smoothstep( 0.18, 0.62, danoRuido( vec3( p.x * 1.6, p.y * 2.5, float( s ) * 7.0 ) ) + 0.25 * min( R.z, 1.0 ) );
		// más rayas en la franja que ha ido contra el muro, menos hacia arriba y hacia abajo
		float alto = 0.05 + 0.16 * min( R.z, 1.0 );
		float dy = abs( p.y - R.w ) + 0.05 * ( danoRuido( p * vec3( 2.0, 9.0, 2.0 ) ) - 0.5 );
		float ky = 1.0 - smoothstep( 0.0, alto + 0.06, dy );
		w = max( w, kx * ky * min( R.z, 1.0 ) );
		wc = max( wc, kx * ky * ky * clamp( R.z - 0.6, 0.0, 1.0 ) );
	}
	if ( w <= 0.003 && wc <= 0.003 ) return;
	// rayas finas a lo largo del roce (en horizontal), en tres tamaños: cuantas más cuanto más cerca del roce, cada una
	// a trozos y con su hondura (el barniz, hasta la imprimación o hasta la chapa)
	float hc = abs( n.x ) > abs( n.z ) ? p.z : p.x;
	float wl = min( 1.0, w * 1.6 );
	if ( w > 0.003 ) for ( int L = 0; L < 3; L ++ ) {
		float fl = float( L ), F = L == 0 ? 34.0 : L == 1 ? 90.0 : 230.0;
		float vc = p.y * F + ( 0.8 + 0.6 * fl ) * danoRuido( vec3( hc * ( 1.3 + fl ), p.y * 1.5, fl * 7.0 ) );
		float j = floor( vc ), fr = fract( vc ), fw = max( fwidth( vc ), 1e-4 );
		float hj = danoHash( vec3( j, fl, 3.1 ) ), dj = danoHash( vec3( j, fl, 5.7 ) );
		float dens = wl * ( L == 0 ? 0.55 : L == 1 ? 0.8 : 1.0 );
		float vis = 1.0 - smoothstep( dens - 0.1, dens, hj );
		if ( vis <= 0.0 ) continue;
		float sg = danoRuido( vec3( hc * ( 2.2 + 2.6 * fl ) + j * 1.31, j * 0.73, 2.0 + fl ) );
		vis *= smoothstep( 0.64 - 0.46 * wl, 0.74 - 0.46 * wl, sg );
		float o = 0.2 + 0.6 * danoHash( vec3( j, fl, 9.3 ) ), an = ( L == 2 ? 0.05 : 0.03 ) * ( 0.4 + dj );
		// de lejos (más finas que un píxel) no se suman en una mancha: queda lo que tapan de verdad
		float v = ( 1.0 - smoothstep( an, an + fw * 0.8, abs( fr - o ) ) ) * min( 1.0, 2.0 * an / fw + 0.05 ) * vis;
		float hondo = dj * ( 0.3 + 0.7 * wl );
		chip = max( chip, v * smoothstep( 0.78, 0.84, hondo ) );
		base = max( base, v * smoothstep( 0.6, 0.66, hondo ) );
		raya = max( raya, v * ( 0.45 + 0.55 * danoHash( vec3( j, fl, 12.7 ) ) ) );
	}
	// y lo que no se distingue raya a raya (el barniz rayado fino): un velo mate a franjas a lo largo del roce
	if ( w > 0.003 ) raya = max( raya, wl * 0.36 * smoothstep( 0.35, 0.85, danoRuido( vec3( hc * 1.4, p.y * 42.0, 4.0 ) ) ) * smoothstep( 0.2, 0.6, danoRuido( vec3( hc * 4.0, p.y * 9.0, 8.0 ) ) ) );
	// pintura saltada a desconchones alrededor de cada golpe de lleno: el borde, imprimación; el centro, la chapa
	if ( wc > 0.01 ) {
		float cn = danoRuido( p * 14.0 ) * 0.5 + danoRuido( p * 41.0 ) * 0.32 + danoRuido( p * 120.0 ) * 0.18;
		float e = fwidth( cn ) + 0.004, th = 0.82 - 0.14 * min( wc, 1.0 );
		base = max( base, smoothstep( th, th + e, cn ) );
		chip = max( chip, smoothstep( th + 0.06, th + 0.06 + e, cn ) );
	}
	base = max( base - chip, 0.0 );
}
`;
// grietas de un cristal: rayos desde el punto del golpe, anillos entre ellos y el centro hecho trizas
const GLSL_GRIETAS = /* glsl */`
// trozos de cristal (celdas de Voronoi de tamaño cel, en el plano q): 1 en las juntas
float danoTrozos( vec2 q, float cel, float sem, float px, float ancho ) {
	vec2 u = q / cel + sem, iu = floor( u ), fu = fract( u );
	float f1 = 8.0, f2 = 8.0;
	for ( int j = - 1; j <= 1; j ++ ) for ( int i = - 1; i <= 1; i ++ ) {
		vec2 o = vec2( float( i ), float( j ) );
		vec2 h = vec2( danoHash( vec3( iu + o, sem ) ), danoHash( vec3( iu + o, sem + 9.1 ) ) );
		float dd = length( o + 0.15 + 0.7 * h - fu );
		if ( dd < f1 ) { f2 = f1; f1 = dd; } else if ( dd < f2 ) f2 = dd;
	}
	float e = ( f2 - f1 ) * cel * 0.5, ew = ancho + px * 0.15;
	return ( 1.0 - smoothstep( ew, ew + px * 1.1, e ) ) * min( 1.0, 0.0025 / max( px, 1e-4 ) + 0.35 );
}
// una raya de medio grosor w (m) a dl (m), con píxeles de px (m): lo que tapa. Una grieta más fina que un píxel no se
// ensancha a un píxel blanco: se queda tenue (de lejos, una luna agrietada sigue siendo transparente)
float danoLinea( float dl, float w, float px ) {
	return ( 1.0 - smoothstep( w, w + px * 0.8, dl ) ) * clamp( 3.5 * w / px + 0.12, 0.0, 1.0 );
}
// grietas de un cristal: un centro blanquecino donde dio el golpe, grietas finas que salen de él (unas largas y otras
// cortas entre ellas, que brillan a trozos donde les da la luz) y pocos anillos irregulares, a trozos entre grieta y
// grieta. lam = 1: la luna delantera (laminada: rota, sigue en su sitio, con el centro machacado); 0: la trasera
float danoGrietas( vec3 p, vec3 n, vec3 c, float nivel, float sem, float lam ) {
	vec3 t1 = normalize( abs( n.y ) < 0.9 ? cross( n, vec3( 0.0, 1.0, 0.0 ) ) : cross( n, vec3( 1.0, 0.0, 0.0 ) ) ), t2 = cross( n, t1 );
	vec3 d = p - c; vec2 q = vec2( dot( d, t1 ), dot( d, t2 ) );
	float r = length( d ), roto = clamp( nivel - 1.0, 0.0, 1.0 ), n1 = min( nivel, 1.0 );
	float R = 0.1 + 0.4 * n1 + 0.5 * roto;
	if ( r > R * 1.2 ) return 0.0;
	float px = max( fwidth( r ), 1e-4 ), a = atan( q.y, q.x );
	float g = 0.0;
	for ( int L = 0; L < 2; L ++ ) {
		float fl = float( L ), N = floor( ( L == 0 ? 7.0 : 13.0 ) * ( 1.0 + 0.9 * roto ) );
		float tw = r / ( r + 0.04 );
		float aw = a + ( 0.035 * sin( r * ( 15.0 + 11.0 * fl ) + sem * 3.0 + fl ) + 0.07 * ( danoRuido( vec3( r * 22.0, a * 3.0, sem + fl ) ) - 0.5 ) ) * tw;
		float s = aw / 6.2831853 * N + sem * 1.7 + fl * 0.37, ci = floor( s );
		float off = 0.5 + 0.7 * ( danoHash( vec3( ci, sem, 1.0 + fl ) ) - 0.5 );
		float dl = abs( fract( s ) - off ) * 6.2831853 / N * r;
		float len = R * ( L == 0 ? 0.6 + 0.4 * danoHash( vec3( ci, sem, 2.0 ) ) : 0.18 + 0.4 * danoHash( vec3( ci, sem, 7.0 ) ) );
		float luz = 0.45 + 0.55 * smoothstep( 0.4, 0.72, danoRuido( vec3( r * 16.0, ci * 1.7, sem + 3.0 + fl ) ) );
		// (más finas hacia la punta)
		float wr = ( L == 0 ? 0.00034 : 0.00024 ) * ( 1.15 - 0.75 * clamp( r / len, 0.0, 1.0 ) );
		g = max( g, danoLinea( dl, wr, px ) * ( 1.0 - smoothstep( len * 0.55, len, r ) ) * luz * ( L == 0 ? 0.8 : 0.55 ) );
	}
	// anillos: dos o tres, de radio irregular, y solo en algunos tramos
	for ( int k = 0; k < 4; k ++ ) {
		float fk = float( k );
		if ( fk > 0.6 + 1.2 * n1 + 1.4 * roto ) break;
		float rr = R * ( 0.16 + 0.17 * fk + 0.05 * ( danoHash( vec3( fk, sem, 11.0 ) ) - 0.5 ) ) * ( 1.0 + 0.12 * sin( a * 3.0 + sem + fk * 2.1 ) + 0.1 * ( danoRuido( vec3( a * 2.6, fk, sem ) ) - 0.5 ) );
		float tramo = floor( ( a / 6.2831853 + 0.5 ) * ( 7.0 + 2.0 * fk ) + sem + fk * 0.31 );
		float hay = step( 0.42 + 0.1 * fk, danoHash( vec3( tramo, fk, sem + 13.0 ) ) );
		g = max( g, hay * danoLinea( abs( r - rr ), 0.0003, px ) * 0.6 );
	}
	// el punto del golpe: blanquecino, machacado
	g = max( g, ( 1.0 - smoothstep( 0.005, 0.014 + 0.012 * n1 + 0.022 * roto, r ) ) * ( 0.7 + 0.2 * roto ) );
	if ( roto > 0.0 ) {
		// rota: alrededor del centro, en trocitos (la laminada sigue en su sitio; la templada, cuarteada entera)
		float cerca = 1.0 - smoothstep( R * 0.05, R * ( 0.13 + 0.3 * ( 1.0 - lam ) ), r );
		float tr = danoTrozos( q, 0.011, sem, px, 0.00022 ) * cerca * 0.55;
		if ( lam < 0.5 ) tr = max( tr, danoTrozos( q, 0.026, sem + 3.0, px, 0.00022 ) * ( 1.0 - smoothstep( R * 0.4, R, r ) ) * 0.4 );
		g = max( g, tr * roto );
		g = max( g, 0.22 * roto * ( 1.0 - smoothstep( 0.0, R * 0.09, r ) ) );
	}
	return clamp( g, 0.0, 1.0 );
}
uniform sampler2D uDanoVt;
uniform vec4 uDanoVb[2];
`;
// qué cristal es (0 delantero, 1 trasero, 2 izquierdo, 3 derecho), por su normal
const GLSL_PANEL = /* glsl */`
int danoPanel( vec3 p, vec3 n ) { return n.z < - 0.5 ? 2 : n.z > 0.5 ? 3 : ( n.x > 0.3 && p.x > 0.0 ) ? 0 : n.x < - 0.3 ? 1 : ( p.x > 0.0 ? 0 : 1 ); }
`;

// cambia el material m de un coche para que lleve los daños (U = uniformesDano() del coche)
export function conDanos(m, U) {
  const n = m.name, cat = CAT[n] || 'resto', mask = MASCARA[n] || 0, luz = cat === 'luz' || cat === 'tulipa';
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = GLSL_COMUN + GLSL_RUIDO + sh.vertexShader
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n' + GLSL_VERTICE(mask, luz))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n\ttransformed += danoOff;');
    let f = GLSL_COMUN + GLSL_RUIDO + sh.fragmentShader;
    if (cat === 'cristal') {
      f = f.replace('void main() {', GLSL_GRIETAS + GLSL_PANEL + 'void main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
	float danoG = 0.0;
	if ( uDanoK.z > 0.5 ) {
		vec3 dn = normalize( vDanoN );
		int k = danoPanel( vDanoP, dn );
		vec4 G = uDanoG[ k ];
		if ( k >= 2 ) {
			// las ventanillas (templadas) no se agrietan: revientan en trocitos que caen, y en el marco quedan restos
			// (uDanoVt: a qué distancia del marco está cada punto de la ventanilla, vista de lado)
			if ( G.w > 1.5 ) {
				// (G.g: qué ventanilla es cada punto; solo revienta la del golpe, la que está en el centro G.xyz)
				vec4 bb = uDanoVb[ k - 2 ];
				float fy = float( k - 2 );
				vec2 ts = vec2( textureSize( uDanoVt, 0 ) );
				vec2 uv = vec2( ( vDanoP.x - bb.x ) / ( bb.z - bb.x ), ( clamp( ( vDanoP.y - bb.y ) / ( bb.w - bb.y ), 0.01, 0.99 ) + fy ) * 0.5 );
				vec2 uc = vec2( ( G.x - bb.x ) / ( bb.z - bb.x ), ( clamp( ( G.y - bb.y ) / ( bb.w - bb.y ), 0.01, 0.99 ) + fy ) * 0.5 );
				float lab = texelFetch( uDanoVt, ivec2( clamp( uv * ts, vec2( 0.0 ), ts - 1.0 ) ), 0 ).g;
				float lab0 = texelFetch( uDanoVt, ivec2( clamp( uc * ts, vec2( 0.0 ), ts - 1.0 ) ), 0 ).g;
				if ( lab0 > 0.0 && abs( lab - lab0 ) < 0.08 ) {
					float de = texture2D( uDanoVt, uv ).r * 0.08;
					float borde = 0.002 + 0.02 * smoothstep( 0.3, 0.85, danoRuido( vDanoP * 11.0 + float( k ) ) ) * ( 0.55 + 0.45 * danoRuido( vDanoP * 47.0 ) );
					if ( de > borde ) discard;
					danoG = 0.22 + 0.42 * danoTrozos( vDanoP.xy, 0.006, float( k ), max( fwidth( vDanoP.x ), 1e-4 ), 0.00025 );
				}
			}
		} else if ( G.w > 0.0 ) danoG = danoGrietas( vDanoP, dn, G.xyz, G.w, float( k ) * 3.1 + 1.0, k == 0 ? 1.0 : 0.0 );
	}
	#ifdef DOUBLE_SIDED
	if ( ! gl_FrontFacing && danoG < 0.02 ) discard;           // desde dentro solo se ven las grietas
	#endif
	// las grietas dispersan la luz: blanquecinas, y entre ellas el cristal sigue siendo transparente
	diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.84, 0.87, 0.89 ), danoG );
	diffuseColor.a = mix( diffuseColor.a, 0.9, danoG );`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n\troughnessFactor = mix( roughnessFactor, 0.32, danoG );')
        .replace('#include <opaque_fragment>', `#ifdef DOUBLE_SIDED
	// (desde dentro, a un palmo, la grieta se ve más: contra el cielo y la calle, gris clara)
	if ( ! gl_FrontFacing ) { diffuseColor.a = min( 1.0, danoG * 1.7 ); outgoingLight = totalDiffuse * 0.9 + totalSpecular * 0.25; }
	#endif
	#include <opaque_fragment>`);
    } else if (luz) {
      const tul = cat === 'tulipa';
      f = f.replace('#include <color_fragment>', `#include <color_fragment>
	float danoRoto = uDanoK.w > 0.5 ? ( vDanoP.x > 0.0 ? ( vDanoP.z < 0.0 ? uDanoL.x : uDanoL.y ) : ( vDanoP.z < 0.0 ? uDanoL.z : uDanoL.w ) ) : 0.0;
	float danoGr = 0.0;
	if ( danoRoto > 0.0 ) {
		float n1 = danoRuido( vDanoP * 27.0 ), n2 = danoRuido( vDanoP * 71.0 + 4.0 );
		danoGr = max( 1.0 - smoothstep( 0.0, 0.035 + fwidth( n1 ) * 1.5, abs( n1 - 0.5 ) ), 0.6 * ( 1.0 - smoothstep( 0.0, 0.04 + fwidth( n2 ) * 1.5, abs( n2 - 0.5 ) ) ) );
		${tul ? `if ( danoRuido( vDanoP * 11.0 + 7.0 ) > 0.56 ) discard;             // trozos de tulipa que ya no están
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.05 ), 0.9 * danoRoto );
		diffuseColor.a = max( diffuseColor.a, 0.35 * danoRoto );                 // sucia y rajada: ya no brilla por dentro
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.42 ), danoGr * danoRoto );
		diffuseColor.a = mix( diffuseColor.a, 0.8, danoGr * danoRoto );`
    : `diffuseColor.rgb = mix( diffuseColor.rgb * ( 1.0 - 0.88 * danoRoto ), vec3( 0.04 ), danoGr * danoRoto * 0.8 );`}
	}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	roughnessFactor = mix( roughnessFactor, 0.5, danoRoto * ${tul ? 'danoGr' : '0.7'} );`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
	metalnessFactor *= 1.0 - 0.6 * danoRoto;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	totalEmissiveRadiance *= 1.0 - danoRoto;`);
    } else {
      // pintura (y fibra): rayones claros, imprimación gris y chapa al aire; plásticos y cromados: rozaduras
      const pint = cat === 'pintura';
      f = f.replace('void main() {', GLSL_MARCAS + 'void main() {')
        .replace('#include <color_fragment>', `#include <color_fragment>
	float danoR = 0.0, danoC = 0.0, danoB = 0.0;
	if ( uDanoK.w > 0.5 ) {
		danoMarcas( vDanoP, normalize( vDanoN ), danoR, danoC, danoB );
		${pint ? `float danoLu = dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) );
		diffuseColor.rgb = mix( diffuseColor.rgb, mix( diffuseColor.rgb, vec3( danoLu ), 0.5 ) * 1.6 + 0.085, danoR );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.17, 0.17, 0.165 ) * ( 0.9 + 0.2 * danoRuido( vDanoP * 60.0 ) ), danoB );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.24, 0.25, 0.26 ) * ( 0.8 + 0.4 * danoRuido( vDanoP * 90.0 ) ), danoC );`
    : `diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.16 ), danoR * 0.7 + danoC * 0.3 );`}
		if ( vDanoH > 0.0 ) {
			// lo de debajo de una pieza que falta: chapa y piezas del motor, oscuras y sucias
			float e1 = danoRuido( vDanoP * vec3( 8.0, 3.0, 8.0 ) ), e2 = danoRuido( vDanoP * 29.0 );
			vec3 hueco = mix( vec3( 0.016 ), vec3( 0.085, 0.082, 0.078 ), smoothstep( 0.42, 0.62, e1 ) ) * ( 0.7 + 0.6 * e2 );
			diffuseColor.rgb = mix( diffuseColor.rgb, hueco, vDanoH );
		}
	}`)
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
	roughnessFactor = mix( roughnessFactor, 0.42, danoR );
	roughnessFactor = mix( roughnessFactor, 0.78, danoB );
	roughnessFactor = mix( roughnessFactor, ${pint ? '0.5' : '0.7'}, danoC );
	roughnessFactor = mix( roughnessFactor, 0.62, vDanoH );`)
        .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
	metalnessFactor = mix( metalnessFactor, 0.05, max( danoR * 0.5, danoB ) );
	${pint ? 'metalnessFactor = mix( metalnessFactor, 0.85, danoC );' : ''}
	metalnessFactor = mix( metalnessFactor, 0.45, vDanoH );`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
	#ifdef USE_CLEARCOAT
	material.clearcoat *= 1.0 - max( max( danoR, danoC ), max( danoB, vDanoH ) );
	#endif`);
    }
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|dano' + cat + mask + (luz ? 'l' : ''); };
  m.userData.dano = cat;
  return m;
}

// los cristales de un coche, por paneles (delantero, trasero, izquierdo, derecho): caja de sus vértices, para poner
// las grietas donde toca (la misma clasificación que danoPanel en el sombreador)
export function vidriosDe(id) {
  const e = lib.cars[id];
  if (!e || !e.body[0]) return null;
  if (e.vidrios) return e.vidrios;
  const P = [0, 1, 2, 3].map(() => ({ min: [9, 9, 9], max: [-9, -9, -9], n: 0 }));
  e.body[0].traverse((q) => {
    if (!q.isMesh || !q.material || q.material.name !== 'glass') return;
    const pa = q.geometry.attributes.position, na = q.geometry.attributes.normal;
    if (!pa || !na) return;
    for (let i = 0; i < pa.count; i++) {
      const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i), nx = na.getX(i), nz = na.getZ(i);
      const k = nz < -0.6 ? 2 : nz > 0.6 ? 3 : nx > 0.3 && x > 0 ? 0 : nx < -0.3 ? 1 : x > 0 ? 0 : 1, b = P[k];
      b.n++; b.min[0] = Math.min(b.min[0], x); b.min[1] = Math.min(b.min[1], y); b.min[2] = Math.min(b.min[2], z);
      b.max[0] = Math.max(b.max[0], x); b.max[1] = Math.max(b.max[1], y); b.max[2] = Math.max(b.max[2], z);
    }
  });
  return (e.vidrios = P.map((b) => (b.n ? b : null)));
}

// las ventanillas de cada lado vistas de lado (x, y): a qué distancia del marco está cada punto (hasta 8 cm), para dejar
// restos en el marco cuando revientan. Una textura de 192×48 por lado (izquierda abajo, derecha arriba), una vez por coche
const VB_NX = 192, VB_NY = 48, VB_MAX = 0.08;
const enTri = (x, y, T, t) => {
  const ax = T[t], ay = T[t + 1], bx = T[t + 2], by = T[t + 3], cx = T[t + 4], cy = T[t + 5];
  const d1 = (x - bx) * (ay - by) - (ax - bx) * (y - by), d2 = (x - cx) * (by - cy) - (bx - cx) * (y - cy), d3 = (x - ax) * (cy - ay) - (cx - ax) * (y - ay);
  return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
};
export function bordesVidrio(id) {
  const e = lib.cars[id];
  if (!e || !e.body[0]) return null;
  if (e.vidrioBorde !== undefined) return e.vidrioBorde;
  const tris = [[], []];
  e.body[0].traverse((q) => {
    if (!q.isMesh || !q.material || q.material.name !== 'glass') return;
    const pa = q.geometry.attributes.position, na = q.geometry.attributes.normal, ix = q.geometry.index;
    if (!pa || !na) return;
    const n = ix ? ix.count : pa.count;
    for (let t = 0; t + 2 < n; t += 3) {
      const a = ix ? ix.getX(t) : t, b = ix ? ix.getX(t + 1) : t + 1, c = ix ? ix.getX(t + 2) : t + 2;
      const nz = (na.getZ(a) + na.getZ(b) + na.getZ(c)) / 3;
      if (Math.abs(nz) < 0.6) continue;
      tris[nz < 0 ? 0 : 1].push(pa.getX(a), pa.getY(a), pa.getX(b), pa.getY(b), pa.getX(c), pa.getY(c));
    }
  });
  if (!tris[0].length && !tris[1].length) return (e.vidrioBorde = null);
  const data = new Uint8Array(VB_NX * VB_NY * 4), bb = new Float32Array(8), dentro = new Uint8Array(VB_NX * VB_NY);
  for (let s = 0; s < 2; s++) {
    const T = tris[s];
    if (!T.length) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < T.length; i += 2) { x0 = Math.min(x0, T[i]); x1 = Math.max(x1, T[i]); y0 = Math.min(y0, T[i + 1]); y1 = Math.max(y1, T[i + 1]); }
    const mx = (x1 - x0) * 2 / VB_NX + 0.01, my = (y1 - y0) * 2 / VB_NY + 0.01;
    x0 -= mx; x1 += mx; y0 -= my; y1 += my;
    bb.set([x0, y0, x1, y1], s * 4);
    const dx = (x1 - x0) / VB_NX, dy = (y1 - y0) / VB_NY;
    dentro.fill(0);
    for (let j = 0; j < VB_NY; j++) for (let i = 0; i < VB_NX; i++) {
      const px = x0 + (i + 0.5) * dx, py = y0 + (j + 0.5) * dy;
      for (let t = 0; t < T.length; t += 6) if (enTri(px, py, T, t)) { dentro[j * VB_NX + i] = 1; break; }
    }
    const Ri = Math.ceil(VB_MAX / dx), Rj = Math.ceil(VB_MAX / dy), h = 0.5 * Math.min(dx, dy);
    for (let j = 0; j < VB_NY; j++) for (let i = 0; i < VB_NX; i++) {
      if (!dentro[j * VB_NX + i]) continue;
      let best = VB_MAX;
      for (let b = -Rj; b <= Rj; b++) for (let a = -Ri; a <= Ri; a++) {
        const ii = i + a, jj = j + b;
        if (ii >= 0 && jj >= 0 && ii < VB_NX && jj < VB_NY && dentro[jj * VB_NX + ii]) continue;
        const d = Math.hypot(a * dx, b * dy) - h;
        if (d < best) best = d;
      }
      data[((s * VB_NY + j) * VB_NX + i) * 2] = Math.round(Math.max(0, best) / VB_MAX * 255);
    }
    // cada ventanilla, con su número (canal G), también un poco por fuera de su borde (para los puntos del mismo borde)
    const lab = new Uint8Array(VB_NX * VB_NY);
    let nl = 0;
    for (let o = 0; o < VB_NX * VB_NY; o++) {
      if (!dentro[o] || lab[o]) continue;
      nl++; const pila = [o]; lab[o] = nl;
      while (pila.length) {
        const c = pila.pop(), ci = c % VB_NX, cj = (c - ci) / VB_NX;
        for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ii = ci + a, jj = cj + b, q = jj * VB_NX + ii;
          if (ii >= 0 && jj >= 0 && ii < VB_NX && jj < VB_NY && dentro[q] && !lab[q]) { lab[q] = nl; pila.push(q); }
        }
      }
    }
    for (let j = 0; j < VB_NY; j++) for (let i = 0; i < VB_NX; i++) {
      let l = lab[j * VB_NX + i];
      if (!l) { let bd = 9; for (let b = -3; b <= 3; b++) for (let a = -3; a <= 3; a++) { const ii = i + a, jj = j + b; if (ii < 0 || jj < 0 || ii >= VB_NX || jj >= VB_NY) continue; const q = lab[jj * VB_NX + ii], d = a * a + b * b; if (q && d < bd) { bd = d; l = q; } } }
      data[((s * VB_NY + j) * VB_NX + i) * 2 + 1] = Math.min(255, l * 40);
    }
  }
  const tex = new THREE.DataTexture(data, VB_NX, VB_NY * 2, THREE.RGFormat, THREE.UnsignedByteType);
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  return (e.vidrioBorde = { tex, bb, data });
}
// el punto de una ventanilla (lado 0 izq, 1 der) más cercano a (x, y), en el sistema del coche (null si no hay)
export function enVentanilla(id, lado, x, y) {
  const vb = bordesVidrio(id);
  if (!vb) return null;
  const o = lado * 4, x0 = vb.bb[o], y0 = vb.bb[o + 1], dx = (vb.bb[o + 2] - x0) / VB_NX, dy = (vb.bb[o + 3] - y0) / VB_NY;
  let best = null, bd = 1e9;
  for (let j = 0; j < VB_NY; j++) for (let i = 0; i < VB_NX; i++) {
    if (vb.data[((lado * VB_NY + j) * VB_NX + i) * 2] < 40) continue;          // (a más de 1,2 cm del marco)
    const px = x0 + (i + 0.5) * dx, py = y0 + (j + 0.5) * dy, d = (px - x) ** 2 + (py - y) ** 2;
    if (d < bd) { bd = d; best = [px, py]; }
  }
  return best;
}

// los triángulos de una pieza (los de la carrocería con el centro dentro de su caja y de los materiales que pueden ser
// de ella), una geometría por material, en el sistema del coche. Se hace una vez por coche y pieza
function geoPieza(id, pz) {
  const e = lib.cars[id];
  if (!e) return null;
  const key = 'pz_' + pz.nombre;
  if (e[key] !== undefined) return e[key];
  const bit = TIPO_BIT[pz.tipo], out = [], min = [9, 9, 9], max = [-9, -9, -9];
  const lista = [];
  if (pz.objeto) { if (e.wing[0]) e.wing[0].traverse((q) => { if (q.isMesh) lista.push([q, true]); }); }
  else if (e.body[0]) e.body[0].traverse((q) => { if (q.isMesh) lista.push([q, false]); });
  const hinge = pz.objeto && e.extras && e.extras.wing_hinge ? v3(e.extras.wing_hinge) : null;
  for (const [q, todo] of lista) {
    const mats = Array.isArray(q.material) ? q.material : [q.material];
    const g = q.geometry, pa = g.attributes.position, na = g.attributes.normal, ua = g.attributes.uv, idx = g.index;
    const nTri = (idx ? idx.count : pa.count) / 3;
    const porMat = new Map();
    for (let t = 0; t < nTri; t++) {
      const grp = g.groups.length ? g.groups.find((gg) => t * 3 >= gg.start && t * 3 < gg.start + gg.count) : null;
      const mat = mats[grp ? grp.materialIndex : 0];
      if (!mat || !(todo || (MASCARA[mat.name] & bit))) continue;
      const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
      if (!todo) {
        const cx = (pa.getX(i0) + pa.getX(i1) + pa.getX(i2)) / 3, cy = (pa.getY(i0) + pa.getY(i1) + pa.getY(i2)) / 3, cz = (pa.getZ(i0) + pa.getZ(i1) + pa.getZ(i2)) / 3;
        if (cx < pz.min[0] || cx > pz.max[0] || cy < pz.min[1] || cy > pz.max[1] || cz < pz.min[2] || cz > pz.max[2]) continue;
        if (pz.ny > -1 && na && (na.getY(i0) + na.getY(i1) + na.getY(i2)) / 3 < pz.ny) continue;
      }
      let a = porMat.get(mat);
      if (!a) porMat.set(mat, (a = { p: [], n: [], uv: [] }));
      for (const i of [i0, i1, i2]) {
        let x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
        if (hinge) { x += hinge.x; y += hinge.y; z += hinge.z; }
        a.p.push(x, y, z);
        if (na) a.n.push(na.getX(i), na.getY(i), na.getZ(i));
        if (ua) a.uv.push(ua.getX(i), ua.getY(i));
        min[0] = Math.min(min[0], x); min[1] = Math.min(min[1], y); min[2] = Math.min(min[2], z);
        max[0] = Math.max(max[0], x); max[1] = Math.max(max[1], y); max[2] = Math.max(max[2], z);
      }
    }
    for (const [mat, a] of porMat) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
      if (a.n.length) geo.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3));
      if (a.uv.length) geo.setAttribute('uv', new THREE.Float32BufferAttribute(a.uv, 2));
      out.push({ geo, mat });
    }
  }
  if (!out.length) return (e[key] = null);
  let tri = 0; for (const o of out) tri += o.geo.attributes.position.count / 3;
  return (e[key] = { partes: out, min, max, centro: new THREE.Vector3((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2), tri });
}

// de los «extras» ([delante, lateral, alto], como en Blender) al sistema del juego (x delante, y arriba, z lateral)
const v3 = (a, o = 0) => new THREE.Vector3(a[o], a[o + 2], -a[o + 1]);
const GHOST = { glass: 0.1, lightglass: 0.0, def: 0.28 };
// Cada pieza de un coche es una llamada de dibujo, y en una carrera de ocho los coches eran más de la mitad de las del
// fotograma (tools/test/llamadas.mjs). Dos ahorros que no se ven:
// · La sombra la dan las piezas grandes: carrocería, bajos y fibra, y el neumático y la llanta de cada rueda. Lo menudo
//   (faros, pilotos, rejilla, cromados, escapes, disco) cae dentro de esa misma sombra, y dibujarlo en el mapa de
//   sombras eran 23 de las 35 llamadas de cada coche cercano.
// · A partir de cierta distancia de la cámara el coche pasa a su modelo sencillo (LEJOS, en metros), y antes de eso
//   deja de llevar lo que ya no se distingue (FINO): las pinzas de freno y los tornillos y el tapacubos de cada rueda.
//   En un móvil, con la pantalla pequeña y el procesador justo, las dos distancias son más cortas.
const SOMBRA_CUERPO = new Set(['paint', 'carbon', 'trim']), SOMBRA_RUEDA = new Set(['tyre', 'rim']);
const MENUDO_RUEDA = new Set(['trim', 'chrome']);
export const LEJOS = { low: 24, medium: 34, high: 45, ultra: 45 }, FINO = { low: 11, medium: 16, high: 28, ultra: 45 };

export class CarModel {
  constructor(spec, color = 0xcc2222, { ghost = false, world = null } = {}) {
    this.spec = spec; this.ghost = ghost; this.world = world;
    const src = this.src = lib.cars[spec.id] || placeholder(spec);
    this.env = !ghost && world && world.carEnv ? world.carEnv : null;
    this.group = new THREE.Group();
    this.group.name = 'car_' + spec.id;
    this.mats = { paint: [], brake: [], reverse: [], all: [], own: [], glass: [] };
    // daños (game/danos.js): los uniformes de este coche, que comparten todos los materiales de su carrocería, y lo que
    // está roto, para quien lo quiera leer (las luces de noche no encienden un faro roto)
    this.danoU = ghost ? null : uniformesDano();
    const vb = this.danoU && bordesVidrio(spec.id);
    if (vb) { this.danoU.uDanoVt.value = vb.tex; this.danoU.uDanoVb.value.set(vb.bb); }
    this.danos = { morro: 0, trasera: 0, izq: 0, der: 0, techo: 0, farosRotos: [false, false], pilotosRotos: [false, false], piezas: {}, cristales: [0, 0, 0, 0] };
    this.piezas = ghost ? [] : piezasDe(spec);
    if (this.danoU) this.piezas.forEach((pz, k) => {
      if (!pz || !pz.min) return;
      const B = this.danoU.uDanoB.value, o = k * 8;
      B.set([pz.min[0], pz.min[1], pz.min[2], pz.tipo, pz.max[0], pz.max[1], pz.max[2], pz.ny], o);
    });
    // cada coche lleva sus propios materiales (los de la biblioteca no se tocan): los de la carrocería, con los daños
    const clonCuerpo = new Map(), clonOtro = new Map();
    const own = (m, cuerpo) => {
      const map = cuerpo ? clonCuerpo : clonOtro;
      if (map.has(m)) return map.get(m);
      let c = m;
      const n = m.name;
      if (ghost) {
        c = new THREE.MeshBasicMaterial({ color: n === 'glass' || n === 'tyre' ? 0x0c2a3a : 0x7fd8ff, transparent: true, opacity: GHOST[n] ?? GHOST.def, depthWrite: false, fog: true });
        c.name = n; c.visible = n !== 'lightglass';
      } else {
        c = this._material(m, cuerpo ? this.danoU : null);
        this.mats.own.push(c);
        if (n === 'paint') this.mats.paint.push(c);
        else if (n === 'brakelight') this.mats.brake.push(c);
        else if (n === 'reverselight') this.mats.reverse.push(c);
        else if (n === 'glass' && cuerpo) this.mats.glass.push(c);
      }
      map.set(m, c); this.mats.all.push(c);
      return c;
    };
    const inst = (o, shadow, cuerpo = false) => {
      const c = o.clone(true);
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1);
      const opacas = [];
      c.traverse((q) => {
        if (!q.isMesh) return;
        q.material = Array.isArray(q.material) ? q.material.map((x) => own(x, cuerpo)) : own(q.material, cuerpo);
        const tr = q.material.transparent;
        q.castShadow = (shadow === true || (!!shadow && shadow.has(q.material.name))) && !ghost && !tr; q.receiveShadow = !ghost && !tr;
        if (!tr) opacas.push(q);
        if (ghost) q.renderOrder = 5; else if (tr) q.renderOrder = q.material.name === 'lightglass' ? 4 : 3;
      });
      // un modelo sin esas piezas (uno nuevo con otros nombres) da sombra entero, como siempre
      if (shadow && shadow !== true && !ghost && !opacas.some((q) => q.castShadow)) for (const q of opacas) q.castShadow = true;
      return c;
    };
    // carrocería: dos niveles de detalle
    this.body = new THREE.Group();
    this.bodyLod = [inst(src.body[0], SOMBRA_CUERPO, true), src.body[1] && src.body[1] !== src.body[0] ? inst(src.body[1], SOMBRA_CUERPO, true) : null];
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
    // ruedas: pivote (posición y dirección) -> giro -> lado (las derechas, vueltas del revés) -> piezas; la pinza va en el
    // pivote. Las cuatro ruedas se dibujan juntas: cada pieza (neumático, llanta, disco, tornillos…) es una malla con
    // cuatro instancias, en vez de una malla por rueda y pieza: de 28 llamadas de dibujo por coche a 7, y en la sombra
    // de 8 a 2 (tools/test/llamadas.mjs). Los pivotes siguen en la escena (clima.js y repeticion.js miran dónde está
    // cada rueda) y _ruedas() pone las instancias donde están ellos.
    const juego = (o, shadow) => {
      const c = inst(o, shadow), partes = [];
      c.updateMatrixWorld(true);
      c.traverse((q) => {
        if (!q.isMesh) return;
        const m = new THREE.InstancedMesh(q.geometry, q.material, 4);
        m.name = q.name; m.castShadow = q.castShadow; m.receiveShadow = q.receiveShadow; m.renderOrder = q.renderOrder;
        m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        this.group.add(m);
        // (lo menudo: tornillos y tapacubos, que de lejos no se ven)
        partes.push({ m, rel: q.matrixWorld.clone(), menudo: !Array.isArray(q.material) && MENUDO_RUEDA.has(q.material.name) });
      });
      return partes;
    };
    this.ruedas = [juego(src.wheel[0], SOMBRA_RUEDA), src.wheel[1] && src.wheel[1] !== src.wheel[0] ? juego(src.wheel[1], false) : null];
    if (this.ruedas[1]) for (const p of this.ruedas[1]) p.m.visible = false;
    this.pinzas = src.caliper[0] ? juego(src.caliper[0], false) : null;
    this.wheels = [];
    const pos = [[spec.wb / 2, -spec.trackF / 2], [spec.wb / 2, spec.trackF / 2], [-spec.wb / 2, -spec.trackR / 2], [-spec.wb / 2, spec.trackR / 2]];
    for (let i = 0; i < 4; i++) {
      const pivot = new THREE.Group(), spin = new THREE.Group(), lado = new THREE.Object3D();
      if (i & 1) lado.rotation.y = Math.PI;
      spin.add(lado); pivot.add(spin);
      let cal = null;
      if (this.pinzas) { cal = new THREE.Object3D(); if (i & 1) cal.rotation.x = Math.PI; pivot.add(cal); }
      this.group.add(pivot);
      pivot.position.set(pos[i][0], spec.wheelR, pos[i][1]);
      this.wheels.push({ pivot, spin, lado, cal, right: !!(i & 1) });
    }
    this._ruedas();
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
    this.lod = 0; this.fino = true; this.ala = true; this.brakeOn = -1; this.revOn = -1;
    this.setColor(color);
  }

  // un material de la biblioteca, propio de este coche (U = uniformes de daño, para los de la carrocería)
  _material(m, U) {
    const n = m.name, spec = this.spec, world = this.world;
    const c = m.clone(); c.name = n; c.userData = { ...m.userData };
    if (Object.prototype.hasOwnProperty.call(m, 'onBeforeCompile')) c.onBeforeCompile = m.onBeforeCompile;
    if (Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey')) c.customProgramCacheKey = m.customProgramCacheKey;
    if (n === 'paint2') { if (spec.color2 != null) c.color.setHex(spec.color2); this._espejo(c); }
    else if (n === 'rim') {
      if (spec.llanta != null) c.color.setHex(spec.llanta);
      if (spec.llantaPintada) { c.metalness = 0.62; c.roughness = 0.34; }           // aleación pintada, no metal pulido
    } else if (n === 'caliper') { if (spec.pinza != null) c.color.setHex(spec.pinza); }
    else if (n === 'glass' && spec.cristal) {                                          // cristales tintados de este coche
      if (spec.cristal.color != null) c.color.setHex(spec.cristal.color);
      if (spec.cristal.opacidad != null) c.opacity = spec.cristal.opacidad;
      if (spec.cristal.reflejo != null) c.userData.envGain = spec.cristal.reflejo;
    }
    if (U) conDanos(c, U);
    if (world && c.isMeshStandardMaterial && !c.transparent) world.addAO(c);
    if (this.env && c.isMeshStandardMaterial) this.env.use(c);
    return c;
  }

  setColor(hex) { this.color = hex; for (const m of this.mats.paint) { m.color.setHex(hex); this._espejo(m); } }
  // en una carrocería oscura lo que se ve es lo que refleja el barniz: se refuerza (hasta ×1,7 en negro), o con la
  // exposición del juego el coche sería una silueta. En los colores claros, lo medido
  _espejo(m) {
    const c = m.color, l = Math.max(c.r, c.g, c.b);
    m.userData.envGain = 1 + 0.7 * (1 - THREE.MathUtils.smoothstep(l, 0.01, 0.25));
    if (this.env) this.env.repasa(m);
  }

  // ---- daños (los decide game/danos.js; aquí solo se ponen en los uniformes)
  danoActivo(si) { if (this.danoU) this.danoU.uDanoK.value.w = si ? 1 : 0; }
  // abolladura i: centro y radio, hacia dónde empuja y cuánto (m), rayones y pintura levantada (0..1) y semilla
  ponAbolladura(i, cx, cy, cz, r, ux, uy, uz, d, raya, chip, sem) {
    const U = this.danoU; if (!U) return;
    U.uDanoC.value.set([cx, cy, cz, r], i * 4); U.uDanoD.value.set([ux, uy, uz, d], i * 4); U.uDanoS.value.set([raya, chip, sem, 0], i * 4);
  }
  // roce de un lado (0 izquierdo, 1 derecho): de x0 a x1 (m), cuánto (0..1.6) y a qué altura
  ponRoce(lado, x0, x1, k, y) { const U = this.danoU; if (U) U.uDanoR.value.set([x0, x1, k, y], lado * 4); }
  // pieza k (CarModel.piezas): cuánto le falta (0 en su sitio, 1 fuera)
  ponPieza(k, falta) {
    const U = this.danoU, pz = this.piezas[k]; if (!U || !pz) return;
    U.uDanoP.value[k] = pz.min ? falta : 0;
    let hay = 0; for (let i = 0; i < 8; i++) if (U.uDanoP.value[i] > 0) hay = 1;
    U.uDanoK.value.y = hay;
    if (pz.objeto && this.wing) { this.wingFuera = falta > 0.5; this.wing.visible = !this.wingFuera && (this.ala || !this.bodyLod[1]); }
    this.danos.piezas[pz.nombre] = falta > 0.5;
  }
  // faros y pilotos rotos (se apagan)
  ponLuces(faroI, faroD, pilotoI, pilotoD) {
    const U = this.danoU; if (!U) return;
    U.uDanoL.value.set(faroI ? 1 : 0, faroD ? 1 : 0, pilotoI ? 1 : 0, pilotoD ? 1 : 0);
    const d = this.danos; d.farosRotos[0] = !!faroI; d.farosRotos[1] = !!faroD; d.pilotosRotos[0] = !!pilotoI; d.pilotosRotos[1] = !!pilotoD;
  }
  // cristal k (0 delantero, 1 trasero, 2 izquierdo, 3 derecho): dónde empieza la grieta y su nivel (1 agrietado, 2 roto)
  ponCristal(k, cx, cy, cz, nivel) {
    const U = this.danoU; if (!U) return;
    U.uDanoG.value.set([cx, cy, cz, nivel], k * 4);
    const G = U.uDanoG.value; U.uDanoK.value.z = G[3] > 0 || G[7] > 0 || G[11] > 0 || G[15] > 0 ? 1 : 0;
    this.danos.cristales[k] = nivel;
  }
  // todo como nuevo
  danoReset() {
    const U = this.danoU; if (!U) return;
    for (const k of ['uDanoC', 'uDanoD', 'uDanoS', 'uDanoR', 'uDanoP', 'uDanoG']) U[k].value.fill(0);
    U.uDanoL.value.set(0, 0, 0, 0); U.uDanoK.value.set(0, 0, 0, U.uDanoK.value.w);
    const d = this.danos; d.morro = d.trasera = d.izq = d.der = d.techo = 0; d.farosRotos[0] = d.farosRotos[1] = d.pilotosRotos[0] = d.pilotosRotos[1] = false;
    d.piezas = {}; d.cristales.fill(0);
    if (this.wing) { this.wingFuera = false; this.wing.visible = this.ala || !this.bodyLod[1]; }
  }
  // el cristal también por dentro (la vista interior ve las grietas del parabrisas): solo en el coche que se conduce
  cristalPorDentro() {
    for (const m of this.mats.glass) { if (m.side === THREE.DoubleSide) continue; m.side = THREE.DoubleSide; m.forceSinglePass = true; m.needsUpdate = true; }
  }
  // la copia de la pieza k que sale volando (la carrocería la hunde con ponPieza): un grupo con su pivote en el centro de
  // la pieza, con las abolladuras que tenía al soltarse. Quien la pide la mueve y la suelta (dispose)
  soltar(k) {
    const pz = this.piezas[k];
    if (!pz || this.ghost || !this.danoU) return null;
    const G = geoPieza(this.spec.id, pz);
    if (!G) return null;
    const U = this.danoU, P = {};
    for (const key in U) { const v = U[key].value; P[key] = { value: v && v.isVector4 ? v.clone() : v && v.slice ? v.slice() : v }; }
    P.uDanoPz.value = 1; P.uDanoK.value.y = 0;
    const grupo = new THREE.Group(), hijo = new THREE.Group();
    grupo.name = 'pieza_' + pz.nombre; grupo.add(hijo);
    hijo.position.copy(G.centro).negate();
    const mats = [], pts = [];
    for (const parte of G.partes) {
      const mat = this._material(parte.mat, P);
      if (parte.mat.name === 'paint') { mat.color.setHex(this.color); this._espejo(mat); }        // (con el mismo reflejo que la carrocería)
      if (!mat.transparent) mat.side = THREE.DoubleSide;                     // suelta se ve también por dentro
      mats.push(mat);
      // unos cuantos puntos de la pieza (desde su centro), para saber qué toca el suelo
      const pa = parte.geo.attributes.position.array, paso = Math.max(1, Math.floor(pa.length / 3 / 120));
      for (let i = 0; i < pa.length; i += 3 * paso) pts.push(pa[i] - G.centro.x, pa[i + 1] - G.centro.y, pa[i + 2] - G.centro.z);
      const mesh = new THREE.Mesh(parte.geo, mat);
      mesh.castShadow = !mat.transparent; mesh.receiveShadow = !mat.transparent;
      if (mat.transparent) mesh.renderOrder = 3;
      hijo.add(mesh);
    }
    return { grupo, centro: G.centro, min: G.min, max: G.max, tri: G.tri, mats, pts: new Float32Array(pts), dispose: () => { grupo.removeFromParent(); for (const m of mats) { if (this.env) this.env.drop(m); m.dispose(); } } };
  }
  setOpacity(a) { if (this.ghost) for (const m of this.mats.all) m.opacity = (GHOST[m.name] ?? GHOST.def) * a; }

  // l: 0 el modelo completo, 1 el sencillo; fino: con lo menudo de las ruedas (pinzas, tornillos y tapacubos);
  // ala: con el alerón (el modelo sencillo no lo lleva, y a menos de 45 m se echa de menos)
  setLod(l, fino = l === 0, ala = l === 0) {
    if (l === this.lod && fino === this.fino && ala === this.ala) return;
    this.lod = l; this.fino = fino; this.ala = ala;
    if (this.bodyLod[1]) { this.bodyLod[0].visible = l === 0; this.bodyLod[1].visible = l === 1; }
    const R = this.ruedas;
    for (const p of R[0]) p.m.visible = (l === 0 || !R[1]) && (!p.menudo || fino);
    if (R[1]) for (const p of R[1]) p.m.visible = l === 1;
    if (this.pinzas) for (const p of this.pinzas) p.m.visible = l === 0 && fino;
    if (this.wing && this.bodyLod[1]) this.wing.visible = ala && !this.wingFuera;
    this._ruedas();
  }
  // las instancias de las ruedas (y las pinzas) donde están sus pivotes, en el sistema del coche
  _ruedas() {
    const R = this.ruedas, vis = R[1] && this.lod === 1 ? R[1] : R[0], pz = this.pinzas && this.pinzas.length && this.pinzas[0].m.visible ? this.pinzas : null;
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.pivot.updateMatrix(); w.spin.updateMatrix(); w.lado.updateMatrix();
      _mw.multiplyMatrices(w.pivot.matrix, w.spin.matrix).multiply(w.lado.matrix);
      for (const p of vis) p.m.setMatrixAt(i, _mp.multiplyMatrices(_mw, p.rel));
      if (pz) {
        w.cal.updateMatrix(); _mw.multiplyMatrices(w.pivot.matrix, w.cal.matrix);
        for (const p of pz) p.m.setMatrixAt(i, _mp.multiplyMatrices(_mw, p.rel));
      }
    }
    for (const p of vis) p.m.instanceMatrix.needsUpdate = true;
    if (pz) for (const p of pz) p.m.instanceMatrix.needsUpdate = true;
  }
  // el nivel que toca a esta distancia de la cámara (al cuadrado), según la calidad
  lodA(d2) {
    const a = LEJOS[Q.tier] ?? LEJOS.high, b = FINO[Q.tier] ?? FINO.high;
    // (con margen: vuelve a lo detallado un 10 % más cerca de donde lo dejó. Un rival que se mantenía justo en el límite
    // cambiaba de modelo una y otra vez, a la vista)
    const cerca = (r, ya) => d2 < (ya ? r * r : r * r * 0.81);
    this.setLod(cerca(a, this.lod === 0) ? 0 : 1, cerca(b, this.fino), cerca(45, this.ala));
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
    if (camPos) this.lodA(camPos.distanceToSquared(g.position));
    this._ruedas();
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
    this._ruedas();
  }

  lights(brake, reverse) {
    if (this.ghost) return;
    if (brake !== this.brakeOn) { this.brakeOn = brake; for (const m of this.mats.brake) m.emissiveIntensity = brake ? LUZ.freno : LUZ.frenoOff; }
    if (reverse !== this.revOn) { this.revOn = reverse; for (const m of this.mats.reverse) m.emissiveIntensity = reverse ? LUZ.atras : 0; }
  }

  dispose() {
    this.group.removeFromParent();
    for (const ps of [...this.ruedas, this.pinzas]) if (ps) for (const p of ps) p.m.dispose();   // (sus búferes de instancias)
    for (const m of this.ghost ? this.mats.all : this.mats.own) { if (this.env) this.env.drop(m); m.dispose(); }
  }
}
const _e = new THREE.Euler(), _mw = new THREE.Matrix4(), _mp = new THREE.Matrix4();
