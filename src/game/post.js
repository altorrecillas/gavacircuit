// Posproceso del juego: la imagen se dibuja en un búfer HDR (media precisión, con MSAA) en lugar de directamente en
// pantalla, y sobre él van
//   - el resplandor (bloom) de lo que supera el blanco: faros, pilotos, el sol y sus destellos en la pintura;
//   - el desenfoque radial de velocidad, que deja nítido el coche y estira lo que pasa por los lados;
//   - la aberración cromática y el tinte del nitro, la viñeta y un tramado que quita las bandas del cielo.
//   - con lluvia (game/clima.js), las gotas en el objetivo de la cámara o, desde dentro, en el parabrisas y su limpia.
// La curva de cámara del mapa (render/grade.js, el «tone mapping» a medida) se aplica aquí, una sola vez, en el paso
// final: mismo aspecto que dibujando directo. En calidad baja no se monta (world.render dibuja directo).
import * as THREE from 'three';

const VERT = /* glsl */`varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 ); }`;

// Ningún píxel que no sea un número (o infinito) pasa de aquí: el resplandor lo repartía por media pantalla y el desenfoque
// de velocidad lo estiraba en una raya negra. Los materiales de three ya salen limpios (render/pixelSano.js, del mapa);
// esto recoge lo que dibujan los sombreadores propios. Por los bits: el compilador puede dar por falsa una comparación
const SANO = /* glsl */`
bool malo( vec3 c ) { return any( greaterThan( floatBitsToUint( c ) & uvec3( 0x7fffffffu ), uvec3( 0x7f800000u ) ) ); }
vec3 sano( vec3 c ) { return malo( c ) ? vec3( 0.0 ) : min( c, vec3( 65504.0 ) ); }
`;

// primer paso del resplandor: a media resolución, solo lo que pasa del umbral (ya con la exposición puesta), y con la
// media ponderada de Karis para que un píxel muy brillante no parpadee
const PREFILTER = SANO + /* glsl */`
uniform sampler2D tMap; uniform vec2 uTexel; uniform float uExposure, uThreshold, uKnee;
varying vec2 vUv;
vec3 pick( vec2 uv, out float w ) {
  vec3 c = sano( texture2D( tMap, uv ).rgb );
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
const FINAL_VERT = SANO + /* glsl */`
uniform sampler2D tScene; uniform vec2 uSun, uTexel; uniform float uFlare, uExposure;
varying vec2 vUv; varying float vSun;
void main() {
  vUv = uv; gl_Position = vec4( position.xy, 0.0, 1.0 );
  float vis = 0.0;
  if ( uFlare > 0.0 ) {
    for ( int i = 0; i < 9; i ++ ) {
      vec2 o = vec2( float( i - ( i / 3 ) * 3 ) - 1.0, float( i / 3 ) - 1.0 ) * 1.5 * uTexel;
      vec3 c = sano( texture2D( tScene, uSun + o ).rgb ) * uExposure;
      vis += smoothstep( 6.0, 20.0, max( c.r, max( c.g, c.b ) ) );
    }
    vis /= 9.0;
  }
  vSun = vis * uFlare;
}`;
const FINAL = SANO + /* glsl */`
uniform sampler2D tScene, tBloom;
// la escena en un punto; si no es un número, alfa -1 (en el desenfoque no pesa nada)
vec4 lee( vec2 uv ) { vec4 s = texture2D( tScene, uv ); return malo( s.rgb ) ? vec4( 0.0, 0.0, 0.0, -1.0 ) : vec4( min( s.rgb, vec3( 65504.0 ) ), s.a ); }
uniform vec2 uCenter; uniform float uAspect, uBlur, uBloom, uCA, uVignette, uFlash, uSat, uContrast;
uniform vec3 uTint; uniform vec2 uSun; uniform float uExposure; uniform vec2 uTexel;
varying vec2 vUv; varying float vSun;
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ); }
// gotas de lluvia (game/clima.js): en el objetivo, desde fuera, unas pocas gotas grandes y desenfocadas que llegan y se
// secan; en el parabrisas, desde dentro, muchas pequeñas que el limpiaparabrisas barre (y su escobilla, que pasa)
uniform vec4 uGotas;         // x: en el objetivo (0..1), y: en el parabrisas (0..1), z: tiempo (s), w: fase del limpia (0..1)
uniform vec4 uVidrio;        // el parabrisas en pantalla (uv: x0, y0, x1, y1)
uniform vec4 uLimpia;        // los pivotes de los dos brazos (x izquierdo, x derecho, y común) y su largo (en alto de imagen)
uniform float uCorre;        // lo que corren las gotas del cristal con la marcha (0..1)
// los reflejos de las luces en el suelo mojado: x = fuerza (0 = nada), y = largo (en alto de imagen)
uniform vec4 uReflejo;
float gH( vec2 p ) { vec3 p3 = fract( vec3( p.xyx ) * 0.1031 ); p3 += dot( p3, p3.yzx + 33.33 ); return fract( ( p3.x + p3.y ) * p3.z ); }
// una capa de gotas en rejilla (una por celda, en un sitio al azar): xy = cuánto desvía la imagen, z = gota, w = borde
// ts = cuánto hace que se limpió ese punto (s), llena = lo que tarda en llenarse de gotas, vida = cada cuánto se renueva,
// corre = 0..1: con la marcha cada columna de la rejilla se desliza hacia +y a su ritmo (quien llama pone las
// coordenadas: en el cristal, +y es hacia donde las empuja el aire) y cada gota deja detrás un reguero fino
vec4 gCapa( vec2 p, float esc, float ts, float llena, float vida, float t, float rMin, float rMax, float k, float corre, inout float brillo ) {
  vec2 g = p * esc;
  float vc = corre * ( 0.5 + gH( vec2( floor( g.x ), 3.7 ) ) );
  g.y -= t * vc * 2.2;
  vec2 id = floor( g ), f = fract( g ) - 0.5;
  float h = gH( id ), h2 = gH( id + 17.3 ), h3 = gH( id + 5.1 );
  vec2 c = ( vec2( h, h2 ) - 0.5 ) * 0.5;
  float r = mix( rMin, rMax, h3 * h3 );       // (muchas pequeñas, alguna grande)
  float a;
  if ( vida > 0.0 ) {
    // en el objetivo: cada gota llega, se queda y se seca
    float ph = fract( t / vida + h * 7.31 );
    a = step( h2, k ) * smoothstep( 0.0, 0.04, ph ) * ( 1.0 - smoothstep( 0.55, 1.0, ph ) );
    r *= 1.0 - 0.3 * ph;
  } else a = step( h2, k ) * smoothstep( h * llena, h * llena + 0.12, ts );
  if ( a <= 0.0 ) return vec4( 0.0 );
  vec2 q = ( f - c ) / r;
  q.y *= ( 1.0 + 0.25 * h ) / ( 1.0 + 0.7 * min( vc, 1.0 ) );     // más altas que anchas; estiradas al correr
  float d = dot( q, q );
  // el reguero: detrás de la gota que corre, un hilo de agua hasta el borde de la celda
  float rg = 0.0;
  if ( vc > 0.04 ) rg = smoothstep( 0.32, 0.08, abs( q.x ) ) * step( f.y, c.y ) * smoothstep( -0.5, c.y - r, f.y ) * min( vc * 1.5, 1.0 ) * 0.55;
  if ( d >= 1.0 && rg <= 0.0 ) return vec4( 0.0 );
  float m = d < 1.0 ? a * smoothstep( 1.0, 0.8, d ) : 0.0;
  // como una lente pequeña: la imagen, del revés y encogida (sin aro oscuro: el borde solo tuerce más)
  vec2 off = d < 1.0 ? -q * sqrt( 1.0 - d ) * r / esc * 1.6 : vec2( 0.0 );
  off.x -= sign( q.x ) * rg * r / esc * 0.25;
  // un brillo pequeño en lo alto de la gota
  vec2 hb = q - vec2( -0.25, 0.42 );
  brillo += m * smoothstep( 0.05, 0.0, dot( hb, hb ) );
  brillo += a * rg * 0.3;                // (el reguero: un hilo de agua que brilla un poco)
  float mm = max( m, a * rg );
  return vec4( off * mm, mm, m * smoothstep( 0.7, 0.98, d ) * 0.35 );
}
// cuánto hace que la escobilla de un brazo (pivote o) pasó por el punto p (s, en imagen corregida de proporción); y la
// escobilla misma, en negro
float gTiempo( vec2 p, vec2 o, float R, float fase, out float hoja ) {
  vec2 d = p - o;
  float l = length( d ), th = atan( d.x, d.y );          // 0 hacia arriba, + hacia la derecha
  // barrido: de tumbado a la derecha, a lo largo del borde de abajo (parado), hasta algo pasada la vertical hacia la
  // izquierda; los dos brazos a la vez, como en un coche de verdad (y nunca por las ventanillas)
  const float C = 0.55, A = 0.9, P = 1.5;                 // centro y medio barrido (rad), periodo (s)
  float al = C + A * cos( fase * 6.2831853 );
  hoja = ( l < R && l > 0.04 ) ? smoothstep( 0.006, 0.002, abs( th - al ) * l ) : 0.0;
  if ( l > R || abs( th - C ) > A ) return 1e3;
  float f1 = acos( clamp( ( th - C ) / A, -1.0, 1.0 ) ) / 6.2831853, f2 = 1.0 - f1;
  return P * min( fract( fase - f1 ), fract( fase - f2 ) );
}
vec4 gotas( vec2 uv, float alfa, out float oscuro, out float brillo ) {
  vec4 o = vec4( 0.0 ); oscuro = 0.0; brillo = 0.0;
  vec2 p = uv * vec2( uAspect, 1.0 );
  if ( uGotas.y > 0.001 && alfa > 0.5 && uv.x > uVidrio.x && uv.x < uVidrio.z && uv.y > uVidrio.y && uv.y < uVidrio.w ) {
    float h1, h2;
    float ts = min( gTiempo( p, vec2( uLimpia.x * uAspect, uLimpia.z ), uLimpia.w, uGotas.w, h1 ), gTiempo( p, vec2( uLimpia.y * uAspect, uLimpia.z ), uLimpia.w * 1.05, uGotas.w, h2 ) );
    float k = uGotas.y;
    // en el cristal el aire empuja las gotas hacia arriba y hacia fuera (hacia atrás en las ventanillas): rejilla en
    // coordenadas polares alrededor de un punto bajo el centro de la imagen, +y hacia fuera
    vec2 dd = p - vec2( 0.5 * uAspect, -0.15 );
    vec2 pf = vec2( atan( dd.x, dd.y ) * 0.85, length( dd ) );
    o += gCapa( pf, 26.0, ts, 1.5, 0.0, uGotas.z, 0.1, 0.34, k * 0.8, uCorre, brillo );
    #if TAPS > 6
    o += gCapa( pf + 0.37, 12.0, ts, 2.2, 0.0, uGotas.z, 0.06, 0.24, k * 0.45, uCorre, brillo );
    #endif
    oscuro = max( h1, h2 ) * 0.92 * min( 1.0, uGotas.y * 4.0 );
  } else if ( uGotas.x > 0.001 && alfa > 0.5 ) {
    // en el objetivo, fuera de foco: manchas blandas que apenas tuercen la imagen, sin borde oscuro
    o += gCapa( p, 5.0, 0.0, 0.0, 3.2, uGotas.z, 0.12, 0.3, uGotas.x * 0.3, 0.0, brillo );
    brillo *= 0.15;
    o.xy *= 0.15; o.z *= 0.8; o.w *= 0.3;
  }
  return o;
}
void main() {
  vec2 d = vUv - uCenter;
  vec2 da = d * vec2( uAspect, 1.0 );
  float r2 = dot( da, da );
  float n = hash( gl_FragCoord.xy );
  vec3 col;
  vec4 c0 = lee( vUv );
  if ( c0.a < 0.0 ) c0 = lee( vUv + uTexel * 1.5 );                  // (un punto suelto: el color de al lado)
  // la lluvia en el cristal: la imagen se ve a través de cada gota, desenfocada
  // (lo que se ve por la gota se mezcla después del desenfoque de la velocidad: la gota va con el coche, nítida)
  vec4 gt = vec4( 0.0 ); float gOsc = 0.0, gBri = 0.0; vec3 gRef = vec3( 0.0 );
  if ( uGotas.x + uGotas.y > 0.001 ) {
    gt = gotas( vUv, c0.a, gOsc, gBri );
    if ( gt.z > 0.001 ) {
      vec2 u = vUv + gt.xy, e = uTexel * ( uGotas.y > 0.001 ? 2.5 : 12.0 );
      gRef = ( ( lee( u + vec2( e.x, e.y ) ) + lee( u - vec2( e.x, e.y ) ) + lee( u + vec2( -e.x, e.y ) ) + lee( u + vec2( e.x, -e.y ) ) ) * 0.25 ).rgb;
    }
  }
  #if TAPS > 0
  // el alfa de la escena dice qué se puede estirar: 1 en el mundo, 0 en la cabina y la carrocería propia cuando se
  // conduce desde dentro (game/cabina.js). Ni se desenfocan esos píxeles ni entran en la mezcla de los de la calle
  float k = uBlur * smoothstep( 0.012, 0.42, r2 ) * clamp( c0.a, 0.0, 1.0 );
  if ( k > 0.0004 ) {
    vec4 acc = vec4( 0.0 );
    for ( int i = 0; i < TAPS; i ++ ) {
      vec4 s = lee( vUv - d * k * ( ( float( i ) + n ) / float( TAPS ) ) );
      float w = clamp( s.a, 0.0, 1.0 );
      acc += vec4( s.rgb * w, w );
    }
    col = acc.a > 0.01 ? acc.rgb / acc.a : c0.rgb;
  } else col = c0.rgb;
  #else
  col = c0.rgb;
  #endif
  if ( gt.z > 0.001 ) col = mix( col, gRef, min( 1.0, gt.z ) );
  // aberración cromática hacia los bordes (nitro, golpes)
  if ( uCA > 0.0002 ) {
    vec2 o = d * uCA * smoothstep( 0.02, 0.6, r2 );
    col.r = mix( col.r, lee( vUv - o ).r, 0.85 );
    col.b = mix( col.b, lee( vUv + o ).b, 0.85 );
  }
  vec3 bloom = texture2D( tBloom, vUv + gt.xy ).rgb;
  col += bloom * uBloom * ( 1.0 + gt.z * 0.6 );
  // los reflejos en el suelo mojado (world/weatherShader.js marca el suelo en el alfa: 2,5 + 0,5 × lo espejo que es):
  // largos y verticales hacia quien mira, de todo lo que brilla por encima (farolas, faros, pilotos, ventanas), con
  // el resplandor de la escena (su mitad de resolución, ya suavizado)
  if ( uReflejo.x > 0.0 && c0.a > 2.2 ) {
    float kr = clamp( ( c0.a - 2.5 ) * 2.0, 0.0, 1.0 );
    vec3 rs = vec3( 0.0 );
    // (el salto de cada columna de píxeles, al azar: el reflejo sale en hebras verticales, como en el asfalto mojado)
    float nc = hash( vec2( floor( gl_FragCoord.x * 0.5 ), 7.0 ) );
    for ( int i = 1; i <= NREF; i ++ ) {
      float f = ( float( i ) - nc ) / float( NREF );
      rs += texture2D( tBloom, vUv + vec2( 0.0, uReflejo.y * f * f ) ).rgb * ( 1.0 - 0.8 * f );
    }
    col += rs * ( kr * uReflejo.x / float( NREF ) );
  }
  col *= ( 1.0 - gt.w * 0.3 ) * ( 1.0 - gOsc );
  col += min( gBri, 1.0 ) * 0.22 / max( uExposure, 1e-3 );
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
    // la lluvia en el cristal (game/clima.js): lente y vidrio 0..1, el parabrisas (uv) y los pivotes del limpia, su fase
    // corre: lo que corren con la marcha las gotas del cristal (0..1); reflejo: la fuerza de los reflejos de las luces
    // en el suelo mojado (0 = ninguno)
    this.lluvia = { lente: 0, vidrio: 0, t: 0, fase: 0, rect: new THREE.Vector4(), limpia: new THREE.Vector4(), corre: 0, reflejo: 0 };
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
      uGotas: { value: new THREE.Vector4() }, uVidrio: { value: this.lluvia.rect }, uLimpia: { value: this.lluvia.limpia },
      uCorre: { value: 0 }, uReflejo: { value: new THREE.Vector4() },
    }, { toneMapped: true, defines: { TAPS: this.taps, NREF: this.taps > 6 ? 10 : 7 }, vertexShader: FINAL_VERT });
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
    const ll = this.lluvia; u.uGotas.value.set(ll.lente, ll.vidrio, ll.t, ll.fase);
    u.uCorre.value = ll.corre; u.uReflejo.value.set(this.bloom > 0 ? ll.reflejo / mips.length : 0, 0.32, 0, 0);
    r.autoClear = true;
    this._pass(this.mFinal, null);
    r.autoClear = auto; r.shadowMap.autoUpdate = sh;
  }

  dispose() { this._free(); for (const m of [this.mPre, this.mDown, this.mUp, this.mFinal]) m.dispose(); this.quad.geometry.dispose(); }
}
