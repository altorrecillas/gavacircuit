// Gavá Circuit: arranque y bucle del juego. Carga el mapa de Gavà con las calles de los circuitos despejadas,
// enseña la portada y los menús sobre el propio mapa (game/backdrop.js) y lleva cada sesión de contrarreloj o de
// carrera (game/session.js) hasta la pantalla de resultados.
//   ?directo=contrarreloj|carrera|eliminacion|derrape|radares|punta[&circuito=…&coche=…&vueltas=…&rivales=…]   sin menús (pruebas)
//   ?auto=1   el piloto automático lleva el coche del jugador      ?fps=1   contador      ?q=low|medium|high|ultra
//   &hora=manana|mediodia|tarde|atardecer|noche  &clima=despejado|lluvia|azar   el tiempo de esa carrera (game/clima.js)
import * as THREE from 'three';
import { Q, setTier, detectTier, pixelRatioCap } from './core/quality.js';
import { SceneGovernor } from './core/sceneGovernor.js';
import { frameCap } from './core/frameCap.js';
import { createWorld } from './game/world.js';
import { Ground } from './world/ground.js';
import { CARS, carById } from './game/cars.js';
import { loadCarLibrary } from './game/carModel.js';
import { Input } from './game/input.js';
import { CameraRig } from './game/camera.js';
import { Settings, records } from './game/settings.js';
import { Track } from './game/track.js';
import { FX } from './game/fx.js';
import { Session } from './game/session.js';
import { Libre, LIBRE_INFO } from './game/libre.js';      // Gavà abierta: conducción libre por la ciudad, con tráfico y pruebas
import { Repeticion } from './game/repeticion.js';
import './game/perfil.js';           // estadísticas, medallas y logros del piloto (se enganchan a la sesión con game/extras.js)
import './game/campeonato.js';       // las copas: apunta cada prueba al cerrar la sesión
import { SOLOS } from './game/modos/index.js';   // eliminación, derrape, radares y punta a punta (complementos de la sesión)
import { Backdrop } from './game/backdrop.js';
import { Clima, HORAS_SOL, resuelveClima } from './game/clima.js';
import { Post } from './game/post.js';
import { Envios } from './game/envios.js';
import { Cuenta } from './game/cuenta.js';
import { ghostStore } from './game/ghost.js';
import { CarEnv, topeSol } from './game/reflejos.js';
import { VERSION, API_BASE, SALAS_BASE } from './game/config.js';
import { Sala, SALA_PUBLICA } from './net/sala.js';
import * as api from './net/api.js';
import { pwa, arrancarPwa } from './game/pwa.js';
import './game/danos.js';                     // daños de los coches (se apunta en game/extras.js)
import './game/rompibles.js';                 // farolas, semáforos, señales y árboles que se rompen al chocar

const params = new URLSearchParams(location.search);
const settings = new Settings();
const calidad = settings.get('calidad');
setTier(params.has('q') || calidad === 'auto' || !calidad ? detectTier(params) : calidad);
api.configurar({ base: API_BASE });

const canvas = document.getElementById('c');
// con posproceso (resplandor, desenfoque de velocidad) la escena va a un búfer propio con su MSAA: el lienzo no lo necesita
const POST = Q.tier !== 'low' && !params.has('sinpost');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: Q.msaa && !POST, powerPreference: 'high-performance', reversedDepthBuffer: true });
// en un móvil la imagen se dibuja con más píxeles que los que dice su pantalla en CSS (core/quality.js: pixelRatioCap)
renderer.setPixelRatio(params.has('pr') ? Math.min(devicePixelRatio, +params.get('pr')) : pixelRatioCap());
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.25, 30000);
// Cambiar el tamaño de un lienzo WebGL lo borra: si se hace con el fotograma ya dibujado, lo que se ve es un lienzo
// negro hasta el siguiente (y ese tarda, porque reserva otra vez los búferes del posproceso). Por eso el tamaño nuevo
// solo se apunta aquí y se aplica al empezar un fotograma, igual que los escalones de la resolución dinámica
// (tools/test/negro.mjs lo vigila).
let cambiaTamano = false;
addEventListener('resize', () => { cambiaTamano = true; });
const dbg = document.getElementById('debug');
if (!params.has('fps')) dbg.style.display = 'none';

// ---- interfaz y sonido: módulos aparte; si alguno falta, el juego sigue con uno mudo
const nada = () => {};
const input = new Input(settings);
const pistas = new Map();
const pista = async (id) => pistas.get(id) || (await (await fetch(`src/game/data/pistas/${id}.json`)).json());
const indice = await (await fetch('src/game/data/circuitos.json')).json();
const circuitos = indice.circuitos;
const cuenta = new Cuenta({ api, settings, records, ghostStore });   // el nombre en línea, que es de una sola cuenta
const envios = new Envios({ api, settings, records, cuenta });      // las vueltas que van a la clasificación mundial
let ui, audio;
try {
  if (params.has('sinui')) throw new Error('pedido por ?sinui');
  const { UI } = await import('./ui/ui.js');
  ui = new UI(document.getElementById('ui'), { settings, records, cars: CARS, circuitos, pista, api, input, version: VERSION, pwa, cuenta });
  ui.envios = envios;
} catch (e) {
  console.warn('sin interfaz:', e);
  ui = { on: nada, show: nada, loading: (p, m) => { dbg.style.display = ''; dbg.textContent = `${(p * 100) | 0}% ${m || ''}`; }, navegar: nada, resultadoOnline: nada, hud: { frame: nada, cuenta: nada, parcial: nada, aviso: (t) => console.log('[aviso]', t) }, pantalla: '' };
}
try {
  const { Audio } = await import('./game/audio.js');
  audio = new Audio(settings);
} catch (e) {
  console.warn('sin sonido:', e);
  audio = { unlock: nada, frame: nada, golpe: nada, roce: nada, cuenta: nada, aviso: nada, ui: nada, musica: nada, pausa: nada, silencio: nada };
}
ui.sonido = (n) => audio.ui(n);
ui.show('carga');
ui.loading(0.01, 'Circuitos', 'Arranque');

// ---- datos de las pistas y el mapa, con sus calles ya cerradas al tráfico
await Promise.all(circuitos.map(async (c) => pistas.set(c.id, await (await fetch(`src/game/data/pistas/${c.id}.json`)).json())));
const despeje = [];
for (const d of pistas.values()) for (const p of d.despeje || []) despeje.push(p);
const HORAS = HORAS_SOL;             // (game/clima.js: también de noche)
const sun = HORAS[settings.get('hora')] || HORAS.tarde;
const world = await createWorld({ renderer, scene, camera, params, sun, despeje, onProgress: (p, msg, fase) => ui.loading(0.02 + p * 0.86, msg, fase) });
// reflejos de la calle en los coches: en calidad alta, una cara del cubo por fotograma; en media y baja, solo el cielo
const carEnv = new CarEnv(renderer, scene, world, { size: Q.tier === 'ultra' ? 256 : 128, perFrame: Q.tier === 'ultra' ? 1 : 0.5 });
carEnv.enabled = (Q.tier === 'high' || Q.tier === 'ultra') && !params.has('sinreflejos');
world.carEnv = carEnv;
ui.loading(0.9, 'Coches', 'Garaje');
const modelos = await loadCarLibrary();
for (const c of CARS) { const ex = modelos.cars[c.id] && modelos.cars[c.id].extras; if (ex && ex.hood_cam) c.hoodCam = [ex.hood_cam[0], ex.hood_cam[2]]; }
const ground = new Ground(world.terrain, world.statics, world.decks);
const rig = new CameraRig(camera, world, settings);
rig.setMode(settings.get('camara') || 0);
// en un móvil la imagen ya se dibuja con más píxeles de los que caben en un punto de su pantalla: con dos muestras de
// suavizado en vez de cuatro se ve igual y el búfer de la escena ocupa la mitad de memoria gráfica
const MUESTRAS = matchMedia('(pointer: coarse)').matches && devicePixelRatio >= 2 ? 2 : 4;
const fx = new FX(scene, world, ground, { particles: Q.tier === 'low' ? 220 : 520 });
const post = POST && Post.supported(renderer) ? new Post(renderer, { samples: Q.msaa ? MUESTRAS : 0, levels: Q.tier === 'medium' ? 5 : 6, taps: Q.tier === 'medium' ? 6 : 10 }) : null;
world.post = post;
// resolución dinámica: se decide entre carrera y carrera, tras la pantalla de carga, con lo que haya tardado la anterior,
// y se recuerda de un día para otro (core/sceneGovernor.js; tools/test/resolucion_logica.mjs)
const governor = params.has('pr') ? null : new SceneGovernor(renderer, { cap: pixelRatioCap(), min: Q.prMin, memoria: 'gavacircuit.resolucion' });
const tracks = new Map();
const trackOf = (id) => { if (!pistas.has(id)) return null; if (!tracks.has(id)) tracks.set(id, new Track(pistas.get(id))); return tracks.get(id); };
const g = { scene, camera, renderer, world, ground, rig, fx, post, carEnv, audio, ui, input, settings, records, api, envios, cuenta, circuitos, pistas, piloto: params.has('auto') };
// el tiempo (game/clima.js): la hora y el clima de los ajustes en los menús, los de cada prueba en carrera
const clima = g.clima = new Clima(g);
const climaMenu = (instantaneo) => { const c = settings.get('clima') || 'despejado'; clima.pon({ hora: settings.get('hora'), clima: c === 'azar' ? clima.clima : c }, instantaneo); };
if ((settings.get('clima') || 'despejado') === 'azar') clima.pon({ clima: 'azar' });
climaMenu(true);
const backdrop = new Backdrop(g, trackOf);
backdrop.def = 'centre';

let state = 'carga';              // carga → portada → menu → cargando → juego → resultado (→ repeticion → resultado)
let session = null, lastPlay = null, wait = null, sala = null, estadoVisto = '', replay = null;
arrancarPwa();          // instalable y con copia para abrir sin conexión (sw.js); en local solo con ?sw=1

// ---- lo que pide la interfaz
ui.on('empezar', () => { audio.unlock(); audio.musica('menu'); state = 'menu'; ui.show('menu', trasRecarga()); miraCuenta(); });
ui.on('vista', (v) => { if (state !== 'juego' && state !== 'cargando' && state !== 'resultado' && state !== 'repeticion') backdrop.set(v); });
ui.on('jugar', (o) => play(o));
ui.on('pausa', () => pause(true));
ui.on('continuar', () => pause(false));
ui.on('reiniciar', () => { if (lastPlay && lastPlay.modo !== 'online') play(lastPlay); else pause(false); });
ui.on('salir', () => leave());
// Gavà abierta (ui/libre.js): lo que se pide desde la pausa (volver a la calle, abandonar la prueba, llévame a…)
ui.on('libre', (a) => { if (session && session.accion) { pause(false); session.accion(a); } });
ui.on('siguiente', ({ accion, ir, copa }) => {
  if (sala && lastPlay && lastPlay.modo === 'online') toSala();
  else if (accion === 'repetir' && lastPlay) play(lastPlay);
  // campeonato (ui/campeonato.js): de los resultados de una prueba a la clasificación de la copa o al podio
  else if (accion === 'copa') toMenu({ ir: ir || 'copa', copa });
  // (si hay que recargar por la calidad, la pantalla que tocaba se apunta: la interfaz no sobrevive)
  else toMenu(accion === 'otro' && calidadPendiente() ? { ir: 'circuito', modo: ui.modo } : undefined);
});
// ---- en línea: la sala
ui.on('sala', (o) => salaAccion(o));
// ---- la repetición, desde la pantalla de resultados (game/repeticion.js)
ui.on('repeticion', ({ accion, valor }) => {
  if (accion === 'ver') verRepeticion();
  else if (accion === 'salir') salirRepeticion();
  else if (replay) replay.accion(accion, valor);
});
function verRepeticion() {
  if (!session || state !== 'resultado' || replay) return;
  const r = new Repeticion(session, g);
  if (!r.ok) return;
  replay = r; state = 'repeticion';
  audio.musica('carrera');             // la de carrera, con su volumen (Ajustes › Sonido): que se oigan los motores
  ui.show('repeticion', { circuito: session.o.circuitoInfo, dur: r.info.dur, marcas: r.info.marcas, varios: r.info.varios });
}
function paraRepeticion() { if (replay) { replay.dispose(); replay = null; } }
function salirRepeticion() {
  if (!replay) return;
  paraRepeticion();
  if (!session) return;
  state = 'resultado'; rig.snap = true;
  const r = session.results(); r.circuito = session.o.circuitoInfo; r.foco = 'repeticion';
  ui.show('resultado', r);
  audio.musica('resultado');
}
async function salaAccion(o) {
  const a = o.accion;
  if (a === 'crear' || a === 'unirse' || a === 'rapida') {
    if (sala) sala.cerrar();
    const sp = carById(settings.get('coche')) || CARS[0], cols = settings.get('color') || {};
    const s = sala = new Sala({ base: SALAS_BASE, nombre: cuenta.visible(envios.nombreDeSerie()), coche: sp.id, color: cols[sp.id] ?? sp.colores[0], circuito: settings.get('circuito') || circuitos[0].id, vueltas: settings.get('vueltas') || 3 });
    s.on('cambio', () => { if (sala === s && ui.pantalla === 'sala') ui.show('sala', s.vista()); });
    s.on('salida', (d) => { if (sala === s) playOnline(d); });
    s.on('ya', () => { if (session && session.online) session.go = true; });
    ui.show('sala', s.vista());
    await s.entrar(a === 'crear' ? null : a === 'rapida' ? SALA_PUBLICA : o.codigo);
  } else if (!sala) return;
  else if (a === 'listo') sala.listo(o.listo ?? !sala.perfil.listo);
  else if (a === 'config') sala.setConfig({ circuito: o.circuito ?? sala.config.circuito, vueltas: o.vueltas ?? sala.config.vueltas });
  else if (a === 'empezar') sala.empezar();
  else if (a === 'salir') { sala.cerrar(); sala = null; if (calidadPendiente()) setTimeout(() => { if (state === 'menu' && !sala) recarga(); }, 0); }   // (cuando la interfaz ya ha vuelto atrás)
}
function playOnline(d) {
  const remotos = [];
  d.orden.forEach((id, slot) => { const j = sala.jugadores.get(id); if (id !== sala.yo && j) remotos.push({ id, slot, nombre: j.nombre, coche: j.coche, color: j.color }); });
  play({ modo: 'online', circuito: d.circuito, coche: sala.perfil.coche, color: sala.perfil.color, vueltas: d.vueltas, slot: Math.max(0, d.orden.indexOf(sala.yo)), remotos, sala });
}
function toSala() {
  paraRepeticion();
  if (session) { session.dispose(); session = null; }
  fx.clear(); audio.pausa(false); audio.musica('menu');
  state = 'menu';
  backdrop.set({ tipo: 'menu' });
  climaMenu();
  sala.volver();
  ui.show('sala', sala.vista());
}
ui.on('ajuste', ({ clave, valor }) => {
  if (clave === 'camara') rig.setMode(valor | 0);
  else if (clave === 'hora') clima.pon({ hora: valor });
  else if (clave === 'clima') { if (state !== 'juego' && state !== 'resultado' && state !== 'repeticion') clima.pon({ clima: valor }); }   // (en carrera, para la siguiente)
  else if (clave === 'ayudaTrazada' && session && session.view) session.view.setLine(valor ? session.auto : null);
  else if (clave === 'flechasCurva' && session && session.flechas) session.flechas.visible = !!valor;
  else if (clave === 'inclinar') input.enableTilt(!!valor);
  else if (clave === 'conduccion') { if (session) session.veh.assist = { ...(session.veh.assist || {}), brake: valor !== 'agarre' }; }
  else if (clave === 'giro') { if (session && session.veh && session.veh.assist) session.veh.assist.giro = +valor || 1; }
  // solo desde el menú: en la pausa, al volver a él (toMenu); con una sala abierta, al salir de ella (recargar echa de la sala)
  else if (clave === 'calidad') setTimeout(() => { if (state === 'menu' && !sala && calidadPendiente()) location.reload(); }, 250);
});
// la calidad se elige al arrancar (el lienzo, el mapa y los coches se montan con ella): cambiada desde la pausa, el juego
// se recarga al volver al menú, ya con los resultados vistos, o al salir de la sala si se corría en línea. Lo que se iba
// a enseñar (la clasificación o el podio de una copa, los circuitos, los carteles de logro que no han llegado a salir)
// espera al otro lado, tras el toque de la portada
const calidadPendiente = () => (settings.get('calidad') || 'auto') !== (calidad || 'auto');
const VUELTA = 'gavacircuit.vuelta';
function recarga(datos) {
  state = 'cargando';
  ui.show('carga'); ui.loading(0, 'Con la calidad gráfica que has elegido', 'Recargando el juego');
  audio.musica(null); audio.pausa(false);
  setTimeout(() => {                                // (lo justo para que se vea por qué y acabe de guardarse lo de la sesión)
    try { sessionStorage.setItem(VUELTA, JSON.stringify({ modo: ui.modo, ...datos, carteles: ui.carteles.quedan() })); } catch (_) { /* sin almacén: al menú */ }
    location.reload();
  }, 400);
}
function trasRecarga() {
  try {
    const { carteles, ...d } = JSON.parse(sessionStorage.getItem(VUELTA) || '{}'); sessionStorage.removeItem(VUELTA);
    if (carteles) ui.carteles.repon(carteles);
    if (d.modo) ui.modo = d.modo;
    return d.ir ? d : undefined;
  } catch (_) { return undefined; }
}
// sin imagen: el sistema puede quitarle el contexto gráfico al navegador (un móvil justo de memoria, un controlador que
// se reinicia) y devolvérselo al cabo de un momento. Mientras tanto la carrera no sigue a ciegas: queda en pausa
const sinImagen = document.createElement('div');
sinImagen.className = 'sin-imagen'; sinImagen.textContent = 'Recuperando la imagen…'; sinImagen.hidden = true;
document.body.appendChild(sinImagen);
// (si en unos segundos no la devuelve, es que no va a volver sola: se dice, con un botón. Solo cuentan con el juego a la
// vista, y no se recarga sin permiso: se perdería la carrera)
let sinTic = 0;
const sinContexto = () => {
  sinImagen.textContent = 'Recuperando la imagen…'; sinImagen.hidden = false; pause(true);
  clearInterval(sinTic);
  let s = 0;
  sinTic = setInterval(() => {
    if (document.hidden || ++s < 12) return;
    clearInterval(sinTic);
    sinImagen.textContent = 'La tarjeta gráfica ha dejado de responder. Si al reintentar no vuelve, cierra el navegador del todo y ábrelo otra vez.';
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Reintentar'; b.onclick = () => location.reload();
    sinImagen.append(b);
  }, 1000);
};
canvas.addEventListener('webglcontextlost', sinContexto);
canvas.addEventListener('webglcontextrestored', () => { clearInterval(sinTic); sinImagen.hidden = true; });
if (renderer.getContext().isContextLost()) sinContexto();   // (se perdió durante la carga, antes de llegar aquí)
// lo mismo si el teléfono se pone en vertical a media carrera (sale el aviso de girarlo, que tapa la pista)
const enVertical = matchMedia('(orientation: portrait) and (pointer: coarse)');
enVertical.addEventListener('change', (e) => { if (e.matches) pause(true); });
addEventListener('pointerdown', () => audio.unlock(), { once: true });
addEventListener('keydown', () => audio.unlock(), { once: true });
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'juego' && session && session.state === 'carrera') pause(true);
  if (document.hidden && state === 'repeticion' && replay && !replay.pausa) replay.accion('pausa');
});

// lo que quedó sin enviar a la clasificación (sin conexión, o el juego cerrado a medias): sale en los menús
const mandaPendientes = () => envios.repasa(circuitos).then(() => { if (envios.pendientes) return envios.vacia().then((n) => { if (n) ui.resumen?.(true); }); }).catch((e) => console.warn('[clasificación]', e));
// la cuenta, al llegar al menú y luego cada diez minutos como mucho: si el nombre sigue siendo suyo y si hay mejores
// tiempos hechos en otro aparato. Si el nombre ha resultado ser de otra cuenta, se dice una vez (y queda en rojo en el menú)
let cuentaMirada = -Infinity;
async function miraCuenta() {
  if (performance.now() - cuentaMirada < 600000) return;
  cuentaMirada = performance.now();
  try {
    await envios.turno;                                              // (primero, lo que estuviera saliendo)
    if (!await cuenta.repasa()) return;
    if (cuenta.ocupado && cuenta.d.avisado !== cuenta.pedido && state === 'menu' && ui.subpantalla === 'principal') {
      cuenta.avisado();
      ui.confirmar({ titulo: 'Ese nombre ya tiene dueño', si: 'Arreglarlo', no: 'Ahora no',
        texto: `«${cuenta.pedido}» es de otra cuenta. Si es la tuya, de otro aparato, puedes unir los dos con un código; si no, elige otro nombre.`, alSi: () => ui.ir('cuenta') });
    }
    if (cuenta.d.aparatos > 1 && await cuenta.trae(await ui.resumen())) ui.resumen(true);
  } catch (e) { console.warn('[cuenta]', e); }
}
function toMenu(datos) {
  if (envios.pendientes && !calidadPendiente()) mandaPendientes();     // (si se va a recargar, al volver)
  paraRepeticion();
  if (session) { session.dispose(); session = null; }
  fx.clear();
  if (calidadPendiente()) { recarga(datos); return; }
  state = 'menu'; ui.show('menu', datos); audio.musica('menu'); audio.pausa(false);
  backdrop.set({ tipo: 'menu' });
  climaMenu();
  miraCuenta();
}
function pause(on) {
  if (state !== 'juego' || !session || session.state === 'fin') return;
  if (on === session.paused) return;
  session.paused = on; audio.pausa(on);
  if (on) ui.show('pausa'); else ui.show('hud', hudData());
}
// salir de la sesión: en contrarreloj, con alguna vuelta hecha, se enseñan los resultados
function leave() {
  if (!session) { toMenu(); return; }
  audio.pausa(false);
  if (session.mode === 'contrarreloj' && session.me.laps.length && state === 'juego') { session.paused = false; session.state = 'fin'; session.finT = 99; showResults(); }
  else if (sala && session.online) toSala();
  else toMenu();
}
function hudData() {
  const s = session;
  if (s.hudData) return s.hudData();
  return { modo: s.o.modo, campeonato: s.o.campeonato || null, circuito: s.o.circuitoInfo, pista: s.o.pista, coche: s.o.coche, vueltas: s.race.laps, jugadores: s.entries.map((e) => ({ id: e.id, nombre: e.name, color: e.color })), plano: world.plan };
}
function showResults() {
  state = 'resultado';
  const r = session.results();
  r.circuito = session.o.circuitoInfo;
  ui.show('resultado', r);
  audio.musica('resultado');
}

async function play(o) {
  const libre = o.modo === 'libre';
  const info = libre ? LIBRE_INFO : circuitos.find((c) => c.id === o.circuito) || circuitos[0];
  const spec = carById(o.coche) || CARS[0];
  lastPlay = { ...o, circuito: info.id, coche: spec.id, color: o.color ?? spec.colores[0] };
  if (!libre) settings.set('circuito', info.id);
  settings.set('coche', spec.id);
  const fase = libre ? 'Preparando la ciudad' : 'Preparando el circuito';
  state = 'cargando';
  ui.show('carga'); ui.loading(0.35, info.nombre, fase);
  audio.musica(null); audio.pausa(false);
  backdrop.hide();
  paraRepeticion();
  if (session) { session.dispose(); session = null; }
  fx.clear();
  // el tiempo de la carrera: el de la prueba o el de los ajustes («al azar» se decide aquí y se repite al reiniciar; en
  // línea, seco para todos: cada uno lo vería distinto y no agarrarían igual)
  if (!lastPlay.climaSale) lastPlay.climaSale = o.modo === 'online' ? 'despejado' : resuelveClima(o.clima ?? settings.get('clima'));
  clima.pon({ hora: o.hora ?? settings.get('hora'), clima: lastPlay.climaSale }, true);
  const s = libre ? new Libre(g, { ...lastPlay, circuitoInfo: info }) : new Session(g, { ...lastPlay, pista: pistas.get(info.id), circuitoInfo: info });
  await s.build();
  session = s;
  // la cámara, a la parrilla, y a esperar a que el mapa de alrededor esté construido
  const p = s.startPos;
  camera.position.set(p.x - Math.cos(p.h) * 7, world.heightAt(p.x, p.z) + 2.5, p.z - Math.sin(p.h) * 7);
  camera.lookAt(p.x, world.heightAt(p.x, p.z) + 0.8, p.z);
  world.request(p.x, p.z);
  ui.loading(0.7, info.nombre, fase);
  const t0 = performance.now();
  await new Promise((res) => { wait = () => { if (world.readyAround(p.x, p.z, 240) || performance.now() - t0 > 20000) { wait = null; res(); } }; });
  if (session !== s) return;
  // lo que pedirían los primeros fotogramas de la previa, aún con la pantalla de carga delante (tools/test/arranque.mjs):
  // los sombreadores de los coches y de su interior (cada modelo trae los suyos, unos 50 programas que, compilados de
  // golpe al verse por primera vez, paraban la imagen 0,3–0,5 s al empezar) y el plano del minimapa con el HUD montado
  // (0,2 s con el procesador de un móvil)
  ui.loading(0.85, info.nombre, fase);
  const datosHud = hudData();
  if (s.danos && s.danos.listo) await Promise.race([s.danos.listo, new Promise((r) => setTimeout(r, 5000))]);   // (las piezas que se sueltan en los golpes)
  if (session !== s) return;
  try { if (audio && audio.prepara) audio.prepara(s.entries.map((e) => ({ yo: e === s.me, coche: e.coche }))); } catch (e) { console.warn('sonido', e); }   // (los motores)
  if (session !== s) return;
  if (governor) governor.restart();            // (la resolución recordada, aún con la pantalla de carga delante)
  await world.compila(5000, { partes: false });
  if (session !== s) return;
  if (ui.hud.prepara) await ui.hud.prepara(datosHud, p);
  if (session !== s) return;
  ui.loading(1, info.nombre, fase);
  rig.snap = true;
  state = 'juego';
  if (governor) governor.restart();            // otra carrera: la resolución que toca según fue la anterior (core/sceneGovernor.js)
  audio.musica('carrera');
  ui.show('hud', datosHud);
  if (world.ctxLost) pause(true);              // (la gráfica se perdió durante la carga: la salida espera a que haya imagen)
  if (params.has('directo')) s.introT = 2;
  if (s.online) o.sala.cargadoYa();
}

// ---- pruebas y demos
window.__g = { ...g, backdrop, governor, get session() { return session; }, get replay() { return replay; }, get sala() { return sala; }, salaAccion, get state() { return state; }, play, toMenu, pause, tracks, trackOf };
if (params.has('directo')) {
  const dflt = { modo: params.get('directo') || 'contrarreloj', circuito: params.get('circuito') || 'cantintorer', coche: params.get('coche') || settings.get('coche'), vueltas: +(params.get('vueltas') || 2), rivales: +(params.get('rivales') || 5), dificultad: +(params.get('dificultad') || 1) };
  if (params.has('hora')) dflt.hora = params.get('hora');
  if (params.has('clima')) dflt.clima = params.get('clima');
  // los modos solos corren sin rivales; con &vueltas= se fijan las vueltas de la prueba (si no, las del modo)
  if (SOLOS.has(dflt.modo)) dflt.rivales = 0;
  if (dflt.modo === 'punta' && !params.has('circuito')) dflt.circuito = 'cantries-barceloneta';
  if (params.has('vueltas')) dflt.vueltasFijas = true;
  const sp = carById(dflt.coche) || CARS[0];
  play({ ...dflt, coche: sp.id, color: sp.colores[0] });
} else {
  const tr = trackOf(backdrop.def);
  world.request(tr.x[0], tr.z[0]);
  backdrop.set({ tipo: 'portada', circuito: backdrop.def });
  // la portada sale con la ciudad ya hecha alrededor del dron: mientras tanto (aún tras la pantalla de carga) se
  // construyen y se suben a la gráfica las manzanas y calles cercanas, que si no llegarían a cientos con la portada
  // ya a la vista (tirones de los primeros segundos: tools/test/fluidez.mjs)
  ui.loading(0.93, 'Calles y edificios alrededor del circuito', 'Ciudad');
  // y lo que pedirá el primer toque, ahora que no se ve: el sonido montado (en pausa hasta ese toque) y el coche del
  // menú con sus materiales ya en la gráfica
  audio.adelanta?.();
  backdrop.prepara();
  ui.prepara?.();
  // y con los fotogramas ya regulares (los ocho últimos sin pasar de 1,6 veces la mediana): lo que aún se esté subiendo
  // a la gráfica también se nota en el ritmo, aunque no en el reloj de JavaScript. Como mucho 2 s más
  const t0 = performance.now(), marcas = [];
  let tListo = 0;
  const regular = () => {
    if (marcas.length < 16) return false;
    const d = []; for (let i = 1; i < marcas.length; i++) d.push(marcas[i] - marcas[i - 1]);
    const med = [...d].sort((a, b) => a - b)[d.length >> 1];
    return d.slice(-8).every((x) => x < Math.max(med * 1.6, 25));
  };
  wait = () => {
    const ahora = performance.now();
    marcas.push(ahora); if (marcas.length > 40) marcas.shift();
    if (ahora - t0 < 15000) {
      const c = camera.position;
      if (!world.readyAround(c.x, c.z, 320)) return;
      if (!tListo) tListo = ahora;
      if (ahora - tListo < 2000 && !regular()) return;
    }
    wait = null;
    state = 'portada';
    ui.loading(1, '', '');
    ui.show('portada');
  };
}

// ---- el bucle
let last = performance.now(), t = 0, fps = 60;
const IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false };
const envAt = new THREE.Vector3(), envList = [];
// lo que no debe verse en su propio reflejo: el coche del jugador (o el del escaparate)
// efectos de velocidad del posproceso: desenfoque radial desde el punto al que va el coche, y el fogonazo del nitro
const fxAt = new THREE.Vector3(), fxC = new THREE.Vector2(0.5, 0.45), clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
let fxBlur = 0, fxFlash = 0, fxCA = 0;
function speedFx(dt, veh) {
  if (!post) return;
  let blur = 0, flash = 0, ca = 0;
  fxC.set(0.5, 0.45);
  if (veh) {
    const v = Math.abs(veh.speed), nk = veh.nitroK || 0, sp = Math.hypot(veh.vel.x, veh.vel.z);
    blur = clamp01((v - 26) / 64) * 0.07 + nk * 0.05;
    flash = nk * 0.45; ca = nk * 0.0035 + rig.shake * 0.005;
    if (sp > 6) {
      fxAt.set(veh.pos.x + veh.vel.x / sp * 60, veh.pos.y + 0.4, veh.pos.z + veh.vel.z / sp * 60).project(camera);
      if (fxAt.z < 1) fxC.set(clamp01(fxAt.x * 0.5 + 0.5), clamp01(fxAt.y * 0.5 + 0.5));
    }
  }
  const k = Math.min(1, dt * 7);
  fxBlur += (blur - fxBlur) * k; fxFlash += (flash - fxFlash) * k; fxCA += (ca - fxCA) * k;
  post.blur = settings.get('desenfoque') === false ? 0 : fxBlur; post.flash = fxFlash; post.ca = fxCA;
  post.bloom = settings.get('resplandor') === false ? 0 : 0.9;
  post.center.lerp(fxC, Math.min(1, dt * 5));
  // el sol: dónde cae en pantalla (si está delante), para su destello
  fxAt.copy(camera.position).addScaledVector(world.atmo.sunDir, 5000).project(camera);
  const inView = fxAt.z < 1 && Math.abs(fxAt.x) < 1.15 && Math.abs(fxAt.y) < 1.15;
  post.sun.set(fxAt.x * 0.5 + 0.5, fxAt.y * 0.5 + 0.5);
  post.flare = inView ? 1 : 0;
}
function envHide() {
  envList.length = 0;
  const m = (state === 'juego' || state === 'resultado') && session ? session.me.model : backdrop.model;
  if (m && m.group.visible) envList.push(m.group, fx.group);
  return envList;
}
// lo que el tiempo necesita de este fotograma: los coches, el que lleva la cámara y si se mira desde dentro
const climaO = { coches: [], jugador: null, dentro: false, carrera: false }, unCoche = [{ model: null }];
function climaDe() {
  const o = climaO, s = session;
  if (s && (state === 'juego' || state === 'resultado' || state === 'repeticion' || state === 'cargando')) {
    o.coches = s.entries;
    o.jugador = state === 'repeticion' && replay && replay.E ? (replay.E[replay.foco] || s.me).model : s.me.model;
    o.dentro = !!(s.cabina && s.cabina.dentro && !s.cabina.atras);
    o.carrera = state !== 'cargando';
  } else {
    const m = backdrop.model && backdrop.model.group.visible ? backdrop.model : null;
    unCoche[0].model = m; o.coches = m ? unCoche : []; o.jugador = m; o.dentro = false; o.carrera = false;
  }
  return o;
}
// en móviles y tabletas, como mucho 60 fotogramas por segundo en pantallas de 90, 120 o 144 Hz: no se nota más
// suavidad y se calientan y gastan batería; el ordenador va a lo que pida su pantalla (core/frameCap.js; ?fps=N
// lo pone en cualquier aparato, ?fps=0 lo quita)
const topeFps = frameCap();
function frame(now) {
  requestAnimationFrame(frame);
  if (!topeFps(now)) return;
  const raw = Math.min(0.25, (now - last) / 1000), dt = Math.min(0.05, raw); last = now; t += dt;
  fps += (1 / Math.max(raw, 1e-3) - fps) * 0.05;
  // el tamaño del lienzo solo cambia aquí, antes de dibujar: ventana o giro del móvil, y resolución dinámica
  if (cambiaTamano && innerWidth >= 16 && innerHeight >= 16) {       // (una ventana sin tamaño, al minimizar: cuando lo tenga)
    cambiaTamano = false;
    renderer.setSize(innerWidth, innerHeight); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    if (governor) governor.setCap(pixelRatioCap());
  }
  // (fuera de la carrera la imagen quieta importa más que la nitidez: sin subir de resolución, y bajando solo por
  // debajo de unos 25 fps; cada cambio es un tirón. Con la pantalla de carga, nada: lo que tarda un fotograma ahí
  // es la carga, no el dibujo, y una prueba empezada ahí se juzgaba ya en la carrera, con otro cambio a la vista)
  if (governor) governor.relaxed = state !== 'juego';
  if (governor && !document.hidden && !world.ctxLost && state !== 'cargando') governor.update(raw * 1000, now);
  const pad = input.pollPad();
  ui.navegar(pad.pressed);
  if (wait) wait();
  let focus = null;
  if (state === 'repeticion' && session && replay) {
    // la repetición: la carrera, quieta; los coches y la cámara los lleva la repetición
    input.enabled = false; input.read(dt, 0);
    if (pad.pressed.includes(9)) replay.accion('pausa');
    replay.frame(dt);
    ui.repeticion(replay.info);
    focus = replay.focusPos;
    speedFx(dt, null);
    fx.update(replay.dtr, camera, renderer);
  } else if ((state === 'juego' || state === 'resultado') && session) {
    const s = session, veh = s.veh;
    input.enabled = state === 'juego' && !s.paused && (s.state === 'carrera' || s.state === 'cuenta');
    let ctl = input.read(dt, veh.speed);
    if (state === 'juego') {
      if (ctl.pause || pad.pressed.includes(9)) pause(!s.paused);
      if (!s.paused) {
        if (ctl.reset || pad.pressed.includes(3)) s.resetPlayer();
        if (ctl.camera || pad.pressed.includes(2)) { const m = rig.next(); settings.set('camara', rig.mode); ui.hud.aviso('Cámara: ' + m.nombre, 'info'); }
      }
    }
    if (params.has('auto') && s.state === 'carrera') ctl = s.auto.control(veh, dt, s.entries);
    else if (!input.enabled) ctl = IDLE;
    if (s.state === 'previa' && s.introT > 2.6 && (!s.online || s.go)) s.begin();
    s.frame(dt, ctl);
    focus = s.me.model.group.position;
    // la presentación da vuelta y media alrededor del coche desde el lado de la calle que esté despejado
    if (s.state === 'previa') {
      if (s.faseIntro === undefined) s.faseIntro = rig.faseLibre(focus, s.startPos.h + 2.4, 0.55 * 2.8, 7.2);
      rig.orbit(focus, s.introT, { dist: 7.2, h: 1.7, speed: 0.55, phase: s.faseIntro, fov: 42, choca: true }, dt);
    } else if (s.state === 'fin') rig.orbit(focus, s.finT, { dist: 6.8, h: 1.5, speed: 0.35, phase: veh.heading + 0.6, fov: 44, choca: true }, dt);
    else if (!s.paused) {
      // la cabeza del piloto (vista interior): se gira con Q/E o la palanca derecha y vuelve sola
      const k = Math.min(1, dt * 7);
      rig.mira.yaw += ((ctl.look || 0) * 1.25 - rig.mira.yaw) * k; rig.mira.pitch += ((ctl.lookUp || 0) * 0.32 - rig.mira.pitch) * k;
      rig.follow(veh, dt, ctl.back);
    }
    if (state === 'juego' && s.state === 'fin' && s.finT > 3.2) showResults();
    speedFx(dt, s.state === 'carrera' && !s.paused ? veh : null);
    fx.update(s.paused ? 0 : dt, camera, renderer);
  } else {
    input.enabled = false;
    backdrop.update(dt, camera);
    focus = backdrop.active ? backdrop.focus : null;
    speedFx(dt, null);
    fx.update(dt, camera, renderer);
  }
  clima.frame(dt, climaDe());
  world.update(camera, dt, t, focus);
  topeSol.value = 1 / Math.max(0.05, renderer.toneMappingExposure);      // (también en la repetición, que no pasa por carEnv.update)
  if (focus && envHide().length) { envAt.copy(focus); envAt.y += 0.85; carEnv.update(envAt, envList); }
  world.render(dt);
  // jugando, la pantalla del móvil no se apaga aunque no se toque (acelerador automático, girar inclinando)
  if (state !== estadoVisto) { estadoVisto = state; pwa.despierta(state === 'juego' || state === 'cargando' || state === 'repeticion'); }
  if (dbg.style.display !== 'none' && state !== 'carga') {
    const s = session;
    dbg.textContent = `${fps.toFixed(0)} fps · ${world.stats.calls} llamadas · ${(world.stats.triangles / 1e6).toFixed(2)} M tri · pr ${renderer.getPixelRatio().toFixed(2)} · ${Q.tier}` +
      (s ? ` · ${s.state} · ${s.veh.kmh.toFixed(0)} km/h · x ${s.veh.pos.x.toFixed(0)} z ${s.veh.pos.z.toFixed(0)}` : '');
  }
}
// antes del primer fotograma, con la pantalla de carga delante: los sombreadores de la escena (world.compila)
await world.compila();
requestAnimationFrame(frame);
setTimeout(mandaPendientes, 4000);
