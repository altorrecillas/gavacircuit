// Utilidades de la interfaz: crear nodos, dar formato a tiempos y distancias, colores.

// h('div.clase.otra', { atributo: valor, onclick: fn, dataset: {...}, style: {...} }, ...hijos)
export function h(sel, attrs, ...hijos) {
  const partes = sel.split('.');
  const el = document.createElement(partes[0] || 'div');
  if (partes.length > 1) el.className = partes.slice(1).join(' ');
  if (attrs && (typeof attrs !== 'object' || attrs instanceof Node || Array.isArray(attrs))) { hijos.unshift(attrs); attrs = null; }
  if (attrs) {
    for (const k in attrs) {
      const v = attrs[k];
      if (v == null || v === false) continue;
      if (k === 'style' && typeof v === 'object') { for (const p in v) { if (p.startsWith('--')) el.style.setProperty(p, v[p]); else el.style[p] = v[p]; } }
      else if (k === 'dataset') Object.assign(el.dataset, v);
      else if (k === 'html') el.innerHTML = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k.startsWith('_')) el[k] = v;
      else if (v === true) el.setAttribute(k, '');
      else el.setAttribute(k, v);
    }
  }
  poner(el, hijos);
  return el;
}
export function poner(el, hijos) {
  for (const c of hijos) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) poner(el, c);
    else el.appendChild(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}
export function vaciar(el) { while (el.firstChild) el.removeChild(el.firstChild); return el; }
export function cambiar(el, ...hijos) { vaciar(el); return poner(el, hijos); }

// nodo SVG a partir de su marcado (los iconos y los dibujos de la interfaz)
export function svg(marcado, clase) {
  const t = document.createElement('template');
  t.innerHTML = marcado.trim();
  const n = t.content.firstChild;
  if (clase) n.setAttribute('class', clase);
  return n;
}

const dos = (n) => (n < 10 ? '0' + n : '' + n);
const tres = (n) => (n < 10 ? '00' + n : n < 100 ? '0' + n : '' + n);

// 83456 → "1:23.456"; null → "-:--.---"
export function tiempo(ms) {
  if (ms == null || !isFinite(ms)) return '-:--.---';
  ms = Math.max(0, Math.round(ms));
  const m = Math.floor(ms / 60000), s = Math.floor(ms / 1000) % 60;
  return m + ':' + dos(s) + '.' + tres(ms % 1000);
}
// diferencia con signo: -345 → "-0.345", 61234 → "+1:01.234"
export function delta(ms, decimales = 3) {
  if (ms == null || !isFinite(ms)) return '';
  const a = Math.abs(Math.round(ms)), signo = ms < 0 ? '-' : '+';
  if (a >= 60000) return signo + tiempo(a);
  const s = Math.floor(a / 1000), r = a % 1000;
  return signo + s + '.' + (decimales === 3 ? tres(r) : decimales === 2 ? dos(Math.floor(r / 10)) : Math.floor(r / 100));
}
// tiempo de sector: "23.456" o "1:03.456"
export function parcial(ms) {
  if (ms == null || !isFinite(ms)) return '--.---';
  ms = Math.max(0, Math.round(ms));
  if (ms >= 60000) return tiempo(ms);
  return Math.floor(ms / 1000) + '.' + tres(ms % 1000);
}
export const coma = (n, d = 1) => n.toFixed(d).replace('.', ',');
export const km = (m) => (m >= 1000 ? coma(m / 1000, 2) + ' km' : Math.round(m) + ' m');
export const miles = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const hex = (c) => (typeof c === 'string' ? c : '#' + (c >>> 0).toString(16).padStart(6, '0').slice(-6));
// luminancia aproximada 0..1 de un color 0xRRGGBB (para elegir tinta clara u oscura encima)
export function luz(c) {
  const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255;
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255;
}
export const ordinal = (n) => n + '.º';
export function fecha(v) {
  if (!v) return '';
  const d = new Date(v);
  if (isNaN(d)) return '';
  return dos(d.getDate()) + '/' + dos(d.getMonth() + 1) + '/' + String(d.getFullYear()).slice(2);
}
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const reducido = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
