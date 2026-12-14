// Banco de sonido de Gavá Circuit (tools/audio_demo.html): todos los sonidos de src/game/audio.js, a mano.
// No es parte del juego. Usa el módulo tal cual lo usa el juego: new Audio(ajustes), unlock() en un gesto,
// frame(dt, oyente, coches) cada fotograma y los demás métodos desde los botones.
import { Audio } from '../src/game/audio.js';
import { CARS, carById } from '../src/game/cars.js';

const $ = (s) => document.querySelector(s);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// ---- ajustes de mentira: lo mismo que game/settings.js, sin guardar nada -------------------------------------------
const ajustes = {
  v: { volGeneral: 0.8, volMotor: 0.8, volEfectos: 0.8, volMusica: 0.5, musicaCarrera: 0.6 }, subs: [],
  get(k) { return this.v[k]; }, set(k, x) { this.v[k] = x; for (const f of this.subs) f(k, x); }, onChange(f) { this.subs.push(f); },
};
const audio = new Audio(ajustes);
window.audio = audio;                                        // para trastear desde la consola

// ---- estado del coche que se «conduce» -----------------------------------------------------------------------------
const yo = { id: 'yo', coche: 'urbano', yo: true, x: 0, y: 0, z: -6, vx: 0, vz: 0, rpm: 900, redline: 7000, gas: 0, freno: 0, marcha: 1, kmh: 0, derrape: 0, suelo: 0, ruedas: 4, nitro: 0 };
const oyente = { x: 0, y: 1.6, z: 0, fx: 0, fz: -1, vx: 0, vz: 0 };      // la cámara, detrás del coche y mirando hacia −z
let spec = carById('urbano'), modo = 'mano', enMarcha = true, tSalto = 0, roce = 0, tCambio = 0;
const pedal = { gas: false, freno: false, mano: false, nitro: false };

// ---- deslizadores del coche ----------------------------------------------------------------------------------------
const DES = [
  ['rpm', 'Vueltas', 300, 9000, 10, (v) => Math.round(v) + ' rpm'],
  ['gas', 'Gas', 0, 1, 0.01, (v) => Math.round(v * 100) + ' %'],
  ['freno', 'Freno', 0, 1, 0.01, (v) => Math.round(v * 100) + ' %'],
  ['kmh', 'Velocidad', 0, 340, 1, (v) => Math.round(v) + ' km/h'],
  ['derrape', 'Derrape', 0, 1, 0.01, (v) => v.toFixed(2)],
  ['nitro', 'Nitro', 0, 1, 0.01, (v) => v.toFixed(2)],
  ['marcha', 'Marcha', 1, 7, 1, (v) => v + 'ª'],
];
const des = {};
function fila(donde, id, etiqueta, min, max, paso, valor, formato, alCambiar) {
  const f = document.createElement('div'); f.className = 'fila';
  const s = document.createElement('span'); s.textContent = etiqueta;
  const r = document.createElement('input'); r.type = 'range'; r.min = min; r.max = max; r.step = paso; r.value = valor;
  const o = document.createElement('output'); o.textContent = formato(+r.value);
  r.addEventListener('input', () => { o.textContent = formato(+r.value); alCambiar(+r.value); });
  f.append(s, r, o); donde.append(f);
  return { r, o, formato, pon(v) { r.value = v; o.textContent = formato(+v); } };
}
for (const [id, etiqueta, min, max, paso, formato] of DES) des[id] = fila($('#deslizadores'), id, etiqueta, min, max, paso, yo[id], formato, (v) => { yo[id] = v; });
function botones(donde, lista, alPulsar) {
  for (const [valor, texto] of lista) { const b = document.createElement('button'); b.textContent = texto; b.dataset.valor = valor; b.addEventListener('click', () => alPulsar(valor, b)); $(donde).append(b); }
}
function ponCoche(id) {
  spec = carById(id); yo.coche = id; yo.redline = spec.engine.redline;
  des.rpm.r.min = Math.round(spec.engine.idle * 0.8); des.rpm.r.max = Math.round(spec.engine.redline * 1.03); des.marcha.r.max = spec.gears.length;
  yo.rpm = clamp(yo.rpm, spec.engine.idle, spec.engine.redline); yo.marcha = clamp(yo.marcha, 1, spec.gears.length);
  for (const b of document.querySelectorAll('#coches button')) b.classList.toggle('on', b.dataset.valor === id);
}
botones('#coches', CARS.map((c) => [c.id, c.nombre || c.id]), (id) => ponCoche(id));
ponCoche('urbano');
$('#modo').addEventListener('change', (e) => { modo = e.target.value; tGuion = 0; });
$('#suelo').addEventListener('change', (e) => { yo.suelo = +e.target.value; });
$('#sube').addEventListener('click', () => { yo.marcha = clamp(yo.marcha + 1, 1, spec.gears.length); });
$('#baja').addEventListener('click', () => { yo.marcha = clamp(yo.marcha - 1, 1, spec.gears.length); });
$('#salto').addEventListener('click', () => { tSalto = 0.6; });
$('#marchaOn').addEventListener('change', (e) => { enMarcha = e.target.checked; if (!enMarcha) audio.silencio(); });
$('#pausa').addEventListener('change', (e) => audio.pausa(e.target.checked));

// ---- conducir: un modelo de juguete, solo para que vueltas, marchas y velocidad se muevan con sentido -------------
const TECLAS = { KeyW: 'gas', ArrowUp: 'gas', KeyS: 'freno', ArrowDown: 'freno', Space: 'mano', ShiftLeft: 'nitro', ShiftRight: 'nitro', KeyN: 'nitro' };
addEventListener('keydown', (e) => { const p = TECLAS[e.code]; if (p && modo === 'teclado' && !/SELECT|INPUT/.test(e.target.tagName)) { pedal[p] = true; e.preventDefault(); } });
addEventListener('keyup', (e) => { const p = TECLAS[e.code]; if (p) pedal[p] = false; });
for (const b of document.querySelectorAll('[data-pedal]')) {
  const p = b.dataset.pedal, pon = (si) => (e) => { e.preventDefault(); pedal[p] = si; b.classList.toggle('on', si); if (si && modo === 'mano') { modo = 'teclado'; $('#modo').value = 'teclado'; } };
  b.addEventListener('pointerdown', pon(true));
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) b.addEventListener(ev, pon(false));
}
const par = (rpm) => {                                       // curva de par del coche, interpolada
  const c = spec.engine.curve;
  if (rpm <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) if (rpm <= c[i][0]) return c[i - 1][1] + (c[i][1] - c[i - 1][1]) * (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
  return c[c.length - 1][1];
};
let v = 0, nitroK = 0, tGuion = 0;
function conduce(dt) {
  if (modo === 'solo') {                                     // guion de 20 s: salida a fondo, nitro, frenada, curva derrapando, tierra…
    tGuion = (tGuion + dt) % 20;
    const t = tGuion;
    pedal.gas = t < 11.5 || (t > 14.5 && t < 16.2) || t > 17.5; pedal.freno = t > 11.8 && t < 13.6; pedal.mano = t > 13.2 && t < 14.6; pedal.nitro = t > 7 && t < 9.5;
    yo.suelo = t > 16.4 && t < 17.4 ? 2 : 0; $('#suelo').value = yo.suelo;
  }
  const e = spec.engine, n = spec.gears.length, vueltas = (m) => v / spec.wheelR * spec.gears[m - 1] * spec.final * 30 / Math.PI;
  const gas = pedal.gas ? 1 : 0, freno = pedal.freno ? 1 : 0;
  nitroK += ((pedal.nitro && gas ? 1 : 0) - nitroK) * Math.min(1, dt * (pedal.nitro && gas ? 9 : 4));      // como game/vehicle.js
  tCambio = Math.max(0, tCambio - dt);
  if (!tCambio) {
    if (yo.marcha < n && vueltas(yo.marcha) > e.redline * 0.985) { yo.marcha++; tCambio = spec.shiftTime; }
    else if (yo.marcha > 1 && vueltas(yo.marcha) < e.redline * 0.46) { yo.marcha--; tCambio = spec.shiftTime * 0.6; }
  }
  let rpm = vueltas(yo.marcha), patina = 0;
  const embrague = rpm < e.idle * 1.6;                       // por debajo, el embrague resbala
  if (embrague) rpm = Math.max(rpm, e.idle + gas * (e.launch - e.idle) * clamp(1 - v / 12, 0.25, 1));
  const corte = rpm >= e.redline;
  let F = tCambio || corte ? 0 : gas * e.torque * par(rpm) * (1 + 0.35 * nitroK) * spec.gears[yo.marcha - 1] * spec.final * spec.eff / spec.wheelR;
  const agarre = spec.mass * 9.81 * (yo.suelo === 2 ? 0.7 : 1.15);
  if (F > agarre) { patina = clamp((F - agarre) / agarre, 0, 1); F = agarre; }
  F -= 0.42 * v * v + 160 + freno * agarre * (v > 0.3 ? 1 : 0) + (pedal.mano && v > 0.3 ? agarre * 0.55 : 0) + (rpm > e.idle * 1.4 && !gas ? e.braking * rpm : 0);
  v = Math.max(0, v + F / spec.mass * dt);
  yo.rpm += (clamp(rpm, e.idle * 0.9, e.redline + 60) - yo.rpm) * Math.min(1, dt * 30);
  yo.gas = gas; yo.freno = freno; yo.kmh = v * 3.6; yo.nitro = nitroK;
  const quiere = pedal.mano ? clamp(v / 14, 0, 1) : Math.max(patina * 0.8, freno && v > 25 ? 0.25 : 0);
  yo.derrape += (quiere - yo.derrape) * Math.min(1, dt * 8);
  for (const k of ['rpm', 'gas', 'freno', 'kmh', 'derrape', 'nitro', 'marcha']) des[k].pon(yo[k]);
}

// ---- rivales -------------------------------------------------------------------------------------------------------
const rivales = [], pasadas = [];
for (let i = 0; i < 7; i++) rivales.push({ id: 'r' + i, coche: CARS[(i + 1) % CARS.length].id, yo: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, rpm: 3000, redline: 7000, gas: 1, freno: 0, marcha: 3, kmh: 140, derrape: 0, suelo: 0, ruedas: 4, nitro: 0, fase: i * 1.7 });
function mueveRivales(t, dt) {
  const conNitro = $('#rivalNitro').checked;
  rivales.forEach((r, i) => {
    const sp = carById(r.coche), a = t * (0.16 + 0.03 * i) + r.fase, x = Math.sin(a) * (9 + 5 * i), z = -18 + Math.cos(a * 0.7) * (16 + 6 * i);
    r.vx = (x - r.x) / dt; r.vz = (z - r.z) / dt; r.x = x; r.z = z; r.redline = sp.engine.redline;
    const s = 0.5 + 0.5 * Math.sin(t * (0.5 + 0.07 * i) + r.fase);                    // sube de vueltas, cambia, vuelve a subir
    r.rpm = sp.engine.redline * (0.45 + 0.52 * ((s * 3) % 1)); r.marcha = 2 + ((s * 3) | 0); r.gas = s > 0.06 ? 1 : 0;
    const quiere = conNitro && (t * 0.2 + i * 0.37) % 1 < 0.3 ? 1 : 0;
    r.nitro += (quiere - r.nitro) * Math.min(1, dt * (quiere ? 9 : 4));
  });
}
let nPasadas = 0;
function pasada(nitro) {
  const tipo = CARS[++nPasadas % CARS.length].id, sp = carById(tipo);
  pasadas.push({ id: 'p' + nPasadas, coche: tipo, yo: false, x: -110, y: 0, z: -9, vx: 40, vz: 0, rpm: sp.engine.redline * 0.82, redline: sp.engine.redline, gas: 1, freno: 0, marcha: 4, kmh: 145, derrape: 0, suelo: 0, ruedas: 4, nitro: nitro ? 1 : 0 });
}
$('#pasada').addEventListener('click', () => pasada(false));
$('#pasadaNitro').addEventListener('click', () => pasada(true));

// ---- golpes, roce, semáforo, avisos, interfaz, música --------------------------------------------------------------
const vGolpe = $('#vGolpe'), vGolpeO = $('#vGolpeO'), pintaV = () => { vGolpeO.textContent = (+vGolpe.value).toFixed(1) + ' m/s'; };
vGolpe.addEventListener('input', pintaV); pintaV();
botones('#golpes', [[0, 'Edificio (0)'], [1, 'Muro (1)'], [2, 'Valla (2)'], [3, 'Quitamiedos (3)'], [4, 'Seto (4)'], [5, 'Valla de plástico (5)'], [10, 'Árbol (10)'], [11, 'Farola (11)'], [20, 'Coche / contenedor (20)']], (tipo) => {
  const lado = $('#ladoGolpe').value;
  if (lado === 'lejos') audio.golpe(+vGolpe.value, +tipo, 28, 0, -30); else audio.golpe(+vGolpe.value, +tipo, +lado * 5, 0, -6);
});
const roceR = $('#roce'), roceO = $('#roceO'), pintaR = () => { roce = +roceR.value; roceO.textContent = roce.toFixed(2); };
roceR.addEventListener('input', pintaR); pintaR();
botones('#cuenta', [[3, '3'], [2, '2'], [1, '1'], [0, '0 · salida'], ['todo', 'Semáforo entero']], (n) => {
  if (n !== 'todo') return audio.cuenta(+n);
  [3, 2, 1, 0].forEach((k, i) => setTimeout(() => audio.cuenta(k), i * 1000));
});
botones('#avisos', [['sector', 'sector'], ['vuelta', 'vuelta'], ['record', 'record'], ['meta', 'meta'], ['mal', 'mal']], (t) => audio.aviso(t));
botones('#ui', [['mover', 'mover'], ['ok', 'ok'], ['atras', 'atras'], ['error', 'error']], (t) => audio.ui(t));
botones('#musica', [['menu', 'menu'], ['resultado', 'resultado'], ['carrera', 'carrera'], ['', 'ninguna (null)']], (t, b) => {
  audio.musica(t || null);
  for (const o of document.querySelectorAll('#musica button')) o.classList.toggle('on', o === b && !!t);
});
for (const [k, etiqueta] of [['volGeneral', 'General'], ['volMotor', 'Motor'], ['volEfectos', 'Efectos'], ['volMusica', 'Música'], ['musicaCarrera', 'En carrera']])
  fila($('#volumenes'), k, etiqueta, 0, 1, 0.01, ajustes.v[k], (x) => Math.round(x * 100) + ' %', (x) => ajustes.set(k, x));

// ---- activar (el gesto) y medidores --------------------------------------------------------------------------------
let analizador = null, muestras = null, tope = 0, tTope = 0;
function activa() {
  if (!audio.unlock()) { $('#estado').textContent = 'este navegador no tiene Web Audio'; return; }
  document.body.classList.remove('sin');
  $('#activar').textContent = 'Sonido activado';
  if (!analizador && audio.salida) {
    analizador = audio.ctx.createAnalyser(); analizador.fftSize = 2048; muestras = new Float32Array(analizador.fftSize);
    audio.salida.connect(analizador);
  }
}
$('#activar').addEventListener('click', activa);

// ---- el bucle: lo que haría el juego cada fotograma ---------------------------------------------------------------
const lista = [];
let antes = performance.now(), reloj = 0;
function cuadro(ahora) {
  requestAnimationFrame(cuadro);
  const dt = clamp((ahora - antes) / 1000, 0.001, 0.1); antes = ahora; reloj += dt;
  if (modo !== 'mano') conduce(dt); else v = yo.kmh / 3.6;
  if (tSalto > 0) { tSalto -= dt; yo.ruedas = 0; } else yo.ruedas = 4;
  if (!audio.listo) return;
  if (enMarcha && !$('#pausa').checked) {
    lista.length = 0; lista.push(yo);
    if ($('#rivales').checked) { mueveRivales(reloj, dt); for (const r of rivales) lista.push(r); }
    for (let i = pasadas.length - 1; i >= 0; i--) { const p = pasadas[i]; p.x += p.vx * dt; if (p.x > 130) pasadas.splice(i, 1); else lista.push(p); }
    audio.frame(dt, oyente, lista);
    audio.roce(roce);
  }
  // medidor de pico y estado del contexto
  if (analizador) {
    analizador.getFloatTimeDomainData(muestras);
    let p = 0; for (let i = 0; i < muestras.length; i++) { const a = Math.abs(muestras[i]); if (a > p) p = a; }
    if (p > tope || reloj - tTope > 2.5) { tope = p; tTope = reloj; }
    $('#medidor i').style.width = clamp(p, 0, 1) * 100 + '%'; $('#medidor u').style.left = clamp(tope, 0, 1) * 100 + '%';
    const c = audio.ctx, ms = (x) => (x ? (x * 1000).toFixed(0) + ' ms' : '—');
    $('#estado').textContent = `${c.state} · ${c.sampleRate} Hz · latencia ${ms((c.baseLatency || 0) + (c.outputLatency || 0))} · pico ${p.toFixed(2)} (máx. ${tope.toFixed(2)}) · compresor ${(-audio.comp.reduction).toFixed(1)} dB · limitador ${(-audio.lim.reduction).toFixed(1)} dB`;
  }
}
requestAnimationFrame(cuadro);
