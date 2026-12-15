// Los modos de juego en la demo de la interfaz (tools/ui_demo.mjs): el HUD de cada modo (ui/modos.js, ui.modosHud) con
// un estado de mentira que sigue al simulador de la demo, y lo que añade cada modo a los resultados.
//   pantalla=hud&modo=eliminacion|derrape|radares|punta     zona=1: el jugador, último (eliminación)
//   pantalla=resultado&modo=…                                fuera=1: el jugador eliminado
export const MODOS_DEMO = new Set(['eliminacion', 'derrape', 'radares', 'punta']);
export const SOLOS_DEMO = new Set(['derrape', 'radares']);

export function modoDemo(ui, sim, Q) {
  const modo = sim.o.modo, c = sim.o.circuito, L = sim.P.largo, me = sim.yo;
  const nombre = (x) => x.nombre;
  const datos = {
    eliminacion: { coches: sim.coches.length, rondas: sim.coches.length - 1, vueltas: sim.vueltas, porVuelta: 1 },
    derrape: { umbrales: [0, 6000, 12000, 19500, 28500], mejor: 21480, vueltas: sim.vueltas },
    radares: { radares: [{ nombre: 'Radar 1', marca: 158.1, recta: 410 }, { nombre: 'Radar 2', marca: 171.6, recta: 520 }, { nombre: 'Radar 3', marca: 0, recta: 300 }], vueltas: 2, marcaSuma: 902.4, pasos: 6 },
    punta: { origen: (c.nombre.split(' – ')[0] || 'Salida'), destino: (c.nombre.split(' – ')[1] || 'Meta'), largo: L, marca: 0 },
  }[modo];
  ui.modosHud.montar(modo, datos);
  const e = { modo }, torre = [], coches = [];
  const zona = Q.get('zona') === '1';
  return {
    frame(h) {
      const t = Math.max(0, sim.t);
      if (modo === 'derrape') {
        Object.assign(e, { puntos: Math.round(310 * t), enJuego: 2350, mult: 4, barra: 0.72, combo: t > 1, derrapando: true, angulo: 0.5, cerca: t > 20, medalla: 0, objetivo: 6000, objetivoN: 1, desde: 0, mejor: datos.mejor, vuelta: h.vuelta, vueltas: h.vueltas });
        e.total = e.puntos + e.enJuego;
        const U = datos.umbrales; let m = 0; for (let i = 1; i < 5; i++) if (e.total >= U[i]) m = i;
        e.medalla = m; e.objetivoN = m < 4 ? m + 1 : 0; e.objetivo = m < 4 ? U[m + 1] : 0; e.desde = U[m];
      } else if (modo === 'radares') {
        Object.assign(e, { suma: t > 10 ? 323.9 : 0, n: t > 10 ? 2 : 0, de: 6, sig: 2, dist: Math.max(20, 480 - t * 9), marca: 0, marcaSuma: datos.marcaSuma, ultima: null, vuelta: h.vuelta, vueltas: 2 });
      } else if (modo === 'eliminacion') {
        const O = sim.coches.slice().sort((a, b) => b.s - a.s);
        if (zona) { O.splice(O.indexOf(me), 1); O.splice(O.length - 1, 0, me); }
        const fuera = O.pop();
        torre.length = 0;
        O.forEach((x, i) => torre.push({ nombre: nombre(x), color: x.color, yo: x === me, fuera: false, zona: i === O.length - 1, hueco: i ? 0.6 + i * 0.9 : null }));
        torre.push({ nombre: nombre(fuera), color: fuera.color, yo: false, fuera: true, zona: false, hueco: null });
        Object.assign(e, { activo: true, quedan: O.length, total: sim.coches.length, ronda: 1, rondas: sim.coches.length - 1, punto: 'Meta', puntoVuelta: 2, dist: Math.max(0, 640 - t * 12), yoFuera: false,
          zona, peligro: zona ? 0.7 : 2.4, ultimo: zona ? nombre(me) : nombre(O[O.length - 1]), penultimo: nombre(O[O.length - 2]), fuera: '', torre });
        h.puesto = O.indexOf(me) + 1; h.de = O.length;
      } else if (modo === 'punta') {
        coches.length = 0;
        for (const x of sim.coches) coches.push({ k: Math.max(0, Math.min(1, x.s / L)), color: x.color, yo: x === me, nombre: nombre(x) });
        const O = sim.coches.slice().sort((a, b) => b.s - a.s), i = O.indexOf(me);
        Object.assign(e, { coches, falta: Math.max(0, L - me.s), k: Math.max(0, Math.min(1, me.s / L)), delante: O[i - 1] ? nombre(O[i - 1]) : '', detras: O[i + 1] ? nombre(O[i + 1]) : '', hDelante: O[i - 1] ? 1.4 : null, hDetras: O[i + 1] ? 0.9 : null, marca: 0, origen: datos.origen, destino: datos.destino });
      }
      ui.modosHud.frame(e);
    },
    // lo que añade el modo a los resultados de la demo
    resultados(r) {
      const yo = r.tabla.find((f) => f.yo);
      if (modo === 'derrape' || modo === 'radares') {
        const der = modo === 'derrape', v = der ? 21960 : 924.7;
        const riv = [['Marta', 0.97], ['Jordi', 0.91], ['Nil', 1.04], ['Laia', 0.86]].map(([n, k], i) => ({ nombre: n, coche: ['urbano', 'gt', 'rally', 'deportivo'][i % 4], total: Math.round(v * k * 10) / 10, puntos: Math.round(v * k * 10) / 10, yo: false, abandono: false }));
        const mio = { ...yo, total: v, puntos: v };
        r.tabla = sim.o.campeonato ? [mio, ...riv].sort((a, b) => b.puntos - a.puntos) : [mio];
        r.solo = true; r.puesto = r.tabla.indexOf(mio) + 1; r.de = r.tabla.length;
        r.modoRes = der
          ? { tipo: 'derrape', puntos: v, medalla: 3, umbrales: datos.umbrales, record: true, antes: datos.mejor, medallaNueva: true, medallaAntes: 2, combo: 8, banco: 7340, combos: 14, perdidos: 2, tiempo: 46.3, metros: 1270, derrapeMax: 6.1, porVuelta: [10420, 11540], acabado: true }
          : { tipo: 'radares', suma: v, record: true, antes: datos.marcaSuma, ref: 960, vmax: 176.2, acabado: true,
            radares: [{ nombre: 'Radar 1', mejor: 162.4, antes: 158.1, recta: 410, ref: 168 }, { nombre: 'Radar 2', mejor: 170.3, antes: 171.6, recta: 520, ref: 178 }, { nombre: 'Radar 3', mejor: 131.9, antes: 0, recta: 300, ref: 134 }],
            lecturas: [{ i: 0, kmh: 158.9 }, { i: 1, kmh: 170.3 }, { i: 2, kmh: 131.9 }, { i: 0, kmh: 162.4 }, { i: 1, kmh: 168.8 }, { i: 2, kmh: 130.4 }] };
      } else if (modo === 'eliminacion') {
        const fuera = Q.get('fuera') === '1', n = r.tabla.length;
        const orden = r.tabla.slice();
        if (fuera) { orden.splice(orden.indexOf(yo), 1); orden.splice(n - 2, 0, yo); }
        r.tabla = orden.map((f, i) => ({ ...f, eliminado: i ? { ronda: n - i, vuelta: Math.ceil((n - i) / 1), punto: 'Meta' } : null }));
        r.puesto = r.tabla.findIndex((f) => f.yo) + 1; r.de = n;
        r.modoRes = { tipo: 'eliminacion', puesto: r.puesto, record: r.puesto === 1, antes: 3, rondas: n - 1, superadas: n - r.puesto, ganador: r.tabla[0].nombre, yoFuera: r.puesto > 1, orden: r.tabla.slice(1).reverse().map((f) => f.nombre) };
      } else if (modo === 'punta') {
        r.modoRes = { tipo: 'punta', origen: datos.origen, destino: datos.destino, largo: L, record: true, antes: r.total + 2840, ms: r.total };
      }
      return r;
    },
  };
}
