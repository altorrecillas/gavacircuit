// Gavá Circuit · la resolución que se recuerda de una carrera a otra (core/sceneGovernor.js), sin
// navegador: un reloj y una gráfica de mentira, con el tiempo de fotograma que daría cada resolución. Lo que vigila:
//   · una carrera con la gráfica ocupada por otro programa no deja borrosas las siguientes (pasaba hasta la 0.24.0)
//   · una carrera mala por otra cosa (ahorro de batería, el procesador) no la deja más alta ni más baja que antes
//   · un móvil que de verdad necesita bajar no se pone a probar en cada carrera (cada cambio a la vista es un tirón)
//   · el nivel de una calidad no pasa a otra, y sigue al tope cuando este cambia un poco (la barra del navegador)
//   · lo que falla se deja en paz cada vez más tiempo: no hay idas y venidas sin fin
//   node tools/test/resolucion_logica.mjs [chivato]
const chivato = process.argv.includes('chivato');
const almacen = {};
let bloqueado = false;
globalThis.localStorage = {
  getItem: (k) => { if (bloqueado) throw new Error('bloqueado'); return almacen[k] ?? null; },
  setItem: (k, v) => { if (bloqueado) throw new Error('bloqueado'); almacen[k] = String(v); },
  removeItem: (k) => { delete almacen[k]; } };
globalThis.innerWidth = 1920; globalThis.innerHeight = 1080; globalThis.devicePixelRatio = 1;
const { setTier } = await import('../../src/core/quality.js'), { SceneGovernor } = await import('../../src/core/sceneGovernor.js');

let ahora = 0;                                          // ms: el reloj del juego y el de la calle
const FECHA = Date.UTC(2026, 11, 26, 10);
Date.now = () => FECHA + ahora;
let semilla = 7;
const azar = () => { semilla = (semilla * 1103515245 + 12345) & 0x7fffffff; return semilla / 0x7fffffff - 0.5; };
const MIN = 60000, HORA = 60 * MIN, DIA = 24 * HORA, CLAVE = 'r';

// una visita al juego (abrir la página): el nivel empieza en el tope
function abre({ cap = 1, min = 0.6, tier = 'medium', hz = 60 } = {}) {
  setTier(tier);
  const v = { pr: cap, cambios: [], fase: 'menu', hz };
  const r = { getPixelRatio: () => v.pr, setPixelRatio: (x) => { if (Math.abs(x - v.pr) > 1e-6) v.cambios.push([v.fase, +x.toFixed(2)]); v.pr = x; }, setSize() {} };
  v.g = new SceneGovernor(r, { cap, min, memoria: CLAVE });
  return v;
}
// un rato de fotogramas. gpu: los ms que tarda la gráfica con la resolución 1; js: los del procesador
// (cuando: (s) => ({ ... }), lo que cambia en el segundo s; hz: los refrescos que da la pantalla en ahorro de batería)
function corre(v, seg, o) {
  const ini = ahora, fin = ahora + seg * 1000;
  while (ahora < fin) {
    const { gpu, js = 5, ruido = 0.06, hz = v.hz } = o.cuando ? { ...o, ...o.cuando((ahora - ini) / 1000) } : o, T = 1000 / hz;
    const f = Math.max(js, gpu * (0.15 + 0.85 * v.pr * v.pr)) * (1 + ruido * azar()), d = Math.max(T, f);
    ahora += d; v.g.update(d, ahora);
  }
}
// una carrera como la lleva src/main.js: carga (dos restart), previa y cuenta algo más ligeras, carrera, resultados y menú
function carrera(v, o, seg = 150) {
  v.cambios.length = 0;
  v.fase = 'carga'; v.g.restart(ahora); ahora += 3000; v.g.restart(ahora);
  v.g.relaxed = false;
  v.fase = 'previa'; corre(v, 7, { ...o, gpu: o.gpu * 0.8, cuando: null });
  v.fase = 'carrera'; corre(v, seg, o);
  const pr = v.pr;
  v.fase = 'menu'; v.g.relaxed = true; corre(v, 12, { ...o, gpu: o.gpu * 0.8, cuando: null });
  const vistos = v.cambios.filter(([f]) => f !== 'carga');
  if (chivato) console.log(`     ${pr.toFixed(2)} · ${v.cambios.map((c) => c.join(' ')).join(', ') || 'sin cambios'} · ${almacen[CLAVE] || 'nada'}`);
  return { pr, vistos: vistos.length };
}
const varias = (n, v, o, seg) => Array.from({ length: n }, () => carrera(v, o, seg));
const olvida = () => { for (const k in almacen) delete almacen[k]; };

let mal = 0;
const mira = (ok, t) => { if (!ok) mal++; console.log(`${ok ? 'bien ' : 'FALLA'} ${t}`); };
const lista = (rs) => rs.map((r) => r.pr.toFixed(2)).join(' ') + ' · a la vista ' + rs.map((r) => r.vistos).join(' ');

{ // la gráfica ocupada en la primera carrera y libre después, en una pantalla de 144 Hz (el ordenador de casa)
  olvida();
  const v = abre({ hz: 144 }), a = carrera(v, { gpu: 28 }), b = varias(3, v, { gpu: 7 });
  mira(a.pr < 0.8, `ocupada, a 144 Hz: baja a ${a.pr.toFixed(2)}`);
  mira(b.at(-1).pr > 0.99 && b[0].vistos <= 1 && b[1].vistos + b[2].vistos === 0, `  y al quedar libre se recupera: ${lista(b)}`);
}
{ // lo mismo a 60 Hz, donde el tiempo del fotograma no dice cuánto sobra: sube por escalones, sin que se vea
  olvida();
  let v = abre(); const a = carrera(v, { gpu: 28 }), b = varias(8, v, { gpu: 7 });
  mira(a.pr < 0.8 && b.at(-1).pr > 0.99 && b.every((r) => !r.vistos), `ocupada, a 60 Hz: ${a.pr.toFixed(2)} y después ${lista(b)}`);
  olvida(); v = abre(); carrera(v, { gpu: 28 }); ahora += DIA;
  const c = Array.from({ length: 4 }, () => { ahora += DIA; return carrera(abre(), { gpu: 7 }); });
  mira(c.at(-1).pr > 0.99 && c.every((r) => !r.vistos), `  y una carrera cada día: ${lista(c)}`);
}
{ // se queda libre a media carrera
  olvida();
  const v = abre({ hz: 144 }); v.g.restart(ahora); v.g.relaxed = false; corre(v, 60, { gpu: 28 }); const pr = v.pr; corre(v, 60, { gpu: 7 });
  mira(pr < 0.8 && v.pr > 0.99, `libre a media carrera, a 144 Hz: ${pr.toFixed(2)} → ${v.pr.toFixed(2)}`);
}
{ // lo guardado por la versión publicada (sin calidad ni señal de subir), ya atascado
  olvida(); almacen[CLAVE] = JSON.stringify({ pr: 0.723, cap: 1, free: false, ms: 16.7 });
  const a = varias(5, abre(), { gpu: 7 });
  mira(a.at(-1).pr > 0.99 && a.every((r) => !r.vistos), `atascada desde la 0.24.0: ${lista(a)}`);
}
{ // atascada con fotogramas muy lentos y, libre, un aparato al que frena el procesador: la resolución no le cuesta nada
  olvida(); const v = abre({ min: 0.5 }), a = carrera(v, { gpu: 95, js: 25 }); ahora += DIA; const b = varias(6, v, { gpu: 10, js: 25 });
  mira(a.pr < 0.8 && b.filter((r) => r.pr > 0.99).length >= 3 && b.every((r) => !r.vistos), `muy ocupada, y le frena el procesador (25 ms): ${a.pr.toFixed(2)} y al día siguiente ${lista(b)}`);
}
{ // un móvil que de verdad necesita bajar: 26 ms a tope, con el tope de 60 fps. Diez carreras seguidas y luego una semana
  olvida();
  const v = abre({ cap: 1.99 }), gpu = 26 / (0.15 + 0.85 * 1.99 * 1.99);
  const a = carrera(v, { gpu }), b = varias(10, v, { gpu });
  const n = b.reduce((s, r) => s + r.vistos, 0);
  mira(a.pr < 1.99 && n <= 2, `móvil justo, diez carreras seguidas tras la primera (${a.pr.toFixed(2)}): ${lista(b)}`);
  mira(b.every((r) => r.pr < 1.99 && gpu * (0.15 + 0.85 * r.pr * r.pr) < 21), '  y siempre a unos 50 fps o más');
  let dias = 0, malos = 0;
  for (let d = 0; d < 14; d++) { ahora += DIA; const x = abre({ cap: 1.99 }), r = varias(3, x, { gpu }); const k = r.reduce((s, q) => s + q.vistos, 0); dias += k; if (k > 1) malos++; }
  mira(dias <= 5 && !malos, `  y dos semanas jugando tres al día: ${dias} cambios a la vista en total, nunca más de uno al día`);
}
for (const tope of [30, 36, 45]) { // y uno que con un escalón menos va clavado a 60: parece que sobra y no sobra. Prueba a subir, pero cada vez menos
  olvida();
  const v = abre({ cap: 1.99 }), gpu = tope / (0.15 + 0.85 * 1.99 * 1.99), suma = (rs) => rs.reduce((s, r) => s + r.vistos, 0);
  const a = carrera(v, { gpu }), b = varias(10, v, { gpu }), n = suma(b), p = Math.max(...b.map((r) => r.vistos));
  let dias = 0;
  for (let d = 0; d < 14; d++) { ahora += DIA; dias += suma(varias(3, abre({ cap: 1.99 }), { gpu })); }
  mira(n <= 3 && p <= 1 && dias <= 6, `móvil a ${tope} ms en el tope (${a.pr.toFixed(2)}): ${n} cambios a la vista en diez carreras seguidas y ${dias} en dos semanas a tres al día`);
}
{ // un móvil al que frena el procesador: se queda en el tope, y las pruebas (tras la pantalla de carga) son cada vez menos
  olvida();
  const v = abre({ cap: 1.99 }), a = carrera(v, { gpu: 4, js: 33 }), b = varias(40, v, { gpu: 4, js: 33 }), n = b.filter((r) => r.pr < 1.98).length;
  mira(a.pr > 1.98 && n <= 2 && b.every((r) => !r.vistos), `móvil frenado por el procesador: ${a.pr.toFixed(2)}, y de 40 carreras prueba más bajo en ${n}, sin que se vea`);
}
{ // la gráfica ocupada unas carreras sí y otras no: cada vez que falla espera más
  olvida();
  const v = abre({ hz: 144 }), si = [], no = [];
  for (let i = 0; i < 30; i++) (i % 2 ? no : si).push(carrera(v, { gpu: i % 2 ? 7 : 28 }, 90));
  const suma = (rs) => rs.reduce((s, r) => s + r.vistos, 0);
  mira(si.filter((r) => 28 * (0.15 + 0.85 * r.pr * r.pr) > 20.5).length <= 3 && suma(si) + suma(no) <= 8, `ocupada una carrera sí y otra no, a 144 Hz: las ocupadas ${lista(si)}`);
  let h = 0, r; do { r = carrera(v, { gpu: 7 }); ahora += 17 * MIN; h += 1 / 3; } while (r.pr < 0.99 && h < 24);
  mira(h < 7, `  y las libres ${lista(no)}; libre ya del todo, vuelve al tope en ${h.toFixed(1)} h`);
}
{ // el nivel guardado aguantaba y hoy la gráfica va más ocupada desde el primer fotograma: vuelve a bajar
  olvida(); almacen[CLAVE] = JSON.stringify({ pr: 1, cap: 1, free: false, ms: 16.7, q: 'medium' });
  const r = carrera(abre(), { gpu: 40 });
  mira(40 * (0.15 + 0.85 * r.pr * r.pr) < 24 && r.pr > 0.59, `guardado el tope y hoy a 40 ms: ${r.pr.toFixed(2)} en ${r.vistos} cambios`);
}
// --- una carrera mala que no es cosa de los píxeles, y después todo normal: el nivel de antes, ni más alto (iría a 40) ni más bajo
const movil = (tope) => tope / (0.15 + 0.85 * 1.99 * 1.99), fpsDe = (pr, tope) => 1000 / Math.max(1000 / 60, movil(tope) * (0.15 + 0.85 * pr * pr));
for (const [que, mala] of [['en ahorro de batería (30 Hz)', { hz: 30 }], ['con el procesador a 32 ms', { js: 32 }], ['con 20 s de procesador a 30 ms', { cuando: (s) => (s > 60 && s < 80 ? { js: 30 } : {}) }], ['con la gráfica ocupada 30 s', { cuando: (s) => (s > 60 && s < 90 ? { gpu: movil(60) } : {}) }]]) {
  const r = [];
  for (const tope of [22, 26, 30, 36]) {
    olvida(); const v = abre({ cap: 1.99 }), gpu = movil(tope), a = varias(3, v, { gpu }).at(-1), m = carrera(v, { gpu, ...mala }), d = varias(8, v, { gpu });
    r.push({ tope, a: a.pr, d: d.at(-1).pr, m: m.vistos, n: d.reduce((t, x) => t + x.vistos, 0), ok: fpsDe(d.at(-1).pr, tope) > Math.min(54, fpsDe(a.pr, tope) - 3) && d.at(-1).pr > a.pr * 0.84 });
  }
  mira(r.every((x) => x.ok && x.m <= 2 && x.n <= 3), `una carrera ${que}: ${r.map((x) => `${x.tope} ms ${x.a.toFixed(2)}→${x.d.toFixed(2)} (${x.m}+${x.n})`).join(', ')}`);
}
{ // la salida, con todos los coches juntos, frenada por el procesador en todas las carreras: no baja un escalón en cada una
  const r = [];
  for (const [tope, js, seg] of [[23, 23, 5], [26, 23, 5], [32, 28, 8], [32, 45, 8], [16, 28, 8]]) {
    olvida(); const v = abre({ cap: 1.99 }), rs = []; for (let i = 0; i < 14; i++) { rs.push(carrera(v, { gpu: movil(tope), cuando: (s) => (s < seg ? { js } : {}) }, 100)); ahora += 4 * MIN; }
    r.push({ tope, pr: rs.at(-1).pr, n: rs.slice(1).reduce((t, x) => t + x.vistos, 0), ok: fpsDe(rs.at(-1).pr, tope) > 44 && fpsDe(rs.at(-1).pr * 1.4, tope) < 59 });
  }
  mira(r.every((x) => (x.ok || x.pr > 1.98) && x.n <= 4), `la salida frenada por el procesador, 14 carreras: ${r.map((x) => `${x.tope} ms ${x.pr.toFixed(2)} (${x.n})`).join(', ')}`);
}
{ // un tramo de cada carrera más pesado: no sube y baja sin fin
  const r = [];
  for (const tope of [18, 22, 26, 30, 36, 44]) {
    olvida(); const v = abre({ cap: 1.99 }), gpu = movil(tope), rs = []; for (let i = 0; i < 30; i++) { rs.push(carrera(v, { gpu, cuando: (s) => (s > 60 && s < 85 ? { gpu: gpu * 1.35 } : {}) })); ahora += MIN; }
    r.push(rs.slice(1).reduce((t, x) => t + x.vistos, 0));
  }
  mira(r.every((n) => n <= 6), `un tramo un 35 % más pesado en cada carrera, 30 carreras: ${r.join(' ')} cambios a la vista`);
}
{ // clavado a 60: no se cambia por un nivel más alto a 50 (la búsqueda ya lo había descartado)
  const r = [];
  for (const tope of [20, 23, 26, 27, 29, 32]) {
    olvida(); const v = abre({ cap: 1.99 }), rs = []; for (let i = 0; i < 16; i++) { rs.push(carrera(v, { gpu: movil(tope) })); ahora += 20 * MIN; }
    r.push([tope, fpsDe(rs[1].pr, tope), fpsDe(rs.at(-1).pr, tope)]);
  }
  mira(r.every(([, a, b]) => b > Math.min(54.5, a - 1)), `carga constante, fps al principio y al final: ${r.map(([t, a, b]) => `${t} ms ${a.toFixed(0)}→${b.toFixed(0)}`).join(', ')}`);
}
{ // la gráfica ocupada horas a 144 Hz y luego libre: vuelve al tope en una hora como mucho
  olvida(); const v = abre({ hz: 144 }); for (let i = 0; i < 9; i++) { carrera(v, { gpu: 28 }); ahora += 17 * MIN; }
  let h = 0, r; do { r = carrera(v, { gpu: 7 }); ahora += 17 * MIN; h += 1 / 3; } while (r.pr < 0.99 && h < 24);
  mira(h < 1.4, `ocupada tres horas, a 144 Hz: al quedar libre vuelve al tope en ${h < 0.4 ? 'la primera carrera' : h.toFixed(1) + ' h'}`);
}
{ // el tope baja (la barra del navegador, la ventana) con una prueba en marcha: al deshacerla no se pasa del tope
  olvida(); const v = abre({ cap: 1.99 }); v.g.restart(ahora); v.g.relaxed = false;
  for (let i = 0; i < 400 && v.pr > 1.98; i++) corre(v, 0.1, { gpu: 1, js: 28 });
  v.g.setCap(1.85); corre(v, 12, { gpu: 1, js: 28 });
  mira(v.pr <= 1.851 && v.cambios.length > 1, `el tope baja a 1.85 a media prueba: queda en ${v.pr.toFixed(2)}`);
}
{ // cambiar de calidad: lo de una no vale para la otra
  olvida();
  carrera(abre({ tier: 'medium' }), { gpu: 28 });
  const r = carrera(abre({ tier: 'low', min: 0.5 }), { gpu: 7 });
  mira(r.pr > 0.99 && !r.vistos, `de Media a Baja no se lleva la resolución: ${r.pr.toFixed(2)}`);
}
{ // la barra del navegador cambia el tope del móvil un 8 %: el mismo nivel, en proporción, sin volver a probar
  olvida();
  const gpu = 26 / (0.15 + 0.85 * 1.99 * 1.99), a = carrera(abre({ cap: 1.99 }), { gpu });
  const gpu2 = 26 / (0.15 + 0.85 * 2.15 * 2.15), r = carrera(abre({ cap: 2.15 }), { gpu: gpu2 });
  mira(Math.abs(r.pr / 2.15 - a.pr / 1.99) < 0.02 && !r.vistos, `con la barra del navegador (tope 1.99 → 2.15): ${a.pr.toFixed(2)} → ${r.pr.toFixed(2)}, ${r.vistos} cambios a la vista`);
}
{ // la carga llama dos veces a restart: el mismo nivel, y una prueba cortada antes de saberse se repite tal cual
  olvida(); almacen[CLAVE] = JSON.stringify({ pr: 0.7, cap: 1, free: false, ms: 16.7, q: 'medium' });
  const v = abre(); v.g.restart(ahora); const a = v.pr; v.g.restart(ahora); const b = v.pr; v.g.relaxed = false; corre(v, 6, { gpu: 7 }); v.g.restart(ahora);
  mira(a === b && b === v.pr && Math.abs(a - 0.7) < 0.01, `dos restart seguidos: ${a.toFixed(2)} ${b.toFixed(2)}, y tras una carrera cortada ${v.pr.toFixed(2)}`);
}
{ // una carrera pesada de cada N (otro circuito) en un móvil que va a 60 en el tope: baja en ella y vuelve, cada vez con más espera
  const r = [];
  for (const [g, p, cada] of [[10, 27, 5], [14, 32, 8], [16, 24, 3]]) {
    olvida(); const v = abre({ cap: 1.99 }), rs = []; for (let i = 0; i < 60; i++) { rs.push(carrera(v, { gpu: movil(g), cuando: (s) => (i % cada === cada - 1 && s > 30 && s < 70 ? { gpu: movil(p) } : {}) }, 110)); ahora += 6 * MIN; }
    const n = (x) => x.reduce((t, y) => t + y.vistos, 0); r.push([n(rs.slice(0, 30)), n(rs.slice(30))]);
  }
  mira(r.every(([a, b]) => a <= 8 && b <= 5), `un circuito pesado de cada tantos, 60 carreras: ${r.map((x) => x.join('+')).join(', ')} cambios a la vista`);
}
{ // dos circuitos de peso distinto, uno sí y otro no: el pesado no se queda con el nivel del ligero
  const r = [];
  for (const [g, k] of [[22, 0.55], [28, 0.55], [30, 0.4], [36, 0.7]]) {
    olvida(); const v = abre({ cap: 1.99 }), f = [], rs = []; for (let i = 0; i < 40; i++) { const x = carrera(v, { gpu: movil(i % 2 ? g * k : g) }, 100); rs.push(x); if (i > 19 && i % 2 === 0) f.push(fpsDe(x.pr, g)); ahora += 5 * MIN; }
    r.push([g, f.reduce((a, b) => a + b, 0) / f.length, rs.slice(1).reduce((t, x) => t + x.vistos, 0)]);
  }
  mira(r.every(([, f, n]) => f > 50 && n <= 4), `un circuito pesado y otro ligero: ${r.map(([g, f, n]) => `${g} ms ${f.toFixed(0)} fps (${n})`).join(', ')}`);
}
{ // una carrera con la gráfica ocupada en un móvil de los de salida lenta: tres días después está otra vez en el tope
  const r = [];
  for (const [js, seg] of [[24, 5], [28, 6], [28, 8]]) {
    olvida(); const sal = (s) => (s < seg ? { js } : {}); carrera(abre({ cap: 1.99 }), { gpu: movil(60), cuando: sal }, 110);
    let x, n = 0; for (let d = 0; d < 3; d++) { ahora += DIA; const v = abre({ cap: 1.99 }); for (let i = 0; i < 3; i++) { x = carrera(v, { gpu: movil(8), cuando: sal }, 90); n += x.vistos; ahora += 17 * MIN; } }
    r.push([x.pr, n]);
  }
  mira(r.every(([p, n]) => p > 1.98 && n <= 1), `ocupada una vez y con la salida lenta siempre, a los tres días: ${r.map(([p, n]) => `${p.toFixed(2)} (${n})`).join(', ')}`);
}
{ // la primera carrera de todas a 30 fps (ahorro de batería, procesador), o un recuerdo así de la versión publicada: no se queda en el tope
  const r = [];
  for (const [que, mala, mem] of [['ahorro', { hz: 30 }], ['procesador', { js: 34 }], ['de la 0.24.0', null, { pr: 1.99, cap: 1.99, free: true, ms: 33.3 }]]) for (const tope of [16, 24, 31, 36]) {
    olvida(); if (mem) almacen[CLAVE] = JSON.stringify(mem); else carrera(abre({ cap: 1.99 }), { gpu: movil(tope), ...mala }, 100);
    let x; for (let d = 0; d < 7; d++) { ahora += DIA; const v = abre({ cap: 1.99 }); for (let i = 0; i < 2; i++) { x = carrera(v, { gpu: movil(tope) }, 90); ahora += 17 * MIN; } }
    r.push([que, tope, fpsDe(x.pr, tope), x.pr]);
  }
  mira(r.every(([, t, f, p]) => f > 49 && (t > 16 || p > 1.98)), `la primera a 30 fps, una semana después: ${r.map(([q, t, f, p]) => `${q} ${t} ms ${p.toFixed(2)} a ${f.toFixed(0)}`).join(', ')}`);
}
{ // el tope cambia un pelo (la barra del navegador, 1 a 3 px): la carrera cuenta igual
  const r = [];
  for (const [cap, cap2] of [[1.987, 1.9796], [1.987, 1.985], [1.85, 1.859]]) {
    olvida(); const v = abre({ cap }); carrera(v, { gpu: 2 }); v.g.setCap(cap2);
    const x = varias(3, v, { gpu: 21.4 / (0.15 + 0.85 * cap2 * cap2) }).at(-1); r.push([cap2, x.pr / cap2, v.g.f]);
  }
  mira(r.every(([, f, g]) => f < 0.86 && g <= 1), `el tope cambia un pelo y la carrera va a 47: baja a ${r.map(([, f]) => f.toFixed(2)).join(' ')}`);
  const v = abre({ cap: 1, min: 0.7 }); v.g.setCap(0.5); v.g.setCap(1); mira(v.g.min === 0.7 && v.pr === 1, 'el zoom del navegador al 50 % y de vuelta al 100 %: mismo mínimo y mismo tope');
}
{ // ocho noches con ahorro de batería y después un circuito que sí necesita bajar: no espera días a hacerlo
  olvida(); for (let d = 0; d < 8; d++) { const v = abre({ cap: 1.99 }); varias(2, v, { gpu: movil(12) }, 90); varias(2, v, { gpu: movil(12), hz: 30 }, 90); ahora += DIA; }
  const r = []; for (let d = 0; d < 3; d++) { r.push(...varias(3, abre({ cap: 1.99 }), { gpu: movil(27) }, 90)); ahora += DIA; }
  mira(fpsDe(r[4].pr, 27) > 49, `tras ocho noches en ahorro, un circuito a 27 ms: ${lista(r)}`);
}
{ // los fines de semana en ahorro de batería: lo aprendido a 30 fps no deja lentos los días normales
  const r = [];
  for (const [tope, malo] of [[26, (d) => d % 7 > 4], [30, (d) => d % 2 === 1]]) {
    olvida(); const f = []; for (let d = 0; d < 28; d++) { const v = abre({ cap: 1.99 }), x = []; for (let i = 0; i < 4; i++) { x.push(carrera(v, { gpu: movil(tope), ...(malo(d) ? { hz: 30 } : {}) }, 90)); ahora += 90 * MIN; } if (!malo(d)) f.push(x.reduce((t, y) => t + fpsDe(y.pr, tope), 0) / 4); ahora += DIA - 6 * HORA; }
    r.push([tope, Math.min(...f.slice(1)), f.reduce((a, b) => a + b, 0) / f.length]);
  }
  mira(r.every(([, a, m]) => a > 40 && m > 50), `ahorro los fines de semana, o un día sí y otro no: ${r.map(([t, a, m]) => `${t} ms, el peor día ${a.toFixed(0)} fps y de media ${m.toFixed(0)}`).join('; ')}`);
}
{ // un aparato que solo da 60, 30 o 20: dos niveles con el mismo tiempo no quieren decir que bajar no sirva
  const r = [];
  for (const [ms, n] of [[50, 2], [25, 1]]) {
    olvida(); const f = []; const vs = (g) => ({ gpu: 0, js: Math.ceil(g / (1000 / 60) - 0.02) * 1000 / 60, ruido: 0.004 });
    for (let d = 0; d < 14; d++) { const v = abre({ cap: 1.99 }); for (let i = 0; i < n; i++) { const g = () => movil(ms) * (0.15 + 0.85 * v.pr * v.pr); v.g.restart(ahora); v.g.restart(ahora); v.g.relaxed = false; const t0 = ahora; let k = 0;
      corre(v, 90, { cuando: (s) => { k++; return vs(g() * (s < 7 ? 0.8 : 1)); } }); f.push(1000 * k / (ahora - t0)); v.g.relaxed = true; } ahora += DIA; }
    r.push([ms, f.slice(4).reduce((a, b) => a + b, 0) / (f.length - 4)]);
  }
  mira(r[0][1] > 28 && r[1][1] > 48, `con vsync estricto: ${r.map(([t, f]) => `${t} ms ${f.toFixed(0)} fps`).join(', ')}`);
}
{ // todos los fotogramas de más de 100 ms: también baja; uno suelto (cambio de pestaña) no cuenta
  olvida(); const a = carrera(abre({ cap: 1.99 }), { gpu: movil(130) });
  mira(a.pr < 1.3, `a 130 ms en el tope baja a ${a.pr.toFixed(2)}`);
}
{ // el almacén lleno, con un recuerdo de antes que ya no se puede cambiar: se aprende igual mientras dure la página
  olvida(); const v = abre(); carrera(v, { gpu: 28 }); const pon = localStorage.setItem; localStorage.setItem = () => { throw new Error('lleno'); };
  const b = varias(8, v, { gpu: 7 }); localStorage.setItem = pon;
  mira(b.at(-1).pr > 0.99, `con el almacén lleno: ${lista(b)}`);
}
{ // una pausa muy lenta a media carrera (el menú baja por debajo de 25 fps): al volver, una prueba a medias se deshace y el recuerdo no cambia
  olvida(); const v = abre(); carrera(v, { gpu: 12 }); v.g.restart(ahora); v.g.relaxed = false; corre(v, 30, { gpu: 12 });
  v.g.relaxed = true; corre(v, 5, { gpu: 60 }); v.g.relaxed = false; corre(v, 40, { gpu: 12 }); const pr = v.pr; v.g.restart(ahora);
  mira(pr > 0.84 && v.pr > 0.99, `una pausa a 17 fps: sigue a ${pr.toFixed(2)}, y la carrera siguiente a ${v.pr.toFixed(2)}`);
}
{ // sin almacén (navegación privada): sigue sin quejarse
  olvida(); bloqueado = true;
  let e = null; try { const v = abre({ hz: 144 }); carrera(v, { gpu: 28 }); const r = carrera(v, { gpu: 7 }); mira(r.pr > 0.99, `sin localStorage: al quedar libre, ${r.pr.toFixed(2)}`); } catch (x) { e = x; }
  bloqueado = false; mira(!e, 'sin localStorage no se rompe' + (e ? ': ' + e.message : ''));
}
{ // cosas raras en el almacén
  let e = null; const prs = [];
  for (const t of ['', 'x', '{}', 'null', '[]', '{"pr":0.7}', '{"pr":"a","cap":1}', '{"pr":0.7,"cap":1,"up":true}', '{"pr":0.7,"cap":1,"up":true,"ms":0,"no":{}}', '{"pr":0.7,"cap":1,"up":true,"ms":16,"no":{"pr":0.8}}', '{"pr":9,"cap":1,"ms":16}']) {
    almacen[CLAVE] = t;
    try { const v = abre(), r = carrera(v, { gpu: 7 }, 40); prs.push(r.pr); } catch (x) { e = e || new Error(t + ': ' + x.message); }
  }
  mira(!e && prs.every((p) => p >= 0.6 && p <= 1), 'con el recuerdo estropeado: ' + (e ? e.message : prs.map((p) => p.toFixed(2)).join(' ')));
}
console.log(mal ? `${mal} fallos` : 'todo bien');
process.exitCode = mal ? 1 : 0;
