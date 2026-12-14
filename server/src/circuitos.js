// Catálogo de circuitos y reto diario. Módulo puro: no toca la red ni la base de datos,
// así que se prueba en Node sin arrancar el servidor (test/validar.test.js).
//
// Los circuitos llegan de src/game/data/circuitos.json (lo mantiene el juego):
//   { "version": 1, "circuitos": [ { "id", "nombre", "cerrado", "longitud", "vueltas",
//       "controles": [ { "x", "z", "dx", "dz", "ancho", "sector" }, ... ] } ] }
// `controles` son las puertas de control en orden de marcha; la 0 es la salida/meta.
// Cada puerta es un segmento centrado en (x, z), perpendicular al sentido de la marcha
// (dx, dz) y de `ancho` metros en total. Coordenadas en metros (x este, z sur).

// Coches del juego. El reto diario elige uno de esta lista.
export const COCHES = ["urbano", "rambla", "garraf", "marina"];

const RE_ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;
const RE_DIARIO = /^diario-(\d{4}-\d{2}-\d{2})$/;
const DIA = 86400000;

// Revisa y prepara la lista de circuitos. Lanza un error con el motivo si algo está mal
// (así un circuitos.json roto se ve al arrancar y no al validar una vuelta).
// Devuelve { version, lista, porId }.
export function prepararCircuitos(datos) {
  if (!datos || !Array.isArray(datos.circuitos) || datos.circuitos.length === 0) {
    throw new Error("circuitos.json: falta la lista «circuitos»");
  }
  const porId = new Map();
  const lista = datos.circuitos.map((c, i) => {
    const donde = `circuitos.json: circuito ${c?.id ?? `#${i}`}`;
    if (!c || typeof c.id !== "string" || !RE_ID.test(c.id) || c.id.startsWith("diario")) {
      throw new Error(`${donde}: id no válido (minúsculas, números y guiones; no puede empezar por «diario»)`);
    }
    if (porId.has(c.id)) throw new Error(`${donde}: id repetido`);
    if (!(Number.isFinite(c.longitud) && c.longitud > 0)) throw new Error(`${donde}: «longitud» no válida`);
    if (!Array.isArray(c.controles) || c.controles.length < 2) throw new Error(`${donde}: hacen falta al menos 2 controles`);

    const controles = c.controles.map((g, k) => {
      const modulo = Math.hypot(g?.dx, g?.dz);
      if (![g?.x, g?.z, g?.dx, g?.dz, g?.ancho].every(Number.isFinite) || !(modulo > 1e-6) || !(g.ancho > 0)) {
        throw new Error(`${donde}: control ${k} no válido`);
      }
      // El sentido de la marcha se normaliza por si no llega exactamente unitario.
      return { x: g.x, z: g.z, dx: g.dx / modulo, dz: g.dz / modulo, ancho: g.ancho, sector: g.sector === true };
    });

    const cerrado = c.cerrado === true;
    const ultimo = controles.length - 1;
    // Puertas que hay que cruzar después de salir de la 0, en orden. La última es la meta:
    // la 0 otra vez en un circuito cerrado, la última puerta en un tramo abierto.
    const orden = [];
    for (let k = 1; k <= ultimo; k++) orden.push(k);
    if (cerrado) orden.push(0);
    // Sectores: uno por cada puerta intermedia marcada con `sector`, más el que acaba en la meta.
    const sectores = orden.slice(0, -1).filter((k) => controles[k].sector).length + 1;

    const circuito = {
      id: c.id,
      nombre: String(c.nombre ?? c.id),
      cerrado,
      longitud: c.longitud,
      vueltas: Number.isInteger(c.vueltas) && c.vueltas > 0 ? c.vueltas : 1,
      controles,
      orden,
      meta: orden[orden.length - 1],
      sectores,
    };
    porId.set(circuito.id, circuito);
    return circuito;
  });
  return { version: datos.version ?? 0, lista, porId };
}

// "AAAA-MM-DD" (UTC) de un instante en ms.
export function fechaUTC(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}

// Número de día (días desde 1970, UTC) de una fecha "AAAA-MM-DD", o null si no es una fecha real.
export function numeroDeDia(fecha) {
  if (typeof fecha !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const ms = Date.parse(`${fecha}T00:00:00Z`);
  if (!Number.isFinite(ms) || fechaUTC(ms) !== fecha) return null; // 2026-02-30 y similares
  return ms / DIA;
}

// Reto diario de una fecha: { fecha, circuito, coche, id }.
// Los circuitos van rotando en el orden de la lista (nunca se repite el del día anterior
// si hay más de uno) y el coche avanza un puesto en cada vuelta a la lista, de modo que
// cada circuito acaba pasando por los cuatro coches.
export function diarioDe(fecha, catalogo) {
  const dia = numeroDeDia(fecha);
  if (dia === null) return null;
  const n = catalogo.lista.length;
  const turno = ((dia % n) + n) % n;
  const ronda = Math.floor(dia / n);
  const coche = COCHES[(((ronda + turno) % COCHES.length) + COCHES.length) % COCHES.length];
  return { fecha, circuito: catalogo.lista[turno].id, coche, id: `diario-${fecha}` };
}

// Busca un circuito por el id con el que se guardan los tiempos: el de circuitos.json
// o "diario-AAAA-MM-DD". Devuelve { id, circuito, diario } o null si no existe.
// `diario` es null en un circuito normal y { fecha, circuito, coche, id } en el reto diario.
export function resolverCircuito(id, catalogo) {
  if (typeof id !== "string") return null;
  const circuito = catalogo.porId.get(id);
  if (circuito) return { id, circuito, diario: null };
  const m = id.match(RE_DIARIO);
  if (!m) return null;
  const diario = diarioDe(m[1], catalogo);
  if (!diario) return null;
  return { id, circuito: catalogo.porId.get(diario.circuito), diario };
}

// ¿Se pueden enviar todavía tiempos a ese reto diario? Solo al de hoy y al de ayer (UTC):
// el de ayer da margen a quien acaba la vuelta pasada la medianoche.
export function diarioAbierto(fecha, ahora) {
  return fecha === fechaUTC(ahora) || fecha === fechaUTC(ahora - DIA);
}
