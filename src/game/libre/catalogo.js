// Gavà abierta · lo que se sabe sin el mapa (sin three.js ni DOM: lo usan el juego y los menús): las salidas, la
// densidad del tráfico, las pruebas repartidas por la ciudad y sus marcas en el perfil del piloto.
import { perfil } from '../perfil.js';

export const LIBRE_INFO = { id: 'libre', nombre: 'Gavà abierta', lugar: 'Toda la ciudad' };
// dónde se empieza (el carril más cercano a cada punto)
export const SALIDAS = {
  catalunya: { nombre: 'Plaça de Catalunya', sub: 'El centro, junto a la rambla', x: -1222, z: -1905 },
  rambla: { nombre: 'Rambla de Pompeu Fabra', sub: 'Entre Mercagavà y las Mines', x: -1254, z: -2062 },
  estacio: { nombre: 'Estació de Gavà', sub: 'Al otro lado de las vías', x: -560, z: -1250 },
  mar: { nombre: 'Gavà Mar', sub: 'La playa y las avenidas largas', x: 150, z: 2600 },
};
// tráfico: cuántos coches respecto a los del nivel de calidad (world/traffic.js: TRAFFIC_TIERS)
export const DENSIDADES = { no: 0, poco: 0.55, normal: 1, mucho: 1.45 };
export const NOMBRE_DENSIDAD = { no: 'Sin tráfico', poco: 'Poco', normal: 'Normal', mucho: 'Hora punta' };

// ---------------------------------------------------------------- las pruebas
//   ruta:    de desde a hasta, por las calles que se quiera (la guía enseña la más rápida)
//   derrape: una rotonda (centro y radio): al entrar, una tanda de 45 s
//   radar:   un radar fijo en una recta de a hacia b (mide en los dos sentidos)
export const PRUEBAS = [
  { id: 'mar', tipo: 'ruta', nombre: 'De la plaça al mar', desde: [-1222, -1905], hasta: [197, 2713], destino: 'La Vela · Gavà Mar' },
  { id: 'mercats', tipo: 'ruta', nombre: 'Ruta de los mercados', desde: [-1228, -2011], hasta: [-947, -1517], destino: 'Mercat del Centre' },
  { id: 'mines', tipo: 'ruta', nombre: 'De Les Bòbiles a las Mines', desde: [-1742, -1456], hasta: [-1409, -2049], destino: 'Parc Arqueològic Mines de Gavà' },
  { id: 'estacio', tipo: 'ruta', nombre: 'Sant Pere – Estació', desde: [-1140, -1329], hasta: [-549, -1272], destino: 'Estació de Gavà' },
  { id: 'hospital', tipo: 'ruta', nombre: 'Urgencias', desde: [-1144, -1100], hasta: [-198, -2325], destino: 'Hospital de Sant Llorenç' },
  { id: 'calamot', tipo: 'ruta', nombre: 'Subida al Calamot', desde: [-1060, -1691], hasta: [-1410, -744], destino: 'Parc del Calamot' },
  { id: 'd-esglesia', tipo: 'derrape', nombre: "Rotonda de l'Església", x: -1140, z: -1290, r: 33 },
  { id: 'd-mar', tipo: 'derrape', nombre: "Rotonda de l'Avinguda del Mar", x: -193, z: 23, r: 28 },
  { id: 'd-autopista', tipo: 'derrape', nombre: 'Gran rotonda de la autopista', x: -2500, z: 1066, r: 78 },
  { id: 'r-mar', tipo: 'radar', nombre: 'Avinguda del Mar', a: [168, 1255], b: [-82, 401] },
  { id: 'r-europa', tipo: 'radar', nombre: "Avinguda d'Europa", a: [571, 2417], b: [1326, 2330] },
  { id: 'r-autovia', tipo: 'radar', nombre: 'Autovia de Castelldefels', a: [-552, 2459], b: [1901, 2188] },
  { id: 'r-autopista', tipo: 'radar', nombre: 'Autopista Pau Casals', a: [-1405, 467], b: [-2445, 1371] },
  { id: 'r-colomeres', tipo: 'radar', nombre: 'Carrer de les Colomeres', a: [-1543, -1951], b: [-1298, -1251] },
];
export const NOMBRE_TIPO = { ruta: 'Punta a punta', derrape: 'Zona de derrape', radar: 'Radar' };
// dónde está cada una, sin el mapa (la salida, el centro de la rotonda o el radar)
export const sitioDe = (d) => (d.desde ? { x: d.desde[0], z: d.desde[1] } : d.a ? { x: d.a[0] + (d.b[0] - d.a[0]) * 0.72, z: d.a[1] + (d.b[1] - d.a[1]) * 0.72 } : { x: d.x, z: d.z });

// las marcas de la conducción libre, dentro del perfil (perfil.d.libre[id] = { v, medalla, coche, fecha, veces })
export const marcasLibre = {
  todas() { const d = perfil.d; if (!d.libre || typeof d.libre !== 'object') d.libre = {}; return d.libre; },
  de(id) { return this.todas()[id] || null; },
  // mayor: más es mejor (puntos, km/h); si no, menos es mejor (ms)
  pon(id, v, medalla, coche, mayor) {
    const T = this.todas(), a = T[id] || null, antes = a ? a.v : 0;
    const record = !a || (mayor ? v > a.v : v < a.v);
    T[id] = { v: record ? v : a.v, medalla: Math.max(a ? a.medalla || 0 : 0, medalla), coche: record ? coche : a.coche, fecha: record ? Date.now() : a.fecha, veces: (a ? a.veces || 0 : 0) + 1 };
    return { record, antes, medallaAntes: a ? a.medalla || 0 : 0 };
  },
  oros() { return Object.values(this.todas()).filter((x) => (x.medalla || 0) >= 3).length; },
  hechas() { return Object.keys(this.todas()).length; },
};
// medalla por umbrales [0, bronce, plata, oro, platino]; mayor: más es mejor
export function medallaDe(v, umbrales, mayor) {
  let m = 0;
  for (let i = 1; i < umbrales.length; i++) if (umbrales[i] && (mayor ? v >= umbrales[i] : v <= umbrales[i])) m = i;
  return m;
}
