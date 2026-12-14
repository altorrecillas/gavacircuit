-- Gavá Circuit: tiempos, fantasmas y control de abusos.
-- Se aplica con `wrangler d1 migrations apply DB --local` (o --remote al publicar).

-- Identidad anónima de cada dispositivo. Solo se guarda el hash SHA-256 de su clave.
CREATE TABLE jugadores (
  jugador    TEXT PRIMARY KEY,   -- UUID que genera el dispositivo
  clave_hash TEXT NOT NULL,      -- SHA-256 (hex) de "jugador:clave"
  creado     INTEGER NOT NULL    -- ms desde 1970 (UTC)
);

-- La mejor vuelta de cada jugador en cada circuito, con su fantasma.
-- Cuando el jugador mejora, la fila se sustituye y recibe un id nuevo.
CREATE TABLE tiempos (
  id       TEXT PRIMARY KEY,     -- corto y aleatorio; es también el id del fantasma
  circuito TEXT NOT NULL,        -- id de circuitos.json o "diario-AAAA-MM-DD"
  coche    TEXT NOT NULL,
  jugador  TEXT NOT NULL,
  nombre   TEXT NOT NULL,
  ms       INTEGER NOT NULL,     -- tiempo de la vuelta
  sectores TEXT NOT NULL,        -- JSON: [ms, ms, ...]
  version  TEXT NOT NULL,        -- versión de la física del juego
  fecha    INTEGER NOT NULL,     -- ms desde 1970 (UTC)
  fantasma BLOB,                 -- bytes GCF1 (la última columna: las listas no la leen)
  UNIQUE (jugador, circuito)     -- una fila por jugador y circuito; sirve también para buscar por jugador
);

-- Clasificación de un circuito: el más rápido primero y, a igualdad, el más antiguo.
CREATE INDEX tiempos_orden ON tiempos (circuito, ms, fecha);
-- La misma clasificación filtrada por coche.
CREATE INDEX tiempos_coche ON tiempos (circuito, coche, ms, fecha);

-- Cuántos tiempos hay por circuito y coche, para no contar filas en cada consulta.
CREATE TABLE totales (
  circuito TEXT NOT NULL,
  coche    TEXT NOT NULL,
  n        INTEGER NOT NULL,
  PRIMARY KEY (circuito, coche)
);

-- Envíos aceptados por hora y por IP (la IP no se guarda: solo una huella que cambia cada hora).
CREATE TABLE limites (
  ventana INTEGER NOT NULL,      -- hora (ms desde 1970 / 3.600.000)
  huella  TEXT NOT NULL,
  n       INTEGER NOT NULL,
  PRIMARY KEY (ventana, huella)
);
