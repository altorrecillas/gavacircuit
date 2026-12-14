// Utilidades de las pruebas: circuitos de ejemplo, vueltas sintéticas que pasan por las
// puertas de un circuito y la lista de envíos no válidos (con el error que les toca).
// No dependen de qué circuitos haya en circuitos.json: solo de su formato.

import fs from "node:fs";
import crypto from "node:crypto";
import { prepararCircuitos, diarioDe, fechaUTC } from "../src/circuitos.js";

const RUTA_CIRCUITOS = new URL("../../src/game/data/circuitos.json", import.meta.url);

// Los circuitos de verdad (src/game/data/circuitos.json), ya preparados.
export function circuitosReales() {
  return prepararCircuitos(JSON.parse(fs.readFileSync(RUTA_CIRCUITOS, "utf8")));
}

// Circuitos fijos para las pruebas del validador: uno cerrado de 3 sectores y un tramo
// abierto de 2. Las puertas están lo bastante separadas para que atajar en línea recta
// entre ellas se quede por debajo del 85 % de la longitud.
export const CIRCUITOS_PRUEBA = {
  version: 1,
  circuitos: [
    {
      id: "anillo",
      nombre: "Anillo de pruebas",
      cerrado: true,
      longitud: 1400,
      vueltas: 3,
      controles: [
        { x: 0, z: 0, dx: 1, dz: 0, ancho: 12, sector: true },
        { x: 300, z: 100, dx: 0, dz: 1, ancho: 10, sector: true },
        { x: 200, z: 200, dx: -1, dz: 0, ancho: 10, sector: false },
        { x: 0, z: 300, dx: -1, dz: 0, ancho: 10, sector: true },
        { x: -100, z: 150, dx: 0, dz: -1, ancho: 10, sector: false },
      ],
    },
    {
      id: "tramo",
      nombre: "Tramo de pruebas",
      cerrado: false,
      longitud: 900,
      vueltas: 1,
      controles: [
        { x: 0, z: -1000, dx: 0, dz: -1, ancho: 10, sector: false },
        { x: -125, z: -1300, dx: -1, dz: 0, ancho: 10, sector: true },
        { x: -250, z: -1650, dx: 0, dz: -1, ancho: 10, sector: true },
      ],
    },
  ],
};

export const identidadNueva = () => ({ jugador: crypto.randomUUID(), clave: crypto.randomBytes(32).toString("hex") });
export const aBase64 = (bytes) => Buffer.from(bytes).toString("base64");

// Un tiempo razonable para ese circuito (unos 110 km/h de media), que no cae en un múltiplo de 100 ms.
export const msNormal = (circuito) => Math.round((circuito.longitud / 30) * 10) * 100 + 37;

// ---------------------------------------------------------------- recorrido

const TALON = 6; // metros rectos antes y después de cada puerta, en su sentido de la marcha
const distancia = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);

// Camino que sale del centro de la puerta 0 y cruza por el centro, y en su sentido, todas
// las demás en orden, hasta la meta y `sobra` metros más allá.
//   longitud: los tramos entre puertas se alargan con un rodeo hasta que el camino a la meta
//             mide eso (por defecto, la longitud del circuito). Con 0 va en línea recta.
//   saltar:   índice de una puerta que no se cruza (se pasa 5 m por fuera de su extremo).
// Devuelve { puntos, acumulada, dMeta, dPuerta } con la distancia a la que se cruza cada puerta.
export function recorrido(circuito, { longitud = circuito.longitud, saltar = -1, sobra = 150 } = {}) {
  const g = circuito.controles;
  const paso = [0, ...circuito.orden];
  const centro = (i) => {
    const p = g[paso[i]];
    const lado = i > 0 && paso[i] === saltar ? p.ancho / 2 + 5 : 0;
    return [p.x - p.dz * lado, p.z + p.dx * lado];
  };
  const tramos = [];
  for (let i = 1; i < paso.length; i++) {
    const a = g[paso[i - 1]];
    const b = g[paso[i]];
    const ca = centro(i - 1);
    const cb = centro(i);
    const P = [ca[0] + a.dx * TALON, ca[1] + a.dz * TALON];
    const Q = [cb[0] - b.dx * TALON, cb[1] - b.dz * TALON];
    tramos.push({ P, Q, cb, largo: distancia(P, Q) });
  }
  const recto = tramos.reduce((s, t) => s + t.largo + 2 * TALON, 0);
  const sumaLargos = tramos.reduce((s, t) => s + t.largo, 0);
  const extra = Math.max(0, longitud - recto);

  const puntos = [centro(0)];
  const dPuerta = [0];
  let d = 0;
  const hasta = (p) => {
    d += distancia(puntos[puntos.length - 1], p);
    puntos.push(p);
  };
  for (const t of tramos) {
    hasta(t.P);
    const e = (extra * t.largo) / sumaLargos;
    if (e > 0) {
      // rodeo: un punto a media distancia, desplazado hacia un lado lo justo para sumar `e` metros
      const h = Math.sqrt(((t.largo + e) / 2) ** 2 - (t.largo / 2) ** 2);
      const ux = (t.Q[0] - t.P[0]) / t.largo;
      const uz = (t.Q[1] - t.P[1]) / t.largo;
      hasta([(t.P[0] + t.Q[0]) / 2 - uz * h, (t.P[1] + t.Q[1]) / 2 + ux * h]);
    }
    hasta(t.Q);
    hasta(t.cb);
    dPuerta.push(d);
  }
  const dMeta = d;
  const meta = g[circuito.meta];
  const ultimo = puntos[puntos.length - 1];
  hasta([ultimo[0] + meta.dx * sobra, ultimo[1] + meta.dz * sobra]);

  const acumulada = [0];
  for (let i = 1; i < puntos.length; i++) acumulada.push(acumulada[i - 1] + distancia(puntos[i - 1], puntos[i]));
  return { puntos, acumulada, dMeta, dPuerta, recto };
}

// Longitud del camino más corto que cruza todas las puertas (en línea recta entre ellas).
export const longitudRecta = (circuito) => recorrido(circuito, { longitud: 0 }).recto;

// Muestras cada 100 ms de un coche que hace ese recorrido a velocidad constante y cruza la
// meta en el instante `ms`. La última muestra cae en la meta o justo después.
//   pasarse:  metros que lleva recorridos más allá de la meta en el instante `ms`
//   sobrantes: muestras de más al final
export function muestrear(rec, ms, { pasarse = 0, sobrantes = 0 } = {}) {
  const n = Math.ceil(ms / 100) + 1 + sobrantes;
  const total = rec.acumulada[rec.acumulada.length - 1];
  const muestras = [];
  let tramo = 1;
  for (let k = 0; k < n; k++) {
    const s = Math.min(total, ((rec.dMeta + pasarse) * k * 100) / ms);
    while (tramo < rec.puntos.length - 1 && rec.acumulada[tramo] < s) tramo++;
    const a = rec.puntos[tramo - 1];
    const b = rec.puntos[tramo];
    const f = (s - rec.acumulada[tramo - 1]) / (rec.acumulada[tramo] - rec.acumulada[tramo - 1]);
    muestras.push({
      x: a[0] + (b[0] - a[0]) * f,
      y: 12.5,
      z: a[1] + (b[1] - a[1]) * f,
      yaw: Math.atan2(b[0] - a[0], b[1] - a[1]),
      pitch: 1.5,
      roll: -2,
      steer: 0.25,
      flags: 0x31, // tercera, frenando
    });
  }
  return muestras;
}

// Tiempos de sector de esa vuelta (suman exactamente `ms`).
export function sectoresDe(circuito, rec, ms) {
  const sectores = [];
  let anterior = 0;
  circuito.orden.slice(0, -1).forEach((k, i) => {
    if (!circuito.controles[k].sector) return;
    const t = Math.round((ms * rec.dPuerta[i + 1]) / rec.dMeta);
    sectores.push(t - anterior);
    anterior = t;
  });
  sectores.push(ms - anterior);
  return sectores;
}

// Codificador GCF1 de las pruebas, escrito aparte del de src/net/api.js para comparar los dos.
// `cabecera` permite falsear la cabecera: { magia, version, periodo, n, total }.
export function empaquetar(muestras, ms, cabecera = {}) {
  const bytes = new Uint8Array(16 + muestras.length * 16);
  const v = new DataView(bytes.buffer);
  bytes.set(Buffer.from(cabecera.magia ?? "GCF1", "latin1"));
  v.setUint16(4, cabecera.version ?? 1, true);
  v.setUint16(6, cabecera.periodo ?? 100, true);
  v.setUint32(8, cabecera.n ?? muestras.length, true);
  v.setUint32(12, cabecera.total ?? ms, true);
  muestras.forEach((m, i) => {
    const o = 16 + i * 16;
    v.setInt32(o, Math.round(m.x * 1000), true);
    v.setInt32(o + 4, Math.round(m.z * 1000), true);
    v.setInt16(o + 8, Math.round(m.y * 100), true);
    v.setInt16(o + 10, Math.round((m.yaw / Math.PI) * 32767), true);
    v.setInt8(o + 12, Math.round(m.pitch * 2));
    v.setInt8(o + 13, Math.round(m.roll * 2));
    v.setInt8(o + 14, Math.round(m.steer * 127));
    v.setUint8(o + 15, m.flags);
  });
  return bytes;
}

// Una vuelta válida completa: { ms, muestras, bytes, sectores }.
export function vuelta(circuito, ms = msNormal(circuito), opciones = {}) {
  const rec = recorrido(circuito, opciones);
  const muestras = muestrear(rec, ms, opciones);
  return { ms, muestras, bytes: empaquetar(muestras, ms), sectores: sectoresDe(circuito, rec, ms) };
}

// Cuerpo de POST /api/tiempo con una vuelta válida. `id` es el circuito con el que se
// guarda (el suyo o "diario-AAAA-MM-DD") y `circuito`, el circuito real ya preparado.
export function envio(id, circuito, { ms = msNormal(circuito), coche = "urbano", nombre = "Probador", quien = identidadNueva(), version = "fis-1" } = {}) {
  const v = vuelta(circuito, ms);
  return { circuito: id, coche, nombre, jugador: quien.jugador, clave: quien.clave, ms, sectores: v.sectores, version, fantasma: aBase64(v.bytes) };
}

// ---------------------------------------------------------------- envíos no válidos

// Todos los motivos por los que se rechaza un envío: [ { nombre, error, cuerpo } ].
// Cada cuerpo es un envío válido a ese circuito con un único defecto.
export function rechazos(catalogo, circuito, ahora = Date.now()) {
  const ms = msNormal(circuito);
  const bueno = envio(circuito.id, circuito, { ms });
  const buena = vuelta(circuito, ms);
  const casos = [];
  const caso = (nombre, error, cambios) => casos.push({ nombre, error, cuerpo: { ...bueno, ...cambios } });
  const conFantasma = (nombre, error, bytes) => caso(nombre, error, { fantasma: aBase64(bytes) });
  const conMuestras = (nombre, error, cambiar) => {
    const muestras = buena.muestras.map((m) => ({ ...m }));
    conFantasma(nombre, error, empaquetar(cambiar(muestras) ?? muestras, ms));
  };

  casos.push({ nombre: "el cuerpo es una lista", error: "cuerpo_invalido", cuerpo: [bueno] });
  casos.push({ nombre: "el cuerpo es null", error: "cuerpo_invalido", cuerpo: null });

  caso("circuito que no existe", "circuito_desconocido", { circuito: "no-existe" });
  caso("circuito que no es texto", "circuito_desconocido", { circuito: 7 });
  caso("reto diario con una fecha imposible", "circuito_desconocido", { circuito: "diario-2026-02-30" });
  caso("coche que no existe", "coche_desconocido", { coche: "tractor" });
  caso("sin coche", "coche_desconocido", { coche: undefined });

  caso("nombre de una letra", "nombre_invalido", { nombre: "A" });
  caso("nombre que se queda vacío al limpiarlo", "nombre_invalido", { nombre: " <> \u{200b}\n " });
  caso("sin nombre", "nombre_invalido", { nombre: undefined });
  caso("nombre que no es texto", "nombre_invalido", { nombre: 12345 });

  caso("jugador que no es un UUID", "jugador_invalido", { jugador: "yo-mismo" });
  caso("sin jugador", "jugador_invalido", { jugador: undefined });
  caso("clave corta", "clave_invalida", { clave: "1234" });
  caso("sin clave", "clave_invalida", { clave: undefined });
  caso("clave con espacios", "clave_invalida", { clave: "una clave con espacios" });

  caso("tiempo por debajo de 5 s", "ms_invalido", { ms: 4999 });
  caso("tiempo por encima de 30 min", "ms_invalido", { ms: 30 * 60 * 1000 + 1 });
  caso("tiempo con decimales", "ms_invalido", { ms: ms + 0.5 });
  caso("tiempo como texto", "ms_invalido", { ms: String(ms) });
  caso("sin tiempo", "ms_invalido", { ms: undefined });

  caso("un sector de menos", "sectores_invalidos", { sectores: bueno.sectores.slice(1) });
  caso("un sector de más", "sectores_invalidos", { sectores: [...bueno.sectores, 1] });
  caso("sectores que no suman el tiempo", "sectores_invalidos", { sectores: bueno.sectores.map((s, i) => (i === 0 ? s + 6 : s)) });
  caso("sector con decimales", "sectores_invalidos", { sectores: bueno.sectores.map((s, i) => (i === 0 ? s + 0.5 : s)) });
  caso("sector negativo", "sectores_invalidos", { sectores: [-1000, ...bueno.sectores.slice(1, -1), bueno.sectores.at(-1) + bueno.sectores[0] + 1000] });
  caso("sectores que no son una lista", "sectores_invalidos", { sectores: ms });

  caso("sin versión", "version_invalida", { version: undefined });
  caso("versión vacía", "version_invalida", { version: "" });
  caso("versión con espacios", "version_invalida", { version: "v1 <b>" });

  caso("sin fantasma", "fantasma_falta", { fantasma: undefined });
  caso("fantasma vacío", "fantasma_falta", { fantasma: "" });
  caso("fantasma que no es base64", "fantasma_base64", { fantasma: "esto no es base64 %%%" });
  conFantasma("fantasma de más de 300 KB", "fantasma_grande", new Uint8Array(300 * 1024 + 16));
  caso("fantasma enorme en base64", "fantasma_grande", { fantasma: "A".repeat(420000) });

  conFantasma("fantasma sin cabecera", "fantasma_formato", buena.bytes.slice(0, 10));
  conFantasma("fantasma que no empieza por GCF1", "fantasma_formato", empaquetar(buena.muestras, ms, { magia: "GCF2" }));
  conFantasma("fantasma con otra versión de formato", "fantasma_formato", empaquetar(buena.muestras, ms, { version: 2 }));
  conFantasma("fantasma con otro periodo", "fantasma_formato", empaquetar(buena.muestras, ms, { periodo: 50 }));
  conFantasma("fantasma cortado", "fantasma_formato", buena.bytes.slice(0, -7));
  conFantasma("fantasma con n que no corresponde a los bytes", "fantasma_formato", empaquetar(buena.muestras, ms, { n: buena.muestras.length + 1 }));

  conMuestras("fantasma con muestras de menos", "fantasma_muestras", (m) => m.slice(0, -4));
  conFantasma("fantasma con muestras de más", "fantasma_muestras", empaquetar(muestrear(recorrido(circuito), ms, { sobrantes: 4 }), ms));
  conFantasma("fantasma con otro tiempo en la cabecera", "fantasma_tiempo", empaquetar(buena.muestras, ms, { total: ms - 1000 }));

  conMuestras("fantasma que se sale del mapa", "fantasma_fuera", (m) => void (m[5].x = 25000));
  conMuestras("fantasma que empieza lejos de la salida", "fantasma_salida", (m) => {
    // toda la vuelta desplazada 100 m a lo largo de la puerta de salida
    const g = circuito.controles[0];
    for (const p of m) {
      p.x -= g.dz * 100;
      p.z += g.dx * 100;
    }
  });
  conMuestras("fantasma con un salto (teletransporte)", "fantasma_salto", (m) => void (m[Math.floor(m.length / 2)].x += 30));
  if (circuito.longitud >= 600) {
    // 115 m/s de media: 11,5 m entre muestras
    casos.push({ nombre: "vuelta demasiado rápida (más de 389 km/h)", error: "fantasma_salto", cuerpo: envio(circuito.id, circuito, { ms: Math.floor(circuito.longitud * 8.7) }) });
  }

  const intermedia = circuito.orden[Math.floor((circuito.orden.length - 1) / 2)];
  if (circuito.orden.length > 1) {
    conFantasma("fantasma que se salta una puerta", "fantasma_control", empaquetar(muestrear(recorrido(circuito, { longitud: 0, saltar: intermedia }), ms), ms));
  }
  conFantasma("fantasma que no cruza la meta", "fantasma_control", empaquetar(muestrear(recorrido(circuito, { saltar: circuito.meta }), ms), ms));
  // Una vuelta al revés: en un circuito cerrado sale bien pero cruza las puertas en sentido
  // contrario; en un tramo abierto ya empieza en la meta, lejos de la salida.
  conMuestras("fantasma en sentido contrario", circuito.cerrado ? "fantasma_control" : "fantasma_salida", (m) => m.reverse());
  conFantasma("fantasma que acaba lejos de la meta", "fantasma_meta", empaquetar(muestrear(recorrido(circuito), ms, { pasarse: 60 }), ms));
  if (longitudRecta(circuito) < circuito.longitud * 0.84) {
    conFantasma("fantasma que ataja (menos del 85 % del circuito)", "fantasma_corto", vuelta(circuito, ms, { longitud: 0 }).bytes);
  }

  // Reto diario: solo el de hoy y el de ayer, y con el coche del día.
  const DIA = 86400000;
  for (const [nombre, error, dias, otroCoche] of [
    ["reto diario de anteayer", "diario_cerrado", -2, false],
    ["reto diario de mañana", "diario_cerrado", 1, false],
    ["reto diario con otro coche", "coche_diario", 0, true],
  ]) {
    const reto = diarioDe(fechaUTC(ahora + dias * DIA), catalogo);
    const real = catalogo.porId.get(reto.circuito);
    const coche = otroCoche ? ["urbano", "rambla", "garraf", "marina"].find((c) => c !== reto.coche) : reto.coche;
    casos.push({ nombre, error, cuerpo: envio(reto.id, real, { coche }) });
  }
  return casos;
}
