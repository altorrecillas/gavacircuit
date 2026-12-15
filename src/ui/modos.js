// Los modos en la interfaz (la lógica está en game/modos/): la página «Modos» del menú principal, el camino hasta la
// salida de cada uno (circuito → coche → opciones, como el resto), el HUD propio de cada modo encima del de la carrera
// (ui.modosHud, que mueve la sesión) y lo que añaden a la pantalla de resultados.
//   instalarModos(ui)              una vez, al crear la interfaz (ui.js)
//   ui.ir('modos') · ui.ir('modo-circuito', { modo }) · 'modo-coche' · 'modo-salida'
//   resultadoModo(ui, d, copa)     { titular, tabla, panel, sinVueltas, sinSectores } o null (ui/carrera.js)
import { h, cambiar, tiempo, delta, km, coma, miles, hex, clamp } from './dom.js';
import { icono, silueta } from './iconos.js';
import { boton, cabecera, dificultad, selector, interruptor } from './piezas.js';
import { pCircuito, pCoche, miniTrazado } from './menus.js';
import { ico, medallaSVG } from './perfil.js';
import { MEDALLAS } from '../game/perfil.js';
import { marcas } from '../game/modos/marcas.js';
import { Track } from '../game/track.js';
import { umbralesDerrape, vueltasDerrape } from '../game/modos/derrape.js';
import { vueltasRadares } from '../game/modos/radares.js';
import { vueltasEliminacion, porVueltaDe, sectoresDe } from '../game/modos/eliminacion.js';

const PASOS = ['Circuito', 'Coche', 'Salida'];
const tx = (v = '') => document.createTextNode(v);
const signo = (n, d = 0) => (n > 0 ? '+' : n < 0 ? '−' : '±') + (d ? coma(Math.abs(n), d) : miles(Math.abs(n)));
const metros = (m) => (m >= 1000 ? coma(m / 1000, 2) + ' km' : Math.round(m / 10) * 10 + ' m');
const seg = (s) => (s == null ? '' : coma(s, 1) + ' s');

// ---------------------------------------------------------------- los cuatro modos
export const MODOS_UI = {
  eliminacion: {
    nombre: 'Eliminación', ico: 'modo-elim', lema: 'Cae el último',
    desc: 'Carrera con rivales: en cada punto de eliminación queda fuera el último. Sobrevive hasta la meta final.',
    reglas: ['El último al pasar por la meta (y por algún sector en los circuitos largos) queda fuera', 'Tantas eliminaciones como rivales: las vueltas salen solas', 'Si caes, acabas con tu puesto'],
    vale: (c) => c.cerrado, rivales: true,
  },
  derrape: {
    nombre: 'Derrape', ico: 'modo-derrape', lema: 'Puntos de lado',
    desc: 'Tú solo en el circuito: puntúan el ángulo, la velocidad y lo que dura cada derrape. Enlázalos para subir el multiplicador.',
    reglas: ['Enlaza derrapes y sube el multiplicador hasta ×10', 'Cerca de un muro, los puntos valen el 50 % más', 'Un golpe o un trompo pierden el combo'],
    // (la avenida del Mar es una recta con rotondas: nada que derrapar)
    vale: (c) => c.id !== 'avmar',
  },
  radares: {
    nombre: 'Radares', ico: 'modo-radar', lema: 'A fondo en las rectas',
    desc: 'Radares en las rectas más largas de cada circuito: cuenta la suma de lo que marcas al pasar por todos.',
    reglas: ['Cada radar mide tu velocidad real al cruzar su línea', 'La puntuación es la suma de todas las medidas', 'Bate tu marca de cada radar y la de la suma'],
    vale: () => true,
  },
  punta: {
    nombre: 'Punta a punta', ico: 'modo-punta', lema: 'De una punta a otra',
    desc: 'Carreras largas con rivales por los tramos que cruzan Gavà de un barrio a otro, sin vueltas.',
    reglas: ['Tramos de 2 a 3,5 km, de un barrio a otro', 'Una sola pasada, salida en parrilla', 'Se guarda tu mejor tiempo de cada ruta'],
    vale: (c) => !c.cerrado, rivales: true,
  },
};
export const ORDEN_MODOS = ['eliminacion', 'derrape', 'radares', 'punta'];
export const NOMBRE_MODO = Object.fromEntries(ORDEN_MODOS.map((k) => [k, MODOS_UI[k].nombre]));
export const esModoUI = (m) => !!MODOS_UI[m];

// lo que se lleva hecho en un modo, para su tarjeta
function resumen(ui, id) {
  const T = Object.values(marcas.todas(id));
  if (id === 'eliminacion') { const g = T.reduce((t, x) => t + (x.ganadas || 0), 0), b = T.reduce((m, x) => Math.min(m, x.puesto || 99), 99); return T.length ? [miles(g), g === 1 ? 'victoria' : 'victorias', b < 99 ? 'mejor puesto ' + b + '.º' : ''] : null; }
  if (id === 'derrape') { const n = [1, 2, 3, 4].map((k) => T.filter((x) => (x.medalla || 0) === k).length), mx = T.reduce((m, x) => Math.max(m, x.puntos || 0), 0); return T.length ? [miles(mx), 'puntos', n[3] + n[4] ? (n[3] + n[4]) + ' de oro o más' : n[1] + n[2] ? (n[1] + n[2]) + ' medallas' : 'sin medallas aún'] : null; }
  if (id === 'radares') { const mx = T.reduce((m, x) => Math.max(m, ...(x.radar || [0])), 0); return T.length ? [Math.round(mx) + '', 'km/h', 'tu radar más rápido'] : null; }
  if (id === 'punta') { const g = T.filter((x) => x.ganadas > 0).length, n = ui.circuitos.filter((c) => !c.cerrado).length; return T.length ? [g + '/' + n, 'rutas ganadas', ''] : null; }
  return null;
}

// ---------------------------------------------------------------- la página «Modos»
export function pModos(ui) {
  let sel = Math.max(0, ORDEN_MODOS.indexOf(ui.modo));
  const abrir = (id) => { ui._son('ok'); ui.modo = id; ui.ir('modo-circuito', { modo: id }); };
  const tjs = ORDEN_MODOS.map((id, i) => {
    const m = MODOS_UI[id], r = resumen(ui, id);
    return h('div.md-tj.an', { role: 'button', 'data-f': true, 'data-son': 'no', style: { '--i': i }, dataset: { modo: id },
      _alFoco: () => { sel = i; tjs.forEach((t, k) => t.classList.toggle('sel', k === i)); },
      onclick: () => abrir(id) },
      h('i.md-tj-n', '0' + (i + 1)),
      h('div.md-tj-ico', ico(m.ico)),
      h('div.md-tj-t', h('small', m.lema), h('b', m.nombre)),
      h('p.md-tj-d', m.desc),
      h('ul.md-tj-r', m.reglas.map((t) => h('li', t))),
      h('div.md-tj-pie', r ? [h('b', r[0]), h('span', r[1]), r[2] ? h('em', r[2]) : null] : h('span', 'Sin jugar todavía')));
  });
  tjs[sel].classList.add('sel');
  const el = h('section.p-sel.p-modos',
    cabecera(ui, { titulo: 'Modos', sub: 'Otras maneras de correr por Gavà' }),
    h('div.md-tjs', tjs));
  return {
    id: 'modos', el, velo: 'izq abajo arriba', ayuda: [['lados', 'Modo'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar() { ui.vista({ tipo: 'menu' }); },
    foco: () => tjs[sel],
  };
}

// ---------------------------------------------------------------- circuito, coche y salida de un modo
const vueltasDe = (id, c, coches = 6) => (id === 'eliminacion' ? vueltasEliminacion(c, coches) : id === 'derrape' ? vueltasDerrape(c) : id === 'radares' ? vueltasRadares(c) : 1);
const textoVueltas = (id, c, coches) => {
  if (!c.cerrado) return ['Tramo', 'De A a B'];
  const n = vueltasDe(id, c, coches);
  return ['Vueltas', id === 'eliminacion' ? n + ' (con ' + coches + ' coches)' : String(n)];
};
const umbralesCache = new Map();
function umbralesDe(ui, c) {
  if (umbralesCache.has(c.id)) return Promise.resolve(umbralesCache.get(c.id));
  return ui.pistas.get(c.id).then((p) => { if (!p || !p.linea) return null; const T = new Track(p), u = umbralesDerrape(T, T.closed ? vueltasDerrape(c) : 1); umbralesCache.set(c.id, u); return u; });
}
// las marcas del modo en ese circuito (la tarjeta de información de la página de circuito)
function marcasModo(ui, id, c) {
  const m = marcas.de(id, c.id), M = (t, v, s, cls) => h('div.marca' + (cls ? '.' + cls : ''), h('small', t), h('b', v), h('span', s || ''));
  if (id === 'eliminacion') {
    const k = porVueltaDe(c.longitud, sectoresDe(c));
    return h('div.marcas', M('Tu mejor puesto', m ? m.puesto + '.º' : '—', m ? (m.ganadas ? m.ganadas + (m.ganadas === 1 ? ' victoria' : ' victorias') : 'sin victorias') : 'Sin correr todavía'),
      M('Eliminaciones', k === 1 ? 'Una por vuelta' : k + ' por vuelta', k === 1 ? 'en la meta' : 'en la meta y en ' + (k === 2 ? 'un sector' : (k - 1) + ' sectores')));
  }
  if (id === 'derrape') {
    const u = h('div.marca.md-umb', h('small', 'Medallas'), h('b', '…'), h('span', ''));
    umbralesDe(ui, c).then((U) => {
      if (!U) return;
      const n = m ? m.medalla || 0 : 0, sig = n < 4 ? n + 1 : 0;
      cambiar(u, h('small', sig ? 'Para el ' + MEDALLAS[sig].nombre.toLowerCase() : 'Todas'), h('b', sig ? miles(U[sig]) : '✓'),
        h('span.md-umb-l', [1, 2, 3, 4].map((k) => h('i' + (k <= n ? '.si' : ''), medallaSVG(k, { vacia: k > n }), miles(U[k])))));
    });
    return h('div.marcas', M('Tu récord', m ? miles(m.puntos) : '—', m ? ui.coche(m.coche).nombre + (m.combo > 1 ? ' · combo ×' + m.combo : '') : 'Sin puntos todavía'), u);
  }
  if (id === 'radares') {
    const mx = m && m.radar ? Math.max(0, ...m.radar) : 0;
    return h('div.marcas', M('Tu mejor suma', m ? coma(m.suma, 1) : '—', m ? 'km/h · ' + ui.coche(m.coche).nombre : 'Sin medir todavía'),
      M('Tu radar más rápido', mx ? coma(mx, 1) : '—', mx ? 'km/h' : ''));
  }
  return h('div.marcas', M('Tu mejor tiempo', m && m.ms ? tiempo(m.ms) : '-:--.---', m && m.ms ? ui.coche(m.coche).nombre : 'Sin terminar todavía'),
    M('Victorias', m ? String(m.ganadas || 0) : '0', m && m.puesto < 99 ? 'mejor puesto ' + m.puesto + '.º' : ''));
}

export function pModoCircuito(ui, { modo = 'derrape', circuito } = {}) {
  const M = MODOS_UI[modo] || MODOS_UI.derrape, st = ui.settings;
  const lista = ui.circuitos.filter(M.vale);
  const riv = st ? clamp(st.get('rivales') || 5, modo === 'eliminacion' ? 3 : 1, 7) : 5;
  const c0 = circuito && lista.find((c) => c.id === circuito) ? circuito : (st && lista.find((c) => c.id === st.get('circuito')) ? st.get('circuito') : lista[0].id);
  return pCircuito(ui, {
    modo, circuito: c0, titulo: M.nombre, lista, pasos: PASOS, boton: 'Elegir coche',
    marcasDe: (c) => marcasModo(ui, modo, c), vueltasDe: (c) => textoVueltas(modo, c, riv + 1),
    alElegir: (c) => { ui.ajuste('circuito', c.id); ui.ir('modo-coche', { modo, circuito: c.id }); },
  });
}
export function pModoCoche(ui, { modo = 'derrape', circuito } = {}) {
  const M = MODOS_UI[modo] || MODOS_UI.derrape;
  return pCoche(ui, { modo, circuito, titulo: M.nombre, pasos: PASOS, boton: 'Continuar', alElegir: (k) => ui.ir('modo-salida', { modo, circuito, coche: k.id }) });
}
export function pModoSalida(ui, { modo = 'derrape', circuito, coche } = {}) {
  const M = MODOS_UI[modo] || MODOS_UI.derrape, st = ui.settings;
  let c = ui.circuito(circuito || (st && st.get('circuito')));
  if (!c || !M.vale(c)) c = ui.circuitos.find(M.vale);
  const k = ui.coche(coche || (st && st.get('coche'))), color = ui.colorDe(k);
  let rivales = st ? st.get('rivales') : 5, dif = st ? st.get('dificultad') : 1;
  if (modo === 'eliminacion') rivales = clamp(rivales, 3, 7); else rivales = clamp(rivales, 1, 7);
  const filas = [];
  // las vueltas las pone el modo
  const tV = tx(), tVn = tx();
  const pintaV = () => { const [, v] = textoVueltas(modo, c, rivales + 1); tV.data = v; tVn.data = modo === 'eliminacion' ? rivales + ' eliminaciones, una por rival' : !c.cerrado ? 'Una pasada de punta a punta' : 'Las de la prueba: ' + (modo === 'derrape' ? 'cuenta lo que derrapas' : 'cada vuelta, otra pasada por los radares'); };
  pintaV();
  filas.push(h('div.fila.fila-sel.fija.md-fija', h('div.fila-e', h('span', c.cerrado ? 'Vueltas' : 'Recorrido'), h('small', tVn)), h('div.fila-c', h('div.sel-m', h('b.sel-v', tV)))));
  if (M.rivales) {
    const min = modo === 'eliminacion' ? 3 : 1;
    filas.push(selector({ etiqueta: 'Rivales', nota: modo === 'eliminacion' ? 'Cuantos más, más vueltas y más eliminaciones' : 'Coches en la parrilla además del tuyo', opciones: Array.from({ length: 8 - min }, (_, i) => ({ v: i + min, t: String(i + min) })), valor: rivales,
      alCambiar: (v) => { rivales = v; ui.ajuste('rivales', v); ui._son('mover'); pintaV(); } }));
    filas.push(selector({ etiqueta: 'Dificultad', nota: 'Lo rápido que ruedan los rivales', opciones: [{ v: 0, t: 'Fácil' }, { v: 1, t: 'Normal' }, { v: 2, t: 'Difícil' }], valor: dif,
      alCambiar: (v) => { dif = v; ui.ajuste('dificultad', v); ui._son('mover'); } }));
  }
  filas.push(selector({ etiqueta: 'Hora del día', opciones: ui.horas, valor: st ? st.get('hora') : ui.horas[0].v, ciclo: true, alCambiar: (v) => { ui.ajuste('hora', v); ui._son('mover'); } }));
  filas.push(selector({ etiqueta: 'Clima', nota: 'Con lluvia los neumáticos agarran menos', opciones: ui.climas, valor: (st && st.get('clima')) || 'despejado', ciclo: true, alCambiar: (v) => { ui.ajuste('clima', v); ui._son('mover'); } }));
  filas.push(interruptor({ etiqueta: 'Modo fácil', nota: 'Farolas y árboles no te paran: pasas a través', valor: st && st.get('facil'), alCambiar: (v) => { ui.ajuste('facil', v); ui._son('mover'); } }));
  filas.push(interruptor({ etiqueta: 'Ayuda de trazada', nota: 'Pinta en el asfalto la línea ideal y dónde frenar', valor: st && st.get('ayudaTrazada'), alCambiar: (v) => { ui.ajuste('ayudaTrazada', v); ui._son('mover'); } }));
  const jugar = () => {
    ui.emit('jugar', { modo, circuito: c.id, coche: k.id, color, vueltas: vueltasDe(modo, c, rivales + 1), rivales: M.rivales ? rivales : 0, dificultad: dif });
  };
  const m = marcas.de(modo, c.id);
  const marca = modo === 'derrape' ? [m ? miles(m.puntos) : '—', 'Tu récord'] : modo === 'radares' ? [m ? coma(m.suma, 1) + ' km/h' : '—', 'Tu mejor suma']
    : modo === 'punta' ? [m && m.ms ? tiempo(m.ms) : '-:--.---', 'Tu mejor tiempo'] : [m ? m.puesto + '.º' : '—', 'Tu mejor puesto'];
  const bt = boton(M.rivales ? 'A la parrilla' : 'A la pista', { ico: 'play', clase: 'bt-pral bt-salida', alPulsar: jugar });
  const el = h('section.p-sel.p-salida.md-salida',
    cabecera(ui, { titulo: M.nombre, sub: 'Prepara la salida', pasos: PASOS, paso: 2 }),
    h('div.salida-cuerpo',
      h('div.panel.salida-op.an', { style: { '--i': 0 } }, h('h3', ico(M.ico), M.lema), filas),
      h('div.salida-res.an', { style: { '--i': 2 } },
        h('div.res-circ', miniTrazado(ui, c.id, 'grande'),
          h('div', h('small', c.lugar), h('b', c.nombre), h('span', km(c.longitud) + ' · ' + c.desnivel + ' m de desnivel'), dificultad(c.dificultad))),
        h('div.res-coche', silueta(k.id, hex(color)),
          h('div', h('small', k.clase), h('b', k.nombre), h('span', k.ficha.cv + ' CV · tracción ' + k.traccion.toLowerCase()))),
        h('div.res-marca', h('small', marca[1]), h('b', marca[0])),
        bt)));
  return {
    id: 'salida', el, velo: 'izq abajo arriba', ayuda: [['mover', 'Mover'], ['lados', 'Cambiar'], ['ok', 'Empezar'], ['atras', 'Atrás']],
    entrar() { ui.vista({ tipo: 'coche', coche: k.id, color, circuito: c.id }); },
    foco: () => bt,
  };
}

// ---------------------------------------------------------------- el HUD de cada modo
// Encima del HUD de la carrera (ui/hud.js), en su misma capa. Lo que no pinta un modo se esconde con CSS
// (.hud[data-modo=…], css/modos.css). Cada fotograma solo se tocan los textos que cambian.
class HudModos {
  constructor(ui) { this.ui = ui; this.el = null; this.modo = null; this.c = {}; this.d = {}; }
  get capa() { return this.ui.hud.capa; }
  montar(modo, d) {
    this.quitar();
    this.modo = modo; this.d = d || {}; this.c = {};
    this.compacto = !!this.ui.tactil || (typeof innerHeight === 'number' && innerHeight <= 540);
    const raiz = this.el = h('div.md-hud', { dataset: { modo } });
    raiz.classList.toggle('compacto', this.compacto);
    this.elCarteles = h('div.md-carteles');
    const f = this['_m_' + modo];
    if (f) f.call(this, raiz, this.d);
    raiz.appendChild(this.elCarteles);
    this.capa.appendChild(raiz);
  }
  quitar(modo) {
    if (modo && modo !== this.modo) return;
    if (this.el) this.el.remove();
    this.el = null; this.modo = null;
    clearTimeout(this._tLect);
  }
  frame(e) { if (this.el) { const f = this['_p_' + this.modo]; if (f) f.call(this, e, this.c); } }
  // un cartel breve: el más nuevo arriba, como mucho tres
  cartel(texto, tipo = 'info', o = {}) {
    if (!this.el) return;
    const el = h('div.md-c.md-c-' + tipo, o.medalla ? medallaSVG(o.medalla) : null, h('b', texto), o.sub ? h('small', o.sub) : null);
    const C = this.elCarteles;
    C.insertBefore(el, C.firstChild);
    while (C.children.length > 3) C.lastChild.remove();
    const dura = tipo === 'elim' || tipo === 'fuera' || tipo === 'zona' ? 2600 : tipo === 'medalla' ? 2400 : 1500;
    setTimeout(() => { el.classList.add('sale'); setTimeout(() => el.remove(), 320); }, dura);
  }

  // ---- derrape: puntos arriba a la derecha, el combo bajo el crono
  _m_derrape(R, d) {
    this.tPts = tx('0'); this.tMult = tx('×1'); this.tPend = tx('');
    this.tMed = tx(''); this.tRec = tx(d.mejor ? miles(d.mejor) : '—');
    this.elMedI = h('i.md-med-i'); this.elProg = h('i');
    this.elBarra = h('i');
    this.elPts = h('div.md-pts',
      h('small', 'Puntos'), h('b.md-pts-n', this.tPts),
      h('div.md-pts-med', this.elMedI, h('span', this.tMed), h('div.md-prog', this.elProg)),
      h('div.md-pts-rec', h('small', 'Récord'), h('b', this.tRec)));
    this.elCombo = h('div.md-combo', h('b.md-mult', this.tMult), h('div.md-combo-c', h('span.md-pend', this.tPend), h('div.md-barra', this.elBarra)));
    R.append(this.elPts, this.elCombo);
  }
  _p_derrape(e, c) {
    const pts = Math.round(e.puntos);
    if (pts !== c.pts) { const sube = c.pts != null && pts > c.pts; c.pts = pts; this.tPts.data = miles(pts); if (sube) { this.elPts.classList.remove('sube'); void this.elPts.offsetWidth; this.elPts.classList.add('sube'); } }
    const mult = e.combo ? e.mult : 0;
    if (mult !== c.mult) {
      c.mult = mult; this.elCombo.classList.toggle('ver', mult > 0);
      if (mult) { this.tMult.data = '×' + mult; this.elCombo.dataset.n = mult >= 8 ? 3 : mult >= 4 ? 2 : 1; this.elCombo.classList.remove('pum'); void this.elCombo.offsetWidth; this.elCombo.classList.add('pum'); }
    }
    const pend = mult ? Math.round(e.enJuego / 10) * 10 : 0;
    if (pend !== c.pend) { c.pend = pend; this.tPend.data = '+' + miles(pend); }
    const b = mult ? Math.round(e.barra * 100) : 0;
    if (b !== c.b) { c.b = b; this.elBarra.style.transform = 'scaleX(' + (b / 100) + ')'; }
    const vivo = !!(mult && e.derrapando); if (vivo !== c.vivo) { c.vivo = vivo; this.elCombo.classList.toggle('vivo', vivo); }
    const cerca = !!(vivo && e.cerca); if (cerca !== c.cerca) { c.cerca = cerca; this.elCombo.classList.toggle('cerca', cerca); }
    if (e.objetivoN !== c.on) {
      c.on = e.objetivoN;
      this.tMed.data = e.objetivoN ? MEDALLAS[e.objetivoN].nombre + ' · ' + miles(e.objetivo) : 'Platino conseguido';
      cambiar(this.elMedI, medallaSVG(e.objetivoN || 4, { vacia: !!e.objetivoN }));
      this.elPts.dataset.m = e.medalla;
    }
    const k = e.objetivoN ? Math.round(clamp((e.total - e.desde) / Math.max(1, e.objetivo - e.desde), 0, 1) * 100) : 100;
    if (k !== c.k) { c.k = k; this.elProg.style.transform = 'scaleX(' + (k / 100) + ')'; }
    const rec = e.mejor > 0 && e.total > e.mejor; if (rec !== c.rec) { c.rec = rec; this.elPts.classList.toggle('record', rec); this.tRec.data = rec ? '¡Superado!' : e.mejor ? miles(e.mejor) : '—'; }
  }

  // ---- radares: la suma arriba a la derecha, el próximo radar abajo y la lectura al pasar
  _m_radares(R, d) {
    this.tSuma = tx('0,0'); this.tCuenta = tx('0 de ' + (d.pasos || 0)); this.tSumaRec = tx(d.marcaSuma ? coma(d.marcaSuma, 1) : '—');
    this.elSuma = h('div.md-suma', h('small', 'Suma de radares'), h('div.md-suma-n', h('b', this.tSuma), h('i', 'km/h')), h('span', this.tCuenta),
      h('div.md-pts-rec', h('small', 'Récord'), h('b', this.tSumaRec)));
    this.tSigN = tx(''); this.tSigD = tx(''); this.tSigM = tx(''); this.elSigB = h('i');
    this.elSig = h('div.md-sig', h('i.md-sig-i', ico('modo-radar')), h('div.md-sig-t', h('small', this.tSigN), h('b', this.tSigD), h('span', this.tSigM)), h('div.md-sig-b', this.elSigB));
    this.tLecN = tx(''); this.tLecV = tx(''); this.tLecD = tx('');
    this.elLect = h('div.md-lect', h('small', this.tLecN), h('div.md-lect-v', h('b', this.tLecV), h('i', 'km/h')), h('span', this.tLecD));
    R.append(this.elSuma, this.elSig, this.elLect);
  }
  _p_radares(e, c) {
    const s = Math.round(e.suma * 10);
    if (s !== c.s) { const sube = c.s != null; c.s = s; this.tSuma.data = coma(e.suma, 1); this.tCuenta.data = e.n + ' de ' + e.de; if (sube) { this.elSuma.classList.remove('sube'); void this.elSuma.offsetWidth; this.elSuma.classList.add('sube'); } }
    const rec = e.marcaSuma > 0 && e.suma > e.marcaSuma; if (rec !== c.rec) { c.rec = rec; this.elSuma.classList.toggle('record', rec); this.tSumaRec.data = rec ? '¡Superado!' : e.marcaSuma ? coma(e.marcaSuma, 1) : '—'; }
    const ver = e.sig >= 0; if (ver !== c.ver) { c.ver = ver; this.elSig.classList.toggle('ver', ver); }
    if (!ver) return;
    if (e.sig !== c.sig) { c.sig = e.sig; this.tSigN.data = 'Radar ' + (e.sig + 1) + ' de ' + this.d.radares.length; }
    const dm = Math.round(e.dist / 10) * 10; if (dm !== c.dm) { c.dm = dm; this.tSigD.data = metros(e.dist); }
    const mk = Math.round(e.marca * 10); if (mk !== c.mk) { c.mk = mk; this.tSigM.data = e.marca ? 'Marca ' + coma(e.marca, 1) + ' km/h' : 'Sin marca'; }
    const k = Math.round(clamp(1 - e.dist / 500, 0, 1) * 50); if (k !== c.k) { c.k = k; this.elSigB.style.transform = 'scaleX(' + (k / 50) + ')'; this.elSig.classList.toggle('cerca', e.dist < 160); }
  }
  // al pasar por un radar
  radar(x) {
    if (!this.el || this.modo !== 'radares') return;
    this.tLecN.data = 'Radar ' + (x.i + 1) + (this.d.vueltas > 1 ? ' · vuelta ' + x.vuelta : '');
    this.tLecV.data = coma(x.kmh, 1);
    this.tLecD.data = x.antes ? (x.mejora ? 'Nueva marca · ' : 'Marca ' + coma(x.antes, 1) + ' · ') + signo(Math.round((x.kmh - x.antes) * 10) / 10, 1) : 'Primera marca';
    const el = this.elLect, R = this.el; el.className = 'md-lect'; void el.offsetWidth; el.className = 'md-lect ver' + (x.mejora ? ' mejora' : '');
    // (poco rato, y en el sitio del próximo radar, que se aparta mientras: no tapan entre los dos el centro de la calle)
    R.classList.add('lectura');
    clearTimeout(this._tLect); this._tLect = setTimeout(() => { el.classList.remove('ver'); R.classList.remove('lectura'); }, this.compacto ? 1800 : 2200);
  }

  // ---- eliminación: el próximo punto y la torre de posiciones a la derecha
  _m_eliminacion(R, d) {
    this.tPunto = tx(''); this.tDist = tx(''); this.tQuedan = tx('');
    this.elSigE = h('div.md-esig', h('small', 'Próxima eliminación'), h('div.md-esig-t', h('b', this.tPunto), h('i', this.tDist)), h('span', this.tQuedan));
    this.filas = [];
    const n = d.coches || 8;
    for (let i = 0; i < n; i++) {
      const f = { p: tx(String(i + 1)), n: tx(''), g: tx(''), col: h('i.md-t-c') };
      f.el = h('div.md-t', h('b.md-t-p', f.p), f.col, h('span.md-t-n', f.n), h('span.md-t-h', f.g));
      this.filas.push(f);
    }
    this.elTorre = h('div.md-torre', this.filas.map((f) => f.el));
    this.tZona = tx('');
    this.elZona = h('div.md-zona', h('b', 'Zona de eliminación'), h('span', this.tZona));
    this.elVineta = h('div.md-vineta');
    R.append(this.elVineta, h('div.md-elim', this.elSigE, this.elTorre), this.elZona);
  }
  _p_eliminacion(e, c) {
    if (!e.activo) return;
    const fin = e.ronda >= e.rondas;
    const pt = e.yoFuera ? 'Eliminado' : fin ? 'Último superviviente' : e.punto + (e.puntoVuelta ? ' · V' + e.puntoVuelta : '');
    if (pt !== c.pt) { c.pt = pt; this.tPunto.data = pt; this.elSigE.classList.toggle('fuera', !!e.yoFuera); }
    const dm = e.yoFuera || fin ? -1 : Math.round(e.dist / 10) * 10; if (dm !== c.dm) { c.dm = dm; this.tDist.data = dm < 0 ? '' : metros(e.dist); }
    const q = e.quedan + '/' + e.total + '/' + e.ronda; if (q !== c.q) { c.q = q; this.tQuedan.data = 'Quedan ' + e.quedan + ' de ' + e.total + ' · ronda ' + Math.min(e.ronda + 1, e.rondas) + ' de ' + e.rondas; }
    const zona = !!e.zona; if (zona !== c.zona) { c.zona = zona; this.el.classList.toggle('zona', zona); }
    if (zona) { const g = e.peligro == null ? -1 : Math.round(e.peligro * 10); if (g !== c.g) { c.g = g; this.tZona.data = g < 0 ? 'Eres el último' : 'A ' + coma(e.peligro, 1) + ' s de ' + e.penultimo; } }
    const T = e.torre || [], F = this.filas;
    // en un móvil, tres filas como mucho: el de delante, tú y el último en pista (el que caería)
    let yo = -1; if (this.compacto) for (let i = 0; i < T.length; i++) if (T[i].yo) { yo = i; break; }
    for (let i = 0; i < F.length; i++) {
      const f = F[i], t = T[i];
      if (!t) { if (f.vis !== false) { f.vis = false; f.el.style.display = 'none'; } continue; }
      const vis = !this.compacto || t.yo || t.zona || (!t.fuera && (i === yo - 1 || (yo < 0 && i === 0)));
      if (vis !== f.vis) { f.vis = vis; f.el.style.display = vis ? '' : 'none'; }
      if (t.nombre !== f.nombre) { f.nombre = t.nombre; f.n.data = t.nombre; }
      if (t.color !== f.color) { f.color = t.color; f.col.style.background = hex(t.color); }
      const cls = (t.yo ? 'yo ' : '') + (t.fuera ? 'fuera ' : '') + (t.zona ? 'zona' : '');
      if (cls !== f.cls) { f.cls = cls; f.el.className = 'md-t ' + cls; }
      const g = t.fuera ? 'Fuera' : t.hueco == null ? (i === 0 ? 'Líder' : '') : '+' + coma(t.hueco, 1);
      if (g !== f.gt) { f.gt = g; f.g.data = g; }
    }
  }

  // ---- punta a punta: la tira del recorrido y a cuánto van el de delante y el de detrás
  _m_punta(R, d) {
    this.puntos = [];
    for (let i = 0; i < 8; i++) { const el = h('i.md-r-c'); this.puntos.push({ el, k: -1, color: -1, yo: null }); }
    this.elHecho = h('i.md-r-hecho');
    this.tFalta = tx('');
    this.elRuta = h('div.md-ruta',
      h('div.md-r-ab', h('b', d.origen || 'Salida'), h('span', km(d.largo || 0)), h('b', d.destino || 'Meta')),
      h('div.md-r-tira', h('i.md-r-l'), this.elHecho, this.puntos.map((p) => p.el), h('i.md-r-a'), h('i.md-r-b')),
      h('div.md-r-falta', h('small', 'Faltan'), h('b', this.tFalta)));
    this.tDel = tx(''); this.tDelH = tx(''); this.tDet = tx(''); this.tDetH = tx('');
    this.elDel = h('div.md-h.del', h('small', 'Delante'), h('span', this.tDel), h('b', this.tDelH));
    this.elDet = h('div.md-h.det', h('small', 'Detrás'), h('span', this.tDet), h('b', this.tDetH));
    R.append(this.elRuta, h('div.md-huecos', this.elDel, this.elDet));
  }
  _p_punta(e, c) {
    const P = this.puntos, L = e.coches || [];
    for (let i = 0; i < P.length; i++) {
      const p = P[i], x = L[i];
      if (!x) { if (p.k !== -2) { p.k = -2; p.el.style.display = 'none'; } continue; }
      if (p.k === -2) p.el.style.display = '';
      const k = Math.round(x.k * 400);
      if (k !== p.k) { p.k = k; p.el.style.left = (k / 4) + '%'; }
      if (x.color !== p.color) { p.color = x.color; p.el.style.background = hex(x.color); }
      if (x.yo !== p.yo) { p.yo = x.yo; p.el.classList.toggle('yo', x.yo); }
    }
    const k = Math.round(e.k * 400); if (k !== c.k) { c.k = k; this.elHecho.style.transform = 'scaleX(' + (k / 400) + ')'; }
    const f = Math.round(e.falta / 10); if (f !== c.f) { c.f = f; this.tFalta.data = e.falta > 0 ? metros(e.falta) : 'Meta'; }
    if (e.delante !== c.del) { c.del = e.delante; this.tDel.data = e.delante || ''; this.elDel.classList.toggle('ver', !!e.delante); }
    const hd = e.hDelante == null ? -1 : Math.round(e.hDelante * 10); if (hd !== c.hd) { c.hd = hd; this.tDelH.data = hd < 0 ? '' : '−' + coma(e.hDelante, 1) + ' s'; }
    if (e.detras !== c.det) { c.det = e.detras; this.tDet.data = e.detras || ''; this.elDet.classList.toggle('ver', !!e.detras); }
    const hb = e.hDetras == null ? -1 : Math.round(e.hDetras * 10); if (hb !== c.hb) { c.hb = hb; this.tDetH.data = hb < 0 ? '' : '+' + coma(e.hDetras, 1) + ' s'; }
  }
}

export function instalarModos(ui) { ui.modosHud = new HudModos(ui); return ui.modosHud; }

// ---------------------------------------------------------------- resultados
// una tabla con la puntuación de cada uno (en una copa, con los rivales simulados y los puntos de la copa)
function tablaPuntos(ui, d, copa, titulo, valor, extra) {
  const T = d.tabla || [];
  if (T.length < 2 && !copa) return null;
  const lider = T.length ? T[0] : null;
  return h('div.panel.re-tabla.an' + (copa ? '.con-pts' : ''), { style: { '--i': 4 } },
    h('h3', titulo, copa ? h('i', 'Puntos') : null),
    h('div.re-lista', T.map((f, i) => { const pts = copa ? copa.puntosDe(f) : null; return h('div.re-f' + (f.yo ? '.yo' : '') + (f.abandono ? '.aband' : ''),
      h('span.re-p', f.abandono ? '—' : i + 1), h('span.re-n', f.nombre || 'Piloto', f.yo ? h('i', 'Tú') : null), h('span.re-k', ui.coche(f.coche).nombre),
      h('span.re-t', f.abandono ? 'Abandono' : valor(f, lider, i)), h('span.re-m', extra ? extra(f, lider, i) : ''),
      copa ? h('span.re-pts' + (pts ? '' : '.cero'), pts ? '+' + pts : '0') : null); })));
}
const filaDato = (t, v, s) => h('div.md-re-d', h('small', t), h('b', v), s ? h('span', s) : null);

export function resultadoModo(ui, d, copa) {
  const x = d.modoRes;
  if (!x || !MODOS_UI[d.modo]) return null;
  const sello = (t) => h('div.re-sello.an', { style: { '--i': 1 } }, icono('rayo'), t);
  if (x.tipo === 'derrape') {
    const U = x.umbrales || [0, 0, 0, 0, 0];
    const titular = h('div.re-tit.md-re-tit' + (x.record ? '.record' : ''),
      x.record ? sello(x.antes ? 'Nuevo récord de derrape' : 'Primera marca') : null,
      h('small.an', { style: { '--i': 2 } }, x.medalla ? 'Medalla de ' + MEDALLAS[x.medalla].nombre.toLowerCase() : 'Puntos de derrape'),
      h('div.md-re-pts.an', { style: { '--i': 3 } }, x.medalla ? medallaSVG(x.medalla) : null, h('b.re-tiempo', miles(x.puntos))),
      h('p.re-comp.an', { style: { '--i': 4 } },
        x.antes ? h('span.re-par', h('span', x.record ? 'Récord anterior' : 'Tu récord'), h('b', miles(x.antes)), h('i.' + (x.puntos >= x.antes ? 'bien' : 'mal'), signo(x.puntos - x.antes))) : h('span', 'Tu primera marca en este circuito'),
        d.de > 1 ? h('span.re-par', h('span', 'Puesto'), h('b', d.puesto + '.º de ' + d.de)) : null),
      copa ? copa.sello : null);
    const panel = h('div.panel.md-re-panel.an', { style: { '--i': 3 } },
      h('h3', 'Tu derrape'),
      h('div.md-re-meds', [1, 2, 3, 4].map((k) => h('div' + (k <= x.medalla ? '.si' : ''), medallaSVG(k, { vacia: k > x.medalla }), h('small', MEDALLAS[k].nombre), h('b', miles(U[k]))))),
      h('div.md-re-datos',
        filaDato('Mejor combo', '×' + (x.combo || 1)), filaDato('Mejor derrape', miles(x.banco || 0), 'puntos de un combo'),
        filaDato('Combos', miles(x.combos || 0), (x.perdidos || 0) + ' perdidos'), filaDato('De lado', seg(x.tiempo), metros(x.metros || 0)),
        (x.porVuelta || []).length > 1 ? filaDato('Por vuelta', x.porVuelta.map((p) => miles(p)).join(' · ')) : null));
    return { titular, panel, tabla: tablaPuntos(ui, d, copa, 'Clasificación de la prueba', (f, l, i) => miles(f.puntos), (f, l, i) => (i && l ? signo(f.puntos - l.puntos) : '')), sinVueltas: true, sinSectores: true };
  }
  if (x.tipo === 'radares') {
    const titular = h('div.re-tit.md-re-tit' + (x.record ? '.record' : ''),
      x.record ? sello(x.antes ? 'Nuevo récord de radares' : 'Primera marca') : null,
      h('small.an', { style: { '--i': 2 } }, 'Suma de radares'),
      h('div.md-re-pts.an', { style: { '--i': 3 } }, h('b.re-tiempo', coma(x.suma, 1)), h('i.md-re-u', 'km/h')),
      h('p.re-comp.an', { style: { '--i': 4 } },
        x.antes ? h('span.re-par', h('span', x.record ? 'Récord anterior' : 'Tu récord'), h('b', coma(x.antes, 1)), h('i.' + (x.suma >= x.antes ? 'bien' : 'mal'), signo(Math.round((x.suma - x.antes) * 10) / 10, 1))) : h('span', 'Tu primera marca en este circuito'),
        h('span.re-par', h('span', 'Punta'), h('b', coma(x.vmax || 0, 1) + ' km/h'))),
      copa ? copa.sello : null);
    const panel = h('div.panel.md-re-panel.an', { style: { '--i': 3 } },
      h('h3', 'Radar a radar'),
      h('div.md-re-radares', (x.radares || []).map((r, i) => {
        const L = (x.lecturas || []).filter((l) => l.i === i), mej = r.mejor > r.antes && r.antes > 0;
        return h('div.md-re-r' + (mej ? '.mejora' : ''), h('b.md-re-rn', String(i + 1)),
          h('div', h('span', 'Recta de ' + r.recta + ' m'), h('small', L.map((l) => coma(l.kmh, 1)).join(' · ') || 'Sin pasar')),
          h('div.md-re-rv', h('b', r.mejor ? coma(r.mejor, 1) : '—'), h('small', r.antes ? (mej ? 'Marca ' + signo(Math.round((r.mejor - r.antes) * 10) / 10, 1) : 'Marca ' + coma(r.antes, 1)) : r.mejor ? 'Primera marca' : '')));
      })));
    return { titular, panel, tabla: tablaPuntos(ui, d, copa, 'Clasificación de la prueba', (f) => coma(f.puntos, 1), (f, l, i) => (i && l ? signo(Math.round((f.puntos - l.puntos) * 10) / 10, 1) : 'km/h')), sinVueltas: true, sinSectores: true };
  }
  if (x.tipo === 'eliminacion' && !x.sin) {
    const p = d.puesto || 0;
    const lema = p === 1 ? '¡Último superviviente!' : x.yoFuera ? 'Eliminado en la ronda ' + (x.superadas + 1) : 'Carrera terminada';
    const titular = h('div.re-tit' + (p === 1 ? '.record' : ''),
      h('small.an', { style: { '--i': 1 } }, lema),
      h('div.re-puesto.an', { style: { '--i': 2 } }, h('b', p + '.º'), h('i', 'de ' + d.de)),
      h('p.re-comp.an', { style: { '--i': 3 } }, h('span.re-par', h('span', 'Rondas superadas'), h('b', x.superadas + ' de ' + x.rondas)), h('span.re-par', h('span', 'Mejor vuelta'), h('b', tiempo(d.mejor)))),
      x.record && x.antes ? h('div.re-sello.an', { style: { '--i': 4 } }, icono('rayo'), 'Tu mejor puesto aquí') : null,
      copa ? copa.sello : null);
    const tabla = h('div.panel.re-tabla.md-re-elim.an' + (copa ? '.con-pts' : ''), { style: { '--i': 4 } },
      h('h3', 'Orden de eliminación', copa ? h('i', 'Puntos') : null),
      h('div.re-lista', (d.tabla || []).map((f, i) => { const pts = copa ? copa.puntosDe(f) : null; const el = f.eliminado; return h('div.re-f' + (f.yo ? '.yo' : '') + (el ? '.md-fuera' : '.md-gana'),
        h('span.re-p', i + 1), h('span.re-n', f.nombre || 'Piloto', f.yo ? h('i', 'Tú') : null), h('span.re-k', ui.coche(f.coche).nombre),
        h('span.re-t', el ? 'Ronda ' + el.ronda : i === 0 ? (x.yoFuera && x.superadas + 1 < x.rondas ? 'En cabeza' : 'Gana') : 'Sigue'), h('span.re-m', el ? 'V' + el.vuelta + ' · ' + el.punto : tiempo(f.mejor)),
        copa ? h('span.re-pts' + (pts ? '' : '.cero'), pts ? '+' + pts : '0') : null); })));
    return { titular, tabla, sinVueltas: false };
  }
  if (x.tipo === 'punta') {
    const p = d.puesto || 0, yo = (d.tabla || []).find((f) => f.yo), ab = !!(yo && yo.abandono);
    const titular = h('div.re-tit' + (p === 1 && !ab ? '.record' : ''),
      h('small.an', { style: { '--i': 1 } }, ab ? 'Abandono' : p === 1 ? '¡Victoria de punta a punta!' : p === 2 ? 'Segundo puesto' : p === 3 ? 'Tercer puesto' : 'Llegada a meta'),
      h('div.re-puesto.an', { style: { '--i': 2 } }, h('b', ab ? '—' : p + '.º'), h('i', 'de ' + d.de)),
      h('p.re-comp.an', { style: { '--i': 3 } }, h('span.re-par.md-re-ruta', h('span', x.origen), icono('der'), h('span', x.destino)), h('span.re-par', h('span', 'Tiempo'), h('b', tiempo(d.total))),
        x.antes && x.ms ? h('span.re-par', h('span', x.record ? 'Antes' : 'Tu mejor'), h('b', tiempo(x.antes)), h('i.' + (x.ms <= x.antes ? 'bien' : 'mal'), delta(x.ms - x.antes))) : null),
      x.record ? h('div.re-sello.an', { style: { '--i': 4 } }, icono('rayo'), x.antes ? 'Mejor tiempo de la ruta' : 'Primer tiempo de la ruta') : null,
      copa ? copa.sello : null);
    return { titular, sinVueltas: true };
  }
  return null;
}
