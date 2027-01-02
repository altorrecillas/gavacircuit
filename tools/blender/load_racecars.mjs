// Loads assets/models/racecars.min.glb with the game's own three.js and GLTFLoader (vendor/three) in Node and
// repeats what src/game/carModel.js looks for: the 16 objects by name, the extras in userData, the wheel
// axle along Z, normals present, no UVs, single-sided materials, identity transforms.
//
//   node tools/blender/load_racecars.mjs [path/to/file.glb]
//
// Exit code 0 if the file loads and every check holds. (check_racecars.py reads the same file without three.)
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const file = process.argv[2] || root + 'assets/models/racecars.min.glb';
globalThis.self = globalThis;
registerHooks({                                   // the import map of index.html
  resolve(spec, ctx, next) {
    if (spec === 'three') return { url: pathToFileURL(root + 'vendor/three/build/three.module.js').href, shortCircuit: true };
    if (spec.startsWith('three/addons/')) return { url: pathToFileURL(root + 'vendor/three/jsm/' + spec.slice(13)).href, shortCircuit: true };
    return next(spec, ctx);
  },
});
const THREE = await import('three');
const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
const { MeshoptDecoder } = await import('three/addons/libs/meshopt_decoder.module.js');

const buf = readFileSync(file);
const gltf = await new Promise((ok, ko) => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), '', ok, ko));
const cars = {};
gltf.scene.traverse((o) => {
  const m = /^rc_([a-z0-9]+)_(body|wheel)_lod(\d)$/.exec(o.name);          // the same test as carModel.js
  if (!m) return;
  const e = cars[m[1]] ||= { body: [], wheel: [], extras: null };
  e[m[2]][+m[3]] = o;
  if (m[2] === 'body' && m[3] === '0') e.extras = o.userData;
});

const bad = [];
const check = (ok, msg) => { if (!ok) bad.push(msg); };
const ids = ['urbano', 'rambla', 'garraf', 'marina'];
check(ids.every((i) => cars[i]) && Object.keys(cars).length === 4, 'cars found: ' + Object.keys(cars).join(' '));
for (const id of ids) {
  const e = cars[id];
  if (!e) continue;
  const x = e.extras || {};
  for (const k of ['L', 'W', 'H', 'wheelbase', 'track_f', 'track_r', 'wheel_r', 'wheel_w', 'wheels', 'headlights', 'taillights', 'exhausts']) check(k in x, `${id}: extras.${k} missing`);
  console.log(`${id}: L ${x.L} W ${x.W} H ${x.H} wheelbase ${x.wheelbase} tracks ${x.track_f}/${x.track_r} wheel r ${x.wheel_r} w ${x.wheel_w}`);
  for (const kind of ['body', 'wheel']) for (const lod of [0, 1]) {
    const o = e[kind][lod];
    check(!!o, `${id}: ${kind} lod${lod} missing`);
    if (!o) continue;
    let tris = 0, meshes = 0;
    const mats = new Set();
    o.traverse((q) => {
      if (!q.isMesh) return;
      meshes++;
      tris += q.geometry.index.count / 3;
      mats.add(q.material.name);
      check(!!q.geometry.attributes.normal, `${o.name}: a mesh without normals`);
      check(!q.geometry.attributes.uv && !q.geometry.attributes.color, `${o.name}: UVs or vertex colours`);
      check(q.material.side === THREE.FrontSide, `${o.name}: ${q.material.name} is double-sided`);
    });
    const b = new THREE.Box3().setFromObject(o);
    check(o.position.length() < 1e-6 && Math.abs(o.rotation.x) + Math.abs(o.rotation.y) + Math.abs(o.rotation.z) < 1e-6, `${o.name}: transformed`);
    if (kind === 'wheel' && x.wheel_r) {           // axle along Z, centred on the hub
      check(Math.abs(b.max.x - x.wheel_r) < 2e-3 && Math.abs(b.max.y - x.wheel_r) < 2e-3 && Math.abs(b.min.y + x.wheel_r) < 2e-3, `${o.name}: radius`);
      check(Math.abs(b.max.z - b.min.z - x.wheel_w) < 4e-3, `${o.name}: width`);
    }
    console.log(`  ${kind} lod${lod}: ${o.type}, ${meshes} meshes (${[...mats].length} materials), ${tris} tris, `
      + `x ${b.min.x.toFixed(3)}..${b.max.x.toFixed(3)}  y ${b.min.y.toFixed(3)}..${b.max.y.toFixed(3)}  z ${b.min.z.toFixed(3)}..${b.max.z.toFixed(3)}`);
  }
}
if (bad.length) { console.log('\nFAILED\n  - ' + bad.join('\n  - ')); process.exit(1); }
console.log('\nOK');
