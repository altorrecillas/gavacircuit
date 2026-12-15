// Las marcas de los modos, dentro del perfil del piloto (game/perfil.js, «gavacircuit.perfil» › modos), por circuito:
//   derrape[c]      { puntos, coche, medalla, combo, fecha }          la mejor puntuación y la mejor medalla
//   radares[c]      { suma, coche, fecha, radar: [km/h…] }            la mejor suma y la mejor velocidad de cada radar
//   punta[c]        { ms, coche, fecha, ganadas, puesto }             el mejor tiempo de la ruta
//   eliminacion[c]  { puesto, ganadas, fecha }                        el mejor puesto
// (la primera vez en un circuito se apunta aunque sea con 0 puntos, sin tiempo o sin pasar ningún radar.)
// Sin DOM: lo usan las pantallas (ui/modos.js) y las sesiones (game/modos/sesion*.js). Guarda quien cierra la sesión.
import { perfil } from '../perfil.js';

const raiz = () => { const d = perfil.d; if (!d.modos || typeof d.modos !== 'object') d.modos = {}; return d.modos; };
const tabla = (m) => { const r = raiz(); if (!r[m] || typeof r[m] !== 'object') r[m] = {}; return r[m]; };

export const marcas = {
  de(modo, c) { const t = raiz()[modo]; return (t && t[c]) || null; },
  todas(modo) { return raiz()[modo] || {}; },
  derrape(c, { puntos, coche, medalla = 0, combo = 1 }) {
    const t = tabla('derrape'), a = t[c] || null, antes = a ? a.puntos : 0, record = puntos > antes;
    const medallaAntes = a ? a.medalla || 0 : 0;
    t[c] = { puntos: Math.max(antes, puntos), coche: record || !a ? coche : a.coche, medalla: Math.max(medallaAntes, medalla), combo: Math.max(a ? a.combo || 1 : 1, combo), fecha: record || !a ? Date.now() : a.fecha };
    return { record, antes, medalla, medallaAntes, nueva: medalla > medallaAntes };
  },
  radares(c, { suma, coche, mejores }) {
    const t = tabla('radares'), a = t[c] || null, antes = a ? a.suma : 0, record = suma > antes;
    const prev = (a && Array.isArray(a.radar)) ? a.radar : [];
    const radar = mejores.map((v, i) => Math.max(prev[i] || 0, v || 0));
    t[c] = { suma: Math.max(antes, suma), coche: record || !a ? coche : a.coche, fecha: record || !a ? Date.now() : a.fecha, radar };
    return { record, antes, radarAntes: prev, radar };
  },
  punta(c, { ms, puesto, coche }) {
    const t = tabla('punta'), a = t[c] || null, antes = a ? a.ms : 0, record = ms > 0 && (!antes || ms < antes);
    t[c] = { ms: record ? ms : antes, coche: record || !a ? coche : a.coche, fecha: record || !a ? Date.now() : a.fecha, ganadas: (a ? a.ganadas || 0 : 0) + (puesto === 1 ? 1 : 0), puesto: Math.min(a && a.puesto ? a.puesto : 99, puesto || 99) };
    return { record, antes };
  },
  eliminacion(c, { puesto }) {
    const t = tabla('eliminacion'), a = t[c] || null, antes = a ? a.puesto : 0;
    t[c] = { puesto: Math.min(antes || 99, puesto || 99), ganadas: (a ? a.ganadas || 0 : 0) + (puesto === 1 ? 1 : 0), fecha: Date.now() };
    return { record: !antes || puesto < antes, antes };
  },
  // las medallas de derrape por circuito (para los logros y la página del piloto)
  medallasDerrape(min = 1) { return Object.values(raiz().derrape || {}).filter((x) => (x.medalla || 0) >= min).length; },
  rutasGanadas() { return Object.values(raiz().punta || {}).filter((x) => x.ganadas > 0).length; },
};
