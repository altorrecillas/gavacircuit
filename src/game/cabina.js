// La cabina del coche que se conduce (vista interior): salpicadero, relojes que marcan, volante que gira, asientos,
// puertas y el forro de techo y pilares, hecho con la propia carrocería vuelta del revés (las ventanillas son las del
// coche). Sale de assets/models/racecars_int.glb (tools/blender/build_interiors.py), que se carga aparte y solo se
// monta en el coche del jugador:
//   rc_<id>_int                  lo que no se mueve          rc_<id>_int_wheel            el volante
//   rc_<id>_int_needle_<nombre>  las agujas                  (y en los «extras» de rc_<id>_int: ojo, ejes, retrovisor)
// La luz de dentro:
//   · ambiente: cada vértice trae la luz de cielo que le llega y cuánto cielo ve (COLOR_0, horneado en Blender con la
//     carrocería delante) y la luz ambiente y los reflejos se multiplican por eso: bajo el salpicadero está oscuro,
//     junto al cristal no. La luz ambiente del juego es la del mapa de entorno (reflejos.js), así que los materiales de
//     la cabina lo llevan entero y lo que se rebaja aparte, por material, son los reflejos;
//   · sol: el mapa de sombras del mundo (9 cm por píxel) no da para un salpicadero, así que la cabina tiene el suyo
//     (carrocería + cabina vistas desde el sol, 3 mm por píxel): el sol entra por las ventanillas y las manchas de luz
//     se mueven por el salpicadero al girar. La sombra del mundo se lee por encima del techo (edificios y árboles sí
//     oscurecen la cabina; la sombra basta del propio coche, no).
// Las esferas y las pantallas se dibujan aquí (lienzos): nada se descarga.
import * as THREE from 'three';
import { Q } from '../core/quality.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { tuneMaterial } from './carModel.js';
import { withSSAO, ssaoUniforms } from '../render/ssao.js';

const lib = { cars: {}, promise: null };
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// de los «extras» ([delante, izquierda, alto], como en Blender) al sistema del coche en el juego (x delante, y arriba, z derecha)
const v3 = (a) => new THREE.Vector3(a[0], a[2], -a[1]);

export function loadInteriors(url = 'assets/models/racecars_int.glb') {
  if (lib.promise) return lib.promise;
  lib.promise = new GLTFLoader().loadAsync(url).then((gltf) => {
    gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => {
      const m = /^rc_([a-z0-9]+)_int(?:_(wheel|needle_([a-z0-9]+)))?$/.exec(o.name);
      if (!m) return;
      const e = lib.cars[m[1]] ||= { int: null, wheel: null, needles: {}, extras: {} };
      if (!m[2]) { e.int = o; e.extras = o.userData || {}; } else if (m[2] === 'wheel') e.wheel = o; else e.needles[m[3]] = o;
    });
    return lib;
  }).catch((e) => { console.warn('sin cabinas (' + url + '): la vista interior usa la del capó', e.message || e); lib.promise = null; return lib; });        // (y se vuelve a pedir en la siguiente carrera)
  return lib.promise;
}
// dónde van los ojos del piloto de un coche ([delante, alto, derecha] desde el origen del modelo), si su cabina está cargada
export function ojoDe(id) { const c = lib.cars[id]; return c && c.int && c.extras.eye ? [c.extras.eye[0], c.extras.eye[2], -c.extras.eye[1]] : null; }

// ---------------------------------------------------------------------------------------------- texturas (lienzos)
const TEX = {};
const lienzo = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
function rnd(seed) { let s = seed >>> 0; return () => ((s = Math.imul(s ^ (s >>> 15), 2246822507) + 0x9e3779b9 | 0) >>> 0) / 4294967296; }
function relieve(c, rep, aniso = 8) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); t.anisotropy = aniso; t.flipY = false;
  return t;
}
// grano de cuero: celdas de bordes hundidos (ruido de Worley que se repite)
function texCuero() {
  if (TEX.cuero) return TEX.cuero;
  const N = 256, G = 20, c = lienzo(N, N), g = c.getContext('2d'), im = g.createImageData(N, N), r = rnd(7);
  const px = new Float32Array(G * G), py = new Float32Array(G * G);
  for (let i = 0; i < G * G; i++) { px[i] = r(); py[i] = r(); }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const fx = x / N * G, fy = y / N * G, cx = Math.floor(fx), cy = Math.floor(fy);
    let d1 = 9, d2 = 9;
    for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
      const gx = (cx + i + G) % G, gy = (cy + j + G) % G, k = gy * G + gx;
      const dx = cx + i + px[k] - fx, dy = cy + j + py[k] - fy, d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    const e = clamp((Math.sqrt(d2) - Math.sqrt(d1)) * 3.2, 0, 1), v = 96 + 130 * e * (2 - e) + (r() - 0.5) * 18, k = (y * N + x) * 4;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return (TEX.cuero = relieve(c, 22));
}
// tela del techo y moqueta: ruido fino (la moqueta, más basto)
function texRuido(key, n, rep, amp, tramado) {
  if (TEX[key]) return TEX[key];
  const c = lienzo(n, n), g = c.getContext('2d'), im = g.createImageData(n, n), r = rnd(key.length * 31 + n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const t = tramado ? ((x & 3) < 2 ? 14 : -14) + ((y & 3) < 2 ? 10 : -10) : 0, v = 128 + t + (r() - 0.5) * amp, k = (y * n + x) * 4;
    im.data[k] = im.data[k + 1] = im.data[k + 2] = v; im.data[k + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return (TEX[key] = relieve(c, rep, 4));
}
// aluminio cepillado: rayas a lo largo
function texCepillado() {
  if (TEX.alu) return TEX.alu;
  const W = 256, H = 256, c = lienzo(W, H), g = c.getContext('2d'), r = rnd(11);
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  for (let i = 0; i < 1400; i++) {
    const y = r() * H, x = r() * W, l = 30 + r() * 180, v = 100 + r() * 70;
    g.strokeStyle = `rgba(${v},${v},${v},0.35)`; g.lineWidth = 0.6 + r() * 0.8;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + l, y); g.stroke();
    if (x + l > W) { g.beginPath(); g.moveTo(x - W, y); g.lineTo(x + l - W, y); g.stroke(); }
  }
  return (TEX.alu = relieve(c, 9));
}

// esfera de un reloj: f = { max, a0, a1 (rad desde arriba, + = sentido antihorario), paso, sub, rojo, rotulo, k (divide los números), estilo }
function texEsfera(f) {
  const N = 512, c = lienzo(N, N), g = c.getContext('2d'), R = N / 2, st = f.estilo || {};
  const fondo = g.createRadialGradient(R, R, R * 0.1, R, R, R);
  fondo.addColorStop(0, st.fondo0 || '#17181a'); fondo.addColorStop(1, st.fondo1 || '#0a0a0b');
  g.fillStyle = fondo; g.fillRect(0, 0, N, N);
  const dir = (v) => { const a = f.a0 + (f.a1 - f.a0) * v / f.max; return [-Math.sin(a), -Math.cos(a)]; };
  const tinta = st.tinta || '#f1efe9';
  if (f.rojo != null) {                                                         // zona roja
    g.strokeStyle = st.rojo || '#e02a1f'; g.lineWidth = R * 0.055; g.beginPath();
    for (let v = f.rojo; v <= f.max + 1e-6; v += (f.max - f.rojo) / 24) { const [x, y] = dir(v); g.lineTo(R + x * R * 0.905, R + y * R * 0.905); }
    g.stroke();
  }
  g.strokeStyle = tinta; g.lineCap = 'butt';
  const sub = f.sub || f.paso / 2;
  for (let v = 0; v <= f.max + 1e-6; v += sub) {
    const mayor = Math.abs(v / f.paso - Math.round(v / f.paso)) < 1e-6, [x, y] = dir(v);
    g.lineWidth = mayor ? R * 0.026 : R * 0.012;
    g.beginPath(); g.moveTo(R + x * R * (mayor ? 0.80 : 0.865), R + y * R * (mayor ? 0.80 : 0.865)); g.lineTo(R + x * R * 0.94, R + y * R * 0.94); g.stroke();
  }
  g.fillStyle = tinta; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = `${st.peso || 600} ${Math.round(R * (st.cuerpo || 0.15))}px ${st.letra || '"Helvetica Neue", Arial, sans-serif'}`;
  for (let v = 0; v <= f.max + 1e-6; v += f.paso * (f.cada || 1)) { const [x, y] = dir(v); g.fillText(String(Math.round(v / (f.k || 1))), R + x * R * 0.635, R + y * R * 0.635); }
  g.font = `500 ${Math.round(R * 0.075)}px "Helvetica Neue", Arial, sans-serif`; g.fillStyle = st.rotulo || '#b9b7b0';
  if (f.rotulo) g.fillText(f.rotulo, R, R * (st.rotuloY || 1.42));
  if (f.rotulo2) g.fillText(f.rotulo2, R, R * 0.62);
  g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 2; g.beginPath(); g.arc(R, R, R * 0.975, 0, 7); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.flipY = false;
  return t;
}

// lo que pintan las pantallas, por estilo de coche: d = { kmh, rpm, redline, marcha, vuelta, mejor, pos, de, nitro, t }
const mmss = (ms) => { if (!(ms > 0)) return '-:--.---'; const s = ms / 1000, m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(3).padStart(6, '0')}`; };
const PANTALLAS = {
  // cristal líquido pequeño bajo el cuentavueltas: marcha y parcial, en ámbar
  urbano(g, W, H, d) {
    g.fillStyle = '#1a0d02'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ff9a2a'; g.textBaseline = 'middle'; g.textAlign = 'left';
    g.font = `700 ${H * 0.74}px "Courier New", monospace`; g.fillText(String(d.marcha), W * 0.06, H * 0.54);
    g.textAlign = 'right'; g.font = `700 ${H * 0.5}px "Courier New", monospace`; g.fillText(Math.round(d.kmh) + '', W * 0.95, H * 0.36);
    g.font = `700 ${H * 0.26}px "Courier New", monospace`; g.fillText('km/h', W * 0.95, H * 0.78);
  },
  // la radio: una línea de texto
  radio(g, W, H, d) {
    g.fillStyle = '#160b02'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#ff9a2a'; g.textBaseline = 'middle'; g.textAlign = 'left'; g.font = `700 ${H * 0.62}px "Courier New", monospace`;
    g.fillText(d.vuelta > 0 ? 'VUELTA ' + mmss(d.vuelta).slice(0, 7) : 'GAVA FM 98.7', W * 0.04, H * 0.55);
  },
  // entre los dos relojes: la marcha y la velocidad, en blanco
  marcha(g, W, H, d) {
    g.fillStyle = '#050608'; g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = d.rpm > d.redline * 0.93 ? '#ff3a24' : '#f2f4f7';
    g.font = `800 ${H * 0.82}px "Helvetica Neue", Arial, sans-serif`; g.fillText(String(d.marcha), W * 0.07, H * 0.55);
    g.fillStyle = '#f2f4f7'; g.textAlign = 'right'; g.font = `700 ${H * 0.5}px "Helvetica Neue", Arial, sans-serif`; g.fillText(String(Math.round(d.kmh)), W * 0.95, H * 0.40);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `500 ${H * 0.22}px "Helvetica Neue", Arial, sans-serif`; g.fillText('km/h', W * 0.95, H * 0.80);
  },
  // la pantalla de la consola de un gran turismo: circuito, vuelta, tiempos y posición
  consola(g, W, H, d) {
    const f = (k, peso = 600) => `${peso} ${Math.round(H * k)}px "Helvetica Neue", Arial, sans-serif`;
    const fondo = g.createLinearGradient(0, 0, 0, H); fondo.addColorStop(0, '#0d1420'); fondo.addColorStop(1, '#05080d');
    g.fillStyle = fondo; g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#7fb6ff'; g.font = f(0.075, 700); g.fillText('GAVÀ CIRCUIT', W * 0.05, H * 0.11);
    g.fillStyle = '#eef3fa'; g.font = f(0.15, 700); g.fillText(d.circuito || 'Gavà', W * 0.05, H * 0.27);
    g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = f(0.07, 500);
    g.fillText(d.km ? d.km.toFixed(2).replace('.', ',') + ' km' : '', W * 0.05, H * 0.40);
    g.textAlign = 'right'; g.fillText(d.nVueltas > 1 ? `VUELTA ${d.nVuelta || 1} / ${d.nVueltas}` : 'CONTRARRELOJ', W * 0.95, H * 0.11);
    if (d.de > 1) { g.fillStyle = '#eef3fa'; g.font = f(0.2, 800); g.fillText(`${d.pos}º`, W * 0.95, H * 0.30); g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = f(0.07, 500); g.fillText(`de ${d.de}`, W * 0.95, H * 0.44); }
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(W * 0.05, H * 0.5, W * 0.9, 2);
    const fila = (y, rot, ms, col) => {
      g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = f(0.075, 500); g.fillText(rot, W * 0.05, y);
      g.textAlign = 'right'; g.fillStyle = col; g.font = `600 ${Math.round(H * 0.115)}px "Courier New", monospace`; g.fillText(mmss(ms), W * 0.95, y);
    };
    fila(H * 0.62, 'ESTA VUELTA', d.vuelta, '#eef3fa'); fila(H * 0.76, 'ÚLTIMA', d.ultima, '#c9d3e0'); fila(H * 0.90, 'MEJOR', d.mejor, '#ffc24a');
  },
  // ordenador de tramo de un coche de rally: tiempo de la vuelta y diferencia con la mejor
  tramo(g, W, H, d) {
    g.fillStyle = '#0b0f08'; g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillStyle = '#b6ff5c';
    g.font = `700 ${H * 0.2}px "Courier New", monospace`; g.fillText('TRAMO', W * 0.04, H * 0.2);
    g.textAlign = 'right'; g.fillText(d.nVueltas > 1 ? `V${d.nVuelta || 1}/${d.nVueltas}` : 'CRONO', W * 0.96, H * 0.2);
    g.textAlign = 'left'; g.font = `700 ${H * 0.5}px "Courier New", monospace`; g.fillText(mmss(d.vuelta), W * 0.04, H * 0.66);
    if (d.delta != null && isFinite(d.delta)) {
      g.textAlign = 'right'; g.fillStyle = d.delta <= 0 ? '#5cff8a' : '#ff6a4a'; g.font = `700 ${H * 0.26}px "Courier New", monospace`;
      g.fillText((d.delta <= 0 ? '-' : '+') + (Math.abs(d.delta) / 1000).toFixed(2), W * 0.96, H * 0.72);
    }
  },
  // la pantallita de ajustes de un hiperdeportivo: modo, reparto de frenada, nitro y pedales
  ajustes(g, W, H, d) {
    g.fillStyle = '#04070a'; g.fillRect(0, 0, W, H);
    g.textBaseline = 'middle'; g.textAlign = 'left';
    g.fillStyle = '#ffd21f'; g.font = `800 ${H * 0.17}px "Helvetica Neue", Arial, sans-serif`; g.fillText('PISTA', W * 0.07, H * 0.16);
    g.fillStyle = 'rgba(255,255,255,0.6)'; g.font = `500 ${H * 0.1}px "Helvetica Neue", Arial, sans-serif`;
    g.textAlign = 'right'; g.fillText('FRENOS 58 %', W * 0.93, H * 0.16);
    const barra = (y, rot, k, col) => {
      g.textAlign = 'left'; g.fillStyle = 'rgba(255,255,255,0.6)'; g.fillText(rot, W * 0.07, y);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(W * 0.36, y - H * 0.045, W * 0.57, H * 0.09);
      g.fillStyle = col; g.fillRect(W * 0.36, y - H * 0.045, W * 0.57 * clamp(k, 0, 1), H * 0.09);
    };
    barra(H * 0.42, 'NITRO', d.nitro, '#36c5ff'); barra(H * 0.62, 'GAS', d.gas || 0, '#5cff8a'); barra(H * 0.82, 'FRENO', d.freno || 0, '#ff5a4a');
  },
  // cuadro digital genérico: barra de vueltas, marcha grande, velocidad y tiempos
  digital(g, W, H, d, st = {}) {
    const col = st.color || '#e9f2ff', ac = st.acento || '#ff5a1f';
    g.fillStyle = st.fondo || '#05070a'; g.fillRect(0, 0, W, H);
    const k = clamp(d.rpm / d.redline, 0, 1.05), n = 28;
    for (let i = 0; i < n; i++) {
      const on = i / n < k, x = W * (0.04 + 0.92 * i / n), h = H * (0.10 + 0.10 * (i / n));
      g.fillStyle = on ? (i / n > 0.86 ? '#ff2a1f' : i / n > 0.7 ? '#ffc21f' : col) : 'rgba(255,255,255,0.09)';
      g.fillRect(x, H * 0.26 - h, W * 0.92 / n * 0.72, h);
    }
    g.textBaseline = 'middle'; g.textAlign = 'center'; g.fillStyle = k > 0.93 ? '#ff2a1f' : col;
    g.font = `800 ${H * 0.52}px "Helvetica Neue", Arial, sans-serif`; g.fillText(String(d.marcha), W * 0.5, H * 0.60);
    g.fillStyle = col; g.textAlign = 'left'; g.font = `700 ${H * 0.26}px "Helvetica Neue", Arial, sans-serif`; g.fillText(String(Math.round(d.kmh)), W * 0.05, H * 0.54);
    g.font = `500 ${H * 0.09}px "Helvetica Neue", Arial, sans-serif`; g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillText('km/h', W * 0.05, H * 0.74);
    g.fillText('VUELTA', W * 0.68, H * 0.40); g.fillText('MEJOR', W * 0.68, H * 0.66);
    g.fillStyle = col; g.font = `600 ${H * 0.13}px "Courier New", monospace`; g.fillText(mmss(d.vuelta), W * 0.68, H * 0.52); g.fillStyle = ac; g.fillText(mmss(d.mejor), W * 0.68, H * 0.78);
    if (d.de > 1) { g.fillStyle = 'rgba(255,255,255,0.55)'; g.font = `600 ${H * 0.11}px "Helvetica Neue", Arial, sans-serif`; g.fillText(`P${d.pos}/${d.de}`, W * 0.05, H * 0.90); }
    g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(W * 0.30, H * 0.90, W * 0.40, H * 0.035); g.fillStyle = '#36c5ff'; g.fillRect(W * 0.30, H * 0.90, W * 0.40 * clamp(d.nitro, 0, 1), H * 0.035);
  },
};

const ATRAS = [0.22, 0.42, 0.78, 0.80];           // la ventana del fotómetro al mirar atrás: la luneta

// ---------------------------------------------------------------------------------------------- materiales
// el parche de luz de cabina (cielo visible por vértice + sombra solar propia + sombra del mundo leída por encima del techo)
function cabinado(m, U, reflejo = 1) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    Object.assign(sh.uniforms, U);
    sh.vertexShader = 'attribute vec4 color;\nvarying vec2 vCabCielo;\nvarying vec3 vCabS;\nuniform mat4 uCabL;\nuniform vec3 uCabSol;\n' + sh.vertexShader.replace('#include <shadowmap_vertex>', `#include <shadowmap_vertex>
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
	vDirectionalShadowCoord[ 0 ] = directionalShadowMatrix[ 0 ] * ( worldPosition + vec4( uCabSol * 2.6, 0.0 ) );
#endif
	vCabCielo = color.rg;
	vCabS = ( uCabL * vec4( transformed, 1.0 ) ).xyz;`);
    sh.fragmentShader = `varying vec2 vCabCielo;\nvarying vec3 vCabS;\nuniform vec4 uCabTex;\nuniform vec4 uCabAmb;\nuniform vec4 uCabEnv;\nuniform sampler2D uCabMap;
// cuánta luz ambiente llega a este punto: lo horneado (cuánto cielo ve, con sus rebotes), levantado en lo oscuro y con
// techo en lo claro, como lo ve un ojo hecho a la penumbra del coche
// (en el borde de una pieza el suavizado MSAA evalúa el punto un poco por fuera del triángulo y lo horneado sale algo
// negativo: pow() de un negativo no es un número, y se veía un punto negro con un halo blanco a través de la luna)
float cabAmb() { return uCabAmb.x + uCabAmb.w * ( 1.0 - exp( -3.7 * pow( clamp( vCabCielo.x, 1e-5, 1.0 ), 0.4 ) ) ); }
float cabSombra( float nl ) {
	if ( uCabTex.z < 0.5 ) return smoothstep( 0.1, 0.6, vCabCielo.y );
	vec2 uv = vCabS.xy * 0.5 + 0.5;
	if ( uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0 ) return 1.0;
	float z = vCabS.z + uCabTex.y * ( 1.0 + 4.0 * ( 1.0 - nl ) );
	vec2 st = uv * uCabTex.x - 0.5, f = fract( st ), base = ( floor( st ) + 0.5 ) / uCabTex.x;
	float s = 0.0;
	for ( int j = -1; j <= 2; j ++ ) for ( int i = -1; i <= 2; i ++ ) {
		float w = ( i == -1 ? 1.0 - f.x : i == 2 ? f.x : 1.0 ) * ( j == -1 ? 1.0 - f.y : j == 2 ? f.y : 1.0 );
		s += w * step( texture2D( uCabMap, base + vec2( float( i ), float( j ) ) / uCabTex.x ).r, z );
	}
	return s / 9.0;
}
` + sh.fragmentShader.replace('#include <lights_fragment_maps>', `{
	#if NUM_DIR_LIGHTS > 0
	float cabNL = saturate( dot( geometryNormal, directionalLights[ 0 ].direction ) );
	#else
	float cabNL = 1.0;
	#endif
	float cabK = cabSombra( cabNL ) * uCabAmb.y;
	reflectedLight.directDiffuse *= cabK; reflectedLight.directSpecular *= cabK;
	irradiance = mix( vec3( dot( irradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) ), irradiance, 0.5 ) * cabAmb() * uCabAmb.y;
}
#include <lights_fragment_maps>`).replace('#include <lights_fragment_end>', `{
	// el azul del cielo, a medias: lo que entra por los cristales ha rebotado ya en la calle y en la propia cabina
	iblIrradiance = mix( vec3( dot( iblIrradiance, vec3( 0.2126, 0.7152, 0.0722 ) ) ), iblIrradiance, 0.5 );
	// sin el reflejo de la calle (calidad media y baja) el mapa de entorno es el cielo solo, varias veces más claro y
	// con el sol dentro: ahí la luz ambiente de la cabina es un nivel fijo, a juego con el día
	iblIrradiance = ( uCabEnv.w > 0.5 ? uCabEnv.rgb : iblIrradiance ) * cabAmb() * uCabAmb.y;
	float cabR = mix( uCabAmb.z, 1.0, clamp( vCabCielo.y, 0.0, 1.0 ) ) * uCabAmb.y * ${reflejo.toFixed(3)} * ( uCabEnv.w > 0.5 ? 0.3 : 1.0 );
	radiance *= cabR; clearcoatRadiance *= cabR;
}
#include <lights_fragment_end>`);
  };
  m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|cab' + reflejo; };
  return m;
}

// Lo que no debe estirar el desenfoque de velocidad (la cabina y la carrocería propia, que van con la cámara) lo dice el
// canal alfa de la imagen: estos materiales escriben NITIDO (0 desde dentro) y el paso final (post.js) ni desenfoca esos
// píxeles ni los mezcla en los de la calle. Los transparentes (cristales) no se tocan: su alfa es su mezcla.
const NITIDO = { value: 1 };
function nitido(m) {
  if (!m || m.transparent || m.userData.cabNitido) return m;
  m.userData.cabNitido = true;
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = function (sh, r) {
    if (prev) prev.call(this, sh, r);
    sh.uniforms.uCabNitido = NITIDO;
    sh.fragmentShader = 'uniform float uCabNitido;\n' + sh.fragmentShader.replace('#include <dithering_fragment>', '#include <dithering_fragment>\n\tgl_FragColor.a = uCabNitido;');
  };
  m.customProgramCacheKey = function () { return (prevKey ? prevKey.call(this) : '') + '|nitido'; };
  m.needsUpdate = true;
  return m;
}

// los materiales de una pieza de la cabina (cada pieza que se mueve aparte tiene los suyos: llevan su propia matriz de sombra)
function materiales(ctx, U) {
  const hechos = new Map();
  return (src) => {
    const n = src.name.replace(/\.\d+$/, '');
    if (hechos.has(n)) return hechos.get(n);
    const std = (o) => new THREE.MeshStandardMaterial(o), fis = (o) => new THREE.MeshPhysicalMaterial(o);
    const col = ctx.tintes[n] != null ? new THREE.Color(ctx.tintes[n]) : src.color ? src.color.clone() : new THREE.Color(0x202020);
    let m, env = 0.35, luz = true;
    if (n === 'leather' || n === 'leather2') { m = fis({ color: col, roughness: n === 'leather' ? 0.52 : 0.62, metalness: 0, sheen: 0.25, sheenRoughness: 0.5, bumpMap: texCuero(), bumpScale: 0.55 }); env = 0.3; }
    else if (n === 'soft') { m = std({ color: col, roughness: 0.82, metalness: 0, bumpMap: texCuero(), bumpScale: 0.3 }); env = 0.2; }
    else if (n === 'plastic') { m = std({ color: col, roughness: 0.6, metalness: 0, bumpMap: texRuido('plast', 128, 60, 60, false), bumpScale: 0.12 }); env = 0.3; }
    else if (n === 'lining' || n === 'lining2') { m = std({ color: col, roughness: 0.96, metalness: 0, bumpMap: texRuido('tela', 128, 70, 50, true), bumpScale: 0.25 }); env = 0.05; }
    else if (n === 'carpet') { m = std({ color: col, roughness: 1, metalness: 0, bumpMap: texRuido('moq', 128, 40, 200, false), bumpScale: 0.9 }); env = 0.02; }
    else if (n === 'rubber') { m = std({ color: col, roughness: 0.9, metalness: 0 }); env = 0.1; }
    else if (n === 'alu') { m = std({ color: 0xc9ccd0, roughness: 0.34, metalness: 1, bumpMap: texCepillado(), bumpScale: 0.12 }); env = 0.9; }
    else if (n === 'needle') { m = std({ color: ctx.aguja, emissive: ctx.aguja, emissiveIntensity: 1, roughness: 0.4 }); ctx.luces.push([m, 0.55]); env = 0.1; }
    else if (n === 'lit') { m = std({ color: 0x220a02, emissive: 0xff7a1a, emissiveIntensity: 1, roughness: 0.4 }); ctx.luces.push([m, 0.9]); env = 0.1; }
    else if (n === 'mirror') { m = std({ color: 0xffffff, roughness: 0.02, metalness: 1 }); env = 1; luz = false; ctx.espejo = m; }
    else if (/^dial_/.test(n)) {
      const t = ctx.esfera(n.slice(5));
      m = std({ color: 0xffffff, map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1, roughness: 0.5, metalness: 0 }); ctx.luces.push([m, 0.22]); env = 0.15;
    } else if (/^display/.test(n)) {
      const t = ctx.pantalla(n);
      m = std({ color: 0x050505, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1, roughness: 0.18, metalness: 0 }); ctx.luces.push([m, 0.75]); env = 0.5;
    } else {
      // los de fuera que también hay dentro (cromados, molduras, fibra de carbono, pintura): como en la carrocería
      const base = std({ color: col }); base.name = n;
      m = tuneMaterial(base, true);
      if (m === base) { m.roughness = 0.6; }
      env = n === 'chrome' ? 0.85 : n === 'carbon' ? 0.4 : m.userData.envGain ?? 0.4;
      if (n === 'paint' && ctx.pintura) ctx.pintura.push(m);
    }
    // el mapa de entorno da la luz ambiente (entera: la recorta la luz horneada) y los reflejos (env: cuánto de ellos se queda)
    m.name = n; m.userData.envGain = 1;
    if (luz) cabinado(m, U, env);
    // la oclusión de pantalla, muy rebajada: dentro de un habitáculo cerrado lo taparía todo, y la cabina ya trae la suya horneada
    withSSAO(m, 0.3);
    nitido(m);
    if (ctx.env) ctx.env.use(m);
    ctx.todos.push(m);
    hechos.set(n, m);
    return m;
  };
}

// ---------------------------------------------------------------------------------------------- la cabina
const SOMBRA = { R: 1.9, lejos: 6.2, dist: 3.4, centro: new THREE.Vector3(-0.25, 0.85, 0) };
const _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _c = new THREE.Color();

export class Cabina {
  // model = el CarModel del coche que se conduce; o = { renderer, scene, sombra: lado del mapa de sombra propio (0 = sin él),
  // espejo: ancho en píxeles del retrovisor de verdad (0 = refleja el mapa de entorno) }
  constructor(model, world, o = {}) {
    this.model = model; this.world = world; this.spec = model.spec; this.o = o;
    this.ready = false; this.dentro = false; this.atras = false; this.t = 0; this.tPant = 0; this.fotometro = null; this._win = [0, 0, 1, 1];
    this.group = new THREE.Group(); this.group.name = 'cabina'; this.group.visible = false;
    model.body.add(this.group);
    this.datos = { kmh: 0, rpm: 0, redline: 7000, marcha: 1, vuelta: 0, mejor: 0, ultima: 0, pos: 1, de: 1, nitro: 1, nVuelta: 1, nVueltas: 1, delta: null, gas: 0, freno: 0, circuito: '', km: 0 };
    loadInteriors().then(() => { if (!this.disposed) this._montar(); });
  }

  _montar() {
    const src = lib.cars[this.spec.id];
    if (!src || !src.int) return;
    const ex = this.ex = src.extras || {}, model = this.model, world = this.world;
    const U = () => ({ uCabL: { value: new THREE.Matrix4() }, uCabSol: this.uSol, uCabTex: this.uTex, uCabAmb: this.uAmb, uCabEnv: this.uEnv, uCabMap: this.uMap });
    this.uSol = { value: new THREE.Vector3(0, 1, 0) }; this.uEnv = { value: new THREE.Vector4(0.27, 0.28, 0.3, 0) }; this.uTex = { value: new THREE.Vector4(1024, 0.006, 0, 0) };
    // x = luz ambiente mínima, y = lo que deja pasar el cristal, z = reflejos mínimos, w = ganancia de la luz horneada.
    // La luz horneada es la de verdad (dentro llega un 5–20 % de la de fuera) y se pasa por una curva (potencia 0,4): el ojo
    // se hace a la penumbra de la cabina y la ve mucho más clara de lo que mediría una cámara expuesta para la calle
    // la luz de dentro: (suelo de ambiente, lo que dejan pasar los cristales, reflejos donde no se ve el cielo, ganancia del
    // ambiente horneado, que cabAmb levanta en lo oscuro: con la imagen expuesta para la calle, la cabina de verdad saldría
    // casi negra, y el ojo de quien conduce no la ve así)
    // (ex.light: lo que cada coche sube esa luz; los habitáculos todo negros —fibra y ante— necesitan más para leerse)
    const luz = ex.light || 1;
    this.uAmb = { value: new THREE.Vector4(0.07 * luz, this.spec.cristal ? 0.85 : 0.92, 0.22, 1.5 * luz) }; this.uMap = { value: null };
    const ctx = this.ctx = {
      world, env: model.env, tintes: ex.tints || {}, aguja: new THREE.Color(ex.needle_color ?? 0xff4a12), luces: [], todos: [], pintura: [], espejo: null,
      esfera: (nombre) => this._esfera(nombre), pantalla: (n) => this._pantalla(n),
    };
    this.texs = []; this.pantallas = [];
    const pieza = (o, U0) => {
      const c = o.clone(true), mat = materiales(ctx, U0);
      c.position.set(0, 0, 0); c.rotation.set(0, 0, 0); c.scale.set(1, 1, 1);
      c.traverse((q) => {
        if (!q.isMesh) return;
        q.material = Array.isArray(q.material) ? q.material.map(mat) : mat(q.material);
        q.castShadow = false; q.receiveShadow = true;
      });
      return c;
    };
    this.U0 = U();
    this.fijo = pieza(src.int, this.U0); this.group.add(this.fijo);
    // lo que gira: un pivote en su eje y la pieza colgada de él
    const giro = (o, pivote, eje, U1) => {
      const p = new THREE.Group(), c = pieza(o, U1);
      p.position.copy(pivote); c.position.copy(pivote).negate(); p.add(c); this.group.add(p);
      return { p, eje: eje.clone().normalize(), U: U1 };
    };
    this.volante = null;
    if (src.wheel && ex.wheel) { this.volante = giro(src.wheel, v3(ex.wheel.pivot), v3(ex.wheel.axis), U()); this.volante.vueltas = ex.wheel.turns || 1.25; }
    this.agujas = [];
    for (const [nombre, o] of Object.entries(src.needles)) {
      const f = ex.needles && ex.needles[nombre];
      if (!f) continue;
      this.agujas.push({ ...giro(o, v3(f.pivot), v3(f.axis), this.U0), f, v: 0 });
    }
    for (const m of ctx.pintura) m.color.setHex(model.color);
    // el habitáculo basto de la carrocería (material «interior») sobra con la cabina puesta
    this.basto = [];
    model.bodyLod[0].traverse((q) => { if (q.isMesh && q.material && q.material.name === 'interior') this.basto.push(q); });
    for (const q of this.basto) q.visible = false;
    model.bodyLod[0].traverse((q) => { if (q.isMesh) for (const m of Array.isArray(q.material) ? q.material : [q.material]) nitido(m); });
    this.group.visible = true;
    this.ojo = ex.eye ? v3(ex.eye) : null;
    this.fotometro = ex.meter || [0.06, 0.42, 0.96, 0.86];      // la ventana del fotómetro: el parabrisas (fracciones de una imagen 16:9 desde abajo a la izquierda; cada coche puede traer la suya)
    if (this.o.sombra && this.o.renderer) this._sombra(this.o.sombra);
    if (this.o.espejo && this.o.renderer && this.o.scene && ex.mirror && this.ojo) this._espejo(this.o.espejo);
    else if (ctx.espejo) ctx.espejo.color.set(0x3c4248);   // sin retrovisor de verdad refleja el entorno: oscuro, que no deslumbre
    this.ready = true;
  }

  // la textura de una esfera («speed», «rpm»…): la escala sale de su aguja
  _esfera(nombre) {
    const f = (this.ex.needles && this.ex.needles[nombre]) || { max: 100, a0: 2.356, a1: -2.356 }, sp = this.spec;
    let o;
    if (f.src === 'rpm') { const max = f.max; o = { max, paso: 1000, sub: 500, k: 1000, rojo: Math.min(max, sp.engine.redline), rotulo: '×1000 rpm', a0: f.a0, a1: f.a1 }; }
    else o = { max: f.max, paso: f.step || 20, sub: (f.step || 20) / 2, cada: f.every || 1, rotulo: 'km/h', a0: f.a0, a1: f.a1 };
    o.estilo = { ...(this.ex.dial || {}), ...(f.style || {}) };
    if (f.label) o.rotulo = f.label;
    const t = texEsfera(o); this.texs.push(t);
    return t;
  }

  // una pantalla: su lienzo, que se repinta unas diez veces por segundo
  _pantalla(n) {
    const def = (this.ex.screens && this.ex.screens[n]) || {}, W = def.w || 256, H = def.h || 128;
    const c = lienzo(W, H), t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4;
    const p = { c, g: c.getContext('2d'), t, W, H, pinta: PANTALLAS[def.kind] || PANTALLAS.digital, st: def.style || {} };
    this.pantallas.push(p); this.texs.push(t);
    p.pinta(p.g, W, H, this.datos, p.st);
    return t;
  }

  // el mapa de sombra propio: la carrocería (lo opaco) y la cabina, vistas desde el sol, en el sistema del coche
  _sombra(lado) {
    const r = this.o.renderer, flo = r.extensions.has('EXT_color_buffer_float');
    this.rt = new THREE.WebGLRenderTarget(lado, lado, { type: flo ? THREE.FloatType : THREE.HalfFloatType, format: THREE.RedFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true, generateMipmaps: false });
    this.sCam = new THREE.OrthographicCamera(-SOMBRA.R, SOMBRA.R, SOMBRA.R, -SOMBRA.R, 0.2, SOMBRA.lejos + 0.5);
    this.sScene = new THREE.Scene(); this.sScene.matrixAutoUpdate = false;
    // se guarda «lejos − distancia al sol»: el fondo (0) es «nada tapa»
    this.sMat = new THREE.ShaderMaterial({
      uniforms: { uLejos: { value: SOMBRA.lejos } }, side: THREE.DoubleSide,
      vertexShader: 'varying float vZ;\nvoid main() {\n\tvec4 mv = modelViewMatrix * vec4( position, 1.0 );\n\tvZ = - mv.z;\n\tgl_Position = projectionMatrix * mv;\n}',
      fragmentShader: 'uniform float uLejos;\nvarying float vZ;\nvoid main() {\n\tgl_FragColor = vec4( max( 0.0, uLejos - vZ ), 0.0, 0.0, 1.0 );\n}',
    });
    const g = this.model.group;
    g.updateMatrixWorld(true);
    const inv = _m.copy(g.matrixWorld).invert();
    const pon = (raiz, fuera) => raiz.traverse((q) => {
      if (!q.isMesh || !q.visible || fuera(q.material)) return;
      const s = new THREE.Mesh(q.geometry, this.sMat);
      s.matrixAutoUpdate = false; s.matrix.multiplyMatrices(inv, q.matrixWorld); s.frustumCulled = false;
      this.sScene.add(s);
    });
    pon(this.model.bodyLod[0], (m) => m.transparent || m.name === 'interior');
    pon(this.fijo, (m) => /^(dial_|display|needle|lit|mirror)/.test(m.name));
    this.uMap.value = this.rt.texture; this.uTex.value.set(lado, flo ? 0.005 : 0.009, 1, 0);
    this._onLost = () => { if (this.rt) this.rt.dispose(); };
    r.domElement.addEventListener('webglcontextlost', this._onLost);
  }

  // el retrovisor de verdad: la escena vista desde el ojo reflejado en el espejo (lo que se ve por él como por una
  // ventana), en un lienzo pequeño que se vuelca del revés. Sin esto el espejo refleja el mapa de entorno.
  _espejo(ancho) {
    const e = this.ex.mirror;
    let malla = null;
    this.fijo.traverse((q) => { if (q.isMesh && q.material.name === 'mirror') malla = q; });
    if (!malla) return;
    const alto = Math.max(16, Math.round(ancho * e.h / e.w));
    this.eRT = new THREE.WebGLRenderTarget(ancho, alto, { type: THREE.HalfFloatType, depthBuffer: true, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    const t = this.eRT.texture;
    t.repeat.set(-1, -1); t.offset.set(1, 1);              // del revés a lo ancho (es un espejo) y a lo alto (las UV del modelo van de arriba abajo)
    this.eMat = new THREE.MeshBasicMaterial({ map: t, color: 0xc9d0d6 }); this.eMat.name = 'mirror';
    this.eEnv = malla.material; this.eMalla = malla;
    this.eCam = new THREE.PerspectiveCamera(8, e.w / e.h, 0.5, 420);
    this.eC = v3(e.c); this.eN = v3(e.n).normalize(); this.eDim = [e.w, e.h]; this.eN_ = 0; this.eCada = ancho >= 700 ? 2 : 3;
  }
  _espejoDibuja() {
    const r = this.o.renderer, g = this.model.group, cam = this.eCam;
    // el ojo, reflejado en el plano del espejo (en el sistema del coche)
    const E = _v.copy(this.ojo), d = E.sub(this.eC).dot(this.eN);
    _v.copy(this.ojo).addScaledVector(this.eN, -2 * d);
    const dist = _v.distanceTo(this.eC), cos = Math.abs(d) / dist;
    cam.fov = 2 * Math.atan(this.eDim[1] / 2 / dist) * 180 / Math.PI; cam.aspect = this.eDim[0] * cos / this.eDim[1]; cam.near = dist + 0.04; cam.updateProjectionMatrix();
    g.updateMatrixWorld();
    cam.position.copy(_v).applyMatrix4(g.matrixWorld);
    cam.up.set(0, 1, 0).applyQuaternion(g.quaternion);
    cam.lookAt(_v.copy(this.eC).applyMatrix4(g.matrixWorld)); cam.updateMatrixWorld(true);
    const prevRT = r.getRenderTarget(), auto = r.shadowMap.autoUpdate, ao = ssaoUniforms.uSSAOStr.value;
    this.eMalla.visible = false;
    r.shadowMap.autoUpdate = false; ssaoUniforms.uSSAOStr.value = 0;         // la oclusión de pantalla es de la vista principal
    r.setRenderTarget(this.eRT); r.render(this.o.scene, cam);
    r.setRenderTarget(prevRT); r.shadowMap.autoUpdate = auto; ssaoUniforms.uSSAOStr.value = ao;
    this.eMalla.visible = true;
  }

  // cada fotograma, con el coche ya colocado: volante, agujas, pantallas, y la sombra del sol dentro
  update(veh, dt, datos) {
    if (!this.ready) return;
    NITIDO.value = this.dentro && this.world.post ? 0 : 1;      // (sin posproceso se dibuja directo al lienzo: alfa 1)
    const model = this.model, sp = this.spec;
    // desde fuera, tras los cristales tintados, de la cabina no se distingue casi nada: en calidad baja y media se
    // queda el interior basto de la carrocería (18 llamadas de dibujo menos en cada fotograma) y la fina sale al entrar
    const fina = model.lod === 0 && (this.dentro || (Q.tier !== 'low' && Q.tier !== 'medium'));
    this.group.visible = fina;
    for (const q of this.basto) q.visible = !fina;
    if (!fina) return;
    this.t += dt;
    if (datos) Object.assign(this.datos, datos);
    const d = this.datos;
    d.kmh = veh.kmh; d.rpm = veh.rpm; d.redline = sp.engine.redline; d.marcha = veh.reverse ? 'R' : veh.gear; d.nitro = veh.nitro ?? 1;
    if (this.volante) {
      const a = -(veh.steerAngle / sp.steer.lock) * this.volante.vueltas * Math.PI;
      this.volante.p.quaternion.setFromAxisAngle(this.volante.eje, a);
    }
    for (const n of this.agujas) {
      const x = n.f.src === 'rpm' ? veh.rpm : n.f.src === 'kmh' ? veh.kmh : (d[n.f.src] ?? 0);
      n.v += (clamp(x / n.f.max, 0, 1.02) - n.v) * (1 - Math.exp(-(n.f.src === 'rpm' ? 22 : 12) * dt));
      n.p.quaternion.setFromAxisAngle(n.eje, n.f.a0 + (n.f.a1 - n.f.a0) * n.v);
    }
    this.tPant -= dt;
    if (this.tPant <= 0) {
      this.tPant = 0.1;
      for (const p of this.pantallas) { p.pinta(p.g, p.W, p.H, d, p.st); p.t.needsUpdate = true; }
    }
    // lo que luce (agujas, esferas, pantallas) se ve igual de claro con cualquier exposición, como una pantalla de verdad
    const r = this.o.renderer, exp = r ? Math.max(0.05, r.toneMappingExposure) : 1;
    for (const [m, k] of this.ctx.luces) m.emissiveIntensity = k / exp;
    // desde dentro, la mitad baja de la imagen es el salpicadero en penumbra, y el fotómetro (render/exposure.js), que mide
    // ahí, quemaría la calle: mientras se mira desde dentro mide por el parabrisas, como quien conduce
    const ae = this.world.autoExp;
    if (ae) {
      if (!this.dentro || (this.atras && this.ex.rear_cam)) ae.window = null;      // fuera, o mirando por la cámara de la cola
      else {
        // la ventana está dada para una imagen 16:9: con otra proporción el parabrisas ocupa otra fracción del ancho
        const f = this.atras ? this.ex.meter_back || ATRAS : this.fotometro, el = this.o.renderer && this.o.renderer.domElement, w = this._win;
        const k = el && el.height ? (16 / 9) / (el.width / el.height) : 1;
        w[0] = Math.min(1, Math.max(0, 0.5 + (f[0] - 0.5) * k)); w[1] = f[1]; w[2] = Math.min(1, Math.max(0, 0.5 + (f[2] - 0.5) * k)); w[3] = f[3];
        ae.window = w;
      }
    }
    // sol
    const atmo = this.world.atmo;
    if (atmo && atmo.sunDir) this.uSol.value.copy(atmo.sunDir);
    // ¿hay reflejo de la calle? Si no, la luz ambiente de la cabina sale del sol del momento (π × lo que da el reflejo
    // captado en una calle abierta a mediodía: 0,09 con el sol a 3,4)
    const env = this.model.env, e = this.uEnv.value;
    e.w = env && env.texture ? 0 : 1;
    // (con el tiempo del mapa, game/clima.js: nublado, la luz es la del cielo, no la del sol tapado; de noche, la de las farolas)
    const wx = atmo && atmo.wx && atmo.wx.on && atmo._day ? atmo.wx : null;
    const sol = atmo && atmo.sun ? (wx ? Math.max(atmo.sun.intensity, atmo._day.sunI * 0.32 * wx.overcast * (1 - wx.night)) + 0.12 * wx.night : atmo.sun.intensity) : 0;
    if (e.w && atmo && atmo.sun) { const k = sol * 0.083, c = atmo.sun.color; e.x = k * (0.6 + 0.4 * c.r); e.y = k * (0.6 + 0.4 * c.g) * 1.04; e.z = k * (0.6 + 0.4 * c.b) * 1.12; }
    if (this.rt && !this.world.ctxLost) this._sombraDibuja(atmo && atmo.sunDir ? atmo.sunDir : _v.set(0.3, 0.8, 0.2));
    // el retrovisor, solo mirando desde dentro, un fotograma sí y otro no
    if (this.eRT) {
      const vivo = this.dentro && !this.world.ctxLost;
      if (vivo !== this.eVivo) { this.eVivo = vivo; this.eMalla.material = vivo ? this.eMat : this.eEnv; }
      if (vivo && !this.atras && this.eN_++ % this.eCada === 0) this._espejoDibuja();
    }
  }

  _sombraDibuja(sol) {
    const r = this.o.renderer, g = this.model.group, cam = this.sCam;
    // el sol, en el sistema del coche
    const s = _v.copy(sol).applyQuaternion(_q.copy(g.quaternion).invert()).normalize();
    cam.position.copy(SOMBRA.centro).addScaledVector(s, SOMBRA.dist);
    cam.up.set(Math.abs(s.y) > 0.98 ? 1 : 0, Math.abs(s.y) > 0.98 ? 0 : 1, 0);
    cam.lookAt(SOMBRA.centro); cam.updateMatrixWorld(true);
    // del coche a la sombra: x, y en −1…1 y z = lejos − distancia (lo mismo que guarda el mapa)
    _m.makeScale(1 / SOMBRA.R, 1 / SOMBRA.R, 1).multiply(cam.matrixWorldInverse);
    _m.elements[14] += SOMBRA.lejos;                        // z' = lejos + z_vista  (z_vista es negativa hacia delante)
    this.U0.uCabL.value.copy(_m);
    if (this.volante) { this.volante.p.updateMatrix(); this.volante.U.uCabL.value.multiplyMatrices(_m, _m2.multiplyMatrices(this.volante.p.matrix, this.volante.p.children[0].matrix)); }
    const prevRT = r.getRenderTarget(), a = r.getClearAlpha(), auto = r.autoClear;
    r.getClearColor(_c);
    r.setRenderTarget(this.rt); r.setClearColor(0x000000, 1); r.autoClear = true;
    r.render(this.sScene, cam);
    r.setRenderTarget(prevRT); r.setClearColor(_c, a); r.autoClear = auto;
  }

  setColor(hex) { if (this.ready) for (const m of this.ctx.pintura) m.color.setHex(hex); }

  dispose() {
    NITIDO.value = 1;
    this.disposed = true;
    this.group.removeFromParent();
    if (this.world.autoExp) this.world.autoExp.window = null;
    if (!this.ready) return;
    for (const q of this.basto) q.visible = true;
    for (const m of this.ctx.todos) { if (this.ctx.env) this.ctx.env.drop(m); m.dispose(); }
    for (const t of this.texs) t.dispose();
    if (this.rt) { this.rt.dispose(); this.sMat.dispose(); this.o.renderer.domElement.removeEventListener('webglcontextlost', this._onLost); }
    if (this.eRT) { this.eRT.dispose(); this.eMat.dispose(); }
  }
}
