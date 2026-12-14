// El mundo: el mapa de Gavà (motor de Gavá City, copiado por tools/sync_mapa.sh en src/core, src/world y src/render)
// montado para el juego. Carga los paquetes, construye relieve, edificios, calles, árboles, coches aparcados,
// mobiliario, cielo y luz, y antes de entregar los paquetes al motor guarda lo que la física necesita de ellos
// (plantas de edificios, muros, coches aparcados, farolas, troncos: world/collision.js, parte del motor del mapa).
import * as THREE from 'three';
import { fetchGz, loadPack } from '../core/gpack.js';
import { Terrain } from '../world/terrain.js';
import { AutoExposure } from '../render/exposure.js';
import { Buildings } from '../world/buildings.js';
import { Atmosphere } from '../world/sky.js';
import { Water } from '../world/water.js';
import { Streets } from '../world/streets.js';
import { Trees, treeUniforms } from '../world/trees.js';
import { Cars } from '../world/cars.js';
import { Props } from '../world/props.js';
import { Landmarks, excludeWalls } from '../world/landmarks.js';
import { facadeUniforms } from '../world/buildingMaterials.js';
import { SSAO, withSSAO } from '../render/ssao.js';
import { releaseOnLoss } from '../render/contextLoss.js';
import { GroundDetail } from '../world/groundDetail.js';
import { Grass } from '../world/grass.js';
import { Q } from '../core/quality.js';
import { ORTHO_BASE } from './config.js';
import { extractStatics } from '../world/collision.js';
import { openCrossings } from '../world/crossings.js';
import { findDecks, Decks } from '../world/bridges.js';
import { despejar } from './despeje.js';

const texLoader = new THREE.TextureLoader();

export async function createWorld({ renderer, scene, camera, params, onProgress = () => {}, sun = [9, 262], despeje = null }) {
  const loadTex = (url, srgb = true) => new Promise((res, rej) => texLoader.load(url, (t) => {
    t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.needsUpdate = true; res(t);
  }, undefined, rej));

  onProgress(0.02, 'Modelo del terreno · IGN y LiDAR del ICGC', 'Relieve');
  const tmeta = await (await fetch('assets/map/terrain.json')).json();
  const [nearBuf, farBuf] = await Promise.all([fetchGz('assets/map/height_near.bin.gz'), fetchGz('assets/map/height_far.bin.gz')]);
  onProgress(0.1, 'Imagen aérea · ICGC', 'Ortofoto');
  const [groundTex, farTex, splatTex] = await Promise.all([loadTex('assets/map/ground.webp'), loadTex('assets/map/far.webp'), loadTex('assets/map/splat.webp', false)]);
  onProgress(0.18, 'Plantas y alturas · Catastro', 'Edificios');
  const [bpack, vpack, spack] = await Promise.all([loadPack('assets/map/buildings.bin.gz'), loadPack('assets/map/vectors.bin.gz'), loadPack('assets/map/sidewalks.bin.gz')]);
  onProgress(0.26, 'Árboles, coches aparcados y mobiliario', 'Calles');
  const [tpack, cpack, ppack, wpack, mpack, opack] = await Promise.all([loadPack('assets/map/trees.bin.gz'), loadPack('assets/map/cars.bin.gz'),
    loadPack('assets/map/props.bin.gz'), loadPack('assets/map/walls.bin.gz'), loadPack('assets/map/marks.bin.gz').catch(() => null), loadPack('assets/map/omarks.bin.gz').catch(() => null)]);
  const feetArr = tmeta.feet ? new Float32Array(await fetchGz('assets/map/feet.bin.gz')) : null;

  const terrain = new Terrain(tmeta, new Uint16Array(nearBuf), new Uint16Array(farBuf), feetArr);
  terrain.build({ groundTex, groundInfo: [-3500, -4000, 7000, 8000], farTex, farInfo: [-12000, -12000, 24000, 24000] });
  terrain.uniforms.splatMap.value = splatTex;
  let groundDetail = null;
  if (params.has('hi') ? params.get('hi') !== '0' : Q.hi) {
    try {
      groundDetail = new GroundDetail(renderer, await (await fetch('assets/map/ortho_hi/index.json')).json(), ORTHO_BASE);
      terrain.uniforms.hiMap.value = groundDetail.atlas; terrain.uniforms.hiSlots.value = groundDetail.slots; terrain.uniforms.hiOn.value = 1;
    } catch (e) { console.warn('sin ortofoto de detalle', e); }
  }
  scene.add(terrain.group);

  const atmo = new Atmosphere(renderer, scene, { shadowSize: Q.shadowSize, shadowRange: Q.shadowRange, elevation: sun[0], azimuth: sun[1] });
  const autoExp = new AutoExposure(renderer, { enabled: params.get('ae') !== '0' });
  const water = new Water(terrain);
  scene.add(water.mesh);

  // lo que la física necesita, antes de que el motor se quede los paquetes (los edificios pasan a su worker)
  // calles cerradas al tráfico: fuera los coches aparcados y los contenedores que estorban en las pistas
  const quitados = despeje && despeje.length ? despejar(cpack, ppack, despeje) : { cars: 0, props: 0 };
  openCrossings(wpack, vpack);      // sin los quitamiedos de los puentes atravesados en la calle que cruzan (antes de choques y calles)
  const statics = extractStatics({ bpack, wpack, cpack, ppack, tpack, vpack, spack }, (x, z) => terrain.heightAt(x, z));
  // los tableros de los puentes (el relieve del mapa tiene un hueco bajo cada uno): cada pista marca los suyos
  // (solo los de calles con tráfico: las pasarelas de peatones no son pista)
  const decks = new Decks(findDecks(vpack, (x, z) => terrain.heightAt(x, z)).filter((d) => d.cls <= 9));

  const buildings = new Buildings(bpack);
  await buildings.init();
  scene.add(buildings.group);
  excludeWalls(wpack);
  const streets = new Streets(terrain.near, spack, vpack, wpack, mpack, opack);
  await streets.init();
  scene.add(streets.group);
  const grass = (params.has('grass') ? params.get('grass') !== '0' : Q.grass) ? new Grass(renderer, terrain) : null;
  if (grass) scene.add(grass.mesh);
  const trees = new Trees(tpack, terrain);
  trees.build(renderer);
  scene.add(trees.group);
  const cars = new Cars(cpack, terrain);
  await cars.load('assets/models/cars.glb');
  scene.add(cars.group);
  const props = new Props(ppack, terrain);
  await props.load('assets/models/props.glb');
  scene.add(props.group);
  const landmarks = new Landmarks(terrain);
  scene.add(landmarks.group);

  const noAO = new Set([buildings.barsMat, streets.fenceMat, water.material, atmo.sky.material]);
  const aoMats = new Set([buildings.facadeMat, buildings.roofMat, buildings.balcMat, streets.mat, streets.markMat, streets.wallMat, terrain.material]);
  for (const g of [cars.group, props.group]) g.traverse((o) => {
    const m = o.material;
    if (o.isMesh && m && !Array.isArray(m) && m.isMeshStandardMaterial && !(m.alphaTest > 0) && !m.transparent) aoMats.add(m);
  });
  for (const m of aoMats) if (!noAO.has(m)) withSSAO(m);
  const ssao = new SSAO(renderer, scene, camera, {
    enabled: params.has('ao') ? params.get('ao') !== '0' : Q.ssao,
    exclude: [trees.group], excludeMaterials: [...noAO],
  });

  // pérdida del contexto WebGL: como en Gavá City (src/render/contextLoss.js)
  let ctxLost = false;
  const canvas = renderer.domElement;
  canvas.addEventListener('webglcontextlost', () => { ctxLost = true; console.warn('WebGL context lost'); releaseOnLoss(scene); });
  canvas.addEventListener('webglcontextrestored', () => { ctxLost = false; buildings.rebuildLost(); streets.rebuildLost(); });

  const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
  const world = {
    terrain, buildings, streets, trees, cars, props, landmarks, atmo, autoExp, ssao, groundDetail, grass, water, statics, quitados, decks,
    // el suelo: el relieve o, encima, el tablero del puente por el que pasa la pista
    heightAt: (x, z) => { const h = terrain.heightAt(x, z); if (decks.anySolid) { const d = decks.solidAt(x, z); if (d > h) return d; } return h; },
    request(x, z) { buildings.requestAll(x, z); streets.requestAll(x, z); },
    // listo para jugar alrededor de (x, z): construidas las manzanas y calles a menos de r metros
    readyAround(x, z, r = 300) {
      const c = buildings.meta.chunk, cc = buildings.pack.arrays.chunkCount;
      for (let id = 0; id < c.nx * c.nz; id++) if (cc[id] && buildings._dist(id, x, z) < r && !buildings.chunks.has(id)) return false;
      const k = streets.sw.meta.chunk;
      for (let id = 0; id < k.nx * k.nz; id++) if (streets._dist(id, x, z) < r && !streets.chunks.has(id)) return false;
      return true;
    },
    // un material nuevo (coches del juego) que debe recibir la oclusión ambiental como el resto
    addAO(m) { withSSAO(m); },
    setSun(elev, azim) { atmo.setSun(elev, azim); },
    update(cam, dt, t, look) {
      terrain.update(cam);
      if (groundDetail) groundDetail.update(cam.position.x, cam.position.z);
      if (grass) grass.update(cam, t);
      water.update(t);
      trees.update(cam);
      buildings.update(cam);
      streets.update(cam);
      cars.update(cam);
      props.update(cam);
      landmarks.update(cam);
      treeUniforms.uTime.value = t;
      treeUniforms.uSunDir.value.copy(atmo.sunDir);
      treeUniforms.uSunCol.value.copy(atmo.sun.color).multiplyScalar(atmo.sun.intensity);
      facadeUniforms.uTime.value = t;
      facadeUniforms.uSunDir.value.copy(atmo.sunDir);
      // las sombras se centran en lo que se mira: el coche, o un punto por delante de la cámara
      if (look) focus.copy(look);
      else { cam.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); focus.copy(cam.position).addScaledVector(fwd, 40); focus.y = terrain.heightAt(focus.x, focus.z); }
      atmo.update(focus);
      renderer.toneMappingExposure = atmo.exposure * autoExp.scale;
    },
    // post: el posproceso del juego (game/post.js), si lo hay; stats: llamadas y triángulos de la escena
    post: null, stats: { calls: 0, triangles: 0 },
    render(dt) {
      if (ctxLost) return;
      if (!ssao.render()) {
        const p = world.post && world.post.enabled ? world.post : null;
        if (p) renderer.setRenderTarget(p.target());
        renderer.render(scene, camera);
        world.stats.calls = renderer.info.render.calls; world.stats.triangles = renderer.info.render.triangles;
        if (p) p.finish();
      }
      autoExp.update(dt);
    },
    get ctxLost() { return ctxLost; },
  };
  return world;
}
