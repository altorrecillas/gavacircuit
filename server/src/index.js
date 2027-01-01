// Punto de entrada del Worker de Gavá Circuit: clasificaciones y vueltas fantasma.
// Guarda en D1 (binding DB) la mejor vuelta de cada jugador en cada circuito.
// Rutas (JSON salvo el fantasma; los errores son { error, detalle } con su código HTTP):
//   GET  /api/salud                                          → { ok, version, circuitos }
//   GET  /api/clasificacion?circuito=&coche=&limite=&desde=  → los mejores tiempos de un circuito
//   GET  /api/clasificacion/cerca?circuito=&jugador=&radio=  → la fila del jugador y sus vecinas
//   GET  /api/resumen?jugador=                               → récord y tu tiempo en cada circuito (para el menú)
//   POST /api/tiempo                                         → envía una vuelta con su fantasma
//   GET  /api/fantasma/<id>                                  → los bytes GCF1 de una vuelta
//   GET  /api/diario                                         → el reto de hoy
//   POST /api/cuenta, /api/cuenta/codigo, /api/cuenta/unir   → el nombre y los aparatos de una cuenta (cuentas.js)
// Las salas multijugador no están aquí: el juego usa el servidor «multijugador».

import datosCircuitos from "../../src/game/data/circuitos.json";
import { COCHES, prepararCircuitos, resolverCircuito, diarioDe, fechaUTC } from "./circuitos.js";
import { validarEnvio, esUUID } from "./validar.js";
import * as cuentas from "./cuentas.js";

const { sha256, SQL_CUENTA } = cuentas;
const VERSION = "1.1.0";
const CUERPO_MAX = 512 * 1024; // bytes de un POST con una vuelta
const CUERPO_CUENTA = 4096; // y de uno de cuentas
const ENVIOS_POR_HORA = 30; // envíos aceptados por IP en cada hora de reloj
const HORA = 3600000;
const DIA = 86400000;
const LIMITE_LISTA = 100; // filas como mucho en una página de la clasificación
const RADIO_MAX = 25;
const PARAMETROS_D1 = 90; // D1 admite 100 parámetros por consulta

// Si circuitos.json está mal, el Worker no arranca y el error dice por qué.
const CATALOGO = prepararCircuitos(datosCircuitos);

// Columnas de una fila de la clasificación. El fantasma no se lee: solo si lo hay.
const COLUMNAS = "id, nombre, coche, ms, sectores, fecha, fantasma IS NOT NULL AS f";

const RUTA_FANTASMA = /^\/api\/fantasma\/([0-9a-z]{6,32})$/;

export default {
  async fetch(request, env) {
    // Solo las webs de ORIGENES. Sin cabecera Origin (curl, la barra del navegador) se
    // puede leer, pero no enviar tiempos.
    const origen = request.headers.get("Origin");
    if (origen && !origenPermitido(origen, env.ORIGENES)) {
      return error(403, "origen_no_permitido", "esta web no puede usar el servidor");
    }

    let respuesta;
    try {
      respuesta = await atender(request, env, origen);
    } catch (e) {
      console.error("error interno:", e?.stack ?? e);
      respuesta = error(500, "error_interno", "algo ha fallado en el servidor");
    }
    if (origen) {
      respuesta.headers.set("Access-Control-Allow-Origin", origen);
      respuesta.headers.append("Vary", "Origin");
    }
    return respuesta;
  },
};

async function atender(request, env, origen) {
  const url = new URL(request.url);
  const ruta = url.pathname;
  const metodo = request.method;

  if (metodo === "OPTIONS") {
    // Comprobación previa de CORS (el cliente del juego la evita enviando el JSON como texto).
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
      },
    });
  }

  if (ruta === "/api/tiempo") {
    if (metodo !== "POST") return metodoNoPermitido("POST");
    return enviarTiempo(request, env, origen);
  }
  const deCuenta = { "/api/cuenta": cuentas.cuenta, "/api/cuenta/codigo": cuentas.codigo, "/api/cuenta/unir": cuentas.unir, "/api/cuenta/salir": cuentas.salir };
  if (Object.hasOwn(deCuenta, ruta)) {
    if (metodo !== "POST") return metodoNoPermitido("POST");
    if (!origen) return error(403, "origen_no_permitido", "las cuentas solo se usan desde la web del juego (falta Origin)");
    const { cuerpo, fallo } = await leerJSON(request, CUERPO_CUENTA);
    if (fallo) return fallo;
    const r = await deCuenta[ruta](cuerpo, { DB: env.DB, ip: request.headers.get("CF-Connecting-IP") || "local", ahora: Date.now() });
    return json(r.datos, r.estado);
  }

  const fantasma = ruta.match(RUTA_FANTASMA);
  const rutas = {
    "/api/salud": () => json({ ok: true, version: VERSION, circuitos: { version: CATALOGO.version, n: CATALOGO.lista.length } }),
    "/api/diario": () => json(diarioDe(fechaUTC(Date.now()), CATALOGO)),
    "/api/clasificacion": () => clasificacion(url, env),
    "/api/clasificacion/cerca": () => cerca(url, env),
    "/api/resumen": () => resumen(url, env),
  };
  const manejador = fantasma ? () => descargarFantasma(fantasma[1], env) : Object.hasOwn(rutas, ruta) ? rutas[ruta] : null;
  if (!manejador) return error(404, "no_encontrado", "esa ruta no existe");
  if (metodo !== "GET") return metodoNoPermitido("GET");
  return manejador();
}

// ---------------------------------------------------------------- lecturas

// GET /api/clasificacion → { circuito, coche, total, desde, tiempos: [fila] }
// Una fila por jugador (su mejor vuelta), el más rápido primero; a igualdad, el más antiguo.
// Con coche=<id> solo salen los tiempos hechos con ese coche (y `puesto` cuenta entre ellos).
async function clasificacion(url, env) {
  const destino = resolverCircuito(url.searchParams.get("circuito"), CATALOGO);
  if (!destino) return error(404, "circuito_desconocido", "ese circuito no existe");
  const coche = url.searchParams.get("coche") || "todos";
  if (coche !== "todos" && !COCHES.includes(coche)) {
    return error(400, "coche_desconocido", `coches: todos, ${COCHES.join(", ")}`);
  }
  const limite = entero(url.searchParams.get("limite"), 50, 1, LIMITE_LISTA);
  const desde = entero(url.searchParams.get("desde"), 0, 0, 1e6);

  const DB = env.DB;
  const lote =
    coche === "todos"
      ? [
          DB.prepare(`SELECT ${COLUMNAS} FROM tiempos WHERE circuito = ?1 ORDER BY ms, fecha LIMIT ?2 OFFSET ?3`).bind(destino.id, limite, desde),
          DB.prepare("SELECT COALESCE(SUM(n), 0) AS total FROM totales WHERE circuito = ?1").bind(destino.id),
        ]
      : [
          DB.prepare(`SELECT ${COLUMNAS} FROM tiempos WHERE circuito = ?1 AND coche = ?2 ORDER BY ms, fecha LIMIT ?3 OFFSET ?4`).bind(destino.id, coche, limite, desde),
          DB.prepare("SELECT COALESCE(SUM(n), 0) AS total FROM totales WHERE circuito = ?1 AND coche = ?2").bind(destino.id, coche),
        ];
  const [filas, total] = await DB.batch(lote);
  return json({
    circuito: destino.id,
    coche,
    total: total.results[0].total,
    desde,
    tiempos: filas.results.map((r, i) => fila(r, desde + i + 1)),
  });
}

// GET /api/clasificacion/cerca → { circuito, total, puesto, tuyo, tiempos: [fila] }
// La fila del jugador con `radio` filas por encima y por debajo. `tuyo` es el id de su fila.
// Si no tiene tiempo en ese circuito: { circuito, puesto: null, tuyo: null, tiempos: [] }.
async function cerca(url, env) {
  const destino = resolverCircuito(url.searchParams.get("circuito"), CATALOGO);
  if (!destino) return error(404, "circuito_desconocido", "ese circuito no existe");
  const jugador = (url.searchParams.get("jugador") || "").toLowerCase();
  if (!esUUID(jugador)) return error(400, "jugador_invalido", "«jugador» tiene que ser un UUID");
  const radio = entero(url.searchParams.get("radio"), 3, 0, RADIO_MAX);

  const DB = env.DB;
  const yo = await DB.prepare(`SELECT ${COLUMNAS} FROM tiempos WHERE jugador = ${SQL_CUENTA} AND circuito = ?2`).bind(jugador, destino.id).first();
  if (!yo) return json({ circuito: destino.id, puesto: null, tuyo: null, tiempos: [] });

  const [mejores, peores, delante, total] = await DB.batch([
    DB.prepare(`SELECT ${COLUMNAS} FROM tiempos WHERE circuito = ?1 AND (ms, fecha) < (?2, ?3) ORDER BY ms DESC, fecha DESC LIMIT ?4`).bind(destino.id, yo.ms, yo.fecha, radio),
    DB.prepare(`SELECT ${COLUMNAS} FROM tiempos WHERE circuito = ?1 AND (ms, fecha) > (?2, ?3) ORDER BY ms, fecha LIMIT ?4`).bind(destino.id, yo.ms, yo.fecha, radio),
    DB.prepare("SELECT COUNT(*) AS n FROM tiempos WHERE circuito = ?1 AND (ms, fecha) < (?2, ?3)").bind(destino.id, yo.ms, yo.fecha),
    DB.prepare("SELECT COALESCE(SUM(n), 0) AS total FROM totales WHERE circuito = ?1").bind(destino.id),
  ]);
  const puesto = delante.results[0].n + 1;
  const filas = [...mejores.results.reverse(), yo, ...peores.results];
  const primero = puesto - mejores.results.length;
  return json({
    circuito: destino.id,
    total: total.results[0].total,
    puesto,
    tuyo: yo.id,
    tiempos: filas.map((r, i) => fila(r, primero + i)),
  });
}

// GET /api/resumen → { circuitos: [ { circuito, total, record, tuyo } ], diario: { fecha, circuito, coche, id, total, record, tuyo } }
// Todo lo que enseña el menú en una sola petición: de cada circuito de circuitos.json (y
// del reto de hoy), cuántos tiempos hay, el récord y, si se da `jugador`, su tiempo, su puesto
// y quién va justo delante (`tuyo.delante`: el rival a batir que enseña el menú).
// Son dos o tres consultas en un solo viaje a D1, todas por índice.
async function resumen(url, env) {
  const jugador = (url.searchParams.get("jugador") || "").toLowerCase();
  if (jugador && !esUUID(jugador)) return error(400, "jugador_invalido", "«jugador» tiene que ser un UUID");
  const hoy = diarioDe(fechaUTC(Date.now()), CATALOGO);
  const ids = [...CATALOGO.lista.map((c) => c.id), hoy.id];

  const DB = env.DB;
  const lote = [];
  for (let i = 0; i < ids.length; i += PARAMETROS_D1) {
    const trozo = ids.slice(i, i + PARAMETROS_D1);
    const marcas = trozo.map((_, k) => `?${k + 1}`);
    lote.push(DB.prepare(`SELECT circuito, SUM(n) AS total FROM totales WHERE circuito IN (${marcas.join(", ")}) GROUP BY circuito`).bind(...trozo));
    // El récord de cada circuito: la primera entrada del índice (circuito, ms, fecha).
    lote.push(
      DB.prepare(
        `WITH c(circuito) AS (VALUES ${marcas.map((m) => `(${m})`).join(", ")})
         SELECT c.circuito, t.id, t.nombre, t.coche, t.ms FROM c
         JOIN tiempos t ON t.rowid = (SELECT x.rowid FROM tiempos x WHERE x.circuito = c.circuito ORDER BY x.ms, x.fecha LIMIT 1)`,
      ).bind(...trozo),
    );
    if (jugador) {
      lote.push(
        DB.prepare(
          // (dn, dms: quién va justo delante y con qué tiempo, por el mismo índice que el puesto, hacia atrás)
          `SELECT yo.circuito, yo.id, yo.coche, yo.ms,
                  (SELECT COUNT(*) FROM tiempos t WHERE t.circuito = yo.circuito AND (t.ms, t.fecha) < (yo.ms, yo.fecha)) + 1 AS puesto,
                  (SELECT t.nombre FROM tiempos t WHERE t.circuito = yo.circuito AND (t.ms, t.fecha) < (yo.ms, yo.fecha) ORDER BY t.ms DESC, t.fecha DESC LIMIT 1) AS dn,
                  (SELECT t.ms FROM tiempos t WHERE t.circuito = yo.circuito AND (t.ms, t.fecha) < (yo.ms, yo.fecha) ORDER BY t.ms DESC, t.fecha DESC LIMIT 1) AS dms
           FROM tiempos yo WHERE yo.jugador = ${SQL_CUENTA} AND yo.circuito IN (${trozo.map((_, k) => `?${k + 2}`).join(", ")})`,
        ).bind(jugador, ...trozo),
      );
    }
  }
  const resultados = await DB.batch(lote);

  const porCircuito = new Map(ids.map((id) => [id, { circuito: id, total: 0, record: null, tuyo: null }]));
  const porTrozo = jugador ? 3 : 2;
  resultados.forEach((r, i) => {
    for (const f of r.results) {
      const c = porCircuito.get(f.circuito);
      if (i % porTrozo === 0) c.total = f.total;
      else if (i % porTrozo === 1) c.record = { nombre: f.nombre, coche: f.coche, ms: f.ms, id: f.id };
      else c.tuyo = { ms: f.ms, puesto: f.puesto, coche: f.coche, id: f.id, delante: f.dms == null ? null : { nombre: f.dn, ms: f.dms } };
    }
  });
  const { total, record, tuyo } = porCircuito.get(hoy.id);
  return json({
    circuitos: CATALOGO.lista.map((c) => porCircuito.get(c.id)),
    diario: { ...hoy, total, record, tuyo },
  });
}

// GET /api/fantasma/<id> → los bytes GCF1. Un fantasma guardado no cambia nunca (cuando
// el jugador mejora, su fila recibe un id nuevo), así que el navegador lo guarda un año.
async function descargarFantasma(id, env) {
  const r = await env.DB.prepare("SELECT fantasma FROM tiempos WHERE id = ?1").bind(id).first();
  if (!r || r.fantasma === null) {
    return error(404, "fantasma_no_encontrado", "ese fantasma no existe o ha sido sustituido por una vuelta mejor");
  }
  // D1 devuelve los BLOB como lista de números.
  const bytes = r.fantasma instanceof ArrayBuffer ? new Uint8Array(r.fantasma) : Uint8Array.from(r.fantasma);
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/octet-stream",
      "Content-Length": String(bytes.length),
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  });
}

// ---------------------------------------------------------------- envío de un tiempo

// POST /api/tiempo, cuerpo { circuito, coche, nombre, jugador, clave, ms, sectores, version, fantasma }
//   → { aceptado: true, mejora, puesto, total, record, id, mejor, nombre, nombreOcupado? }
// El tiempo va a la cuenta de ese jugador (cuentas.js) y sale con el nombre de la cuenta, que es lo que dice `nombre`. El
// del envío solo sirve para estrenarla: si es de otra cuenta, la vuelta entra igual, como «Piloto 3F2A», y se avisa con
// `nombreOcupado` (las versiones del juego anteriores a la 0.27 no saben preguntarlo antes).
// Solo se guarda si mejora el tiempo que ese jugador tenía en ese circuito. `puesto`, `id` y
// `mejor` (ms) son siempre los de su mejor vuelta, sea esta o la anterior.
async function enviarTiempo(request, env, origen) {
  if (!origen) return error(403, "origen_no_permitido", "los tiempos solo se envían desde la web del juego (falta Origin)");

  const { cuerpo, fallo } = await leerJSON(request, CUERPO_MAX);
  if (fallo) return fallo;

  // Primero lo que no cuesta nada: un envío no válido no llega a tocar la base de datos.
  const ahora = Date.now();
  const v = validarEnvio(cuerpo, CATALOGO, ahora);
  if (!v.ok) return error(422, v.error, v.detalle);
  const d = v.datos;

  const DB = env.DB;
  const ventana = Math.floor(ahora / HORA);
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  // De la IP solo se guarda una huella, distinta en cada hora.
  const [huella, claveHash] = await Promise.all([sha256(`${ventana}:${cuentas.redDe(ip)}`), cuentas.hashClave(d.jugador, d.clave)]);

  const [limite, conocido, previo] = await DB.batch([
    DB.prepare("SELECT n FROM limites WHERE ventana = ?1 AND huella = ?2").bind(ventana, huella),
    DB.prepare(cuentas.SQL_APARATO).bind(d.jugador),
    DB.prepare(`SELECT ms FROM tiempos WHERE jugador = ${SQL_CUENTA} AND circuito = ?2`).bind(d.jugador, d.circuito),
  ]);
  if ((limite.results[0]?.n ?? 0) >= ENVIOS_POR_HORA) {
    const espera = Math.ceil(((ventana + 1) * HORA - ahora) / 1000);
    // `espera` (segundos) va también en el cuerpo: desde otra web no se puede leer Retry-After.
    return json(
      { error: "demasiados_envios", detalle: `máximo ${ENVIOS_POR_HORA} tiempos por hora; prueba dentro de ${Math.ceil(espera / 60)} min`, espera },
      429,
      { "Retry-After": String(espera) },
    );
  }
  // La primera vez que aparece un jugador se guarda el hash de su clave; después tiene que traer la misma.
  const esNuevo = conocido.results.length === 0;
  if (!esNuevo && conocido.results[0].clave_hash !== claveHash) {
    return error(403, "clave_incorrecta", "la clave no es la de ese jugador");
  }
  const cuenta = esNuevo ? d.jugador : conocido.results[0].cuenta;
  const estrena = !(conocido.results[0]?.nombre) && !cuentas.noVale(d.nombre); // la cuenta aún no tiene nombre y trae uno

  const id = idNuevo();
  const lote = [
    cuentas.NO_UNIDA(DB, cuenta),
    DB.prepare("DELETE FROM limites WHERE ventana < ?1").bind(ventana),
    DB.prepare("INSERT INTO limites (ventana, huella, n) VALUES (?1, ?2, 1) ON CONFLICT (ventana, huella) DO UPDATE SET n = n + 1").bind(ventana, huella),
  ];
  if (esNuevo) {
    lote.push(
      DB.prepare("INSERT INTO jugadores (jugador, clave_hash, creado) VALUES (?1, ?2, ?3) ON CONFLICT (jugador) DO NOTHING").bind(d.jugador, claveHash, ahora),
    );
  }
  // (OR IGNORE: si ese nombre es de otra cuenta, se queda sin él)
  if (estrena) lote.push(DB.prepare("UPDATE OR IGNORE jugadores SET nombre = ?2, nombre_clave = ?3 WHERE jugador = ?1 AND nombre IS NULL").bind(cuenta, d.nombre, cuentas.claveNombre(d.nombre)));
  const SQL_NOMBRE = "COALESCE((SELECT j.nombre FROM jugadores j WHERE j.jugador = ?1), ?2)";
  const serie = cuentas.nombreDeSerie(cuenta);
  lote.push(DB.prepare(`UPDATE tiempos SET nombre = ${SQL_NOMBRE} WHERE jugador = ?1 AND nombre <> ${SQL_NOMBRE}`).bind(cuenta, serie));

  if (previo.results.length === 0 || d.ms < previo.results[0].ms) {
    // Las tres van juntas (el lote es una transacción) y cada una comprueba por sí misma
    // si la vuelta mejora, así que los totales cuadran aunque lleguen dos envíos a la vez:
    // 1) si hay una fila peor, su coche pierde un tiempo; 2) la fila se crea o se sustituye
    // (con id nuevo); 3) si la fila ha quedado con este id, el coche nuevo gana un tiempo.
    lote.push(
      DB.prepare(
        "UPDATE totales SET n = n - 1 WHERE circuito = ?1 AND coche = (SELECT coche FROM tiempos WHERE jugador = ?2 AND circuito = ?1 AND ms > ?3)",
      ).bind(d.circuito, cuenta, d.ms),
      DB.prepare(
        `INSERT INTO tiempos (id, circuito, coche, jugador, nombre, ms, sectores, version, fecha, fantasma)
         VALUES (?3, ?4, ?5, ?1, ${SQL_NOMBRE}, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT (jugador, circuito) DO UPDATE SET
           id = excluded.id, coche = excluded.coche, nombre = excluded.nombre, ms = excluded.ms,
           sectores = excluded.sectores, version = excluded.version, fecha = excluded.fecha, fantasma = excluded.fantasma
         WHERE excluded.ms < tiempos.ms`,
      ).bind(cuenta, serie, id, d.circuito, d.coche, d.ms, JSON.stringify(d.sectores), d.version, ahora, d.fantasma.buffer),
      DB.prepare(
        `INSERT INTO totales (circuito, coche, n) SELECT ?1, ?2, 1 WHERE EXISTS (SELECT 1 FROM tiempos WHERE id = ?3)
         ON CONFLICT (circuito, coche) DO UPDATE SET n = n + 1`,
      ).bind(d.circuito, d.coche, id),
    );
    // Los retos diarios antiguos se borran solos para que la base de datos no crezca sin fin.
    const dias = Number(env.DIAS_DIARIO ?? 0);
    if (d.circuito.startsWith("diario-") && dias > 0) {
      const tope = `diario-${fechaUTC(ahora - dias * DIA)}`;
      lote.push(
        DB.prepare("DELETE FROM tiempos WHERE circuito >= 'diario-' AND circuito < ?1").bind(tope),
        DB.prepare("DELETE FROM totales WHERE circuito >= 'diario-' AND circuito < ?1").bind(tope),
      );
    }
  }

  // Cómo queda el jugador (las dos últimas consultas del lote).
  lote.push(
    DB.prepare(
      `SELECT yo.id, yo.ms, yo.nombre,
              (SELECT COUNT(*) FROM tiempos t WHERE t.circuito = yo.circuito AND (t.ms, t.fecha) < (yo.ms, yo.fecha)) + 1 AS puesto
       FROM tiempos yo WHERE yo.jugador = ?1 AND yo.circuito = ?2`,
    ).bind(cuenta, d.circuito),
    DB.prepare("SELECT COALESCE(SUM(n), 0) AS total FROM totales WHERE circuito = ?1").bind(d.circuito),
  );
  let resultados;
  try {
    resultados = await DB.batch(lote);
  } catch (e) {
    if (cuentas.seUnio(e)) return error(503, "reintenta", "la cuenta se acaba de unir a otra"); // (el juego lo manda otra vez)
    throw e;
  }
  const yo = resultados[resultados.length - 2].results[0];
  const total = resultados[resultados.length - 1].results[0].total;
  const mejora = yo.id === id;
  const r = { aceptado: true, mejora, puesto: yo.puesto, total, record: mejora && yo.puesto === 1, id: yo.id, mejor: yo.ms, nombre: yo.nombre };
  if (estrena && yo.nombre === serie) r.nombreOcupado = true;
  return json(r);
}

// El JSON del cuerpo de un POST: { cuerpo } o { fallo }, la respuesta de error.
async function leerJSON(request, max) {
  const texto = await leerCuerpo(request, max);
  if (texto === null) return { fallo: error(413, "cuerpo_grande", `el envío ocupa más de ${max} bytes`) };
  try {
    return { cuerpo: JSON.parse(texto) };
  } catch {
    return { fallo: error(400, "json_invalido", "el cuerpo no es JSON") };
  }
}

// Lee el cuerpo como texto sin pasar de `max` bytes. Devuelve null si es mayor.
async function leerCuerpo(request, max) {
  if (Number(request.headers.get("Content-Length")) > max) return null;
  if (!request.body) return "";
  const lector = request.body.getReader();
  const trozos = [];
  let total = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    total += value.byteLength;
    if (total > max) {
      await lector.cancel().catch(() => {});
      return null;
    }
    trozos.push(value);
  }
  const todo = new Uint8Array(total);
  let o = 0;
  for (const t of trozos) {
    todo.set(t, o);
    o += t.byteLength;
  }
  return new TextDecoder().decode(todo);
}

// ---------------------------------------------------------------- utilidades

function fila(r, puesto) {
  return {
    puesto,
    id: r.id,
    nombre: r.nombre,
    coche: r.coche,
    ms: r.ms,
    sectores: JSON.parse(r.sectores),
    fecha: new Date(r.fecha).toISOString(),
    fantasma: r.f === 1,
  };
}

function json(datos, estado = 200, cabeceras = {}) {
  return new Response(JSON.stringify(datos), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...cabeceras },
  });
}

function error(estado, codigo, detalle, cabeceras) {
  return json({ error: codigo, detalle }, estado, cabeceras);
}

function metodoNoPermitido(permitido) {
  return error(405, "metodo_no_permitido", `esta ruta solo admite ${permitido}`, { Allow: `${permitido}, OPTIONS` });
}

// Entero de un parámetro de la URL, con valor por defecto y recortado a [min, max].
function entero(texto, defecto, min, max) {
  const n = texto === null || texto === "" ? NaN : Number(texto);
  if (!Number.isFinite(n)) return defecto;
  return Math.min(max, Math.max(min, Math.floor(n)));
}

// Id corto y aleatorio de una fila (60 bits).
const ALFABETO = "0123456789abcdefghjkmnpqrstvwxyz";
function idNuevo() {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => ALFABETO[b & 31]).join("");
}

// Comprueba el Origin contra la lista ORIGENES (admite comodines *).
export function origenPermitido(origen, lista = "") {
  return lista
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .some((patron) => {
      const regex = new RegExp("^" + patron.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, "[^/]*") + "$");
      return regex.test(origen);
    });
}
