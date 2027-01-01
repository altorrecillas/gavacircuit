// La tabla de sitios del menú de circuitos (src/game/zonas.js) contra circuitos.json: que no falte ni sobre ningún
// recorrido, que cada sitio empiece por el suyo y que los modos que solo corren algunos se queden con los que les valen.
//   node tools/test/zonas.mjs
import fs from 'node:fs';
import { zonasDe, TIPOS } from '../../src/game/zonas.js';
const circuitos = JSON.parse(fs.readFileSync(new URL('../../src/game/data/circuitos.json', import.meta.url))).circuitos;
let mal = 0;
const ok = (b, t) => { if (!b) mal++; console.log((b ? 'ok    ' : 'FALLA ') + t); };
const zs = zonasDe(circuitos);
const veces = new Map(circuitos.map((c) => [c.id, 0]));
for (const z of zs) for (const c of z.rutas) veces.set(c.id, veces.get(c.id) + 1);
const faltan = [...veces].filter(([, n]) => !n).map(([id]) => id);
ok(!faltan.length, `los ${circuitos.length} recorridos salen en algún sitio` + (faltan.length ? ': falta ' + faltan.join(', ') : ''));
ok(zs.length === 12, `${zs.length} sitios: ${zs.map((z) => z.nombre + ' ' + z.rutas.length).join(' · ')}`);      // (13 si uno nuevo no está en la tabla: saldría suelto)
ok([...veces.values()].every((n) => n <= 2), 'ninguno en más de dos sitios');
ok(zs.every((z) => z.rutas.length <= 4 && new Set(z.rutas).size === z.rutas.length), 'cuatro como mucho en cada uno, sin repetir');
ok(zs.every((z) => z.nombre && z.texto && z.rutas[0].id), 'todos con nombre y texto');
ok(zs.filter((z) => z.rutas.length > 1).every((z) => new Set(z.rutas.map((c) => c.tipo)).size > 1), 'donde hay que elegir, hay más de un tipo');
ok(circuitos.every((c) => TIPOS[c.tipo]), 'todos los tipos tienen su explicación');
const sin = zonasDe(circuitos.filter((c) => c.cerrado));
ok(sin.every((z) => z.rutas.length && z.rutas.every((c) => c.cerrado)), `solo los que dan la vuelta (eliminación): ${sin.length} sitios, ninguno vacío`);
ok(zonasDe(circuitos.filter((c) => c.tipo === 'tramo')) === null, 'si todos son tramos (punta a punta), no hay sitios: una sola tira');
const nuevo = zonasDe([...circuitos, { id: 'nuevo', nombre: 'Nuevo', tipo: 'sprint', descripcion: 'x' }]);
ok(nuevo.at(-1).rutas[0].id === 'nuevo', 'uno que no esté en la tabla sale solo, al final');
console.log(`${mal} fallos`); process.exit(mal ? 1 : 0);
