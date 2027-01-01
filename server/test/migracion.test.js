// Las migraciones sobre una base de datos con tiempos de antes de que hubiera cuentas (0002_cuentas.sql), con el SQLite
// de Node: no arranca el servidor.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { claveNombre } from "../src/cuentas.js";

const sql = (f) => fs.readFileSync(new URL(`../migrations/${f}`, import.meta.url), "utf8");

test("0002: los nombres que había pasan a ser de una cuenta; si dos lo llevaban, de la que ha corrido hace menos", () => {
  const db = new DatabaseSync(":memory:");
  db.exec(sql("0001_inicial.sql"));
  const gente = [
    ["aaaa", 30, "Alejandro"], ["bbbb", 10, "Alejandro"], ["cccc", 20, "alejandró."], ["dddd", 5, "Núria Peña"], ["eeee", 6, "Piloto"],
    ["ffff", 7, "Piloto EEEE"], ["0123", 8, null], ["9999", 9, "ÀÉÏÓÜ Ñç_·-,"], ["7777", 10, "Piloto Veloz"], ["8888", 11, "¡Alex!"], ["6666", 12, "João"],
    ["5555", 3, "Sofi", 100], ["4444", 40, "Sofi", 900],
  ];
  const alta = db.prepare("INSERT INTO jugadores (jugador, clave_hash, creado) VALUES (?, 'h', ?)");
  const tiempo = db.prepare("INSERT INTO tiempos (id, circuito, coche, jugador, nombre, ms, sectores, version, fecha) VALUES (?, ?, 'urbano', ?, ?, 60000, '[60000]', 'v', ?)");
  for (const [j, creado, nombre, fecha = 1] of gente) { alta.run(j, creado); if (nombre) { tiempo.run(j + "1", "uno", j, nombre, fecha); tiempo.run(j + "2", "dos", j, nombre, fecha + 1); } }
  db.exec(sql("0002_cuentas.sql"));

  const J = Object.fromEntries(db.prepare("SELECT * FROM jugadores").all().map((r) => [r.jugador, r]));
  const sale = (j) => [...new Set(db.prepare("SELECT nombre FROM tiempos WHERE jugador = ?").all(j).map((r) => r.nombre))].join("|");
  assert.deepEqual([J.bbbb.nombre, sale("bbbb")], ["Alejandro", "Alejandro"]);
  for (const j of ["aaaa", "cccc"]) assert.deepEqual([J[j].nombre, J[j].nombre_clave, sale(j)], [null, null, `Piloto ${j.toUpperCase()}`]);
  // (la identidad de un navegador que se borró no se queda con el nombre de quien sigue jugando)
  assert.deepEqual([J["4444"].nombre, J["5555"].nombre, sale("5555")], ["Sofi", null, "Piloto 5555"]);
  // Con un signo raro no se adivina la clave: lo pide el juego al abrirse, y hasta entonces sigue saliendo igual.
  for (const [j, n] of [["8888", "¡Alex!"], ["6666", "João"]]) assert.deepEqual([J[j].nombre, sale(j)], [null, n]);
  for (const j of ["eeee", "ffff", "0123"]) assert.deepEqual([J[j].nombre, J[j].nombre_clave], [null, null], j);
  assert.equal(sale("ffff"), "Piloto EEEE");
  assert.equal(J["7777"].nombre, "Piloto Veloz");
  // La clave que calcula SQLite es la que calcula el servidor.
  for (const r of Object.values(J)) if (r.nombre) assert.equal(r.nombre_clave, claveNombre(r.nombre), r.nombre);
  for (const r of Object.values(J)) assert.equal(r.cuenta, null);
  assert.equal(db.prepare("SELECT COUNT(*) AS n FROM sqlite_master WHERE name = 'nombres_antes'").get().n, 0);
  // Y el servidor de antes sigue pudiendo dar de alta mientras se publica el nuevo.
  alta.run("nuevo", 99);
});
