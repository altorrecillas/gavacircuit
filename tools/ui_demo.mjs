// Demo de la interfaz de Gavá Circuit sin el juego: monta src/ui sobre un fondo de prueba (tools/ui_demo.html) con los
// datos de verdad (circuitos.json, las pistas y CARS), un servidor de mentira y un simulador que da de comer al HUD.
//
//   node tools/dev_server.mjs 8142      →  http://127.0.0.1:8142/tools/ui_demo.html
//
// Parámetros de la dirección:
//   pantalla=   carga | carga-circuito | portada | menu | circuito | coche | salida | garaje | ajustes | creditos |
//               clasificaciones | online | sala | hud | pausa | resultado | confirmar      (sin él: carga → portada → menú)
//               piloto | campeonato | copa-salida | copa | podio | resultado-copa   (perfil y campeonato)
//   pest=       resumen | medallas | logros | premios     (página del piloto)      perfil=nuevo   piloto sin nada todavía
//   copa=<id>   la copa (cantintorer terminada y ganada, centre a medias tras dos pruebas)   final=1   la última prueba
//   modo=       contrarreloj | carrera | online | eliminacion | derrape | radares | punta   (los modos: tools/ui_demo_modos.mjs)
//               circuito=<id>     coche=<id>     vueltas=<n>   rivales=<n>
//   pantalla=   modos | modo-circuito | modo-salida    (con modo=…: las páginas de los modos)
//   pantalla=   libre | libre-salida | libre-pruebas   y modo=libre con hud o pausa: Gavà abierta (tools/ui_demo_libre.mjs)
//   pest=       juego | imagen | sonido | mandos          (pestaña de Ajustes)
//   estado=     conectando | dentro | error               (sala)      anfitrion=0 para entrar como invitado
//   red=        mock (por defecto) | off (sin conexión) | real (el servidor de verdad, src/net/api.js)
//   tactil=1    fuerza los mandos táctiles                t=<s> adelanta la simulación del HUD esos segundos
//   rebufo=0.7  rebufo fijo en el HUD                      letra=DejaVu Sans   otra letra en los títulos
//   derrape=48  cartel de derrape fijo (metros)
//   nitro=0     HUD sin dato de nitro                     contramano=1   p=<0..1> progreso fijo de la carga
//   record=0    resultado sin récord                      depura=1 enseña el último aviso «vista»
// La consola del navegador tiene window.__demo (ui, sim, ir(pantalla, opciones), avanza(segundos)…).
import { UI } from '../src/ui/ui.js';
import { silueta } from '../src/ui/iconos.js';
import { CARS } from '../src/game/cars.js';
import { Settings, records } from '../src/game/settings.js';
import { Input } from '../src/game/input.js';
import { VERSION } from '../src/game/config.js';
import { perfil as perfilPiloto, LOGROS, MEDALLAS, referencia, medallaDe } from '../src/game/perfil.js';
import { campeonato } from '../src/game/campeonato.js';
import { MODOS_DEMO, SOLOS_DEMO, modoDemo } from './ui_demo_modos.mjs';      // eliminación, derrape, radares, punta a punta
import { libreDemo } from './ui_demo_libre.mjs';                              // Gavà abierta

const Q = new URLSearchParams(location.search);
const num = (k, d) => (Q.has(k) && Q.get(k) !== '' && isFinite(+Q.get(k)) ? +Q.get(k) : d);
// ?letra=Familia: cambia la letra de los títulos, para ver cómo aguanta la interfaz con la de otro sistema (más ancha o más estrecha)
if (Q.get('letra')) document.getElementById('ui').style.setProperty('--f-tit', Q.get('letra').split(',').map((f) => (/^[a-z-]+$/.test(f.trim()) ? f.trim() : '"' + f.trim().replace(/"/g, '') + '"')).join(', '));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
// azar repetible (las capturas salen siempre iguales)
function azar(semilla) {
  let a = 0;
  for (const c of String(semilla)) a = (Math.imul(a, 31) + c.charCodeAt(0)) | 0;
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

// ---------------------------------------------------------------- datos de verdad
const settings = new Settings();
const input = new Input(settings);
const indice = await (await fetch('../src/game/data/circuitos.json')).json();
const circuitos = indice.circuitos;
const pistas = new Map();
await Promise.all(circuitos.map(async (c) => pistas.set(c.id, await (await fetch(`../src/game/data/pistas/${c.id}.json`)).json())));
const pista = async (id) => pistas.get(id);
const coche = (id) => CARS.find((c) => c.id === id) || CARS[0];
const circuito = (id) => circuitos.find((c) => c.id === id) || circuitos[0];
const NOMBRES = ['Marta', 'Jordi', 'Nil', 'Laia', 'Pau', 'Aina', 'Biel', 'Carla', 'Marc', 'Júlia', 'Oriol', 'Noa', 'Arnau', 'Ona', 'Pol', 'Emma', 'Jan', 'Clara', 'Roger', 'Irene',
  'Quim', 'Mireia', 'Sergi', 'Berta', 'Guillem', 'Abril', 'Eloi', 'Paula', 'Gerard', 'Núria', 'Dídac', 'Queralt', 'Ferran', 'Martina', 'Aleix', 'Sílvia', 'Bru', 'Lola', 'Enric', 'Vera'];
const base = (c) => Math.round((c.longitud / (31 - c.dificultad * 2.2)) * 1000);     // una vuelta rápida de mentira, en ms

// perfil de la demo: un nombre y unos récords locales para que las pantallas no salgan vacías
if (!settings.get('nombre')) settings.set('nombre', 'Alex');
if (!Object.keys(records.all()).length) {
  const r = azar('records');
  for (const c of circuitos.slice(0, 5)) {
    const ms = Math.round(base(c) * (1.035 + r() * 0.03));
    records.set(c.id, CARS[0].id, { ms, sectores: [0.34, 0.31, 0.35].map((k) => Math.round(ms * k)), fecha: Date.now() - 86400000 * (1 + Math.floor(r() * 9)) });
  }
  const c = circuitos[0], ms = Math.round(base(c) * 1.012);
  records.set(c.id, CARS[1].id, { ms, sectores: [0.34, 0.31, 0.35].map((k) => Math.round(ms * k)), fecha: Date.now() - 86400000 * 2 });
}

// perfil del piloto y campeonato de la demo: un piloto de nivel 10 con medallas y logros, la Copa Can Tintorer ganada y la
// Copa Centre a medias (dos pruebas). Con ?perfil=nuevo, un piloto que no ha corrido nunca
function correPrueba(id, puesto, semilla) {
  const o = campeonato.opciones(id), rr = azar(semilla);
  const riv = o.parrilla.map((p) => ({ p, t: (1 - p.ritmo) * 100 + rr() * 2.5 })).sort((a, b) => a.t - b.t);
  const tabla = riv.map(({ p }) => ({ nombre: p.nombre, coche: p.coche, yo: false, abandono: false }));
  tabla.splice(puesto - 1, 0, { nombre: settings.get('nombre') || 'Piloto', coche: o.coche, yo: true, abandono: false });
  const b = 60000 + rr() * 20000;
  tabla.forEach((f, i) => { f.total = Math.round(b * 3 + i * (900 + rr() * 900)); f.mejor = Math.round(b + 300 + rr() * 900 + i * 140); });
  tabla[Math.floor(rr() * 2)].mejor = Math.round(b);
  return campeonato.anotar({ o }, { tabla, puesto, de: tabla.length });
}
if (Q.get('perfil') === 'nuevo') { perfilPiloto.reemplazar(null); campeonato.reemplazar(null); }
else if (!localStorage.getItem('gavacircuit.perfil')) {
  const d = perfilPiloto.reemplazar(null);
  Object.assign(d.stats, { carreras: 46, victorias: 14, podios: 29, abandonos: 3, sesiones: 21, vueltas: 312, metros: 418600, tiempo: 4 * 3600 + 1220, vmax: 241.6, derrape: 7350, derrapeMax: 118,
    adelantamientos: 187, vueltasRapidas: 11, records: 17, nitro: 640, golpes: 233, victoriasFondo: 3, victoriasLimpias: 2, victoriasNoche: 1 });
  d.xp = 5200;
  // el reto del día: cuatro días seguidos hasta ayer (falta el de hoy: la llama de la tarjeta sale apagada y latiendo)
  d.reto = { ultima: new Date(Date.now() - 864e5).toISOString().slice(0, 10), racha: 4, mejor: 6 };
  Object.assign(d.stats, { retos: 9, retoRacha: 6 });
  const MARCAS = { cantintorer: ['urbano', 0.985], bobiles: ['urbano', 1.01], ausiasmarch: ['urbano', 1.017], centre: ['rambla', 1.04], diagonal: ['rambla', 1.05], 'tintorer-tries': ['rambla', 1.035],
    colomeres: ['urbano', 1.09], barceloneta: ['urbano', 1.11], gavamar: ['garraf', 1.1], angelaroca: ['urbano', 1.16] };
  for (const [c, [k, f]] of Object.entries(MARCAS)) {
    const ref = referencia(c, k), ms = Math.round(ref * f);
    d.mejores[c + '|' + k] = Math.min(d.mejores[c + '|' + k] || Infinity, ms);
    d.medallas[c] = Math.max(d.medallas[c] || 0, medallaDe(ms, ref));
  }
  for (const c of circuitos.slice(0, 14)) d.circuitos[c.id] = 1 + (c.id.length % 5);
  for (const c of Object.keys(MARCAS)) d.circuitos[c] = (d.circuitos[c] || 0) + 3;
  Object.assign(d.coches, { urbano: 30, rambla: 12, garraf: 4 });
  // la Copa Can Tintorer, ganada; la Copa Centre, tras dos pruebas
  campeonato.reemplazar(null);
  campeonato.empezar('cantintorer', { coche: 'urbano', color: 0xd21f2b, dif: 1 });
  correPrueba('cantintorer', 1, 'c1'); correPrueba('cantintorer', 2, 'c2'); correPrueba('cantintorer', 1, 'c3');
  campeonato.empezar('centre', { coche: 'rambla', color: 0x1d4e89, dif: 1 });
  correPrueba('centre', 2, 'd1'); correPrueba('centre', 1, 'd2');
  // los logros que ya da todo eso (sin carteles: es el pasado del piloto)
  for (const l of LOGROS) if (!d.logros[l.id] && (+l.valor(d.stats, d) || 0) >= (l.meta || 1)) { d.logros[l.id] = Date.now() - 86400000 * (2 + (l.id.length % 9)); if (l.pintura) d.pinturas[l.pintura] = d.logros[l.id]; }
  d.titulo = 'copa-cantintorer';
  perfilPiloto.guardar();
}

// ---------------------------------------------------------------- servidor de mentira (o ninguno, o el de verdad)
const RED = Q.get('red') || 'mock';
function tablaDe(id) {
  const c = circuito(id.startsWith('diario-') ? circuitos[2].id : id), r = azar('tabla-' + id), b = base(c);
  const filas = [];
  let ms = b;
  for (let i = 0; i < 213; i++) {
    ms += Math.round(40 + r() * (i < 10 ? 260 : 520));
    const k = CARS[Math.min(CARS.length - 1, Math.floor(r() * r() * CARS.length * 1.4))];
    filas.push({ puesto: i + 1, id: id + '-' + i, nombre: NOMBRES[Math.floor(r() * NOMBRES.length)] + (r() < 0.3 ? ' ' + (10 + Math.floor(r() * 89)) : ''), coche: CARS[CARS.length - 1 - CARS.indexOf(k)].id, ms,
      sectores: [0.34, 0.31, 0.35].map((q) => Math.round(ms * q)), fecha: Date.now() - Math.floor(r() * 40) * 86400000, fantasma: i < 20 });
  }
  // el jugador de la demo: dentro de los cincuenta primeros en unos circuitos y más abajo en otros; en alguno, sin tiempo
  const n = circuitos.indexOf(c), mio = n % 4 === 3 ? -1 : n % 2 ? 72 : 13;
  if (mio >= 0) { filas[mio].nombre = settings.get('nombre') || 'Piloto'; filas[mio].coche = CARS[0].id; filas[mio].mio = true; }
  return filas;
}
const apiMock = {
  identidad: () => ({ jugador: '00000000-0000-4000-8000-000000000000', clave: 'demo' }),
  async clasificacion(id, { coche: k = 'todos', limite = 50 } = {}) {
    await espera(260);
    let f = tablaDe(id);
    if (k !== 'todos') f = f.filter((x) => x.coche === k).map((x, i) => ({ ...x, puesto: i + 1 }));
    return { circuito: id, coche: k, total: f.length, desde: 0, tiempos: f.slice(0, limite) };
  },
  async cerca(id) {
    await espera(200);
    const f = tablaDe(id), i = f.findIndex((x) => x.mio);
    if (i < 0) return { circuito: id, total: f.length, tiempos: [] };
    return { circuito: id, total: f.length, puesto: i + 1, tuyo: f[i].id, tiempos: f.slice(Math.max(0, i - 3), i + 4) };
  },
  async resumen() {
    await espera(320);
    const fila = (id) => { const f = tablaDe(id), m = f.find((x) => x.mio); return { circuito: id, total: f.length, record: { nombre: f[0].nombre, coche: f[0].coche, ms: f[0].ms, id: f[0].id }, tuyo: m ? { ms: m.ms, puesto: m.puesto, coche: m.coche, id: m.id, delante: m.puesto > 1 ? { nombre: f[m.puesto - 2].nombre, ms: f[m.puesto - 2].ms } : null } : null }; };
    const hoy = new Date().toISOString().slice(0, 10), d = tablaDe('diario-' + hoy);
    return { circuitos: circuitos.map((c) => fila(c.id)),
      diario: { fecha: hoy, circuito: circuitos[2].id, coche: CARS[Math.min(2, CARS.length - 1)].id, id: 'diario-' + hoy, total: 41, record: { nombre: d[0].nombre, coche: d[0].coche, ms: d[0].ms, id: d[0].id }, tuyo: null } };
  },
  async diario() { await espera(120); const hoy = new Date().toISOString().slice(0, 10); return { fecha: hoy, circuito: circuitos[2].id, coche: CARS[Math.min(2, CARS.length - 1)].id, id: 'diario-' + hoy }; },
};
const apiOff = { identidad: apiMock.identidad, clasificacion: async () => { await espera(400); return null; }, cerca: async () => null, resumen: async () => { await espera(400); return null; }, diario: async () => null };
const api = RED === 'real' ? await import('../src/net/api.js') : RED === 'off' ? apiOff : apiMock;

// ---------------------------------------------------------------- fondo de prueba
const fondo = document.getElementById('fondo');
{
  const r = azar('fondo');
  let casas = '', luces = '';
  for (let x = -20; x < 1620;) {
    const w = 34 + r() * 70, a = 30 + r() * 105, y = 470 - a;
    casas += `<rect x="${x.toFixed(0)}" y="${y.toFixed(0)}" width="${(w + 1).toFixed(0)}" height="${(a + 4).toFixed(0)}" fill="${r() < 0.5 ? '#161922' : '#1b1e29'}"/>`;
    for (let i = 0; i < 5; i++) if (r() < 0.45) luces += `<rect x="${(x + 5 + r() * (w - 12)).toFixed(0)}" y="${(y + 8 + r() * (a - 16)).toFixed(0)}" width="4" height="5" fill="#f5c26a" opacity="${(0.35 + r() * 0.5).toFixed(2)}"/>`;
    x += w + (r() < 0.2 ? 14 : 0);
  }
  let rayas = '';
  for (let i = 0; i < 9; i++) { const t0 = 0.04 + i * 0.11, t1 = t0 + 0.055, y0 = 470 + 430 * t0 * t0 * 1.02, y1 = 470 + 430 * t1 * t1 * 1.02, w0 = 2 + 16 * t0 * t0, w1 = 2 + 16 * t1 * t1; rayas += `<polygon points="${800 - w0},${y0} ${800 + w0},${y0} ${800 + w1},${y1} ${800 - w1},${y1}" fill="#d9d4c6" opacity=".5"/>`; }
  let farolas = '';
  for (let i = 0; i < 5; i++) { const t = 0.12 + i * 0.2, y = 470 + 430 * t * t, dx = 110 + 640 * t * t, a = 60 + 300 * t; for (const s of [-1, 1]) farolas += `<path d="M${800 + s * dx} ${y}V${y - a}h${-s * a * 0.16}" stroke="#0c0d10" stroke-width="${2 + 5 * t}" fill="none"/><circle cx="${800 + s * dx - s * a * 0.16}" cy="${y - a}" r="${4 + 16 * t}" fill="url(#fl)"/>`; }
  fondo.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice">
<defs>
<linearGradient id="fc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#111a2c"/><stop offset=".42" stop-color="#2a3350"/><stop offset=".72" stop-color="#6a4a55"/><stop offset=".92" stop-color="#c9713c"/><stop offset="1" stop-color="#f3a64c"/></linearGradient>
<radialGradient id="fs"><stop offset="0" stop-color="#ffe2b0"/><stop offset=".25" stop-color="#ffb463" stop-opacity=".75"/><stop offset="1" stop-color="#ff9a4a" stop-opacity="0"/></radialGradient>
<radialGradient id="fl"><stop offset="0" stop-color="#ffe9bd"/><stop offset=".3" stop-color="#ffc56e" stop-opacity=".6"/><stop offset="1" stop-color="#ffc56e" stop-opacity="0"/></radialGradient>
<linearGradient id="fg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a2622"/><stop offset=".25" stop-color="#1a1b1e"/><stop offset="1" stop-color="#0c0d0f"/></linearGradient>
<linearGradient id="fr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#4a3a30"/><stop offset=".3" stop-color="#26272b"/><stop offset="1" stop-color="#17181b"/></linearGradient>
<radialGradient id="fv" cx=".5" cy=".5" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></radialGradient>
</defs>
<rect width="1600" height="480" fill="url(#fc)"/>
<circle cx="1010" cy="430" r="250" fill="url(#fs)"/>
<polygon points="0,440 140,372 300,420 470,340 640,408 820,366 1010,426 1210,360 1400,414 1600,378 1600,480 0,480" fill="#1d1e2a"/>
${casas}${luces}
<rect y="470" width="1600" height="430" fill="url(#fg)"/>
<polygon points="0,150 420,372 420,474 0,720" fill="#121419"/><polygon points="0,150 420,372 420,380 0,180" fill="#2b2a2f"/>
<polygon points="1600,110 1180,366 1180,474 1600,740" fill="#14161c"/><polygon points="1600,110 1180,366 1180,374 1600,142" fill="#3a302c"/>
<g fill="#f5c26a" opacity=".5"><rect x="60" y="330" width="26" height="40"/><rect x="170" y="372" width="20" height="30"/><rect x="270" y="388" width="15" height="24"/><rect x="1500" y="330" width="28" height="44"/><rect x="1380" y="372" width="20" height="32"/><rect x="1290" y="392" width="14" height="22"/></g>
<polygon points="715,470 885,470 1640,900 -40,900" fill="url(#fr)"/>
<polygon points="715,470 719,470 -4,900 -40,900" fill="#b9b3a4" opacity=".55"/><polygon points="881,470 885,470 1640,900 1604,900" fill="#b9b3a4" opacity=".55"/>
${rayas}${farolas}
<rect width="1600" height="900" fill="url(#fv)"/>
</svg>`);
  if (Q.has('depura')) fondo.classList.add('depura');
}
const fCoche = fondo.querySelector('.f-coche'), fNota = fondo.querySelector('.f-nota');
function ponVista(v) {
  fondo.dataset.vista = v.tipo;
  fNota.textContent = 'vista ' + JSON.stringify(v);
  if (v.tipo === 'coche') { fCoche.textContent = ''; fCoche.appendChild(silueta(v.coche, '#' + (v.color >>> 0).toString(16).padStart(6, '0'))); }
}

// ---------------------------------------------------------------- simulador de carrera (solo para el HUD)
function perfil(p) {
  const L = p.linea, n = L.length / 4, paso = p.paso || 2.5, cerrado = !!p.cerrado;
  const x = new Float32Array(n), z = new Float32Array(n), hd = new Float32Array(n), v = new Float32Array(n);
  for (let i = 0; i < n; i++) { x[i] = L[i * 4]; z[i] = L[i * 4 + 1]; }
  const ix = (i) => (cerrado ? ((i % n) + n) % n : clamp(i, 0, n - 1));
  for (let i = 0; i < n; i++) hd[i] = Math.atan2(z[ix(i + 1)] - z[ix(i - 1)], x[ix(i + 1)] - x[ix(i - 1)]);
  for (let i = 0; i < n; i++) {
    let d = hd[ix(i + 5)] - hd[ix(i - 5)];
    d = Math.atan2(Math.sin(d), Math.cos(d));
    v[i] = clamp(Math.sqrt(12 / Math.max(Math.abs(d) / (10 * paso), 1e-4)), 10, 110);
  }
  for (let k = 0; k < 2; k++) for (let i = n - 1; i >= 0; i--) { const j = cerrado ? (i + 1) % n : Math.min(i + 1, n - 1); v[i] = Math.min(v[i], Math.sqrt(v[j] * v[j] + 2 * 10 * paso)); }
  const cerca = (c) => { let b = 0, bd = Infinity; for (let i = 0; i < n; i++) { const d = (x[i] - c.x) ** 2 + (z[i] - c.z) ** 2; if (d < bd) { bd = d; b = i; } } return b; };
  const cs = p.controles || [], i0 = cs.length ? cerca(cs[0]) : 0;
  const largo = cerrado ? n * paso : (cs.length > 1 ? ((cerca(cs[cs.length - 1]) - i0 + n) % n) * paso : (n - 1) * paso);
  // sectores: metros desde la salida de cada control marcado como sector
  const cortes = cs.map((c, i) => (i > 0 && c.sector ? ((cerca(c) - i0 + n) % n) * paso : -1)).filter((d) => d > 0 && d < largo - 5).sort((a, b) => a - b);
  return { n, paso, x, z, hd, v, cerrado, i0, largo, cortes };
}
class Sim {
  constructor(o) {
    this.o = o;
    this.P = perfil(o.pista);
    this.tt = o.modo === 'contrarreloj';
    this.vueltas = o.vueltas;
    this.t = -3.6; this.fin = false; this.finT = 0; this.cuenta = null;
    const r = azar('sim-' + o.circuito.id + o.modo);
    const k = coche(o.coche);
    const mk = (nombre, spec, color, skill, yo) => ({ nombre, spec, color, skill, yo: !!yo, s: 0, v: 0, lap: 0, lapT0: 0, splits: [], laps: [], best: null, last: null, total: null, fin: false,
      vmax: spec.ficha.punta / 3.6, acc: (27.8 / spec.ficha.cero100) * 1.25, nitro: 1, nitroOn: false, gas: 0, freno: 0 });
    this.yo = mk(settings.get('nombre') || 'Piloto', k, o.color, 1, true);
    this.coches = [this.yo];
    this.fantasma = null;
    if (this.tt) {
      this.fantasma = mk('Fantasma', k, 0x7fd8ff, 0.985, false);
    } else {
      const n = clamp(o.rivales || 5, 1, 7), js = o.jugadores;
      for (let i = 0; i < n; i++) {
        const sp = js && js[i] ? coche(js[i].coche) : CARS[Math.floor(r() * CARS.length)];
        this.coches.push(mk(js && js[i] ? js[i].nombre : NOMBRES[Math.floor(r() * NOMBRES.length)], sp, js && js[i] ? js[i].color : sp.colores[Math.floor(r() * sp.colores.length)], 0.9 + r() * 0.1, false));
      }
      // parrilla: el jugador sale hacia atrás y remonta
      const orden = this.coches.slice(1); orden.splice(Math.min(orden.length, Math.max(1, orden.length - 2)), 0, this.yo);
      orden.forEach((c, i) => { c.s = -6 - i * 7; });
    }
    const rec = records.get(o.circuito.id, k.id);
    this.record = rec ? { ...rec } : null; this.recordIni = rec ? rec.ms : null; this.nuevo = false;
    this.ref = rec && rec.sectores && rec.sectores.length === this.P.cortes.length + 1 ? rec.sectores.slice() : null;
    this.mejorSec = [];
    this.hud = { coches: [] };
  }
  _paso(c, dt) {
    const P = this.P, i = (P.i0 + Math.floor(Math.max(0, c.s) / P.paso)) % P.n;
    const obj = Math.min(c.vmax, P.v[i] * c.skill);
    if (c.fin) { c.v = Math.max(0, c.v - 9 * dt); c.gas = 0; c.freno = c.v > 1 ? 0.6 : 0; c.nitroOn = false; c.s += c.v * dt; return; }
    const manual = c.yo && (input.keys.has('ShiftLeft') || input.keys.has('KeyN') || input.touch.nitro);
    if (c.yo && this.o.nitro !== false) {
      if (c.nitroOn) { if (c.nitro <= 0 || (!manual && obj < c.v + 3)) c.nitroOn = false; }
      else if (c.nitro > 0.04 && (manual || (c.nitro > 0.7 && obj > c.v + 12 && c.v > 22))) c.nitroOn = true;
      c.nitro = clamp(c.nitro + (c.nitroOn ? -0.3 : 0.075) * dt, 0, 1);
    }
    if (c.v < obj - 0.4) { c.v = Math.min(obj, c.v + c.acc * (1.05 - c.v / (c.vmax * 1.04)) * (c.nitroOn ? 1.7 : 1) * dt); c.gas = 1; c.freno = 0; }
    else if (c.v > obj + 0.4) { c.freno = clamp((c.v - obj) / 5, 0.25, 1); c.v = Math.max(obj, c.v - 13 * dt); c.gas = 0; }
    else { c.gas = 0.45; c.freno = 0; }
    c.s += c.v * dt;
  }
  step(dt) {
    const P = this.P, ui = this.ui;
    const antes = this.t; this.t += dt;
    if (this.t < 0) {
      const n = Math.ceil(-this.t);
      if (n !== this.cuenta && n <= 3) { this.cuenta = n; ui.hud.cuenta(n); }
      return;
    }
    if (antes < 0) { this.cuenta = 0; ui.hud.cuenta(0); for (const c of this.coches) c.lapT0 = 0; }
    for (const c of this.coches) {
      const s0 = c.s;
      this._paso(c, dt);
      if (c.fin || c.s < 0) continue;
      const ls0 = s0 - c.lap * P.largo, ls1 = c.s - c.lap * P.largo;
      // sectores intermedios
      for (let k = 0; k < P.cortes.length; k++) if (ls0 < P.cortes[k] && ls1 >= P.cortes[k] && c.splits.length === k) this._sector(c, k, false);
      if (ls1 >= P.largo) {
        this._sector(c, P.cortes.length, true);
        const ms = Math.round((this.t - c.lapT0) * 1000);
        c.laps.push(ms); c.last = ms; const mejora = c.best == null || ms < c.best; if (mejora) c.best = ms;
        const sect = c.splits.slice();
        c.lap++; c.lapT0 = this.t; c.splits = [];
        if (c.yo) this._vuelta(ms, sect, mejora);
        if (this.vueltas > 0 && c.lap >= this.vueltas) {
          c.fin = true; c.total = Math.round(this.t * 1000);
          if (c.yo) { this.fin = true; } else if (!this.tt) ui.hud.aviso(c.nombre + ' cruza la meta', 'info');
        }
      }
    }
    if (this.fantasma && !this.yo.fin) this._paso(this.fantasma, dt);
    if (this.fin) this.finT += dt;
  }
  _sector(c, k, ultimo) {
    const ms = Math.round((this.t - c.lapT0) * 1000) - c.splits.reduce((a, b) => a + b, 0);
    c.splits.push(ms);
    if (!c.yo) return;
    const delta = this.ref && this.ref[k] !== undefined ? ms - this.ref[k] : null;
    const abs = this.mejorSec[k] === undefined || ms < this.mejorSec[k];
    if (abs) this.mejorSec[k] = ms;
    this.ui.hud.parcial({ sector: k, ms, delta, tipo: delta === null ? 'neutro' : delta < 0 ? (abs ? 'record' : 'mejor') : 'peor' });
  }
  _vuelta(ms, sectores, mejora) {
    const ui = this.ui, o = this.o;
    const old = this.record ? this.record.ms : null;
    if (old === null || ms < old) {
      this.record = { ms, sectores, fecha: Date.now() }; this.ref = sectores.slice(); this.nuevo = true;
      if (this.tt && o.guardar) records.set(o.circuito.id, o.coche, this.record);
      ui.hud.aviso(old === null ? 'Primera marca' : 'Nuevo récord personal', 'record');
    } else if (mejora && this.yo.laps.length > 1) ui.hud.aviso('Mejor vuelta de la sesión', 'info');
    if (this.vueltas > 1 && this.yo.lap === this.vueltas - 1) ui.hud.aviso('Última vuelta', 'info');
  }
  _pose(c, out) {
    const P = this.P, d = c.s / P.paso, i = Math.floor(d), f = d - i;
    const a = (((P.i0 + i) % P.n) + P.n) % P.n, b = P.cerrado ? (a + 1) % P.n : Math.min(a + 1, P.n - 1);
    out.x = P.x[a] + (P.x[b] - P.x[a]) * f; out.z = P.z[a] + (P.z[b] - P.z[a]) * f; out.h = P.hd[a];
    return out;
  }
  frame() {
    const h = this.hud, me = this.yo, sp = me.spec, P = this.P;
    const ng = sp.gears ? sp.gears.length : 6, rl = (sp.engine && sp.engine.redline) || 7000;
    let g = 1, tope = me.vmax * 1.03;
    for (let i = 1; i <= ng; i++) { const t = me.vmax * 1.03 * Math.pow(i / ng, 0.82); if (me.v < t * 0.965 || i === ng) { g = i; tope = t; break; } }
    h.kmh = me.v * 3.6; h.marcha = this.t < 0 ? 'N' : g; h.redline = rl;
    h.rpm = this.t < 0 ? 900 + 2600 * (0.5 + 0.5 * Math.sin(this.t * 9)) : Math.max(900, rl * clamp(me.v / tope, 0, 1.01));
    h.gas = this.t < 0 ? 0.5 + 0.5 * Math.sin(this.t * 9) : me.gas; h.freno = me.freno;
    if (this.o.nitro === false) { h.nitro = undefined; h.nitroOn = false; } else { h.nitro = me.nitro; h.nitroOn = me.nitroOn; }
    // rebufo: a rueda de otro coche (4–26 m por delante), como hace la sesión de verdad; ?rebufo=0.7 lo deja fijo
    let reb = 0; if (!this.tt && this.t > 0) for (const k of this.coches) { const d = k.s - me.s; if (k !== me && d > 4 && d < 26 && me.v > 12) reb = Math.max(reb, 1 - (d - 4) / 22); }
    h.rebufo = this.o.rebufo != null ? this.o.rebufo : reb;
    h.derrape = this.o.derrape != null ? this.o.derrape : 0;
    h.vuelta = Math.max(1, me.lap + 1); h.vueltas = this.vueltas;
    h.t = this.t < 0 || me.fin ? 0 : (this.t - me.lapT0) * 1000;
    h.mejor = this.tt ? (this.record ? this.record.ms : null) : me.best; h.ultima = me.last;
    h.total = Math.max(0, Math.round((me.fin ? me.total / 1000 : this.t) * 1000));
    h.sector = me.splits.length;
    const ref = this.fantasma || this.coches.reduce((a, c) => (c !== me && (!a || c.s > a.s) ? c : a), null);
    h.delta = this.tt ? (this.t > 2 && me.v > 6 && this.fantasma ? ((this.fantasma.s - me.s) / Math.max(me.v, 8)) * 1000 : null) : null;
    void ref;
    const orden = this.coches.slice().sort((a, b) => (b.fin ? 1e9 - b.total : b.s) - (a.fin ? 1e9 - a.total : a.s));
    h.puesto = orden.indexOf(me) + 1; h.de = this.coches.length; h.contramano = !!this.o.contramano;
    const L = h.coches; let n = 0;
    for (const c of this.coches) { const q = this._pose(c, L[n] || (L[n] = {})); n++; q.yo = c === me; q.color = c.color; q.fantasma = false; }
    if (this.fantasma && this.t > 0) { const q = this._pose(this.fantasma, L[n] || (L[n] = {})); n++; q.yo = false; q.color = 0x7fd8ff; q.fantasma = true; }
    L.length = n;
    return h;
  }
  resultados() {
    const me = this.yo, tt = this.tt;
    const est = (c) => (c.fin ? c.total : tt ? c.laps.reduce((a, b) => a + b, 0) : Math.round((this.t + Math.max(0, (this.vueltas * this.P.largo - c.s)) / Math.max(c.v, 20)) * 1000));
    const tabla = this.coches.map((c) => ({ nombre: c.nombre, coche: c.spec.id, total: est(c), mejor: c.best, yo: c === me, abandono: false })).sort((a, b) => a.total - b.total);
    const sectores = this.record && this.nuevo ? this.record.sectores : this.mejorSec.slice();
    return { modo: this.o.modo, circuito: this.o.circuito, coche: this.o.coche, color: this.o.color, total: est(me), mejor: me.best, vueltas: me.laps.slice(), sectores,
      record: { anterior: this.recordIni, nuevo: this.nuevo && tt }, puesto: tabla.findIndex((f) => f.yo) + 1, de: tabla.length, tabla, repeticion: true, online: { estado: 'enviando' } };
  }
}

// ---------------------------------------------------------------- la interfaz y el «juego» de mentira que la gobierna
// ?pwa=instalable|manual|actualizacion: la esquina del menú con el botón de instalar o de actualizar (de mentira)
const PWA = Q.get('pwa');
const pwa = PWA ? { instalada: false, instalable: PWA === 'instalable', manual: PWA === 'manual', actualizacion: PWA === 'actualizacion', completaPosible: true, enCompleta: () => false, completa: async () => false,
  alCambiar: () => () => {}, instalar: async () => 'manual', actualizar: () => console.log('[demo] actualizar') } : null;
const ui = new UI(document.getElementById('ui'), { settings, records, cars: CARS, circuitos, pista, api, input, version: VERSION, pwa, tactil: Q.get('tactil') === '1' ? true : undefined });
let sim = null, ultimo = null, estado = 'arranque', pausado = false, salaT = [], sala = null;
const sonidos = [];
ui.sonido = (n) => { sonidos.push(n); if (sonidos.length > 40) sonidos.shift(); };
ui.on('vista', ponVista);
ui.on('ajuste', (a) => { if (Q.has('depura')) console.log('[ajuste]', a.clave, a.valor); });
ui.on('empezar', () => { estado = 'menu'; ui.show('menu'); });
ui.on('jugar', (o) => jugar(o));
ui.on('pausa', () => pausa(true));
ui.on('continuar', () => pausa(false));
ui.on('reiniciar', () => { if (ultimo && ultimo.modo !== 'online') jugar(ultimo); else pausa(false); });
ui.on('salir', () => salir());
ui.on('siguiente', ({ accion, ir: a, copa }) => {
  if (ultimo && ultimo.modo === 'online' && sala) { aSala(); return; }
  if (accion === 'repetir' && ultimo) jugar(ultimo);
  else if (accion === 'copa') { sim = null; pausado = false; estado = 'menu'; ui.show('menu', { ir: a || 'copa', copa }); }
  else aMenu();
});
ui.on('sala', (o) => salaAccion(o));
// la repetición, de mentira: el tiempo corre y los mandos cambian lo que enseña la pantalla
const PLANOS_DEMO = ['Realización automática', 'Cámaras de pista', 'Persecución', 'Helicóptero', 'Travelling', 'Cámara de rueda', 'Cámara de morro'];
const TOMAS_DEMO = ['Cámara de pista', 'Helicóptero', 'Cámara de pista', 'Travelling', 'Cámara de rueda', 'Cámara de pista', 'Persecución', 'Cámara de morro'];
let rep = null;
function verRepeticion() {
  if (!sim) return;
  const tt = sim.tt, me = sim.yo;
  rep = { t: num('rt', 7.5), dur: tt ? (me.best || 60000) / 1000 + 6.5 : 64.2, pausa: false, fin: false, vel: 1, lento: Q.get('lento') === '1', plano: 'Cámara de pista', modo: PLANOS_DEMO[0], varios: sim.coches.length > 1,
    marcas: tt ? [{ u: 0.93, tipo: 'vuelta' }] : [{ u: 0.31, tipo: 'vuelta' }, { u: 0.62, tipo: 'vuelta' }, { u: 0.93, tipo: 'meta' }],
    foco: { nombre: me.nombre, coche: sim.o.coche, color: sim.o.color, yo: true, puesto: tt ? 0 : 2, de: sim.coches.length, vuelta: 2, vueltas: sim.vueltas, kmh: 187, crono: tt ? 31847 : null } };
  estado = 'repeticion';
  ui.show('repeticion', { circuito: sim.o.circuito, dur: rep.dur, marcas: rep.marcas, varios: rep.varios });
}
ui.on('repeticion', ({ accion, valor }) => {
  if (accion === 'ver') return verRepeticion();
  if (!rep) return;
  if (accion === 'salir') { rep = null; resultados({ foco: 'repeticion' }); }
  else if (accion === 'pausa') { if (rep.fin) { rep.t = 0; rep.fin = false; rep.pausa = false; } else rep.pausa = !rep.pausa; }
  else if (accion === 'velocidad') rep.vel = { 0.25: 0.5, 0.5: 1, 1: 2, 2: 0.25 }[rep.vel];
  else if (accion === 'camara') rep.modo = PLANOS_DEMO[(PLANOS_DEMO.indexOf(rep.modo) + (valor === -1 ? PLANOS_DEMO.length - 1 : 1)) % PLANOS_DEMO.length];
  else if (accion === 'foco') { const c = sim.coches[(sim.coches.findIndex((x) => x.nombre === rep.foco.nombre) + 1) % sim.coches.length]; rep.foco.nombre = c.nombre; rep.foco.yo = c === sim.yo; rep.foco.color = c.color; }
  else if (accion === 'salta') rep.t = Math.max(0, Math.min(rep.dur, rep.t + valor));
  else if (accion === 'ir') rep.t = valor * rep.dur;
  else if (accion === 'reinicia') { rep.t = 0; rep.fin = false; rep.pausa = false; }
});

function hudDatos() { const o = sim.o; return { modo: o.modo, circuito: o.circuito, pista: o.pista, coche: o.coche, vueltas: sim.vueltas, jugadores: sim.coches.map((c, i) => ({ id: i, nombre: c.nombre, color: c.color })), ...(sim.extraHud || {}) }; }
function aMenu() { sim = null; pausado = false; estado = 'menu'; ui.show('menu'); }
function pausa(si) {
  if (estado !== 'juego' || !sim || si === pausado) return;
  pausado = si;
  if (si) ui.show('pausa'); else ui.show('hud', hudDatos());
}
function salir() {
  if (!sim) { aMenu(); return; }
  if (sim.tt && sim.yo.laps.length && estado === 'juego') resultados();
  else if (sala && sim.o.modo === 'online') aSala();
  else aMenu();
}
function resultados(extra) {
  estado = 'resultado'; pausado = false;
  const r = { ...sim.resultados(), ...(extra || {}) };
  if (sim.modo) sim.modo.resultados(r);
  // el rival de la clasificación mundial (game/session.js): uno superado y el siguiente, a tres décimas
  if (sim.tt && r.rival === undefined && RED !== 'off' && r.mejor) { r.rival = { nombre: 'Laia Ferrer', ms: r.mejor - 312, puesto: 13 }; r.batidos = ['Pau Vidal']; }
  // lo que el perfil (game/perfil.js) y el campeonato añaden a los resultados de una sesión de verdad
  if (sim.o.campeonato) { const ses = sim._ses || (sim._ses = { o: sim.o }); for (const f of perfilPiloto.cierres) f(ses, r, { xp: () => {} }); }
  if (!r.piloto) {
    const nv = perfilPiloto.nivel(), xp = (r.campeonato ? r.campeonato.xp : 0) + (sim.tt ? 185 : 310);
    // (la mejor vuelta, un 1,2 % por encima de la referencia: tiene el oro y le falta algo más de medio segundo para el platino)
    const mejor = r.mejor || 61234;
    r.piloto = { xp, desglose: [], antes: perfilPiloto.nivel(Math.max(0, nv.xp - xp)), despues: nv, logros: sim.tt ? [] : ['adelanta'],
      medallas: sim.tt ? [{ circuito: sim.o.circuito.id, n: 3, antes: 2, ms: r.mejor }] : [], mejor: { ms: mejor }, referencia: Math.round(mejor / 1.012) };
  }
  // con rivales en pista, la dificultad (game/session.js, results)
  if (r.dificultad === undefined && !sim.tt && !sim.modo && sim.o.modo !== 'online') r.dificultad = 'Normal';
  ui.show('resultado', r);
  if (r.online) {
    const s = sim;
    setTimeout(() => { if (sim === s && estado === 'resultado') ui.resultadoOnline(RED === 'off' ? { estado: 'sin_conexion' } : { estado: 'aceptado', puesto: 14, total: 213, mejora: true }); }, 1300);
  }
}
async function jugar(o, { rapido = false } = {}) {
  const info = circuito(o.circuito), k = coche(o.coche);
  ultimo = { ...o, circuito: info.id, coche: k.id, color: o.color ?? k.colores[0] };
  settings.set('circuito', info.id); settings.set('coche', k.id);
  estado = 'cargando'; pausado = false; sim = null;
  ui.show('carga'); ui.loading(0.35, info.nombre, 'Preparando el circuito');
  if (!rapido) { await espera(700); ui.loading(0.7, info.nombre, 'Preparando el circuito'); await espera(600); ui.loading(1, info.nombre, 'Preparando el circuito'); await espera(250); }
  if (estado !== 'cargando') return;
  const tt = ultimo.modo === 'contrarreloj';
  sim = new Sim({ ...ultimo, jugadores: ultimo.jugadores || ultimo.parrilla, circuito: info, pista: pistas.get(info.id), vueltas: tt ? (info.cerrado ? 0 : 1) : (info.cerrado ? ultimo.vueltas || info.vueltas : 1),
    nitro: Q.get('nitro') === '0' ? false : undefined, rebufo: Q.has('rebufo') ? +Q.get('rebufo') : undefined, derrape: Q.has('derrape') ? +Q.get('derrape') : undefined, contramano: Q.get('contramano') === '1', guardar: Q.get('guardar') === '1' });
  sim.ui = ui;
  if ((SOLOS_DEMO.has(ultimo.modo) && !ultimo.campeonato) || ultimo.modo === 'libre') sim.coches = [sim.yo];
  estado = 'juego';
  ui.show('hud', hudDatos());
  if (MODOS_DEMO.has(ultimo.modo)) sim.modo = modoDemo(ui, sim, Q);
  else if (ultimo.modo === 'libre') sim.modo = libreDemo(ui, sim, Q);
}

// sala de mentira: unos pilotos que entran y se van poniendo listos
function salaVista() { return sala ? { estado: sala.estado, codigo: sala.codigo, jugadores: sala.jugadores.map((j) => ({ ...j })), circuito: sala.circuito, vueltas: sala.vueltas, anfitrion: sala.anfitrion, mensaje: sala.mensaje } : { estado: 'error', mensaje: 'Sala cerrada.' }; }
function salaPinta() { if (sala && ui.pantalla === 'sala') ui.show('sala', salaVista()); }
function salaLimpia() { for (const t of salaT) clearTimeout(t); salaT = []; }
function salaAccion(o) {
  if (o.accion === 'crear' || o.accion === 'rapida' || o.accion === 'unirse') {
    salaLimpia();
    const anf = o.accion === 'crear' || (o.accion === 'rapida' && Q.get('anfitrion') !== '0');
    const k = coche(settings.get('coche'));
    sala = { estado: 'conectando', codigo: o.accion === 'unirse' ? o.codigo : o.accion === 'rapida' ? 'GAVA' : 'K7QM', anfitrion: anf, circuito: settings.get('circuito') || circuitos[0].id, vueltas: 3, mensaje: '',
      jugadores: [{ id: 'yo', nombre: settings.get('nombre') || 'Piloto', coche: k.id, color: ui.colorDe(k), listo: false, anfitrion: anf, yo: true }] };
    ui.show('sala', salaVista());
    if (Q.get('estado') === 'conectando') return;
    salaT.push(setTimeout(() => {
      if (!sala) return;
      if (Q.get('estado') === 'error' || RED === 'off') { sala.estado = 'error'; sala.mensaje = ''; salaPinta(); return; }
      sala.estado = 'dentro';
      const r = azar('sala');
      const entra = (i, listo) => { const sp = CARS[(i + 1) % CARS.length]; sala.jugadores.push({ id: 'b' + i, nombre: NOMBRES[(i * 7 + 3) % NOMBRES.length], coche: sp.id, color: sp.colores[(i * 2 + 1) % sp.colores.length], listo, anfitrion: !anf && i === 0, yo: false }); };
      if (!anf) { entra(0, false); entra(1, true); entra(2, true); } else if (o.accion === 'rapida' || Q.has('pantalla')) { entra(0, true); entra(1, false); entra(2, true); entra(3, true); }
      salaPinta();
      if (!Q.has('pantalla')) for (let i = 4; i < 7; i++) salaT.push(setTimeout(() => { if (sala && sala.estado === 'dentro') { entra(i, r() < 0.5); salaPinta(); } }, 2500 + (i - 4) * 3200));
      salaT.push(setTimeout(() => { if (sala && sala.estado === 'dentro') { for (const j of sala.jugadores) if (!j.yo) j.listo = true; salaPinta(); } }, Q.has('pantalla') ? 60000 : 9000));
    }, Q.has('pantalla') ? 150 : 900));
  } else if (!sala) return;
  else if (o.accion === 'listo') { sala.jugadores.find((j) => j.yo).listo = !!o.listo; salaPinta(); }
  else if (o.accion === 'config' && sala.anfitrion) { if (o.circuito) sala.circuito = o.circuito; if (o.vueltas) sala.vueltas = o.vueltas; salaPinta(); }
  else if (o.accion === 'empezar' && sala.anfitrion) {
    const k = coche(settings.get('coche'));
    jugar({ modo: 'online', circuito: sala.circuito, coche: k.id, color: ui.colorDe(k), vueltas: sala.vueltas, rivales: sala.jugadores.length - 1, jugadores: sala.jugadores.filter((j) => !j.yo) });
  } else if (o.accion === 'salir') { salaLimpia(); sala = null; estado = 'menu'; }
}
function aSala() { sim = null; pausado = false; estado = 'sala'; for (const j of sala.jugadores) j.listo = false; ui.show('sala', salaVista()); }

// ---------------------------------------------------------------- bucle
let antes = performance.now();
function fotograma(ahora) {
  requestAnimationFrame(fotograma);
  const dt = Math.min(0.05, (ahora - antes) / 1000); antes = ahora;
  const pad = input.pollPad();
  ui.navegar(pad.pressed);
  if (estado === 'juego' && sim) {
    if (input.edges.pause || pad.pressed.includes(9)) pausa(!pausado);
    if (!pausado) {
      sim.step(dt);
      const hh = sim.frame();
      if (sim.modo) sim.modo.frame(hh);
      ui.hud.frame(hh);
      if (sim.fin && sim.finT > 1.6) resultados();
    }
  }
  if (estado === 'repeticion' && rep) {
    if (pad.pressed.includes(9)) ui.emit('repeticion', { accion: 'pausa' });
    if (!rep.pausa) { rep.t += dt * rep.vel; if (rep.t >= rep.dur) { rep.t = rep.dur; rep.fin = rep.pausa = true; } }
    if (rep.modo === PLANOS_DEMO[0]) rep.plano = TOMAS_DEMO[Math.floor(rep.t / 4.5) % TOMAS_DEMO.length];
    else rep.plano = rep.modo === 'Cámaras de pista' ? 'Cámara de pista' : rep.modo;
    rep.foco.kmh = Math.round(150 + 45 * Math.sin(rep.t * 0.7));
    ui.repeticion(rep);
  }
  input.edges.pause = false; input.edges.reset = false; input.edges.camera = false;
}
requestAnimationFrame(fotograma);

// ---------------------------------------------------------------- saltar a una pantalla
const MODO = Q.get('modo') || 'contrarreloj';
const opJuego = (extra) => { const k = coche(Q.get('coche') || settings.get('coche')), c = circuito(Q.get('circuito') || 'cantintorer'); return { modo: MODO, circuito: c.id, coche: k.id, color: ui.colorDe(k), vueltas: num('vueltas', c.vueltas), rivales: num('rivales', 5), dificultad: 1, ...(extra || {}) }; };
function avanza(seg) { if (!sim) return; const pasos = Math.round(seg * 60); for (let i = 0; i < pasos && !(sim.fin && sim.finT > 1.6); i++) sim.step(1 / 60); const hh = sim.frame(); if (sim.modo) sim.modo.frame(hh); ui.hud.frame(hh); }
async function ir(nombre, op = {}) {
  salaLimpia();
  const circ = op.circuito || Q.get('circuito') || undefined, modo = op.modo || MODO;
  switch (nombre) {
    case 'carga': {
      ui.show('carga');
      if (Q.has('p')) { ui.loading(num('p', 0.62), 'Edificios · manzana 214 de 388', 'Construyendo Gavà'); break; }
      const F = [['Arranque', 'Circuitos'], ['Terreno', 'Relieve y ortofoto'], ['Calles', 'Calzadas, aceras y bordillos'], ['Construyendo Gavà', 'Edificios'], ['Construyendo Gavà', 'Arbolado y mobiliario'], ['Garaje', 'Coches']];
      for (let i = 0; i <= 60; i++) { const f = F[Math.min(F.length - 1, Math.floor((i / 61) * F.length))]; ui.loading(i / 60, f[1], f[0]); await espera(70); if (ui.pantalla !== 'carga') return; }
      if (!op.quieto) { estado = 'portada'; ui.show('portada'); }
      break;
    }
    case 'carga-circuito': ui.show('carga'); ui.loading(num('p', 0.7), circuito(circ || 'centre').nombre, 'Preparando el circuito'); break;
    case 'portada': estado = 'portada'; ui.show('portada'); break;
    case 'menu': estado = 'menu'; ui.show('menu'); break;
    case 'circuito': estado = 'menu'; ui.modo = modo; ui.show('menu'); ui.ir('circuito', { modo, circuito: circ }); break;
    case 'coche': estado = 'menu'; ui.modo = modo; ui.show('menu'); ui.ir('circuito', { modo, circuito: circ }); ui.ir('coche', { modo, circuito: circuito(circ).id }); break;
    case 'salida': estado = 'menu'; ui.modo = modo; ui.show('menu'); ui.ir('circuito', { modo, circuito: circ }); ui.ir('coche', { modo, circuito: circuito(circ).id }); ui.ir('salida', { modo, circuito: circuito(circ).id, coche: Q.get('coche') || undefined }); break;
    case 'garaje': case 'creditos': case 'clasificaciones': case 'online': estado = 'menu'; ui.show('menu'); ui.ir(nombre, circ ? { circuito: circ } : {}); break;
    case 'ajustes': estado = 'menu'; ui.show('menu'); ui.ir('ajustes', { pest: op.pest || Q.get('pest') || 'juego' }); break;
    case 'sala': estado = 'menu'; ui.show('menu'); salaAccion({ accion: Q.get('anfitrion') === '0' ? 'unirse' : 'crear', codigo: 'K7QM' }); break;
    case 'hud': await jugar(opJuego(op), { rapido: true }); avanza(num('t', op.t ?? 0)); break;
    case 'pausa': await jugar(opJuego(op), { rapido: true }); avanza(num('t', op.t ?? 9)); pausa(true); break;
    case 'confirmar': await jugar(opJuego(op), { rapido: true }); avanza(num('t', 9)); pausa(true); await espera(60); ui.confirmar({ titulo: 'Salir al menú', texto: 'Abandonas la carrera en curso.', si: 'Salir', peligro: true }); break;
    case 'resultado': {
      await jugar(opJuego(op), { rapido: true });
      if (sim.tt) { sim.vueltas = 3; if (Q.get('record') === '0') { sim.record = { ms: 1000, sectores: [] }; sim.recordIni = Math.round(base(sim.o.circuito) * 0.99); } }
      for (let i = 0; i < 60 * 900 && !sim.fin; i++) sim.step(1 / 60);
      if (sim.tt && Q.get('record') === '0') { sim.nuevo = false; sim.recordIni = Math.round((sim.yo.best || 60000) - 977); }      // la marca de antes era mejor: sin récord
      resultados();
      break;
    }
    case 'repeticion': await ir('resultado', op); verRepeticion(); break;
    case 'modos': estado = 'menu'; ui.show('menu'); ui.ir('modos'); break;
    case 'libre': estado = 'menu'; ui.show('menu'); ui.ir('libre'); break;
    case 'libre-salida': estado = 'menu'; ui.show('menu'); ui.ir('libre'); ui.ir('libre-salida', { coche: Q.get('coche') || undefined }); break;
    case 'libre-pruebas': await jugar(opJuego({ modo: 'libre', ...op }), { rapido: true }); avanza(num('t', 9)); pausa(true); ui.ir('libre-pruebas'); break;
    case 'modo-circuito': estado = 'menu'; ui.modo = modo; ui.show('menu'); ui.ir('modos'); ui.ir('modo-circuito', { modo, circuito: circ }); break;
    case 'modo-salida': estado = 'menu'; ui.modo = modo; ui.show('menu'); ui.ir('modos'); ui.ir('modo-circuito', { modo, circuito: circ }); ui.ir('modo-coche', { modo, circuito: circ }); ui.ir('modo-salida', { modo, circuito: circ, coche: Q.get('coche') || undefined }); break;
    case 'piloto': estado = 'menu'; ui.show('menu'); ui.ir('piloto', { pest: op.pest || Q.get('pest') || 'resumen' }); break;
    case 'campeonato': estado = 'menu'; ui.show('menu'); ui.ir('campeonato', { copa: Q.get('copa') || undefined }); break;
    case 'copa-salida': estado = 'menu'; ui.show('menu'); ui.ir('campeonato', { copa: Q.get('copa') || 'centre' }); ui.ir('copa-salida', { copa: Q.get('copa') || 'centre' }); break;
    // la clasificación y el podio, como se llega a ellos desde los resultados de una prueba
    case 'copa': case 'podio': estado = 'menu'; ui.show('menu', { ir: nombre, copa: Q.get('copa') || (nombre === 'podio' ? 'cantintorer' : 'centre') }); break;
    case 'resultado-copa': {
      const id = Q.get('copa') || 'centre';
      if (Q.get('final') === '1') { const e = campeonato.enCurso(id); if (e) while (e.prueba < 3 && !e.fin) correPrueba(id, 2, 'f' + e.prueba); }
      await jugar(campeonato.opciones(id), { rapido: true });
      for (let i = 0; i < 60 * 900 && !sim.fin; i++) sim.step(1 / 60);
      resultados();
      break;
    }
    default: console.warn('[demo] pantalla desconocida:', nombre); estado = 'menu'; ui.show('menu');
  }
}
window.__demo = { ui, settings, records, input, api, circuitos, CARS, sonidos, ir, avanza, perfil: perfilPiloto, campeonato, LOGROS, MEDALLAS, get rep() { return rep; }, get sim() { return sim; }, get estado() { return estado; }, get sala() { return sala; }, listo: false };
if (Q.has('pantalla')) await ir(Q.get('pantalla'));
else await ir('carga');
window.__demo.listo = true;
