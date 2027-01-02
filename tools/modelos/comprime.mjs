// Comprime un modelo .glb para que viaje en mucho menos (los coches del juego: de 10,7 a 3,4 MB) sin que el juego note la
// diferencia: lo que recibe son los mismos números con coma, en metros, con los mismos nombres, piezas y materiales.
//
//   cd tools/modelos && npm install --ignore-scripts --no-bin-links     (la primera vez; --no-bin-links: el disco es exFAT)
//   node tools/modelos/comprime.mjs <entrada.glb> <salida.glb> [--ordena]
//   node tools/modelos/comprime.mjs --abre <comprimido.glb> <salida.glb>      (sin comprimir, para check_racecars.py)
//   node tools/modelos/comprime.mjs --compara <original.glb> <comprimido.glb> (lo mismo que se comprueba al comprimir)
//
// Cómo: glTF Transform lee el modelo, lo escribe limpio y, al final, vuelve a leer lo comprimido con su propio
// descompresor para compararlo con el original. Los vértices se redondean a una rejilla y se empaquetan con meshopt
// (EXT_meshopt_compression, filtro EXPONENTIAL); el juego lo abre con vendor/three/jsm/libs/meshopt_decoder.module.js
// (src/core/gltf.js).
//
// Por qué no el «quantize» de siempre (enteros de 16 bits y la medida en una escala del nodo): los sombreadores de los
// daños, las cajas de las piezas que se sueltan y las cabinas trabajan con la posición del vértice en metros. La rejilla
// es la misma para todas las piezas (y no una por pieza, como hace meshopt por su cuenta): dos piezas que comparten un
// borde redondean igual y no se abre una rendija entre ellas.
//
// El comprimido lleva otro nombre (coche.glb → coche.min.glb) y el original se queda donde estaba, sin tocar: una versión
// del juego guardada en un teléfono pide el fichero por su nombre y lo que recibe es el de la web de hoy. Si con el nombre
// de siempre le llegara uno comprimido, su código no sabría abrirlo y se quedaría en la pantalla de carga.
//
// --ordena pone los triángulos y los vértices en el orden que mejor se comprime (y que menos trabajo da a la gráfica).
// Solo para lo opaco: los coches del juego no lo llevan, porque los fantasmas se dibujan transparentes y ahí el orden se ve.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { NodeIO, VertexLayout } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer';

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready]);
const EXT = 'EXT_meshopt_compression';
// la rejilla, 2^-n: posición 0,06 mm (se mueve 0,03 como mucho en cada eje), normal 0,03 grados, textura 1/8192
const REJILLA = { POSITION: 14, NORMAL: 10, TEXCOORD_0: 13 };
const N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const TIPOS = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const io = () => new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const mb = (n) => (n / 1e6).toFixed(2).replace('.', ',') + ' MB';
const gz = (b) => zlib.gzipSync(b, { level: 6 }).length;
const error = (t) => { console.error('ERROR: ' + t); process.exit(1); };

function redondea(doc) {
  const hechos = new Set();
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const s of p.listSemantics()) {
    const a = p.getAttribute(s);
    if (hechos.has(a) || a.getComponentType() !== 5126) continue;
    if (!(s in REJILLA)) error(`atributo ${s} sin rejilla`);
    hechos.add(a);
    const g = 2 ** REJILLA[s], v = a.getArray();
    // (+ 0: sin ceros negativos, que el filtro no guarda)
    a.setArray(v.map((x) => Math.round(x * g) / g + 0));
  }
}

function ordena(doc) {
  const veces = new Map();
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) for (const a of [p.getIndices(), ...p.listAttributes()]) veces.set(a, (veces.get(a) || 0) + 1);
  for (const m of doc.getRoot().listMeshes()) for (const p of m.listPrimitives()) {
    const I = p.getIndices(), A = p.listAttributes();
    if ([I, ...A].some((a) => veces.get(a) > 1)) continue;                   // (compartido con otra pieza: se queda como está)
    const idx = new Uint32Array(I.getArray()), [pone, n] = MeshoptEncoder.reorderMesh(idx, true, true);
    for (const a of A) {
      const v = a.getArray(), k = a.getElementSize(), o = new v.constructor(n * k);
      for (let i = 0; i < pone.length; i++) if (pone[i] !== 0xffffffff) for (let c = 0; c < k; c++) o[pone[i] * k + c] = v[i * k + c];
      a.setArray(o);
    }
    I.setArray(n > 65535 ? idx : new Uint16Array(idx));
  }
}

const parte = (glb) => { const b = Buffer.from(glb), l = b.readUInt32LE(12); return { json: JSON.parse(b.subarray(20, 20 + l)), bin: b.subarray(28 + l) }; };
// un .glb sin comprimir, con sus datos juntos por clase y comprimidos
function empaqueta(glb) {
  const { json, bin } = parte(glb), clase = new Map(), grupos = new Map();
  for (const m of json.meshes) for (const p of m.primitives) {
    if ((p.mode ?? 4) !== 4) error('solo triángulos');
    for (const [s, a] of Object.entries(p.attributes)) clase.set(a, s);
    clase.set(p.indices, 'INDICES');
  }
  json.accessors.forEach((A, i) => {
    const V = json.bufferViews[A.bufferView], T = TIPOS[A.componentType], n = N[A.type], s = clase.get(i);
    if (!s || !T || V.byteStride && V.byteStride !== n * T.BYTES_PER_ELEMENT || A.sparse) error('dato que no se sabe comprimir: ' + JSON.stringify(A));
    const o = bin.byteOffset + (V.byteOffset || 0) + (A.byteOffset || 0), datos = new T(bin.buffer.slice(o, o + A.count * n * T.BYTES_PER_ELEMENT));
    let crudo = new Uint8Array(datos.buffer), filtro;
    if (T === Float32Array) {                                                // exponente (8 bits) y mantisa (24): el de la rejilla para todos
      const g = REJILLA[s], q = new Int32Array(datos.length);
      for (let k = 0; k < q.length; k++) { const e = Math.round(datos[k] * 2 ** g); if (Math.abs(e) >= 2 ** 23) error('fuera de la rejilla'); q[k] = (-g << 24) | (e & 0xffffff); }
      crudo = new Uint8Array(q.buffer); filtro = 'EXPONENTIAL';
    }
    const paso = crudo.length / A.count, k = s + ':' + paso + ':' + A.componentType;
    if (s !== 'INDICES' && paso % 4) error('paso que no es múltiplo de 4');
    if (!grupos.has(k)) grupos.set(k, { s, paso, filtro, trozos: [], n: 0, bytes: 0 });
    const G = grupos.get(k);
    A.bufferView = [...grupos.keys()].indexOf(k); A.byteOffset = G.bytes;
    G.trozos.push(crudo); G.n += A.count; G.bytes += crudo.length;
  });
  const trozos = []; let pos = 0, libre = 0;
  json.bufferViews = [...grupos.values()].map((G) => {
    const ind = G.s === 'INDICES', mode = ind ? 'TRIANGLES' : 'ATTRIBUTES';
    const c = Buffer.from(MeshoptEncoder.encodeGltfBuffer(new Uint8Array(Buffer.concat(G.trozos)), G.n, G.paso, mode, 0)), relleno = Buffer.alloc((4 - c.length % 4) % 4);
    const v = { buffer: 1, byteOffset: libre, byteLength: G.bytes, target: ind ? 34963 : 34962, ...(ind ? {} : { byteStride: G.paso }),
      extensions: { [EXT]: { buffer: 0, byteOffset: pos, byteLength: c.length, byteStride: G.paso, count: G.n, mode, ...(G.filtro ? { filter: G.filtro } : {}) } } };
    trozos.push(c, relleno); pos += c.length + relleno.length; libre += Math.ceil(G.bytes / 4) * 4;
    return v;
  });
  json.buffers = [{ byteLength: pos }, { byteLength: libre, extensions: { [EXT]: { fallback: true } } }];
  for (const k of ['extensionsUsed', 'extensionsRequired']) json[k] = [...new Set([...(json[k] || []), EXT])];
  const J = Buffer.from(JSON.stringify(json)), j = Buffer.concat([J, Buffer.alloc((4 - J.length % 4) % 4, 32)]), cab = Buffer.alloc(20), cb = Buffer.alloc(8);
  cab.write('glTF', 0); cab.writeUInt32LE(2, 4); cab.writeUInt32LE(28 + j.length + pos, 8); cab.writeUInt32LE(j.length, 12); cab.write('JSON', 16);
  cb.writeUInt32LE(pos, 0); cb.write('BIN\0', 4);
  return Buffer.concat([cab, j, cb, ...trozos]);
}

// ¿es el mismo modelo? Nombres, extras, sitio de cada nodo, materiales y, triángulo a triángulo, posición, normal, textura
// y color de sus tres esquinas. Con los triángulos en otro orden (--ordena) se emparejan por su contenido redondeado
function compara(A, B) {
  const fallos = [], max = { POSITION: 0, NORMAL: 0, TEXCOORD_0: 0, COLOR_0: 0 }, di = (t) => fallos.push(t);
  const ficha = (d) => d.getRoot().listNodes().map((n) => JSON.stringify([n.getName(), n.getTranslation(), n.getRotation(), n.getScale(), n.getExtras(), n.listChildren().map((c) => c.getName()), n.getMesh() && n.getMesh().listPrimitives().map((p) => [p.getMaterial().getName(), p.listSemantics().slice().sort(), p.getIndices().getCount()])]));
  const mats = (d) => d.getRoot().listMaterials().map((m) => JSON.stringify([m.getName(), m.getBaseColorFactor(), m.getMetallicFactor(), m.getRoughnessFactor(), m.getEmissiveFactor(), m.getAlphaMode(), m.getDoubleSided(), m.getExtras()]));
  const fa = ficha(A), fb = ficha(B), ma = mats(A).sort(), mb_ = mats(B).sort();
  if (fa.join() !== fb.join()) di('nodos, extras o piezas distintos');
  if (ma.join() !== mb_.join()) di('materiales distintos');
  let tri = 0, movidos = 0;
  const na = A.getRoot().listNodes(), nb = B.getRoot().listNodes();
  for (let i = 0; i < na.length && !fallos.length; i++) {
    if (!na[i].getMesh()) continue;
    const pa = na[i].getMesh().listPrimitives(), pb = nb[i].getMesh().listPrimitives();
    for (let q = 0; q < pa.length; q++) {
      const sem = pa[q].listSemantics().slice().sort(), ia = pa[q].getIndices().getArray(), ib = pb[q].getIndices().getArray();
      const da = sem.map((s) => pa[q].getAttribute(s)), db = sem.map((s) => pb[q].getAttribute(s));
      // la esquina c del triángulo t, con todos sus datos, sobre la rejilla (para emparejar)
      const esquina = (I, D, k) => sem.map((s, e) => { const v = D[e].getElement(I[k], []); return v.map((x) => Math.round(x * (s in REJILLA ? 2 ** REJILLA[s] : 65535))).join(','); }).join(';');
      const giro = (I, D, t) => { const c = [0, 1, 2].map((k) => esquina(I, D, t * 3 + k)); let m = 0; for (let k = 1; k < 3; k++) if (c[k] + c[(k + 1) % 3] + c[(k + 2) % 3] < c[m] + c[(m + 1) % 3] + c[(m + 2) % 3]) m = k; return [m, c[m] + '|' + c[(m + 1) % 3] + '|' + c[(m + 2) % 3]]; };
      const donde = new Map();
      for (let t = 0; t < ib.length / 3; t++) { const [m, k] = giro(ib, db, t); if (!donde.has(k)) donde.set(k, []); donde.get(k).push([t, m]); }
      for (const l of donde.values()) l.reverse();
      for (let t = 0; t < ia.length / 3; t++) {
        const [m, k] = giro(ia, da, t), l = donde.get(k);
        if (!l || !l.length) { di(`${na[i].getName()} / ${pa[q].getMaterial().getName()}: falta el triángulo ${t}`); break; }
        const [u, w] = l.pop(); tri++; if (u !== t) movidos++;
        for (let c = 0; c < 3; c++) sem.forEach((s, e) => {
          const x = da[e].getElement(ia[t * 3 + (m + c) % 3], []), y = db[e].getElement(ib[u * 3 + (w + c) % 3], []);
          const d = Math.hypot(...x.map((v, h) => v - y[h])); if (!(d <= max[s])) max[s] = d;
        });
      }
    }
  }
  const tope = { POSITION: 0.000054, NORMAL: 0.00086, TEXCOORD_0: 0.000088, COLOR_0: 0 };       // media rejilla en cada eje
  for (const s in tope) if (!(max[s] <= tope[s])) di(`${s} se aparta ${max[s]}`);
  return { fallos, tri, movidos, max };
}
function informe(r) {
  console.log(`  ${r.tri} triángulos iguales (${r.movidos} en otro sitio de la lista) · se apartan como mucho ${(r.max.POSITION * 1000).toFixed(3)} mm, ${(r.max.NORMAL * 180 / Math.PI).toFixed(3)}° y ${r.max.TEXCOORD_0.toFixed(6)} de textura`);
  for (const f of r.fallos) console.log('  FALLA ' + f);
  if (r.fallos.length) process.exit(1);
}

const op = process.argv.slice(2).filter((a) => a.startsWith('--')), [de, a] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
if (!de || !a || op.some((o) => !['--ordena', '--abre', '--compara'].includes(o))) error('uso: comprime.mjs [--ordena | --abre | --compara] entrada.glb salida.glb');
const leido = fs.readFileSync(de);
// lo que esta herramienta no sabe guardar: mejor no escribir nada que perderlo sin decirlo (la comparación tampoco lo vería)
{
  const { json } = parte(leido), raras = (json.extensionsUsed || []).filter((e) => e !== EXT);
  if (raras.length) error('extensiones que se perderían: ' + raras.join(', '));
  if ((json.images || []).length) error('lleva texturas dentro, y aquí solo se comprimen mallas');
  if ((json.animations || []).length || (json.skins || []).length) error('lleva animaciones o esqueleto, y aquí solo se comprimen mallas');
}
if (op.includes('--abre')) {
  const doc = await io().readBinary(leido);
  for (const e of doc.getRoot().listExtensionsUsed()) if (e.extensionName === EXT) e.dispose();
  fs.writeFileSync(a, await io().writeBinary(doc));
  console.log(`${path.basename(de)} → ${path.basename(a)}: ${mb(leido.length)} → ${mb(fs.statSync(a).size)}, sin comprimir`);
} else if (op.includes('--compara')) informe(compara(await io().readBinary(leido), await io().readBinary(fs.readFileSync(a))));
else {
  const original = await io().readBinary(leido), doc = await io().readBinary(leido);
  if (doc.getRoot().listExtensionsUsed().some((e) => e.extensionName === EXT)) error('ya está comprimido');
  redondea(doc);
  if (op.includes('--ordena')) ordena(doc);
  const sale = empaqueta(await io().writeBinary(doc)), r = compara(original, await io().readBinary(sale));
  console.log(`${path.basename(de)}: ${mb(leido.length)} (viajan ${mb(gz(leido))}) → ${mb(sale.length)} (viajan ${mb(gz(sale))})`);
  informe(r);                                                                // (si algo no cuadra, no se escribe nada)
  fs.writeFileSync(a, sale);
}
