// Clasificaciones mundiales por circuito, con filtro por coche y tu puesto. Sin conexión enseña tus récords locales.
import { h, cambiar, tiempo, delta, fecha, miles } from './dom.js';
import { icono } from './iconos.js';
import { boton, cabecera, espera } from './piezas.js';
import { miniTrazado } from './menus.js';

// Los mejores tiempos del mundo en un circuito, al elegirlo (menus.js): los cinco primeros, tu fila si vas más abajo y la
// puerta a la tabla entera. pon(id) cambia de circuito; se espera un momento por si se pasan deprisa.
export function mejoresTiempos(ui) {
  const filas = h('div.mt-l'), total = h('i');
  const ver = boton('Ver clasificación', { ico: 'red', clase: 'bt-sec mt-ver', alPulsar: () => ui.ir('clasificaciones', { circuito: id }) });
  const el = h('div.panel.sel-tiempos', h('h3', 'Mejores tiempos', total), filas, ver);
  const guardado = new Map();
  let id = null, reloj = 0, turno = 0;
  const fila = (t, yo) => h('div.mt-f' + (yo ? '.yo' : '') + (t.puesto <= 3 ? '.p' + t.puesto : ''), h('span.mt-p', t.puesto), h('span.mt-n', t.nombre || 'Piloto', yo ? h('i', 'Tú') : null), h('b', tiempo(t.ms)));
  const pinta = (d) => {
    total.textContent = d && d.tabla.total ? miles(d.tabla.total) + (d.tabla.total === 1 ? ' piloto' : ' pilotos') : '';
    if (!d) { cambiar(filas, h('p.mt-v', 'Sin conexión con la clasificación mundial.')); return; }
    const T = d.tabla.tiempos || [], mio = d.cerca && d.cerca.tuyo, yo = mio && !T.some((t) => t.id === mio) ? (d.cerca.tiempos || []).find((t) => t.id === mio) : null;
    if (!T.length) { cambiar(filas, h('p.mt-v', 'Nadie ha marcado tiempo todavía. La primera vuelta buena será la tuya.')); return; }
    cambiar(filas, (yo ? T.slice(0, 4) : T).map((t) => fila(t, t.id === mio)), yo ? fila(yo, true) : null);
  };
  async function pide(c, mi) {
    const api = ui.api;
    const [tabla, cerca] = api && api.clasificacion ? await Promise.all([api.clasificacion(c, { limite: 5 }), api.cerca ? api.cerca(c) : null].map((p) => Promise.resolve(p).catch(() => null))) : [null, null];
    const d = tabla ? { tabla, cerca, t: Date.now() } : null;
    if (d) guardado.set(c, d);
    if (mi === turno) pinta(d);
  }
  return {
    el,
    pon(c) {
      const mi = ++turno, g = guardado.get(c);
      id = c; clearTimeout(reloj);
      if (g) { pinta(g); if (Date.now() - g.t < 20000) return; } else { total.textContent = ''; cambiar(filas, espera('Consultando…')); }
      reloj = setTimeout(() => pide(c, mi), 180);
    },
    quita() { clearTimeout(reloj); turno++; },
  };
}

export function pClasificaciones(ui, { circuito } = {}) {
  const st = ui.settings;
  const entradas = ui.circuitos.map((c) => ({ id: c.id, nombre: c.nombre, pista: c.id, c }));
  // el reto de hoy, el primero de la lista (cuando el servidor ha dicho cuál es)
  const ponReto = () => {
    const d = ui.red.resumen && ui.red.resumen.diario, c = d && ui.circuitos.find((x) => x.id === d.circuito);
    if (!c || entradas[0].reto) return;
    entradas.unshift({ id: d.id, nombre: 'Reto de hoy', pista: c.id, c, reto: d }); sel++;
  };
  let sel = Math.max(0, entradas.findIndex((e) => e.id === (circuito || (st && st.get('circuito')))));
  let coche = 'todos', turno = 0, reloj = 0;
  const cuerpo = h('div.cl-filas', { 'data-f': true, 'data-son': 'no',
    _arr: () => { if (cuerpo.scrollTop <= 0) return false; cuerpo.scrollBy({ top: -cuerpo.clientHeight * 0.6, behavior: 'smooth' }); return true; },
    _aba: () => { if (cuerpo.scrollTop + cuerpo.clientHeight >= cuerpo.scrollHeight - 2) return false; cuerpo.scrollBy({ top: cuerpo.clientHeight * 0.6, behavior: 'smooth' }); return true; } });
  const titulo = h('h2'), sub = h('small.cl-sub'), pie = h('div.cl-pie');
  const lista = h('div.cl-circ');
  const chips = [{ id: 'todos', nombre: 'Todos' }, ...ui.cars].map((k) => h('div.chip', { role: 'button', 'data-f': true, 'data-son': 'no', dataset: { id: k.id },
    onclick: () => { if (coche !== k.id) { coche = k.id; ui._son('mover'); marcaChips(); carga(); } } }, k.nombre));
  const marcaChips = () => chips.forEach((c) => c.classList.toggle('sel', c.dataset.id === coche));

  const pintaLista = () => {
    ponReto();
    const r = ui.red.resumen;
    const ant = ui._foco && lista.contains(ui._foco) ? ui._foco.dataset.id : null;
    cambiar(lista, entradas.map((e, i) => {
      const f = e.reto ? r && r.diario : r && r.circuitos ? r.circuitos.find((x) => x.circuito === e.id) : null;
      const mio = ui.records && !e.reto ? ui.records.best(e.id) : null;
      return h('div.cl-c' + (i === sel ? '.sel' : '') + (e.reto ? '.reto' : ''), { role: 'button', 'data-f': true, 'data-son': 'no', dataset: { id: e.id },
        _alFoco: (raton) => { if (!raton) elige(i); }, onclick: () => elige(i) },
        miniTrazado(ui, e.pista),
        h('div', h('b', e.nombre), h('span', f && f.record ? tiempo(f.record.ms) : mio && !r ? tiempo(mio.ms) : '-:--.---'), f && f.tuyo ? h('em', f.tuyo.puesto + '.º') : null));
    }));
    if (ant) { const el = lista.querySelector('[data-id="' + ant + '"]'); if (el) { ui._foco = null; ui.foco(el, { silencio: true, raton: true }); } }
  };
  function elige(i) {
    if (i === sel) return;
    sel = i; ui._son('mover');
    Array.from(lista.children).forEach((n, k) => n.classList.toggle('sel', k === sel));
    carga();
    clearTimeout(reloj);
    reloj = setTimeout(() => ui.vista({ tipo: 'circuito', circuito: entradas[sel].c.id }), 160);
  }

  const fila = (t, lider, mia) => h('div.cl-f' + (mia ? '.yo' : '') + (t.puesto <= 3 ? '.p' + t.puesto : ''),
    h('span.cl-p', t.puesto), h('span.cl-n', t.nombre || 'Piloto', mia ? h('i', 'Tú') : null),
    h('span.cl-k', ui.coche(t.coche).nombre), h('span.cl-t', tiempo(t.ms)),
    h('span.cl-d', t.puesto === 1 || lider == null ? '' : delta(t.ms - lider)), h('span.cl-fe', fecha(t.fecha)));
  const cabTabla = () => h('div.cl-f.cl-cabf', h('span.cl-p', 'Pos.'), h('span.cl-n', 'Piloto'), h('span.cl-k', 'Coche'), h('span.cl-t', 'Tiempo'), h('span.cl-d', 'Dif.'), h('span.cl-fe', 'Fecha'));

  // los récords guardados en este dispositivo; los del modo fácil, en su lista
  const locales = (e) => {
    const grupo = (facil, t) => {
      const filas = ui.cars.map((k) => ({ k, r: ui.records ? ui.records.get(e.c.id, k.id, facil) : null })).filter((x) => x.r).sort((a, b) => a.r.ms - b.r.ms);
      return filas.length ? h('div.cl-loc', h('h3', t),
        filas.map((x, i) => h('div.cl-f.yo', h('span.cl-p', i + 1), h('span.cl-n', ui.nombre()), h('span.cl-k', x.k.nombre), h('span.cl-t', tiempo(x.r.ms)),
          h('span.cl-d', i ? delta(x.r.ms - filas[0].r.ms) : ''), h('span.cl-fe', fecha(x.r.fecha))))) : null;
    };
    const a = grupo(false, 'Tus récords en este circuito'), b = grupo(true, 'En modo fácil');
    return a || b ? h('div', a, b) : h('p.cl-vacio', 'Todavía no has marcado ningún tiempo en este circuito.');
  };

  async function carga() {
    const e = entradas[sel], mi = ++turno;
    titulo.textContent = e.nombre;
    sub.textContent = e.reto ? e.c.nombre + ' · ' + ui.coche(e.reto.coche).nombre + ' · solo hoy' : e.c.lugar;
    cambiar(cuerpo, espera('Consultando la clasificación…'));
    cambiar(pie);
    cuerpo.scrollTop = 0;
    const api = ui.api;
    let tabla = null, cerca = null;
    if (api && api.clasificacion) {
      [tabla, cerca] = await Promise.all([
        Promise.resolve().then(() => api.clasificacion(e.id, { coche, limite: 50 })).catch(() => null),
        api.cerca ? Promise.resolve().then(() => api.cerca(e.id)).catch(() => null) : null,
      ]);
    }
    if (mi !== turno || !el.isConnected) return;
    if (!tabla) {
      cambiar(cuerpo, h('div.cl-sinred', icono('sinred'), h('b', 'Sin conexión'), h('span', 'No se ha podido consultar la clasificación mundial. Tus tiempos se guardan en este dispositivo y se enviarán solos cuando vuelva la conexión.')), locales(e));
      return;
    }
    const tiempos = tabla.tiempos || [];
    if (!tiempos.length) {
      cambiar(cuerpo, h('p.cl-vacio', coche === 'todos' ? 'Nadie ha marcado tiempo todavía. Corre aquí, en contrarreloj o en carrera, y la primera vuelta será la tuya.' : 'Nadie ha marcado tiempo con este coche todavía.'));
    } else {
      const mio = cerca && cerca.tuyo, lider = tiempos[0].ms;
      const filas = tiempos.map((t) => fila(t, lider, mio && t.id === mio));
      const dentro = mio && tiempos.some((t) => t.id === mio);
      // si tu tiempo queda más abajo de lo que se enseña, se añade tu zona de la tabla
      if (mio && !dentro && coche === 'todos' && cerca.tiempos && cerca.tiempos.length) {
        filas.push(h('div.cl-salto', h('i'), h('i'), h('i')));
        for (const t of cerca.tiempos) if (t.puesto > tiempos[tiempos.length - 1].puesto) filas.push(fila(t, lider, t.id === mio));
      }
      cambiar(cuerpo, cabTabla(), filas);
      const yo = cuerpo.querySelector('.cl-f.yo');
      if (yo) {
        // la fila del jugador, centrada en lo que queda de lista bajo la cabecera fija (en un teléfono caben seis filas)
        const cab = cuerpo.querySelector('.cl-cabf'), altoCab = cab ? cab.offsetHeight : 0;
        const arriba = yo.offsetTop - (yo.offsetParent === cuerpo ? 0 : cuerpo.offsetTop);
        if (arriba + yo.offsetHeight > cuerpo.clientHeight) cuerpo.scrollTop = arriba - altoCab - (cuerpo.clientHeight - altoCab - yo.offsetHeight) / 2;
      }
    }
    const total = tabla.total != null ? tabla.total : tiempos.length;
    cambiar(pie,
      h('span', icono('red'), miles(total) + (total === 1 ? ' piloto' : ' pilotos')),
      cerca && cerca.puesto ? h('span.cl-mio', h('i', 'Tu puesto'), h('b', cerca.puesto + '.º'), cerca.total ? h('em', 'de ' + miles(cerca.total)) : null)
        : h('span.cl-mio', h('i', 'Tu puesto'), h('em', 'Sin tiempo enviado')));
  }

  const el = h('section.p-sel.p-clasif',
    cabecera(ui, { titulo: 'Clasificaciones', sub: 'Mejores vueltas del mundo' }),
    h('div.cl-cuerpo',
      lista,
      h('div.panel.cl-tabla',
        h('div.cl-cab', h('div', sub, titulo), h('div.chips', chips)),
        cuerpo, pie)));
  marcaChips();
  return {
    id: 'clasificaciones', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['pest', 'Coche'], ['atras', 'Atrás']],
    entrar() {
      ui.vista({ tipo: 'circuito', circuito: entradas[sel].c.id });
      pintaLista(); carga();
      ui.resumen().then(() => { if (el.isConnected) pintaLista(); });
      // si quedaba alguna vuelta por enviar, sale ahora y se vuelve a pedir la tabla
      if (ui.envios && ui.envios.pendientes) ui.envios.vacia().then((n) => { if (n && el.isConnected) { carga(); ui.resumen(true).then(() => { if (el.isConnected) pintaLista(); }); } });
    },
    salir() { clearTimeout(reloj); turno++; },
    foco: () => lista.children[sel],
    tecla(k) {
      if (k !== 'KeyQ' && k !== 'KeyE') return false;
      const ids = chips.map((c) => c.dataset.id), i = ids.indexOf(coche);
      coche = ids[(i + (k === 'KeyE' ? 1 : ids.length - 1)) % ids.length];
      ui._son('mover'); marcaChips(); carga();
      return true;
    },
  };
}
