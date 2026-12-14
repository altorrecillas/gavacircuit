# Gavá Circuit

Juego de carreras y contrarreloj por las calles reales de Gavà, en el navegador (ordenador, móvil y tableta).
Se juega en **https://gavacircuit.torrecillas.cat**.

Usa el mapa de [Gavá City](https://github.com/altorrecillas/gavacity) (la reconstrucción de Gavà en three.js), que
es un proyecto aparte: el mapa se arregla allí y este juego lo trae copiado.

## Qué tiene

- **Contrarreloj** con fantasmas (el tuyo y el récord mundial) y **carrera** contra rivales.
- **19 circuitos por los barrios de Gavà**, con el nombre de los barrios por los que pasan y sobre sus calles reales,
  en tres tipos. Los **circuitos** son vueltas largas que unen barrios vecinos (de un minuto y cuarto a tres minutos
  por vuelta), los **tramos** van de un punto a otro y los **sprints** son la vuelta corta de un solo barrio:

  | Circuito | Por dónde va | Largo | Dificultad |
  |---|---|---|---|
  | Les Colomeres – Can Pere Bori | Sant Lluís, Joan Carles I, avenida de l'Eramprunyà entera y plaza de Catalunya | 2,00 km | fácil |
  | Can Tintorer – Can Tries | calle de la Riera hasta las calles de los ríos, Can Tries y rambla de Pompeu Fabra | 2,47 km | media |
  | Les Bòbiles – Diagonal | avenida de les Bòbiles, Sant Lluís, avenida Diagonal, calle del Centre y Sant Pere | 1,96 km | media |
  | Ausiàs March – Àngela Roca | Joan Carles I, Lluís Borrassà, Àngela Roca y la carretera de Santa Creu de Calafell | 2,19 km | media |
  | Gavà Mar | avenida de Europa y calle de los Tellinaires | 2,55 km | media |
  | Gran Premi de Gavà | la vuelta a la ciudad: Joan Carles I, Eramprunyà, rambla de Pompeu Fabra, la Riera y la carretera | 4,72 km | media |
  | Centre – La Barceloneta | Generalitat, Sant Joan, calle del Centre, la Rambla, la Riera, la Barceloneta y la carretera | 2,49 km | difícil |
  | Ca n'Espinós | carretera de Begues, calle Principal y camino de Ca n'Espinós | 3,90 km | difícil |

  | Tramo | Por dónde va | Largo | Dificultad |
  |---|---|---|---|
  | Avinguda del Mar | de la ciudad a la playa: Bertran i Güell, bajo la autopista, la avenida del Mar recta entre campos y el puente sobre la autovía | 3,54 km | media |
  | Bruguers | de la ciudad a la montaña: calle de l'Argila y subida por la carretera de Begues | 2,09 km | difícil |

  | Sprint | Por dónde va | Largo | Dificultad |
  |---|---|---|---|
  | Can Tintorer | calle de la Riera de Sant Llorenç, Pep Ventura y rambla de Pompeu Fabra | 1,19 km | fácil |
  | Les Bòbiles | Sant Lluís, Joan Carles I y avenida de les Bòbiles | 1,05 km | fácil |
  | Ausiàs March | Joan Carles I, Joanot Martorell y Lluís Borrassà | 0,98 km | fácil |
  | La Barceloneta | la Riera, carretera de Santa Creu de Calafell y avenida del Mas Sellarès | 0,53 km | fácil |
  | Àngela Roca | Àngela Roca, Apel·les Mestres, Riera de les Parets y la carretera | 0,81 km | media |
  | Diagonal | avenida Diagonal, General Moragues, Sant Pere y Montflorit | 1,11 km | media |
  | Les Colomeres | Sant Lluís, Colomeres, Pi i Margall, Treball y Sant Martí | 1,08 km | media |
  | Can Tries | calle de la Riera, las calles de los ríos y Can Tries | 1,41 km | media |
  | Centre | la Rambla, la carretera, Moreres, Artur Costa, plaza de la Iglesia y calle del Centre | 1,59 km | difícil |

  Se definen en `tools/circuitos/definiciones.mjs` (tipo, puntos de paso sobre el mapa y el orden del menú) y
  `tools/circuitos/construye.mjs` genera de ahí `src/game/data/pistas/*.json` y el índice
  `src/game/data/circuitos.json`, que también lee el servidor. Un punto de paso con radio 0 pasa justo por un nudo
  (para elegir una de las dos calzadas de una avenida) y la lista `ENLACES` une a mano los trozos de calle que el mapa
  deja sin tocarse (puentes, huecos de pocos metros). Herramientas para trazar, todas en `tools/circuitos/`:
  `barrios.mjs` (plano con los barrios y los circuitos encima), `calles.mjs` (calles de una zona), `calzadas.mjs`
  (cada trozo de una calle con su rumbo, ancho y nudos), `cortes.mjs` (dónde se corta una calle y qué enlace hace
  falta), `ruta.mjs` (ruta entre dos puntos, tramo a tramo), `estrechos.mjs` (dónde le queda poco ancho a un circuito)
  y `lupa.mjs` (plano de detalle: suelo, obstáculos, eje y vallas).
  **La Sentiu no tiene circuito todavía**: el barrio queda fuera del mapa (acaba 400 m antes) y su carretera cruza una
  zona sin detalle, sin calzada ni arbolado dibujados; hay que ampliar antes el mapa base. Tampoco Mas Bruguers (a
  Bruguers llega la subida); Can Serra Balet, Santa Teresa y Can Ribes solo figuran como barrio en OpenStreetMap.
- **4 coches** inventados, sin marcas: Urbano Uno (utilitario negro de cristales tintados), Rambla GT, Garraf RS y Marina
  Hyper. Cada uno se modela en Blender con un motor propio de superficies (`tools/blender/rc_body.py`, `rc_trim.py`,
  `rc_parts.py` y un módulo `rc_<coche>.py` por coche) y lleva dos niveles de detalle.
- **Vista interior** (quinta cámara): se conduce desde los ojos del piloto, dentro de un habitáculo modelado para cada
  coche sobre su propia carrocería (el techo, los pilares y los marcos de los cristales salen de la piel del coche, así
  que lo que se ve por las ventanas es exactamente lo que deja ver el coche por fuera). El volante gira con la
  dirección, las agujas y las pantallas marcan velocidad, vueltas, marcha y tiempos de verdad, el retrovisor enseña lo
  que viene detrás y el sol entra por los cristales y se mueve por el salpicadero. Cada coche tiene el suyo: relojes
  centrales y fila de interruptores en el Urbano Uno, dos relojes en sus tubos y consola de cuero en el Rambla GT, jaula
  antivuelco, baquets y cuadro digital en el Garraf RS, y un solo asiento en el centro con volante de competición en el
  Marina Hyper.
- **Flechas en las curvas** (Ajustes › Juego, encendidas por defecto): para saber por dónde va la pista sin
  aprendérsela. Desde un poco antes del punto de frenada de cada curva, dos líneas de luz en el suelo, a los lados del
  coche, se doblan con la calle hacia donde gira y llevan cheurones que corren hacia delante (desde el punto de frenada
  corren el doble de deprisa y brillan más). En el borde de fuera de cada curva hay paneles de cheurones en alto, sobre
  dos postes y detrás de las vallas, de cara a quien llega: se ven por encima del coche desde lejos y se encienden uno
  tras otro hacia el lado del giro. El color dice cuánto hay que frenar, con la trazada ideal del coche que se lleva
  (`game/driver.js`): **amarillo** casi no hace falta (menos de 25 m de frenada a fondo desde la velocidad a la que se
  llega), **ámbar** hay que frenar (25–75 m) y **rojo** hay que frenar fuerte (más de 75 m). Solo se encienden las curvas
  de los próximos 230 m; los paneles se apagan pasada la mitad de su curva (a la salida ya miran a la siguiente) y son
  sólidos como el resto del mapa (apagando la ayuda desaparecen también de las colisiones). Todo es una malla de líneas,
  una de caras y una de cajas por circuito, animadas en el shader (`src/game/flechas.js`).
- Nitro, rebufo y **derrapes de verdad**. En Ajustes › Juego › **Conducción** se elige cómo:
  - **Derrape** (por defecto): un toque de freno con el volante girado cruza el coche, y se aguanta cruzado con el gas
    y el volante; contravolantea solo lo justo para no trompear y, al soltar el volante, se endereza. Encadena curvas
    a un lado y a otro, y en el HUD sale el cartel **Derrape** con los metros que se llevan cruzados.
  - **Agarre**: el freno solo frena; se derrapa únicamente con el freno de mano (el botón «Derrape» en el móvil).

  El coche gira más que antes: los neumáticos agarran más a poca velocidad (hasta un 42 % en las curvas lentas,
  `GRIP`/`gripK` en `src/game/vehicle.js`) y el volante llega más lejos y más deprisa; los rivales lo saben y frenan
  y trazan con ese agarre (salvo en los pasos estrechos y en los cambios de rasante, donde van con margen).
- **Sonido de motor por explosiones**: no hay grabaciones; cada motor se sintetiza en un AudioWorklet
  (`src/game/audio/motorWorklet.js`) explosión a explosión, con el orden de encendido y los colectores de cada uno:
  cuatro cilindros turbo con el escape abierto (Urbano Uno), V8 de cigüeñal cruzado con sus dos bancadas (Rambla GT),
  cinco cilindros 1-2-4-5-3 turbo (Garraf RS) y V10 (Marina Hyper). Ruge al pisar a fondo, petardea al soltar, da un
  golpe de gas al reducir, corta de verdad en la línea roja y suena áspero, no a pitido. El chirrido de los neumáticos
  cambia a lo largo de un derrape largo (la goma va a tirones y, cuanto más cruzado, más ruge). Si el navegador no
  tiene AudioWorklet, el motor de antes (osciladores) suena en su lugar.
- **Clasificaciones mundiales** por circuito con el fantasma de cada vuelta, reto diario y **salas en línea**.
- Teclado, mando y controles táctiles.
- **En el móvil y como aplicación**: se instala desde el navegador (botón «Instalar» del menú), se abre a pantalla
  completa, arranca al momento y funciona sin conexión.

### Controles (teclado)

| Acción | Teclas |
|---|---|
| Acelerar / frenar | W / S o flechas arriba / abajo |
| Girar | A / D o flechas izquierda / derecha |
| Derrape (freno de mano) | Espacio (con «Conducción: Derrape», también un toque de freno con el volante girado) |
| Nitro | Mayúsculas izquierda o N |
| Volver a la pista | R |
| Cambiar de cámara / mirar atrás | C / B |
| Girar la cabeza (vista interior) | Q / E, o la palanca derecha del mando |
| Claxon | H |
| Pausa | Esc o P |

## En el móvil y como aplicación

**Móvil y tableta.** El juego se juega en horizontal (en vertical pide girar el dispositivo). En una pantalla táctil:

- La imagen 3D se dibuja con la nitidez de la pantalla: cada nivel de calidad tiene un presupuesto de píxeles y un móvil
  de 844×390 (×3) dibuja a 1677×775 en calidad media, no a 844×390 (es del mapa: `pixelRatioCap` en
  `src/core/quality.js`). Si el teléfono no llega, la resolución dinámica baja sola.
- **Fluido de la carga al menú.** La portada sale con la ciudad ya hecha y subida a la gráfica alrededor del dron y
  con los fotogramas ya regulares; detrás de la pantalla de carga se dejan hechos también el sonido (en pausa hasta el
  primer toque, que solo tiene que reanudarlo: suena a los ~0,13 s del toque y no al segundo), el coche del menú con
  sus materiales en la gráfica y el menú principal. Las imágenes grandes del suelo se descomprimen fuera del hilo
  principal, los sombreadores se compilan antes del primer fotograma (en paralelo donde el navegador lo permite) y la
  construcción del mundo deja dibujar la barra de carga entre paso y paso. Fuera de la carrera la resolución dinámica
  no sube y solo baja por debajo de unos 25 fps (cada cambio es un tirón); del mapa: las mallas nuevas se enseñan unas
  pocas por fotograma y la exposición automática lee la imagen sin parar la gráfica.
- La interfaz crece: letra mayor en teléfonos (ningún rótulo por debajo de 9 px), botones y filas de 40 px como
  mínimo para el dedo, pantallas de circuito, coche, sala y clasificaciones recolocadas para 360–430 px de alto.
- El primer toque pone el juego a pantalla completa y apaisado (se cambia en Ajustes › Imagen › Pantalla completa) y,
  mientras se corre, la pantalla no se apaga.
- Mandos táctiles con acelerador automático y giro inclinando el teléfono opcionales (Ajustes › Mandos).
- **Sin pantallazos negros.** Cambiar el tamaño del lienzo 3D lo borra, y en el móvil pasa a menudo: la resolución
  dinámica sube o baja un escalón, se gira el teléfono o se esconde la barra del navegador. Antes se cambiaba al
  momento (después de dibujar) y la pantalla se quedaba en negro hasta el fotograma siguiente, que tardaba porque
  hay que rehacer los búferes de posproceso; ahora el tamaño se cambia solo al empezar un fotograma, justo antes de
  dibujarlo. Si el teléfono se queda sin memoria gráfica y el navegador quita el contexto WebGL, la carrera se pone en
  pausa con el aviso «Recuperando la imagen…» y sigue sola al volver; al ponerlo en vertical, también pausa.
  En pantallas táctiles de alta densidad el antialiasing usa 2 muestras en vez de 4 (menos memoria y menos trabajo).

**Instalar.** En el menú principal, junto a la versión, sale el botón **Instalar** cuando el navegador lo permite
(Chrome, Edge, Samsung Internet; en ordenador también). En iPhone y iPad el botón explica el camino de Safari:
Compartir → «Añadir a pantalla de inicio». Instalado, el juego tiene su icono, se abre sin barras y apaisado.

**Sin conexión y arranque rápido.** `sw.js` (un service worker) guarda al instalarse la página y todo el código
(122 ficheros, 4 MB) y, sobre la marcha, cada fichero del mapa, de los coches y del sonido que se va pidiendo (unos
60 MB que no se vuelven a bajar) y las teselas de ortofoto vistas (260 como mucho). La segunda vez el juego abre en un
par de segundos, también sin red; lo único que necesita conexión son las clasificaciones y las salas en línea. Solo
guarda un fichero si su contenido es exactamente el de esa versión (compara su huella), así que nunca mezcla dos
versiones.

**Versión y actualizaciones.** La versión (`VERSION` en `src/game/config.js`, ahora **0.10.0**) se ve pequeña en la
esquina inferior izquierda del menú, en la portada y en los créditos. Al abrir el juego (y al volver a él) se pregunta
si hay una versión nueva; si la hay se descarga sola —solo los ficheros que han cambiado— y en el menú aparece el
botón **Actualizar**, que pasa a ella. Nunca cambia de versión a mitad de una carrera.

| Fichero | Qué es |
|---|---|
| `manifest.webmanifest` | Nombre, iconos, colores y modo de apertura de la aplicación |
| `assets/pwa/` | Iconos (monograma GC del logotipo). Se dibujan con `node tools/pwa/iconos.mjs` |
| `sw.js` | El service worker. **Generado**: no se edita a mano |
| `tools/pwa/construye.mjs` | Genera `sw.js` con la versión y la huella de cada fichero del juego |
| `src/game/pwa.js` | Instalar, actualizar, pantalla completa y pantalla encendida, del lado del juego |

En local el service worker no se registra (para no servir código viejo mientras se programa); se prueba añadiendo
`?sw=1` a la dirección.

## Carpetas

| Carpeta | Qué es |
|---|---|
| `src/game`, `src/ui`, `src/net`, `src/main.js` | El juego: física, circuitos, rivales, fantasmas, efectos, menús, sonido y red |
| `src/core`, `src/world`, `src/render`, `vendor`, `assets/map`, `assets/landmarks` | **El mapa, copiado de Gavá City. No se edita aquí** (ver más abajo) |
| `assets/models/racecars.glb` | Los coches del juego (se generan con `tools/blender`) |
| `assets/models/racecars_int.glb` | Los habitáculos de la vista interior (`tools/blender/build_interiors.py`) |
| `server/` | Servidor de clasificaciones y fantasmas (Cloudflare Worker + D1). Tiene su propio README |
| `tools/` | Herramientas: servidor local, circuitos, pruebas, Blender, sonido |

## El mapa viene de Gavá City

Todo lo que es del mapa (calles, edificios, colisiones, terreno, cielo) se arregla en el proyecto del mapa, para que
lo tengan todos los juegos que salgan de él. Para traer la última versión, con la carpeta de Gavá City al lado de esta
(`../GavaNite`):

```bash
bash tools/sync_mapa.sh
```

Copia el motor del mundo y los datos del mapa y apunta la versión en `MAPA_VERSION.txt`. Sustituye por completo
`src/core`, `src/world`, `src/render`, `vendor`, `assets/map`, `assets/landmarks` y los modelos del mapa: cualquier
cambio hecho a mano en esas carpetas se pierde.

Dos capacidades del mapa que el juego usa para la avenida del Mar:

- **Cruces con puentes abiertos** (`src/world/crossings.js`): el mapa dibuja los puentes a ras de suelo, así que los
  quitamiedos de la autopista caían atravesados en la avenida que pasa por debajo y la cerraban. Al cargar se cortan
  los muros y barreras que cruzan cualquiera de las dos calzadas en los 302 cruces con puentes del mapa.
- **Tableros de puente** (`src/world/bridges.js` y `bridgeMeshes.js`): el relieve tiene un hueco bajo cada puente (la
  avenida del Mar sobre la autovía de Castelldefels era un agujero de 6,5 m). Cada pista marca los puentes por los que
  pasa (`decks.along`) y su tablero pasa a ser suelo, con pretiles que chocan y su losa dibujada; el viaducto que cruza
  por encima de la pista se queda arriba.

La ortofoto de 10 cm (1,8 GB) no se copia: en local la sirve `tools/dev_server.mjs` desde la carpeta del mapa y, ya
publicado, el juego la lee de `https://gavacity.torrecillas.cat`.

## Probar en local

```bash
node tools/dev_server.mjs 8140
```

y abrir `http://localhost:8140`. Para las clasificaciones en local, en otra terminal: `cd server && npm install && npm run dev`.

Pruebas sin navegador (física, vueltas de los rivales, carreras completas y validación del servidor):

```bash
node --import ./tools/test/three-hook.mjs tools/test/vuelta.mjs centre todos 1
```

```bash
node --import ./tools/test/three-hook.mjs tools/test/carrera.mjs bruguers garraf 5
```

`vuelta.mjs todos todos 2` da dos vueltas a cada circuito con cada coche (unos minutos) y es la prueba de
referencia del piloto automático: no debe fallar ninguna. Con `DONDE=1` dice dónde golpea cada coche (y `carrera.mjs`,
dónde se recoloca cada uno). Cuando un coche se sale, `tools/test/traza.mjs` y
`tools/test/traza_fina.mjs` enseñan los segundos anteriores (mandos, guiñada, carga y deslizamiento de cada eje), y
`tools/test/lento.mjs <circuito> <coche>` dice dónde se queda parado y qué controles cruza por fuera de su ancho (una
vuelta el doble de larga en `vuelta.mjs` es un control que no contó).
`tools/test/flujo.mjs` recorre los menús de verdad con teclado en un navegador sin ventana (portada → circuito →
coche → carrera → pausa) y guarda una captura de cada pantalla.
`tools/test/movil.mjs [movil|movil-pequeno|movil-ancho|movil-vertical|tableta|tableta-vertical]` hace ese mismo
recorrido **tocando la pantalla** en un teléfono o una tableta emulados (pisa el acelerador táctil 5 s) y revisa cada
pantalla: nada fuera, botones de 40 px, letra de 9 px (`PANTALLAS=1` añade ajustes, clasificaciones y créditos).
`tools/ui_capturas.mjs --tam=844x390,667x375,1024x768t,1920x1080` saca las 41 pantallas de la interfaz con datos de
muestra a cada tamaño y avisa de textos cortados, solapes y elementos fuera (`--teclado` recorre además todo con
teclado y mando).
`tools/test/fluidez.mjs [freno=4] [calidad=medium]` mide la fluidez en un teléfono emulado con el procesador frenado:
ritmo de fotogramas y saltos de la carga, la portada, el toque y el menú, tareas largas, qué parte del bucle cuesta,
los escalones de la resolución dinámica y cuánto tarda en sonar desde el toque (con el sonido en pausa hasta el gesto,
como en un móvil). `TRAZA=1` lista cada salto y cada tarea larga, `SEG=20` alarga la portada medida.
`CIRCUITO=centre tools/test/flechas.mjs [curvas=3] [primera=0]` dice qué curvas encuentra la ayuda de curvas en un
circuito (lado, ángulo, radio, velocidad de llegada y de paso, metros de frenada y color) y saca capturas desde la
cámara de juego a 70, 40 y 15 m de cada curva y a su entrada (`MOVIL=1` en un teléfono, `SIN=1` con la ayuda apagada,
`HORA=`, `CAM=`); avisa de los paneles que no caben. `tools/test/flechas_coste.mjs` cuenta lo que cuesta dibujarla
(llamadas de dibujo y triángulos de un fotograma con la ayuda encendida y apagada) y crearla.
`tools/test/negro.mjs [calidad]` busca fotogramas en negro en un teléfono emulado: en carrera, con la resolución
dinámica cambiando de escalón, girando el teléfono, al perder y recuperar el contexto WebGL.
`node --import ./tools/test/three-hook.mjs tools/test/derrape.mjs [coche|todos]` prueba el derrape en llano: curvas de
90° a 60, 90, 120 y 160 km/h sin derrapar, con freno y volante y con freno de mano (que no trompee, que se enderece,
que derrapando se gire más cerrado que con agarre) y un derrape sostenido de 4 s.
`node tools/audio_pruebas/pruebas.mjs --puerto=8140` pasa las pruebas del sonido (nivel, tono, textura, chirrido,
mezcla con la música, coste y compatibilidad) con el juego servido en ese puerto, y deja WAV para escuchar en
`tools/audio_pruebas/wav/`.
`tools/test/pwa.mjs` comprueba la aplicación instalable de verdad: manifiesto e iconos, que el navegador la dé por
instalable, que el service worker guarde el juego, que abra sin red y que una versión nueva espere y entre con el
botón «Actualizar».

### La vista interior

`src/game/cabina.js` monta el habitáculo del coche que se conduce: materiales (cuero, tela, moqueta y aluminio
cepillado dibujados en lienzos), esferas y pantallas pintadas en vivo, volante y agujas, una sombra del sol propia en el
espacio del coche (la del mundo no tiene resolución para un salpicadero) y el retrovisor. La luz ambiente de cada
rincón viene horneada en los vértices desde Blender (cuánto cielo ve y lo que rebota dentro). Desde dentro el fotómetro
mide por el parabrisas (`autoExp.window`, en el mapa base), para que la calle no se queme, y el motor y la calle se oyen
a través de la carrocería, con menos agudos (`audio.cabina()`). En calidad alta y ultra el retrovisor es de verdad (la
escena vista desde el ojo reflejado en el espejo); en las demás refleja el entorno. Lo que cada coche trae en su
cabina va en los `extras` del modelo: el ojo, el volante, las agujas, las pantallas, el espejo y, si hace falta, su
ventana de fotómetro (`meter`), cuánta luz ambiente necesita (`light`: los habitáculos todo negros, más) y una cámara
de cola para mirar atrás (`rear_cam`: el Marina lleva el asiento en el centro y por dentro no se ve nada).
`tools/test/cabina_luz.mjs` compara la luz de la cabina entre calidades y variantes. El desenfoque de velocidad no
estira la cabina ni la carrocería propia: sus materiales escriben 0 en el canal alfa de la imagen y el paso final
(`post.js`) lo usa de máscara.

Los habitáculos se construyen en Blender con `tools/blender/rc_interior.py` (asientos, salpicaderos, volantes, relojes,
puertas, jaula) y la función `interior()` del módulo de cada coche, a partir de la marca `# cockpit`:

```bash
bash tools/blender/int.sh rambla "driver,ahead,dash,back"
```

enseña el habitáculo de un coche desde el asiento (hoja en `tools/blender/cache/it/int_<coche>.jpg`; con `--open`, sin
techo y en arcilla), y

```bash
blender -b --factory-startup -P tools/blender/build_interiors.py -- --lod 1 --out assets/models/racecars_int.glb
```

los exporta todos con su luz horneada (el Blender 5.3 de `GavaNite/tools/blender-5.3.0`). En el juego,

```bash
node tools/test/cabina.mjs marina cantintorer prueba
```

da una vuelta en vista interior con el coche y el circuito que se le digan y guarda ocho capturas (salida, en marcha,
mirando a los lados, atrás, fuera y dentro otra vez) y una hoja con todas en `tools/test/capturas/`.

Los coches frenan con ABS y reparto de frenada, y las ruedas leen el terreno suavizado (`ground.roll` del mapa): el
terreno real viene en triángulos de 4 m y cada pliegue era un bote a 160 km/h. `tools/circuitos/construye.mjs` mide el
ancho libre con cinco cortes por punto del eje, para que la línea de los rivales esquive los salientes de acera cortos.

## Publicar

- **La web**: `bash subir_a_github.sh` sube esta carpeta a `altorrecillas/gavacircuit`; GitHub Pages la sirve en el
  dominio del fichero `CNAME`.
- **Antes de cada subida, `sw.js` al día**: `node tools/pwa/construye.mjs`. Si cambia cualquier fichero del juego y
  `sw.js` no, quien lo tenga instalado seguirá con la versión anterior. `node tools/pwa/construye.mjs --gancho` deja
  un gancho de git (`.git/hooks/pre-commit`, no se sube) que lo regenera solo en cada commit, y `--comprueba` dice si
  está al día.
- **Cambiar la versión**: `node tools/pwa/construye.mjs --version 0.9.1` (la escribe en `src/game/config.js` y en
  `sw.js`). Parche para arreglos, el número del medio para novedades; la 1.0.0 será con las clasificaciones en línea
  publicadas.
- **El servidor**: pasos en `server/README.md`. Hay que volver a publicarlo cada vez que cambien los circuitos o la
  comprobación de vueltas.

## Créditos y licencias de los datos

- Ortofoto, relieve y cartografía: **Institut Cartogràfic i Geològic de Catalunya (ICGC)**, CC BY 4.0.
- Calles y edificios: **© colaboradores de OpenStreetMap**, ODbL.
- Motor gráfico: [three.js](https://threejs.org), licencia MIT.
- Coches, sonido y música: hechos para este juego.
