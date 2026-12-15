// Los cuatro modos como pruebas de una copa (game/campeonato.js los registra con registrarModo). Sin DOM ni three.js
// (las pruebas de Node importan el campeonato). solo: sin rivales en pista; la parrilla de la copa corre en
// simulado con su ritmo (game/modos/base.js, rivalesSimulados) para repartir los puntos.
export const MODOS_COPA = {
  eliminacion: {
    nombre: 'Eliminación', ico: 'modo-elim',
    texto: (p) => (p.vueltas > 1 ? p.vueltas + ' vueltas' : 'Una vuelta') + ', cae el último',
    opciones: (p) => ({ modo: 'eliminacion', vueltas: p.vueltas }),
  },
  derrape: {
    nombre: 'Derrape', ico: 'modo-derrape', solo: true,
    texto: (p) => (p.vueltas > 1 ? p.vueltas + ' vueltas' : 'Una vuelta') + ' por puntos',
    opciones: (p) => ({ modo: 'derrape', vueltas: p.vueltas || 1 }),
  },
  radares: {
    nombre: 'Radares', ico: 'modo-radar', solo: true,
    texto: () => 'Suma de velocidades',
    opciones: (p) => ({ modo: 'radares', vueltas: p.vueltas || 1 }),
  },
  punta: {
    nombre: 'Punta a punta', ico: 'modo-punta',
    texto: () => 'Una pasada',
    opciones: () => ({ modo: 'punta', vueltas: 1 }),
  },
};
