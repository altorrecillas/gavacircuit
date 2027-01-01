# Gavá Circuit: servidor de clasificaciones y fantasmas

Servidor gratuito en **Cloudflare** (un Worker y una base de datos D1) que guarda la **mejor vuelta de cada jugador en cada circuito** de Gavá Circuit, con el **fantasma** de esa vuelta.

- Clasificación por circuito (y por coche), tu puesto y los que tienes cerca, y un resumen para el menú en una sola petición.
- Cada tiempo llega con el fantasma de la vuelta, y el servidor comprueba que esa vuelta pasa de verdad por todas las puertas del circuito antes de guardarla.
- Reto diario: un circuito y un coche distintos cada día, con su propia clasificación.
- **Un nombre es de una sola cuenta**, sin correo ni contraseña: cada aparato crea una identidad anónima (un UUID y una clave) la primera vez, y quien juega en varios los une con un código de ocho letras. Ver «Cuentas».
- Las salas multijugador **no** están aquí: el juego usa para eso el servidor `multijugador` (carpeta `servidor-multijugador`).

## Cómo funciona

```
 Juego en GitHub Pages ── src/net/api.js ──▶ https://gavacircuit.TU-SUBDOMINIO.workers.dev/api/…
                                                 │
                                                 ├─ src/validar.js   ¿la vuelta es creíble? (sin tocar la base de datos)
                                                 └─ D1 «gavacircuit» una fila por jugador y circuito: tiempo, sectores y fantasma
```

Los circuitos salen de `../src/game/data/circuitos.json` (lo genera el juego), que se empaqueta dentro del Worker. **Si cambian los circuitos hay que volver a publicar el servidor** (`npm run deploy`); en local, `npm run dev` se recarga solo.
Para saber con qué circuitos valida el servidor ya publicado (desde fuera no se ve): `node tools/test/catalogo_publicado.mjs`, desde la carpeta del juego. Envía a cada circuito una vuelta imposible que el servidor rechaza antes de tocar la base de datos (no guarda nada ni gasta envíos) y compara su respuesta con la que darían el `circuitos.json` actual y el de una versión anterior. Y para ver cuántas vueltas buenas rechazaría el servidor con unos circuitos viejos: `CATALOGO=<circuitos viejos.json> node --import ./tools/test/three-hook.mjs tools/test/vale.mjs`.

## Coste: plan gratuito de Cloudflare

Límites del plan gratuito (según la documentación de [Workers](https://developers.cloudflare.com/workers/platform/limits/) y de [D1](https://developers.cloudflare.com/d1/platform/pricing/); conviene comprobarlos, cambian con el tiempo):

| Límite (gratis) | Cantidad | Se reinicia |
|---|---|---|
| Peticiones al Worker | 100.000 al día | 00:00 UTC |
| Tiempo de procesador por petición | 10 ms | — |
| Filas leídas en D1 | 5 millones al día | 00:00 UTC |
| Filas escritas en D1 | 100.000 al día | 00:00 UTC |
| Tamaño de la base de datos | 500 MB (5 GB entre todas) | — |
| Tarjeta de crédito | no hace falta | — |

Si se supera un límite, el servicio **deja de responder hasta el día siguiente; no se cobra nada**. El juego sigue funcionando: sin servidor, `api.js` devuelve `null` y no hay clasificaciones.

Lo que gasta cada petición (medido en local con 300 tiempos en un circuito; «puesto» es el puesto del jugador, porque calcular un puesto es contar los tiempos mejores que el suyo):

| Petición | Filas leídas | Filas escritas |
|---|---|---|
| `GET /api/salud`, `GET /api/diario` | 0 | 0 |
| `GET /api/fantasma/ID` | 1 | 0 |
| `GET /api/clasificacion` (50 filas) | unas 55 (+ `desde`) | 0 |
| `GET /api/clasificacion/cerca` | puesto + 15 | 0 |
| `GET /api/resumen` (6 circuitos) | unas 15, + el puesto en cada circuito si va `jugador` | 0 |
| `POST /api/tiempo` no válido (422) | 0 | 0 |
| `POST /api/tiempo` que no mejora | puesto + 10 | 2 |
| `POST /api/tiempo` que mejora | puesto + 15 | 8 a 11 |
| `POST /api/cuenta` | unas 10 + un tiempo por circuito | 1, y el cambio de nombre |

- Con 100 jugadores al día mirando menús y clasificaciones se queda muy lejos de los límites. El primero que se alcanzaría es el de filas leídas, y solo con clasificaciones de miles de jugadores.
- Un fantasma ocupa 16 bytes por cada décima de segundo: **unos 10 KB por minuto de vuelta** (30 KB una vuelta de 3 minutos). 500 MB dan para unos 17.000 fantasmas de 3 minutos (o 50.000 de un minuto). Si hiciera falta sitio, ver «Mantenimiento».
- Los retos diarios de más de 30 días se borran solos (`DIAS_DIARIO` en `wrangler.jsonc`; `"0"` para no borrar nunca).
- El envío de un tiempo se hace sin la comprobación previa de CORS (el cliente manda el JSON como texto), así que cuesta una petición y no dos.
- Para ver el consumo: panel de Cloudflare → Workers → `gavacircuit` → Métricas, y D1 → `gavacircuit` → Métricas.

## Uso en local

Todo funciona en local sin cuenta de Cloudflare: `wrangler dev` imita el Worker y la base de datos (queda en `.wrangler/state`).

```bash
npm install --no-bin-links   # --no-bin-links porque el disco es exFAT
npm test                     # pruebas (arrancan su propio servidor en el puerto 8798)
npm run dev                  # servidor en http://127.0.0.1:8788 (crea las tablas si faltan)
```

Con `npm run dev` en marcha, el juego servido en `http://127.0.0.1:8140` (o en `localhost`) lo usa solo: `src/net/api.js` apunta a `http://127.0.0.1:8788` cuando la página está en local.

```bash
curl http://127.0.0.1:8788/api/salud
curl "http://127.0.0.1:8788/api/clasificacion?circuito=rambla"   # un id de circuitos.json
# borrar los datos locales y empezar de cero:
rm -rf .wrangler/state
# consultar la base de datos local:
node node_modules/wrangler/bin/wrangler.js d1 execute gavacircuit --local --command "SELECT circuito, nombre, coche, ms FROM tiempos ORDER BY circuito, ms"
```

### Pruebas

`npm test` (= `node --test test/`) ejecuta cinco grupos:

- `test/migracion.test.js`: las migraciones sobre una base de datos de antes de las cuentas, con nombres repetidos.
- `test/cuentas.test.js`: unir, salir, echar, nombres que caducan y nombres que se parecen, sin servidor (`test/d1.js` es un D1 de mentira sobre el SQLite de Node, con la hora que haga falta).
- `test/validar.test.js`: el validador y el reto diario, sin servidor, con circuitos de prueba propios.
- `test/api.test.js`: la librería del juego (`src/net/api.js`) en Node: formato GCF1 byte a byte, identidad, y que sin servidor todo devuelve `null`.
- `test/servidor.test.js`: arranca `wrangler dev` en el puerto 8798 con una base de datos nueva (`.wrangler/pruebas`, se borra al acabar) y le habla por HTTP: enviar, mejorar, empates, puestos, cerca, resumen, reto diario, descarga del fantasma byte a byte, todos los rechazos, la clave, CORS y el límite por hora.

Las pruebas usan los circuitos que haya en `circuitos.json`, sean los que sean: generan vueltas sintéticas que pasan por sus puertas (`test/ayuda.js`). Sirven también para comprobar que un `circuitos.json` nuevo está bien formado.

## La API

Todo es JSON salvo el fantasma. Los errores son `{ "error": "codigo", "detalle": "explicación" }` con su código HTTP.

| Ruta | Respuesta |
|---|---|
| `GET /api/salud` | `{ ok: true, version, circuitos: { version, n } }` |
| `GET /api/clasificacion?circuito=ID&coche=ID\|todos&limite=50&desde=0` | `{ circuito, coche, total, desde, tiempos: [fila] }` |
| `GET /api/clasificacion/cerca?circuito=ID&jugador=UUID&radio=3` | `{ circuito, total, puesto, tuyo, tiempos: [fila] }` |
| `GET /api/resumen?jugador=UUID` | `{ circuitos: [ { circuito, total, record, tuyo } ], diario: { fecha, circuito, coche, id, total, record, tuyo } }` |
| `POST /api/tiempo` | `{ aceptado: true, mejora, puesto, total, record, id, mejor, nombre, nombreOcupado? }` |
| `POST /api/cuenta` | `{ ok: true, nombre, visible, aparatos, tiempos, titular }` |
| `POST /api/cuenta/codigo` | `{ ok: true, codigo: "K7QM-3XPA", caduca: 600 }` |
| `POST /api/cuenta/unir` | `{ ok: true, cuenta: { nombre, visible, aparatos, tiempos, titular } }` |
| `POST /api/cuenta/salir` | como `/api/cuenta` |
| `GET /api/fantasma/ID` | los bytes GCF1 (`application/octet-stream`) |
| `GET /api/diario` | `{ fecha, circuito, coche, id }` |

**Fila** de una clasificación: `{ puesto, id, nombre, coche, ms, sectores: [ms…], fecha (ISO), fantasma: true|false }`. Hay una por jugador (su mejor vuelta), la más rápida primero y, a igualdad de tiempo, la más antigua. El `id` es el de la vuelta: sirve para pedir su fantasma y **cambia cuando el jugador mejora**.

- **`clasificacion`**: `limite` de 1 a 100 (50 por defecto). Con `coche=ID` solo salen los tiempos hechos con ese coche, y `puesto` y `total` cuentan entre ellos (cada jugador tiene una sola fila por circuito, con el coche de su mejor vuelta). `circuito` puede ser el id de un reto diario (`diario-AAAA-MM-DD`).
- **`cerca`**: la fila del jugador con `radio` filas (0 a 25) por encima y por debajo. `tuyo` es el `id` de su fila y `puesto`, su puesto. Si no tiene tiempo en ese circuito: `{ circuito, puesto: null, tuyo: null, tiempos: [] }`.
- **`resumen`**: una entrada por cada circuito de `circuitos.json`, en su orden, más el reto de hoy. `record` es `{ nombre, coche, ms, id }` o `null`; `tuyo` es `{ ms, puesto, coche, id, delante }` o `null` (siempre `null` sin `jugador`); `delante` es quien va justo por encima en ese circuito, `{ nombre, ms }`, o `null` si el jugador es el primero: el menú lo enseña como el rival a batir.
- **`fantasma`**: se puede guardar en caché un año (`immutable`): un fantasma guardado no cambia nunca. Si el jugador mejora, el `id` antiguo da 404.
- **`diario`**: `fecha` es el día en UTC. Ver «Reto diario».

### Enviar un tiempo

`POST /api/tiempo` con el cuerpo en JSON:

```json
{
  "circuito": "centre",
  "coche": "urbano",
  "nombre": "Alex",
  "jugador": "0b5c0fd4-676f-4366-af43-b84d1365f281",
  "clave": "…secreto aleatorio del dispositivo…",
  "ms": 61234,
  "sectores": [20100, 21034, 20100],
  "version": "fis-1",
  "fantasma": "R0NGMQEAZAA…"
}
```

- `jugador` es un UUID que crea el dispositivo y `clave`, un secreto aleatorio (16 a 128 caracteres) que crea con él. La primera vez que aparece un jugador se guarda el hash SHA-256 de su clave; después, los envíos de ese jugador tienen que traer la misma clave o se responde **403 `clave_incorrecta`**.
- `version` es la versión de la física del juego (se guarda con el tiempo). `fantasma` son los bytes GCF1 en base64.
- La vuelta **solo se guarda si mejora** la que ese jugador tenía en ese circuito (un tiempo igual no la sustituye). La respuesta dice siempre cómo queda: `mejora` (si se ha guardado), `puesto`, `total` de tiempos del circuito, `record` (si es el mejor tiempo del circuito), y el `id` y el tiempo (`mejor`, en ms) de su mejor vuelta, sea esta o la anterior.
- El tiempo va a la **cuenta** de ese aparato y sale con el nombre de la cuenta, que es el que dice `nombre` en la respuesta. El `nombre` del envío solo sirve para ponérselo a una cuenta que aún no tiene: si es de otra, la vuelta entra igual, con el de serie («Piloto 3F2A»), y la respuesta lleva `nombreOcupado: true`.

### Cuentas

Hasta la versión 1.0 del servidor cada aparato era un jugador y el nombre, un adorno: quien jugaba en el móvil y en el ordenador salía dos veces en la clasificación con el mismo nombre. Ahora (`src/cuentas.js`, como en la liga de Woodpetanker's):

- **El nombre es único**, sin contar mayúsculas, acentos, espacios ni signos: «Ramón», «ramon» y «RA.MON» son el mismo, y tampoco vale uno con letras invisibles, de otro alfabeto que se vean igual, o que mezcle el latino con el griego o el cirílico. Se lo queda el primero que lo pide; si lo cambia, el de antes queda libre. También queda libre el de una cuenta que no ha corrido nunca, sin más aparatos y sin abrir el juego en treinta días (la columna `usado`); uno con tiempos no caduca. «Piloto» y «Piloto 3F2A» no son de nadie.
- **Una cuenta son uno o varios aparatos.** Cada uno conserva su UUID y su clave; la columna `cuenta` de `jugadores` dice a cuál se ha unido (NULL: la cuenta es él mismo). Los tiempos están siempre a nombre de la cuenta, y `cerca` y `resumen` contestan lo mismo desde cualquiera de sus aparatos.
- **Para unir otro aparato**: el que tiene la cuenta pide un código (vale diez minutos y una sola vez; se guarda solo su hash, y pedir otro anula el anterior) y el otro lo escribe. En cada circuito queda la mejor vuelta de las dos; el nombre es el de la cuenta que dio el código, y si no tenía, el de la otra. Si el que escribe el código es el que creó su cuenta (`titular`), con él van los aparatos que se le hubieran unido; si solo era uno de ellos, se va él solo y su cuenta de antes se queda como está.
- **Para dejarla**: un aparato unido sale y empieza una cuenta vacía, sin nombre; los tiempos se quedan en la que deja. Desde el que la creó, los que salen son todos los demás, y el código que hubiera dado deja de valer.

Las cuatro rutas llevan `jugador` y `clave` en el cuerpo:

- **`cuenta`**: cómo está. Con `nombre`, lo pide: 409 `nombre_ocupado`, 422 `nombre_invalido` o `nombre_no_permitido`. `visible` es el que sale en las tablas.
- **`cuenta/unir`**: con `codigo`. Sin `confirma: true` no cambia nada: contesta `{ mirando: true, cuenta, tuya }`, para enseñar a quién se va a unir. 422 `codigo_invalido`, 409 `misma_cuenta` (también al repetir el código con el que se acaba de unir, por si se perdió la respuesta).
- **`cuenta/salir`**: sin nada más; contesta cómo queda la cuenta de ese aparato.
- Límites por hora y por IP (de una IPv6, sus primeros 64 bits): 120 consultas, 20 códigos, 20 intentos de unir y 20 de salir; después, 429 `demasiadas_peticiones`. Un código son 8 letras de un alfabeto de 30: no se adivina.

Los nombres que ya había los reparte la migración `0002_cuentas.sql`: si dos aparatos llevaban el mismo, se lo queda el que ha corrido hace menos (el otro puede ser el de un navegador que se borró) y el otro sale con el de serie hasta que se una a él o elija otro. Los que llevan algún signo o letra que SQLite no sabe pasar a limpio se ponen la primera vez que ese aparato abre el juego. El juego lo avisa al abrirse.

En el juego, el nombre se pide al salir del campo, no a cada letra: a medio escribir, la cuenta cambiaría a un trozo del nombre y soltaría el que tenía. Un aparato que deja la cuenta conserva sus récords marcados con `aparte`, para no mandarlos como si fueran de la nueva.

Sin el aparato ni un código, una cuenta **no se puede recuperar** (no hay correo ni contraseña). Para devolvérsela a alguien a mano, ver «Mantenimiento».

Códigos de error:

| HTTP | `error` | Cuándo |
|---|---|---|
| 400 | `json_invalido` | El cuerpo no es JSON. |
| 400 | `coche_desconocido`, `jugador_invalido` | Parámetros de una consulta. |
| 403 | `origen_no_permitido` | La web no está en `ORIGENES` (o un `POST` sin cabecera `Origin`). |
| 403 | `clave_incorrecta` | La clave no es la de ese jugador. |
| 404 | `no_encontrado`, `circuito_desconocido`, `fantasma_no_encontrado` | Consultas. |
| 405 | `metodo_no_permitido` | |
| 413 | `cuerpo_grande` | El envío ocupa más de 512 KB. |
| 422 | (ver «Qué se comprueba») | El tiempo no es válido. |
| 409 | `nombre_ocupado`, `misma_cuenta` | Cuentas: el nombre es de otra, o el código es de la propia. |
| 429 | `demasiadas_peticiones` | Cuentas: demasiados intentos en esa hora desde esa IP. Trae `espera` (segundos). |
| 429 | `demasiados_envios` | Más de 30 envíos aceptados en esa hora desde esa IP. Trae `espera` (segundos). |
| 500 | `error_interno` | |
| 503 | `reintenta` | El aparato se acaba de unir a otra cuenta mientras llegaba el envío: el juego lo repite. |

### Qué se comprueba en un tiempo

Todas las comprobaciones están en `src/validar.js`, que no toca la base de datos (un envío no válido no gasta nada de D1). Cada rechazo es un **422** con su código:

| `error` | Qué se exige |
|---|---|
| `cuerpo_invalido` | El cuerpo es un objeto JSON. |
| `circuito_desconocido` | El circuito existe en `circuitos.json` (o es un reto diario con una fecha real). |
| `diario_cerrado` | Un reto diario solo admite tiempos el día del reto y el siguiente (UTC). |
| `coche_desconocido` | `urbano`, `rambla`, `garraf` o `marina`. |
| `coche_diario` | El reto diario se corre con el coche del día. |
| `nombre_invalido` | El nombre, ya limpio, tiene entre 2 y 16 caracteres. Se limpia así: fuera caracteres de control e invisibles, los signos `< > & " '`, el acento grave suelto y la barra invertida; espacios seguidos reducidos a uno; se corta a 16. Si lleva una palabrota (lista corta en castellano, catalán e inglés) se cambia por «Piloto». |
| `jugador_invalido`, `clave_invalida` | Un UUID y una clave de 16 a 128 caracteres ASCII sin espacios. |
| `ms_invalido` | Un entero entre 5.000 (5 s) y 1.800.000 (30 min). |
| `sectores_invalidos` | Tantos enteros positivos como sectores tiene el circuito, que suman `ms` (±5 ms). Los sectores acaban en las puertas marcadas con `sector` y el último, en la meta. |
| `version_invalida` | De 1 a 24 letras, números o `. _ + -`. |
| `fantasma_falta`, `fantasma_base64` | Hay fantasma y es base64. |
| `fantasma_grande` | Ocupa como mucho 300 KB. |
| `fantasma_formato` | Cabecera GCF1 bien formada, versión 1, periodo de 100 ms y tantos bytes como muestras anuncia. |
| `fantasma_muestras` | El número de muestras está a ±3 de `ms / 100 + 1`. |
| `fantasma_tiempo` | El tiempo de la cabecera es `ms`. |
| `fantasma_fuera` | Ninguna muestra fuera del mapa (\|x\| y \|z\| por debajo de 20 km). |
| `fantasma_salida` | La primera muestra está a menos de 40 m de la puerta 0. |
| `fantasma_salto` | Entre dos muestras seguidas no hay más de 9,5 m (342 km/h). Un coche recolocado en mitad de la vuelta no pasa. |
| `fantasma_control` | La línea que une las muestras cruza todas las puertas, en orden y en el sentido de la marcha, hasta la meta (la puerta 0 otra vez en un circuito cerrado; la última en un tramo abierto). |
| `fantasma_meta` | La última muestra está a menos de 40 m de la meta. |
| `fantasma_corto` | El recorrido mide al menos el 85 % de la `longitud` del circuito. |

Dos tolerancias que conviene conocer (están en `LIMITES`, en `src/validar.js`): una puerta se da por cruzada aunque la línea pase hasta 3 m por fuera de su extremo (el juego da 6, pero a partir de 3,5 se colarían vueltas al revés donde hay calles paralelas), y la última muestra puede quedarse 5 cm antes de la línea de meta (el redondeo a milímetros).

Esto frena los tiempos inventados y los atajos, pero **no impide todas las trampas**: quien fabrique un fantasma completo y creíble lo colará. Para eso está «Mantenimiento».

### Formato del fantasma, «GCF1»

Binario, little endian. Lo codifica y decodifica `src/net/api.js` (`codificarFantasma`, `decodificarFantasma`).

```
cabecera (16 bytes)   "GCF1" · u16 versión (1) · u16 periodo en ms (100) · u32 n (muestras) · u32 tiempo de la vuelta en ms
n muestras (16 bytes) i32 x (mm) · i32 z (mm) · i16 y (cm) · i16 rumbo (rad / π · 32767)
                      i8 cabeceo (grados · 2) · i8 balanceo (grados · 2) · i8 volante (-127..127)
                      u8 marcas: bit0 freno, bit1 freno de mano, bit2 marcha atrás, bit3 derrape, bits 4-7 marcha
```

La muestra `k` es el coche en `t = k · 100 ms` desde que cruzó la línea de salida; la última cae en la meta o justo después (así la línea de las muestras cruza la meta). Lo natural son `ceil(ms / 100) + 1` muestras.

### Reto diario

`GET /api/diario` → `{ fecha: "AAAA-MM-DD", circuito, coche, id: "diario-AAAA-MM-DD" }`. Sale solo de la fecha (UTC): los circuitos rotan en el orden de `circuitos.json` (nunca se repite el del día anterior) y el coche avanza un puesto en cada vuelta a la lista, así que cada circuito acaba pasando por los cuatro coches.

Los tiempos del reto se envían a `POST /api/tiempo` con `circuito` = ese `id`, y se validan con el circuito real de ese día y con su coche. Se admiten el reto de hoy y el de ayer (para quien acaba la vuelta pasada la medianoche). Las clasificaciones (`clasificacion`, `cerca`) admiten ese `id`, y `resumen` trae el reto de hoy en `diario`.

Ojo: si cambia la lista de circuitos, cambia también qué circuito toca cada día.

## Seguridad y límites del servidor

- Solo se responde a las webs de `ORIGENES` en `wrangler.jsonc`: `*.torrecillas.cat`, `altorrecillas.github.io` y `localhost`. Añade ahí los dominios nuevos. Sin cabecera `Origin` (curl, la barra del navegador) se puede leer, pero no enviar tiempos.
- Como mucho **30 envíos aceptados por hora y por IP** (horas de reloj). De la IP solo se guarda una huella que cambia cada hora y se borra a la hora siguiente.
- Un envío ocupa como mucho 512 KB y un fantasma, 300 KB.
- El `jugador` (UUID) no sale en ninguna respuesta: en las clasificaciones solo van el nombre y el `id` de la vuelta. La clave no se guarda, solo su hash.

## Publicar

Hace falta una cuenta gratuita en [Cloudflare](https://dash.cloudflare.com/sign-up) (la misma del servidor `multijugador`). No hay que poner nada a mano en el panel de Cloudflare ni ninguna clave secreta: el Worker solo usa la base de datos D1 y las dos variables de `wrangler.jsonc` (`ORIGENES` y `DIAS_DIARIO`).

### Con un solo comando

```bash
bash server/publicar_servidor.sh             # desde la carpeta del juego
bash server/publicar_servidor.sh --prueba    # solo lo local (instalar, pruebas y tablas locales): no toca la cuenta
```

Pasa las pruebas, comprueba tu sesión de Cloudflare (si no la hay, abre el navegador), **pregunta antes de tocar la cuenta**, busca o crea la base de datos `gavacircuit` (Europa occidental), pone su id en `wrangler.jsonc`, crea las tablas, publica el Worker, comprueba que responde y que el juego apunta a su dirección (si no, se ofrece a cambiarla). Se puede repetir para publicar cambios: reutiliza la base de datos. Después, sube el juego con `bash subir_a_github.sh` para que el id quede guardado.

### Paso a paso

Lo mismo a mano, desde esta carpeta (`server/`):

```bash
npm install --no-bin-links
npm test

# 1. Autorizar Wrangler en tu cuenta (abre el navegador; solo la primera vez)
npm run login

# 2. Crear la base de datos (solo la primera vez). Imprime su "database_id".
#    Si pregunta si añade él la configuración a wrangler.jsonc, responde que no.
node node_modules/wrangler/bin/wrangler.js d1 create gavacircuit --location weur

# 3. Pegar ese id en wrangler.jsonc, en "database_id", en lugar de
#    00000000-0000-0000-0000-000000000000

# 4. Crear las tablas en Cloudflare (y cada vez que haya una migración nueva en migrations/)
node node_modules/wrangler/bin/wrangler.js d1 migrations apply gavacircuit --remote

# 5. Publicar el Worker (y cada vez que cambie el servidor o circuitos.json)
npm run deploy
```

`npm run deploy` imprime la dirección: `https://gavacircuit.TU-SUBDOMINIO.workers.dev`. Para terminar:

1. Comprueba que responde: `curl https://gavacircuit.TU-SUBDOMINIO.workers.dev/api/salud`
2. Si la dirección no es `https://gavacircuit.servidor-multijugador.workers.dev`, cámbiala en `BASE_PUBLICA`, al principio de `../src/net/api.js`.
3. Si el juego se publica en un dominio que no está en `ORIGENES`, añádelo en `wrangler.jsonc` y vuelve a publicar.

## Mantenimiento

Con `wrangler d1 execute` se puede consultar y corregir la base de datos (`--remote` para la publicada, `--local` para la de `npm run dev`):

```bash
W="node node_modules/wrangler/bin/wrangler.js d1 execute gavacircuit --remote --command"

# Los 20 mejores de un circuito, con el id de cada vuelta
$W "SELECT id, nombre, coche, ms, datetime(fecha / 1000, 'unixepoch') AS fecha, version FROM tiempos WHERE circuito = 'centre' ORDER BY ms, fecha LIMIT 20"

# Borrar una vuelta tramposa por su id
$W "UPDATE totales SET n = n - 1 WHERE (circuito, coche) IN (SELECT circuito, coche FROM tiempos WHERE id = 'ID'); DELETE FROM tiempos WHERE id = 'ID'"

# Liberar un nombre (quien lo tenía pasa a salir con el de serie)
$W "UPDATE tiempos SET nombre = 'Piloto ' || upper(substr(jugador, 1, 4)) WHERE jugador = (SELECT jugador FROM jugadores WHERE nombre = 'NOMBRE'); UPDATE jugadores SET nombre = NULL, nombre_clave = NULL WHERE nombre = 'NOMBRE'"

# Borrar todos los tiempos del jugador que hizo esa vuelta, y recontar
$W "DELETE FROM tiempos WHERE jugador = (SELECT jugador FROM tiempos WHERE id = 'ID')"
$W "DELETE FROM totales; INSERT INTO totales (circuito, coche, n) SELECT circuito, coche, COUNT(*) FROM tiempos GROUP BY circuito, coche"

# Vaciar un circuito (por ejemplo, si se ha cambiado su trazado y los tiempos ya no valen)
$W "DELETE FROM tiempos WHERE circuito = 'centre'; DELETE FROM totales WHERE circuito = 'centre'"

# Hacer sitio: quedarse solo con los fantasmas de los 100 mejores de cada circuito
$W "UPDATE tiempos SET fantasma = NULL WHERE fantasma IS NOT NULL AND (SELECT COUNT(*) FROM tiempos t WHERE t.circuito = tiempos.circuito AND (t.ms, t.fecha) < (tiempos.ms, tiempos.fecha)) >= 100"

# Cuánto ocupa cada circuito
$W "SELECT circuito, COUNT(*) AS tiempos, SUM(LENGTH(fantasma)) / 1024 AS kb FROM tiempos GROUP BY circuito"
```

La tabla `totales` lleva la cuenta de tiempos por circuito y coche para no contar filas en cada consulta; el servidor la mantiene sola, pero si se borran filas a mano hay que restarlas (como arriba) o recontar. Una fila sin fantasma sale en la clasificación con `fantasma: false`.

Cuando cambie la física del juego (`version`), los tiempos antiguos siguen ahí: decide si vaciar las clasificaciones.

## Estructura

```
src/index.js             Worker: rutas, CORS, consultas a D1 y límite de envíos
src/validar.js           Comprobaciones de un tiempo y de su fantasma (módulo puro)
src/cuentas.js           Cuentas: nombre único, códigos y unir aparatos
src/circuitos.js         Catálogo de circuitos y reto diario (módulo puro)
migrations/              Tablas de D1: tiempos, jugadores, totales, limites, codigos
test/                    Pruebas (npm test)
wrangler.jsonc           Configuración de Cloudflare: nombre, base de datos, ORIGENES
publicar_servidor.sh     Publica el servidor en Cloudflare paso a paso (--prueba: solo en local)
../src/net/api.js        Librería del juego: llamadas a la API, identidad y formato GCF1
../src/game/data/circuitos.json   Circuitos (los genera el juego; aquí solo se leen)
```
