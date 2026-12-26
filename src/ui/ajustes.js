// Ajustes: juego, imagen, sonido y mandos (con la tabla de controles de teclado, mando y táctil).
import { h, cambiar, coma } from './dom.js';
import { icono } from './iconos.js';
import { cabecera, selector, interruptor, deslizador, campoTexto } from './piezas.js';

const TECLA = { Space: 'Espacio', Escape: 'Esc', ShiftLeft: 'Mayús izq.', ShiftRight: 'Mayús der.', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Intro', ControlLeft: 'Ctrl', ControlRight: 'Ctrl' };
const nombreTecla = (c) => TECLA[c] || c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ');

export function pAjustes(ui, { pest = 'juego', foco } = {}) {
  const st = ui.settings;
  const g = (k) => (st ? st.get(k) : undefined);
  const pon = (k) => (v) => { ui.ajuste(k, v); ui._son('mover'); };
  const pct = (v) => Math.round(v * 100) + ' %';
  const filaNombre = campoTexto({ etiqueta: 'Nombre de piloto', nota: 'Así apareces en las clasificaciones y en las salas', valor: g('nombre') || '', max: 16, marcador: 'Piloto',
    patron: /[<>]/g, alCambiar: (v) => ui.ajuste('nombre', v) });
  filaNombre.dataset.k = 'nombre';

  let calidad = g('calidad'), relojCal = 0;
  const confirmaCalidad = () => { clearTimeout(relojCal); relojCal = 0; if (calidad !== g('calidad')) ui.ajuste('calidad', calidad); };
  const PEST = [
    { id: 'juego', t: 'Juego', ico: 'juego', filas: () => [
      filaNombre,
      selector({ etiqueta: 'Unidades', opciones: [{ v: 'kmh', t: 'km/h' }, { v: 'mph', t: 'mph' }], valor: g('unidades'), ciclo: true, alCambiar: pon('unidades') }),
      selector({ etiqueta: 'Cámara', nota: 'También se cambia en carrera con la tecla C', opciones: ui.camaras.map((t, i) => ({ v: i, t })), valor: g('camara') || 0, ciclo: true, alCambiar: pon('camara') }),
      interruptor({ etiqueta: 'Modo fácil', nota: 'Farolas, semáforos y árboles no te paran: pasas a través. Los tiempos se guardan aparte y no entran en la clasificación mundial. En las salas en línea no se aplica', valor: g('facil'), alCambiar: pon('facil') }),
      deslizador({ etiqueta: 'Giro del coche', nota: 'Cuánto gira el coche: más para las esquinas cerradas y las horquillas, menos para ir más fino. Se nota en el momento',
        min: 0.6, max: 1.6, paso: 0.05, valor: g('giro') || 1, formato: (v) => (Math.abs(v - 1) < 0.001 ? 'Normal' : '×' + coma(v, 2)), alCambiar: pon('giro') }),
      selector({ etiqueta: 'Conducción', nota: 'Derrape: toca el freno mientras giras y el coche se cruza. Agarre: solo derrapa con el freno de mano', opciones: [{ v: 'derrape', t: 'Derrape' }, { v: 'agarre', t: 'Agarre' }], valor: g('conduccion') || 'derrape', ciclo: true, alCambiar: pon('conduccion') }),
      selector({ etiqueta: 'Cambio de marchas', opciones: [{ v: 'auto', t: 'Automático' }, { v: 'manual', t: 'Manual' }], valor: g('cambio'), ciclo: true, alCambiar: pon('cambio') }),
      selector({ etiqueta: 'Daños', nota: 'Con efecto, un coche muy golpeado tira hacia un lado y corre un poco menos. Todo se repara al reiniciar', opciones: [{ v: 'visual', t: 'Visuales' }, { v: 'efecto', t: 'Con efecto' }, { v: 'off', t: 'Desactivados' }], valor: g('danos') || 'visual', ciclo: true, alCambiar: pon('danos') }),
      selector({ etiqueta: 'Hora del día', opciones: ui.horas, valor: g('hora'), ciclo: true, alCambiar: pon('hora') }),
      selector({ etiqueta: 'Clima', nota: 'Con lluvia la pista está mojada y los neumáticos agarran menos. Se aplica en la próxima carrera', opciones: ui.climas, valor: g('clima') || 'despejado', ciclo: true, alCambiar: pon('clima') }),
      interruptor({ etiqueta: 'Minimapa', valor: g('minimapa'), alCambiar: pon('minimapa') }),
      interruptor({ etiqueta: 'Minimapa giratorio', nota: 'Gira con el coche y se acerca; si no, el circuito entero con el norte arriba', valor: g('minimapaGiro'), alCambiar: pon('minimapaGiro') }),
      interruptor({ etiqueta: 'Tu fantasma', nota: 'Tu mejor vuelta en contrarreloj', valor: g('fantasmaPropio'), alCambiar: pon('fantasmaPropio') }),
      interruptor({ etiqueta: 'Fantasma del récord mundial', valor: g('fantasmaMundial'), alCambiar: pon('fantasmaMundial') }),
      interruptor({ etiqueta: 'Fantasma de tu rival', nota: 'Quien va justo delante de ti en la clasificación mundial de cada circuito', valor: g('fantasmaRival'), alCambiar: pon('fantasmaRival') }),
      interruptor({ etiqueta: 'Ayuda de trazada', nota: 'Línea ideal y zonas de frenada sobre el asfalto', valor: g('ayudaTrazada'), alCambiar: pon('ayudaTrazada') }),
      interruptor({ etiqueta: 'Flechas en las curvas', nota: 'Líneas de luz en el suelo y paneles en cada curva hacia donde gira: amarillo, ámbar o rojo según cuánto hay que frenar', valor: g('flechasCurva') !== false, alCambiar: pon('flechasCurva') }),
    ] },
    { id: 'imagen', t: 'Imagen', ico: 'imagen', filas: () => [
      selector({ etiqueta: 'Calidad gráfica', nota: ui.pantalla === 'pausa' ? 'Se aplica al volver al menú: el juego se recarga' : 'Automática se ajusta sola. Al cambiarla, el juego se recarga',
        opciones: [{ v: 'auto', t: 'Automática' }, { v: 'low', t: 'Baja' }, { v: 'medium', t: 'Media' }, { v: 'high', t: 'Alta' }, { v: 'ultra', t: 'Ultra' }], valor: calidad,
        // el cambio se confirma al cabo de un momento (o al salir), para poder pasar por varias opciones sin recargar en cada una
        alCambiar: (v) => { calidad = v; ui._son('mover'); clearTimeout(relojCal); relojCal = setTimeout(confirmaCalidad, 1400); } }),
      deslizador({ etiqueta: 'Campo de visión', nota: 'Más abierto da más sensación de velocidad', min: -10, max: 15, paso: 1, valor: g('fov') || 0, formato: (v) => (v ? (v > 0 ? '+' : '−') + Math.abs(v) + '°' : 'Normal'), alCambiar: pon('fov') }),
      interruptor({ etiqueta: 'Desenfoque de velocidad', nota: 'La imagen se estira en los bordes cuando vas rápido', valor: g('desenfoque') !== false, alCambiar: pon('desenfoque') }),
      interruptor({ etiqueta: 'Resplandor de luces', nota: 'Halo en farolas, faros y reflejos del sol', valor: g('resplandor') !== false, alCambiar: pon('resplandor') }),
      // solo donde el navegador deja (no en un iPhone) y si no está ya instalada como aplicación
      ...(ui.pwa && ui.pwa.completaPosible ? [interruptor({ etiqueta: 'Pantalla completa', nota: 'Sin la barra del navegador', valor: ui.pwa.enCompleta(), alCambiar: (v) => { ui.pwa.completa(v); ui._son('mover'); } })] : []),
    ] },
    { id: 'sonido', t: 'Sonido', ico: 'sonido', filas: () => [
      deslizador({ etiqueta: 'Volumen general', valor: g('volGeneral'), formato: pct, alCambiar: pon('volGeneral') }),
      deslizador({ etiqueta: 'Motor', valor: g('volMotor'), formato: pct, alCambiar: pon('volMotor') }),
      deslizador({ etiqueta: 'Efectos', nota: 'Neumáticos, golpes e interfaz', valor: g('volEfectos'), formato: pct, alCambiar: pon('volEfectos') }),
      deslizador({ etiqueta: 'Música', valor: g('volMusica'), formato: pct, alCambiar: pon('volMusica') }),
      deslizador({ etiqueta: 'Música en carrera', nota: 'Respecto a la del menú. A cero, corres sin música', valor: g('musicaCarrera') ?? 0.6, formato: (v) => (v > 0.001 ? pct(v) : 'Sin música'), alCambiar: pon('musicaCarrera') }),
    ] },
    { id: 'mandos', t: 'Mandos', ico: 'mando', filas: () => [
      deslizador({ etiqueta: 'Sensibilidad de la dirección', nota: 'Más alta, el volante gira antes: con el dedo, hace falta deslizar menos', min: 0.5, max: 1.5, paso: 0.05, valor: g('sensibilidad'), formato: (v) => '×' + coma(v, 2), alCambiar: pon('sensibilidad') }),
      interruptor({ etiqueta: 'Vibración', nota: 'En los golpes: el mando, o el móvil si es Android', valor: g('vibracion'), alCambiar: pon('vibracion') }),
      interruptor({ etiqueta: 'Acelerador automático', nota: 'En táctil: el coche acelera solo y tú frenas', valor: g('autoGas'), alCambiar: pon('autoGas') }),
      interruptor({ etiqueta: 'Girar inclinando el móvil', nota: 'En táctil: usa el móvil como un volante', valor: g('inclinar'), alCambiar: pon('inclinar') }),
    ] },
  ];

  const mapa = (ui.input && ui.input.map) || { gas: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], hand: ['Space'], reset: ['KeyR'], camera: ['KeyC'], back: ['KeyB'], pause: ['Escape', 'KeyP'], horn: ['KeyH'] };
  const teclas = (...ks) => h('span.teclas', ks.flatMap((k) => mapa[k] || []).map((c) => h('kbd', nombreTecla(c))));
  const bm = (...t) => h('span.teclas', t.map((x) => (x ? h('i.bm.bm-' + x.toLowerCase().replace(/[^a-z]/g, ''), x) : h('span.nada', '—'))));
  const tac = (ic, t) => (ic ? h('span.tac', icono(ic), t) : h('span.nada', '—'));
  const tabla = () => h('div.panel.mandos',
    h('div.mandos-cab', h('span', 'Acción'), h('span', icono('teclado'), 'Teclado'), h('span', icono('mando'), 'Mando'), h('span', icono('tactil'), 'Táctil')),
    [
      ['Acelerar', teclas('gas'), bm('RT'), tac('arriba', 'Pedal derecho')],
      ['Frenar y marcha atrás', teclas('brake'), bm('LT'), tac('abajo', 'Pedal izquierdo')],
      ['Girar', teclas('left', 'right'), bm('Palanca izq.'), tac('volante', 'Deslizar el dedo')],
      ['Nitro', mapa.nitro ? teclas('nitro') : h('span.teclas', h('kbd', 'Mayús izq.'), h('kbd', 'N')), bm('RB'), tac('rayo', 'Botón')],
      ['Derrape (freno de mano)', teclas('hand'), bm('A'), tac('frenomano', 'Botón')],
      ['Mirar atrás', teclas('back'), bm('B'), tac()],
      ['Cambiar de cámara', teclas('camera'), bm('X'), tac('camara', 'Botón')],
      ['Volver a la pista', teclas('reset'), bm('Y'), tac('reiniciar', 'Botón')],
      ['Pausa', teclas('pause'), bm('Start'), tac('pausa', 'Botón')],
    ].map((f) => h('div.mandos-f', h('span', f[0]), f[1], f[2], f[3])));

  let act = Math.max(0, PEST.findIndex((p) => p.id === pest));
  const filas = h('div.panel.aj-filas'), lado = h('div.aj-lado');
  const botones = PEST.map((p, i) => h('div.pest-b', { role: 'tab', 'data-f': true, 'data-son': 'no',
    _alFoco: (raton) => { if (!raton) abre(i); }, onclick: () => abre(i) }, icono(p.ico), h('span', p.t)));
  function abre(i, forzar) {
    if (i === act && !forzar) return;
    act = i;
    if (!forzar) ui._son('mover');
    botones.forEach((b, k) => { b.classList.toggle('sel', k === act); b.setAttribute('aria-selected', k === act); });
    const fs = PEST[act].filas();
    fs.forEach((f, k) => { f.classList.add('an'); f.style.setProperty('--i', k); });
    cambiar(filas, fs);
    filas.scrollTop = 0;
    cambiar(lado, PEST[act].id === 'mandos' ? tabla() : null);
    el.dataset.pest = PEST[act].id;
  }
  const el = h('section.p-sel.p-ajustes',
    cabecera(ui, { titulo: 'Ajustes', sub: ui.pantalla === 'pausa' ? 'Pausa' : 'Opciones' }),
    h('div.pest', { role: 'tablist' }, h('i.pest-g.solo-teclado', h('kbd', 'Q')), h('i.pest-g.solo-mando', h('i.bm.bm-lb', 'LB')), botones, h('i.pest-g.solo-teclado', h('kbd', 'E')), h('i.pest-g.solo-mando', h('i.bm.bm-rb', 'RB'))),
    h('div.aj-cuerpo', filas, lado));
  abre(act, true);
  return {
    id: 'ajustes', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['lados', 'Cambiar'], ['pest', 'Pestaña'], ['atras', 'Atrás']],
    entrar() { if (ui.pantalla !== 'pausa') ui.vista({ tipo: 'menu' }); },
    salir() { if (relojCal) confirmaCalidad(); },
    foco: () => (foco ? filas.querySelector('[data-k="' + foco + '"]') : null) || filas.querySelector('[data-f]'),
    tecla(k) {
      if (k !== 'KeyQ' && k !== 'KeyE') return false;
      abre((act + (k === 'KeyE' ? 1 : PEST.length - 1)) % PEST.length);
      const f = filas.querySelector('[data-f]'); if (f) ui.foco(f, { silencio: true });
      return true;
    },
  };
}
