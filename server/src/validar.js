// Comprobaciones de un tiempo enviado (POST /api/tiempo). Módulo puro: no toca la red
// ni la base de datos, así que se prueba en Node sin arrancar el servidor
// (test/validar.test.js). Todo lo que falla aquí se responde con 422 y el código de error.
//
// Formato del fantasma, "GCF1" (little endian), definido por el juego:
//   cabecera, 16 bytes: "GCF1" · u16 versión (1) · u16 periodo en ms (100) ·
//                       u32 n (número de muestras) · u32 tiempo total de la vuelta en ms
//   n muestras de 16 bytes: i32 x (mm) · i32 z (mm) · i16 y (cm) · i16 rumbo (rad/π·32767) ·
//                       i8 cabeceo (grados·2) · i8 balanceo (grados·2) · i8 volante (-127..127) ·
//                       u8 marcas (bit0 freno, bit1 freno de mano, bit2 marcha atrás,
//                       bit3 derrape, bits 4-7 marcha)
//   La muestra k es el coche en t = k·periodo desde que cruzó la salida; la última cae en
//   la meta o justo después.

import { COCHES, resolverCircuito, diarioAbierto } from "./circuitos.js";

export const LIMITES = {
  MS_MIN: 5000, // 5 s
  MS_MAX: 30 * 60 * 1000, // 30 min
  NOMBRE_MIN: 2,
  NOMBRE_MAX: 16,
  MARGEN_SECTORES: 5, // ms que puede desviarse la suma de sectores del total
  FANTASMA_MAX: 300 * 1024, // bytes
  PERIODO: 100, // ms entre muestras
  MARGEN_MUESTRAS: 3, // n puede desviarse esto de ms/100 + 1
  DIST_SALIDA: 40, // m: la primera muestra, de la puerta de salida
  DIST_META: 40, // m: la última muestra, de la puerta de meta
  SALTO_MAX: 10.8, // m entre dos muestras seguidas (389 km/h: el coche más rápido con nitro llega a 350)
  MAPA: 20000, // m: |x| y |z| por debajo de 20 km
  LONGITUD_MIN: 0.85, // el recorrido mide al menos el 85 % del circuito
  // Tolerancias geométricas: la trayectoria real es curva y las muestras, una poligonal
  // redondeada a milímetros.
  // m que puede pasar por fuera del extremo de una puerta. El juego da 6 (src/game/track.js, half); aquí, a partir de 3,5
  // se colaría alguna vuelta al revés donde hay calles paralelas (tools/test/vale.mjs y test/servidor.test.js)
  MARGEN_LATERAL: 3,
  MARGEN_CRUCE: 0.05, // m que puede quedarse corta la muestra que cruza una puerta
};

export const NOMBRE_SUSTITUTO = "Piloto";

const CABECERA = 16;
const MUESTRA = 16;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const RE_CLAVE = /^[\x21-\x7e]{16,128}$/;
const RE_VERSION = /^[A-Za-z0-9._+-]{1,24}$/;

const mal = (error, detalle) => ({ ok: false, error, detalle });

// ---------------------------------------------------------------- nombre

// Palabras que no se admiten en ninguna parte del nombre.
const PALABROTAS_DENTRO = [
  "gilipolla", "hijoputa", "hijodeputa", "hijaputa", "putamadre", "putoamo", "cabron", "maricon",
  "subnormal", "mongolo", "retrasad", "capullo", "imbecil", "mierda", "joder", "follar", "follad",
  "comepolla", "chupapolla", "violador", "pedofil", "negrata", "sudaca", "hitler",
  "malparit", "collons", "merda", "bagassa", "filldeputa", "putamare", "cagondeu",
  "fuck", "bullshit", "bitch", "asshole", "nigger", "nigga", "faggot", "whore", "retard", "bastard",
  "pedophil", "porn", "wank",
];
// Palabras que solo se rechazan si van sueltas: dentro de otras son inocentes
// («disputa», «cálculo», «Penélope», «Ignazio», «cockpit»).
const PALABROTAS_SUELTAS = new Set([
  "puta", "puto", "polla", "culo", "coño", "conyo", "cony", "zorra", "teta", "chocho", "pene", "pedo",
  "marica", "mamon", "cabro", "pixa", "nazi", "sexo",
  "shit", "cunt", "fag", "slut", "dick", "cock", "pussy", "penis", "rape", "twat",
]);
const CIFRAS = { 0: "o", 1: "i", 3: "e", 4: "a", 5: "s", 7: "t", "@": "a", $: "s", "!": "i" };
const sinRepetidas = (s) => s.replace(/(.)\1+/g, "$1");
const DENTRO_SIN_REPETIDAS = PALABROTAS_DENTRO.map(sinRepetidas);

// ¿Lleva el nombre alguna palabrota? Se compara sin mayúsculas, acentos, cifras que
// hacen de letras («p0ll4») ni letras repetidas («puuuta»), y juntando letras sueltas («p u t a»).
export function esPalabrota(nombre) {
  const trozos = nombre
    .replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2") // «ElPutoAmo» → «El Puto Amo»
    .toLowerCase()
    .normalize("NFD")
    .replace(/n\u{303}/gu, "ñ") // la ñ no es una n con acento
    .replace(/\p{M}/gu, "")
    .replace(/[013457@$!]/g, (c) => CIFRAS[c])
    .split(/[^a-zñ]+/)
    .filter(Boolean);
  const junto = trozos.join("");
  const juntoSinRepetidas = sinRepetidas(junto);
  if (PALABROTAS_DENTRO.some((p) => junto.includes(p))) return true;
  if (DENTRO_SIN_REPETIDAS.some((p) => juntoSinRepetidas.includes(p))) return true;
  for (const t of [...trozos, junto]) {
    for (const forma of [t, sinRepetidas(t)]) {
      if (PALABROTAS_SUELTAS.has(forma) || (forma.endsWith("s") && PALABROTAS_SUELTAS.has(forma.slice(0, -1)))) return true;
    }
  }
  return false;
}

// Limpia el nombre del jugador: sin caracteres de control ni invisibles, sin los que
// significan algo en HTML, espacios seguidos reducidos a uno y como mucho 16 caracteres.
// Devuelve null si no quedan al menos 2, y «Piloto» si lleva una palabrota.
export function limpiarNombre(valor) {
  if (typeof valor !== "string" || valor.length > 256) return null;
  let s = valor
    .normalize("NFC")
    .replace(/[\s\p{Z}]+/gu, " ")
    .replace(/[\p{C}\p{Default_Ignorable_Code_Point}]/gu, "") // control, formato (anchura cero, inversión de texto), uso privado, letras de relleno…
    .replace(/[<>&"'`\\]/g, "")
    .replace(/(\p{M})\p{M}+/gu, "$1") // un solo acento por letra
    .replace(/ {2,}/g, " ")
    .trim();
  s = [...s].slice(0, LIMITES.NOMBRE_MAX).join("").trim();
  if ([...s].length < LIMITES.NOMBRE_MIN) return null;
  return esPalabrota(s) ? NOMBRE_SUSTITUTO : s;
}

// ---------------------------------------------------------------- geometría de las puertas

// Distancia (m) de un punto al segmento de la puerta.
function distanciaAPuerta(g, x, z) {
  const ex = x - g.x;
  const ez = z - g.z;
  const avance = ex * g.dx + ez * g.dz; // a lo largo del sentido de la marcha
  const lateral = ez * g.dx - ex * g.dz; // a lo largo de la puerta
  return Math.hypot(avance, Math.max(0, Math.abs(lateral) - g.ancho / 2));
}

// ¿Cruza el tramo (x0,z0)→(x1,z1) la puerta en el sentido de la marcha?
// Cruzar es empezar detrás de la línea y acabar en ella o delante, pasando entre sus extremos.
function cruza(g, x0, z0, x1, z1) {
  const s0 = (x0 - g.x) * g.dx + (z0 - g.z) * g.dz;
  if (!(s0 < 0)) return false;
  const s1 = (x1 - g.x) * g.dx + (z1 - g.z) * g.dz;
  if (!(s1 >= -LIMITES.MARGEN_CRUCE && s1 > s0)) return false;
  const t = Math.min(1, s0 / (s0 - s1)); // punto del tramo que toca la línea
  const ex = x0 + (x1 - x0) * t - g.x;
  const ez = z0 + (z1 - z0) * t - g.z;
  return Math.abs(ez * g.dx - ex * g.dz) <= g.ancho / 2 + LIMITES.MARGEN_LATERAL;
}

// ---------------------------------------------------------------- fantasma

// Comprueba los bytes GCF1 de una vuelta de `ms` milisegundos en ese circuito
// (uno ya preparado por prepararCircuitos). Devuelve { ok: true, muestras, longitud }
// o { ok: false, error, detalle }.
export function validarFantasma(bytes, circuito, ms) {
  if (!(bytes instanceof Uint8Array)) return mal("fantasma_formato", "no son bytes");
  if (bytes.length > LIMITES.FANTASMA_MAX) {
    return mal("fantasma_grande", `el fantasma ocupa ${bytes.length} bytes y el máximo son ${LIMITES.FANTASMA_MAX}`);
  }
  if (bytes.length < CABECERA) return mal("fantasma_formato", "falta la cabecera de 16 bytes");
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (v.getUint32(0, false) !== 0x47434631) return mal("fantasma_formato", "no empieza por GCF1");
  if (v.getUint16(4, true) !== 1) return mal("fantasma_formato", `versión de formato ${v.getUint16(4, true)}: solo se admite la 1`);
  if (v.getUint16(6, true) !== LIMITES.PERIODO) {
    return mal("fantasma_formato", `periodo de ${v.getUint16(6, true)} ms: tiene que ser ${LIMITES.PERIODO}`);
  }
  const n = v.getUint32(8, true);
  if (bytes.length !== CABECERA + n * MUESTRA) {
    return mal("fantasma_formato", `la cabecera anuncia ${n} muestras y hay ${bytes.length - CABECERA} bytes de muestras`);
  }
  const esperadas = ms / LIMITES.PERIODO + 1;
  if (n < 2 || Math.abs(n - esperadas) > LIMITES.MARGEN_MUESTRAS) {
    return mal("fantasma_muestras", `${n} muestras no corresponden a una vuelta de ${ms} ms (unas ${Math.round(esperadas)})`);
  }
  if (v.getUint32(12, true) !== ms) {
    return mal("fantasma_tiempo", `el fantasma dice ${v.getUint32(12, true)} ms y el envío ${ms} ms`);
  }

  const { controles, orden } = circuito;
  let x0 = 0;
  let z0 = 0;
  let longitud = 0;
  let cruzadas = 0; // cuántas puertas de `orden` lleva cruzadas
  for (let i = 0; i < n; i++) {
    const o = CABECERA + i * MUESTRA;
    const x = v.getInt32(o, true) / 1000;
    const z = v.getInt32(o + 4, true) / 1000;
    if (!(Math.abs(x) < LIMITES.MAPA && Math.abs(z) < LIMITES.MAPA)) {
      return mal("fantasma_fuera", `la muestra ${i} está fuera del mapa`);
    }
    if (i === 0) {
      const d = distanciaAPuerta(controles[0], x, z);
      if (!(d <= LIMITES.DIST_SALIDA)) return mal("fantasma_salida", `la vuelta empieza a ${d.toFixed(1)} m de la salida`);
    } else {
      const d = Math.hypot(x - x0, z - z0);
      if (!(d <= LIMITES.SALTO_MAX)) {
        return mal("fantasma_salto", `salto de ${d.toFixed(2)} m entre las muestras ${i - 1} y ${i} (máximo ${LIMITES.SALTO_MAX})`);
      }
      longitud += d;
      // Un mismo tramo puede cruzar más de una puerta si están muy juntas.
      while (cruzadas < orden.length && cruza(controles[orden[cruzadas]], x0, z0, x, z)) cruzadas++;
    }
    x0 = x;
    z0 = z;
  }

  if (cruzadas < orden.length) {
    const k = orden[cruzadas];
    const cual = cruzadas === orden.length - 1 ? `la meta (control ${k})` : `el control ${k}`;
    return mal("fantasma_control", `la vuelta no cruza ${cual}; ha cruzado ${cruzadas} de ${orden.length}`);
  }
  const dMeta = distanciaAPuerta(controles[circuito.meta], x0, z0);
  if (!(dMeta <= LIMITES.DIST_META)) return mal("fantasma_meta", `la vuelta acaba a ${dMeta.toFixed(1)} m de la meta`);
  if (longitud < circuito.longitud * LIMITES.LONGITUD_MIN) {
    return mal(
      "fantasma_corto",
      `el recorrido mide ${longitud.toFixed(0)} m y el circuito ${circuito.longitud.toFixed(0)} m (mínimo el ${LIMITES.LONGITUD_MIN * 100} %)`,
    );
  }
  return { ok: true, muestras: n, longitud };
}

// Base64 → bytes, o null si el texto no es base64.
export function deBase64(texto) {
  try {
    const binario = atob(texto);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- envío completo

// Comprueba el cuerpo de POST /api/tiempo.
//   cuerpo:   { circuito, coche, nombre, jugador, clave, ms, sectores, version, fantasma (base64) }
//   catalogo: el que devuelve prepararCircuitos()
//   ahora:    ms desde 1970 (para saber qué retos diarios siguen abiertos)
// Devuelve { ok: true, datos } con los valores ya limpios (datos.fantasma son los bytes)
// o { ok: false, error, detalle }.
export function validarEnvio(cuerpo, catalogo, ahora) {
  if (!cuerpo || typeof cuerpo !== "object" || Array.isArray(cuerpo)) {
    return mal("cuerpo_invalido", "se esperaba un objeto JSON");
  }

  const destino = resolverCircuito(cuerpo.circuito, catalogo);
  if (!destino) return mal("circuito_desconocido", "ese circuito no existe");
  const { circuito, diario } = destino;
  if (diario && !diarioAbierto(diario.fecha, ahora)) {
    return mal("diario_cerrado", `el reto del ${diario.fecha} ya no admite tiempos: solo el de hoy y el de ayer (UTC)`);
  }

  if (!COCHES.includes(cuerpo.coche)) return mal("coche_desconocido", `coches: ${COCHES.join(", ")}`);
  if (diario && cuerpo.coche !== diario.coche) {
    return mal("coche_diario", `el reto del ${diario.fecha} se corre con el coche «${diario.coche}»`);
  }

  const nombre = limpiarNombre(cuerpo.nombre);
  if (!nombre) return mal("nombre_invalido", `el nombre tiene que tener entre ${LIMITES.NOMBRE_MIN} y ${LIMITES.NOMBRE_MAX} caracteres`);

  const jugador = typeof cuerpo.jugador === "string" ? cuerpo.jugador.toLowerCase() : "";
  if (!RE_UUID.test(jugador)) return mal("jugador_invalido", "«jugador» tiene que ser un UUID");
  if (!esClave(cuerpo.clave)) {
    return mal("clave_invalida", "«clave» tiene que tener entre 16 y 128 caracteres ASCII sin espacios");
  }

  const ms = cuerpo.ms;
  if (!Number.isInteger(ms) || ms < LIMITES.MS_MIN || ms > LIMITES.MS_MAX) {
    return mal("ms_invalido", `«ms» tiene que ser un entero entre ${LIMITES.MS_MIN} y ${LIMITES.MS_MAX}`);
  }

  const sectores = cuerpo.sectores;
  if (!Array.isArray(sectores) || sectores.length !== circuito.sectores || !sectores.every((s) => Number.isInteger(s) && s > 0)) {
    return mal("sectores_invalidos", `«sectores» tiene que ser una lista de ${circuito.sectores} enteros positivos`);
  }
  const suma = sectores.reduce((a, b) => a + b, 0);
  if (Math.abs(suma - ms) > LIMITES.MARGEN_SECTORES) {
    return mal("sectores_invalidos", `los sectores suman ${suma} ms y la vuelta son ${ms} ms`);
  }

  const version = typeof cuerpo.version === "number" && Number.isFinite(cuerpo.version) ? String(cuerpo.version) : cuerpo.version;
  if (typeof version !== "string" || !RE_VERSION.test(version)) {
    return mal("version_invalida", "«version» tiene que tener entre 1 y 24 letras, números o . _ + -");
  }

  if (typeof cuerpo.fantasma !== "string" || cuerpo.fantasma.length === 0) {
    return mal("fantasma_falta", "falta el fantasma (bytes GCF1 en base64)");
  }
  // Tamaño en base64 de 300 KB, con algo de margen para saltos de línea.
  if (cuerpo.fantasma.length > Math.ceil(LIMITES.FANTASMA_MAX / 3) * 4 + 1024) {
    return mal("fantasma_grande", `el fantasma ocupa más de ${LIMITES.FANTASMA_MAX} bytes`);
  }
  const bytes = deBase64(cuerpo.fantasma);
  if (!bytes) return mal("fantasma_base64", "el fantasma no es base64 válido");
  const fantasma = validarFantasma(bytes, circuito, ms);
  if (!fantasma.ok) return fantasma;

  return {
    ok: true,
    datos: { circuito: destino.id, coche: cuerpo.coche, nombre, jugador, clave: cuerpo.clave, ms, sectores, version, fantasma: bytes },
  };
}

export const esUUID = (texto) => typeof texto === "string" && RE_UUID.test(texto.toLowerCase());
export const esClave = (texto) => typeof texto === "string" && RE_CLAVE.test(texto);
