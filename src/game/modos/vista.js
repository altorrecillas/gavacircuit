// Lo que se ve de los modos en la escena 3D: los radares de velocidad (poste, brazo con la cámara, el panel que enseña
// la velocidad al pasar y las dos rayas en el suelo) y la salida de un coche eliminado (se apaga, humea y se
// desvanece en rojo con un anillo en el suelo). Todo se monta una vez: tres llamadas de dibujo para todos los radares
// juntos, y un fantasma por modelo de coche para las eliminaciones.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CarModel } from '../carModel.js';
import { Q } from '../../core/quality.js';
import { ADITIVO } from '../../render/mezcla.js';

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _c = new THREE.Color();

// una caja de colores (por vértice) colocada con su centro en (x, y, z) y girada ang en el plano
function caja(sx, sy, sz, color, x, y, z, ang) {
  const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
  g.rotateY(-ang); g.translate(x, y, z);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  _c.setHex(color).convertSRGBToLinear();
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}
function cilindro(r, h, color, x, y, z, rx = 0, ang = 0) {
  const g = new THREE.CylinderGeometry(r, r, h, 12).toNonIndexed();
  if (rx) g.rotateX(rx);
  g.rotateY(-ang); g.translate(x, y, z);
  const n = g.attributes.position.count, col = new Float32Array(n * 3);
  _c.setHex(color).convertSRGBToLinear();
  for (let i = 0; i < n; i++) { col[i * 3] = _c.r; col[i * 3 + 1] = _c.g; col[i * 3 + 2] = _c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  return g;
}

// ---------------------------------------------------------------- radares
// El poste va a la derecha de la marcha, en la acera, con un brazo sobre el primer carril; en la punta, la cámara
// (caja ámbar con el objetivo mirando a los coches que llegan). A media altura del poste, el panel: en reposo dice qué
// radar es y su marca; al pasar, la velocidad medida (verde si mejora la marca, ámbar si no).
const FILA = 256, ANCHO = 512;
export class RadarVista {
  constructor(radares, { ground, statics, world }) {
    this.radares = radares; this.ground = ground; this.statics = statics; this.world = world;
    this.group = new THREE.Group(); this.group.name = 'radares';
    this.disposables = []; this.segs = [];
    this.flashT = 0;
    const baja = Q.tier === 'low';
    this.esc = baja ? 0.5 : 1;
    // el atlas de los paneles: una fila por radar
    const cv = this.cv = document.createElement('canvas');
    cv.width = ANCHO * this.esc; cv.height = FILA * this.esc * Math.max(1, radares.length);
    this.ctx = cv.getContext('2d');
    // la rejilla de LED, una baldosa de 8 px que se repite (una sola llamada al pintar un panel, no dos mil)
    const bal = document.createElement('canvas'); bal.width = bal.height = 8;
    const bc = bal.getContext('2d'); bc.fillStyle = 'rgba(255,255,255,.035)'; bc.fillRect(5, 5, 3, 3);
    this.led = this.ctx.createPattern(bal, 'repeat');
    const tex = this.tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    this.disposables.push(tex);
    const geos = [], paneles = [], suelo = [];
    radares.forEach((r, i) => this._uno(r, i, geos, paneles, suelo));
    if (geos.length) {
      const g = mergeGeometries(geos, false); geos.forEach((x) => x.dispose());
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.45 });
      if (world && world.addAO) world.addAO(m);
      const mesh = new THREE.Mesh(g, m); mesh.castShadow = !baja; mesh.receiveShadow = true;
      this.disposables.push(g, m); this.group.add(mesh);
    }
    if (paneles.length) {
      const g = mergeGeometries(paneles, false); paneles.forEach((x) => x.dispose());
      const m = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: true });
      this.disposables.push(g, m); this.group.add(new THREE.Mesh(g, m));
    }
    if (suelo.length) {
      const g = mergeGeometries(suelo, false); suelo.forEach((x) => x.dispose());
      const m = new THREE.MeshStandardMaterial({ color: 0xf2b33d, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, transparent: true, opacity: 0.92 });
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.renderOrder = 1;
      this.disposables.push(g, m); this.group.add(mesh);
    }
    // el destello de la cámara al medir: un solo plano que se lleva al radar que toca
    const fg = new THREE.PlaneGeometry(2.4, 2.4), fm = new THREE.MeshBasicMaterial({ color: 0xfff4dc, transparent: true, opacity: 0, ...ADITIVO, depthWrite: false, toneMapped: false,
      map: this._halo() });
    this.flash = new THREE.Mesh(fg, fm); this.flash.visible = false; this.flash.renderOrder = 5;
    this.disposables.push(fg, fm, fm.map); this.group.add(this.flash);
    for (let i = 0; i < radares.length; i++) this.panel(i, null);
  }
  _halo() {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,240,210,.65)'); gr.addColorStop(1, 'rgba(255,220,160,0)');
    x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  _y(x, z) { return this.ground.height(x, z); }
  _asfalto(x, z, dx, dz, max) {
    let d = 0;
    while (d < max && this.ground.surface(x + dx * (d + 0.25), z + dz * (d + 0.25)) === 0) d += 0.25;
    return d;
  }
  _libre(x, z, dx, dz, max) {
    const y = this._y(x, z);
    return max * Math.min(1, this.statics.sweep(x, z, x + dx * max, z + dz * max, y + 0.3, y + 2.5, false));
  }
  _uno(r, i, geos, paneles, suelo) {
    const fx = r.dx, fz = r.dz, lx = fz, lz = -fx, ang = Math.atan2(fz, fx);
    // a la derecha: hasta el bordillo y un poco más (sin meterse en una fachada)
    const libre = this._libre(r.x, r.z, -lx, -lz, 14), asf = this._asfalto(r.x, r.z, -lx, -lz, 14);
    const d = clamp(Math.min(asf + 0.7, libre - 0.45), 2.6, 13);
    const px = r.x - lx * d, pz = r.z - lz * d, py = this._y(px, pz);
    const H = 6.1, brazo = clamp(d * 0.55, 2.2, 4.6);
    const GRIS = 0x2c3036, HORM = 0x8f8d88, AMB = 0xf2b33d, NEGRO = 0x0b0c0e;
    // zapata, poste y brazo
    geos.push(caja(0.62, 0.36, 0.62, HORM, px, py + 0.18, pz, ang));
    geos.push(caja(0.24, H, 0.24, GRIS, px, py + H / 2, pz, ang));
    const bx = px + lx * brazo / 2, bz = pz + lz * brazo / 2;
    geos.push(caja(0.16, 0.16, brazo + 0.2, GRIS, bx, py + H - 0.12, bz, ang));
    // tirante del brazo
    geos.push(caja(0.06, 0.06, Math.hypot(brazo * 0.5, 0.9), GRIS, px + lx * brazo * 0.25, py + H - 0.55, pz + lz * brazo * 0.25, ang));
    // la cámara en la punta: caja ámbar, frente negro y objetivo hacia los que llegan (−f)
    const cx = px + lx * brazo, cz = pz + lz * brazo, cy = py + H - 0.5;
    geos.push(caja(0.7, 0.46, 0.5, AMB, cx, cy, cz, ang));
    geos.push(caja(0.05, 0.4, 0.44, NEGRO, cx - fx * 0.36, cy, cz - fz * 0.36, ang));
    geos.push(cilindro(0.11, 0.12, 0x1d2530, cx - fx * 0.42, cy + 0.02, cz - fz * 0.42, Math.PI / 2, ang + Math.PI / 2));
    geos.push(caja(0.85, 0.06, 0.62, GRIS, cx + fx * 0.02, cy + 0.27, cz + fz * 0.02, ang));            // visera
    // el panel, a media altura, del lado de la calzada, mirando a los que llegan
    const qx = px + lx * 0.95, qz = pz + lz * 0.95, qy = py + 3.25, W = 1.9, Hp = 0.95;
    geos.push(caja(0.14, Hp + 0.16, W + 0.16, GRIS, qx + fx * 0.08, qy, qz + fz * 0.08, ang));
    geos.push(caja(0.1, 0.12, 0.95, GRIS, px + lx * 0.48, qy, pz + lz * 0.48, ang));                   // soporte
    const pg = new THREE.PlaneGeometry(W, Hp);
    // la fila de este radar en el atlas
    const uv = pg.attributes.uv, n = this.radares.length;
    for (let k = 0; k < uv.count; k++) uv.setY(k, 1 - (i + 1 - uv.getY(k)) / n);
    pg.rotateY(Math.atan2(-fx, -fz)); pg.translate(qx - fx * 0.005, qy, qz - fz * 0.005);
    pg.deleteAttribute('normal');
    paneles.push(pg);
    this.segs.push({ x0: px - fx * 0.2, z0: pz - fz * 0.2, x1: px + fx * 0.2, z1: pz + fz * 0.2, kind: 1, y0: py, y1: py + H },
      { x0: px - lx * 0.2, z0: pz - lz * 0.2, x1: px + lx * 0.2, z1: pz + lz * 0.2, kind: 1, y0: py, y1: py + H });
    // dos rayas en el suelo, de bordillo a bordillo (la línea de medida y otra 1,2 m antes)
    const al = Math.min(this._asfalto(r.x, r.z, lx, lz, r.half), r.half), ar = Math.min(asf, r.half);
    for (const off of [0, -1.2]) {
      const pos = [], idx = [], m = Math.max(2, Math.ceil((al + ar) / 0.75));
      for (let k = 0; k <= m; k++) {
        const o = al - (al + ar) * k / m;
        for (const s of [-0.5, 0.5]) {
          const x = r.x + lx * o + fx * (off + 0.22 * s), z = r.z + lz * o + fz * (off + 0.22 * s);
          pos.push(x, this._y(x, z) + 0.03, z);
        }
        if (k < m) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
      suelo.push(g.toNonIndexed()); g.dispose();
    }
    r.camara = { x: cx - fx * 0.45, y: cy, z: cz - fz * 0.45 };
  }
  // el panel de un radar: lectura null = en reposo; { kmh, mejora }
  panel(i, lectura, mejor = 0) {
    const r = this.radares[i], c = this.ctx, e = this.esc, y0 = i * FILA * e, W = ANCHO * e, H = FILA * e;
    c.save();
    c.translate(0, y0); c.scale(e, e);
    c.fillStyle = '#07080a'; c.fillRect(0, 0, ANCHO, FILA);
    // rejilla de LED (para que se lea como un panel luminoso, no como una pantalla)
    c.fillStyle = this.led || 'rgba(255,255,255,.035)'; c.fillRect(0, 0, ANCHO, FILA);
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (!lectura) {
      c.fillStyle = '#f2b33d'; c.font = '700 54px "Arial Narrow", Arial, sans-serif';
      c.fillText('RADAR ' + (i + 1), ANCHO / 2, 78);
      c.fillStyle = 'rgba(242,179,61,.55)'; c.font = '700 40px "Arial Narrow", Arial, sans-serif';
      c.fillText(mejor ? 'MARCA ' + Math.round(mejor) + ' KM/H' : 'SIN MARCA', ANCHO / 2, 168);
      c.fillStyle = 'rgba(242,179,61,.8)'; c.fillRect(56, 116, ANCHO - 112, 4);
    } else {
      const col = lectura.mejora ? '#43f08f' : '#ffc04a';
      // (sin sombra difuminada: en el lienzo cuesta milisegundos en cada pasada; el resplandor lo pone el posproceso)
      c.fillStyle = col; c.font = '900 150px "Arial Narrow", Arial, sans-serif';
      c.fillText(String(Math.round(lectura.kmh)), ANCHO / 2 - 40, 112);
      c.font = '700 44px "Arial Narrow", Arial, sans-serif'; c.textAlign = 'left';
      c.fillText('KM/H', ANCHO / 2 + 92, 136);
      c.textAlign = 'center'; c.font = '700 40px "Arial Narrow", Arial, sans-serif';
      c.fillStyle = lectura.mejora ? '#43f08f' : 'rgba(242,179,61,.6)';
      c.fillText(lectura.mejora ? 'NUEVA MARCA' : 'MARCA ' + Math.round(mejor), ANCHO / 2, 218);
    }
    c.restore();
    void W; void H; void r;
    this.tex.needsUpdate = true;
  }
  // destello al medir el radar i
  destello(i) {
    const r = this.radares[i]; if (!r || !r.camara) return;
    const f = this.flash; f.position.set(r.camara.x, r.camara.y, r.camara.z); f.rotation.y = Math.atan2(-r.dx, -r.dz);
    f.visible = true; this.flashT = 0.22;
  }
  frame(dt, cam) {
    if (this.flashT > 0) {
      this.flashT -= dt;
      const k = clamp(this.flashT / 0.22, 0, 1);
      this.flash.material.opacity = k * k;
      this.flash.scale.setScalar(0.7 + (1 - k) * 0.9);
      if (cam) this.flash.lookAt(cam);
      if (this.flashT <= 0) this.flash.visible = false;
    }
  }
  dispose() {
    this.group.removeFromParent();
    for (const d of this.disposables) d.dispose();
  }
}

// ---------------------------------------------------------------- eliminación: el coche que se va
// Un fantasma rojo por modelo de coche (hecho al montar, con sus materiales ya compilados), que ocupa el sitio del
// coche eliminado y se desvanece mientras este frena; un anillo de luz en el suelo y humo del motor que se apaga.
export class SalidaVista {
  constructor(specs, { scene, renderer, camera, ground, fx }) {
    this.scene = scene; this.ground = ground; this.fx = fx;
    this.group = new THREE.Group(); this.group.name = 'eliminados';
    this.fant = new Map();
    for (const sp of specs) {
      if (this.fant.has(sp.id)) continue;
      const m = new CarModel(sp, 0xffffff, { ghost: true });
      for (const x of m.mats.all) if (x.name !== 'glass' && x.name !== 'tyre') x.color.setHex(0xff3b2e);
      this.group.add(m.group);
      this.fant.set(sp.id, { m, e: null, t: 0 });
    }
    // anillo: una corona plana aditiva que crece y se apaga
    const rg = new THREE.RingGeometry(0.82, 1, 48, 1); rg.rotateX(-Math.PI / 2);
    const rm = new THREE.MeshBasicMaterial({ color: 0xff3b2e, transparent: true, opacity: 0, ...ADITIVO, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    this.anillo = new THREE.Mesh(rg, rm); this.anillo.renderOrder = 4; this.group.add(this.anillo);
    this.anT = 0; this.anX = 0; this.anZ = 0;
    scene.add(this.group);
    // se compila todo ya (sin que se vea): así el primer eliminado no da un tirón
    if (renderer && camera) { try { renderer.compile(this.group, camera, scene); } catch (_) {} }
    for (const f of this.fant.values()) f.m.group.visible = false;
    this.anillo.visible = false;
  }
  // el coche e (de session.js) queda fuera
  sale(e) {
    const f = this.fant.get(e.coche);
    e.model.group.visible = false;
    if (f && !f.e) { f.e = e; f.t = 0; f.m.group.visible = true; f.m.setOpacity(2.2); }
    const v = e.veh;
    this.anX = v.pos.x; this.anZ = v.pos.z; this.anT = 1.1; this.anillo.visible = true;
    this.anillo.position.set(v.pos.x, this.ground.height(v.pos.x, v.pos.z) + 0.06, v.pos.z);
    this.humo = { e, t: 1.4 };
  }
  frame(dt, cam) {
    for (const f of this.fant.values()) {
      if (!f.e) continue;
      f.t += dt;
      const k = 1 - f.t / 1.5;
      if (k <= 0) { f.m.group.visible = false; f.e = null; continue; }
      f.m.syncVehicle(f.e.veh, cam, dt);
      f.m.setOpacity(2.2 * k * k);
    }
    if (this.anT > 0) {
      this.anT -= dt;
      const k = clamp(this.anT / 1.1, 0, 1), s = 1.5 + (1 - k) * 5.5;
      this.anillo.scale.set(s, 1, s);
      this.anillo.material.opacity = 0.85 * k;
      if (this.anT <= 0) this.anillo.visible = false;
    }
    // el motor se apaga: humo oscuro unos instantes
    const hm = this.humo;
    if (hm && dt > 0 && this.fx) {
      hm.t -= dt;
      const v = hm.e.veh, sp = v.spec, h = v.heading, ax = Math.cos(h), az = Math.sin(h);
      if (Math.random() < 0.6) this.fx.motor(v.pos.x + ax * sp.hl * 0.6, v.pos.y + 0.3, v.pos.z + az * sp.hl * 0.6, v.vel.x, v.vel.z, 0.8, 0.9);
      if (hm.t <= 0) this.humo = null;
    }
  }
  dispose() {
    this.group.removeFromParent();
    for (const f of this.fant.values()) f.m.dispose();
    this.anillo.geometry.dispose(); this.anillo.material.dispose();
  }
}
