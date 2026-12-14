// HUD de carrera: velocímetro y cuentarrevoluciones, cronómetro, delta, sectores, puesto, minimapa, semáforo,
// carteles de parcial y avisos, y los mandos táctiles.
// frame() se llama cada fotograma: solo toca el DOM cuando cambia lo que se ve, y el cuentarrevoluciones y el
// minimapa se pintan en dos <canvas> pequeños (sin crear nodos ni medir el documento).
import { h, tiempo, delta, parcial as fParcial, hex, clamp } from './dom.js';
import { icono } from './iconos.js';
import { geometria } from './trazado.js';

const TAU = Math.PI * 2, G = Math.PI / 180;
const A0 = 150 * G, BARRIDO = 240 * G;          // el arco del cuentarrevoluciones: de abajo a la izquierda a abajo a la derecha
const AMBAR = '#f2b33d', BLANCO = '#f1ede4', ROJO = '#ff3b2e', VERDE = '#3ddc84', AZUL = '#19c8ff';
const NSEG = 20;                                 // segmentos del anillo de nitro
const texto = (t = '') => document.createTextNode(t);

export class HUD {
  constructor(ui, capa) {
    this.ui = ui; this.capa = capa;
    this.montado = false; this.visible = false; this.datos = null;
    this.c = {};                      // lo último pintado, para no repetir
    this.n = 0;                       // contador de fotogramas
    this._relojes = {};
    addEventListener('resize', () => { if (this.montado) this._medir(); });
  }

  // ------------------------------------------------------------ montaje
  montar(d) {
    this.datos = d;
    const st = this.ui.settings;
    const modo = d.modo || 'contrarreloj';
    this.carrera = modo !== 'contrarreloj';
    this.mph = !!st && st.get('unidades') === 'mph';
    this.verMapa = !st || st.get('minimapa') !== false;
    this.giro = !!st && !!st.get('minimapaGiro');
    const cs = (d.pista && d.pista.controles) || [];
    this.nSec = Math.max(1, cs.filter((c, i) => i > 0 && c.sector).length + 1);
    this.geo = d.pista && d.pista.linea ? geometria(d.pista, 2) : null;
    this.ruta = null;
    if (this.geo && typeof Path2D === 'function') {
      const p = new Path2D(), g = this.geo.pts;
      for (let i = 0; i < g.length; i += 2) { if (i) p.lineTo(g[i], g[i + 1]); else p.moveTo(g[i], g[i + 1]); }
      if (this.geo.cerrado) p.closePath();
      this.ruta = p;
    }

    const T = (cls, etiqueta, valor = '') => { const n = texto(valor); return { el: h('div.' + cls, h('small', etiqueta), h('b', n)), n }; };
    this.tPos = texto('1'); this.tDe = texto('/1');
    this.tVta = texto('1'); this.tVtas = texto('/1');
    this.tCrono = texto('0:00.000'); this.tDelta = texto('');
    this.tVel = texto('0'); this.tMar = texto('N'); this.tUni = texto(this.mph ? 'mph' : 'km/h');
    const mejor = T('h-t', 'Mejor', '-:--.---'), ultima = T('h-t', 'Última', '-:--.---'), total = T('h-t.h-total', 'Carrera', '0:00.0');
    this.tMejor = mejor.n; this.tUltima = ultima.n; this.tTotal = total.n;
    this.elDelta = h('div.h-delta', this.tDelta);
    this.chips = Array.from({ length: this.nSec }, (_, i) => h('i', 'S' + (i + 1)));
    this.elPos = h('div.h-pos', h('small', 'Puesto'), h('div', h('b', this.tPos), h('i', this.tDe)));
    this.elVta = h('div.h-vta', h('small', 'Vuelta'), h('div', h('b', this.tVta), h('i', this.tVtas)));
    this.cvVel = h('canvas'); this.cvMapa = h('canvas');
    this.elMar = h('b.h-marcha', this.tMar);
    this.elNitro = h('div.h-nitro', icono('rayo'), h('span', 'Nitro'));
    this.elRebufo = h('div.h-rebufo', h('i'), h('i'), h('i'), h('span', 'Rebufo'));
    // derrape: cartel en el mismo sitio (tiene preferencia), con los metros que lleva cruzado el coche
    this.tDerrape = document.createTextNode('0');
    this.elDerrape = h('div.h-rebufo.h-derrape', h('span', 'Derrape'), h('b', this.tDerrape), h('small', 'm'));
    this.elVel = h('div.h-vel', this.cvVel, h('div.h-kmh', h('b', this.tVel), h('small', this.tUni)), this.elMar, this.elNitro, this.elRebufo, this.elDerrape);
    this.elMapa = h('div.h-mapa', this.cvMapa);
    // semáforo, cartel de parcial, aviso y dirección contraria
    this.elSem = h('div.h-sem', h('div.sem-luces', h('i'), h('i'), h('i')), h('b.sem-n'));
    this.pEt = texto(''); this.pT = texto(''); this.pD = texto('');
    this.elParcial = h('div.h-parcial', h('small', this.pEt), h('b', this.pT), h('i', this.pD));
    this.tAviso = texto('');
    this.elAviso = h('div.h-aviso', h('span', this.tAviso));
    this.elContra = h('div.h-contra', icono('x'), h('span', 'Dirección contraria'));

    const raiz = h('div.hud', { dataset: { modo } },
      h('div.h-tl', this.carrera ? this.elPos : null, this.elVta),
      h('div.h-tc', h('div.h-crono', this.tCrono), this.elDelta, h('div.h-sec', this.chips)),
      h('div.h-tr', mejor.el, ultima.el, this.carrera ? total.el : null),
      this.elMapa,
      this.elVel,
      h('div.h-centro', this.elSem, this.elParcial, this.elAviso, this.elContra));
    if (this.raiz) this.raiz.remove();
    this.raiz = raiz;
    this.capa.insertBefore(raiz, this.capa.firstChild);
    if (this.ui.tactil) this._tactil();
    this.elMapa.classList.toggle('no', !this.verMapa || !this.ruta);
    this.elMapa.classList.toggle('giro', this.giro);
    this.montado = true;
    this.c = {};
    this.fondoVel = null;
    this._medir();
    this._pintaVel(0, 7000, 0, 0, -1, false);
  }
  // ¿son los datos de la sesión que ya está montada? (el juego los repite al volver de la pausa)
  mismaSesion(d) {
    const a = this.datos;
    return !!a && !!d && a.pista === d.pista && a.modo === d.modo && a.coche === d.coche && a.circuito === d.circuito;
  }
  // mandos táctiles: se crean una sola vez y se enlazan con input.bindTouch
  _tactil() {
    if (this.elTactil) return;
    const b = (ctl, ico, cls, etiqueta) => h('div.tc.' + cls, { 'data-ctl': ctl, 'aria-label': etiqueta }, icono(ico), cls.includes('tc-txt') ? h('span', etiqueta) : null);
    this.elTcNitro = b('nitro', 'rayo', 'tc-nitro.tc-txt', 'Nitro');
    const pausa = h('div.tc.tc-mini', { 'aria-label': 'Pausa' }, icono('pausa'));
    pausa.addEventListener('pointerdown', (e) => { e.preventDefault(); this.ui.pedirPausa(); });
    this.elTactil = h('div.tactil',
      h('div.tc-izq', b('left', 'izq', 'tc-dir', 'Izquierda'), b('right', 'der', 'tc-dir', 'Derecha')),
      h('div.tc-der', b('hand', 'frenomano', 'tc-mano', 'Derrape'), this.elTcNitro, b('brake', 'abajo', 'tc-freno.tc-txt', 'Freno'), b('gas', 'arriba', 'tc-gas.tc-txt', 'Gas')),
      h('div.tc-arr', b('reset', 'reiniciar', 'tc-mini', 'Volver a la pista'), b('camera', 'camara', 'tc-mini', 'Cámara'), pausa));
    this.capa.appendChild(this.elTactil);
    const inp = this.ui.input;
    if (inp && inp.bindTouch) inp.bindTouch(this.elTactil);
    this._ajusteTactil();
  }
  _ajusteTactil() {
    const st = this.ui.settings;
    if (!this.elTactil || !st) return;
    this.elTactil.classList.toggle('autogas', !!st.get('autoGas'));
    this.elTactil.classList.toggle('inclinar', !!st.get('inclinar'));
  }
  alTactil() { if (this.montado) { this._tactil(); this._medir(); } }
  alAjuste(k, v) {
    if (k === 'autoGas' || k === 'inclinar') this._ajusteTactil();
    if (!this.montado) return;
    if (k === 'unidades') { this.mph = v === 'mph'; this.tUni.data = this.mph ? 'mph' : 'km/h'; this.c.v = -1; }
    else if (k === 'minimapa') { this.verMapa = v !== false; this.elMapa.classList.toggle('no', !this.verMapa || !this.ruta); }
    else if (k === 'minimapaGiro') { this.giro = !!v; this.elMapa.classList.toggle('giro', this.giro); this._medir(); }
  }
  mostrar() { this.visible = true; this.capa.classList.add('ver'); this.capa.classList.remove('pausa'); this._medir(); }
  ocultar() { this.visible = false; this.capa.classList.remove('ver', 'pausa'); this.cuenta(-1); }
  pausar(si) { this.capa.classList.toggle('pausa', !!si); }
  // deja el HUD como al empezar (al reiniciar la carrera)
  reiniciar() {
    if (!this.montado) return;
    for (const c of this.chips) c.className = '';
    this.elParcial.classList.remove('ver'); this.elAviso.classList.remove('ver'); this.elContra.classList.remove('ver');
    this.cuenta(-1);
    this.c = {};
  }

  // tamaño real de los lienzos (según el CSS y la densidad de la pantalla)
  _medir() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    for (const cv of [this.cvVel, this.cvMapa]) {
      const w = Math.round(cv.clientWidth * dpr), a = Math.round(cv.clientHeight * dpr);
      if (w && a && (cv.width !== w || cv.height !== a)) { cv.width = w; cv.height = a; }
    }
    this.fondoVel = null; this.c.rpm = -1; this.c.mapa = '';
  }

  // ------------------------------------------------------------ cada fotograma
  frame(s) {
    if (!this.montado || !this.visible || !s) return;
    const c = this.c;
    this.n++;
    let v = Math.abs(s.kmh || 0); if (this.mph) v *= 0.621371; v = Math.round(v);
    if (v !== c.v) { c.v = v; this.tVel.data = v; }
    if (!!s.dentro !== c.dentro) { c.dentro = !!s.dentro; this.raiz.classList.toggle('dentro', c.dentro); }      // vista interior: el coche ya trae sus relojes
    if (s.marcha !== c.m) { c.m = s.marcha; this.tMar.data = s.marcha; this.elMar.classList.toggle('atras', s.marcha === 'R'); }
    const t = Math.max(0, s.t | 0);
    if (t !== c.t) { c.t = t; this.tCrono.data = tiempo(t); }
    if (s.mejor !== c.mejor) { c.mejor = s.mejor; this.tMejor.data = tiempo(s.mejor); }
    if (s.ultima !== c.ultima) { c.ultima = s.ultima; this.tUltima.data = tiempo(s.ultima); }
    if (s.vuelta !== c.vuelta || s.vueltas !== c.vueltas) {
      c.vuelta = s.vuelta; c.vueltas = s.vueltas;
      this.tVta.data = Math.min(s.vuelta, s.vueltas || s.vuelta); this.tVtas.data = s.vueltas ? '/' + s.vueltas : '';
      this.elVta.classList.toggle('final', s.vueltas > 1 && s.vuelta >= s.vueltas);
    }
    if (this.carrera) {
      if (s.puesto !== c.puesto || s.de !== c.de) {
        const sube = c.puesto != null && s.puesto < c.puesto;
        c.puesto = s.puesto; c.de = s.de;
        this.tPos.data = s.puesto; this.tDe.data = '/' + s.de;
        if (sube) { this.elPos.classList.remove('sube'); void this.elPos.offsetWidth; this.elPos.classList.add('sube'); }
      }
      const dec = (s.total / 100) | 0;
      if (dec !== c.total) { c.total = dec; const ms = dec * 100, m = (ms / 60000) | 0, sg = ((ms / 1000) | 0) % 60; this.tTotal.data = m + ':' + (sg < 10 ? '0' : '') + sg + '.' + (dec % 10); }
    }
    // delta en vivo (centésimas)
    const dl = s.delta == null ? null : Math.round(s.delta / 10);
    if (dl !== c.delta) {
      const antes = c.delta; c.delta = dl;
      if (dl == null) this.elDelta.className = 'h-delta';
      else {
        this.tDelta.data = delta(dl * 10, 2);
        if (antes == null || (antes <= 0) !== (dl <= 0)) this.elDelta.className = 'h-delta ver ' + (dl <= 0 ? 'bien' : 'mal');
      }
    }
    if (s.sector !== c.sector) {
      if (this.chips[c.sector]) this.chips[c.sector].classList.remove('act');
      c.sector = s.sector;
      if (this.chips[s.sector]) this.chips[s.sector].classList.add('act');
    }
    const contra = !!s.contramano;
    if (contra !== c.contra) { c.contra = contra; this.elContra.classList.toggle('ver', contra); }
    // cuentarrevoluciones (solo si cambia lo que se vería)
    const rl = s.redline || 7000;
    const rq = Math.round((s.rpm || 0) / 20), gq = Math.round((s.gas || 0) * 24), fq = Math.round((s.freno || 0) * 24);
    // nitro: sin dato no se enseña; con dato, anillo segmentado y brillo azul mientras se gasta
    const nq = s.nitro == null ? -1 : Math.round(clamp(s.nitro, 0, 1) * NSEG * 2), non = !!s.nitroOn && nq >= 0;
    if (non !== c.non || (nq < 0) !== c.sinNitro) {
      c.non = non; c.sinNitro = nq < 0;
      this.elVel.classList.toggle('nitro', non); this.elVel.classList.toggle('con-nitro', nq >= 0);
      if (this.elTactil) this.elTactil.classList.toggle('con-nitro', nq >= 0);
    }
    // rebufo (0..1): cartel con tres barras sobre el velocímetro mientras vas a rueda de otro coche
    const dm = s.derrape > 4 ? Math.round(s.derrape) : 0;
    if (dm !== (c.derrape || 0)) { c.derrape = dm; this.elDerrape.classList.toggle('ver', dm > 0); if (dm) this.tDerrape.data = dm; }
    const rb = dm ? 0 : s.rebufo > 0.04 ? 1 + Math.min(2, Math.floor(s.rebufo * 3)) : 0;
    if (rb !== (c.rebufo || 0)) { c.rebufo = rb; this.elRebufo.classList.toggle('ver', rb > 0); if (rb) this.elRebufo.dataset.n = rb; }
    if (nq >= 0) { const hay = nq > 0; if (hay !== c.hayNitro) { c.hayNitro = hay; this.elNitro.classList.toggle('vacio', !hay); if (this.elTcNitro) this.elTcNitro.classList.toggle('vacio', !hay); } }
    if (rq !== c.rpm || gq !== c.gas || fq !== c.freno || rl !== c.rl || nq !== c.nitro || non) {
      c.rpm = rq; c.gas = gq; c.freno = fq; c.rl = rl; c.nitro = nq;
      this._pintaVel(s.rpm || 0, rl, s.gas || 0, s.freno || 0, nq < 0 ? -1 : s.nitro, non);
    }
    if (this.verMapa && this.ruta && (this.giro || (this.n & 1))) this._pintaMapa(s.coches);
  }

  // fondo fijo del cuentarrevoluciones: placa, carril, marcas, números y zona roja
  _fondoVel(S, rl) {
    const cv = document.createElement('canvas'); cv.width = cv.height = S;
    const x = cv.getContext('2d'), cx = S / 2, cy = S / 2, R = S * 0.36, w = S * 0.072;
    const max = Math.ceil((rl + 300) / 1000) * 1000;
    const ang = (r) => A0 + BARRIDO * clamp(r / max, 0, 1);
    // placa oscura para que se lea sobre cualquier fondo
    const g = x.createRadialGradient(cx, cy, R * 0.2, cx, cy, S * 0.5);
    g.addColorStop(0, 'rgba(7,8,10,.84)'); g.addColorStop(0.72, 'rgba(7,8,10,.62)'); g.addColorStop(1, 'rgba(7,8,10,0)');
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, S * 0.5, 0, TAU); x.fill();
    x.lineCap = 'butt';
    x.strokeStyle = 'rgba(255,255,255,.11)'; x.lineWidth = w;
    x.beginPath(); x.arc(cx, cy, R, A0, A0 + BARRIDO); x.stroke();
    x.strokeStyle = 'rgba(255,59,46,.42)';
    x.beginPath(); x.arc(cx, cy, R, ang(rl * 0.955), A0 + BARRIDO); x.stroke();
    // filo interior
    x.strokeStyle = 'rgba(241,237,228,.2)'; x.lineWidth = Math.max(1, S * 0.004);
    x.beginPath(); x.arc(cx, cy, R - w / 2 - S * 0.008, A0, A0 + BARRIDO); x.stroke();
    // marcas cada 500 y números cada 1000
    x.textAlign = 'center'; x.textBaseline = 'middle';
    // la misma familia que los títulos de la hoja de estilos (leída de la página: así el lienzo y el HTML piden la misma letra al sistema)
    if (!this.letra) {
      this.letra = getComputedStyle(this.elMar).fontFamily || 'sans-serif';
      // si la letra aún no estaba lista para el lienzo, se repinta la esfera cuando lo esté
      try { document.fonts.load('italic 700 20px ' + this.letra).then(() => { this.fondoVel = null; this.c.rpm = -1; }); } catch (_) {}
    }
    x.font = 'italic 700 condensed ' + Math.round(S * 0.044) + 'px ' + this.letra;
    for (let r = 0; r <= max; r += 500) {
      const a = ang(r), mil = r % 1000 === 0, rojo = r >= rl * 0.955;
      const r0 = R - w / 2 - S * 0.014, r1 = r0 - (mil ? S * 0.026 : S * 0.014);
      x.strokeStyle = rojo ? ROJO : mil ? 'rgba(241,237,228,.85)' : 'rgba(241,237,228,.38)'; x.lineWidth = mil ? Math.max(1.5, S * 0.007) : Math.max(1, S * 0.004);
      x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); x.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1); x.stroke();
      if (mil) { x.fillStyle = rojo ? ROJO : 'rgba(241,237,228,.6)'; x.fillText(String(r / 1000), cx + Math.cos(a) * (r1 - S * 0.03), cy + Math.sin(a) * (r1 - S * 0.03)); }
    }
    // carriles de los pedales, en el hueco de abajo
    x.lineWidth = S * 0.02; x.lineCap = 'round'; x.strokeStyle = 'rgba(255,255,255,.13)';
    x.beginPath(); x.arc(cx, cy, R, 102 * G, 134 * G); x.stroke();
    x.beginPath(); x.arc(cx, cy, R, 46 * G, 78 * G); x.stroke();
    return { cv, cx, cy, R, w, max, S };
  }
  _pintaVel(rpm, rl, gas, freno, nitro, nitroOn) {
    const cv = this.cvVel, S = cv.width;
    if (!S) return;
    if (!this.fondoVel || this.fondoVel.S !== S || this.fondoVel.rl !== rl) { this.fondoVel = this._fondoVel(S, rl); this.fondoVel.rl = rl; }
    const f = this.fondoVel, x = this._xVel || (this._xVel = cv.getContext('2d'));
    const { cx, cy, R, w, max } = f, ahora = performance.now();
    x.clearRect(0, 0, S, S);
    x.drawImage(f.cv, 0, 0);
    const k = clamp(rpm / max, 0, 1), a = A0 + BARRIDO * k, zona = rpm / rl;
    const color = zona >= 0.955 ? ROJO : zona >= 0.86 ? AMBAR : BLANCO;
    // el arco de revoluciones, con un halo barato (dos trazos anchos translúcidos debajo)
    x.lineCap = 'butt'; x.strokeStyle = color;
    x.globalAlpha = 0.12; x.lineWidth = w * 2.1; x.beginPath(); x.arc(cx, cy, R, A0, a); x.stroke();
    x.globalAlpha = 0.2; x.lineWidth = w * 1.5; x.beginPath(); x.arc(cx, cy, R, A0, a); x.stroke();
    x.globalAlpha = 1; x.lineWidth = w; x.beginPath(); x.arc(cx, cy, R, A0, a); x.stroke();
    // punta de la aguja
    x.strokeStyle = '#fff'; x.lineWidth = Math.max(2, S * 0.012);
    x.beginPath(); x.moveTo(cx + Math.cos(a) * (R - w * 1.05), cy + Math.sin(a) * (R - w * 1.05)); x.lineTo(cx + Math.cos(a) * (R + w * 0.78), cy + Math.sin(a) * (R + w * 0.78)); x.stroke();
    // luces de cambio: se encienden del 78 % al 96 % del corte; al llegar, parpadean todas
    const corte = zona >= 0.965;
    const N = 8, lit = corte ? ((ahora / 70) & 1 ? N : 0) : Math.floor(clamp((zona - 0.78) / 0.18, 0, 1) * N + 1e-6);
    const lw = S * 0.038, lh = S * 0.016, sep = S * 0.011, x0 = cx - (N * lw + (N - 1) * sep) / 2, y0 = cy - R * 0.5;
    for (let i = 0; i < N; i++) {
      const on = i < lit;
      x.fillStyle = !on ? 'rgba(255,255,255,.12)' : corte ? '#fff' : i < 3 ? VERDE : i < 6 ? AMBAR : ROJO;
      x.beginPath(); x.moveTo(x0 + i * (lw + sep) + lh * 0.4, y0); x.lineTo(x0 + i * (lw + sep) + lw + lh * 0.4, y0); x.lineTo(x0 + i * (lw + sep) + lw, y0 + lh); x.lineTo(x0 + i * (lw + sep), y0 + lh); x.closePath(); x.fill();
    }
    // pedales
    x.lineCap = 'round'; x.lineWidth = S * 0.02;
    if (freno > 0.01) { x.strokeStyle = ROJO; x.beginPath(); x.arc(cx, cy, R, 102 * G, (102 + 32 * clamp(freno, 0, 1)) * G); x.stroke(); }
    if (gas > 0.01) { x.strokeStyle = VERDE; x.beginPath(); x.arc(cx, cy, R, (78 - 32 * clamp(gas, 0, 1)) * G, 78 * G); x.stroke(); }
    // anillo de nitro: segmentos por fuera del cuentarrevoluciones; azul eléctrico, y encendido a tope mientras se gasta
    if (nitro >= 0) {
      const Rn = S * 0.452, wn = S * 0.03, paso = BARRIDO / NSEG, hueco = paso * 0.16;
      const llenos = clamp(nitro, 0, 1) * NSEG, late = nitroOn ? 0.75 + 0.25 * Math.sin(ahora / 38) : 1;
      x.lineCap = 'butt';
      if (nitroOn && llenos > 0.05) {
        x.strokeStyle = AZUL; x.globalAlpha = 0.16 * late; x.lineWidth = wn * 3.4;
        x.beginPath(); x.arc(cx, cy, Rn, A0, A0 + paso * llenos); x.stroke();
        x.globalAlpha = 0.3 * late; x.lineWidth = wn * 2;
        x.beginPath(); x.arc(cx, cy, Rn, A0, A0 + paso * llenos); x.stroke();
        x.globalAlpha = 1;
      }
      x.lineWidth = wn;
      for (let i = 0; i < NSEG; i++) {
        const lleno = clamp(llenos - i, 0, 1), a0 = A0 + i * paso + hueco / 2, a1 = A0 + (i + 1) * paso - hueco / 2;
        x.strokeStyle = 'rgba(25,200,255,.16)';
        x.beginPath(); x.arc(cx, cy, Rn, a0, a1); x.stroke();
        if (lleno > 0.02) {
          x.strokeStyle = nitroOn ? '#9aeaff' : AZUL; x.globalAlpha = nitroOn ? late : 0.95;
          x.beginPath(); x.arc(cx, cy, Rn, a0, a0 + (a1 - a0) * lleno); x.stroke();
          x.globalAlpha = 1;
        }
      }
    }
    if (corte) this.c.rpm = -1;                         // para que el parpadeo siga aunque las rpm no cambien
  }

  // minimapa: el circuito entero con el norte arriba, o cerca y girando con el coche
  _pintaMapa(coches) {
    const cv = this.cvMapa, S = cv.width, A = cv.height;
    if (!S || !A) return;
    const x = this._xMapa || (this._xMapa = cv.getContext('2d')), g = this.geo;
    let yo = null;
    if (coches) for (let i = 0; i < coches.length; i++) if (coches[i].yo) { yo = coches[i]; break; }
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, S, A);
    const px = S / 200;                                  // grosor relativo al tamaño del lienzo
    let k, rot = 0, ox, oz, tx, tz;
    if (this.giro && yo) {
      k = (S * 0.5) / 190; rot = -yo.h - Math.PI / 2; ox = yo.x; oz = yo.z; tx = S / 2; tz = A * 0.62;
      x.save();
      x.beginPath(); x.arc(S / 2, A / 2, S / 2 - px, 0, TAU);
      x.fillStyle = 'rgba(9,10,12,.55)'; x.fill();
      x.clip();
    } else {
      const m = 14 * px;
      k = Math.min((S - 2 * m) / Math.max(g.ancho, 1), (A - 2 * m) / Math.max(g.alto, 1)); ox = g.cx; oz = g.cz; tx = S / 2; tz = A / 2;
    }
    x.translate(tx, tz); if (rot) x.rotate(rot); x.scale(k, k); x.translate(-ox, -oz);
    x.lineJoin = 'round'; x.lineCap = 'round';
    x.strokeStyle = 'rgba(6,7,9,.78)'; x.lineWidth = (this.giro ? 13 : 8.5) * px / k; x.stroke(this.ruta);
    x.strokeStyle = 'rgba(241,237,228,.92)'; x.lineWidth = (this.giro ? 7 : 3.4) * px / k; x.stroke(this.ruta);
    // línea de salida
    const c0 = this.datos.pista.controles && this.datos.pista.controles[0];
    if (c0) {
      const l = (this.giro ? 9 : 6.5) * px / k;
      x.strokeStyle = AMBAR; x.lineWidth = (this.giro ? 3.5 : 3) * px / k; x.lineCap = 'butt';
      x.beginPath(); x.moveTo(c0.x + c0.dz * l, c0.z - c0.dx * l); x.lineTo(c0.x - c0.dz * l, c0.z + c0.dx * l); x.stroke();
    }
    // coches: primero los demás, encima el del jugador
    if (coches) {
      const r = (this.giro ? 5.5 : 4.6) * px / k;
      for (let i = 0; i < coches.length; i++) {
        const o = coches[i]; if (o.yo) continue;
        x.beginPath(); x.arc(o.x, o.z, r, 0, TAU);
        if (o.fantasma) { x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 1.6 * px / k; x.fillStyle = 'rgba(9,10,12,.6)'; x.fill(); x.stroke(); }
        else { x.fillStyle = typeof o.color === 'number' ? hex(o.color) : o.color || '#cfd3d8'; x.fill(); x.strokeStyle = 'rgba(6,7,9,.9)'; x.lineWidth = 1.4 * px / k; x.stroke(); }
      }
      if (yo) {
        const q = (this.giro ? 9 : 8) * px / k, ch = Math.cos(yo.h), sh = Math.sin(yo.h);
        x.beginPath();
        x.moveTo(yo.x + ch * q, yo.z + sh * q);
        x.lineTo(yo.x - ch * q * 0.7 - sh * q * 0.72, yo.z - sh * q * 0.7 + ch * q * 0.72);
        x.lineTo(yo.x - ch * q * 0.3, yo.z - sh * q * 0.3);
        x.lineTo(yo.x - ch * q * 0.7 + sh * q * 0.72, yo.z - sh * q * 0.7 - ch * q * 0.72);
        x.closePath();
        x.fillStyle = AMBAR; x.fill(); x.strokeStyle = 'rgba(6,7,9,.95)'; x.lineWidth = 1.6 * px / k; x.lineJoin = 'round'; x.stroke();
      }
    }
    if (this.giro && yo) {
      x.restore();
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.strokeStyle = 'rgba(241,237,228,.28)'; x.lineWidth = 2 * px;
      x.beginPath(); x.arc(S / 2, A / 2, S / 2 - 2 * px, 0, TAU); x.stroke();
    }
  }

  // ------------------------------------------------------------ carteles
  // semáforo de salida: 3, 2, 1, 0 (¡YA!); -1 lo quita
  cuenta(n) {
    const el = this.elSem;
    if (!el) return;
    clearTimeout(this._relojes.sem);
    if (n == null || n < 0) { el.className = 'h-sem'; return; }
    const num = el.lastChild;
    el.className = 'h-sem ver n' + n + (n === 0 ? ' ya' : '');
    num.textContent = n === 0 ? '¡YA!' : String(n);
    num.classList.remove('pum'); void num.offsetWidth; num.classList.add('pum');
    if (n === 0) this._relojes.sem = setTimeout(() => { el.className = 'h-sem'; }, 1200);
  }
  // tiempo parcial al pasar un sector o cerrar la vuelta
  parcial(p) {
    if (!this.montado || !p) return;
    const tipo = p.tipo || 'neutro';
    const vuelta = p.vuelta === true || p.sector == null || p.sector === 'vuelta';
    const i = vuelta ? this.nSec - 1 : +p.sector;
    if (i === 0) for (const c of this.chips) c.classList.remove('record', 'mejor', 'peor', 'neutro');
    const chip = this.chips[i];
    if (chip && !(vuelta && p.sector == null && chip.classList.length > 1)) { chip.classList.remove('record', 'mejor', 'peor', 'neutro'); chip.classList.add(tipo); }
    this.pEt.data = vuelta ? 'Vuelta' : 'Sector ' + (i + 1);
    this.pT.data = vuelta ? tiempo(p.ms) : fParcial(p.ms);
    this.pD.data = p.delta == null ? '' : delta(p.delta);
    const el = this.elParcial;
    el.className = 'h-parcial';
    void el.offsetWidth;
    el.className = 'h-parcial ver ' + tipo + (vuelta ? ' vuelta' : '');
    clearTimeout(this._relojes.parcial);
    this._relojes.parcial = setTimeout(() => el.classList.remove('ver'), vuelta ? 4200 : 3000);
  }
  // mensaje breve: 'info' | 'record' | 'mal'
  aviso(t, tipo = 'info') {
    if (!this.montado) return;
    const el = this.elAviso;
    this.tAviso.data = t;
    el.className = 'h-aviso';
    void el.offsetWidth;
    el.className = 'h-aviso ver ' + tipo;
    clearTimeout(this._relojes.aviso);
    this._relojes.aviso = setTimeout(() => el.classList.remove('ver'), 2600);
  }
}
