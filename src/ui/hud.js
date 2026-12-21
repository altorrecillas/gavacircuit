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
// los nombres largos, abreviados como en los rótulos (Carrer → C., Avinguda → Av., …)
const ABREV = [[/^Carrer /, 'C. '], [/^Avinguda /, 'Av. '], [/^Passeig /, 'Pg. '], [/^Plaça /, 'Pl. '], [/^Carretera /, 'Ctra. '],
  [/^Passatge /, 'Ptge. '], [/^Rambla /, 'Rbla. '], [/^Ronda /, 'Rda. '], [/^Travessera /, 'Trav. '], [/^Autovia /, 'Autov. ']];
const abrevia = (n, max) => (n.length > max ? ABREV.reduce((t, [re, r]) => t.replace(re, r), n) : n);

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
    // Gavà abierta (game/libre.js): sin circuito; el minimapa, siempre cerca y girando, con lo suyo encima (d.capaMapa)
    this.libre = modo === 'libre' ? d.libre || true : null;
    if (this.libre) this.giro = true;
    const cs = (d.pista && d.pista.controles) || [];
    this.nSec = Math.max(1, cs.filter((c, i) => i > 0 && c.sector).length + 1);
    this.geo = d.pista && d.pista.linea ? geometria(d.pista, 2) : null;
    // el plano de la ciudad bajo el minimapa (world/townMap.js), y la calle y el barrio por donde se va
    this.plano = d.plano && typeof Path2D === 'function' ? d.plano : null;
    this.radio = 0; this._fondoKey = ''; this._cR = null; this._coches = null; this.calle = null; this._cand = null; this._nCand = 0; this.pueblo = '';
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
    this.cvVel = h('canvas'); this.cvMapa = h('canvas'); this._xVel = this._xMapa = null;      // (lienzos nuevos: sus contextos también)
    this.elMar = h('b.h-marcha', this.tMar);
    this.elNitro = h('div.h-nitro', icono('rayo'), h('span', 'Nitro'));
    this.elRebufo = h('div.h-rebufo', h('i'), h('i'), h('i'), h('span', 'Rebufo'));
    // derrape: cartel en el mismo sitio (tiene preferencia), con los metros que lleva cruzado el coche
    this.tDerrape = document.createTextNode('0');
    this.elDerrape = h('div.h-rebufo.h-derrape', h('span', 'Derrape'), h('b', this.tDerrape), h('small', 'm'));
    this.elVel = h('div.h-vel', this.cvVel, h('div.h-kmh', h('b', this.tVel), h('small', this.tUni)), this.elMar, this.elNitro, this.elRebufo, this.elDerrape);
    this.tCalle = texto(''); this.tZona = texto('');
    this.elCalle = h('div.h-calle', h('b', this.tCalle), h('small', this.tZona));
    this.elMapa = h('div.h-mapa', this.cvMapa, this.plano ? this.elCalle : null);
    // semáforo, cartel de parcial, aviso y dirección contraria
    this.elSem = h('div.h-sem', h('div.sem-luces', h('i'), h('i'), h('i')), h('b.sem-n'));
    this.pEt = texto(''); this.pT = texto(''); this.pD = texto('');
    this.elParcial = h('div.h-parcial', h('small', this.pEt), h('b', this.pT), h('i', this.pD));
    this.tAviso = texto('');
    this.elAviso = h('div.h-aviso', h('span', this.tAviso));
    this.elContra = h('div.h-contra', icono('x'), h('span', 'Dirección contraria'));

    this.elTl = h('div.h-tl', this.carrera ? this.elPos : null, this.elVta);
    this.elCentro = h('div.h-centro', this.elSem, this.elParcial, this.elAviso, this.elContra);
    const raiz = h('div.hud', { dataset: { modo } },
      this.elTl,
      h('div.h-tc', h('div.h-crono', this.tCrono), this.elDelta, h('div.h-sec', this.chips)),
      h('div.h-tr', mejor.el, ultima.el, this.carrera ? total.el : null),
      this.elMapa,
      this.elVel,
      this.elCentro);
    if (this.raiz) this.raiz.remove();
    this.raiz = raiz;
    this.capa.insertBefore(raiz, this.capa.firstChild);
    if (this.ui.tactil) this._tactil();
    this._colocaVel();
    this.elMapa.classList.toggle('no', !this.verMapa || !(this.ruta || this.libre));
    this.elMapa.classList.toggle('giro', this.giro);
    this.elMapa.classList.toggle('plano', !!this.plano);
    this.montado = true;
    this.c = {};
    this.fondoVel = null;
    this._medir();
    this._pintaVel(0, 7000, 0, 0, -1, false);
  }
  // ¿son los datos de la sesión que ya está montada? (el juego los repite al volver de la pausa)
  mismaSesion(d) {
    const a = this.datos;
    return !!a && !!d && a.pista === d.pista && a.modo === d.modo && a.coche === d.coche && a.circuito === d.circuito && a.libre === d.libre;
  }
  // mandos táctiles: se crean una sola vez y se enlazan con input.bindTouch
  _tactil() {
    if (this.elTactil) return;
    const b = (ctl, ico, cls, etiqueta) => h('div.tc.' + cls, { 'data-ctl': ctl, 'aria-label': etiqueta }, icono(ico), cls.includes('tc-txt') ? h('span', etiqueta) : null);
    this.elTcNitro = b('nitro', 'rayo', 'tc-nitro.tc-txt', 'Nitro');
    const pausa = h('div.tc.tc-mini', { 'aria-label': 'Pausa' }, icono('pausa'));
    pausa.addEventListener('pointerdown', (e) => { e.preventDefault(); this.ui.pedirPausa(); });
    // girar: se desliza el dedo a izquierda o derecha en cualquier sitio que no sea un botón (game/input.js, DEDO).
    // La zona ocupa toda la pantalla por debajo de los botones y no se ve
    this.elZona = h('div.tc-zona', { 'data-desliza': true });
    this.elTactil = h('div.tactil', this.elZona,
      h('div.tc-der', b('hand', 'frenomano', 'tc-mano', 'Derrape'), this.elTcNitro, b('brake', 'abajo', 'tc-freno.tc-txt', 'Freno'), b('gas', 'arriba', 'tc-gas.tc-txt', 'Gas')),
      h('div.tc-arr', b('reset', 'reiniciar', 'tc-mini', 'Volver a la pista'), b('camera', 'camara', 'tc-mini', 'Cámara'), pausa));
    this.capa.appendChild(this.elTactil);
    const inp = this.ui.input;
    if (inp && inp.bindTouch) inp.bindTouch(this.elTactil);
    this._ajusteTactil();
  }
  // en el móvil y la tableta el velocímetro va arriba, al lado de las vueltas (abajo queda sitio para el pulgar que
  // desliza para girar); en el ordenador, abajo a la derecha
  _colocaVel() {
    if (!this.elVel || !this.elTl || !this.raiz) return;
    if (this.ui.tactil) { if (this.elVel.parentNode !== this.elTl) this.elTl.appendChild(this.elVel); }
    else if (this.elVel.parentNode !== this.raiz) this.raiz.insertBefore(this.elVel, this.elCentro);
  }
  _ajusteTactil() {
    const st = this.ui.settings;
    if (!this.elTactil || !st) return;
    this.elTactil.classList.toggle('autogas', !!st.get('autoGas'));
    this.elTactil.classList.toggle('inclinar', !!st.get('inclinar'));
  }
  alTactil() { if (this.montado) { this._tactil(); this._colocaVel(); this._medir(); } }
  // Con la pantalla de carga aún delante (main.js, play): el HUD montado sin verse y el plano del minimapa hecho
  // alrededor de la salida (yo: { x, z, h }). Si no, el plano se construía en los primeros fotogramas de la previa:
  // unos 0,2 s con el procesador de un móvil (tools/test/arranque.mjs). ui.show('hud', d) con estos mismos datos ya no
  // lo vuelve a montar (ui.js)
  async prepara(d, yo) {
    this.montar(d);
    this._preparado = d;
    if (!this.plano) return;
    const coches = yo ? [{ yo: true, x: yo.x, z: yo.z, h: yo.h || 0 }] : null, t0 = performance.now();
    this._msPlano = 12;
    try {
      for (;;) {
        this._pintaMapa(coches, 0);
        if (!this._faltaPlano || performance.now() - t0 > 5000) break;
        await new Promise((r) => setTimeout(r, 0));
      }
    } finally { this._msPlano = 0; }
  }
  alAjuste(k, v) {
    if (k === 'autoGas' || k === 'inclinar') this._ajusteTactil();
    if (!this.montado) return;
    if (k === 'unidades') { this.mph = v === 'mph'; this.tUni.data = this.mph ? 'mph' : 'km/h'; this.c.v = -1; }
    else if (k === 'minimapa') { this.verMapa = v !== false; this.elMapa.classList.toggle('no', !this.verMapa || !(this.ruta || this.libre)); }
    else if (k === 'minimapaGiro') { this.giro = !!v || !!this.libre; this.elMapa.classList.toggle('giro', this.giro); this._medir(); }
  }
  mostrar() { this.visible = true; this.capa.classList.add('ver'); this.capa.classList.remove('pausa'); this._medir(); }
  ocultar() { this.visible = false; this.capa.classList.remove('ver', 'pausa'); this.cuenta(-1); if (this.ui.input && this.ui.input.sueltaDedo) this.ui.input.sueltaDedo(); }
  pausar(si) { this.capa.classList.toggle('pausa', !!si); if (si && this.ui.input && this.ui.input.sueltaDedo) this.ui.input.sueltaDedo(); }
  // deja el HUD como al empezar (al reiniciar la carrera)
  reiniciar() {
    if (!this.montado) return;
    for (const c of this.chips) c.className = '';
    this.elParcial.classList.remove('ver'); this.elAviso.classList.remove('ver'); this.elContra.classList.remove('ver'); this.raiz.classList.remove('contra');
    this.cuenta(-1);
    this.c = {};
  }

  // tamaño real de los lienzos (según el CSS y la densidad de la pantalla)
  _medir() {
    this._fondoKey = '';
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
    // (en el móvil el cartel va bajo el cronómetro, donde la diferencia con la mejor vuelta, que yendo al revés no sirve)
    if (contra !== c.contra) { c.contra = contra; this.elContra.classList.toggle('ver', contra); this.raiz.classList.toggle('contra', contra); }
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
    if (this.verMapa && (this.ruta || this.libre) && (this.giro || (this.n & 1))) this._pintaMapa(s.coches, s.kmh);
    if (this.plano && this.verMapa && this.n % 15 === 7) this._calle(s.coches);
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

  // minimapa: el circuito entero con el norte arriba, o cerca y girando con el coche (más cerca cuanto más despacio,
  // como un navegador). Debajo, el plano de Gavà: manzanas, calles, parques, el mar y los nombres de los barrios
  _pintaMapa(coches, kmh = 0) {
    const cv = this.cvMapa, S = cv.width, A = cv.height;
    if (!S || !A) return;
    const x = this._xMapa || (this._xMapa = cv.getContext('2d')), g = this.geo, pl = this.plano;
    this._faltaPlano = 0;                               // trozos del plano aún sin hacer (prepara espera a que no falte ninguno)
    let yo = null;
    if (coches) for (let i = 0; i < coches.length; i++) if (coches[i].yo) { yo = coches[i]; break; }
    this._coches = coches;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, S, A);
    const px = S / 200, giro = !!(this.giro && yo);
    if (!giro && !g) return;
    let k, rot = 0, ox, oz, tx, tz;
    if (giro) {
      const r = (pl ? 140 : 190) + (pl ? Math.min(90, Math.abs(kmh) * 0.42) : 0);
      this.radio = this.radio ? this.radio + (r - this.radio) * 0.03 : r;
      k = (S * 0.5) / this.radio; rot = -yo.h - Math.PI / 2; ox = yo.x; oz = yo.z; tx = S / 2; tz = A * 0.62;
    } else {
      const m = 14 * px;
      k = Math.min((S - 2 * m) / Math.max(g.ancho, 1), (A - 2 * m) / Math.max(g.alto, 1)); ox = g.cx; oz = g.cz; tx = S / 2; tz = A / 2;
    }
    if (pl && !giro) this._plano(S, A, k, ox, oz, tx, tz, px);
    x.save();
    const R = Math.min(S, A) * 0.1;
    if (giro) {
      x.beginPath(); x.arc(S / 2, A / 2, S / 2 - px, 0, TAU);
      if (!pl) { x.fillStyle = 'rgba(9,10,12,.55)'; x.fill(); }
      x.clip();
    } else if (pl) { this._caja(x, px, px, S - 2 * px, A - 2 * px, R); x.clip(); }
    if (pl && !giro && this._cvF) { x.globalAlpha = 0.93; x.drawImage(this._cvF, 0, 0); x.globalAlpha = 1; }
    x.translate(tx, tz); if (rot) x.rotate(rot); x.scale(k, k); x.translate(-ox, -oz);
    if (pl && giro) {
      // el que gira, directo y opaco con los trozos ya hechos (llegan los que faltan en unos fotogramas)
      const Rm = (S / 2 + Math.abs(A / 2 - tz)) / k;
      x.fillStyle = pl.style.land; x.fillRect(ox - Rm, oz - Rm, 2 * Rm, 2 * Rm);
      pl.prepare(ox - Rm, oz - Rm, ox + Rm, oz + Rm, k, this._msPlano || 2);
      this._faltaPlano = pl.draw(x, ox - Rm, oz - Rm, ox + Rm, oz + Rm, k);
      x.save(); x.setTransform(1, 0, 0, 1, 0, 0); this._barrios(x, S, A, k, rot, ox, oz, tx, tz, true, px); x.restore();
    }
    x.lineJoin = 'round'; x.lineCap = 'round';
    // el circuito: sobre el plano, una línea más fina (las calles ya dan la forma); sin plano, la de siempre
    const fino = pl ? 0.8 : 1;
    if (this.ruta) {
      x.strokeStyle = 'rgba(6,7,9,.78)'; x.lineWidth = (giro ? 13 : 8.5) * fino * px / k; x.stroke(this.ruta);
      x.strokeStyle = 'rgba(241,237,228,.92)'; x.lineWidth = (giro ? 7 : 3.4) * fino * px / k; x.stroke(this.ruta);
    }
    // lo que pinta el modo encima del plano (Gavà abierta: la ruta de la guía y las pruebas), en metros del mapa
    if (this.datos.capaMapa) { x.save(); this.datos.capaMapa(x, k, px, giro, false); x.restore(); }
    // línea de salida
    const c0 = this.datos.pista && this.datos.pista.controles && this.datos.pista.controles[0];
    if (c0) {
      const l = (giro ? 9 : 6.5) * px / k;
      x.strokeStyle = AMBAR; x.lineWidth = (giro ? 3.5 : 3) * px / k; x.lineCap = 'butt';
      x.beginPath(); x.moveTo(c0.x + c0.dz * l, c0.z - c0.dx * l); x.lineTo(c0.x - c0.dz * l, c0.z + c0.dx * l); x.stroke();
    }
    // coches: primero los demás, encima el del jugador
    if (coches) {
      const r = (giro ? 5.5 : 4.6) * px / k;
      for (let i = 0; i < coches.length; i++) {
        const o = coches[i]; if (o.yo) continue;
        x.beginPath(); x.arc(o.x, o.z, r, 0, TAU);
        if (o.fantasma) { x.strokeStyle = 'rgba(255,255,255,.9)'; x.lineWidth = 1.6 * px / k; x.fillStyle = 'rgba(9,10,12,.6)'; x.fill(); x.stroke(); }
        else { x.fillStyle = typeof o.color === 'number' ? hex(o.color) : o.color || '#cfd3d8'; x.fill(); x.strokeStyle = 'rgba(6,7,9,.9)'; x.lineWidth = 1.4 * px / k; x.stroke(); }
      }
      if (yo) {
        const q = (giro ? 9 : 8) * px / k, ch = Math.cos(yo.h), sh = Math.sin(yo.h);
        x.beginPath();
        x.moveTo(yo.x + ch * q, yo.z + sh * q);
        x.lineTo(yo.x - ch * q * 0.7 - sh * q * 0.72, yo.z - sh * q * 0.7 + ch * q * 0.72);
        x.lineTo(yo.x - ch * q * 0.3, yo.z - sh * q * 0.3);
        x.lineTo(yo.x - ch * q * 0.7 + sh * q * 0.72, yo.z - sh * q * 0.7 - ch * q * 0.72);
        x.closePath();
        x.fillStyle = AMBAR; x.fill(); x.strokeStyle = 'rgba(6,7,9,.95)'; x.lineWidth = 1.6 * px / k; x.lineJoin = 'round'; x.stroke();
      }
    }
    x.restore();
    x.setTransform(1, 0, 0, 1, 0, 0);
    if (giro) {
      x.strokeStyle = 'rgba(241,237,228,.28)'; x.lineWidth = 2 * px;
      x.beginPath(); x.arc(S / 2, A / 2, S / 2 - 2 * px, 0, TAU); x.stroke();
      if (pl) {
        // el norte, en el borde
        const a = rot - Math.PI / 2, rr = S / 2 - 9 * px, nx = S / 2 + Math.cos(a) * rr, nz = A / 2 + Math.sin(a) * rr;
        x.beginPath(); x.arc(nx, nz, 7.5 * px, 0, TAU); x.fillStyle = 'rgba(9,10,12,.9)'; x.fill();
        x.strokeStyle = 'rgba(241,237,228,.35)'; x.lineWidth = 1.2 * px; x.stroke();
        x.font = '700 condensed ' + Math.round(9.5 * px) + 'px ' + this.letra; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.fillStyle = AMBAR; x.fillText('N', nx, nz + 0.5 * px);
      }
    } else if (pl) {
      x.strokeStyle = 'rgba(241,237,228,.22)'; x.lineWidth = 1.5 * px;
      this._caja(x, 1.5 * px, 1.5 * px, S - 3 * px, A - 3 * px, R); x.stroke();
    }
  }
  _caja(x, a, b, w, h, r) {
    x.beginPath();
    x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r);
    x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath();
  }
  // el plano bajo el minimapa del circuito entero, en su propio lienzo: no cambia y se pinta hasta tenerlo todo
  // (los trozos llegan en unos fotogramas)
  _plano(S, A, k, ox, oz, tx, tz, px) {
    let f = this._cvF;
    if (!f || f.width !== S || f.height !== A) { f = this._cvF = document.createElement('canvas'); f.width = S; f.height = A; this._fondoKey = ''; }
    const key = S + 'x' + A + ':' + k.toFixed(6);
    if (key === this._fondoKey) return;
    const pl = this.plano, fg = f.getContext('2d');
    const x0 = ox - tx / k, x1 = ox + (S - tx) / k, z0 = oz - tz / k, z1 = oz + (A - tz) / k;
    pl.prepare(x0, z0, x1, z1, k, this._msPlano || 2.5);
    fg.setTransform(1, 0, 0, 1, 0, 0);
    fg.fillStyle = pl.style.land; fg.fillRect(0, 0, S, A);
    fg.translate(tx, tz); fg.scale(k, k); fg.translate(-ox, -oz);
    const falta = pl.draw(fg, x0, z0, x1, z1, k);
    fg.setTransform(1, 0, 0, 1, 0, 0);
    this._barrios(fg, S, A, k, 0, ox, oz, tx, tz, false, px);
    if (!falta) this._fondoKey = key;
    this._faltaPlano = falta;
  }
  // el mapa grande de la pausa: el circuito sobre el plano de la ciudad con los nombres de las calles por las que
  // pasa, los barrios y los sitios conocidos, y dónde va cada coche. Se llama cada fotograma hasta que devuelve true
  mapaGrande(cv, tapa = null) {
    const pl = this.plano, g = this.geo;
    if (!pl || ((!g || !this.ruta) && !this.libre)) return true;
    const S = cv.width, A = cv.height;
    if (!S || !A) return true;
    const x = cv.getContext('2d'), dpr = cv.clientWidth ? S / cv.clientWidth : 1;
    let k, ox, oz;
    const tx = S / 2, tz = A / 2;
    if (g) {
      const marg = Math.max(240, 0.2 * Math.max(g.ancho, g.alto));
      k = Math.min(S / (g.ancho + 2 * marg), A / (g.alto + 2 * marg)); ox = g.cx; oz = g.cz;
    } else {
      // sin circuito (Gavà abierta): unos 2,4 km alrededor del coche
      const yo = (this._coches || []).find((o) => o.yo);
      k = Math.min(S, A) / 2400; ox = yo ? yo.x : -1200; oz = yo ? yo.z : -1700;
    }
    const x0 = ox - tx / k, x1 = ox + tx / k, z0 = oz - tz / k, z1 = oz + tz / k;
    const falta = pl.prepare(x0, z0, x1, z1, k, 8);
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.fillStyle = pl.style.land; x.fillRect(0, 0, S, A);
    x.translate(tx, tz); x.scale(k, k); x.translate(-ox, -oz);
    const sinHacer = pl.draw(x, x0, z0, x1, z1, k);
    x.lineJoin = 'round'; x.lineCap = 'round';
    if (this.ruta) {
      x.strokeStyle = 'rgba(6,7,9,.85)'; x.lineWidth = 8 * dpr / k; x.stroke(this.ruta);
      x.strokeStyle = 'rgba(241,237,228,.95)'; x.lineWidth = 3.6 * dpr / k; x.stroke(this.ruta);
    }
    if (this.datos.capaMapa) { x.save(); this.datos.capaMapa(x, k, dpr, false, true); x.restore(); }
    const c0 = this.datos.pista && this.datos.pista.controles && this.datos.pista.controles[0];
    if (c0) {
      const l = 8 * dpr / k;
      x.strokeStyle = AMBAR; x.lineWidth = 3.5 * dpr / k; x.lineCap = 'butt';
      x.beginPath(); x.moveTo(c0.x + c0.dz * l, c0.z - c0.dx * l); x.lineTo(c0.x - c0.dz * l, c0.z + c0.dx * l); x.stroke();
    }
    x.setTransform(1, 0, 0, 1, 0, 0);
    const P = (wx, wz) => [tx + (wx - ox) * k, tz + (wz - oz) * k];
    // coches: los demás, y encima la flecha del jugador
    let yo = null;
    for (const o of this._coches || []) {
      if (o.yo) { yo = o; continue; }
      const [sx, sz] = P(o.x, o.z);
      x.beginPath(); x.arc(sx, sz, 5 * dpr, 0, TAU);
      x.fillStyle = o.fantasma ? 'rgba(9,10,12,.7)' : typeof o.color === 'number' ? hex(o.color) : o.color || '#cfd3d8'; x.fill();
      x.strokeStyle = o.fantasma ? 'rgba(255,255,255,.9)' : 'rgba(6,7,9,.9)'; x.lineWidth = 1.6 * dpr; x.stroke();
    }
    // nombres: las calles del circuito, los barrios y algunos sitios; sin pisarse
    if (!this.letra) this.letra = getComputedStyle(this.elMar).fontFamily || 'sans-serif';
    const puestos = [];
    if (yo) { const [sx, sz] = P(yo.x, yo.z); puestos.push([sx, sz, 40 * dpr, 40 * dpr]); }
    if (tapa) puestos.push([tapa[0] + tapa[2] / 2, tapa[1] + tapa[3] / 2, tapa[2] + 8 * dpr, tapa[3] + 8 * dpr]);
    const pon = (t, sx, sz, fs, color, peso = 700, halo = 3) => {
      x.font = peso + ' condensed ' + Math.round(fs * dpr) + 'px ' + this.letra;
      const w = x.measureText(t).width + 6 * dpr, hh = fs * dpr * 1.35;
      if (sx - w / 2 < 4 * dpr || sx + w / 2 > S - 4 * dpr || sz - hh / 2 < 4 * dpr || sz + hh / 2 > A - 4 * dpr) return false;
      if (puestos.some((p) => Math.abs(p[0] - sx) < (p[2] + w) / 2 && Math.abs(p[1] - sz) < (p[3] + hh) / 2)) return false;
      puestos.push([sx, sz, w, hh]);
      x.textAlign = 'center'; x.textBaseline = 'middle';
      x.lineWidth = halo * dpr; x.strokeStyle = 'rgba(10,11,14,.9)'; x.lineJoin = 'round'; x.strokeText(t, sx, sz);
      x.fillStyle = color; x.fillText(t, sx, sz);
      return true;
    };
    if (this.datos.etiquetasMapa) this.datos.etiquetasMapa(pon, P, dpr);
    if (g) for (const c of this._callesRuta()) {
      const [sx, sz] = P(c.x, c.z), nx = -c.dz, nz = c.dx, lado = (c.x - ox) * nx + (c.z - oz) * nz > 0 ? 1 : -1;
      for (const d of [16, -16, 28, -28]) if (pon(c.nombre, sx + nx * d * lado * dpr, sz + nz * d * lado * dpr, 13, 'rgba(241,237,228,.95)')) break;
    }
    const barrios = pl.labels.filter((l) => l.rank >= 1 && l.rank <= 2).map((l) => [Math.hypot(l.x - ox, l.z - oz), l]).sort((a, b) => a[0] - b[0]);
    for (const [, l] of barrios) { const [sx, sz] = P(l.x, l.z); pon(l.name.toUpperCase(), sx, sz, 12, 'rgba(242,179,61,.78)'); }
    let sitios = 0;
    const lugares = pl.labels.filter((l) => l.rank === 5).map((l) => [Math.hypot(l.x - ox, l.z - oz), l]).sort((a, b) => a[0] - b[0]);
    for (const [, l] of lugares) { if (sitios >= 10) break; const [sx, sz] = P(l.x, l.z); if (pon(l.name, sx, sz, 10.5, 'rgba(190,196,204,.8)', 400, 2.6)) sitios++; }
    if (yo) {
      const [sx, sz] = P(yo.x, yo.z), q = 11 * dpr, ch = Math.cos(yo.h), sh = Math.sin(yo.h);
      x.beginPath(); x.arc(sx, sz, 17 * dpr, 0, TAU); x.fillStyle = 'rgba(242,179,61,.22)'; x.fill();
      x.beginPath();
      x.moveTo(sx + ch * q, sz + sh * q);
      x.lineTo(sx - ch * q * 0.7 - sh * q * 0.72, sz - sh * q * 0.7 + ch * q * 0.72);
      x.lineTo(sx - ch * q * 0.3, sz - sh * q * 0.3);
      x.lineTo(sx - ch * q * 0.7 + sh * q * 0.72, sz - sh * q * 0.7 - ch * q * 0.72);
      x.closePath();
      x.fillStyle = AMBAR; x.fill(); x.strokeStyle = 'rgba(6,7,9,.95)'; x.lineWidth = 1.8 * dpr; x.lineJoin = 'round'; x.stroke();
    }
    return !sinHacer && !falta;
  }
  // las calles por las que pasa el circuito, con un punto (y su dirección) a media altura de cada tramo
  _callesRuta() {
    if (this._cR) return this._cR;
    const pl = this.plano, p = this.geo.pts, n = p.length / 2, paso = 8, tramos = [];
    let cur = null;
    for (let i = 0; i + 1 < n; i += paso) {
      const j = Math.min(n - 1, i + 1), dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], L = Math.hypot(dx, dz) || 1;
      const q = pl.streetAt(p[i * 2], p[i * 2 + 1], dx / L, dz / L), nm = q && q.cls < 10 ? q.name : null;
      if (cur && cur.nombre === nm) cur.pts.push([p[i * 2], p[i * 2 + 1], dx / L, dz / L]);
      else { cur = nm ? { nombre: nm, pts: [[p[i * 2], p[i * 2 + 1], dx / L, dz / L]] } : null; if (cur) tramos.push(cur); }
    }
    // cada calle una vez: su tramo más largo
    const mejor = new Map();
    for (const t of tramos) if (t.pts.length >= 3 && (!mejor.has(t.nombre) || mejor.get(t.nombre).pts.length < t.pts.length)) mejor.set(t.nombre, t);
    this._cR = [...mejor.values()].sort((a, b) => b.pts.length - a.pts.length).map((t) => {
      const m = t.pts[Math.floor(t.pts.length / 2)];
      return { nombre: t.nombre, x: m[0], z: m[1], dx: m[2], dz: m[3] };
    });
    return this._cR;
  }
  // nombres de los barrios, siempre derechos aunque el plano gire; sin pisarse ni tapar el coche
  _barrios(fg, S, A, k, rot, ox, oz, tx, tz, giro, px) {
    if (!this.letra) this.letra = getComputedStyle(this.elMar).fontFamily || 'sans-serif';
    const fs = Math.round(9.5 * px), cr = Math.cos(rot), sr = Math.sin(rot), puestos = [];
    fg.font = '700 condensed ' + fs + 'px ' + this.letra; fg.textAlign = 'center'; fg.textBaseline = 'middle';
    const cand = [];
    for (const l of this.plano.labels) {
      if (l.rank < 1 || l.rank > 2) continue;
      const dx = l.x - ox, dz = l.z - oz, sx = tx + k * (dx * cr - dz * sr), sz = tz + k * (dx * sr + dz * cr);
      if (sx < 0 || sz < 0 || sx > S || sz > A) continue;
      cand.push([Math.hypot(sx - S / 2, sz - A / 2), sx, sz, l.name.toUpperCase()]);
    }
    cand.sort((a, b) => a[0] - b[0]);
    for (const [, sx, sz, t] of cand) {
      if (puestos.length >= (giro ? 2 : 5)) break;
      const w = fg.measureText(t).width + 4 * px, hh = fs * 1.3;
      const bx = Math.min(S - w / 2 - 6 * px, Math.max(w / 2 + 6 * px, sx)), bz = Math.min(A - hh - 6 * px, Math.max(hh + 6 * px, sz));
      if (giro && Math.hypot(bx - tx, bz - tz) < 22 * px) continue;
      if (giro && Math.hypot(bx - S / 2, bz - A / 2) > S / 2 - Math.max(w / 2, hh) - 4 * px) continue;
      if (puestos.some((p) => Math.abs(p[0] - bx) < (p[2] + w) / 2 && Math.abs(p[1] - bz) < hh)) continue;
      puestos.push([bx, bz, w]);
      fg.lineWidth = 3 * px; fg.strokeStyle = 'rgba(12,13,16,.85)'; fg.strokeText(t, bx, bz);
      fg.fillStyle = 'rgba(241,237,228,.62)'; fg.fillText(t, bx, bz);
    }
  }
  // la calle por la que se va y su barrio, bajo el minimapa (cambia cuando la nueva se confirma dos veces seguidas)
  _calle(coches) {
    let yo = null;
    if (coches) for (let i = 0; i < coches.length; i++) if (coches[i].yo) { yo = coches[i]; break; }
    if (!yo) return;
    const q = this.plano.streetAt(yo.x, yo.z, Math.cos(yo.h), Math.sin(yo.h)), nm = q ? q.name : null;
    if (nm !== this._cand) { this._cand = nm; this._nCand = 1; } else this._nCand++;
    if (nm && this._nCand >= 2 && nm !== this.calle) {
      this.calle = nm; this.tCalle.data = abrevia(nm, this.ui.tactil ? 22 : 30);
    }
    const t = this.plano.townOf(this.calle) || this.plano.townAt(yo.x, yo.z); if (t) this.pueblo = t;
    if (!this.calle) return;
    const b = this.plano.areaAt(yo.x, yo.z), zona = b ? b.name : '';
    const p = this.pueblo && !zona.includes(this.pueblo) ? this.pueblo : '';
    const txt = [zona, p].filter(Boolean).join(' · ');
    if (txt !== this.tZona.data) this.tZona.data = txt;
    this.elCalle.classList.add('ver');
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
