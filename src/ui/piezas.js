// Piezas comunes de los menús: cabecera, botones, filas de ajuste, barras y datos.
import { h, clamp, hex, luz } from './dom.js';
import { icono, logo } from './iconos.js';
import { NIVELES, nivelDe } from '../game/dificultad.js';

// botón enfocable
export function boton(texto, { ico, clase = '', alPulsar, son, sub, titulo } = {}) {
  return h('div.bt' + (clase ? '.' + clase.split(' ').join('.') : '') + (sub ? '.con-sub' : ''), { role: 'button', 'data-f': true, 'data-son': son, title: titulo, onclick: alPulsar },
    ico ? icono(ico) : null, h('span.bt-t', texto), sub ? h('small', sub) : null);
}

// cabecera de pantalla: volver, título, pasos y logotipo
export function cabecera(ui, { titulo, sub, pasos, paso = 0, atras = true, extra } = {}) {
  return h('header.cab',
    atras ? h('div.cab-atras', { role: 'button', 'data-f': true, 'data-son': 'no', 'aria-label': 'Atrás', onclick: () => ui.atras() }, icono('atras'), h('span', 'Atrás')) : null,
    h('div.cab-tit', sub ? h('small', sub) : null, h('h1', titulo)),
    pasos ? h('ol.cab-pasos', pasos.map((t, i) => h('li' + (i === paso ? '.es' : i < paso ? '.hecho' : ''), h('b', '0' + (i + 1)), h('span', t)))) : null,
    extra || null,
    h('div.cab-logo', logo('linea')));
}

export function dificultad(n, max = 3) {
  const nombres = ['', 'Fácil', 'Media', 'Difícil'];
  return h('span.dif', { 'aria-label': 'Dificultad ' + (nombres[n] || n), dataset: { n } },
    Array.from({ length: max }, (_, i) => h('i' + (i < n ? '.on' : ''))), h('em', nombres[n] || ''));
}

export function dato(etiqueta, valor, { ico, clase = '' } = {}) {
  return h('div.dato' + (ico ? '.con-ico' : '') + (clase ? '.' + clase : ''), ico ? icono(ico) : null, h('small', etiqueta), h('b', valor));
}

export function barra(etiqueta, v) {
  return h('div.barra', h('small', etiqueta), h('div.barra-c', h('i', { style: { '--v': clamp(v, 0, 1) } })), h('b', Math.round(v * 100)));
}

// muestra de color de coche
export function muestra(color, elegido, alPulsar) {
  return h('div.muestra' + (elegido ? '.sel' : ''), { role: 'button', 'data-f': true, 'aria-label': 'Color ' + hex(color), style: { '--c': hex(color), '--tinta': luz(color) > 0.6 ? '#101214' : '#fff' }, onclick: alPulsar },
    icono('ok'));
}

// ---------------------------------------------------------------- filas de ajuste
// Todas devuelven un nodo enfocable con _izq/_der (flechas del teclado o del mando) y .pon(valor).

// elegir entre opciones: ◀ valor ▶
// la dificultad de los rivales (game/dificultad.js): los cuatro niveles, con la nota del que esté elegido
export function selectorDificultad({ valor, alCambiar }) {
  const sel = selector({ etiqueta: 'Dificultad', nota: nivelDe(valor).nota, opciones: NIVELES.map((x) => ({ v: x.v, t: x.t })), valor: nivelDe(valor).v,
    alCambiar: (v) => { const n = sel.querySelector('.fila-e small'); if (n) n.textContent = nivelDe(v).nota; alCambiar && alCambiar(v); } });
  return sel;
}

export function selector({ etiqueta, nota, opciones, valor, alCambiar, ciclo = false, fijo = false }) {
  let i = Math.max(0, opciones.findIndex((o) => o.v === valor));
  const txt = h('b.sel-v');
  const izq = h('i.sel-f.sel-i', icono('izq')), der = h('i.sel-f.sel-d', icono('der'));
  const puntos = opciones.length <= 8 ? h('span.sel-p', opciones.map(() => h('i'))) : null;
  const pinta = () => {
    txt.textContent = opciones[i] ? opciones[i].t : '';
    izq.classList.toggle('no', !ciclo && i <= 0); der.classList.toggle('no', !ciclo && i >= opciones.length - 1);
    if (puntos) Array.from(puntos.children).forEach((p, k) => p.classList.toggle('on', k === i));
  };
  const mueve = (d) => {
    if (fijo) return true;
    let n = i + d;
    if (ciclo) n = (n + opciones.length) % opciones.length; else n = clamp(n, 0, opciones.length - 1);
    if (n === i) return true;
    i = n; pinta();
    el.classList.remove('late'); void el.offsetWidth; el.classList.add('late');
    alCambiar && alCambiar(opciones[i].v);
    return true;
  };
  const el = h('div.fila.fila-sel' + (fijo ? '.fija' : ''), { 'data-f': true, 'data-son': 'no', _izq: () => mueve(-1), _der: () => mueve(1) },
    h('div.fila-e', h('span', etiqueta), nota ? h('small', nota) : null),
    h('div.fila-c', izq, h('div.sel-m', txt, puntos), der));
  izq.addEventListener('click', (e) => { e.stopPropagation(); mueve(-1); });
  der.addEventListener('click', (e) => { e.stopPropagation(); mueve(1); });
  el.addEventListener('click', () => { if (!fijo) { if (ciclo || i < opciones.length - 1) mueve(1); else { i = -1; mueve(1); } } });
  el.pon = (v) => { const k = opciones.findIndex((o) => o.v === v); if (k >= 0) { i = k; pinta(); } };
  el.valor = () => (opciones[i] ? opciones[i].v : undefined);
  pinta();
  return el;
}

// sí / no
export function interruptor({ etiqueta, nota, valor, alCambiar }) {
  let v = !!valor;
  const est = h('b.int-t');
  const el = h('div.fila.fila-int', { 'data-f': true, 'data-son': 'no', role: 'switch' },
    h('div.fila-e', h('span', etiqueta), nota ? h('small', nota) : null),
    h('div.fila-c', est, h('i.int', h('i'))));
  const pinta = () => { el.classList.toggle('on', v); el.setAttribute('aria-checked', v); est.textContent = v ? 'Sí' : 'No'; };
  const pon = (n) => { if (n === v) return true; v = n; pinta(); alCambiar && alCambiar(v); return true; };
  el._izq = () => pon(false); el._der = () => pon(true);
  el.addEventListener('click', () => pon(!v));
  el.pon = (n) => { v = !!n; pinta(); };
  pinta();
  return el;
}

// valor continuo
export function deslizador({ etiqueta, nota, min = 0, max = 1, paso = 0.05, valor, formato, alCambiar }) {
  let v = clamp(+valor || 0, min, max);
  const txt = h('b.des-v'), rell = h('i.des-r'), carril = h('div.des-c', rell, h('i.des-m'));
  const el = h('div.fila.fila-des', { 'data-f': true, 'data-son': 'no', role: 'slider' },
    h('div.fila-e', h('span', etiqueta), nota ? h('small', nota) : null),
    h('div.fila-c', carril, txt));
  const pinta = () => { const k = (v - min) / (max - min); carril.style.setProperty('--v', k.toFixed(4)); txt.textContent = formato ? formato(v) : String(v); };
  const pon = (n, avisar = true) => {
    n = clamp(Math.round(n / paso) * paso, min, max); n = +n.toFixed(4);
    if (n === v) return true;
    v = n; pinta(); if (avisar && alCambiar) alCambiar(v);
    return true;
  };
  el._izq = () => pon(v - paso); el._der = () => pon(v + paso);
  const dePuntero = (e) => { const r = carril.getBoundingClientRect(); pon(min + clamp((e.clientX - r.left) / r.width, 0, 1) * (max - min)); };
  carril.addEventListener('pointerdown', (e) => { e.preventDefault(); try { carril.setPointerCapture(e.pointerId); } catch (_) {} carril._arr = true; dePuntero(e); });
  carril.addEventListener('pointermove', (e) => { if (carril._arr) dePuntero(e); });
  const fin = () => { carril._arr = false; };
  carril.addEventListener('pointerup', fin); carril.addEventListener('pointercancel', fin);
  el.pon = (n) => { v = clamp(+n || 0, min, max); pinta(); };
  pinta();
  return el;
}

// texto corto (nombre del piloto, código de sala)
export function campoTexto({ etiqueta, nota, valor = '', max = 16, marcador = '', alCambiar, alIntro, mayus = false, patron }) {
  const inp = h('input.txt', { type: 'text', maxlength: max, placeholder: marcador, spellcheck: 'false', autocomplete: 'off', autocapitalize: mayus ? 'characters' : 'words', enterkeyhint: 'done' });
  inp.value = valor;
  inp._alIntro = alIntro;
  const el = h('div.fila.fila-txt', { 'data-f': true, 'data-son': 'no' },
    h('div.fila-e', h('span', etiqueta), nota ? h('small', nota) : null),
    h('div.fila-c', inp));
  inp.addEventListener('input', () => {
    let t = inp.value;
    if (mayus) t = t.toUpperCase();
    if (patron) t = t.replace(patron, '');
    if (t !== inp.value) inp.value = t;
    alCambiar && alCambiar(t.trim());
  });
  el.addEventListener('click', () => { inp.focus(); });
  el.entrada = inp;
  el.pon = (t) => { inp.value = t; };
  return el;
}

// lista con desplazamiento vertical que avisa con sombras de que hay más
export function lista(clase, ...hijos) {
  return h('div.lista' + (clase ? '.' + clase : ''), ...hijos);
}

// píldora de piloto con el color de su coche
export function chapa(color) {
  return h('i.chapa', { style: { '--c': hex(color) } });
}

// espera con tres barras
export function espera(texto) {
  return h('div.espera', h('i'), h('i'), h('i'), texto ? h('span', texto) : null);
}
