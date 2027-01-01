// Pantalla de carga y portada.
import { h, clamp, cambiar, km } from './dom.js';
import { logo } from './iconos.js';
import { trazadoSVG } from './trazado.js';

const CONSEJOS = [
  'Frena en recta y suelta el freno antes de girar: el coche entra mejor en la curva.',
  'El fantasma es tu mejor vuelta. Síguelo para aprender dónde pierdes tiempo.',
  'Los parciales en verde mejoran tu marca; en morado, has batido el récord del sector.',
  'Empieza con el coche más fácil del garaje: perdona errores mientras te aprendes el circuito.',
  'El nitro se recarga solo. Guárdalo para las rectas largas y las salidas de curva.',
  'Con tracción trasera, dosifica el gas a la salida de las curvas lentas.',
  'Pulsa C para cambiar de cámara y R para volver a la pista.',
  'El freno de mano ayuda a girar en las horquillas… y a perder la vuelta si te pasas.',
  'Mira el minimapa: las curvas que vienen se ven antes ahí que en el parabrisas.',
  'En las rotondas, entra por fuera, toca el interior y deja correr el coche a la salida.',
  'Las clasificaciones mundiales guardan tu mejor vuelta en cada circuito, la hagas en contrarreloj o en carrera.',
  'Farolas, señales, semáforos y árboles se rompen y el coche sigue, con algo menos de velocidad. Los muros y los edificios, no.',
];

export function pCarga(ui, datos) {
  const pct = h('b.carga-pct', '0'), fase = h('div.carga-fase', 'Preparando'), texto = h('div.carga-texto', ''), rell = h('i.carga-rell');
  const consejo = h('p.carga-consejo');
  let n = Math.floor(Math.random() * CONSEJOS.length), reloj = 0, visto = -1;
  const otro = () => {
    n = (n + 1) % CONSEJOS.length;
    consejo.classList.remove('ver'); void consejo.offsetWidth;
    consejo.textContent = CONSEJOS[n]; consejo.classList.add('ver');
  };
  // entre el menú y la carrera el juego carga con el nombre del circuito: se enseña su trazado en vez del logotipo
  const circ = h('div.carga-circ');
  let cid = null;
  const ponCircuito = (c) => {
    if ((c ? c.id : null) === cid) return;
    cid = c ? c.id : null;
    el.classList.toggle('con-circ', !!c);
    if (!c) { cambiar(circ); return; }
    const tz = h('div.carga-tz');
    cambiar(circ, tz, h('div.carga-ct', h('small', c.lugar), h('b', c.nombre), h('span', km(c.longitud) + ' · ' + c.desnivel + ' m de desnivel')));
    ui.pistas.get(c.id).then((p) => { if (p && p.linea && cid === c.id) cambiar(tz, trazadoSVG(p, { clase: 'dibuja' })); });
  };
  const el = h('section.p-carga',
    h('div.carga-fondo', { 'aria-hidden': 'true' }, h('i.carga-rejilla'), h('i.carga-haz'), h('i.carga-haz.b')),
    h('div.carga-logo', logo('apilado')),
    circ,
    h('div.carga-pie',
      h('div.carga-linea',
        h('div.carga-izq', fase, texto),
        h('div.carga-num', pct, h('i', '%'))),
      h('div.carga-barra', rell),
      h('div.carga-bajo',
        h('div.carga-tip', h('small', 'Consejo'), consejo),
        h('div.carga-cred', 'Cartografía: ICGC (CC BY 4.0) · © colaboradores de OpenStreetMap · Catastro'))));
  return {
    id: 'carga', el, velo: '',
    entrar() { otro(); reloj = setInterval(otro, 6500); },
    salir() { clearInterval(reloj); },
    progreso(p, t, f) {
      p = clamp(+p || 0, 0, 1);
      const e = Math.round(p * 100);
      if (e !== visto) { visto = e; pct.textContent = e; rell.style.transform = 'scaleX(' + p.toFixed(4) + ')'; }
      if (t != null && texto.textContent !== String(t)) { texto.textContent = t; ponCircuito(ui.circuitos.find((c) => c.nombre === t) || null); }
      if (f != null) { const s = typeof f === 'number' ? 'Fase ' + f : String(f); if (fase.textContent !== s) fase.textContent = s; }
    },
  };
}

export function pPortada(ui) {
  const el = h('section.p-portada',
    h('div.portada-centro',
      h('div.portada-logo', logo('apilado')),
      h('p.portada-lema', h('i'), h('span', 'Carreras por las calles de Gavà'), h('i'))),
    h('div.portada-pulsa',
      h('span.solo-teclado', 'Pulsa cualquier tecla'), h('span.solo-mando', 'Pulsa cualquier botón'), h('span.solo-tactil', 'Toca para empezar')),
    h('div.portada-pie',
      h('span', 'Cartografía: ICGC (CC BY 4.0) · © colaboradores de OpenStreetMap · Catastro'),
      h('span.portada-ver', ui.version ? 'v' + ui.version : '')));
  return { id: 'portada', el, velo: 'abajo arriba' };
}
