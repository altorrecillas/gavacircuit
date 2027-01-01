// Ayuda de curvas: dónde gira la pista y hacia dónde, visible desde la cámara de juego (que va baja y detrás del coche:
// el propio coche tapa los primeros 25 m de suelo, y lo que se pinta de lado a lado de la calle se ve aplastado).
//   - En el suelo, dos líneas de luz a lo largo de la calzada desde antes del punto de frenada de cada curva hasta su
//     salida, con cheurones que corren hacia delante: se ven a los dos lados del coche y se doblan hacia donde va la
//     curva; desde el punto de frenada corren más deprisa y brillan más.
//   - En el borde exterior de cada curva, paneles de cheurones de cara a quien llega (se ven por encima del coche),
//     que se encienden uno tras otro hacia el lado del giro, como las balizas de una obra; donde no caben en la acera,
//     planos sobre la valla, el muro o la fachada que cierra la curva.
// El color dice cuánto hay que frenar, con la velocidad de paso de la trazada ideal (game/driver.js): amarillo se pasa
// rápido, ámbar hay que levantar, rojo hay que frenar fuerte. Solo se encienden las curvas de los próximos 230 m de
// pista y se apagan al pasarlas (también cuando el circuito pasa cerca de sí mismo); los paneles siguen ahí, apagados.
// Brillan sin luz propia, con el resplandor del posproceso. Ajustes › Juego › Flechas en las curvas.
import * as THREE from 'three';
import { ALTO_VALLA } from './track.js';

const DS = 2.5;                         // metros entre puntos del eje (game/track.js)
const KMIN = 1 / 70;                    // a partir de qué curvatura es curva (radio de menos de 70 m)
const AMIN = 30 * Math.PI / 180;        // y cuánto tiene que girar en total
const LEJOS = 230;                      // hasta dónde se encienden, por delante del coche
const ANTES = 70;                       // las líneas empiezan como poco tantos metros antes de la curva (si cabe)
const MURO = 1, SETO = 4;               // tipos de lo que choca (world/collision.js: SEG)

// las curvas de una pista: { a, b (índices del eje, b puede pasar de n en un circuito), lado (1 izquierda, -1
// derecha), ang (rad, con signo), r (radio mínimo, m), v (velocidad de paso, m/s), sev (0 amarilla, 1 ámbar, 2 roja) }
export function curvasDe(T, driver = null) {
  const n = T.n, runs = [];
  let cur = null;
  for (let q = 0; q < n + (T.closed ? n : 0); q++) {
    const i = T.idx(q), sg = Math.abs(T.k[i]) > KMIN ? Math.sign(T.k[i]) : 0;
    if (q >= n && !cur) break;
    if (sg && cur && cur.sg === sg && q - cur.b <= 5) { cur.b = q; continue; }     // huecos de menos de 10 m: la misma curva
    if (q >= n && cur && q - cur.b > 5) { runs.push(cur); cur = null; break; }
    if (sg) { if (cur) runs.push(cur); cur = { a: q, b: q, sg }; }
  }
  if (cur) runs.push(cur);
  const out = [], V = driver && driver.v;
  for (let ri = 0; ri < runs.length; ri++) {
    const r = runs[ri];
    if (r.a >= n) continue;
    let ang = 0, kmax = 0, v = Infinity;
    for (let q = r.a; q <= r.b; q++) {
      const i = T.idx(q); ang += T.k[i] * DS; kmax = Math.max(kmax, Math.abs(T.k[i]));
      if (V) v = Math.min(v, V[i]);
    }
    if (Math.abs(ang) < AMIN) continue;
    const rad = 1 / kmax;
    // a cuánto se llega: lo más rápido de la recta de antes (hasta 150 m, sin meterse en la curva anterior)
    let vin = 0;
    if (V) {
      const prev = ri > 0 ? runs[ri - 1].b : (T.closed ? runs[runs.length - 1].b - n : -Infinity);
      for (let q = r.a; q >= Math.max(r.a - 60, prev + 1) && (T.closed || q >= 0); q--) vin = Math.max(vin, V[T.idx(q)]);
    }
    if (!isFinite(v)) v = Math.sqrt(1.05 * 9.81 * rad);          // sin trazada ideal: el agarre de un coche de calle
    if (!vin) vin = Math.max(v, 24);
    // cuánto hay que frenar: los metros de frenada a fondo (unos 9 m/s²) de la velocidad de llegada a la de paso
    const frena = Math.max(0, vin * vin - v * v) / (2 * 9);
    out.push({ a: r.a, b: r.b, lado: Math.sign(ang), ang, r: rad, v, vin, frena, sev: frena > 75 ? 2 : frena > 25 ? 1 : 0 });
  }
  // la última de un circuito puede ser la misma que la primera (la vuelta pasa por la meta a mitad de curva)
  if (T.closed && out.length > 1) {
    const f = out[0], l = out[out.length - 1];
    if (l.b >= n && l.b - n >= f.a - 1) out.shift();
  }
  return out;
}

// el cheurón de los paneles: blanco sobre negro, apuntando a la derecha (los de la izquierda, con la casilla volteada)
function cheuron() {
  const W = 256, H = 192, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
  x.fillStyle = '#fff';
  x.beginPath(); x.moveTo(62, 18); x.lineTo(150, 18); x.lineTo(222, 96); x.lineTo(150, 174); x.lineTo(62, 174); x.lineTo(134, 96); x.closePath(); x.fill();
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

const COLORES = /* glsl */`
// (el amarillo y el ámbar, más flojos: con la misma luz se queman a blanco y se confunden)
vec3 colorDe(float sev) { return sev > 1.5 ? vec3(1.0, 0.05, 0.02) : sev > 0.5 ? vec3(0.9, 0.27, 0.0) : vec3(0.62, 0.48, 0.07); }
float delante(float s, float carS, float len, float closed) {
  float d = s - carS;
  if (closed > 0.5) d = mod(d + len * 0.5, len) - len * 0.5;
  return d;
}`;

// líneas del suelo. aInfo: s del punto, s de la entrada de su curva, entrada y salida poco a poco (0..1), gravedad;
// aZona: 1 desde el punto de frenada
const VERT_L = /* glsl */`
attribute vec4 aInfo;
attribute float aZona;
uniform float uCarS, uLen, uClosed;
varying vec2 vUv; varying float vS, vA, vSev, vZona;
${COLORES}
void main() {
  vUv = uv; vS = aInfo.x; vSev = aInfo.w; vZona = aZona;
  float d = delante(aInfo.x, uCarS, uLen, uClosed), dc = delante(aInfo.y, uCarS, uLen, uClosed);
  // la curva se enciende cuando su entrada está a menos de LEJOS; el trozo que ya ha quedado detrás, apagado
  vA = (1.0 - smoothstep(${(LEJOS * 0.75).toFixed(1)}, ${LEJOS.toFixed(1)}, dc)) * smoothstep(-2.0, 3.0, d) * aInfo.z;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG_L = /* glsl */`
uniform float uTime, uGain, uExpI;
varying vec2 vUv; varying float vS, vA, vSev, vZona;
${COLORES}
void main() {
  if (vA < 0.01) discard;
  // cheurones a lo largo de la línea (cada 2,4 m), que corren hacia delante; desde el punto de frenada, el doble de deprisa
  float u = abs(vUv.x - 0.5) * 2.0;
  float f = fract((vS - u * 0.55) / 2.4 - uTime * mix(1.6, 3.4, vZona));
  float bar = smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.42, 0.5, f));
  float borde = 1.0 - smoothstep(0.82, 1.0, u);
  float p = (0.28 + 0.72 * bar) * borde * mix(0.6, 1.0, vZona);
  gl_FragColor = vec4(colorDe(vSev) * p * uGain * uExpI, vA * (0.35 + 0.6 * bar) * borde * mix(0.75, 1.0, vZona));
}`;

// caras de los paneles. aInfo: s de la mitad de su curva, orden del panel, cuántos hay, gravedad
const VERT_P = /* glsl */`
attribute vec4 aInfo;
uniform float uCarS, uLen, uClosed, uTime;
varying vec2 vUv; varying vec3 vCol; varying float vOn;
${COLORES}
void main() {
  vUv = uv;
  float dc = delante(aInfo.x, uCarS, uLen, uClosed);
  // se apagan pasada la mitad de su curva: a la salida ya miran a la curva siguiente, que puede ir al otro lado
  vOn = (1.0 - smoothstep(${(LEJOS * 0.8).toFixed(1)}, ${(LEJOS + 20).toFixed(1)}, dc)) * smoothstep(-6.0, -1.0, dc);
  // una luz que recorre los paneles hacia el lado del giro, y todos a media luz
  float ph = fract(uTime * 1.1 - aInfo.y / max(aInfo.z, 1.0));
  float p = 0.35 + 0.65 * smoothstep(0.62, 0.92, 1.0 - ph);
  vCol = colorDe(aInfo.w) * p;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const FRAG_P = /* glsl */`
uniform sampler2D uMap; uniform float uGain, uExpI;
varying vec2 vUv; varying vec3 vCol; varying float vOn;
void main() {
  float m = texture2D(uMap, vUv).r;
  vec3 apagado = vec3(0.05, 0.05, 0.055) + vec3(0.16, 0.15, 0.13) * m;       // sin encender: el cheurón pintado, mate
  gl_FragColor = vec4(mix(apagado, vCol * uGain * uExpI * (0.12 + 0.88 * m), vOn), 1.0);
}`;

export class Flechas {
  // ground: game/... (height(x, z) y surface(x, z): 0 = asfalto); statics: las colisiones del mapa (para no meter un
  // panel dentro de una pared); driver: la trazada ideal (velocidad de paso de cada curva)
  constructor(T, { ground, statics = null, driver = null, world = null }) {
    this.T = T; this.ground = ground; this.statics = statics;
    this.curvas = curvasDe(T, driver);
    this.world = world;
    this.group = new THREE.Group(); this.group.name = 'flechas';
    this.segs = [];                       // colisiones de los paneles (statics.extra)
    this.sinSitio = [];                   // paneles que no caben: [s, ancho del pasillo, sitio] (tools/test/flechas.mjs)
    this.montados = [];                   // los que van sobre una valla, un muro o una fachada: { x, z, kind, encima }
    // uExpI: las flechas lucen por sí mismas; de noche se bajan para que no se hagan listones que deslumbran
    const comun = { uCarS: { value: 0 }, uLen: { value: T.length }, uClosed: { value: T.closed ? 1 : 0 }, uTime: { value: 0 }, uExpI: { value: 1 } };
    this.u = comun;
    this.matL = new THREE.ShaderMaterial({
      vertexShader: VERT_L, fragmentShader: FRAG_L, transparent: true, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
      uniforms: { ...comun, uGain: { value: 2.6 } },
    });
    this.tex = cheuron();
    this.matP = new THREE.ShaderMaterial({ vertexShader: VERT_P, fragmentShader: FRAG_P, uniforms: { ...comun, uMap: { value: this.tex }, uGain: { value: 3.2 } } });
    this.matB = new THREE.MeshStandardMaterial({ color: 0x1b1c1f, roughness: 0.6, metalness: 0.35 });
    if (world && world.addAO) world.addAO(this.matB);
    this._build();
  }

  // un triángulo con la cara hacia (nx, ny, nz) (se da la vuelta si hace falta: si no, la gráfica lo descarta)
  static _tri(idx, pos, a, b, c, nx, ny, nz) {
    const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
    const ux = pos[b * 3] - ax, uy = pos[b * 3 + 1] - ay, uz = pos[b * 3 + 2] - az, vx = pos[c * 3] - ax, vy = pos[c * 3 + 1] - ay, vz = pos[c * 3 + 2] - az;
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * nx + cy * ny + cz * nz >= 0) idx.push(a, b, c); else idx.push(a, c, b);
  }

  _build() {
    const T = this.T, C = this.curvas, at = {};
    const L = { pos: [], uv: [], info: [], zona: [], idx: [] }, P = { pos: [], uv: [], info: [], idx: [] }, cajas = [];
    const sitio = (s) => {          // centro del pasillo libre en s, su rumbo, su izquierda y sus anchos
      T.at(s, at);
      const l = Math.hypot(at.tx, at.tz) || 1, fx = at.tx / l, fz = at.tz / l, off = (at.wl - at.wr) / 2;
      return { x: at.x + fz * off, z: at.z - fx * off, ax: at.x, az: at.z, fx, fz, lx: fz, lz: -fx, wl: at.wl, wr: at.wr, ancho: at.wl + at.wr };
    };
    for (let ci = 0; ci < C.length; ci++) {
      const c = C[ci], sa = c.a * DS, sb = c.b * DS;
      // desde un poco antes del punto de frenada, sin pisar la curva anterior
      let libre = Math.min(Math.max(ANTES, c.frena + 30), 170);
      if (C.length > 1 && (T.closed || ci > 0)) {
        const prev = C[(ci - 1 + C.length) % C.length];
        let gap = sa - prev.b * DS; if (T.closed) gap = ((gap % T.length) + T.length) % T.length;
        libre = Math.min(libre, Math.max(8, gap - 4));
      }
      if (!T.closed) libre = Math.min(libre, Math.max(0, sa - 2));
      this._lineas(L, sitio, sa - libre, sb + 8, sa, sa - c.frena, c.sev);
      if (Math.abs(c.ang) >= 35 * Math.PI / 180) this._paneles(P, cajas, sitio, c, sa, sb);
    }
    const mk = (D) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(D.pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(D.uv, 2));
      g.setAttribute('aInfo', new THREE.Float32BufferAttribute(D.info, 4));
      if (D.zona) g.setAttribute('aZona', new THREE.Float32BufferAttribute(D.zona, 1));
      g.setIndex(D.idx); g.computeBoundingSphere();
      return g;
    };
    this.geoL = mk(L); this.geoP = mk(P);
    this.lineas = new THREE.Mesh(this.geoL, this.matL); this.lineas.renderOrder = 3; this.lineas.frustumCulled = false;
    // (de día, igual que siempre; de noche, con todo lo demás a oscuras, más tenues)
    this.lineas.onBeforeRender = () => { const w = this.world && this.world.weather; this.u.uExpI.value = 1 - 0.6 * (w ? w.night : 0); };
    this.caras = new THREE.Mesh(this.geoP, this.matP);
    this.group.add(this.lineas, this.caras);
    // los paneles por detrás y sus patas: cajas de un solo material
    this.geoB = new THREE.BoxGeometry(1, 1, 1);
    this.cajas = new THREE.InstancedMesh(this.geoB, this.matB, Math.max(1, cajas.length));
    this.cajas.count = cajas.length;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
    cajas.forEach((b, i) => { q.setFromAxisAngle(Y, b.rot); m.compose(p.set(b.x, b.y, b.z), q, sc.set(b.w, b.h, b.d)); this.cajas.setMatrixAt(i, m); });
    this.cajas.castShadow = true; this.cajas.receiveShadow = true;
    this.cajas.computeBoundingSphere();
    this.group.add(this.cajas);
    this.nPaneles = this.segs.length + this.montados.length;
    this.metrosLinea = Math.round(L.idx.length / 6 * 1.25);
  }

  // dos líneas de luz de s0 a s1 a cada lado del centro del pasillo; sFreno: el punto de frenada
  _lineas(L, sitio, s0, s1, sEntrada, sFreno, sev) {
    const paso = 1.25, n = Math.max(2, Math.ceil((s1 - s0) / paso)), w = 0.34;
    for (const lado of [1, -1]) {
      for (let k = 0; k <= n; k++) {
        const s = s0 + (s1 - s0) * k / n, p = sitio(s);
        const h = Math.min(Math.max(1.3, p.ancho / 2 - 0.9), 2.7) * lado;
        const cx = p.x + p.lx * h, cz = p.z + p.lz * h, o = L.pos.length / 3;
        for (const e of [-0.5, 0.5]) {
          const x = cx + p.lx * e * w, z = cz + p.lz * e * w;
          L.pos.push(x, this.ground.height(x, z) + 0.03, z);
          L.uv.push(e + 0.5, 0);
          // (los primeros 12 m de cada línea entran poco a poco, y los 4 últimos salen)
          L.info.push(s, sEntrada, Math.max(0, Math.min(1, (s - s0) / 12, (s1 - s) / 4)), sev);
          L.zona.push(Math.max(0, Math.min(1, (s - sFreno + 6) / 6)));
        }
        if (k > 0) { const a = o - 2, b = o - 1, c2 = o, d = o + 1; Flechas._tri(L.idx, L.pos, a, b, c2, 0, 1, 0); Flechas._tri(L.idx, L.pos, b, d, c2, 0, 1, 0); }
      }
    }
  }

  // hasta dónde hay sitio desde (x, z) hacia (dx, dz) entre yLo e yHi, sin contar las vallas de la pista (los paneles
  // van por encima de ellas)
  _hueco(x, z, dx, dz, max, yLo, yHi) {
    const st = this.statics;
    if (!st || !st.sweep) return max;
    const ex = st.extra; st.extra = [];
    try { return max * Math.min(1, st.sweep(x, z, x + dx * max, z + dz * max, yLo, yHi, false)); } finally { st.extra = ex; }
  }

  // paneles de cheurones por el borde exterior de la curva, fuera del pasillo de carrera (en la acera, detrás de las
  // vallas), en alto sobre dos postes para que se vean por encima del coche, de cara a quien llega
  _paneles(P, cajas, sitio, c, sa, sb) {
    const fuera = -c.lado;                      // lado exterior: 1 izquierda, -1 derecha
    const A = Math.abs(c.ang), n = A > 2.2 ? 5 : A > 1.35 ? 4 : A > 0.9 ? 3 : 2;
    const W = 1.8, H = 1.1, base = 1.0, grosor = 0.08;
    const e0 = sitio(sa - 12);                  // el rumbo de llegada
    const pisable = (k) => k === 0 || k === 3;  // asfalto o plataforma (world/ground.js)
    for (let k = 0; k < n; k++) {
      const s = sa - 1 + (sb - sa + 3) * (k + 0.5) / n, p = sitio(s);
      const lim = (fuera > 0 ? p.wl : p.wr), dx = p.lx * fuera, dz = p.lz * fuera;
      // donde se acaba la calzada (el bordillo) o, si no se acaba, el borde del pasillo
      let bord = 0;
      if (this.ground.surface) while (bord < lim + 4 && pisable(this.ground.surface(p.ax + dx * (bord + 0.25), p.az + dz * (bord + 0.25)))) bord += 0.25;
      else bord = lim;
      let d = Math.max(lim + 0.35, Math.min(bord, lim + 4) + 0.6);
      const y0 = this.ground.height(p.ax, p.az);
      const dMax = this._hueco(p.ax, p.az, dx, dz, d + 2.6, y0 + 0.2, y0 + base + H + 0.2) - 0.45;
      d = Math.min(d, dMax);
      if (d < lim - 0.5) { if (!this._montar(P, cajas, p, c, k, n, sa, sb, dx, dz, lim)) this.sinSitio.push([Math.round(s), +lim.toFixed(1), +d.toFixed(1)]); continue; }      // (para las pruebas)
      // la cara mira hacia quien llega: entre el rumbo de llegada a la curva y el de ese punto; su horizontal es la
      // izquierda de quien la mira
      let nx = -(0.6 * e0.fx + 0.4 * p.fx), nz = -(0.6 * e0.fz + 0.4 * p.fz);
      const nl = Math.hypot(nx, nz) || 1; nx /= nl; nz /= nl;
      const hx = -nz, hz = nx, rot = Math.atan2(nx, nz);
      // el panel entero (el centro y las dos puntas) a medio metro largo del pasillo de carrera, el de esta curva y el
      // de cualquier otro tramo que pase por ahí: si no, se aparta hacia fuera mientras haya sitio, y si no cabe va
      // montado sobre lo que cierra la curva (_montar) (en una curva cerrada de una calle estrecha, o junto a la calle
      // por la que se vuelve, cortaba el paso y los coches se quedaban parados contra él)
      // (ni encima de la calzada: por ella también se puede ir, aunque el pasillo sea más estrecho)
      const sup = this.ground.surface ? (x, z) => pisable(this.ground.surface(x, z)) : () => false;
      const pisa = (q) => {
        const cx = p.ax + dx * q, cz = p.az + dz * q;
        for (const o of [-0.5, -0.25, 0, 0.25, 0.5]) { const px = cx + hx * W * o, pz = cz + hz * W * o; if (sup(px, pz) || ((o === 0 || o * o === 0.25) && this._enPasillo(px, pz))) return true; }
        return false;
      };
      while (pisa(d) && d + 0.25 <= dMax) d += 0.25;
      if (pisa(d)) { if (!this._montar(P, cajas, p, c, k, n, sa, sb, dx, dz, lim)) this.sinSitio.push([Math.round(s), +lim.toFixed(1), -1]); continue; }
      const x = p.ax + dx * d, z = p.az + dz * d, y = this.ground.height(x, z);
      this._cara(P, cajas, x, z, y + base, nx, nz, W, H, grosor, c, k, n, sa, sb);
      // sus dos postes
      for (const sgn of [-1, 1]) cajas.push({ x: x + hx * sgn * (W / 2 - 0.2) - nx * 0.06, y: y + (base + H) / 2, z: z + hz * sgn * (W / 2 - 0.2) - nz * 0.06, w: 0.07, h: base + H, d: 0.07, rot });
      this.segs.push({ x0: x + hx * W / 2, z0: z + hz * W / 2, x1: x - hx * W / 2, z1: z - hz * W / 2, kind: 5, y0: y - 0.5, y1: y + base + H });
    }
  }

  // la cara de un panel (centro x, z; abajo a la altura yb; mirando hacia nx, nz) y su caja oscura
  _cara(P, cajas, x, z, yb, nx, nz, W, H, grosor, c, k, n, sa, sb) {
    const hx = -nz, hz = nx, rot = Math.atan2(nx, nz);
    const fx2 = x + nx * (grosor / 2 + 0.004), fz2 = z + nz * (grosor / 2 + 0.004), o = P.pos.length / 3;
    // esquinas: u = 0 a la izquierda de quien mira el panel; el cheurón apunta a la derecha (u = 1): volteado si gira a la izquierda
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const e = (u - 0.5) * W;
      P.pos.push(fx2 + hx * -e, yb + v * H, fz2 + hz * -e);
      P.uv.push(c.lado > 0 ? 1 - u : u, v);
      P.info.push((sa + sb) / 2, k, n, c.sev);             // (la luz corre en el orden de la curva: hacia su lado en pantalla)
    }
    Flechas._tri(P.idx, P.pos, o, o + 1, o + 2, nx, 0, nz); Flechas._tri(P.idx, P.pos, o + 1, o + 3, o + 2, nx, 0, nz);
    cajas.push({ x, y: yb + H / 2, z, w: W + 0.08, h: H + 0.08, d: grosor, rot });
  }

  // lo primero sólido que hay desde (ax, az) hacia (dx, dz), hasta max metros, entre las alturas yLo e yHi: una
  // fachada, un muro, una valla, una barandilla, un seto o una valla del circuito (statics.extra; los árboles, las
  // farolas y los coches aparcados no cuentan: no sostienen un panel). { d, tx, tz (su dirección), top, kind } o null
  _pared(ax, az, dx, dz, max, yLo, yHi) {
    const st = this.statics;
    if (!st || !st.query) return null;
    const ex = dx * max, ez = dz * max, h = this._h || (this._h = { d: 0, tx: 0, tz: 0, top: 0, kind: 0 });
    let best = 1, ok = false;
    const prueba = (cx, cz, bx, bz, top, kind) => {
      const sx = bx - cx, sz = bz - cz, den = ex * sz - ez * sx;
      if (Math.abs(den) < 1e-9) return;
      const t = ((cx - ax) * sz - (cz - az) * sx) / den, u = ((cx - ax) * ez - (cz - az) * ex) / den;
      if (t < 0 || t >= best || u < 0 || u > 1) return;
      const l = Math.hypot(sx, sz) || 1;
      best = t; ok = true; h.tx = sx / l; h.tz = sz / l; h.top = top; h.kind = kind;
    };
    const q = st.query(ax + ex / 2, az + ez / 2, max / 2 + 1), S = st.seg, N = st.SEGN || 8;
    for (const i of q.seg) { const o = i * N; if (S[o + 6] < yHi && S[o + 7] > yLo) prueba(S[o], S[o + 1], S[o + 2], S[o + 3], S[o + 7], S[o + 4]); }
    for (const e of st.extra || []) {
      if ((e.y0 ?? -Infinity) >= yHi || (e.y1 ?? Infinity) <= yLo) continue;
      prueba(e.x0, e.z0, e.x1, e.z1, e.valla ? NaN : e.y1, e.kind ?? 5);
    }
    if (!ok) return null;
    h.d = best * max;
    // (una valla del circuito sigue la cuesta, y su y1 es el de su punta más alta: aquí, el de este punto)
    if (Number.isNaN(h.top)) h.top = this.ground.height(ax + ex * best, az + ez * best) + ALTO_VALLA;
    return h;
  }

  // sin sitio en la acera: el panel va plano sobre lo primero sólido que cierra la curva por fuera (la valla del
  // circuito, un muro, una valla, una barandilla o la fachada), como en los circuitos urbanos de verdad, donde los
  // cheurones van en la propia barrera. Sobre lo bajo (hasta 2,2 m) va encima, con dos patas cortas; en lo alto, en la
  // cara, a la altura de los otros. Sin colisión propia (ya choca lo que lo sostiene) y nunca en el pasillo de carrera.
  _montar(P, cajas, p, c, k, n, sa, sb, dx, dz, lim) {
    // (si justo ahí no cabe, en una esquina o en un portal, se prueba un poco antes y un poco después)
    for (const des of [0, -1.6, 1.6]) if (this._montar1(P, cajas, p.ax + p.fx * des, p.az + p.fz * des, c, k, n, sa, sb, dx, dz, lim)) return true;
    return false;
  }
  _montar1(P, cajas, ax, az, c, k, n, sa, sb, dx, dz, lim) {
    const y0 = this.ground.height(ax, az), max = lim + 9;
    const h = this._pared(ax, az, dx, dz, max, y0 + 0.3, y0 + 1.0);
    if (!h || h.d < lim - 0.3) return false;
    const tx = h.tx, tz = h.tz, kind = h.kind, top = h.top, dist = h.d;
    let nx = -tz, nz = tx;                                    // su cara hacia la calle
    if (nx * dx + nz * dz > 0) { nx = -nx; nz = -nz; }
    const qx = ax + dx * dist, qz = az + dz * dist, yq = this.ground.height(qx + nx * 0.4, qz + nz * 0.4);
    const alto = top - yq;
    if (alto < 0.45) return false;
    const encima = alto < 2.2 || kind === SETO, W = encima ? 1.6 : 1.8, H = encima ? 1.0 : 1.1, grosor = 0.08;
    // lo que lo sostiene sigue bajo sus dos puntas (no en una esquina, ni en el hueco de una puerta o de un cruce)
    for (const sg of [-1, 1]) {
      const ox = qx + nx * 1.5 + tx * sg * W * 0.45, oz = qz + nz * 1.5 + tz * sg * W * 0.45;
      const g = this._pared(ox, oz, -nx, -nz, 3, y0 + 0.3, y0 + 1.0);
      if (!g || Math.abs(g.d - 1.5) > 0.45 || (encima && Math.abs(g.top - top) > 0.4)) return false;
    }
    // encima de lo bajo, centrado en él; en la cara de lo alto, separado lo que abulta (un muro es grueso)
    const sep = encima ? -grosor / 2 : (kind === MURO ? 0.16 : 0.05);
    const x = qx + nx * (sep + grosor / 2), z = qz + nz * (sep + grosor / 2);
    // ni la cara ni sus puntas dentro del pasillo (de esta curva ni de otro tramo que pase por ahí)
    for (const o of [-0.5, 0, 0.5]) if (this._enPasillo(x + nz * -W * o + nx * grosor, z + nx * W * o + nz * grosor, 0.1)) return false;
    // (ni encima de otro panel: al correrlo un poco para que quepa, podía montarse sobre el de al lado)
    for (const m of this.montados) if (Math.hypot(m.x - x, m.z - z) < W + 0.15) return false;
    for (const g of this.segs) if (Math.hypot((g.x0 + g.x1) / 2 - x, (g.z0 + g.z1) / 2 - z) < W + 0.15) return false;
    const yb = encima ? top + 0.03 : yq + 1.0;
    this._cara(P, cajas, x, z, yb, nx, nz, W, H, grosor, c, k, n, sa, sb);
    if (encima) {
      const rot = Math.atan2(nx, nz), y1 = yb + 0.12, y2 = top - 0.12;
      for (const sgn of [-1, 1]) cajas.push({ x: x - nz * sgn * (W / 2 - 0.25), y: (y1 + y2) / 2, z: z + nx * sgn * (W / 2 - 0.25), w: 0.06, h: y1 - y2, d: 0.06, rot });
    }
    this.montados.push({ x, z, kind, encima });
    return true;
  }

  // ¿cae (x, z) dentro del pasillo de carrera de algún punto de la pista (o a menos de m de su borde)? El pasillo
  // (game/track.js: wl, wr) es hasta donde puede llegar la carrocería
  _enPasillo(x, z, m = 0.9) {
    const T = this.T;
    for (let j = 0; j < T.n; j++) {
      const ex = x - T.x[j], ez = z - T.z[j];
      if (ex * ex + ez * ez > 900) continue;
      const l = Math.hypot(T.tx[j], T.tz[j]) || 1, fx = T.tx[j] / l, fz = T.tz[j] / l;
      if (Math.abs(ex * fx + ez * fz) > DS * 0.6) continue;
      const lat = ex * fz - ez * fx;                  // a la izquierda, positivo (como lx, lz en sitio)
      if (lat < T.wl[j] + m && lat > -T.wr[j] - m) return true;
    }
    return false;
  }

  // t: reloj de la sesión (s); s: dónde va el coche por la pista (m)
  update(t, s) { this.u.uTime.value = t; this.u.uCarS.value = s; }
  // apagadas no estorban: sus paneles salen también de las colisiones
  set visible(v) {
    this.group.visible = !!v;
    const st = this.statics;
    if (!st || !st.extra || !this.segs.length) return;
    const dentro = st.extra.includes(this.segs[0]);
    if (v && !dentro) st.extra.push(...this.segs);
    else if (!v && dentro) st.extra = st.extra.filter((e) => !this.segs.includes(e));
  }
  get visible() { return this.group.visible; }
  dispose() {
    this.visible = false;
    this.group.removeFromParent();
    for (const o of [this.geoL, this.geoP, this.geoB, this.matL, this.matP, this.matB, this.tex]) o.dispose();
    this.cajas.dispose();
  }
}
