// Perfil del piloto en la interfaz: la página «Piloto» (nivel, estadísticas, medallas por circuito, logros, títulos y
// pinturas), los carteles que saltan al conseguir un logro, una medalla o un nivel, y el bloque de experiencia de la
// pantalla de resultados. Los datos son de game/perfil.js.
import { h, cambiar, tiempo, miles, coma, fecha, hex, svg, clamp } from './dom.js';
import { icono } from './iconos.js';
import { cabecera, boton } from './piezas.js';
import { trazadoSVG } from './trazado.js';
import { perfil, LOGROS, MEDALLAS, PINTURAS, TITULOS, TITULOS_COPA, tiempoMedalla } from '../game/perfil.js';

// ---------------------------------------------------------------- dibujos propios (trazo con el color del texto)
const T = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const I = {
  copa: T('<path d="M8 3.5h8v5.5a4 4 0 0 1-8 0z"/><path d="M8 5.5H5.2a3 3 0 0 0 3.2 4.3M16 5.5h2.8a3 3 0 0 1-3.2 4.3M12 13v3.6M8.8 20.5h6.4M10 16.6h4v3.9h-4z"/>'),
  trofeo: T('<path d="M7.5 3.5h9v6a4.5 4.5 0 0 1-9 0z"/><path d="M7.5 5.5H4.8a3 3 0 0 0 3.4 4.6M16.5 5.5h2.7a3 3 0 0 1-3.4 4.6M12 14v3M8.5 20.5h7M9.8 17h4.4v3.5H9.8z"/><path d="M12 6.2l.8 1.6 1.7.2-1.2 1.2.3 1.7-1.6-.8-1.6.8.3-1.7-1.2-1.2 1.7-.2z" stroke-width="1.1"/>'),
  laurel: T('<path d="M7.2 20.5C3.8 17.4 3 12.6 4.6 8.4M16.8 20.5c3.4-3.1 4.2-7.9 2.6-12.1"/><path d="M5.4 16.4l-2.3-.5M4.4 12.6l-2.2-1M4.7 9l-1.6-1.6M18.6 16.4l2.3-.5M19.6 12.6l2.2-1M19.3 9l1.6-1.6"/><path d="M12 4.6l1.5 3 3.3.5-2.4 2.3.6 3.3L12 12.1l-3 1.6.6-3.3-2.4-2.3 3.3-.5z"/>'),
  medalla: T('<path d="M8 2.8l2.6 6.2M16 2.8l-2.6 6.2"/><circle cx="12" cy="14.8" r="5.6"/><path d="M12 12.1l.9 1.8 2 .3-1.45 1.4.35 2-1.8-.95-1.8.95.35-2-1.45-1.4 2-.3z" stroke-width="1.2"/>'),
  medallas: T('<circle cx="6.5" cy="15" r="3.5"/><circle cx="17.5" cy="15" r="3.5"/><circle cx="12" cy="10" r="4"/><path d="M10 3.5l2 2.5 2-2.5"/>'),
  diamante: T('<path d="M6.5 4h11l3.8 5L12 20.8 2.7 9z"/><path d="M2.7 9h18.6M9.2 4L7.8 9 12 20.8 16.2 9l-1.4-5"/>'),
  derrape: T('<path d="M4 19.5c4.5-.3 8.6-3.2 10.4-8.3l1.5-4.6"/><path d="M12.8 6.6l3.2-1.8 1.7 3.2"/><path d="M6.6 21.4c3.6-.6 6.8-2.8 8.6-6.4M10.2 22c2.2-.6 4.1-2 5.5-4" stroke-width="1.2"/>'),
  humo: T('<path d="M7 16.5a3.5 3.5 0 1 1 .9-6.9A5 5 0 0 1 17.5 8.8a3.6 3.6 0 0 1 .4 7.2z"/><path d="M4 20.5h6M13 20.5h7"/>'),
  velocimetro: T('<path d="M4.3 17.5a8.2 8.2 0 1 1 15.4 0"/><path d="M12 13.5l4.6-4.6"/><circle cx="12" cy="13.5" r="1.3"/><path d="M6.6 9.6l1 1M12 6.1v1.5M17.4 9.6l-1 1"/>'),
  cohete: T('<path d="M12 2.8c3.1 2.6 4.6 6.2 4 10.3l-2 3h-4l-2-3c-.6-4.1.9-7.7 4-10.3z"/><circle cx="12" cy="9.4" r="1.6"/><path d="M8.3 12.4l-2.8 2.5 1.5 2.6M15.7 12.4l2.8 2.5-1.5 2.6M10.5 19l1.5 2.6 1.5-2.6"/>'),
  adelanta: T('<path d="M6 13.5l6-6 6 6M6 19.5l6-6 6 6"/><path d="M12 2.5v2" stroke-width="1.3"/>'),
  guante: T('<path d="M12 3l7 3v5c0 5-3 8.6-7 10-4-1.4-7-5-7-10V6z"/><path d="M8.6 11.8l2.4 2.5 4.4-5"/>'),
  remontada: T('<path d="M3.5 20l5-5.5 4 3 7-9.5"/><path d="M15 8h4.6v4.6"/><path d="M3.5 4.5h3M3.5 8.5h2" stroke-width="1.3"/>'),
  mapa: T('<path d="M3 6.2l6-2.2 6 2.2 6-2.2v13.6l-6 2.2-6-2.2-6 2.2z"/><path d="M9 4v13.6M15 6.2v13.6"/>'),
  taxi: T('<path d="M4.6 16.4V12l2.2-5h10.4l2.2 5v4.4z"/><path d="M4.6 16.4V19h2.6v-2.6M16.8 16.4V19h2.6v-2.6M4.6 12h14.8M9.8 4.4h4.4V7H9.8z"/><circle cx="8" cy="14.2" r=".7"/><circle cx="16" cy="14.2" r=".7"/>'),
  brujula: T('<circle cx="12" cy="12" r="8.5"/><path d="M15.6 8.4l-2 5.2-5.2 2 2-5.2z"/><path d="M12 3.5v1.6M12 18.9v1.6M3.5 12h1.6M18.9 12h1.6" stroke-width="1.2"/>'),
  barrios: T('<path d="M3 20.5v-9l4.2-3.2 4.2 3.2v9M12.6 20.5v-7l4.2-3.2 4.2 3.2v7M2 20.5h20M5.9 20.5v-4h2.6v4M15.5 20.5v-3h2.6v3"/>'),
  llave: T('<path d="M15.3 3.6a4.6 4.6 0 0 0-4.6 6L3.8 16.5a2 2 0 0 0 2.8 2.8l6.9-6.9a4.6 4.6 0 0 0 6-4.6l-2.6 2.6-2.4-.4-.4-2.4z"/>'),
  calavera: T('<path d="M12 3a7.6 7.6 0 0 0-5 13.2v3.8h10v-3.8A7.6 7.6 0 0 0 12 3z"/><circle cx="9.2" cy="11" r="1.6"/><circle cx="14.8" cy="11" r="1.6"/><path d="M10.4 20v-2.6M13.6 20v-2.6M11.3 14.6h1.4"/>'),
  luna: T('<path d="M19 14.6A7.6 7.6 0 1 1 9.4 5a6 6 0 0 0 9.6 9.6z"/><path d="M17.5 4.2v2.6M16.2 5.5h2.6" stroke-width="1.2"/>'),
  lluvia: T('<path d="M7 13.6a3.5 3.5 0 1 1 .9-6.9A5 5 0 0 1 17.5 5.9a3.6 3.6 0 0 1 .4 7.2z"/><path d="M8.3 16.6l-1.2 2.8M12.3 16.6l-1.2 2.8M16.3 16.6l-1.2 2.8"/>'),
  golpe: T('<path d="M12 3l1.8 4.5L18 5l-1.5 4.5L21 11l-4.2 2 2.2 4.5-4.7-1.3L12 21l-2.3-4.8L5 17.5 7.2 13 3 11l4.5-1.5L6 5l4.2 2.5z"/>'),
  llama: T('<path d="M12 21c-3.600 0-6.300-2.600-6.300-6.100 0-2.500 1.400-4.300 2.900-6.100 1.200-1.500 2.400-3 2.400-5.300 3.500 1.900 7.300 5.700 7.300 10.700 0 3.900-2.700 6.800-6.300 6.800z"/><path d="M12 21c-1.500 0-2.600-1.100-2.600-2.700 0-1.600 1.300-2.500 2.600-4.500 1.300 2 2.600 2.900 2.600 4.500 0 1.600-1.100 2.700-2.600 2.700z" stroke-width="1.2"/>'),
  estrella: T('<path d="M12 3.4l2.6 5.3 5.8.85-4.2 4.1 1 5.8L12 16.7l-5.2 2.75 1-5.8-4.2-4.1 5.8-.85z"/>'),
  cronorec: T('<circle cx="12" cy="13.5" r="7.5"/><path d="M9.5 2.8h5M12 2.8V6M9.2 14.4l2.8-2.8 2.8 2.8M12 11.6V17"/>'),
  paleta: T('<path d="M12 3a9 9 0 0 0 0 18c1.6 0 2-1.2 1.4-2.3-.7-1.2.1-2.5 1.5-2.5H17a4 4 0 0 0 4-4c0-5-4-9.2-9-9.2z"/><circle cx="7.6" cy="11" r="1.2"/><circle cx="10.4" cy="7" r="1.2"/><circle cx="15" cy="7.4" r="1.2"/>'),
  insignia: T('<path d="M12 2.8l7.8 4.5v9.4L12 21.2l-7.8-4.5V7.3z"/><path d="M8.6 12.2l2.4 2.4 4.4-4.8"/>'),
  // los modos (ui/modos.js): el menú y cada modo, y sus logros
  modos: T('<path d="M4.5 3.5h6v6h-6zM13.5 3.5h6v6h-6zM4.5 13.5h6v6h-6z" transform="skewX(-8) translate(1.6 0)"/><path d="M17 13.1l1.15 2.3 2.5.37-1.8 1.77.42 2.5L17 18.85l-2.27 1.2.43-2.5-1.8-1.77 2.5-.37z"/>'),
  'modo-elim': T('<circle cx="4.8" cy="10" r="2.3"/><circle cx="11.6" cy="10" r="2.3"/><path d="M16.4 7.6l4.8 4.8M21.2 7.6l-4.8 4.8"/><path d="M2.5 16.5h19" stroke-width="1.3"/><path d="M15.5 19.8h6M2.5 19.8h10" stroke-width="1.3" stroke-dasharray="1.6 1.8"/>'),
  'modo-derrape': T('<path d="M8.4 16.2l7-6.2 3.2 3.6-7 6.2z"/><path d="M10.5 15.4l3.4-3" stroke-width="1.2"/><path d="M14.4 6.2l4.8-1.6-.9 5"/><path d="M2.4 13.4c1.6.2 3-.4 4-1.6M2.8 18.6c1.8 0 3.4-.8 4.5-2.2M3.8 22c1.6-.4 2.8-1.3 3.6-2.6" stroke-width="1.3"/>'),
  'modo-radar': T('<path d="M7.5 21.5V10.2"/><path d="M5.2 21.5h4.6"/><path d="M3.5 5.2h8.6v5H3.5z"/><circle cx="6.4" cy="7.7" r="1.3"/><path d="M15.2 5.4a3.8 3.8 0 0 1 0 4.6M18 3.6a7 7 0 0 1 0 8.2M20.8 1.9a10.2 10.2 0 0 1 0 11.6" stroke-width="1.4"/><path d="M12.6 16.5h8.4M14.6 19.5h6.4" stroke-width="1.3"/>'),
  'modo-punta': T('<circle cx="5" cy="18.6" r="2.2"/><path d="M19 9.6s-3.6-3.9-3.6-6a3.6 3.6 0 0 1 7.2 0c0 2.1-3.6 6-3.6 6z" transform="translate(-.2 .4)"/><circle cx="18.8" cy="3.9" r="1"/><path d="M7 17.4c3-1.6 2.2-4.8 5.4-5.8 2.3-.8 4.4-.3 5.6-1.6" stroke-dasharray="2 2.2"/>'),
  superviviente: T('<path d="M12 3l7 3v5c0 5-3 8.6-7 10-4-1.4-7-5-7-10V6z"/><path d="M10.4 9.4l2.2-1.6v8.7M10.2 16.5h4.6"/>'),
  combo: T('<path d="M3 8.2l5.6 8M8.6 8.2l-5.6 8"/><path d="M11.4 9.8l2.2-1.6v8.6"/><ellipse cx="18.6" cy="12.5" rx="2.6" ry="4.3"/>'),
  // Gavà abierta (ui/libre.js): una calle que dobla la esquina, con su línea discontinua
  libre: T('<path d="M3.5 21v-8.5A6.5 6.5 0 0 1 10 6h10.5"/><path d="M9.6 21v-7.4A2.6 2.6 0 0 1 12.2 11h8.3"/><path d="M6.55 21v-1.8M6.6 16.1l.3-1.5M8.3 11.2l1.1-1M12.6 8.55h1.7M17 8.55h1.7" stroke-width="1.3"/>'),
};
export function ico(n) { return I[n] ? svg(I[n], 'ico') : icono(n); }

// medalla de un circuito: 1 bronce · 2 plata · 3 oro · 4 platino (0: hueco)
export function medallaSVG(n, { vacia = false } = {}) {
  const m = MEDALLAS[n] || null, id = m ? m.id : 'nada';
  return svg(`<svg class="medalla m-${vacia ? 'nada' : id}" viewBox="0 0 32 36" aria-hidden="true">`
    + `<path class="m-cinta" d="M8 0h7l3 11h-7zM24 0h-7l-3 11h7z"/>`
    + `<circle class="m-disco" cx="16" cy="22.5" r="12"/><circle class="m-aro" cx="16" cy="22.5" r="8.6"/>`
    + `<path class="m-brillo" d="M7.4 18.2A9.6 9.6 0 0 1 16 12.4"/>`
    + `<path class="m-estrella" d="M16 17.3l1.6 3.2 3.5.5-2.55 2.5.6 3.5L16 25.3 12.85 27l.6-3.5L10.9 21l3.5-.5z"/>`
    + `</svg>`);
}
// insignia del nivel: un hexágono ámbar con el número
export function insignia(n, clase = '') { return h('i.niv' + (clase ? '.' + clase : ''), { 'aria-label': 'Nivel ' + n }, h('b', String(n))); }
// barra de experiencia del nivel en curso
export function barraNivel(nv, { desde = null } = {}) {
  const k0 = desde == null ? nv.k : desde;
  return h('div.xp-barra', { style: { '--k': nv.k.toFixed(4), '--k0': clamp(k0, 0, 1).toFixed(4) } }, h('i.xp-r'), h('i.xp-n'));
}
const duracion = (s) => { s = Math.round(s); const hh = Math.floor(s / 3600), mm = Math.floor(s / 60) % 60; return hh ? hh + ' h ' + String(mm).padStart(2, '0') + ' min' : mm ? mm + ' min ' + String(s % 60).padStart(2, '0') + ' s' : (s % 60) + ' s'; };
const kmT = (m) => (m >= 100000 ? miles(m / 1000) : coma(m / 1000, 1)) + ' km';

// ---------------------------------------------------------------- tarjeta del menú principal
export function cabezaPiloto(ui) {
  const nv = perfil.nivel();
  return h('div.pil-niv', insignia(nv.nivel, 'pq'), h('div.pil-niv-t', h('span', perfil.titulo()), barraNivel(nv)));
}

// ---------------------------------------------------------------- página «Piloto»
export function pPiloto(ui, { pest = 'resumen' } = {}) {
  const d = perfil.d, st = d.stats, nv = perfil.nivel();
  const coche = ui.coche(ui.settings && ui.settings.get('coche'));
  const nMed = [0, 0, 0, 0, 0]; for (const c of ui.circuitos) nMed[perfil.medalla(c.id)]++;
  const nLog = LOGROS.filter((l) => perfil.conseguido(l.id)).length;
  const elNombre = h('b'), ponNombre = () => { elNombre.textContent = String((ui.settings && ui.settings.get('nombre')) || '').trim() || 'Piloto'; };
  ponNombre();

  // ---- la ficha de la izquierda
  const ficha = h('div.panel.pil-ficha.an', { style: { '--i': 0 } },
    h('div.pil-id', insignia(nv.nivel, 'gr'),
      h('div', h('small', 'Nivel ' + nv.nivel + (nv.max ? ' · máximo' : '')), elNombre, h('span.pil-tit', perfil.titulo()))),
    barraNivel(nv),
    h('p.pil-xp', nv.max ? h('span', miles(nv.xp) + ' XP') : [h('span', miles(nv.xp - nv.desde) + ' / ' + miles(nv.hasta - nv.desde) + ' XP'), h('em', 'Nivel ' + (nv.nivel + 1) + ' a ' + miles(nv.hasta - nv.xp) + ' XP')]),
    nv.siguiente ? h('p.pil-sig', ico('insignia'), h('span', 'Nivel ' + nv.siguiente.n + ': ', h('b', '«' + nv.siguiente.nombre + '»'))) : null,
    h('div.pil-cuentas',
      h('div', h('small', 'Medallas'), h('div.pil-meds', [4, 3, 2, 1].map((n) => h('span', medallaSVG(n), h('b', nMed[n]))))),
      h('div', h('small', 'Logros'), h('b', nLog + '/' + LOGROS.length))),
    boton('Nombre y cuenta', { ico: 'piloto', clase: 'bt-sec pil-nombre', alPulsar: () => (ui.cuenta ? ui.ir('cuenta') : ui.ir('ajustes', { pest: 'juego', foco: 'nombre' })) }));

  // ---- pestañas
  const dato = (ic, t, v, sub, k) => h('div.pil-dato.an', { 'data-f': true, 'data-son': 'no', style: { '--i': k } }, ico(ic), h('small', t), h('b', v), sub ? h('span', sub) : null);
  const pct = (a, b) => (b ? Math.round(a / b * 100) + ' %' : '—');
  const vRes = () => {
    const L = [
      ['bandera', 'Carreras', miles(st.carreras), st.sesiones ? miles(st.sesiones) + ' sesiones de contrarreloj' : 'terminadas'],
      ['copa', 'Victorias', miles(st.victorias), pct(st.victorias, st.carreras) + ' de las carreras'],
      ['podio', 'Podios', miles(st.podios), pct(st.podios, st.carreras) + ' de las carreras'],
      ['mapa', 'Kilómetros', kmT(st.metros), 'por las calles de Gavà'],
      ['reloj', 'Al volante', duracion(st.tiempo), miles(st.vueltas) + ' vueltas válidas'],
      ['velocimetro', 'Velocidad máxima', Math.round(st.vmax) + ' km/h', 'la punta de todas tus sesiones'],
      ['derrape', 'Derrapando', st.derrape >= 1000 ? kmT(st.derrape) : Math.round(st.derrape) + ' m', 'el más largo, ' + Math.round(st.derrapeMax) + ' m'],
      ['adelanta', 'Adelantamientos', miles(st.adelantamientos), 'puestos ganados en carrera'],
      ['crono', 'Vueltas rápidas', miles(st.vueltasRapidas), 'la mejor vuelta de la carrera'],
      ['cronorec', 'Récords batidos', miles(st.records), 'en contrarreloj'],
      ['llama', 'Retos del día', miles(st.retos), st.retoRacha > 1 ? 'mejor racha: ' + miles(st.retoRacha) + ' días seguidos' : 'uno nuevo cada día'],
      ['rayo', 'Nitro', duracion(st.nitro), 'a fondo con el nitro'],
      ['golpe', 'Golpes', miles(st.golpes), 'contra muros, vallas y rivales'],
      ['trofeo', 'Copas', miles(st.copas), miles(st.copasGanadas) + ' ganadas · ' + miles(st.pruebasGanadas) + ' pruebas'],
      // los modos (ui/modos.js)
      ['modo-elim', 'Eliminaciones', miles(st.elimGanadas || 0) + (st.elimGanadas === 1 ? ' ganada' : ' ganadas'), miles(st.elimRondas || 0) + ' rondas superadas'],
      ['modo-derrape', 'Derrape por puntos', miles(st.derrapeRecord || 0), 'tu mejor prueba · combo ×' + Math.max(1, st.comboMax || 1)],
      ['modo-radar', 'Radares', Math.round(st.radarMax || 0) + ' km/h', miles(st.radares || 0) + ' pasos por radar'],
      ['modo-punta', 'Punta a punta', miles(st.puntaGanadas || 0) + (st.puntaGanadas === 1 ? ' victoria' : ' victorias'), 'de una punta a otra de Gavà'],
      ['libre', 'Gavà abierta', kmT(st.libreMetros || 0), miles(st.librePruebas || 0) + ' pruebas · ' + miles(st.libreInfracciones || 0) + ' infracciones'],
    ];
    return h('div.pil-datos', L.map((x, i) => dato(...x, i)));
  };
  const vMed = () => {
    const filas = ui.circuitos.map((c, i) => {
      const m = perfil.medalla(c.id), b = perfil.mejor(c.id), ref = perfil.referencia(c.id, coche.id), mio = perfil.mejor(c.id, coche.id);
      const sig = ref ? [1, 2, 3, 4].find((n) => !mio || mio.ms > tiempoMedalla(ref, n)) : null;
      const caja = h('div.mini-tz');
      ui.pistas.get(c.id).then((p) => { if (p && p.linea) cambiar(caja, trazadoSVG(p)); });
      return h('div.pil-med.an' + (m ? '.m' + m : ''), { role: 'button', 'data-f': true, style: { '--i': Math.min(i, 12) }, title: 'Contrarreloj en ' + c.nombre,
        onclick: () => { ui.modo = 'contrarreloj'; ui.ir('salida', { modo: 'contrarreloj', circuito: c.id, coche: coche.id }); } },
        caja,
        h('div.pil-med-n', h('b', c.nombre), h('span', b ? tiempo(b.ms) + ' · ' + ui.coche(b.coche).nombre : 'Sin vuelta todavía')),
        h('div.pil-med-m', [1, 2, 3, 4].map((n) => h('span' + (n <= m ? '.si' : ''), { title: MEDALLAS[n].nombre }, medallaSVG(n, { vacia: n > m })))),
        h('div.pil-med-s', !ref ? h('span', 'Corre aquí para medirla') : sig ? [h('small', MEDALLAS[sig].nombre), h('b', tiempo(tiempoMedalla(ref, sig)))] : h('small.todo', 'Todas')));
    });
    return h('div.pil-meds-l',
      h('p.pil-nota', 'Tu mejor vuelta válida, en contrarreloj o en carrera, frente a la vuelta lanzada del mejor piloto automático con el mismo coche. A la derecha, lo que pide la próxima medalla con el ', h('b', coche.nombre), '.'),
      h('div.pil-meds-f', filas));
  };
  const vLog = () => h('div.pil-logros', LOGROS.map((l, i) => {
    const si = perfil.conseguido(l.id), p = perfil.progreso(l), meta = l.meta || 1;
    const cuanto = meta > 1 ? (l.unidad === 'km/h' ? Math.round(Math.min(p.v, meta)) + ' / ' + meta + ' km/h' : (l.unidad ? coma(Math.min(p.v, meta), p.v < 10 && l.unidad !== 'm' ? 1 : 0) : miles(Math.min(p.v, meta))) + ' / ' + miles(meta) + (l.unidad && l.unidad !== 'km/h' ? ' ' + l.unidad : '')) : '';
    return h('div.pil-logro.an' + (si ? '.si' : ''), { 'data-f': true, 'data-son': 'no', style: { '--i': Math.min(i, 14) } },
      h('i.pil-logro-i', ico(l.ico)),
      h('div.pil-logro-t', h('b', l.nombre), h('span', l.desc),
        si ? h('small.hecho', icono('ok'), 'Conseguido el ' + fecha(d.logros[l.id])) : meta > 1 ? h('div.pil-prog', h('i', { style: { '--k': p.k.toFixed(3) } }), h('small', cuanto)) : h('small', 'Por conseguir')),
      h('em', '+' + l.xp + ' XP'));
  }));
  const vPre = () => {
    const tit = perfil.titulos(), actual = perfil.titulo(), todos = TITULOS.concat(TITULOS_COPA);
    const chips = todos.map((t) => {
      const ok = tit.includes(t), sel = ok && t.nombre === actual;
      return h('div.pil-chip' + (sel ? '.sel' : '') + (ok ? '' : '.no'), { role: 'button', 'data-f': true, ...(ok ? {} : { 'data-off': true }), title: ok ? 'Llevar este título' : t.n ? 'Nivel ' + t.n : 'Gana su copa',
        onclick: () => { if (!ok) return; perfil.ponTitulo(t.id); pinta(3, true); } },
        ok ? null : icono('candado'), h('span', t.nombre), h('small', t.n ? 'Nivel ' + t.n : 'Copa'));
    });
    const pint = PINTURAS.map((p) => {
      const ok = !!d.pinturas[p.id];
      return h('div.pil-pint' + (ok ? '.si' : ''), { 'data-f': true, 'data-son': 'no' }, h('i', { style: { '--c': hex(p.color) } }, ok ? null : icono('candado')), h('div', h('b', p.nombre), h('span', ok ? 'Ya la tienes: elígela en el Garaje' : p.como)));
    });
    return h('div.pil-premios',
      h('div', h('h3.pil-h', ico('insignia'), 'Títulos', h('i', 'El que se ve junto a tu nombre')), h('div.pil-chips', chips)),
      h('div', h('h3.pil-h', ico('paleta'), 'Pinturas', h('i', 'Para cualquier coche')), h('div.pil-pints', pint)));
  };
  const PEST = [
    { id: 'resumen', t: 'Resumen', ico: 'piloto', v: vRes },
    { id: 'medallas', t: 'Medallas', ico: 'medalla', v: vMed },
    { id: 'logros', t: 'Logros', ico: 'trofeo', v: vLog },
    { id: 'premios', t: 'Premios', ico: 'paleta', v: vPre },
  ];
  let act = Math.max(0, PEST.findIndex((p) => p.id === pest));
  const cuerpo = h('div.panel.pil-cuerpo');
  const botones = PEST.map((p, i) => h('div.pest-b', { role: 'tab', 'data-f': true, 'data-son': 'no', _alFoco: (raton) => { if (!raton) pinta(i); }, onclick: () => pinta(i) }, ico(p.ico), h('span', p.t)));
  function pinta(i, forzar) {
    if (i === act && !forzar) return;
    const quedar = forzar && ui._foco && cuerpo.contains(ui._foco) ? [...cuerpo.querySelectorAll('[data-f]')].indexOf(ui._foco) : -1;
    act = i;
    if (!forzar) ui._son('mover');
    botones.forEach((b, k) => { b.classList.toggle('sel', k === act); b.setAttribute('aria-selected', k === act); });
    cambiar(cuerpo, PEST[act].v());
    cuerpo.scrollTop = 0;
    el.dataset.pest = PEST[act].id;
    if (quedar >= 0) { const f = cuerpo.querySelectorAll('[data-f]')[quedar]; if (f) ui.foco(f, { silencio: true }); }
  }
  const el = h('section.p-sel.p-piloto',
    cabecera(ui, { titulo: 'Piloto', sub: 'Tu perfil' }),
    h('div.pest', { role: 'tablist' }, h('i.pest-g.solo-teclado', h('kbd', 'Q')), h('i.pest-g.solo-mando', h('i.bm.bm-lb', 'LB')), botones, h('i.pest-g.solo-teclado', h('kbd', 'E')), h('i.pest-g.solo-mando', h('i.bm.bm-rb', 'RB'))),
    h('div.pil-c', ficha, cuerpo));
  pinta(act, true);
  return {
    cuenta: ponNombre,
    id: 'piloto', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['pest', 'Pestaña'], ['atras', 'Atrás']],
    entrar() { ui.vista({ tipo: 'menu' }); },
    foco: () => botones[act],
    tecla(k) {
      if (k !== 'KeyQ' && k !== 'KeyE') return false;
      pinta((act + (k === 'KeyE' ? 1 : PEST.length - 1)) % PEST.length);
      ui.foco(botones[act], { silencio: true });
      return true;
    },
  };
}

// ---------------------------------------------------------------- bloque de la pantalla de resultados
export function bloquePiloto(ui, p) {
  if (!p) return null;
  const a = p.antes, b = p.despues, sube = b.nivel > a.nivel;
  const med = p.medallas && p.medallas.length ? p.medallas[p.medallas.length - 1] : null;
  // la próxima medalla con este coche y cuánto le falta a la mejor vuelta para ella: lo que hace volver a intentarlo
  const ref = p.referencia, mejor = p.mejor && p.mejor.ms;
  const sig = ref && mejor ? [1, 2, 3, 4].find((n) => mejor > tiempoMedalla(ref, n)) : null, falta = sig ? mejor - tiempoMedalla(ref, sig) : 0;
  const seg = (ms) => (ms / 1000).toFixed(ms < 10000 ? 2 : 1).replace('.', ',');
  return h('div.re-pil.an', { style: { '--i': 6 } },
    insignia(b.nivel, sube ? 'sube' : ''),
    h('div.re-pil-c',
      h('div.re-pil-t', h('b', sube ? '¡Nivel ' + b.nivel + '!' : 'Nivel ' + b.nivel), h('span', b.titulo), h('em', '+' + miles(p.xp) + ' XP')),
      barraNivel(b, { desde: sube ? 0 : a.k })),
    med ? h('div.re-pil-m', { title: 'Medalla de ' + MEDALLAS[med.n].nombre.toLowerCase() }, medallaSVG(med.n), h('small', MEDALLAS[med.n].nombre)) : null,
    sig ? h('div.re-pil-s', { title: 'Tu mejor vuelta con este coche, ' + tiempo(mejor) + '; la medalla de ' + MEDALLAS[sig].nombre.toLowerCase() + ' pide ' + tiempo(tiempoMedalla(ref, sig)) },
      medallaSVG(sig), h('div', h('small', 'Para ' + (sig === 2 ? 'la ' : 'el ') + MEDALLAS[sig].nombre.toLowerCase()), h('b', '−' + seg(falta) + ' s'))) : null,
    p.logros && p.logros.length ? h('div.re-pil-l', ico('trofeo'), h('b', p.logros.length), h('small', p.logros.length === 1 ? 'logro' : 'logros')) : null);
}

// ---------------------------------------------------------------- carteles
// salen en lo alto (en carrera, a la izquierda, bajo el puesto y la vuelta), de uno en uno y con su sonido
export function instalarPiloto(ui) {
  const capa = h('div.gc-logros', { 'aria-live': 'polite' });
  ui.root.appendChild(capa);
  const cola = [];
  let ocupado = false, actual = null;               // actual: el que se ve, { c, t }
  const siguiente = () => {
    if (ocupado || !cola.length) return;
    ocupado = true;
    const c = cola.shift(), el = c();
    actual = { c, t: performance.now() };
    capa.appendChild(el);
    ui._son('ok');
    setTimeout(() => { el.classList.add('sale'); setTimeout(() => { el.remove(); ocupado = false; siguiente(); }, 380); }, 3600);
  };
  const pon = (f) => { cola.push(f); if (cola.length > 6) cola.shift(); siguiente(); };
  perfil.on('logro', (l) => pon(() => h('div.cartel.c-logro', h('i.cartel-i', ico(l.ico)), h('div', h('small', 'Logro conseguido'), h('b', l.nombre), h('span', l.desc)), h('em', '+' + l.xp + ' XP'))));
  perfil.on('medalla', (m) => pon(() => h('div.cartel.c-medalla.m' + m.n, h('i.cartel-i', medallaSVG(m.n)), h('div', h('small', 'Medalla de ' + MEDALLAS[m.n].nombre.toLowerCase()), h('b', m.nombre || ''), h('span', 'Vuelta de ' + tiempo(m.ms))), h('em', '+' + MEDALLAS.slice(m.antes + 1, m.n + 1).reduce((t, x) => t + x.xp, 0) + ' XP'))));
  perfil.on('reto', (r) => pon(() => h('div.cartel.c-logro', h('i.cartel-i', ico('llama')), h('div', h('small', 'Reto del día'),
    h('b', r.racha > 1 ? r.racha + ' días seguidos' : 'Hecho'), h('span', r.racha > 1 ? 'Vuelve mañana para alargar la racha.' : 'Vuelve mañana y empieza una racha.')), h('em', '+' + r.xp + ' XP'))));
  perfil.on('nivel', (n) => pon(() => h('div.cartel.c-nivel', insignia(n.nivel), h('div', h('small', '¡Subes de nivel!'), h('b', 'Nivel ' + n.nivel), h('span', n.titulo)))));
  ui.cartel = (o) => pon(() => h('div.cartel' + (o.clase ? '.' + o.clase : ''), h('i.cartel-i', ico(o.ico || 'estrella')), h('div', h('small', o.sub || ''), h('b', o.titulo || ''), o.texto ? h('span', o.texto) : null), o.xp ? h('em', '+' + o.xp + ' XP') : null));
  // los que no se han llegado a leer, para enseñarlos si la página se recarga (main.js, recarga)
  ui.carteles = {
    quedan: () => [...(ocupado && performance.now() - actual.t < 2500 ? [actual.c] : []), ...cola].map((c) => c().outerHTML),
    repon: (hs) => { for (const x of hs) pon(() => { const t = document.createElement('template'); t.innerHTML = x; return t.content.firstElementChild; }); },
  };
  return capa;
}
