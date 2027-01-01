// Lo que puede pasar con una cuenta a lo largo del tiempo, sobre src/cuentas.js y sin servidor (test/d1.js).
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import * as cuentas from "../src/cuentas.js";
import { d1 } from "./d1.js";

const DIA = 86400000, HOY = Date.UTC(2027, 0, 1);

function mundo() {
  const DB = d1();
  let ip = 0;
  const aparato = () => ({ jugador: randomUUID(), clave: randomUUID() });
  const pide = (que, quien, mas = {}, ahora = HOY) => cuentas[que]({ ...quien, ...mas }, { DB, ip: `10.0.${ip >> 8}.${ip++ & 255}`, ahora });
  const corre = (quien, circuito, ms) => DB.db.prepare("INSERT INTO tiempos (id, circuito, coche, jugador, nombre, ms, sectores, version, fecha) VALUES (?, ?, 'urbano', (SELECT COALESCE(cuenta, jugador) FROM jugadores WHERE jugador = ?), 'x', ?, '[1]', 'v', 1)").run(randomUUID(), circuito, quien.jugador, ms);
  const une = async (de, a, ahora) => (await pide("unir", a, { codigo: (await pide("codigo", de, {}, ahora)).datos.codigo, confirma: true }, ahora));
  const ficha = async (q) => { const { nombre, aparatos, tiempos, titular } = (await pide("cuenta", q)).datos; return [nombre, aparatos, tiempos, titular]; };
  return { DB, aparato, pide, corre, une, ficha };
}

test("un aparato unido que escribe el código de otra cuenta se va solo: no se lleva la de nadie", async () => {
  const { aparato, pide, corre, une, ficha } = mundo();
  const [pc, movil, tableta, hijo] = Array.from({ length: 4 }, aparato);
  await pide("cuenta", pc, { nombre: "Papa" });
  await une(pc, movil); await une(pc, tableta);
  corre(pc, "uno", 60000); corre(tableta, "dos", 61000);
  await pide("cuenta", hijo, { nombre: "Hijo" });
  const codigo = (await pide("codigo", hijo)).datos.codigo;
  const mira = (await pide("unir", tableta, { codigo })).datos;
  assert.deepEqual([mira.cuenta.visible, mira.tuya.visible, mira.tuya.titular, mira.tuya.aparatos], ["Hijo", "Papa", false, 3]);
  assert.equal((await pide("unir", tableta, { codigo, confirma: true })).datos.cuenta.titular, false);
  assert.deepEqual(await ficha(tableta), ["Hijo", 2, 0, false]);
  assert.deepEqual(await ficha(pc), ["Papa", 2, 2, true]);
  assert.deepEqual(await ficha(movil), ["Papa", 2, 2, false]);
  assert.equal((await pide("cuenta", aparato(), { nombre: "Papa" })).estado, 409);
  // Si se perdió la respuesta, al repetirlo se le dice que ya está dentro; para los demás es de un solo uso.
  for (const confirma of [undefined, true]) { const r = await pide("unir", tableta, { codigo, confirma }); assert.deepEqual([r.estado, r.datos.error, r.datos.cuenta.visible], [409, "misma_cuenta", "Hijo"]); }
  assert.equal((await pide("unir", movil, { codigo, confirma: true })).datos.error, "codigo_invalido");
  // La que la creó sí se lleva a los suyos.
  await une(hijo, pc);
  assert.deepEqual(await ficha(movil), ["Hijo", 4, 2, false]);
});

test("salir: un aparato unido deja la cuenta; el que la creó suelta a los demás", async () => {
  const { aparato, pide, corre, une, ficha } = mundo();
  const [pc, movil, tableta] = Array.from({ length: 3 }, aparato);
  await pide("cuenta", pc, { nombre: "Nora" });
  await une(pc, movil); await une(pc, tableta);
  corre(movil, "uno", 60000);
  const dado = (await pide("codigo", pc)).datos.codigo;
  const r = await pide("salir", movil);
  assert.deepEqual([r.estado, r.datos.nombre, r.datos.aparatos, r.datos.tiempos, r.datos.titular], [200, null, 1, 0, true]);
  assert.deepEqual(await ficha(pc), ["Nora", 2, 1, true]);
  // Irse no gasta el código que tuviera la cuenta: con él se puede volver.
  assert.equal((await pide("unir", movil, { codigo: dado, confirma: true })).datos.cuenta.aparatos, 3);
  await pide("salir", movil);
  // Uno que estuviera dado ya no vale después de echar a los demás.
  const codigo = (await pide("codigo", tableta)).datos.codigo;
  assert.equal((await pide("salir", pc)).datos.aparatos, 1);
  assert.deepEqual(await ficha(tableta), [null, 1, 0, true]);
  assert.equal((await pide("unir", movil, { codigo, confirma: true })).estado, 422);
  assert.equal((await pide("cuenta", movil, { nombre: "Nora" })).estado, 409);
  assert.equal((await pide("salir", aparato())).estado, 200); // (uno que el servidor no conoce)
});

test("un nombre sin ningún tiempo se guarda un mes desde la última vez que se abrió el juego", async () => {
  const { aparato, pide, corre, une } = mundo();
  const [a, b, c, d, otro] = Array.from({ length: 5 }, aparato);
  for (const [q, nombre] of [[a, "Nadie"], [b, "Abre"], [c, "Corre"], [d, "Unida"]]) await pide("cuenta", q, { nombre });
  corre(c, "uno", 60000); await une(d, aparato());
  for (let i = 1; i <= 40; i += 3) await pide("cuenta", b, {}, HOY + i * DIA);
  assert.equal((await pide("cuenta", otro, { nombre: "Nadie" }, HOY + 29 * DIA)).estado, 409);
  // (quien abre el juego cada día con un nombre que no puede ser no pierde el suyo)
  const e = aparato(); await pide("cuenta", e, { nombre: "Insiste" });
  for (let i = 1; i <= 40; i += 3) assert.equal((await pide("cuenta", e, { nombre: "Corre" }, HOY + i * DIA)).estado, 409);
  const tarde = HOY + 41 * DIA;
  for (const nombre of ["Abre", "Corre", "Unida", "Insiste"]) assert.equal((await pide("cuenta", otro, { nombre }, tarde)).estado, 409, nombre);
  assert.equal((await pide("cuenta", otro, { nombre: "nadie" }, tarde)).datos.nombre, "nadie");
  assert.equal((await pide("cuenta", a, {}, tarde)).datos.nombre, null);
});

test("un nombre no se imita con letras invisibles ni de otro alfabeto", async () => {
  const { aparato, pide } = mundo();
  await pide("cuenta", aparato(), { nombre: "Alejandro" });
  for (const n of ["Alejandro\u3164", "Alejandro\u115f", "\uffa0Alejandro", "Ale\u200bjandro", "Alejandro\ufe0f"])
    assert.equal((await pide("cuenta", aparato(), { nombre: n })).datos.error, "nombre_ocupado", JSON.stringify(n));
  // Con letras latinas y de otro alfabeto a la vez, no; y entero en otro alfabeto, tampoco si se ve igual.
  for (const n of ["\u0410lejandro", "Alejandr\u03bf", "ALEJANDR\u041e", "\u039caria", "\u03bdora"])
    assert.equal((await pide("cuenta", aparato(), { nombre: n })).datos.error, "nombre_no_permitido", JSON.stringify(n));
  for (const [suyo, copia] of [["Max", "\u039c\u0391\u03a7"], ["Noa", "\u039d\u039f\u0391"], ["Zoe", "\u0396\u039f\u0395"]]) {
    await pide("cuenta", aparato(), { nombre: suyo });
    assert.equal((await pide("cuenta", aparato(), { nombre: copia })).datos.error, "nombre_ocupado", suyo);
  }
  // Las marcas que son parte de la letra hacen nombres distintos; los acentos, no.
  for (const n of ["\u30d0\u30eb", "\u30cf\u30eb", "राम", "रीमा", "กิต", "กต"]) assert.equal((await pide("cuenta", aparato(), { nombre: n })).estado, 200, n);
  for (const n of ["Владимир", "山田太郎", "Ñandú"]) assert.equal((await pide("cuenta", aparato(), { nombre: n })).datos.nombre, n);
});

test("unir: no se hereda un nombre que ya es de otra cuenta", async () => {
  const { DB, aparato, pide, une } = mundo();
  const [a, b] = [aparato(), aparato()];
  await pide("cuenta", aparato(), { nombre: "Alex" });
  await pide("cuenta", b, { nombre: "Alexx" });
  DB.db.prepare("UPDATE jugadores SET nombre = 'Alex!' WHERE jugador = ?").run(b.jugador);
  const r = await une(a, b);
  assert.deepEqual([r.estado, r.datos.cuenta.nombre, r.datos.cuenta.aparatos], [200, null, 2]);
});

test("de una IPv6 cuentan los primeros 64 bits", () => {
  for (const [ip, red] of [["192.168.1.4", "192.168.1.4"], ["2001:db8:0:12:aaaa::1", "2001:db8:0:12"], ["2001:0db8:0000:0012:1:2:3:4", "2001:db8:0:12"], ["2001:db8::1", "2001:db8:0:0"], ["::1", "0:0:0:0"], ["::ffff:10.0.0.1", "::ffff:10.0.0.1"], ["local", "local"]])
    assert.equal(cuentas.redDe(ip), red);
});

test("unirse justo cuando la otra cuenta cambia de nombre: la tabla y la cuenta dicen lo mismo", async () => {
  for (const tenia of ["Ana", null]) {
    const { DB, aparato, pide, corre } = mundo();
    const [a, b] = [aparato(), aparato()];
    if (tenia) await pide("cuenta", a, { nombre: tenia }); else await pide("codigo", a);
    await pide("cuenta", b, { nombre: "Berta" });
    corre(a, "uno", 60000);
    const codigo = (await pide("codigo", a)).datos.codigo;
    const lote = DB.batch; let n = 0;
    DB.batch = async (q) => { if (++n === 2) { DB.batch = lote; await pide("cuenta", a, { nombre: "Anna" }); } return lote(q); }; // (el primero es el del límite por hora)
    assert.equal((await pide("unir", b, { codigo, confirma: true })).datos.cuenta.nombre, "Anna");
    assert.deepEqual(DB.db.prepare("SELECT DISTINCT nombre FROM tiempos").all().map((r) => r.nombre), ["Anna"]);
  }
});
