// Dificultad de los rivales: cuatro niveles, cada uno con el ritmo de una medalla (game/perfil.js, MEDALLAS). El
// rival más rápido de «Fácil» da la vuelta como pide el bronce, el de «Normal» entre el bronce y la plata, el de
// «Difícil» entre la plata y el oro, y el de «Leyenda» como el mejor piloto automático, que es la referencia de las
// medallas: para ganarle hay que ir a ritmo de platino. Los demás rivales del nivel van algo más lentos (abanico).
// Medido y comprobado con tools/test/dificultad.mjs, que también escribe la tabla de data/ritmos.js.
//   import { NIVELES, nivelDe, vueltaRival, mandos, qDe, goma } from './dificultad.js';
//   const m = mandos(qDe(vueltaRival(nivelDe(1), i, n)));   // { plan, gas, nitro, habilidad } para driver.ajusta(m)
import { RITMOS } from './data/ritmos.js';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// vuelta: lo que tarda la vuelta lanzada del rival más rápido, en veces la referencia de las medallas (bronce 1,12,
//   plata 1,06, oro 1,02, platino 0,99); abanico: cuánto más tarda el más lento de la parrilla.
// espera / desde / aprieta: la goma (abajo). xp: lo que multiplica la experiencia de una carrera o una copa.
export const NIVELES = [
  { v: 0, t: 'Fácil', nota: 'Rivales que perdonan y te esperan: para aprenderse las calles', vuelta: 1.22, abanico: 0.06, espera: 0.15, desde: 5, aprieta: 0.03, xp: 0.75 },
  { v: 1, t: 'Normal', nota: 'Para ganar hay que ir limpio: ritmo de plata', vuelta: 1.085, abanico: 0.06, espera: 0.06, desde: 25, aprieta: 0.03, xp: 1 },
  { v: 2, t: 'Difícil', nota: 'Rivales al límite: ganar pide ritmo de oro. Más experiencia', vuelta: 1.035, abanico: 0.045, espera: 0.03, desde: 35, aprieta: 0.02, xp: 1.4 },
  { v: 3, t: 'Leyenda', nota: 'Como el mejor piloto automático y sin esperar a nadie: ritmo de platino', vuelta: 1, abanico: 0.03, espera: 0, desde: 0, aprieta: 0.015, xp: 1.8 },
];
export const nivelDe = (v) => NIVELES[clamp(Math.round(+v || 0), 0, NIVELES.length - 1)] || NIVELES[1];

// la vuelta del rival i de n (0 = el más rápido, el primero de la parrilla)
export const vueltaRival = (nv, i, n) => nv.vuelta + nv.abanico * (n > 1 ? i / (n - 1) : 0);

// Cómo conduce un rival según q (0 = el mejor piloto automático; 1 = el más lento): hasta la mitad, con nitro y
// cada vez menos velocidad en curva (plan: lo que multiplica la velocidad de su trazada); de la mitad en adelante,
// sin nitro, algo más de curva y menos potencia (gas: el pedal a fondo). La habilidad (game/driver.js) baja con q:
// la trazada ondula más y frena un poco antes.
export function mandos(q) {
  q = clamp(q, 0, 1);
  // (habilidad 0,99 como mucho: a 1 justo, el más potente se queda rozando una barrera en Ca n'Espinós – Centre)
  if (q <= 0.5) { const t = q / 0.5; return { plan: 1 - 0.16 * t, gas: 1, nitro: true, habilidad: 0.99 - 0.07 * t }; }
  const t = (q - 0.5) / 0.5;
  return { plan: 0.93 - 0.17 * t, gas: 1 - 0.3 * t, nitro: false, habilidad: 0.92 - 0.14 * t };
}

// q para que la vuelta lanzada tarde `vuelta` veces la referencia (media de todos los circuitos y coches)
export function qDe(vuelta) {
  const Q = RITMOS.q, V = RITMOS.vuelta;
  if (!(vuelta > V[0])) return 0;
  for (let i = 1; i < V.length; i++) if (vuelta <= V[i]) return Q[i - 1] + (Q[i] - Q[i - 1]) * (vuelta - V[i - 1]) / Math.max(1e-6, V[i] - V[i - 1]);
  return 1;
}

// La goma: según lo lejos que vaya un rival del jugador (gap, metros de carrera; + delante) afloja o aprieta un
// poco, para que las carreras vayan apretadas. Delante, desde `desde` metros afloja hasta `espera` (125 m más allá);
// detrás de 35 m en adelante aprieta hasta `aprieta` (a 185 m), sin pasar nunca de su trazada a tope (driver.js).
// Medido con tools/test/dificultad.mjs carreras: el mismo jugador acaba un puesto o más atrás en cada nivel.
export function goma(nv, gap) {
  if (gap > nv.desde) return -nv.espera * clamp((gap - nv.desde) / 125, 0, 1);
  if (gap < -35) return nv.aprieta * clamp((-gap - 35) / 150, 0, 1);
  return 0;
}
