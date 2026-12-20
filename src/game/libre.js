// Gavà abierta: conducción libre por toda la ciudad, sin vallas ni circuito, con el tráfico de las calles, pruebas
// repartidas por Gavà (punta a punta con guía, zonas de derrape y radares fijos) y un contador de infracciones.
// Es una sesión como game/session.js para main.js (state, veh, me, entries, frame, resetPlayer, begin, auto,
// startPos, hudData, dispose) y lleva los mismos complementos de game/extras.js (daños, clima, perfil); el coche, la
// cabina, las cámaras, los efectos, el sonido, las luces y el tiempo son los de siempre.
//   const s = new Libre(g, { coche, color, hora, clima, salida, trafico });  await s.build();
// Partes: libre/red.js (las calles y las rutas), libre/trafico.js (el tráfico y sus choques), libre/pruebas.js (las
// pruebas), libre/guia.js (la línea de la ruta y las balizas), libre/infracciones.js, libre/puentes.js,
// libre/piloto.js (el piloto automático de las pruebas de tools/test/libre.mjs).
import * as THREE from 'three';
import { Vehicle, STEP } from './vehicle.js';
import { CarModel } from './carModel.js';
import { Cabina } from './cabina.js';
import { Q } from '../core/quality.js';
import { carById, CARS } from './cars.js';
import { montarExtras, llamar } from './extras.js';
import { perfil } from './perfil.js';
import { redDe, aparcadosEnCarril } from './libre/red.js';
import { TraficoLibre } from './libre/trafico.js';
import { Puentes } from './libre/puentes.js';
import { Pruebas } from './libre/pruebas.js';
import { Infracciones } from './libre/infracciones.js';
import { PilotoLibre } from './libre/piloto.js';
import { LIBRE_INFO, SALIDAS, DENSIDADES } from './libre/catalogo.js';

export { LIBRE_INFO, SALIDAS, DENSIDADES };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const HOLD = { throttle: 0, brake: 1, steer: 0, hold: true };
const _v = new THREE.Vector3();

export class Libre {
  constructor(g, o) {
    this.g = g; this.o = o;
    this.mode = 'libre'; this.online = false;
    this.spec = carById(o.coche) || CARS[0];
    this.track = { id: 'libre', nombre: LIBRE_INFO.nombre, longitud: 0 };     // (el perfil apunta las sesiones por «circuito»)
    this.state = 'montando';       // montando → previa → carrera
    this.t = 0; this.acc = 0; this.introT = 0; this.finT = 0;
    this.paused = false;
    this.race = { t: 0, laps: 0, go: true };
    this.hud = { coches: [] };
    this.audioCars = [];
    this.extras = [];
    this.carHit = 0; this.derrapeM = 0; this.derrapeT = 0; this.msgT = 4; this.quietoT = 0;
    this.metros = 0;               // recorridos en esta sesión
    this.calle = '';
    this.params = typeof location !== 'undefined' ? new URLSearchParams(location.search) : new URLSearchParams();
  }

  async build() {
    const { g, o, spec } = this, { world, ground, scene, settings } = g, st = world.statics;
    // las calles (la primera vez se construye el grafo; luego se reutiliza) y, con tráfico, sin los coches «aparcados»
    // que el levantamiento cogió circulando en medio de un carril
    const T0 = performance.now(), C = this.costes = {};
    const red = this.red = redDe(world);
    C.calles = Math.round(performance.now() - T0);
    const dens = this.params.has('trafico') ? +this.params.get('trafico') : DENSIDADES[o.trafico] ?? (o.trafico > 0 ? +o.trafico : 1);
    this.densidad = clamp(dens || 0, 0, 2);
    this.aparcados = this.densidad > 0 ? aparcadosEnCarril(world, red, true) : 0;
    this.puentes = new Puentes(world, scene);
    st.extra = st.extra || [];
    // el coche
    const veh = this.veh = new Vehicle(spec, ground, st);
    veh.assist = { brake: settings.get('conduccion') !== 'agarre', giro: settings.get('giro') || 1 };
    veh.facil = !!settings.get('facil');          // (modo fácil: farolas y árboles no paran el coche)
    const me = this.me = { id: 0, veh, name: settings.get('nombre') || 'Piloto', player: true, color: o.color ?? spec.colores[0], coche: spec.id, slot: 0,
      finished: false, laps: [], lap: 1, place: 1, gone: false, best: null, last: null, dist: 0 };
    me.model = new CarModel(spec, me.color, { world }); scene.add(me.model.group);
    this.cabina = new Cabina(me.model, world, { renderer: g.renderer, scene, sombra: { ultra: 2048, high: 1024, medium: 512 }[Q.tier] || 0, espejo: { ultra: 768, high: 512 }[Q.tier] || 0 });
    this._cab = { vuelta: 0, mejor: 0, ultima: 0, pos: 1, de: 1, circuito: LIBRE_INFO.nombre, km: 0, nVuelta: 1, nVueltas: 0 };
    this.entries = [me];
    // la salida
    const sal = SALIDAS[this.params.get('salida') || o.salida] || SALIDAS.catalunya;
    this.salida = sal;
    this._sp = this._carril(sal.x, sal.z, 0, 0) || { x: sal.x, z: sal.z, h: 0 };
    veh.place(this._sp.x, this._sp.z, this._sp.h);
    // el tráfico, las pruebas y las infracciones
    let t = performance.now();
    this.trafico = new TraficoLibre(g, red, { densidad: this.densidad });
    await this.trafico.montar();
    C.trafico = Math.round(performance.now() - t);
    this.pruebas = new Pruebas(this);
    this.infr = new Infracciones(this);
    this.auto = new PilotoLibre(this);
    g.fx.clear();
    this.extras = montarExtras(this);
    for (const x of this.extras) if (x.montar) { try { await x.montar(); } catch (e) { console.error('complemento', e); } }
    t = performance.now();
    await this.pruebas.montar();
    C.pruebas = Math.round(performance.now() - t);
    C.total = Math.round(performance.now() - T0);
    if (g.ui.libreHud) g.ui.libreHud.montar(this);
    this.state = 'previa';
    return this;
  }

  get startPos() { return this._sp; }
  begin() { this.state = 'carrera'; this.g.rig.snap = true; this.pruebas.empieza(); }

  // el carril para coches más cercano a (x, z), en el sentido (hx, hz) si se puede: { x, z, h }
  _carril(x, z, hx, hz) {
    const R = this.red, q = this._q || (this._q = {}), p = this._p || (this._p = {});
    let c = (hx || hz) ? R.nearestLane(x, z, hx, hz, 60, q, { cars: true }) : null;
    if (!c) c = R.nearestLane(x, z, 0, 0, 120, q, { cars: true });
    if (!c) return null;
    const L = R.pieceLen(c.group), u = L > 14 ? clamp(c.u, 6, L - 6) : L / 2;
    R.lanePoint(c.group, c.lane, u, p);
    return { x: p.x, z: p.z, h: Math.atan2(p.hz, p.hx), calle: c.name };
  }

  // R: de vuelta a la calle (atascado, dado la vuelta o fuera de las calles), en el carril más cercano
  resetPlayer() {
    if (this.state !== 'carrera') return;
    const v = this.veh, h = v.heading;
    const c = this._carril(v.pos.x, v.pos.z, Math.cos(h), Math.sin(h));
    if (!c) return;
    v.place(c.x, c.z, c.h);
    this.g.rig.snap = true;
    this.quietoT = 0;
    this.pruebas.alVolver();
  }
  // lo que pide la pausa y las pantallas (ui/libre.js): { accion: 'calle' | 'abandona' | 'guia', id }
  accion(a) {
    if (!a) return;
    if (a.accion === 'calle') this.resetPlayer();
    else if (a.accion === 'abandona') this.pruebas.abandona();
    else if (a.accion === 'guia') this.pruebas.guiaA(a.id);
  }

  // ---- cada fotograma
  frame(dt, ctl) {
    const { g, me, veh } = this, { ui, audio, fx, rig, input } = g;
    this.t += dt;
    if (this.state === 'previa') this.introT += dt;
    const W = g.world.weather, luces = W ? clamp(Math.max((W.night - 0.25) / 0.4, ((W.rainK || 0) - 0.2) / 0.4), 0, 1) : 0;
    if (!this.paused) {
      this.carHit = 0;
      if (veh.drift > 0.5 && Math.abs(veh.driftAng) > 0.14 && veh.onGround >= 2) { if (this.derrapeT <= 0) this.derrapeM = 0; this.derrapeM += Math.hypot(veh.vel.x, veh.vel.z) * dt; this.derrapeT = 1.1; }
      else if (this.derrapeT > 0) this.derrapeT -= dt;
      // el tráfico se mueve hasta el final de este fotograma; la física del coche lo alcanza en sus pasos
      this.trafico.frame(dt, veh, luces);
      this.acc += dt;
      let n = Math.floor(this.acc / STEP);
      if (n > 10) { n = 10; this.acc = 0; } else this.acc -= n * STEP;
      for (let k = 0; k < n; k++) this._substep(ctl, k, n);
      this.trafico.despues();
      this.carHit = Math.max(this.carHit, this.trafico.golpe);
    }
    // golpes del jugador: chispas, ruido, cámara y vibración
    let scrape = 0;
    for (const im of veh.impacts) {
      if (im.v > 1.5) { fx.impact(im, veh.vel); audio.golpe(im.v, im.kind, im.x, im.y, im.z); rig.kick(clamp(im.v / 14, 0.05, 1)); input.rumble(clamp(im.v / 12, 0.2, 1), 0.5, 160); }
      else if (im.slide > 3) { scrape = Math.max(scrape, clamp(im.slide / 25, 0.1, 1)); fx.scrape(im.x, im.y, im.z, veh.vel.x, veh.vel.z, 0.5); }
    }
    veh.impacts.length = 0;
    const P = this.trafico.punto;
    if (P.v > 1.2) {
      fx.impact(P, veh.vel);
      audio.golpe(P.v, 20, P.x, P.y, P.z); rig.kick(clamp(P.v / 14, 0.05, 0.85)); input.rumble(clamp(P.v / 12, 0.2, 1), 0.45, 150);
    }
    audio.roce(Math.max(scrape, this.trafico.roce));
    // el coche, la cabina y sus efectos
    const cam = g.camera;
    me.model.syncVehicle(veh, cam.position, dt);
    const cb = this.cabina;
    if (cb.ready && !veh.ojo) { veh.ojo = [cb.ojo.x, cb.ojo.y, cb.ojo.z]; veh.ojoAtras = cb.ex.rear_cam || null; }
    cb.dentro = !!rig.dentro && this.state !== 'previa'; cb.atras = cb.dentro && rig.back > 0.5;
    if (audio.cabina) audio.cabina(cb.dentro);
    const cab = this._cab, pr = this.pruebas.activa;
    cab.vuelta = pr && pr.ms ? pr.ms : 0; cab.circuito = this.calle || LIBRE_INFO.nombre; cab.gas = veh.throttle; cab.freno = veh.brake;
    cb.update(veh, dt, cab);
    if (!this.paused) { fx.car(veh, dt, true); if (veh.nitroK > 0.04) fx.nitro(me.model, veh, dt, veh.nitroK, true); }
    llamar(this.extras, 'frame', this.paused ? 0 : dt);
    this.pruebas.frame(this.paused ? 0 : dt);
    if (!this.paused && this.state === 'carrera') this.infr.frame(dt);
    // avisos: dado la vuelta, o parado mucho rato contra algo
    if (this.state === 'carrera' && !this.paused) {
      if (veh.flipped > 2.2) this.resetPlayer();
      const v = Math.abs(veh.speed);
      this.quietoT = v < 0.8 && (veh.throttle > 0.3 || veh.brake > 0.3) ? this.quietoT + dt : 0;
      this.msgT -= dt;
      if (this.msgT <= 0 && this.quietoT > 5) { ui.hud.aviso(`Pulsa ${input.kind === 'gamepad' ? 'Y' : input.kind === 'touch' ? 'el botón de volver' : 'R'} para volver a la calle`, 'info'); this.msgT = 8; }
      this.metros += v * dt;
      // los logros de Gavà abierta que se consiguen conduciendo (kilómetros, racha limpia) salen en el momento
      if ((this.revT = (this.revT || 0) - dt) <= 0) { this.revT = 2; this.pruebas._logros(); }
    }
    this._hud();
    this._audio(dt);
  }

  // ---- un paso de física
  _substep(ctl, k, n) {
    const veh = this.veh;
    this.race.t += STEP;
    this.puentes.paso(veh);
    const sujeto = this.state !== 'carrera' || this.pruebas.sujeta;
    veh.step(sujeto ? HOLD : ctl, STEP);
    this.trafico.paso(veh, k, n);
    llamar(this.extras, 'paso', STEP);
    this.pruebas.paso(STEP);
  }

  // lo que monta el HUD (ui/hud.js): sin circuito; encima del plano, la guía y las pruebas (ui/libre.js)
  hudData() {
    const g = this.g, lh = () => g.ui.libreHud;
    return this._hd || (this._hd = { modo: 'libre', circuito: LIBRE_INFO, coche: this.spec.id, vueltas: 0, jugadores: [{ id: 0, nombre: this.me.name, color: this.me.color }],
      plano: g.world.plan, libre: this,
      capaMapa: (x, k, px, giro, grande) => { if (lh()) lh().capaMapa(this, x, k, px, giro, grande); },
      etiquetasMapa: (pon, P, dpr) => { if (lh()) lh().etiquetasMapa(this, pon, P, dpr); } });
  }

  _hud() {
    const { me, veh, hud, g } = this, sp = this.spec;
    hud.kmh = veh.kmh; hud.marcha = veh.reverse ? 'R' : veh.gear; hud.rpm = veh.rpm; hud.redline = sp.engine.redline;
    hud.gas = veh.throttle; hud.freno = veh.brake; hud.nitro = veh.nitro; hud.nitroOn = veh.nitroOn; hud.rebufo = 0; hud.derrape = this.derrapeT > 0 ? this.derrapeM : 0;
    hud.vuelta = 1; hud.vueltas = 0; hud.t = 0; hud.mejor = null; hud.ultima = null; hud.total = 0; hud.sector = 0; hud.delta = null;
    hud.dentro = !!g.rig.dentro; hud.puesto = 1; hud.de = 1; hud.contramano = this.infr.contramano;
    const L = hud.coches, c = L[0] || (L[0] = {});
    c.x = veh.pos.x; c.z = veh.pos.z; c.h = veh.heading; c.yo = true; c.color = me.color; c.fantasma = false;
    L.length = 1;
    this.calle = g.ui.hud.calle || '';
    llamar(this.extras, 'hud', hud);
    this.pruebas.hud(hud);
    g.ui.hud.frame(hud);
    const lh = g.ui.libreHud;
    if (lh) lh.frame(this);
  }

  _audio(dt) {
    const { g, audioCars: A, veh } = this, cam = g.camera;
    A.length = 0;
    const a = this._yo || (this._yo = { id: 'c0', yo: true });
    a.coche = this.spec.id; a.x = veh.pos.x; a.y = veh.pos.y; a.z = veh.pos.z; a.vx = veh.vel.x; a.vz = veh.vel.z;
    a.rpm = veh.rpm; a.redline = veh.spec.engine.redline; a.gas = veh.throttle; a.freno = veh.brake; a.marcha = veh.reverse ? 'R' : veh.gear; a.kmh = veh.kmh;
    let sk = 0, surf = 0; for (const w of veh.wheels) { if (w.skid > sk) sk = w.skid; if (w.surf > surf && w.surf < 3) surf = w.surf; }
    a.derrape = sk; a.suelo = surf; a.ruedas = veh.onGround; a.nitro = veh.nitroK; a.cruce = Math.abs(veh.driftAng || 0);
    A.push(a);
    const o = this._ear || (this._ear = {});
    cam.getWorldDirection(_v); const l = Math.hypot(_v.x, _v.z) || 1;
    o.vx = dt > 0 && o.x !== undefined ? (cam.position.x - o.x) / dt : 0; o.vz = dt > 0 && o.z !== undefined ? (cam.position.z - o.z) / dt : 0;
    o.x = cam.position.x; o.y = cam.position.y; o.z = cam.position.z; o.fx = _v.x / l; o.fz = _v.z / l;
    this.trafico.sonido(A, o);
    if (!this.paused) g.audio.frame(dt, o, A);
  }

  // (main.js no enseña resultados de la conducción libre: se sale al menú; esto es para quien los pida)
  results() {
    const r = { modo: 'libre', circuito: 'libre', coche: this.spec.id, total: 0, mejor: null, vueltas: [], sectores: [], record: { anterior: null, nuevo: false },
      puesto: 1, de: 1, tabla: [], repeticion: false, online: null, libre: this.resumen() };
    llamar(this.extras, 'resultados', r);
    return r;
  }
  resumen() { return { metros: Math.round(this.metros), pruebas: this.pruebas.hechas.length, infracciones: this.infr.total, tiempo: Math.round(this.race.t) }; }

  dispose() {
    this.disposed = true;
    const { g } = this;
    llamar(this.extras, 'dispose');
    this.extras = [];
    if (this.pruebas) this.pruebas.dispose();
    if (this.infr) this.infr.dispose();
    if (this.trafico) this.trafico.dispose();
    if (this.puentes) this.puentes.dispose();
    if (this.aparcados) aparcadosEnCarril(g.world, this.red, false);
    g.world.statics.extra = [];
    if (this.cabina) this.cabina.dispose();
    if (g.audio && g.audio.cabina) g.audio.cabina(false);
    for (const e of this.entries) { e.model.dispose(); g.fx.forget(e.veh); }
    if (g.ui.libreHud) g.ui.libreHud.quitar();
    g.audio.silencio();
  }
}

// lo que se apunta en el perfil al cerrar una sesión libre (game/perfil.js: las estadísticas y los logros de libre)
// (la experiencia de las pruebas ya se ha sumado al acabar cada una: libre/pruebas.js)
perfil.alCerrar((s) => {
  if (!s || s.mode !== 'libre') return;
  perfil.d.stats = perfil.suma({ libreMetros: s.metros, librePruebas: s.pruebas ? s.pruebas.hechas.length : 0,
    libreInfracciones: s.infr ? s.infr.total : 0, libreRacha: s.infr ? s.infr.rachaMax : 0 });
});
