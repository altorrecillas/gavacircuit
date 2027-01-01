-- Cuentas: un nombre es de una sola cuenta, y una cuenta puede usarse en varios aparatos (src/cuentas.js).
-- Hasta ahora cada aparato era un jugador y el nombre, un adorno: quien jugaba en el móvil y en el ordenador salía dos
-- veces en la clasificación, con el mismo nombre y sin poder juntar sus tiempos.

-- La cuenta a la que se ha unido este aparato con un código. NULL: es él mismo la cuenta (y siempre apunta a una que lo es).
ALTER TABLE jugadores ADD COLUMN cuenta TEXT;
-- El nombre de la cuenta. NULL: todavía ninguno, y sale como «Piloto» y cuatro letras de su identificador.
ALTER TABLE jugadores ADD COLUMN nombre TEXT;
-- El nombre sin mayúsculas, acentos, espacios ni signos (claveNombre): «Ramón» y «ramon» son el mismo.
ALTER TABLE jugadores ADD COLUMN nombre_clave TEXT;
-- La última vez que se abrió el juego con esa cuenta (ms, UTC; al día como mucho una vez). NULL: desde `creado`.
ALTER TABLE jugadores ADD COLUMN usado INTEGER;

-- Los nombres que ya hay. SQLite solo pasa a minúsculas las letras sin acento, de ahí la ristra de cambios.
CREATE TABLE nombres_antes AS
  SELECT j.jugador, j.creado, COALESCE((SELECT MAX(t.fecha) FROM tiempos t WHERE t.jugador = j.jugador), 0) AS ultimo,
         (SELECT t.nombre FROM tiempos t WHERE t.jugador = j.jugador ORDER BY t.fecha DESC LIMIT 1) AS nombre, '' AS clave, 0 AS n
  FROM jugadores j;
UPDATE nombres_antes SET clave = lower(nombre) WHERE nombre IS NOT NULL;
UPDATE nombres_antes SET clave = replace(replace(replace(replace(replace(replace(replace(replace(clave, 'á', 'a'), 'à', 'a'), 'ä', 'a'), 'â', 'a'), 'Á', 'a'), 'À', 'a'), 'Ä', 'a'), 'Â', 'a');
UPDATE nombres_antes SET clave = replace(replace(replace(replace(replace(replace(replace(replace(clave, 'é', 'e'), 'è', 'e'), 'ë', 'e'), 'ê', 'e'), 'É', 'e'), 'È', 'e'), 'Ë', 'e'), 'Ê', 'e');
UPDATE nombres_antes SET clave = replace(replace(replace(replace(replace(replace(replace(replace(clave, 'í', 'i'), 'ì', 'i'), 'ï', 'i'), 'î', 'i'), 'Í', 'i'), 'Ì', 'i'), 'Ï', 'i'), 'Î', 'i');
UPDATE nombres_antes SET clave = replace(replace(replace(replace(replace(replace(replace(replace(clave, 'ó', 'o'), 'ò', 'o'), 'ö', 'o'), 'ô', 'o'), 'Ó', 'o'), 'Ò', 'o'), 'Ö', 'o'), 'Ô', 'o');
UPDATE nombres_antes SET clave = replace(replace(replace(replace(replace(replace(replace(replace(clave, 'ú', 'u'), 'ù', 'u'), 'ü', 'u'), 'û', 'u'), 'Ú', 'u'), 'Ù', 'u'), 'Ü', 'u'), 'Û', 'u');
UPDATE nombres_antes SET clave = replace(replace(replace(replace(clave, 'ñ', 'n'), 'Ñ', 'n'), 'ç', 'c'), 'Ç', 'c');
UPDATE nombres_antes SET clave = replace(replace(replace(replace(replace(replace(clave, ' ', ''), '.', ''), '-', ''), '_', ''), '·', ''), ',', '');
-- «Piloto» y «Piloto 3F2A» son los que pone el juego: no son de nadie.
UPDATE nombres_antes SET clave = '' WHERE clave = 'piloto' OR (length(clave) = 10 AND clave GLOB 'piloto[0-9a-f][0-9a-f][0-9a-f][0-9a-f]');
-- Uno con algo más que letras y números (otro alfabeto, un signo que no está arriba) se pone al abrir el juego, con la clave que
-- calcule el servidor: así no hay dos formas de hacer la misma cuenta. (Al publicar esto no había ninguno en la clasificación.)
UPDATE nombres_antes SET clave = '' WHERE clave GLOB '*[^a-z0-9]*';
-- Si dos cuentas llevan el mismo, se lo queda la que ha corrido hace menos: la otra puede ser la de un navegador que se
-- borró, y ya no habría desde dónde dar el código. La que se queda sin él sale como «Piloto 3F2A» hasta que elija otro nombre
-- o, si es de la misma persona, se una a la otra (el juego lo avisa al abrirse).
UPDATE nombres_antes SET n = 1 + (SELECT COUNT(*) FROM nombres_antes o WHERE o.clave = nombres_antes.clave AND (-o.ultimo, o.creado, o.jugador) < (-nombres_antes.ultimo, nombres_antes.creado, nombres_antes.jugador))
  WHERE clave <> '';
UPDATE jugadores SET
  nombre = (SELECT a.nombre FROM nombres_antes a WHERE a.jugador = jugadores.jugador),
  nombre_clave = (SELECT a.clave FROM nombres_antes a WHERE a.jugador = jugadores.jugador)
  WHERE jugador IN (SELECT jugador FROM nombres_antes WHERE n = 1);
UPDATE tiempos SET nombre = 'Piloto ' || upper(substr(jugador, 1, 4)) WHERE jugador IN (SELECT jugador FROM nombres_antes WHERE n > 1);
DROP TABLE nombres_antes;

CREATE UNIQUE INDEX jugadores_nombre ON jugadores (nombre_clave);
CREATE INDEX jugadores_cuenta ON jugadores (cuenta);

-- Los códigos para usar una cuenta en otro aparato: valen diez minutos y una sola vez. Solo se guarda su hash.
CREATE TABLE codigos (
  codigo_hash TEXT NOT NULL PRIMARY KEY,
  jugador     TEXT NOT NULL,     -- la cuenta que lo ha pedido
  caduca      INTEGER NOT NULL   -- ms desde 1970 (UTC)
);
