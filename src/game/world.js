// El mundo: el mapa de Gavà (motor de Gavá City, copiado por tools/sync_mapa.sh en src/core, src/world y src/render)
// montado para el juego. Carga los paquetes, construye relieve, edificios, calles, árboles, coches aparcados,
// mobiliario, cielo y luz, y antes de entregar los paquetes al motor guarda lo que la física necesita de ellos
// (plantas de edificios, muros, coches aparcados, farolas, troncos: world/collision.js, parte del motor del mapa).
import { uploadsPending } from '../world/gpuOnly.js';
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
import { extractTownMap } from '../world/townMap.js';
import { openCrossings } from '../world/crossings.js';
import { findDecks, Decks } from '../world/bridges.js';
import { despejar } from './despeje.js';
import { Weather } from '../world/weather.js';

const texLoader = new THREE.TextureLoader();

export async function createWorld({ renderer, scene, camera, params, onProgress = () => {}, sun = [9, 262], despeje = null }) {
  const ajusta = (t, srgb) => { t.flipY = false; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = renderer.capabilities.getMaxAnisotropy(); t.needsUpdate = true; return t; };
  const loadTex = (url, srgb = true) => new Promise((res, rej) => texLoader.load(url, (t) => res(ajusta(t, srgb)), undefined, rej));
  // Las dos imágenes grandes del suelo (3500×4000) se descomprimen fuera del hilo principal (createImageBitmap). Con
  // TextureLoader la descompresión iba dentro de la subida a la gráfica y congelaba la pantalla de carga (2 s con el
  // procesador de un móvil, la mayor parte de la espera). En cuanto están en la gráfica se suelta la copia
  // descomprimida (112 MB que si no se quedarían en la memoria del teléfono) y queda en su lugar un píxel del color
  // medio; si se pierde el contexto WebGL, al recuperarlo se vuelve a pedir la imagen (de la caché) y mientras llega el
  // suelo va de ese color. Sin createImageBitmap, como antes.
  const decodifica = async (url, srgb) => {
    const blob = await (await fetch(url)).blob();
    try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: srgb ? 'default' : 'none' }); }
    catch (_) { return createImageBitmap(blob); }        // (navegador que no admite esas opciones)
  };
  const loadBig = async (url, srgb = true, medio = [0, 0, 0, 255]) => {
    if (typeof createImageBitmap !== 'function' || typeof ImageData !== 'function') return loadTex(url, srgb);
    let bmp;
    try { bmp = await decodifica(url, srgb); } catch (e) { return loadTex(url, srgb); }
    const t = ajusta(new THREE.Texture(bmp), srgb), pixel = new ImageData(new Uint8ClampedArray(medio), 1, 1);
    const suelta = () => { const b = t.image; if (b && b.close) { t.image = pixel; b.close(); } };
    t.onUpdate = suelta;
    renderer.domElement.addEventListener('webglcontextrestored', () => {
      if (t.image !== pixel) return;                       // aún no se había subido: three la sube con lo que tiene
      // Al llegar la imagen, dispose: mientras tanto el píxel habrá ocupado en la gráfica un hueco de 1×1 y la imagen
      // entera necesita uno a su medida. Antes se quita el oyente de 'dispose' que dejó la parte de three del contexto
      // muerto (el mismo problema que render/contextLoss.js con las geometrías): borraría un objeto que ya no existe
      // («delete: object does not belong to this context»). En este momento, recién recuperado, es el único que hay.
      if (t._listeners && t._listeners.dispose) t._listeners.dispose.length = 0;
      decodifica(url, srgb).then((b) => { t.dispose(); t.image = b; t.needsUpdate = true; }).catch(() => {});
    });
    return t;
  };

  onProgress(0.02, 'Modelo del terreno · IGN y LiDAR del ICGC', 'Relieve');
  const tmeta = await (await fetch('assets/map/terrain.json')).json();
  const [nearBuf, farBuf] = await Promise.all([fetchGz('assets/map/height_near.bin.gz'), fetchGz('assets/map/height_far.bin.gz')]);
  onProgress(0.1, 'Imagen aérea · ICGC', 'Ortofoto');
  const [groundTex, farTex, splatTex] = await Promise.all([loadBig('assets/map/ground.webp', true, [92, 90, 80, 255]), loadTex('assets/map/far.webp'), loadBig('assets/map/splat.webp', false)]);
  onProgress(0.18, 'Plantas y alturas · Catastro', 'Edificios');
  const [bpack, vpack, spack] = await Promise.all([loadPack('assets/map/buildings.bin.gz'), loadPack('assets/map/vectors.bin.gz'), loadPack('assets/map/sidewalks.bin.gz')]);
  onProgress(0.26, 'Árboles, coches aparcados y mobiliario', 'Calles');
  const [tpack, cpack, ppack, wpack, mpack, opack] = await Promise.all([loadPack('assets/map/trees.bin.gz'), loadPack('assets/map/cars.bin.gz'),
    loadPack('assets/map/props.bin.gz'), loadPack('assets/map/walls.bin.gz'), loadPack('assets/map/marks.bin.gz').catch(() => null), loadPack('assets/map/omarks.bin.gz').catch(() => null)]);
  const feetArr = tmeta.feet ? new Float32Array(await fetchGz('assets/map/feet.bin.gz')) : null;
  // De aquí al final todo es trabajo del hilo principal, por pasos de 0,2 a 1,5 s con el procesador de un móvil: entre
  // paso y paso se deja dibujar un fotograma, para que la pantalla de carga avance en vez de quedarse parada
  // (tools/test/fluidez.mjs)
  const paso = (p, msg, fase) => { onProgress(p, msg, fase); return new Promise((r) => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(() => setTimeout(r, 0)) : setTimeout(r, 0))); };
  await paso(0.32, 'Relieve y suelo', 'Terreno');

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
  // las imágenes del suelo, a la gráfica ya y cada una en su paso: si no, entran todas en el primer fotograma
  // (0,5 s con el procesador de un móvil, junto con los sombreadores: world.compila)
  await paso(0.36, 'Imagen aérea a la tarjeta gráfica', 'Ortofoto');
  renderer.initTexture(groundTex);
  await paso(0.39, 'Imagen aérea a la tarjeta gráfica', 'Ortofoto');
  renderer.initTexture(splatTex); renderer.initTexture(farTex);
  await paso(0.42, 'Cielo, sol y agua', 'Luz');

  const atmo = new Atmosphere(renderer, scene, { shadowSize: Q.shadowSize, shadowRange: Q.shadowRange, elevation: sun[0], azimuth: sun[1] });
  const autoExp = new AutoExposure(renderer, { enabled: params.get('ae') !== '0' });
  const water = new Water(terrain);
  scene.add(water.mesh);

  // lo que la física necesita, antes de que el motor se quede los paquetes (los edificios pasan a su worker)
  // calles cerradas al tráfico: fuera los coches aparcados y los contenedores que estorban en las pistas
  await paso(0.5, 'Muros, vallas y obstáculos de las pistas', 'Choques');
  const quitados = despeje && despeje.length ? despejar(cpack, ppack, despeje) : { cars: 0, props: 0 };
  openCrossings(wpack, vpack);      // sin los quitamiedos de los puentes atravesados en la calle que cruzan (antes de choques y calles)
  await paso(0.56, 'Fachadas, muros y farolas para los choques', 'Choques');
  const statics = extractStatics({ bpack, wpack, cpack, ppack, tpack, vpack, spack }, (x, z) => terrain.heightAt(x, z));
  // los tableros de los puentes (el relieve del mapa tiene un hueco bajo cada uno): cada pista marca los suyos
  // (solo los de calles con tráfico: las pasarelas de peatones no son pista)
  const decks = new Decks(findDecks(vpack, (x, z) => terrain.heightAt(x, z)).filter((d) => d.cls <= 9));
  // el plano de la ciudad para el minimapa (calles, manzanas, parques, el mar), antes de que el motor se quede los paquetes
  const plan = extractTownMap({ bpack, vpack, ppack }, (x, z) => terrain.heightAt(x, z));

  await paso(0.64, 'Plantas y alturas · Catastro', 'Edificios');
  const buildings = new Buildings(bpack);
  await buildings.init();
  scene.add(buildings.group);
  excludeWalls(wpack);
  await paso(0.72, 'Aceras, marcas viales y nombres de calles', 'Calles');
  const streets = new Streets(terrain.near, spack, vpack, wpack, mpack, opack);
  await streets.init();
  scene.add(streets.group);
  const grass = (params.has('grass') ? params.get('grass') !== '0' : Q.grass) ? new Grass(renderer, terrain) : null;
  if (grass) scene.add(grass.mesh);
  await paso(0.8, 'Árboles', 'Vegetación');
  const trees = new Trees(tpack, terrain);
  trees.build(renderer);
  scene.add(trees.group);
  await paso(0.88, 'Coches aparcados y mobiliario', 'Calles');
  const cars = new Cars(cpack, terrain);
  await cars.load('assets/models/cars.glb');
  scene.add(cars.group);
  const props = new Props(ppack, terrain);
  await props.load('assets/models/props.glb');
  scene.add(props.group);
  await paso(0.95, 'Edificios singulares y luz', 'Ciudad');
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
  // el tiempo (world/weather.js): noche con farolas y ventanas, lluvia, suelo mojado. De día y en seco no hace nada
  // (game/clima.js decide qué tiempo hace). Los materiales que las piezas del mapa no enganchan solas, aquí
  const weather = new Weather(renderer, scene, { atmo, terrain, props, autoExp });
  weather.patch(water.material, { wet: false });
  weather.patchScene(scene);
  let nWx = 0;

  // pérdida del contexto WebGL: como en Gavá City (src/render/contextLoss.js)
  let ctxLost = false;
  const canvas = renderer.domElement;
  canvas.addEventListener('webglcontextlost', () => { ctxLost = true; console.warn('WebGL context lost'); releaseOnLoss(scene); });
  canvas.addEventListener('webglcontextrestored', () => { ctxLost = false; buildings.rebuildLost(); streets.rebuildLost(); });

  const focus = new THREE.Vector3(), fwd = new THREE.Vector3();
  const world = {
    terrain, buildings, streets, trees, cars, props, landmarks, atmo, autoExp, ssao, groundDetail, grass, water, statics, quitados, decks, plan, weather,
    // el suelo: el relieve o, encima, el tablero del puente por el que pasa la pista
    heightAt: (x, z) => { const h = terrain.heightAt(x, z); if (decks.anySolid) { const d = decks.solidAt(x, z); if (d > h) return d; } return h; },
    request(x, z) { buildings.requestAll(x, z); streets.requestAll(x, z); },
    // listo para jugar alrededor de (x, z): construidas las manzanas y calles a menos de r metros
    readyAround(x, z, r = 300) {
      const c = buildings.meta.chunk, cc = buildings.pack.arrays.chunkCount;
      for (let id = 0; id < c.nx * c.nz; id++) if (cc[id] && buildings._dist(id, x, z) < r && !buildings.chunks.has(id)) return false;
      const k = streets.sw.meta.chunk;
      for (let id = 0; id < k.nx * k.nz; id++) if (streets._dist(id, x, z) < r && !streets.chunks.has(id)) return false;
      // y ya a la vista: las mallas nuevas se enseñan unas pocas por fotograma (world/gpuOnly.js)
      return uploadsPending(x, z, r) === 0;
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
      if ((++nWx & 63) === 0) weather.patchScene(landmarks.group);      // (los edificios singulares se hacen al acercarse)
      weather.update(dt, cam);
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
    // Compila de antemano los sombreadores de lo que hay en la escena, en paralelo y sin parar el hilo principal
    // (KHR_parallel_shader_compile). Si no, el primer fotograma los compila todos de golpe: 1,2 s de pantalla quieta
    // con el procesador de un móvil (tools/test/fluidez.mjs). Se compilan con el mismo destino que el dibujo de
    // verdad (el búfer del posproceso: sin curva de tono ni paso a sRGB), o no servirían. Como mucho espera `ms`.
    async compila(ms = 6000) {
      if (ctxLost || typeof renderer.compileAsync !== 'function') return false;
      // y antes, las texturas de los materiales (coches, árboles, mobiliario…), unas pocas cada vez
      const texs = new Set();
      scene.traverse((o) => {
        if (!o.material) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
          for (const k in m) { const v = m[k]; if (v && v.isTexture && !v.isRenderTargetTexture) texs.add(v); }
          if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k] && m.uniforms[k].value; if (v && v.isTexture && !v.isRenderTargetTexture) texs.add(v); }
        }
      });
      let t0 = performance.now();
      for (const t of texs) {
        if (ctxLost) return false;
        if (t.image || t.isDataTexture || t.isCompressedTexture) renderer.initTexture(t);
        if (performance.now() - t0 > 40) { await new Promise((r) => setTimeout(r, 0)); t0 = performance.now(); }
      }
      const p = world.post && world.post.enabled ? world.post : null, antes = renderer.getRenderTarget();
      // lo que está oculto hasta que hace falta (lluvia, luces de noche: userData.compilar), también
      const ocultos = [];
      scene.traverse((o) => { if (!o.visible && o.userData.compilar) { o.visible = true; ocultos.push(o); } });
      const devuelve = () => { for (const o of ocultos) o.visible = false; ocultos.length = 0; };
      let prom;
      // (sin la extensión que compila en paralelo, three avisa y lo hace igual de una vez: entonces a la vez, sin aviso)
      const paralelo = renderer.extensions.has('KHR_parallel_shader_compile');
      try { renderer.setRenderTarget(p ? p.target() : null); prom = paralelo ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), Promise.resolve()); }
      catch (e) { console.warn('sin compilar de antemano:', e); devuelve(); return false; }
      finally { renderer.setRenderTarget(antes); }
      const ok = await Promise.race([prom.then(() => true), new Promise((r) => setTimeout(() => r(false), ms))]);
      // y un primer dibujo por partes (al búfer del posproceso, que no se ve): cada grupo de la escena sube su
      // geometría y termina de montar sus sombreadores en su propio paso, en vez de todo junto en el primer fotograma
      if (p && !ctxLost) {
        const partes = scene.children.filter((o) => o.visible && !o.isLight), vis = partes.map(() => true);
        for (let i = 0; i < partes.length; i++) {
          if (ctxLost) break;
          for (const o of partes) o.visible = false;
          partes[i].visible = true;
          renderer.setRenderTarget(p.target()); renderer.render(scene, camera); renderer.setRenderTarget(antes);
          await new Promise((r) => setTimeout(r, 0));
        }
        partes.forEach((o, i) => { o.visible = vis[i]; });
        renderer.setRenderTarget(p.target()); p.finish(); renderer.setRenderTarget(antes);   // (y los pases del posproceso)
      }
      devuelve();
      return ok;
    },
  };
  return world;
}
