// Derrape por puntos en un circuito: solo, con las vueltas fijas del circuito (game/modos/derrape.js, vueltasDerrape).
// Puntúa la clase Derrape (la misma que usará la conducción libre); esto la monta en la sesión, pinta el HUD, da
// los carteles y apunta la marca y la medalla del circuito.
import { ModoSesion, rivalesSimulados } from './base.js';
import { Derrape, muroPorPista, umbralesDerrape, medallaDerrape, vueltasDerrape } from './derrape.js';
import { marcas } from './marcas.js';

export const NOMBRES_MEDALLA = ['', 'Bronce', 'Plata', 'Oro', 'Platino'];
const fmt = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export class ModoDerrape extends ModoSesion {
  constructor(s) {
    super(s, 'derrape');
    const T = s.track, info = s.o.circuitoInfo || { cerrado: T.closed, longitud: T.length };
    this.vueltas = s.o.vueltas > 0 && (s.o.campeonato || s.o.vueltasFijas) ? s.o.vueltas : vueltasDerrape(info);
    if (T.closed) s.race.laps = this.vueltas;
    this.umbrales = umbralesDerrape(T, T.closed ? this.vueltas : 1);
    const m = marcas.de('derrape', T.id);
    this.mejor = m ? m.puntos : 0;
    this.d = new Derrape({ muro: muroPorPista(T, s.me), otros: () => s.entries, alEvento: (t, x) => this._ev(t, x) });
    this.ultimoAviso = 0;
    this.porVuelta = [];
    this.p0 = 0;
  }
  datosHud() { return { umbrales: this.umbrales, mejor: this.mejor, vueltas: this.vueltas }; }
  paso(dt) {
    if (!this.corriendo) return;
    const d = this.d;
    d.paso(this.s.veh, dt);
    if (this.s.carHit > d.C.golpe) d.golpe(this.s.carHit);
  }
  frame() { this.d.fotograma(); }
  evento(ev) {
    if (ev.e !== this.me) return;
    if (ev.type === 'vuelta') { const p = this.d.puntos + this.d.enJuego; this.porVuelta.push(Math.round(p - this.p0)); this.p0 = p; }
    // (en la meta, el combo que está en marcha se apunta: ya contaba en la última vuelta)
    if (ev.type === 'meta') this.d.fin();
  }
  _ev(tipo, x) {
    const t = this.s.race.t;
    if (tipo === 'enlace' || tipo === 'mult') {
      const m = x.mult;
      this.sonido([[0, 76 + Math.min(12, m), 0.07, 0.18], [0.05, 83 + Math.min(12, m), 0.1, 0.16, 'campana', 0.3]]);
      if (m === 3 || m === 5 || m === 8 || m === 10) this.cartel(m === 10 ? '¡Combo ×10!' : 'Combo ×' + m, m >= 8 ? 'enorme' : 'combo');
    } else if (tipo === 'gran') this.cartel('¡Gran derrape!', 'gran');
    else if (tipo === 'enorme') this.cartel('¡Derrape enorme!', 'enorme');
    else if (tipo === 'eterno') this.cartel('¡Derrape eterno!', 'gran');
    else if (tipo === 'cruzado') this.cartel('¡Todo cruzado!', 'combo');
    else if (tipo === 'muro' && t - this.ultimoAviso > 1.2) { this.ultimoAviso = t; this.cartel('Rozando el muro ×1,5', 'muro'); }
    else if (tipo === 'rival' && t - this.ultimoAviso > 1.2) { this.ultimoAviso = t; this.cartel('Puerta con puerta ×1,5', 'muro'); }
    else if (tipo === 'banca') {
      this.cartel('+' + fmt(x.puntos), 'bien', { sub: x.mult > 1 ? '×' + x.mult : '' });
      this.sonido(x.puntos > 5000 ? [[0, 79, 0.08, 0.2], [0.06, 84, 0.08, 0.2], [0.12, 91, 0.25, 0.22, 'campana', 0.4]] : [[0, 84, 0.12, 0.18, 'campana', 0.3]]);
      // una medalla nueva en plena prueba
      const n = medallaDerrape(this.d.puntos, this.umbrales), a = medallaDerrape(this.d.puntos - x.puntos, this.umbrales);
      if (n > a) this.cartel('Medalla de ' + NOMBRES_MEDALLA[n].toLowerCase(), 'medalla', { sub: fmt(this.umbrales[n]) + ' puntos', medalla: n });
    } else if (tipo === 'pierde') {
      if (x.puntos > 60) this.cartel(x.motivo === 'trompo' ? 'Trompo · combo perdido' : 'Golpe · combo perdido', 'pierde', { sub: '−' + fmt(x.puntos) });
      this.sonido([[0, 64, 0.12, 0.16, 'zumbido', 0.15], [0.12, 58, 0.22, 0.16, 'zumbido', 0.15]]);
    }
  }
  pinta(h, e) {
    const d = this.d, U = this.umbrales;
    e.puntos = d.puntos; e.enJuego = d.enJuego; e.mult = d.combo ? d.mult : 1; e.barra = d.combo ? d.barra : 0; e.combo = d.combo;
    e.derrapando = d.derrapando; e.angulo = d.angulo; e.cerca = d.cercaMuro || d.cercaRival;
    const total = d.puntos + d.enJuego, m = medallaDerrape(total, U);
    e.medalla = m; e.objetivo = m < 4 ? U[m + 1] : 0; e.objetivoN = m < 4 ? m + 1 : 0; e.desde = m ? U[m] : 0;
    e.mejor = this.mejor; e.total = total;
    e.vuelta = h.vuelta; e.vueltas = h.vueltas;
  }
  cierra(r) {
    const s = this.s, d = this.d, T = s.track;
    if (!d.acabado) d.fin();
    const puntos = Math.round(d.puntos), medalla = medallaDerrape(puntos, this.umbrales);
    const fin = !!s.me.finished;
    const m = fin ? marcas.derrape(T.id, { puntos, coche: s.spec.id, medalla, combo: d.mejorCombo }) : { record: false, antes: this.mejor, medalla, medallaAntes: 0, nueva: false };
    // la tabla: solo, o con los rivales simulados de la copa
    const yo = { nombre: s.me.name, coche: s.spec.id, color: s.me.color, total: puntos, puntos, mejor: null, yo: true, abandono: !fin };
    const riv = rivalesSimulados(s.o, (ritmo, u) => {
      // del bronce (ritmo 0,86) al platino (ritmo 1), con un ±6 % de suerte
      const k = Math.max(0, Math.min(1, (ritmo - 0.86) / 0.14)), U = this.umbrales;
      return Math.round((U[1] + (U[4] - U[1]) * k) * (0.94 + 0.12 * u) / 10) * 10;
    }).map((x) => ({ nombre: x.nombre, coche: x.coche, color: x.color, total: x.valor, puntos: x.valor, mejor: null, yo: false, abandono: false }));
    const tabla = [yo, ...riv].sort((a, b) => (a.abandono ? 1 : 0) - (b.abandono ? 1 : 0) || b.puntos - a.puntos);
    return {
      solo: true, tabla, puesto: tabla.indexOf(yo) + 1, de: tabla.length,
      modoRes: { tipo: 'derrape', puntos, medalla, umbrales: this.umbrales, record: m.record, antes: m.antes, medallaNueva: m.nueva && medalla > 0, medallaAntes: m.medallaAntes || 0,
        combo: d.mejorCombo, banco: d.mejorBanco, combos: d.combos, perdidos: d.perdidos, tiempo: Math.round(d.tTotal * 10) / 10, metros: Math.round(d.metros), derrapeMax: Math.round(d.derrapeMax * 10) / 10,
        porVuelta: this.porVuelta.slice(), acabado: fin },
    };
  }
}
