// Lo que convierte unas calles en un circuito: vallas de plástico rojas y blancas en los cruces cerrados, el arco
// de salida con su semáforo, la línea de cuadros, las marcas de sector, los cajones de la parrilla y, si se pide,
// la trazada ideal pintada en el suelo. Todo se apoya en el terreno del mapa (ground.height).
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), _c = new THREE.Color();

// perfil de una valla de plástico (tipo New Jersey), extruido a lo largo de X
function barrierGeometry(len = 1.92) {
  const prof = [[-0.26, 0], [0.26, 0], [0.26, 0.16], [0.11, 0.36], [0.085, 0.86], [-0.085, 0.86], [-0.11, 0.36], [-0.26, 0.16]];
  const pos = [], nor = [], idx = [], h = len / 2;
  const n = prof.length;
  for (let i = 0; i < n; i++) {
    const a = prof[i], b = prof[(i + 1) % n];
    let nz = b[1] - a[1], ny = -(b[0] - a[0]); const l = Math.hypot(nz, ny) || 1; nz /= l; ny /= l;
    const o = pos.length / 3;
    pos.push(-h, a[1], a[0], h, a[1], a[0], h, b[1], b[0], -h, b[1], b[0]);
    for (let k = 0; k < 4; k++) nor.push(0, ny, nz);
    idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
  }
  for (const sx of [-1, 1]) {                       // tapas
    const o = pos.length / 3;
    for (const p of prof) { pos.push(sx * h, p[1], p[0]); nor.push(sx, 0, 0); }
    for (let i = 1; i < n - 1; i++) sx > 0 ? idx.push(o, o + i, o + i + 1) : idx.push(o, o + i + 1, o + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class TrackView {
  constructor(track, { ground, statics, world }) {
    this.lineVel = { value: 0 }; this.lineS = { value: 0 };       // la velocidad y el sitio del jugador (setLine)
    this.track = track; this.ground = ground; this.statics = statics; this.world = world;
    this.group = new THREE.Group(); this.group.name = 'pista_' + track.id;
    this.disposables = [];
    this.lights = [];
    this.segs = [];                 // colisiones añadidas (postes del arco)
    this._barriers();
    this._gantry(track.gates[0], track.closed ? 'salida' : 'salida');
    if (!track.closed) this._gantry(track.gates[track.gates.length - 1], 'meta');
    this._lines();
    this._grid();
  }

  _mat(o) { const m = new THREE.MeshStandardMaterial(o); if (!m.transparent && this.world && this.world.addAO) this.world.addAO(m); this.disposables.push(m); return m; }
  _geo(g) { this.disposables.push(g); return g; }
  _y(x, z) { return this.ground.height(x, z); }

  // hasta dónde hay sitio libre desde (x, z) hacia (dx, dz), como mucho max metros
  _free(x, z, dx, dz, max) {
    const y = this._y(x, z);
    const f = this.statics.sweep(x, z, x + dx * max, z + dz * max, y + 0.3, y + 2.5, false);
    return Math.max(0, max * Math.min(1, f));
  }
  // hasta dónde llega el asfalto desde (x, z) hacia (dx, dz)
  _asphalt(x, z, dx, dz, max) {
    let d = 0;
    while (d < max && this.ground.surface(x + dx * (d + 0.25), z + dz * (d + 0.25)) === 0) d += 0.25;
    return d;
  }

  _barriers() {
    const B = this.track.barriers, L = 2, items = [];
    for (const b of B) {
      const dx = b[2] - b[0], dz = b[3] - b[1], len = Math.hypot(dx, dz);
      if (len < 0.5) continue;
      const n = Math.max(1, Math.round(len / L)), step = len / n, ang = Math.atan2(dz, dx);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n, x = b[0] + dx * t, z = b[1] + dz * t;
        // la valla sigue la pendiente del suelo
        const ya = this._y(x - dx / len * step / 2, z - dz / len * step / 2), yb = this._y(x + dx / len * step / 2, z + dz / len * step / 2);
        items.push({ x, z, y: Math.min((ya + yb) / 2, this._y(x, z) + 0.05), ang, pitch: Math.atan2(yb - ya, step), sx: step / L });
      }
    }
    if (!items.length) return;
    const mat = this._mat({ color: 0xffffff, roughness: 0.42, metalness: 0 });
    const mesh = new THREE.InstancedMesh(this._geo(barrierGeometry()), mat, items.length);
    const e = new THREE.Euler();
    items.forEach((it, i) => {
      _q.setFromEuler(e.set(0, -it.ang, it.pitch, 'YZX'));
      _m.compose(_p.set(it.x, it.y, it.z), _q, _s.set(it.sx, 1, 1));
      mesh.setMatrixAt(i, _m);
      mesh.setColorAt(i, _c.setHex(i & 1 ? 0xe9e9e4 : 0xc8161d));
    });
    mesh.castShadow = true; mesh.receiveShadow = true;
    mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
    this.group.add(mesh);
  }

  // arco sobre la línea: dos torres de celosía, viga con la pancarta y el semáforo de salida
  _gantry(g, kind) {
    const lx = g.dz, lz = -g.dx;                           // izquierda de la marcha
    const wl = Math.min(this._free(g.x, g.z, lx, lz, 11), 10.5), wr = Math.min(this._free(g.x, g.z, -lx, -lz, 11), 10.5);
    // las torres, pegadas al bordillo de la calzada que se usa (o a la fachada si no hay acera)
    const al = this._asphalt(g.x, g.z, lx, lz, 11), ar = this._asphalt(g.x, g.z, -lx, -lz, 11);
    const a = Math.max(2.4, Math.min(al + 0.9, wl - 0.55)), b = Math.max(2.4, Math.min(ar + 0.9, wr - 0.55));
    const H = 5.6, grp = new THREE.Group();
    const ax = g.x + lx * a, az = g.z + lz * a, bx = g.x - lx * b, bz = g.z - lz * b;
    const ya = this._y(ax, az), yb = this._y(bx, bz), y0 = Math.max(ya, yb);
    const steel = this._mat({ color: 0x23262b, roughness: 0.45, metalness: 0.7 });
    const ang = Math.atan2(g.dz, g.dx);
    // torres
    for (const [x, z, y] of [[ax, az, ya], [bx, bz, yb]]) {
      const h = y0 + H - y;
      const tw = new THREE.Mesh(this._geo(new THREE.BoxGeometry(0.42, h, 0.42)), steel);
      tw.position.set(x, y + h / 2, z); tw.rotation.y = -ang; tw.castShadow = true; grp.add(tw);
      const base = new THREE.Mesh(this._geo(new THREE.BoxGeometry(0.9, 0.5, 0.9)), this._mat({ color: 0xc8161d, roughness: 0.5 }));
      base.position.set(x, y + 0.25, z); base.rotation.y = -ang; base.castShadow = true; grp.add(base);
      this.segs.push({ x0: x - lx * 0.45, z0: z - lz * 0.45, x1: x + lx * 0.45, z1: z + lz * 0.45, kind: 1, y0: y, y1: y + h });
    }
    // viga
    const span = a + b, cx = (ax + bx) / 2, cz = (az + bz) / 2;
    const beam = new THREE.Mesh(this._geo(new THREE.BoxGeometry(0.5, 0.9, span + 0.6)), steel);
    beam.position.set(cx, y0 + H - 0.45, cz); beam.rotation.y = -ang; beam.castShadow = true; grp.add(beam);
    // pancarta por las dos caras
    const tex = canvasTex(2048, 256, (c, w, h) => {
      c.fillStyle = '#101216'; c.fillRect(0, 0, w, h);
      const q = 32;
      for (let i = 0; i < w / q; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) & 1 ? '#f4f1ea' : '#101216'; c.fillRect(i * q, j ? h - q : 0, q, q); }
      c.fillStyle = '#f2b33d'; c.fillRect(0, q, w, 6); c.fillRect(0, h - q - 6, w, 6);
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.font = 'italic 900 132px "Arial Narrow", "Roboto Condensed", "DIN Alternate", Arial, sans-serif';
      const txt = kind === 'meta' ? 'META' : 'GAVÁ CIRCUIT';
      c.fillStyle = '#f4f1ea'; c.fillText(txt, w / 2, h / 2 + 6);
      c.font = 'italic 700 44px "Arial Narrow", "Roboto Condensed", Arial, sans-serif';
      c.fillStyle = '#f2b33d';
      c.fillText(this.track.nombre.toUpperCase(), w * 0.13, h / 2 + 6); c.fillText(this.track.nombre.toUpperCase(), w * 0.87, h / 2 + 6);
    });
    this.disposables.push(tex);
    const bw = Math.min(span - 0.2, 14), bh = bw / 8;
    const bmat = this._mat({ map: tex, roughness: 1, metalness: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 0.1 });
    for (const side of [1, -1]) {
      const ban = new THREE.Mesh(this._geo(new THREE.PlaneGeometry(bw, bh)), bmat);
      // side 1: la cara que ven los que llegan (normal contraria a la marcha)
      ban.position.set(cx - g.dx * 0.27 * side, y0 + H - 0.45 - 0.05, cz - g.dz * 0.27 * side);
      ban.rotation.y = Math.atan2(-g.dx * side, -g.dz * side);
      grp.add(ban);
    }
    // semáforo: cinco luces rojas colgadas de la viga, mirando a la parrilla
    if (kind === 'salida') {
      const box = new THREE.Mesh(this._geo(new THREE.BoxGeometry(0.22, 0.62, 3.3)), this._mat({ color: 0x0a0b0d, roughness: 0.5 }));
      box.position.set(cx - g.dx * 0.12, y0 + H - 1.35, cz - g.dz * 0.12); box.rotation.y = -ang; grp.add(box);
      const lg = this._geo(new THREE.CircleGeometry(0.2, 20));
      for (let i = 0; i < 5; i++) {
        const m = new THREE.MeshStandardMaterial({ color: 0x1a0505, emissive: 0xff1408, emissiveIntensity: 0, roughness: 0.3 });
        this.disposables.push(m);
        const l = new THREE.Mesh(lg, m), off = (i - 2) * 0.62;
        l.position.set(cx - g.dx * 0.24 + lx * off, y0 + H - 1.35, cz - g.dz * 0.24 + lz * off);
        l.rotation.y = Math.atan2(-g.dx, -g.dz);
        grp.add(l); this.lights.push(m);
      }
    }
    this.group.add(grp);
    if (kind === 'salida') this.startY = y0;
  }

  // semáforo: n luces encendidas (0..5); verde = todas en verde un momento
  setLights(n, green = false) {
    this.lights.forEach((m, i) => {
      m.emissive.setHex(green ? 0x18ff3a : 0xff1408);
      m.emissiveIntensity = (green || i < n) ? 9 : 0;
    });
  }

  // una banda pintada en el suelo de lado a lado de la calzada, cruzando la pista en g
  _band(g, width, mat, lift = 0.025, uRepeat = 0) {
    const lx = g.dz, lz = -g.dx;
    const hv = g.vis || g.half, l = Math.min(this._asphalt(g.x, g.z, lx, lz, hv), hv), r = Math.min(this._asphalt(g.x, g.z, -lx, -lz, hv), hv);
    if (l + r < 1) return null;
    const n = Math.max(2, Math.ceil((l + r) / 0.75)), pos = [], uv = [], idx = [];
    for (let i = 0; i <= n; i++) {
      const o = l - (l + r) * i / n;
      for (const s of [-0.5, 0.5]) {
        const x = g.x + lx * o + g.dx * width * s, z = g.z + lz * o + g.dz * width * s;
        pos.push(x, this._y(x, z) + lift, z); uv.push(uRepeat ? (l + r) * i / n / uRepeat : i / n, s + 0.5);
      }
      if (i < n) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    const geo = this._geo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx); geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, mat); mesh.receiveShadow = true; mesh.renderOrder = 1;
    this.group.add(mesh);
    return { l, r };
  }
  _paint(o) {
    const m = new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, ...o });
    this.disposables.push(m); return m;
  }

  _lines() {
    const T = this.track, G = T.gates;
    const chk = canvasTex(64, 64, (c) => { c.fillStyle = '#ecebe6'; c.fillRect(0, 0, 64, 64); c.fillStyle = '#0c0c0e'; c.fillRect(0, 0, 32, 32); c.fillRect(32, 32, 32, 32); }, true);
    chk.magFilter = THREE.NearestFilter; this.disposables.push(chk);
    const chkMat = this._paint({ map: chk });
    this._band(G[0], 1.2, chkMat, 0.03, 1.2);
    if (!T.closed) this._band(G[G.length - 1], 1.2, chkMat, 0.03, 1.2);
    // sectores: una línea ámbar y dos banderolas
    const amber = this._paint({ color: 0xf2b33d, transparent: true, opacity: 0.9 });
    const pole = this._mat({ color: 0xdadcdf, roughness: 0.4, metalness: 0.6 });
    let ns = 0;
    for (let k = 1; k < G.length - (T.closed ? 0 : 1); k++) {
      if (!G[k].sector) continue;
      ns++;
      const w = this._band(G[k], 0.3, amber);
      if (!w) continue;
      const tex = canvasTex(128, 256, (c, cw, ch) => {
        c.fillStyle = '#f2b33d'; c.fillRect(0, 0, cw, ch); c.fillStyle = '#101216';
        c.font = '900 110px "Arial Narrow", Arial, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText('S' + (ns + 1), cw / 2, ch / 2);
      });
      this.disposables.push(tex);
      const fm = this._mat({ map: tex, roughness: 1, side: THREE.DoubleSide });
      const g = G[k], lx = g.dz, lz = -g.dx, ang = Math.atan2(g.dz, g.dx);
      for (const [o, sgn] of [[w.l + 0.5, 1], [-(w.r + 0.5), -1]]) {
        const x = g.x + lx * o, z = g.z + lz * o, y = this._y(x, z);
        const p = new THREE.Mesh(this._geo(new THREE.CylinderGeometry(0.035, 0.035, 3.4, 8)), pole);
        p.position.set(x, y + 1.7, z); p.castShadow = true; this.group.add(p);
        const f = new THREE.Mesh(this._geo(new THREE.PlaneGeometry(0.62, 1.5)), fm);
        f.position.set(x + lx * 0.36 * sgn, y + 2.55, z + lz * 0.36 * sgn); f.rotation.y = Math.atan2(-g.dx, -g.dz); f.castShadow = true;
        this.group.add(f);
      }
    }
  }

  // cajones de salida: una U blanca delante de cada coche
  _grid() {
    const white = this._paint({ color: 0xe6e6e0 });
    const pos = [], idx = [];
    const quad = (x0, z0, x1, z1, w, fx, fz) => {
      // tira de (x0,z0) a (x1,z1) de ancho w hacia (fx,fz)
      const o = pos.length / 3;
      for (const [x, z] of [[x0, z0], [x1, z1], [x1 + fx * w, z1 + fz * w], [x0 + fx * w, z0 + fz * w]]) pos.push(x, this._y(x, z) + 0.022, z);
      idx.push(o, o + 2, o + 1, o, o + 3, o + 2);
    };
    for (const s of this.track.grid) {
      const fx = Math.cos(s.h), fz = Math.sin(s.h), lx = fz, lz = -fx, d = 2.6, hw = 1.15, t = 0.12;
      const cx = s.x + fx * d, cz = s.z + fz * d;
      quad(cx + lx * hw, cz + lz * hw, cx - lx * hw, cz - lz * hw, t, fx, fz);             // frente
      quad(cx + lx * hw, cz + lz * hw, cx + lx * hw - fx * 1.4, cz + lz * hw - fz * 1.4, t, -lx, -lz);   // lados
      quad(cx - lx * hw, cz - lz * hw, cx - lx * hw - fx * 1.4, cz - lz * hw - fz * 1.4, t, lx, lz);
    }
    const geo = this._geo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setIndex(idx); geo.computeVertexNormals();
    white.side = THREE.DoubleSide;
    const mesh = new THREE.Mesh(geo, white); mesh.receiveShadow = true; mesh.renderOrder = 1;
    this.group.add(mesh);
  }

  // trazada ideal pintada (de game/driver.js). El color dice si a la velocidad que se lleva se pasa por cada punto:
  // verde, sí; ámbar, muy justo; roja, hay que frenar ya (donde empieza el rojo es el punto de frenada). Cambia con la
  // velocidad del coche: lineVel (m/s), que pone la sesión en cada fotograma, con lineS (por dónde va, metros de pista):
  // solo se ven los próximos 150 m, no lo que ya ha quedado detrás ni otra parte del circuito que pase cerca
  setLine(driver) {
    if (this.line) { this.line.removeFromParent(); this.line.geometry.dispose(); this.line = null; }
    if (!driver) return;
    const T = this.track, n = T.n, N = n + (T.closed ? 1 : 0), DS = T.length / (T.closed ? n : n - 1);
    const pos = new Float32Array(N * 6), vel = new Float32Array(N * 4), idx = [], vj = driver.velJugador();
    for (let q = 0; q < N; q++) {             // (en un circuito, el primer punto se repite al final, con sus metros)
      const i = q % n;
      const a = T.idx(i - 1), b = T.idx(i + 1);
      let tx = driver.px[b] - driver.px[a], tz = driver.pz[b] - driver.pz[a]; const l = Math.hypot(tx, tz) || 1; tx /= l; tz /= l;
      const x = driver.px[i], z = driver.pz[i], w = 0.22;
      for (let s = 0; s < 2; s++) {
        const sx = x + tz * w * (s ? -1 : 1), sz = z - tx * w * (s ? -1 : 1);
        pos[q * 6 + s * 3] = sx; pos[q * 6 + s * 3 + 1] = this._y(sx, sz) + 0.035; pos[q * 6 + s * 3 + 2] = sz;
        vel[q * 4 + s * 2] = vj[i]; vel[q * 4 + s * 2 + 1] = q * DS;
      }
      if (q < N - 1) { const a2 = q * 2, b2 = a2 + 2; idx.push(a2, b2, a2 + 1, a2 + 1, b2, b2 + 1); }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.setAttribute('aVel', new THREE.BufferAttribute(vel, 2));
    geo.setIndex(idx);
    const mat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, side: THREE.DoubleSide, toneMapped: false, fog: false });
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uVel = this.lineVel; sh.uniforms.uS = this.lineS; sh.uniforms.uLargo = { value: T.closed ? T.length : 1e6 };
      sh.vertexShader = 'attribute vec2 aVel;\nvarying vec2 vVel;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vVel = aVel;');
      sh.fragmentShader = 'uniform float uVel, uS, uLargo;\nvarying vec2 vVel;\n' + sh.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
  float pasa = uVel - vVel.x;              // m/s de más
  diffuseColor.rgb = mix( mix( vec3( 0.03, 0.5, 0.12 ), vec3( 0.85, 0.4, 0.01 ), smoothstep( -1.5, 0.0, pasa ) ), vec3( 0.85, 0.02, 0.01 ), smoothstep( 1.0, 3.0, pasa ) );
  float del = mod( vVel.y - uS, uLargo );  // metros por delante del coche
  diffuseColor.a *= smoothstep( 1.0, 5.0, del ) * ( 1.0 - smoothstep( 110.0, 150.0, del ) );`);
    };
    mat.customProgramCacheKey = () => 'trazada';
    this.lineMat = mat;
    this.line = new THREE.Mesh(geo, mat); this.line.renderOrder = 2; this.line.frustumCulled = false;
    this.group.add(this.line);
  }

  dispose() {
    this.group.removeFromParent();
    if (this.line) { this.line.geometry.dispose(); this.lineMat.dispose(); }
    for (const d of this.disposables) d.dispose();
  }
}
