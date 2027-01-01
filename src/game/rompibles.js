// Lo que se rompe cuando un coche se lo lleva por delante: farolas, semáforos, señales, árboles y matorrales (y los
// bolardos, papeleras, bancos, armarios de semáforos y postes de parada). No paran a nadie: se parten, caen de verdad
// y el coche sigue, con algo menos de velocidad. Siempre es así, en todos los modos y para todos los coches. Lo demás
// (edificios, muros, vallas, coches, contenedores, marquesinas) sigue siendo sólido (game/vehicle.js, SIN_POSTES).
//
// Cada coche lleva la lista de lo rompible que tiene a menos de 16 m, sacada de los datos del mapa cada 10 m de camino,
// y en cada paso de la física se mira si su caja toca algo. Al romperse, el objeto se quita del mapa (trees.hide,
// props.hide; si era una farola, su luz: weather.setLamp) y en su sitio se dibuja una pieza suelta: el mismo modelo con
// los mismos materiales, movido entero. De un árbol queda el tocón y de un poste, su placa.
//
// Cómo cae, de dos maneras:
//   cae    árboles y postes: gira sobre su base como un péndulo invertido, hacia delante y hacia fuera del paso del coche,
//          hasta que algún punto suyo toca el suelo; si hay una fachada, un muro o un coche aparcado delante, queda apoyado
//   vuela  lo pequeño y los matorrales: sale despedido dando vueltas, bota y se queda tumbado
// El movimiento sale solo de los datos del golpe, en pasos fijos: la repetición (game/repeticion.js) lo vuelve a hacer
// igual en cualquier instante, adelante o atrás.
// Lo roto sigue roto hasta que acaba la sesión; en Gavà abierta vuelve a su sitio al cabo de un rato, lejos del jugador.
import * as THREE from 'three';
import { registrar } from './extras.js';
import { Q } from '../core/quality.js';
import { TRUNK, POLE, SMALL } from '../world/collision.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const azar = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const DT = 1 / 240, GR = 9.81, MEDIA = Math.PI / 2;
const LISTA = 16, RENUEVA = 10;          // m: alcance de la lista de cada coche y cada cuánto camino se rehace
const MATORRAL = 7;                      // la especie «shrub» de world/treeGen.js

// Por objeto: h alto (m), suena (tipo de obstáculo de audio.golpe), frena [parte de la velocidad que se pierde, tope en
// m/s], cae: arrastre (parte de la velocidad del coche con la que sale la base), vuela: parte de la velocidad con que sale
export const ROMPIBLES = {
  arbol:       { suena: 10, frena: [0.07, 3], cae: 0.14 },
  matorral:    { suena: 4, frena: [0.012, 0.5], vuela: 0.32 },
  lamp_pole:   { h: 10.2, suena: 11, frena: [0.05, 2], cae: 0.12 },
  lamp_rambla: { h: 6.1, suena: 11, frena: [0.045, 1.8], cae: 0.14 },
  tl_veh:      { h: 3.4, suena: 11, frena: [0.035, 1.4], cae: 0.26 },
  tl_arm:      { h: 6.6, suena: 11, frena: [0.05, 2], cae: 0.14 },
  tl_ped:      { h: 3, suena: 11, frena: [0.025, 1], cae: 0.3 },
  sign:        { h: 2.85, suena: 11, frena: [0.012, 0.5], cae: 0.34 },
  bus_pole:    { h: 3, suena: 11, frena: [0.012, 0.5], cae: 0.34 },
  name_post:   { h: 2.6, suena: 11, frena: [0.012, 0.5], cae: 0.34 },
  bus_totem:   { h: 2.7, suena: 11, frena: [0.04, 1.6], cae: 0.2 },
  tl_box:      { h: 1.4, suena: 3, frena: [0.045, 1.8], vuela: 0.3 },
  bollard:     { h: 0.9, suena: 11, frena: [0.012, 0.5], vuela: 0.5 },
  bin:         { h: 1, suena: 5, frena: [0.012, 0.5], vuela: 0.6 },
  bench:       { h: 0.85, suena: 2, frena: [0.03, 1.2], vuela: 0.35, r: 0.5 },
};
const CON_LUZ = new Set(['lamp_pole', 'lamp_rambla']);
const PEGADOS = new Set(['street_name', 'street_name_v', 'street_name_c']);    // placas que van en el poste de al lado
// piezas a la vez en pantalla y segundos que se queda cada una en el suelo antes de hundirse
const TOPE = { low: [5, 14], medium: [8, 20], high: [14, 30], ultra: [18, 30] };
const HUNDE = 2.5, MAX_RESTOS = 160, LEJOS = 260;
// lo que puede perder un coche de golpe y lo que se repone cada segundo: cruzar una hilera de árboles no lo deja parado
const FRENO = 0.12, REPONE = 0.1;

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _e = new THREE.Vector3(), _a = new THREE.Vector3();

// ------------------------------------------------------------------------------------------------ el movimiento
// Una rotura `r`, puesta en el instante tau (s desde el golpe). Los puntos de apoyo r.pts (desde la base si cae, desde su
// centro si vuela, con los ejes del mundo) dicen cuándo toca el suelo.
function reinicia(r) {
  r.tau = 0; r.fin = false; r.cayo = 0;
  r.s = 0; r.vy = 0; r.gira = 0;
  if (r.cae) { r.u = r.u0; r.w = r.w0; r.y = r.y0; } else { r.px = r.x; r.py = r.y0; r.pz = r.z; r.vx = r.vx0; r.vz = r.vz0; r.vy = r.vy0; r.w = r.w0; r.pared = false; r.girFin = null; }
}
// lo más bajo de la pieza girada `g` rad hacia (dx, dz), desde su pivote
function bajo(r, g) {
  const P = r.pts, c = Math.cos(g), s = Math.sin(g);
  let lo = 1e9;
  for (let i = 0; i < P.length; i += 3) { const h = P[i + 1] * c - (P[i] * r.dx + P[i + 2] * r.dz) * s; if (h < lo) lo = h; }
  return lo;
}
function avanza(r, tau, suelo) {
  if (tau < r.tau - 1e-6) reinicia(r);
  while (!r.fin && r.tau + DT <= tau) { r.tau += DT; if (r.cae) pasoCae(r); else pasoVuela(r, suelo); }
  if (r.fin) r.tau = tau;
}
function pasoCae(r) {
  // la base: sale arrastrada y se frena; baja del tocón al suelo
  if (r.u > 0) { r.s += r.u * DT; r.u -= r.dec * DT; if (r.u < 0) r.u = 0; }
  const suelo = r.yA + (r.yB - r.yA) * (r.sFin > 0 ? Math.min(1, r.s / r.sFin) : 1);
  r.vy -= GR * DT; r.y += r.vy * DT;
  if (r.y < suelo) { r.y = suelo; r.vy = 0; }
  // el giro: péndulo invertido, frenado por el aire en la copa
  r.w += (1.5 * GR / r.H * Math.sin(r.gira + 0.03) - r.aire * r.w * Math.abs(r.w)) * DT;
  r.gira += r.w * DT;
  if (r.gira < 0) { r.gira = 0; if (r.w < 0) r.w = 0; }
  if (r.gira >= r.girFin) {
    r.gira = r.girFin;
    if (r.w > 0) {
      const v = r.w * r.H * 0.7;
      if (!r.cayo) r.cayo = Math.max(0.1, v);
      // (apoyado en una pared cercana queda casi de pie: el rebote no llega a pasarlo de la vertical)
      r.w = v > 1.2 ? -Math.min(r.w * r.bota, 0.6 * Math.sqrt(3 * GR / r.H * (1 - Math.cos(r.girFin)))) : 0;
    }
    if (r.w === 0 && r.u === 0 && r.y <= suelo + 1e-3) r.fin = true;
  }
}
function pasoVuela(r, suelo) {
  const gy = suelo(r.px, r.pz);
  if (r.girFin === null) {
    r.vy -= GR * DT;
    const k = Math.exp(-0.35 * DT); r.vx *= k; r.vz *= k;
    r.px += r.vx * DT; r.pz += r.vz * DT; r.py += r.vy * DT; r.gira += r.w * DT;
    r.s += Math.hypot(r.vx, r.vz) * DT;
    if (!r.pared && r.s > r.libre) { r.pared = true; r.vx *= -0.25; r.vz *= -0.25; }       // una pared: rebota
    const lo = bajo(r, r.gira);
    if (r.py + lo < gy) {
      r.py = gy - lo;
      if (r.vy < 0) {
        const v = -r.vy;
        if (!r.cayo) r.cayo = Math.max(0.1, v);
        r.vy = v > 1 ? v * r.bota : 0; r.vx *= 0.75; r.vz *= 0.75; r.w *= 0.6;
      }
      const vh = Math.hypot(r.vx, r.vz), f = Math.max(0, vh - 5 * DT) / (vh || 1);
      r.vx *= f; r.vz *= f; r.w *= Math.exp(-2 * DT);
    }
    if ((Math.hypot(r.vx, r.vz) < 0.5 && Math.abs(r.vy) < 0.5 && r.py + lo < gy + 0.05) || r.tau > 6) {
      // se asienta: el giro cercano con el centro más bajo
      let mejor = 1e9;
      for (let d = -1.5; d <= 1.5; d += 0.05) { const h = -bajo(r, r.gira + d) + Math.abs(d) * 0.02; if (h < mejor) { mejor = h; r.girFin = r.gira + d; } }
    }
  } else {
    r.gira += (r.girFin - r.gira) * (1 - Math.exp(-7 * DT));
    r.py = gy - bajo(r, r.gira);
    if (Math.abs(r.girFin - r.gira) < 0.004) r.fin = true;
  }
}

// ------------------------------------------------------------------------------------------------ el tronco
// El pie del tronco de cada especie, en su modelo (world/treeGen.js, tube: anillos de n + 1 vértices de abajo arriba): un
// corte a cualquier altura, con su posición, su normal, su textura y su color. De ahí salen el grosor con el que se
// parte y el tocón, que es ese mismo trozo de tronco.
const PIES = new WeakMap();
function pie(T, sp) {
  let M = PIES.get(T); if (!M) PIES.set(T, M = []);
  if (M[sp]) return M[sp];
  const A = T.geo[sp][0].trunk.attributes, P = A.position, U = A.uv;
  let n = 1;
  while (n < P.count && U.getX(n) > 0) n++;                        // (u vuelve a 0 en cada anillo)
  const seccion = (y) => {
    const out = [];
    for (let j = 0; j < n; j++) {
      let k = 0;
      while ((k + 2) * n <= P.count && P.getY((k + 1) * n + j) < y && U.getY((k + 1) * n + j) > U.getY(k * n + j)) k++;
      const i0 = k * n + j, i1 = Math.min(P.count - 1, i0 + n), f = clamp((y - P.getY(i0)) / ((P.getY(i1) - P.getY(i0)) || 1), 0, 1);
      const v = (a, c) => a.array[i0 * a.itemSize + c] * (1 - f) + a.array[i1 * a.itemSize + c] * f;
      out.push({ p: [v(P, 0), v(P, 1), v(P, 2)], n: [v(A.normal, 0), v(A.normal, 1), v(A.normal, 2)], uv: [v(U, 0), v(U, 1)], c: [v(A.color, 0), v(A.color, 1), v(A.color, 2)] });
    }
    return out;
  };
  const disco = (S) => {
    let x = 0, z = 0, r = 0;
    for (let j = 0; j < n - 1; j++) { x += S[j].p[0] / (n - 1); z += S[j].p[2] / (n - 1); }
    for (let j = 0; j < n - 1; j++) r += Math.hypot(S[j].p[0] - x, S[j].p[2] - z) / (n - 1);
    return { x, z, r };
  };
  const fondo = P.getY(0);
  return (M[sp] = { n, seccion, fondo, base: disco(seccion(fondo)), corte: disco(seccion(0.4)) });
}

// ------------------------------------------------------------------------------------------------ el dibujo
// Las piezas y los restos de un mundo: se reutilizan de una sesión a otra. Cada pieza es un grupo que se mueve entero
// (su matriz) con los modelos del mapa dentro, cada uno con su instancia tal como estaba plantado: así las hojas, que
// miran a la cámara y se barajan según dónde está el árbol, no cambian al caer. Los materiales son los del mapa: no hay
// sombreadores nuevos que compilar en plena carrera.
class Almacen {
  constructor(world) {
    this.T = world.trees; this.P = world.props;
    this.libres = new Map();
    this.hay = !!(this.T.meshes && this.P.meshes);
    if (!this.hay) return;                       // (sin dibujar: las pruebas en Node)
    this.gA = new THREE.Group(); this.gA.name = 'rotos_arboles'; this.T.group.add(this.gA);
    this.gP = new THREE.Group(); this.gP.name = 'rotos_objetos'; this.P.group.add(this.gP);
    let mat = null;
    for (const fila of this.P.meshes) for (const e of fila) for (const m of e.meshes) if (!mat && m.geometry.attributes.aPbr) mat = m.material;
    this.mat = mat;
    this.gTapa = geoTapa();
    this.astillas = this._restos(geoAstillas(), mat, this.gA, 'rotos_astillas');
    this.placas = this._restos(geoPlaca(), mat, this.gP, 'rotos_placas');
    this.tocones = [];                           // por especie, el pie de su tronco, con su corteza
    this.M = new Float32Array(16); this.C = new Float32Array(3); this.S = new Float32Array(2);
  }
  _restos(geo, mat, grupo, name) {
    const m = new THREE.InstancedMesh(geo, mat, MAX_RESTOS);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MAX_RESTOS * 3).fill(1), 3);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    m.count = 0; m.visible = false; m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.name = name;
    grupo.add(m); return m;
  }
  _tocon(sp) {
    if (!this.tocones[sp]) {
      const src = this.T.meshes[sp][0].trunk, m = this._restos(geoTocon(pie(this.T, sp)), src.material, this.gA, 'rotos_tocon_' + sp);
      const forma = new Float32Array(MAX_RESTOS * 2); for (let i = 0; i < MAX_RESTOS; i++) forma[i * 2] = 1;      // (sin estirar)
      m.geometry.setAttribute('aShape', new THREE.InstancedBufferAttribute(forma, 2));
      this.tocones[sp] = m;
    }
    return this.tocones[sp];
  }
  _copia(src, forma) {
    let geo = src.geometry;
    if (forma) {
      // (la forma del tronco va en la geometría: una nueva con los mismos búferes y la suya)
      geo = new THREE.BufferGeometry();
      for (const k in src.geometry.attributes) if (k !== 'aShape') geo.setAttribute(k, src.geometry.attributes[k]);
      geo.setIndex(src.geometry.index); geo.setAttribute('aShape', forma);
    }
    const m = new THREE.InstancedMesh(geo, src.material, 1);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
    if (src.customDepthMaterial) m.customDepthMaterial = src.customDepthMaterial;
    m.castShadow = src.castShadow; m.receiveShadow = src.receiveShadow; m.frustumCulled = false; m.matrixAutoUpdate = false; m.name = 'roto_' + src.name;
    return m;
  }
  _toma(clave, haz) {
    const L = this.libres.get(clave);
    let c = L && L.pop();
    if (!c) { c = haz(); c.clave = clave; }
    return c;
  }
  suelta(pieza) {
    for (const c of pieza.partes) {
      for (const m of c.mallas) m.removeFromParent();
      let L = this.libres.get(c.clave); if (!L) this.libres.set(c.clave, L = []);
      L.push(c);
    }
    pieza.grupo.removeFromParent();
  }
  // la pieza de una rotura: lo que había plantado, tal como estaba
  pieza(r) {
    const grupo = new THREE.Group(); grupo.matrixAutoUpdate = false;
    const partes = [];
    if (r.arbol !== undefined) {
      const T = this.T, sp = r.sp, src = T.meshes[sp][0];
      const c = this._toma('a' + sp, () => {
        const forma = new THREE.InstancedBufferAttribute(new Float32Array(2), 2);
        const mallas = [src.trunk, src.crown].filter(Boolean).map((m) => this._copia(m, forma));
        const tapa = new THREE.InstancedMesh(this.gTapa, this.mat, 1);
        tapa.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
        tapa.frustumCulled = false; tapa.matrixAutoUpdate = false; tapa.receiveShadow = true; tapa.castShadow = false; tapa.name = 'roto_tapa';
        return { mallas: [...mallas, tapa], forma, tapa };
      });
      const M = c.mallas[0].instanceMatrix.array, C = c.mallas[0].instanceColor.array, S = c.forma.array;
      T.put(r.arbol, M, C, S, 0);
      // el tronco, sin lo que se queda en el tocón: su extremo de abajo, en el corte, y la copa donde estaba
      if (r.corte > 0) { const sx = M[5], f = pie(T, sp).fondo; S[0] = (S[0] * S[1] * sx - r.corte) / (sx * (S[1] - f)); M[13] += r.corte - f * S[0] * sx; }
      for (const m of c.mallas) { if (m !== c.mallas[0] && m !== c.tapa) { m.instanceMatrix.array.set(M); m.instanceColor.array.set(C); } m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true; }
      c.forma.needsUpdate = true;
      c.tapa.visible = r.corte > 0;
      if (r.corte > 0) disco(M, pie(T, sp).base, r.yBase + r.corte, c.tapa.instanceMatrix.array, 0);
      for (const m of c.mallas) grupo.add(m);
      partes.push(c);
      this.gA.add(grupo);
    } else {
      const P = this.P, st = P.meta.stride;
      for (const k of r.objetos) {
        const t = P.data[k * st + 3] | 0, src = P.meshes[t][0].meshes;
        if (!src.length) continue;
        const c = this._toma('p' + t, () => ({ mallas: src.map((m) => this._copia(m, null)) }));
        const luz = CON_LUZ.has(P.types[t]);
        for (const m of c.mallas) {
          for (let i = 0; i < 16; i++) m.instanceMatrix.array[i] = P.mat[k * 16 + i];
          for (let i = 0; i < 3; i++) m.instanceColor.array[i] = luz ? 0 : P.col[k * 3 + i];      // (la farola, apagada)
          m.instanceMatrix.needsUpdate = true; m.instanceColor.needsUpdate = true;
          m.visible = !m.name.includes('_lens_');                                                   // (y los semáforos)
          grupo.add(m);
        }
        partes.push(c);
      }
      this.gP.add(grupo);
    }
    return { grupo, partes };
  }
  // tocones y placas de todo lo roto
  restos(roturas) {
    const usados = new Map();
    const pon = (m) => { const k = usados.get(m) || 0; if (k >= MAX_RESTOS) return -1; usados.set(m, k + 1); return k; };
    for (let i = roturas.length - 1; i >= 0; i--) {
      const r = roturas[i];
      if (!r.est) continue;
      if (r.corte > 0) {
        const T = this.T, t = this._tocon(r.sp), k = pon(t);
        if (k < 0) continue;
        T.put(r.arbol, this.M, this.C, this.S, 0);
        const P = pie(T, r.sp), j = pon(this.astillas);
        t.instanceColor.array.set(this.C, k * 3);
        if (j >= 0) disco(this.M, P.corte, r.yBase + r.corte, this.astillas.instanceMatrix.array, j * 16);
        this.M[5] = r.corte;                     // (el tocón mide 1 de alto en su geometría)
        t.instanceMatrix.array.set(this.M, k * 16);
      } else if (r.placa) { const k = pon(this.placas); if (k >= 0) _m.makeScale(r.placa, 1, r.placa).setPosition(r.x, r.yBase, r.z).toArray(this.placas.instanceMatrix.array, k * 16); }
    }
    for (const m of [this.astillas, this.placas, ...this.tocones]) {
      if (!m) continue;
      const n = usados.get(m) || 0;
      m.count = n; m.visible = n > 0;
      if (n) for (const a of [m.instanceMatrix, m.instanceColor]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
  }
}
// un disco `d` del modelo de un árbol (su centro y su radio), puesto a la altura y en el árbol de matriz M
function disco(M, d, y, out, at) {
  const sx = Math.hypot(M[0], M[2]), r = d.r * sx;
  _m.makeRotationY(M[12] * 7.3).scale(_e.set(r, Math.min(r, 0.15), r))      // (las astillas, de un palmo como mucho)
    .setPosition(M[12] + M[0] * d.x + M[8] * d.z, y, M[14] + M[2] * d.x + M[10] * d.z).toArray(out, at);
}

// geometrías de los restos, con los atributos del material del mobiliario (world/carMaterials.js: color y aPbr)
function arma(tris) {
  const P = [], C = [], A = [], c = new THREE.Color();
  for (const [hex, rug, a, b, d] of tris) { c.setHex(hex); for (const p of [a, b, d]) { P.push(...p); C.push(c.r, c.g, c.b); A.push(0, rug, hex === CHAPA ? 0.6 : 0, 0); } }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3));
  g.setAttribute('aPbr', new THREE.Float32BufferAttribute(A, 4));
  g.setIndex([...Array(P.length / 3).keys()]);
  g.computeVertexNormals();
  return g;
}
const MADERA = 0x9a7a52, ASTILLA = 0xbd9c6c, CHAPA = 0x5f6366;
// un borde astillado: n picos alrededor de un disco (radio 1), hacia arriba (signo 1) o hacia abajo (−1)
function roto(tris, y, alto, n, signo, sem) {
  const q = (i, k) => { const a = (i / n) * Math.PI * 2; return [Math.cos(a) * k, 0, Math.sin(a) * k]; };
  const pon = (hex, a, b, c) => tris.push(signo > 0 ? [hex, 0.95, a, b, c] : [hex, 0.95, a, c, b]);
  const h = (i) => alto * (0.15 + 0.85 * azar(i % n, sem));
  for (let i = 0; i < n; i++) {
    const a = q(i, 0.97), b = q(i + 1, 0.97), m = q(i + 0.5, 0.78), c = q(i + 0.5, 0.3);
    a[1] = b[1] = y; m[1] = y + signo * h(i); c[1] = y + signo * alto * 0.25 * azar(i, sem + 3);
    pon(ASTILLA, a, m, b);                                             // el pico, por fuera
    pon(MADERA, a, [0, y, 0], m); pon(MADERA, [0, y, 0], b, m);
    pon(MADERA, [a[0] * 0.5, y, a[2] * 0.5], c, [b[0] * 0.5, y, b[2] * 0.5]);
  }
}
// el pie del tronco, de un poco bajo tierra (−0,1) al corte (1)
function geoTocon(P) {
  const g = new THREE.BufferGeometry(), A = { position: [], normal: [], uv: [], color: [] }, idx = [], a = P.seccion(0), b = P.seccion(0.4);
  for (const [S, y] of [[a, -0.1], [b, 1]]) for (const v of S) { A.position.push(v.p[0], y, v.p[2]); A.normal.push(...v.n); A.uv.push(...v.uv); A.color.push(...v.c); }
  for (let j = 0; j < P.n - 1; j++) idx.push(j, j + 1, j + P.n, j + 1, j + P.n + 1, j + P.n);      // (con la corteza hacia fuera)
  for (const k in A) g.setAttribute(k, new THREE.Float32BufferAttribute(A[k], k === 'uv' ? 2 : 3));
  g.setIndex(idx);
  return g;
}
// la madera partida del tocón, mirando hacia arriba
function geoAstillas() { const T = []; roto(T, -0.01, 1, 21, 1, 5); return arma(T); }
// el otro lado de la rotura, en la punta del tronco que cae (mira hacia abajo)
function geoTapa() { const T = []; roto(T, 0.01, 1, 19, -1, 9); return arma(T); }
// la placa de anclaje de un poste, con los cuatro pernos
function geoPlaca() {
  const T = [], caja = (x0, x1, y0, y1, z0, z1) => {
    const A = [x0, y1, z0], B = [x1, y1, z0], C = [x1, y1, z1], D = [x0, y1, z1], a = [x0, y0, z0], b = [x1, y0, z0], c = [x1, y0, z1], d = [x0, y0, z1];
    for (const [p, q, r, s] of [[A, D, C, B], [a, A, B, b], [b, B, C, c], [c, C, D, d], [d, D, A, a]]) T.push([CHAPA, 0.55, p, q, r], [CHAPA, 0.55, p, r, s]);
  };
  caja(-1, 1, -0.05, 0.025, -1, 1);
  for (const [x, z] of [[-0.72, -0.72], [0.72, -0.72], [0.72, 0.72], [-0.72, 0.72]]) caja(x - 0.1, x + 0.1, 0.025, 0.07, z - 0.1, z + 0.1);
  return arma(T);
}

// ------------------------------------------------------------------------------------------------ la sesión
const ALMACEN = new WeakMap(), APOYOS = new WeakMap();

// los puntos más salientes de un modelo (los que pueden tocar el suelo): uno por cada dirección de una esfera
function apoyos(P, t) {
  let M = APOYOS.get(P); if (!M) APOYOS.set(P, M = new Map());
  let out = M.get(t);
  if (out) return out;
  const src = P.meshes && P.meshes[t][0].meshes[0], h = (ROMPIBLES[P.types[t]] || {}).h || 1;
  const set = new Set(), R = [];
  if (src) {
    const V = src.geometry.attributes.position;
    for (let i = 0; i < 64; i++) {
      const y = 1 - (i + 0.5) / 32, k = Math.sqrt(1 - y * y), a = i * 2.399963, dx = Math.cos(a) * k, dz = Math.sin(a) * k;
      let b = -1e9, bi = 0;
      for (let j = 0; j < V.count; j++) { const d = V.getX(j) * dx + V.getY(j) * y + V.getZ(j) * dz; if (d > b) { b = d; bi = j; } }
      if (!set.has(bi)) { set.add(bi); R.push(V.getX(bi), V.getY(bi), V.getZ(bi)); }
    }
  } else for (const y of [0, h]) for (const [x, z] of [[0.15, 0], [-0.15, 0], [0, 0.15], [0, -0.15]]) R.push(x, y, z);
  out = new Float32Array(R);
  M.set(t, out);
  return out;
}

export class Rompibles {
  constructor(s) {
    this.s = s; this.g = s.g; this.w = s.g.world;
    this.T = this.w.trees; this.P = this.w.props;
    this.st = this.w.statics;
    this.roturas = []; this.coches = new Map(); this.rep = false;
    [this.maxPiezas, this.vida] = TOPE[Q.tier] || TOPE.medium;
    this.sucio = false; this.regT = 0; this.freno = new Map();       // por coche: { t, q }, lo que aún puede perder
    this.suelo = (x, z) => this.g.ground.height(x, z);
    let A = ALMACEN.get(this.w);
    if (!A) ALMACEN.set(this.w, A = new Almacen(this.w));
    this.A = A;
    // por tipo de objeto del mapa: lo suyo, o nada si no se rompe
    this.tipos = this.P.types.map((t) => { const R = ROMPIBLES[t]; return R ? { ...R, r: R.r || (POLE[t] || SMALL[t] || [0.1])[0] } : null; });
    s.rompibles = this;
  }

  // ---- lo rompible cerca de un punto: pon(k, o) con el árbol u objeto k y dónde empiezan sus datos
  _cerca(pack, x, z, R, pon) {
    const c = pack.meta.chunk, st = pack.meta.stride, D = pack.data, hid = pack.hidden;
    const i0 = Math.max(0, Math.floor((x - R - c.x0) / c.size)), i1 = Math.min(c.nx - 1, Math.floor((x + R - c.x0) / c.size));
    const j0 = Math.max(0, Math.floor((z - R - c.z0) / c.size)), j1 = Math.min(c.nz - 1, Math.floor((z + R - c.z0) / c.size));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const id = j * c.nx + i, f = pack.first[id], n = f + pack.count[id];
      for (let k = f; k < n; k++) {
        const o = k * st, dx = D[o] - x, dz = D[o + 1] - z;
        if (dx < R && dx > -R && dz < R && dz > -R && !hid[k]) pon(k, o);
      }
    }
  }
  // el alto de un árbol tal como se dibuja (world/trees.js, put)
  _alto(o) {
    const D = this.T.data, dm = this.T.dims[D[o + 4] | 0], h = D[o + 3];
    if (dm.y0 <= 0.5) return clamp((h > 0 ? h : dm.h) / dm.h, 0.3, 2.4) * dm.h;
    const sx = clamp(D[o + 2] / dm.rc, 0.22, 2.6);
    return clamp(((h > 0 ? h : dm.h * sx) / sx - (dm.h - dm.y0)) / dm.y0, 0.35, 3.5) * dm.y0 * sx + (dm.h - dm.y0) * sx;
  }
  // la lista de un coche: k (negativo: objeto), x, z, radio, y de abajo y de arriba
  _lista(L, x, z) {
    L.x = x; L.z = z; L.n = 0;
    const TD = this.T.data, PD = this.P.data;
    const mete = (k, px, pz, r, y, h) => {
      const o = L.n++ * 6; let A = L.a;
      if (o + 6 > A.length) { A = new Float64Array(A.length * 2); A.set(L.a); L.a = A; }      // (en el monte hay hasta 530 matas alrededor)
      A[o] = k; A[o + 1] = px; A[o + 2] = pz; A[o + 3] = r; A[o + 4] = y; A[o + 5] = y + h;
    };
    this._cerca(this.P, x, z, LISTA, (k, o) => { const R = this.tipos[PD[o + 3] | 0]; if (R) mete(-1 - k, PD[o], PD[o + 1], R.r, this.P.y[k], R.h); });
    this._cerca(this.T, x, z, LISTA, (k, o) => {
      const sp = TD[o + 4] | 0;
      if (sp === MATORRAL) mete(k, TD[o], TD[o + 1], Math.min(1.4, TD[o + 2] * 0.65), this.T.y[k], this._alto(o) * 0.9); else mete(k, TD[o], TD[o + 1], TRUNK[sp] || 0.24, this.T.y[k], 3);
    });
  }

  // ---- cada paso de la física: ¿toca algo algún coche?
  paso() {
    if (this.rep) return;
    for (const e of this.s.entries) {
      if (e.gone || (e.remote && ((e.pose && e.pose.salto) || (e.model && !e.model.group.visible)))) continue;
      const v = e.veh, sp = v.spec, h = v.heading;
      this._mira(v, v.pos.x - Math.cos(h) * sp.cgX, v.pos.z - Math.sin(h) * sp.cgX, v.pos.y - sp.cgH, h, e);
    }
    const tr = this.s.trafico;                    // (los coches del tráfico que van sueltos después de un golpe)
    if (tr && tr.sueltos) for (const d of tr.sueltos) if (d.suelto) this._mira(d, d.pos.x, d.pos.z, d.suelto.y, d.heading, null);
  }
  _mira(v, x, z, y, h, e) {
    const vx = v.vel.x, vz = v.vel.z;
    if (vx * vx + vz * vz < 0.25) return;
    let L = this.coches.get(v);
    if (!L) { this.coches.set(v, L = { x: 1e9, z: 0, n: 0, a: new Float64Array(6 * 128) }); }
    if ((x - L.x) ** 2 + (z - L.z) ** 2 > RENUEVA * RENUEVA) this._lista(L, x, z);
    const A = L.a, hl = v.spec.hl, hw = v.spec.hw, fx = Math.cos(h), fz = Math.sin(h);
    for (let i = 0; i < L.n; i++) {
      const o = i * 6, dx = A[o + 1] - x, dz = A[o + 2] - z, r = A[o + 3];
      const eu = Math.abs(dx * fx + dz * fz) - hl, ev = Math.abs(dz * fx - dx * fz) - hw;
      if (eu > r || ev > r || (eu > 0 && ev > 0 && eu * eu + ev * ev > r * r)) continue;
      if (A[o + 4] > y + 1.25 || A[o + 5] < y + 0.3) continue;
      const k = A[o];
      // fuera de la lista (el último ocupa su hueco)
      L.n--; if (i < L.n) { A.copyWithin(o, L.n * 6, L.n * 6 + 6); i--; }
      if ((k < 0 ? this.P.hidden[-1 - k] : this.T.hidden[k]) === 1) continue;      // (ya lo ha roto otro)
      this._rompe(k, v, x, z, e);
    }
  }

  // ---- el golpe: qué se rompe, hacia dónde cae y cuánto frena al coche
  _rompe(k, v, cx, cz, e) {
    const vx = v.vel.x, vz = v.vel.z, vel = Math.hypot(vx, vz), ux = vx / vel, uz = vz / vel;
    const r = { t: this.s.race.t, est: 0, pieza: null, v: vel, ux, uz, yo: !!e && e === this.s.me, objetos: null, arbol: undefined, corte: 0, radio: 0, placa: 0 };
    let R, rc = 0;
    if (k >= 0) {
      const T = this.T, D = T.data, o = k * T.meta.stride, sp = D[o + 4] | 0, dm = T.dims[sp], mata = sp === MATORRAL;
      R = mata ? ROMPIBLES.matorral : ROMPIBLES.arbol;
      r.arbol = k; r.sp = sp; r.mata = mata; r.x = D[o]; r.z = D[o + 1]; r.yBase = T.y[k]; r.H = this._alto(o);
      rc = D[o + 2];
      if (!mata) {
        const sx = dm.y0 > 0.5 ? clamp(rc / dm.rc, 0.22, 2.6) : clamp(rc / dm.rc, 0.3, 2);
        r.radio = pie(T, sp).corte.r * sx;
        // el corte: el tronco se parte a un palmo o dos del suelo (los de copa desde abajo, el ciprés, se arrancan)
        if (dm.y0 > 0.5) {
          const kk = clamp(((D[o + 3] > 0 ? D[o + 3] : dm.h * sx) / sx - (dm.h - dm.y0)) / dm.y0, 0.35, 3.5);
          r.corte = Math.min(0.28 + 0.2 * azar(r.x, r.z), kk * dm.y0 * sx * 0.3);
          r.H -= r.corte;
        }
      }
    } else {
      const P = this.P, D = P.data, st = P.meta.stride, i = -1 - k, o = i * st, t = D[o + 3] | 0;
      R = this.tipos[t]; r.tipo = P.types[t]; r.x = D[o]; r.z = D[o + 1]; r.yBase = P.y[i]; r.H = R.h; r.objetos = [i];
      // lo que va en el mismo poste (dos señales juntas, las placas con el nombre de la calle) cae con él
      this._cerca(P, r.x, r.z, 0.4, (j, q) => { const tj = D[q + 3] | 0; if (j !== i && (PEGADOS.has(P.types[tj]) || (this.tipos[tj] && this.tipos[tj].cae))) r.objetos.push(j); });
      // y todo cae como lo más alto (una farola con una señal pegada es una farola, aunque se toque antes la señal)
      for (const j of r.objetos) { const tj = D[j * st + 3] | 0, Q = this.tipos[tj]; if (Q && Q.cae && (!R.cae || Q.h > R.h)) { R = Q; r.tipo = P.types[tj]; r.H = R.h; } }
      if (R.cae) r.placa = 0.08 + R.r * 0.7;
    }
    r.suena = R.suena; r.cae = R.cae;
    r.hunde = r.mata ? r.H : 0.9;                 // lo que baja al hundirse (lo que cae de pie, _planCae)
    // hacia fuera del paso del coche: a la derecha si le ha dado con el lado derecho
    const lado = (r.z - cz) * ux - (r.x - cx) * uz >= 0 ? 1 : -1;
    if (R.cae) this._planCae(r, R, rc, lado); else this._planVuela(r, R, rc, lado);
    reinicia(r);
    // el coche: un poco menos de velocidad, sin desviarse; los de los demás jugadores van como llegan por la red
    if (!e || !e.remote) {
      let F = this.freno.get(v);
      if (!F) this.freno.set(v, F = { t: r.t, q: FRENO });
      F.q = Math.min(FRENO, F.q + Math.max(0, r.t - F.t) * REPONE); F.t = r.t;
      const p = Math.min(R.frena[0], R.frena[1] / vel, F.q);
      F.q -= p; v.vel.x *= 1 - p; v.vel.z *= 1 - p;
    }
    this.roturas.push(r);
    this._deshace(r);
    this._golpe(r, v, e, cx, cz);
    return r;
  }

  // el suelo y las paredes alrededor deciden hacia dónde cae: el primer sitio despejado, empezando por delante y hacia fuera
  _planCae(r, R, rc, lado) {
    const arbol = r.arbol !== undefined, hv = Math.atan2(r.uz, r.ux), y = r.yBase, H = r.H, st = this.st;
    r.y0 = y + r.corte; r.aire = arbol ? 0.12 : 0.01; r.bota = arbol ? 0.16 : 0.26;
    r.w0 = clamp((0.9 + 0.045 * r.v) * Math.sqrt(6 / H), 0.5, 2.8);
    // la base, arrastrada: hasta la primera pared
    r.u0 = clamp(R.cae * r.v, arbol ? 2.2 : 0.6, 7); r.dec = 6;
    let s = r.u0 * r.u0 / (2 * r.dec);
    const fb = st.sweep(r.x + r.ux * 0.3, r.z + r.uz * 0.3, r.x + r.ux * (s + 0.8), r.z + r.uz * (s + 0.8), y + 0.3, y + 1.2, false, 3) * (s + 0.5);
    if (fb < s + 0.45) { s = Math.max(0.05, fb - 0.3); r.dec = r.u0 * r.u0 / (2 * s); }
    r.sFin = s;
    const bx = r.x + r.ux * s, bz = r.z + r.uz * s, grosor = arbol ? r.radio : Math.max(0.05, R.r);
    r.yA = y + (arbol ? grosor : 0); r.yB = this.suelo(bx, bz) + grosor;
    const P = this._puntos(r, rc);
    let mejor = -1e9, fin = MEDIA, mdx = 1, mdz = 0;
    for (const grados of [38, 22, 55, 8, 72, -15, 92, -40]) {
      const a = hv + lado * grados * Math.PI / 180, dx = Math.cos(a), dz = Math.sin(a);
      r.dx = dx; r.dz = dz;
      let g = this._reposo(r, P, bx, bz);
      // una fachada, un muro o un coche aparcado: queda apoyado en él
      const alto = st.sweep(bx, bz, bx + dx * H, bz + dz * H, y + 2.6, y + 2.6 + H * 0.5, false, 3) * H - rc * 0.3;
      const bajoM = st.sweep(bx, bz, bx + dx * H, bz + dz * H, y + 0.5, y + 1.3, false, 3) * H;
      if (alto < H * 0.98 - rc * 0.3) g = Math.min(g, Math.asin(clamp(alto / H, 0.12, 1)));
      if (bajoM < H * 0.98) g = Math.min(g, MEDIA - Math.atan2(1.5, Math.max(0.6, bajoM)));
      const nota = Math.min(g, 1.45) - Math.abs(grados - 38) * 0.0018;
      if (nota > mejor) { mejor = nota; fin = g; mdx = dx; mdz = dz; }
      if (g > 1.4) break;
    }
    r.dx = mdx; r.dz = mdz; r.girFin = Math.max(0.25, fin);
    // al hundirse tiene que desaparecer del todo: lo más alto de como queda, tumbado o apoyado en una pared, y su copa
    const cg = Math.cos(r.girFin), sg = Math.sin(r.girFin);
    let alto = 0;
    for (let i = 0; i < P.length; i += 3) alto = Math.max(alto, P[i + 1] * cg - (P[i] * mdx + P[i + 2] * mdz) * sg);
    r.hunde = alto + rc + 0.2;
  }
  // el giro con el que la pieza, con la base en (bx, bz), se queda apoyada en el suelo
  _reposo(r, P, bx, bz) {
    // (el suelo, de la base a donde cae la punta: una cuesta)
    const L = r.H * 0.8, pend = (this.suelo(bx + r.dx * L, bz + r.dz * L) - r.yB) / L;
    const toca = (g) => {
      const c = Math.cos(g), s = Math.sin(g);
      for (let i = 0; i < P.length; i += 3) {
        if (P[i + 1] < 0.5) continue;
        const a = P[i] * r.dx + P[i + 2] * r.dz, x = a * c + P[i + 1] * s, y = P[i + 1] * c - a * s;
        if (y < pend * x) return true;
      }
      return false;
    };
    let g = 0.6;
    while (g < 2.3 && !toca(g + 0.06)) g += 0.06;
    for (let d = 0.03; d > 0.004; d /= 2) if (!toca(g + d)) g += d;
    return g;
  }
  _planVuela(r, R, rc, lado) {
    const mata = r.arbol !== undefined, h = Math.atan2(r.uz, r.ux), az = azar(r.x, r.z);
    const a = h + lado * (mata ? 0.75 : 0.45) * (0.7 + 0.6 * az), dx = Math.cos(a), dz = Math.sin(a), vh = Math.min(13, r.v * R.vuela + 1);
    r.vx0 = dx * vh; r.vz0 = dz * vh; r.vy0 = Math.min(4.6, 1.5 + 0.09 * r.v); r.bota = mata ? 0.12 : 0.3;
    r.dx = dx; r.dz = dz;
    r.centro = r.H * (mata ? 0.42 : 0.5); r.y0 = r.yBase + r.centro;
    r.w0 = Math.min(mata ? 4 : 9, 1.5 + 0.22 * r.v) * (r.centro > 0.6 && !mata ? -1 : 1);
    const lejos = 16;
    r.libre = this.st.sweep(r.x, r.z, r.x + dx * lejos, r.z + dz * lejos, r.yBase + 0.3, r.yBase + 1.4, false, 3) * lejos - 0.4;
    if (r.libre > lejos - 0.5) r.libre = 1e9;
    this._puntos(r, rc);
  }
  // los puntos de apoyo, desde el pivote y con los ejes del mundo
  _puntos(r, rc) {
    const out = [];
    if (r.arbol !== undefined) {
      if (r.mata) { for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; for (const [k, y] of [[0.75, 0], [0.5, 0.4], [0.5, -0.38]]) out.push(Math.cos(a) * rc * k, y * r.H, Math.sin(a) * rc * k); } out.push(0, r.H * 0.5, 0, 0, -r.H * 0.42, 0); }
      else {
        // la copa cede al aplastarse: sujeta el tronco a algo menos de la mitad de su radio
        const k = Math.min(rc * 0.42, r.H * 0.3);
        for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; for (const y of [0.62, 0.8]) out.push(Math.cos(a) * k, r.H * y, Math.sin(a) * k); }
        out.push(0, r.H * 0.97, 0);
      }
    } else {
      const P = this.P, st = P.meta.stride;
      for (const k of r.objetos) {
        const A = apoyos(P, P.data[k * st + 3] | 0), c = Math.cos(P.data[k * st + 2]), s = Math.sin(P.data[k * st + 2]), dy = P.y[k] - r.yBase - (r.cae ? 0 : r.centro);
        for (let i = 0; i < A.length; i += 3) out.push(A[i] * c - A[i + 2] * s, A[i + 1] + dy, A[i] * s + A[i + 2] * c);
      }
    }
    r.pts = new Float32Array(out);
    return r.pts;
  }

  // ---- fuera del mapa, y otra vez en él
  _deshace(r) {
    r.est = 1; this.sucio = true; this._solido(r, false);
    if (r.arbol !== undefined) { this.T.hide(r.arbol, true); return; }
    for (const k of r.objetos) { this.P.hide(k, true); this._luz(k, false); }
  }
  _repone(r) {
    this._guarda(r);
    r.est = 0; this.sucio = true; this._solido(r, true);
    if (r.arbol !== undefined) { this.T.hide(r.arbol, false); return; }
    for (const k of r.objetos) { this.P.hide(k, false); this._luz(k, true); }
  }
  // las colisiones del mapa: lo roto deja de estorbar a las cámaras y vuelve con lo demás (al coche ya no lo paraba)
  _solido(r, si) {
    const C = this.st.cir, N = this.st.CIRN;
    if (si) { if (r.cir) for (const [o, y] of r.cir) C[o] = y; r.cir = null; return; }
    if (r.cir) return;
    r.cir = [];
    const mira = (x, z) => { for (const i of this.st.query(x, z, 0.1).cir) { const o = i * N; if (Math.abs(C[o] - x) + Math.abs(C[o + 1] - z) < 0.02 && C[o + 5] > -1e8) { r.cir.push([o + 5, C[o + 5]]); C[o + 5] = -1e9; } } };
    if (r.arbol !== undefined) mira(r.x, r.z); else for (const k of r.objetos) { const o = k * this.P.meta.stride; mira(this.P.data[o], this.P.data[o + 1]); }
  }
  _luz(k, si) { const w = this.w.weather; if (w && w.setLamp && CON_LUZ.has(this.P.types[this.P.data[k * this.P.meta.stride + 3] | 0])) w.setLamp(k, si); }
  _guarda(r) { if (r.pieza) { this.A.suelta(r.pieza); r.pieza = null; } }

  // ---- todo lo roto, como estaba en el instante t de la carrera
  _pon(t, suena) {
    const R = this.roturas, cam = this.g.camera.position;
    let arboles = 0, matas = 0;
    for (let i = R.length - 1; i >= 0; i--) {
      const r = R[i], tau = t - r.t;
      if (tau < 0) { if (r.est) this._repone(r); continue; }
      if (!r.est) { this._deshace(r); if (suena && tau < 0.25) this._golpe(r, null, null, r.x - r.ux * 2, r.z - r.uz * 2); }
      // las más recientes, hasta el tope. Los matorrales cuentan aparte (atravesar un seto no borra la farola que aún cae);
      // las que quedan lejos de la cámara ni se dibujan ni cuentan (lo que rompen otros no borra lo que se tiene delante);
      // y mientras cae no se quita ninguna, salvo que haya el doble
      const lejos = (r.x - cam.x) ** 2 + (r.z - cam.z) ** 2 > LEJOS * LEJOS, van = r.mata ? matas : arboles;
      if (tau > this.vida + HUNDE || (!lejos && van >= this.maxPiezas * (tau < 3 ? 2 : 1))) { this._guarda(r); continue; }
      if (lejos) this._guarda(r); else if (r.mata) matas++; else arboles++;
      const antes = r.tau <= tau ? r.cayo : 0;
      avanza(r, tau, this.suelo);
      if (r.cayo && !antes && suena) this._cae(r);
      if (this.A.hay && !lejos) this._coloca(r, tau);
    }
    if (this.sucio && this.A.hay) { this.sucio = false; this.A.restos(R); }
  }
  // la matriz de la pieza: gira sobre su pivote (r.x, r.y0, r.z) y va a donde está
  _coloca(r, tau) {
    if (!r.pieza) r.pieza = this.A.pieza(r);
    const G = r.pieza.grupo, cam = this.g.camera;
    let x, y, z;
    if (r.cae) { x = r.x + r.ux * r.s; y = r.y; z = r.z + r.uz * r.s; } else { x = r.px; y = r.py; z = r.pz; }
    if (tau > this.vida) y -= (tau - this.vida) / HUNDE * r.hunde;
    // (muy por detrás de la cámara no se dibuja; con el retrovisor de la vista interior encendido, hasta 80 m)
    cam.getWorldDirection(_a);
    const ex = x - cam.position.x, ez = z - cam.position.z;
    G.visible = ex * _a.x + ez * _a.z > (this.s.cabina && this.s.cabina.dentro && this.s.cabina.eVivo ? -80 : -r.H - 12);
    if (!G.visible) return;
    _q.setFromAxisAngle(_e.set(r.dz, 0, -r.dx), r.gira);
    _p.set(-r.x, -r.y0, -r.z).applyQuaternion(_q);
    G.matrix.makeRotationFromQuaternion(_q).setPosition(_p.x + x, _p.y + y, _p.z + z);
    G.matrixWorldNeedsUpdate = true;
  }

  // ---- lo que se ve y se oye: al partirse y al dar contra el suelo
  _golpe(r, v, e, cx, cz) {
    const { fx, audio, rig, input } = this.g, y = r.yBase + 0.5, cam = this.g.camera.position;
    const d2 = (r.x - cam.x) ** 2 + (r.z - cam.z) ** 2, arbol = r.arbol !== undefined, fuerza = clamp(r.v / 22, 0.25, 1);
    if (d2 > 130 * 130) return;
    const nx = cx - r.x, nz = cz - r.z, l = Math.hypot(nx, nz) || 1;
    if (fx) {
      if (arbol) {
        const T = this.T, rc = T.data[r.arbol * T.meta.stride + 2];
        fx.hojas(r.x, r.yBase + (r.mata ? r.H * 0.6 : r.H * 0.72), r.z, r.ux * r.v * 0.25, r.uz * r.v * 0.25, r.mata ? 16 : 26, Math.min(2.6, rc * 0.7), 0.35 * r.H * (r.mata ? 1 : 0.5));
        if (!r.mata) fx.astillas(r.x, r.yBase + r.corte + 0.15, r.z, r.ux * r.v * 0.5, r.uz * r.v * 0.5, 14);
      } else if (r.suena === 11 || r.suena === 3) {
        fx.chispas(r.x, y, r.z, r.ux * r.v, r.uz * r.v, nx / l, nz / l, Math.round(6 + 14 * fuerza), 1.6 + 2 * fuerza);
        if (r.H > 2.9 && r.tipo !== 'bus_pole') fx.cristales(r.x, r.yBase + Math.min(r.H, 5) * 0.85, r.z, r.ux * r.v * 0.3, r.uz * r.v * 0.3, 14);
      }
      if (!r.mata && r.H > 2) fx.polvo(r.x, r.yBase + 0.15, r.z, r.ux * r.v * 0.2, r.uz * r.v * 0.2, 5, 0.9);
    }
    if (audio) audio.golpe((r.mata || r.H < 3.1 ? 3.5 : 6) + 7 * fuerza * (r.mata ? 0.6 : 1), r.suena, r.x, y, r.z);
    if (!r.yo || !v) return;
    const k = r.mata ? 0.1 : r.H > 3.1 ? 0.42 : 0.18;
    if (rig) rig.kick(k * (0.5 + 0.5 * fuerza));
    if (input) input.rumble(0.25 + k, 0.35, r.mata ? 70 : 130);
    // una abolladura pequeña, donde le ha dado (los matorrales solo despeinan)
    if (!r.mata && this.s.danos && this.s.danos.leve) this.s.danos.leve(v, r.x, r.z, nx / l, nz / l, r.suena, r.H > 3.1 ? 0.14 : 0.06);
  }
  _cae(r) {
    const { fx, audio } = this.g, cam = this.g.camera.position, arbol = r.arbol !== undefined;
    const L = r.cae ? r.H * 0.75 * Math.sin(r.gira) : 0, x = (r.cae ? r.x + r.ux * r.s : r.px) + r.dx * L, z = (r.cae ? r.z + r.uz * r.s : r.pz) + r.dz * L;
    if ((x - cam.x) ** 2 + (z - cam.z) ** 2 > 110 * 110) return;
    const y = this.suelo(x, z);
    if (audio) {
      if (arbol) audio.golpe(r.mata ? 2 : 4 + Math.min(4, r.H * 0.35), r.mata ? 4 : 10, x, y, z);
      else if (r.H > 3.1) audio.golpe(4 + Math.min(5, r.cayo * 0.5), 11, x, y, z);
      else if (audio.rompe) audio.rompe('pieza', clamp(r.cayo / 7, 0.3, 1), x, y, z);
    }
    if (!fx) return;
    if (arbol) fx.hojas(x, y + 0.7, z, 0, 0, r.mata ? 6 : 18, r.mata ? 0.5 : 2, 0.6);
    else if (r.H > 3.1) fx.chispas(x, y + 0.1, z, 0, 0, 0, 0, 8, 1.5);
    if (!r.mata && r.H > 2) fx.polvo(x, y + 0.2, z, 0, 0, arbol ? 7 : 4, arbol ? 1.8 : 1);
  }

  // ---- cada fotograma
  frame(dt) {
    if (this.rep) return;
    this._pon(this.s.race.t, dt > 0);
    // Gavà abierta: lo roto vuelve a su sitio cuando el jugador se ha ido lejos
    if (this.s.mode === 'libre' && (this.regT += dt) > 2) {
      this.regT = 0;
      const p = this.s.veh.pos, t = this.s.race.t;
      for (let i = this.roturas.length - 1; i >= 0; i--) {
        const r = this.roturas[i];
        if (t - r.t > 60 && (r.x - p.x) ** 2 + (r.z - p.z) ** 2 > 420 * 420) { this._repone(r); this.roturas.splice(i, 1); for (const L of this.coches.values()) L.x = 1e9; }
      }
    }
  }
  resultados(r) { r.rotos = this.roturas.filter((x) => x.yo).length; }

  // ---- la repetición (game/repeticion.js)
  empiezaRepeticion() { this.rep = true; this.tRep = null; }
  repite(t, dt) {
    const seguido = this.tRep !== null && t >= this.tRep && t - this.tRep < 0.25;
    this._pon(t, dt > 0 && seguido);
    this.tRep = t;
  }
  acabaRepeticion() { this.rep = false; this.tRep = null; this._pon(this.s.race.t, false); }

  dispose() {
    for (const r of this.roturas) if (r.est) this._repone(r); else this._guarda(r);
    this.roturas.length = 0; this.coches.clear(); this.freno.clear();
    if (this.A.hay) this.A.restos(this.roturas);
    if (this.s.rompibles === this) this.s.rompibles = null;
  }
}

registrar((s) => (s.g.world.trees && s.g.world.props ? new Rompibles(s) : null));
