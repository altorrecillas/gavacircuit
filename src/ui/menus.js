// Menú principal y el camino hasta la salida: circuito → coche y color → opciones. También garaje y créditos.
import { h, cambiar, tiempo, km, coma, miles, hex } from './dom.js';
import { icono, logo, silueta } from './iconos.js';
import { trazadoSVG, trazadosSVG } from './trazado.js';
import { boton, cabecera, dificultad, selectorDificultad, dato, barra, muestra, selector, interruptor } from './piezas.js';
import { ico, insignia, barraNivel } from './perfil.js';
import { perfil } from '../game/perfil.js';
import { mejoresTiempos } from './tablas.js';
import { zonasDe, tipoDe } from '../game/zonas.js';

const TITULO = { contrarreloj: 'Contrarreloj', carrera: 'Carrera', online: 'En línea', sala: 'En línea' };
const PASOS = ['Circuito', 'Coche', 'Salida'];
const AYUDA = [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Atrás']];

// miniatura del trazado (se rellena cuando llega la pista)
export function miniTrazado(ui, id, clase) {
  const caja = h('div.mini-tz' + (clase ? '.' + clase : ''));
  ui.pistas.get(id).then((p) => { if (p && p.linea) cambiar(caja, trazadoSVG(p)); });
  return caja;
}
const velocidad = (ui, kmh) => (ui.settings && ui.settings.get('unidades') === 'mph' ? Math.round(kmh * 0.621371) + ' mph' : kmh + ' km/h');

// ---------------------------------------------------------------- menú principal
export function pPrincipal(ui) {
  const OPC = [
    ['contrarreloj', 'Contrarreloj', 'crono', 'Tú contra el crono. Persigue a tu fantasma, a tu rival de la clasificación y al récord mundial.'],
    ['carrera', 'Carrera', 'bandera', 'Parrilla de hasta ocho coches por las calles de Gavà. Gana quien cruza primero la meta.'],
    // (ui/libre.js: conducción libre por toda la ciudad, con tráfico y pruebas)
    ['libre', 'Gavà abierta', 'libre', 'Toda la ciudad sin vallas, con tráfico: rutas de punta a punta, zonas de derrape y radares repartidos por Gavà.'],
    // (ui/modos.js: eliminación, derrape por puntos, radares de velocidad y punta a punta)
    ['modos', 'Modos', 'modos', 'Eliminación, derrape por puntos, radares de velocidad y carreras de punta a punta de Gavà.'],
    ['campeonato', 'Campeonato', 'trofeo', 'Copas por los barrios de Gavà: varias pruebas contra los mismos rivales, puntos, podio y premios.'],
    ['online', 'En línea', 'red', 'Crea una sala, comparte el código y corre contra otros pilotos en directo.'],
    ['clasificaciones', 'Clasificaciones', 'podio', 'Las mejores vueltas del mundo en cada circuito, y tu puesto entre ellas.'],
    ['garaje', 'Garaje', 'garaje', 'Cuatro coches, cuatro maneras de conducir. Elige el tuyo y píntalo.'],
    ['ajustes', 'Ajustes', 'ajustes', 'Imagen, sonido, mandos y ayudas a la conducción.'],
    ['creditos', 'Créditos', 'info', 'Los datos y las herramientas que hay detrás de Gavá Circuit.'],
  ];
  const desc = h('p.menu-desc');
  const abrir = (id) => {
    if (id === 'contrarreloj' || id === 'carrera') { ui.modo = id; ui.ir('circuito', { modo: id }); }
    else ui.ir(id);
  };
  const ops = OPC.map(([id, t, ic, d], i) => h('div.menu-op.an', { role: 'button', 'data-f': true, style: { '--i': i }, dataset: { id },
    _alFoco: () => { if (desc.textContent !== d) { desc.classList.remove('ver'); void desc.offsetWidth; desc.textContent = d; desc.classList.add('ver'); } },
    onclick: () => abrir(id) }, h('i.menu-n', String(i + 1).padStart(2, '0')), ico(ic), h('span', t)));

  // tarjetas de la derecha: piloto, reto de hoy y «sigue corriendo»
  const lado = h('aside.menu-lado');
  const pinta = (res) => {
    const st = ui.settings, coche = ui.coche(st && st.get('coche')), color = ui.colorDe(coche);
    const cid = st && st.get('circuito'), circ = cid ? ui.circuitos.find((c) => c.id === cid) : null;
    const tarjetas = [];
    if (res && res.diario && ui.circuitos.find((c) => c.id === res.diario.circuito)) {
      const d = res.diario, c = ui.circuito(d.circuito), k = ui.coche(d.coche);
      // la racha de días seguidos con el reto corrido (game/perfil.js): si hoy falta, se dice, que es lo que hace volver
      const rc = perfil.rachaReto(d.fecha);
      tarjetas.push(h('div.tj.tj-reto.an', { role: 'button', 'data-f': true, style: { '--i': 8 },
        _alFoco: () => { desc.textContent = rc.racha && !rc.hoy ? `Llevas ${rc.racha} ${rc.racha === 1 ? 'día' : 'días seguidos'} con el reto: corre el de hoy para no perder la racha.`
          : 'El reto de hoy: mismo circuito y mismo coche para todo el mundo. Clasificación propia, solo durante un día.'; },
        onclick: () => { ui.modo = 'contrarreloj'; ui.emit('jugar', { modo: 'contrarreloj', circuito: c.id, coche: k.id, color: ui.colorDe(k), vueltas: c.vueltas, rivales: 0, dificultad: st ? st.get('dificultad') : 1, reto: { id: d.id, fecha: d.fecha } }); } },
        miniTrazado(ui, c.id),
        h('div.tj-c', h('small', icono('calendario'), 'Reto de hoy'), h('b', c.nombre), h('span', k.nombre),
          h('div.tj-m', h('span', h('i', 'Récord'), d.record ? tiempo(d.record.ms) : '—'), h('span', h('i', 'Tú'), d.tuyo ? tiempo(d.tuyo.ms) : '—'),
            rc.racha ? h('span.tj-racha' + (rc.hoy ? '' : '.falta'), { title: rc.hoy ? 'Días seguidos con el reto corrido' : 'Corre el de hoy para no perder la racha' }, ico('llama'), String(rc.racha)) : null))));
    }
    if (circ) {
      const rec = ui.records ? ui.records.get(circ.id, coche.id) : null;
      tarjetas.push(h('div.tj.tj-seguir.an', { role: 'button', 'data-f': true, style: { '--i': 9 },
        _alFoco: () => { desc.textContent = 'Vuelve a la parrilla con el último circuito y el coche que tienes elegido.'; },
        onclick: () => { ui.modo = ui.modo || 'contrarreloj'; ui.ir('salida', { modo: ui.modo, circuito: circ.id, coche: coche.id }); } },
        miniTrazado(ui, circ.id),
        h('div.tj-c', h('small', icono('play'), 'Sigue corriendo'), h('b', circ.nombre), h('span', coche.nombre),
          h('div.tj-m', h('span', h('i', 'Tu récord'), rec ? tiempo(rec.ms) : '—')))));
    }
    cambiar(lado,
      // (ui/perfil.js: nivel, título y experiencia; pulsando, la página del piloto)
      h('div.piloto.an' + (ui.cuenta && ui.cuenta.ocupado ? '.ocupado' : ''), { role: 'button', 'data-f': true, style: { '--i': 8 }, title: 'Tu perfil de piloto',
        _alFoco: () => { desc.textContent = 'Tu perfil: nivel, estadísticas, medallas de cada circuito, logros y premios.'; },
        onclick: () => ui.ir('piloto') },
        insignia(perfil.nivel().nivel, 'pq'),
        h('div.piloto-t', h('small', 'Piloto'), h('b', String((ui.settings && ui.settings.get('nombre')) || '').trim() || 'Pon tu nombre'),
          h('span.piloto-tit', ui.cuenta && ui.cuenta.ocupado ? 'Ese nombre es de otra cuenta' : perfil.titulo()), barraNivel(perfil.nivel())),
        h('div.piloto-coche', silueta(coche.id, hex(color)), h('span', coche.nombre))),
      h('div.tjs', tarjetas));
  };
  // la esquina del menú: la versión y, cuando toca, instalar el juego como aplicación o pasar a la versión nueva
  const ver = h('div.menu-ver');
  const instalar = async () => {
    const p = ui.pwa;
    if (p.instalable && (await p.instalar()) !== 'manual') return;
    ui.confirmar({ titulo: 'Instalar Gavá Circuit', si: 'Entendido', no: null,
      texto: p.manual ? 'En Safari, toca el botón Compartir y elige «Añadir a pantalla de inicio». El juego se abrirá a pantalla completa, como una aplicación.'
        : 'Abre el menú del navegador y elige «Instalar aplicación» o «Añadir a pantalla de inicio».' });
  };
  const pintaVer = () => {
    const p = ui.pwa, hijos = [h('span', ui.version ? 'v' + ui.version : '')];
    if (p && p.actualizacion) hijos.push(h('div.menu-app.nueva', { role: 'button', 'data-f': true,
      _alFoco: () => { desc.textContent = 'Hay una versión nueva del juego, ya descargada. Pulsa para pasar a ella.'; },
      onclick: () => p.actualizar() }, icono('reiniciar'), h('span', 'Actualizar')));
    else if (p && !p.instalada && (p.instalable || p.manual)) hijos.push(h('div.menu-app', { role: 'button', 'data-f': true,
      _alFoco: () => { desc.textContent = 'Instala el juego como una aplicación: se abre a pantalla completa, arranca antes y funciona sin conexión.'; },
      onclick: instalar }, icono('descargar'), h('span', 'Instalar')));
    cambiar(ver, hijos);
  };
  let sinPwa = null;
  const el = h('section.p-menu',
    h('div.menu-logo.an', { style: { '--i': 0 } }, logo('linea')),
    h('nav.menu-lista', ops),
    desc, lado, ver);
  return {
    id: 'principal', el, velo: 'izq abajo', ayuda: AYUDA.slice(0, 2),
    salir() { if (sinPwa) { sinPwa(); sinPwa = null; } },
    cuenta() { if (ui.actual && ui.actual.el === el && !lado.contains(ui._foco)) pinta(ui.red.resumen); },
    entrar() {
      pintaVer();
      if (ui.pwa && ui.pwa.alCambiar && !sinPwa) sinPwa = ui.pwa.alCambiar(() => { if (ui.actual && ui.actual.el === el && !ver.contains(ui._foco)) pintaVer(); });
      ui.vista({ tipo: 'menu' });
      pinta(ui.red.resumen);
      ui.resumen().then((r) => { if (ui.actual && ui.actual.id === 'principal' && ui.actual.el === el) { const f = ui._foco; const enLado = f && lado.contains(f); pinta(r); if (enLado) ui.foco(ops[0], { silencio: true }); } });
    },
    foco: () => ops[0],
  };
}

// ---------------------------------------------------------------- elegir circuito
// circuito: vuelta larga que une barrios · tramo: de un punto a otro · sprint: vuelta corta dentro de un barrio
// Dos pasos: primero el barrio y, dentro, cuál de sus recorridos, con lo que es cada uno (game/zonas.js). Si solo hay de un
// tipo (Punta a punta), o el barrio tiene uno solo, no hay segundo paso. Lo que se pide es lo mismo en los dos:
//   lista: los que valen · alElegir(c): qué hacer con el elegido (si no, a por el coche) · marcasDe, vueltasDe, boton,
//   titulo, pasos: los de ui/modos.js
export function pCircuito(ui, o = {}) {
  const lista = o.lista && o.lista.length ? o.lista : ui.circuitos, zonas = zonasDe(lista);
  return zonas ? pZona(ui, { ...o, lista }, zonas) : pRecorrido(ui, { ...o, lista });
}
const escoge = (ui, { modo = 'contrarreloj', alElegir }, c) => {
  ui._son('ok');
  if (alElegir) { alElegir(c); return; }
  ui.ajuste('circuito', c.id);
  ui.ir('coche', { modo, circuito: c.id });
};
const cabCircuito = (ui, { modo = 'contrarreloj', titulo, pasos, alElegir }, sub) =>
  cabecera(ui, { titulo: titulo || TITULO[modo] || 'Circuito', sub, pasos: pasos !== undefined ? pasos : alElegir ? null : PASOS, paso: 0 });

// las marcas de un recorrido: las del modo (marcasDe) o el récord propio, el mundial y el puesto
const marcasDeRuta = (ui, { marcasDe }, c) => {
  if (marcasDe) return marcasDe(c);
  const mio = ui.records ? ui.records.best(c.id) : null;
  const r = ui.red.resumen, fila = r && r.circuitos ? r.circuitos.find((x) => x.circuito === c.id) : null;
  const mundial = fila && fila.record;
  return h('div.marcas',
    h('div.marca', h('small', 'Tu récord'), h('b', mio ? tiempo(mio.ms) : '-:--.---'), h('span', mio ? ui.coche(mio.coche).nombre : 'Sin tiempo todavía')),
    h('div.marca.mundial', h('small', icono('red'), 'Récord mundial'),
      h('b', mundial ? tiempo(mundial.ms) : '-:--.---'),
      h('span', r === undefined ? 'Consultando…' : r === null ? 'Sin conexión' : mundial ? mundial.nombre + ' · ' + ui.coche(mundial.coche).nombre : 'Nadie ha marcado tiempo')),
    // bajo el puesto, a quién hay que batir para subir uno y por cuánto (lo da el resumen del servidor)
    fila && fila.tuyo ? h('div.marca', h('small', 'Tu puesto'), h('b', fila.tuyo.puesto + '.º'),
      h('span', fila.tuyo.delante ? `a ${coma((fila.tuyo.ms - fila.tuyo.delante.ms) / 1000, 3)} s de ${fila.tuyo.delante.nombre}` : 'de ' + miles(fila.total))) : null);
};
// cuando contesta el servidor: otra vez, con los récords y el puesto de ahora, y el foco donde estaba
const repinta = (ui, el, info, pinta) => {
  if (!el.isConnected) return;
  const f = ui._foco, k = f && info.contains(f) ? [...info.querySelectorAll('[data-f]')].indexOf(f) : -1;
  pinta();
  if (k >= 0) ui.foco(info.querySelectorAll('[data-f]')[k] || info.querySelector('[data-f]'), { silencio: true });
};
// Al volver atrás, el navegador deja la tira en el principio y la elegida puede no verse: se pone en el centro (arrimada al
// borde, el encaje de la tira en sus tarjetas, `scroll-snap`, la puede devolver a donde estaba).
const aLaVista = (t) => {
  const tira = t && t.parentElement; if (!tira) return;
  const a = tira.getBoundingClientRect(), b = t.getBoundingClientRect();
  if (b.left < a.left || b.right > a.right) tira.scrollLeft += (b.left + b.right - a.left - a.right) / 2;
};
const datosDeRuta = ({ vueltasDe }, c) => h('div.datos',
  dato('Longitud', km(c.longitud), { ico: 'regla' }),
  dato('Desnivel', c.desnivel + ' m', { ico: 'monte' }),
  ...[vueltasDe ? vueltasDe(c) : [c.cerrado ? 'Vueltas' : 'Tramo', c.cerrado ? String(c.vueltas) : 'De A a B']].map(([t, v]) => dato(t, v, { ico: 'vueltas' })),
  h('div.dato.con-ico', icono('rayo'), h('small', 'Dificultad'), dificultad(c.dificultad)));

function pZona(ui, o, zonas) {
  const { circuito, boton: textoBoton, alElegir } = o;
  // de las que tienen el último elegido, la que lo tiene de suyo (el sprint del barrio, si lo es)
  const id = circuito || (ui.settings && ui.settings.get('circuito'));
  let sel = Math.max(0, zonas.findIndex((z) => z.id === id), zonas.findIndex((z) => z.rutas.some((c) => c.id === id)));
  let reloj = 0;
  const info = h('div.sel-info.zn-info'), mapa = h('div.sel-mapa'), cuerpo = h('div.sel-cuerpo', info, mapa);
  const mejores = o.marcasDe ? null : mejoresTiempos(ui);      // (de los que no tienen segundo paso)
  const tarjetas = zonas.map((z, i) => h('div.tarjeta.tarjeta-circ.tarjeta-zona.an', { role: 'button', 'data-f': true, 'data-son': 'no', style: { '--i': i },
    _alFoco: (raton) => { if (!raton) elige(i); },
    onclick: () => { if (sel === i) seguir(); else { ui._son('mover'); elige(i); } } },
    miniTrazado(ui, z.rutas[0].id),
    h('div.tarjeta-pie', h('b', z.rutas.length === 1 ? z.rutas[0].nombre : z.nombre), h('span', z.rutas.length === 1 ? tipoDe(z.rutas[0]).nombre : z.rutas.length + ' recorridos'))));
  const abre = (c) => ui.ir('recorrido', { ...o, zona: zonas[sel], lista: zonas[sel].rutas, circuito: c ? c.id : circuito });
  const seguir = () => {
    const z = zonas[sel];
    if (z.rutas.length === 1) { escoge(ui, o, z.rutas[0]); return; }
    ui._son('ok'); abre();
  };
  function pinta() {
    const z = zonas[sel], una = z.rutas.length === 1 ? z.rutas[0] : null;
    cambiar(info,
      h('small.sel-lugar', una ? tipoDe(una).nombre + ' · ' + una.lugar : z.rutas.length + ' recorridos'),
      h('h2', una ? una.nombre : z.nombre),                  // (en Eliminación, de la montaña solo queda Ca n'Espinós)
      h('p.sel-desc', una ? una.descripcion : z.texto),
      // (los recorridos del barrio, con su color en el mapa: pulsando uno se abre el segundo paso con él puesto)
      h('div.zn-rutas' + (z.rutas.length > 3 ? '.cuatro' : ''), z.rutas.map((c) => h('div.zn-r.' + (c.tipo || 'sprint'), una ? null : { role: 'button', 'data-f': true, 'data-son': 'no', onclick: () => { ui._son('ok'); abre(c); } },
        h('i'), h('b', tipoDe(c).nombre), h('span', una ? tipoDe(c).explica : tipoDe(c).que), h('em', km(c.longitud))))),
      una ? [datosDeRuta(o, una), marcasDeRuta(ui, o, una)] : null,
      boton(una ? textoBoton || (alElegir ? 'Elegir este circuito' : 'Elegir coche') : 'Elegir recorrido', { ico: 'der', clase: 'bt-pral', alPulsar: seguir, son: 'no' }));
    Promise.all(z.rutas.map((c) => ui.pistas.get(c.id))).then((ps) => {
      if (zonas[sel] !== z) return;
      const hay = ps.map((p, i) => [p, z.rutas[i]]).filter(([p]) => p && p.linea);
      if (hay.length) cambiar(mapa, una ? trazadoSVG(hay[0][0], { clase: 'dibuja' }) : trazadosSVG(hay.map(([p]) => p), hay.map(([, c]) => c.tipo || 'sprint')));
    });
    tarjetas.forEach((t, i) => t.classList.toggle('sel', i === sel));
    if (mejores) {
      cuerpo.classList.toggle('con-tiempos', !!una);
      if (una) { cuerpo.appendChild(mejores.el); mejores.pon(una.id); } else { mejores.quita(); mejores.el.remove(); }
    }
  }
  function elige(i) {
    if (i === sel) return;
    sel = i; pinta();
    clearTimeout(reloj);
    reloj = setTimeout(() => ui.vista({ tipo: 'circuito', circuito: zonas[sel].rutas[0].id }), 140);
  }
  const el = h('section.p-sel.p-circuito.p-zona',
    cabCircuito(ui, o, 'Elige sitio'),
    cuerpo,
    h('div.tira', tarjetas));
  pinta();
  return {
    id: 'circuito', el, velo: 'izq abajo arriba', ayuda: [['lados', 'Sitio'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar() {
      ui.vista({ tipo: 'circuito', circuito: zonas[sel].rutas[0].id });
      aLaVista(tarjetas[sel]);
      ui.resumen().then(() => repinta(ui, el, info, pinta));
    },
    salir() { clearTimeout(reloj); if (mejores) mejores.quita(); },
    foco: () => tarjetas[sel],
  };
}

// El segundo paso: los recorridos de un barrio (`zona`), con lo que es cada tipo. Sin zona, la tira de siempre.
export function pRecorrido(ui, o = {}) {
  const { circuito, alElegir, lista, zona, marcasDe, boton: textoBoton } = o;
  let sel = Math.max(0, lista.findIndex((c) => c.id === (circuito || (ui.settings && ui.settings.get('circuito')))));
  let reloj = 0;
  const info = h('div.sel-info'), mapa = h('div.sel-mapa'), mejores = marcasDe ? null : mejoresTiempos(ui);
  const tarjetas = lista.map((c, i) => h('div.tarjeta.' + (zona ? 'tarjeta-rec' : 'tarjeta-circ') + '.an', { role: 'button', 'data-f': true, 'data-son': 'no', style: { '--i': i },
    _alFoco: (raton) => { if (!raton) elige(i); },
    onclick: () => { if (sel === i) seguir(); else { ui._son('mover'); elige(i); } } },
    miniTrazado(ui, c.id),
    zona ? h('div.rec-t', h('b.' + (c.tipo || 'sprint'), tipoDe(c).nombre), h('p', tipoDe(c).explica), h('span', h('em', km(c.longitud)), ' · ' + c.nombre))
      : [h('div.tarjeta-pie', h('b', c.nombre), h('span', km(c.longitud)), dificultad(c.dificultad)), h('i.tarjeta-n', String(i + 1).padStart(2, '0'))]));
  const seguir = () => escoge(ui, o, lista[sel]);
  function pinta() {
    const c = lista[sel];
    cambiar(info,
      h('small.sel-lugar', tipoDe(c).nombre + ' · ' + c.lugar),
      h('h2', c.nombre),
      h('p.sel-desc', c.descripcion),
      datosDeRuta(o, c),
      marcasDeRuta(ui, o, c),
      boton(textoBoton || (alElegir ? 'Elegir este circuito' : 'Elegir coche'), { ico: 'der', clase: 'bt-pral', alPulsar: seguir, son: 'no' }));
    ui.pistas.get(c.id).then((p) => { if (lista[sel] === c && p && p.linea) cambiar(mapa, trazadoSVG(p, { clase: 'dibuja' })); });
    tarjetas.forEach((t, i) => t.classList.toggle('sel', i === sel));
    if (mejores) mejores.pon(c.id);
  }
  function elige(i) {
    if (i === sel) return;
    sel = i; pinta();
    clearTimeout(reloj);
    reloj = setTimeout(() => ui.vista({ tipo: 'circuito', circuito: lista[sel].id }), 140);
  }
  const el = h('section.p-sel.p-circuito' + (zona ? '.p-recorrido' : ''),
    cabCircuito(ui, o, zona ? h('span', h('span.rec-zona', zona.nombre + ' · '), 'Elige recorrido') : 'Elige circuito'),
    h('div.sel-cuerpo' + (mejores ? '.con-tiempos' : ''), info, mapa, mejores ? mejores.el : null),
    h('div.tira', tarjetas));
  pinta();
  return {
    id: zona ? 'recorrido' : 'circuito', el, velo: 'izq abajo arriba', ayuda: [['lados', zona ? 'Recorrido' : 'Circuito'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    entrar() {
      ui.vista({ tipo: 'circuito', circuito: lista[sel].id });
      aLaVista(tarjetas[sel]);
      ui.resumen().then(() => repinta(ui, el, info, pinta));
    },
    salir() { clearTimeout(reloj); if (mejores) mejores.quita(); },
    foco: () => tarjetas[sel],
  };
}

// ---------------------------------------------------------------- elegir coche y color (y garaje)
const coloresDe = (c) => c.colores.concat(perfil.pinturasExtra().map((p) => p.color).filter((x) => !c.colores.includes(x)));
export function pCoche(ui, { modo = 'contrarreloj', circuito, garaje = false, alElegir, titulo, pasos: pasosDe, boton: textoBoton } = {}) {
  const lista = ui.cars;
  const st = ui.settings;
  let sel = Math.max(0, lista.findIndex((c) => c.id === (st && st.get('coche'))));
  let reloj = 0;
  const info = h('div.sel-info'), lado = h('div.coche-lado');
  const sils = lista.map((c) => h('div.tarjeta-sil'));
  const tarjetas = lista.map((c, i) => h('div.tarjeta.tarjeta-coche.an', { role: 'button', 'data-f': true, 'data-son': 'no', style: { '--i': i },
    _alFoco: (raton) => { if (!raton) elige(i); },
    onclick: () => { if (sel === i) seguir(); else { ui._son('mover'); elige(i); } } },
    sils[i],
    h('div.tarjeta-pie', h('b', c.nombre), h('span', c.clase)),
    h('i.tarjeta-uso', 'En uso')));
  const enUso = () => tarjetas.forEach((t, i) => t.classList.toggle('uso', garaje && st && lista[i].id === st.get('coche')));
  const seguir = () => {
    const c = lista[sel];
    ui._son('ok');
    ui.ajuste('coche', c.id);
    if (alElegir) { alElegir(c, ui.colorDe(c)); return; }
    if (garaje) { enUso(); pinta(); return; }
    ui.ir('salida', { modo, circuito, coche: c.id });
  };
  const avisa = (ya) => {
    clearTimeout(reloj);
    const v = { tipo: 'coche', coche: lista[sel].id, color: ui.colorDe(lista[sel]) };
    if (ya) ui.vista(v); else reloj = setTimeout(() => ui.vista(v), 140);
  };
  function pinta() {
    const c = lista[sel], f = c.ficha, color = ui.colorDe(c);
    const actual = st && st.get('coche') === c.id;
    cambiar(info,
      h('small.sel-lugar', c.clase),
      h('h2', c.nombre),
      h('p.sel-desc', c.desc),
      h('div.datos',
        dato('Potencia', f.cv + ' CV'),
        dato('Punta', velocidad(ui, f.punta)),
        dato('0–100 km/h', coma(f.cero100, 1) + ' s'),
        dato('Peso', miles(f.peso) + ' kg'),
        dato('Tracción', c.traccion)),
      boton(garaje ? (actual ? 'Coche en uso' : 'Usar este coche') : textoBoton || (alElegir ? 'Elegir este coche' : 'Continuar'), { ico: garaje && actual ? 'ok' : 'der', clase: 'bt-pral' + (garaje && actual ? ' hecho' : ''), alPulsar: seguir, son: 'no' }));
    cambiar(lado,
      h('div.bloque', h('h3', 'Prestaciones'),
        barra('Velocidad', f.barras.velocidad), barra('Aceleración', f.barras.aceleracion), barra('Agarre', f.barras.agarre), barra('Facilidad', f.barras.facilidad)),
      h('div.bloque', h('h3', 'Color'),
        // (y las pinturas ganadas en el perfil, para cualquier coche: game/perfil.js)
        h('div.muestras', coloresDe(c).map((col) => { const m = muestra(col, col === color, () => {
          ui.ponColor(c.id, col);
          const k = coloresDe(c).indexOf(col);
          pinta(); avisa(true);
          const m = lado.querySelectorAll('.muestra')[k]; if (m) ui.foco(m, { silencio: true });
        }); if (!c.colores.includes(col)) m.classList.add('extra'); return m; }))));
    lista.forEach((k, i) => cambiar(sils[i], silueta(k.id, hex(ui.colorDe(k)))));
    tarjetas.forEach((t, i) => t.classList.toggle('sel', i === sel));
    enUso();
  }
  function elige(i) {
    if (i === sel) return;
    sel = i; pinta(); avisa(false);
  }
  const el = h('section.p-sel.p-coche' + (garaje ? '.p-garaje' : ''),
    cabecera(ui, { titulo: titulo || (garaje ? 'Garaje' : TITULO[modo] || 'Coche'), sub: garaje ? 'Tus coches' : 'Elige coche y color', pasos: pasosDe !== undefined && !garaje ? pasosDe : garaje || alElegir ? null : PASOS, paso: 1 }),
    h('div.sel-cuerpo', info, lado),
    h('div.tira.tira-coches', tarjetas));
  pinta();
  return {
    id: garaje ? 'garaje' : 'coche', el, velo: 'izq abajo arriba', ayuda: [['lados', 'Coche'], ['ok', garaje ? 'Usar' : 'Elegir'], ['atras', 'Atrás']],
    entrar() { avisa(true); aLaVista(tarjetas[sel]); },
    salir() { clearTimeout(reloj); },
    foco: () => tarjetas[sel],
  };
}
export const pGaraje = (ui) => pCoche(ui, { garaje: true });

// ---------------------------------------------------------------- opciones de la carrera y salida
export function pSalida(ui, { modo = 'contrarreloj', circuito, coche } = {}) {
  const st = ui.settings;
  const c = ui.circuito(circuito || (st && st.get('circuito'))), k = ui.coche(coche || (st && st.get('coche')));
  const color = ui.colorDe(k);
  const carrera = modo === 'carrera';
  let vueltas = c.cerrado ? c.vueltas : 1;
  let rivales = st ? st.get('rivales') : 5, dif = st ? st.get('dificultad') : 1;
  if (carrera && rivales < 1) rivales = 1;
  const filas = [];
  // en contrarreloj se rueda sin límite de vueltas (o una pasada en los tramos abiertos); en carrera se eligen
  if (!carrera) vueltas = c.cerrado ? 0 : 1;
  filas.push(selector({ etiqueta: 'Vueltas', nota: !c.cerrado ? 'Tramo de A a B: una sola pasada' : carrera ? 'Recomendadas: ' + c.vueltas : 'Rueda todo lo que quieras; cuenta tu mejor vuelta', fijo: !c.cerrado || !carrera,
    opciones: !c.cerrado ? [{ v: 1, t: 'Una pasada' }] : carrera ? Array.from({ length: 10 }, (_, i) => ({ v: i + 1, t: String(i + 1) })) : [{ v: 0, t: 'Sin límite' }], valor: vueltas,
    alCambiar: (v) => { vueltas = v; ui._son('mover'); } }));
  if (carrera) {
    filas.push(selector({ etiqueta: 'Rivales', nota: 'Coches en la parrilla además del tuyo', opciones: Array.from({ length: 7 }, (_, i) => ({ v: i + 1, t: String(i + 1) })), valor: rivales,
      alCambiar: (v) => { rivales = v; ui.ajuste('rivales', v); ui._son('mover'); } }));
    filas.push(selectorDificultad({ valor: dif, alCambiar: (v) => { dif = v; ui.ajuste('dificultad', v); ui._son('mover'); } }));
  } else {
    filas.push(interruptor({ etiqueta: 'Tu fantasma', nota: 'Tu mejor vuelta, corriendo a tu lado', valor: st && st.get('fantasmaPropio'), alCambiar: (v) => { ui.ajuste('fantasmaPropio', v); ui._son('mover'); } }));
    filas.push(interruptor({ etiqueta: 'Fantasma del récord mundial', nota: 'La vuelta más rápida del mundo, si hay conexión', valor: st && st.get('fantasmaMundial'), alCambiar: (v) => { ui.ajuste('fantasmaMundial', v); ui._son('mover'); } }));
    filas.push(interruptor({ etiqueta: 'Fantasma de tu rival', nota: 'Quien va justo delante de ti en la clasificación mundial', valor: st && st.get('fantasmaRival'), alCambiar: (v) => { ui.ajuste('fantasmaRival', v); ui._son('mover'); } }));
  }
  filas.push(selector({ etiqueta: 'Hora del día', opciones: ui.horas, valor: st ? st.get('hora') : ui.horas[0].v, ciclo: true, alCambiar: (v) => { ui.ajuste('hora', v); ui._son('mover'); } }));
  filas.push(selector({ etiqueta: 'Clima', nota: 'Con lluvia los neumáticos agarran menos', opciones: ui.climas, valor: (st && st.get('clima')) || 'despejado', ciclo: true, alCambiar: (v) => { ui.ajuste('clima', v); ui._son('mover'); } }));
  filas.push(interruptor({ etiqueta: 'Ayuda de trazada', nota: 'Pinta en el asfalto la línea ideal y dónde frenar', valor: st && st.get('ayudaTrazada'), alCambiar: (v) => { ui.ajuste('ayudaTrazada', v); ui._son('mover'); } }));

  const jugar = () => {
    if (st && c.cerrado && carrera) st.set('vueltas', vueltas);
    ui.emit('jugar', { modo, circuito: c.id, coche: k.id, color, vueltas, rivales: carrera ? rivales : 0, dificultad: dif });
  };
  const rec = ui.records ? ui.records.get(c.id, k.id) : null;
  const bt = boton(carrera ? 'A la parrilla' : 'A la pista', { ico: 'play', clase: 'bt-pral bt-salida', alPulsar: jugar });
  const el = h('section.p-sel.p-salida',
    cabecera(ui, { titulo: TITULO[modo] || 'Salida', sub: 'Prepara la salida', pasos: PASOS, paso: 2 }),
    h('div.salida-cuerpo',
      h('div.panel.salida-op.an', { style: { '--i': 0 } }, h('h3', carrera ? 'La carrera' : 'La sesión'), filas),
      h('div.salida-res.an', { style: { '--i': 2 } },
        h('div.res-circ', miniTrazado(ui, c.id, 'grande'),
          h('div', h('small', c.lugar), h('b', c.nombre), h('span', km(c.longitud) + ' · ' + c.desnivel + ' m de desnivel'), dificultad(c.dificultad))),
        h('div.res-coche', silueta(k.id, hex(color)),
          h('div', h('small', k.clase), h('b', k.nombre), h('span', k.ficha.cv + ' CV · tracción ' + k.traccion.toLowerCase()))),
        h('div.res-marca', h('small', 'Tu récord con este coche'), h('b', rec ? tiempo(rec.ms) : '-:--.---')),
        bt)));
  return {
    id: 'salida', el, velo: 'izq abajo arriba', ayuda: [['mover', 'Mover'], ['lados', 'Cambiar'], ['ok', 'Empezar'], ['atras', 'Atrás']],
    entrar() { ui.vista({ tipo: 'coche', coche: k.id, color, circuito: c.id }); },
    foco: () => bt,
  };
}

// ---------------------------------------------------------------- créditos
export function pCreditos(ui) {
  const bloque = (t, ...lineas) => h('div.cred-b.an', h('h3', t), lineas.map((l) => (Array.isArray(l) ? h('p', h('b', l[0]), h('span', l[1])) : h('p', l))));
  const el = h('section.p-sel.p-creditos',
    cabecera(ui, { titulo: 'Créditos', sub: 'Gavá Circuit' }),
    h('div.cred',
      h('div.cred-logo.an', logo('apilado'), h('p', 'Un juego de carreras sobre un mapa real de Gavà, hecho calle a calle.'),
        h('div.cred-autor', h('small', 'Creado por'), h('b', 'TorrecillasLabs')),
        ui.version ? h('small', 'Versión ' + ui.version) : null),
      h('div.cred-cols',
        bloque('Cartografía y datos',
          ['Institut Cartogràfic i Geològic de Catalunya', 'Ortofotos y modelo de elevaciones. Licencia CC BY 4.0.'],
          ['© colaboradores de OpenStreetMap', 'Calles, edificios y mobiliario urbano. Licencia ODbL.'],
          ['Dirección General del Catastro', 'Parcelas y alturas de los edificios.']),
        bloque('Tecnología',
          ['Three.js', 'Motor gráfico WebGL. Licencia MIT.'],
          ['Motor de mapa de Gavá City', 'Terreno, calles, edificios y vegetación de la ciudad.'],
          ['Cloudflare Workers y D1', 'Clasificaciones, fantasmas y salas en línea.']),
        bloque('El juego',
          ['Coches', 'Cuatro modelos propios, sin marcas reales.'],
          ['Circuitos', (ui.circuitos.length || 19) + ' trazados por las calles y carreteras de Gavà: circuitos que unen barrios, tramos y sprints.'],
          'Las calles son reales; las carreras, no. En la calle de verdad, respeta las normas de tráfico.'))));
  return { id: 'creditos', el, velo: 'lleno', ayuda: [['atras', 'Atrás']], entrar() { ui.vista({ tipo: 'menu' }); } };
}
