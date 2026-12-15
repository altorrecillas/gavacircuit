// Gavà abierta · los puentes. En un circuito, cada pista marca como suelo los tableros por los que pasa (world/bridges.js:
// un tablero es un nivel y la calle de debajo es otro, y una consulta de altura no sabe cuál de los dos se quiere). En la
// conducción libre se puede pasar por encima o por debajo del mismo puente, así que el tablero cuenta como suelo según
// por dónde va el coche: si llega a la altura del tablero (subiendo por el estribo o ya encima), es suelo; si va por la
// calle de debajo, no. Se decide en cada paso de física, solo con los tableros que hay bajo el coche.
// Los pretiles son vallas a la altura del tablero (la calle de debajo pasa sin tocarlos); se dibujan todos los puentes.
//   const p = new Puentes(world, scene);  p.paso(veh);  …  p.dispose();
import { bridgeMeshes } from '../../world/bridgeMeshes.js';

const BAJO = 2.2;          // m: con las ruedas a más de esto por debajo del tablero, el coche va por debajo
const CERCA = 160;         // m: los pretiles de los puentes a esta distancia entran en las colisiones

export class Puentes {
  constructor(world, scene) {
    this.world = world; this.scene = scene;
    const D = this.decks = world.decks;
    this.lista = D ? D.list : [];
    this.antes = this.lista.map((d) => !!d.solid);
    for (const d of this.lista) d.solid = false;
    if (D) D.anySolid = false;
    // los pretiles de cada tablero (los mismos que Decks.rails, uno por uno), como vallas con su altura
    this.pretiles = this.lista.map((d) => {
      const out = [];
      for (const sg of [-1, 1]) for (let k = 0; k < d.pts.length - 1; k++) {
        const a = d.pts[k], c = d.pts[k + 1], dx = c[0] - a[0], dz = c[1] - a[1], l = Math.hypot(dx, dz) || 1;
        const ox = dz / l * d.half * sg, oz = -dx / l * d.half * sg;
        const ya = d.ha + (d.hb - d.ha) * d.arc[k] / d.length, yc = d.ha + (d.hb - d.ha) * d.arc[k + 1] / d.length;
        out.push({ x0: a[0] + ox, z0: a[1] + oz, x1: c[0] + ox, z1: c[1] + oz, kind: 5, y0: Math.min(ya, yc) - 0.6, y1: Math.max(ya, yc) + 1.0 });
      }
      return out;
    });
    this.extra = [];            // lo que se añade a world.statics.extra (se cambia en el sitio)
    this.malla = this.lista.length ? bridgeMeshes(this.lista) : null;
    if (this.malla) { scene.add(this.malla); if (world.weather) world.weather.patchScene(this.malla); }
    this.cx = 1e9; this.cz = 1e9;
    this.bajo = [];             // tableros con el coche encima la vez anterior
  }

  // los pretiles cercanos en las colisiones del mapa: se rehace cuando el coche se ha movido 40 m
  _cerca(x, z) {
    if ((x - this.cx) ** 2 + (z - this.cz) ** 2 < 40 * 40) return;
    this.cx = x; this.cz = z;
    const st = this.world.statics, E = st.extra, mios = this.extra;
    for (const s of mios) { const i = E.indexOf(s); if (i >= 0) E.splice(i, 1); }
    mios.length = 0;
    this.lista.forEach((d, k) => {
      const b = d.box;
      if (x < b[0] - CERCA || x > b[2] + CERCA || z < b[1] - CERCA || z > b[3] + CERCA) return;
      for (const s of this.pretiles[k]) { mios.push(s); E.push(s); }
    });
  }

  // antes de cada paso de física del coche: ¿es suelo el tablero que tiene debajo?
  paso(veh) {
    const D = this.decks;
    if (!D || !this.lista.length) return;
    const x = veh.pos.x, z = veh.pos.z, y = veh.pos.y - veh.spec.cgH;
    this._cerca(x, z);
    const B = this.bajo;
    for (const d of B) d.solid = false;
    B.length = 0;
    const l = D.grid.get(Math.floor(x / 64) * 65536 + Math.floor(z / 64));
    let alguno = false;
    if (l) for (const i of l) {
      const d = this.lista[i], o = D._on(d, x, z);
      if (!o) continue;
      const h = d.ha + (d.hb - d.ha) * o.s / d.length;
      if (y > h - BAJO) { d.solid = true; B.push(d); alguno = true; }
    }
    D.anySolid = alguno;
  }

  dispose() {
    const st = this.world.statics, E = st.extra;
    for (const s of this.extra) { const i = E.indexOf(s); if (i >= 0) E.splice(i, 1); }
    this.extra.length = 0;
    this.lista.forEach((d, i) => { d.solid = this.antes[i]; });
    if (this.decks) this.decks.anySolid = this.lista.some((d) => d.solid);
    if (this.malla) { this.scene.remove(this.malla); this.malla.dispose(); this.malla = null; }
  }
}
