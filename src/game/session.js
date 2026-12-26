// Una sesión de juego: una contrarreloj o una carrera en un circuito. Monta la pista, los coches (el del jugador,
// los rivales con piloto automático, los fantasmas), lleva la física a paso fijo, la carrera (game/race.js), la
// grabación de la vuelta, los efectos, el sonido y lo que enseña el HUD, y acaba en la pantalla de resultados.
import * as THREE from 'three';
import { Track } from './track.js';
import { TrackView } from './trackView.js';
import { Flechas } from './flechas.js';
import { bridgeMeshes } from '../world/bridgeMeshes.js';
import { Race } from './race.js';
import { Driver } from './driver.js';
import { nivelDe, vueltaRival, mandos, qDe, goma } from './dificultad.js';
import { Vehicle, STEP, collideVehicles } from './vehicle.js';
import { CarModel } from './carModel.js';
import { Cabina } from './cabina.js';
import { Q } from '../core/quality.js';
import { carById } from './cars.js';
import { Recorder, GhostPlay, sampleOf, ghostStore } from './ghost.js';
import { Grabadora, HZ } from './repeticion.js';
import { montarExtras, llamar } from './extras.js';
import { LOCAL } from './config.js';

const HOLD = { throttle: 0, brake: 1, steer: 0, hold: true };
const NAMES = ['Marc Vidal', 'Laia Puig', 'Pol Roca', 'Núria Soler', 'Jordi Mas', 'Aina Costa', 'Oriol Tous', 'Carla Bosch', 'Biel Font', 'Júlia Grau', 'Arnau Pons', 'Mar Ribas'];
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _v = new THREE.Vector3(), _e = new THREE.Euler();
const RAD = Math.PI / 180;
const r1 = (v) => Math.round(v * 10) / 10, r2 = (v) => Math.round(v * 100) / 100, r3 = (v) => Math.round(v * 1000) / 1000;
const crono = (ms) => { ms = Math.max(0, Math.round(ms)); return Math.floor(ms / 60000) + ':' + String(Math.floor(ms / 1000) % 60).padStart(2, '0') + '.' + String(ms % 1000).padStart(3, '0'); };
const ROJO_RIVAL = 0xff5a6e;

export class Session {
  // g: lo común del juego { scene, camera, world, ground, rig, fx, audio, ui, input, settings, records, api }
  constructor(g, o) {
    this.g = g; this.o = o;
    this.mode = o.modo === 'contrarreloj' ? 'contrarreloj' : 'carrera';
    this.online = o.modo === 'online';
    this.facil = !this.online && !!g.settings.get('facil');     // modo fácil (en línea no: todos con los mismos obstáculos)
    this.track = new Track(o.pista);
    this.spec = carById(o.coche);
    this.state = 'montando';       // montando → previa → cuenta → carrera → fin
    this.t = 0; this.acc = 0; this.draftK = 0; this.count = -2; this.introT = 0; this.finT = 0;
    this.ghosts = []; this.recs = []; this.rec = null;
    this.rival = null; this.batidos = [];            // el de delante en la clasificación, y a quién se ha superado ya
    this.prev = {}; this.st = {};
    this.paused = false;
    this.onlineState = null;       // envío del tiempo al servidor
    this.hud = { coches: [] };
    this.audioCars = [];
    this.msgT = 0;
    this.extras = [];              // complementos (game/extras.js): daños, clima, estadísticas, modos…
  }

  async build() {
    const { g, o, track, spec } = this, { world, ground, scene, settings } = g, st = world.statics;
    // puentes de la pista: su tablero pasa a ser suelo (antes de apoyar nada en él) y se dibuja; sus pretiles son vallas
    const decks = world.decks;
    if (decks && decks.along(track.d.linea, 4)) { this.puentes = bridgeMeshes(decks.list.filter((d) => d.solid)); scene.add(this.puentes); }
    // vallas y arco: también para la física
    this.view = new TrackView(track, { ground, statics: st, world });
    scene.add(this.view.group);
    st.extra = track.barriers.map((b) => {
      const y = world.heightAt((b[0] + b[2]) / 2, (b[1] + b[3]) / 2);
      return { x0: b[0], z0: b[1], x1: b[2], z1: b[3], kind: 5, y0: y - 1.5, y1: y + 0.95 };
    }).concat(this.view.segs, decks ? decks.rails().map((r) => ({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], kind: 5, y0: r[4] - 0.6, y1: r[4] + r[5] })) : []);
    const pt = { x: 0, z: 0 };
    const mkDriver = (sp, skill, seed) => {
      const free = (x, z) => { pt.x = x; pt.z = z; const h = world.heightAt(x, z); return !st.pushOut(pt, sp.hw + 0.45, h + 0.3, h + 1.3, false); };
      return new Driver(track, sp, { skill, seed, free, grip: (x, z) => (ground.surface(x, z) === 2 ? sp.tyre.offroad : 1), alto: (x, z) => ground.level(x, z) });
    };
    const race = this.race = new Race(track, { mode: this.mode, laps: o.vueltas });
    const nRiv = this.mode === 'carrera' && !this.online ? clamp(o.rivales ?? 5, 0, track.grid.length - 1) : 0;
    this.entries = [];
    // rivales: delante en la parrilla, del más rápido al más lento; el jugador sale detrás. El nivel de dificultad
    // (game/dificultad.js) dice lo que tarda la vuelta de cada uno frente a la referencia de las medallas, y de ahí
    // salen su trazada (plan), su potencia (gas), si usa el nitro y su habilidad; en carrera, la goma
    const nv = this.nivel = nivelDe(o.dificultad ?? 1), names = NAMES.slice().sort(() => Math.random() - 0.5);
    // (o.parrilla, en el campeonato: game/campeonato.js) rivales fijos { nombre, coche, color, nivel, vuelta }, por orden de salida
    const par = Array.isArray(o.parrilla) ? o.parrilla : null;
    for (let i = 0; i < nRiv; i++) {
      const pr = par && par[i], sp = (pr && carById(pr.coche)) || spec, veh = new Vehicle(sp, ground, st);
      const m = mandos(qDe(pr && pr.vuelta > 0 ? pr.vuelta : vueltaRival(nv, i, nRiv)));
      // (en una copa, cada rival tiene su carácter: nivel por encima de 0,9, más fino; por debajo, más ondulado)
      const skill = clamp(m.habilidad + (pr && pr.nivel != null ? pr.nivel - 0.9 : 0), 0.6, 1.02);
      const cols = sp.colores.filter((c) => c !== o.color), color = pr && pr.color != null ? pr.color : cols[i % cols.length];
      const e = race.add(veh, { name: pr ? pr.nombre : names[i], driver: mkDriver(sp, skill, 11 + i * 7).ajusta(m), color, coche: sp.id, slot: i });
      e.model = new CarModel(sp, color, { world }); scene.add(e.model.group);
      this.entries.push(e);
    }
    // en línea: los coches de los demás jugadores, que se mueven con lo que llega por la red
    if (this.online) {
      this.red = o.sala; this.go = false;
      for (const r of o.remotos || []) {
        const sp = carById(r.coche) || spec, rv = new Vehicle(sp, ground, st);
        const e = race.add(rv, { name: r.nombre, remote: true, color: r.color, coche: sp.id, slot: r.slot });
        e.netId = r.id; e.pose = {}; e.view = { x: rv.pos.x, y: rv.pos.y - sp.cgH, z: rv.pos.z, yaw: rv.heading, pitch: 0, roll: 0, steer: 0, speed: 0, brake: false, reverse: false };
        e.model = new CarModel(sp, r.color, { world }); scene.add(e.model.group);
        this.entries.push(e);
      }
      this._off = [
        this.red.on('meta', (id, m) => { const e = this.entries.find((x) => x.netId === id); if (e && !e.finished) { e.finished = true; e.total = m.total; e.best = m.mejor || null; g.ui.hud.aviso(`${e.name} cruza la meta`, 'info'); } }),
        this.red.on('sale', (id) => { const e = this.entries.find((x) => x.netId === id); if (e) { e.gone = true; e.model.group.visible = false; e.veh.pos.y = -2000; g.ui.hud.aviso(`${e.name} ha salido de la carrera`, 'info'); } }),
      ];
    }
    const veh = this.veh = new Vehicle(spec, ground, st);
    // el coche que se conduce lleva el derrape asistido (game/vehicle.js); con conducción «Agarre», solo con el freno de mano
    veh.assist = { brake: settings.get('conduccion') !== 'agarre', giro: settings.get('giro') || 1 };
    veh.facil = this.facil;                       // (modo fácil: farolas y árboles no paran el coche)
    this.derrapeM = 0; this.derrapeT = 0;
    const me = this.me = race.add(veh, { name: settings.get('nombre') || 'Piloto', player: true, color: o.color, coche: spec.id, slot: this.online ? (o.slot || 0) : nRiv });
    me.model = new CarModel(spec, o.color, { world }); scene.add(me.model.group);
    // la cabina (vista interior), solo en el coche que se conduce; su mapa de sombra propio, según la calidad
    this.cabina = new Cabina(me.model, world, { renderer: g.renderer, scene, sombra: { ultra: 2048, high: 1024, medium: 512 }[Q.tier] || 0, espejo: { ultra: 768, high: 512 }[Q.tier] || 0 });
    this._cab = { vuelta: 0, mejor: 0, pos: 1, de: 1, circuito: this.track.nombre || '', km: (this.track.longitud || 0) / 1000 };
    me.driver = null;
    this.auto = mkDriver(spec, 0.82, 3);          // lleva el coche después de la meta, y da la trazada ideal
    this.entries.push(me);
    this.vehs = this.entries.map((e) => e.veh);
    if (settings.get('ayudaTrazada')) this.view.setLine(this.auto);
    // ayuda de curvas (game/flechas.js): líneas de luz en el asfalto y paneles de cheurones, con la frenada de la trazada ideal
    this.flechas = new Flechas(track, { ground, statics: st, driver: this.auto, world });
    this.flechas.visible = settings.get('flechasCurva') !== false;
    this.view.group.add(this.flechas.group);
    // referencias: el récord propio guardado y sus parciales
    const rec = g.records.get(track.id, spec.id, this.facil);
    this.record = rec ? { ...rec } : null;
    this.recordAtStart = rec ? rec.ms : null;
    this.pace = new Float32Array(Math.ceil(track.length / 10) + 8); this.paceK = 0; this.lapDist0 = 0;
    this.bestPace = null; this.refSectors = rec && rec.sectores ? rec.sectores.slice() : null;
    this.worldBest = null;
    // fantasmas (contrarreloj): la mejor vuelta propia y el récord mundial
    if (this.mode === 'contrarreloj' && !this.online) await this._loadGhosts();
    sampleOf(veh, this.prev); this.prev.t = race.t;
    // la repetición (game/repeticion.js): todos los coches, veinte veces por segundo desde la cuenta atrás
    this.grab = new Grabadora(this.entries);
    g.fx.clear();
    this.extras = montarExtras(this);
    for (const x of this.extras) if (x.montar) { try { await x.montar(); } catch (e) { console.error('complemento', e); } }
    this.state = 'previa';
    return this;
  }

  // el interruptor «Modo fácil» cambiado desde la pausa. Al ponerlo, la vuelta en curso y las siguientes ya son del modo
  // fácil (van con sus récords, aparte); al quitarlo, el coche vuelve a chocar enseguida, pero los tiempos siguen aparte
  // hasta reiniciar, porque en esta salida ya se ha corrido con ventaja
  ponFacil(v) {
    if (this.online) return;
    this.veh.facil = v;
    if (v && !this.facil) {
      this.facil = true;
      const r = this.g.records.get(this.track.id, this.spec.id, true);
      this.record = r ? { ...r } : null; this.recordAtStart = r ? r.ms : null;
      this.refSectors = r && r.sectores ? r.sectores.slice() : null;
    } else if (!v && this.facil) this.g.ui.hud.aviso('Reinicia para que tus tiempos cuenten en la clasificación', 'info');
  }

  // un fantasma más en la pista: los bytes de una vuelta, de quién es y, si no es la propia, de qué color
  _ghostAdd(bytes, info, tint) {
    const p = new GhostPlay(bytes, info);
    if (!p.ok) return null;
    const sp = carById(info.coche) || this.spec;
    const model = new CarModel(sp, 0xffffff, { ghost: true });
    if (tint) for (const m of model.mats.all) if (m.name !== 'glass' && m.name !== 'tyre') m.color.setHex(tint);
    model.group.visible = false; this.g.scene.add(model.group);
    const gh = { play: p, model, info, alpha: 1 };
    this.ghosts.push(gh);
    return gh;
  }

  async _loadGhosts() {
    const { g, track, spec } = this, { settings, api } = g;
    const add = (bytes, info, tint) => this._ghostAdd(bytes, info, tint);
    const own = settings.get('fantasmaPropio') ? await ghostStore.get(track.id, spec.id + (this.facil ? '|facil' : '')) : null;
    if (own && own.bytes) {
      const gh = add(own.bytes, { coche: spec.id, nombre: 'Tu mejor vuelta', propio: true });
      if (gh) this.bestPace = { table: gh.play.pace(track), ms: gh.play.ms };
    }
    // el mejor tiempo del mundo en este circuito (con cualquier coche): llega cuando conteste el servidor
    if (settings.get('fantasmaMundial') && api) this._mundial = (async () => {
      const tabla = await api.clasificacion(track.id, { limite: 1 });
      const top = tabla && tabla.tiempos && tabla.tiempos[0];
      if (!top || this.disposed) return;
      this.worldBest = top;
      if (own && own.ms === top.ms && top.coche === spec.id) return;        // es la propia: ya está
      const bytes = await api.fantasma(top.id);
      if (bytes && !this.disposed) add(bytes, { coche: top.coche, nombre: top.nombre, mundial: true }, 0xffc24a);
    })();
    if (settings.get('fantasmaRival') && api && !this.facil) this._buscaRival();
  }

  // El rival: quien va justo delante en la clasificación mundial de este circuito (o en la del reto de hoy), o el último
  // de la tabla mientras no se tenga tiempo en ella. Su vuelta corre al lado como un fantasma rojo; al batirla y entrar
  // la vuelta en la clasificación se busca el siguiente. Cuando el de delante es el del récord mundial, que ya corre en
  // dorado, ese mismo fantasma es el rival. Solo lee la clasificación: no envía nada.
  async _buscaRival(espera = 0) {
    const { g, track } = this, { api } = g, reto = this.o.reto, destino = reto && reto.id ? reto.id : track.id;
    const turno = this._rivalTurno = (this._rivalTurno || 0) + 1, sigue = () => !this.disposed && turno === this._rivalTurno;
    try {
      await this._mundial;
      const c = await api.cerca(destino, undefined, 1);
      if (!c || !sigue()) return;
      let fila = null, mio = null;
      if (c.tiempos && c.tiempos.length) {
        const i = c.tiempos.findIndex((f) => f.id === c.tuyo);
        mio = i >= 0 ? c.tiempos[i] : null; fila = i > 0 ? c.tiempos[i - 1] : null;
      } else {
        const t = await api.clasificacion(destino, { limite: 1 });
        const u = t && t.total > 1 ? await api.clasificacion(destino, { limite: 1, desde: t.total - 1 }) : t;
        fila = (u && u.tiempos && u.tiempos[0]) || null;
        if (!sigue()) return;
      }
      this._quitaRival();
      if (!fila) return;                             // nadie delante: se es el primero, o todavía no hay tiempos
      const rival = this.rival = { id: fila.id, nombre: fila.nombre || 'Piloto', coche: fila.coche, ms: fila.ms, puesto: fila.puesto, mio: mio ? mio.ms : null, batido: false, fantasma: false, dicho: false };
      let gh = null;
      const oro = fila.puesto === 1 ? this.ghosts.find((x) => x.info.mundial) : null;
      if (oro && this.worldBest && this.worldBest.id === fila.id) { gh = oro; gh.info.rival = true; }
      else {
        const bytes = await api.fantasma(fila.id);
        if (!sigue()) return;
        if (bytes && oro) {
          // el récord mundial ha cambiado desde que se cargó el dorado: pasa a ser esa vuelta (uno solo, no dos del mismo)
          this.ghosts.splice(this.ghosts.indexOf(oro), 1); oro.model.dispose(); this.worldBest = fila;
          gh = this._ghostAdd(bytes, { coche: fila.coche, nombre: rival.nombre, mundial: true, rival: true }, 0xffc24a);
        } else if (bytes) gh = this._ghostAdd(bytes, { coche: fila.coche, nombre: rival.nombre, rival: true }, ROJO_RIVAL);
      }
      rival.fantasma = !!gh;
      if (espera) setTimeout(() => { if (sigue()) this._diRival(); }, espera * 1000); else this._diRival();
    } catch (e) { console.warn('rival', e); }
  }
  _quitaRival() {
    this.rival = null;
    const i = this.ghosts.findIndex((x) => x.info.rival);
    if (i < 0) return;
    const gh = this.ghosts[i];
    if (gh.info.mundial) gh.info.rival = false; else { this.ghosts.splice(i, 1); gh.model.dispose(); }
  }
  // el cartel del rival, una vez, con el HUD ya en pantalla (al empezar la cuenta atrás o en cuanto conteste el servidor)
  _diRival() {
    const r = this.rival;
    if (!r || r.dicho || r.batido || (this.state !== 'cuenta' && this.state !== 'carrera')) return;
    r.dicho = true;
    const dif = r.mio != null ? r.mio - r.ms : null;
    this.g.ui.hud.aviso(dif != null && dif >= 0 ? `Tu rival: ${r.nombre} (${r.puesto}.º), a ${(dif / 1000).toFixed(2)} s` : `Tu rival: ${r.nombre} (${r.puesto}.º) · ${crono(r.ms)}`, 'info');
  }

  get startPos() { const s = this.track.grid[Math.min(this.me.slot, this.track.grid.length - 1)]; return s; }

  begin() { this.race.start(3.6); this.state = 'cuenta'; this.g.rig.snap = true; this._diRival(); }

  // ---- un paso de física para todos
  _substep(ctl) {
    const race = this.race, go = race.go, E = this.entries, vehs = this.vehs;
    // la goma (game/dificultad.js): mientras el jugador corre, cada rival afloja o aprieta según lo lejos que vaya de él
    const me = this.me, nv = go && !this.online && me && !me.finished ? this.nivel : null;
    for (const e of E) {
      if (e.remote) continue;
      let c;
      if (!go) c = e.player ? Object.assign(HOLD_PLAYER, { throttle: ctl.throttle || 0 }) : HOLD;
      else if (e.player && !e.finished) c = ctl;
      else if (e.player) c = this.auto.control(e.veh, STEP, E);
      else { e.driver.goma = nv && !e.finished ? goma(nv, e.dist - me.dist) : 0; c = e.driver.control(e.veh, STEP, E); }
      e.veh.step(c, STEP);
    }
    for (let i = 0; i < E.length; i++) for (let j = i + 1; j < E.length; j++) {
      if ((E[i].remote && E[j].remote) || E[i].gone || E[j].gone) continue;
      const hit = collideVehicles(E[i].veh, E[j].veh);
      if (hit > 1.2 && (E[i].player || E[j].player)) this.carHit = Math.max(this.carHit || 0, hit);
    }
    race.step(STEP);
    llamar(this.extras, 'paso', STEP);
    // rebufo: pegado detrás de otro coche (4–26 m, en su misma línea) el aire frena menos y el nitro se recarga antes
    if (E.length > 1 && (this.draftK = (this.draftK + 1) % 6) === 0) {
      const T = this.track;
      for (const e of E) {
        if (e.remote) continue;
        let k = 0;
        if (go && e.veh.speed > 22) for (const o of E) {
          if (o === e || o.gone || o.s === undefined || e.s === undefined) continue;
          const gap = T.ahead(e.s, o.s);
          if (gap > 4 && gap < 26 && Math.abs(o.lat - e.lat) < 1.4) k = Math.max(k, 1 - (gap - 4) / 22);
        }
        e.veh.draft += (k - e.veh.draft) * 0.2;
      }
    }
    const st = this.st;
    sampleOf(this.veh, st);
    for (const ev of race.events) this._event(ev);
    race.events.length = 0;
    if (this.rec) this.rec.push(race.t, st);
    for (let i = this.recs.length - 1; i >= 0; i--) if (this.recs[i].push(race.t, st)) { const r = this.recs[i]; this.recs.splice(i, 1); this._ghostDone(r); }
    Object.assign(this.prev, st); this.prev.t = race.t;
    // ritmo de la vuelta: en qué ms se pasa por cada 10 m
    if (me.next >= 0 && !me.finished) {
      const d = me.dist - this.lapDist0, lt = (race.t - me.lapT0) * 1000;
      while (this.paceK * 10 <= d && this.paceK < this.pace.length) this.pace[this.paceK++] = lt;
    }
    if (this.grab && this.state !== 'previa') this.grab.paso(race.t);
    // rivales atascados: de vuelta a la pista
    for (const e of E) if (!e.player && !e.remote && !e.finished && (e.idle > 5 || e.off > 6 || e.veh.flipped > 2.5)) race.reset(e);
  }

  _event(ev) {
    const { g, race, me } = this, ui = g.ui, audio = g.audio;
    llamar(this.extras, 'evento', ev);
    if (ev.type === 'salida') { this.state = 'carrera'; return; }
    if (ev.e !== me) { if (ev.type === 'meta' && this.mode === 'carrera') ui.hud.aviso(`${ev.e.name} cruza la meta`, 'info'); return; }
    if (ev.type === 'linea') {
      this.lapDist0 = me.dist; this.paceK = 0;
      this.rec = new Recorder(ev.t, this.prev);          // (en todos los modos: las vueltas de carrera también cuentan)
      this.ghostT0 = ev.t;
    } else if (ev.type === 'corte') {
      ui.hud.aviso('Control saltado · vuelta anulada', 'mal'); audio.aviso('mal');
    } else if (ev.type === 'sector') {
      // contra la mejor vuelta propia (verde/amarillo) y contra el mejor parcial conocido (morado)
      const ref = this.refSectors, k = ev.sector;
      const delta = ref && ref[k] !== undefined ? ev.ms - ref[k] : null;
      this.bestSec = this.bestSec || [];
      const abs = this.bestSec[k] === undefined || ev.ms < this.bestSec[k];
      if (abs && !me.cut) this.bestSec[k] = ev.ms;
      const tipo = me.cut ? 'neutro' : delta === null ? 'neutro' : delta < 0 ? (abs ? 'record' : 'mejor') : 'peor';
      ui.hud.parcial({ sector: k, ms: ev.ms, delta, tipo });
      if (!ev.last) audio.aviso('sector');
    } else if (ev.type === 'vuelta') {
      if (this.grab) this.grab.marca({ t: ev.t, tipo: 'vuelta', ms: ev.ms, valida: !!ev.valid });
      const rec = this.rec;
      this.rec = null;
      // la vuelta como se compara con las demás: desde la línea. En una carrera de varias vueltas la primera no cuenta:
      // su tiempo lleva dentro la salida desde la parrilla
      const tt = this.mode === 'contrarreloj', L = rec ? Recorder.desdeLinea(ev, rec.t0) : { ms: ev.ms, sectors: ev.sectors };
      const cuenta = !!rec && ev.valid && L.ms > 0 && L.sectors.every((s) => s > 0) && (tt || race.laps === 1 || ev.lap > 1);
      if (rec) {
        rec.close(L.ms); rec.lap = { ...ev, ms: L.ms, sectors: L.sectors };
        if (cuenta) this.recs.push(rec);
        if (!me.finished) this.rec = new Recorder(ev.t, this.prev);
      }
      this.ghostT0 = ev.t;
      // referencia de ritmo: la mejor vuelta
      if (ev.valid && (!this.bestPace || ev.ms < this.bestPace.ms)) this.bestPace = { table: this.pace.slice(0, this.paceK), ms: ev.ms };
      this.lapDist0 = me.dist; this.paceK = 0;
      if (!ev.valid) { ui.hud.aviso('Vuelta anulada', 'mal'); audio.aviso('mal'); }
      else {
        const old = this.record ? this.record.ms : null;
        if (cuenta && (old === null || L.ms < old)) {
          this.record = { ms: L.ms, sectores: L.sectors, fecha: Date.now() };
          this.refSectors = L.sectors.slice();
          g.records.set(this.track.id, this.spec.id, this.record, this.facil);
          this.newRecord = true;
          const rv = this.rival && !this.rival.batido && L.ms < this.rival.ms ? this.rival : null;
          if (rv) { rv.batido = true; this.batidos.push(rv.nombre); }
          ui.hud.aviso(rv ? `¡Has superado a ${rv.nombre}!` : old === null ? 'Primera marca' : 'Nuevo récord personal', 'record'); audio.aviso('record');
        } else {
          if (ev.improved) this.refSectors = this.refSectors || ev.sectors.slice();
          audio.aviso('vuelta');
          if (ev.improved && me.laps.length > 1) ui.hud.aviso('Mejor vuelta de la sesión', 'info');
        }
      }
      if (race.laps > 1 && ev.lap === race.laps - 1) ui.hud.aviso('Última vuelta', 'info');
    } else if (ev.type === 'meta') {
      this.state = 'fin'; this.finT = 0;
      // la repetición se graba hasta unos segundos después de la meta
      if (this.grab) { const tm = ev.t ?? race.t; this.grab.marca({ t: tm, tipo: 'meta' }); if (this.mode !== 'contrarreloj') this.grab.hasta = tm + 8; }
      audio.aviso('meta');
      if (this.red) this.red.meta(me.total, me.best || 0);
    }
  }

  // la vuelta grabada ya tiene todas sus muestras: se guarda como fantasma propio y se manda al servidor
  async _ghostDone(rec) {
    const { g, track, spec } = this, ev = rec.lap;
    const isRecord = this.record && this.record.ms === ev.ms, bytes = rec.bytes();
    if (!isRecord) { if (this.o.reto) this._envia(ev, bytes, false); return; }
    ghostStore.put(track.id, spec.id + (this.facil ? '|facil' : ''), bytes, { ms: ev.ms, fecha: Date.now() });
    // el fantasma propio pasa a ser esta vuelta
    const own = this.ghosts.find((x) => x.info.propio);
    if (this.mode !== 'contrarreloj' || this.online) { /* en carrera no hay fantasmas en la pista */ } else if (own) own.play = new GhostPlay(bytes, own.info);
    else if (g.settings.get('fantasmaPropio')) {
      const model = new CarModel(spec, 0xffffff, { ghost: true }); model.group.visible = false; g.scene.add(model.group);
      this.ghosts.push({ play: new GhostPlay(bytes, { coche: spec.id, propio: true }), model, info: { coche: spec.id, propio: true }, alpha: 1 });
    }
    this._envia(ev, bytes, true);
  }

  // una vuelta a las clasificaciones del servidor (game/envios.js): la del circuito, si es récord propio, y la del reto
  // de hoy, si se está corriendo y es la mejor de este piloto en él
  async _envia(ev, bytes, isRecord) {
    const { g, track, spec } = this, { envios, ui } = g, reto = this.o.reto;
    if (!envios || this.facil || (g.piloto && !LOCAL)) return;          // (lo que conduce el piloto automático no compite)
    const a = [];
    if (isRecord) a.push(track.id);
    if (reto && reto.id && envios.mejoraReto(reto.id, ev.ms)) a.push(reto.id);
    const vuelta = (destino) => ({ destino, circuito: track.id, coche: spec.id, ms: ev.ms, sectores: ev.sectors });
    const cartel = (destino) => (o) => { this.onlineState = { ...o, reto: destino !== track.id }; if (!this.disposed) ui.resultadoOnline(this.onlineState); };
    if (a.length) cartel(a[0])({ estado: 'enviando' });
    // (todas a la lista antes de mandar la primera: con la red lenta, si el juego se recarga o se cierra mientras tanto,
    // la del reto no se pierde)
    for (const destino of a) await envios.apunta(vuelta(destino), bytes);
    for (const destino of a) {
      const esReto = destino !== track.id, pon = cartel(destino);
      pon({ estado: 'enviando' });
      const r = await envios.manda(vuelta(destino), bytes);
      if (!r) pon({ estado: 'pendiente' });
      else if (r.aceptado) {
        pon({ estado: 'aceptado', puesto: r.puesto, total: r.total, record: r.record, mejora: r.mejora, ms: ev.ms });
        // con la vuelta ya en la tabla, el rival es el siguiente de delante (su cartel, después del del puesto)
        if (destino === (reto && reto.id ? reto.id : track.id) && this.mode === 'contrarreloj' && !this.online && !this.disposed && g.settings.get('fantasmaRival')) this._buscaRival(3);
        if (r.puesto && !this.disposed && this.state !== 'fin') ui.hud.aviso(r.puesto === 1 ? (esReto ? '¡Mejor tiempo del reto de hoy!' : '¡Récord del mundo!') : `${esReto ? 'Reto de hoy' : 'Clasificación mundial'}: ${r.puesto}.º de ${r.total}`, r.puesto <= 3 ? 'record' : 'info');
      } else pon({ estado: 'rechazado', error: r.error, detalle: r.detalle });
    }
  }

  // en los resultados, cuando en esta sesión no se ha enviado nada: por qué, y el puesto que ya se tenía
  _puestoActual() {
    const { g, track } = this, reto = this.o.reto;
    if (this.facil) return { estado: 'facil' };
    if (!this.me.best) return { estado: 'sin_vuelta' };
    if (g.api && !this._consulta) {
      this._consulta = true;
      g.api.cerca(reto && reto.id ? reto.id : track.id).then((r) => {
        if (this.disposed || (this.onlineState && this.onlineState.estado !== 'consultando')) return;
        this.onlineState = !r ? { estado: 'sin_conexion' } : r.puesto ? { estado: 'aceptado', puesto: r.puesto, total: r.total, mejora: false, reto: !!reto } : { estado: 'sin_mejora' };
        g.ui.resultadoOnline(this.onlineState);
      });
    }
    return { estado: 'consultando' };
  }

  // el jugador pide volver a la pista
  resetPlayer() {
    if (this.state !== 'carrera' || this.me.finished) return;
    this.race.reset(this.me, 6);
    this.g.rig.snap = true;
    sampleOf(this.veh, this.prev); this.prev.t = this.race.t;
  }

  // los coches de los demás: su última pose conocida, interpolada; y la propia, a la sala
  _net() {
    const T = this.track;
    for (const e of this.entries) {
      if (!e.remote || e.gone) continue;
      const p = this.red.pose(e.netId, e.pose);
      if (!p) continue;
      const v = e.veh, sp = v.spec, w = e.view;
      w.x = p.x; w.y = p.y; w.z = p.z; w.yaw = p.yaw; w.pitch = p.pitch * RAD; w.roll = p.roll * RAD; w.steer = p.steer; w.speed = p.speed; w.brake = p.brake; w.reverse = p.reverse;
      v.quat.setFromEuler(_e.set(w.roll, -w.yaw, w.pitch, 'YZX'));
      _v.set(sp.cgX, sp.cgH, 0).applyQuaternion(v.quat); v.pos.set(p.x + _v.x, p.y + _v.y, p.z + _v.z);
      v.heading = p.yaw; v.vel.set(Math.cos(p.yaw) * p.speed, 0, Math.sin(p.yaw) * p.speed); v.ang.set(0, 0, 0);
      v.speed = p.speed; v.kmh = Math.abs(p.speed) * 3.6; v.rpm = p.rpm || sp.engine.idle; v.throttle = p.gas || 0; v.brake = p.brake ? 1 : 0; v.reverse = p.reverse;
      if (!e.finished) { e.dist = p.dist; e.lap = p.lap; }
      let L = T.locate(p.x, p.z, e.hint, 14); if (L.d2 > 2500) L = T.locate(p.x, p.z, -1);
      e.hint = L.i; e.s = L.s; e.lat = L.lat;
      e.model.group.visible = !p.stale;
    }
    const st = this.st, me = this.me, veh = this.veh;
    if (st.x !== undefined) this.red.enviarEstado([r3(st.x), r3(st.y), r3(st.z), r3(st.yaw), r1(st.pitch), r1(st.roll), r2(st.steer), r2(veh.speed), st.flags, r1(me.dist), me.lap, Math.round(veh.rpm), r2(veh.throttle)]);
  }

  // ---- cada fotograma
  frame(dt, ctl) {
    const { g, race, me, veh } = this, { ui, audio, fx, rig, input } = g;
    this.t += dt;
    if (this.red) this._net();
    if (this.state === 'previa') { this.introT += dt; }
    if (!this.paused) {
      this.acc += dt;
      let n = 0;
      this.carHit = 0;
      // metros de derrape para el cartel del HUD: cuentan mientras el coche va cruzado; el cartel aguanta un momento después
      if (veh.drift > 0.5 && Math.abs(veh.driftAng) > 0.14 && veh.onGround >= 2) { if (this.derrapeT <= 0) this.derrapeM = 0; this.derrapeM += Math.hypot(veh.vel.x, veh.vel.z) * dt; this.derrapeT = 1.1; }
      else if (this.derrapeT > 0) this.derrapeT -= dt;
      while (this.acc >= STEP && n < 10) { this._substep(ctl); this.acc -= STEP; n++; }
      if (n === 10) this.acc = 0;
    }
    // semáforo
    if (this.state === 'cuenta' || this.state === 'carrera') {
      const c = race.t < -3 ? -2 : race.t < 0 ? Math.ceil(-race.t) : race.t < 1.4 ? 0 : -1;
      if (c !== this.count) {
        this.count = c;
        if (c >= 0) { ui.hud.cuenta(c); audio.cuenta(c); } else if (c === -1) ui.hud.cuenta(-1);
        this.view.setLights(c > 0 ? (4 - c) * 2 - 1 : 0, c === 0);
        if (c === -1) this.view.setLights(0);
      }
    }
    if (this.flechas) this.flechas.update(this.t, me.s);
    this.view.lineVel.value = Math.abs(me.veh.speed) / Math.sqrt(me.veh.gripMul || 1);     // (los colores de la trazada: si a esta velocidad se pasa; en mojado, menos)
    this.view.lineS.value = me.s;
    // golpes del jugador: chispas, ruido, cámara y vibración
    let scrape = 0;
    for (const im of veh.impacts) {
      if (im.v > 1.5) { fx.impact(im, veh.vel); audio.golpe(im.v, im.kind, im.x, im.y, im.z); rig.kick(clamp(im.v / 14, 0.05, 1)); input.rumble(clamp(im.v / 12, 0.2, 1), 0.5, 160); }
      else if (im.slide > 3) { scrape = Math.max(scrape, clamp(im.slide / 25, 0.1, 1)); fx.scrape(im.x, im.y, im.z, veh.vel.x, veh.vel.z, 0.5); }
    }
    veh.impacts.length = 0;
    if (this.carHit > 1.2) { audio.golpe(this.carHit, 20, veh.pos.x, veh.pos.y, veh.pos.z); rig.kick(clamp(this.carHit / 14, 0.05, 0.8)); input.rumble(clamp(this.carHit / 12, 0.2, 1), 0.4, 140); }
    audio.roce(scrape);
    for (const e of this.entries) {
      if (e === me) continue;
      for (const im of e.veh.impacts) if (im.v > 3) { fx.impact(im, e.veh.vel); if (e.model.group.position.distanceToSquared(g.camera.position) < 3600) audio.golpe(im.v, im.kind, im.x, im.y, im.z); }
      e.veh.impacts.length = 0;
    }
    // modelos y efectos
    const cam = g.camera.position;
    for (const e of this.entries) {
      if (e.remote) { e.model.syncSample(e.view, this.paused ? 0 : dt); e.model.lodA(e.model.group.position.distanceToSquared(cam)); continue; }
      e.model.syncVehicle(e.veh, cam, dt);
      if (e === me) {
        const cb = this.cabina;
        if (cb.ready && !veh.ojo) { veh.ojo = [cb.ojo.x, cb.ojo.y, cb.ojo.z]; veh.ojoAtras = cb.ex.rear_cam || null; }
        cb.dentro = !!g.rig.dentro && this.state !== 'previa' && this.state !== 'fin'; cb.atras = cb.dentro && g.rig.back > 0.5;
        if (g.audio && g.audio.cabina) g.audio.cabina(cb.dentro);
        cb.update(veh, dt, this._cab);
      }
      const near = e === me || e.model.group.position.distanceToSquared(cam) < 120 * 120;
      if (!this.paused) { fx.car(e.veh, dt, near); if (near && e.veh.nitroK > 0.04) fx.nitro(e.model, e.veh, dt, e.veh.nitroK, e === me); }
    }
    llamar(this.extras, 'frame', this.paused ? 0 : dt);
    // fantasmas
    const lt = me.next >= 0 && !me.finished ? (race.t - this.ghostT0) * 1000 : -1;
    for (const gh of this.ghosts) {
      const p = lt >= 0 ? gh.play.at(lt) : null;
      gh.model.group.visible = !!p;
      if (!p) continue;
      gh.model.syncSample(p, this.paused ? 0 : dt);
      const d = Math.hypot(p.x - veh.pos.x, p.z - veh.pos.z), a = clamp((d - 2.5) / 6, 0.12, 1);
      if (Math.abs(a - gh.alpha) > 0.02) { gh.alpha = a; gh.model.setOpacity(a); }
    }
    // avisos al jugador
    if (this.state === 'carrera' && !me.finished && !this.paused) {
      if (veh.flipped > 2.2) this.resetPlayer();
      this.msgT -= dt;
      if (this.msgT <= 0 && (me.off > 3.5 || me.idle > 6)) { ui.hud.aviso(`Pulsa ${input.kind === 'gamepad' ? 'Y' : input.kind === 'touch' ? 'el botón de volver' : 'R'} para volver a la pista`, 'info'); this.msgT = 6; }
    }
    if (this.state === 'fin') this.finT += dt;
    this._hud();
    this._audio(dt);
  }

  // diferencia en vivo con la vuelta de referencia (ms; negativa = se va ganando)
  delta() {
    const me = this.me, ref = this.bestPace;
    if (!ref || me.next < 0 || me.finished) return null;
    const d = (me.dist - this.lapDist0) / 10, T = ref.table, i = Math.floor(d);
    if (i < 0 || i >= T.length - 1) return null;
    const tr = T[i] + (T[i + 1] - T[i]) * (d - i);
    return (this.race.t - me.lapT0) * 1000 - tr;
  }

  _hud() {
    const { race, me, veh, hud, g } = this, sp = this.spec;
    race.standings();
    hud.kmh = veh.kmh; hud.marcha = veh.reverse ? 'R' : veh.gear; hud.rpm = veh.rpm; hud.redline = sp.engine.redline;
    hud.gas = veh.throttle; hud.freno = veh.brake; hud.nitro = veh.nitro; hud.nitroOn = veh.nitroOn; hud.rebufo = veh.draft; hud.derrape = this.derrapeT > 0 ? this.derrapeM : 0;
    hud.vuelta = Math.max(1, me.lap); hud.vueltas = race.laps;
    hud.t = race.lapTime(me); hud.mejor = this.mode === 'contrarreloj' ? (this.record ? this.record.ms : null) : me.best; hud.ultima = me.last;
    hud.total = Math.max(0, Math.round(race.t * 1000));
    hud.sector = me.splits.length; hud.delta = this.delta();
    hud.dentro = !!g.rig.dentro; hud.puesto = me.place; hud.de = this.entries.length; hud.contramano = me.wrongWay && this.state === 'carrera';
    // lo que marcan las pantallas de la cabina
    const cab = this._cab; cab.vuelta = hud.t || 0; cab.mejor = hud.mejor || 0; cab.ultima = hud.ultima || 0; cab.pos = me.place || 1; cab.de = this.entries.length;
    cab.nVuelta = hud.vuelta; cab.nVueltas = hud.vueltas; cab.delta = hud.delta; cab.gas = veh.throttle; cab.freno = veh.brake;
    const L = hud.coches; let n = 0;
    for (const e of this.entries) {
      if (e.gone) continue;
      const c = L[n] || (L[n] = {}); n++;
      c.x = e.veh.pos.x; c.z = e.veh.pos.z; c.h = e.veh.heading; c.yo = e === me; c.color = e.color; c.fantasma = false;
    }
    for (const gh of this.ghosts) {
      if (!gh.model.group.visible) continue;
      const c = L[n] || (L[n] = {}); n++; const p = gh.play.pose;
      c.x = p.x; c.z = p.z; c.h = p.yaw; c.yo = false; c.color = gh.info.mundial ? 0xffc24a : gh.info.rival ? ROJO_RIVAL : 0x7fd8ff; c.fantasma = true;
    }
    L.length = n;
    llamar(this.extras, 'hud', hud);
    g.ui.hud.frame(hud);
  }

  _audio(dt) {
    const { g, audioCars: A } = this, cam = g.camera;
    let n = 0;
    for (const e of this.entries) {
      if (e.gone) continue;
      const v = e.veh, a = A[n] || (A[n] = {}); n++;
      a.id = 'c' + e.id;
      a.coche = e.coche; a.yo = e === this.me; a.x = v.pos.x; a.y = v.pos.y; a.z = v.pos.z; a.vx = v.vel.x; a.vz = v.vel.z;
      a.rpm = v.rpm; a.redline = v.spec.engine.redline; a.gas = v.throttle; a.freno = v.brake; a.marcha = v.reverse ? 'R' : v.gear; a.kmh = v.kmh;
      let sk = 0, surf = 0; for (const w of v.wheels) { if (w.skid > sk) sk = w.skid; if (w.surf > surf && w.surf < 3) surf = w.surf; }
      a.derrape = sk; a.suelo = surf; a.ruedas = v.onGround; a.nitro = v.nitroK; a.cruce = Math.abs(v.driftAng || 0);
    }
    A.length = n;
    const o = this._ear || (this._ear = {});
    cam.getWorldDirection(_v); const l = Math.hypot(_v.x, _v.z) || 1;
    o.vx = dt > 0 && o.x !== undefined ? (cam.position.x - o.x) / dt : 0; o.vz = dt > 0 && o.z !== undefined ? (cam.position.z - o.z) / dt : 0;
    o.x = cam.position.x; o.y = cam.position.y; o.z = cam.position.z; o.fx = _v.x / l; o.fz = _v.z / l;
    if (!this.paused) g.audio.frame(dt, o, A);
  }

  // datos para la pantalla de resultados
  results() {
    const { race, me, o, track } = this, tt = this.mode === 'contrarreloj';
    const tabla = race.standings().map((e) => ({
      nombre: e.name, coche: e.coche, total: e.finished ? e.total : (tt ? e.laps.reduce((a, b) => a + b, 0) : race.estimate(e)), mejor: e.best, yo: e === me, abandono: !!e.gone && !e.finished,
    }));
    if (!tt) tabla.sort((a, b) => (a.abandono ? 1 : 0) - (b.abandono ? 1 : 0) || a.total - b.total);
    const puesto = tabla.findIndex((r) => r.yo) + 1;
    const r = {
      modo: o.modo, circuito: o.circuito, coche: o.coche, total: me.finished ? me.total : me.laps.reduce((a, b) => a + b, 0),
      mejor: me.best, vueltas: me.laps.slice(), sectores: me.bestSectors ? me.bestSectors.slice() : [],
      record: { anterior: this.recordAtStart, nuevo: !!this.newRecord && tt },
      puesto, de: tabla.length, tabla, repeticion: !!this.grab && this.grab.muestras > HZ * 4, online: this.onlineState || this._puestoActual(),
      dificultad: !this.online && this.entries.some((e) => e.driver) ? this.nivel.t : null,          // (con rivales en pista)
      rival: this.rival && !this.rival.batido ? { nombre: this.rival.nombre, ms: this.rival.ms, puesto: this.rival.puesto } : null, batidos: this.batidos.slice(),
    };
    llamar(this.extras, 'resultados', r);
    return r;
  }

  dispose() {
    this.disposed = true;
    const { g } = this;
    llamar(this.extras, 'dispose');
    this.extras = [];
    if (this._off) for (const f of this._off) f();
    g.world.statics.extra = [];
    if (g.world.decks) g.world.decks.setSolid(() => false);
    if (this.puentes) { g.scene.remove(this.puentes); this.puentes.dispose(); this.puentes = null; }
    if (this.flechas) this.flechas.dispose();
    this.view.dispose();
    if (this.cabina) this.cabina.dispose();
    if (this.g.audio && this.g.audio.cabina) this.g.audio.cabina(false);
    for (const e of this.entries) { e.model.dispose(); g.fx.forget(e.veh); }
    if (this._proxiesRep) for (const p of this._proxiesRep) g.fx.forget(p);
    this.grab = null;
    for (const gh of this.ghosts) gh.model.dispose();
    g.audio.silencio();
  }
}
const HOLD_PLAYER = { throttle: 0, brake: 1, steer: 0, hold: true };
