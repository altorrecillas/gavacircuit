// Cliente del servidor de clasificaciones y vueltas fantasma de Gavá Circuit (carpeta server/).
// Módulo ES sin dependencias. Ninguna llamada lanza errores: si el servidor no responde en
// 6 segundos, 24 al enviar una vuelta (o no hay red) devuelven null, y el juego sigue funcionando sin conexión.
//
//   import * as api from './net/api.js';
//   const yo = api.identidad();                              // { jugador, clave }, se crea una vez
//   const tabla = await api.clasificacion('centre');         // { total, tiempos: [...] } o null
//   const bytes = api.codificarFantasma(muestras, ms);       // Uint8Array con el formato GCF1
//   const r = await api.enviarTiempo({ circuito: 'centre', coche: 'urbano', nombre: 'Alex',
//                                      ms, sectores, version: '1', fantasma: bytes });
//   if (r?.aceptado && r.mejora) …                            // r.puesto, r.total, r.record, r.id
//   const rival = api.decodificarFantasma(await api.fantasma(tabla.tiempos[0].id));
//   const c = await api.cuenta({ nombre: 'Alex' });          // el nombre es de una sola cuenta (game/cuenta.js)

// Dirección del servidor. Cambia BASE_PUBLICA por la que dé `wrangler deploy` al publicarlo.
const BASE_PUBLICA = 'https://gavacircuit.servidor-multijugador.workers.dev';
const BASE_LOCAL = 'http://127.0.0.1:8788'; // `npm run dev` en server/

const ALMACEN = 'gavacircuit.id'; // clave de localStorage con la identidad
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

let base = baseInicial();
let espera = 6000; // ms que se espera cada respuesta

function baseInicial() {
  const host = typeof location !== 'undefined' && location ? location.hostname : '';
  return host === 'localhost' || host === '127.0.0.1' || host === '[::1]' ? BASE_LOCAL : BASE_PUBLICA;
}

// Cambia la dirección del servidor (y, si se quiere, los ms que se espera cada respuesta).
export function configurar({ base: nueva, espera: ms } = {}) {
  if (typeof nueva === 'string' && nueva) base = nueva.replace(/\/+$/, '');
  if (ms > 0) espera = ms;
  return { base, espera };
}

// ---------------------------------------------------------------- peticiones

// Hace la petición y lee la respuesta con `leer(respuesta)`, todo dentro del plazo.
// Devuelve null si no hay red, se pasa el plazo o la respuesta no se entiende.
async function pedir(ruta, opciones, leer, plazo = espera) {
  const control = new AbortController();
  const reloj = setTimeout(() => control.abort(), plazo);
  try {
    const respuesta = await fetch(base + ruta, { ...opciones, signal: control.signal });
    return await leer(respuesta);
  } catch {
    return null;
  } finally {
    clearTimeout(reloj);
  }
}

// GET que devuelve el JSON de la respuesta, o null si el servidor contesta con un error.
function leerJSON(ruta, parametros) {
  const consulta = new URLSearchParams();
  for (const [nombre, valor] of Object.entries(parametros || {})) {
    if (valor !== undefined && valor !== null && valor !== '') consulta.set(nombre, String(valor));
  }
  const cola = consulta.toString();
  return pedir(ruta + (cola ? `?${cola}` : ''), {}, (r) => (r.ok ? r.json() : null));
}

// Clasificación de un circuito (o de un reto diario, "diario-AAAA-MM-DD").
//   → { circuito, coche, total, desde, tiempos: [ { puesto, id, nombre, coche, ms, sectores, fecha, fantasma } ] }
// Una fila por jugador, el más rápido primero. `coche` filtra por coche ('todos' por defecto).
export function clasificacion(circuito, opciones) {
  const { coche = 'todos', limite = 50, desde = 0 } = opciones || {};
  return leerJSON('/api/clasificacion', { circuito, coche, limite, desde });
}

// La fila del jugador con `radio` filas por encima y por debajo.
//   → { circuito, total, puesto, tuyo (id de su fila), tiempos: [...] }; sin tiempo: { tiempos: [] }
export function cerca(circuito, jugador = identidad().jugador, radio = 3) {
  return leerJSON('/api/clasificacion/cerca', { circuito, jugador, radio });
}

// Lo que enseña el menú, en una sola petición.
//   → { circuitos: [ { circuito, total, record: { nombre, coche, ms, id } | null,
//                      tuyo: { ms, puesto, coche, id } | null } ],
//       diario: { fecha, circuito, coche, id, total, record, tuyo } }
// Con `jugador` (por defecto, el de este dispositivo) viene también su tiempo en cada circuito.
export function resumen(jugador = identidad().jugador) {
  return leerJSON('/api/resumen', { jugador });
}

// El reto de hoy: { fecha: "AAAA-MM-DD" (UTC), circuito, coche, id: "diario-AAAA-MM-DD" }.
// Sus tiempos se envían y se consultan con ese `id` como circuito.
export function diario() {
  return leerJSON('/api/diario');
}

// Los bytes GCF1 de una vuelta guardada (el `id` de una fila de la clasificación), o null.
export function fantasma(id) {
  return pedir(`/api/fantasma/${encodeURIComponent(id)}`, {}, async (r) => (r.ok ? new Uint8Array(await r.arrayBuffer()) : null));
}

// Envía una vuelta. `fantasma` son los bytes GCF1 (Uint8Array, ver codificarFantasma);
// `jugador` y `clave` son por defecto los de identidad().
//   → { aceptado: true, mejora, puesto, total, record, id, mejor, nombre }   el servidor la ha dado por buena
//        (`nombre`: con el que sale en la tabla. Si la cuenta aún no tenía y el pedido es de otra, `nombreOcupado`)
//   → { aceptado: false, error, detalle, estado }                    el servidor la ha rechazado
//        (estado 422: la vuelta no es válida; 403: la clave no es la de ese jugador;
//         429: demasiados envíos, y entonces trae también `espera`, en segundos)
//   → null                                                           no hay conexión
// El servidor solo guarda la vuelta si mejora la que tenía ese jugador en ese circuito.
export function enviarTiempo(tiempo) {
  const { circuito, coche, nombre, ms, sectores, version, fantasma: bytes, jugador, clave } = tiempo || {};
  const yo = jugador && clave ? { jugador, clave } : identidad();
  let cuerpo;
  try {
    cuerpo = JSON.stringify({
      circuito, coche, nombre, jugador: yo.jugador, clave: yo.clave, ms, sectores,
      version: version === undefined || version === null ? undefined : String(version),
      fantasma: aBase64(bytes),
    });
  } catch {
    return Promise.resolve({ aceptado: false, error: 'fantasma_falta', detalle: 'el fantasma tiene que ser un Uint8Array', estado: 0 });
  }
  // Sin cabecera Content-Type el navegador lo manda como text/plain, que no necesita la
  // comprobación previa de CORS: una petición menos por cada tiempo.
  return pedir('/api/tiempo', { method: 'POST', body: cuerpo }, async (r) => {
    const datos = await r.json();
    return r.ok ? datos : { ...datos, aceptado: false, error: datos.error || 'error', detalle: datos.detalle || '', estado: r.status };
  }, espera * 4);          // (la vuelta grabada ocupa hasta 60 kB: con mala cobertura tarda más que una consulta)
}

// ---------------------------------------------------------------- cuenta
//
// Un nombre es de una sola cuenta, y una cuenta puede usarse en varios aparatos: cada uno conserva su identidad y el
// servidor sabe a qué cuenta pertenece (server/src/cuentas.js). Las cuatro devuelven null si no hay conexión o el servidor
// es de los de antes, y { ok: false, error, detalle, estado } si dice que no.

const pedirCuenta = (ruta, datos) =>
  pedir('/api/cuenta' + ruta, { method: 'POST', body: JSON.stringify({ ...identidad(), ...datos }) }, async (r) => {
    const d = await r.json();
    return r.ok ? d : r.status === 404 || r.status >= 500 ? null : { ...d, ok: false, estado: r.status };
  });

// Cómo está la cuenta de este aparato y, con `nombre`, ponérselo.
//   → { ok: true, nombre (o null), visible (como sale en las tablas), aparatos, tiempos }
//   → errores: nombre_ocupado (409), nombre_invalido y nombre_no_permitido (422)
export function cuenta({ nombre } = {}) {
  return pedirCuenta('', { nombre });
}

// Un código para usar esta cuenta en otro aparato: { ok: true, codigo: "K7QM-3XPA", caduca (segundos) }. Vale una vez.
export function codigoCuenta() {
  return pedirCuenta('/codigo', {});
}

// Este aparato deja la cuenta a la que se había unido y empieza una suya, sin nombre ni tiempos. Desde el que la creó, la
// dejan todos los demás. → como cuenta()
export function salirCuenta() {
  return pedirCuenta('/salir', {});
}

// Pasa este aparato a la cuenta que dio el código, y junta los tiempos de las dos. Sin `confirma` solo dice de quién es:
//   → { ok: true, mirando: true, cuenta: {…}, tuya: {…} }   y con `confirma`, { ok: true, cuenta: {…} }
//   → errores: codigo_invalido (422), misma_cuenta (409), demasiadas_peticiones (429)
export function unirCuenta(codigo, confirma = false) {
  return pedirCuenta('/unir', { codigo, confirma });
}

// ---------------------------------------------------------------- identidad

let yoMismo = null;

// Identidad anónima de este dispositivo: { jugador (UUID), clave (secreto aleatorio) }.
// Se crea la primera vez y se guarda en localStorage; la clave demuestra al servidor que
// los tiempos de ese jugador los envía siempre el mismo dispositivo.
export function identidad() {
  if (yoMismo) return yoMismo;
  try {
    const guardada = JSON.parse(localStorage.getItem(ALMACEN));
    if (guardada && RE_UUID.test(guardada.jugador) && typeof guardada.clave === 'string' && guardada.clave.length >= 16) {
      yoMismo = { jugador: guardada.jugador, clave: guardada.clave };
      return yoMismo;
    }
  } catch {
    // sin localStorage (modo privado, Node): la identidad dura lo que dure la página
  }
  yoMismo = { jugador: uuid(), clave: hex(aleatorios(32)) };
  try {
    localStorage.setItem(ALMACEN, JSON.stringify(yoMismo));
  } catch {
    // no se ha podido guardar: se creará otra la próxima vez
  }
  return yoMismo;
}

function aleatorios(n) {
  return crypto.getRandomValues(new Uint8Array(n));
}

function hex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function uuid() {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  // crypto.randomUUID solo existe en páginas seguras (https o localhost)
  const b = aleatorios(16);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = hex(b);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---------------------------------------------------------------- fantasma GCF1
//
// Formato binario (little endian):
//   cabecera, 16 bytes: "GCF1" · u16 versión (1) · u16 periodo en ms (100) ·
//                       u32 n (número de muestras) · u32 tiempo total de la vuelta en ms
//   n muestras de 16 bytes: i32 x (mm) · i32 z (mm) · i16 y (cm) · i16 rumbo (rad / π · 32767) ·
//                       i8 cabeceo (grados · 2) · i8 balanceo (grados · 2) · i8 volante (-127..127) ·
//                       u8 marcas (bit0 freno, bit1 freno de mano, bit2 marcha atrás, bit3 derrape,
//                       bits 4-7 marcha)
// La muestra k es el coche en t = k · 100 ms desde que cruzó la línea de salida; la última
// tiene que caer en la meta o justo después (el servidor comprueba que la poligonal de las
// muestras cruza todas las puertas, la meta incluida).
//
// Las muestras, como objetos { x, y, z, yaw, pitch, roll, steer, flags }:
//   x, y, z  metros (x este, z sur, y altura)          → precisión de 1 mm (x, z) y 1 cm (y)
//   yaw      rumbo en radianes (se guarda entre -π y π) → precisión de 0,0055°
//   pitch    cabeceo en grados, roll: balanceo en grados → pasos de 0,5°, hasta ±63,5°
//   steer    volante de -1 (todo a un lado) a 1 (todo al otro) → 127 pasos por lado
//   flags    byte de marcas tal cual (ver marcas() y leerMarcas())

export const PERIODO_FANTASMA = 100; // ms entre muestras
const CABECERA = 16;
const MUESTRA = 16;

// Redondea y recorta a [min, max]; lo que no sea un número (un campo que falta) cuenta como 0.
const recortar = (v, min, max) => Math.min(max, Math.max(min, Math.round(v) || 0));

// Junta las marcas de una muestra en su byte. `marcha` va de 0 a 15.
export function marcas({ freno = false, frenoMano = false, marchaAtras = false, derrape = false, marcha = 0 } = {}) {
  return (freno ? 1 : 0) | (frenoMano ? 2 : 0) | (marchaAtras ? 4 : 0) | (derrape ? 8 : 0) | ((marcha & 15) << 4);
}

// Lo contrario de marcas(): { freno, frenoMano, marchaAtras, derrape, marcha }.
export function leerMarcas(byte) {
  return { freno: !!(byte & 1), frenoMano: !!(byte & 2), marchaAtras: !!(byte & 4), derrape: !!(byte & 8), marcha: (byte >> 4) & 15 };
}

// Codifica una vuelta: `muestras` cada 100 ms desde la salida y `ms`, el tiempo total.
// Devuelve un Uint8Array con el formato GCF1.
export function codificarFantasma(muestras, ms) {
  const n = muestras.length;
  const bytes = new Uint8Array(CABECERA + n * MUESTRA);
  const v = new DataView(bytes.buffer);
  bytes.set([0x47, 0x43, 0x46, 0x31]); // "GCF1"
  v.setUint16(4, 1, true);
  v.setUint16(6, PERIODO_FANTASMA, true);
  v.setUint32(8, n, true);
  v.setUint32(12, recortar(ms, 0, 0xffffffff), true);
  for (let i = 0; i < n; i++) {
    const m = muestras[i];
    const o = CABECERA + i * MUESTRA;
    // el rumbo, a [-π, π] si viene con vueltas de más
    const yaw = Math.abs(m.yaw) > Math.PI ? m.yaw - 2 * Math.PI * Math.round(m.yaw / (2 * Math.PI)) : m.yaw;
    v.setInt32(o, recortar(m.x * 1000, -2147483648, 2147483647), true);
    v.setInt32(o + 4, recortar(m.z * 1000, -2147483648, 2147483647), true);
    v.setInt16(o + 8, recortar(m.y * 100, -32768, 32767), true);
    v.setInt16(o + 10, recortar((yaw / Math.PI) * 32767, -32767, 32767), true);
    v.setInt8(o + 12, recortar(m.pitch * 2, -127, 127));
    v.setInt8(o + 13, recortar(m.roll * 2, -127, 127));
    v.setInt8(o + 14, recortar(m.steer * 127, -127, 127));
    v.setUint8(o + 15, m.flags & 255);
  }
  return bytes;
}

// Decodifica los bytes GCF1 (Uint8Array o ArrayBuffer).
// Devuelve { version, periodo, ms, muestras: [ { x, y, z, yaw, pitch, roll, steer, flags } ] }
// o null si no son un fantasma válido.
export function decodificarFantasma(datos) {
  if (datos instanceof ArrayBuffer) datos = new Uint8Array(datos);
  if (!(datos instanceof Uint8Array) || datos.length < CABECERA) return null;
  const v = new DataView(datos.buffer, datos.byteOffset, datos.byteLength);
  if (v.getUint32(0, false) !== 0x47434631) return null; // "GCF1"
  const version = v.getUint16(4, true);
  const periodo = v.getUint16(6, true);
  const n = v.getUint32(8, true);
  if (version !== 1 || periodo === 0 || datos.length !== CABECERA + n * MUESTRA) return null;
  const muestras = new Array(n);
  for (let i = 0; i < n; i++) {
    const o = CABECERA + i * MUESTRA;
    muestras[i] = {
      x: v.getInt32(o, true) / 1000,
      y: v.getInt16(o + 8, true) / 100,
      z: v.getInt32(o + 4, true) / 1000,
      yaw: (v.getInt16(o + 10, true) / 32767) * Math.PI,
      pitch: v.getInt8(o + 12) / 2,
      roll: v.getInt8(o + 13) / 2,
      steer: v.getInt8(o + 14) / 127,
      flags: v.getUint8(o + 15),
    };
  }
  return { version, periodo, ms: v.getUint32(12, true), muestras };
}

// Bytes → base64 (a trozos, para no pasar miles de argumentos a String.fromCharCode).
function aBase64(bytes) {
  if (!(bytes instanceof Uint8Array)) throw new TypeError('se esperaba un Uint8Array');
  let binario = '';
  for (let i = 0; i < bytes.length; i += 0x8000) {
    binario += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  }
  return btoa(binario);
}
