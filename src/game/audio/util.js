// Sonido de Gava Circuit · utilidades comunes: números, ruido, curvas y un envoltorio de AudioParam que no repite
// órdenes. Todo el sonido del juego se sintetiza con Web Audio; aquí no hay nada que cargar de la red.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const paso = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

// generador con semilla (mulberry32): el sonido sale igual en cada arranque y las pruebas son repetibles
export function azar(semilla) {
  let a = semilla >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Un AudioParam con memoria: a() manda setTargetAtTime solo si el destino cambia de verdad. Así frame() puede
// llamarse 60 veces por segundo sin llenar de eventos la línea de tiempo de cada parámetro.
export class Par {
  constructor(param, valor) { this.p = param; this.v = valor; if (valor !== undefined) param.value = valor; }
  a(valor, t, tau) {
    if (!(valor === valor)) return;                          // NaN: ni caso
    if (Math.abs(valor - this.v) < 1e-4 + 2e-4 * Math.abs(valor)) return;
    this.v = valor;
    this.p.setTargetAtTime(valor, t, tau);
  }
}

// ruido en un AudioBuffer de un canal: 'blanco', 'rosa' (−3 dB/octava, filtro de Paul Kellet) o 'marron' (−6 dB/octava)
export function ruido(ctx, seg, tipo = 'blanco', semilla = 1) {
  const n = Math.floor(seg * ctx.sampleRate), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0), r = azar(semilla);
  if (tipo === 'blanco') { for (let i = 0; i < n; i++) d[i] = r() * 2 - 1; }
  else if (tipo === 'rosa') {
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < n; i++) {
      const w = r() * 2 - 1;
      b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
      b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
      d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.16; b6 = w * 0.115926;
    }
  } else {
    let y = 0;
    for (let i = 0; i < n; i++) { y = (y + 0.02 * (r() * 2 - 1)) / 1.02; d[i] = y * 3.5; }
  }
  costura(d, Math.min(n >> 2, Math.floor(0.05 * ctx.sampleRate)));
  return buf;
}
// funde el final con el principio para que el bucle no dé un chasquido
function costura(d, m) {
  const n = d.length;
  for (let i = 0; i < m; i++) { const k = i / m; d[n - m + i] = d[n - m + i] * (1 - k) + d[i] * k; }
}

// Señales de control aleatorias y suaves (para dar vida: temblor del ralentí, rachas de viento, gorgoteo en retención).
// Canal 0: rápida (~28 cambios/s); canal 1: lenta (~4 cambios/s). Entre −1 y 1, interpoladas con coseno.
export function ruidoControl(ctx, seg = 7, semilla = 7) {
  const sr = ctx.sampleRate, n = Math.floor(seg * sr), buf = ctx.createBuffer(2, n, sr), r = azar(semilla);
  const hacer = (d, hz) => {
    const pasos = Math.max(2, Math.round(seg * hz)), v = new Float32Array(pasos + 1);
    for (let i = 0; i < pasos; i++) v[i] = r() * 2 - 1;
    v[pasos] = v[0];                                         // cierra el bucle
    for (let i = 0; i < n; i++) {
      const x = i / n * pasos, k = Math.floor(x), f = x - k, c = (1 - Math.cos(f * Math.PI)) / 2;
      d[i] = v[k] * (1 - c) + v[k + 1] * c;
    }
  };
  hacer(buf.getChannelData(0), 28); hacer(buf.getChannelData(1), 4);
  return buf;
}

// Crepitar: granos de ruido muy cortos y de fuerza desigual, sueltos en el tiempo. Sirve de grava bajo las ruedas,
// de hojas de un seto y de chapa que se arruga. densidad = granos por segundo.
export function crepitar(ctx, seg = 3, densidad = 220, semilla = 11) {
  const sr = ctx.sampleRate, n = Math.floor(seg * sr), buf = ctx.createBuffer(1, n, sr), d = buf.getChannelData(0), r = azar(semilla);
  const granos = Math.floor(seg * densidad);
  for (let g = 0; g < granos; g++) {
    const i0 = Math.floor(r() * (n - 1)), largo = Math.floor(sr * (0.0008 + r() * r() * 0.007)), amp = Math.pow(r(), 2.2), lp = 0.15 + r() * 0.85;
    let y = 0;
    for (let i = 0; i < largo; i++) {
      const k = i / largo, env = (1 - k) * (1 - k);
      y += lp * ((r() * 2 - 1) - y);
      const j = i0 + i; d[j < n ? j : j - n] += y * env * amp;
    }
  }
  let pico = 0; for (let i = 0; i < n; i++) pico = Math.max(pico, Math.abs(d[i]));
  if (pico > 0) for (let i = 0; i < n; i++) d[i] /= pico;
  return buf;
}

// fuente en bucle ya arrancada (desde un punto cualquiera, para que dos copias no suenen iguales)
export function bucle(ctx, buffer, desde = 0, velocidad = 1) {
  const s = ctx.createBufferSource();
  s.buffer = buffer; s.loop = true; s.playbackRate.value = velocidad;
  s.start(0, desde % buffer.duration);
  return s;
}

// curva de saturación suave (tanh) para WaveShaper: empuje = cuánto aprieta
export function curvaSaturar(empuje = 2, n = 2049, asim = 0) {
  const c = new Float32Array(n), norm = Math.tanh(empuje);
  for (let i = 0; i < n; i++) {
    const x = i / (n - 1) * 2 - 1;
    // asim > 0: la mitad positiva satura antes que la negativa (añade armónicos pares, como un escape)
    const e = x >= 0 ? empuje * (1 + asim) : empuje * (1 - asim);
    c[i] = Math.tanh(x * e) / norm;
  }
  return c;
}

// paneo estéreo: StereoPanner donde lo hay; si no (navegadores viejos), una ganancia que no panea
export function paneo(ctx) {
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); return { nodo: p, pan: new Par(p.pan, 0) }; }
  const g = ctx.createGain();
  return { nodo: g, pan: { a() {} } };
}

// reverberación: respuesta al impulso hecha de ruido que se apaga (más oscura al final), para ConvolverNode
export function impulsoSala(ctx, seg = 1.6, semilla = 5) {
  const sr = ctx.sampleRate, n = Math.floor(seg * sr), buf = ctx.createBuffer(2, n, sr), r = azar(semilla);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let y = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, env = Math.pow(1 - t, 2.4) * Math.exp(-3.2 * t), a = 0.75 - 0.6 * t;     // a: cuánto pasa de agudos
      y += a * ((r() * 2 - 1) - y);
      d[i] = y * env * (i < 64 ? i / 64 : 1);
    }
  }
  return buf;
}

// Dónde suena algo respecto al oyente: atenuación con la distancia (nada a partir de `lejos` m), paneo y Doppler.
//   oyente = { x, y, z, fx, fz, vx, vz };  fuente en (x, y, z) con velocidad (vx, vz)
const SONIDO = 343;
export function espacial(oy, x, y, z, vx, vz, lejos, out) {
  const dx = x - oy.x, dy = (y || 0) - (oy.y || 0), dz = z - oy.z;
  const dp = Math.hypot(dx, dz), d = Math.hypot(dp, dy);
  out.d = d;
  out.gan = (1 / Math.sqrt(1 + (d / 11) * (d / 11))) * (1 - paso(lejos * 0.6, lejos, d));
  // paneo: proyección sobre la derecha del oyente (−fz, fx); cerca del oyente se centra
  const ux = dp > 1e-3 ? dx / dp : 0, uz = dp > 1e-3 ? dz / dp : 0;
  out.pan = clamp((ux * -oy.fz + uz * oy.fx) * paso(0.5, 6, dp) * 0.85, -1, 1);
  out.frente = ux * oy.fx + uz * oy.fz;                      // 1 delante, −1 detrás
  // Doppler: velocidades a lo largo de la línea fuente → oyente
  // (u apunta del oyente a la fuente: la fuente se acerca si va contra u, el oyente se acerca si va a favor)
  // (si la cámara da un salto —cambio de vista—, su «velocidad» de ese fotograma no cuenta)
  const ovx = oy.vx || 0, ovz = oy.vz || 0, salto = ovx * ovx + ovz * ovz > 130 * 130;
  const vs = -((vx || 0) * ux + (vz || 0) * uz), vl = salto ? 0 : ovx * ux + ovz * uz;
  out.doppler = clamp((SONIDO + vl) / (SONIDO - clamp(vs, -130, 130)), 0.6, 1.6);
  return out;
}

// Fuentes que comparten todas las voces (un solo bucle de cada cosa, sonando siempre): ruido blanco, ruido rosa y
// las dos señales de control. Cada voz se cuelga de aquí con su filtro; no se crean fuentes por coche.
export class Comunes {
  constructor(ctx) {
    this.ctx = ctx;
    this.blancoBuf = ruido(ctx, 2.7, 'blanco', 3);
    this.rosaBuf = ruido(ctx, 3.3, 'rosa', 4);
    this.crepBuf = crepitar(ctx, 3, 220, 11);              // granos sueltos: hojas, chapa que se arruga, cristales
    this.gravaBuf = crepitar(ctx, 2.3, 1500, 12);          // granos apretados: grava bajo las ruedas, chapa raspando
    this.blanco = bucle(ctx, this.blancoBuf);
    this.rosa = bucle(ctx, this.rosaBuf);
    this.ctl = bucle(ctx, ruidoControl(ctx, 7, 7));
    const sp = ctx.createChannelSplitter(2);
    this.ctl.connect(sp);
    this.rapida = ctx.createGain(); this.lenta = ctx.createGain();
    sp.connect(this.rapida, 0); sp.connect(this.lenta, 1);
  }
  destruye() { for (const s of [this.blanco, this.rosa, this.ctl]) { try { s.stop(); } catch (_) {} s.disconnect(); } }
}

// la calle: unas cuantas reflexiones sueltas (fachadas a un lado y a otro) y una cola corta y oscura
export function impulsoCalle(ctx, seg = 0.5, semilla = 9) {
  const sr = ctx.sampleRate, n = Math.floor(seg * sr), buf = ctx.createBuffer(2, n, sr), r = azar(semilla);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    let y = 0;
    for (let i = 0; i < n; i++) {                            // cola difusa
      const t = i / n;
      y += 0.35 * ((r() * 2 - 1) - y);
      d[i] = y * 0.35 * Math.pow(1 - t, 2) * Math.exp(-4 * t) * Math.min(1, i / (0.02 * sr));
    }
    for (let k = 0; k < 9; k++) {                            // reflexiones tempranas: cada una, un golpecito ya filtrado
      const t0 = 0.007 + 0.085 * Math.pow(r(), 1.3) + c * 0.0013, i0 = Math.floor(t0 * sr), a = (r() < 0.5 ? -1 : 1) * 0.55 * Math.exp(-t0 * 18) * (0.5 + 0.5 * r());
      for (let i = 0; i < 40 && i0 + i < n; i++) d[i0 + i] += a * Math.exp(-i / 9) * (i < 3 ? (i + 1) / 4 : 1);
    }
  }
  return buf;
}
