// Los recorridos, juntos por el sitio donde están: al elegir circuito sale una tarjeta por barrio y, dentro, sus
// recorridos, cada uno con lo que es (ui/menus.js). Uno que une dos barrios está en los dos. Van de más corto a más largo.
// tools/test/zonas.mjs comprueba que no falte ninguno de circuitos.json.
export const TIPOS = {
  sprint: { nombre: 'Sprint', que: 'Vuelta corta', explica: 'Una vuelta corta, sin salir del barrio. Se dan varias.' },
  circuito: { nombre: 'Circuito', que: 'Vuelta larga', explica: 'Una vuelta larga, que acaba donde empieza.' },
  tramo: { nombre: 'Tramo', que: 'De un punto a otro', explica: 'De un sitio a otro, sin volver: una sola pasada.' },
};
export const tipoDe = (c) => TIPOS[c.tipo] || TIPOS.sprint;

const ZONAS = [
  { id: 'centre', nombre: 'Centre', texto: 'El casco antiguo: la Rambla entre plátanos y calles estrechas.', rutas: ['centre', 'centre-barceloneta', 'canespinos-centre'] },
  { id: 'barceloneta', nombre: 'La Barceloneta', texto: 'Junto a la riera, con las carreteras del sur al lado.', rutas: ['barceloneta', 'centre-barceloneta', 'barceloneta-bobiles', 'cantries-barceloneta'] },
  { id: 'bobiles', nombre: 'Les Bòbiles', texto: 'Avenidas rápidas y horquillas para volver.', rutas: ['bobiles', 'bobiles-diagonal', 'barceloneta-bobiles'] },
  { id: 'diagonal', nombre: 'Diagonal', texto: 'La avenida de punta a punta y la curva larga del General Moragues.', rutas: ['diagonal', 'bobiles-diagonal'] },
  { id: 'colomeres', nombre: 'Les Colomeres', texto: 'La cuadrícula del barrio: rectas cortas y esquinas de noventa grados.', rutas: ['colomeres', 'colomeres-perebori'] },
  { id: 'ausiasmarch', nombre: 'Ausiàs March', texto: 'La recta de Joan Carles I entre dos rotondas.', rutas: ['ausiasmarch', 'ausiasmarch-angelaroca'] },
  { id: 'angelaroca', nombre: 'Àngela Roca', texto: 'Calles de barrio y un trozo de carretera.', rutas: ['angelaroca', 'ausiasmarch-angelaroca'] },
  { id: 'cantintorer', nombre: 'Can Tintorer', texto: 'La Riera de Sant Llorenç a fondo.', rutas: ['cantintorer', 'tintorer-tries'] },
  { id: 'cantries', nombre: 'Can Tries', texto: 'Las calles de los ríos, subiendo junto a la riera.', rutas: ['cantries', 'tintorer-tries', 'cantries-barceloneta'] },
  { id: 'muntanya', nombre: 'La muntanya', texto: "Ca n'Espinós y Bruguers: cuestas, pinos y curvas de carretera.", rutas: ['canespinos', 'bruguers', 'canespinos-centre'] },
  { id: 'mar', nombre: 'Gavà Mar', texto: 'Los pinos y la playa, y la avenida que lleva hasta allí.', rutas: ['gavamar', 'avmar'] },
  { id: 'gava', nombre: 'Gran Premi de Gavà', texto: 'La vuelta entera a la ciudad.', rutas: ['gava'] },
];

// Las zonas que tienen algo de esta lista de circuitos: [{ id, nombre, texto, rutas: [circuito…] }]. Un circuito que no
// esté en ninguna sale solo. null si todos son del mismo tipo: no hay nada que explicar y van en una sola tira.
export function zonasDe(lista) {
  if (new Set(lista.map((c) => c.tipo)).size < 2) return null;
  const sueltos = new Set(lista), por = new Map(lista.map((c) => [c.id, c]));
  const zs = ZONAS.map((z) => ({ ...z, rutas: z.rutas.map((id) => por.get(id)).filter(Boolean) })).filter((z) => z.rutas.length);
  for (const z of zs) for (const c of z.rutas) sueltos.delete(c);
  for (const c of sueltos) zs.push({ id: c.id, nombre: c.nombre, texto: c.descripcion, rutas: [c] });
  return zs;
}
