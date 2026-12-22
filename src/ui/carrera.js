// Pausa (encima del HUD) y pantalla de resultados.
import { h, cambiar, tiempo, delta, parcial, miles, hex } from './dom.js';
import { icono, silueta } from './iconos.js';
import { boton, espera } from './piezas.js';
import { miniTrazado } from './menus.js';
import { bloquePiloto } from './perfil.js';
import { resultadoCopa } from './campeonato.js';
import { resultadoModo, NOMBRE_MODO } from './modos.js';

const MODO = { contrarreloj: 'Contrarreloj', carrera: 'Carrera', online: 'En línea', libre: 'Gavà abierta', ...NOMBRE_MODO };

export function pPausa(ui) {
  const d = ui.hud.datos || {};
  if (d.modo === 'libre' && ui.pausaLibre) return ui.pausaLibre(ui);       // Gavà abierta: su propia pausa (ui/libre.js)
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
        : { titulo: d.modo === 'online' ? 'Volver a la sala' : 'Salir al menú', si: 'Salir', peligro: true, alSi: () => ui.emit('salir', {}),
          // en una copa (ui/campeonato.js) la prueba no se apunta: se vuelve a correr cuando se quiera
          texto: d.campeonato ? 'Abandonas la prueba. La copa te espera en esta misma prueba para correrla cuando quieras.' : 'Abandonas la carrera en curso.' })),
  ].filter(Boolean).map(([t, ic, fn], i) => h('div.menu-op.an', { role: 'button', 'data-f': true, style: { '--i': i }, onclick: fn }, h('i.menu-n', '0' + (i + 1)), icono(ic), h('span', t)));
  // el mapa: el circuito sobre el plano de Gavà, con sus calles y barrios y dónde va cada coche
  const hud = ui.hud, cvM = hud.plano && hud.ruta ? h('canvas') : null;
  let raf = 0;
  const pintaMapa = () => {
    raf = 0;
    if (!cvM.isConnected) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1), w = Math.round(cvM.clientWidth * dpr), a = Math.round(cvM.clientHeight * dpr);
    if (w && a && (cvM.width !== w || cvM.height !== a)) { cvM.width = w; cvM.height = a; }
    // lo que tapa el recuadro de «Estás en», para no poner nombres debajo
    const dd = mapa.querySelector('.pausa-donde'), rc = cvM.getBoundingClientRect(), rd = dd && dd.getBoundingClientRect();
    const tapa = rd ? [(rd.left - rc.left) * dpr, (rd.top - rc.top) * dpr, rd.width * dpr, rd.height * dpr] : null;
    if (!hud.mapaGrande(cvM, tapa)) raf = requestAnimationFrame(pintaMapa);
  };
  const zona = hud.tZona && hud.tZona.data;
  const mapa = cvM ? h('div.pausa-mapa', cvM,
    hud.calle ? h('div.pausa-donde', h('small', 'Estás en'), h('b', hud.calle), zona ? h('span', zona) : null) : null) : null;
  const el = h('section.p-pausa',
    h('div.pausa-panel',
      h('small.an', { style: { '--i': 0 } }, (MODO[d.modo] || 'Carrera') + (circ ? ' · ' + circ.nombre : '')),
      h('h1.an', { style: { '--i': 0 } }, 'Pausa'),
      h('nav.menu-lista', ops)),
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

// por qué no ha entrado una vuelta en la clasificación mundial
const MOTIVO = (o) => (o && o.error === 'fantasma_control' ? 'Pasaste muy abierto por un control: no cuenta aquí.' : 'El servidor no ha dado la vuelta por buena.');

export function pResultado(ui, d) {
  const circ = d.circuito && typeof d.circuito === 'object' ? d.circuito : ui.circuito(d.circuito);
  const coche = d.coche && typeof d.coche === 'object' ? d.coche : ui.coche(d.coche);
  const modo = d.modo || 'contrarreloj', carrera = modo !== 'contrarreloj';
  const vueltas = d.vueltas || [], sectores = d.sectores || [];
  const mejor = d.mejor != null ? d.mejor : vueltas.length ? Math.min(...vueltas) : null;
  const rec = d.record || {};
  const yo = (d.tabla || []).find((f) => f.yo);
  const abandono = !!(yo && yo.abandono);
  // una prueba del campeonato (ui/campeonato.js): sus puntos, la copa y los botones para seguir
  const copa = d.campeonato ? resultadoCopa(ui, d.campeonato) : null;
  // un modo (ui/modos.js): su titular, su tabla y su panel
  const md = resultadoModo(ui, d, copa);

  // titular: en contrarreloj manda la mejor vuelta; en carrera, el puesto
  let titular;
  if (!carrera) {
    const dif = rec.anterior != null && mejor != null ? mejor - rec.anterior : null;
    const mio = rec.nuevo || rec.anterior == null ? mejor : rec.anterior;        // el récord propio, como queda
    titular = h('div.re-tit' + (rec.nuevo ? '.record' : ''),
      rec.nuevo ? h('div.re-sello.an', { style: { '--i': 1 } }, icono('rayo'), 'Nuevo récord personal') : null,
      h('small.an', { style: { '--i': 2 } }, 'Mejor vuelta'),
      h('b.re-tiempo.an', { style: { '--i': 3 } }, tiempo(mejor)),
      h('p.re-comp.an', { style: { '--i': 4 } },
        rec.anterior != null ? h('span.re-par', h('span', rec.nuevo ? 'Récord anterior' : 'Tu récord'), h('b', tiempo(rec.anterior)), dif != null ? h('i.' + (dif <= 0 ? 'bien' : 'mal'), delta(dif)) : null)
          : h('span', 'Tu primer tiempo en este circuito con este coche'),
        // el rival de la clasificación mundial (game/session.js): a quién se ha superado y quién es el siguiente
        d.batidos && d.batidos.length ? h('span.re-par.re-riv.re-sup', h('span', 'Has superado a'), h('b', d.batidos[d.batidos.length - 1] + (d.batidos.length > 1 ? ' y ' + (d.batidos.length - 1) + ' más' : ''))) : null,
        d.rival ? h('span.re-par.re-riv', h('span', d.batidos && d.batidos.length ? 'Siguiente rival' : 'Tu rival'), h('b', d.rival.nombre),
          mio != null ? h('i.' + (mio <= d.rival.ms ? 'bien' : 'mal'), delta(mio - d.rival.ms)) : h('i', tiempo(d.rival.ms))) : null));
  } else {
    const p = d.puesto || (yo ? d.tabla.indexOf(yo) + 1 : 0);
    const lema = abandono ? 'Abandono' : p === 1 ? '¡Victoria!' : p === 2 ? 'Segundo puesto' : p === 3 ? 'Tercer puesto' : 'Carrera terminada';
    titular = h('div.re-tit' + (p === 1 && !abandono ? '.record' : ''),
      h('small.an', { style: { '--i': 1 } }, lema),
      h('div.re-puesto.an', { style: { '--i': 2 } }, h('b', abandono ? '—' : p + '.º'), h('i', 'de ' + (d.de || (d.tabla || []).length || 1))),
      h('p.re-comp.an', { style: { '--i': 3 } }, h('span.re-par', h('span', 'Tiempo total'), h('b', tiempo(d.total))), h('span.re-par', h('span', 'Mejor vuelta'), h('b', tiempo(mejor)))),
      rec.nuevo ? h('div.re-sello.an', { style: { '--i': 4 } }, icono('rayo'), 'Nuevo récord personal') : null,
      copa ? copa.sello : null);
  }
  if (md && md.titular) titular = md.titular;
  const izq = h('div.re-izq',
    titular,
    sectores.length && !(md && md.sinSectores) ? h('div.re-sec.an', { style: { '--i': 5 } }, sectores.map((ms, i) => h('div', h('small', 'S' + (i + 1)), h('b', parcial(ms))))) : null,
    h('div.re-coche.an', { style: { '--i': 6 } }, silueta(coche.id, hex(d.color != null ? d.color : ui.colorDe(coche))), h('div', h('small', coche.clase), h('b', coche.nombre))));

  const pVueltas = md && md.panel ? md.panel : vueltas.length && !(md && md.sinVueltas) ? h('div.panel.re-vueltas.an', { style: { '--i': 3 } },
    h('h3', 'Vueltas'),
    h('div.re-lista', vueltas.map((ms, i) => h('div.re-v' + (ms === mejor ? '.mejor' : ''), h('span', i + 1), h('b', tiempo(ms)), h('i', ms === mejor ? 'Mejor' : delta(ms - mejor))))),
    d.total != null && vueltas.length > 1 ? h('div.re-v.re-total', h('span', 'Total'), h('b', tiempo(d.total)), h('i')) : null) : null;

  const lider = d.tabla && d.tabla.length ? d.tabla[0].total : null;
  const pTabla = md && 'tabla' in md ? md.tabla : carrera && d.tabla && d.tabla.length ? h('div.panel.re-tabla.an' + (copa ? '.con-pts' : ''), { style: { '--i': 4 } },
    h('h3', 'Clasificación de la carrera', copa ? h('i', 'Puntos') : null),
    h('div.re-lista', d.tabla.map((f, i) => { const pts = copa ? copa.puntosDe(f) : null; return h('div.re-f' + (f.yo ? '.yo' : '') + (f.abandono ? '.aband' : ''),
      h('span.re-p', f.abandono ? '—' : i + 1), h('span.re-n', f.nombre || 'Piloto', f.yo ? h('i', 'Tú') : null), h('span.re-k', ui.coche(f.coche).nombre),
      h('span.re-t', f.abandono ? 'Abandono' : i === 0 || lider == null ? tiempo(f.total) : delta(f.total - lider)),
      h('span.re-m', tiempo(f.mejor)),
      copa ? h('span.re-pts' + (pts ? '' : '.cero'), pts ? '+' + pts : '0') : null); }))) : null;

  // bloque en línea: se actualiza cuando contesta el servidor (ui.resultadoOnline)
  const red = h('div.panel.re-red.an', { style: { '--i': 5 } });
  const pintaRed = (o) => {
    const e = o && o.estado;
    red.dataset.estado = e || '';
    const nota = (t, ic = 'info') => h('div.re-red-c.sin', icono(ic), h('span', t));
    cambiar(red, h('h3', icono('red'), o && o.reto ? 'Reto de hoy' : 'Clasificación mundial'),
      e === 'enviando' ? h('div.re-red-c', espera(), h('span', 'Enviando tu vuelta…'))
        : e === 'consultando' ? h('div.re-red-c', espera(), h('span', 'Consultando tu puesto…'))
        : e === 'aceptado' ? h('div.re-red-c', h('b', o.puesto != null ? o.puesto + '.º' : '—'), h('span', o.total != null ? 'de ' + miles(o.total) + (o.total === 1 ? ' piloto' : ' pilotos') : ''), h('em', o.mejora === false ? 'No mejora tu marca enviada' : 'Vuelta enviada: ya la ven los demás'))
          : e === 'rechazado' ? h('div.re-red-c.mal', icono('x'), h('span', MOTIVO(o)))
            : e === 'pendiente' ? nota('Sin conexión. Tu vuelta queda guardada y se enviará sola en cuanto vuelva.', 'sinred')
              : e === 'facil' ? nota('En modo fácil los tiempos no entran en la clasificación mundial. Se guardan aparte, en este dispositivo.')
                : e === 'sin_vuelta' ? nota('Completa una vuelta sin saltarte ningún control para entrar en la clasificación.')
                  : e === 'sin_mejora' ? nota('Esta vez no has mejorado tu marca.')
                    : nota('Sin conexión con la clasificación mundial. Tus tiempos están guardados en este dispositivo.', 'sinred'));
  };
  // en las carreras, lo mismo en pequeño, debajo de las vueltas (la tabla de la carrera ya ocupa su columna)
  const mini = carrera && !(md && md.panel), redM = h('div.panel.re-red.re-mini.an', { style: { '--i': 5 } });
  const pintaMini = (o) => {
    const e = o && o.estado, cerca = e === 'aceptado';
    redM.dataset.estado = e || '';
    cambiar(redM, h('h3', icono('red'), o && o.reto ? 'Reto de hoy' : 'Clasificación mundial'),
      cerca ? h('div.re-red-c', h('b', o.puesto != null ? o.puesto + '.º' : '—'), h('span', o.total != null ? 'de ' + miles(o.total) : ''), o.mejora && o.ms ? h('em', tiempo(o.ms)) : null)
        : h('p', { enviando: 'Enviando tu mejor vuelta…', consultando: 'Consultando tu puesto…', rechazado: MOTIVO(o), pendiente: 'Sin conexión: se enviará sola.', facil: 'En modo fácil no se envían tiempos.',
          sin_vuelta: 'Sin vuelta válida.', sin_mejora: 'No has mejorado tu marca.' }[e] || 'Sin conexión.'));
  };
  if (mini) pintaMini(d.online); else pintaRed(d.online);
  const med = mini && d.online ? h('div.re-med', pVueltas, redM) : pVueltas;
  const der = h('div.re-der', pTabla, d.online && !carrera ? red : null);

  const sig = (accion) => () => { if (accion === 'otro') ui._tras = 'otro'; ui.emit('siguiente', { accion }); };
  const bRep = boton(modo === 'online' ? 'Volver a la sala' : 'Repetir', { ico: 'reiniciar', clase: 'bt-pral', alPulsar: sig('repetir') });
  // la repetición de la carrera (o de la mejor vuelta, en contrarreloj), con cámaras de televisión
  const bVer = d.repeticion ? boton(carrera ? 'Ver repetición' : 'Ver la vuelta', { ico: 'camara', clase: 'bt-sec', alPulsar: () => ui.emit('repeticion', { accion: 'ver' }) }) : null;
  // (ui/perfil.js: la experiencia de la sesión, el nivel y la medalla del circuito)
  const el = h('section.p-sel.p-resultado' + (copa ? '.en-copa' : ''),
    h('header.cab.cab-res',
      h('div.cab-tit', h('small', copa ? copa.etiqueta : (MODO[modo] || 'Carrera') + (d.dificultad ? ' · ' + d.dificultad : '')), h('h1', circ.nombre)),
      d.piloto ? bloquePiloto(ui, d.piloto) : null,
      h('div.cab-res-tz', miniTrazado(ui, circ.id))),
    h('div.re-cuerpo' + (med && !pVueltas ? '.sin-vueltas' : ''), { dataset: { cols: (med ? 1 : 0) + (pTabla ? 1 : 0) } }, izq, med, der),
    copa ? h('div.re-acc', copa.bSig, copa.bRep, bVer, boton('Menú principal', { ico: 'casa', clase: 'bt-sec', alPulsar: sig('menu') }))
      : h('div.re-acc', bRep, bVer,
        modo !== 'online' ? boton('Otro circuito', { ico: 'vueltas', clase: 'bt-sec', alPulsar: sig('otro') }) : null,
        boton('Menú principal', { ico: 'casa', clase: 'bt-sec', alPulsar: sig('menu') })));
  return {
    id: 'resultado', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir']],
    online(o) { if (mini) pintaMini(o); else if (!carrera) { pintaRed(o); if (!red.isConnected) der.appendChild(red); } },
    foco: () => (d.foco === 'repeticion' && bVer ? bVer : copa ? copa.bSig : bRep),
  };
}
