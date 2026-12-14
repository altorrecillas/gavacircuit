// Sonido de Gava Circuit · música. Tres piezas propias (compuestas para este juego: no imitan ninguna canción),
// tocadas por sintetizadores hechos con osciladores y ruido: bajo, colchón de acordes, arpegio, solista y batería.
// Un secuenciador de semicorcheas programa cada nota con el reloj del AudioContext y con antelación (tic() solo
// decide qué notas caen en la ventana que viene; quién llame a tic() y cada cuánto no cambia el tempo).
// Los instrumentos de una pieza se crean una vez al empezarla: tocar una nota es programar sus envolventes, sin
// crear nodos.
import { midi, azar, impulsoSala, paneo } from './util.js';

const gan = (ctx, v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
const filtro = (ctx, tipo, f, q) => { const b = ctx.createBiquadFilter(); b.type = tipo; b.frequency.value = f; if (q !== undefined) b.Q.value = q; return b; };

// ---- instrumentos ----------------------------------------------------------------------------------------------
// Sinte de una sola voz: osciladores → pasa-bajos con envolvente → ganancia con envolvente.
//   o = { ondas: [[forma, desafinación en cents, nivel]], q, base, pico, caidaF, a, d, s, r, nivel, liga, vib: [Hz, cents] }
class Mono {
  constructor(ctx, o, osciladores) {
    this.o = o;
    this.lp = filtro(ctx, 'lowpass', o.base, o.q || 1);
    this.amp = gan(ctx, 0);
    this.os = o.ondas.map(([forma, cents, nivel]) => {
      const os = ctx.createOscillator(), g = gan(ctx, nivel);
      os.type = forma; os.detune.value = cents; os.frequency.value = 110;
      os.connect(g).connect(this.lp); os.start(); osciladores.push(os);
      return os;
    });
    if (o.vib) {
      const lfo = ctx.createOscillator(), g = gan(ctx, o.vib[1]);
      lfo.frequency.value = o.vib[0]; lfo.connect(g); for (const os of this.os) g.connect(os.detune);
      lfo.start(); osciladores.push(lfo);
    }
    this.lp.connect(this.amp);
    this.sal = this.amp; this.tSuelta = -1;
  }
  nota(t, n, dur, vel) {
    const o = this.o, f = midi(n), G = this.amp.gain, F = this.lp.frequency;
    if (t < this.tSuelta) { G.cancelScheduledValues(t); F.cancelScheduledValues(t); }     // la nota anterior aún no había soltado
    for (const os of this.os) { if (o.liga) os.frequency.setTargetAtTime(f, t, o.liga); else os.frequency.setValueAtTime(f, t); }
    F.setTargetAtTime(o.base + (o.pico - o.base) * vel, t, 0.003);
    F.setTargetAtTime(o.base, t + 0.012, o.caidaF);
    G.setTargetAtTime(vel * o.nivel, t, o.a);
    G.setTargetAtTime(vel * o.nivel * o.s, t + o.a * 3, o.d);
    this.tSuelta = Math.max(t + dur, t + o.a * 3 + 0.002);
    G.setTargetAtTime(0, this.tSuelta, o.r);
  }
}
// Colchón: cuatro voces de dos sierras desafinadas, repartidas a izquierda y derecha, tras un pasa-bajos que respira.
class Colchon {
  constructor(ctx, o, osciladores) {
    this.o = o;
    this.lp = filtro(ctx, 'lowpass', o.corte, 0.8);
    this.amp = gan(ctx, 0);
    const izq = paneo(ctx), der = paneo(ctx);
    izq.pan.a(-0.55, 0, 0.01); der.pan.a(0.55, 0, 0.01);
    izq.nodo.connect(this.lp); der.nodo.connect(this.lp);
    this.voces = [0, 1, 2, 3].map((i) => [-1, 1].map((s) => {
      const os = ctx.createOscillator(); os.type = 'sawtooth'; os.detune.value = s * o.desafina * (1 + i * 0.13); os.frequency.value = 220;
      os.connect(s * (i % 2 ? -1 : 1) < 0 ? izq.nodo : der.nodo); os.start(); osciladores.push(os);
      return os;
    }));
    const lfo = ctx.createOscillator(), gl = gan(ctx, o.corte * 0.3);
    lfo.frequency.value = 0.11; lfo.connect(gl).connect(this.lp.frequency); lfo.start(); osciladores.push(lfo);
    this.lp.connect(this.amp);
    this.sal = this.amp; this.tSuelta = -1;
  }
  acorde(t, notas, dur, vel) {
    const o = this.o, G = this.amp.gain;
    if (t < this.tSuelta) G.cancelScheduledValues(t);
    this.voces.forEach((par, i) => { const f = midi(notas[i % notas.length]); for (const os of par) os.frequency.setTargetAtTime(f, t, 0.03); });
    G.setTargetAtTime(vel * o.nivel, t, o.a);
    this.tSuelta = t + dur;
    G.setTargetAtTime(0, this.tSuelta, o.r);
  }
  abre(t, hz, tau) { this.lp.frequency.setTargetAtTime(hz, t, tau); }
}
// Batería sintetizada: bombo (seno que cae de tono), caja (ruido + cuerpo), palmada (tres ráfagas), charles (ruido
// agudo, cerrado o abierto) y timbal.
class Bateria {
  constructor(ctx, com, o, osciladores) {
    const osc = (forma, f) => { const os = ctx.createOscillator(); os.type = forma; os.frequency.value = f; os.start(); osciladores.push(os); return os; };
    const toma = (f) => { com.blanco.connect(f); this.tomas.push(f); return f; };
    this.o = o; this.sal = gan(ctx, 1); this.com = com; this.tomas = [];
    this.oB = osc('sine', 50); this.gB = gan(ctx);
    this.oB.connect(this.gB).connect(this.sal);
    this.gCr = gan(ctx); this.gCc = gan(ctx);
    toma(filtro(ctx, 'bandpass', 1900, 0.7)).connect(this.gCr).connect(this.sal);
    osc('triangle', 188).connect(this.gCc).connect(this.sal);
    this.gP = gan(ctx);
    const pP = paneo(ctx); pP.pan.a(-0.12, 0, 0.01);
    toma(filtro(ctx, 'bandpass', 1350, 1.3)).connect(this.gP).connect(pP.nodo).connect(this.sal);
    this.gH = gan(ctx);
    const pH = paneo(ctx); pH.pan.a(0.3, 0, 0.01);
    toma(filtro(ctx, 'highpass', o.charlesHz || 7500, 0.8)).connect(this.gH).connect(pH.nodo).connect(this.sal);
    this.oT = osc('sine', 100); this.gT = gan(ctx);
    const pT = paneo(ctx); pT.pan.a(-0.3, 0, 0.01);
    this.oT.connect(this.gT).connect(pT.nodo).connect(this.sal);
  }
  bombo(t, v) {
    const o = this.o, f = this.oB.frequency, g = this.gB.gain;
    f.setValueAtTime(o.bomboHz[0], t); f.exponentialRampToValueAtTime(o.bomboHz[1], t + 0.1);
    g.setTargetAtTime(v * o.bombo, t, 0.0015); g.setTargetAtTime(0, t + 0.03, o.bomboCae);
  }
  caja(t, v) {
    const o = this.o;
    this.gCr.gain.setTargetAtTime(v * o.caja, t, 0.001); this.gCr.gain.setTargetAtTime(0, t + 0.01, 0.055);
    this.gCc.gain.setTargetAtTime(v * o.caja * 0.6, t, 0.001); this.gCc.gain.setTargetAtTime(0, t + 0.008, 0.03);
  }
  palmada(t, v) {
    const g = this.gP.gain, a = v * this.o.palmada;
    for (let i = 0; i < 3; i++) { g.setTargetAtTime(a, t + i * 0.012, 0.001); g.setTargetAtTime(0, t + i * 0.012 + 0.006, i < 2 ? 0.003 : 0.07); }
  }
  charles(t, v, abierto) {
    const g = this.gH.gain;
    g.setTargetAtTime(v * this.o.charles, t, 0.0008); g.setTargetAtTime(0, t + 0.004, abierto ? 0.085 : 0.016);
  }
  timbal(t, v, hz) {
    const f = this.oT.frequency, g = this.gT.gain;
    f.setValueAtTime(hz * 1.5, t); f.exponentialRampToValueAtTime(hz, t + 0.07);
    g.setTargetAtTime(v * this.o.timbal, t, 0.002); g.setTargetAtTime(0, t + 0.02, 0.07);
  }
  suelta() { for (const f of this.tomas) { try { this.com.blanco.disconnect(f); } catch (_) {} } this.sal.disconnect(); }
}

// ---- las piezas ------------------------------------------------------------------------------------------------
// Patrones de batería: 16 semicorcheas por compás · '.' nada, 'x' golpe, 'X' acento, 'o' charles abierto
const BAT = {
  k4: 'X...x...x...x...', k4s: 'X...x...x...x.x.', kMedio: 'X.......x.......', kSube: 'x...x...x.x.xxxx', k13: 'X.......x.......',
  c24: '....X.......X...', c24f: '....X.......X.xx', redoble: '........x.x.xxxX', c4: '............x...',
  hContra: '..x...x...x...x.', h8: 'x.x.x.x.x.x.x.x.', h16: 'x.xxx.xxx.xxx.xo', h16b: 'xxXxxxXxxxXxxxXo', hTic: 'x.x.x.x.x.x.x.xx',
  tSinc: '.......x..x.....', tSinc2: '...x......x..x..',
};
// Bajo: [semicorchea, semitonos sobre la raíz del acorde, duración en semicorcheas, fuerza]
const BAJ = {
  largo: [[0, 0, 7, 0.9], [8, 0, 5, 0.8], [14, 12, 2, 0.7]],
  motor: [[0, 0, 2, 1], [3, 0, 1, 0.7], [6, 12, 2, 0.85], [8, 0, 2, 0.95], [11, 0, 1, 0.7], [14, 7, 2, 0.8]],
  octavas: [[0, 0, 1.5, 1], [2, 12, 1.5, 0.7], [4, 0, 1.5, 0.9], [6, 12, 1.5, 0.7], [8, 0, 1.5, 1], [10, 12, 1.5, 0.7], [12, 0, 1.5, 0.9], [14, 12, 1.5, 0.75]],
  redonda: [[0, 0, 14, 0.85]],
  blancas: [[0, 0, 7, 0.9], [8, 0, 7, 0.8]],
  andar: [[0, 0, 5, 0.9], [6, 7, 2, 0.7], [8, 12, 5, 0.8], [14, 7, 2, 0.7]],
  // ostinato de carrera: corcheas con la última subida de octava, y su versión a semicorcheas
  pulso: [[0, 0, 1.4, 1], [2, 0, 1.4, 0.7], [4, 0, 1.4, 0.85], [6, 0, 1.4, 0.7], [8, 0, 1.4, 0.95], [10, 0, 1.4, 0.7], [12, 0, 1.4, 0.85], [14, 12, 1.4, 0.8]],
  galope: [[0, 0, 0.9, 1], [2, 0, 0.9, 0.6], [3, 0, 0.9, 0.75], [4, 0, 0.9, 0.9], [6, 0, 0.9, 0.6], [7, 0, 0.9, 0.75], [8, 0, 0.9, 0.95], [10, 0, 0.9, 0.6], [11, 0, 0.9, 0.75], [12, 0, 0.9, 0.9], [14, 12, 0.9, 0.8], [15, 10, 0.9, 0.7]],
};
// Arpegios: 16 índices sobre las notas de arpegio del acorde (−1 = silencio) y acentos 3+3+2
const ARP = {
  A: [0, 2, 1, 3, 2, 4, 3, 2, 0, 2, 1, 3, 4, 3, 2, 1],
  B: [0, 1, 2, 3, 4, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 4],
  C: [0, -1, 2, -1, 1, -1, 3, 2, -1, 4, -1, 3, 2, -1, 1, -1],
  D: [4, 2, 3, 1, 2, 0, 1, 2, 4, 2, 3, 1, 3, 4, 2, 3],
  ocho: [0, -1, 2, -1, 1, -1, 3, -1, 2, -1, 4, -1, 3, -1, 2, -1],                 // a corcheas
  gotas: [4, -1, -1, 2, -1, -1, 3, -1, -1, 1, -1, -1, 4, -1, 2, -1],
};
const ACENTO = [1, 0.55, 0.62, 0.9, 0.55, 0.62, 0.95, 0.55, 1, 0.55, 0.62, 0.9, 0.55, 0.62, 0.95, 0.6];

// Notas MIDI: 60 = do central. Acorde: b = bajo, col = colchón (4 voces), arp = notas del arpegio (5)
// ---------- «menu»: re menor, 116 pulsos por minuto; electrónica con pulso, seis secciones de 8 compases en bucle
const MENU_AC = {
  Dm: { b: 38, col: [53, 57, 60, 64], arp: [62, 65, 69, 72, 76] },        // re menor con novena
  Bb: { b: 34, col: [53, 57, 62, 65], arp: [58, 62, 65, 69, 74] },        // si bemol con séptima mayor
  Gm: { b: 43, col: [53, 58, 62, 65], arp: [55, 58, 62, 65, 69] },        // sol menor
  Am: { b: 45, col: [52, 55, 60, 64], arp: [57, 60, 64, 67, 72] },        // la menor con séptima
  C:  { b: 36, col: [52, 55, 57, 62], arp: [60, 64, 67, 69, 74] },        // do con sexta y novena
  F:  { b: 41, col: [52, 57, 60, 67], arp: [53, 57, 60, 64, 67] },        // fa con novena
  As: { b: 33, col: [52, 55, 57, 62], arp: [57, 62, 64, 67, 69] },        // la suspendido
  A:  { b: 33, col: [52, 55, 57, 61], arp: [57, 61, 64, 67, 69] },        // la séptima (vuelve a re)
};
const P1 = ['Dm', 'Dm', 'Bb', 'Bb', 'Gm', 'Gm', 'Am', 'Am'], P2 = ['Bb', 'C', 'Dm', 'F', 'Bb', 'C', 'As', 'A'];
// melodías: por compás, [semicorchea, nota, duración en semicorcheas]
const MENU_M1 = [
  [[0, 69, 6], [6, 72, 2], [8, 74, 6], [14, 72, 2]], [[0, 69, 4], [4, 65, 4], [8, 67, 8]],
  [[0, 65, 6], [6, 69, 2], [8, 74, 6], [14, 72, 2]], [[0, 69, 4], [4, 70, 4], [8, 69, 8]],
  [[0, 67, 6], [6, 70, 2], [8, 74, 6], [14, 77, 2]], [[0, 74, 4], [4, 72, 4], [8, 70, 8]],
  [[0, 69, 6], [6, 72, 2], [8, 76, 6], [14, 79, 2]], [[0, 76, 8], [8, 74, 4], [12, 72, 4]],
];
const MENU_M2 = [
  [[8, 74, 2], [10, 77, 2], [12, 74, 4]], [[8, 76, 2], [10, 79, 2], [12, 76, 4]], [[0, 77, 6], [6, 76, 2], [8, 74, 8]], [[0, 72, 8], [8, 69, 8]],
  [[8, 74, 2], [10, 77, 2], [12, 74, 4]], [[8, 76, 2], [10, 79, 2], [12, 81, 4]], [[0, 81, 6], [6, 79, 2], [8, 76, 8]], [[0, 73, 12]],
];
const _ = null;
const MENU = {
  bpm: 116, swing: 0.05, nivel: 1, acordes: MENU_AC,
  instr: {
    bajo: { ondas: [['sawtooth', 0, 0.55], ['square', 0, 0.25], ['sine', 0, 0.6]], q: 4, base: 170, pico: 1500, caidaF: 0.08, a: 0.004, d: 0.09, s: 0.7, r: 0.02, nivel: 0.24 },
    arp: { ondas: [['sawtooth', -6, 0.5], ['square', 6, 0.3]], q: 2.5, base: 700, pico: 5200, caidaF: 0.05, a: 0.002, d: 0.06, s: 0.3, r: 0.05, nivel: 0.44, eco: 0.5, sala: 0.25, pan: -0.2 },
    sol: { ondas: [['triangle', 0, 0.85], ['sawtooth', 5, 0.22]], q: 1, base: 1400, pico: 3600, caidaF: 0.2, a: 0.012, d: 0.2, s: 0.8, r: 0.09, nivel: 0.36, liga: 0.018, vib: [5.4, 8], eco: 0.4, sala: 0.4, pan: 0.15 },
    col: { corte: 1900, desafina: 8, a: 0.22, r: 0.35, nivel: 0.13, sala: 0.5 },
    bat: { bombo: 0.54, bomboHz: [165, 47], bomboCae: 0.085, caja: 0.8, palmada: 0.95, charles: 0.48, timbal: 0.4 },
    ecoPasos: 3, bombeo: 0.5,
  },
  secciones: {
    intro: { ac: P1, col: 1, arp: 'C', arpV: 0.8, bajo: [_, _, _, _, 'largo', 'largo', 'largo', 'largo'], charles: [_, _, _, _, 'hContra', 'hContra', 'hContra', 'hContra'], caja: [_, _, _, _, _, _, _, 'redoble'], abre: [600, 1900] },
    A: { ac: P1, col: 1, arp: 'A', bajo: 'motor', bombo: 'k4', charles: 'hContra' },
    A2: { ac: P1, col: 1, arp: 'B', arpOct: 12, bajo: 'motor', bombo: ['k4', 'k4', 'k4', 'k4s', 'k4', 'k4', 'k4', 'k4s'], palmada: 'c24', charles: 'h16', caja: [_, _, _, _, _, _, _, 'redoble'] },
    B: { ac: P2, col: 1, arp: 'D', bajo: 'octavas', bombo: 'k4', palmada: 'c24', charles: 'h8', sol: MENU_M2 },
    C: { ac: P1, col: 1, arp: 'C', arpV: 0.8, sol: MENU_M1, bajo: 'largo', bombo: [_, _, _, _, 'kMedio', 'kMedio', 'k4', 'kSube'], charles: [_, _, 'hContra', 'hContra', 'h8', 'h8', 'h16', 'h16'], caja: [_, _, _, _, _, _, _, 'redoble'] },
    D: { ac: P1, col: 1, arp: 'A', arpOct: 12, sol: MENU_M1, bajo: 'motor', bombo: 'k4s', palmada: 'c24', charles: 'h16b' },
    E: { ac: P2, col: 1, arp: 'B', bajo: 'octavas', bombo: 'k4', palmada: ['c24', 'c24', 'c24', 'c24f', 'c24', 'c24', 'c24', 'c24f'], charles: 'h16', timbal: 'tSinc' },
  },
  orden: ['intro', 'A', 'A2', 'B', 'C', 'D', 'E'], desde: 1,
};
// ---------- «resultado»: fa mayor, 92 pulsos por minuto; tranquila y triunfal, con una melodía de campanas
const RES_AC = {
  F:   { b: 41, col: [57, 60, 65, 67], arp: [65, 67, 69, 72, 77] },       // fa con novena
  CE:  { b: 40, col: [55, 60, 64, 67], arp: [64, 67, 72, 76, 79] },       // do sobre mi
  Dm:  { b: 38, col: [57, 60, 62, 65], arp: [62, 65, 69, 72, 77] },       // re menor con séptima
  Bb:  { b: 34, col: [53, 57, 62, 65], arp: [58, 62, 65, 69, 74] },       // si bemol con séptima mayor
  FA:  { b: 33, col: [57, 60, 65, 69], arp: [57, 60, 65, 69, 72] },       // fa sobre la
  Bb6: { b: 34, col: [55, 58, 62, 65], arp: [58, 62, 65, 67, 70] },       // si bemol con sexta
  Cs:  { b: 36, col: [55, 60, 65, 67], arp: [60, 65, 67, 72, 77] },       // do suspendido
  C:   { b: 36, col: [55, 60, 64, 67], arp: [60, 64, 67, 72, 76] },       // do
};
const RES_P = ['F', 'CE', 'Dm', 'Bb', 'FA', 'Bb6', 'Cs', 'C'];
const RES_M = [
  [[0, 72, 4], [4, 77, 4], [8, 81, 8]], [[0, 79, 6], [6, 76, 2], [8, 79, 8]], [[0, 77, 4], [4, 81, 4], [8, 84, 8]], [[0, 82, 6], [6, 81, 2], [8, 77, 8]],
  [[0, 72, 4], [4, 77, 4], [8, 81, 4], [12, 84, 4]], [[0, 86, 6], [6, 84, 2], [8, 82, 4], [12, 79, 4]], [[0, 77, 8], [8, 79, 8]], [[0, 76, 4], [4, 79, 11]],
];
const RESULTADO = {
  bpm: 92, swing: 0, nivel: 0.95, acordes: RES_AC,
  instr: {
    bajo: { ondas: [['triangle', 0, 0.8], ['sine', 0, 0.7], ['sawtooth', 0, 0.15]], q: 1.5, base: 220, pico: 900, caidaF: 0.15, a: 0.008, d: 0.2, s: 0.8, r: 0.06, nivel: 0.25 },
    arp: { ondas: [['triangle', 0, 0.7], ['sawtooth', 1200, 0.18]], q: 1, base: 1100, pico: 6000, caidaF: 0.09, a: 0.003, d: 0.12, s: 0.25, r: 0.12, nivel: 0.46, eco: 0.45, sala: 0.4, pan: -0.25 },
    sol: { ondas: [['sine', 0, 0.9], ['sine', 1200, 0.3], ['triangle', 1902, 0.1]], q: 0.7, base: 3000, pico: 7000, caidaF: 0.25, a: 0.004, d: 0.35, s: 0.35, r: 0.25, nivel: 0.42, eco: 0.35, sala: 0.6, pan: 0.12 },
    col: { corte: 2300, desafina: 6, a: 0.3, r: 0.5, nivel: 0.13, sala: 0.6 },
    bat: { bombo: 0.4, bomboHz: [130, 46], bomboCae: 0.1, caja: 0.45, palmada: 0.6, charles: 0.36, timbal: 0.3 },
    ecoPasos: 3, bombeo: 0.25,
  },
  secciones: {
    R1: { ac: RES_P, col: 1, arp: 'ocho', bajo: 'redonda', bombo: [_, _, _, _, 'k13', 'k13', 'k13', 'k13'], charles: [_, _, _, _, 'hContra', 'hContra', 'hContra', 'hContra'] },
    R2: { ac: RES_P, col: 1, arp: 'ocho', sol: RES_M, bajo: 'blancas', bombo: 'k13', palmada: 'c24', charles: 'h8' },
    R3: { ac: RES_P, col: 1, arp: 'A', arpV: 0.8, sol: RES_M, solOct: 0, bajo: 'andar', bombo: 'k13', palmada: 'c24', charles: 'h8', timbal: [_, _, _, 'tSinc', _, _, _, 'tSinc2'] },
  },
  orden: ['R1', 'R2', 'R3'], desde: 1,
};
// ---------- «carrera»: mi menor con color frigio, 132 pulsos por minuto; tensa y discreta, sin melodía que distraiga
const CAR_AC = {
  Em: { b: 40, col: [52, 55, 59, 66], arp: [64, 67, 71, 74, 78] },        // mi menor con novena
  C:  { b: 36, col: [52, 55, 59, 64], arp: [60, 64, 67, 71, 76] },        // do con séptima mayor
  D:  { b: 38, col: [54, 57, 62, 64], arp: [62, 64, 69, 74, 78] },        // re suspendido
  F:  { b: 41, col: [52, 57, 60, 65], arp: [65, 69, 72, 76, 71] },        // fa (el segundo grado rebajado: la tensión)
};
const CAR_P1 = ['Em', 'Em', 'Em', 'Em', 'C', 'C', 'D', 'D'], CAR_P2 = ['Em', 'Em', 'F', 'F', 'Em', 'Em', 'D', 'D'];
const CAR_M = [[[0, 76, 3], [3, 79, 3], [6, 78, 6]], [], [[0, 76, 3], [3, 81, 3], [6, 79, 6]], [], [[0, 76, 3], [3, 79, 3], [6, 78, 6]], [], [[0, 74, 3], [3, 78, 3], [6, 81, 8]], []];
const CARRERA = {
  bpm: 132, swing: 0, nivel: 1, acordes: CAR_AC,
  instr: {
    bajo: { ondas: [['sawtooth', 0, 0.6], ['square', -7, 0.3], ['sine', 0, 0.5]], q: 6, base: 150, pico: 1300, caidaF: 0.06, a: 0.003, d: 0.06, s: 0.55, r: 0.02, nivel: 0.27 },
    arp: { ondas: [['square', 0, 0.4], ['sawtooth', 9, 0.3]], q: 3, base: 700, pico: 3200, caidaF: 0.04, a: 0.002, d: 0.05, s: 0.2, r: 0.04, nivel: 0.36, eco: 0.6, sala: 0.3, pan: 0.25 },
    sol: { ondas: [['sawtooth', -5, 0.5], ['sawtooth', 5, 0.5]], q: 2, base: 900, pico: 2600, caidaF: 0.12, a: 0.006, d: 0.1, s: 0.5, r: 0.08, nivel: 0.24, eco: 0.5, sala: 0.4, pan: -0.15 },
    col: { corte: 1100, desafina: 9, a: 0.4, r: 0.5, nivel: 0.1, sala: 0.5 },
    bat: { bombo: 0.5, bomboHz: [140, 44], bomboCae: 0.075, caja: 0.55, palmada: 0.5, charles: 0.34, timbal: 0.45, charlesHz: 8500 },
    ecoPasos: 3, bombeo: 0.4,
  },
  secciones: {
    T1: { ac: CAR_P1, bajo: 'pulso', bombo: 'k4', charles: 'hTic', timbal: [_, _, _, 'tSinc', _, _, _, 'tSinc2'] },
    T2: { ac: CAR_P1, col: 1, arp: 'gotas', bajo: 'pulso', bombo: 'k4', charles: 'h16', timbal: 'tSinc', palmada: [_, 'c4', _, 'c4', _, 'c4', _, 'c4'] },
    T3: { ac: CAR_P2, col: 1, arp: 'C', arpV: 0.7, bajo: 'redonda', charles: [_, _, 'hContra', 'hContra', 'h8', 'h8', 'h16', 'h16'], bombo: [_, _, _, _, _, _, 'kMedio', 'kSube'], caja: [_, _, _, _, _, _, _, 'redoble'], abre: [400, 1100] },
    T4: { ac: CAR_P2, col: 1, arp: 'gotas', sol: CAR_M, bajo: 'galope', bombo: 'k4s', charles: 'h16b', palmada: 'c24', timbal: 'tSinc2' },
  },
  orden: ['T1', 'T2', 'T3', 'T4'], desde: 0,
};
export const PIEZAS = { menu: MENU, resultado: RESULTADO, carrera: CARRERA };

// ---- una pieza sonando: sus instrumentos y su secuenciador ------------------------------------------------------
class Pista {
  constructor(ctx, com, def, salida, sala) {
    this.ctx = ctx; this.def = def;
    const I = def.instr, os = this.os = [];
    this.fundido = gan(ctx, 0); this.fundido.connect(salida);
    const mez = gan(ctx, def.nivel); mez.connect(this.fundido);
    this.envSala = gan(ctx, 0); this.envSala.connect(sala);                     // el envío a la sala se funde con la pieza
    // lo que «bombea» con el bombo (bajo, colchón y arpegio se agachan un instante en cada golpe)
    this.bombeo = gan(ctx, 1); this.bombeo.connect(mez);
    // eco a corcheas con puntillo, rebotando de un lado a otro: a la izquierda las repeticiones impares y a la
    // derecha las pares. Un solo retardo realimentado (de dos tiempos de eco) y dos retardos sin realimentar; con dos
    // retardos en el mismo lazo, el orden en que el navegador los procesa no está garantizado.
    const T = 60 / def.bpm / 4, tE = T * I.ecoPasos, rea = 0.42;
    const pre = ctx.createDelay(1.5), lazo = ctx.createDelay(3), der = ctx.createDelay(1.5), suma = gan(ctx, 1), fb = gan(ctx, rea * rea), gDer = gan(ctx, rea), lp = filtro(ctx, 'lowpass', 3400, 0.5);
    const pI = paneo(ctx), pD = paneo(ctx);
    pI.pan.a(-0.6, 0, 0.01); pD.pan.a(0.6, 0, 0.01);
    pre.delayTime.value = der.delayTime.value = tE; lazo.delayTime.value = tE * 2;
    this.envEco = gan(ctx, 1);
    this.envEco.connect(lp).connect(pre).connect(suma); suma.connect(lazo).connect(fb).connect(suma);
    suma.connect(pI.nodo).connect(mez); suma.connect(der).connect(gDer).connect(pD.nodo).connect(mez);
    const cuelga = (ins, o, destino) => {
      let n = ins.sal;
      if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = o.pan; n.connect(p); n = p; }
      n.connect(destino);
      if (o.eco) n.connect(gan(ctx, o.eco)).connect(this.envEco);
      if (o.sala) n.connect(gan(ctx, o.sala)).connect(this.envSala);
    };
    this.bajo = new Mono(ctx, I.bajo, os); cuelga(this.bajo, I.bajo, this.bombeo);
    this.arp = new Mono(ctx, I.arp, os); cuelga(this.arp, I.arp, this.bombeo);
    this.sol = new Mono(ctx, I.sol, os); cuelga(this.sol, I.sol, mez);
    this.col = new Colchon(ctx, I.col, os); cuelga(this.col, I.col, this.bombeo);
    this.bat = new Bateria(ctx, com, I.bat, os); this.bat.sal.connect(mez);
    this.bat.sal.connect(gan(ctx, 0.06)).connect(this.envSala);
    this.T = T; this.n = 0; this.tSig = 0; this.rnd = azar(2024); this.acordePrev = null; this.mez = mez;
  }
  arranca(t, entrada = 0.5) {
    this.n = 0; this.tSig = t;
    for (const g of [this.fundido.gain, this.envSala.gain]) { g.setValueAtTime(0, t); g.linearRampToValueAtTime(1, t + entrada); }
  }
  funde(t, tau) {
    for (const g of [this.fundido.gain, this.envSala.gain]) { g.cancelScheduledValues(t); g.setTargetAtTime(0, t, tau); }
  }
  // programa todo lo que cae antes de `hasta`
  tic(hasta) {
    let tope = 64;                                           // si el reloj dio un salto, no intentes ponerte al día de golpe
    while (this.tSig < hasta && tope-- > 0) {
      const paso = this.n % 16;
      this.programa(this.n, this.tSig + (paso & 1 ? this.def.swing * this.T : 0));
      this.n++; this.tSig += this.T;
    }
    if (tope <= 0) this.tSig = hasta;
  }
  programa(n, t) {
    const d = this.def, T = this.T, paso = n % 16, orden = d.orden;
    let c = Math.floor(n / 16), vuelta = 0;
    const total = orden.length * 8;
    if (c >= total) { const lazo = (orden.length - d.desde) * 8; vuelta = 1 + Math.floor((c - total) / lazo); c = d.desde * 8 + (c - total) % lazo; }
    const sec = d.secciones[orden[Math.floor(c / 8)]], compas = c % 8, ac = d.acordes[sec.ac[compas]];
    const pat = (capa) => { const p = sec[capa]; if (!p) return '.'; const s = Array.isArray(p) ? p[compas] : p; return s ? BAT[s][paso] : '.'; };
    const hum = () => 0.92 + 0.08 * this.rnd();              // nadie toca todas las notas igual de fuerte
    // batería
    let ch = pat('bombo');
    if (ch !== '.') {
      this.bat.bombo(t, ch === 'X' ? 1 : 0.85);
      const b = this.bombeo.gain; b.setTargetAtTime(1 - d.instr.bombeo, t, 0.004); b.setTargetAtTime(1, t + 0.03, 0.07);
    }
    ch = pat('caja'); if (ch !== '.') this.bat.caja(t, (ch === 'X' ? 1 : 0.5 + 0.03 * paso) * hum());
    ch = pat('palmada'); if (ch !== '.') this.bat.palmada(t, (ch === 'X' ? 1 : 0.6) * hum());
    ch = pat('charles'); if (ch !== '.') this.bat.charles(t, (ch === 'X' ? 1 : ch === 'o' ? 0.9 : 0.6) * hum(), ch === 'o');
    ch = pat('timbal'); if (ch !== '.') this.bat.timbal(t, hum(), midi(ac.b + 12) * (paso > 8 ? 0.75 : 1));
    // colchón: un acorde por compás
    if (paso === 0) {
      if (sec.col) this.col.acorde(t, ac.col, T * 16, 1);
      if (sec.abre && compas === 0) { this.col.abre(t, sec.abre[0], 0.05); this.col.abre(t + T * 16, sec.abre[1], T * 16 * 3); }
    }
    // bajo
    const pb = sec.bajo && (Array.isArray(sec.bajo) ? sec.bajo[compas] : sec.bajo);
    if (pb) for (const [p, st, dur, v] of BAJ[pb]) if (p === paso) this.bajo.nota(t, ac.b + st, dur * T, v * hum());
    // arpegio (en cada vuelta del bucle cambia de dibujo para no repetirse igual)
    if (sec.arp) {
      const dib = ARP[sec.arp], i = dib[(paso + (vuelta % 2 ? 4 : 0)) % 16];
      if (i >= 0) this.arp.nota(t, ac.arp[i] + (sec.arpOct || 0), T * 0.9, ACENTO[paso] * (sec.arpV || 1) * hum());
    }
    // solista
    if (sec.sol) for (const [p, nota, dur] of sec.sol[compas]) if (p === paso) this.sol.nota(t, nota + (sec.solOct || 0), dur * T * 0.92, 0.85 + 0.15 * this.rnd());
  }
  destruye() {
    for (const o of this.os) { try { o.stop(); } catch (_) {} o.disconnect(); }
    this.bat.suelta();
    for (const n of [this.fundido, this.envSala, this.envEco, this.bombeo, this.mez]) { try { n.disconnect(); } catch (_) {} }
  }
}

// ---- la música del juego ---------------------------------------------------------------------------------------
export class Musica {
  constructor(ctx, com, salida) {
    this.ctx = ctx; this.com = com; this.salida = salida;
    // sala: una reverberación para todas las piezas
    const conv = ctx.createConvolver(); conv.buffer = impulsoSala(ctx, 1.9, 5);
    this.sala = gan(ctx, 0.5); this.sala.connect(conv).connect(salida);
    this.actual = null; this.viejas = []; this.nombre = null;
  }
  // cambia de pieza (o la quita con null) con fundidos de alrededor de un segundo
  pon(nombre, t, nivel = 1) {
    if (!PIEZAS[nombre]) nombre = null;
    if (nombre === this.nombre) return;
    this.nombre = nombre;
    const habia = !!this.actual;
    if (this.actual) { this.actual.funde(t, 0.28); this.viejas.push({ p: this.actual, fin: t + 1.6 }); this.actual = null; }
    if (nombre) {
      this.actual = new Pista(this.ctx, this.com, PIEZAS[nombre], this.salida, this.sala);
      this.actual.mez.gain.value = PIEZAS[nombre].nivel * nivel;
      this.actual.arranca(t + (habia ? 0.45 : 0.06), habia ? 0.9 : 0.4);
    }
  }
  // nivel propio de una pieza (la de carrera va más baja y se ajusta en vivo); solo si es la que suena
  nivel(nombre, v, t) { if (this.actual && this.nombre === nombre) this.actual.mez.gain.setTargetAtTime(PIEZAS[nombre].nivel * v, t, 0.1); }
  tic(t, antelacion) {
    if (this.actual) this.actual.tic(t + antelacion);
    if (this.viejas.length) this.viejas = this.viejas.filter((v) => { if (v.fin > t) return true; v.p.destruye(); return false; });
  }
  destruye() { if (this.actual) this.actual.destruye(); for (const v of this.viejas) v.p.destruye(); this.actual = null; this.viejas = []; this.nombre = null; }
}
