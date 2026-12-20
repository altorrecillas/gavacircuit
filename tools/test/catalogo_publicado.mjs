// ¿Con qué circuitos valida las vueltas el servidor publicado? Desde fuera no se ve: /api/salud solo da cuántos hay.
// Para cada circuito envía a /api/tiempo una vuelta imposible, que empieza 150 m al lado de la puerta de salida. El
// servidor la rechaza en la primera muestra («la vuelta empieza a X m de la salida») antes de tocar la base de datos
// (server/src/index.js: un envío no válido no llega a D1), así que no guarda nada ni cuenta para el límite de envíos.
// La X depende de dónde está y cuánto mide la puerta de salida en su copia de circuitos.json: se compara con la que
// darían el catálogo actual y el de una versión anterior (REF, por defecto la 0.15.0).
// El servidor solo atiende envíos de las webs de ORIGENES (server/wrangler.jsonc): va con la del juego en local,
// http://localhost:8140, que está en esa lista (otra con ORIGEN=...).
//   node tools/test/catalogo_publicado.mjs [url del servidor] [REF=5f98e32]
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { prepararCircuitos } from '../../server/src/circuitos.js';
import { validarEnvio, LIMITES } from '../../server/src/validar.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const base = (process.argv[2] || 'https://gavacircuit.servidor-multijugador.workers.dev').replace(/\/$/, '');
const ref = process.argv[3] || '5f98e32';
const actual = prepararCircuitos(JSON.parse(fs.readFileSync(path.join(ROOT, 'src/game/data/circuitos.json'), 'utf8')));
const viejo = prepararCircuitos(JSON.parse(execSync(`git show ${ref}:src/game/data/circuitos.json`, { cwd: ROOT })));

// una vuelta de 5 s con todas las muestras en el mismo punto
function envio(id, sectores, x, z) {
  const ms = LIMITES.MS_MIN, n = ms / LIMITES.PERIODO + 1;
  const b = new Uint8Array(16 + n * 16), v = new DataView(b.buffer);
  v.setUint32(0, 0x47434631, false); v.setUint16(4, 1, true); v.setUint16(6, LIMITES.PERIODO, true);
  v.setUint32(8, n, true); v.setUint32(12, ms, true);
  for (let i = 0; i < n; i++) { v.setInt32(16 + i * 16, Math.round(x * 1000), true); v.setInt32(20 + i * 16, Math.round(z * 1000), true); }
  const s = Array.from({ length: sectores }, (_, k) => Math.floor(ms / sectores) + (k < ms % sectores ? 1 : 0));
  return {
    circuito: id, coche: 'urbano', nombre: 'Sonda', jugador: '00000000-0000-4000-8000-000000000000',
    clave: 'sonda-no-es-una-vuelta', ms, sectores: s, version: 'sonda', fantasma: Buffer.from(b).toString('base64'),
  };
}

const cuenta = { actual: 0, ref: 0, otro: 0, igual: 0 };
for (const c of actual.lista) {
  const g = c.controles[0], o = viejo.porId.get(c.id);
  // 150 m al lado del centro de la salida, por la línea de la puerta (perpendicular a la marcha)
  const x = g.x - g.dz * 150, z = g.z + g.dx * 150;
  const cuerpo = envio(c.id, c.sectores, x, z);
  const espera = validarEnvio(cuerpo, actual, Date.now()), esperaRef = o ? validarEnvio(cuerpo, viejo, Date.now()) : null;
  if (espera.ok || esperaRef?.ok || espera.error !== 'fantasma_salida') throw new Error(`${c.id}: la sonda no es imposible (${espera.error})`);
  const r = await fetch(base + '/api/tiempo', { method: 'POST', headers: { 'content-type': 'application/json', origin: process.env.ORIGEN || 'http://localhost:8140' }, body: JSON.stringify(cuerpo) });
  const j = await r.json().catch(() => ({}));
  if (j.ok || r.status < 400) throw new Error(`${c.id}: el servidor ha admitido la sonda (${r.status})`);
  const dice = j.detalle || j.error;
  const cual = dice === espera.detalle && dice === esperaRef?.detalle ? 'igual' : dice === espera.detalle ? 'actual' : dice === esperaRef?.detalle ? 'ref' : 'otro';
  cuenta[cual]++;
  console.log(c.id.padEnd(24), { igual: 'los dos catálogos dan lo mismo', actual: 'catálogo actual', ref: `catálogo de ${ref}`, otro: 'NINGUNO' }[cual].padEnd(31), '·', dice);
}
console.log(`\n${base}: ${cuenta.actual} circuitos con el catálogo actual, ${cuenta.ref} con el de ${ref}, ${cuenta.otro} con otro, ${cuenta.igual} sin diferencia`);
console.log(cuenta.ref || cuenta.otro ? 'EL SERVIDOR NO TIENE LOS CIRCUITOS ACTUALES' : cuenta.actual ? 'el servidor tiene los circuitos actuales' : 'no se puede saber');
