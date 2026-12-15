// Gavà abierta en la interfaz (la lógica está en game/libre.js y game/libre/): el camino desde el menú principal
// (coche y color → salida, tráfico, hora y clima), la pausa propia (volver a la calle, abandonar la prueba, ir a una
// prueba, el mapa grande con las pruebas) y el HUD de encima del de la carrera: la prueba en curso, la tarjeta del
// navegador con la próxima maniobra y su calle, el contador de infracciones y los carteles (resultado, radar, multa).
// También lo que se pinta en el minimapa y en el mapa de la pausa (la ruta de la guía y las pruebas).
//   instalarLibre(ui)                  una vez, al crear la interfaz (ui.js): ui.libreHud y ui.pausaLibre
//   ui.ir('libre') · ui.ir('libre-salida', { coche }) · ui.ir('libre-pruebas')
import { h, cambiar, tiempo, coma, miles, hex, clamp } from './dom.js';
import { icono, silueta } from './iconos.js';
import { boton, cabecera, selector } from './piezas.js';
import { pCoche } from './menus.js';
import { ico, medallaSVG } from './perfil.js';
import { MEDALLAS } from '../game/perfil.js';
import { SALIDAS, NOMBRE_DENSIDAD, PRUEBAS, NOMBRE_TIPO, marcasLibre, sitioDe } from '../game/libre/catalogo.js';

const PASOS = ['Gavà', 'Coche', 'Salida'];
const tx = (v = '') => document.createTextNode(v);
const metros = (m) => (m >= 1000 ? coma(m / 1000, m >= 10000 ? 0 : 1) + ' km' : Math.round(m / 10) * 10 + ' m');
const COLOR = { ruta: '#f2b33d', derrape: '#b77bff', radar: '#19c8ff', guia: '#7fe3ff' };
const ICO_TIPO = { ruta: 'modo-punta', derrape: 'modo-derrape', radar: 'modo-radar' };
const T = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
// las flechas del navegador
const FLECHA = {
  izq: T('<path d="M16 21v-7.5a4.5 4.5 0 0 0-4.5-4.5H5.5"/><path d="M9.5 5L5.5 9l4 4"/>'),
  der: T('<path d="M8 21v-7.5A4.5 4.5 0 0 1 12.5 9h6"/><path d="M14.5 5l4 4-4 4"/>'),
  ligIzq: T('<path d="M14.5 21v-7L8 7.5"/><path d="M7.5 13V7h6"/>'),
  ligDer: T('<path d="M9.5 21v-7L16 7.5"/><path d="M10.5 7h6v6"/>'),
  rotonda: T('<circle cx="12" cy="10.5" r="3.4"/><path d="M12 21v-7.1"/><path d="M14.6 8.1L18.6 4"/><path d="M14.2 4h4.4v4.4"/>'),
  recto: T('<path d="M12 21V4.5"/><path d="M7.5 9L12 4.5 16.5 9"/>'),
  llegada: T('<path d="M6 21.5V3.5"/><path d="M6 4h12l-3 4 3 4H6"/>'),
};
const TEXTO_MAN = { izq: 'Gira a la izquierda', der: 'Gira a la derecha', ligIzq: 'Ligeramente a la izquierda', ligDer: 'Ligeramente a la derecha', llegada: 'Llegada' };
const ORD = ['', 'primera', 'segunda', 'tercera', 'cuarta', 'quinta', 'sexta'];
const textoMan = (m) => (m.tipo === 'rotonda' ? 'En la rotonda, ' + (ORD[m.salida] || m.salida + '.ª') + ' salida' : TEXTO_MAN[m.tipo] || 'Sigue recto');
const sesionDe = (ui) => { const s = ui.hud.datos && ui.hud.datos.libre; return s && s !== true ? s : null; };
const marcaTxt = (d, m) => (!m ? 'Sin marca' : d.tipo === 'ruta' ? tiempo(m.v) : d.tipo === 'derrape' ? miles(m.v) + ' puntos' : coma(m.v, 1) + ' km/h');

// ---------------------------------------------------------------- menú: coche y salida
export function pLibre(ui) {
  return pCoche(ui, { titulo: 'Gavà abierta', pasos: PASOS, boton: 'Continuar', alElegir: (c) => ui.ir('libre-salida', { coche: c.id }) });
}
// el plano de las pruebas, sin el mapa: un punto por prueba y la salida elegida (el cuadro de Gavà, de la montaña al mar)
const CAJA = { x0: -2900, x1: 2100, z0: -2550, z1: 2950 };
function planoPruebas(salida) {
  const W = 200, H = W * (CAJA.z1 - CAJA.z0) / (CAJA.x1 - CAJA.x0), X = (x) => ((x - CAJA.x0) / (CAJA.x1 - CAJA.x0)) * W, Z = (z) => ((z - CAJA.z0) / (CAJA.z1 - CAJA.z0)) * H;
  let s = `<svg class="lb-plano" viewBox="0 0 ${W} ${H.toFixed(1)}" aria-hidden="true">`;
  // la costa (de forma aproximada: la playa va de oeste a este, ligeramente inclinada) y la rejilla
  s += `<path class="lb-mar" d="M0 ${Z(2840).toFixed(1)} L${W} ${Z(2350).toFixed(1)} L${W} ${H.toFixed(1)} L0 ${H.toFixed(1)}Z"/>`;
  for (let i = 1; i < 6; i++) s += `<path class="lb-rej" d="M${(W * i / 6).toFixed(1)} 0V${H.toFixed(1)}M0 ${(H * i / 6).toFixed(1)}H${W}"/>`;
  for (const d of PRUEBAS) {
    const p = sitioDe(d), m = marcasLibre.de(d.id);
    s += `<circle class="lb-pt pt-${d.tipo}${m ? ' hecha' : ''}" cx="${X(p.x).toFixed(1)}" cy="${Z(p.z).toFixed(1)}" r="${d.tipo === 'derrape' ? 4.2 : 3.6}"/>`;
  }
  const o = SALIDAS[salida];
  if (o) s += `<circle class="lb-sal" cx="${X(o.x).toFixed(1)}" cy="${Z(o.z).toFixed(1)}" r="7"/><circle class="lb-sal-c" cx="${X(o.x).toFixed(1)}" cy="${Z(o.z).toFixed(1)}" r="2.6"/>`;
  return h('div.lb-plano-c', { html: s + '</svg>' });
}
export function pLibreSalida(ui, { coche } = {}) {
  const st = ui.settings, k = ui.coche(coche || (st && st.get('coche'))), color = ui.colorDe(k);
  let salida = (st && st.get('libreSalida')) || 'catalunya', trafico = (st && st.get('libreTrafico')) || 'normal';
  if (!SALIDAS[salida]) salida = 'catalunya';
  if (!NOMBRE_DENSIDAD[trafico]) trafico = 'normal';
  const caja = h('div.lb-mapa-c');
  const pintaPlano = () => cambiar(caja, planoPruebas(salida));
  pintaPlano();
  const tSal = tx(SALIDAS[salida].sub);
  const filas = [
    selector({ etiqueta: 'Salida', nota: 'Dónde aparece tu coche', opciones: Object.entries(SALIDAS).map(([v, o]) => ({ v, t: o.nombre })), valor: salida, ciclo: true,
      alCambiar: (v) => { salida = v; ui.ajuste('libreSalida', v); ui._son('mover'); tSal.data = SALIDAS[v].sub; pintaPlano(); } }),
    selector({ etiqueta: 'Tráfico', nota: 'Coches circulando por las calles', opciones: Object.entries(NOMBRE_DENSIDAD).map(([v, t]) => ({ v, t })), valor: trafico,
      alCambiar: (v) => { trafico = v; ui.ajuste('libreTrafico', v); ui._son('mover'); } }),
    selector({ etiqueta: 'Hora del día', opciones: ui.horas, valor: st ? st.get('hora') : ui.horas[0].v, ciclo: true, alCambiar: (v) => { ui.ajuste('hora', v); ui._son('mover'); } }),
    selector({ etiqueta: 'Clima', nota: 'Con lluvia los neumáticos agarran menos', opciones: ui.climas, valor: (st && st.get('clima')) || 'despejado', ciclo: true, alCambiar: (v) => { ui.ajuste('clima', v); ui._son('mover'); } }),
  ];
  const jugar = () => ui.emit('jugar', { modo: 'libre', coche: k.id, color, salida, trafico });
  const n = { ruta: 0, derrape: 0, radar: 0 }; for (const d of PRUEBAS) n[d.tipo]++;
  const hechas = marcasLibre.hechas(), oros = marcasLibre.oros();
  const bt = boton('A la calle', { ico: 'play', clase: 'bt-pral bt-salida', alPulsar: jugar });
  const el = h('section.p-sel.p-salida.lb-salida',
    cabecera(ui, { titulo: 'Gavà abierta', sub: 'Prepara la salida', pasos: PASOS, paso: 2 }),
    h('div.salida-cuerpo',
      h('div.panel.salida-op.an', { style: { '--i': 0 } }, h('h3', ico('libre'), 'Toda la ciudad, sin vallas'), filas),
      h('div.salida-res.an', { style: { '--i': 2 } },
        h('div.res-circ.lb-sres', caja,
          h('div', h('small', 'Gavà · de la montaña al mar'), h('b', 'Gavà abierta'), h('span', tSal),
            h('div.lb-ley', h('span.ley-ruta', n.ruta + ' rutas'), h('span.ley-derrape', n.derrape + ' zonas de derrape'), h('span.ley-radar', n.radar + ' radares')))),
        h('div.res-coche', silueta(k.id, hex(color)),
          h('div', h('small', k.clase), h('b', k.nombre), h('span', k.ficha.cv + ' CV · tracción ' + k.traccion.toLowerCase()))),
        h('div.res-marca', h('small', 'Tus pruebas'), h('b', hechas + ' de ' + PRUEBAS.length + (oros ? ' · ' + oros + (oros === 1 ? ' oro' : ' oros') : ''))),
        bt)));
  return {
    id: 'libre-salida', el, velo: 'izq abajo arriba', ayuda: [['mover', 'Mover'], ['lados', 'Cambiar'], ['ok', 'Empezar'], ['atras', 'Atrás']],
    entrar() { ui.vista({ tipo: 'coche', coche: k.id, color }); },
    foco: () => bt,
  };
}

// ---------------------------------------------------------------- la pausa
export function pPausaLibre(ui) {
  const s = sesionDe(ui), P = s && s.pruebas;
  const cerrar = () => { ui._pantalla = 'hud'; ui.pila = []; ui._montar(null); ui.hud.pausar(false); };
  const continuar = () => { cerrar(); ui.emit('continuar', {}); };
  const accion = (a) => () => { cerrar(); ui.emit('libre', a); };
  const activa = P && P.activa;
  const ops = [
    ['Continuar', 'play', continuar],
    ['Volver a la calle', 'reiniciar', accion({ accion: 'calle' })],
    activa ? ['Abandonar la prueba', 'x', accion({ accion: 'abandona' })] : null,
    ['Ir a una prueba', 'modo-punta', () => ui.ir('libre-pruebas')],
    ['Ajustes', 'ajustes', () => ui.ir('ajustes')],
    ['Salir al menú', 'salir', () => ui.confirmar({ titulo: 'Salir al menú', si: 'Salir', alSi: () => ui.emit('salir', {}),
      texto: 'Dejas Gavà abierta. Tus marcas, medallas y kilómetros quedan guardados.' })],
  ].filter(Boolean).map(([t, ic, fn], i) => h('div.menu-op.an', { role: 'button', 'data-f': true, style: { '--i': i }, onclick: fn }, h('i.menu-n', String(i + 1).padStart(2, '0')), ico(ic), h('span', t)));
  // el mapa: alrededor del coche, con las pruebas y la ruta de la guía (ui/hud.js: mapaGrande)
  const hud = ui.hud, cvM = hud.plano ? h('canvas') : null;
  let raf = 0;
  const pintaMapa = () => {
    raf = 0;
    if (!cvM.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cvM.clientWidth * dpr), a = Math.round(cvM.clientHeight * dpr);
    if (w && a && (cvM.width !== w || cvM.height !== a)) { cvM.width = w; cvM.height = a; }
    const dd = mapa.querySelector('.pausa-donde'), rc = cvM.getBoundingClientRect(), rd = dd && dd.getBoundingClientRect();
    const tapa = rd ? [(rd.left - rc.left) * dpr, (rd.top - rc.top) * dpr, rd.width * dpr, rd.height * dpr] : null;
    if (!hud.mapaGrande(cvM, tapa)) raf = requestAnimationFrame(pintaMapa);
  };
  const zona = hud.tZona && hud.tZona.data;
  const r = s ? s.resumen() : { metros: 0, pruebas: 0, infracciones: 0 };
  const racha = s && s.infr ? s.infr.rachaMax : 0;
  const dato = (t, v) => h('div.lb-ses-d', h('small', t), h('b', v));
  // lo de la sesión: sobre el mapa o, sin él (sin el plano de la ciudad), bajo el menú
  const ses = h('div.lb-ses', dato('Recorrido', metros(r.metros)), dato('Pruebas', String(r.pruebas)), dato('Infracciones', String(r.infracciones)), dato('Racha limpia', metros(racha)));
  const mapa = cvM ? h('div.pausa-mapa', cvM,
    hud.calle ? h('div.pausa-donde', h('small', 'Estás en'), h('b', hud.calle), zona ? h('span', zona) : null) : null, ses) : null;
  const el = h('section.p-pausa.lb-pausa',
    h('div.pausa-panel',
      h('small.an', { style: { '--i': 0 } }, 'Gavà abierta' + (activa ? ' · ' + activa.def.nombre : '')),
      h('h1.an', { style: { '--i': 0 } }, 'Pausa'),
      h('nav.menu-lista', ops),
      cvM ? null : h('div.lb-ses-solo.an', { style: { '--i': ops.length } }, ses)),
    mapa);
  return {
    id: 'pausa', el, velo: 'izq oscuro', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Continuar']],
    entrar() { if (cvM && !raf) raf = requestAnimationFrame(pintaMapa); },
    salir() { if (raf) cancelAnimationFrame(raf); raf = 0; },
    atras() { ui._son('atras'); continuar(); return true; },
    continuar,
    foco: () => ops[0],
  };
}
// la lista de pruebas, de la más cercana a la más lejana: elegir una pone la guía hasta su salida
export function pLibrePruebas(ui) {
  const s = sesionDe(ui), P = s && s.pruebas, v = s ? s.veh.pos : { x: 0, z: 0 };
  const lista = (P ? P.lista : []).map((d) => [Math.hypot(d.x - v.x, d.z - v.z), d]).sort((a, b) => a[0] - b[0]);
  const filas = lista.map(([dist, d], i) => {
    const m = marcasLibre.de(d.id), med = m ? m.medalla || 0 : 0;
    return h('div.lb-pr.an', { role: 'button', 'data-f': true, style: { '--i': Math.min(i, 12), '--c': COLOR[d.tipo] }, dataset: { tipo: d.tipo },
      onclick: () => { ui.pila = []; ui._montar(null); ui.emit('libre', { accion: 'guia', id: d.id }); } },
      h('i.lb-pr-i', ico(ICO_TIPO[d.tipo])),
      h('div.lb-pr-n', h('b', d.nombre), h('span', NOMBRE_TIPO[d.tipo] + ' · ' + metros(dist))),
      h('div.lb-pr-m', h('small', m ? 'Tu marca' : ''), h('b', marcaTxt(d, m))),
      h('div.lb-pr-med', medallaSVG(med || 1, { vacia: !med })));
  });
  const el = h('section.p-sel.lb-pruebas',
    cabecera(ui, { titulo: 'Ir a una prueba', sub: 'Gavà abierta' }),
    h('p.lb-pr-nota.an', 'La guía te lleva hasta la salida. En las rutas, para dentro del círculo para empezar; las zonas de derrape empiezan al entrar y los radares miden siempre.'),
    h('div.lb-pr-l', filas));
  return {
    id: 'libre-pruebas', el, velo: 'izq oscuro', ayuda: [['mover', 'Mover'], ['ok', 'Ir'], ['atras', 'Atrás']],
    foco: () => filas[0],
  };
}

// ---------------------------------------------------------------- el HUD
// Encima del HUD de la carrera (ui/hud.js), en su misma capa; lo que no sirve aquí (puesto, vueltas, crono, tiempos)
// se esconde con CSS (.hud[data-modo=libre], css/libre.css). Cada fotograma solo se tocan los textos que cambian.
class HudLibre {
  constructor(ui) { this.ui = ui; this.el = null; this.s = null; this.c = {}; this._av = { i: 0, s: 0, d: 0 }; this._t = {}; }
  get capa() { return this.ui.hud.capa; }
  montar(s) {
    this.quitar();
    this.s = s; this.c = {};
    this.compacto = !!this.ui.tactil || (typeof innerHeight === 'number' && innerHeight <= 540);
    // la prueba en curso (arriba a la izquierda)
    this.tPTipo = tx(); this.tPNom = tx(); this.tPCrono = tx(); this.tPSub = tx(); this.tPObj = tx();
    this.elPMed = h('i.lb-p-med');
    this.elPrueba = h('div.lb-prueba', h('small', this.tPTipo), h('b.lb-p-n', this.tPNom), h('div.lb-p-c', h('b', this.tPCrono), h('span', this.tPSub)), h('div.lb-p-o', this.elPMed, h('span', this.tPObj)));
    // el navegador (arriba en el centro)
    this.elGI = h('i.lb-g-i'); this.tGD = tx(); this.tGT = tx(); this.tGC = tx(); this.tGF = tx();
    this.elGps = h('div.lb-gps', this.elGI, h('div.lb-g-t', h('b', this.tGD), h('span', this.tGT), h('small', this.tGC)), h('div.lb-g-f', h('small', 'Destino'), h('b', this.tGF)));
    // infracciones (arriba a la derecha)
    this.tIN = tx('0'); this.tIR = tx('0 m');
    this.elInfr = h('div.lb-infr', h('small', 'Infracciones'), h('b', this.tIN), h('span', h('i', 'Racha limpia'), this.tIR));
    // el cartel de la prueba cercana
    this.tAT = tx(); this.tAN = tx(); this.tAS = tx();
    this.elAIco = h('i.lb-a-i');
    this.elAviso = h('div.lb-aviso', this.elAIco, h('div', h('small', this.tAT), h('b', this.tAN), h('span', this.tAS)));
    // carteles: resultado, radar y multa
    this.elRes = h('div.lb-res');
    this.elRadar = h('div.lb-radar');
    this.elMulta = h('div.lb-multas');
    const raiz = this.el = h('div.lb-hud', this.elPrueba, this.elGps, this.elInfr, this.elAviso, this.elRes, this.elRadar, this.elMulta);
    raiz.classList.toggle('compacto', this.compacto);
    this.capa.appendChild(raiz);
  }
  quitar() {
    if (this.el) this.el.remove();
    this.el = null; this.s = null;
    for (const k in this._t) clearTimeout(this._t[k]);
  }
  _ver(el, k, v) { if (this.c[k] !== v) { this.c[k] = v; el.classList.toggle('ver', v); } }

  frame(s) {
    if (!this.el || s !== this.s) return;
    const c = this.c, P = s.pruebas, A = P.activa, v = s.veh, ui = this.ui;
    // la prueba en curso
    const enPrueba = !!A;
    this._ver(this.elPrueba, 'p', enPrueba);
    this.el.classList.toggle('derrape', !!(A && A.def.tipo === 'derrape'));
    if (A) {
      const d = A.def;
      if (c.pid !== d.id) {
        c.pid = d.id; this.tPTipo.data = NOMBRE_TIPO[d.tipo]; this.tPNom.data = d.nombre;
        this.elPrueba.style.setProperty('--c', COLOR[d.tipo]);
        c.pm = -1;
      }
      if (d.tipo === 'ruta') {
        const cs = A.fase === 'cuenta' ? -1 : Math.floor(A.ms / 100);
        if (cs !== c.pc) { c.pc = cs; this.tPCrono.data = cs < 0 ? '0:00.0' : tiempoCorto(A.ms); }
        const f = Math.round(A.resta / 10); if (f !== c.pf) { c.pf = f; this.tPSub.data = A.fase === 'cuenta' ? 'Prepárate' : 'Faltan ' + metros(A.resta); }
        // la medalla que se va a por ella (la siguiente que aún da el tiempo)
        let m = 0; for (let i = 4; i >= 1; i--) if (d.umbrales[i] && A.ms <= d.umbrales[i]) { m = i; break; }
        if (m !== c.pm) { c.pm = m; cambiar(this.elPMed, medallaSVG(m || 1, { vacia: !m })); this.tPObj.data = m ? MEDALLAS[m].nombre + ' · ' + tiempo(d.umbrales[m]) : A.mejor ? 'Tu marca · ' + tiempo(A.mejor) : 'Llega a la meta'; }
      } else if (d.tipo === 'derrape') {
        const q = Math.ceil(A.queda); if (q !== c.pc) { c.pc = q; this.tPCrono.data = q + ' s'; this.tPSub.data = 'Derrapa en la rotonda'; }
        if (c.pm !== 9) { c.pm = 9; cambiar(this.elPMed); this.tPObj.data = A.mejor ? 'Tu marca · ' + miles(A.mejor) : 'Primera tanda'; }
      }
    } else c.pid = null;
    // el navegador: la ruta de la prueba o la de «Ir a una prueba»
    const R = P.rutaGuia;
    let man = null, md = 0;
    if (R) { const av = R.avance(v.pos.x, v.pos.z, this._av); man = R.siguiente(av.s); md = man ? Math.max(0, man.s - av.s) : 0; this.avI = av.i; }
    this._ver(this.elGps, 'g', !!man && !(A && A.fase === 'cuenta'));
    if (man) {
      if (man !== c.man) {
        c.man = man; cambiar(this.elGI, h('span', { html: FLECHA[man.tipo] || FLECHA.recto }));
        this.tGT.data = textoMan(man); this.tGC.data = man.calle ? (man.tipo === 'llegada' ? man.calle : 'hacia ' + man.calle) : '';
        this.elGps.dataset.t = man.tipo;
      }
      const dd = md >= 1000 ? Math.round(md / 100) : Math.round(md / 10) * 10 + 10000;
      if (dd !== c.md) { c.md = dd; this.tGD.data = metros(md); this.elGps.classList.toggle('cerca', md < 60); }
      const dest = R.destino || '';
      if (dest !== c.dest) { c.dest = dest; this.tGF.data = dest; this.elGps.classList.toggle('con-f', !!dest && !this.compacto); }
    }
    // infracciones y racha
    const I = s.infr;
    if (I.total !== c.in) { c.in = I.total; this.tIN.data = String(I.total); }
    const rr = Math.round(I.racha / 100); if (rr !== c.ir) { c.ir = rr; this.tIR.data = metros(I.racha); }
    // el cartel de la prueba cercana
    const cer = !A && P.cerca, ver = !!cer && s.state === 'carrera';
    this._ver(this.elAviso, 'a', ver);
    const bloq = !!cer && P.bloqueo === cer.def;
    if (cer && (cer.def !== c.adef || bloq !== c.abloq)) {
      const d = cer.def, m = marcasLibre.de(d.id);
      c.adef = d; c.abloq = bloq;
      this.elAviso.style.setProperty('--c', COLOR[d.tipo]);
      cambiar(this.elAIco, ico(ICO_TIPO[d.tipo]));
      this.tAT.data = NOMBRE_TIPO[d.tipo] + (d.tipo === 'ruta' ? ' · ' + metros(d.largo || 0) : '');
      this.tAN.data = d.nombre;
      this.tAS.data = (d.tipo !== 'ruta' ? 'Entra en la rotonda derrapando' : bloq ? 'Sal del círculo y vuelve a parar dentro para empezar' : 'Para dentro del círculo para empezar') + (m ? ' · Tu marca ' + marcaTxt(d, m) : '');
    } else if (!cer) c.adef = null;
    void ui;
  }

  // ---- carteles
  resultado(r) {
    if (!this.el) return;
    const d = r.def, med = r.medalla;
    const valor = r.tipo === 'ruta' ? tiempo(r.v) : miles(r.v);
    const antes = r.antes && !r.record ? 'Tu marca · ' + (r.tipo === 'ruta' ? tiempo(r.antes) : miles(r.antes)) : r.antes ? 'Antes · ' + (r.tipo === 'ruta' ? tiempo(r.antes) : miles(r.antes)) : 'Primera marca';
    cambiar(this.elRes,
      h('small', NOMBRE_TIPO[d.tipo] + ' · ' + d.nombre),
      h('div.lb-r-v', med ? medallaSVG(med) : null, h('b', valor), r.tipo === 'derrape' ? h('i', 'puntos') : null),
      h('div.lb-r-s', r.record ? h('em', r.antes ? 'Nueva marca' : 'Primera marca') : h('span', antes), med ? h('span', 'Medalla de ' + MEDALLAS[med].nombre.toLowerCase()) : h('span', 'Sin medalla'), r.xp ? h('span.lb-xp', '+' + r.xp + ' XP') : null));
    this._cartel(this.elRes, 'res', 6000, r.record ? 'record' : '');
  }
  radar(l) {
    if (!this.el) return;
    cambiar(this.elRadar,
      h('small', 'Radar · ' + l.def.nombre),
      h('div.lb-r-v', l.medalla ? medallaSVG(l.medalla) : null, h('b', coma(l.kmh, 1)), h('i', 'km/h')),
      h('div.lb-r-s', l.record ? h('em', l.antes ? 'Nueva marca' : 'Primera marca') : h('span', 'Tu marca · ' + coma(l.antes, 1) + ' km/h')));
    this._cartel(this.elRadar, 'radar', 2800, l.record ? 'record' : '');
  }
  infraccion(u, I) {
    if (!this.el) return;
    const NOM = { rojo: 'Semáforo en rojo', contra: 'Dirección contraria', velocidad: 'Exceso de velocidad' };
    const el = h('div.lb-multa', h('b', NOM[u.tipo] || 'Infracción'), h('small', u.tipo === 'velocidad' && u.dato ? 'Límite ' + u.dato + ' km/h' : 'Infracción n.º ' + I.total));
    const M = this.elMulta;
    M.insertBefore(el, M.firstChild);
    while (M.children.length > 2) M.lastChild.remove();
    setTimeout(() => { el.classList.add('sale'); setTimeout(() => el.remove(), 320); }, 2400);
    this.elInfr.classList.remove('pum'); void this.elInfr.offsetWidth; this.elInfr.classList.add('pum');
  }
  _cartel(el, k, ms, extra) {
    clearTimeout(this._t[k]);
    el.className = el.className.replace(/ ?(ver|record)/g, '');
    void el.offsetWidth;
    el.classList.add('ver'); if (extra) el.classList.add(extra);
    this._t[k] = setTimeout(() => el.classList.remove('ver'), ms);
  }

  // ---- lo que se pinta en el minimapa (en metros del mapa; px = un píxel del lienzo a la escala de 200 de ancho)
  capaMapa(s, x, k, px, giro, grande) {
    const P = s.pruebas, R = P.rutaGuia, A = P.activa;
    if (R) {
      const i0 = grande ? 0 : Math.max(0, (this.avI || 0) - 2), i1 = grande ? R.n : Math.min(R.n, i0 + 500);
      x.beginPath();
      for (let i = i0; i < i1; i++) { if (i === i0) x.moveTo(R.gx[i], R.gz[i]); else x.lineTo(R.gx[i], R.gz[i]); }
      x.lineJoin = 'round'; x.lineCap = 'round';
      x.strokeStyle = 'rgba(6,7,9,.8)'; x.lineWidth = (giro ? 9 : 7) * px / k; x.stroke();
      x.strokeStyle = A ? COLOR.ruta : COLOR.guia; x.lineWidth = (giro ? 5 : 3.8) * px / k; x.stroke();
    }
    // las pruebas: un punto de su color (la de la llegada, una bandera)
    const r = (giro ? 5.2 : grande ? 6.5 : 4.4) * px / k;
    for (const d of P.lista) {
      if (A && d === A.def && d.tipo === 'ruta') continue;
      const m = marcasLibre.de(d.id);
      x.beginPath(); x.arc(d.x, d.z, d.tipo === 'derrape' && grande ? Math.max(r, d.r) : r, 0, Math.PI * 2);
      x.fillStyle = COLOR[d.tipo]; x.globalAlpha = A && d !== A.def ? 0.45 : 1; x.fill();
      x.strokeStyle = 'rgba(6,7,9,.92)'; x.lineWidth = 1.6 * px / k; x.stroke();
      if (m && m.medalla) { x.beginPath(); x.arc(d.x, d.z, r * 0.42, 0, Math.PI * 2); x.fillStyle = ['', '#c98b55', '#d7dde3', '#f2c84b', '#bfe9ff'][m.medalla]; x.fill(); }
      x.globalAlpha = 1;
    }
    if (A && A.def.tipo === 'ruta') {
      const d = A.def, q = (giro ? 11 : 9) * px / k;
      x.beginPath(); x.moveTo(d.fx, d.fz); x.lineTo(d.fx, d.fz - q * 1.6); x.lineTo(d.fx + q, d.fz - q * 1.25); x.lineTo(d.fx, d.fz - q * 0.9);
      x.strokeStyle = 'rgba(6,7,9,.95)'; x.lineWidth = 3.4 * px / k; x.stroke();
      x.fillStyle = '#fff3d6'; x.fill(); x.strokeStyle = '#fff3d6'; x.lineWidth = 1.6 * px / k; x.stroke();
    }
  }
  // los nombres de las pruebas en el mapa de la pausa
  etiquetasMapa(s, pon, Pf, dpr) {
    for (const d of s.pruebas.lista) {
      const [sx, sz] = Pf(d.x, d.z);
      for (const dz of [-17, 17]) if (pon(d.nombre, sx, sz + dz * dpr, 11.5, COLOR[d.tipo], 700, 3)) break;
    }
  }
}
// 1:23.4
function tiempoCorto(ms) { const t = Math.max(0, ms), m = Math.floor(t / 60000), s = Math.floor(t / 1000) % 60, d = Math.floor(t / 100) % 10; return m + ':' + String(s).padStart(2, '0') + '.' + d; }

export function instalarLibre(ui) {
  ui.libreHud = new HudLibre(ui);
  ui.pausaLibre = pPausaLibre;
  return ui.libreHud;
}
export { clamp };
