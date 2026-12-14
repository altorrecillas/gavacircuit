// Plano de una zona con los barrios de Gavà marcados (nodos place=neighbourhood de OSM, en coordenadas del juego) y,
// si se piden, los circuitos encima. Sirve para decidir por dónde pasa el circuito de cada barrio.
//   node tools/circuitos/barrios.mjs salida.jpg x0 z0 x1 z1 [escala px/m = 1] [id de circuito ...]
import fs from 'node:fs';
import path from 'node:path';
import { dibuja } from './dibuja.mjs';
import { ROOT } from './red.mjs';
export const BARRIOS = [
  ['Centre', -864, -1408], ['Barceloneta', -640, -1557], ['Àngela Roca', -1009, -1135], ['Can Serra Balet', -1254, -973],
  ['Ausiàs March', -1478, -1181], ['Can Ribes', -1752, -948], ['Diagonal', -1611, -1498], ['Santa Teresa', -1717, -1735],
  ['Les Colomeres', -1846, -1908], ['Can Pere Bori', -1289, -1856], ['Can Tintorer', -1597, -2125], ['Can Tries', -2294, -2423],
  ['Les Bòbiles', -2036, -1438], ["Ca n'Espinós", -3234, -1600], ['La Sentiu', -3926, -1058], ['Bruguers', -4211, -2648],
  ['Mas Bruguers', -4062, -2422], ['Gavà Mar', 123, 2602],
  // de Viladecans (al otro lado del término): no son de Gavà
  ['(Viladecans) Can Palmer', -1036, -2179], ['(Viladecans) Can Guardiola', -1389, -2449], ['(Viladecans) Can Sellarès', -655, -1912], ["(Viladecans) l'Alba-rosa", -1089, -2720],
];
if (process.argv[1] && process.argv[1].endsWith('barrios.mjs')) {
  const [out, x0, z0, x1, z1, esc = '1', ...ids] = process.argv.slice(2);
  const pistas = ids.map((id) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/game/data/pistas', id + '.json'), 'utf8')));
  await dibuja(out, [+x0, +z0, +x1, +z1], +esc, { pistas, marcas: BARRIOS.map(([n, x, z]) => [x, z, n]) });
  console.log(out);
}
