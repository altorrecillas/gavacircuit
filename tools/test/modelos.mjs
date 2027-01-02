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
const abiertos = {}, mallasDe = (escena, nombre) => { const r = []; escena.getObjectByName(nombre).traverse((o) => { if (o.isMesh) r.push(o); }); return r; };
for (const [f, tope, largo, nombres] of MODELOS) {
  const b = fs.readFileSync(`assets/models/${f}.min.glb`), viaja = zlib.gzipSync(b, { level: 6 }).length / 1e6;
  const t0 = performance.now();
  const gltf = await new Promise((ok, ko) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '', ok, ko));
  const ms = performance.now() - t0, hay = new Set(), mal = new Set();
  abiertos[f] = gltf.scene;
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
const carroceria = abiertos.racecars, habitaculo = abiertos.racecars_int;
// las cajas con las que se sueltan paragolpes, capó, alerón y retrovisores (PIEZAS, en carModel.js) son medidas a mano: al
// rehacer un coche hay que volver a medirlas. Dentro de cada una, un buen puñado de triángulos de los que se van con esa
// pieza (MASCARA y, en el capó, los que miran hacia arriba); un alerón puede ser cuatro. En la de un retrovisor, además,
// nada que no se vaya con él, salvo la puerta y su cristal: si no, el espejo se queda flotando. Y las luces sin partir
// (medio faro se quedaría en el aire; un 2 % pasa: el borde de algún aro)
{
  const { piezasDe, MASCARA, TIPO_BIT } = await import('../../src/game/carModel.js'), { CARS } = await import('../../src/game/cars.js');
  const malas = []; let cuenta = 0;
  for (const spec of CARS) {
    const mallas = mallasDe(carroceria, `rc_${spec.id}_body_lod0`);
    for (const z of piezasDe(spec)) {
      if (!z || !z.min) continue;
      let enteros = 0, luces = 0; const quedan = new Set();
      for (const o of mallas) {
        const P = o.geometry.attributes.position, N = o.geometry.attributes.normal, I = o.geometry.index, n = o.material.name;
        const luz = /light|led|indicator/.test(n), va = (MASCARA[n] || 0) & TIPO_BIT[z.tipo];
        for (let i = 0; i < I.count; i += 3) {
          let k = 0, ny = 0;
          for (let j = 0; j < 3; j++) { const v = I.getX(i + j), x = P.getX(v), y = P.getY(v), w = P.getZ(v); ny += N.getY(v) / 3; if (x >= z.min[0] && x <= z.max[0] && y >= z.min[1] && y <= z.max[1] && w >= z.min[2] && w <= z.max[2]) k++; }
          if (k === 3) { if (va && ny >= z.ny) enteros++; else if (z.tipo === 2 && !va && !/^(paint|glass|frit)$/.test(n)) quedan.add(n); } else if (k && luz && z.tipo === 0) luces++;
        }
      }
      cuenta++;
      if (enteros < (z.tipo === 3 ? 4 : 60) || luces > enteros * 0.02 || quedan.size) malas.push(`${spec.id} ${z.nombre}: ${enteros} se van, ${luces} de luces partidos${quedan.size ? ', y se queda ' + [...quedan].join(' ') : ''}`);
    }
  }
  di(!malas.length, `las ${cuenta} piezas que se sueltan están en su caja` + (malas.length ? ': ' + malas.join(' · ') : ''));
}
// el habitáculo fino (calidad alta) se dibuja también con las cámaras de fuera: nada suyo puede asomar por la carrocería.
// Se mira el del Urbano, que se rehízo en la 0.29 y asomaba por los montantes, por encima de los pasos de rueda (ahí la chapa
// está abierta y lo tapa la rueda). Cada vértice, contra lo ancho que es el coche a su altura y lo
// alto que es en su sitio
{
  const PASO = 0.02, celda = (a, b) => Math.floor(a / PASO) * 10000 + Math.floor(b / PASO);
  const tope = (mallas, a, b, c) => {              // (a, b) → hasta dónde llega la chapa en c, hacia el lado que se pida
    const T = new Map();
    for (const o of mallas) {
      const P = o.geometry.attributes.position.array, I = o.geometry.index.array;
      for (let i = 0; i < I.length; i += 3) {
        const v = [I[i] * 3, I[i + 1] * 3, I[i + 2] * 3], A = v.map((q) => P[q + a]), B = v.map((q) => P[q + b]), C = v.map((q) => P[q + c]);
        for (let x = Math.min(...A); x < Math.max(...A) + PASO; x += PASO) for (let y = Math.min(...B); y < Math.max(...B) + PASO; y += PASO) { const k = celda(x, y); if (!T.has(k)) T.set(k, []); T.get(k).push([A, B, C]); }
      }
    }
    return (p, q, s) => {
      let m = -Infinity;
      for (const [A, B, C] of T.get(celda(p, q)) || []) {
        const d = (B[1] - B[2]) * (A[0] - A[2]) + (A[2] - A[1]) * (B[0] - B[2]); if (Math.abs(d) < 1e-12) continue;
        const u = ((B[1] - B[2]) * (p - A[2]) + (A[2] - A[1]) * (q - B[2])) / d, v = ((B[2] - B[0]) * (p - A[2]) + (A[0] - A[2]) * (q - B[2])) / d;
        if (u > -1e-4 && v > -1e-4 && u + v < 1.0001) m = Math.max(m, s * (u * C[0] + v * C[1] + (1 - u - v) * C[2]));
      }
      return m;
    };
  };
  const chapa = mallasDe(carroceria, 'rc_urbano_body_lod0'), lado = tope(chapa, 0, 1, 2), alto = tope(chapa, 0, 2, 1);
  let n = 0, peor = 0, donde = '';
  for (const o of mallasDe(habitaculo, 'rc_urbano_int')) {
    const P = o.geometry.attributes.position.array;
    for (let i = 0; i < P.length; i += 3) {
      const [x, y, z] = [P[i], P[i + 1], P[i + 2]], s = z < 0 ? -1 : 1; if (y < 0.67) continue;
      n++; const d = Math.max(s * z - lado(x, y, s), y - alto(x, z, 1));
      if (d > peor) { peor = d; donde = `${o.material.name} en ${x.toFixed(2)} ${y.toFixed(2)} ${z.toFixed(2)}`; }
    }
  }
  di(n > 5000 && peor < 0.004, `el habitáculo del Urbano cabe en su carrocería (${n} vértices)` + (peor < 0.004 ? '' : `: asoma ${(peor * 100).toFixed(1)} cm, ${donde}`));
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
