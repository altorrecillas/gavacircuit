// Pausa (encima del HUD) y pantalla de resultados.
import { h, cambiar, tiempo, delta, parcial, miles, hex } from './dom.js';
import { icono, silueta } from './iconos.js';
import { boton, espera } from './piezas.js';
import { miniTrazado } from './menus.js';

const MODO = { contrarreloj: 'Contrarreloj', carrera: 'Carrera', online: 'En línea' };

export function pPausa(ui) {
  const d = ui.hud.datos || {};
  const circ = d.circuito && typeof d.circuito === 'object' ? d.circuito : d.circuito ? ui.circuito(d.circuito) : null;
  const cerrar = () => { ui._pantalla = 'hud'; ui.pila = []; ui._montar(null); ui.hud.pausar(false); };
  const continuar = () => { cerrar(); ui.emit('continuar', {}); };
  const op = (t, ic, fn) => [t, ic, fn];
  const ops = [
    op('Continuar', 'play', continuar),
    d.modo === 'online' ? null : op('Reiniciar', 'reiniciar', () => ui.confirmar({ titulo: 'Reiniciar', texto: 'Vuelves a la salida y se pierde lo que llevas de esta sesión.', si: 'Reiniciar',
      alSi: () => { cerrar(); ui.emit('reiniciar', {}); } })),
    op('Ajustes', 'ajustes', () => ui.ir('ajustes')),
    op(d.modo === 'online' ? 'Volver a la sala' : d.modo === 'contrarreloj' ? 'Terminar sesión' : 'Salir al menú', 'salir', () => ui.confirmar(
      d.modo === 'contrarreloj' ? { titulo: 'Terminar sesión', texto: 'Se acaba la contrarreloj. Las vueltas que ya has cerrado quedan guardadas.', si: 'Terminar', alSi: () => ui.emit('salir', {}) }
        : { titulo: d.modo === 'online' ? 'Volver a la sala' : 'Salir al menú', texto: 'Abandonas la carrera en curso.', si: 'Salir', peligro: true, alSi: () => ui.emit('salir', {}) })),
  ].filter(Boolean).map(([t, ic, fn], i) => h('div.menu-op.an', { role: 'button', 'data-f': true, style: { '--i': i }, onclick: fn }, h('i.menu-n', '0' + (i + 1)), icono(ic), h('span', t)));
  const el = h('section.p-pausa',
    h('div.pausa-panel',
      h('small.an', { style: { '--i': 0 } }, (MODO[d.modo] || 'Carrera') + (circ ? ' · ' + circ.nombre : '')),
      h('h1.an', { style: { '--i': 0 } }, 'Pausa'),
      h('nav.menu-lista', ops)));
  return {
    id: 'pausa', el, velo: 'izq oscuro', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Continuar']],
    atras() { ui._son('atras'); continuar(); return true; },
    continuar,
    foco: () => ops[0],
  };
}

export function pResultado(ui, d) {
  const circ = d.circuito && typeof d.circuito === 'object' ? d.circuito : ui.circuito(d.circuito);
  const coche = d.coche && typeof d.coche === 'object' ? d.coche : ui.coche(d.coche);
  const modo = d.modo || 'contrarreloj', carrera = modo !== 'contrarreloj';
  const vueltas = d.vueltas || [], sectores = d.sectores || [];
  const mejor = d.mejor != null ? d.mejor : vueltas.length ? Math.min(...vueltas) : null;
  const rec = d.record || {};
  const yo = (d.tabla || []).find((f) => f.yo);
  const abandono = !!(yo && yo.abandono);

  // titular: en contrarreloj manda la mejor vuelta; en carrera, el puesto
  let titular;
  if (!carrera) {
    const dif = rec.anterior != null && mejor != null ? mejor - rec.anterior : null;
    titular = h('div.re-tit' + (rec.nuevo ? '.record' : ''),
      rec.nuevo ? h('div.re-sello.an', { style: { '--i': 1 } }, icono('rayo'), 'Nuevo récord personal') : null,
      h('small.an', { style: { '--i': 2 } }, 'Mejor vuelta'),
      h('b.re-tiempo.an', { style: { '--i': 3 } }, tiempo(mejor)),
      h('p.re-comp.an', { style: { '--i': 4 } },
        rec.anterior != null ? h('span.re-par', h('span', rec.nuevo ? 'Récord anterior' : 'Tu récord'), h('b', tiempo(rec.anterior)), dif != null ? h('i.' + (dif <= 0 ? 'bien' : 'mal'), delta(dif)) : null)
          : h('span', 'Tu primer tiempo en este circuito con este coche')));
  } else {
    const p = d.puesto || (yo ? d.tabla.indexOf(yo) + 1 : 0);
    const lema = abandono ? 'Abandono' : p === 1 ? '¡Victoria!' : p === 2 ? 'Segundo puesto' : p === 3 ? 'Tercer puesto' : 'Carrera terminada';
    titular = h('div.re-tit' + (p === 1 && !abandono ? '.record' : ''),
      h('small.an', { style: { '--i': 1 } }, lema),
      h('div.re-puesto.an', { style: { '--i': 2 } }, h('b', abandono ? '—' : p + '.º'), h('i', 'de ' + (d.de || (d.tabla || []).length || 1))),
      h('p.re-comp.an', { style: { '--i': 3 } }, h('span.re-par', h('span', 'Tiempo total'), h('b', tiempo(d.total))), h('span.re-par', h('span', 'Mejor vuelta'), h('b', tiempo(mejor)))),
      rec.nuevo ? h('div.re-sello.an', { style: { '--i': 4 } }, icono('rayo'), 'Nuevo récord personal') : null);
  }
  const izq = h('div.re-izq',
    titular,
    sectores.length ? h('div.re-sec.an', { style: { '--i': 5 } }, sectores.map((ms, i) => h('div', h('small', 'S' + (i + 1)), h('b', parcial(ms))))) : null,
    h('div.re-coche.an', { style: { '--i': 6 } }, silueta(coche.id, hex(d.color != null ? d.color : ui.colorDe(coche))), h('div', h('small', coche.clase), h('b', coche.nombre))));

  const pVueltas = vueltas.length ? h('div.panel.re-vueltas.an', { style: { '--i': 3 } },
    h('h3', 'Vueltas'),
    h('div.re-lista', vueltas.map((ms, i) => h('div.re-v' + (ms === mejor ? '.mejor' : ''), h('span', i + 1), h('b', tiempo(ms)), h('i', ms === mejor ? 'Mejor' : delta(ms - mejor))))),
    d.total != null && vueltas.length > 1 ? h('div.re-v.re-total', h('span', 'Total'), h('b', tiempo(d.total)), h('i')) : null) : null;

  const lider = d.tabla && d.tabla.length ? d.tabla[0].total : null;
  const pTabla = carrera && d.tabla && d.tabla.length ? h('div.panel.re-tabla.an', { style: { '--i': 4 } },
    h('h3', 'Clasificación de la carrera'),
    h('div.re-lista', d.tabla.map((f, i) => h('div.re-f' + (f.yo ? '.yo' : '') + (f.abandono ? '.aband' : ''),
      h('span.re-p', f.abandono ? '—' : i + 1), h('span.re-n', f.nombre || 'Piloto', f.yo ? h('i', 'Tú') : null), h('span.re-k', ui.coche(f.coche).nombre),
      h('span.re-t', f.abandono ? 'Abandono' : i === 0 || lider == null ? tiempo(f.total) : delta(f.total - lider)),
      h('span.re-m', tiempo(f.mejor)))))) : null;

  // bloque en línea: se actualiza cuando contesta el servidor (ui.resultadoOnline)
  const red = h('div.panel.re-red.an', { style: { '--i': 5 } });
  const pintaRed = (o) => {
    const e = o && o.estado;
    red.dataset.estado = e || '';
    cambiar(red, h('h3', icono('red'), 'Clasificación mundial'),
      e === 'enviando' ? h('div.re-red-c', espera(), h('span', 'Enviando tu vuelta…'))
        : e === 'aceptado' ? h('div.re-red-c', h('b', o.puesto != null ? o.puesto + '.º' : '—'), h('span', o.total != null ? 'de ' + miles(o.total) + (o.total === 1 ? ' piloto' : ' pilotos') : ''), h('em', o.mejora === false ? 'No mejora tu marca enviada' : 'Vuelta guardada en el servidor'))
          : e === 'rechazado' ? h('div.re-red-c.mal', icono('x'), h('span', o.mensaje || 'El servidor no ha dado la vuelta por buena.'))
            : h('div.re-red-c.sin', icono('sinred'), h('span', 'Sin conexión. Tu tiempo queda guardado en este dispositivo.')));
  };
  pintaRed(d.online);
  const der = h('div.re-der', pTabla, d.online ? red : null);

  const sig = (accion) => () => { if (accion === 'otro') ui._tras = 'otro'; ui.emit('siguiente', { accion }); };
  const bRep = boton(modo === 'online' ? 'Volver a la sala' : 'Repetir', { ico: 'reiniciar', clase: 'bt-pral', alPulsar: sig('repetir') });
  const el = h('section.p-sel.p-resultado',
    h('header.cab.cab-res',
      h('div.cab-tit', h('small', MODO[modo] || 'Carrera'), h('h1', circ.nombre)),
      h('div.cab-res-tz', miniTrazado(ui, circ.id))),
    h('div.re-cuerpo', { dataset: { cols: (pVueltas ? 1 : 0) + (pTabla ? 1 : 0) } }, izq, pVueltas, der),
    h('div.re-acc', bRep,
      modo !== 'online' ? boton('Otro circuito', { ico: 'vueltas', clase: 'bt-sec', alPulsar: sig('otro') }) : null,
      boton('Menú principal', { ico: 'casa', clase: 'bt-sec', alPulsar: sig('menu') })));
  return {
    id: 'resultado', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir']],
    online(o) { pintaRed(o); if (!red.isConnected) der.appendChild(red); },
    foco: () => bRep,
  };
}
