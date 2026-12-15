// Gavà abierta en la demo de la interfaz (tools/ui_demo.mjs): una sesión de mentira con lo que leen el HUD de
// ui/libre.js (ui.libreHud), su pausa y su lista de pruebas. El coche es el del simulador de la demo; la «ruta» de la
// guía sigue la línea del circuito de la demo desde donde va, con maniobras inventadas.
//   pantalla=hud&modo=libre      fase=ruta (por defecto) | cerca | derrape | guia | nada
//   pantalla=pausa&modo=libre    pantalla=libre-pruebas     cartel=resultado | radar | multa
import { PRUEBAS, sitioDe } from '../src/game/libre/catalogo.js';

const MAN = [
  { s: 160, tipo: 'der', calle: 'Carrer de Sant Pere' }, { s: 430, tipo: 'rotonda', salida: 2, calle: 'Rambla de Joaquim Vayreda' },
  { s: 760, tipo: 'ligIzq', calle: 'Avinguda de Joan Carles I' }, { s: 1180, tipo: 'izq', calle: 'Carrer del Doctor Ferran' },
];
// una ruta de mentira con la forma de las de libre/red.js (n, s, gx, gz, length, destino, avance, siguiente)
function rutaDe(linea, i0, destino) {
  const n0 = linea.length >> 2, n = Math.min(n0 - i0, 640), s = new Float32Array(n), gx = new Float32Array(n), gz = new Float32Array(n);
  for (let k = 0; k < n; k++) {
    const i = (i0 + k) % n0;
    gx[k] = linea[i * 4]; gz[k] = linea[i * 4 + 1];
    if (k) s[k] = s[k - 1] + Math.hypot(gx[k] - gx[k - 1], gz[k] - gz[k - 1]);
  }
  const L = s[n - 1], man = MAN.filter((m) => m.s < L - 40).concat([{ s: L, tipo: 'llegada', calle: destino }]);
  return {
    n, s, gx, gz, length: L, destino, man,
    avance(x, z, out = {}) { let b = 0, bd = Infinity; for (let k = 0; k < n; k++) { const d = (gx[k] - x) ** 2 + (gz[k] - z) ** 2; if (d < bd) { bd = d; b = k; } } out.i = b; out.s = s[b]; out.d = Math.sqrt(bd); return out; },
    siguiente(v) { for (const m of man) if (m.s > v - 4) return m; return null; },
  };
}

export function libreDemo(ui, sim, Q) {
  const fase = Q.get('fase') || 'ruta';
  const yo = { x: 0, z: 0, h: 0 };
  const lista = PRUEBAS.map((d) => { const p = sitioDe(d); return { ...d, x: p.x, z: p.z, largo: 2380, umbrales: d.tipo === 'ruta' ? [0, 236000, 203000, 175000, 151000] : d.tipo === 'derrape' ? [0, 2500, 6000, 11000, 18000] : [0, 110, 140, 170, 200] }; });
  const ruta = lista.find((d) => d.id === 'mar'), zona = lista.find((d) => d.id === 'd-esglesia');
  const P = { lista, activa: null, cerca: null, rutaGuia: null, hechas: [{ id: 'mercats', v: 74210, medalla: 2 }], destino: null };
  const s = {
    state: 'carrera', veh: { pos: yo }, pruebas: P,
    infr: { total: 3, racha: 840, rachaMax: 1630, contramano: false },
    resumen: () => ({ metros: 4820, pruebas: P.hechas.length, infracciones: 3, tiempo: 610 }),
  };
  const linea = sim.o.pista.linea;
  let iYo = 0;
  const pon = (h) => {
    const L = (h || sim.frame()).coches.find((c) => c.yo);
    if (L) { yo.x = L.x; yo.z = L.z; yo.h = L.h; }
    let b = 0, bd = Infinity; for (let i = 0; i < linea.length >> 2; i++) { const d = (linea[i * 4] - yo.x) ** 2 + (linea[i * 4 + 1] - yo.z) ** 2; if (d < bd) { bd = d; b = i; } }
    iYo = b;
  };
  pon();
  if (fase === 'ruta') {
    // la ruta empezó hace un rato: lleva su tiempo y lo que falta
    ruta.fx = linea[((iYo + 600) % (linea.length >> 2)) * 4]; ruta.fz = linea[((iYo + 600) % (linea.length >> 2)) * 4 + 1];
    P.activa = { def: ruta, fase: 'curso', ms: 0, mejor: 198420, ruta: rutaDe(linea, iYo, ruta.destino), resta: 0, t0: 0 };
  } else if (fase === 'derrape') {
    P.activa = { def: zona, fase: 'curso', ms: 0, mejor: 9420, queda: 45 };
  } else if (fase === 'cerca') {
    P.cerca = { def: ruta, d: 24 };
  } else if (fase === 'guia') {
    P.destino = { x: ruta.x, z: ruta.z, def: ruta };
    P._guiaRuta = rutaDe(linea, iYo, ruta.nombre);
  }
  Object.defineProperty(P, 'rutaGuia', { get: () => (P.activa && P.activa.ruta) || (P.destino && P._guiaRuta) || null });
  sim.extraHud = { libre: s, capaMapa: (x, k, px, giro, grande) => ui.libreHud.capaMapa(s, x, k, px, giro, grande), etiquetasMapa: (pon2, Pf, dpr) => ui.libreHud.etiquetasMapa(s, pon2, Pf, dpr) };
  Object.assign(ui.hud.datos, sim.extraHud);
  ui.libreHud.montar(s);
  const t0 = sim.t;
  let cartel = Q.get('cartel') || '';
  return {
    frame(h) {
      pon(h);
      const A = P.activa, t = Math.max(0, sim.t - t0);
      if (A && A.def.tipo === 'ruta') { A.ms = Math.round(61300 + t * 1000); const av = A.ruta.avance(yo.x, yo.z); A.resta = Math.max(0, A.ruta.length - av.s); }
      if (A && A.def.tipo === 'derrape') { A.ms = Math.round(12000 + t * 1000); A.queda = Math.max(0, 33 - t); }
      s.infr.racha = 840 + t * 30;
      ui.libreHud.frame(s);
      if (cartel) {
        if (cartel === 'resultado') ui.libreHud.resultado({ def: ruta, tipo: 'ruta', v: 183470, medalla: 3, record: true, antes: 198420, medallaAntes: 2, xp: 275 });
        else if (cartel === 'radar') ui.libreHud.radar({ def: lista.find((d) => d.id === 'r-mar'), kmh: 163.4, medalla: 2, record: true, antes: 151.2 });
        else if (cartel === 'multa') { ui.libreHud.infraccion({ tipo: 'velocidad', dato: 50 }, s.infr); ui.libreHud.infraccion({ tipo: 'rojo' }, s.infr); }
        cartel = '';
      }
      h.contramano = false;
    },
    resultados(r) { return r; },
  };
}
