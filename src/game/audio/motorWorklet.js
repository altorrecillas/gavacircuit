// Sonido de Gava Circuit · el motor por explosiones (AudioWorklet).
//
// En vez de recorrer una tabla de ondas (siempre el mismo ciclo: suena a órgano), este procesador hace el motor
// muestra a muestra, como ocurre de verdad:
//   - el ciclo de cuatro tiempos avanza a rpm/120 Hz y cada cilindro explota en su fase, en su bancada;
//   - cada explosión sale con una fuerza y en un momento algo distintos de la anterior (más desigual cuanto menos
//     gas): eso llena el hueco entre armónicos con la aspereza de un motor real;
//   - el pulso de escape es más seco con gas y a altas vueltas, más gordo y blando abajo y en retención;
//   - cada bancada sopla en su colector (un tubo: retardo con realimentación) y los dos se juntan en la línea de
//     escape (otro tubo, más largo): resonancias fijas que los armónicos atraviesan al subir de vueltas. Con las
//     dos bancadas de un V8 en cruz encendiendo a intervalos desiguales sale su borboteo;
//   - el gas que pasa arrastra ruido (silba y rasga con cada pulso);
//   - la admisión ruge con la mariposa abierta (un resonador excitado por la aspiración de cada cilindro);
//   - en retención quedan pulsos flojos e irregulares y, si se pide, petardeo: estampidos dentro del tubo;
//   - en la línea roja se corta la inyección de verdad: ciclos sin explosión («brap-brap»), no un trémolo.
// No reserva memoria en process(). Lo dirige audio/motor.js (MotorRico) con seis parámetros:
//   f (ciclos por segundo = rpm/120) · carga 0..1 · gas 0..1 · lim (corte de inyección) · pet (petardeo continuo
//   0..1) · bang (un estampido suelto en cada flanco de subida, con esa fuerza)
// El código viaja como texto (Blob → audioWorklet.addModule): no hay fichero aparte que el service worker tenga
// que conocer, y funciona sin conexión. Si el navegador no tiene AudioWorklet o la carga falla, cargaMotor()
// resuelve en false y el coche sigue sonando con los osciladores de tabla de audio/motor.js.

export const NOMBRE = 'gc-motor';

// (esta función no se ejecuta aquí: se pasa a texto y corre en el hilo de audio)
export function procesador(NOMBRE) {
  const MAXC = 12, NB = 4096, M = NB - 1, F_LIM = 13.5;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  class GcMotor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'f', defaultValue: 8, minValue: 0.5, maxValue: 400, automationRate: 'a-rate' },
        { name: 'carga', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'gas', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'lim', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'pet', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        { name: 'bang', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      ];
    }
    constructor(o) {
      super();
      const po = (o && o.processorOptions) || {};
      this.rest = new Float64Array(MAXC); this.jit = new Float64Array(MAXC); this.fase = new Float64Array(MAXC);
      this.fz = new Float64Array(MAXC); this.ban = new Uint8Array(MAXC);
      this.tub0 = new Float32Array(NB); this.tub1 = new Float32Array(NB); this.cola = new Float32Array(NB);
      this.cal = new Float32Array(128); this.calF = new Float32Array(1);
      this.semilla = (po.semilla >>> 0) || 0x9e3779b9;
      this.listo = false; this.norma = 1; this.vivo = true; this.despierto = 1; this.gd = 1;
      if (po.def) this.pon(po.def);
      // def: otro motor · duerme: nadie lo oye (funde y deja de calcular) · fin: el nodo se ha soltado
      this.port.onmessage = (e) => {
        const m = e.data; if (!m) return;
        if (m.def) this.pon(m.def);
        if (m.duerme !== undefined) this.despierto = m.duerme ? 0 : 1;
        if (m.fin) this.vivo = false;
      };
    }
    // todo el estado que suena, a cero (los cilindros, cada uno a falta de su fase para explotar)
    reinicia() {
      this.s = this.semilla;
      for (let c = 0; c < MAXC; c++) { this.rest[c] = this.fase[c] + 1e-3; this.jit[c] = 0; }
      this.tub0.fill(0); this.tub1.fill(0); this.cola.fill(0); this.w = 0;
      this.u0 = this.v0 = this.u1 = this.v1 = 0; this.c0 = this.c1 = this.ci = 0;
      this.z0 = this.z1 = this.zc = 0; this.hn = this.ln = 0; this.iu = this.iv = 0; this.lo = this.bd = 0; this.lo2 = this.bd2 = 0; this.dc = 0;
      this.pe = 0; this.pk = 0.99; this.pb = 0; this.tl = 0; this.pm = 1; this.cortando = false; this.bangPrev = 0;
    }
    // el motor de un coche (audio/motor.js: MOTORES[..].w). Calcula retardos y filtros, y se calibra: una pasada
    // corta a fondo a dos regímenes para que la salida tenga valor eficaz 1
    pon(d) {
      const sr = sampleRate, ms = (x) => clamp(Math.round(x * 0.001 * sr), 2, NB - 2), polo = (hz) => 1 - Math.exp(-2 * Math.PI * hz / sr);
      this.nc = Math.min(MAXC, d.cil.length);
      let dos = false;
      for (let c = 0; c < this.nc; c++) { this.fase[c] = d.cil[c][0] - Math.floor(d.cil[c][0]); this.fz[c] = d.cil[c][1]; this.ban[c] = d.cil[c][2] ? 1 : 0; if (this.ban[c]) dos = true; }
      this.dos = dos;
      this.pr = d.pulso[0]; this.prMin = d.pulso[1] * 0.001; this.prMax = d.pulso[2] * 0.001;
      this.pw = d.pulso[3]; this.pwMin = d.pulso[4] * 0.001; this.pwMax = d.pulso[5] * 0.001;
      this.off = d.vacio[0]; this.varOn = d.vacio[1]; this.fallo = d.vacio[2]; this.jitOn = d.vacio[3]; this.jitOff = d.vacio[4];
      this.D0 = ms(d.tubo[0]); this.D1 = ms(d.tubo[1]); this.gT = d.tubo[2]; this.cT = polo(d.tubo[3]);
      this.DC = ms(d.cola[0]); this.gC = d.cola[1]; this.cC = polo(d.cola[2]);
      this.w0 = d.bancos[0]; this.w1 = d.bancos[1];
      this.ruido = d.ruido;
      this.fI = 2 * Math.sin(Math.PI * d.adm[0] / sr); this.qI = 1 / d.adm[1]; this.admNivel = d.adm[2]; this.admRuido = d.adm[3];
      this.fI2 = 2 * Math.sin(Math.PI * d.adm[0] * 2.3 / sr);
      { // el pulso de aspiración: blando (sube en 1 ms, cae en 3), con pico 1
        const tr = 0.0011, tw = 0.0034, tp = Math.log(tw / tr) * tw * tr / (tw - tr);
        this.kir = Math.exp(-1 / (tr * sr)); this.kiw = Math.exp(-1 / (tw * sr));
        this.nI = (tw - tr) / (tw * tr * sr * (Math.exp(-tp / tw) - Math.exp(-tp / tr)));
      }
      this.petRitmo = d.pet[0]; this.petFuerza = d.pet[1];
      this.cHn = polo(d.ruidoF ? d.ruidoF[0] : 700); this.cLn = polo(d.ruidoF ? d.ruidoF[1] : 4500);
      this.cDc = polo(18); this.kPm = polo(30);
      this.listo = true;
      // calibración
      this.norma = 1;
      let e = 0, k = 0;
      for (const fr of d.ref) {
        this.reinicia(); this.calF[0] = fr;
        const n = Math.ceil(0.17 * sr / 128), salta = Math.ceil(0.05 * sr / 128);
        for (let b = 0; b < n; b++) {
          this.tramo(this.cal, 128, this.calF, 1, 1, 0, 0, 0);
          if (b >= salta) for (let i = 0; i < 128; i++) { e += this.cal[i] * this.cal[i]; k++; }
        }
      }
      this.norma = e > 0 ? 1 / Math.sqrt(e / k) : 1;
      this.reinicia();
    }
    // n muestras en out. fA: ciclos por segundo (una por muestra o una sola)
    tramo(out, n, fA, L, gas, lim, pet, bang) {
      const sr = sampleRate, nc = this.nc, rest = this.rest, jit = this.jit, fz = this.fz, ban = this.ban;
      const tub0 = this.tub0, tub1 = this.tub1, cola = this.cola, D0 = this.D0, D1 = this.D1, DC = this.DC;
      const gT = this.gT, cT = this.cT, gC = this.gC, cC = this.cC, w0 = this.w0, w1 = this.w1, dos = this.dos;
      const f0 = fA[0] > 0.5 ? fA[0] : 0.5, T = 1 / f0, fVar = fA.length > 1;
      L = clamp(L, 0, 1); gas = clamp(gas, 0, 1);
      // forma del pulso: una fracción del ciclo, entre un mínimo y un máximo; con gas, más seco
      const tr = clamp(this.pr * T, this.prMin, this.prMax) * (1.9 - 0.9 * L);
      let tw = clamp(this.pw * T, this.pwMin, this.pwMax) * (1.45 - 0.45 * L);
      if (tw < tr * 1.6) tw = tr * 1.6;
      const kr = Math.exp(-1 / (tr * sr)), kw = Math.exp(-1 / (tw * sr));
      const tp = Math.log(tw / tr) * tw * tr / (tw - tr), hp = Math.exp(-tp / tw) - Math.exp(-tp / tr);
      const nP = (tw - tr) / (tw * tr * sr * hp);              // para que el pulso tenga pico 1
      const Lc = Math.pow(L, 0.6), off = this.off, vOn = this.varOn, fallo = this.fallo * (1 - L);
      const jAmp = this.jitOff + (this.jitOn - this.jitOff) * L;
      const ruido = this.ruido * (0.1 + 0.9 * L) * 2.4;
      const gAdm = this.admNivel * Math.pow(gas, 1.3), nAdm = this.admRuido * gas * gas * 3;
      const fI = this.fI, fI2 = this.fI2, qI = this.qI, kir = this.kir, kiw = this.kiw, nI = this.nI;
      const pPet = pet > 0.001 ? pet * this.petRitmo / sr : 0, petF = this.petFuerza;
      const cHn = this.cHn, cLn = this.cLn, cDc = this.cDc, kPm = this.kPm;
      const conLim = lim > 0.5;
      let s = this.s, u0 = this.u0, v0 = this.v0, u1 = this.u1, v1 = this.v1, c0 = this.c0, c1 = this.c1, ci = this.ci;
      let z0 = this.z0, z1 = this.z1, zc = this.zc, hn = this.hn, ln = this.ln, iu = this.iu, iv = this.iv, lo = this.lo, bd = this.bd, lo2 = this.lo2, bd2 = this.bd2, dc = this.dc;
      let pe = this.pe, pk = this.pk, pb = this.pb, tl = this.tl, pm = this.pm, cortando = this.cortando, w = this.w;
      if (bang > this.bangPrev + 0.05) { pe = Math.max(pe, bang * petF * 1.5); pk = Math.exp(-1 / (0.0032 * sr)); pb = dos && (s & 16) ? 1 : 0; }
      this.bangPrev = bang;
      if (!conLim) { tl = 0; cortando = false; }
      for (let i = 0; i < n; i++) {
        const f = fVar ? fA[i] : f0;
        if (conLim) {
          tl += F_LIM / sr; if (tl >= 1) tl -= 1;
          const corta = tl >= 0.5;
          if (cortando && !corta) {                             // vuelve la chispa: a veces, con estampido
            s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
            if ((s >>> 0) < 2576980377) { pe = Math.max(pe, petF * (0.5 + 0.5 * ((s >>> 8) & 255) / 255)); pk = Math.exp(-1 / (0.0026 * sr)); pb = dos && (s & 16) ? 1 : 0; }
          }
          cortando = corta;
        }
        pm += ((cortando ? 0.984 : 1) - pm) * kPm;
        const dph = f * pm / sr;
        let a0 = c0, a1 = c1, ai = ci; c0 = 0; c1 = 0; ci = 0;
        for (let c = 0; c < nc; c++) {
          let r = rest[c] - dph;
          if (r <= 0) {
            const fr = clamp(-r / dph, 0, 1);                   // qué parte de esta muestra ha pasado ya desde la explosión
            s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const r1 = (s >>> 0) / 4294967296;
            s ^= s << 13; s ^= s >>> 17; s ^= s << 5; const r2 = (s >>> 0) / 4294967296;
            let a;
            if (cortando) a = 0.06;                             // sin inyección: solo el aire que bombea el pistón
            else {
              const on = 1 + vOn * (r1 + r2 - 1) * 2.45;
              let of = off * (0.3 + 1.4 * r1 * r1);
              if (r2 < fallo) of *= 0.15;
              a = of + (on - of) * Lc;
              if (a < 0) a = 0;
            }
            a *= fz[c];
            if (ban[c]) { a1 += a * fr; c1 += a * (1 - fr); } else { a0 += a * fr; c0 += a * (1 - fr); }
            ai += fr; ci += 1 - fr;
            s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
            const nj = ((s >>> 0) / 4294967296 - 0.5) * 2 * jAmp;
            r += 1 + nj - jit[c]; jit[c] = nj;
            if (r <= 0) r = 1e-3;
          }
          rest[c] = r;
        }
        // ruido en banda (lo arrastra el gas que pasa)
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
        const nz = (s >>> 0) / 2147483648 - 1;
        hn += cHn * (nz - hn); ln += cLn * (nz - hn - ln);
        // petardeo: estampidos sueltos dentro del tubo
        if (pPet > 0 && ((s >>> 9) & 0xfffff) / 1048576 < pPet) {
          const q = ((s >>> 3) & 1023) / 1023;
          pe = Math.max(pe, petF * 0.45 * (0.3 + 0.7 * q * q)); pk = Math.exp(-1 / ((0.0011 + 0.003 * q) * sr)); pb = dos && (s & 4) ? 1 : 0;
        }
        let pp = 0;
        if (pe > 1e-4) { pp = pe * (0.6 + 1.3 * nz); pe *= pk; }
        // escape: pulsos de cada bancada → su colector
        u0 = u0 * kr + a0 * nP; v0 = v0 * kw + u0;
        let x = v0 * (1 + ruido * ln) + (pb ? 0 : pp);
        let dl = tub0[(w - D0) & M]; z0 += cT * (dl - z0);
        const y0 = x + gT * z0; tub0[w] = y0;
        let col = y0 * w0;
        if (dos) {
          u1 = u1 * kr + a1 * nP; v1 = v1 * kw + u1;
          x = v1 * (1 - ruido * ln) + (pb ? pp : 0);
          dl = tub1[(w - D1) & M]; z1 += cT * (dl - z1);
          const y1 = x + gT * z1; tub1[w] = y1;
          col += y1 * w1;
        }
        // … y la línea de escape
        dl = cola[(w - DC) & M]; zc += cC * (dl - zc);
        const esc = col + gC * zc; cola[w] = esc;
        w = (w + 1) & M;
        // admisión: la aspiración de cada cilindro excita la caja de admisión (dos resonancias)
        iu = iu * kir + ai * nI; iv = iv * kiw + iu;
        const xi = iv * gAdm + ln * nAdm * (0.3 + iv);
        lo += fI * bd; bd += fI * (xi - lo - qI * bd);
        lo2 += fI2 * bd2; bd2 += fI2 * (xi - lo2 - qI * bd2);
        const o = esc + bd + 0.5 * bd2;
        dc += cDc * (o - dc);
        out[i] = o - dc;
      }
      this.s = s; this.u0 = u0; this.v0 = v0; this.u1 = u1; this.v1 = v1; this.c0 = c0; this.c1 = c1; this.ci = ci;
      this.z0 = z0; this.z1 = z1; this.zc = zc; this.hn = hn; this.ln = ln; this.iu = iu; this.iv = iv; this.lo = lo; this.bd = bd; this.lo2 = lo2; this.bd2 = bd2;
      // (un filtro que se va a valores denormales o a NaN se queda ahí: mejor empezar de cero)
      this.dc = dc === dc && Math.abs(dc) < 1e6 ? dc : 0;
      this.pe = pe; this.pk = pk; this.pb = pb; this.tl = tl; this.pm = pm; this.cortando = cortando; this.w = w;
    }
    process(inputs, outputs, P) {
      const o = outputs[0], out = o && o[0];
      if (!this.vivo) return false;
      if (!out || !this.listo) return true;
      const n = out.length, g0 = this.gd, g1 = this.despierto ? Math.min(1, g0 + 0.12) : Math.max(0, g0 - 0.06);
      this.gd = g1;
      if (g0 <= 0 && g1 <= 0) { for (let c = 0; c < o.length; c++) o[c].fill(0); return true; }      // dormido
      this.tramo(out, n, P.f, P.carga[0], P.gas[0], P.lim[0], P.pet[0], P.bang[0]);
      const k = this.norma, dg = (g1 - g0) / n;
      let mal = false;
      for (let i = 0; i < n; i++) { const v = out[i] * k * (g0 + dg * i); if (v === v && v < 64 && v > -64) out[i] = v; else { out[i] = 0; mal = true; } }
      if (mal) this.reinicia();
      for (let c = 1; c < o.length; c++) o[c].set(out);
      return true;
    }
  }
  registerProcessor(NOMBRE, GcMotor);
}

// ---- carga ---------------------------------------------------------------------------------------------------------
const estado = new WeakMap();                                // contexto → { listo, promesa }
// ¿está ya el procesador en este contexto? (síncrono: para decidir al crear la voz)
export function motorListo(ctx) { const e = estado.get(ctx); return !!(e && e.listo); }
// Carga el procesador en el contexto (una sola vez por contexto). Resuelve en true si se puede usar; nunca rechaza.
export function cargaMotor(ctx) {
  let e = estado.get(ctx);
  if (e) return e.promesa;
  e = { listo: false, promesa: null };
  estado.set(ctx, e);
  const w = ctx && ctx.audioWorklet;
  if (!w || typeof w.addModule !== 'function' || typeof AudioWorkletNode === 'undefined' || typeof Blob === 'undefined') { e.promesa = Promise.resolve(false); return e.promesa; }
  const codigo = `(${procesador.toString()})(${JSON.stringify(NOMBRE)});\n`;
  const intenta = async () => {
    let url = null;
    try {
      url = URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' }));
      await w.addModule(url);
      return true;
    } catch (_) {
      // (algún navegador no deja cargar módulos de audio desde un Blob: se prueba con una URL de datos)
      try { await w.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(codigo)); return true; } catch (e2) { return false; }
    } finally { if (url) { try { URL.revokeObjectURL(url); } catch (_) {} } }
  };
  e.promesa = intenta().then((ok) => { e.listo = !!ok; return e.listo; }, () => false);
  return e.promesa;
}
// el nodo del motor con la definición `def` (MOTORES[..].w ya completada con `ref`); null si no se puede crear
export function nodoMotor(ctx, def) {
  if (!motorListo(ctx)) return null;
  try { return new AudioWorkletNode(ctx, NOMBRE, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { def } }); } catch (_) { return null; }
}
