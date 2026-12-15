// Pruebas del validador y del catálogo de circuitos. No necesitan el servidor.
// Ejecutar con: npm test

import { test } from "node:test";
import assert from "node:assert/strict";
import { COCHES, prepararCircuitos, diarioDe, resolverCircuito, diarioAbierto, fechaUTC, numeroDeDia } from "../src/circuitos.js";
import { validarEnvio, validarFantasma, limpiarNombre, esPalabrota, LIMITES, NOMBRE_SUSTITUTO } from "../src/validar.js";
import { CIRCUITOS_PRUEBA, circuitosReales, rechazos, envio, vuelta, recorrido, muestrear, empaquetar, sectoresDe, msNormal, aBase64 } from "./ayuda.js";

const catalogo = prepararCircuitos(CIRCUITOS_PRUEBA);
const anillo = catalogo.porId.get("anillo");
const tramo = catalogo.porId.get("tramo");
const AHORA = Date.UTC(2026, 11, 13, 12, 0, 0); // 13/12/2026 a mediodía (UTC)
const DIA = 86400000;

// ---------------------------------------------------------------- circuitos

test("prepara los circuitos: orden de las puertas, meta y número de sectores", () => {
  assert.deepEqual(anillo.orden, [1, 2, 3, 4, 0]);
  assert.equal(anillo.meta, 0);
  assert.equal(anillo.sectores, 3); // puertas 1 y 3, más la meta
  assert.deepEqual(tramo.orden, [1, 2]);
  assert.equal(tramo.meta, 2);
  assert.equal(tramo.sectores, 2); // puerta 1, más la meta

  // La puerta 0 marcada con `sector` no añade ninguno: en un circuito cerrado es la meta
  // (que siempre cierra el último) y en un tramo abierto es solo la salida.
  const sinMarcar = structuredClone(CIRCUITOS_PRUEBA);
  sinMarcar.circuitos[0].controles[0].sector = false;
  sinMarcar.circuitos[1].controles[0].sector = true;
  sinMarcar.circuitos[1].controles[2].sector = false;
  const otro = prepararCircuitos(sinMarcar);
  assert.equal(otro.porId.get("anillo").sectores, 3);
  assert.equal(otro.porId.get("tramo").sectores, 2);

  // El sentido de la marcha se normaliza aunque llegue redondeado.
  const redondeado = structuredClone(CIRCUITOS_PRUEBA);
  redondeado.circuitos[0].controles[1] = { x: 300, z: 100, dx: 0, dz: 0.97, ancho: 10, sector: true };
  const g = prepararCircuitos(redondeado).porId.get("anillo").controles[1];
  assert.equal(Math.hypot(g.dx, g.dz), 1);
});

test("rechaza un circuitos.json mal formado diciendo qué falla", () => {
  const roto = (cambiar) => {
    const datos = structuredClone(CIRCUITOS_PRUEBA);
    cambiar(datos);
    return () => prepararCircuitos(datos);
  };
  assert.throws(() => prepararCircuitos({}), /falta la lista/);
  assert.throws(() => prepararCircuitos({ version: 1, circuitos: [] }), /falta la lista/);
  assert.throws(roto((d) => (d.circuitos[1].id = "anillo")), /id repetido/);
  assert.throws(roto((d) => (d.circuitos[0].id = "Con Mayúsculas")), /id no válido/);
  assert.throws(roto((d) => (d.circuitos[0].id = "diario-2026-12-13")), /id no válido/);
  assert.throws(roto((d) => (d.circuitos[0].longitud = 0)), /longitud/);
  assert.throws(roto((d) => (d.circuitos[0].controles = d.circuitos[0].controles.slice(0, 1))), /al menos 2 controles/);
  assert.throws(roto((d) => (d.circuitos[0].controles[2].dx = 0)), /control 2 no válido/);
  assert.throws(roto((d) => (d.circuitos[0].controles[3].ancho = -1)), /control 3 no válido/);
  assert.throws(roto((d) => delete d.circuitos[0].controles[1].x), /control 1 no válido/);
});

test("los circuitos de src/game/data/circuitos.json son válidos y una vuelta por sus puertas se acepta", () => {
  const reales = circuitosReales();
  assert.ok(reales.lista.length >= 1);
  for (const c of reales.lista) {
    const r = validarEnvio(envio(c.id, c), reales, AHORA);
    assert.equal(r.ok, true, `${c.id}: ${r.error} ${r.detalle}`);
    assert.equal(r.datos.sectores.length, c.sectores);
  }
});

// ---------------------------------------------------------------- reto diario

test("el reto diario sale de la fecha: mismo día, mismo reto; rota por circuitos y coches", () => {
  const hoy = diarioDe("2026-12-13", catalogo);
  assert.deepEqual(hoy, diarioDe("2026-12-13", catalogo));
  assert.equal(hoy.fecha, "2026-12-13");
  assert.equal(hoy.id, "diario-2026-12-13");
  assert.ok(catalogo.porId.has(hoy.circuito));
  assert.ok(COCHES.includes(hoy.coche));

  // En una lista de 6 circuitos: nunca el mismo dos días seguidos y, en 24 días, todas
  // las parejas de circuito y coche.
  const seis = prepararCircuitos({
    version: 1,
    circuitos: ["a", "b", "c", "d", "e", "f"].map((id) => ({ ...CIRCUITOS_PRUEBA.circuitos[0], id })),
  });
  const parejas = new Set();
  let anterior = null;
  for (let i = 0; i < 24; i++) {
    const reto = diarioDe(fechaUTC(AHORA + i * DIA), seis);
    assert.notEqual(reto.circuito, anterior);
    anterior = reto.circuito;
    parejas.add(`${reto.circuito}/${reto.coche}`);
  }
  assert.equal(parejas.size, 24);

  assert.equal(diarioDe("2026-02-30", catalogo), null);
  assert.equal(diarioDe("13/12/2026", catalogo), null);
  assert.equal(numeroDeDia("1970-01-02"), 1);
});

test("resuelve el id de un circuito normal y el de un reto diario", () => {
  assert.equal(resolverCircuito("anillo", catalogo).circuito, anillo);
  assert.equal(resolverCircuito("anillo", catalogo).diario, null);
  const reto = resolverCircuito("diario-2026-12-13", catalogo);
  assert.equal(reto.id, "diario-2026-12-13");
  assert.equal(reto.circuito.id, reto.diario.circuito);
  for (const malo of ["nada", "diario-", "diario-2026-13-01", "diario-2026-12-13x", "DIARIO-2026-12-13", "", null, undefined, 5, {}]) {
    assert.equal(resolverCircuito(malo, catalogo), null, String(malo));
  }
  assert.equal(diarioAbierto("2026-12-13", AHORA), true);
  assert.equal(diarioAbierto("2026-12-12", AHORA), true);
  assert.equal(diarioAbierto("2026-12-11", AHORA), false);
  assert.equal(diarioAbierto("2026-12-14", AHORA), false);
});

test("acepta tiempos del reto de hoy y del de ayer, validados con el circuito de ese día", () => {
  for (const dias of [0, -1]) {
    const reto = diarioDe(fechaUTC(AHORA + dias * DIA), catalogo);
    const real = catalogo.porId.get(reto.circuito);
    const r = validarEnvio(envio(reto.id, real, { coche: reto.coche }), catalogo, AHORA);
    assert.equal(r.ok, true, `${r.error} ${r.detalle}`);
    assert.equal(r.datos.circuito, reto.id);

    // La vuelta de otro circuito no vale para ese reto.
    const ajeno = catalogo.lista.find((c) => c !== real);
    const mal = validarEnvio({ ...envio(ajeno.id, ajeno, { coche: reto.coche }), circuito: reto.id }, catalogo, AHORA);
    assert.equal(mal.ok, false);
  }
});

// ---------------------------------------------------------------- nombre

test("limpia el nombre del jugador", () => {
  assert.equal(limpiarNombre("  Alex   el\tRápido \n"), "Alex el Rápido");
  assert.equal(limpiarNombre("<b>Núria</b> & \"co\""), "bNúria/b co");
  assert.equal(limpiarNombre("Jo\u{0}an\u{200b}\u{202e} Pe\u{7}re"), "Joan Pere"); // control, anchura cero, inversión de texto
  assert.equal(limpiarNombre("Un nombre larguísimo de verdad"), "Un nombre larguí"); // 16 caracteres
  assert.equal([...limpiarNombre("🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️🏎️")].length <= 16, true);
  assert.equal(limpiarNombre("Ñandú çedilla"), "Ñandú çedilla");
  assert.equal(limpiarNombre("O\u{301}\u{302}\u{303}\u{304}\u{305}\u{306}scar").length < 10, true); // sin torres de acentos
  assert.equal(limpiarNombre("Li"), "Li");
  for (const malo of ["", " ", "A", " <> ", "\u{200b}\u{200b}\u{200b}", "<", null, undefined, 42, {}, ["Ana"], "x".repeat(300)]) {
    assert.equal(limpiarNombre(malo), null, JSON.stringify(malo));
  }
});

test("cambia los nombres con palabrotas por «Piloto» sin tocar los inocentes", () => {
  const sucios = [
    "puta", "Puto Amo", "ElPutoAmo", "p u t a", "P.U.T.A", "puuuta", "PUT4", "hijo de puta", "HijoDePuta", "gilipollas",
    "xX_cabron_Xx", "Cabrón", "maricón", "m1erda", "coño", "Fill de puta", "malparit", "collons", "merda",
    "fuck you", "FuckFace", "sh1t", "big dick", "n1gger", "Hitler88", "nazi", "pollas", "tus tetas", "joder tio",
  ];
  for (const nombre of sucios) {
    assert.equal(esPalabrota(nombre), true, nombre);
    assert.equal(limpiarNombre(nombre), NOMBRE_SUSTITUTO, nombre);
  }
  const limpios = [
    "Alex", "Núria", "Disputa", "Diputado", "Calculo", "Hércules", "Penélope", "Ignazio", "Cockpit", "Pollastre",
    "Ampolla", "Scunthorpe", "Dickens", "Montaña", "El Cono", "Garraf", "Piloto 7", "Sexto", "Putxet", "Assumpta",
    "Marina", "Analía", "Peñíscola", "Rapero", "Culebra", "Mamen", "Conill", "Tetris", "Pedro", "Nazaret",
  ];
  for (const nombre of limpios) {
    assert.equal(esPalabrota(nombre), false, nombre);
    assert.equal(limpiarNombre(nombre), nombre, nombre);
  }
});

// ---------------------------------------------------------------- envío válido

test("acepta una vuelta válida en un circuito cerrado y en un tramo abierto", () => {
  for (const c of [anillo, tramo]) {
    const cuerpo = envio(c.id, c, { nombre: "  Ana   María ", coche: "garraf", version: 3 });
    const r = validarEnvio(cuerpo, catalogo, AHORA);
    assert.equal(r.ok, true, `${c.id}: ${r.error} ${r.detalle}`);
    assert.equal(r.datos.circuito, c.id);
    assert.equal(r.datos.coche, "garraf");
    assert.equal(r.datos.nombre, "Ana María");
    assert.equal(r.datos.version, "3");
    assert.equal(r.datos.ms, cuerpo.ms);
    assert.deepEqual(r.datos.sectores, cuerpo.sectores);
    assert.equal(r.datos.sectores.length, c.sectores);
    assert.equal(aBase64(r.datos.fantasma), cuerpo.fantasma);
    assert.equal(r.datos.jugador, cuerpo.jugador);
  }
  // El UUID se guarda en minúsculas.
  const cuerpo = envio("anillo", anillo);
  const r = validarEnvio({ ...cuerpo, jugador: cuerpo.jugador.toUpperCase() }, catalogo, AHORA);
  assert.equal(r.datos.jugador, cuerpo.jugador);
});

test("mide el recorrido del fantasma y cuenta sus muestras", () => {
  const v = vuelta(anillo, 46737);
  const r = validarFantasma(v.bytes, anillo, v.ms);
  assert.equal(r.ok, true);
  assert.equal(r.muestras, 469); // ceil(46737 / 100) + 1
  assert.ok(Math.abs(r.longitud - anillo.longitud) < 10, `longitud ${r.longitud}`);
});

test("admite los márgenes: vuelta que acaba justo en la meta, ±3 muestras, ±5 ms en los sectores, salida a menos de 40 m", () => {
  // Tiempo múltiplo de 100 ms: la última muestra cae exactamente sobre la línea de meta.
  for (const c of [anillo, tramo]) {
    const justo = vuelta(c, 50000);
    assert.equal(justo.muestras.length, 501);
    assert.equal(validarFantasma(justo.bytes, c, 50000).ok, true);
  }

  // n puede desviarse 3 de ms/100 + 1. Lo natural es ceil(ms/100) + 1: hasta 1 de más.
  const rec = recorrido(anillo);
  const con = (ms, sobrantes) => validarFantasma(empaquetar(muestrear(rec, ms, { sobrantes }), ms), anillo, ms);
  assert.equal(con(50000, 0).ok, true); // 501 muestras, las justas
  assert.equal(con(50000, 3).ok, true);
  assert.equal(con(50000, 4).error, "fantasma_muestras");
  assert.equal(con(50037, 2).ok, true); // 502 + 2 = 504, y lo exacto serían 501,37
  assert.equal(con(50037, 3).error, "fantasma_muestras");
  const ms = msNormal(anillo);

  const cuerpo = envio("anillo", anillo, { ms });
  const desviado = (d) => validarEnvio({ ...cuerpo, sectores: cuerpo.sectores.map((s, i) => (i === 1 ? s + d : s)) }, catalogo, AHORA);
  assert.equal(desviado(5).ok, true);
  assert.equal(desviado(-5).ok, true);
  assert.equal(desviado(6).error, "sectores_invalidos");
  assert.equal(desviado(-6).error, "sectores_invalidos");

  // Toda la vuelta desplazada a lo largo de la línea de salida: a 39 m del extremo de la
  // puerta se acepta la salida (falla después, al no cruzar las puertas) y a 41 m no.
  const desplazada = (metros) => {
    const g = anillo.controles[0];
    const m = muestrear(rec, ms).map((p) => ({ ...p, x: p.x - g.dz * metros, z: p.z + g.dx * metros }));
    return validarFantasma(empaquetar(m, ms), anillo, ms).error;
  };
  const mitad = anillo.controles[0].ancho / 2;
  assert.equal(desplazada(mitad + 39), "fantasma_control");
  assert.equal(desplazada(mitad + 41), "fantasma_salida");

  // Los límites del tiempo son válidos.
  assert.equal(LIMITES.MS_MIN, 5000);
  assert.equal(LIMITES.MS_MAX, 1800000);
});

test("una puerta solo cuenta si se cruza entre sus extremos y en el sentido de la marcha", () => {
  // Un circuito mínimo: salida en el origen hacia el este y meta 100 m más allá, de 10 m de ancho.
  const recta = prepararCircuitos({
    version: 1,
    circuitos: [
      {
        id: "recta",
        cerrado: false,
        longitud: 100,
        controles: [
          { x: 0, z: 0, dx: 1, dz: 0, ancho: 10 },
          { x: 100, z: 0, dx: 1, dz: 0, ancho: 10 },
        ],
      },
    ],
  }).porId.get("recta");
  const ms = 5000;
  // 51 muestras de (x0, z) a (x1, z): 2,04 m entre muestras si se recorren 102 m.
  const linea = (x0, x1, z) => Array.from({ length: 51 }, (_, k) => ({ x: x0 + ((x1 - x0) * k) / 50, y: 0, z, yaw: 0, pitch: 0, roll: 0, steer: 0, flags: 0 }));
  const prueba = (muestras) => validarFantasma(empaquetar(muestras, ms), recta, ms);

  assert.equal(prueba(linea(0, 102, 0)).ok, true); // por el centro
  assert.equal(prueba(linea(0, 102, 4.9)).ok, true); // pegado al extremo
  assert.equal(prueba(linea(0, 102, 7.9)).ok, true); // por fuera, dentro de los 3 m de margen
  assert.equal(prueba(linea(0, 102, 8.5)).error, "fantasma_control"); // más allá
  assert.equal(prueba(linea(0, 100, 0)).ok, true); // acaba justo en la línea
  assert.equal(prueba(linea(0, 99.5, 0)).error, "fantasma_control"); // se queda a medio metro
  assert.equal(prueba(linea(102, 0, 0)).error, "fantasma_salida"); // al revés: empieza en la meta
  assert.equal(prueba(linea(-30, 72, 0)).error, "fantasma_control"); // empieza cerca pero no llega
});

// ---------------------------------------------------------------- rechazos

for (const c of [anillo, tramo]) {
  test(`rechaza cada defecto de un envío con su código (${c.cerrado ? "circuito cerrado" : "tramo abierto"})`, () => {
    const casos = rechazos(catalogo, c, AHORA);
    const codigos = new Set();
    for (const caso of casos) {
      const r = validarEnvio(caso.cuerpo, catalogo, AHORA);
      assert.equal(r.ok, false, `${caso.nombre}: se ha aceptado`);
      assert.equal(r.error, caso.error, `${caso.nombre}: ${r.error} (${r.detalle})`);
      assert.equal(typeof r.detalle, "string");
      assert.ok(r.detalle.length > 0);
      codigos.add(r.error);
    }
    // Están todos los códigos de error del validador.
    assert.deepEqual(
      [...codigos].sort(),
      [
        "circuito_desconocido", "clave_invalida", "coche_desconocido", "coche_diario", "cuerpo_invalido", "diario_cerrado",
        "fantasma_base64", "fantasma_control", "fantasma_corto", "fantasma_falta", "fantasma_formato", "fantasma_fuera",
        "fantasma_grande", "fantasma_meta", "fantasma_muestras", "fantasma_salida", "fantasma_salto", "fantasma_tiempo",
        "jugador_invalido", "ms_invalido", "nombre_invalido", "sectores_invalidos", "version_invalida",
      ],
    );
  });
}

test("valida el fantasma más largo posible (30 minutos) en pocos milisegundos", (t) => {
  // Un circuito largo para que 30 minutos sean una velocidad creíble.
  const largo = prepararCircuitos({
    version: 1,
    circuitos: [{ ...CIRCUITOS_PRUEBA.circuitos[0], id: "largo", longitud: 40000 }],
  }).porId.get("largo");
  const ms = LIMITES.MS_MAX;
  const rec = recorrido(largo);
  const bytes = empaquetar(muestrear(rec, ms), ms);
  assert.ok(bytes.length <= LIMITES.FANTASMA_MAX, `${bytes.length} bytes`);
  const cuerpo = { ...envio("anillo", anillo), circuito: "largo", ms, sectores: sectoresDe(largo, rec, ms), fantasma: aBase64(bytes) };
  const cat = { ...catalogo, porId: new Map([["largo", largo]]) };
  validarEnvio(cuerpo, cat, AHORA); // calentar
  const t0 = performance.now();
  const r = validarEnvio(cuerpo, cat, AHORA);
  const dt = performance.now() - t0;
  assert.equal(r.ok, true, `${r.error} ${r.detalle}`);
  t.diagnostic(`fantasma de ${bytes.length} bytes validado en ${dt.toFixed(2)} ms`);
  assert.ok(dt < 200, `tarda ${dt.toFixed(1)} ms`);
});
