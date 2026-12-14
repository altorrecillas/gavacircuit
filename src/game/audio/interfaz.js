// Sonido de Gava Circuit · interfaz, semáforo y avisos: notas sueltas de pocos osciladores, con una cola de eco
// corta para que no suenen secas. Cada sonido son unos pocos nodos que mueren al acabar.
import { midi } from './util.js';

// timbres: parciales [múltiplo de la frecuencia, nivel], forma de onda, ataque (s) y si la nota se sostiene
const TIMBRE = {
  campana: { par: [[1, 1], [2, 0.28], [3.01, 0.1]], onda: 'sine', ataque: 0.004 },            // se apaga sola
  pluma:   { par: [[1, 1], [2, 0.15]], onda: 'triangle', ataque: 0.002 },
  faro:    { par: [[1, 1], [2, 0.32], [3, 0.12]], onda: 'sine', ataque: 0.006, sostiene: true },
  zumbido: { par: [[1, 1], [1.007, 0.6]], onda: 'square', ataque: 0.005, sostiene: true, corte: 750 },
  metal:   { par: [[1, 1], [1.003, 0.7], [2, 0.3]], onda: 'sawtooth', ataque: 0.012, sostiene: true, corte: 2600 },
};

export class Interfaz {
  constructor(ctx, salida) {
    this.ctx = ctx;
    this.out = ctx.createGain(); this.out.connect(salida);
    // eco corto: da un poco de aire a los avisos
    const eco = ctx.createDelay(0.5), fb = ctx.createGain(), lp = ctx.createBiquadFilter(), ret = ctx.createGain();
    eco.delayTime.value = 0.13; fb.gain.value = 0.32; lp.type = 'lowpass'; lp.frequency.value = 3200; ret.gain.value = 0.5;
    this.envio = ctx.createGain(); this.envio.gain.value = 1;
    this.envio.connect(eco); eco.connect(lp).connect(fb).connect(eco); lp.connect(ret).connect(salida);
    this.tMover = -9;
  }
  // una nota: n = nota MIDI (admite decimales), dur en s, vol 0..1, cuándo (s desde ahora), cuánto eco
  nota(cuando, n, dur, vol, timbre = 'campana', eco = 0.25, desliza = 0) {
    const ctx = this.ctx, T = TIMBRE[timbre], t = ctx.currentTime + 0.005 + cuando, f = midi(n);
    const g = ctx.createGain(), fin = T.sostiene ? t + dur + 0.25 : t + dur * 3.2;
    let destino = g;
    if (T.corte) { const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = T.corte; lp.connect(g); destino = lp; }
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + T.ataque);
    if (T.sostiene) g.gain.setTargetAtTime(0, t + Math.max(dur, T.ataque), 0.03);
    else g.gain.setTargetAtTime(0, t + T.ataque, dur / 2.2);
    let ultimo = null;
    for (const [mult, nivel] of T.par) {
      const o = ctx.createOscillator(), gp = ctx.createGain();
      o.type = T.onda; o.frequency.setValueAtTime(f * mult, t);
      if (desliza) o.frequency.exponentialRampToValueAtTime(f * mult * Math.pow(2, desliza / 12), t + dur);
      gp.gain.value = nivel;
      o.connect(gp).connect(destino); o.start(t); o.stop(fin); ultimo = o;
    }
    g.connect(this.out);
    let ge = null;
    if (eco > 0) { ge = ctx.createGain(); ge.gain.value = eco; g.connect(ge).connect(this.envio); }
    ultimo.onended = () => { try { g.disconnect(); if (ge) ge.disconnect(); } catch (_) {} };
  }
  ui(nombre) {
    const t = this.ctx.currentTime;
    if (nombre === 'mover') {
      if (t - this.tMover < 0.03) return;                    // al pasar deprisa por un menú, no una ametralladora
      this.tMover = t;
      this.nota(0, 86, 0.03, 0.16, 'pluma', 0.1, -5);
    } else if (nombre === 'ok') { this.nota(0, 76, 0.07, 0.24, 'campana', 0.3); this.nota(0.06, 83, 0.11, 0.26, 'campana', 0.3); }
    else if (nombre === 'atras') { this.nota(0, 81, 0.06, 0.2, 'campana', 0.2); this.nota(0.06, 74, 0.1, 0.2, 'campana', 0.2); }
    else if (nombre === 'error') { this.nota(0, 51, 0.07, 0.2, 'zumbido', 0.1); this.nota(0.12, 51, 0.1, 0.2, 'zumbido', 0.1); }
  }
  // semáforo: 3, 2, 1 → pitido; 0 → pitido largo, una octava arriba
  cuenta(n) {
    if (n > 0) this.nota(0, 74, 0.16, 0.36, 'faro', 0.15);
    else { this.nota(0, 86, 0.6, 0.4, 'faro', 0.3); this.nota(0, 74, 0.6, 0.12, 'faro', 0.1); }
  }
  aviso(tipo) {
    const N = (c, n, d, v, tb, e) => this.nota(c, n, d, v, tb, e);
    if (tipo === 'sector') { N(0, 79, 0.09, 0.22); N(0.07, 86, 0.16, 0.24, 'campana', 0.35); }
    else if (tipo === 'vuelta') { N(0, 72, 0.1, 0.22); N(0.07, 79, 0.1, 0.22); N(0.14, 84, 0.12, 0.24); N(0.21, 88, 0.32, 0.26, 'campana', 0.4); }
    else if (tipo === 'record') {
      [76, 80, 83, 88, 92, 95].forEach((n, i) => N(i * 0.055, n, 0.12, 0.2 + i * 0.012, 'campana', 0.35));
      N(0.36, 76, 0.55, 0.14, 'campana', 0.4); N(0.36, 83, 0.55, 0.14, 'campana', 0.4); N(0.36, 92, 0.6, 0.2, 'campana', 0.5); N(0.47, 100, 0.5, 0.1, 'campana', 0.5);
    } else if (tipo === 'meta') {
      [69, 74, 78, 81].forEach((n, i) => { N(i * 0.085, n, 0.075, 0.17, 'metal', 0.25); N(i * 0.085, n + 12, 0.1, 0.12, 'campana', 0.3); });
      for (const n of [62, 74, 78, 81, 86]) N(0.36, n, 0.75, 0.11, 'metal', 0.35);
      N(0.36, 90, 0.7, 0.16, 'campana', 0.5);
    } else if (tipo === 'mal') { N(0, 70, 0.11, 0.16, 'zumbido', 0.15); N(0.13, 64, 0.2, 0.16, 'zumbido', 0.15); }
  }
}
