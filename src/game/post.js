// Posproceso del juego: la imagen se dibuja en un búfer HDR (media precisión, con MSAA) en lugar de directamente en
// pantalla, y sobre él van
//   - el resplandor (bloom) de lo que supera el blanco: faros, pilotos, el sol y sus destellos en la pintura;
//   - el desenfoque radial de velocidad, que deja nítido el coche y estira lo que pasa por los lados;
//   - la aberración cromática y el tinte del nitro, la viñeta y un tramado que quita las bandas del cielo.
// La curva de cámara del mapa (render/grade.js, el «tone mapping» a medida) se aplica aquí, una sola vez, en el paso
// final: mismo aspecto que dibujando directo. En calidad baja no se monta (world.render dibuja directo).
import * as THREE from 'three';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

// primer paso del resplandor: a media resolución, solo lo que pasa del umbral (ya con la exposición puesta), y con la
// media ponderada de Karis para que un píxel muy brillante no parpadee
const PREFILTER = /* glsl */`
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uExposure, uThreshold, uKnee;
varying vec2 vUv;
vec3 pick( vec2 uv, out float w ) {
  vec3 c = texture2D( tMap, uv ).rgb;
  if ( ! ( c.r + c.g + c.b < 1e7 ) ) c = vec3( 0.0 );                 // NaN o infinito
  float br = max( c.r, max( c.g, c.b ) ) * uExposure;
  float soft = clamp( br - uThreshold + uKnee, 0.0, 2.0 * uKnee );
  soft = soft * soft / ( 4.0 * uKnee + 1e-4 );
  c *= max( soft, br - uThreshold ) / max( br, 1e-4 );
  c = min( c, vec3( 48.0 / uExposure ) );
  w = 1.0 / ( 1.0 + max( c.r, max( c.g, c.b ) ) * uExposure );
  return c * w;
}
void main() {
  float w0, w1, w2, w3;
  vec3 a = pick( vUv + uTexel * vec2( -1.0, -1.0 ), w0 ), b = pick( vUv + uTexel * vec2( 1.0, -1.0 ), w1 );
  vec3 c = pick( vUv + uTexel * vec2( -1.0, 1.0 ), w2 ), d = pick( vUv + uTexel * vec2( 1.0, 1.0 ), w3 );
  gl_FragColor = vec4( ( a + b + c + d ) / ( w0 + w1 + w2 + w3 ), 1.0 );
}`;
// bajar: 13 muestras (la de Jimenez, sin parpadeo)
const DOWN = /* glsl */`
uniform sampler2D tMap; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 A = texture2D( tMap, vUv + t * vec2( -2.0, -2.0 ) ).rgb, B = texture2D( tMap, vUv + t * vec2( 0.0, -2.0 ) ).rgb, C = texture2D( tMap, vUv + t * vec2( 2.0, -2.0 ) ).rgb;
  vec3 D = texture2D( tMap, vUv + t * vec2( -2.0, 0.0 ) ).rgb, E = texture2D( tMap, vUv ).rgb, F = texture2D( tMap, vUv + t * vec2( 2.0, 0.0 ) ).rgb;
  vec3 G = texture2D( tMap, vUv + t * vec2( -2.0, 2.0 ) ).rgb, H = texture2D( tMap, vUv + t * vec2( 0.0, 2.0 ) ).rgb, I = texture2D( tMap, vUv + t * vec2( 2.0, 2.0 ) ).rgb;
  vec3 J = texture2D( tMap, vUv + t * vec2( -1.0, -1.0 ) ).rgb, K = texture2D( tMap, vUv + t * vec2( 1.0, -1.0 ) ).rgb;
  vec3 L = texture2D( tMap, vUv + t * vec2( -1.0, 1.0 ) ).rgb, M = texture2D( tMap, vUv + t * vec2( 1.0, 1.0 ) ).rgb;
  vec3 c = E * 0.125 + ( A + C + G + I ) * 0.03125 + ( B + D + F + H ) * 0.0625 + ( J + K + L + M ) * 0.125;
  gl_FragColor = vec4( c, 1.0 );
}`;
// subir: tienda de 9 muestras, sumada sobre el nivel de encima
const UP = /* glsl */`
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uGain;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 c = texture2D( tMap, vUv ).rgb * 4.0;
  c += ( texture2D( tMap, vUv + t * vec2( -1.0, 0.0 ) ).rgb + texture2D( tMap, vUv + t * vec2( 1.0, 0.0 ) ).rgb + texture2D( tMap, vUv + t * vec2( 0.0, -1.0 ) ).rgb + texture2D( tMap, vUv + t * vec2( 0.0, 1.0 ) ).rgb ) * 2.0;
  c += texture2D( tMap, vUv + t * vec2( -1.0, -1.0 ) ).rgb + texture2D( tMap, vUv + t * vec2( 1.0, -1.0 ) ).rgb + texture2D( tMap, vUv + t * vec2( -1.0, 1.0 ) ).rgb + texture2D( tMap, vUv + t * vec2( 1.0, 1.0 ) ).rgb;
  gl_FragColor = vec4( c * ( uGain / 16.0 ), 1.0 );
}`;
// el paso final mide en sus tres vértices cuánto disco solar se ve (el sol es lo único que brilla tanto): si un
// edificio o un árbol lo tapan, no hay destello
const FINAL_VERT = /* glsl */`
uniform sampler2D tScene; uniform vec2 uSun, uTexel; uniform float uFlare, uExposure;
varying vec2 vUv; varying float vSun;
void main() {
  vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 );
  float vis = 0.0;
  if ( uFlare > 0.0 ) {
    for ( int i = 0; i < 9; i ++ ) {
      vec2 o = vec2( float( i - ( i / 3 ) * 3 ) - 1.0, float( i / 3 ) - 1.0 ) * 1.5 * uTexel;
      vec3 c = texture2D( tScene, uSun + o ).rgb * uExposure;
      vis += smoothstep( 6.0, 20.0, max( c.r, max( c.g, c.b ) ) );
    }
    vis /= 9.0;
  }
  vSun = vis * uFlare;
}`;
const FINAL = /* glsl */`
uniform sampler2D tScene, tBloom;
uniform vec2 uCenter; uniform float uAspect, uBlur, uBloom, uCA, uVignette, uFlash, uSat, uContrast;
uniform vec3 uTint; uniform vec2 uSun; uniform float uExposure;
varying vec2 vUv; varying float vSun;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
void main() {
  vec2 d = vUv - uCenter;
  vec2 da = d * vec2( uAspect, 1.0 );
  float r2 = dot( da, da );
  float n = hash( gl_FragCoord.xy );
  vec3 col;
  vec4 c0 = texture2D( tScene, vUv );
  #if TAPS > 0
  // el alfa de la escena dice qué se puede estirar: 1 en el mundo, 0 en la cabina y la carrocería propia cuando se
  // conduce desde dentro (game/cabina.js). Ni se desenfocan esos píxeles ni entran en la mezcla de los de la calle
  float k = uBlur * smoothstep( 0.012, 0.42, r2 ) * clamp( c0.a, 0.0, 1.0 );
  if ( k > 0.0004 ) {
    vec4 acc = vec4( 0.0 );
    for ( int i = 0; i < TAPS; i ++ ) {
      vec4 s = texture2D( tScene, vUv - d * k * ( ( float( i ) + n ) / float( TAPS ) ) );
      float w = clamp( s.a, 0.0, 1.0 );
      acc += vec4( s.rgb * w, w );
    }
    col = acc.a > 0.01 ? acc.rgb / acc.a : c0.rgb;
  } else col = c0.rgb;
  #else
  col = c0.rgb;
  #endif
  // aberración cromática hacia los bordes (nitro, golpes)
  if ( uCA > 0.0002 ) {
    vec2 o = d * uCA * smoothstep( 0.02, 0.6, r2 );
    col.r = mix( col.r, texture2D( tScene, vUv - o ).r, 0.85 );
    col.b = mix( col.b, texture2D( tScene, vUv + o ).b, 0.85 );
  }
  vec3 bloom = texture2D( tBloom, vUv ).rgb;
  col += bloom * uBloom;
  // destello del sol en el objetivo: halo, raya anamórfica y un par de reflejos hacia el centro de la imagen
  if ( vSun > 0.002 ) {
    vec2 s = ( vUv - uSun ) * vec2( uAspect, 1.0 );
    float d2 = dot( s, s );
    vec3 f = vec3( 1.0, 0.86, 0.66 ) * ( 0.05 / ( 1.0 + 55.0 * d2 ) + 0.5 / ( 1.0 + 2600.0 * d2 ) );
    f += vec3( 0.55, 0.72, 1.0 ) * 0.11 * exp( -abs( s.y ) * 85.0 ) / ( 1.0 + 9.0 * s.x * s.x );
    vec2 ax = ( vec2( 0.5 ) - uSun ) * vec2( uAspect, 1.0 );
    vec2 g1 = s - ax * 1.35, g2 = s - ax * 1.9, g3 = s - ax * 0.55;
    f += vec3( 0.35, 0.8, 0.5 ) * 0.035 * smoothstep( 0.0030, 0.0018, dot( g1, g1 ) );
    f += vec3( 0.9, 0.5, 0.25 ) * 0.03 * smoothstep( 0.0100, 0.0070, dot( g2, g2 ) );
    f += vec3( 0.4, 0.5, 0.9 ) * 0.04 * smoothstep( 0.0009, 0.0004, dot( g3, g3 ) );
    col += f * vSun / max( uExposure, 1e-3 );
  }
  // el nitro tiñe y aclara los bordes
  float edge = smoothstep( 0.1, 0.75, r2 );
  col = mix( col, col * uTint + uTint * dot( col, vec3( 0.3333 ) ) * 0.35, uFlash * edge );
  gl_FragColor = vec4( col, 1.0 );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // el punto de garra del juego: algo más de color y de contraste que la curva de cámara del mapa
  float lum = dot( gl_FragColor.rgb, vec3( 0.2126, 0.7152, 0.0722 ) );
  gl_FragColor.rgb = mix( vec3( lum ), gl_FragColor.rgb, uSat );
  gl_FragColor.rgb = clamp( ( gl_FragColor.rgb - 0.5 ) * uContrast + 0.5, 0.0, 1.0 );
  vec2 v = ( vUv - 0.5 ) * vec2( uAspect, 1.0 );
  gl_FragColor.rgb *= 1.0 - uVignette * smoothstep( 0.18, 1.25, dot( v, v ) );
  gl_FragColor.rgb += ( n - 0.5 ) / 255.0;
}`;

export class Post {
  // opts: { samples (MSAA del búfer), levels (niveles del resplandor), taps (muestras del desenfoque; 0 = sin él) }
  constructor(renderer, opts = {}) {
    this.renderer = renderer;
    this.samples = opts.samples ?? 4;
    this.levels = opts.levels ?? 6;
    this.taps = opts.taps ?? 8;
    this.enabled = true;
    // lo que el juego mueve cada fotograma
    this.center = new THREE.Vector2(0.5, 0.42);
    this.blur = 0; this.ca = 0; this.flash = 0;
    this.bloom = opts.bloom ?? 0.9; this.threshold = opts.threshold ?? 2.1; this.knee = 0.8;
    this.vignette = opts.vignette ?? 0.22; this.sat = opts.sat ?? 1.12; this.contrast = opts.contrast ?? 1.06;
    this.tint = new THREE.Color(0x66b8ff);
    this.sun = new THREE.Vector2(-1, -1); this.flare = 0;      // dónde cae el sol en pantalla (uv) y cuánto destella (0 = fuera de plano)
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
    this.quad = new THREE.Mesh(geo, null);
    this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad);
    const mat = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    const T = () => ({ value: null }), V2 = () => ({ value: new THREE.Vector2() });
    this.mPre = mat(PREFILTER, { tMap: T(), uTexel: V2(), uExposure: { value: 1 }, uThreshold: { value: 1 }, uKnee: { value: 0.5 } });
    this.mDown = mat(DOWN, { tMap: T(), uTexel: V2() });
    this.mUp = mat(UP, { tMap: T(), uTexel: V2(), uGain: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.mFinal = mat(FINAL, {
      tScene: T(), tBloom: T(), uCenter: { value: this.center }, uAspect: { value: 1 }, uBlur: { value: 0 }, uBloom: { value: 1 }, uCA: { value: 0 },
      uVignette: { value: 0 }, uFlash: { value: 0 }, uSat: { value: 1 }, uContrast: { value: 1 }, uTint: { value: this.tint },
      uSun: { value: this.sun }, uFlare: { value: 0 }, uExposure: { value: 1 }, uTexel: V2(),
    }, { toneMapped: true, defines: { TAPS: this.taps }, vertexShader: FINAL_VERT });
    this.w = 0; this.h = 0; this.rt = null; this.mips = [];
    this._size = new THREE.Vector2();
    // contexto perdido: se sueltan los búferes mientras WebGL ignora los borrados (render/contextLoss.js) y se
    // vuelven a crear en el siguiente fotograma
    renderer.domElement.addEventListener('webglcontextlost', () => this._free());
  }

  static supported(renderer) {
    const gl = renderer.getContext();
    return !!(renderer.capabilities.isWebGL2 !== false && (gl.getExtension('EXT_color_buffer_half_float') || gl.getExtension('EXT_color_buffer_float')));
  }

  _free() {
    if (this.rt) { this.rt.dispose(); if (this.rt.depthTexture) this.rt.depthTexture.dispose(); }
    for (const m of this.mips) m.dispose();
    this.rt = null; this.mips = []; this.w = this.h = 0;
  }

  _alloc(w, h) {
    this._free();
    this.w = w; this.h = h;
    const depth = new THREE.DepthTexture(w, h, THREE.FloatType);       // 32 bits en coma flotante: la profundidad invertida conserva su precisión
    this.rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, samples: this.samples, depthBuffer: true, depthTexture: depth, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.rt.resolveDepthBuffer = false;
    let mw = w, mh = h;
    for (let i = 0; i < this.levels; i++) {
      mw = Math.max(2, mw >> 1); mh = Math.max(2, mh >> 1);
      this.mips.push(new THREE.WebGLRenderTarget(mw, mh, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter }));
    }
  }

  // el búfer donde hay que dibujar la escena este fotograma (se ajusta al tamaño de pantalla actual)
  target() {
    this.renderer.getDrawingBufferSize(this._size);
    const w = Math.max(2, this._size.x | 0), h = Math.max(2, this._size.y | 0);
    if (w !== this.w || h !== this.h || !this.rt) this._alloc(w, h);
    return this.rt;
  }

  _pass(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.cam);
  }

  // resplandor + desenfoque + curva de cámara, a la pantalla
  finish() {
    const r = this.renderer, auto = r.autoClear, sh = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const mips = this.mips;
    if (this.bloom > 0) {
      let src = this.rt.texture, sw = this.w, sh2 = this.h;
      this.mPre.uniforms.tMap.value = src; this.mPre.uniforms.uTexel.value.set(1 / sw, 1 / sh2);
      this.mPre.uniforms.uExposure.value = r.toneMappingExposure; this.mPre.uniforms.uThreshold.value = this.threshold; this.mPre.uniforms.uKnee.value = this.knee;
      r.autoClear = true;
      this._pass(this.mPre, mips[0]);
      for (let i = 1; i < mips.length; i++) {
        this.mDown.uniforms.tMap.value = mips[i - 1].texture; this.mDown.uniforms.uTexel.value.set(1 / mips[i - 1].width, 1 / mips[i - 1].height);
        this._pass(this.mDown, mips[i]);
      }
      r.autoClear = false;
      for (let i = mips.length - 2; i >= 0; i--) {
        this.mUp.uniforms.tMap.value = mips[i + 1].texture; this.mUp.uniforms.uTexel.value.set(1 / mips[i + 1].width, 1 / mips[i + 1].height);
        this.mUp.uniforms.uGain.value = 1;
        this._pass(this.mUp, mips[i]);
      }
    }
    const u = this.mFinal.uniforms;
    u.tScene.value = this.rt.texture; u.tBloom.value = mips[0].texture;
    u.uAspect.value = this.w / this.h; u.uBlur.value = this.blur; u.uCA.value = this.ca; u.uFlash.value = this.flash;
    u.uBloom.value = this.bloom > 0 ? this.bloom / mips.length : 0; u.uVignette.value = this.vignette; u.uSat.value = this.sat; u.uContrast.value = this.contrast;
    u.uFlare.value = this.flare; u.uExposure.value = r.toneMappingExposure; u.uTexel.value.set(1 / this.w, 1 / this.h);
    r.autoClear = true;
    this._pass(this.mFinal, null);
    r.autoClear = auto; r.shadowMap.autoUpdate = sh;
  }

  dispose() { this._free(); for (const m of [this.mPre, this.mDown, this.mUp, this.mFinal]) m.dispose(); this.quad.geometry.dispose(); }
}
