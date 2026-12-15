// Complementos de la sesión: lo que se añade a una carrera sin tocar session.js (daños, clima, estadísticas del piloto,
// campeonato, modos…). Cada módulo se apunta al cargarse con registrar(); al montar cada sesión se llama a su fábrica
// con la sesión ya montada (coches, pista, rivales) y lo que devuelva se queda en sesion.extras. Todos los ganchos
// son opcionales:
//   montar()           al final de Session.build(), antes de la previa (puede ser async)
//   paso(dt)           cada paso de física (1/120 s), tras mover los coches, sus choques y la carrera
//   evento(ev)         cada evento de la carrera, de cualquier coche (ev.e): salida, linea, sector, vuelta, meta, corte
//   frame(dt)          cada fotograma, tras colocar los modelos de los coches (dt = 0 en pausa)
//   hud(estado)        antes de pintar el HUD: puede añadir campos al estado que recibe ui.hud.frame
//   resultados(r)      al pedir los resultados de la sesión: puede añadir campos a r
//   dispose()          al cerrar la sesión
//   import { registrar } from './extras.js';
//   registrar((sesion) => sesion.mode === 'carrera' ? new MiCosa(sesion) : null);
const FABRICAS = [];

export function registrar(fabrica) {
  FABRICAS.push(fabrica);
  return () => { const i = FABRICAS.indexOf(fabrica); if (i >= 0) FABRICAS.splice(i, 1); };
}

export function montarExtras(sesion) {
  const out = [];
  for (const f of FABRICAS) {
    try { const x = f(sesion); if (x) out.push(x); } catch (e) { console.error('complemento de la sesión', e); }
  }
  return out;
}

// llama a un gancho de todos los complementos de la sesión (sin que el fallo de uno pare la carrera)
export function llamar(extras, gancho, a, b) {
  if (!extras) return;
  for (let i = 0; i < extras.length; i++) {
    const x = extras[i], f = x[gancho];
    if (f) try { f.call(x, a, b); } catch (e) { if (!x._fallo) { x._fallo = true; console.error('complemento', gancho, e); } }
  }
}
