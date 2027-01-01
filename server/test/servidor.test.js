// Pruebas del servidor: arranca `wrangler dev` en local (puerto 8798, con una base de datos
// D1 nueva en .wrangler/pruebas) y le habla por HTTP como lo hará el juego.
// Usan los circuitos que haya en src/game/data/circuitos.json, sean los que sean: las
// vueltas se generan a partir de sus puertas (ver ayuda.js).
// Ejecutar con: npm test

import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { COCHES, diarioDe, fechaUTC } from "../src/circuitos.js";
import { circuitosReales, envio, rechazos, identidadNueva, msNormal, longitudRecta, recorrido, muestrear, sectoresDe } from "./ayuda.js";
import * as api from "../../src/net/api.js";

// La librería del juego guarda la identidad en localStorage, que en Node no existe.
Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem() {} }, configurable: true });

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WRANGLER = path.join("node_modules", "wrangler", "bin", "wrangler.js");
const ESTADO = path.join(".wrangler", "pruebas"); // base de datos local solo para esta ejecución
const PUERTO = 8798;
const BASE = `http://127.0.0.1:${PUERTO}`;
const ORIGEN = "http://127.0.0.1:8140"; // el juego en local
const ENTORNO = { ...process.env, WRANGLER_SEND_METRICS: "false" };
const DIA = 86400000;

// Circuitos con los que se prueba: el primero cerrado y, si lo hay, uno abierto.
const catalogo = circuitosReales();
const principal = catalogo.lista.find((c) => c.cerrado) ?? catalogo.lista[0];
const otro = catalogo.lista.find((c) => c !== principal && !c.cerrado) ?? catalogo.lista.find((c) => c !== principal) ?? principal;

// Dos retos diarios antiguos, sembrados en la base de datos antes de arrancar, para probar
// que los de más de DIAS_DIARIO días (30 en wrangler.jsonc) se borran solos.
const RETO_CADUCADO = `diario-${fechaUTC(Date.now() - 40 * DIA)}`;
const RETO_RECIENTE = `diario-${fechaUTC(Date.now() - 10 * DIA)}`;
const SIEMBRA = `
  INSERT INTO tiempos (id, circuito, coche, jugador, nombre, ms, sectores, version, fecha, fantasma) VALUES
    ('caducado0001', '${RETO_CADUCADO}', 'urbano', '00000000-0000-4000-8000-000000000001', 'Antiguo', 60000, '[60000]', 'fis-0', ${Date.now() - 40 * DIA}, X'47434631'),
    ('reciente0001', '${RETO_RECIENTE}', 'urbano', '00000000-0000-4000-8000-000000000001', 'Antiguo', 60000, '[60000]', 'fis-0', ${Date.now() - 10 * DIA}, X'47434631');
  INSERT INTO totales (circuito, coche, n) VALUES ('${RETO_CADUCADO}', 'urbano', 1), ('${RETO_RECIENTE}', 'urbano', 1);
`;

let servidor;
let salida = "";

before(async () => {
  let ocupado = false;
  try {
    await fetch(`${BASE}/api/salud`, { signal: AbortSignal.timeout(1000) });
    ocupado = true;
  } catch {}
  assert.equal(ocupado, false, `ya hay un servidor en el puerto ${PUERTO}: ciérralo antes de lanzar las pruebas`);

  fs.rmSync(path.join(RAIZ, ESTADO), { recursive: true, force: true });
  const migracion = spawnSync(process.execPath, [WRANGLER, "d1", "migrations", "apply", "DB", "--local", "--persist-to", ESTADO], {
    cwd: RAIZ,
    env: ENTORNO,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(migracion.status, 0, `no se han podido aplicar las migraciones:\n${migracion.stdout}\n${migracion.stderr}`);
  const siembra = spawnSync(process.execPath, [WRANGLER, "d1", "execute", "DB", "--local", "--persist-to", ESTADO, "--command", SIEMBRA.replace(/\s+/g, " ")], {
    cwd: RAIZ,
    env: ENTORNO,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
  assert.equal(siembra.status, 0, `no se han podido sembrar los datos de prueba:\n${siembra.stdout}\n${siembra.stderr}`);

  servidor = spawn(process.execPath, [WRANGLER, "dev", "--port", String(PUERTO), "--ip", "127.0.0.1", "--persist-to", ESTADO], {
    cwd: RAIZ,
    env: ENTORNO,
    stdio: ["ignore", "pipe", "pipe"],
  });
  servidor.stdout.on("data", (d) => (salida += d));
  servidor.stderr.on("data", (d) => (salida += d));
  const limite = Date.now() + 60000;
  while (Date.now() < limite) {
    try {
      if ((await fetch(`${BASE}/api/salud`)).ok) return;
    } catch {}
    await espera(300);
  }
  throw new Error(`wrangler dev no arrancó:\n${salida}`);
});

after(async () => {
  if (servidor && servidor.exitCode === null) {
    const fin = new Promise((r) => servidor.once("exit", r));
    servidor.kill();
    await Promise.race([fin, espera(5000)]);
  }
  fs.rmSync(path.join(RAIZ, ESTADO), { recursive: true, force: true });
});

const espera = (ms) => new Promise((r) => setTimeout(r, ms));

// Cada prueba envía desde una IP distinta para no gastar el límite por hora de las demás.
let ips = 0;
const ipNueva = () => `10.20.${++ips}.1`;

async function leer(respuesta) {
  const texto = await respuesta.text();
  let datos = null;
  try {
    datos = JSON.parse(texto);
  } catch {}
  return { estado: respuesta.status, datos, texto, cabeceras: respuesta.headers };
}

const get = async (ruta, cabeceras = { Origin: ORIGEN }) => leer(await fetch(`${BASE}${ruta}`, { headers: cabeceras }));

// POST /api/tiempo como lo manda el navegador: el JSON como texto, con Origin.
async function post(cuerpo, { ip = ipNueva(), origen = ORIGEN, ruta = "/api/tiempo" } = {}) {
  const cabeceras = { "Content-Type": "text/plain;charset=UTF-8", "CF-Connecting-IP": ip };
  if (origen) cabeceras.Origin = origen;
  return leer(await fetch(`${BASE}${ruta}`, { method: "POST", headers: cabeceras, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) }));
}

// Envía una vuelta válida y comprueba que se acepta. Devuelve la respuesta.
async function aceptado(cuerpo, opciones) {
  const r = await post(cuerpo, opciones);
  assert.equal(r.estado, 200, `${r.estado} ${r.texto}`);
  assert.equal(r.datos.aceptado, true);
  return r.datos;
}

const clasificacion = async (id, extra = "") => (await get(`/api/clasificacion?circuito=${id}${extra}`)).datos;

// ---------------------------------------------------------------- lo básico

test("salud, rutas que no existen y métodos que no tocan", async () => {
  const salud = await get("/api/salud");
  assert.equal(salud.estado, 200);
  assert.equal(salud.datos.ok, true);
  assert.match(salud.datos.version, /^\d+\.\d+\.\d+$/);
  assert.deepEqual(salud.datos.circuitos, { version: catalogo.version, n: catalogo.lista.length });
  assert.equal(salud.cabeceras.get("cache-control"), "no-store");

  for (const ruta of ["/", "/api", "/api/", "/api/nada", "/api/fantasma/", "/api/fantasma/MAYUSCULAS", "/api/clasificacion/lejos", "/api/constructor"]) {
    const r = await get(ruta);
    assert.equal(r.estado, 404, ruta);
    assert.equal(r.datos.error, "no_encontrado", ruta);
    assert.equal(typeof r.datos.detalle, "string");
  }

  const borrar = await leer(await fetch(`${BASE}/api/salud`, { method: "DELETE", headers: { Origin: ORIGEN } }));
  assert.equal(borrar.estado, 405);
  assert.equal(borrar.datos.error, "metodo_no_permitido");
  const leerTiempo = await get("/api/tiempo");
  assert.equal(leerTiempo.estado, 405);
  assert.equal(leerTiempo.cabeceras.get("allow"), "POST, OPTIONS");
  const publicar = await leer(await fetch(`${BASE}/api/clasificacion?circuito=${principal.id}`, { method: "POST", headers: { Origin: ORIGEN }, body: "{}" }));
  assert.equal(publicar.estado, 405);
});

test("CORS: responde a las webs permitidas y rechaza las demás", async () => {
  for (const origen of ["http://127.0.0.1:8140", "http://localhost:8140", "http://localhost:5173", "https://altorrecillas.github.io", "https://torrecillas.cat", "https://circuit.torrecillas.cat"]) {
    const r = await get("/api/diario", { Origin: origen });
    assert.equal(r.estado, 200, origen);
    assert.equal(r.cabeceras.get("access-control-allow-origin"), origen);
    assert.match(r.cabeceras.get("vary"), /Origin/);
  }
  for (const origen of ["https://web-ajena.com", "https://torrecillas.cat.web-ajena.com", "http://altorrecillas.github.io", "https://127.0.0.1:8140", "null"]) {
    for (const ruta of ["/api/diario", "/api/salud", `/api/clasificacion?circuito=${principal.id}`]) {
      const r = await get(ruta, { Origin: origen });
      assert.equal(r.estado, 403, `${origen} ${ruta}`);
      assert.equal(r.datos.error, "origen_no_permitido");
      assert.equal(r.cabeceras.get("access-control-allow-origin"), null);
    }
  }
  // Sin Origin (curl, la barra del navegador) se puede leer, y no hace falta CORS.
  const sinOrigen = await get("/api/diario", {});
  assert.equal(sinOrigen.estado, 200);
  assert.equal(sinOrigen.cabeceras.get("access-control-allow-origin"), null);

  // Comprobación previa (preflight).
  const previa = await fetch(`${BASE}/api/tiempo`, {
    method: "OPTIONS",
    headers: { Origin: ORIGEN, "Access-Control-Request-Method": "POST", "Access-Control-Request-Headers": "content-type" },
  });
  assert.equal(previa.status, 204);
  assert.equal(previa.headers.get("access-control-allow-origin"), ORIGEN);
  assert.match(previa.headers.get("access-control-allow-methods"), /POST/);
  assert.match(previa.headers.get("access-control-allow-headers"), /Content-Type/i);
  assert.equal(previa.headers.get("access-control-max-age"), "86400");
  const previaAjena = await fetch(`${BASE}/api/tiempo`, { method: "OPTIONS", headers: { Origin: "https://web-ajena.com", "Access-Control-Request-Method": "POST" } });
  assert.equal(previaAjena.status, 403);
  assert.equal(previaAjena.headers.get("access-control-allow-origin"), null);
  await previaAjena.text();

  // Los tiempos solo se envían desde las webs permitidas: ni desde otra, ni sin Origin.
  const cuerpo = envio(otro.id, otro);
  const ajeno = await post(cuerpo, { origen: "https://web-ajena.com" });
  assert.equal(ajeno.estado, 403);
  assert.equal(ajeno.datos.error, "origen_no_permitido");
  const sin = await post(cuerpo, { origen: null });
  assert.equal(sin.estado, 403);
  assert.equal(sin.datos.error, "origen_no_permitido");
  assert.equal((await clasificacion(otro.id)).total, 0);
});

test("sin tiempos: clasificaciones vacías y parámetros no válidos", async () => {
  const tabla = await clasificacion(principal.id);
  assert.deepEqual(tabla, { circuito: principal.id, coche: "todos", total: 0, desde: 0, tiempos: [] });

  const nadie = await get(`/api/clasificacion/cerca?circuito=${principal.id}&jugador=${identidadNueva().jugador}`);
  assert.equal(nadie.estado, 200);
  assert.deepEqual(nadie.datos.tiempos, []);

  const menu = (await get("/api/resumen")).datos;
  assert.deepEqual(
    menu.circuitos,
    catalogo.lista.map((c) => ({ circuito: c.id, total: 0, record: null, tuyo: null })),
  );
  assert.equal(menu.diario.total, 0);
  assert.equal(menu.diario.record, null);

  for (const [ruta, estado, error] of [
    ["/api/clasificacion", 404, "circuito_desconocido"],
    ["/api/clasificacion?circuito=no-existe", 404, "circuito_desconocido"],
    ["/api/clasificacion?circuito=diario-2026-02-30", 404, "circuito_desconocido"],
    [`/api/clasificacion?circuito=${principal.id}&coche=tractor`, 400, "coche_desconocido"],
    ["/api/clasificacion/cerca?circuito=no-existe&jugador=x", 404, "circuito_desconocido"],
    [`/api/clasificacion/cerca?circuito=${principal.id}`, 400, "jugador_invalido"],
    [`/api/clasificacion/cerca?circuito=${principal.id}&jugador=yo`, 400, "jugador_invalido"],
    ["/api/resumen?jugador=yo", 400, "jugador_invalido"],
    ["/api/fantasma/000000000000", 404, "fantasma_no_encontrado"],
  ]) {
    const r = await get(ruta);
    assert.equal(r.estado, estado, ruta);
    assert.equal(r.datos.error, error, ruta);
    assert.ok(r.datos.detalle.length > 0);
  }
});

// ---------------------------------------------------------------- enviar tiempos
// Las pruebas siguientes van en orden y comparten la clasificación del circuito principal.

const T = msNormal(principal);
const ana = identidadNueva();
const berta = identidadNueva();
const carles = identidadNueva();
const dani = identidadNueva();
const ids = {}; // id de la fila de cada jugador en el circuito principal

test("guarda la primera vuelta, descarga su fantasma byte a byte y solo la sustituye si se mejora", async () => {
  const ip = ipNueva();
  const primera = envio(principal.id, principal, { ms: T, quien: ana, nombre: "Ana", coche: "urbano", version: "fis-1" });
  const r1 = await aceptado(primera, { ip });
  assert.deepEqual({ ...r1, id: "" }, { aceptado: true, mejora: true, puesto: 1, total: 1, record: true, id: "", mejor: T, nombre: "Ana" });
  assert.match(r1.id, /^[0-9a-z]{12}$/);

  // El fantasma vuelve idéntico, como bytes y con caché larga (no cambia nunca).
  const descarga = await fetch(`${BASE}/api/fantasma/${r1.id}`, { headers: { Origin: ORIGEN } });
  assert.equal(descarga.status, 200);
  assert.equal(descarga.headers.get("content-type"), "application/octet-stream");
  assert.equal(descarga.headers.get("cache-control"), "public, max-age=31536000, immutable");
  assert.equal(descarga.headers.get("access-control-allow-origin"), ORIGEN);
  const enviados = Buffer.from(primera.fantasma, "base64");
  const recibidos = Buffer.from(await descarga.arrayBuffer());
  assert.equal(recibidos.length, enviados.length);
  assert.ok(recibidos.equals(enviados), "el fantasma descargado no es idéntico al enviado");

  // Una vuelta peor y una igual se aceptan, pero no sustituyen a la guardada.
  for (const ms of [T + 1500, T]) {
    const r = await aceptado(envio(principal.id, principal, { ms, quien: ana, nombre: "Ana", coche: "marina" }), { ip });
    assert.deepEqual(r, { aceptado: true, mejora: false, puesto: 1, total: 1, record: false, id: r1.id, mejor: T, nombre: "Ana" });
  }
  let tabla = await clasificacion(principal.id);
  assert.equal(tabla.total, 1);
  assert.equal(tabla.tiempos.length, 1);
  const filaAna = tabla.tiempos[0];
  assert.deepEqual(
    { ...filaAna, fecha: "" },
    { puesto: 1, id: r1.id, nombre: "Ana", coche: "urbano", ms: T, sectores: primera.sectores, fecha: "", fantasma: true },
  );
  assert.equal(new Date(filaAna.fecha).toISOString(), filaAna.fecha);
  assert.ok(Math.abs(Date.parse(filaAna.fecha) - Date.now()) < 60000);

  // Una vuelta mejor, con otro coche: la fila se sustituye y recibe un id nuevo.
  const mejor = envio(principal.id, principal, { ms: T - 1200, quien: ana, nombre: "Ana", coche: "garraf", version: "fis-2" });
  const r2 = await aceptado(mejor, { ip });
  assert.deepEqual({ ...r2, id: "" }, { aceptado: true, mejora: true, puesto: 1, total: 1, record: true, id: "", mejor: T - 1200, nombre: "Ana" });
  assert.notEqual(r2.id, r1.id);
  ids.ana = r2.id;

  tabla = await clasificacion(principal.id);
  assert.equal(tabla.total, 1);
  assert.deepEqual(
    tabla.tiempos.map((t) => [t.id, t.coche, t.ms, t.sectores]),
    [[r2.id, "garraf", T - 1200, mejor.sectores]],
  );
  assert.equal((await clasificacion(principal.id, "&coche=urbano")).total, 0);
  assert.equal((await clasificacion(principal.id, "&coche=garraf")).total, 1);

  // El fantasma antiguo ya no existe; el nuevo es el de la vuelta mejor.
  assert.equal((await get(`/api/fantasma/${r1.id}`)).estado, 404);
  const nuevo = Buffer.from(await (await fetch(`${BASE}/api/fantasma/${r2.id}`)).arrayBuffer());
  assert.ok(nuevo.equals(Buffer.from(mejor.fantasma, "base64")));
});

test("ordena por tiempo y, a igualdad, por antigüedad; puestos, totales, filtro por coche y páginas", async () => {
  // Berta iguala el tiempo de Ana (queda detrás: llegó después), Carles es más rápido y Dani más lento.
  const rb = await aceptado(envio(principal.id, principal, { ms: T - 1200, quien: berta, nombre: "Berta", coche: "urbano" }));
  assert.deepEqual([rb.mejora, rb.puesto, rb.total, rb.record], [true, 2, 2, false]);
  const rc = await aceptado(envio(principal.id, principal, { ms: T - 3000, quien: carles, nombre: "Carles", coche: "garraf" }));
  assert.deepEqual([rc.mejora, rc.puesto, rc.total, rc.record], [true, 1, 3, true]);
  const rd = await aceptado(envio(principal.id, principal, { ms: T + 500, quien: dani, nombre: "Dani", coche: "marina" }));
  assert.deepEqual([rd.mejora, rd.puesto, rd.total, rd.record], [true, 4, 4, false]);
  Object.assign(ids, { berta: rb.id, carles: rc.id, dani: rd.id });

  const tabla = await clasificacion(principal.id);
  assert.equal(tabla.total, 4);
  assert.deepEqual(
    tabla.tiempos.map((t) => [t.puesto, t.nombre, t.ms, t.coche, t.id]),
    [
      [1, "Carles", T - 3000, "garraf", ids.carles],
      [2, "Ana", T - 1200, "garraf", ids.ana],
      [3, "Berta", T - 1200, "urbano", ids.berta],
      [4, "Dani", T + 500, "marina", ids.dani],
    ],
  );
  assert.ok(Date.parse(tabla.tiempos[1].fecha) < Date.parse(tabla.tiempos[2].fecha));

  // Por coche: solo los tiempos hechos con ese coche, y el puesto cuenta entre ellos.
  const garraf = await clasificacion(principal.id, "&coche=garraf");
  assert.equal(garraf.coche, "garraf");
  assert.equal(garraf.total, 2);
  assert.deepEqual(garraf.tiempos.map((t) => [t.puesto, t.nombre]), [[1, "Carles"], [2, "Ana"]]);
  assert.deepEqual((await clasificacion(principal.id, "&coche=rambla")).tiempos, []);
  assert.equal((await clasificacion(principal.id, "&coche=todos")).total, 4);

  // Páginas.
  const pagina = await clasificacion(principal.id, "&limite=2&desde=1");
  assert.equal(pagina.total, 4);
  assert.equal(pagina.desde, 1);
  assert.deepEqual(pagina.tiempos.map((t) => [t.puesto, t.nombre]), [[2, "Ana"], [3, "Berta"]]);
  assert.deepEqual((await clasificacion(principal.id, "&limite=1")).tiempos.map((t) => t.nombre), ["Carles"]);
  assert.deepEqual((await clasificacion(principal.id, "&desde=4")).tiempos, []);
  assert.equal((await clasificacion(principal.id, "&limite=abc&desde=-5")).tiempos.length, 4); // valores por defecto
  assert.equal((await clasificacion(principal.id, "&limite=100000")).tiempos.length, 4);

  // Dani mejora hasta igualar a Carles: queda segundo (Carles lo hizo antes) y cambia de coche.
  const rd2 = await aceptado(envio(principal.id, principal, { ms: T - 3000, quien: dani, nombre: "Dani", coche: "garraf" }));
  assert.deepEqual([rd2.mejora, rd2.puesto, rd2.total, rd2.record], [true, 2, 4, false]);
  ids.dani = rd2.id;
  assert.deepEqual((await clasificacion(principal.id)).tiempos.map((t) => t.nombre), ["Carles", "Dani", "Ana", "Berta"]);
  assert.equal((await clasificacion(principal.id, "&coche=marina")).total, 0);
  assert.equal((await clasificacion(principal.id, "&coche=garraf")).total, 3);

  // Y Berta bate el récord.
  const rb2 = await aceptado(envio(principal.id, principal, { ms: T - 3001, quien: berta, nombre: "Berta", coche: "urbano" }));
  assert.deepEqual([rb2.mejora, rb2.puesto, rb2.total, rb2.record], [true, 1, 4, true]);
  ids.berta = rb2.id;
  assert.deepEqual((await clasificacion(principal.id)).tiempos.map((t) => [t.puesto, t.nombre]), [[1, "Berta"], [2, "Carles"], [3, "Dani"], [4, "Ana"]]);
});

test("cerca: la fila del jugador con sus vecinas", async () => {
  const cerca = async (quien, extra = "") => (await get(`/api/clasificacion/cerca?circuito=${principal.id}&jugador=${quien.jugador}${extra}`)).datos;
  // Orden actual: Berta, Carles, Dani, Ana.
  const dePrimera = await cerca(berta, "&radio=1");
  assert.deepEqual([dePrimera.circuito, dePrimera.total, dePrimera.puesto, dePrimera.tuyo], [principal.id, 4, 1, ids.berta]);
  assert.deepEqual(dePrimera.tiempos.map((t) => [t.puesto, t.nombre]), [[1, "Berta"], [2, "Carles"]]);

  const deTercero = await cerca(dani, "&radio=1");
  assert.deepEqual([deTercero.puesto, deTercero.tuyo], [3, ids.dani]);
  assert.deepEqual(deTercero.tiempos.map((t) => [t.puesto, t.nombre]), [[2, "Carles"], [3, "Dani"], [4, "Ana"]]);
  // Las filas tienen la misma forma que en la clasificación.
  const tabla = await clasificacion(principal.id);
  assert.deepEqual(deTercero.tiempos, tabla.tiempos.slice(1, 4));

  const deUltima = await cerca(ana); // radio 3 por defecto
  assert.equal(deUltima.puesto, 4);
  assert.deepEqual(deUltima.tiempos, tabla.tiempos);
  assert.deepEqual((await cerca(carles, "&radio=0")).tiempos.map((t) => t.nombre), ["Carles"]);
  assert.deepEqual((await cerca(carles, "&radio=2")).tiempos.map((t) => t.nombre), ["Berta", "Carles", "Dani", "Ana"]);
  // El UUID vale también en mayúsculas.
  assert.equal((await get(`/api/clasificacion/cerca?circuito=${principal.id}&jugador=${dani.jugador.toUpperCase()}`)).datos.puesto, 3);

  // Quien no tiene tiempo en ese circuito.
  const nadie = await cerca(identidadNueva());
  assert.deepEqual(nadie.tiempos, []);
  assert.equal(nadie.puesto, null);
});

test("resumen: récord y tiempo propio de cada circuito en una sola petición", async () => {
  const general = (await get("/api/resumen")).datos;
  assert.deepEqual(general.circuitos.map((c) => c.circuito), catalogo.lista.map((c) => c.id));
  const delPrincipal = general.circuitos.find((c) => c.circuito === principal.id);
  assert.deepEqual(delPrincipal, {
    circuito: principal.id,
    total: 4,
    record: { nombre: "Berta", coche: "urbano", ms: T - 3001, id: ids.berta },
    tuyo: null,
  });
  for (const c of general.circuitos) {
    if (c.circuito !== principal.id) assert.deepEqual(c, { circuito: c.circuito, total: 0, record: null, tuyo: null });
  }
  const hoy = diarioDe(fechaUTC(Date.now()), catalogo);
  assert.deepEqual(general.diario, { ...hoy, total: 0, record: null, tuyo: null });

  const deAna = (await get(`/api/resumen?jugador=${ana.jugador}`)).datos;
  assert.deepEqual(deAna.circuitos.find((c) => c.circuito === principal.id), {
    circuito: principal.id,
    total: 4,
    record: { nombre: "Berta", coche: "urbano", ms: T - 3001, id: ids.berta },
    // (delante: quien va justo por encima; de los dos empatados a T - 3000, el que llegó después)
    tuyo: { ms: T - 1200, puesto: 4, coche: "garraf", id: ids.ana, delante: { nombre: "Dani", ms: T - 3000 } },
  });
  const deBerta = (await get(`/api/resumen?jugador=${berta.jugador}`)).datos;
  assert.deepEqual(deBerta.circuitos.find((c) => c.circuito === principal.id).tuyo, { ms: T - 3001, puesto: 1, coche: "urbano", id: ids.berta, delante: null });
  // Un jugador sin tiempos ve lo mismo que nadie.
  assert.deepEqual((await get(`/api/resumen?jugador=${identidadNueva().jugador}`)).datos, general);
});

test("la clave: solo el dispositivo que creó al jugador puede enviar sus tiempos", async () => {
  const eva = identidadNueva();
  const ms = msNormal(otro);
  const r1 = await aceptado(envio(otro.id, otro, { ms, quien: eva, nombre: "Eva" }));
  assert.equal(r1.mejora, true);

  // Otro dispositivo, con el mismo jugador y otra clave: ni mejorando el tiempo.
  const impostor = { jugador: eva.jugador, clave: identidadNueva().clave };
  const robo = await post(envio(otro.id, otro, { ms: ms - 2000, quien: impostor, nombre: "Impostor" }));
  assert.equal(robo.estado, 403);
  assert.equal(robo.datos.error, "clave_incorrecta");
  // Tampoco en otro circuito.
  const robo2 = await post(envio(principal.id, principal, { ms: T + 9000, quien: impostor, nombre: "Impostor" }));
  assert.equal(robo2.estado, 403);
  let fila = (await get(`/api/clasificacion/cerca?circuito=${otro.id}&jugador=${eva.jugador}&radio=0`)).datos.tiempos[0];
  assert.deepEqual([fila.id, fila.nombre, fila.ms], [r1.id, "Eva", ms]);

  // Con la clave buena, sí.
  const r2 = await aceptado(envio(otro.id, otro, { ms: ms - 2000, quien: eva, nombre: "Eva" }));
  assert.equal(r2.mejora, true);
  fila = (await get(`/api/clasificacion/cerca?circuito=${otro.id}&jugador=${eva.jugador}&radio=0`)).datos.tiempos[0];
  assert.deepEqual([fila.id, fila.nombre, fila.ms], [r2.id, "Eva", ms - 2000]);
});

test("los nombres se guardan limpios, y solo la primera vuelta pone el de la cuenta", async () => {
  const quien = identidadNueva();
  const ip = ipNueva();
  const fila = async (c) => (await get(`/api/clasificacion/cerca?circuito=${c.id}&jugador=${quien.jugador}&radio=0`)).datos.tiempos[0];

  const r1 = await aceptado(envio(otro.id, otro, { ms: msNormal(otro) + 4000, quien, nombre: "  <b>Fèlix</b>   el\tRàpid & cia. " }), { ip });
  assert.equal(r1.nombre, "bFèlix/b el Ràpi"); // sin < > &, espacios de más fuera, 16 caracteres
  assert.equal((await fila(otro)).nombre, "bFèlix/b el Ràpi");
  // Otro nombre en una vuelta no cambia el de la cuenta (podría venir de un aparato que no se ha enterado del cambio).
  const r2 = await aceptado(envio(principal.id, principal, { ms: T + 4000, quien, nombre: "Otro" }), { ip });
  assert.equal(r2.nombre, "bFèlix/b el Ràpi");
  assert.equal(r2.nombreOcupado, undefined);
  // Se cambia en /api/cuenta, y cambia en todos sus tiempos.
  const c = await post({ ...quien, nombre: "  Fèlix " }, { ip, ruta: "/api/cuenta" });
  assert.deepEqual([c.estado, c.datos], [200, { ok: true, nombre: "Fèlix", visible: "Fèlix", aparatos: 1, tiempos: 2, titular: true }]);
  assert.equal((await fila(principal)).nombre, "Fèlix");
  assert.equal((await fila(otro)).nombre, "Fèlix");

  // Una palabrota no es un nombre: sale con el de serie, sin decir que esté ocupado.
  const grosero = identidadNueva();
  const r3 = await aceptado(envio(otro.id, otro, { ms: msNormal(otro) + 9000, quien: grosero, nombre: "ElPutoAmo" }), { ip });
  assert.deepEqual([r3.nombre, r3.nombreOcupado], [`Piloto ${grosero.jugador.slice(0, 4).toUpperCase()}`, undefined]);
});

// ---------------------------------------------------------------- cuentas

const pideCuenta = (ruta, quien, datos = {}, ip) => post({ ...quien, ...datos }, { ruta: `/api/cuenta${ruta}`, ...(ip ? { ip } : {}) });
const serieDe = (quien) => `Piloto ${quien.jugador.slice(0, 4).toUpperCase()}`;
// Los totales que se guardan, contra las filas que hay (ninguna prueba pasa de 100 en un circuito).
async function totalesCuadran(id) {
  const t = await clasificacion(id, "&limite=100");
  assert.equal(t.total, t.tiempos.length, `el total de ${id}`);
  for (const coche of COCHES) {
    const k = await clasificacion(id, `&coche=${coche}&limite=100`);
    assert.equal(k.total, t.tiempos.filter((x) => x.coche === coche).length, `el total de ${id} con ${coche}`);
  }
  return t.tiempos;
}

test("un nombre es de una sola cuenta, sin contar mayúsculas, acentos ni signos", async () => {
  const movil = identidadNueva();
  const pc = identidadNueva();
  let r = await pideCuenta("", movil, { nombre: "Ramón" });
  assert.deepEqual([r.estado, r.datos], [200, { ok: true, nombre: "Ramón", visible: "Ramón", aparatos: 1, tiempos: 0, titular: true }]);
  for (const nombre of ["Ramón", "ramon", "RAMÓN", "Ra món", "Ramon."]) {
    r = await pideCuenta("", pc, { nombre });
    assert.deepEqual([r.estado, r.datos.error], [409, "nombre_ocupado"], nombre);
  }
  assert.equal(r.datos.cuenta.visible, serieDe(pc));
  // Una vuelta con ese nombre (un juego de antes, que no pregunta) entra igual, con el de serie y avisando.
  const v = await aceptado(envio(otro.id, otro, { ms: msNormal(otro) + 41000, quien: pc, nombre: "ramón" }));
  assert.deepEqual([v.nombre, v.nombreOcupado], [serieDe(pc), true]);
  // El suyo lo puede escribir de otra manera, y al cambiarlo queda libre.
  assert.equal((await pideCuenta("", movil, { nombre: "RAMON" })).datos.nombre, "RAMON");
  assert.equal((await pideCuenta("", movil, { nombre: "Ramona" })).datos.nombre, "Ramona");
  assert.equal((await pideCuenta("", pc, { nombre: "Ramón" })).datos.nombre, "Ramón");
  assert.equal((await pideCuenta("", pc)).datos.nombre, "Ramón");

  // Los que pone el juego no son de nadie; los que no valen, tampoco.
  for (const [nombre, error] of [["Piloto", "nombre_no_permitido"], ["piloto 12AB", "nombre_no_permitido"], ["ElPutoAmo", "nombre_no_permitido"], ["A", "nombre_invalido"], [7, "nombre_invalido"]]) {
    r = await pideCuenta("", pc, { nombre });
    assert.deepEqual([r.estado, r.datos.error], [422, error], String(nombre));
  }
  // Ni con la clave de otro, ni sin Origin, ni con GET.
  assert.equal((await pideCuenta("", { jugador: pc.jugador, clave: movil.clave }, { nombre: "Robado" })).estado, 403);
  assert.equal((await post({ ...pc }, { ruta: "/api/cuenta", origen: null })).estado, 403);
  assert.equal((await get("/api/cuenta")).estado, 405);
  assert.equal((await post("{", { ruta: "/api/cuenta" })).estado, 400);
});

test("dos peticiones a la vez del mismo nombre: solo una se lo queda", async () => {
  const gente = Array.from({ length: 6 }, identidadNueva);
  const r = await Promise.all(gente.map((q) => pideCuenta("", q, { nombre: "Simultáneo" })));
  assert.deepEqual(r.map((x) => x.estado).sort(), [200, 409, 409, 409, 409, 409]);
});

test("un código une dos aparatos: quedan los mejores tiempos de los dos, con un solo nombre", async () => {
  const movil = identidadNueva();
  const pc = identidadNueva();
  const base = msNormal(otro) + 50000;
  const baseP = T + 50000;
  await aceptado(envio(otro.id, otro, { ms: base, quien: movil, nombre: "Alejandro", coche: "urbano" }));
  await aceptado(envio(principal.id, principal, { ms: baseP, quien: movil, nombre: "Alejandro", coche: "rambla" }));
  const mejorPc = await aceptado(envio(otro.id, otro, { ms: base - 700, quien: pc, nombre: "Alejandro", coche: "garraf" }));
  assert.equal(mejorPc.nombreOcupado, true);
  await aceptado(envio(principal.id, principal, { ms: baseP + 900, quien: pc, nombre: "Alejandro", coche: "marina" }));

  const c = await pideCuenta("/codigo", movil);
  assert.match(c.datos.codigo, /^[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}$/);
  assert.equal(c.datos.caduca, 600);
  // Mirar no cambia nada, y se puede escribir en minúsculas y sin el guion.
  const escrito = c.datos.codigo.toLowerCase().replace("-", " ");
  const mira = await pideCuenta("/unir", pc, { codigo: escrito });
  assert.deepEqual([mira.estado, mira.datos], [200, { ok: true, mirando: true,
    cuenta: { nombre: "Alejandro", visible: "Alejandro", aparatos: 1, tiempos: 2, titular: true }, tuya: { nombre: null, visible: serieDe(pc), aparatos: 1, tiempos: 2, titular: true } }]);
  const une = await pideCuenta("/unir", pc, { codigo: escrito, confirma: true });
  assert.deepEqual([une.estado, une.datos], [200, { ok: true, cuenta: { nombre: "Alejandro", visible: "Alejandro", aparatos: 2, tiempos: 2, titular: false } }]);

  // En cada circuito, una fila suya: la mejor de las dos.
  let filas = (await totalesCuadran(otro.id)).filter((t) => t.nombre === "Alejandro");
  assert.deepEqual(filas.map((t) => [t.id, t.ms, t.coche]), [[mejorPc.id, base - 700, "garraf"]]);
  filas = (await totalesCuadran(principal.id)).filter((t) => t.nombre === "Alejandro");
  assert.deepEqual(filas.map((t) => [t.ms, t.coche]), [[baseP, "rambla"]]);
  assert.equal((await get(`/api/fantasma/${mejorPc.id}`)).estado, 200);

  // Los dos aparatos ven y mejoran los mismos tiempos.
  for (const q of [movil, pc]) {
    const cerca = (await get(`/api/clasificacion/cerca?circuito=${otro.id}&jugador=${q.jugador}&radio=0`)).datos;
    assert.equal(cerca.tuyo, mejorPc.id);
    const res = (await get(`/api/resumen?jugador=${q.jugador}`)).datos.circuitos.find((x) => x.circuito === principal.id);
    assert.equal(res.tuyo.ms, baseP);
  }
  const peor = await aceptado(envio(otro.id, otro, { ms: base - 300, quien: movil, nombre: "Alejandro" }));
  assert.deepEqual([peor.mejora, peor.id], [false, mejorPc.id]);
  const mejor = await aceptado(envio(otro.id, otro, { ms: base - 1500, quien: pc, nombre: "Alejandro" }));
  assert.deepEqual([mejor.mejora, mejor.nombre], [true, "Alejandro"]);
  assert.equal((await totalesCuadran(otro.id)).filter((t) => t.nombre === "Alejandro").length, 1);
  // Cambiar el nombre en uno lo cambia en los dos.
  await pideCuenta("", pc, { nombre: "Álex" });
  assert.equal((await pideCuenta("", movil)).datos.nombre, "Álex");

  // El código no vale otra vez, ni uno inventado; y un aparato que ya está dentro no se une a sí mismo.
  const tercero = identidadNueva();
  for (const codigo of [c.datos.codigo, "AAAA-AAAA", "K7", "", 7, undefined]) {
    const r = await pideCuenta("/unir", tercero, { codigo, confirma: true });
    assert.deepEqual([r.estado, r.datos.error], [422, "codigo_invalido"], String(codigo));
  }
  const c2 = (await pideCuenta("/codigo", pc)).datos.codigo;
  assert.equal((await pideCuenta("/unir", movil, { codigo: c2, confirma: true })).datos.error, "misma_cuenta");
  // Pedir otro anula el anterior; y un aparato nuevo, sin nada, también se une.
  const c3 = (await pideCuenta("/codigo", movil)).datos.codigo;
  assert.equal((await pideCuenta("/unir", tercero, { codigo: c2, confirma: true })).estado, 422);
  assert.deepEqual((await pideCuenta("/unir", tercero, { codigo: c3, confirma: true })).datos.cuenta, { nombre: "Álex", visible: "Álex", aparatos: 3, tiempos: 2, titular: false });
});

test("unir: el nombre que queda, los aparatos que arrastra y los códigos usados a la vez", async () => {
  // Quien da el código no tiene nombre: se queda el de la otra cuenta.
  const [a, b, c, d] = Array.from({ length: 4 }, identidadNueva);
  await pideCuenta("", b, { nombre: "Berenguer" });
  let codigo = (await pideCuenta("/codigo", a)).datos.codigo;
  assert.equal((await pideCuenta("/unir", b, { codigo, confirma: true })).datos.cuenta.nombre, "Berenguer");
  // Si los dos tienen, el de quien da el código; y el otro queda libre.
  await pideCuenta("", c, { nombre: "Cèlia" });
  codigo = (await pideCuenta("/codigo", c)).datos.codigo;
  assert.deepEqual((await pideCuenta("/unir", a, { codigo, confirma: true })).datos.cuenta, { nombre: "Cèlia", visible: "Cèlia", aparatos: 3, tiempos: 0, titular: false }); // (con a viene b)
  assert.equal((await pideCuenta("", b)).datos.nombre, "Cèlia");
  assert.equal((await pideCuenta("", d, { nombre: "Berenguer" })).estado, 200);

  // El mismo código en varios aparatos a la vez: solo entra uno.
  codigo = (await pideCuenta("/codigo", d)).datos.codigo;
  const r = await Promise.all(Array.from({ length: 5 }, () => pideCuenta("/unir", identidadNueva(), { codigo, confirma: true })));
  assert.deepEqual(r.map((x) => x.estado).sort(), [200, 422, 422, 422, 422]);
  // Dos cuentas que se cruzan los códigos a la vez no acaban apuntándose una a otra.
  const [e, f] = [identidadNueva(), identidadNueva()];
  const [ce, cf] = await Promise.all([pideCuenta("/codigo", e), pideCuenta("/codigo", f)]);
  await Promise.all([pideCuenta("/unir", e, { codigo: cf.datos.codigo, confirma: true }), pideCuenta("/unir", f, { codigo: ce.datos.codigo, confirma: true })]);
  const { titular, ...cruzados } = (await pideCuenta("", e, { nombre: "Cruzados" })).datos; // (cuál de los dos manda depende de quién llegue antes)
  assert.equal(typeof titular, "boolean");
  assert.deepEqual(cruzados, { ok: true, nombre: "Cruzados", visible: "Cruzados", aparatos: 2, tiempos: 0 });
  assert.equal((await pideCuenta("", f)).datos.nombre, "Cruzados");
});

test("unirse mientras entran vueltas y cambios de nombre: nada se queda en la cuenta vieja", async () => {
  for (let i = 0; i < 4; i++) {
    const [movil, pc] = [identidadNueva(), identidadNueva()];
    const ms = msNormal(otro) + 60000 + i * 100;
    await aceptado(envio(otro.id, otro, { ms, quien: pc, nombre: `Corre ${i}` }));
    const codigo = (await pideCuenta("/codigo", movil)).datos.codigo;
    const [une, vuelta, nombre] = await Promise.all([
      pideCuenta("/unir", pc, { codigo, confirma: true }),
      post(envio(otro.id, otro, { ms: ms - 50, quien: pc, nombre: `Corre ${i}` })),
      pideCuenta("", pc, { nombre: `Corro ${i}` }),
    ]);
    assert.equal(une.estado, 200);
    for (const r of [vuelta, nombre]) assert.ok([200, 503].includes(r.estado), r.texto);
    const filas = (await totalesCuadran(otro.id)).filter((t) => t.ms <= ms && t.ms >= ms - 50);
    assert.equal(filas.length, 1);
    for (const q of [movil, pc]) assert.equal((await get(`/api/clasificacion/cerca?circuito=${otro.id}&jugador=${q.jugador}&radio=0`)).datos.tuyo, filas[0].id);
    assert.equal((await pideCuenta("", movil)).datos.visible, filas[0].nombre);
  }
});

test("límite de intentos con códigos: 20 por hora y por IP", async () => {
  const hastaLaHora = 3600000 - (Date.now() % 3600000);
  if (hastaLaHora < 10000) await espera(hastaLaHora + 500);
  const quien = identidadNueva();
  const ip = ipNueva();
  for (let i = 0; i < 20; i++) assert.equal((await pideCuenta("/unir", quien, { codigo: "ABCD-2345" }, ip)).estado, 422);
  const r = await pideCuenta("/unir", quien, { codigo: "ABCD-2345" }, ip);
  assert.deepEqual([r.estado, r.datos.error], [429, "demasiadas_peticiones"]);
  assert.ok(r.datos.espera > 0);
  assert.equal((await pideCuenta("", quien, {}, ip)).estado, 200); // (cada cosa lleva su cuenta)
});

// ---------------------------------------------------------------- reto diario

test("reto diario: sale de la fecha y tiene su propia clasificación", async () => {
  const r = await get("/api/diario");
  assert.equal(r.estado, 200);
  const hoy = r.datos;
  assert.deepEqual(hoy, diarioDe(hoy.fecha, catalogo));
  assert.ok(Math.abs(Date.parse(`${hoy.fecha}T12:00:00Z`) - Date.now()) <= DIA); // hoy (UTC)
  assert.equal(hoy.id, `diario-${hoy.fecha}`);
  assert.ok(catalogo.porId.has(hoy.circuito));
  assert.ok(COCHES.includes(hoy.coche));

  // Antes del primer tiempo de hoy siguen ahí los dos retos antiguos sembrados al arrancar.
  assert.deepEqual((await clasificacion(RETO_CADUCADO)).tiempos.map((t) => t.id), ["caducado0001"]);
  assert.deepEqual((await clasificacion(RETO_RECIENTE)).tiempos.map((t) => t.id), ["reciente0001"]);
  assert.equal((await get("/api/fantasma/caducado0001")).estado, 200);

  const real = catalogo.porId.get(hoy.circuito);
  const gina = identidadNueva();
  const ms = msNormal(real) + 111;
  const totalAntes = (await clasificacion(real.id)).total;
  const enviado = await aceptado(envio(hoy.id, real, { ms, quien: gina, nombre: "Gina", coche: hoy.coche }));
  assert.deepEqual([enviado.mejora, enviado.puesto, enviado.total, enviado.record], [true, 1, 1, true]);

  // Las clasificaciones admiten el id del reto, y no se mezclan con las del circuito.
  const tabla = await clasificacion(hoy.id);
  assert.deepEqual([tabla.circuito, tabla.total], [hoy.id, 1]);
  assert.deepEqual(tabla.tiempos.map((t) => [t.puesto, t.id, t.nombre, t.coche, t.ms]), [[1, enviado.id, "Gina", hoy.coche, ms]]);
  assert.equal((await clasificacion(real.id)).total, totalAntes);
  const cerca = (await get(`/api/clasificacion/cerca?circuito=${hoy.id}&jugador=${gina.jugador}`)).datos;
  assert.deepEqual([cerca.puesto, cerca.tuyo, cerca.tiempos.length], [1, enviado.id, 1]);
  const menu = (await get(`/api/resumen?jugador=${gina.jugador}`)).datos;
  assert.deepEqual(menu.diario, {
    ...hoy,
    total: 1,
    record: { nombre: "Gina", coche: hoy.coche, ms, id: enviado.id },
    tuyo: { ms, puesto: 1, coche: hoy.coche, id: enviado.id, delante: null },
  });
  assert.equal((await fetch(`${BASE}/api/fantasma/${enviado.id}`)).status, 200);

  // El de ayer sigue abierto (quien acaba la vuelta pasada la medianoche); se valida con su circuito.
  const ayer = diarioDe(fechaUTC(Date.parse(`${hoy.fecha}T00:00:00Z`) - DIA), catalogo);
  const realAyer = catalogo.porId.get(ayer.circuito);
  await aceptado(envio(ayer.id, realAyer, { quien: gina, nombre: "Gina", coche: ayer.coche }));
  assert.equal((await clasificacion(ayer.id)).total, 1);
  // Los retos de más de 30 días se han borrado al llegar el tiempo de hoy; los demás siguen.
  assert.deepEqual(await clasificacion(RETO_CADUCADO), { circuito: RETO_CADUCADO, coche: "todos", total: 0, desde: 0, tiempos: [] });
  assert.equal((await get("/api/fantasma/caducado0001")).estado, 404);
  assert.deepEqual((await clasificacion(RETO_RECIENTE)).tiempos.map((t) => [t.id, t.nombre, t.ms]), [["reciente0001", "Antiguo", 60000]]);
  assert.equal((await clasificacion(RETO_RECIENTE)).total, 1);
  // Las clasificaciones de retos pasados se pueden consultar (vacías si no hubo tiempos).
  assert.deepEqual((await clasificacion("diario-2026-01-01")).tiempos, []);
});

// ---------------------------------------------------------------- rechazos

test("rechaza con 422 y su código cada envío no válido, sin guardar nada", async () => {
  // En el circuito donde más se puede atajar entre puertas, para probar también ese rechazo.
  const circuito = [...catalogo.lista].sort((a, b) => longitudRecta(a) / a.longitud - longitudRecta(b) / b.longitud)[0];
  const antes = await clasificacion(circuito.id);
  const ip = ipNueva();
  const casos = rechazos(catalogo, circuito);
  const codigos = new Set();
  for (const caso of casos) {
    const r = await post(caso.cuerpo, { ip });
    assert.equal(r.estado, 422, `${caso.nombre}: ${r.estado} ${r.texto.slice(0, 200)}`);
    assert.equal(r.datos.error, caso.error, `${caso.nombre}: ${r.texto.slice(0, 200)}`);
    assert.equal(typeof r.datos.detalle, "string");
    assert.equal(r.cabeceras.get("access-control-allow-origin"), ORIGEN);
    codigos.add(r.datos.error);
  }
  const esperados = [
    "circuito_desconocido", "clave_invalida", "coche_desconocido", "coche_diario", "cuerpo_invalido", "diario_cerrado",
    "fantasma_base64", "fantasma_control", "fantasma_falta", "fantasma_formato", "fantasma_fuera", "fantasma_grande",
    "fantasma_meta", "fantasma_muestras", "fantasma_salida", "fantasma_salto", "fantasma_tiempo", "jugador_invalido",
    "ms_invalido", "nombre_invalido", "sectores_invalidos", "version_invalida",
  ];
  // «fantasma_corto» solo se puede provocar si las puertas del circuito dejan atajar un 15 %
  // (las pruebas del validador lo comprueban siempre, con su propio circuito).
  if (codigos.has("fantasma_corto")) esperados.push("fantasma_corto");
  assert.deepEqual([...codigos].sort(), esperados.sort());

  // La vuelta de un circuito no vale para otro.
  if (otro !== principal) {
    const cruzado = await post({ ...envio(otro.id, otro), circuito: principal.id }, { ip });
    assert.equal(cruzado.estado, 422);
  }

  // Lo que ni siquiera es un envío.
  const roto = await post('{"circuito": ', { ip });
  assert.equal(roto.estado, 400);
  assert.equal(roto.datos.error, "json_invalido");
  const vacio = await post("", { ip });
  assert.equal(vacio.estado, 400);

  // Nada de esto ha llegado a la clasificación, ni ha gastado envíos de esa IP.
  assert.deepEqual(await clasificacion(circuito.id), antes);
  const bueno = await aceptado(envio(circuito.id, circuito, { ms: msNormal(circuito) + 20000 }), { ip });
  assert.equal(bueno.total, antes.total + 1);
});

test("rechaza los envíos de más de 512 KB", async () => {
  const cuerpo = envio(otro.id, otro);
  const grande = await post({ ...cuerpo, relleno: "x".repeat(600 * 1024) });
  assert.equal(grande.estado, 413);
  assert.equal(grande.datos.error, "cuerpo_grande");

  // También si llega a trozos, sin anunciar su tamaño.
  const trozo = new TextEncoder().encode("x".repeat(64 * 1024));
  let enviados = 0;
  const flujo = new ReadableStream({
    pull(c) {
      if (enviados++ < 12) c.enqueue(trozo);
      else c.close();
    },
  });
  const r = await leer(
    await fetch(`${BASE}/api/tiempo`, { method: "POST", headers: { Origin: ORIGEN, "CF-Connecting-IP": ipNueva() }, body: flujo, duplex: "half" }),
  );
  assert.equal(r.estado, 413);
  assert.equal(r.datos.error, "cuerpo_grande");

  // Justo por debajo del límite, se lee (y se valida como cualquier otro).
  const casi = { ...cuerpo, relleno: "" };
  casi.relleno = "x".repeat(512 * 1024 - Buffer.byteLength(JSON.stringify(casi)));
  assert.equal(Buffer.byteLength(JSON.stringify(casi)), 512 * 1024);
  await aceptado(casi);
});

test("límite de abuso: 30 envíos aceptados por hora y por IP", async () => {
  // El límite va por horas de reloj: si falta poco para el cambio de hora, se espera.
  const hastaLaHora = 3600000 - (Date.now() % 3600000);
  if (hastaLaHora < 20000) await espera(hastaLaHora + 500);

  const ip = ipNueva();
  const quien = identidadNueva();
  const cuerpo = envio(otro.id, otro, { ms: msNormal(otro) + 30000, quien, nombre: "Insistente" });
  // Los rechazados no cuentan.
  for (let i = 0; i < 3; i++) assert.equal((await post({ ...cuerpo, ms: 1 }, { ip })).estado, 422);
  for (let i = 0; i < 30; i++) {
    const r = await aceptado(cuerpo, { ip });
    assert.equal(r.mejora, i === 0);
  }
  const r = await post(cuerpo, { ip });
  assert.equal(r.estado, 429, r.texto);
  assert.equal(r.datos.error, "demasiados_envios");
  const reintento = Number(r.cabeceras.get("retry-after"));
  assert.ok(reintento >= 1 && reintento <= 3600, `Retry-After: ${reintento}`);
  assert.equal(r.datos.espera, reintento);
  assert.equal(r.cabeceras.get("access-control-allow-origin"), ORIGEN);
  // Tampoco se aceptan mejoras de esa IP…
  assert.equal((await post(envio(otro.id, otro, { ms: msNormal(otro) + 25000, quien, nombre: "Insistente" }), { ip })).estado, 429);
  // …pero el mismo jugador desde otra IP sí puede, y las demás IP no se ven afectadas.
  assert.equal((await aceptado(envio(otro.id, otro, { ms: msNormal(otro) + 25000, quien, nombre: "Insistente" }))).mejora, true);
  await aceptado(envio(otro.id, otro, { ms: msNormal(otro) + 31000 }));
  // Leer no tiene límite.
  assert.equal((await get(`/api/clasificacion?circuito=${otro.id}`)).estado, 200);
});

// ---------------------------------------------------------------- la librería del juego

test("src/net/api.js contra el servidor: enviar, clasificaciones, fantasma, resumen y reto diario", async () => {
  // El navegador pone la cabecera Origin; aquí se añade a mano.
  const fetchDeNode = globalThis.fetch;
  const ip = ipNueva();
  globalThis.fetch = (url, opciones = {}) => fetchDeNode(url, { ...opciones, headers: { ...opciones.headers, Origin: ORIGEN, "CF-Connecting-IP": ip } });
  try {
    assert.equal(api.configurar({ base: `${BASE}/` }).base, BASE);
    const yo = api.identidad();
    assert.match(yo.jugador, /^[0-9a-f-]{36}$/);
    assert.deepEqual(api.identidad(), yo);

    const ms = msNormal(otro) - 4000;
    const rec = recorrido(otro);
    const muestras = muestrear(rec, ms);
    const bytes = api.codificarFantasma(muestras, ms);
    const r = await api.enviarTiempo({ circuito: otro.id, coche: "rambla", nombre: "Cliente", ms, sectores: sectoresDe(otro, rec, ms), version: "fis-1", fantasma: bytes });
    assert.equal(r.aceptado, true, JSON.stringify(r));
    assert.equal(r.mejora, true);
    assert.equal(r.mejor, ms);

    const tabla = await api.clasificacion(otro.id, { coche: "rambla", limite: 5 });
    assert.equal(tabla.coche, "rambla");
    assert.ok(tabla.tiempos.some((t) => t.id === r.id && t.nombre === "Cliente" && t.ms === ms));
    assert.ok((await api.clasificacion(otro.id)).total >= tabla.total);

    const vecinos = await api.cerca(otro.id);
    assert.equal(vecinos.tuyo, r.id);
    assert.equal(vecinos.puesto, r.puesto);
    assert.equal((await api.cerca(otro.id, yo.jugador, 0)).tiempos.length, 1);

    const menu = await api.resumen();
    assert.equal(menu.circuitos.find((c) => c.circuito === otro.id).tuyo.id, r.id);
    assert.equal((await api.resumen(null)).circuitos.find((c) => c.circuito === otro.id).tuyo, null);

    const reto = await api.diario();
    assert.equal(reto.id, `diario-${reto.fecha}`);

    // El fantasma vuelve idéntico y se decodifica a las mismas muestras.
    const descargado = await api.fantasma(r.id);
    assert.ok(descargado instanceof Uint8Array);
    assert.deepEqual(descargado, bytes);
    const vuelto = api.decodificarFantasma(descargado);
    assert.equal(vuelto.ms, ms);
    assert.equal(vuelto.muestras.length, muestras.length);
    assert.ok(Math.abs(vuelto.muestras[10].x - muestras[10].x) <= 0.0005);

    // Un rechazo del servidor llega como { aceptado: false, error, detalle, estado }.
    const malo = await api.enviarTiempo({ circuito: otro.id, coche: "tractor", nombre: "Cliente", ms, sectores: sectoresDe(otro, rec, ms), version: "fis-1", fantasma: bytes });
    assert.deepEqual([malo.aceptado, malo.error, malo.estado], [false, "coche_desconocido", 422]);
    assert.equal(typeof malo.detalle, "string");
    const impostor = await api.enviarTiempo({ circuito: otro.id, coche: "rambla", nombre: "Cliente", ms, sectores: sectoresDe(otro, rec, ms), version: "fis-1", fantasma: bytes, jugador: yo.jugador, clave: "otra-clave-distinta-0123456789" });
    assert.deepEqual([impostor.aceptado, impostor.error, impostor.estado], [false, "clave_incorrecta", 403]);

    // Lo que no existe llega como null, sin lanzar errores.
    assert.equal(await api.clasificacion("no-existe"), null);
    assert.equal(await api.fantasma("000000000000"), null);
    assert.equal(await api.cerca(otro.id, "no-es-un-uuid"), null);
  } finally {
    globalThis.fetch = fetchDeNode;
  }
});
