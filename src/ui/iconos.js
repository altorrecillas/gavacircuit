// Iconos y dibujos vectoriales propios de Gavá Circuit (SVG en línea, trazo con el color del texto).
import { svg } from './dom.js';

const T = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${d}</svg>`;

const I = {
  crono: T('<circle cx="12" cy="13.5" r="7.5"/><path d="M12 13.5V9.2M9.5 2.8h5M12 2.8V6M18.2 7.3l1.5-1.5"/>'),
  bandera: T('<path d="M5 21V3.5"/><path d="M5 4.5c3-1.8 5 1.6 8 0s4-1 6 0v9c-2-1-3-1.6-6 0s-5-1.8-8 0"/><path d="M9.5 4.2v9M14.5 4.6v9M5 9c3-1.8 5 1.6 8 0s4-1 6 0" stroke-width="1.2"/>'),
  red: T('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.6 2.4 3.8 5.2 3.8 8.5s-1.2 6.1-3.8 8.5c-2.6-2.4-3.8-5.2-3.8-8.5S9.4 5.900 12 3.5z"/>'),
  podio: T('<path d="M9 21V9.5h6V21M3.5 21v-7H9M15 12.500h5.5V21M2.5 21h19"/><path d="M12 3.200l.9 1.800 2 .3-1.450 1.400.35 2L12 7.750l-1.800.950.35-2L9.100 5.300l2-.3z" stroke-width="1.3"/>'),
  garaje: T('<path d="M3 21V9l9-5.500L21 9v12"/><path d="M6.500 21v-8.500h11V21M6.500 15.500h11M6.500 18.300h11"/>'),
  ajustes: T('<path d="M4 6.500h9M17 6.500h3M4 12h3M11 12h9M4 17.500h10M18 17.500h2"/><circle cx="15" cy="6.500" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="16" cy="17.500" r="2"/>'),
  info: T('<circle cx="12" cy="12" r="8.500"/><path d="M12 11v5.500M12 7.600v.1"/>'),
  atras: T('<path d="M14.500 5.500L8 12l6.500 6.500"/>'),
  izq: T('<path d="M14.500 5.500L8 12l6.500 6.500"/>'),
  der: T('<path d="M9.500 5.500L16 12l-6.500 6.500"/>'),
  arriba: T('<path d="M5.500 14.500L12 8l6.500 6.500"/>'),
  abajo: T('<path d="M5.500 9.500L12 16l6.500-6.500"/>'),
  ok: T('<path d="M4.500 12.500l5 5L19.500 7"/>'),
  x: T('<path d="M6 6l12 12M18 6L6 18"/>'),
  corona: T('<path d="M3.500 8l3.800 9.500h9.400L20.500 8l-5 4L12 5.500 8.500 12z"/><path d="M7.300 20.500h9.400"/>'),
  copiar: T('<rect x="8.500" y="8.500" width="11" height="11" rx="1.500"/><path d="M15.500 8.500v-3a1.500 1.500 0 0 0-1.500-1.500H6A1.500 1.500 0 0 0 4.500 5.500V14A1.500 1.500 0 0 0 6 15.500h2.500"/>'),
  pausa: T('<path d="M8.500 5.500v13M15.500 5.500v13" stroke-width="3"/>'),
  camara: T('<path d="M3.500 8.500A1.500 1.500 0 0 1 5 7h2.500L9 5h6l1.500 2H19a1.500 1.500 0 0 1 1.500 1.500v9A1.500 1.500 0 0 1 19 19H5a1.500 1.500 0 0 1-1.500-1.500z"/><circle cx="12" cy="13" r="3.500"/>'),
  reiniciar: T('<path d="M4.500 12a7.500 7.500 0 1 0 2.400-5.500"/><path d="M4.500 4.500v4.200h4.200"/>'),
  salir: T('<path d="M10 4.500H6A1.500 1.500 0 0 0 4.500 6v12A1.500 1.500 0 0 0 6 19.500h4M14.500 8l4.500 4-4.500 4M19 12H9.500"/>'),
  casa: T('<path d="M4 11l8-7 8 7"/><path d="M6.500 9.500v10h11v-10M10 19.500v-5.500h4v5.500"/>'),
  play: T('<path d="M8 5.500v13l10.500-6.500z" fill="currentColor"/>'),
  sinred: T('<path d="M3 9.500a13 13 0 0 1 4.500-2.800M21 9.500a13 13 0 0 0-8-3.300M6.500 13.500a8.500 8.500 0 0 1 3.800-2M17.500 13.500a8.500 8.500 0 0 0-2.200-1.400M9.800 17a3.500 3.500 0 0 1 4.400 0M12 20v.1M4 4l16 16"/>'),
  piloto: T('<path d="M4.500 12.500a7.500 7.500 0 0 1 15 0v3a2 2 0 0 1-2 2h-6.500a6.500 6.500 0 0 1-6.500-5z"/><path d="M19.500 11.500h-7a1.500 1.500 0 0 0 0 3h7"/>'),
  regla: T('<path d="M3 15.500L15.500 3l5.500 5.500L8.500 21z"/><path d="M7.500 13l2 2M10.500 10l2 2M13.500 7l2 2"/>'),
  monte: T('<path d="M2.500 19.500L9 7.500l4 6.500 2.500-3.500 6 9z"/><path d="M7.200 11l1.800 1.500 1.800-1.700"/>'),
  vueltas: T('<path d="M17 3.500l3 3-3 3"/><path d="M20 6.500H8.500a4.500 4.500 0 0 0-4.500 4.500v.5M7 20.500l-3-3 3-3"/><path d="M4 17.500h11.500A4.500 4.500 0 0 0 20 13v-.5"/>'),
  fantasma: T('<path d="M5 20.500V11a7 7 0 0 1 14 0v9.500l-2.400-2-2.300 2-2.300-2-2.300 2-2.300-2z"/><path d="M9.500 10.500v1.500M14.500 10.500v1.500"/>'),
  teclado: T('<rect x="2.500" y="6" width="19" height="12" rx="1.800"/><path d="M6 9.700h.1M9 9.700h.1M12 9.700h.1M15 9.700h.1M18 9.700h.1M6 12.500h.1M9 12.500h.1M12 12.500h.1M15 12.500h.1M18 12.500h.1M8 15.200h8"/>'),
  mando: T('<path d="M7 7.500h10a4.500 4.500 0 0 1 4.400 3.600l.9 4.500a2.500 2.500 0 0 1-4.300 2.100L16 15.500H8l-2 2.200a2.500 2.500 0 0 1-4.300-2.100l.9-4.500A4.500 4.500 0 0 1 7 7.500z"/><path d="M7.500 10v3M6 11.500h3M15.300 12.300v.1M17.500 10.500v.1"/>'),
  tactil: T('<rect x="6.500" y="2.500" width="11" height="19" rx="2"/><path d="M10.500 18.500h3"/>'),
  volante: T('<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="2"/><path d="M3.800 10.500h5.800M14.400 10.500h5.800M12 14v6.500"/>'),
  frenomano: T('<circle cx="12" cy="12" r="6.500"/><path d="M12 8.500v4M12 15.300v.1M4.300 6.500a9.500 9.500 0 0 0 0 11M19.700 6.500a9.500 9.500 0 0 1 0 11"/>'),
  sol: T('<circle cx="12" cy="12" r="4"/><path d="M12 2.500v2.500M12 19v2.500M2.500 12H5M19 12h2.500M5.300 5.300L7 7M17 17l1.700 1.700M18.700 5.300L17 7M7 17l-1.700 1.700"/>'),
  imagen: T('<rect x="3" y="4.500" width="18" height="12.500" rx="1.500"/><path d="M8.500 20.500h7M12 17v3.500"/>'),
  sonido: T('<path d="M4 9.500v5h3.500l5 4v-13l-5 4z"/><path d="M16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>'),
  juego: T('<path d="M12 3.500l2.600 5.300 5.900.9-4.300 4.100 1 5.800-5.200-2.700-5.200 2.700 1-5.800L3.500 9.700l5.900-.9z"/>'),
  candado: T('<rect x="5.500" y="10.500" width="13" height="9.500" rx="1.500"/><path d="M8.500 10.500V8a3.500 3.500 0 0 1 7 0v2.500"/>'),
  reloj: T('<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5.300l3.300 2"/>'),
  calendario: T('<rect x="3.500" y="5" width="17" height="15" rx="1.500"/><path d="M3.500 10h17M8 3v4M16 3v4"/>'),
  rayo: T('<path d="M13 2.500L5 13.500h6l-1 8 8-11h-6z"/>'),
  girar: T('<rect x="2.500" y="8" width="19" height="11" rx="2" /><path d="M8 5a8 8 0 0 1 8 0M16 5l-.3-2.300M16 5l-2.300.400"/>'),
  mas: T('<path d="M12 5v14M5 12h14"/>'),
  descargar: T('<path d="M12 4v11M7.500 10.500L12 15l4.500-4.500M4.500 19.500h15"/>'),
  completa: T('<path d="M4.500 9.500v-5h5M19.500 9.500v-5h-5M4.500 14.500v5h5M19.500 14.500v5h-5"/>'),
  puerta: T('<path d="M5 20.500V5a1.500 1.500 0 0 1 1.500-1.500h8A1.500 1.500 0 0 1 16 5v15.500M3 20.500h18M12.500 12v.1"/>'),
};

export function icono(nombre, clase) {
  return svg(I[nombre] || I.info, 'ico' + (clase ? ' ' + clase : ''));
}

// ---------------------------------------------------------------- logotipo
// Letras propias dibujadas como una pista: un trazo de ancho constante con las curvas redondeadas.
// Cada letra va en una caja de 100 de alto; [ancho, trazo].
const G = {
  G: [84, 'M75 30V26Q75 9 58 9H26Q9 9 9 26V74Q9 91 26 91H58Q75 91 75 74V52H44'],
  A: [84, 'M9 100V28Q9 9 28 9H56Q75 9 75 28V100M9 62H75'],
  V: [88, 'M7 0L44 88L81 0'],
  C: [80, 'M71 30V26Q71 9 54 9H26Q9 9 9 26V74Q9 91 26 91H54Q71 91 71 74V70'],
  I: [18, 'M9 0V100'],
  R: [84, 'M9 100V9H56Q75 9 75 26V38Q75 55 56 55H9M46 55L76 100'],
  U: [84, 'M9 0V72Q9 91 28 91H56Q75 91 75 72V0'],
  T: [78, 'M0 9H78M39 9V100'],
};
function palabra(texto, sep) {
  let x = 0; const out = [];
  for (const ch of texto) {
    const base = ch === 'Á' ? 'A' : ch;
    const g = G[base];
    out.push({ ch, x, d: g[1] });
    x += g[0] + sep;
  }
  return { letras: out, ancho: x - sep };
}
// variante 'apilado' (portada, carga) o 'linea' (cabeceras)
export function logo(variante = 'apilado') {
  const a = palabra('GAVÁ', 15), b = palabra('CIRCUIT', 15);
  const trazo = (p, w, color, extra = '') => p.letras.map((l) => `<path d="${l.d}" transform="translate(${l.x} 0)" stroke="${color}" stroke-width="${w}" ${extra}/>`).join('');
  const acento = (x) => `<path d="M${x + 30} -14L${x + 62} -44" stroke="var(--ambar)" stroke-width="17"/>`;
  const xa = a.letras[3].x;
  let cuerpo, vb;
  if (variante === 'linea') {
    const esc = 1, bx = a.ancho + 46;
    cuerpo = `<g transform="skewX(-12)" fill="none" stroke-linejoin="round">${trazo(a, 18, 'var(--blanco)')}${acento(xa)}<g transform="translate(${bx} 0) scale(${esc})">${trazo(b, 18, 'var(--ambar)')}</g></g>`;
    vb = `-12 -52 ${bx + b.ancho + 30} 160`;
  } else {
    // GAVÁ grande; debajo, piano de pista y CIRCUIT espaciado al mismo ancho
    const esc = 0.47, hueco = (a.ancho - b.ancho * esc) / (b.letras.length - 1) / esc;
    const b2 = palabra('CIRCUIT', 15 + hueco);
    const y2 = 150;
    let piano = '';
    for (let i = 0; i < 16; i++) piano += `<path d="M${i * (a.ancho / 16)} 122h${a.ancho / 32}" stroke="var(--ambar)" stroke-width="7" />`;
    cuerpo = `<g transform="skewX(-12)" fill="none" stroke-linejoin="round">${trazo(a, 19, 'var(--blanco)')}${acento(xa)}${piano}`
      + `<g transform="translate(0 ${y2}) scale(${esc})">${trazo(b2, 19, 'var(--ambar)')}</g></g>`;
    vb = `-42 -54 ${a.ancho + 62} 256`;
  }
  return svg(`<svg class="logo logo-${variante}" viewBox="${vb}" role="img" aria-label="Gavá Circuit">${cuerpo}</svg>`);
}

// ---------------------------------------------------------------- siluetas de los coches (perfil, morro a la derecha)
const RUEDA = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#0a0b0d" stroke="#0a0b0d" stroke-width="3"/><circle cx="${x}" cy="${y}" r="${r * 0.56}" fill="none" stroke="rgba(255,255,255,.55)" stroke-width="2"/><circle cx="${x}" cy="${y}" r="${r * 0.14}" fill="rgba(255,255,255,.6)"/>`;
const SILUETAS = {
  // utilitario de tres puertas: corto y alto, techo plano, portón casi vertical y ruedas en las esquinas
  urbano: { caja: 'M24 50L24 34Q24 28 30 27L36 13Q38 9 46 9H112Q120 9 126 14L142 27L170 31Q180 33 180 42V50Q180 53 176 53H28Q24 53 24 50Z',
    cristal: 'M44 14H80V26H38ZM85 14H112Q118 14 123 18L136 26H85Z', ruedas: [[52, 52, 13], [150, 52, 13]], extra: '' },
  // gran turismo: capó largo, cabina retrasada y caída suave
  rambla: { caja: 'M10 49L11 38Q12 31 21 28L52 15Q62 10 78 10H98Q110 10 119 17L137 29L182 35Q192 37 192 45V49Q192 52 188 52H14Q10 52 10 49Z',
    cristal: 'M58 17Q64 15 74 15H84V29H40ZM89 15H97Q106 15 113 20L126 29H89Z', ruedas: [[46, 51, 14.500], [160, 51, 14.500]], extra: '' },
  // coupé de tracción total: ancho y musculoso, cola de pato y faldón delantero
  garraf: { caja: 'M12 49L12 36Q13 30 21 28L48 14Q56 10 68 10H104Q116 10 125 16L146 29L180 34Q190 36 191 44V49Q191 52 187 52H16Q12 52 12 49Z',
    cristal: 'M52 16Q58 15 66 15H84V28H36ZM89 15H103Q112 15 119 20L134 28H89Z', ruedas: [[48, 51, 15], [158, 51, 15]],
    extra: '<path d="M5 22L30 19V25L8 27Z"/><path d="M184 49H197V52.500H184Z"/><path d="M92 6H108L111 10H89Z"/>' },
  // hiperdeportivo: cuña baja de motor central con alerón
  marina: { caja: 'M8 49L9 39Q10 33 20 31L62 25Q84 12 104 12H116Q128 12 138 20L158 31L186 38Q193 40 193 46V49Q193 52 189 52H12Q8 52 8 49Z',
    cristal: 'M70 26Q86 17 102 17H108V30H64ZM113 17H116Q125 17 132 22L146 30H113Z', ruedas: [[44, 51, 14.500], [160, 51, 15]],
    extra: '<path d="M4 20H30V24H4ZM14 24L20 32H14L11 24Z"/>' },
};
const ORDEN_SIL = ['urbano', 'rambla', 'garraf', 'marina'];
// el dibujo de un coche: por su id o, si es uno nuevo, por su sitio en la lista
export function siluetaDe(id, indice = 0) { return SILUETAS[id] ? id : ORDEN_SIL[((indice % 4) + 4) % 4]; }
export function silueta(id, color) {
  const s = SILUETAS[id] || SILUETAS.urbano;
  const c = color || 'currentColor';
  return svg(`<svg class="silueta" viewBox="0 0 200 70" aria-hidden="true">`
    + `<ellipse cx="102" cy="66" rx="92" ry="3.500" fill="rgba(0,0,0,.45)"/>`
    + `<g fill="${c}" stroke="rgba(255,255,255,.28)" stroke-width="1.200" stroke-linejoin="round"><path d="${s.caja}"/>${s.extra}</g>`
    + `<path d="${s.cristal}" fill="rgba(8,10,14,.82)"/>`
    + `<path d="M22 44H186" stroke="rgba(0,0,0,.35)" stroke-width="2.500"/>`
    + s.ruedas.map((r) => RUEDA(r[0], r[1], r[2])).join('')
    + `</svg>`);
}
