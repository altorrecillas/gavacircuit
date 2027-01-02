// Los modelos de los coches, tal como los recibe el juego: viajan comprimidos (tools/modelos/comprime.mjs) y, al abrirlos
// con el three.js y el descompresor del juego, tienen que salir números con coma en metros, sin intercalar y sin escalas
// en los nodos. De eso dependen los daños (sombreadores en metros), las piezas que se sueltan y las cabinas.
//   node --import ./tools/test/three-hook.mjs tools/test/modelos.mjs
import fs from 'node:fs';
import zlib from 'node:zlib';
globalThis.self = globalThis;
globalThis.ProgressEvent ||= class extends Event { constructor(t, o) { super(t); Object.assign(this, o); } };      // (three lo usa al descargar)
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');
let fallos = 0;
const di = (ok, t) => { console.log((ok ? '  bien  ' : '  FALLA ') + t); if (!ok) fallos++; };
const IDS = ['urbano', 'rambla', 'garraf', 'marina'];
// fichero, lo que puede viajar como mucho (MB, con el gzip de la web), lo que mide un coche como mucho (m) y sus piezas
const MODELOS = [
  ['racecars', 2.1, 2.5, IDS.flatMap((c) => ['body_lod0', 'body_lod1', 'wheel_lod0', 'wheel_lod1', 'caliper_lod0'].map((p) => `rc_${c}_${p}`))],
  ['racecars_int', 1.6, 2.5, IDS.flatMap((c) => [`rc_${c}_int`, `rc_${c}_int_wheel`])],
  ['cars', 0.4, 3.5, ['city', 'hatch', 'sedan', 'suv', 'van'].flatMap((t) => [0, 1, 2].map((l) => `car_${t}_lod${l}`))],
];
for (const [f, tope, largo, nombres] of MODELOS) {
  const b = fs.readFileSync(`assets/models/${f}.min.glb`), viaja = zlib.gzipSync(b, { level: 6 }).length / 1e6;
  const t0 = performance.now();
  const gltf = await new Promise((ok, ko) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '', ok, ko));
  const ms = performance.now() - t0, hay = new Set(), mal = new Set();
  let mallas = 0, lejos = 0, peor = 0, rejilla = 0;
  gltf.scene.traverse((o) => {
    hay.add(o.name);
    if (Math.abs(o.scale.x - 1) + Math.abs(o.scale.y - 1) + Math.abs(o.scale.z - 1) > 1e-6) mal.add(o.name + ' con escala');
    if (!o.isMesh) return;
    mallas++;
    const A = o.geometry.attributes;
    for (const k in A) {
      if (A[k].isInterleavedBufferAttribute) mal.add(k + ' intercalado');
      if (k !== 'color' && !(A[k].array instanceof Float32Array)) mal.add(k + ' no es Float32Array');
    }
    const P = A.position.array, N = A.normal.array;
    for (let i = 0; i < P.length; i++) { lejos = Math.max(lejos, Math.abs(P[i])); if (!Number.isFinite(P[i]) || P[i] * 16384 % 1) rejilla++; }
    for (let i = 0; i < N.length; i += 3) peor = Math.max(peor, Math.abs(Math.hypot(N[i], N[i + 1], N[i + 2]) - 1));
  });
  console.log(`${f}.min: ${(b.length / 1e6).toFixed(2)} MB, viajan ${viaja.toFixed(2)}; abierto en ${ms.toFixed(0)} ms, ${mallas} mallas`);
  di(gltf.parser.json.extensionsRequired?.includes('EXT_meshopt_compression') && viaja < tope, `comprimido, y viaja menos de ${tope} MB`);
  di(nombres.every((n) => hay.has(n)), 'están todas las piezas: ' + (nombres.filter((n) => !hay.has(n)).join(' ') || nombres.length));
  di(!mal.size, 'números con coma, sin intercalar y sin escalas' + (mal.size ? ': ' + [...mal].join(', ') : ''));
  di(lejos > 1 && lejos < largo && !rejilla, `en metros (hasta ${lejos.toFixed(2)}) y sobre la rejilla`);
  di(peor < 0.002, `normales de largo 1 (se apartan ${peor.toFixed(5)})`);
}
// los de antes siguen en la web, sin comprimir y con su nombre: los piden las versiones viejas guardadas en los teléfonos
const sinCompr = MODELOS.filter(([f]) => { const b = fs.readFileSync(`assets/models/${f}.glb`); return !/EXT_meshopt/.test(b.toString('latin1', 20, 20 + b.readUInt32LE(12))); });
di(sinCompr.length === 3, 'los tres de antes siguen en su sitio, sin comprimir, para quien tenga la 0.27 guardada');
// quien abra un modelo de coche sin pasar por core/gltf.js se queda sin descompresor
const sueltos = ['src/game', 'src/world'].flatMap((d) => fs.readdirSync(d, { recursive: true }).map((f) => d + '/' + f)).filter((f) => f.endsWith('.js') && f !== 'src/world/props.js' && /new GLTFLoader/.test(fs.readFileSync(f, 'utf8')));
di(!sueltos.length, 'todos los coches se abren con core/gltf.js' + (sueltos.length ? ': ' + sueltos.join(' ') : ''));
// si el fichero de los aparcados y el tráfico no se puede abrir, cajas de su tamaño: el juego abre igual (unos 3 segundos)
{
  const { loadCarScene, TYPE_DIMS } = await import('../../src/world/carScene.js'), pide = globalThis.fetch, avisa = console.warn, pedidos = [];
  globalThis.fetch = async (u) => { pedidos.push(String(u.url || u)); return new Response('<html>no es un modelo</html>', { status: 200 }); };
  console.warn = () => {};
  const s = await loadCarScene('http://x/assets/models/cars.glb').catch((e) => e); globalThis.fetch = pide; console.warn = avisa;
  const mallas = s.children || [], cabe = mallas.every((m, i) => { m.geometry.computeBoundingBox(); const b = m.geometry.boundingBox, d = TYPE_DIMS[i / 3 | 0]; return Math.abs(b.max.x - b.min.x - d[0]) < 1e-3 && Math.abs(b.max.z - b.min.z - d[1]) < 1e-3 && Math.abs(b.max.y - d[2]) < 1e-3; });
  di(mallas.length === 15 && cabe, `con un fichero estropeado salen ${mallas.length} cajas del tamaño de los coches`);
  di(pedidos.length === 3 && pedidos.every((u) => u.endsWith('/cars.min.glb')), `y se ha pedido tres veces el comprimido (${pedidos.length})`);
}
console.log(fallos + ' fallos');
process.exit(fallos ? 1 : 0);
