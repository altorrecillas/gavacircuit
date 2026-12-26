// Reflejos del entorno en los coches: una cámara cúbica en el coche del jugador capta la calle de verdad (fachadas,
// árboles, cielo, los otros coches) y de ahí sale el mapa de entorno filtrado (PMREM) que usan todos los materiales
// de los coches. Se dibuja UNA cara por fotograma, las seis desde el mismo punto (así no hay costuras entre caras),
// y al cerrar la vuelta se filtra: el reflejo va unos 100 ms por detrás, que no se nota. El mapa de entorno del
// cielo (world/sky.js) sigue siendo el de todo lo demás.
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
    this.intensity = 1; this.sky = 0.45;
    this.cube = null; this.pmrem = null; this.out = null;
    renderer.domElement.addEventListener('webglcontextlost', () => this._free());
  }

  _free() {
    if (this.cube) this.cube.dispose();
    if (this.out) this.out.dispose();
    if (this.pmrem) this.pmrem.dispose();
    this.cube = this.out = this.pmrem = null; this.face = 0; this.ready = false;
    this._set(null);
  }
  _alloc() {
    this.cube = new THREE.WebGLCubeRenderTarget(this.size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    this.pmrem = new THREE.PMREMGenerator(this.renderer);
    this.pmrem._cubemapMaterial = materialCubo();       // (el de three es el mismo, sin revisar los píxeles)
  }
  // lo que lleva cada material: el reflejo de la calle cuando lo hay; si no, el cielo del mapa (más fuerte que en el
  // resto del mundo, que lo usa a 0,35: una carrocería es un espejo)
  _apply(m) {
    const t = this.texture || this.scene.environment || null;
    if (m.envMap !== t) { const had = !!m.envMap; m.envMap = t; if (had !== !!t) m.needsUpdate = true; }
    m.envMapIntensity = (this.texture ? this.intensity : this.sky) * (m.userData.envGain || 1);
  }
  _set(tex) { this.texture = tex; this._sky = this.scene.environment; for (const m of this.users) this._apply(m); }
  // un material de coche pasa a usar estos reflejos (userData.envGain lo sube o baja para ese material)
  use(m) { this.users.add(m); this._apply(m); return m; }
  drop(m) { this.users.delete(m); }

  // cada fotograma, antes de dibujar la escena: center = el coche; hide = objetos que no deben salir (el propio coche)
  update(center, hide = []) {
    if (this.world.ctxLost) return;
    if (!this.texture && this._sky !== this.scene.environment) this._set(null);      // cambió el cielo (hora del día)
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
