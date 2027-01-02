// Reflejos del entorno en los coches: una cámara cúbica en el coche del jugador capta la calle de verdad (fachadas,
// árboles, cielo, los otros coches) y de ahí sale el mapa de entorno filtrado (PMREM) que usan todos los materiales
// de los coches. Se dibuja UNA cara por fotograma, las seis desde el mismo punto (así no hay costuras entre caras),
// y al cerrar la vuelta se filtra: el reflejo va unos 100 ms por detrás, que no se nota. El mapa de entorno del
// cielo (world/sky.js) sigue siendo el de todo lo demás.
// En calidad media y baja no se capta nada (son doscientas llamadas de dibujo más por cara): los coches reflejan una
// calle pintada (CallePintada): el cielo del momento, un corro de fachadas y el suelo, una sola vez por hora y tiempo.
import * as THREE from 'three';
import { ssaoUniforms } from '../render/ssao.js';

// hacia dónde mira cada cara y su «arriba»: el mismo convenio que THREE.CubeCamera (WebGL)
const DIRS = [[1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, -1], [0, -1, 0, 0, 0, 1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]];

// El paso de la foto de la calle al mapa filtrado, con cada píxel revisado. En la foto salen los otros coches, que llevan
// este mismo reflejo: un solo píxel que no fuera un número (o infinito: media precisión acaba en 65504) lo repartía el
// filtrado por todo el mapa, los coches se dibujaban negros enteros (luces y cristales también), la foto siguiente los
// captaba negros y ya no se curaba en toda la carrera. Pasó en un OnePlus 12 (Adreno 750) el 26-12-2026; se provoca en
// tools/test/negros.mjs. Se mira por los bits y no con isnan() o comparando: esas pruebas el compilador de la gráfica
// las puede dar por falsas. El tope quita además los destellos del sol (llegan a 14000 en un píxel y se veían como
// chispazos en todos los coches); las luces de verdad se quedan muy por debajo.
const TOPE = 256;
// el blanco de la imagen en luz de la escena (1 / exposición): con él se pone el tope al destello del sol en la pintura
// (brilloSol, en carModel.js). Uno para todos los coches; se actualiza cada fotograma en CarEnv.update
export const topeSol = { value: 1 };
const CUBO_V = /* glsl */`
attribute vec3 outputDirection;
varying vec3 vOutputDirection;
void main() { vOutputDirection = outputDirection; gl_Position = vec4( position, 1.0 ); }`;
const CUBO_F = /* glsl */`
precision highp float; precision highp int;
uniform highp samplerCube envMap; uniform float flipEnvMap;
varying vec3 vOutputDirection;
void main() {
  highp vec3 c = textureCube( envMap, vec3( flipEnvMap * vOutputDirection.x, vOutputDirection.yz ) ).rgb;
  if ( any( greaterThan( floatBitsToUint( c ) & uvec3( 0x7fffffffu ), uvec3( 0x7f800000u ) ) ) ) c = vec3( 0.0 );
  gl_FragColor = vec4( clamp( c, 0.0, ${TOPE.toFixed(1)} ), 1.0 );
}`;
const materialCubo = () => new THREE.ShaderMaterial({ name: 'CuboRevisado', vertexShader: CUBO_V, fragmentShader: CUBO_F,
  uniforms: { envMap: { value: null }, flipEnvMap: { value: -1 } }, blending: THREE.NoBlending, depthTest: false, depthWrite: false });

// La calle que reflejan los coches cuando no se capta la de verdad. Con el mapa de entorno del cielo a secas, lo de abajo
// era un suelo claro hasta el horizonte: los costados de un coche negro salían grises, sin una línea, y como ese mapa
// lleva pintado el disco del sol, el techo devolvía el sol dos veces (la luz directa y el reflejo). Aquí va el mismo
// cielo sin el disco, y alrededor un corro de fachadas bajas, al sol o a la sombra según hacia dónde miran. Todo suave y
// de colores parecidos: no corre con el coche como la calle de verdad, y una fachada que se distinguiera se vería en el
// techo como una mancha.
class CallePintada {
  constructor() {
    this.scene = new THREE.Scene();
    this.cielo = null;
    const pos = [], idx = [], N = 28;
    this.casas = [];                     // por fachada: normal (hacia el coche) y color propio, para pintarla con la luz del momento
    const azar = (n) => { const x = Math.sin(n * 127.1 + 3.7) * 43758.5453; return x - Math.floor(x); };
    for (let k = 0; k < N; k++) {
      const a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, m = (a0 + a1) / 2, al = 2.2 + 3.4 * azar(k), b = pos.length / 3, t = azar(k + 60);
      for (const [a, y] of [[a0, -0.85], [a1, -0.85], [a1, al], [a0, al]]) pos.push(Math.cos(a) * 13, y, Math.sin(a) * 13);
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
      this.casas.push({ n: [-Math.cos(m), -Math.sin(m)], c: [0.62 + 0.14 * t, 0.56 + 0.12 * t, 0.48 + 0.14 * t] });
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); g.setIndex(idx);
    this.muros = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }));
    this.suelo = new THREE.Mesh(new THREE.CircleGeometry(60, 32), new THREE.MeshBasicMaterial({ fog: false }));
    this.suelo.rotation.x = -Math.PI / 2; this.suelo.position.y = -0.85;
    this.scene.add(this.muros, this.suelo);
  }
  // la luz del momento, la misma cuenta que el suelo del mapa de entorno del cielo (world/sky.js)
  ilumina(atmo) {
    if (!this.cielo) {
      this.cielo = new THREE.Mesh(atmo.sky.geometry, atmo.sky.material);
      this.cielo.scale.setScalar(50); this.cielo.renderOrder = -1000; this.cielo.frustumCulled = false; this.scene.add(this.cielo);
    }
    const wx = atmo.wx && atmo.wx.on ? atmo.wx : null, dia = atmo._day, directo = wx ? (1 - wx.night) * (1 - 0.9 * wx.overcast) : 1;
    const gc = atmo.bounceCol.clone().multiplyScalar(atmo.bounce * Math.max((dia ? dia.sunI : atmo.sun.intensity) / 3.4, 0.15));
    if (wx) atmo._wxBounce(gc);
    // (medio camino del gris: la luz que rebota de un suelo al sol es ocre, y un coche negro salía marrón por los lados)
    const gris = gc.r * 0.2126 + gc.g * 0.7152 + gc.b * 0.0722;
    gc.lerp(new THREE.Color(gris, gris, gris), 0.6);
    // de noche, la calle la alumbran las farolas: el mapa de entorno del cielo no las lleva, y con él la carrocería y los
    // cristales se quedaban en una silueta negra (es la luz del suelo de una calle alumbrada, medida en la imagen)
    if (wx && wx.night > 0) { gc.r += 0.085 * wx.night; gc.g += 0.05 * wx.night; gc.b += 0.021 * wx.night; }
    this.suelo.material.color.copy(gc).multiplyScalar(0.8);
    const s = (dia || atmo).sunDir, col = this.muros.geometry.attributes.color;
    this.casas.forEach((q, i) => {
      const l = 0.55 + 2.6 * Math.max(0, q.n[0] * s.x + q.n[1] * s.z) * directo;
      for (let v = 0; v < 4; v++) col.setXYZ(i * 4 + v, gc.r * q.c[0] * l * 1.4, gc.g * q.c[1] * l * 1.6, gc.b * q.c[2] * l * 2.1);
    });
    col.needsUpdate = true;
    return this.scene;
  }
  dispose() { for (const m of [this.muros, this.suelo]) { m.geometry.dispose(); m.material.dispose(); } }
}

export class CarEnv {
  constructor(renderer, scene, world, { size = 128, far = 380, perFrame = 1 } = {}) {
    this.renderer = renderer; this.scene = scene; this.world = world;
    this.size = size; this.perFrame = perFrame;
    this.cams = DIRS.map((d) => {
      const c = new THREE.PerspectiveCamera(-90, 1, 0.35, far);     // fov negativo: three guarda los cubos reflejados en x (como CubeCamera)
      c.up.set(d[3], d[4], d[5]); c.lookAt(d[0], d[1], d[2]);
      return c;
    });
    this.rig = new THREE.Group();
    for (const c of this.cams) this.rig.add(c);
    // lo que no hace falta en un reflejo (y cuesta dibujarlo): hierba, mobiliario y coches aparcados
    this.skip = [world.grass && world.grass.mesh, world.props && world.props.group, world.cars && world.cars.group].filter(Boolean);
    this.center = new THREE.Vector3();
    this.face = 0; this.ready = false; this.enabled = true;
    this.texture = null;                 // el PMREM listo para material.envMap (null hasta la primera vuelta completa)
    this.users = new Set();              // materiales que lo llevan
    // ganancia del reflejo captado y del cielo de reserva. El mapa del cielo da de 4 a 15 veces más luz que una calle
    // captada (medido con una esfera blanca: 0,34–1,5 frente a 0,07–0,10), así que va bajo para que en calidad media y
    // baja las carrocerías oscuras no salgan grises ni los espejos blancos
    this.intensity = 1; this.sky = 0.45; this.pintura = 0.7;      // (la calle pintada: sin sombras ni coches que la tapen, entera era demasiada luz)
    this.cube = null; this.pmrem = null; this.out = null;
    this.pintada = null; this.calle = null;      // la calle pintada y su mapa filtrado (solo si no se capta la de verdad)
    renderer.domElement.addEventListener('webglcontextlost', () => this._free());
  }

  _free() {
    if (this.cube) this.cube.dispose();
    if (this.out) this.out.dispose();
    if (this.calle) this.calle.dispose();
    if (this.pintada) this.pintada.dispose();
    if (this.pmrem) this.pmrem.dispose();
    this.calle = this.pintada = null;
    this.cube = this.out = this.pmrem = null; this.face = 0; this.ready = false;
    this._set(null);
  }
  // pinta la calle con el cielo de ahora (al empezar y cuando cambian la hora o el tiempo)
  _pinta() {
    const atmo = this.world.atmo;
    if (this.enabled || this.world.ctxLost || !atmo || !atmo.sky) return;
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(this.renderer);
    if (!this.pintada) this.pintada = new CallePintada();
    const disco = atmo.sky.material.uniforms.showSunDisc, d = disco ? disco.value : 0;
    if (disco) disco.value = 0;
    const antes = this.calle;
    try { this.calle = this.pmrem.fromScene(this.pintada.ilumina(atmo), 0.07, 0.1, 100, { size: this.size }); } finally { if (disco) disco.value = d; }
    if (antes) antes.dispose();
  }
  _alloc() {
    this.cube = new THREE.WebGLCubeRenderTarget(this.size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    if (!this.pmrem) this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem._cubemapMaterial = materialCubo();       // (el de three es el mismo, sin revisar los píxeles)
  }
  // lo que lleva cada material: el reflejo de la calle cuando lo hay (la captada o la pintada); si no, el cielo del mapa
  // (más fuerte que en el resto del mundo, que lo usa a 0,35: una carrocería es un espejo). La cabina (userData.cielo)
  // lleva su propia luz, medida con el cielo del mapa: con la calle pintada no cambia
  _apply(m) {
    const calle = this.texture || (this.calle && !m.userData.cielo ? this.calle.texture : null), t = calle || this.scene.environment || null;
    if (m.envMap !== t) { const had = !!m.envMap; m.envMap = t; if (had !== !!t) m.needsUpdate = true; }
    m.envMapIntensity = (this.texture ? this.intensity : calle ? this.pintura : this.sky) * (m.userData.envGain || 1);
  }
  _set(tex) { this.texture = tex; this._sky = this.scene.environment; for (const m of this.users) this._apply(m); }
  // un material de coche pasa a usar estos reflejos (userData.envGain lo sube o baja para ese material)
  // (al pintar la calle, para todos: recién recuperada la gráfica, los que ya estaban se quedaban con un mapa vacío)
  use(m) { if (!this.enabled && !this.calle) { this._pinta(); this._set(null); } this.users.add(m); this._apply(m); return m; }
  drop(m) { this.users.delete(m); }
  repasa(m) { if (this.users.has(m)) this._apply(m); }         // (ha cambiado su envGain)

  // cada fotograma, antes de dibujar la escena: center = el coche; hide = objetos que no deben salir (el propio coche)
  update(center, hide = []) {
    if (this.world.ctxLost) return;
    if (!this.texture && (this._sky !== this.scene.environment || (!this.enabled && !this.calle))) { this._pinta(); this._set(null); }      // cambió el cielo (hora del día)
    if (!this.enabled) return;
    if (!this.cube) this._alloc();
    const r = this.renderer, atmo = this.world.atmo;
    // perFrame: caras por fotograma (0,5 = una cara cada dos fotogramas)
    this._acc = (this._acc || 0) + this.perFrame;
    const n = Math.floor(this._acc); this._acc -= n;
    if (!n) return;
    hide = hide.concat(this.skip);
    const vis = hide.map((o) => o.visible);
    hide.forEach((o) => { o.visible = false; });
    const sh = r.shadowMap.autoUpdate, ao = ssaoUniforms.uSSAOStr.value;
    const disc = atmo && atmo.sky.material.uniforms.showSunDisc;
    const discV = disc ? disc.value : 0;
    r.shadowMap.autoUpdate = false; ssaoUniforms.uSSAOStr.value = 0;
    if (disc) disc.value = 0;                                        // el sol ya lo pone la luz directa: su disco haría chispas en el filtrado
    const prev = r.getRenderTarget();
    try {
      for (let k = 0; k < n; k++) {
        if (this.face === 0) { this.center.copy(center); this.rig.position.copy(center); this.rig.updateMatrixWorld(true); }
        r.setRenderTarget(this.cube, this.face);
        r.render(this.scene, this.cams[this.face]);
        if (++this.face === 6) {
          this.face = 0;
          this.out = this.pmrem.fromCubemap(this.cube.texture, this.out);
          this.ready = true;
          if (this.texture !== this.out.texture) this._set(this.out.texture);
        }
      }
    } finally {
      // (pase lo que pase al dibujar: si no, el coche propio, la hierba y el mobiliario se quedaban escondidos)
      r.setRenderTarget(prev);
      r.shadowMap.autoUpdate = sh; ssaoUniforms.uSSAOStr.value = ao;
      if (disc) disc.value = discV;
      hide.forEach((o, i) => { o.visible = vis[i]; });
    }
  }

  dispose() { this._free(); this.users.clear(); }
}
