// El volante con teclas o botones (todo o nada): gira poco a poco, más despacio cuanto más rápido se va, y vuelve solo.
// Empieza suave y acelera: un toque corto corrige la trazada en una recta y mantener la tecla lleva el volante a fondo en
// unas dos décimas. Lo usan el juego (game/input.js) y las pruebas de giro (tools/test/giro.mjs, tools/test/toque.mjs).
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// (recorridos por segundo, de 0 = recto a 1 = a fondo) gira: parado y con el volante recto · coge: lo que se añade según
// va entrando · rapido: lo que se quita a 216 km/h · vuelve: al soltar · cambia: al pasar al otro lado
export const VOLANTE = { gira: 4.2, coge: 9, rapido: 2.4, vuelve: 12, cambia: 14 };
// st: dónde está (-1..1); tgt: hacia dónde se pulsa (-1, 0 o 1); speed: m/s; sens: la sensibilidad de los ajustes
export function rampaVolante(st, tgt, speed, sens, dt) {
  const V = VOLANTE, fast = clamp(Math.abs(speed) / 60, 0, 1), a = Math.abs(st);
  const rate = (tgt === 0 ? V.vuelve : a > 0 && Math.sign(tgt) !== Math.sign(st) ? V.cambia : V.gira + V.coge * Math.min(1, a * 1.5) - V.rapido * fast) * sens;
  return st + clamp(tgt - st, -rate * dt, rate * dt);
}
