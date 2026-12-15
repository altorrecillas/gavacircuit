// El sonido de los motores, sin altavoces: renderiza cada coche con OfflineAudioContext en un Chromium sin ventana y mide.
//   node tools/test/audio_motores.mjs [coche ...]        (necesita el servidor local en el puerto 8140)
//   ANTES=1     el mismo recorrido con la síntesis de respaldo (sin grabaciones): deja antes_<coche>.wav
//   SOLO=guion  solo el recorrido (guion | fijo | rivales | respaldo | efectos | coste)
// Por cada coche, el mismo recorrido de 18 s: ralentí, acelerón en vacío, barrido a fondo hasta la línea roja, un segundo
// en el corte, soltar gas y retener, tres marchas a fondo y frenada reduciendo. Deja despues_<coche>.wav y efectos.wav en
// tools/audio_pruebas/wav/ (44,1 kHz, 16 bits) y comprueba: sin errores, sin chasquidos, sin recortes, la frecuencia
// de explosión medida es rpm × cilindros / 120 (±3 %) y el nivel se parece al de la síntesis de antes (referencia en
// tools/audio_pruebas/referencia_motores.json). Después: un rival que pasa, con grabaciones y sin ellas; los derrapes y los
// golpes, uno por uno (efectos.wav, y antes_efectos.wav con la síntesis); y lo que cuesta todo, en el hilo principal y en
// el del audio (los dos procesadores, cronometrados aquí mismo en node).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;
const AQUI = path.dirname(fileURLToPath(import.meta.url)), PRUEBAS = path.join(AQUI, '../audio_pruebas'), WAV = path.join(PRUEBAS, 'wav');
const BASE = process.env.BASE || 'http://127.0.0.1:8140/', ANTES = !!process.env.ANTES, SOLO = process.env.SOLO || '';
const REF = path.join(PRUEBAS, 'referencia_motores.json');
fs.mkdirSync(WAV, { recursive: true });
let fallos = 0;
const mira = (ok, texto) => { if (!ok) fallos++; console.log(`   ${ok ? 'bien ' : 'FALLA'}  ${texto}`); };
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'], protocolTimeout: 900000 });
const page = await browser.newPage(), errs = [];
page.on('pageerror', (e) => errs.push('[excepción] ' + String(e.stack || e).slice(0, 400)));
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 300)); });
const trozos = [];
await page.exposeFunction('__trozo', (b64) => { trozos.push(Buffer.from(b64, 'base64')); });
await page.goto(`${BASE}tools/audio_pruebas/pagina.html`, { waitUntil: 'load' });
await page.waitForFunction('window.listo === true', { timeout: 30000 });

// ---- lado del navegador: el recorrido y las medidas ------------------------------------------------------------------
await page.evaluate(() => {
  const { simula, nivel, chasquidos, espectro, espectroMedio, centroide, banda, coche, carById, OY } = window.T, M = window.M = {};
  let ultimo = null;
  // las vueltas, el gas y la marcha en cada instante (18 s)
  M.guion = (tipo) => {
    const sp = carById(tipo), en = sp.engine, G = sp.gears, R = en.redline, I = en.idle;
    const st = { rpm: I, gas: 0, marcha: 1, v: 0, tc: 9 };
    const de = (v, m) => v * G[m - 1];                       // v en «rpm por relación»
    return (t, dt) => {
      let gas = 0, freno = 0, rpm;
      st.tc += dt;
      if (t < 1.4) rpm = I;
      else if (t < 3) { gas = t < 1.75 ? 1 : 0; const q = I + st.gas * (R * 0.8 - I); rpm = st.rpm + (q - st.rpm) * Math.min(1, dt * (q > st.rpm ? 7 : 3)); }
      else if (t < 9) { gas = 1; const u = (t - 3) / 6; rpm = Math.max(1300, I) + (R - Math.max(1300, I)) * Math.pow(u, 0.9); }
      else if (t < 10) { gas = 1; rpm = R + 150; }
      else if (t < 12.6) { rpm = R - (t - 10) / 2.6 * (R - 2600); st.marcha = 2; st.v = rpm / G[1]; }
      else if (t < 15) {
        gas = 1; st.v += dt * (R * 0.62 / G[1]) * (2.1 / Math.sqrt(st.marcha));
        if (de(st.v, st.marcha) > R * 0.96 && st.marcha < 5 && st.tc > 0.35) { st.marcha++; st.tc = 0; }
        const corte = st.tc < sp.shiftTime, q = Math.min(R, de(st.v, st.marcha));
        rpm = st.rpm + (q - st.rpm) * Math.min(1, dt * (corte ? 9 : 18));
      } else if (t < 17.2) {
        freno = 1; st.v = Math.max(I / G[0], st.v - dt * st.v * 0.75);
        if (st.marcha > 1 && de(st.v, st.marcha - 1) < R * 0.78 && st.tc > 0.35) { st.marcha--; st.tc = 0; }
        rpm = st.rpm + (Math.max(I, de(st.v, st.marcha)) - st.rpm) * Math.min(1, dt * 18);
      } else rpm = st.rpm + (I - st.rpm) * Math.min(1, dt * 5);
      st.gas += (gas - st.gas) * Math.min(1, dt * 25); st.rpm = rpm;
      return { rpm, gas: st.gas, freno, marcha: t < 10 ? 2 : st.marcha, kmh: t < 3 ? 0 : 20 + 120 * rpm / R };
    };
  };
  M.recorre = async (tipo, sint) => {
    const paso = M.guion(tipo);
    const r = ultimo = await simula({ dur: 18, sr: 44100, sinMuestras: sint, cuadro: (au, t, dt) => au.frame(dt, OY, [coche(0, tipo, { yo: true, ...paso(t, dt) })]) });
    const { salto, raros, tRaro, peor } = chasquidos(r);
    const f = (a, b) => nivel(r, a, b).rms;
    return { ...nivel(r), salto: +salto.toFixed(3), raros, peor, tRaro: +tRaro.toFixed(2), comp: r.comp, compMax: r.compMax, lim: r.lim, limMax: r.limMax, ms: Math.round(r.ms),
      fases: { ralenti: f(0.4, 1.3), barrido: f(3.1, 9), corte: f(9.1, 10), retencion: f(10.2, 12.5), marchas: f(12.8, 15), reduccion: f(15.2, 17.2) } };
  };
  // régimen fijo: nivel y reparto por bandas, y la frecuencia de explosión medida sobre el espectro
  M.fijo = async (tipo, rpm, gas, cil, sint) => {
    const r = await simula({ dur: 3.2, sr: 44100, sinMuestras: sint, cuadro: (au) => au.frame(1 / 60, OY, [coche(0, tipo, { yo: true, rpm, gas, kmh: 90 })]) });
    const S = espectroMedio(r, 1, 3.1, 8192), tot = banda(S, 20, 20000), nv = nivel(r, 1, 3.1), b = (f0, f1) => +(nv.rms + banda(S, f0, f1) - tot).toFixed(1);
    // la frecuencia de explosión: el peine de armónicos (1 a 6) que más energía recoge, entre 0,8 y 1,25 veces la esperada
    const E = espectro(r, 1.1, 65536), f0 = rpm * cil / 120;
    let mejor = 0, fm = 0;
    for (let k = 0.8; k <= 1.25; k += 0.0005) { let e = 0; for (let h = 1; h <= 6; h++) { const i = Math.round(f0 * k * h / E.hz); let m = 0; for (let j = i - 2; j <= i + 2; j++) m = Math.max(m, E.P[j] || 0); e += Math.sqrt(m); } if (e > mejor) { mejor = e; fm = f0 * k; } }
    // cuánto hay entre armónicos del ciclo (aspereza: un sintetizador lo deja casi vacío) y cuántos armónicos de explosión asoman
    const fc = rpm / 120; let dentro = 0, fuera = 0;
    for (let i = Math.ceil(60 / E.hz); i < 8000 / E.hz; i++) { const f = i * E.hz, m = Math.round(f / fc); if (Math.abs(f - m * fc) < Math.max(2.2, 0.004 * f)) dentro += E.P[i]; else fuera += E.P[i]; }
    return { rms: nv.rms, pico: nv.pico, graves: b(20, 150), cuerpo: b(150, 600), medios: b(600, 2000), presencia: b(2000, 6000), aire: b(6000, 20000), centroide: Math.round(centroide(S)),
      explosion: +fm.toFixed(1), esperada: +f0.toFixed(1), armonicosRuido: +(10 * Math.log10(dentro / Math.max(fuera, 1e-20))).toFixed(1) };
  };
  // el coche que se oye es otro: parado a la derecha a 9 m, a fondo, y pasando de largo a 45 m/s
  M.rival = async (tipo, sint) => {
    const r = await simula({ dur: 3, sr: 44100, sinMuestras: sint, cuadro: (au) => au.frame(1 / 60, OY, [coche(1, tipo, { x: 9, z: 0, rpm: 5000, gas: 1, kmh: 120 })]) });
    const S = espectroMedio(r, 1, 2.9, 8192);
    const q = await simula({ dur: 5, sr: 44100, sinMuestras: sint, cuadro: (au, t, dt) => au.frame(dt, OY, [coche(1, tipo, { x: 6, z: -110 + 45 * t, vz: 45, rpm: 5600, gas: 1, kmh: 160 })]) });
    const c = chasquidos(q), e = (a, b) => nivel(q, a, b).rms;
    return { rms: nivel(r, 1, 2.9).rms, centroide: Math.round(centroide(S)), lejos: e(0.3, 1), cerca: e(2.2, 2.7), despues: e(4, 4.8), pico: nivel(q).pico, nan: nivel(q).nan, ...c };
  };
  // Respaldo. Las grabaciones llegan a media carrera (a los 2 s): el cambio no se nota en el nivel ni hace ruido. Y si el
  // navegador no sabe decodificarlas, sigue la síntesis. Devuelve el nivel antes, durante y después del cambio
  M.respaldo = async (tipo, rota) => {
    const ctx = new OfflineAudioContext(2, 5 * 44100, 44100), audio = new window.T.Audio(window.T.ajustes(), { contexto: ctx });
    await window.T.Audio.prepara(ctx, { muestras: false });
    if (rota) ctx.decodeAudioData = (d, si, no) => { const p = Promise.reject(new DOMException('no', 'EncodingError')); p.catch(() => {}); if (no) no(new DOMException('no', 'EncodingError')); return p; };
    let ok = null;
    const c = coche(0, tipo, { yo: true, rpm: 4500, gas: 1, kmh: 100 }), o = coche(1, 'garraf', { x: 8, rpm: 5000, gas: 1, kmh: 100 }), cuadro = () => audio.frame(1 / 60, OY, [c, o]);
    cuadro();
    for (let k = 1; k < 298; k++) ctx.suspend(k / 60).then(async () => { if (k === 120) ok = await window.T.Audio.prepara(ctx).then(() => !!audio.motores.rico && true); cuadro(); ctx.resume(); });
    const b = await ctx.startRendering(), r = { L: b.getChannelData(0), R: b.getChannelData(1), sr: 44100, dur: 5 };
    const n = (a, z) => nivel(r, a, z).rms;
    return { ok, grabado: audio.motores.rico.grabado, antes: n(1, 2), cambio: [2, 2.1, 2.2, 2.3, 2.4].map((t) => n(t, t + 0.1)), despues: n(3, 4.9), ...chasquidos(r) };
  };
  // derrapes y golpes, sin motor. Cada suceso: [nombre, desde, hasta]
  M.SUCESOS = [['derrape que crece', 0.5, 3.4], ['derrape largo', 4, 6.4], ['derrape en tierra', 7, 9], ['frenada a fondo', 9.6, 11.2], ['muro flojo (2 m/s)', 12, 12.6], ['muro medio (6 m/s)', 13, 13.9], ['muro fuerte (14 m/s)', 14.3, 15.6],
    ['valla (8 m/s)', 16, 17], ['coche flojo (3 m/s)', 17.4, 18], ['coche fuerte (13 m/s)', 18.6, 20], ['árbol (9 m/s)', 20.4, 21.2], ['ventanilla', 21.6, 22.8], ['faro', 23.2, 23.8], ['pieza', 24.2, 25], ['muro medio otra vez', 25.4, 26.3], ['muro fuerte otra vez', 26.7, 28]];
  M.efectos = async (sint) => {
    const puntos = [[12, 2, 1], [13, 6, 0], [14.3, 14, 1], [16, 8, 2], [17.4, 3, 20], [18.6, 13, 20], [20.4, 9, 10], [25.4, 6, 0], [26.7, 14, 1]], rotos = [[21.6, 'cristal', 1], [23.2, 'faro', 0.8], [24.2, 'pieza', 0.8]];
    let i = 0, j = 0;
    const r = ultimo = await simula({ dur: 28.4, sr: 44100, vol: { volMotor: 0 }, sinMuestras: sint, cuadro: (au, t, dt) => {
      const o = { yo: true, kmh: 0, derrape: 0, cruce: 0, suelo: 0, freno: 0 };
      if (t > 0.5 && t < 3.4) { o.kmh = 85; o.derrape = 0.15 + 0.8 * (t - 0.5) / 2.9; o.cruce = 0.5 * (t - 0.5) / 2.9; }
      else if (t > 4 && t < 6.4) { o.kmh = 110 - 20 * (t - 4); o.derrape = 0.75; o.cruce = 0.3 + 0.15 * Math.sin(t * 4); }
      else if (t > 6.6 && t < 9.1) { o.suelo = 2; o.kmh = 70; if (t > 7 && t < 9) { o.derrape = 0.7; o.cruce = 0.4; } }
      else if (t > 9.6 && t < 11.2) { o.freno = 1; o.kmh = 150 - 85 * (t - 9.6); }
      au.frame(dt, OY, [coche(0, 'urbano', o)]);
      if (i < puntos.length && t >= puntos[i][0]) { au.golpe(puntos[i][1], puntos[i][2], 0, 0.5, -4); i++; }
      if (j < rotos.length && t >= rotos[j][0]) { au.rompe(rotos[j][1], rotos[j][2], 0, 0.5, -4); j++; }
    } });
    // de cada suceso, sus 100 ms más fuertes y su centroide
    const S = M.SUCESOS.map(([n, a, b]) => { let m = -99, tm = a; for (let t = a; t < b - 0.1; t += 0.02) { const v = nivel(r, t, t + 0.1).rms; if (v > m) { m = v; tm = t; } } return [n, +m.toFixed(1), Math.round(centroide(espectro(r, Math.max(0, tm - 0.02), 8192)))]; });
    return { ...nivel(r), sucesos: S };
  };
  // hilo principal: lo que tarda audio.frame() (µs) y el render sin conexión de 10 s
  M.coste = async (n, sint) => {
    const T = [], paso = M.guion('urbano'), tipos = ['urbano', 'rambla', 'garraf', 'marina'], G = tipos.map((x) => M.guion(x));
    const r = await simula({ dur: 12, sinMuestras: sint, cuadro: (au, t, dt) => {
      const L = [coche(0, 'urbano', { yo: true, ...paso(t + 3, dt) })];
      for (let k = 1; k < n; k++) { const g = G[k % 4]; L.push(coche(k, tipos[k % 4], { x: -4 + 3 * (k % 3), z: -8 * k + 20 + 2 * Math.sin(t + k), ...(k < 5 ? g(t + 3, dt) : { rpm: 4000 + 2000 * Math.sin(t + k), gas: 1, kmh: 100 }), derrape: k === 2 ? 0.6 : 0 })); }
      const a = performance.now(); au.frame(dt, OY, L); T.push(performance.now() - a);
    } });
    // (el reloj del navegador va a saltos de 0,1 ms: la media de muchos fotogramas sí es buena)
    return { media: Math.round(T.reduce((a, b) => a + b, 0) / T.length * 1000), render: Math.round(r.ms) };
  };
  M.guarda = async () => {
    const r = ultimo, n = r.L.length, pcm = new Int16Array(n * 2), q = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 32767)));
    for (let i = 0; i < n; i++) { pcm[2 * i] = q(r.L[i]); pcm[2 * i + 1] = q(r.R[i]); }
    const b = new Uint8Array(pcm.buffer), T = 3 << 20;
    for (let k = 0; k < b.length; k += T) { const sub = b.subarray(k, k + T); let s = ''; for (let i = 0; i < sub.length; i += 0x8000) s += String.fromCharCode.apply(null, sub.subarray(i, i + 0x8000)); await window.__trozo(btoa(s)); }
    return r.sr;
  };
});
const ev = (f, ...a) => page.evaluate(f, ...a);
async function guarda(nombre) {
  trozos.length = 0;
  const sr = await ev(() => window.M.guarda()), pcm = Buffer.concat(trozos), cab = Buffer.alloc(44);
  cab.write('RIFF', 0); cab.writeUInt32LE(36 + pcm.length, 4); cab.write('WAVEfmt ', 8); cab.writeUInt32LE(16, 16); cab.writeUInt16LE(1, 20); cab.writeUInt16LE(2, 22);
  cab.writeUInt32LE(sr, 24); cab.writeUInt32LE(sr * 4, 28); cab.writeUInt16LE(4, 32); cab.writeUInt16LE(16, 34); cab.write('data', 36); cab.writeUInt32LE(pcm.length, 40);
  fs.writeFileSync(path.join(WAV, nombre), Buffer.concat([cab, pcm]));
}

const CIL = { urbano: 4, rambla: 8, garraf: 5, marina: 10 };
const cuales = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(CIL);
let ref = {}; try { ref = JSON.parse(fs.readFileSync(REF, 'utf8')); } catch (_) { /* aún no hay */ }
const toca = (n) => !SOLO || SOLO.split(',').includes(n);
for (const c of cuales) {
  console.log(`\n== ${c}${ANTES ? ' (síntesis)' : ''}`);
  const R = ref[c] || (ref[c] = {});
  if (toca('guion')) {
    const r = await ev((c, s) => window.M.recorre(c, s), c, ANTES);
    await guarda(`${ANTES ? 'antes' : 'despues'}_${c}.wav`);
    console.log(`  fases (dBFS): ${Object.entries(r.fases).map(([k, v]) => `${k} ${v}`).join('  ')}`);
    console.log(`  pico ${r.pico}  salto ${r.salto}  chasquidos ${r.raros} (el pico más suelto, ${r.peor} veces lo de alrededor)${r.raros ? ` (el último a los ${r.tRaro} s)` : ''}  compresor ${r.comp} (máx. ${r.compMax})  limitador ${r.lim} (máx. ${r.limMax})  render ${r.ms} ms`);
    mira(r.nan === 0 && r.pico < 1, `sin NaN y sin recortes (pico ${r.pico})`);
    mira(r.raros === 0, `sin chasquidos (salto máximo ${r.salto})`);
    if (ANTES) R.guion = r.fases;
    else if (R.guion) for (const k in r.fases) mira(Math.abs(r.fases[k] - R.guion[k]) < (k === 'ralenti' || k === 'reduccion' || k === 'retencion' ? 5 : 3), `${k}: nivel parecido al de antes (${r.fases[k]} frente a ${R.guion[k]} dBFS)`);
  }
  if (toca('fijo')) {
    for (const [rpm, gas] of [[2000, 1], [4000, 1], [6000, 1], [4000, 0]]) {
      const k = `${rpm}${gas ? '' : 'r'}`, r = await ev((...a) => window.M.fijo(...a), c, rpm, gas, CIL[c], ANTES), a = R[k];
      const l = (x) => `${x.rms} dB  <150 ${x.graves}  150–600 ${x.cuerpo}  600–2k ${x.medios}  2–6k ${x.presencia}  >6k ${x.aire}  centroide ${x.centroide} Hz  armónicos/ruido ${x.armonicosRuido}`;
      console.log(`  ${rpm} rpm ${gas ? 'a fondo ' : 'sin gas'}  ${l(r)}`);
      if (a && !ANTES) console.log(`  ${''.padEnd(17)}  antes: ${l(a)}`);
      if (gas) mira(Math.abs(r.explosion / r.esperada - 1) < 0.03, `${rpm} rpm: explosiones a ${r.explosion} Hz (esperado ${r.esperada})`);
      if (ANTES) R[k] = r; else if (a && gas) mira(Math.abs(r.rms - a.rms) < 3, `${rpm} rpm: nivel parecido (${r.rms} frente a ${a.rms} dBFS)`);
    }
  }
}
if (!ANTES && toca('rivales')) {
  console.log('\n== rivales (un coche a 9 m y otro que pasa a 45 m/s)');
  for (const c of cuales) {
    const a = await ev((c) => window.M.rival(c, true), c), r = await ev((c) => window.M.rival(c, false), c);
    console.log(`  ${c.padEnd(7)} ${r.rms} dBFS, centroide ${r.centroide} Hz (antes ${a.rms}, ${a.centroide})   pasando: lejos ${r.lejos}  al lado ${r.cerca}  después ${r.despues} (antes ${a.lejos}  ${a.cerca}  ${a.despues})`);
    mira(r.nan === 0 && r.pico < 1 && r.raros === 0, `${c}: sin NaN, recortes ni chasquidos (pico ${r.pico}, lo más suelto ${r.peor} veces)`);
    mira(Math.abs(r.rms - a.rms) < 3 && Math.abs(r.cerca - a.cerca) < 3, `${c}: nivel parecido al de antes`);
  }
}
if (!ANTES && toca('respaldo')) {
  console.log('\n== respaldo (a 4500 rpm, con un rival al lado)');
  for (const c of cuales) {
    const r = await ev((c) => window.M.respaldo(c, false), c), todo = [r.antes, ...r.cambio, r.despues];
    console.log(`  ${c.padEnd(7)} síntesis ${r.antes} dBFS → cambio ${r.cambio.join(' ')} → grabación ${r.despues}`);
    mira(r.grabado && r.raros === 0 && Math.max(...todo) - Math.min(...todo) < 4.5, `${c}: las grabaciones entran a media carrera sin salto ni chasquido (lo más suelto, ${r.peor} veces)`);
  }
  const r = await ev(() => window.M.respaldo('urbano', true));
  mira(!r.grabado && Math.abs(r.despues - r.antes) < 1, `si no se pueden decodificar, sigue la síntesis (${r.antes} → ${r.despues} dBFS)`);
}
if (!ANTES && toca('efectos')) {
  console.log('\n== derrapes y golpes (los 100 ms más fuertes de cada uno y su centroide)');
  const a = await ev(() => window.M.efectos(true)); await guarda('antes_efectos.wav');
  const r = await ev(() => window.M.efectos(false)); await guarda('efectos.wav');
  r.sucesos.forEach(([n, v, f], i) => console.log(`  ${n.padEnd(24)} ${String(v).padStart(6)} dBFS ${String(f).padStart(5)} Hz    antes ${String(a.sucesos[i][1]).padStart(6)} dBFS ${String(a.sucesos[i][2]).padStart(5)} Hz`));
  mira(r.nan === 0 && r.pico < 1, `sin NaN y sin recortes (pico ${r.pico})`);
  const S = r.sucesos.map((x) => x[1]);
  mira(S[4] < S[5] && S[5] < S[6] && S[8] < S[9], 'el golpe suena más fuerte cuanto más fuerte es');
  r.sucesos.forEach(([n, v], i) => { if (n !== 'frenada a fondo' && Math.abs(v - a.sucesos[i][1]) > 6) mira(false, `${n}: nivel muy distinto al de antes`); });
}
if (!ANTES && toca('coste')) {
  console.log('\n== coste');
  for (const n of [1, 8]) {
    const a = await ev((n) => window.M.coste(n, true), n), r = await ev((n) => window.M.coste(n, false), n);
    console.log(`  audio.frame con ${n === 1 ? '1 coche ' : '8 coches'}: ${r.media} µs de media, antes ${a.media}   | 12 s sin conexión, todo incluido: ${r.render} ms, antes ${a.render} ms`);
  }
  await procesadores();
}
// µs por bloque de 128 muestras (2,67 ms a 48 kHz) de cada procesador, con el mismo V8 que el navegador
async function procesadores() {
  const { procesador } = await import('../../src/game/audio/motorWorklet.js'), { procesadorGrano } = await import('../../src/game/audio/granoWorklet.js'), { MOTORES } = await import('../../src/game/audio/motor.js');
  const clases = {};
  globalThis.sampleRate = 48000;
  globalThis.AudioWorkletProcessor = class { constructor() { this.port = { postMessage() {}, onmessage: null }; } };
  globalThis.registerProcessor = (n, c) => { clases[n] = c; };
  procesador('motor'); procesadorGrano('grano');
  // un banco de mentira con la forma de los de verdad: 11 s de 1200 a 7200 rpm
  const sr = 48000, N = 11 * sr, d = new Int16Array(N), pos = [0], banco = {};
  for (let i = 0; i < N; i++) d[i] = 12000 * Math.sin(i * 0.03) + 6000 * (Math.random() - 0.5);
  for (let p = 0; p < N - 6000;) { const rpm = 1200 * Math.pow(6, p / N); p += sr * 120 / rpm; pos.push(Math.min(N - 4, p)); }
  const capa = () => ({ d, k: 1, sr, pos: Float32Array.from(pos) });
  banco.urbano = [capa(), capa()];
  new clases.grano({ processorOptions: { mudo: true, bancos: banco } });
  const w = MOTORES.urbano.w, mide = (p, q) => {
    const out = [[new Float32Array(128)]], par = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, new Float32Array(k === 'f' ? 128 : 1).fill(v)]));
    const P = par({ f: 45, dop: 1, carga: 1, gas: 1, lim: 0, pet: 0, bang: 0, ...q });
    for (let i = 0; i < 4000; i++) p.process([], out, P);
    const t = process.hrtime.bigint(); for (let i = 0; i < 20000; i++) p.process([], out, P);
    return (Number(process.hrtime.bigint() - t) / 20000 / 1000).toFixed(1);
  };
  const sint = new clases.motor({ processorOptions: { def: { ...w, ref: [2800 / 120, 5000 / 120] } } }), g = new clases.grano({ processorOptions: { coche: 'urbano', def: { ret: 0.3, tubo: w.tubo, cola: w.cola, pet: w.pet } } }), b = new clases.grano({ processorOptions: { coche: 'urbano', def: { ret: 0.4 }, barato: true } });
  console.log(`  por bloque de 2,67 ms: jugador grabado ${mide(g, {})} µs a fondo, ${mide(g, { carga: 0.5 })} con las dos capas, ${mide(g, { carga: 0, pet: 0.5 })} reteniendo y petardeando (el sintetizador, ${mide(sint, {})})   | cada rival grabado ${mide(b, {})} µs, ${mide(b, { carga: 0.5 })} con las dos capas`);
}
if (ANTES) fs.writeFileSync(REF, JSON.stringify(ref, null, 1));
console.log(`\nerrores: ${errs.length}`);
for (const e of errs.slice(0, 8)) console.log('  ' + e);
await browser.close();
console.log(fallos ? `${fallos} fallos` : 'Todo bien');
process.exit(fallos || errs.length ? 1 : 0);
