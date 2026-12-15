// Sonido de Gava Circuit · lo que no es motor: neumáticos (chirrido y rodadura según el suelo), viento, aterrizajes
// y bordillos, roce contra el muro y golpes según contra qué se choca. Las voces continuas se crean una vez y solo
// se les mueven los parámetros; los golpes son disparos sueltos (unos pocos nodos que mueren al acabar).
// Los derrapes, los golpes, los cristales y las piezas sueltas son grabaciones (audio/muestras.js) cuando ya están
// cargadas; mientras no, o si no se han podido cargar, se sintetizan. De cada golpe se sintetiza siempre el mazazo grave
// (las grabaciones no bajan tanto) y lo que resuena de aquello contra lo que se choca.
import { clamp, lerp, paso, Par, azar, bucle, paneo, espacial, curvaSaturar } from './util.js';
import { efecto } from './muestras.js';

const filtro = (ctx, tipo, f, q) => { const b = ctx.createBiquadFilter(); b.type = tipo; b.frequency.value = f; if (q !== undefined) b.Q.value = q; return b; };
const gan = (ctx, v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };

// Chirrido de neumático: no es un pitido, es goma que agarra y suelta. Dos bandas de ruido muy estrechas (un tono
// que tiembla solo) a frecuencias que no casan entre sí, saturadas para sacar armónicos, más el raspado de fondo.
// En un derrape largo no puede ser un tono fijo: la goma va a tirones (la amplitud tiembla, irregular, más cuanto más
// derrapa), debajo ruge la goma arrastrada (una banda grave que crece con lo cruzado que va el coche) y, pasado el
// primer segundo y medio, el chillido agudo se calma un poco y manda ese rugido.
// Con las grabaciones cargadas, en su lugar suenan dos bucles de derrapes de verdad (goma que chilla y goma que se
// arrastra) y, en la tierra, uno de coche cruzado sobre grava: la mezcla, la velocidad a la que se leen y los tirones
// siguen al derrape igual que en la síntesis.
class Chirrido {
  constructor(ctx, com, salida, semilla) {
    this.ctx = ctx; this.com = com; this.m = null;
    this.b1 = filtro(ctx, 'bandpass', 1000, 24); this.b2 = filtro(ctx, 'bandpass', 1500, 17);
    const g1 = gan(ctx, 1), g2 = gan(ctx, 0.7);
    this.emp = gan(ctx, 0);
    const sat = ctx.createWaveShaper(); sat.curve = curvaSaturar(2.2, 1025, 0.15);
    const hp = filtro(ctx, 'highpass', 600, 0.7);
    this.b3 = filtro(ctx, 'bandpass', 2300, 0.7); this.gRas = gan(ctx, 0);
    this.g = gan(ctx, 0); this.pan = paneo(ctx);
    com.blanco.connect(this.b1).connect(g1).connect(this.emp); com.blanco.connect(this.b2).connect(g2).connect(this.emp);
    this.emp.connect(sat).connect(hp).connect(this.g);
    com.rosa.connect(this.b3).connect(this.gRas).connect(this.g);
    this.g.connect(this.pan.nodo).connect(salida);
    // el tono baila: una deriva lenta y un temblor rápido
    const w1 = gan(ctx, 70), w2 = gan(ctx, 105), w3 = gan(ctx, 22);
    com.lenta.connect(w1).connect(this.b1.frequency); com.lenta.connect(w2).connect(this.b2.frequency);
    com.rapida.connect(w3); w3.connect(this.b1.frequency); w3.connect(this.b2.frequency);
    // los tirones de la goma: los dos ruidos de control mueven la ganancia del chillido (la profundidad la pone pon())
    this.wT = gan(ctx, 0); this.wL = gan(ctx, 0);
    com.rapida.connect(this.wT).connect(this.emp.gain); com.lenta.connect(this.wL).connect(this.emp.gain);
    // goma arrastrada: ruido rosa en una banda grave y ancha, algo saturado, que tiembla con los mismos tirones
    this.bA = filtro(ctx, 'bandpass', 420, 1.1); this.bA2 = filtro(ctx, 'lowpass', 1400, 0.7);
    this.gA = gan(ctx, 0); this.wA = gan(ctx, 0);
    const satA = ctx.createWaveShaper(); satA.curve = curvaSaturar(1.6, 513, 0.1);
    com.rosa.connect(this.bA).connect(this.bA2).connect(this.gA).connect(satA).connect(this.g);
    com.rapida.connect(this.wA).connect(this.gA.gain);
    this.p = { f1: new Par(this.b1.frequency, 1000), f2: new Par(this.b2.frequency, 1500), emp: new Par(this.emp.gain, 0), ras: new Par(this.gRas.gain, 0), g: new Par(this.g.gain, 0),
      wT: new Par(this.wT.gain, 0), wL: new Par(this.wL.gain, 0), fA: new Par(this.bA.frequency, 420), gA: new Par(this.gA.gain, 0), wA: new Par(this.wA.gain, 0) };
    this.nivel = 0; this.largo = 0;
  }
  // derrape 0..1, kmh, agarre del suelo al chirrido (asfalto 1, tierra casi 0), ganancia y paneo espaciales;
  // cruce: lo que va cruzado el coche (rad, sin signo; si no viene, se deduce del derrape) · dt: para medir lo que dura
  pon(t, derrape, kmh, chilla, ganancia, pan, cruce, dt = 0.016) {
    if (!this.m) this.ponMuestras(t);
    const p = this.p, a = paso(0.14, 0.8, derrape) * paso(4, 22, kmh);
    this.nivel = a * ganancia;
    this.largo = a > 0.3 ? Math.min(4, this.largo + dt) : Math.max(0, this.largo - dt * 3);
    const m = this.m;
    if (m) m.tierra += ((chilla < 0.5 ? 1 : 0) - m.tierra) * Math.min(1, dt * 10);
    if (a <= 0 && p.g.v === 0 && (!m || m.p.g.v === 0)) return;
    const ang = clamp(cruce === undefined ? derrape * 0.3 : cruce / 0.45, 0, 1), calma = 1 - 0.32 * paso(1.2, 3, this.largo);
    if (m) {
      // al empezar a deslizar, la goma chilla; cuanto más cruzado y más largo, más se arrastra. Va más aguda cuanto más
      // deprisa se desliza y baja un poco cuando el coche se atraviesa
      const q = m.p, w = m.tierra, v = Math.min(kmh, 160) / 160, agudo = Math.pow(a, 1.2) * chilla * calma;
      q.gC.a(0.54 * agudo * (1 - 0.35 * ang) * (1 - w), t, 0.04); q.gA.a(0.56 * a * (0.3 + 0.7 * ang) * (0.35 + 0.65 * paso(10, 60, kmh)) * (0.6 + 0.4 * chilla) * (1 - w), t, 0.05);
      q.gT.a(0.46 * a * w * (0.5 + 0.5 * paso(8, 60, kmh)), t, 0.06);
      const vel = 0.86 + 0.2 * derrape + 0.14 * v - 0.08 * ang;
      q.vC.a(vel, t, 0.08); q.vA.a(0.82 + 0.3 * v + 0.08 * derrape, t, 0.1); q.vT.a(0.85 + 0.3 * v, t, 0.1);
      q.g.a(a > 0 ? 0.82 * ganancia : 0, t, 0.045);
      if (p.g.v !== 0) p.g.a(0, t, 0.06);                    // (la síntesis, si es que estaba sonando, se va)
      this.pan.pan.a(pan, t, 0.05);
      return;
    }
    const f = 820 + 380 * derrape + Math.min(kmh, 160) * 1.6 - 90 * ang;
    p.f1.a(f, t, 0.08); p.f2.a(f * 1.53, t, 0.08);
    const e = 8 * Math.pow(a, 1.3) * chilla * calma;
    p.emp.a(e, t, 0.04);
    p.wT.a(e * (0.28 + 0.3 * ang), t, 0.05); p.wL.a(e * 0.22, t, 0.1);
    p.ras.a(0.5 * Math.pow(a, 0.8) * (0.35 + 0.65 * chilla), t, 0.04);
    const ga = 1.5 * a * (0.25 + 0.75 * ang) * (0.4 + 0.6 * chilla) * paso(15, 70, kmh) * (1.12 - 0.12 * calma);
    p.gA.a(ga, t, 0.05); p.wA.a(ga * 0.45, t, 0.05); p.fA.a(300 + 2.2 * Math.min(kmh, 160) + 140 * derrape, t, 0.1);
    p.g.a(a > 0 ? 0.6 * ganancia : 0, t, 0.05);
    this.pan.pan.a(pan, t, 0.05);
  }
  // los bucles grabados, cuando ya están cargados los tres
  ponMuestras(t) {
    const ctx = this.ctx, E = ['derrape_chilla', 'derrape_arrastra', 'derrape_tierra'].map((n) => efecto(ctx, n));
    if (!E.every(Boolean)) return;
    const g = gan(ctx, 0), nodos = E.map((e) => {
      const s = ctx.createBufferSource(), n = gan(ctx, 0);
      s.buffer = e.buf; s.loop = true; s.loopStart = e.bucle[0]; s.loopEnd = e.bucle[1];
      // (cada bucle con su deriva de velocidad: nunca se repite igual)
      const d = gan(ctx, 0.035); this.com.lenta.connect(d).connect(s.playbackRate);
      const nv = gan(ctx, e.g); s.connect(nv).connect(n).connect(g);
      s.start(t, e.bucle[0] + Math.random() * (e.bucle[1] - e.bucle[0]));
      return { s, n };
    });
    // los tirones de la goma, en proporción a lo que suena
    const tir = gan(ctx, 1), w = gan(ctx, 0.22), w2 = gan(ctx, 0.12);
    this.com.rapida.connect(w).connect(tir.gain); this.com.lenta.connect(w2).connect(tir.gain);
    g.connect(tir).connect(this.pan.nodo);
    const P = (p, v) => new Par(p, v), [C, A, T] = nodos;
    this.m = { tierra: 0, nodos, p: { g: P(g.gain, 0), gC: P(C.n.gain, 0), gA: P(A.n.gain, 0), gT: P(T.n.gain, 0), vC: P(C.s.playbackRate, 1), vA: P(A.s.playbackRate, 1), vT: P(T.s.playbackRate, 1) } };
  }
  calla(t) { const p = this.p; if (this.m) this.m.p.g.a(0, t, 0.05); p.g.a(0, t, 0.05); p.emp.a(0, t, 0.05); p.ras.a(0, t, 0.05); p.gA.a(0, t, 0.05); p.wT.a(0, t, 0.05); p.wL.a(0, t, 0.05); p.wA.a(0, t, 0.05); this.nivel = 0; this.largo = 0; }
}

// contra qué se choca: sordo = golpe grave [fuerza, Hz de inicio, Hz final] · crujido = ruido filtrado [fuerza, Hz
// con golpe flojo, Hz con golpe fuerte, caída en s] · grano = chapa que se arruga · modos = resonancias [Hz, caída
// en s] del objeto golpeado · hojas · cristal
// graba = la grabación en lugar de crujido, grano y traqueteo: [familia o null (la de la fuerza del golpe), nivel, Hz de
// corte con golpe flojo, Hz con golpe fuerte]
const MAT = {
  obra:     { sordo: [1.0, 95, 42], crujido: [0.9, 500, 2800, 0.11], grano: 0.35, graba: [null, 1, 2200, 9000] },
  valla:    { sordo: [0.5, 120, 60], crujido: [0.6, 1200, 5000, 0.08], grano: 0.5, modos: [[410, 0.2], [1130, 0.28], [1870, 0.22], [3150, 0.16]], nModos: 0.5, traqueteo: 1, graba: ['metal', 0.75, 4500, 14000] },
  chapa:    { sordo: [0.7, 110, 50], crujido: [0.8, 700, 3600, 0.1], grano: 0.4, modos: [[230, 0.32], [545, 0.42], [960, 0.28], [1710, 0.2]], nModos: 0.55, graba: ['metal', 1, 3500, 13000] },
  seto:     { sordo: [0.25, 80, 45], hojas: 1 },
  plastico: { sordo: [0.9, 190, 85], crujido: [0.35, 400, 1500, 0.06], modos: [[165, 0.07], [290, 0.05], [610, 0.03]], nModos: 0.9, graba: [null, 0.5, 900, 2600] },
  arbol:    { sordo: [1.0, 140, 55], crujido: [0.6, 350, 1800, 0.07], modos: [[205, 0.05], [470, 0.035]], nModos: 0.8, hojas: 0.45, graba: [null, 0.85, 1100, 4200] },
  poste:    { sordo: [0.6, 120, 60], crujido: [0.6, 800, 3200, 0.07], grano: 0.3, modos: [[385, 0.65], [1065, 0.5], [2090, 0.36], [3460, 0.22]], nModos: 0.6, graba: ['metal', 0.9, 3000, 11000] },
  coche:    { sordo: [1.0, 100, 40], crujido: [1.0, 500, 4000, 0.14], grano: 0.7, modos: [[118, 0.12], [262, 0.1], [640, 0.06]], nModos: 0.7, cristal: 1, graba: [null, 1.1, 2800, 14000] },
};
const material = (tipo) => (tipo >= 20 ? MAT.coche : tipo === 11 ? MAT.poste : tipo === 10 ? MAT.arbol : tipo === 5 ? MAT.plastico : tipo === 4 ? MAT.seto : tipo === 3 ? MAT.chapa : tipo === 2 ? MAT.valla : MAT.obra);

export class Entorno {
  constructor(ctx, com, salida) {
    this.ctx = ctx; this.com = com; this.salida = salida;
    this.rnd = azar(31);
    this.e = { gan: 1, pan: 0, doppler: 1, d: 0, frente: 1 };
    this.oy = { x: 0, y: 0, z: 0, fx: 1, fz: 0, vx: 0, vz: 0 }; this.hayOy = false;
    // chirrido del jugador (el de los rivales se crea cuando hace falta)
    this.chi = new Chirrido(ctx, com, salida); this.chiR = null;
    // rodadura sobre asfalto: siseo grave que sube con la velocidad
    this.lpRod = filtro(ctx, 'lowpass', 200, 0.6); this.gRod = gan(ctx);
    com.rosa.connect(this.lpRod).connect(this.gRod).connect(salida);
    // grava: el crepitar en bucle, más deprisa cuanto más se corre
    this.fGra = bucle(ctx, com.gravaBuf, 0.7);
    this.bpGra = filtro(ctx, 'bandpass', 1500, 0.45); this.gGra = gan(ctx);
    this.lpTie = filtro(ctx, 'lowpass', 500, 0.7); this.gTie = gan(ctx);
    this.fGra.connect(this.bpGra).connect(this.gGra).connect(salida);
    com.rosa.connect(this.lpTie).connect(this.gTie).connect(salida);                         // el rumor sordo de la tierra
    // viento: banda ancha que sube de tono y de fuerza con la velocidad, con rachas
    this.bpVie = filtro(ctx, 'bandpass', 400, 0.55); this.gVie = gan(ctx);
    const racha = gan(ctx, 0); this.racha = racha;
    com.rosa.connect(this.bpVie).connect(this.gVie).connect(salida);
    com.lenta.connect(racha).connect(this.gVie.gain);
    // roce contra el muro: chapa raspando (ruido en banda + crepitar), saturado
    this.fRoc = bucle(ctx, com.gravaBuf, 1.9, 1.3);
    const bpRoc = filtro(ctx, 'bandpass', 1900, 1.1), hpRoc = filtro(ctx, 'highpass', 500, 0.7), mezRoc = gan(ctx, 1);
    this.gRoc = gan(ctx);
    com.blanco.connect(bpRoc).connect(mezRoc); this.fRoc.connect(hpRoc); hpRoc.connect(gan(ctx, 2.2)).connect(mezRoc);
    mezRoc.connect(this.gRoc).connect(salida);
    const P = (p, v) => new Par(p, v);
    this.p = {
      lpRod: P(this.lpRod.frequency, 200), gRod: P(this.gRod.gain, 0), vGra: P(this.fGra.playbackRate, 1), gGra: P(this.gGra.gain, 0), gTie: P(this.gTie.gain, 0),
      bpVie: P(this.bpVie.frequency, 400), gVie: P(this.gVie.gain, 0), racha: P(racha.gain, 0), gRoc: P(this.gRoc.gain, 0),
    };
    this.frena = 0; this.ult = {}; this.tierra = 0; this.acera = 0; this.ruedas = 4; this.suelo = 0; this.tAire = 0; this.tBordillo = -9; this.tGolpe = -9; this.vGolpe = 0;
    this.roceObj = 0; this.roceT = -9; this.yPrev = null; this.vy = 0;
  }
  frame(t, dt, oy, coches) {
    const p = this.p;
    this.oy = oy; this.hayOy = true;
    let yo = null, rival = null, mejor = 0.02;
    for (let i = 0; i < coches.length; i++) {
      const c = coches[i];
      if (c.yo && !yo) { yo = c; continue; }
      // el rival que más se oye derrapar
      if (c.derrape > 0.14 && c.ruedas > 0 && c.suelo !== 2) {
        const e = espacial(oy, c.x, c.y, c.z, c.vx, c.vz, 90, this.e), n = paso(0.14, 0.8, c.derrape) * e.gan;
        if (n > mejor) { mejor = n; rival = c; }
      }
    }
    if (rival) {
      if (!this.chiR) this.chiR = new Chirrido(this.ctx, this.com, this.salida);
      const e = espacial(oy, rival.x, rival.y, rival.z, rival.vx, rival.vz, 90, this.e);
      this.chiR.pon(t, rival.derrape, rival.kmh, rival.suelo === 1 ? 0.8 : 1, e.gan * 0.9, e.pan);
    } else if (this.chiR && (this.chiR.p.g.v !== 0 || (this.chiR.m && this.chiR.m.p.g.v !== 0))) this.chiR.calla(t);
    if (!yo) { this.callaContinuos(t); this.ruedas = 4; this.tAire = 0; this.yPrev = null; return; }

    const kmh = Math.abs(yo.kmh || 0), v = kmh / 3.6, enSuelo = yo.ruedas > 0, apoyo = clamp(yo.ruedas / 3, 0, 1);
    // el coche propio también se aleja de la cámara en las repeticiones
    const e = espacial(oy, yo.x, yo.y, yo.z, yo.vx, yo.vz, 140, this.e), k = paso(14, 32, e.d), cerca = Math.min(1, e.gan / 0.618), pan = e.pan * k;
    // suelo: se funde de uno a otro en un instante, no de golpe
    this.tierra += ((yo.suelo === 2 ? 1 : 0) - this.tierra) * Math.min(1, dt * 12);
    this.acera += ((yo.suelo === 1 ? 1 : 0) - this.acera) * Math.min(1, dt * 12);
    const tie = this.tierra, ace = this.acera;
    // frenada a fondo: las gomas van al límite y se quejan, aunque el coche no deslice (solo con las grabaciones)
    this.frena += ((enSuelo && kmh > 12 ? clamp(((yo.freno || 0) - 0.55) / 0.45, 0, 1) : 0) - this.frena) * Math.min(1, dt * 9);
    const des = enSuelo ? yo.derrape || 0 : 0, queja = this.chi.m ? 0.4 * this.frena * paso(12, 70, kmh) * (1 - 0.7 * tie) : 0;
    this.chi.pon(t, Math.max(des, queja), kmh, (1 - 0.95 * tie) * (1 - 0.25 * ace), cerca, pan, yo.cruce, dt);
    // rodadura
    const rod = Math.pow(clamp(kmh / 200, 0, 1), 0.75) * apoyo;
    p.lpRod.a(140 + 6.5 * kmh + 500 * ace, t, 0.1);
    p.gRod.a(0.52 * rod * (1 - 0.6 * tie) * (1 + 0.5 * ace) * cerca, t, 0.06);
    const der = enSuelo ? clamp(yo.derrape || 0, 0, 1) : 0;
    p.vGra.a(0.55 + kmh / 110 + 0.5 * der, t, 0.1);
    p.gGra.a((2.2 * tie * (paso(1, 40, kmh) * 0.6 + 0.8 * der * paso(2, 15, kmh)) + 0.2 * ace * paso(3, 40, kmh)) * apoyo * cerca, t, 0.05);
    p.gTie.a(0.3 * tie * paso(1, 60, kmh) * apoyo * cerca, t, 0.06);
    // viento (lo oye la cámara: va con la velocidad del coche, que es la suya)
    const vie = Math.pow(clamp(kmh / 280, 0, 1), 1.9);
    p.bpVie.a(280 + 4.2 * kmh, t, 0.15); p.gVie.a(0.75 * vie * (1 - 0.6 * k), t, 0.1); p.racha.a(0.22 * vie, t, 0.1);

    // aterrizaje: las ruedas vuelven al suelo (más fuerte cuanto más tiempo en el aire y más deprisa se caía)
    if (this.yPrev !== null && dt > 0) this.vy += ((yo.y - this.yPrev) / dt - this.vy) * Math.min(1, dt * 20);
    this.yPrev = yo.y;
    if (yo.ruedas === 0) this.tAire += dt;
    else {
      if (this.ruedas === 0 && this.tAire > 0.07) this.aterriza(t, clamp(Math.max(this.tAire / 0.7, -this.vy / 5), 0.2, 1) * cerca, pan);
      this.tAire = 0;
    }
    // bordillo: se sube a la acera (o se baja de ella)
    if (yo.suelo !== this.suelo) {
      const sube = yo.suelo === 1, baja = this.suelo === 1;
      if ((sube || baja) && enSuelo && kmh > 4 && t - this.tBordillo > 0.22) { this.tBordillo = t; this.bordillo(t, (sube ? 1 : 0.55) * paso(4, 70, kmh) * cerca, v, pan); }
      this.suelo = yo.suelo;
    }
    this.ruedas = yo.ruedas;
    // roce: si dejan de llamarlo, se apaga solo
    if (t - this.roceT > 0.12) this.roceObj = 0;
    p.gRoc.a(0.6 * Math.pow(this.roceObj, 0.8) * (0.5 + 0.5 * paso(5, 90, kmh)) * cerca, t, 0.04);
  }
  roce(t, i) { this.roceObj = clamp(i || 0, 0, 1); this.roceT = t; }
  callaContinuos(t) {
    const p = this.p;
    this.chi.calla(t);
    p.gRod.a(0, t, 0.06); p.gGra.a(0, t, 0.06); p.gTie.a(0, t, 0.06); p.gVie.a(0, t, 0.1); p.racha.a(0, t, 0.1); p.gRoc.a(0, t, 0.05);
  }
  silencio(t) { this.callaContinuos(t); if (this.chiR) this.chiR.calla(t); this.roceObj = 0; this.ruedas = 4; this.tAire = 0; this.yPrev = null; this.suelo = 0; }

  // ---- disparos -----------------------------------------------------------------------------------------------
  // salida propia para un disparo: ganancia + paneo. Cuando acaba la última de sus fuentes, se desconecta sola.
  disparo(t, nivel, pan) {
    const ctx = this.ctx, g = gan(ctx, nivel);
    let fin = g;
    if (pan && ctx.createStereoPanner) { const pn = ctx.createStereoPanner(); pn.pan.value = clamp(pan, -1, 1); g.connect(pn); fin = pn; }
    fin.connect(this.salida);
    g.fin = fin; g.tFin = 0; g.ultima = null;
    return g;
  }
  fuente(s, destino, tFin) {                                 // apunta la fuente que acaba más tarde
    if (tFin > destino.tFin) {
      if (destino.ultima) destino.ultima.onended = null;
      destino.tFin = tFin; destino.ultima = s;
      s.onended = () => { try { destino.fin.disconnect(); } catch (_) {} };
    }
  }
  seno(t, a, f0, f1, caida, destino, ataque = 0.003) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = gan(ctx, 0), tFin = t + ataque + caida * 7;
    o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + caida * 1.5);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + ataque); g.gain.setTargetAtTime(0, t + ataque, caida);
    o.connect(g).connect(destino); o.start(t); o.stop(tFin);
    this.fuente(o, destino, tFin);
  }
  // trozo de un búfer (ruido o crepitar) filtrado, con ataque seco y caída exponencial
  soplo(t, buf, a, tipo, f, q, caida, destino, velocidad = 1, ataque = 0.002) {
    const ctx = this.ctx, s = ctx.createBufferSource(), b = filtro(ctx, tipo, f, q), g = gan(ctx, 0), tFin = t + ataque + caida * 7;
    s.buffer = buf; s.loop = true; s.playbackRate.value = velocidad;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(a, t + ataque); g.gain.setTargetAtTime(0, t + ataque, caida);
    s.connect(b).connect(g).connect(destino);
    s.start(t, this.rnd() * (buf.duration - 0.1)); s.stop(tFin);
    this.fuente(s, destino, tFin);
  }
  // una de las grabaciones de una familia (nombre_1, nombre_2…), sin repetir la última; null si no están cargadas
  variante(familia) {
    let n = 0; while (n < 4 && efecto(this.ctx, `${familia}_${n + 1}`)) n++;
    if (!n) return null;
    let i = Math.floor(this.rnd() * n); if (n > 1 && i === this.ult[familia]) i = (i + 1) % n;
    this.ult[familia] = i;
    return efecto(this.ctx, `${familia}_${i + 1}`);
  }
  // toca una grabación (sus 60 ms más fuertes quedan con valor eficaz `a`) a la velocidad dada, con un corte de agudos
  toca(t, e, a, corte, destino, velocidad = 1) {
    if (!e || a <= 0) return;
    const ctx = this.ctx, s = ctx.createBufferSource(), b = filtro(ctx, 'lowpass', Math.min(corte, ctx.sampleRate * 0.45), 0.5), g = gan(ctx, a * e.g), tFin = t + e.buf.duration / velocidad + 0.02;
    s.buffer = e.buf; s.playbackRate.value = velocidad;
    s.connect(b).connect(g).connect(destino);
    s.start(t); s.stop(tFin);
    this.fuente(s, destino, tFin);
  }
  aterriza(t, fuerza, pan) {
    const out = this.disparo(t, 1.6 * fuerza, pan);
    this.seno(t, 1, 92, 36, 0.085, out);
    this.soplo(t, this.com.rosaBuf, 1.3, 'lowpass', 300 + 500 * fuerza, 0.7, 0.05, out);
    this.soplo(t + 0.02, this.com.crepBuf, 0.25 * fuerza, 'bandpass', 1400, 0.6, 0.07, out, 1.4);      // lo que cruje dentro
  }
  bordillo(t, fuerza, v, pan) {
    if (fuerza <= 0.02) return;
    const out = this.disparo(t, 1.1 * fuerza, pan), dt = clamp(2.6 / Math.max(v, 3), 0.03, 0.5);    // eje delantero y, una batalla después, el trasero
    for (let i = 0; i < 2; i++) {
      const ti = t + i * dt, a = i ? 0.8 : 1;
      this.seno(ti, a, 150, 62, 0.035, out);
      this.soplo(ti, this.com.rosaBuf, 0.9 * a, 'bandpass', 700, 0.8, 0.022, out);
    }
  }
  // choque: v en m/s contra un tipo de obstáculo, en (x, y, z)
  golpe(t, v, tipo, x, y, z) {
    if (!(v > 0.3)) return;
    if (t - this.tGolpe < 0.07 && v < this.vGolpe * 1.5) return;                 // una ráfaga de contactos es un solo golpe
    this.tGolpe = t; this.vGolpe = v;
    const m = material(tipo | 0), com = this.com, r = this.rnd;
    let ganancia = 1, pan = 0;
    if (this.hayOy && x !== undefined && z !== undefined) { const e = espacial(this.oy, x, y, z, 0, 0, 130, this.e); ganancia = Math.min(1, e.gan / 0.618); pan = e.pan; }
    if (ganancia < 0.01) return;
    const a = clamp(v / 16, 0, 1), fuerza = 0.16 + 0.84 * Math.pow(a, 0.7), largo = 0.7 + 0.9 * a;
    const out = this.disparo(t, 2.6 * fuerza * ganancia, pan);
    const [nS, fS0, fS1] = m.sordo;
    this.seno(t, nS * (0.5 + 0.5 * a), fS0 * (1 + 0.3 * a), fS1, 0.06 * largo, out);
    // la grabación: de la familia del material o, si no tiene, floja, media o fuerte según el golpe
    const gr = m.graba, e = gr && this.variante(gr[0] || (v < 4 ? 'golpe_flojo' : v < 9.5 ? 'golpe_medio' : 'golpe_fuerte'));
    if (e) {
      this.toca(t, e, gr[1] * 0.64 * (0.45 + 0.55 * Math.pow(a, 0.8)), lerp(gr[2], gr[3], Math.pow(a, 0.8)), out, (1.1 - 0.14 * a) * (0.95 + 0.1 * r()));
      // un choque serio contra metal o contra otro coche lleva también el estropicio
      if (gr[0] && v > 7) this.toca(t, this.variante('golpe_medio'), 0.45 * a, 7000, out, 0.95 + 0.1 * r());
      if (m.cristal && v > 8) this.toca(t + 0.02, this.variante('cristal'), 0.34 * a, 16000, out, 0.95 + 0.12 * r());
    }
    if (m.crujido && !e) {
      const [nC, fFlojo, fFuerte, caida] = m.crujido;
      this.soplo(t, com.blancoBuf, nC * 1.1, 'lowpass', lerp(fFlojo, fFuerte, a), 0.9, caida * largo, out);
    }
    if (m.grano && !e) this.soplo(t + 0.008, com.crepBuf, m.grano * 1.6 * (0.3 + 0.7 * a), 'highpass', 900, 0.7, 0.09 * largo, out, 1.2 + r());
    if (m.modos) for (const [f, caida] of m.modos) { const fm = f * (0.97 + 0.06 * r()); this.seno(t, m.nModos * (0.5 + 0.5 * r()) * 0.3, fm, fm, caida * (0.6 + 0.6 * a), out, 0.002); }
    if (m.traqueteo && !e) for (let i = 1; i <= 3; i++) this.soplo(t + i * (0.05 + 0.03 * r()), com.crepBuf, 0.7 * a / i, 'bandpass', 2600 + 900 * r(), 2, 0.03, out, 2);
    if (m.hojas) {
      this.soplo(t, com.crepBuf, m.hojas * 2.2, 'bandpass', 4200, 0.5, 0.13 * largo, out, 2.2 + r(), 0.012);
      this.soplo(t + 0.03, com.rosaBuf, m.hojas * 1.2, 'highpass', 2500, 0.7, 0.1 * largo, out, 1, 0.02);
    }
    if (m.cristal && v > 8 && !e) this.soplo(t + 0.03, com.crepBuf, m.cristal * 0.9 * a, 'highpass', 4500, 0.7, 0.22, out, 3.2, 0.01);
  }
  // algo del coche que se rompe (game/danos.js): 'cristal' (una ventanilla que revienta), 'faro' (un faro o un piloto)
  // o 'pieza' (un trozo de carrocería que rebota en el suelo); fuerza 0..1
  rompe(t, tipo, fuerza, x, y, z) {
    let ganancia = 1, pan = 0;
    if (this.hayOy && x !== undefined && z !== undefined) { const e = espacial(this.oy, x, y, z, 0, 0, 90, this.e); ganancia = Math.min(1, e.gan / 0.618); pan = e.pan; }
    if (ganancia < 0.01) return;
    const com = this.com, r = this.rnd, f = clamp(fuerza, 0, 1);
    const graba = this.variante(tipo === 'pieza' ? 'pieza' : tipo === 'cristal' ? 'cristal' : 'faro');
    if (graba) {
      const pieza = tipo === 'pieza', out = this.disparo(t, (pieza ? 0.52 : tipo === 'cristal' ? 0.85 : 0.6) * (0.35 + 0.65 * f) * ganancia, pan);
      this.toca(t, graba, 1, pieza ? 5000 + 7000 * f : 16000, out, (pieza ? 0.92 : 0.94) + 0.18 * r());
      if (pieza) this.seno(t, 0.5, 240 + 120 * r(), 120, 0.03, out);                        // el golpe hueco de la chapa
      return;
    }
    if (tipo === 'pieza') {
      // chapa o plástico contra el asfalto: un golpe hueco y el traqueteo del rebote
      const out = this.disparo(t, 1.3 * (0.25 + 0.75 * f) * ganancia, pan);
      this.seno(t, 0.6, 240 + 120 * r(), 120, 0.03, out);
      this.soplo(t, com.blancoBuf, 0.5, 'bandpass', 1400 + 900 * r(), 1.1, 0.05, out);
      for (const fm of [620, 1490, 2730]) this.seno(t, 0.07 + 0.05 * r(), fm * (0.92 + 0.16 * r()), fm, 0.06 + 0.06 * r(), out, 0.002);
      for (let i = 1; i <= 2; i++) this.soplo(t + i * (0.06 + 0.05 * r()), com.crepBuf, 0.45 * f / i, 'bandpass', 2200 + 900 * r(), 1.6, 0.03, out, 1.8);
      return;
    }
    // cristal: el estallido seco y la lluvia de trozos que tintinean al caer
    const vidrio = tipo === 'cristal', out = this.disparo(t, (vidrio ? 1.6 : 0.95) * (0.4 + 0.6 * f) * ganancia, pan);
    this.soplo(t, com.blancoBuf, 1.2, 'highpass', vidrio ? 2600 : 3400, 0.7, vidrio ? 0.05 : 0.03, out);
    this.soplo(t + 0.01, com.crepBuf, 1.1, 'highpass', 5200, 0.6, vidrio ? 0.3 : 0.16, out, 3.4, 0.006);
    const n = vidrio ? 9 : 4;
    for (let i = 0; i < n; i++) {
      const ti = t + 0.03 + r() * (vidrio ? 0.45 : 0.22), fm = 3800 + 4200 * r();
      this.seno(ti, (0.05 + 0.07 * r()) * (1 - i / (n + 2)), fm, fm * 0.98, 0.012 + 0.02 * r(), out, 0.001);
    }
  }
}
