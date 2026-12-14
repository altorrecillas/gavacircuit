// Pruebas en Node de la librería del juego (src/net/api.js): el formato GCF1, la identidad
// del dispositivo y que ninguna llamada lanza errores ni se queda colgada sin servidor.
// No necesitan `wrangler dev`: el servidor se imita con node:http.
// Ejecutar con: npm test

import { test, after } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { prepararCircuitos } from "../src/circuitos.js";
import { validarFantasma } from "../src/validar.js";
import { CIRCUITOS_PRUEBA, recorrido, muestrear, empaquetar, msNormal } from "./ayuda.js";

// localStorage de mentira (Node no tiene). Se pone antes de cargar la librería.
function almacen(inicial = {}) {
  const datos = new Map(Object.entries(inicial));
  return {
    datos,
    getItem: (k) => (datos.has(k) ? datos.get(k) : null),
    setItem: (k, v) => void datos.set(k, String(v)),
    removeItem: (k) => void datos.delete(k),
  };
}
const ponerAlmacen = (a) => Object.defineProperty(globalThis, "localStorage", { value: a, configurable: true, writable: true });
const ponerPagina = (hostname) => Object.defineProperty(globalThis, "location", { value: hostname ? { hostname } : undefined, configurable: true, writable: true });

// Cada copia de la librería empieza de cero (dirección por defecto, sin identidad en memoria).
let copias = 0;
const cargar = () => import(`../../src/net/api.js?copia=${++copias}`);

ponerAlmacen(almacen());
const api = await cargar();

const anillo = prepararCircuitos(CIRCUITOS_PRUEBA).porId.get("anillo");

// ---------------------------------------------------------------- GCF1

test("codifica el formato GCF1 exactamente: cabecera y campos de cada muestra", () => {
  const muestras = [
    { x: 1.234, y: 12.34, z: -5.678, yaw: Math.PI / 2, pitch: 3.5, roll: -10, steer: -1, flags: 0xb5 },
    { x: -2147.4836, y: -3.2, z: 19999.999, yaw: -Math.PI / 4, pitch: -0.5, roll: 0, steer: 0.5, flags: 0 },
  ];
  const bytes = api.codificarFantasma(muestras, 61234);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.length, 16 + 2 * 16);
  const v = new DataView(bytes.buffer);
  assert.equal(String.fromCharCode(...bytes.subarray(0, 4)), "GCF1");
  assert.equal(v.getUint16(4, true), 1); // versión
  assert.equal(v.getUint16(6, true), 100); // periodo
  assert.equal(v.getUint32(8, true), 2); // n
  assert.equal(v.getUint32(12, true), 61234); // ms
  // Los primeros bytes, uno a uno (little endian).
  assert.deepEqual([...bytes.subarray(0, 16)], [0x47, 0x43, 0x46, 0x31, 1, 0, 100, 0, 2, 0, 0, 0, 0x32, 0xef, 0, 0]);

  assert.equal(v.getInt32(16, true), 1234); // x en mm
  assert.equal(v.getInt32(20, true), -5678); // z en mm
  assert.equal(v.getInt16(24, true), 1234); // y en cm
  assert.equal(v.getInt16(26, true), 16384); // rumbo: π/2 → 0,5 · 32767
  assert.equal(v.getInt8(28), 7); // cabeceo: grados · 2
  assert.equal(v.getInt8(29), -20); // balanceo
  assert.equal(v.getInt8(30), -127); // volante
  assert.equal(v.getUint8(31), 0xb5); // marcas
  assert.deepEqual([...bytes.subarray(16, 32)], [0xd2, 0x04, 0, 0, 0xd2, 0xe9, 0xff, 0xff, 0xd2, 0x04, 0x00, 0x40, 7, 0xec, 0x81, 0xb5]);

  assert.equal(v.getInt32(32, true), -2147484);
  assert.equal(v.getInt32(36, true), 19999999);
  assert.equal(v.getInt16(40, true), -320);
  assert.equal(v.getInt16(42, true), -8192);
  assert.equal(v.getInt8(44), -1);
  assert.equal(v.getInt8(46), 64);

  // Es el mismo resultado que da el codificador de las pruebas, escrito aparte.
  assert.deepEqual(bytes, empaquetar(muestras, 61234));
});

test("decodifica lo que codifica, con la precisión del formato", () => {
  const ms = msNormal(anillo);
  const muestras = muestrear(recorrido(anillo), ms).map((m, i) => ({
    ...m,
    y: 20 + Math.sin(i / 7) * 5,
    pitch: Math.sin(i / 5) * 8,
    roll: Math.cos(i / 9) * 4,
    steer: Math.sin(i / 3),
    flags: api.marcas({ freno: i % 4 === 0, derrape: i % 10 === 0, marcha: 1 + (i % 5) }),
  }));
  const bytes = api.codificarFantasma(muestras, ms);
  assert.deepEqual(bytes, empaquetar(muestras, ms));
  const vuelto = api.decodificarFantasma(bytes);
  assert.deepEqual([vuelto.version, vuelto.periodo, vuelto.ms, vuelto.muestras.length], [1, 100, ms, muestras.length]);
  assert.equal(api.PERIODO_FANTASMA, 100);
  muestras.forEach((m, i) => {
    const d = vuelto.muestras[i];
    assert.deepEqual(Object.keys(d).sort(), ["flags", "pitch", "roll", "steer", "x", "y", "yaw", "z"]);
    assert.ok(Math.abs(d.x - m.x) <= 0.00051 && Math.abs(d.z - m.z) <= 0.00051, `posición de la muestra ${i}`);
    assert.ok(Math.abs(d.y - m.y) <= 0.0051, `altura de la muestra ${i}`);
    assert.ok(Math.abs(d.yaw - m.yaw) <= 0.0001, `rumbo de la muestra ${i}`);
    assert.ok(Math.abs(d.pitch - m.pitch) <= 0.26 && Math.abs(d.roll - m.roll) <= 0.26, `inclinación de la muestra ${i}`);
    assert.ok(Math.abs(d.steer - m.steer) <= 0.004, `volante de la muestra ${i}`);
    assert.equal(d.flags, m.flags);
  });
  // Volver a codificar lo decodificado da los mismos bytes.
  assert.deepEqual(api.codificarFantasma(vuelto.muestras, vuelto.ms), bytes);
  // Admite también un ArrayBuffer y una vista que no empieza en el byte 0.
  assert.deepEqual(api.decodificarFantasma(bytes.buffer.slice(0)), vuelto);
  const desplazado = new Uint8Array(bytes.length + 5);
  desplazado.set(bytes, 5);
  assert.deepEqual(api.decodificarFantasma(desplazado.subarray(5)), vuelto);

  // Y el servidor da por buena la vuelta codificada por la librería.
  const r = validarFantasma(bytes, anillo, ms);
  assert.equal(r.ok, true, `${r.error} ${r.detalle}`);
});

test("recorta los valores que no caben y trata como 0 los campos que faltan", () => {
  const una = (m) => api.decodificarFantasma(api.codificarFantasma([m], 5000)).muestras[0];
  const base = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, steer: 0, flags: 0 };
  assert.deepEqual(una({}), base);
  assert.deepEqual(una({ x: NaN, y: undefined, z: null, yaw: NaN, pitch: "x", steer: NaN }), base);
  assert.equal(una({ ...base, pitch: 90 }).pitch, 63.5);
  assert.equal(una({ ...base, roll: -90 }).roll, -63.5);
  assert.equal(una({ ...base, steer: 3 }).steer, 1);
  assert.equal(una({ ...base, steer: -3 }).steer, -1);
  assert.equal(una({ ...base, y: 1000 }).y, 327.67);
  assert.equal(una({ ...base, y: -1000 }).y, -327.68);
  assert.equal(una({ ...base, x: 5e6 }).x, 2147483.647);
  assert.equal(una({ ...base, flags: 0x1ff }).flags, 0xff);
  // El rumbo se guarda entre -π y π, dé las vueltas que dé.
  for (const [yaw, esperado] of [[0.3, 0.3], [0.3 + 2 * Math.PI, 0.3], [0.3 - 6 * Math.PI, 0.3], [-2.5, -2.5], [4, 4 - 2 * Math.PI], [Math.PI, Math.PI]]) {
    assert.ok(Math.abs(Math.abs(una({ ...base, yaw }).yaw) - Math.abs(esperado)) < 0.0001, `rumbo ${yaw}`);
    assert.ok(Math.abs(Math.sin(una({ ...base, yaw }).yaw) - Math.sin(esperado)) < 0.0002, `rumbo ${yaw}`);
  }
  assert.equal(api.decodificarFantasma(api.codificarFantasma([], 5000)).muestras.length, 0);
});

test("marcas de una muestra: freno, freno de mano, marcha atrás, derrape y marcha", () => {
  assert.equal(api.marcas(), 0);
  assert.equal(api.marcas({ freno: true }), 0b0001);
  assert.equal(api.marcas({ frenoMano: true }), 0b0010);
  assert.equal(api.marcas({ marchaAtras: true }), 0b0100);
  assert.equal(api.marcas({ derrape: true }), 0b1000);
  assert.equal(api.marcas({ marcha: 5 }), 0x50);
  assert.equal(api.marcas({ freno: true, derrape: true, marcha: 15 }), 0xf9);
  for (let byte = 0; byte < 256; byte++) assert.equal(api.marcas(api.leerMarcas(byte)), byte);
  assert.deepEqual(api.leerMarcas(0x36), { freno: false, frenoMano: true, marchaAtras: true, derrape: false, marcha: 3 });
});

test("no decodifica lo que no es un fantasma", () => {
  const bueno = api.codificarFantasma(muestrear(recorrido(anillo), 30000), 30000);
  assert.notEqual(api.decodificarFantasma(bueno), null);
  const cambiado = (i, valor) => {
    const b = bueno.slice();
    b[i] = valor;
    return b;
  };
  for (const malo of [null, undefined, "GCF1", 5, [], new Uint8Array(0), new Uint8Array(15), bueno.slice(0, -1), bueno.slice(0, 20), cambiado(3, 0x32), cambiado(4, 2), cambiado(8, bueno[8] + 1)]) {
    assert.equal(api.decodificarFantasma(malo), null);
  }
});

// ---------------------------------------------------------------- identidad

test("la identidad se crea una vez y se guarda en localStorage (gavacircuit.id)", async () => {
  const guardado = almacen();
  ponerAlmacen(guardado);
  const a = await cargar();
  const yo = a.identidad();
  assert.match(yo.jugador, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  assert.match(yo.clave, /^[0-9a-f]{64}$/);
  assert.deepEqual(a.identidad(), yo);
  assert.deepEqual([...guardado.datos.keys()], ["gavacircuit.id"]);
  assert.deepEqual(JSON.parse(guardado.getItem("gavacircuit.id")), yo);

  // Otra carga de la página encuentra la misma.
  const b = await cargar();
  assert.deepEqual(b.identidad(), yo);
  // Dos dispositivos distintos, dos identidades.
  ponerAlmacen(almacen());
  const otra = (await cargar()).identidad();
  assert.notEqual(otra.jugador, yo.jugador);
  assert.notEqual(otra.clave, yo.clave);

  // Si lo guardado está estropeado, se crea una nueva y se guarda.
  for (const roto of ["no es json", "{}", '{"jugador":"x","clave":"y"}', "null"]) {
    const estropeado = almacen({ "gavacircuit.id": roto });
    ponerAlmacen(estropeado);
    const nueva = (await cargar()).identidad();
    assert.match(nueva.jugador, /^[0-9a-f-]{36}$/);
    assert.deepEqual(JSON.parse(estropeado.getItem("gavacircuit.id")), nueva);
  }

  // Sin localStorage (modo privado): funciona igual, con una identidad para esa sesión.
  ponerAlmacen({
    getItem() {
      throw new Error("bloqueado");
    },
    setItem() {
      throw new Error("bloqueado");
    },
  });
  const c = await cargar();
  const temporal = c.identidad();
  assert.match(temporal.clave, /^[0-9a-f]{64}$/);
  assert.deepEqual(c.identidad(), temporal);
  ponerAlmacen(almacen());
});

test("la dirección del servidor: local en localhost, la publicada en el resto", async () => {
  const PUBLICA = "https://gavacircuit.servidor-multijugador.workers.dev";
  assert.deepEqual(api.configurar(), { base: PUBLICA, espera: 6000 }); // en Node no hay página
  for (const [pagina, base] of [
    ["localhost", "http://127.0.0.1:8788"],
    ["127.0.0.1", "http://127.0.0.1:8788"],
    ["altorrecillas.github.io", PUBLICA],
    ["circuit.torrecillas.cat", PUBLICA],
  ]) {
    ponerPagina(pagina);
    assert.equal((await cargar()).configurar().base, base, pagina);
  }
  ponerPagina(null);
  const a = await cargar();
  assert.deepEqual(a.configurar({ base: "http://ejemplo.test:1234///" }), { base: "http://ejemplo.test:1234", espera: 6000 });
  assert.deepEqual(a.configurar({ espera: 250 }), { base: "http://ejemplo.test:1234", espera: 250 });
  assert.deepEqual(a.configurar({ base: "", espera: -1 }), { base: "http://ejemplo.test:1234", espera: 250 });
});

// ---------------------------------------------------------------- sin servidor

// Servidor de mentira: cada prueba decide qué contesta.
let contestar = (req, res) => res.end("{}");
const recibidas = [];
const falso = http.createServer((req, res) => {
  const trozos = [];
  req.on("data", (d) => trozos.push(d));
  req.on("end", () => {
    recibidas.push({ metodo: req.method, url: req.url, cabeceras: req.headers, cuerpo: Buffer.concat(trozos).toString("utf8") });
    contestar(req, res);
  });
});
await new Promise((r) => falso.listen(0, "127.0.0.1", r));
const BASE_FALSA = `http://127.0.0.1:${falso.address().port}`;
after(() => {
  falso.closeAllConnections();
  falso.close();
});

const todas = (a, bytes) => [
  () => a.clasificacion("anillo"),
  () => a.clasificacion("anillo", { coche: "garraf", limite: 10, desde: 20 }),
  () => a.cerca("anillo"),
  () => a.resumen(),
  () => a.diario(),
  () => a.fantasma("abcdefabcdef"),
  () => a.enviarTiempo({ circuito: "anillo", coche: "urbano", nombre: "Ana", ms: 30000, sectores: [1, 2, 3], version: 1, fantasma: bytes }),
];

test("sin servidor, todas las llamadas devuelven null y ninguna lanza errores", async () => {
  const a = await cargar();
  const bytes = a.codificarFantasma(muestrear(recorrido(anillo), 30000), 30000);
  // Un puerto en el que no escucha nadie.
  const cerrado = http.createServer();
  await new Promise((r) => cerrado.listen(0, "127.0.0.1", r));
  const puerto = cerrado.address().port;
  await new Promise((r) => cerrado.close(r));
  a.configurar({ base: `http://127.0.0.1:${puerto}` });
  for (const llamada of todas(a, bytes)) assert.equal(await llamada(), null);
  // Una dirección que no existe.
  a.configurar({ base: "http://servidor-que-no-existe.invalid", espera: 1500 });
  for (const llamada of todas(a, bytes)) assert.equal(await llamada(), null);
});

test("si el servidor no contesta a tiempo, la llamada se corta y devuelve null", async () => {
  const a = await cargar();
  const bytes = a.codificarFantasma(muestrear(recorrido(anillo), 30000), 30000);
  a.configurar({ base: BASE_FALSA, espera: 150 });

  contestar = () => {}; // acepta la petición y se calla
  for (const llamada of todas(a, bytes)) {
    const t0 = performance.now();
    assert.equal(await llamada(), null);
    const dt = performance.now() - t0;
    assert.ok(dt >= 100 && dt < 1500, `tardó ${dt.toFixed(0)} ms`);
  }
  // Manda las cabeceras y deja el cuerpo a medias.
  contestar = (req, res) => {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.write('{"tiempos": [');
  };
  for (const llamada of todas(a, bytes)) assert.equal(await llamada(), null);
  // Por defecto se esperan 6 segundos.
  assert.equal((await cargar()).configurar().espera, 6000);
});

test("respuestas que no se entienden o errores del servidor: null (o el rechazo, al enviar un tiempo)", async () => {
  const a = await cargar();
  const bytes = a.codificarFantasma(muestrear(recorrido(anillo), 30000), 30000);
  a.configurar({ base: BASE_FALSA, espera: 2000 });

  contestar = (req, res) => res.writeHead(502, { "Content-Type": "text/html" }).end("<h1>Bad gateway</h1>");
  for (const llamada of todas(a, bytes)) assert.equal(await llamada(), null);
  contestar = (req, res) => res.writeHead(200, { "Content-Type": "text/html" }).end("<h1>Hola</h1>");
  for (const llamada of todas(a, bytes).filter((_, i) => i !== 5)) assert.equal(await llamada(), null); // (un fantasma son bytes cualesquiera)
  contestar = (req, res) => res.writeHead(404, { "Content-Type": "application/json" }).end('{"error":"circuito_desconocido","detalle":"ese circuito no existe"}');
  for (const llamada of todas(a, bytes).slice(0, 6)) assert.equal(await llamada(), null);

  // Al enviar un tiempo, el rechazo del servidor llega entero.
  contestar = (req, res) => res.writeHead(422, { "Content-Type": "application/json" }).end('{"error":"fantasma_salto","detalle":"salto de 30 m"}');
  assert.deepEqual(await todas(a, bytes)[6](), { aceptado: false, error: "fantasma_salto", detalle: "salto de 30 m", estado: 422 });
  contestar = (req, res) => res.writeHead(429, { "Content-Type": "application/json" }).end('{"error":"demasiados_envios","detalle":"espera","espera":1234}');
  assert.deepEqual(await todas(a, bytes)[6](), { aceptado: false, error: "demasiados_envios", detalle: "espera", espera: 1234, estado: 429 });

  // Llamadas mal hechas: tampoco lanzan errores.
  assert.equal(await a.clasificacion("anillo", null), null);
  assert.equal((await a.enviarTiempo()).aceptado, false);
  assert.equal((await a.enviarTiempo(null)).aceptado, false);
  // Un fantasma que no es un Uint8Array no llega a enviarse.
  recibidas.length = 0;
  const sinBytes = await a.enviarTiempo({ circuito: "anillo", coche: "urbano", nombre: "Ana", ms: 30000, sectores: [1, 2, 3], version: 1, fantasma: "texto" });
  assert.equal(sinBytes.aceptado, false);
  assert.equal(recibidas.length, 0);
});

test("pide lo que el servidor espera: rutas, parámetros y el tiempo como petición simple (sin comprobación previa de CORS)", async () => {
  ponerAlmacen(almacen());
  const a = await cargar();
  a.configurar({ base: BASE_FALSA, espera: 2000 });
  const yo = a.identidad();
  const ms = 30037;
  const bytes = a.codificarFantasma(muestrear(recorrido(anillo), ms), ms);
  contestar = (req, res) => {
    if (req.url.startsWith("/api/fantasma/")) return res.writeHead(200, { "Content-Type": "application/octet-stream" }).end(Buffer.from(bytes));
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ aceptado: true, eco: req.url }));
  };
  recibidas.length = 0;

  assert.equal((await a.clasificacion("anillo")).eco, "/api/clasificacion?circuito=anillo&coche=todos&limite=50&desde=0");
  assert.equal((await a.clasificacion("diario-2026-12-13", { coche: "garraf", limite: 10, desde: 20 })).eco, "/api/clasificacion?circuito=diario-2026-12-13&coche=garraf&limite=10&desde=20");
  assert.equal((await a.cerca("anillo")).eco, `/api/clasificacion/cerca?circuito=anillo&jugador=${yo.jugador}&radio=3`);
  assert.equal((await a.cerca("anillo", "11111111-2222-4333-8444-555555555555", 5)).eco, "/api/clasificacion/cerca?circuito=anillo&jugador=11111111-2222-4333-8444-555555555555&radio=5");
  assert.equal((await a.resumen()).eco, `/api/resumen?jugador=${yo.jugador}`);
  assert.equal((await a.resumen(null)).eco, "/api/resumen");
  assert.equal((await a.diario()).eco, "/api/diario");
  assert.deepEqual(await a.fantasma("abc123abc123"), bytes);
  assert.equal(recibidas.at(-1).url, "/api/fantasma/abc123abc123");
  assert.ok(recibidas.every((p) => p.metodo === "GET" && p.cuerpo === "" && !("content-type" in p.cabeceras)));

  const r = await a.enviarTiempo({ circuito: "anillo", coche: "urbano", nombre: "Ana", ms, sectores: [10000, 10000, 10037], version: 2, fantasma: bytes });
  assert.equal(r.aceptado, true);
  const peticion = recibidas.at(-1);
  assert.equal(peticion.metodo, "POST");
  assert.equal(peticion.url, "/api/tiempo");
  // text/plain es una de las tres clases de cuerpo que el navegador manda sin preguntar antes.
  assert.match(peticion.cabeceras["content-type"], /^text\/plain/);
  const cuerpo = JSON.parse(peticion.cuerpo);
  assert.deepEqual(
    { ...cuerpo, fantasma: "" },
    { circuito: "anillo", coche: "urbano", nombre: "Ana", jugador: yo.jugador, clave: yo.clave, ms, sectores: [10000, 10000, 10037], version: "2", fantasma: "" },
  );
  assert.deepEqual(new Uint8Array(Buffer.from(cuerpo.fantasma, "base64")), bytes);
  // Sin versión no se inventa una: el servidor la rechazará.
  await a.enviarTiempo({ circuito: "anillo", coche: "urbano", nombre: "Ana", ms, sectores: [1], fantasma: bytes });
  assert.equal("version" in JSON.parse(recibidas.at(-1).cuerpo), false);
  assert.equal(cuerpo.fantasma, Buffer.from(bytes).toString("base64"));

  // Con otra identidad (por ejemplo, la importada de otro dispositivo).
  await a.enviarTiempo({ circuito: "anillo", coche: "urbano", nombre: "Ana", ms, sectores: [1], version: "2", fantasma: bytes, jugador: "11111111-2222-4333-8444-555555555555", clave: "clave-de-otro-dispositivo" });
  const otro = JSON.parse(recibidas.at(-1).cuerpo);
  assert.deepEqual([otro.jugador, otro.clave], ["11111111-2222-4333-8444-555555555555", "clave-de-otro-dispositivo"]);

  // Un fantasma grande (30 minutos) también se codifica en base64 sin problemas.
  const largo = new Uint8Array(300 * 1024).map((_, i) => i * 7);
  await a.enviarTiempo({ circuito: "anillo", coche: "urbano", nombre: "Ana", ms, sectores: [1], version: "2", fantasma: largo });
  assert.deepEqual(new Uint8Array(Buffer.from(JSON.parse(recibidas.at(-1).cuerpo).fantasma, "base64")), largo);
});
