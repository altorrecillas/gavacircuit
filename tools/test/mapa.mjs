// El mapa real cargado en Node (sin navegador): relieve, choques y suelo, para probar física, circuitos e IA.
//   import { cargarMapa } from './mapa.mjs';  const { terrain, statics, ground } = await cargarMapa();
// Ejecutar con: node --import ./tools/test/three-hook.mjs <script>
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePack } from '../../src/core/gpack.js';
import { HeightField } from '../../src/world/heightfield.js';
import { extractStatics } from '../../src/world/collision.js';
import { openCrossings } from '../../src/world/crossings.js';
import { findDecks, Decks } from '../../src/world/bridges.js';
import { Ground } from '../../src/world/ground.js';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const gz = (f) => { const b = zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'assets/map', f))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const pack = (f) => parsePack(gz(f));

import { despejar } from '../../src/game/despeje.js';

// todas las pistas del juego (src/game/data/pistas/*.json)
export function pistas() {
  const dir = path.join(ROOT, 'src/game/data/pistas');
  return fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
}

// despeje: como en el juego, sin los coches aparcados ni los contenedores que estorban en las pistas
export async function cargarMapa({ despeje = false } = {}) {
  const tmeta = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/map/terrain.json'), 'utf8'));
  const near = new HeightField(tmeta.near, new Uint16Array(gz('height_near.bin.gz')), tmeta.offset, tmeta.scale);
  const far = new HeightField(tmeta.far, new Uint16Array(gz('height_far.bin.gz')), tmeta.offset, tmeta.scale);
  if (tmeta.feet && near.setFeet) near.setFeet(new Float32Array(gz('feet.bin.gz')));
  const terrain = { near, far, heightAt: (x, z) => (near.contains(x, z) ? near.sample(x, z) : far.sample(x, z)) };
  const packs = { bpack: pack('buildings.bin.gz'), wpack: pack('walls.bin.gz'), cpack: pack('cars.bin.gz'), ppack: pack('props.bin.gz'), tpack: pack('trees.bin.gz'), vpack: pack('vectors.bin.gz'), spack: pack('sidewalks.bin.gz') };
  if (despeje) despejar(packs.cpack, packs.ppack, pistas().flatMap((p) => p.despeje || []));
  openCrossings(packs.wpack, packs.vpack);
  const statics = extractStatics(packs, terrain.heightAt);
  const decks = new Decks(findDecks(packs.vpack, terrain.heightAt).filter((d) => d.cls <= 9));   // como en el juego: sin pasarelas
  const ground = new Ground(terrain, statics, decks);
  return { terrain, statics, ground, packs, decks };
}

// como al empezar una sesión del juego: los puentes de la pista pasan a ser suelo y sus pretiles y las vallas de la
// pista, obstáculos. Llamar cada vez que se cambia de pista.
export function ponPista(track, statics, ground) {
  const D = ground.decks;
  if (D) D.along(track.d.linea, 4);
  statics.extra = track.barrierSegs((x, z) => ground.height(x, z)).concat(D ? D.rails().map((r) => ({ x0: r[0], z0: r[1], x1: r[2], z1: r[3], kind: 5, y0: r[4] - 0.6, y1: r[4] + r[5] })) : []);
}
