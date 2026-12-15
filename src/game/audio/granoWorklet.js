// Sonido de Gava Circuit · el motor grabado (AudioWorklet).
//
// De cada coche hay dos tiradas de motor de verdad (assets/audio, hechas por tools/audio/construye.py): una a fondo, del
// ralentí a la línea roja, y otra soltando gas. No se tocan por tiempo sino por vueltas: se sabe en qué muestra empieza
// cada ciclo del motor (dos vueltas de cigüeñal) y a cuántas rpm se grabó, así que en cada instante suena el trozo de
// grabación que iba a esas vueltas, casi sin estirarlo. Dentro de una capa, una voz avanza por la grabación unos cuantos
// ciclos y salta a otro sitio parecido (al azar, dentro de un margen de rpm) con un fundido de un ciclo. Todas las voces
// llevan la misma fase de ciclo, de modo que al fundirse las explosiones caen unas encima de otras: no hay bucle que
// se repita ni tono de estirado, y cada explosión sigue siendo distinta de la anterior, como en la grabación.
// Encima van el corte de inyección de la línea roja (ciclos sin explosión, con su estampido al volver) y los estampidos
// del escape (bang, pet), que sí se sintetizan, dentro de un tubo como el del motor por explosiones (motorWorklet.js).
//
// Parámetros: f (ciclos por segundo = rpm/120, con Doppler) · dop (cuánto de f es Doppler: no cuenta para elegir el
// trozo) · carga 0..1 · lim (corte de inyección) · pet (petardeo continuo 0..1) · bang (un estampido en cada subida).
// Mensajes: { coche, def } cambia de motor · { duerme } funde y deja de calcular · { fin }.
// Los bancos son comunes a todos los nodos del contexto: los trae un nodo mudo con processorOptions.bancos.

export const NOMBRE_GRANO = 'gc-grano';

// (esta función no se ejecuta aquí: se pasa a texto y corre en el hilo de audio)
export function procesadorGrano(NOMBRE) {
  const BANCOS = {};                                         // coche → [carga, retención] = { d: Int16Array, k: escala, pos, rpm, ord, orpm }
  const NT = 256, CURVA = new Float32Array(NT + 2);          // subida del fundido: entre sumar amplitudes y sumar potencias
  for (let i = 0; i <= NT + 1; i++) CURVA[i] = Math.pow(Math.sin(Math.min(1, i / NT) * Math.PI / 2), 1.4);
  const NB = 4096, M = NB - 1, F_LIM = 13.5;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

  function pon(coche, capas) {
    BANCOS[coche] = capas.map((c) => {
      const n = c.pos.length - 1, rpm = new Float32Array(n), ord = new Uint16Array(n), orpm = new Float32Array(n);
      for (let i = 0; i < n; i++) rpm[i] = c.sr * 120 / (c.pos[i + 1] - c.pos[i]);
      Array.from(rpm, (r, i) => [r, i]).sort((a, b) => a[0] - b[0]).forEach(([r, i], j) => { ord[j] = i; orpm[j] = r; });
      return { d: c.d, k: c.k / 32768, pos: c.pos, rpm, ord, orpm, n };
    });
  }

  // una capa (carga o retención): la voz que suena y la que se va
  class Capa {
    constructor() { this.i = -1; this.j = -1; this.queda = 0; this.uf = 1; this.duf = 0; this.g = 0; this.ini = -99; }
    reinicia() { this.i = -1; this.j = -1; this.uf = 1; this.g = 0; }
    // elige un ciclo grabado a unas `r` rpm (al azar dentro del margen) para seguir desde ahí
    elige(b, r, azar) {
      const o = b.orpm, n = b.n, busca = (x) => { let a = 0, z = n; while (a < z) { const m = (a + z) >> 1; if (o[m] < x) a = m + 1; else z = m; } return a; };
      let a = busca(r * 0.955), z = busca(r * 1.045);
      if (z - a < 8) { const c = busca(r); a = Math.max(0, Math.min(a, c - 4)); z = Math.min(n, Math.max(z, c + 4)); }
      let mejor = b.ord[Math.min(n - 1, a)];
      for (let k = 0; k < 6; k++) {
        const c = b.ord[a + Math.floor(azar() * (z - a))];
        if (c > n - 5) continue;                             // sin sitio para andar
        mejor = c;
        // que no caiga donde ya estaba ni donde empezó la última vez
        if (Math.abs(c - this.i) > 2 && Math.abs(c - this.ini) > 2) break;
      }
      if (mejor > n - 5) mejor = Math.max(0, n - 5);
      this.ini = mejor;
      return mejor;
    }
    // al empezar un ciclo: avanza las voces y, si toca, salta a otro trozo. f: ciclos por segundo; r: rpm que se buscan
    ciclo(b, r, f, sr, azar) {
      if (this.i < 0) { this.i = this.elige(b, r, azar); this.j = -1; this.uf = 1; this.queda = 4 + (azar() * 8 | 0); return; }
      this.i++; if (this.j >= 0) this.j = Math.min(this.j + 1, b.n - 2);
      this.queda--;
      if (this.uf < 1) { if (this.i > b.n - 2) this.i = b.n - 2; return; }                 // aún fundiendo: se espera
      const q = b.rpm[Math.min(this.i, b.n - 1)] / r;
      // (en los extremos de la grabación no hay nada más cerca: estirar lo que haga falta)
      const fuera = (q > 1.07 && r > b.orpm[4]) || (q < 0.93 && r < b.orpm[b.n - 5]);
      if (this.queda <= 0 || fuera || this.i > b.n - 4) {
        this.j = Math.min(this.i, b.n - 2); this.i = this.elige(b, r, azar); this.uf = 0;
        this.duf = 1 / clamp(sr / f, 0.012 * sr, 0.045 * sr);
        // tramos de entre un octavo y medio segundo largo: más cortos suenan a batido; más largos, a bucle
        this.queda = Math.max(3, Math.round(f * (0.14 + 0.4 * azar())));
      }
    }
  }

  class GcGrano extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        { name: 'f', defaultValue: 8, minValue: 0.5, maxValue: 400, automationRate: 'a-rate' },
        ...['dop', 'carga', 'lim', 'pet', 'bang'].map((name) => ({ name, defaultValue: name === 'dop' ? 1 : 0, minValue: 0, maxValue: 2, automationRate: 'k-rate' })),
      ];
    }
    constructor(o) {
      super();
      const po = (o && o.processorOptions) || {};
      if (po.bancos) for (const c in po.bancos) pon(c, po.bancos[c]);
      this.mudo = !!po.mudo;                                 // solo trae bancos
      this.s = (po.semilla >>> 0) || 0x9e3779b9;
      this.azar = () => { let s = this.s; s ^= s << 13; s ^= s >>> 17; s ^= s << 5; this.s = s; return (s >>> 0) / 4294967296; };
      this.capas = [new Capa(), new Capa()]; this.barato = !!po.barato;
      this.vivo = true; this.despierto = 1; this.gd = 0; this.fase = 0; this.coche = null; this.L = 0;
      this.pe = 0; this.pk = 0.99; this.tl = 0; this.pm = 1; this.cortando = false; this.bangPrev = 0; this.conPet = false;
      this.hn = 0; this.ln = 0; this.z0 = 0; this.zc = 0; this.w = 0; this.gr = 0; this.calla = 0;
      if (po.coche) this.motor(po.coche, po.def);
      this.port.onmessage = (e) => {
        const m = e.data; if (!m) return;
        if (m.bancos) for (const c in m.bancos) pon(c, m.bancos[c]);
        if (m.coche) this.motor(m.coche, m.def);
        if (m.duerme !== undefined) this.despierto = m.duerme ? 0 : 1;
        if (m.fin) this.vivo = false;
      };
    }
    // def: ret (nivel de la retención frente a la carga) y, para los estampidos, tubo, cola y pet (los de motor.js)
    motor(coche, def) {
      const sr = sampleRate, ms = (x) => clamp(Math.round(x * 0.001 * sr), 2, NB - 2), polo = (hz) => 1 - Math.exp(-2 * Math.PI * hz / sr), d = def || {};
      this.coche = coche; this.gRet = d.ret || 0.32;
      for (const c of this.capas) c.reinicia();
      if (d.pet && !this.barato) {
        this.tub = this.tub || new Float32Array(NB); this.cola = this.cola || new Float32Array(NB);
        this.D0 = ms(d.tubo[0]); this.gT = d.tubo[2]; this.cT = polo(d.tubo[3]);
        this.DC = ms(d.cola[0]); this.gC = d.cola[1]; this.cC = polo(d.cola[2]);
        this.petRitmo = d.pet[0]; this.petFuerza = d.pet[1];
        this.cHn = polo(260); this.cLn = polo(4200); this.conPet = true;
      }
    }
    // n muestras de una voz desde la muestra `de`, sumadas en out con ganancia g → g + dg·n por la curva del fundido
    voz(out, de, n, b, i, fase, df, g, dg, u, du, sube) {
      const d = b.d, p0 = b.pos[i], largo = b.pos[i + 1] - p0, dp = df * largo, top = d.length - 3, barato = this.barato;
      let p = p0 + fase * largo;
      g *= b.k; dg *= b.k;
      const fundido = du > 0;
      for (let k = 0; k < n; k++, p += dp, g += dg) {
        let q = p | 0; if (q > top) q = top; else if (q < 1) q = 1;
        const a = p - q, x0 = d[q], x1 = d[q + 1];
        let v;
        if (barato) v = x0 + a * (x1 - x0);
        else { const xm = d[q - 1], x2 = d[q + 2]; v = x0 + 0.5 * a * (x1 - xm + a * (2 * xm - 5 * x0 + 4 * x1 - x2 + a * (3 * (x0 - x1) + x2 - xm))); }
        if (fundido) {
          let x = u + du * k; if (x > 1) x = 1;
          const y = (sube ? x : 1 - x) * NT, e = y | 0;
          out[de + k] += v * g * (CURVA[e] + (y - e) * (CURVA[e + 1] - CURVA[e]));
        } else out[de + k] += v * g;
      }
    }
    process(inputs, outputs, P) {
      if (!this.vivo) return false;
      const o = outputs[0], out = o && o[0];
      if (this.mudo) return false;                           // (ya ha dejado sus bancos: puede morir)
      if (!out) return true;
      const n = out.length, sr = sampleRate, B = BANCOS[this.coche];
      const g0 = this.gd, g1 = this.despierto && B ? Math.min(1, g0 + 0.08) : Math.max(0, g0 - 0.06);
      this.gd = g1;
      if (!B || (g0 <= 0 && g1 <= 0)) { this.calla = 1; return true; }              // dormido: la salida ya viene a cero
      if (this.calla) { this.calla = 0; for (const c of this.capas) c.reinicia(); }
      const F = P.f, dop = P.dop[0] || 1, L = clamp(P.carga[0], 0, 1), lim = P.lim[0] > 0.5;
      // corte de inyección: medio periodo sin explosiones; al volver la chispa, a veces, con estampido
      if (lim) {
        this.tl += F_LIM * n / sr; if (this.tl >= 1) this.tl -= 1;
        const corta = this.tl >= 0.5;
        if (this.cortando && !corta && this.conPet && this.azar() < 0.6) this.estampa(0.35 + 0.4 * this.azar(), 0.0026);
        this.cortando = corta;
      } else { this.tl = 0; this.cortando = false; }
      this.pm += ((this.cortando ? 0.985 : 1) - this.pm) * 0.12;
      const f = clamp((F.length > 1 ? (F[0] + F[n - 1]) * 0.5 : F[0]) * this.pm, 0.5, 400), r = f / dop * 120, df = f / sr;
      const Lq = this.cortando ? 0.02 : L;
      this.L += (Lq - this.L) * (lim ? 0.65 : 0.45);
      // a igual potencia entre carga y retención (que suena más floja)
      const a = Math.min(1, this.L) * Math.PI / 2, gC = Math.sin(a), gR = Math.cos(a) * this.gRet, G = [gC, gR];
      let fase = this.fase;
      for (let c = 0; c < 2; c++) {
        const C = this.capas[c], b = B[c], ga = C.g, gb = G[c];
        C.g = gb;
        if (ga < 0.004 && gb < 0.004) { C.i = -1; continue; }                       // callada: ni se calcula
        let k = 0, fa = fase;
        if (C.i < 0) C.ciclo(b, r, f, sr, this.azar);
        const dg = (gb - ga) / n;
        while (k < n) {
          const m = Math.min(n - k, Math.max(1, Math.ceil((1 - fa) / df)));          // hasta el final del ciclo o del bloque
          const g = ga + dg * k;
          if (C.uf < 1) {
            this.voz(out, k, m, b, C.j, fa, df, g, dg, C.uf, C.duf, false);
            this.voz(out, k, m, b, C.i, fa, df, g, dg, C.uf, C.duf, true);
            C.uf = Math.min(1, C.uf + C.duf * m);
          } else this.voz(out, k, m, b, C.i, fa, df, g, dg, 1, 0, true);
          k += m; fa += df * m;
          if (fa >= 1) { fa -= 1; C.ciclo(b, r, f, sr, this.azar); }
        }
      }
      fase += df * n; this.fase = fase - Math.floor(fase);
      if (this.conPet) this.escape(out, n, P.pet[0], P.bang[0]);
      const dgd = (g1 - g0) / n;
      let mal = false;
      for (let i = 0; i < n; i++) {
        let v = out[i] * (g0 + dgd * i);
        if (!(v === v)) { v = 0; mal = true; }
        // los picos más altos (estampidos sobre el motor a fondo) se doblan, no se cortan
        out[i] = v > 2.6 ? 2.6 + Math.tanh((v - 2.6) * 0.7) : v < -2.6 ? -2.6 + Math.tanh((v + 2.6) * 0.7) : v;
      }
      if (mal) { for (const c of this.capas) c.reinicia(); this.z0 = this.zc = this.hn = this.ln = this.gr = 0; if (this.tub) { this.tub.fill(0); this.cola.fill(0); } }
      for (let c = 1; c < o.length; c++) o[c].set(out);
      return true;
    }
    estampa(fuerza, cae) { this.pe = Math.max(this.pe, fuerza * this.petFuerza); this.pk = Math.exp(-1 / (cae * sampleRate)); }
    // estampidos: una ráfaga de ruido y un golpe de presión dentro del colector y de la línea de escape
    escape(out, n, pet, bang) {
      if (bang > this.bangPrev + 0.05) this.estampa(bang * 1.5, 0.0036);
      this.bangPrev = bang;
      const ritmo = pet > 0.001 ? pet * this.petRitmo * n / sampleRate : 0;
      if (ritmo > 0 && this.azar() < ritmo) { const q = this.azar(); this.estampa(0.3 * (0.3 + 0.7 * q * q), 0.0011 + 0.003 * q); }
      if (this.pe < 1e-4) { if (this.resto <= 0) return; this.resto -= n; } else this.resto = sampleRate * 0.25;       // la cola del tubo
      const tub = this.tub, cola = this.cola, D0 = this.D0, DC = this.DC, gT = this.gT, cT = this.cT, gC = this.gC, cC = this.cC, cHn = this.cHn, cLn = this.cLn;
      let pe = this.pe, pk = this.pk, hn = this.hn, ln = this.ln, z0 = this.z0, zc = this.zc, w = this.w, s = this.s;
      for (let i = 0; i < n; i++) {
        s ^= s << 13; s ^= s >>> 17; s ^= s << 5;
        const x = pe * (0.55 + 1.5 * ((s >>> 0) / 2147483648 - 1)); pe *= pk;
        z0 += cT * (tub[(w - D0) & M] - z0); const y = x + gT * z0; tub[w] = y;
        zc += cC * (cola[(w - DC) & M] - zc); const e = y + gC * zc; cola[w] = e;
        w = (w + 1) & M;
        ln += cLn * (e - ln); hn += cHn * 0.12 * (ln - hn);                          // sin continua ni siseo
        out[i] += 1.5 * (ln - hn);
      }
      this.pe = pe; this.hn = hn; this.ln = ln; this.z0 = z0; this.zc = zc; this.w = w; this.s = s;
    }
  }
  registerProcessor(NOMBRE, GcGrano);
}
