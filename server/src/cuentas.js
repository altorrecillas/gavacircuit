// Cuentas: un nombre es de una sola cuenta, y la misma cuenta puede usarse en el móvil y en el ordenador.
// Está hecho como en la liga de Woodpetanker's (nombre único sin contar mayúsculas ni acentos, y un código para llevarse
// la cuenta a otro aparato), con dos diferencias: el código es corto, de un solo uso, y no lleva dentro la clave (cada
// aparato conserva la suya), y al unir dos aparatos que ya tenían tiempos, se juntan.
//
//   jugadores: una fila por aparato. `cuenta` dice a qué cuenta se ha unido; si es NULL, la cuenta es él mismo.
//   Los tiempos van siempre a nombre de la cuenta, nunca del aparato que los hizo.
//   `usado` es el último día que se abrió el juego con esa cuenta: un nombre sin ningún tiempo no se guarda para siempre.
//
// Cada función devuelve { estado, datos }: el código HTTP y el JSON de la respuesta (index.js).

import { limpiarNombre, esUUID, esClave, LIMITES, NOMBRE_SUSTITUTO } from "./validar.js";

const HORA = 3600000;
const CADUCA = 10 * 60000; // ms que vale un código
const DIA = 24 * HORA;
const SIN_USAR = 30 * DIA; // un nombre de quien no tiene ningún tiempo y lleva esto sin abrir el juego queda libre
// Peticiones por hora y por IP. Un código son 8 letras de 30 (6·10¹¹): con 20 intentos no se adivina.
const POR_HORA = { cuenta: 120, codigo: 20, unir: 20, salir: 20 };
const LETRAS = "23456789ABCDEFGHJKMNPQRSTVWXYZ"; // sin 0/O, 1/I/L ni U

const mal = (estado, error, detalle, mas) => ({ estado, datos: { error, detalle, ...mas } });
const bien = (datos) => ({ estado: 200, datos });

export async function sha256(texto) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto));
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, "0")).join("");
}
export const hashClave = (jugador, clave) => sha256(`${jugador}:${clave}`);

// Letras de otros alfabetos que se ven igual que una latina, en mayúscula o en minúscula: «Аna» con la А cirílica es «Ana».
const PARECIDAS = Object.fromEntries([..."аaеeоoрpсcхxуyкkмmтtвbнhіiјjѕsһhԝwԛqүyӏlαaοoεeιiκkνnμmζzρpτtυyχxβbηhıi"].reduce((l, c, i, t) => (i % 2 ? l : [...l, [c, t[i + 1]]]), []));
// Con esto se comparan dos nombres: «Ramón», «ramon» y «RAMON.» son el mismo.
export function claveNombre(nombre) {
  // (fuera los acentos; en japonés, hindi o tailandés esas marcas son parte de la letra, y se quedan)
  const s = nombre.normalize("NFKD").replace(/(?<!(?![\p{sc=Latin}\p{sc=Greek}\p{sc=Cyrillic}])\p{L}\p{M}*)\p{M}+/gu, "")
    .toLowerCase().replace(/[\u0370-\u052fı]/g, (c) => PARECIDAS[c] ?? c);
  return s.replace(/[^\p{L}\p{M}\p{N}]+/gu, "") || s.replace(/\s+/g, "");
}
// Un nombre con letras latinas y además griegas o cirílicas solo sirve para hacerse pasar por otro.
const mezcla = (nombre) => { const s = nombre.normalize("NFKD"); return /\p{sc=Latin}/u.test(s) && /[\p{sc=Greek}\p{sc=Cyrillic}]/u.test(s); };
// El de quien todavía no tiene: «Piloto» y cuatro letras de su identificador (el mismo que enseña el juego).
export const nombreDeSerie = (cuenta) => `${NOMBRE_SUSTITUTO} ${cuenta.slice(0, 4).toUpperCase()}`;
// «Piloto» (también el que sustituye a una palabrota) y «Piloto 3F2A» no son de nadie: no se pueden reservar.
export const esDeSerie = (nombre) => /^piloto([0-9a-f]{4})?$/.test(claveNombre(nombre));
export const noVale = (nombre) => esDeSerie(nombre) || mezcla(nombre);

// Para las consultas que llevan el aparato en ?1: la cuenta a la que pertenece.
export const SQL_CUENTA = "COALESCE((SELECT cuenta FROM jugadores WHERE jugador = ?1), ?1)";
// El aparato ?1 con su clave, su cuenta y el nombre de la cuenta (ninguna fila si no se conoce).
export const SQL_APARATO = `SELECT j.clave_hash, c.jugador AS cuenta, c.nombre FROM jugadores j
  JOIN jugadores c ON c.jugador = COALESCE(j.cuenta, j.jugador) WHERE j.jugador = ?1`;

// Para poner en un lote que escribe en una cuenta leída antes: si entre medias se ha unido a otra, la fila sin hash no entra
// y se deshace todo (el lote es una transacción). El error es el de seUnio().
export const NO_UNIDA = (DB, cuenta) => DB.prepare("INSERT INTO codigos (codigo_hash, jugador, caduca) SELECT NULL, ?1, 0 WHERE EXISTS (SELECT 1 FROM jugadores WHERE jugador = ?1 AND cuenta IS NOT NULL)").bind(cuenta);
export const seUnio = (e) => /NOT NULL/i.test(String(e?.message)) && /codigo_hash/.test(String(e?.message));

// Quién pide: comprueba el identificador y la clave del cuerpo. → { jugador, hash, conocido, cuenta, nombre } o { error }
async function quien(cuerpo, DB) {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) return { error: mal(422, "cuerpo_invalido", "se esperaba un objeto JSON") };
  if (!esUUID(cuerpo.jugador)) return { error: mal(422, "jugador_invalido", "«jugador» tiene que ser un UUID") };
  if (!esClave(cuerpo.clave)) return { error: mal(422, "clave_invalida", "«clave» tiene que tener entre 16 y 128 caracteres ASCII sin espacios") };
  const jugador = cuerpo.jugador.toLowerCase();
  const [hash, fila] = await Promise.all([hashClave(jugador, cuerpo.clave), DB.prepare(SQL_APARATO).bind(jugador).first()]);
  if (fila && fila.clave_hash !== hash) return { error: mal(403, "clave_incorrecta", "la clave no es la de ese jugador") };
  return { jugador, hash, conocido: !!fila, cuenta: fila ? fila.cuenta : jugador, nombre: fila ? fila.nombre : null };
}

// De una IPv6 cuentan los primeros 64 bits: cada casa tiene ese trozo entero, y el resto lo cambia cada aparato cuando quiere.
export function redDe(ip) {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [a, b] = ip.toLowerCase().split("::"), izq = a ? a.split(":") : [], der = b ? b.split(":") : [];
  const todo = b === undefined ? izq : [...izq, ...Array(Math.max(0, 8 - izq.length - der.length)).fill("0"), ...der];
  return todo.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

// Apunta una petición de esta IP (solo una huella que cambia cada hora). null, o el error si se ha pasado.
async function gasta(tipo, ip, DB, ahora) {
  const ventana = Math.floor(ahora / HORA);
  const huella = await sha256(`${tipo}:${ventana}:${redDe(ip)}`);
  const [, r] = await DB.batch([
    DB.prepare("DELETE FROM limites WHERE ventana < ?1").bind(ventana),
    DB.prepare("INSERT INTO limites (ventana, huella, n) VALUES (?1, ?2, 1) ON CONFLICT (ventana, huella) DO UPDATE SET n = n + 1 RETURNING n").bind(ventana, huella),
  ]);
  if (r.results[0].n <= POR_HORA[tipo]) return null;
  const espera = Math.ceil(((ventana + 1) * HORA - ahora) / 1000);
  return mal(429, "demasiadas_peticiones", `demasiados intentos; prueba dentro de ${Math.ceil(espera / 60)} min`, { espera });
}

const alta = (DB, y, ahora, cuenta = null) =>
  DB.prepare("INSERT INTO jugadores (jugador, clave_hash, creado, cuenta) VALUES (?1, ?2, ?3, ?4) ON CONFLICT (jugador) DO NOTHING").bind(y.jugador, y.hash, ahora, cuenta);

// Cómo está una cuenta: { nombre (null si no ha elegido), visible (como sale en las tablas), aparatos, tiempos, titular }
// titular: si `jugador` es el aparato que la creó y no uno de los que se han unido
async function ficha(cuenta, DB, jugador = cuenta) {
  const r = await DB.prepare(
    `SELECT (SELECT nombre FROM jugadores WHERE jugador = ?1) AS nombre,
            (SELECT COUNT(*) FROM jugadores WHERE jugador = ?1 OR cuenta = ?1) AS aparatos,
            (SELECT COUNT(*) FROM tiempos WHERE jugador = ?1 AND circuito NOT LIKE 'diario-%') AS tiempos`,
  ).bind(cuenta).first();
  return { nombre: r.nombre, visible: r.nombre ?? nombreDeSerie(cuenta), aparatos: r.aparatos, tiempos: r.tiempos, titular: jugador === cuenta };
}

// POST /api/cuenta { jugador, clave, nombre? } → cómo está la cuenta de este aparato y, con `nombre`, ponérselo.
//   409 nombre_ocupado: es de otra cuenta · 422 nombre_invalido, nombre_no_permitido
export async function cuenta(cuerpo, { DB, ip, ahora }) {
  const y = await quien(cuerpo, DB);
  if (y.error) return y.error;
  const freno = await gasta("cuenta", ip, DB, ahora);
  if (freno) return freno;
  // que sigue por aquí, aunque el nombre que pida no pueda ser (como mucho una escritura al día)
  if (y.conocido) await DB.prepare("UPDATE jugadores SET usado = ?2 WHERE jugador = ?1 AND COALESCE(usado, creado) < ?3").bind(y.cuenta, ahora, ahora - DIA).run();
  if (cuerpo.nombre !== undefined && cuerpo.nombre !== null) {
    const nombre = limpiarNombre(cuerpo.nombre);
    const como = async () => ({ cuenta: await ficha(y.cuenta, DB, y.jugador) });
    if (!nombre) return mal(422, "nombre_invalido", `el nombre tiene que tener entre ${LIMITES.NOMBRE_MIN} y ${LIMITES.NOMBRE_MAX} caracteres`, await como());
    if (noVale(nombre)) return mal(422, "nombre_no_permitido", "ese nombre no se puede usar", await como());
    const clave = claveNombre(nombre);
    const ocupado = async () => mal(409, "nombre_ocupado", "ese nombre ya es de otra cuenta", { nombre, ...(await como()) });
    const suyo = await DB.prepare("SELECT jugador FROM jugadores WHERE nombre_clave = ?1 AND jugador <> ?2").bind(clave, y.cuenta).first();
    if (suyo && !(await libera(suyo.jugador, DB, ahora))) return ocupado();
    try {
      await DB.batch([
        ...(y.conocido ? [] : [alta(DB, y, ahora)]),
        NO_UNIDA(DB, y.cuenta),
        DB.prepare("UPDATE jugadores SET nombre = ?2, nombre_clave = ?3 WHERE jugador = ?1").bind(y.cuenta, nombre, clave),
        DB.prepare("UPDATE tiempos SET nombre = ?2 WHERE jugador = ?1 AND nombre <> ?2").bind(y.cuenta, nombre),
      ]);
    } catch (e) {
      if (/UNIQUE/i.test(String(e?.message))) return ocupado(); // (otro lo ha pedido a la vez)
      if (seUnio(e)) return mal(503, "reintenta", "la cuenta se acaba de unir a otra");
      throw e;
    }
  }
  return bien({ ok: true, ...(await ficha(y.cuenta, DB, y.jugador)) });
}

// Deja libre el nombre de una cuenta que no ha corrido nunca, sin más aparatos, y que lleva un mes sin abrir el juego: la de
// quien borró los datos del navegador, o nombres cogidos para que no los tenga otro. Dice si lo ha hecho.
async function libera(cuenta, DB, ahora) {
  const r = await DB.prepare(
    `UPDATE jugadores SET nombre = NULL, nombre_clave = NULL WHERE jugador = ?1 AND COALESCE(usado, creado) < ?2
       AND NOT EXISTS (SELECT 1 FROM tiempos WHERE jugador = ?1) AND NOT EXISTS (SELECT 1 FROM jugadores o WHERE o.cuenta = ?1)`,
  ).bind(cuenta, ahora - SIN_USAR).run();
  return r.meta.changes > 0;
}

// POST /api/cuenta/codigo { jugador, clave } → { codigo: "K7QM-3XPA", caduca (segundos) }
// Un código nuevo anula el anterior.
export async function codigo(cuerpo, { DB, ip, ahora }) {
  const y = await quien(cuerpo, DB);
  if (y.error) return y.error;
  const freno = await gasta("codigo", ip, DB, ahora);
  if (freno) return freno;
  const c = Array.from(crypto.getRandomValues(new Uint32Array(8)), (n) => LETRAS[n % LETRAS.length]).join("");
  await DB.batch([
    ...(y.conocido ? [] : [alta(DB, y, ahora)]),
    DB.prepare("DELETE FROM codigos WHERE jugador = ?1 OR caduca < ?2").bind(y.cuenta, ahora),
    DB.prepare("INSERT INTO codigos (codigo_hash, jugador, caduca) VALUES (?1, ?2, ?3)").bind(await sha256(`codigo:${c}`), y.cuenta, ahora + CADUCA),
  ]);
  return bien({ ok: true, codigo: `${c.slice(0, 4)}-${c.slice(4)}`, caduca: CADUCA / 1000 });
}

// POST /api/cuenta/unir { jugador, clave, codigo, confirma? }
// La cuenta de este aparato (con los que se le hubieran unido) pasa a la que ha dado el código, y en cada circuito queda la
// mejor vuelta de las dos. Pero si el aparato solo era uno de los unidos a otra cuenta, se va él solo: esa se queda como
// está, con su nombre, sus tiempos y sus aparatos (quien haya unido uno a la tuya no puede llevársela).
// Sin `confirma` no cambia nada: dice de quién es el código, para enseñarlo antes de aceptar.
// Un código usado se queda apuntado con `caduca` a cero: si se pierde la respuesta, al repetirlo ese aparato se entera de
// que ya está dentro (misma_cuenta).
export async function unir(cuerpo, { DB, ip, ahora }) {
  const y = await quien(cuerpo, DB);
  if (y.error) return y.error;
  const freno = await gasta("unir", ip, DB, ahora);
  if (freno) return freno;
  const c = typeof cuerpo.codigo === "string" ? cuerpo.codigo.toUpperCase().replace(/[^0-9A-Z]/g, "") : "";
  const hash = await sha256(`codigo:${c}`);
  const fila = c.length === 8 ? await DB.prepare("SELECT jugador, caduca FROM codigos WHERE codigo_hash = ?1").bind(hash).first() : null;
  const invalido = () => mal(422, "codigo_invalido", "ese código no es válido o ha caducado");
  if (!fila) return invalido();
  const A = fila.jugador; // la cuenta que se queda
  const B = y.cuenta; // la que se une
  if (A === B) return mal(409, "misma_cuenta", "este aparato ya usa esa cuenta", { cuenta: await ficha(A, DB, y.jugador) });
  if (fila.caduca < ahora) return invalido();
  const solo = B !== y.jugador;
  if (!cuerpo.confirma) return bien({ ok: true, mirando: true, cuenta: await ficha(A, DB), tuya: await ficha(B, DB, y.jugador) });

  const a = await DB.prepare("SELECT nombre FROM jugadores WHERE jugador = ?1").bind(A).first();
  // el nombre que queda es el de la cuenta del código; si no tenía, el de la otra
  let hereda = !solo && !a.nombre && y.nombre ? y.nombre : null;
  if (hereda && (await DB.prepare("SELECT 1 FROM jugadores WHERE nombre_clave = ?1 AND jugador NOT IN (?2, ?3)").bind(claveNombre(hereda), A, B).first())) hereda = null;
  try {
    if (solo) await DB.batch([
      DB.prepare(
        `INSERT INTO codigos (codigo_hash, jugador, caduca) SELECT NULL, ?1, 0
         WHERE NOT EXISTS (SELECT 1 FROM codigos WHERE codigo_hash = ?2 AND caduca > 0) OR EXISTS (SELECT 1 FROM jugadores WHERE jugador = ?1 AND cuenta IS NOT NULL)`,
      ).bind(A, hash),
      DB.prepare("UPDATE codigos SET caduca = 0 WHERE codigo_hash = ?1").bind(hash),
      DB.prepare("UPDATE jugadores SET cuenta = ?1 WHERE jugador = ?2").bind(A, y.jugador),
    ]);
    else await DB.batch([
      // Si el código ya se ha usado, o una de las dos se ha unido a otra entre medias, la fila sin hash no entra y se
      // deshace todo: el lote es una transacción.
      DB.prepare(
        `INSERT INTO codigos (codigo_hash, jugador, caduca) SELECT NULL, ?1, 0
         WHERE NOT EXISTS (SELECT 1 FROM codigos WHERE codigo_hash = ?3 AND caduca > 0) OR EXISTS (SELECT 1 FROM jugadores WHERE jugador IN (?1, ?2) AND cuenta IS NOT NULL)`,
      ).bind(A, B, hash),
      DB.prepare("UPDATE codigos SET caduca = 0 WHERE codigo_hash = ?1").bind(hash),
      DB.prepare("DELETE FROM codigos WHERE jugador = ?1").bind(B),
      ...(y.conocido ? [] : [alta(DB, y, ahora, A)]),
      // de cada circuito que tengan las dos, fuera la peor (a igualdad, la más nueva)
      DB.prepare(
        "DELETE FROM tiempos WHERE jugador = ?2 AND EXISTS (SELECT 1 FROM tiempos a WHERE a.jugador = ?1 AND a.circuito = tiempos.circuito AND (a.ms, a.fecha) <= (tiempos.ms, tiempos.fecha))",
      ).bind(A, B),
      DB.prepare("DELETE FROM tiempos WHERE jugador = ?1 AND EXISTS (SELECT 1 FROM tiempos b WHERE b.jugador = ?2 AND b.circuito = tiempos.circuito)").bind(A, B),
      DB.prepare("UPDATE tiempos SET jugador = ?1 WHERE jugador = ?2").bind(A, B),
      DB.prepare("UPDATE jugadores SET cuenta = ?1, nombre = NULL, nombre_clave = NULL WHERE jugador = ?2 OR cuenta = ?2").bind(A, B),
      ...(hereda ? [DB.prepare("UPDATE jugadores SET nombre = ?2, nombre_clave = ?3 WHERE jugador = ?1 AND nombre IS NULL").bind(A, hereda, claveNombre(hereda))] : []),
      // (el nombre, el que tenga ahora: se ha podido cambiar después de leerlo arriba)
      DB.prepare("UPDATE tiempos SET nombre = COALESCE((SELECT nombre FROM jugadores WHERE jugador = ?1), ?2) WHERE jugador = ?1").bind(A, nombreDeSerie(A)),
      // y se vuelven a contar los circuitos tocados
      DB.prepare(
        `UPDATE totales SET n = (SELECT COUNT(*) FROM tiempos t WHERE t.circuito = totales.circuito AND t.coche = totales.coche)
         WHERE circuito IN (SELECT circuito FROM tiempos WHERE jugador = ?1)`,
      ).bind(A),
    ]);
  } catch (e) {
    if (seUnio(e)) return invalido();
    throw e;
  }
  return bien({ ok: true, cuenta: await ficha(A, DB, y.jugador) });
}

// POST /api/cuenta/salir { jugador, clave }
// Un aparato que se había unido deja la cuenta y empieza la suya, sin nombre ni tiempos; los de la cuenta se quedan en ella.
// Desde el que la creó, los que salen son todos los demás (un móvil vendido, alguien que ya no tiene que usarla).
export async function salir(cuerpo, { DB, ip, ahora }) {
  const y = await quien(cuerpo, DB);
  if (y.error) return y.error;
  const freno = await gasta("salir", ip, DB, ahora);
  if (freno) return freno;
  if (y.cuenta !== y.jugador) await DB.prepare("UPDATE jugadores SET cuenta = NULL WHERE jugador = ?1").bind(y.jugador).run();
  else await DB.batch([
    DB.prepare("UPDATE jugadores SET cuenta = NULL WHERE cuenta = ?1").bind(y.jugador),
    DB.prepare("DELETE FROM codigos WHERE jugador = ?1").bind(y.jugador), // (ni con un código que alguno hubiera pedido antes)
  ]);
  return bien({ ok: true, ...(await ficha(y.jugador, DB)) });
}
