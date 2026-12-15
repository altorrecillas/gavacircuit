// Sonido de Gava Circuit · la lluvia (game/clima.js): todo sintetizado, como el resto.
//   · El fondo: un siseo ancho (ruido rosa entre 500 Hz y 7 kHz) y un repiqueteo de gotas sueltas (granos de ruido en
//     banda alta). Desde dentro del coche, el repiqueteo baja de tono y se hace golpeteo en el techo y el parabrisas.
//   · Los neumáticos en mojado: un siseo que sube de tono y de fuerza con la velocidad (el del coche que se conduce
//     y el de los rivales cercanos, juntos).
//   · Los truenos: un estallido seco si el rayo cae cerca y un retumbo largo que rueda (ruido marrón con golpes
//     lentos), más apagado cuanto más lejos.
//   · El limpiaparabrisas: un roce corto de goma al final de cada barrido (solo desde dentro).
import { clamp, Par, azar, paso } from './util.js';

const filtro = (ctx, tipo, f, q) => { const b = ctx.createBiquadFilter(); b.type = tipo; b.frequency.value = f; if (q !== undefined) b.Q.value = q; return b; };
const gan = (ctx, v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };

// el retumbo de un trueno, hecho una vez: ruido marrón que se apaga en unos segundos con golpes lentos y desiguales
// (cada golpe sube en 60 ms y se apaga solo: una envolvente que se lleva muestra a muestra, sin recorrer los golpes)
function bufferTrueno(ctx, seg = 7, semilla = 23) {
  const sr = ctx.sampleRate, n = Math.floor(seg * sr), buf = ctx.createBuffer(2, n, sr), r = azar(semilla);
  const golpes = []; let t = 0.05;
  while (t < seg * 0.8) { golpes.push([Math.floor(t * sr), 0.4 + r() * 0.6]); t += 0.18 + r() * 0.7; }
  const dec = Math.exp(-2.4 / sr), sube = Math.floor(0.06 * sr), cola = Math.exp(-0.35 / sr);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c), off = c * Math.floor(0.013 * sr);
    let y = 0, y2 = 0, env = 0, k = 0, rampa = 0, paso = 0, g = 1;
    for (let i = 0; i < n; i++) {
      if (k < golpes.length && i === golpes[k][0] + off) { rampa = sube; paso = golpes[k][1] / sube; k++; }
      env *= dec; if (rampa > 0) { env += paso; rampa--; }
      g *= cola;
      y = (y + 0.02 * (r() * 2 - 1)) / 1.02; y2 += 0.08 * (y - y2);
      d[i] = y2 * 9 * env * g * Math.min(1, i / (0.03 * sr));
    }
  }
  return buf;
}

export class Lluvia {
  constructor(ctx, com, salida) {
    this.ctx = ctx; this.com = com; this.salida = salida;
    this.k = 0; this.dentro = false; this.trueno = null;
    // fondo: siseo
    const hp = filtro(ctx, 'highpass', 500, 0.5), lp = filtro(ctx, 'lowpass', 7000, 0.5);
    this.gFon = gan(ctx);
    com.rosa.connect(hp).connect(lp).connect(this.gFon).connect(salida);
    this.lpFon = lp;
    // repiqueteo: granos sueltos (el crepitar de util.js), en banda alta fuera y grave dentro (el techo)
    const crep = ctx.createBufferSource(); crep.buffer = com.crepBuf; crep.loop = true; crep.playbackRate.value = 1.35; crep.start();
    const crep2 = ctx.createBufferSource(); crep2.buffer = com.crepBuf; crep2.loop = true; crep2.loopStart = 1.1; crep2.playbackRate.value = 0.83; crep2.start(0, 1.1);
    this.fuentes = [crep, crep2];
    this.bpGot = filtro(ctx, 'bandpass', 3200, 0.7); this.gGot = gan(ctx);
    crep.connect(this.bpGot).connect(this.gGot).connect(salida);
    this.bpTec = filtro(ctx, 'bandpass', 700, 0.9); this.gTec = gan(ctx);
    crep2.connect(this.bpTec).connect(this.gTec).connect(salida);
    // neumáticos en mojado
    this.bpRue = filtro(ctx, 'bandpass', 1400, 0.8); this.gRue = gan(ctx);
    com.blanco.connect(this.bpRue).connect(this.gRue).connect(salida);
    // limpiaparabrisas
    this.gLim = gan(ctx); this.bpLim = filtro(ctx, 'bandpass', 900, 2.2);
    com.rosa.connect(this.bpLim).connect(this.gLim).connect(salida);
    this.p = {
      gFon: new Par(this.gFon.gain, 0), lpFon: new Par(lp.frequency, 7000), gGot: new Par(this.gGot.gain, 0), gTec: new Par(this.gTec.gain, 0),
      bpRue: new Par(this.bpRue.frequency, 1400), gRue: new Par(this.gRue.gain, 0),
    };
  }

  // la lluvia que cae (0..1) y si se oye desde dentro del coche: se puede llamar en cualquier momento (menús incluidos)
  pon(t, k, dentro) {
    this.k = clamp(k || 0, 0, 1); this.dentro = !!dentro;
    if (this.k > 0 && !this.trueno) this.trueno = bufferTrueno(this.ctx);        // (unos milisegundos, antes del primer rayo)
    const a = this.k, p = this.p, tau = 0.25;
    p.gFon.a(a * (dentro ? 0.1 : 0.2), t, tau);
    p.lpFon.a(dentro ? 2200 : 7000, t, 0.1);
    p.gGot.a(a * (dentro ? 0.05 : 0.32), t, tau);
    p.gTec.a(a * (dentro ? 0.9 : 0.0), t, tau);
  }

  // cada fotograma en carrera: coches como en Audio.frame (kmh, x, z, yo); mojado 0..1 (el suelo)
  frame(t, dt, oy, coches, mojado) {
    let s = 0, f = 0;
    if (mojado > 0.02) for (const c of coches) {
      const v = clamp((c.kmh || 0) / 140, 0, 1.3);
      if (v < 0.03) continue;
      const d2 = c.yo ? 0 : (c.x - oy.x) ** 2 + (c.z - oy.z) ** 2;
      const k = (c.yo ? 1 : 40 / (40 + d2)) * v;
      s += k; f = Math.max(f, v);
    }
    const p = this.p;
    p.gRue.a(clamp(s, 0, 1.4) * mojado * (this.dentro ? 0.16 : 0.3), t, 0.08);
    p.bpRue.a(900 + 2600 * paso(0, 1, f), t, 0.1);
  }

  // un barrido del limpiaparabrisas que acaba
  limpia(t) {
    if (!this.dentro) return;
    const g = this.gLim.gain;
    g.cancelScheduledValues(t); g.setValueAtTime(0, t); g.linearRampToValueAtTime(0.05, t + 0.03); g.setTargetAtTime(0, t + 0.06, 0.05);
  }

  // un trueno dentro de `retardo` segundos (lo que tarda en llegar desde el rayo), fuerza 0..1 (más cerca, más)
  truena(t, retardo, fuerza) {
    const ctx = this.ctx;
    if (!this.trueno) this.trueno = bufferTrueno(ctx);
    const t0 = t + Math.max(0, retardo), cerca = clamp(1 - retardo / 6, 0, 1);
    const src = ctx.createBufferSource(); src.buffer = this.trueno; src.playbackRate.value = 0.8 + 0.25 * cerca;
    const lp = filtro(ctx, 'lowpass', 180 + 900 * cerca, 0.6), g = gan(ctx, 0);
    const vol = clamp(fuerza, 0, 1) * (0.35 + 0.65 * cerca) * (this.dentro ? 0.7 : 1);
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.08 + 0.5 * (1 - cerca));
    src.connect(lp).connect(g).connect(this.salida);
    src.start(t0);
    src.onended = () => { try { src.disconnect(); g.disconnect(); lp.disconnect(); } catch (_) {} };
    // el estallido del rayo cercano: un golpe seco de ruido blanco al principio
    if (cerca > 0.55) {
      const b = filtro(ctx, 'highpass', 700, 0.5), gb = gan(ctx, 0);
      this.com.blanco.connect(b).connect(gb).connect(this.salida);
      gb.gain.setValueAtTime(0, t0); gb.gain.linearRampToValueAtTime(0.35 * vol, t0 + 0.01); gb.gain.setTargetAtTime(0, t0 + 0.02, 0.12);
      setTimeout(() => { try { b.disconnect(); gb.disconnect(); } catch (_) {} }, (retardo + 2) * 1000);
    }
  }

  // fin de carrera o vuelta al menú: los neumáticos callan (el fondo sigue mientras llueva)
  silencio(t) { this.p.gRue.a(0, t, 0.08); }

  destruye() { for (const s of this.fuentes) { try { s.stop(); } catch (_) {} s.disconnect(); } }
}
