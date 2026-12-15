// Gavà abierta · las pruebas repartidas por la ciudad:
//   · punta a punta: se entra despacio en el círculo de salida, cuenta atrás y a contrarreloj hasta la llegada, por las
//     calles que se quiera. La guía (libre/guia.js) pinta la ruta más rápida en el suelo y dice cada maniobra con el
//     nombre de la calle; si se deja la ruta, se recalcula. Medallas por tiempo frente al de la ruta a la velocidad de
//     cada calle (la del mapa).
//   · zonas de derrape: en rotondas grandes. Al entrar empieza una tanda de 45 s puntuada como el modo Derrape
//     (game/modos/derrape.js), con su mismo HUD (ui/modos.js); se acaba al salir de la zona o con el tiempo.
//   · radares fijos: en las rectas más largas, siempre en marcha, en los dos sentidos (game/modos/radares.js). El
//     pórtico es el de los radares de los circuitos (game/modos/vista.js).
// Dónde está cada una y sus marcas en el perfil: libre/catalogo.js.
import { Ruta, colocarPruebas } from './red.js';
import { Guia } from './guia.js';
import { Balizas, COLOR_TIPO } from './balizas.js';
import { Derrape, muroPorMapa, medallaDerrape } from '../modos/derrape.js';
import { Medidor } from '../modos/radares.js';
import { RadarVista } from '../modos/vista.js';
import { perfil, MEDALLAS } from '../perfil.js';
import { PRUEBAS, NOMBRE_TIPO, marcasLibre, medallaDe } from './catalogo.js';
export { PRUEBAS, NOMBRE_TIPO, marcasLibre, medallaDe };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const DERRAPE_S = 45;                          // s de una tanda de derrape
const SALIDA_R = 7.5, LLEGADA_R = 14, ZONA_FUERA = 30;

export class Pruebas {
  constructor(s) {
    this.s = s; this.g = s.g; this.red = s.red;
    this.lista = PRUEBAS.map((d) => ({ ...d, x: d.x ?? d.desde?.[0] ?? (d.a[0] + d.b[0]) / 2, z: d.z ?? d.desde?.[1] ?? (d.a[1] + d.b[1]) / 2, ok: true }));
    this.activa = null;            // la prueba en curso: { def, fase: 'cuenta' | 'curso', t0, ms, ruta, … }
    this.cerca = null;             // la prueba cuyo inicio tiene el jugador al lado (para el cartel)
    this.hechas = [];              // { id, v, medalla } de esta sesión
    this.orosNuevos = 0;
    this.sujeta = false;           // el coche quieto (cuenta atrás)
    this.ultimo = null;            // el último resultado, para la tarjeta del HUD
    this.lectura = null;           // la última lectura de radar
    this.guia = new Guia(s.g.world, s.g.scene);
    this.balizas = null;
    this.radares = []; this.medidor = null; this.vista = null;
    this.der = null; this._cerca = [];
    this.tCuenta = -1; this.tRuta = 0; this.fueraT = 0; this.zonaT = 0;
    this.destino = null;           // a dónde lleva la guía fuera de una prueba (pausa › «Llévame»)
    this.est = { modo: 'derrape' };
  }

  // ---- montaje: el sitio de cada prueba en las calles, las referencias, las balizas y los radares
  async montar() {
    colocarPruebas(this.red, this.lista, this.radares);
    this.lista = this.lista.filter((d) => d.ok);
    const w = this.g.world;
    if (this.radares.length) {
      this.vista = new RadarVista(this.radares, { ground: this.g.ground, statics: w.statics, world: w });
      const T = marcasLibre.todas();
      for (const d of this.lista) if (d.radar) this.vista.panel(d.iRadar, null, T[d.id] ? T[d.id].v : 0);
      this.g.scene.add(this.vista.group);
      w.statics.extra.push(...this.vista.segs);
      if (w.weather) w.weather.patchScene(this.vista.group);
      // los dos sentidos de cada radar
      const todos = [];
      this._deLectura = [];
      for (const d of this.lista) if (d.radar) { todos.push(d.radar, d.radarB); this._deLectura.push(d, d); }
      this.medidor = new Medidor(todos);
    }
    this.balizas = new Balizas(w, this.g.scene, this.lista.filter((d) => d.tipo !== 'radar'));
  }
  empieza() {
    if (this.medidor) this.medidor.reinicia();
    // la salida de la sesión puede caer en el círculo de una ruta (la plaça de Catalunya): no empieza hasta salir de él
    const v = this.s.veh.pos, d = this.masCercana('ruta', v.x, v.z);
    this.bloqueo = d && Math.hypot(d.x - v.x, d.z - v.z) < SALIDA_R + 4 ? d : null;
  }

  // la prueba que tiene el jugador más cerca (para el cartel y el piloto automático)
  masCercana(tipo = null, x = this.s.veh.pos.x, z = this.s.veh.pos.z) {
    let b = null, bd = Infinity;
    for (const d of this.lista) {
      if (tipo && d.tipo !== tipo) continue;
      const dd = (d.x - x) ** 2 + (d.z - z) ** 2;
      if (dd < bd) { bd = dd; b = d; }
    }
    return b;
  }
  porId(id) { return this.lista.find((d) => d.id === id) || null; }

  // ---- cada paso de física
  paso(dt) {
    const s = this.s, v = s.veh, A = this.activa;
    if (this.medidor && s.state === 'carrera') {
      const l = this.medidor.paso(v, dt, s.race.t);
      if (l) this._radar(this._deLectura[l.i], l.kmh);
    }
    if (A && A.def.tipo === 'derrape' && A.fase === 'curso' && this.der) {
      this.der.paso(v, dt);
      if (s.trafico.golpe > this.der.C.golpe) this.der.golpe(s.trafico.golpe);
    }
  }

  // ---- cada fotograma
  frame(dt) {
    const s = this.s, v = s.veh, x = v.pos.x, z = v.pos.z, A = this.activa;
    if (this.der) this.der.fotograma();
    if (this.vista) {
      this.vista.frame(dt, this.g.camera.position);
      // el panel del radar vuelve a su reposo unos segundos después de medir
      const r = this._reposo;
      if (r && dt > 0 && (r.t -= dt) <= 0) { this._reposo = null; const m = marcasLibre.de(r.d.id); this.vista.panel(r.d.iRadar, null, m ? m.v : 0); }
    }
    if (this.balizas) this.balizas.frame(dt, this.g.camera, A ? A.def : null);
    this.guia.frame(dt, v);
    if (!dt || s.state !== 'carrera') return;
    const kmh = Math.abs(v.speed) * 3.6;
    if (!A) {
      // cerca de la salida de una prueba: cartel; dentro del círculo y despacio, empieza (las zonas de derrape, al entrar)
      let c = null, cd = Infinity;
      for (const d of this.lista) {
        if (d.tipo === 'radar') continue;
        const dd = Math.hypot(d.x - x, d.z - z);
        if (dd < 70 && dd < cd) { cd = dd; c = d; }
      }
      if (c) { const k = this._cercaO || (this._cercaO = { def: null, d: 0 }); k.def = c; k.d = cd; this.cerca = k; } else this.cerca = null;
      // (parado dentro del círculo medio segundo: pasar despacio por encima, con el tráfico, no la empieza; y hay que
      // haber entrado: aparecer dentro, o abandonarla sin salir, no vale hasta salir del círculo)
      if (this.bloqueo && (c !== this.bloqueo || cd > SALIDA_R + 4)) this.bloqueo = null;
      this.paradoT = c && c !== this.bloqueo && c.tipo === 'ruta' && cd < SALIDA_R && kmh < 3 ? (this.paradoT || 0) + dt : 0;
      if (this.paradoT > 0.5) { this.paradoT = 0; this._empiezaRuta(c); }
      else if (c && c.tipo === 'derrape' && cd < c.r + 4 && kmh > 15) this._empiezaDerrape(c);
      // la guía hacia una prueba elegida en la pausa: se apaga al llegar
      if (this.destino && Math.hypot(this.destino.x - x, this.destino.z - z) < 25) { this.destino = null; this.guia.quita(); }
      else if (this.destino) this._sigueGuia(dt, this.destino.x, this.destino.z);
      return;
    }
    this.cerca = null;
    if (A.def.tipo === 'ruta') this._frameRuta(A, dt, x, z);
    else if (A.def.tipo === 'derrape') this._frameDerrape(A, dt, x, z);
  }

  // ---- punta a punta
  _empiezaRuta(d) {
    const s = this.s, v = s.veh;
    this.destino = null;
    const r = this.red.route(v.pos.x, v.pos.z, d.fx, d.fz, { cars: true, hx: Math.cos(v.heading), hz: Math.sin(v.heading) });
    if (!r) return;
    const ruta = new Ruta(this.red, r, { destino: d.destino });
    const m = marcasLibre.de(d.id);
    this.activa = { def: d, fase: 'cuenta', t0: 0, ms: 0, ruta, mejor: m ? m.v : 0, medallaAntes: m ? m.medalla || 0 : 0, av: { i: 0, s: 0, d: 0 }, resta: r.length, man: null, manD: 0 };
    this.guia.pon(ruta, COLOR_TIPO.ruta);
    this.sujeta = true; this.tCuenta = 3.4; this._n = 4;
    this.g.ui.hud.aviso(d.nombre, 'info');
    this._son([[0, 72, 0.08, 0.16], [0.09, 79, 0.16, 0.18, 'campana', 0.3]]);
  }
  _frameRuta(A, dt, x, z) {
    const s = this.s, d = A.def, ui = this.g.ui;
    if (A.fase === 'cuenta') {
      this.tCuenta -= dt;
      const n = Math.ceil(this.tCuenta - 0.4);
      if (n !== this._n && n <= 3) { this._n = n; ui.hud.cuenta(Math.max(0, n)); this.g.audio.cuenta(Math.max(0, n)); }
      if (this.tCuenta <= 0.4) { A.fase = 'curso'; A.t0 = s.race.t; this.sujeta = false; }
    } else {
      A.ms = Math.round((s.race.t - A.t0) * 1000);
      const av = A.ruta.avance(x, z, A.av);
      A.resta = Math.max(0, A.ruta.length - av.s);
      A.man = A.ruta.siguiente(av.s); A.manD = A.man ? Math.max(0, A.man.s - av.s) : 0;
      // fuera de la ruta un rato: otra desde donde se esté
      this.fueraT = av.d > 38 ? this.fueraT + dt : 0;
      this.tRuta -= dt;
      if (this.fueraT > 1.2 && this.tRuta <= 0) this._recalcula(A, x, z);
      // la llegada
      if (Math.hypot(d.fx - x, d.fz - z) < LLEGADA_R || (A.resta < 10 && av.d < 20)) this._acabaRuta(A);
    }
  }
  _recalcula(A, x, z) {
    const v = this.s.veh, d = A.def;
    this.tRuta = 2.5; this.fueraT = 0;
    const r = this.red.route(x, z, d.fx, d.fz, { cars: true, hx: Math.cos(v.heading), hz: Math.sin(v.heading) });
    if (!r) return;
    A.ruta = new Ruta(this.red, r, { destino: d.destino });
    A.av.i = 0;
    this.guia.pon(A.ruta, COLOR_TIPO.ruta);
    this.g.ui.hud.aviso('Ruta recalculada', 'info');
  }
  _acabaRuta(A) {
    const s = this.s, d = A.def, ms = A.ms;
    const medalla = medallaDe(ms, d.umbrales, false);
    const m = marcasLibre.pon(d.id, ms, medalla, s.spec.id, false);
    const xp = 60 + Math.round(d.largo / 50) + (medalla > m.medallaAntes ? MEDALLAS.slice(m.medallaAntes + 1, medalla + 1).reduce((t, x) => t + x.xp, 0) / 2 : 0) + (m.record && m.antes ? 40 : 0);
    this._cierra(A, { tipo: 'ruta', v: ms, medalla, record: m.record, antes: m.antes, medallaAntes: m.medallaAntes, xp: Math.round(xp), umbrales: d.umbrales });
  }

  // ---- zonas de derrape
  _empiezaDerrape(d) {
    const s = this.s, g = this.g, w = g.world;
    this.destino = null; this.guia.quita();
    const m = marcasLibre.de(d.id);
    this.der = new Derrape({ muro: muroPorMapa(w.statics, g.ground, 4), otros: () => this._cerca, alEvento: (t, x) => this._evDerrape(t, x) });
    this.activa = { def: d, fase: 'curso', t0: s.race.t, ms: 0, mejor: m ? m.v : 0, medallaAntes: m ? m.medalla || 0 : 0, queda: DERRAPE_S };
    this.zonaT = 0;
    const mh = g.ui.modosHud;
    if (mh) { mh.montar('derrape', { umbrales: d.umbrales, mejor: this.activa.mejor, vueltas: 0 }); mh.cartel('¡' + d.nombre + '!', 'zona', { sub: DERRAPE_S + ' s para derrapar' }); }
    this._son([[0, 76, 0.08, 0.18], [0.08, 83, 0.08, 0.18], [0.16, 88, 0.2, 0.2, 'campana', 0.35]]);
  }
  _frameDerrape(A, dt, x, z) {
    const s = this.s, d = A.def;
    A.ms = Math.round((s.race.t - A.t0) * 1000);
    A.queda = Math.max(0, DERRAPE_S - (s.race.t - A.t0));
    // los coches del tráfico cerca (para el «puerta con puerta»)
    const L = this._cerca; L.length = 0;
    for (const q of s.trafico.dobles) if (q.activo) L.push(q);
    for (const q of s.trafico.sueltos) L.push(q);
    const fuera = Math.hypot(d.x - x, d.z - z) > d.r + ZONA_FUERA;
    this.zonaT = fuera ? this.zonaT + dt : 0;
    if (A.queda <= 0 || this.zonaT > 2.5) this._acabaDerrape(A);
  }
  // (los carteles y sonidos del modo Derrape: game/modos/sesionDerrape.js)
  _evDerrape(tipo, x) {
    const mh = this.g.ui.modosHud, t = this.s.race.t, A = this.activa;
    if (!mh || !A) return;
    const fmt = (n) => Math.round(n).toLocaleString('es-ES');
    if (tipo === 'enlace' || tipo === 'mult') {
      const m = x.mult;
      this._son([[0, 76 + Math.min(12, m), 0.07, 0.18], [0.05, 83 + Math.min(12, m), 0.1, 0.16, 'campana', 0.3]]);
      if (m === 3 || m === 5 || m === 8 || m === 10) mh.cartel(m === 10 ? '¡Combo ×10!' : 'Combo ×' + m, m >= 8 ? 'oro' : 'combo');
    } else if (tipo === 'gran') mh.cartel('¡Gran derrape!', 'combo');
    else if (tipo === 'enorme') mh.cartel('¡Derrape enorme!', 'oro');
    else if (tipo === 'eterno') mh.cartel('¡Derrape eterno!', 'combo');
    else if (tipo === 'cruzado') mh.cartel('¡Todo cruzado!', 'combo');
    else if ((tipo === 'muro' || tipo === 'rival') && t - (this._avT || -9) > 1.2) { this._avT = t; mh.cartel(tipo === 'muro' ? 'Rozando el muro ×1,5' : 'Puerta con puerta ×1,5', 'muro'); }
    else if (tipo === 'banca') {
      mh.cartel('+' + fmt(x.puntos), 'banca', { sub: x.mult > 1 ? '×' + x.mult : '' });
      this._son(x.puntos > 5000 ? [[0, 79, 0.08, 0.2], [0.06, 84, 0.08, 0.2], [0.12, 91, 0.25, 0.22, 'campana', 0.4]] : [[0, 84, 0.12, 0.18, 'campana', 0.3]]);
      const U = A.def.umbrales, n = medallaDerrape(this.der.puntos, U), a = medallaDerrape(this.der.puntos - x.puntos, U);
      if (n > a) mh.cartel('Medalla de ' + MEDALLAS[n].nombre.toLowerCase(), 'medalla', { sub: fmt(U[n]) + ' puntos', medalla: n });
    } else if (tipo === 'pierde') {
      if (x.puntos > 60) mh.cartel(x.motivo === 'trompo' ? 'Trompo · combo perdido' : 'Golpe · combo perdido', 'mal', { sub: '−' + fmt(x.puntos) });
      this._son([[0, 64, 0.12, 0.16, 'zumbido', 0.15], [0.12, 58, 0.22, 0.16, 'zumbido', 0.15]]);
    }
  }
  _acabaDerrape(A) {
    const s = this.s, d = A.def, D = this.der;
    D.fin();
    const puntos = Math.round(D.puntos), medalla = medallaDerrape(puntos, d.umbrales);
    const m = puntos > 0 ? marcasLibre.pon(d.id, puntos, medalla, s.spec.id, true) : { record: false, antes: A.mejor, medallaAntes: A.medallaAntes };
    const xp = Math.min(200, puntos / 120) + (medalla > m.medallaAntes ? MEDALLAS.slice(m.medallaAntes + 1, medalla + 1).reduce((t, x) => t + x.xp, 0) / 2 : 0);
    const mh = this.g.ui.modosHud; if (mh) mh.quitar('derrape');
    this.der = null;
    this._cierra(A, { tipo: 'derrape', v: puntos, medalla, record: m.record && puntos > 0, antes: m.antes, medallaAntes: m.medallaAntes, xp: Math.round(xp), umbrales: d.umbrales, combo: D.mejorCombo });
  }

  // ---- radares: siempre midiendo
  _radar(d, kmh) {
    if (kmh < 30) return;                          // (pasar despacio no es una medida)
    const s = this.s, medalla = medallaDe(kmh, d.umbrales, true);
    const m = marcasLibre.pon(d.id, kmh, medalla, s.spec.id, true);
    if (this.vista) { this.vista.panel(d.iRadar, { kmh, mejora: m.record }, m.record ? kmh : m.antes); this.vista.destello(d.iRadar); this._reposo = { d, t: 4 }; }
    this.lectura = { def: d, kmh, medalla, record: m.record, antes: m.antes, t: performance.now() };
    const xp = 8 + (medalla > m.medallaAntes ? MEDALLAS.slice(m.medallaAntes + 1, medalla + 1).reduce((t, x) => t + x.xp, 0) / 3 : 0);
    this._xp(Math.round(xp), 'Radar · ' + d.nombre);
    if (medalla >= 3 && m.medallaAntes < 3) this.orosNuevos++;
    if (medalla) this.hechas.push({ id: d.id, v: kmh, medalla });
    this._son(m.record ? [[0, 88, 0.06, 0.2], [0.07, 95, 0.18, 0.22, 'campana', 0.35]] : [[0, 88, 0.06, 0.18], [0.08, 88, 0.06, 0.16]]);
    const lh = this.g.ui.libreHud; if (lh) lh.radar(this.lectura);
    perfil.guardar();
    this._logros();
  }

  // ---- final común de una prueba
  _cierra(A, r) {
    const d = A.def;
    this.activa = null; this.sujeta = false;
    this.guia.quita();
    r.def = d; r.nombre = d.nombre;
    if (r.medalla >= 3 && r.medallaAntes < 3) this.orosNuevos++;
    this.hechas.push({ id: d.id, v: r.v, medalla: r.medalla });
    this._xp(r.xp, NOMBRE_TIPO[d.tipo] + ' · ' + d.nombre);
    this.ultimo = r;
    perfil.guardar();
    const lh = this.g.ui.libreHud; if (lh) lh.resultado(r);
    this.g.audio.aviso(r.record ? 'record' : 'meta');
    this._logros();
  }
  _xp(n, motivo) { if (n > 0) { perfil.ganaXP(n, motivo); this.s.xpLibre = (this.s.xpLibre || 0) + n; } }
  // los logros de la conducción libre salen en el momento (con lo que lleva la sesión)
  _logros() {
    const s = this.s;
    perfil.revisa(perfil.suma({ libreMetros: s.metros, librePruebas: this.hechas.length, libreRacha: s.infr ? s.infr.rachaMax : 0 }));
  }
  abandona() {
    const A = this.activa;
    if (!A) return;
    if (A.def.tipo === 'derrape') { const mh = this.g.ui.modosHud; if (mh) mh.quitar('derrape'); this.der = null; }
    this.activa = null; this.sujeta = false; this.guia.quita();
    if (A.def.tipo === 'ruta') this.bloqueo = A.def;
    this.g.ui.hud.cuenta(-1);
    this.g.ui.hud.aviso('Prueba abandonada', 'mal');
  }
  // R durante una prueba: sigue (el tiempo corre), y la guía desde donde se aparece
  alVolver() { if (this.medidor) this.medidor.reinicia(); this.fueraT = 2; this.tRuta = 0; }
  // la guía hasta la salida de una prueba (desde la pausa)
  guiaA(id) {
    const d = this.porId(id);
    if (!d || this.activa) return;
    this.destino = { x: d.x, z: d.z, def: d };
    this.tRuta = 0; this._guiaRuta = null;
    this._sigueGuia(0, d.x, d.z, true);
  }
  _sigueGuia(dt, x, z, ya = false) {
    const v = this.s.veh;
    this.tRuta -= dt;
    if (!ya && this._guiaRuta) {
      const av = this._guiaRuta.avance(v.pos.x, v.pos.z);
      this.fueraT = av.d > 38 ? this.fueraT + dt : 0;
      if (this.fueraT < 1.2 || this.tRuta > 0) return;
    }
    this.tRuta = 2.5; this.fueraT = 0;
    const r = this.red.route(v.pos.x, v.pos.z, x, z, { cars: true, hx: Math.cos(v.heading), hz: Math.sin(v.heading) });
    if (!r) return;
    this._guiaRuta = new Ruta(this.red, r, { destino: this.destino && this.destino.def ? this.destino.def.nombre : '' });
    this.guia.pon(this._guiaRuta, COLOR_TIPO.guia);
  }
  // la ruta que enseña la guía ahora mismo (la de la prueba o la de «Llévame»), para los mapas
  get rutaGuia() { return this.activa && this.activa.ruta ? this.activa.ruta : this.destino ? this._guiaRuta : null; }

  // lo que el HUD de los modos pinta durante una tanda de derrape
  hud() {
    const A = this.activa;
    if (!A || A.def.tipo !== 'derrape' || !this.der) return;
    const mh = this.g.ui.modosHud; if (!mh) return;
    const D = this.der, U = A.def.umbrales, e = this.est;
    e.puntos = D.puntos; e.enJuego = D.enJuego; e.mult = D.combo ? D.mult : 1; e.barra = D.combo ? D.barra : 0; e.combo = D.combo;
    e.derrapando = D.derrapando; e.angulo = D.angulo; e.cerca = D.cercaMuro || D.cercaRival;
    const total = D.puntos + D.enJuego, m = medallaDerrape(total, U);
    e.medalla = m; e.objetivo = m < 4 ? U[m + 1] : 0; e.objetivoN = m < 4 ? m + 1 : 0; e.desde = m ? U[m] : 0;
    e.mejor = A.mejor; e.total = total; e.vuelta = 1; e.vueltas = 0;
    mh.frame(e);
  }

  _son(notas) {
    const a = this.g.audio, it = a && a.ctx && a.interfaz;
    if (!it || !it.nota) return;
    for (const n of notas) it.nota(n[0], n[1], n[2], n[3], n[4], n[5]);
  }

  dispose() {
    const mh = this.g.ui.modosHud; if (mh && this.der) mh.quitar('derrape');
    this.guia.dispose();
    if (this.balizas) this.balizas.dispose();
    if (this.vista) this.vista.dispose();
  }
}
