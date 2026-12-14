// Multijugador: entrada (partida rápida, crear sala, unirse con código) y la sala de espera.
// La interfaz solo pide cosas con el evento 'sala'; el juego contesta con ui.show('sala', datos).
import { h, cambiar, hex, km } from './dom.js';
import { icono, silueta } from './iconos.js';
import { boton, cabecera, espera, chapa, selector, campoTexto, dificultad } from './piezas.js';
import { miniTrazado } from './menus.js';

const RE_COD = /[^A-Z0-9]/g;

export function pOnline(ui) {
  const st = ui.settings;
  let codigo = '';
  const yo = () => { const k = ui.coche(st && st.get('coche')); return { coche: k.id, color: ui.colorDe(k), nombre: ui.nombre() }; };
  const pide = (accion, extra) => ui.emit('sala', { accion, ...yo(), ...(extra || {}) });
  const lado = h('div.on-lado');
  const unir = () => {
    if (codigo.length < 2) { ui._son('error'); campo.classList.remove('mal'); void campo.offsetWidth; campo.classList.add('mal'); campo.entrada.focus(); return; }
    ui._son('ok');
    pide('unirse', { codigo });
  };
  const campo = campoTexto({ etiqueta: 'Código de la sala', valor: '', max: 8, marcador: 'K7QM', mayus: true, patron: RE_COD, alCambiar: (v) => { codigo = v; }, alIntro: unir });
  campo.classList.add('on-cod');
  const pintaLado = () => {
    const k = ui.coche(st && st.get('coche')), color = ui.colorDe(k);
    cambiar(lado,
      h('div.panel.on-piloto',
        h('h3', 'Tu piloto'),
        campoTexto({ etiqueta: 'Nombre', valor: (st && st.get('nombre')) || '', max: 16, marcador: 'Piloto', patron: /[<>]/g, alCambiar: (v) => ui.ajuste('nombre', v) }),
        h('div.on-coche', silueta(k.id, hex(color)), h('div', h('small', k.clase), h('b', k.nombre))),
        boton('Cambiar de coche', { ico: 'garaje', clase: 'bt-sec', alPulsar: () => ui.ir('coche', { titulo: 'En línea', alElegir: () => ui.atras() }) })));
  };
  const tarjeta = (ico, t, d, fn, i) => h('div.on-op.an', { role: 'button', 'data-f': true, style: { '--i': i }, onclick: fn },
    icono(ico), h('b', t), h('span', d));
  const el = h('section.p-sel.p-online',
    cabecera(ui, { titulo: 'En línea', sub: 'Multijugador' }),
    h('div.on-cuerpo',
      h('div.on-ops',
        tarjeta('rayo', 'Partida rápida', 'Entra en una sala abierta. Si no hay ninguna, se crea una para ti.', () => pide('rapida'), 0),
        tarjeta('mas', 'Crear sala', 'Tú eliges circuito y vueltas. Comparte el código con quien quieras.', () => pide('crear'), 1),
        h('div.on-unir.an', { style: { '--i': 2 } },
          h('div.on-unir-t', icono('puerta'), h('b', 'Unirse a una sala'), h('span', 'Escribe el código que te han pasado.')),
          campo,
          boton('Entrar', { ico: 'der', clase: 'bt-pral', alPulsar: unir, son: 'no' }))),
      lado));
  return {
    id: 'online', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar() { pintaLado(); const k = ui.coche(st && st.get('coche')); ui.vista({ tipo: 'coche', coche: k.id, color: ui.colorDe(k) }); },
    foco: () => el.querySelector('.on-op'),
  };
}

export function pSala(ui, datos) {
  const st = ui.settings;
  let d = datos || {}, saliendo = false;
  const cuerpo = h('div.sala-cuerpo');
  const tit = h('span.sala-cod');
  const salir = () => {
    if (saliendo) return;
    saliendo = true;
    ui.emit('sala', { accion: 'salir' });
    // vuelve a la entrada del multijugador, que está debajo en la pila
    ui._pantalla = 'menu';
    ui.pila = ui.pila.filter((p) => p.id !== 'sala' && p.id !== 'circuito' && p.id !== 'coche');
    ui._montar(ui.pila[ui.pila.length - 1], -1);
  };
  const yo = () => (d.jugadores || []).find((j) => j.yo) || null;

  function pinta() {
    const ant = ui._foco && cuerpo.contains(ui._foco) ? ui._foco.dataset.k : null;
    el.dataset.estado = d.estado || 'conectando';
    tit.textContent = d.codigo ? d.codigo : '';
    if (d.estado === 'error') {
      cambiar(cuerpo, h('div.sala-centro', icono('sinred'), h('b', 'No se ha podido entrar'), h('span', d.mensaje || 'El servidor de salas no responde. Inténtalo de nuevo dentro de un momento.'),
        boton('Volver', { ico: 'atras', clase: 'bt-pral', alPulsar: salir, son: 'atras' })));
    } else if (d.estado !== 'dentro') {
      cambiar(cuerpo, h('div.sala-centro', espera(), h('b', d.codigo ? 'Entrando en la sala ' + d.codigo : 'Buscando sala'), h('span', d.mensaje || 'Conectando con los demás pilotos…'),
        boton('Cancelar', { ico: 'x', clase: 'bt-sec', alPulsar: salir, son: 'atras' })));
    } else {
      const js = d.jugadores || [], mi = yo(), c = ui.circuito(d.circuito), anf = !!d.anfitrion;
      const listos = js.filter((j) => j.listo).length;
      const todos = js.length > 0 && js.every((j) => j.listo || j.anfitrion);
      const btListo = boton(mi && mi.listo ? 'Listo' : 'Estoy listo', { ico: 'ok', clase: 'bt-pral bt-listo' + (mi && mi.listo ? ' hecho' : ''), son: 'ok',
        alPulsar: () => ui.emit('sala', { accion: 'listo', listo: !(mi && mi.listo) }) });
      btListo.dataset.k = 'listo';
      const btSalir = boton('Salir de la sala', { ico: 'salir', clase: 'bt-sec', alPulsar: () => api.atras() });
      btSalir.dataset.k = 'salir';
      let btEmp = null, btCirc = null, selV = null;
      if (anf) {
        btEmp = boton('Empezar carrera', { ico: 'play', clase: 'bt-pral bt-salida', sub: todos ? null : 'Faltan pilotos por estar listos', alPulsar: () => ui.emit('sala', { accion: 'empezar' }) });
        btEmp.dataset.k = 'empezar';
        btCirc = boton('Cambiar circuito', { ico: 'vueltas', clase: 'bt-sec', alPulsar: () => ui.ir('circuito', { titulo: 'Sala ' + (d.codigo || ''), circuito: c.id,
          alElegir: (n) => { ui.emit('sala', { accion: 'config', circuito: n.id, vueltas: n.cerrado ? n.vueltas : 1 }); ui.atras(); } }) });
        btCirc.dataset.k = 'circuito';
        selV = selector({ etiqueta: 'Vueltas', fijo: !c.cerrado, opciones: c.cerrado ? Array.from({ length: 10 }, (_, i) => ({ v: i + 1, t: String(i + 1) })) : [{ v: 1, t: '1' }], valor: d.vueltas || c.vueltas,
          alCambiar: (v) => { ui._son('mover'); ui.emit('sala', { accion: 'config', circuito: c.id, vueltas: v }); } });
        selV.dataset.k = 'vueltas';
      }
      const btCopia = h('div.sala-copia', { role: 'button', 'data-f': true, title: 'Copiar el código', dataset: { k: 'copia' }, onclick: () => {
        try { if (navigator.clipboard) navigator.clipboard.writeText(String(d.codigo || '')).catch(() => {}); } catch (_) {}
        btCopia.classList.remove('hecho'); void btCopia.offsetWidth; btCopia.classList.add('hecho');
      } }, icono('copiar'), h('span', 'Copiar'));
      cambiar(cuerpo,
        h('div.sala-izq',
          h('div.panel.sala-codigo', h('small', 'Código de la sala'), h('b', d.codigo || '····'), btCopia, h('span', 'Pásaselo a quien quieras que entre.')),
          h('div.panel.sala-circ',
            miniTrazado(ui, c.id, 'grande'),
            h('div.sala-circ-t', h('small', c.lugar), h('b', c.nombre), h('span', km(c.longitud) + ' · ' + (d.vueltas || c.vueltas) + ((d.vueltas || c.vueltas) === 1 ? ' vuelta' : ' vueltas')), dificultad(c.dificultad)),
            anf ? h('div.sala-conf', selV, btCirc) : h('p.sala-nota', icono('corona'), 'El anfitrión elige el circuito y las vueltas.'))),
        h('div.panel.sala-jug',
          h('h3', 'Pilotos', h('i', js.length + (js.length === 1 ? ' en la sala' : ' en la sala') + ' · ' + listos + (listos === 1 ? ' listo' : ' listos'))),
          h('div.sala-lista', js.map((j) => {
            const k = ui.coche(j.coche);
            return h('div.sala-j' + (j.yo ? '.yo' : '') + (j.listo ? '.listo' : ''),
              chapa(j.color != null ? j.color : k.colores[0]),
              h('span.sala-jn', j.nombre || 'Piloto', j.yo ? h('i', 'Tú') : null, j.anfitrion ? h('i.anf', icono('corona'), 'Anfitrión') : null),
              h('span.sala-jk', silueta(k.id, hex(j.color != null ? j.color : k.colores[0])), k.nombre),
              h('span.sala-je', j.listo ? [icono('ok'), 'Listo'] : 'Preparándose'));
          })),
          d.mensaje ? h('p.sala-msg', d.mensaje) : null),
        h('div.sala-acc', btEmp, btListo, btSalir));
    }
    if (ui.actual === api) {
      const f = (ant && cuerpo.querySelector('[data-k="' + ant + '"]')) || cuerpo.querySelector('.bt-pral') || cuerpo.querySelector('[data-f]');
      if (f) { ui._foco = null; ui.foco(f, { silencio: true, raton: true }); }
    }
  }

  const el = h('section.p-sel.p-sala',
    cabecera(ui, { titulo: 'Sala', sub: 'En línea', atras: false, extra: tit }),
    cuerpo);
  const api = {
    id: 'sala', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Salir']],
    entrar() {
      const mi = yo(), k = ui.coche((mi && mi.coche) || (st && st.get('coche')));
      ui.vista({ tipo: 'coche', coche: k.id, color: mi && mi.color != null ? mi.color : ui.colorDe(k) });
    },
    atras() {
      if (d.estado === 'dentro') ui.confirmar({ titulo: 'Salir de la sala', texto: d.anfitrion ? 'Eres el anfitrión: si sales, otro piloto pasará a serlo.' : 'Dejarás la sala y volverás al menú.', si: 'Salir', peligro: true, alSi: salir });
      else { ui._son('atras'); salir(); }
      return true;
    },
    actualizar(n) { d = n || {}; saliendo = false; pinta(); },
    foco: () => cuerpo.querySelector('.bt-pral') || cuerpo.querySelector('[data-f]'),
  };
  pinta();
  return api;
}
