// Campeonato en la interfaz: las copas con su detalle, la salida de una copa (dificultad, coche y color), la
// clasificación entre pruebas, el podio final y lo que añade a la pantalla de resultados. Datos: game/campeonato.js.
import { h, cambiar, poner, miles, hex, svg, km } from './dom.js';
import { icono, silueta } from './iconos.js';
import { boton, cabecera, selector, muestra } from './piezas.js';
import { miniTrazado } from './menus.js';
import { ico } from './perfil.js';
import { campeonato, COPAS, DIFICULTADES, HORAS, CLIMAS, PUNTOS, PUNTOS_VUELTA, TROFEOS, copaDe, modoDe, trofeoDe } from '../game/campeonato.js';
import { perfil, PINTURAS } from '../game/perfil.js';

const TIPOS = { circuito: 'Circuito', tramo: 'Tramo', sprint: 'Sprint' };
const T = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const HORA_ICO = {
  manana: T('<path d="M2.5 18.5h19M6.5 18.5a5.5 5.5 0 0 1 11 0"/><path d="M12 4.5v3M9.8 6.2L12 4l2.2 2.2M4.6 11.6l1.5 1M19.4 11.6l-1.5 1"/>'),
  mediodia: T('<circle cx="12" cy="12" r="4.2"/><path d="M12 2.8v2.4M12 18.8v2.4M2.8 12h2.4M18.8 12h2.4M5.5 5.5l1.7 1.7M16.8 16.8l1.7 1.7M5.5 18.5l1.7-1.7M16.8 7.2l1.7-1.7"/>'),
  tarde: T('<circle cx="12" cy="11" r="4"/><path d="M3 19.5h18M12 3v1.8M5.6 5.6l1.3 1.3M18.4 5.6l-1.3 1.3M3.4 11h1.8M18.8 11h1.8M7 16.5h10"/>'),
  atardecer: T('<path d="M2.5 16.5h19M6.5 16.5a5.5 5.5 0 0 1 11 0M5 20h14"/><path d="M12 4v4.5M9.8 6.5L12 8.7l2.2-2.2M4.6 9.6l1.5 1M19.4 9.6l-1.5 1"/>'),
};
export const icoHora = (hora) => (HORA_ICO[hora] ? svg(HORA_ICO[hora], 'ico') : hora === 'noche' ? ico('luna') : null);
export const icoClima = (c) => (c === 'lluvia' ? ico('lluvia') : null);
// la hora y el tiempo de una prueba, en una etiqueta
export function ambiente(p) {
  return h('span.cp-amb' + (p.hora === 'noche' ? '.noche' : '') + (p.clima === 'lluvia' ? '.lluvia' : ''),
    icoHora(p.hora || 'tarde'), h('span', HORAS[p.hora || 'tarde'] || 'Tarde'),
    p.clima && p.clima !== 'despejado' ? [icoClima(p.clima), h('span', CLIMAS[p.clima] || p.clima)] : null);
}

// trofeo: 3 oro · 2 plata · 1 bronce · 0 sin podio (solo el contorno)
export function trofeoSVG(n, clase = '') {
  const id = ['nada', 'bronce', 'plata', 'oro'][n] || 'nada';
  return svg(`<svg class="trofeo t-${id}${clase ? ' ' + clase : ''}" viewBox="0 0 64 72" aria-hidden="true">`
    + `<path class="t-asa" d="M17 11H8.5a3 3 0 0 0-3 3.2C6 23 11.6 29.6 20 31M47 11h8.5a3 3 0 0 1 3 3.2C58 23 52.4 29.6 44 31"/>`
    + `<path class="t-copa" d="M15 5h34v19a17 17 0 0 1-34 0z"/>`
    + `<path class="t-sombra" d="M32 5h17v19a17 17 0 0 1-17 17z"/>`
    + `<path class="t-brillo" d="M20.5 9.5v13.8a11.8 11.8 0 0 0 4.4 9.2"/>`
    + `<path class="t-pie" d="M27.5 40.5h9v9h-9z"/><path class="t-base" d="M19.5 49.5h25l3.2 8H16.3z"/><path class="t-zocalo" d="M13 57.5h38v9H13z"/>`
    + `<path class="t-estrella" d="M32 11.5l2.6 5.3 5.8.85-4.2 4.1 1 5.8-5.2-2.75-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z"/>`
    + `</svg>`);
}
const TRI = (d) => `<svg viewBox="0 0 10 10" aria-hidden="true"><path d="${d}" fill="currentColor"/></svg>`;
const flecha = (c) => (c > 0 ? h('i.cp-sube', { title: 'Sube ' + c }, svg(TRI('M5 1.2 9.2 8.4H.8z'), 'tri'), h('b', c))
  : c < 0 ? h('i.cp-baja', { title: 'Baja ' + -c }, svg(TRI('M5 8.8 9.2 1.6H.8z'), 'tri'), h('b', -c)) : h('i.cp-igual', '—'));
// el jugador sale con su nombre (o «Piloto», como en la carrera): ya lleva la marca «Tú» al lado
const nombreDe = (ui, f) => (f.yo ? String((ui.settings && ui.settings.get('nombre')) || '').trim() || 'Piloto' : f.nombre);
const chapa = (color) => h('i.cp-chapa', { style: { '--c': hex(color) } });
const ord = (n) => n + '.º';

// estado de una copa en una línea, para la lista y el menú
export function estadoTexto(c) {
  const st = campeonato.estado(c.id), e = campeonato.enCurso(c.id), hi = campeonato.historial(c.id);
  if (st === 'cerrada') return { t: 'Cerrada', clase: 'cerrada' };
  if (st === 'en_curso') return { t: 'Prueba ' + (e.prueba + 1) + ' de ' + c.pruebas.length + (e.prueba ? ' · vas ' + ord(campeonato.puestoMio(c.id)) : ''), clase: 'curso' };
  if (st === 'terminada') return { t: 'Terminada · ' + ord(e.final ? e.final.pos : campeonato.puestoMio(c.id)), clase: 'fin' };
  if (hi && hi.mejor) return { t: hi.mejor === 1 ? 'Ganada' + (hi.ganadas > 1 ? ' ×' + hi.ganadas : '') : 'Mejor puesto: ' + ord(hi.mejor), clase: hi.mejor === 1 ? 'ganada' : 'hecha' };
  return { t: 'Por correr', clase: 'nueva' };
}

// ---------------------------------------------------------------- lista de copas y detalle
export function pCampeonato(ui, { copa } = {}) {
  let sel = COPAS.findIndex((c) => c.id === copa);
  if (sel < 0) { sel = COPAS.findIndex((c) => campeonato.estado(c.id) === 'en_curso'); }
  if (sel < 0) { sel = 0; COPAS.forEach((c, i) => { if (campeonato.abierta(c.id) && !(campeonato.historial(c.id) || {}).mejor) sel = sel || i; }); }
  const det = h('div.panel.cp-det');
  const tarjetas = COPAS.map((c, i) => h('div.cp-copa.an', { role: 'button', 'data-f': true, 'data-son': 'no', style: { '--i': i },
    _alFoco: (raton) => { if (!raton) elige(i); },
    onclick: () => { if (sel === i) principal(); else { ui._son('mover'); elige(i); } } }));
  let bPral = null;
  function pintaTarjeta(i) {
    const c = COPAS[i], st = campeonato.estado(c.id), e = campeonato.enCurso(c.id), hi = campeonato.historial(c.id);
    const tx = estadoTexto(c), hechas = e ? e.prueba : 0;
    const t = tarjetas[i];
    t.className = t.className.replace(/\b(cerrada|curso|fin|ganada|hecha|nueva|sel)\b/g, '').trim();
    t.classList.add(tx.clase);
    if (i === sel) t.classList.add('sel');
    cambiar(t,
      h('div.cp-copa-i', st === 'cerrada' ? icono('candado') : trofeoSVG(hi && hi.mejor ? trofeoDe(hi.mejor) : 0)),
      h('div.cp-copa-t', h('small', c.final ? 'Final' : 'Copa ' + (i + 1)), h('b', c.nombre), h('span', tx.t)),
      h('div.cp-puntos', c.pruebas.map((_, k) => h('i' + (k < hechas ? '.si' : k === hechas && st === 'en_curso' ? '.ahora' : '')))));
  }
  function pintaDet() {
    const c = COPAS[sel], st = campeonato.estado(c.id), e = campeonato.enCurso(c.id), hi = campeonato.historial(c.id);
    const req = c.requiere ? copaDe(c.requiere) : null;
    const filas = c.pruebas.map((p, k) => {
      const ci = ui.circuito(p.circuito), r = e && e.resultados[k], mio = r ? r.filas.find((f) => f.id === 'yo') : null;
      const ahora = st === 'en_curso' && e.prueba === k, m = modoDe(p);
      return h('div.cp-pr' + (r ? '.hecha' : '') + (ahora ? '.ahora' : ''),
        h('i.cp-pr-n', k + 1),
        miniTrazado(ui, p.circuito),
        h('div.cp-pr-t', h('b', ci.nombre), h('span', (p.modo && p.modo !== 'carrera' ? m.nombre + ' · ' : '') + (TIPOS[ci.tipo] || 'Sprint') + ' · ' + km(ci.longitud) + ' · ' + m.texto(p))),
        ambiente(p),
        mio ? h('div.cp-pr-r', h('b', ord(mio.puesto)), h('span', '+' + mio.puntos)) : ahora ? h('div.cp-pr-r.sig', h('small', 'Siguiente')) : h('div.cp-pr-r'));
    });
    const riv = c.rivales.map((r) => h('div.cp-riv', chapa(r.color), h('b', r.nombre), h('span', r.barrio)));
    const pr = c.premio || {}, pint = pr.pintura ? PINTURAS.find((p) => p.id === pr.pintura) : null, sig = COPAS.find((x) => x.requiere === c.id);
    const premios = h('div.cp-premios',
      pr.titulo ? h('div.cp-prem', ico('insignia'), h('div', h('small', 'Título'), h('b', '«' + pr.titulo.nombre + '»'))) : null,
      pint ? h('div.cp-prem', h('i.cp-pint', { style: { '--c': hex(pint.color) } }), h('div', h('small', 'Pintura'), h('b', pint.nombre))) : null,
      sig ? h('div.cp-prem', icono('candado'), h('div', h('small', 'Entre los tres primeros'), h('b', 'Abre la ' + sig.nombre))) : null);
    const acc = [];
    bPral = null;
    if (st === 'cerrada') acc.push(h('p.cp-cerrada', icono('candado'), h('span', 'Termina la ', h('b', req ? req.nombre : 'copa anterior'), ' entre los tres primeros para abrirla.')));
    else if (st === 'nueva') acc.push(bPral = boton(hi ? 'Correr otra vez' : 'Empezar la copa', { ico: 'der', clase: 'bt-pral', alPulsar: () => ui.ir('copa-salida', { copa: c.id }) }));
    else if (st === 'en_curso') {
      acc.push(bPral = boton(e.prueba ? 'Seguir · prueba ' + (e.prueba + 1) : 'Correr la prueba 1', { ico: 'der', clase: 'bt-pral', alPulsar: () => ui.ir('copa', { copa: c.id }) }));
      acc.push(boton('Abandonar', { ico: 'x', clase: 'bt-sec', alPulsar: () => ui.confirmar({ titulo: 'Abandonar la copa', peligro: true, si: 'Abandonar',
        texto: 'Se pierden los puntos de las pruebas corridas de la ' + c.nombre + '. Lo ganado en tu perfil se queda.', alSi: () => { campeonato.abandonar(c.id); repinta(); } }) }));
    } else {
      acc.push(bPral = boton('Ver el podio', { ico: 'podio', clase: 'bt-pral', alPulsar: () => ui.ir('podio', { copa: c.id }) }));
      acc.push(boton('Correr otra vez', { ico: 'reiniciar', clase: 'bt-sec', alPulsar: () => ui.ir('copa-salida', { copa: c.id }) }));
    }
    cambiar(det,
      h('div.cp-det-c',
        h('div.cp-cab',
          h('div', h('small.sel-lugar', c.categoria + ' · ' + c.coches.map((k) => ui.coche(k).nombre).join(' o ')), h('h2', c.nombre), h('p.cp-barrio', c.barrio)),
          trofeoSVG(hi && hi.mejor ? trofeoDe(hi.mejor) : 0, 'cp-cab-t')),
        h('p.cp-desc', c.desc),
        h('h3', 'Pruebas', h('i', c.pruebas.length + ' pruebas · ' + (c.rivales.length + 1) + ' coches')),
        h('div.cp-prs', filas),
        h('div.cp-dos',
          h('div', h('h3', 'Rivales'), h('div.cp-rivs', riv)),
          h('div', h('h3', 'Premios del campeón'), premios))),
      h('div.cp-acc', acc));
    det.classList.toggle('cerrada', st === 'cerrada');
    det.scrollTop = 0;
  }
  function elige(i) { if (i === sel) return; const a = sel; sel = i; pintaTarjeta(a); pintaTarjeta(i); pintaDet(); }
  function principal() { if (bPral) bPral.click(); }
  function repinta() { COPAS.forEach((_, i) => pintaTarjeta(i)); pintaDet(); if (bPral) ui.foco(bPral, { silencio: true }); else ui.foco(tarjetas[sel], { silencio: true }); }
  const el = h('section.p-sel.p-campeonato',
    cabecera(ui, { titulo: 'Campeonato', sub: 'Copas por los barrios de Gavà' }),
    h('div.cp-cuerpo', h('div.cp-lista', tarjetas), det));
  COPAS.forEach((_, i) => pintaTarjeta(i));
  pintaDet();
  return {
    id: 'campeonato', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar(dir) { ui.vista({ tipo: 'menu' }); if (dir === -1) { COPAS.forEach((_, i) => pintaTarjeta(i)); pintaDet(); } },
    foco: () => tarjetas[sel],
  };
}

// ---------------------------------------------------------------- salida de una copa: dificultad, coche y color
export function pCopaSalida(ui, { copa } = {}) {
  const c = copaDe(copa) || COPAS[0];
  const coches = c.coches.map((k) => ui.coche(k));
  const st = ui.settings;
  let ci = Math.max(0, coches.findIndex((k) => k.id === (st && st.get('coche'))));
  let dif = (st && st.get('dificultadCopa')) ?? 1;
  let reloj = 0;
  const caja = h('div.cs-info');
  const colorDe = (k) => ui.colorDe(k);
  const avisa = (ya) => {
    clearTimeout(reloj);
    const v = { tipo: 'coche', coche: coches[ci].id, color: colorDe(coches[ci]) };
    if (ya) ui.vista(v); else reloj = setTimeout(() => ui.vista(v), 140);
  };
  const empezar = () => {
    const k = coches[ci];
    if (st) st.set('dificultadCopa', dif);
    campeonato.empezar(c.id, { coche: k.id, color: colorDe(k), dif });
    ui._son('ok');
    // la salida se cambia por la clasificación: al volver atrás se llega a la lista de copas
    ui.pila.pop();
    ui.ir('copa', { copa: c.id });
  };
  const selDif = selector({ etiqueta: 'Dificultad', nota: DIFICULTADES[dif].nota, opciones: DIFICULTADES.map((x) => ({ v: x.v, t: x.t })), valor: dif,
    alCambiar: (v) => { dif = v; const n = selDif.querySelector('.fila-e small'); if (n) n.textContent = DIFICULTADES[dif].nota; } });
  const cajaCoche = h('div.cs-coches'), cajaColor = h('div.muestras');
  function pinta(foco) {
    const k = coches[ci], color = colorDe(k), extra = perfil.pinturasExtra();
    const cols = k.colores.concat(extra.map((p) => p.color).filter((x) => !k.colores.includes(x)));
    const ms = cols.map((col) => {
      const m = muestra(col, col === color, () => { ui.ponColor(k.id, col); pinta('color:' + col); avisa(true); });
      m.dataset.c = col; if (!k.colores.includes(col)) m.classList.add('extra');
      return m;
    });
    cambiar(cajaCoche, coches.length > 1 ? coches.map((x, i) => h('div.cs-coche' + (i === ci ? '.sel' : ''), { role: 'button', 'data-f': true, 'data-son': 'no', dataset: { k: x.id },
      onclick: () => { if (i === ci) return; ui._son('mover'); ci = i; pinta('coche:' + x.id); avisa(false); } },
      silueta(x.id, hex(colorDe(x))), h('div', h('b', x.nombre), h('span', x.clase))))
      : h('div.cs-coche.unico', silueta(k.id, hex(color)), h('div', h('b', k.nombre), h('span', k.clase))));
    cambiar(cajaColor, ms);
    if (foco) {
      const [t, v] = foco.split(':');
      const f = t === 'coche' ? cajaCoche.querySelector('[data-k="' + v + '"]') : t === 'color' ? cajaColor.querySelector('.muestra[data-c="' + v + '"]') : null;
      if (f) ui.foco(f, { silencio: true });
    }
  }
  poner(caja, [
    h('small.sel-lugar', c.categoria + ' · ' + c.pruebas.length + ' pruebas · ' + (c.rivales.length + 1) + ' coches'),
    h('h2', 'Nueva copa'),
    h('p.sel-desc', c.desc),
    selDif,
    boton('Empezar la copa', { ico: 'der', clase: 'bt-pral', alPulsar: empezar, son: 'no' })]);
  const nPint = perfil.pinturasExtra().length;
  const lado = h('div.coche-lado.cs-lado',
    h('div.bloque', h('h3', coches.length > 1 ? 'Coche' : 'El coche de la copa'), cajaCoche),
    h('div.bloque', h('h3', 'Color', nPint ? h('i', '◆ Pinturas ganadas') : null), cajaColor));
  const el = h('section.p-sel.p-copa-salida',
    cabecera(ui, { titulo: c.nombre, sub: 'Campeonato' }),
    h('div.cs-cuerpo', caja, lado));
  pinta();
  return {
    id: 'copa-salida', el, velo: 'izq abajo arriba', ayuda: [['mover', 'Mover'], ['lados', 'Cambiar'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar() { avisa(true); },
    salir() { clearTimeout(reloj); },
    foco: () => caja.querySelector('.bt-pral'),
  };
}

// ---------------------------------------------------------------- clasificación de la copa y la próxima prueba
function tablaCopa(ui, c, { filas, pruebas, mini = false, nuevos = null }) {
  const e = campeonato.enCurso(c.id);
  const cols = c.pruebas.map((_, k) => k);
  return h('div.cp-tabla' + (mini ? '.mini' : ''), { style: { '--np': c.pruebas.length } },
    h('div.cp-tf.cp-tcab', h('span', 'Pos.'), h('span'), h('span', 'Piloto'), h('span.cp-tk', 'Coche'),
      cols.map((k) => h('span.cp-tp' + (k < pruebas ? '' : '.futura'), { title: ui.circuito(c.pruebas[k].circuito).nombre }, 'P' + (k + 1))), h('span.cp-tt', 'Puntos')),
    h('div.cp-tfs', filas.map((f, i) => h('div.cp-tf.an' + (f.yo ? '.yo' : '') + (i < 3 && pruebas ? '.p' + (i + 1) : ''), { style: { '--i': Math.min(i + 2, 10) } },
      h('span.cp-tpos', f.pos), flecha(f.cambio),
      h('span.cp-tn', chapa(f.color), h('b', nombreDe(ui, f)), f.yo ? h('i.tu', 'Tú') : h('small', f.barrio)),
      h('span.cp-tk', ui.coche(f.coche).nombre),
      cols.map((k) => {
        const r = e && e.resultados[k], x = r && r.filas.find((y) => y.id === f.id);
        return h('span.cp-tp' + (k < pruebas ? '' : '.futura') + (x && x.puesto === 1 ? '.gana' : ''), x ? (x.puntos ? String(x.puntos) : '0') : '·');
      }),
      h('span.cp-tt', h('b', f.puntos), nuevos && f.ultimosPuntos ? h('em', '+' + f.ultimosPuntos) : null)))));
}
function tarjetaPrueba(ui, c, n, { boton: b } = {}) {
  const p = c.pruebas[n], ci = ui.circuito(p.circuito), m = modoDe(p), riv = campeonato.parrilla(c.id).length;
  return h('div.panel.cp-sig.an', { style: { '--i': 2 } },
    h('h3', 'Prueba ' + (n + 1) + ' de ' + c.pruebas.length, h('i', m.nombre)),
    h('div.cp-sig-c', miniTrazado(ui, p.circuito, 'grande'),
      h('div', h('small.sel-lugar', TIPOS[ci.tipo] || 'Sprint'), h('b.cp-sig-n', ci.nombre),
        h('div.cp-sig-d', h('span', icono('vueltas'), m.texto(p)), h('span', icono('regla'), km(ci.longitud)), h('span', icono('piloto'), (riv + 1) + ' coches')),
        ambiente(p))),
    h('p.cp-sig-p', 'Puntos: ' + PUNTOS.slice(0, riv + 1).join(' · ') + ' · ' + PUNTOS_VUELTA + ' por la vuelta rápida'),
    b);
}
// la pantalla sale del menú (lista de copas → copa) o de la pantalla de resultados (y entonces, al volver, se llega a la lista)
const conListaDebajo = (ui, pagina, copa) => () => {
  const i = ui.pila.indexOf(pagina);
  if (i > 0 && ui.pila[i - 1].id !== 'campeonato') ui.pila.splice(i, 0, pCampeonato(ui, { copa }));
  return false;
};
export function pCopa(ui, { copa } = {}) {
  const c = copaDe(copa) || COPAS[0];
  const e = campeonato.enCurso(c.id);
  if (!e) return pCampeonato(ui, { copa: c.id });
  if (e.fin) return pPodio(ui, { copa: c.id });
  const t = campeonato.clasificacion(c.id);
  const bJugar = boton('Correr la prueba ' + (e.prueba + 1), { ico: 'bandera', clase: 'bt-pral', alPulsar: () => { const o = campeonato.opciones(c.id); if (o) ui.emit('jugar', o); } });
  const dif = DIFICULTADES[e.dif] || DIFICULTADES[1];
  const el = h('section.p-sel.p-copa',
    cabecera(ui, { titulo: c.nombre, sub: (t.pruebas ? 'Clasificación tras ' + t.pruebas + (t.pruebas === 1 ? ' prueba' : ' pruebas') : 'Parrilla de la copa') + ' · ' + dif.t }),
    h('div.cp-copa-c',
      h('div.panel.cp-clas.an', { style: { '--i': 1 } }, h('h3', t.pruebas ? 'Clasificación de la copa' : 'Pilotos de la copa', h('i', ui.coche(e.coche).nombre)), tablaCopa(ui, c, { ...t, nuevos: t.pruebas > 0 })),
      tarjetaPrueba(ui, c, e.prueba, { boton: bJugar })));
  const pag = {
    id: 'copa', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar() { ui.vista({ tipo: 'circuito', circuito: c.pruebas[e.prueba].circuito }); },
    foco: () => bJugar,
  };
  pag.atras = conListaDebajo(ui, pag, c.id);
  return pag;
}

// ---------------------------------------------------------------- podio final
export function pPodio(ui, { copa } = {}) {
  const c = copaDe(copa) || COPAS[0];
  const e = campeonato.enCurso(c.id);
  if (!e || !e.fin) return pCampeonato(ui, { copa: c.id });
  const t = campeonato.clasificacion(c.id), yo = t.filas.find((f) => f.yo), pos = yo.pos, tr = trofeoDe(pos);
  const ult = e.ultimo && e.ultimo.fin ? e.ultimo : null;
  const escalon = (f, n) => f ? h('div.pd-e.pd-' + n + (f.yo ? '.yo' : '') + '.an', { style: { '--i': n === 1 ? 4 : n === 2 ? 2 : 3 } },
    h('div.pd-coche', silueta(f.coche, hex(f.color))),
    h('b.pd-n', nombreDe(ui, f)), h('span.pd-p', miles(f.puntos) + ' puntos'),
    h('div.pd-bloque', h('i', n))) : h('div.pd-e.pd-' + n);
  const premios = [];
  if (ult) for (const p of ult.premios) {
    if (p.tipo === 'titulo') premios.push(h('div.cp-prem', ico('insignia'), h('div', h('small', 'Título nuevo'), h('b', '«' + p.nombre + '»'))));
    else if (p.tipo === 'pintura') premios.push(h('div.cp-prem', h('i.cp-pint', { style: { '--c': hex(p.color) } }), h('div', h('small', 'Pintura nueva'), h('b', p.nombre))));
    else if (p.tipo === 'copa') premios.push(h('div.cp-prem.abre', icono('ok'), h('div', h('small', 'Copa abierta'), h('b', p.nombre))));
  }
  if (ult && ult.xp) premios.push(h('div.cp-prem', ico('estrella'), h('div', h('small', 'Experiencia'), h('b', '+' + miles(ult.xp) + ' XP'))));
  const sig = COPAS.find((x) => x.requiere === c.id);
  const bSig = sig && campeonato.abierta(sig.id) && campeonato.estado(sig.id) !== 'en_curso'
    ? boton('Ir a la ' + sig.nombre, { ico: 'der', clase: 'bt-pral', alPulsar: () => { ui.pila.pop(); ui.ir('campeonato', { copa: sig.id }); } }) : null;
  const bOtra = boton('Correr otra vez', { ico: 'reiniciar', clase: bSig ? 'bt-sec' : 'bt-pral', alPulsar: () => { ui.pila.pop(); ui.ir('copa-salida', { copa: c.id }); } });
  const bLista = boton('Campeonato', { ico: 'podio', clase: 'bt-sec', alPulsar: () => ui.atras() });
  const lema = pos === 1 ? '¡Campeón!' : pos <= 3 ? ord(pos) + ' en la copa' : ord(pos) + ' de ' + t.filas.length;
  const el = h('section.p-sel.p-podio',
    cabecera(ui, { titulo: c.nombre, sub: 'Clasificación final · ' + (DIFICULTADES[e.dif] || DIFICULTADES[1]).t }),
    h('div.pd-cuerpo',
      h('div.pd-podio', escalon(t.filas[1], 2), escalon(t.filas[0], 1), escalon(t.filas[2], 3)),
      h('div.pd-lado',
        h('div.pd-tit.an' + (pos === 1 ? '.oro' : ''), { style: { '--i': 5 } }, trofeoSVG(tr, 'pd-trofeo'),
          h('div', h('small', TROFEOS[tr] === 'Participación' ? 'Copa terminada' : 'Trofeo de ' + TROFEOS[tr].toLowerCase()), h('b', lema), h('span', miles(yo.puntos) + ' puntos · ' + yo.victorias + (yo.victorias === 1 ? ' victoria' : ' victorias')))),
        premios.length ? h('div.cp-premios.pd-premios.an', { style: { '--i': 6 } }, premios) : null,
        h('div.panel.pd-resto.an', { style: { '--i': 7 } }, tablaCopa(ui, c, { ...t, mini: true })))),
    h('div.re-acc', bSig, bOtra, bLista));
  const pag = {
    id: 'podio', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar() { ui.vista({ tipo: 'menu' }); },
    foco: () => bSig || bOtra,
  };
  pag.atras = conListaDebajo(ui, pag, c.id);
  return pag;
}

// ---------------------------------------------------------------- en la pantalla de resultados de una prueba
// r = resultados.campeonato (game/campeonato.js → anotar)
export function resultadoCopa(ui, r) {
  const c = copaDe(r.copa);
  if (!c) return null;
  const mia = r.clasificacion.find((f) => f.yo);
  const antes = r.antes.indexOf('yo') + 1, cambio = r.prueba > 0 && antes ? antes - mia.pos : 0;
  const etiqueta = c.nombre + ' · prueba ' + (r.prueba + 1) + ' de ' + r.de;
  const sello = h('div.re-copa.an', { style: { '--i': 4 } },
    h('b.re-copa-p', '+' + r.puntos, h('small', r.puntos === 1 ? 'punto' : 'puntos')),
    h('div', h('small', r.vuelta ? 'Con la vuelta rápida (+' + PUNTOS_VUELTA + ')' : 'En la copa'),
      h('span', r.fin ? (mia.pos === 1 ? '¡Campeón de la copa!' : 'Acabas ' + ord(mia.pos) + ' de la copa') : 'Vas ' + ord(mia.pos) + ' con ' + miles(mia.puntos) + ' puntos', cambio ? flecha(cambio) : null)));
  // puntos de cada piloto en esta prueba, para la tabla de la carrera
  const e = campeonato.enCurso(c.id), res = e && e.resultados[r.prueba];
  const porNombre = new Map(c.rivales.map((x) => [x.nombre, x.id]));
  const puntosDe = (f) => { if (!res) return null; const id = f.yo ? 'yo' : porNombre.get(f.nombre); const x = res.filas.find((y) => y.id === id); return x ? x.puntos : null; };
  const sigue = () => ui.emit('siguiente', { accion: 'copa', ir: r.fin ? 'podio' : 'copa', copa: c.id });
  const bSig = boton(r.fin ? 'Ver el podio' : 'Siguiente prueba', { ico: r.fin ? 'podio' : 'der', clase: 'bt-pral', alPulsar: sigue });
  const bRep = boton('Repetir prueba', { ico: 'reiniciar', clase: 'bt-sec', alPulsar: () => ui.confirmar({ titulo: 'Repetir la prueba',
    texto: 'Se borra este resultado de la copa y vuelves a la parrilla con los mismos rivales.', si: 'Repetir',
    alSi: () => { campeonato.deshacer(c.id, r.prueba); ui.emit('siguiente', { accion: 'repetir' }); } }) });
  return { etiqueta, sello, puntosDe, bSig, bRep };
}
