// El dibujo de un circuito a partir de pista.linea (x, z, anchoIzq, anchoDer cada 2,5 m; x este, z sur).
import { svg } from './dom.js';

// puntos decimados y caja del trazado (se guarda en la propia pista para no repetirlo)
export function geometria(pista, cada = 3) {
  const clave = '_geo' + cada;
  if (pista[clave]) return pista[clave];
  const L = pista.linea || [], n = Math.floor(L.length / 4);
  const pts = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < n; i += cada) {
    const x = L[i * 4], z = L[i * 4 + 1];
    pts.push(x, z);
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  if (!pista.cerrado && n && (n - 1) % cada) pts.push(L[(n - 1) * 4], L[(n - 1) * 4 + 1]);
  if (!pts.length) { minX = minZ = 0; maxX = maxZ = 1; }
  const g = { pts, minX, maxX, minZ, maxZ, cx: (minX + maxX) / 2, cz: (minZ + maxZ) / 2, ancho: maxX - minX, alto: maxZ - minZ, cerrado: !!pista.cerrado };
  Object.defineProperty(pista, clave, { value: g, enumerable: false });
  return g;
}

// SVG del trazado: norte arriba, salida marcada en ámbar, sectores con una marca fina.
export function trazadoSVG(pista, { clase = '', marcas = true } = {}) {
  const g = geometria(pista);
  const lado = Math.max(g.ancho, g.alto, 1), k = 100 / lado, m = 9;
  const X = (x) => +((x - g.minX) * k).toFixed(2), Z = (z) => +((z - g.minZ) * k).toFixed(2);
  let d = '';
  for (let i = 0; i < g.pts.length; i += 2) d += (i ? 'L' : 'M') + X(g.pts[i]) + ' ' + Z(g.pts[i + 1]);
  if (g.cerrado) d += 'Z';
  let extra = '';
  const cs = pista.controles || [];
  if (marcas && cs.length) {
    const marca = (c, largo, cls) => {
      const px = -c.dz, pz = c.dx, x = X(c.x), z = Z(c.z);
      return `<path class="${cls}" d="M${(x - px * largo).toFixed(2)} ${(z - pz * largo).toFixed(2)}L${(x + px * largo).toFixed(2)} ${(z + pz * largo).toFixed(2)}"/>`;
    };
    for (let i = 1; i < cs.length; i++) if (cs[i].sector) extra += marca(cs[i], 3.2, 'tz-sector');
    const c0 = cs[0];
    extra += marca(c0, 5, 'tz-salida');
    // flecha del sentido de la marcha, un poco después de la salida
    const ax = X(c0.x) + c0.dx * 9, az = Z(c0.z) + c0.dz * 9, px = -c0.dz, pz = c0.dx;
    extra += `<path class="tz-flecha" d="M${(ax - c0.dx * 3 - px * 5.5).toFixed(2)} ${(az - c0.dz * 3 - pz * 5.5).toFixed(2)}L${(ax + c0.dx * 2 - px * 8).toFixed(2)} ${(az + c0.dz * 2 - pz * 8).toFixed(2)}L${(ax - c0.dx * 3 - px * 10.5).toFixed(2)} ${(az - c0.dz * 3 - pz * 10.5).toFixed(2)}"/>`;
    if (!g.cerrado) {
      const u = cs[cs.length - 1];
      extra += marca(u, 5, 'tz-meta');
    }
  }
  const w = g.ancho * k, a = g.alto * k;
  return svg(`<svg class="trazado ${clase}" viewBox="${-m} ${-m} ${(w + 2 * m).toFixed(1)} ${(a + 2 * m).toFixed(1)}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">`
    + `<path class="tz-borde" d="${d}" pathLength="1"/><path class="tz-linea" d="${d}" pathLength="1"/>${extra}</svg>`);
}

// caché de pistas: pide cada una una sola vez
export class Pistas {
  constructor(cargar) { this.cargar = cargar; this.mapa = new Map(); }
  get(id) {
    if (!this.mapa.has(id)) {
      const p = Promise.resolve().then(() => this.cargar(id)).catch(() => null);
      this.mapa.set(id, p);
      p.then((v) => { if (!v) this.mapa.delete(id); });
    }
    return this.mapa.get(id);
  }
}
