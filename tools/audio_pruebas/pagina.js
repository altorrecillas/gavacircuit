// Pruebas de sonido de Gava Circuit, lado del navegador. Nadie escucha aquí: se renderiza con OfflineAudioContext
// (el mismo código que en vivo, con `new Audio(ajustes, { contexto })`) y se mide. Lo dirige pruebas.mjs.
import { Audio } from '../../src/game/audio.js';
import { CARS, carById } from '../../src/game/cars.js';
import { cilindros } from '../../src/game/audio/motor.js';

// ---- contar lo que se crea y lo que se ordena ---------------------------------------------------------------------
const cuenta = { nodos: 0, ordenes: 0 };
for (const k of Object.getOwnPropertyNames(BaseAudioContext.prototype)) {
  if (!k.startsWith('create') || k === 'createPeriodicWave' || k === 'createBuffer') continue;
  const f = BaseAudioContext.prototype[k];
  BaseAudioContext.prototype[k] = function (...a) { cuenta.nodos++; return f.apply(this, a); };
}
for (const k of ['setTargetAtTime', 'setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'cancelScheduledValues']) {
  const f = AudioParam.prototype[k];
  AudioParam.prototype[k] = function (...a) { cuenta.ordenes++; return f.apply(this, a); };
}

// ---- ajustes de mentira (como game/settings.js, sin localStorage) ---------------------------------------------------
function ajustes(v = {}) {
  const s = { v: { volGeneral: 0.8, volMotor: 0.8, volEfectos: 0.8, volMusica: 0.5, musicaCarrera: 0.6, ...v }, subs: [] };
  s.get = (k) => s.v[k]; s.set = (k, x) => { s.v[k] = x; for (const f of s.subs) f(k, x); }; s.onChange = (f) => s.subs.push(f);
  return s;
}
const OY = { x: 0, y: 1.5, z: 0, fx: 0, fz: -1, vx: 0, vz: 0 };
// un coche con todo en reposo; `o` cambia lo que haga falta
function coche(id, tipo, o = {}) {
  const sp = carById(tipo);
  return { id, coche: tipo, yo: false, x: 0, y: 0, z: -6, vx: 0, vz: 0, rpm: sp.engine.idle, redline: sp.engine.redline, gas: 0, freno: 0, marcha: 3, kmh: 0, derrape: 0, suelo: 0, ruedas: 4, ...o };
}

// ---- renderizar una escena: cuadro(audio, t, dt, k, ajustes) se llama `fps` veces por segundo de audio ---------------
// (con ?tabla en la dirección de la página, o tabla: true, no se carga el motor por explosiones: suenan los osciladores)
const SOLO_TABLA = new URLSearchParams(location.search).has('tabla');
// (con ?sintesis o sinMuestras: true, no se cargan las grabaciones: suena la síntesis de respaldo)
const SIN_MUESTRAS = new URLSearchParams(location.search).has('sintesis');
async function simula({ dur, sr = 48000, fps = 60, vol, antes, cuadro, tabla = SOLO_TABLA, sinMuestras = SIN_MUESTRAS }) {
  const ctx = new OfflineAudioContext(2, Math.ceil(dur * sr), sr);
  if (!tabla && Audio.prepara) await Audio.prepara(ctx, { muestras: !sinMuestras });
  const st = ajustes(vol), audio = new Audio(st, { contexto: ctx });
  const dt = 1 / fps, n = Math.floor(dur * fps);
  let gr = 0, grMax = 0, grL = 0, grLMax = 0, nGr = 0;                // cuánto aprietan el compresor y el limitador (dB), cuadro a cuadro
  if (antes) antes(audio, st);
  if (cuadro) cuadro(audio, 0, dt, 0, st);
  let k = 1;
  const sigue = () => { if (k >= n) return; const t = k * dt; ctx.suspend(t).then(() => {
    // (el medidor de DynamicsCompressor arranca apretado y tarda en soltarse: no se mira el primer segundo y medio)
    if (t >= Math.min(1.5, dur / 2)) { const a = -audio.comp.reduction, b = -audio.lim.reduction; gr += a; grL += b; nGr++; if (a > grMax) grMax = a; if (b > grLMax) grLMax = b; }
    if (cuadro) cuadro(audio, t, dt, k, st); k++; sigue(); ctx.resume(); }); };
  sigue();
  const t0 = performance.now(), buf = await ctx.startRendering();
  return { L: buf.getChannelData(0), R: buf.getChannelData(1), sr, ms: performance.now() - t0, dur, comp: +(gr / Math.max(1, nGr)).toFixed(1), compMax: +grMax.toFixed(1), lim: +(grL / Math.max(1, nGr)).toFixed(1), limMax: +grLMax.toFixed(1) };
}

// ---- medir --------------------------------------------------------------------------------------------------------
const dB = (x) => 20 * Math.log10(Math.max(x, 1e-12));
function nivel(r, a = 0, b = r.dur) {                        // pico, eficaz (dBFS) y NaN entre dos instantes
  const i0 = Math.floor(a * r.sr), i1 = Math.min(r.L.length, Math.floor(b * r.sr));
  let p = 0, e = 0, nan = 0, alto = 0;
  for (const x of [r.L, r.R]) for (let i = i0; i < i1; i++) { const v = x[i]; if (!(v === v) || !isFinite(v)) { nan++; continue; } const m = Math.abs(v); if (m > p) p = m; if (m > 0.9) alto++; e += v * v; }
  return { pico: +p.toFixed(4), rms: +dB(Math.sqrt(e / (2 * Math.max(1, i1 - i0)))).toFixed(1), nan, alto: alto / (2 * Math.max(1, i1 - i0)) };
}
// Chasquidos: un pico suelto en la segunda diferencia, muy por encima de lo que hay alrededor (± 9 ms, sin contar los 4 ms
// de en medio). En un motor grabado los agudos van a ráfagas, una por explosión: hasta 13 o 14 veces es lo normal.
function chasquidos(r, veces = 18, minimo = 0.06) {
  const B = 64, x = r.L, n = Math.floor((x.length - 2) / B), e = new Float64Array(n), p = new Float64Array(n);
  let salto = 0, raros = 0, tRaro = 0, peor = 0;
  for (let b = 0; b < n; b++) for (let i = b * B; i < (b + 1) * B; i++) { const d = Math.abs(x[i] - 2 * x[i + 1] + x[i + 2]), s = Math.abs(x[i + 1] - x[i]); e[b] += d * d / B; if (d > p[b]) p[b] = d; if (s > salto) salto = s; }
  for (let b = 7; b < n - 7; b++) {
    let l = 0; for (let k = 2; k <= 7; k++) l += e[b - k] + e[b + k];
    const q = p[b] / (Math.sqrt(l / 12) + 1e-5);
    if (p[b] > minimo) { if (q > peor) peor = q; if (q > veces) { raros++; tRaro = b * B / r.sr; } }
  }
  return { salto, raros, tRaro, peor: +peor.toFixed(1) };
}
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = -2 * Math.PI / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const a = i + k, b = a + len / 2, xr = re[b] * cr - im[b] * ci, xi = re[b] * ci + im[b] * cr;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
}
// espectro de potencia (ventana de Hann) de N muestras desde el instante a; canal: 'M' = suma, 'L', 'R'
function espectro(r, a, N = 16384, canal = 'M') {
  const i0 = Math.floor(a * r.sr), re = new Float64Array(N), im = new Float64Array(N);
  for (let i = 0; i < N; i++) { const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N), j = i0 + i; re[i] = w * (canal === 'L' ? r.L[j] : canal === 'R' ? r.R[j] : 0.5 * (r.L[j] + r.R[j])) || 0; }
  fft(re, im);
  const P = new Float64Array(N / 2);
  for (let i = 0; i < N / 2; i++) P[i] = re[i] * re[i] + im[i] * im[i];
  return { P, hz: r.sr / N };
}
// media de espectros entre a y b (para medidas de timbre estables)
function espectroMedio(r, a, b, N = 8192) {
  const paso = N / 2 / r.sr; let S = null, n = 0;
  for (let t = a; t + N / r.sr <= b; t += paso) { const e = espectro(r, t, N); if (!S) S = e; else for (let i = 0; i < S.P.length; i++) S.P[i] += e.P[i]; n++; }
  if (S) for (let i = 0; i < S.P.length; i++) S.P[i] /= n;
  return S;
}
function centroide(S, f0 = 40, f1 = 12000) {                 // «brillo»: centro de gravedad del espectro, en Hz
  let a = 0, b = 0;
  for (let i = Math.ceil(f0 / S.hz); i < Math.min(S.P.length, f1 / S.hz); i++) { a += i * S.hz * S.P[i]; b += S.P[i]; }
  return b > 0 ? a / b : 0;
}
function banda(S, f0, f1) { let e = 0; for (let i = Math.ceil(f0 / S.hz); i < Math.min(S.P.length, f1 / S.hz); i++) e += S.P[i]; return 10 * Math.log10(Math.max(e, 1e-20)); }
// picos del espectro entre f0 y f1 a menos de `margen` dB del mayor: [{ f, db }] (frecuencia afinada por parábola)
function picos(S, f0, f1, margen = 25) {
  const out = []; let max = 0;
  const a = Math.max(2, Math.ceil(f0 / S.hz)), b = Math.min(S.P.length - 2, Math.floor(f1 / S.hz));
  for (let i = a; i < b; i++) if (S.P[i] > max) max = S.P[i];
  for (let i = a; i < b; i++) {
    const p = S.P[i];
    if (p > S.P[i - 1] && p >= S.P[i + 1] && p > max * Math.pow(10, -margen / 10)) {
      const la = Math.log(S.P[i - 1] + 1e-30), lb = Math.log(p), lc = Math.log(S.P[i + 1] + 1e-30), d = 0.5 * (la - lc) / (la - 2 * lb + lc);
      out.push({ f: (i + d) * S.hz, db: 10 * Math.log10(p / max) });
    }
  }
  return out;
}

// ---- guardar WAV (16 bits) a través de pruebas.mjs ------------------------------------------------------------------
async function wav(nombre, r, a = 0, b = r.dur, mono = false) {
  if (!window.__guarda) return;
  const i0 = Math.floor(a * r.sr), i1 = Math.min(r.L.length, Math.floor(b * r.sr)), n = i1 - i0, c = mono ? 1 : 2;
  const pcm = new Int16Array(n * c);
  for (let i = 0; i < n; i++) {
    if (mono) pcm[i] = Math.max(-32768, Math.min(32767, Math.round((r.L[i0 + i] + r.R[i0 + i]) * 0.5 * 32767)));
    else { pcm[2 * i] = Math.max(-32768, Math.min(32767, Math.round(r.L[i0 + i] * 32767))); pcm[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(r.R[i0 + i] * 32767))); }
  }
  const bytes = new Uint8Array(pcm.buffer), TROZO = 3 << 20, partes = Math.ceil(bytes.length / TROZO);
  for (let k = 0; k < partes; k++) {
    const sub = bytes.subarray(k * TROZO, Math.min(bytes.length, (k + 1) * TROZO));
    let s = ''; for (let i = 0; i < sub.length; i += 0x8000) s += String.fromCharCode.apply(null, sub.subarray(i, i + 0x8000));
    await window.__guarda(nombre, r.sr, c, btoa(s), k, partes);
  }
}

// ==== las pruebas ======================================================================================================
const P = {};
const TIPOS = CARS.map((c) => c.id);
P.tipos = () => TIPOS;

// 1. De ralentí a la línea roja a fondo, un segundo en el corte y dos de retención (con WAV)
P.barrido = async (tipo) => {
  const sp = carById(tipo), en = sp.engine;
  const r = await simula({ dur: 9.5, cuadro: (au, t) => {
    let rpm, gas;
    if (t < 0.8) { rpm = en.idle; gas = 0; }
    else if (t < 6) { rpm = en.idle + (en.redline + 100 - en.idle) * Math.pow((t - 0.8) / 5.2, 0.85); gas = 1; }
    else if (t < 7) { rpm = en.redline + 100; gas = 1; }
    else { rpm = Math.max(1800, en.redline - (t - 7) * 2100); gas = 0; }
    au.frame(1 / 60, OY, [coche(1, tipo, { yo: true, rpm, gas, kmh: 60 })]);
  } });
  await wav(`motor_${tipo}.wav`, r, 0, r.dur, true);
  return { ...nivel(r), ralenti: nivel(r, 0.3, 0.8).rms, medio: nivel(r, 3, 4).rms, arriba: nivel(r, 5, 6).rms, corte: nivel(r, 6.2, 7).rms, retencion: nivel(r, 7.3, 9).rms };
};

// 2. ¿El tono sigue a las vueltas? A régimen fijo, la energía del espectro tiene que estar en los múltiplos de rpm/120
//    (los 12 primeros, ±1 %) y no en los de un régimen un 6 % distinto, y el armónico de las explosiones
//    (rpm/60 × cilindros/2) tiene que estar donde toca
P.fundamental = async (tipo) => {
  const sp = carById(tipo), en = sp.engine, out = [];
  const cil = cilindros(tipo);                                // explosiones por ciclo (audio/motor.js)
  for (const k of [0.3, 0.55, 0.85]) {
    const rpm = Math.round(en.redline * k);
    const r = await simula({ dur: 2.6, cuadro: (au) => au.frame(1 / 60, OY, [coche(1, tipo, { yo: true, rpm, gas: 1, kmh: 90 })]) });
    const S = espectro(r, 1.0, 65536), fc = rpm / 120, ff = fc * cil, pk = picos(S, 20, fc * 12.5, 30);
    const peine = (f0) => {                                    // fracción de la energía (20 Hz … 12,5 armónicos) en los dientes del peine
      let dentro = 0, total = 0;
      for (let i = Math.ceil(20 / S.hz); i < fc * 12.5 / S.hz; i++) { const f = i * S.hz, m = Math.round(f / f0); total += S.P[i]; if (m >= 1 && m <= 12 && Math.abs(f - m * f0) < Math.max(1.5, 0.01 * f)) dentro += S.P[i]; }
      return dentro / total;
    };
    const cerca = pk.filter((p) => Math.abs(p.f - ff) < Math.max(1.5, 0.006 * ff)).sort((a, b) => b.db - a.db)[0];
    const mayor = pk.slice().sort((a, b) => b.db - a.db)[0];
    out.push({ rpm, ciclo: +fc.toFixed(2), explosiones: +ff.toFixed(1), enArmonicos: +peine(fc).toFixed(3), enArmonicosMal: +peine(fc * 1.06).toFixed(3),
      dbExplosiones: cerca ? +cerca.db.toFixed(1) : null, fMedida: cerca ? +cerca.f.toFixed(2) : null, mayor: mayor ? +mayor.f.toFixed(1) : null, ordenMayor: mayor ? +(mayor.f / fc).toFixed(2) : null });
  }
  return out;
};

// 3. Brillo y nivel con gas y sin gas, al 60 % de la línea roja; y niveles en ralentí y arriba
P.brillo = async (tipo) => {
  const sp = carById(tipo), en = sp.engine, rpm = Math.round(en.redline * 0.6);
  const una = async (rpm, gas) => {
    const r = await simula({ dur: 3, cuadro: (au) => au.frame(1 / 60, OY, [coche(1, tipo, { yo: true, rpm, gas, kmh: 90 })]) });
    return { rms: nivel(r, 1, 2.9).rms, centroide: Math.round(centroide(espectroMedio(r, 1, 2.9))), pico: nivel(r, 1, 2.9).pico, comp: r.comp, lim: r.lim };
  };
  const con = await una(rpm, 1), sin = await una(rpm, 0), alto = await una(Math.round(en.redline * 0.9), 1), ral = await una(en.idle, 0);
  return { rpm, conGas: con, sinGas: sin, alto, ralenti: ral };
};

// 4. Chirrido: aparece con derrape y desaparece sin él (motor mudo para medir solo los efectos)
P.chirrido = async () => {
  const r = await simula({ dur: 5, vol: { volMotor: 0 }, cuadro: (au, t) => {
    const d = t > 1 && t < 3 ? 0.9 : 0;
    au.frame(1 / 60, OY, [coche(1, 'urbano', { yo: true, rpm: 4000, gas: 0.5, kmh: 80, derrape: d })]);
  } });
  const b = (a, c) => +banda(espectroMedio(r, a, c), 700, 4000).toFixed(1);
  // y una muestra para escuchar: derrape que entra y sale poco a poco, sobre asfalto y sobre tierra
  const m = await simula({ dur: 8, cuadro: (au, t) => {
    const d = Math.max(0, Math.sin(t * 1.3)) * (0.5 + 0.5 * Math.sin(t * 0.7 + 1));
    au.frame(1 / 60, OY, [coche(1, 'rambla', { yo: true, rpm: 3800 + 800 * d, gas: 0.4, kmh: 90 - 20 * d, derrape: d, suelo: t > 5.5 ? 2 : 0 })]);
  } });
  await wav('derrape.wav', m);
  return { antes: b(0.3, 1), durante: b(1.5, 3), despues: b(3.6, 5), nivelDurante: nivel(r, 1.5, 3).rms, ...nivel(r) };
};

// 5. Ocho coches a fondo y cerca, música de carrera al máximo, derrape, roce y un golpe cada medio segundo, con todos
//    los volúmenes a tope: no puede recortar
P.mezcla = async () => {
  let ultimo = -1;
  const r = await simula({ dur: 8, vol: { volGeneral: 1, volMotor: 1, volEfectos: 1, volMusica: 1, musicaCarrera: 1 }, antes: (au) => au.musica('carrera'), cuadro: (au, t) => {
    const cs = [coche(0, 'rambla', { yo: true, rpm: 6800, gas: 1, kmh: 190, derrape: 0.8, marcha: 4 })];
    for (let i = 1; i < 8; i++) cs.push(coche(i, TIPOS[i % 4], { x: (i % 2 ? -1 : 1) * (2 + i), z: -4 - i * 3, vx: 0, vz: -50, rpm: 5200 + i * 300, gas: 1, kmh: 180, marcha: 4, derrape: i === 3 ? 0.7 : 0 }));
    au.frame(1 / 60, { ...OY, vz: -52 }, cs);
    au.roce(0.8);
    const k = Math.floor(t * 2); if (k !== ultimo) { ultimo = k; au.golpe(6 + 3 * (k % 4), [0, 3, 20, 11, 2, 5, 10, 4][k % 8], 2, 0, -3); if (k % 3 === 0) au.aviso('vuelta'); }
  } });
  await wav('mezcla_tope.wav', r);
  return { ...nivel(r), comp: r.comp, compMax: r.compMax, lim: r.lim, limMax: r.limMax };
};

// 6. Un minuto de carrera a 60 fotogramas por segundo con ocho coches cambiando sin parar: frame() no crea nodos
P.nodos = async () => {
  let n0 = 0, o0 = 0, nFin = 0, oFin = 0, cuadros = 0;
  const r = await simula({ dur: 60, cuadro: (au, t, dt, k) => {
    if (k === 180) { n0 = cuenta.nodos; o0 = cuenta.ordenes; }                  // a los 3 s ya existen todas las voces
    const cs = [];
    for (let i = 0; i < 8; i++) {
      const tipo = TIPOS[i % 4], sp = carById(tipo), f = 0.5 + 0.5 * Math.sin(t * (0.7 + i * 0.13) + i);
      cs.push(coche(i, tipo, { yo: i === 0, x: 30 * Math.sin(t * 0.3 + i), z: -5 - 12 * i * (0.5 + 0.5 * Math.cos(t * 0.2 + i)), vx: 9 * Math.cos(t * 0.3 + i), vz: -40,
        rpm: sp.engine.idle + (sp.engine.redline - sp.engine.idle) * f, gas: Math.sin(t * 1.1 + i) > -0.3 ? 0.5 + 0.5 * Math.sin(t * 3 + i) : 0, kmh: 40 + 160 * f,
        derrape: Math.max(0, Math.sin(t * 0.9 + i * 2)), suelo: Math.sin(t * 0.4 + i) > 0.8 ? 2 : 0, marcha: 3 }));
    }
    au.frame(dt, { ...OY, vz: -40 }, cs); au.roce(Math.max(0, Math.sin(t * 2)));
    cuadros++; nFin = cuenta.nodos; oFin = cuenta.ordenes;
  } });
  return { ...nivel(r), cuadros, nodosCreados: nFin - n0, ordenesPorCuadro: +((oFin - o0) / (cuadros - 180)).toFixed(1), msRender: Math.round(r.ms), tiempoReal: +(r.ms / 60000).toFixed(3) };
};

// 7. Música: sin NaN ni recorte, nivel, equilibrio entre graves, medios y agudos, y el tempo medido
P.musica = async (nombre, dur, bpm, guardar) => {
  const r = await simula({ dur, fps: 20, vol: { volMusica: 1, musicaCarrera: 1 }, antes: (au) => au.musica(nombre), cuadro: (au) => au.tic() });
  if (guardar) await wav(`musica_${nombre}.wav`, r);
  // tempo medido: fuerza de los ataques en graves (< 150 Hz) a 1000 muestras/s y su autocorrelación alrededor de
  // 8 pulsos; el máximo dice cada cuánto se repite el compás de verdad
  const fsE = 1000, paso = r.sr / fsE, n = Math.floor(r.L.length / paso), env = new Float64Array(n), atq = new Float64Array(n);
  let y = 0, y2 = 0; const a = 1 - Math.exp(-2 * Math.PI * 150 / r.sr);
  for (let i = 0, k = 0, acc = 0; i < r.L.length; i++) { y += a * ((r.L[i] + r.R[i]) * 0.5 - y); y2 += a * (y - y2); acc += y2 * y2; if ((i + 1) % paso === 0 && k < n) { env[k++] = Math.sqrt(acc / paso); acc = 0; } }
  let golpes = 0, prev = -1000;
  for (let i = 4; i < n; i++) { atq[i] = Math.max(0, env[i] - env[i - 4]); if (atq[i] > 0.015 && i - prev > 120) { golpes++; prev = i; } }
  const beat = 60 / bpm, i0 = Math.floor(n * 0.3), acf = (lag) => { let e = 0; for (let i = i0; i + lag < n; i++) e += atq[i] * atq[i + lag]; return e; };
  let mejor = 0, lagM = 0;
  for (let lag = Math.floor(8 * beat * fsE * 0.97); lag <= 8 * beat * fsE * 1.03; lag++) { const e = acf(lag); if (e > mejor) { mejor = e; lagM = lag; } }
  const ea = acf(lagM - 1), ec = acf(lagM + 1), fino = lagM + 0.5 * (ea - ec) / (ea - 2 * mejor + ec), bpmMedido = 8 * 60 / (fino / fsE);
  const S = espectroMedio(r, Math.min(18, dur / 3), Math.min(dur, 50));
  return { ...nivel(r), golpes, bpmMedido: +bpmMedido.toFixed(2), comp: r.comp, lim: r.lim,
    graves: +(banda(S, 30, 200) - banda(S, 30, 16000)).toFixed(1), medios: +(banda(S, 200, 2500) - banda(S, 30, 16000)).toFixed(1), agudos: +(banda(S, 2500, 16000) - banda(S, 30, 16000)).toFixed(1) };
};
// el planificador no depende de cada cuánto se le llame: con tics a 60 por segundo o a saltos irregulares, sale lo mismo
P.planificador = async () => {
  const una = async (fps, salta) => simula({ dur: 12, fps, vol: { volMusica: 1 }, antes: (au) => au.musica('menu'), cuadro: (au, t, dt, k) => { if (!salta || (k * 7919) % 5 < 2) au.tic(); } });
  const a = await una(60, false), b = await una(30, true);
  let d = 0; for (let i = 0; i < a.L.length; i++) d = Math.max(d, Math.abs(a.L[i] - b.L[i]));
  return { difMax: d, rms: nivel(a).rms };
};
// cambio de pieza: fundido sin saltos ni silencios largos, y quitar la música la deja en silencio
P.fundidos = async () => {
  const r = await simula({ dur: 12, fps: 30, vol: { volMusica: 1 }, antes: (au) => au.musica('menu'), cuadro: (au, t, dt, k) => { if (k === 150) au.musica('resultado'); if (k === 270) au.musica(null); au.tic(); } });
  let salto = 0; for (let i = 1; i < r.L.length; i++) salto = Math.max(salto, Math.abs(r.L[i] - r.L[i - 1]));
  return { menu: nivel(r, 3, 5).rms, cruce: nivel(r, 5, 6).rms, resultado: nivel(r, 7, 9).rms, final: nivel(r, 11, 12).rms, saltoMax: +salto.toFixed(3), ...nivel(r) };
};

// 8. Cada sonido suelto: suena, no recorta, se acaba
P.efectos = async () => {
  const lista = [];
  for (const n of ['mover', 'ok', 'atras', 'error']) lista.push([`ui ${n}`, (au) => au.ui(n)]);
  for (const n of [3, 0]) lista.push([`cuenta ${n}`, (au) => au.cuenta(n)]);
  for (const n of ['sector', 'vuelta', 'record', 'meta', 'mal']) lista.push([`aviso ${n}`, (au) => au.aviso(n)]);
  for (const [n, tipo] of [['edificio', 0], ['valla', 2], ['quitamiedos', 3], ['seto', 4], ['plástico', 5], ['árbol', 10], ['farola', 11], ['coche', 20]]) for (const v of [3, 12]) lista.push([`golpe ${n} ${v} m/s`, (au) => au.golpe(v, tipo, 1, 0, -3)]);
  const out = {}, D = 2.5;
  // todos seguidos en un solo render (y en un WAV), cada uno en su hueco de 2,5 s
  const r = await simula({ dur: D * lista.length, fps: 20, cuadro: (au, t, dt, k) => { if (k % (D * 20) === 2) lista[Math.floor(k / (D * 20))][1](au); if (k === 0) au.frame(dt, OY, []); } });
  lista.forEach(([nombre], i) => {
    const a = i * D + 0.1, nv = nivel(r, a, a + D - 0.15);
    // duración: último instante por encima de −50 dBFS (ventanas de 10 ms)
    let fin = 0; const w = Math.floor(r.sr * 0.01);
    for (let j = Math.floor(a * r.sr); j + w < (a + D - 0.1) * r.sr; j += w) { let e = 0; for (let q = 0; q < w; q++) e += r.L[j + q] * r.L[j + q]; if (Math.sqrt(e / w) > 0.00316) fin = j / r.sr - a; }
    out[nombre] = { pico: nv.pico, rms: nv.rms, dura: +fin.toFixed(2), nan: nv.nan };
  });
  await wav('efectos.wav', r);
  return out;
};

// 9. Doppler, paneo y distancia: un rival pasa de izquierda a derecha a 40 m/s por delante del oyente
P.doppler = async () => {
  const v = 40, rpm = 5000;
  const r = await simula({ dur: 5, cuadro: (au, t) => au.frame(1 / 60, OY, [coche(7, 'urbano', { x: -100 + v * t, z: -8, vx: v, vz: 0, rpm, gas: 1, kmh: v * 3.6 })]) });
  const ff = rpm / 30;                                          // explosiones de un 4 cilindros
  const mide = (t) => { const S = espectro(r, t, 16384), pk = picos(S, ff * 0.8, ff * 1.25, 12).sort((a, b) => b.db - a.db)[0]; return pk ? pk.f : 0; };
  const f1 = mide(0.6), f2 = mide(4.0);
  const esperado = (t) => { const x = -100 + v * t, d = Math.hypot(x, 8), vr = -v * x / d; return ff * 343 / (343 - vr); };
  const e = (t, c) => banda(espectro(r, t, 8192, c), 60, 6000);
  await wav('pasada_doppler.wav', r);
  return { fLlega: +f1.toFixed(1), fSeVa: +f2.toFixed(1), esperadoLlega: +esperado(0.6 + 0.17).toFixed(1), esperadoSeVa: +esperado(4.0 + 0.17).toFixed(1),
    izqMenosDerAlLlegar: +(e(1.2, 'L') - e(1.2, 'R')).toFixed(1), izqMenosDerAlIrse: +(e(3.6, 'L') - e(3.6, 'R')).toFixed(1),
    lejos: nivel(r, 0, 0.4).rms, cerca: nivel(r, 2.3, 2.7).rms, ...nivel(r) };
};

// 10. Apagado, pausa y volúmenes en vivo
P.estados = async () => {
  const c = () => [coche(0, 'garraf', { yo: true, rpm: 5000, gas: 1, kmh: 120 }), coche(1, 'marina', { x: 4, z: -10, rpm: 6000, gas: 1, kmh: 120 })];
  // los coches dejan de venir en la lista
  let r = await simula({ dur: 3, cuadro: (au, t, dt) => au.frame(dt, OY, t < 1.5 ? c() : []) });
  const apagado = { antes: nivel(r, 0.8, 1.4).rms, a02s: nivel(r, 1.7, 1.8).rms, despues: nivel(r, 2.2, 3).rms };
  // silencio()
  r = await simula({ dur: 3, cuadro: (au, t, dt, k) => { if (k < 90) au.frame(dt, OY, c()); else if (k === 90) au.silencio(); } });
  const silencio = { antes: nivel(r, 0.8, 1.4).rms, despues: nivel(r, 2.2, 3).rms };
  // el juego deja de llamar a frame() sin avisar: los coches no se quedan sonando (lo corta tic())
  r = await simula({ dur: 3, cuadro: (au, t, dt, k) => { if (k < 90) au.frame(dt, OY, c()); else au.tic(); } });
  const sinFrame = { antes: nivel(r, 0.8, 1.4).rms, despues: nivel(r, 2.2, 3).rms };
  // pausa
  r = await simula({ dur: 4, cuadro: (au, t, dt, k) => { if (k === 90) au.pausa(true); if (k === 180) au.pausa(false); au.frame(dt, OY, c()); } });
  const pausa = { antes: nivel(r, 0.8, 1.4).rms, enPausa: nivel(r, 2, 2.9).rms, despues: nivel(r, 3.4, 4).rms, brilloAntes: Math.round(centroide(espectroMedio(r, 0.8, 1.4))), brilloEnPausa: Math.round(centroide(espectroMedio(r, 2, 2.9))) };
  // pausa como la hace el juego: deja de llamar a frame() mientras dura (los coches siguen de fondo); al volver sigue
  // llamando, o se va al menú sin más (pausa(false) y ningún frame(): se callan solos)
  r = await simula({ dur: 7, cuadro: (au, t, dt, k) => { if (k === 90) au.pausa(true); if (k === 180) au.pausa(false); if (k === 270) au.pausa(true); if (k === 300) au.pausa(false); if (k < 90 || (k >= 180 && k < 270)) au.frame(dt, OY, c()); else au.tic(); } });
  const pausaSinFrame = { antes: nivel(r, 0.8, 1.4).rms, enPausa: nivel(r, 2, 2.9).rms, despues: nivel(r, 3.4, 4.4).rms, alMenu: nivel(r, 6.3, 7).rms };
  // volumen del motor en vivo (ajustes.set → onChange)
  r = await simula({ dur: 3, cuadro: (au, t, dt, k, st) => { if (k === 90) st.set('volMotor', 0.2); au.frame(dt, OY, c()); } });
  const volumen = { a08: nivel(r, 0.8, 1.4).rms, a02: nivel(r, 2.2, 3).rms };
  // volumen general a cero
  r = await simula({ dur: 2, vol: { volGeneral: 0 }, antes: (au) => au.musica('menu'), cuadro: (au, t, dt) => au.frame(dt, OY, c()) });
  return { apagado, silencio, sinFrame, pausa, pausaSinFrame, volumen, generalACero: nivel(r, 0.5, 2).rms };
};

// 11. Una vuelta de mentira con de todo (para escuchar): semáforo, salida, cambios, frenada, curva derrapando,
//     bordillo, salto, golpe y roce, tierra, rivales que pasan, avisos y música de carrera con los ajustes por defecto
P.vuelta = async (tipo = 'garraf') => {
  const sp = carById(tipo), en = sp.engine, G = sp.gears, radio = sp.wheelR;
  const st = { v: 0, marcha: 1, rpm: en.idle, gas: 0, freno: 0, x: 0, tCambio: 9 };
  const rpmDe = (v, m) => v / radio * G[m - 1] * sp.final * 60 / (2 * Math.PI);
  const ev = new Set(), una = (k, f) => { if (!ev.has(k)) { ev.add(k); f(); } };
  const r = await simula({ dur: 36, antes: (au) => au.musica('carrera'), cuadro: (au, t, dt) => {
    // guion: [desde, gas, freno]
    const fase = t < 3.4 ? [0, 0] : t < 11 ? [1, 0] : t < 13.2 ? [0, 1] : t < 15 ? [0.45, 0] : t < 21.5 ? [1, 0] : t < 23 ? [0, 0.9] : t < 24.2 ? [0.2, 0] : t < 31 ? [1, 0] : t < 33 ? [0, 1] : [0, 0.3];
    st.gas += (fase[0] - st.gas) * Math.min(1, dt * 12); st.freno = fase[1]; st.tCambio += dt;
    const corte = st.tCambio < sp.shiftTime;
    const tirando = st.gas > 0.1 && !corte ? st.gas * (en.torque * G[st.marcha - 1] * sp.final * 0.9 / radio) / sp.mass : 0;
    const a = Math.min(tirando, 9) - st.freno * 10 - 0.4 - 0.0004 * st.v * st.v;
    st.v = Math.max(0, st.v + a * dt); st.x += st.v * dt;
    let rueda = rpmDe(st.v, st.marcha);
    if (st.tCambio > 0.4) {
      if (rueda > en.redline * 0.94 && st.marcha < G.length && st.gas > 0.2) { st.marcha++; st.tCambio = 0; }
      else if (st.marcha > 1 && rpmDe(st.v, st.marcha - 1) < en.redline * 0.6) { st.marcha--; st.tCambio = 0; }
    }
    rueda = rpmDe(st.v, st.marcha);
    const lanza = en.idle + st.gas * (en.launch - en.idle), quiere = Math.max(en.idle, st.marcha === 1 && rueda < lanza ? lanza : Math.min(rueda, en.redline + 150));
    st.rpm += (quiere - st.rpm) * Math.min(1, dt * (corte ? 9 : 18));
    if (t < 3.4) st.rpm = en.idle + (t > 2.2 ? 2600 * (0.5 + 0.5 * Math.sin((t - 2.2) * 9)) * Math.min(1, (t - 2.2) * 3) : 0);       // acelerones en la parrilla
    const derrape = t > 13.2 && t < 15.2 ? 0.25 + 0.5 * Math.sin((t - 13.2) * 1.57) : t > 3.4 && t < 4.4 ? 0.55 * (1 - (t - 3.4)) : t > 23 && t < 24 ? 0.35 : 0;
    const enAire = t > 20 && t < 20.55, suelo = t > 26 && t < 28.5 ? 2 : (t > 17 && t < 17.25) ? 1 : 0;
    const yo = coche(0, tipo, { yo: true, x: st.x, z: 0, y: enAire ? 0.5 * Math.sin((t - 20) / 0.55 * Math.PI) : 0, vx: st.v, vz: 0, rpm: st.rpm, gas: t < 3.4 ? (t > 2.2 ? 0.6 : 0) : st.gas, freno: st.freno, marcha: st.marcha, kmh: st.v * 3.6, derrape, suelo, ruedas: enAire ? 0 : 4 });
    // dos rivales: uno adelanta por la derecha hacia el segundo 8 y otro al que se alcanza hacia el 27
    const r1x = st.x - 60 + (t - 3.4) * 13, r2x = st.x + 90 - (t - 20) * 13;
    const cs = [yo, coche(1, 'marina', { x: r1x, z: 3.5, vx: st.v + 13, rpm: 5200 + 2600 * ((t * 0.37) % 1), gas: 1, kmh: (st.v + 13) * 3.6, marcha: 2 + (Math.floor(t * 0.37) % 3) }),
      coche(2, 'rambla', { x: r2x, z: -3.5, vx: st.v - 13, rpm: 4000 + 2500 * ((t * 0.29) % 1), gas: 0.9, kmh: Math.max(0, st.v - 13) * 3.6, marcha: 2 + (Math.floor(t * 0.29) % 3) })];
    au.frame(dt, { x: st.x - 6.5, y: 2, z: 0, fx: 1, fz: 0, vx: st.v, vz: 0 }, cs);
    if (t > 0.4) una('c3', () => au.cuenta(3)); if (t > 1.4) una('c2', () => au.cuenta(2)); if (t > 2.4) una('c1', () => au.cuenta(1)); if (t > 3.4) una('c0', () => au.cuenta(0));
    if (t > 18) una('sector', () => au.aviso('sector'));
    if (t > 23) una('golpe', () => au.golpe(7, 3, st.x + 2, 0, 1));
    au.roce(t > 23.05 && t < 24 ? 0.7 : 0);
    if (t > 29) una('golpe2', () => au.golpe(3, 5, st.x + 2, 0, -1));
    if (t > 33) una('meta', () => au.aviso('record'));
  } });
  await wav(`vuelta_${tipo}.wav`, r);
  return { ...nivel(r), comp: r.comp, compMax: r.compMax, lim: r.lim, limMax: r.limMax };
};

// 12. En vivo: antes de unlock() nada falla; después, el contexto corre y sale señal (se mide con un AnalyserNode)
P.enVivo = async () => {
  const st = ajustes(), au = new Audio(st), fallos = [];
  const prueba = (n, f) => { try { f(); } catch (e) { fallos.push(`${n}: ${e.message}`); } };
  prueba('antes', () => { au.frame(0.016, OY, [coche(0, 'urbano', { yo: true })]); au.golpe(5, 0, 0, 0, 0); au.roce(0.5); au.cuenta(3); au.aviso('vuelta'); au.ui('ok'); au.musica('menu'); au.pausa(true); au.pausa(false); au.silencio(); au.tic(); });
  const ok = au.unlock(); au.unlock();
  if (!ok || !au.ctx) return { fallos, ok: false };
  const an = au.ctx.createAnalyser(); an.fftSize = 2048; au.maestro.connect(an);
  const buf = new Float32Array(2048); let max = 0, cuadros = 0;
  const t0 = performance.now();
  await new Promise((fin) => {
    const paso = () => {
      const t = (performance.now() - t0) / 1000;
      prueba('frame', () => { au.frame(0.016, OY, [coche(0, 'garraf', { yo: true, rpm: 2000 + 4000 * (t % 1), gas: t % 1 < 0.8 ? 1 : 0, kmh: 100, derrape: 0.5 }), coche(1, 'marina', { x: 5, rpm: 5000, gas: 1 })]); });
      if (cuadros === 20) prueba('sueltos', () => { au.golpe(8, 3, 1, 0, -2); au.cuenta(0); au.aviso('record'); au.ui('ok'); au.roce(0.6); });
      an.getFloatTimeDomainData(buf); for (const v of buf) max = Math.max(max, Math.abs(v));
      cuadros++;
      if (t < 2.5) setTimeout(paso, 16); else fin();
    };
    paso();
  });
  const estado = au.ctx.state, sr = au.ctx.sampleRate, lat = au.ctx.baseLatency;
  prueba('fin', () => { au.musica(null); au.silencio(); au.destruye(); });
  return { ok: true, fallos, estado, sr, latencia: lat, picoAnalizador: +max.toFixed(3), cuadros };
};

// 14. Nitro: el soplido entra de golpe y sale en un cuarto de segundo, hay una capa grave de empuje y el motor se abre;
//     en un rival se oye más flojo y por su lado; y si el campo no viene es como si fuera 0
P.nitro = async () => {
  // la intensidad como la da el juego: sube con constante de 1/9 s y baja con 1/4 s
  const perfil = () => { let k = 0; return (t, dt) => { const on = t >= 1 && t < 3; k += ((on ? 1 : 0) - k) * Math.min(1, dt * (on ? 9 : 4)); return k; }; };
  const una = async (rival, conNitro) => {
    const nk = perfil();
    return simula({ dur: 4.5, cuadro: (au, t, dt) => {
      const n = conNitro ? nk(t, dt) : undefined;
      au.frame(dt, OY, rival ? [coche(5, 'rambla', { x: 7, z: -6, rpm: 5200, gas: 1, kmh: 150, nitro: n })] : [coche(0, 'urbano', { yo: true, rpm: 5200, gas: 1, kmh: 150, nitro: n })]);
    } });
  };
  // energía por encima de 3,5 kHz en ventanas de 10 ms (pasa-altos de un polo, dos veces)
  const agudos = (r) => {
    const a = Math.exp(-2 * Math.PI * 3500 / r.sr), w = Math.floor(r.sr * 0.01), out = [];
    let x1 = 0, y1 = 0, x2 = 0, y2 = 0, e = 0;
    for (let i = 0; i < r.L.length; i++) { const x = 0.5 * (r.L[i] + r.R[i]); y1 = a * (y1 + x - x1); x1 = x; y2 = a * (y2 + y1 - x2); x2 = y1; e += y2 * y2; if ((i + 1) % w === 0) { out.push(Math.sqrt(e / w)); e = 0; } }
    return out;
  };
  const yo = await una(false, true), sin = await una(false, false), cero = await simula({ dur: 4.5, cuadro: (au, t, dt) => au.frame(dt, OY, [coche(0, 'urbano', { yo: true, rpm: 5200, gas: 1, kmh: 150, nitro: 0 })]) });
  await wav('nitro.wav', yo);
  const env = agudos(yo), media = (a, b) => { let m = 0; for (let i = Math.round(a * 100); i < b * 100; i++) m += env[i]; return m / Math.round((b - a) * 100); };
  const base = media(0.5, 0.95), meseta = media(1.6, 2.9);
  let sube = null, baja = null;
  for (let i = 100; i < 200; i++) if (env[i] > base + 0.7 * (meseta - base)) { sube = (i - 100) * 10; break; }             // ms hasta el 70 % de la meseta
  for (let i = 300; i < 450; i++) { let m = 0; for (let j = 0; j < 3; j++) m += env[i + j] / 3; if (m < base + 0.15 * (meseta - base)) { baja = (i - 300) * 10; break; } }      // ms hasta quedarse en el 15 %
  const S1 = espectroMedio(yo, 1.6, 2.9), S0 = espectroMedio(sin, 1.6, 2.9);
  let dif = 0; for (let i = 0; i < sin.L.length; i++) dif = Math.max(dif, Math.abs(sin.L[i] - cero.L[i]));
  const rv = await una(true, true), R1 = espectroMedio(rv, 1.6, 2.9), R0 = espectroMedio(rv, 0.4, 0.95);
  const lado = (r, a, c) => banda(espectro(r, a, 8192, c), 2500, 8000);
  return { agudosDb: +(banda(S1, 5000, 10000) - banda(S0, 5000, 10000)).toFixed(1), gravesDb: +(banda(S1, 35, 130) - banda(S0, 35, 130)).toFixed(1),
    nivelDb: +(nivel(yo, 1.6, 2.9).rms - nivel(sin, 1.6, 2.9).rms).toFixed(1), brilloMotor: [Math.round(centroide(S0, 150, 3000)), Math.round(centroide(S1, 150, 3000))],
    subeMs: sube, bajaMs: baja, despuesDb: +(20 * Math.log10(media(3.8, 4.4) / base)).toFixed(1), sinCampoIgualQueCero: dif,
    rivalAgudosDb: +(banda(R1, 2500, 8000) - banda(R0, 2500, 8000)).toFixed(1), rivalDerMenosIzq: +(lado(rv, 2, 'R') - lado(rv, 2, 'L')).toFixed(1),
    rivalNivel: nivel(rv, 1.6, 2.9).rms, ...nivel(yo), comp: yo.comp, lim: yo.lim };
};

// 13. Compatibilidad: lo mismo sin OfflineAudioContext.suspend (Firefox no lo tiene), para comparar navegadores.
//     Todo se ordena en el instante 0 y se renderiza de un tirón: mezcla completa, un motor a régimen fijo (¿mismo
//     tono, nivel y brillo en todos?) y un navegador «viejo» sin StereoPanner.
P.compat = async () => {
  const sr = 48000, cosas = { suspend: typeof OfflineAudioContext.prototype.suspend === 'function', stereoPanner: 'createStereoPanner' in BaseAudioContext.prototype,
    constantSource: 'createConstantSource' in BaseAudioContext.prototype, webkitPrefijo: !window.AudioContext && !!window.webkitAudioContext, ua: navigator.userAgent };
  const render = async (dur, monta) => {
    const ctx = new OfflineAudioContext(2, sr * dur, sr), au = new Audio(ajustes(), { contexto: ctx });
    monta(au);
    const buf = await ctx.startRendering();
    return { L: buf.getChannelData(0), R: buf.getChannelData(1), sr, dur };
  };
  const todo = (au) => {
    for (let i = 0; i < 40; i++) au.frame(1 / 60, OY, [coche(0, 'garraf', { yo: true, rpm: 5000, gas: 1, kmh: 120, derrape: 0.6 }), coche(1, 'marina', { x: 6, z: -12, rpm: 6000, gas: 1, kmh: 120 }), coche(2, 'rambla', { x: -8, z: -20, rpm: 4000, gas: 1 })]);
    au.musica('menu'); au.mus.tic(0, 3.5);
    au.golpe(8, 3, 2, 0, -3); au.cuenta(0); au.aviso('record'); au.ui('ok'); au.roce(0.5);
  };
  const mezcla = await render(3, todo);
  const motor = await render(3, (au) => { for (let i = 0; i < 40; i++) au.frame(1 / 60, OY, [coche(0, 'urbano', { yo: true, rpm: 4200, gas: 1, kmh: 90 })]); });
  const S = espectro(motor, 1.2, 65536), pk = picos(S, 120, 160, 12).sort((a, b) => b.db - a.db)[0];
  const rival = await render(3, (au) => { for (let i = 0; i < 40; i++) au.frame(1 / 60, OY, [coche(3, 'marina', { x: 5, z: -9, rpm: 6000, gas: 1, kmh: 90 })]); });
  const musica = await render(6, (au) => { au.musica('resultado'); au.mus.tic(0, 6.5); });
  // sin StereoPanner (Safari anterior a 14.1): no debe fallar
  const guardado = BaseAudioContext.prototype.createStereoPanner; let viejo;
  try { delete BaseAudioContext.prototype.createStereoPanner; viejo = nivel(await render(2, todo), 0.5, 2); } catch (e) { viejo = { error: e.message }; }
  BaseAudioContext.prototype.createStereoPanner = guardado;
  return { cosas, mezcla: nivel(mezcla, 0.5, 3), motor: { ...nivel(motor, 1, 3), explosiones: pk ? +pk.f.toFixed(2) : null, esperado: 140, centroide: Math.round(centroide(espectroMedio(motor, 1, 2.9))) },
    rival: { ...nivel(rival, 1, 3), centroide: Math.round(centroide(espectroMedio(rival, 1, 2.9))) }, musica: nivel(musica, 1, 6), sinStereoPanner: viejo };
};

// 15. Una pasada del coche del jugador, solo el motor (sin música): ralentí, dos acelerones en vacío, salida a fondo
//     por las marchas, un segundo largo en la línea roja, soltar gas, frenada con reducciones y ralentí. Deja un WAV
//     por coche (pasada_<coche><sufijo>.wav) y mide lo que un oído juzgaría: nivel por fases, reparto por bandas,
//     lo que queda por encima de 300 Hz (lo que da el altavoz de un móvil) y saltos entre muestras (chasquidos).
const FASES = { ralenti: [0.25, 1.15], acelerones: [1.25, 2.95], aceleracion: [3.1, 11], corte: [11.15, 12.2], retencion: [12.35, 14.2], reduccion: [14.3, 17.4], final: [17.9, 19] };
function guionPasada(tipo) {
  const sp = carById(tipo), en = sp.engine, G = sp.gears, radio = sp.wheelR;
  const st = { v: 0, marcha: 1, rpm: en.idle, gas: 0, freno: 0, x: 0, tCambio: 9 };
  const rpmDe = (v, m) => v / radio * G[m - 1] * sp.final * 60 / (2 * Math.PI);
  return (t, dt) => {
    let gas = 0, freno = 0, libre = false, tope = false;
    if (t < 1.2) libre = true;
    else if (t < 3) { libre = true; const u = (t - 1.2) % 0.9; gas = u < 0.33 ? 1 : 0; }
    else if (t < 11) gas = 1;
    else if (t < 12.2) { gas = 1; tope = true; }
    else if (t < 14.2) gas = 0;
    else if (t < 17.5) freno = 1;
    st.gas += (gas - st.gas) * Math.min(1, dt * 14); st.freno = freno; st.tCambio += dt;
    if (libre) {                                                 // en vacío: las vueltas suben y bajan con el gas
      const quiere = en.idle + st.gas * (en.redline * 0.84 - en.idle);
      st.rpm += (quiere - st.rpm) * Math.min(1, dt * (quiere > st.rpm ? 7 : 3.2));
      return { rpm: st.rpm, gas: st.gas, freno: 0, marcha: 1, kmh: 0, v: 0, x: 0 };
    }
    const corte = st.tCambio < sp.shiftTime;
    const tirando = st.gas > 0.1 && !corte ? st.gas * (en.torque * G[st.marcha - 1] * sp.final * 0.9 / radio) / sp.mass : 0;
    const a = Math.min(tirando, 9.5) - st.freno * 9.5 - (st.gas < 0.1 ? 1.6 : 0.4) - 0.0004 * st.v * st.v;
    st.v = Math.max(0, st.v + a * dt); st.x += st.v * dt;
    if (st.tCambio > 0.4 && !tope) {
      if (rpmDe(st.v, st.marcha) > en.redline * 0.95 && st.marcha < G.length && st.gas > 0.2) { st.marcha++; st.tCambio = 0; }
      else if (st.marcha > 1 && rpmDe(st.v, st.marcha - 1) < en.redline * 0.52) { st.marcha--; st.tCambio = 0; }
    }
    const rueda = rpmDe(st.v, st.marcha), lanza = en.idle + st.gas * (en.launch - en.idle);
    let quiere = Math.max(en.idle, st.marcha === 1 && rueda < lanza ? lanza : Math.min(rueda, en.redline + 150));
    if (tope) { quiere = en.redline + 150; st.v = Math.max(st.v, 0.98 * en.redline / (G[st.marcha - 1] * sp.final * 60 / (2 * Math.PI)) * radio); }
    st.rpm += (quiere - st.rpm) * Math.min(1, dt * (corte ? 9 : 18));
    return { rpm: st.rpm, gas: st.gas, freno, marcha: st.marcha, kmh: st.v * 3.6, v: st.v, x: st.x };
  };
}
// reparto de la energía de un tramo por bandas (dB respecto al total del tramo) y niveles absolutos
function reparto(r, a, b) {
  const S = espectroMedio(r, a, b, 8192), tot = banda(S, 20, 20000), nv = nivel(r, a, b);
  const rel = (f0, f1) => +(banda(S, f0, f1) - tot).toFixed(1);
  // respuesta de un altavoz de móvil, a ojo: pasa-altos de 4.º orden en 350 Hz
  let em = 0, et = 0;
  for (let i = Math.ceil(20 / S.hz); i < S.P.length; i++) { const f = i * S.hz, w = Math.pow(f / 350, 8); et += S.P[i]; em += S.P[i] * w / (1 + w); }
  return { rms: nv.rms, pico: nv.pico, graves: rel(20, 150), cuerpo: rel(150, 600), medios: rel(600, 2000), presencia: rel(2000, 6000), aire: rel(6000, 20000),
    sobre300: +(nv.rms + banda(S, 300, 20000) - tot).toFixed(1), movil: +(nv.rms + 10 * Math.log10(em / et)).toFixed(1), centroide: Math.round(centroide(S)) };
}
P.pasada = async (tipo, sufijo = '') => {
  const paso = guionPasada(tipo);
  const r = await simula({ dur: 19, cuadro: (au, t, dt) => {
    const c = paso(t, dt);
    au.frame(dt, { x: c.x - 6.5, y: 2, z: 0, fx: 1, fz: 0, vx: c.v, vz: 0 }, [coche(0, tipo, { yo: true, x: c.x, z: 0, vx: c.v, vz: 0, rpm: c.rpm, gas: c.gas, freno: c.freno, marcha: c.marcha, kmh: c.kmh })]);
  } });
  await wav(`pasada_${tipo}${sufijo}.wav`, r);
  const fases = {};
  for (const [n, [a, b]] of Object.entries(FASES)) fases[n] = nivel(r, a, b).rms;
  // chasquidos: mayor salto entre muestras y cuántas segundas diferencias desmedidas
  const { salto, raros } = chasquidos(r);
  return { ...nivel(r), fases, acel: reparto(r, 3.1, 11), todo: reparto(r, 0.25, 19), saltoMax: +salto.toFixed(3), raros, comp: r.comp, compMax: r.compMax, lim: r.lim, limMax: r.limMax, ms: Math.round(r.ms) };
};
// 16. Textura a régimen fijo y a fondo: cuánta energía cae en los armónicos del ciclo (rpm/120) y cuánta entre ellos.
//     Un sintetizador da casi todo en los armónicos; un motor de verdad deja entre ellos el ruido de que ninguna
//     explosión es igual a la anterior. También la variación del nivel de una explosión a otra.
P.textura = async (tipo, k = 0.6) => {
  const sp = carById(tipo), en = sp.engine, rpm = Math.round(en.redline * k);
  const r = await simula({ dur: 3.4, cuadro: (au) => au.frame(1 / 60, OY, [coche(1, tipo, { yo: true, rpm, gas: 1, kmh: 90 })]) });
  const S = espectro(r, 1.2, 65536), fc = rpm / 120;
  let dentro = 0, fuera = 0;
  for (let i = Math.ceil(60 / S.hz); i < 8000 / S.hz; i++) { const f = i * S.hz, m = Math.round(f / fc); if (Math.abs(f - m * fc) < Math.max(2.2, 0.004 * f)) dentro += S.P[i]; else fuera += S.P[i]; }
  // nivel eficaz ciclo a ciclo (dos vueltas de cigüeñal): su desviación típica relativa
  const n = Math.round(r.sr / fc), e = [];
  for (let i = Math.floor(1.2 * r.sr); i + n < 3.2 * r.sr; i += n) { let a = 0; for (let j = 0; j < n; j++) { const v = 0.5 * (r.L[i + j] + r.R[i + j]); a += v * v; } e.push(Math.sqrt(a / n)); }
  const m = e.reduce((a, b) => a + b, 0) / e.length, sd = Math.sqrt(e.reduce((a, b) => a + (b - m) * (b - m), 0) / e.length);
  return { rpm, armonicosRuido: +(10 * Math.log10(dentro / Math.max(fuera, 1e-20))).toFixed(1), variacionCiclo: +(100 * sd / m).toFixed(1), ...reparto(r, 1.2, 3.3) };
};
// 17. Coste: 30 s con el jugador y 7 rivales, 60 fotogramas por segundo
P.coste = async () => {
  const r = await simula({ dur: 30, cuadro: (au, t, dt) => {
    const cs = [];
    for (let i = 0; i < 8; i++) {
      const tipo = TIPOS[i % 4], sp = carById(tipo), f = 0.5 + 0.5 * Math.sin(t * (0.7 + i * 0.13) + i);
      cs.push(coche(i, tipo, { yo: i === 0, x: i ? 30 * Math.sin(t * 0.3 + i) : 0, z: i ? -5 - 12 * i * (0.5 + 0.5 * Math.cos(t * 0.2 + i)) : -6, vx: 0, vz: -40,
        rpm: sp.engine.idle + (sp.engine.redline - sp.engine.idle) * f, gas: Math.sin(t * 1.1 + i) > -0.3 ? 0.5 + 0.5 * Math.sin(t * 3 + i) : 0, kmh: 40 + 160 * f, derrape: Math.max(0, Math.sin(t * 0.9 + i * 2)), marcha: 3 }));
    }
    au.frame(dt, { ...OY, vz: -40 }, cs);
  } });
  return { ...nivel(r), ms: Math.round(r.ms), tiempoReal: +(r.ms / 30000).toFixed(3) };
};

window.P = P;
window.T = { simula, nivel, chasquidos, espectro, espectroMedio, centroide, banda, picos, coche, ajustes, wav, OY, cuenta, Audio, carById };      // para trastear desde fuera
window.listo = true;
