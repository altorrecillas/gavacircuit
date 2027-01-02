# Gavá Circuit

Juego de carreras y contrarreloj por las calles reales de Gavà, en el navegador (ordenador, móvil y tableta).
Se juega en **https://gavacircuit.torrecillas.cat**.

Usa el mapa de [Gavá City](https://github.com/altorrecillas/gavacity) (la reconstrucción de Gavà en three.js), que
es un proyecto aparte: el mapa se arregla allí y este juego lo trae copiado.

## Qué tiene

- **Contrarreloj** con fantasmas (el tuyo y el récord mundial) y **carrera** contra rivales.
- **22 circuitos por los barrios de Gavà**, con el nombre de los barrios por los que pasan y sobre sus calles reales,
  en tres tipos. Los **circuitos** son vueltas largas que unen barrios vecinos (de un minuto y cuarto a tres minutos
  por vuelta), los **tramos** van de un punto a otro y los **sprints** son la vuelta corta de un solo barrio. Para
  elegir se va en dos pasos: primero el sitio (doce: once barrios o zonas y el Gran Premi) y, dentro, cuál de sus
  recorridos, con una tarjeta que dice qué es cada tipo (`src/game/zonas.js`; uno que une dos barrios está en los dos).
  Donde solo hay uno, o solo valen los de un tipo (Punta a punta), no hay segundo paso:

  | Circuito | Por dónde va | Largo | Dificultad |
  |---|---|---|---|
  | Les Colomeres – Can Pere Bori | Sant Lluís, Joan Carles I, avenida de l'Eramprunyà entera y plaza de Catalunya | 2,02 km | fácil |
  | Can Tintorer – Can Tries | calle de la Riera hasta las calles de los ríos, Can Tries y rambla de Pompeu Fabra | 2,50 km | media |
  | Les Bòbiles – Diagonal | avenida de les Bòbiles, Sant Lluís, avenida Diagonal, calle del Centre y Sant Pere | 1,97 km | media |
  | Ausiàs March – Àngela Roca | Joan Carles I, Lluís Borrassà, Àngela Roca y la carretera de Santa Creu de Calafell | 2,21 km | media |
  | Gavà Mar | avenida de Europa y calle de los Tellinaires | 2,56 km | media |
  | Gran Premi de Gavà | la vuelta a la ciudad: Joan Carles I, Eramprunyà, rambla de Pompeu Fabra, la Riera y la carretera | 4,72 km | media |
  | Centre – La Barceloneta | Generalitat, Sant Joan, calle del Centre, la Rambla, la Riera, la Barceloneta y la carretera | 2,51 km | difícil |
  | Ca n'Espinós | carretera de Begues, calle Principal y camino de Ca n'Espinós | 3,92 km | difícil |

  | Tramo | Por dónde va | Largo | Dificultad |
  |---|---|---|---|
  | Avinguda del Mar | de la ciudad a la playa: Bertran i Güell, bajo la autopista, la avenida del Mar recta entre campos y el puente sobre la autovía | 3,55 km | media |
  | Bruguers | de la ciudad a la montaña: calle de l'Argila y subida por la carretera de Begues | 2,10 km | difícil |
  | La Barceloneta – Les Bòbiles | por las carreteras del sur: carretera de Santa Creu de Calafell, rotonda de los Joncs, carretera d'Enllaç, Vuit de Març, Joan Carles I, Bòbiles y l'Argila | 3,12 km | fácil |
  | Can Tries – La Barceloneta | la riera de punta a punta: Can Tries, las calles de los ríos, la Riera de Sant Llorenç, la rambla de Pompeu Fabra y la avenida de la Riera | 3,13 km | media |
  | Ca n'Espinós – Centre | de la montaña al casco antiguo: calle Principal, camino de Ca n'Espinós, Sant Lluís, avenida Diagonal y calle del Centre | 3,04 km | difícil |

  | Sprint | Por dónde va | Largo | Dificultad |
  |---|---|---|---|
  | Can Tintorer | calle de la Riera de Sant Llorenç, Pep Ventura y rambla de Pompeu Fabra | 1,20 km | fácil |
  | Les Bòbiles | Sant Lluís, Joan Carles I y avenida de les Bòbiles | 1,06 km | fácil |
  | Ausiàs March | Joan Carles I, Joanot Martorell y Lluís Borrassà | 0,98 km | fácil |
  | La Barceloneta | la Riera, carretera de Santa Creu de Calafell y avenida del Mas Sellarès | 0,52 km | fácil |
  | Àngela Roca | Àngela Roca, Apel·les Mestres, Riera de les Parets y la carretera | 0,82 km | media |
  | Diagonal | avenida Diagonal, General Moragues, Sant Pere y Montflorit | 1,12 km | media |
  | Les Colomeres | Sant Lluís, Colomeres, Pi i Margall, Treball y Sant Martí | 1,09 km | media |
  | Can Tries | calle de la Riera, las calles de los ríos y Can Tries | 1,42 km | media |
  | Centre | la Rambla, la carretera, Moreres, Artur Costa, plaza de la Iglesia y calle del Centre | 1,60 km | difícil |

  Se definen en `tools/circuitos/definiciones.mjs` (tipo, puntos de paso sobre el mapa y el orden del menú) y
  `tools/circuitos/construye.mjs` genera de ahí `src/game/data/pistas/*.json` y el índice
  `src/game/data/circuitos.json`, que también lee el servidor. Un punto de paso con radio 0 pasa justo por un nudo
  (para elegir una de las dos calzadas de una avenida) y la lista `ENLACES` une a mano los trozos de calle que el mapa
  deja sin tocarse (puentes, huecos de pocos metros). Herramientas para trazar, todas en `tools/circuitos/`:
  `barrios.mjs` (plano con los barrios y los circuitos encima), `calles.mjs` (calles de una zona), `calzadas.mjs`
  (cada trozo de una calle con su rumbo, ancho y nudos), `cortes.mjs` (dónde se corta una calle y qué enlace hace
  falta), `ruta.mjs` (ruta entre dos puntos, tramo a tramo), `estrechos.mjs` (dónde le queda poco ancho a un circuito),
  `lupa.mjs` (plano de detalle: suelo, obstáculos, eje y vallas) y `revisa.mjs [circuito|todos]` (auditoría del
  recorrido contra el mapa: eje sobre acera o fuera de la calzada, lenguas de acera que se meten en la pista, pasos de
  menos de 2 m libres y objetos fijos dentro del carril, con sus coordenadas para mirarlos con la lupa).
  **Las vallas** rojas y blancas que cierran las calles las pone `vallas.mjs` (lo llama `construye.mjs`; con
  `--solo-vallas` las recalcula sin tocar nada más). Van en la boca de cada calle, donde la pondría quien organiza la
  carrera: pasada la curva de los bordillos y a 1,5 m o más de la línea de la acera por la que se corre, tres metros
  más adentro si hay sitio, de fachada a fachada y dejando hueco a árboles, postes y coches aparcados. Hasta la 0.26
  iban en el primer sitio que quedaba fuera del pasillo de carrera, que es más estrecho que la calzada que se ve: en
  los cruces quedaban encima del asfalto y las de dos calles de la misma esquina se cortaban en X (40 parejas; 102
  vallas a menos de 1,5 m del pasillo).
  Cuando todas las calles tienen la suya, el generador suelta un coche por el circuito entero (`fugas.mjs`: inunda el mapa
  desde el eje con los choques y las alturas del juego) y cierra cada calzada por la que aún se pueda ir: el otro lado de
  una avenida con mediana, una rotonda que la red dibuja a medias, una isleta. De 160 salidas abiertas en los 22 circuitos
  se pasa a ninguna; por las aceras, las plazas y los descampados se sigue pudiendo salir. `tools/test/vallas.mjs` lo
  comprueba en diez segundos: ninguna salida por la calzada, ninguna valla en X, ninguna cruza la pista ni se acerca a
  menos de 1,5 m (con `HOJA=<carpeta>` dibuja un plano de cada una). En las cuestas, la valla choca desde lo más bajo de su
  suelo hasta lo más alto (`tramoDeValla`, en `src/game/track.js`): con la altura de su centro, una de 25 m se atravesaba
  por la punta de arriba.
  Al regenerar, `construye.mjs` **conserva los puntos de control ya publicados** (los que siguen cayendo sobre el
  recorrido nuevo se quedan donde estaban, y la cuenta de controles no cambia aunque la pista mida unos metros más o
  menos), para que las vueltas y los fantasmas de la clasificación sigan valiendo cuando el mapa base mueve un bordillo.
  **El eje guarda holgura con los bordillos**: una vez alisado, cada punto que queda a menos de dos metros de una
  acera (medio coche, su margen y lo que el piloto se desvía) se aparta de ella hacia donde hay sitio, hasta el centro
  si la calle es estrecha. La distancia se mide en cinco cortes por punto, porque la punta de una acera cabe entera
  entre dos puntos del eje; el desplazamiento llega entero a esa punta y se reparte con una rampa tanto más larga
  cuanto más pide (un metro en 15 m), para no hacer una chicane en una recta, y lo que no llega a 30 cm se ignora (en
  una calle estrecha es el diente de sierra del bordillo y hacía culebrear el eje). Antes el suavizado dejaba el eje
  pegado al bordillo en el vértice de las curvas y el coche, que mide casi dos metros de ancho, lo pisaba a toda
  velocidad y saltaba: en la rotonda de Gavà Mar los coches del piloto automático perdían el control y se iban contra
  los árboles de fuera. Solo cuenta la acera, que es la que tiene escalón: el borde del asfalto de una carretera de
  montaña se sigue pudiendo pisar (probado: guardar distancia también ahí sube los golpes de Ca n'Espinós de 10 a 52).
  **El piloto automático apunta más afuera en las curvas lentas** (`src/game/driver.js`): persiguiendo un punto por
  delante ataja la curva por dentro (un metro en una de 12 m de radio a 57 km/h); ahora apunta esa distancia más
  afuera donde la pista deja sitio, entera hasta 94 km/h y nada desde 137 (a 240 km/h, abrirse medio metro en un
  quiebro le hacía perder la trasera al frenar). **Y en las horquillas frena antes**: donde la trazada gira con menos
  de 5,5 m de radio lleva ya la velocidad de paso 5 m antes del vértice; frenando hasta él con el volante a tope el
  coche no giraba, se abría dos metros y se comía el árbol de la salida (la rambla de Maria Casas en Centre – La
  Barceloneta). Los dos ajustes son para las pistas de circuito, con su eje liso y su pasillo medido (opción
  `circuito` del piloto, activada por defecto); el piloto de pruebas de Gavà abierta (`src/game/libre/piloto.js`), que
  va por el carril de cada calle, conduce como antes: con ellos no acababa la ruta «De la plaça al mar»
  (`tools/test/libre_logica.mjs`).
  Todo junto y con las jardineras nuevas del mapa, medido con las 88 vueltas de prueba (22 circuitos × 4 coches,
  `tools/test/compara_vueltas.mjs`): los golpes bajan de 95 a 31, los fuertes de 41 a 6 y el tiempo fuera del asfalto
  de 340 a 87 s, a cambio de cuatro décimas más por vuelta de media (ya no se ataja por las aceras); 18 de los 22
  circuitos quedan sin un solo golpe y Gavà Mar pasa de 19 a ninguno y es 4 s más rápido. Los que quedan están en la
  montaña (Bruguers y Ca n'Espinós, árboles y biondas al borde del asfalto) y en el casco antiguo.
  Después, el mapa base allanó el suelo bajo las calzadas (el relieve de fuera del LiDAR venía en metros enteros y la
  subida de Begues era una escalera con un badén cada 20 m que hacía despegar los coches). Con las mismas 88 vueltas:
  golpes 31 → 25, fuertes 6 → 4, una décima más rápido por vuelta de media (−0,31 s) y fuera del asfalto 87 → 94 s.
  Bruguers pasa de 9 golpes (2 fuertes) a ninguno; Ca n'Espinós ya no choca en la subida de Begues pero sigue con 9
  (sus tramos estrechos con talud al borde, ahora en otros sitios) y 6 s más fuera del asfalto; con el coche Marina,
  Àngela Roca roza 4 veces una valla en la curva cerrada de (−1134, −1170), a menos de 5 m/s.
  `tools/circuitos/compara_ritmo.mjs <carpeta de pistas de antes>` dice en qué tramos prevé el piloto correr menos que
  antes, para ver si un cambio ha metido una curva donde había una recta.
  **La Sentiu no tiene circuito todavía**: el barrio queda fuera del mapa (acaba 400 m antes) y su carretera cruza una
  zona sin detalle, sin calzada ni arbolado dibujados; hay que ampliar antes el mapa base. Tampoco Mas Bruguers (a
  Bruguers llega la subida); Can Serra Balet, Santa Teresa y Can Ribes solo figuran como barrio en OpenStreetMap.
- **4 coches** inventados, sin marcas: Urbano Uno (utilitario negro de cristales tintados), Rambla GT, Garraf RS y Marina
  Hyper. Cada uno se modela en Blender con un motor propio de superficies (`tools/blender/rc_body.py`, `rc_trim.py`,
  `rc_parts.py` y un módulo `rc_<coche>.py` por coche) y lleva dos niveles de detalle. El **Urbano Uno** se rehízo entero
  el 2027-01-02 a partir de cuatro fotos de un utilitario de verdad (proporciones, aros de los faros, parrilla de lamas,
  techo con visera, pasos de rueda y taloneras en negro mate, llantas de estrella, pilotos con marco cromado, paragolpes
  trasero aparte, antena), sin ninguna marca ni matrícula de las fotos.
- **Cinco cámaras** (tecla C): persecución, persecución lejana, capó, parachoques e interior. Se empieza con la
  **persecución lejana** desde la 0.27; a quien ya jugaba con la cercana se le cambia una vez al abrir esa versión, y luego
  manda lo que elija (`src/game/settings.js`). La cercana va 60 cm por encima del techo de cada coche y mira un poco por
  delante de él, para ver la calle por encima del coche y no solo el coche (`sobre` y `ahead` en `src/game/camera.js`).
  La del **capó** va a un palmo de la chapa, delante del parabrisas, en el punto de cada coche (`hoodCam` en
  `src/game/cars.js`; el del Urbano, en los `extras` de su modelo) desde la 0.29: antes era el mismo para los cuatro, quedaba
  detrás del cristal y se veían el salpicadero o el motor a través del capó.
- **Nada tapa el coche** (2026-12-21). Las hojas que quedan entre la cámara y el coche, a menos de 1,5 m de la línea
  que los une, y las que están a menos de 2 m de la cámara se aclaran con un tramado: la copa se abre y deja ver el coche,
  y su sombra sigue (`uFocus` y `uNearFade` de `src/world/trees.js`, del mapa; el juego los pone en
  `src/game/world.js`). Antes, al irse hacia la acera en una calle con árboles, la pantalla era una pared de hojas. La
  vuelta de cámara de la presentación, alrededor del coche en la parrilla, empieza ahora por el lado de la calle que
  esté despejado (`faseLibre`) y se acerca al coche si un edificio o un muro lo tapa (`orbit` con `choca`, también en
  la llegada). Antes el coche quedaba tapado un 3,5 % de esa vuelta, y en algún puesto de salida hasta un 24 %; ahora,
  nunca. En carrera normal las copas apenas tapan (un 0,1 % yendo pegado al borde de la calle): la cámara va por
  debajo de ellas.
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
  sólidos como el resto del mapa (apagando la ayuda desaparecen también de las colisiones). Ningún panel pisa la
  calzada ni queda a menos de 0,9 m del pasillo de carrera de cualquier tramo del circuito: si no cabe, se aparta hacia
  fuera mientras haya sitio (en las curvas cerradas de calles estrechas los coches se quedaban parados contra ellos).
  Donde no hay sitio en la acera, el panel va plano sobre lo que cierra la curva por fuera, como en los circuitos
  urbanos de verdad: encima de la valla del circuito, de un muro bajo, una barandilla o un seto (con dos patas cortas),
  o en la cara de la fachada o del muro alto, a la altura de los otros; sin colisión propia (ya choca lo que lo
  sostiene) y nunca dentro del pasillo. Así quedan 565 de los 601 paneles de los 22 circuitos (401 de pie y 164
  montados); `tools/test/atascos.mjs` corre cada circuito con los paneles y cuenta los atascos. Todo es una malla de líneas,
  una de caras y una de cajas por circuito, animadas en el shader (`src/game/flechas.js`).
- **Minimapa con el plano de Gavà**: debajo del circuito se ven las manzanas, las calles con su anchura real, los
  parques, el mar, las vías del tren y los nombres de los barrios, para saber por dónde de la ciudad se va. Sobre el
  borde de abajo pone la calle por la que vas, el barrio y el municipio («Rambla de Pompeu Fabra · Can Tintorer ·
  Gavà»). Con el **minimapa giratorio** (Ajustes) es como un navegador: gira con el coche, se acerca al ir despacio y
  se aleja a fondo, con la N en el borde. En la **pausa**, un mapa grande del circuito sobre el plano con los nombres de
  las calles por las que pasa, los barrios, los sitios conocidos (plazas, parques, escuelas, mercados) y dónde va cada
  coche. El plano es del mapa de Gavá City (`src/world/townMap.js`) y se dibuja en trozos que se guardan, repartidos
  entre fotogramas.
- **Repetición de la carrera** con planos de televisión (botón **Ver repetición** en los resultados; en contrarreloj,
  **Ver la vuelta**, que repite la mejor). Mientras se corre se graba veinte veces por segundo cómo va cada coche
  (posición, giro, suspensión, dirección, vueltas de motor, gas, frenos, derrape y nitro: unos 90 kB por coche y
  minuto), desde el semáforo hasta un poco después de la meta. Al verla, un realizador automático va cortando entre
  **cámaras de pista** —fijas al borde de la calle, por fuera de la curva que viene, que siguen al coche con el
  teleobjetivo—, **persecución**, **helicóptero**, **travelling** (una cámara que va al lado del coche), **cámara de
  rueda** (a ras de suelo, detrás de una rueda trasera) y **cámara de morro** (delante del coche, mirando a los que
  vienen detrás); la salida se ve desde el helicóptero con el semáforo encendiéndose y la llegada, junto a la línea y
  **a cámara lenta**. Las cámaras de pista se buscan solas en cada circuito: donde no se meten en una fachada, un muro
  o un árbol, fuera de cualquier otro tramo del circuito y desde donde se ve venir el coche. Suenan los motores con lo
  que se grabó, las ruedas echan humo donde derraparon y el nitro se enciende. Mandos: pausa (Espacio, P o Start),
  velocidad ×¼ ×½ ×1 ×2 (Y o V), plano (X o C; la realización automática o un tipo de cámara fijo), coche que se sigue
  (Q / E o LB / RB), 10 s atrás y adelante, desde el principio (R), la línea de tiempo se toca o se arrastra, y Esc o B
  para salir. Los mandos se esconden a los 3 s sin tocar nada y queda la imagen limpia con las franjas de cine, el
  sello «Repetición» y el rótulo del coche (puesto, piloto, coche, vuelta y velocidad). Al salir, la carrera sigue donde
  estaba (`src/game/repeticion.js`, `src/ui/repeticion.js`).
- Nitro, rebufo y **derrapes de verdad**. En Ajustes › Juego › **Conducción** se elige cómo:
  - **Derrape** (por defecto): un toque de freno con el volante girado cruza el coche, y se aguanta cruzado con el gas
    y el volante; contravolantea solo lo justo para no trompear y, al soltar el volante, se endereza. Encadena curvas
    a un lado y a otro, y en el HUD sale el cartel **Derrape** con los metros que se llevan cruzados.
  - **Agarre**: el freno solo frena; se derrapa únicamente con el freno de mano (el botón «Derrape» en el móvil).

  Los neumáticos agarran más a poca velocidad (hasta un 42 % en las curvas lentas, `GRIP`/`gripK` en
  `src/game/vehicle.js`); los rivales lo saben y frenan y trazan con ese agarre (salvo en los pasos estrechos y en los
  cambios de rasante, donde van con margen). **El coche que se conduce gira todavía más y antes** (`GIRO`), porque los
  circuitos son calles con esquinas de noventa grados: hasta un 55 % más de agarre lateral en ciudad (un 25 % a más de
  220 km/h), el gas ya no abre la trazada y el morro va enseguida hacia donde apunta el volante. Una esquina de 90° ocupa
  entre un 30 y un 50 % menos de calle que antes (a 50 km/h con gas, de 16–23 m a 8–10 m). Con teclas o botones, el
  volante empieza suave y acelera (`src/game/volante.js`): un toque corrige y mantener pulsado lo lleva a fondo en unas dos
  décimas. Pruebas: `tools/test/giro.mjs` (cuánto tarda y cuánta calle ocupa girar, por coche y velocidad),
  `toque.mjs` (lo que se mueve con un toque corto en recta) y `derrape.mjs`.
- **Giro del coche** (Ajustes › Juego, de ×0,6 a ×1,6; se nota al momento, también en pausa): escala en el coche del
  jugador el agarre lateral de más (`GIRO.lado`), lo que giran las ruedas a cada velocidad, su tope a poca velocidad
  (de 34° hasta 44°, para las horquillas) y lo deprisa que el morro coge el giro (`giroAjuste` en
  `src/game/vehicle.js`). Con el coche Urbano y gas a fondo, una esquina de 90° a 50 km/h ocupa 10,3 m a ×0,6, 8,3 m a
  ×1 y 6,5 m a ×1,6; a 90 km/h, 30,6, 24,9 y 19,1 m; el radio más cerrado a 30 km/h, 4,8, 4,0 y 3,0 m. Es como la
  puesta a punto del coche: lo tiene quien quiera y los tiempos cuentan igual. `GIRO=1.6 node … tools/test/giro.mjs`
  mide con otro valor (ni a ×0,6 ni a ×1,6 hace trompos ningún coche).
- **Farolas, árboles, matorrales, señales y semáforos se rompen** y el coche sigue: se parten, caen hacia delante y se
  pierde algo de velocidad, sin golpe ni desvío. Siempre y en todos los modos, también en línea y para los rivales.
  Edificios, muros, vallas, contenedores y coches siguen siendo sólidos. Detalles en «Lo que se rompe».
- **Ayuda de trazada**, puesta de serie (se quita en Ajustes › Juego o en la salida): la línea ideal en el asfalto, los
  próximos 150 m. El color depende de la velocidad a la que se va: **verde**, se pasa; **ámbar**, muy justo; **rojo**, hay
  que frenar (donde empieza el rojo es el punto de frenada). Cuenta con lo que gira el coche del jugador
  (`Driver.velJugador`) y con el agarre en mojado.
- **Motores de verdad**: cada coche suena con grabaciones libres de motores en un banco de potencia, en carga y en
  retención: cuatro cilindros con el escape abierto (Urbano Uno), V8 de cigüeñal cruzado (Rambla GT), cinco cilindros
  turbo (Garraf RS) y V10 (Marina Hyper). No son bucles: un AudioWorklet recorre la grabación **por vueltas**, en fase con
  el ciclo del motor, así que no se oye ni la repetición ni el estirado. Encima van el turbo y su válvula, los
  petardeos al soltar, el golpe de gas al reducir, el corte en la línea roja y el nitro. También son grabaciones los
  derrapes (goma que chilla y goma que se arrastra, y otro en tierra), las frenadas al límite, los golpes según su
  fuerza y contra qué, los cristales y las piezas que saltan. Detalles en «El sonido».
- **Clasificaciones mundiales** por circuito con el fantasma de cada vuelta, reto diario y **salas en línea**. Cuentan las
  vueltas que mejoran el récord propio en cualquier modo: contrarreloj, carrera, campeonato, modos y salas (en una carrera
  de varias vueltas la primera no, porque lleva dentro la salida). Al elegir circuito
  salen los mejores tiempos de todos y, al acabar, el puesto mundial; el reto del día tiene además su propia tabla. Si no hay conexión
  al acabar la vuelta, queda guardada y se envía sola más tarde, aunque se cierre el juego (`src/game/envios.js`).
  **Cada nombre es de una sola cuenta**, sin correo ni contraseña, y la misma cuenta sirve en el móvil y en el ordenador:
  en Piloto → «Nombre y cuenta», un aparato crea un código de ocho letras y el otro lo escribe. Se juntan los tiempos de
  los dos (en cada circuito queda el mejor, con su vuelta grabada, que pasa a ser también «Tu récord» y «Tu fantasma» en
  el otro); el nivel, los logros y las copas siguen siendo de cada aparato. De la cuenta se puede salir, y desde el que
  la creó, sacar a los demás. Si el nombre ya es de otro, el juego lo dice al abrirse y mientras tanto se sale como
  «Piloto 3F2A» (`src/game/cuenta.js`, `src/ui/cuenta.js`; el servidor, en `server/README.md`).
  Prueba de punta a punta con varios pilotos contra el servidor local: `tools/test/clasif.mjs`.
- **Tu rival**: en contrarreloj corre contigo, en dorado, el fantasma de quien tienes **justo delante en la
  clasificación mundial** de ese circuito (o del reto de hoy); si aún no tienes tiempo, el del último de la tabla. El
  HUD dice a quién persigues y a cuánto vas de su vuelta, los resultados a quién has superado y quién es el siguiente, y
  el panel del circuito, bajo tu puesto, «a 0,460 s de Nil»: siempre hay alguien al alcance, no solo el récord del
  mundo. Se apaga en Ajustes → Juego → «Fantasma de tu rival». Al superarlo, la siguiente vuelta ya persigue al de
  delante (`src/game/session.js`; prueba con tres pilotos contra el servidor local: `tools/test/rival.mjs`).
- **Racha del reto del día**: la primera vuelta válida del reto de cada día da experiencia, y más cuantos más días
  seguidos se lleven (40, 60, 80… hasta 160 XP desde el séptimo). La tarjeta «Reto de hoy» enseña la llama con los
  días seguidos (apagada y latiendo mientras falta el de hoy), al completarlo sale un cartel, y hay dos logros (tres y
  siete días). Un día sin correrlo y la racha vuelve a empezar (`retoHecho` y `rachaReto` en `src/game/perfil.js`).
- **Perfil del piloto** (se abre con la ficha del piloto del menú principal): todo se guarda en el dispositivo. Cuenta
  carreras, victorias, podios, kilómetros, tiempo al volante, velocidad máxima, metros derrapando (y el derrape más
  largo), adelantamientos, vueltas rápidas, récords batidos, nitro y golpes, mientras se corre y sin tocar la carrera
  (se engancha con `src/game/extras.js`). **Medallas por circuito** de bronce, plata, oro y platino: se comparan con la
  vuelta lanzada del mejor piloto automático con el mismo coche (`src/game/data/referencias.js`, que genera
  `tools/circuitos/referencias.mjs`), con un 12, 6 y 2 % de margen para bronce, plata y oro y un 1 % por debajo para el
  platino; sirve la mejor vuelta válida de contrarreloj o de carrera. **45 logros** con nombre e icono propios (la
  primera carrera, ganar desde el fondo, cien kilómetros, 250 km/h, cinco kilómetros derrapando, platino, ganar de noche
  o con lluvia, ganar en Leyenda…) que salen con un cartel en el HUD, igual que las medallas nuevas y las subidas de
  nivel. **Nivel y experiencia** (30 niveles) con títulos de «Novato de barrio» a «Leyenda de Gavà», barra de progreso
  en el menú y en los resultados (que enseñan la experiencia ganada y su desglose). La página **Piloto** tiene cuatro
  pestañas: resumen, medallas de cada circuito (con lo que pide la siguiente; tocar una lleva a su contrarreloj), logros
  conseguidos y pendientes con su progreso, y premios (el título que se ve junto al nombre y las pinturas ganadas, que
  salen en el garaje para cualquier coche). Lo de antes cuenta: los récords guardados dan sus medallas al abrir el
  perfil por primera vez (`src/game/perfil.js`, `src/ui/perfil.js`).
- **Dificultad: cuatro niveles, uno por medalla** (2026-12-21, `src/game/dificultad.js`). El rival más rápido de cada
  nivel da la vuelta en lo que pide una medalla: **Fácil** 1,22 veces la referencia de las medallas (más lento que el
  bronce, que es 1,12), **Normal** 1,085 (entre el bronce y la plata), **Difícil** 1,035 (entre la plata y el oro) y
  **Leyenda** 1,00, como el mejor piloto automático: para ganarle hay que ir a ritmo de platino. Los demás rivales van
  hasta un 3–6 % más lentos. De un nivel al siguiente, el más rápido gana un 13,5, un 5 y un 3,3 % por vuelta (en 22
  circuitos con los cuatro coches). Antes los tres niveles de la carrera rápida solo cambiaban la habilidad de los
  rivales y se quedaban a un 1 % uno de otro (hasta los de «fácil» iban a ritmo de oro), y en las copas, a un 3–4 %.
  Cada rival se hace más lento con tres mandos (`mandos`): menos velocidad en curva, sin nitro y menos potencia; una
  tabla medida (`src/game/data/ritmos.js`) dice cuánto de cada uno para tardar lo que pide su nivel. **La goma**: los
  rivales que van muy por delante del jugador aflojan un poco (en Fácil desde 5 m, hasta un 15 %; en Normal desde 25 m,
  hasta un 6 %; en Difícil, un 3 %; en Leyenda, nada) y los que se quedan muy atrás aprietan, sin pasar nunca de su
  trazada a tope: las carreras van apretadas. Medido con carreras enteras (seis circuitos, cinco rivales, saliendo el
  último; `tools/test/dificultad.mjs carreras`): quien va a ritmo de bronce gana las seis en Fácil y en Normal queda 4.º
  de media; a ritmo de plata gana la mitad en Normal y queda 3.º en Difícil; a ritmo de oro gana 6, 5, 2 y 0 de seis en
  Fácil, Normal, Difícil y Leyenda; y en Leyenda, a ritmo de platino (el del mejor piloto automático), una de seis. Un
  principiante (un 7 % más lento que el bronce) sube al podio en Fácil y gana alguna, y en Normal queda de los últimos.
  La carrera da más experiencia cuanto más difícil (×0,75, ×1, ×1,4 y ×1,8, también en las copas) y hay un logro nuevo:
  **Más rápido que la máquina** (ganar una carrera en Leyenda). Los resultados dicen la dificultad («Carrera · Leyenda»)
  y **lo que falta para la siguiente medalla** con ese coche («Para el oro −0,84 s»), que es lo que hace volver a
  intentarlo (`bloquePiloto` en `src/ui/perfil.js`).
- **Campeonato**: cinco copas por los barrios de Gavà, de 3 a 5 pruebas cada una sobre los circuitos de siempre, cada
  vez más difíciles: Copa Can Tintorer (utilitarios), Copa Centre, Copa Gavà Mar, Copa de la Muntanya y la final, el
  **Gran Premi de Gavà** (hiperdeportivos). Cada copa tiene su parrilla fija de rivales para todas sus pruebas (nombre,
  barrio, coche, color y ritmo), pruebas a distintas horas del día, de noche y con lluvia, y las cuatro dificultades
  (abajo; la primera copa exige un 2,5 % menos que su nivel y el Gran Premi, un 2 % más). Puntos
  por puesto (25, 18, 15, 12, 10, 8, 6, 4 y 2 más por la vuelta rápida), clasificación entre pruebas con flechas de
  quién sube y quién baja, la parrilla de cada prueba sale por la clasificación, y al final **podio**, trofeo y premios:
  un título, una pintura y la copa siguiente (se abre quedando entre los tres primeros). Las carreras sueltas y la
  contrarreloj siguen libres. La copa en curso se guarda prueba a prueba: se puede salir a medias (de la prueba o del
  juego) y seguir otro día en la misma prueba; **Repetir prueba** en los resultados borra solo esa. Las pruebas se
  definen en `COPAS` de `src/game/campeonato.js` como `{ circuito, modo: 'carrera', vueltas, hora?, clima? }`; para
  un modo nuevo (eliminación, derrape por puntos, radares…), `registrarModo(id, { nombre, ico, texto, opciones,
  clasificar })` y una línea con `modo: '<id>'` en una copa: `opciones(prueba)` da las opciones de `play()` y
  `clasificar(resultados)` el orden con el que se reparten los puntos (`src/ui/campeonato.js` pinta las pantallas).
- Teclado, mando y controles táctiles.
- **En el móvil y como aplicación**: se instala desde el navegador (botón «Instalar» del menú), se abre a pantalla
  completa, arranca al momento y funciona sin conexión.

### Lo que se rompe

Lo que un coche se lleva por delante no lo para (`src/game/rompibles.js`): los **árboles** de todas las especies se parten
a un palmo del suelo y dejan el tocón, con la madera a la vista; las **farolas**, los **semáforos** (también los de brazo),
las **señales** y los postes de parada y de calle se arrancan de su placa, con lo que llevan puesto; y los
**matorrales**, bolardos, papeleras, bancos y armarios de semáforos salen despedidos dando vueltas. Saltan hojas,
astillas, chispas o cristales, suena lo que es y la cámara lo nota. Son los mismos modelos y materiales del mapa, así
que cae justo lo que había plantado.

- **Cuánto frena**: entre un 1,2 % (una señal, un matorral) y un 7 % (un árbol), con tope en m/s para quien va deprisa, y
  nunca más de un 12 % seguido aunque se cruce una hilera entera (se repone a razón de un 10 % por segundo). No desvía
  el coche, no cuenta como golpe (ni corta un derrape ni estropea una carrera limpia) y en la chapa deja solo marcas.
- **Cómo cae**: los postes y los árboles giran sobre su base hacia delante y hacia fuera del paso del coche, buscando
  un hueco, hasta que algo suyo toca el suelo; si delante hay una fachada, un muro o un coche aparcado, quedan
  apoyados. El movimiento sale solo de los datos del golpe, en pasos fijos: por eso la **repetición** lo enseña igual en
  cualquier instante, adelante o atrás, y antes del golpe está todo en pie. Lo roto deja de estorbar también a las
  cámaras (su obstáculo se apaga en `world.statics` y vuelve con él).
- **De noche**, la farola que cae se apaga: su charco de luz, su halo y su reflejo en el suelo mojado.
- **Cuánto dura**: las piezas se quedan de 14 a 30 s en el suelo según la calidad y luego se hunden; el tocón o la placa,
  hasta acabar. Al reiniciar o empezar otra carrera vuelve a estar todo. En Gavà abierta cada cosa vuelve a su sitio un
  minuto después, cuando el jugador ya está a más de 420 m.
- **Quién rompe**: el jugador, los rivales, los coches de los demás en las salas y los del tráfico que salen despedidos de
  un golpe. En línea cada uno ve caer lo que tocan los coches que ve (`tools/test/online.mjs` lo comprueba con dos).
- **Coste**: cada coche lleva la lista de lo que tiene a 16 m y solo mira eso (0,001 ms por paso de física); las piezas
  comparten geometría y materiales con el mapa (ningún sombreador nuevo en plena carrera) y se ven como mucho de 5 a
  18 a la vez, y otros tantos matorrales.

Hasta la 0.25 había un «Modo fácil» en Ajustes en el que se pasaba a través de farolas y árboles, con sus récords aparte.
Ya no existe: la primera vez que se abre esta versión sus récords se juntan con los demás y queda el mejor de cada
circuito y coche. Los que vienen de allí no se mandan a la clasificación mundial (se guardaron avisando de eso): mientras
uno de ellos sea el mejor, se manda la mejor vuelta hecha después.

Como ya no hay postes que paren a quien se sale, se puede pasar más lejos de la calzada: el juego da por buena una vuelta
hasta 6 m por fuera de cada control y el servidor de clasificaciones solo hasta 3 (con más se colarían vueltas al revés),
así que alguna de las muy abiertas no entra en la tabla. Con pilotos torpes, 8 de 311 (`tools/test/vale.mjs`; antes, 1 de
303).

Pruebas: `tools/test/rompibles.mjs` (sin navegador: lanza un coche a 60 km/h contra cada tipo de objeto y cada especie en
sitios de verdad del mapa; que se rompa, que el coche siga recto, que caiga bien, que la repetición dé lo mismo y que los
muros sigan parando), `tools/test/rompibles_juego.mjs` (en el juego: la farola que se apaga, la repetición, el reinicio,
los sombreadores y lo que cuesta) y `tools/test/ayudas.mjs` (los récords de antes).

### Daños

Los coches se abollan donde reciben el golpe (`src/game/danos.js`; los sombreadores, en `src/game/carModel.js`). Cada
coche lleva la cuenta de cinco zonas (morro, trasera, lado izquierdo, lado derecho y techo), que suben con la fuerza y
la dirección de cada golpe contra el mapa (fachadas, muros, vallas, contenedores…) y contra los otros coches, y de ahí
sale lo que se ve (lo que se rompe al pasar, farolas y árboles, solo deja alguna marca en la chapa):

- **abolladuras** en el sitio del golpe, con la chapa arrugada y en pliegues lo que queda de lado (la deformación se
  hace en el sombreador de vértices: ninguna llamada de dibujo más);
- **rayones**: rayas finas a lo largo del roce, más juntas donde rozó y cada vez menos hacia fuera, cada una con su
  hondura (el barniz, algo más claro y mate; hasta la imprimación, gris mate; hasta la chapa, que brilla), y
  **pintura saltada** a desconchones de borde irregular alrededor de cada golpe de lleno (la pintura de alrededor no
  cambia: los reflejos del suelo en los laterales son de la pintura metalizada);
- **faros y pilotos rotos**, que se apagan;
- **cristales**: la luna delantera (laminada) se agrieta desde un centro blanquecino con grietas finas que brillan a
  trozos y pocos anillos irregulares, y entre ellas sigue siendo transparente; rota, sigue en su sitio, más cuarteada
  y con el centro machacado. Se ve también desde dentro. La trasera se agrieta igual y rota queda cuarteada. Las
  ventanillas (templadas) no se agrietan: la que se lleva el golpe revienta y deja el hueco, con restos en el marco;
- **piezas que se sueltan** en los golpes fuertes (paragolpes delantero y trasero, capó, alerón, retrovisores): salen
  volando, rebotan contra el suelo y las paredes, se quedan tumbadas en la calzada y al rato se hunden; donde estaban
  queda el hueco, oscuro;
- **humo del motor** con el morro muy tocado (vapor y, cuanto peor, más negro);
- **chispas** en los golpes y al rozar muros, vallas y otros coches: trazos finos y cortos, blanco amarillo en la punta
  y naranja y rojo hacia la cola, que se quedan atrás (salen con poco de la velocidad del coche), rebotan en el suelo
  y se apagan en menos de medio segundo; su brillo no depende de la exposición (de día se ven naranjas, de noche
  destacan); trozos de cristal que saltan, y el ruido del cristal, del faro y de las piezas al rebotar.

En **Ajustes › Juego › Daños**: *Visuales* (por defecto), *Con efecto* (además, el coche muy golpeado tira hacia un
lado y pierde algo de punta y de aceleración, como mucho un 15 %) o *Desactivados*. Todo se repara al reiniciar o al
empezar otra carrera. La **repetición** enseña los daños como pasaron: cada golpe se apunta con su instante y se vuelve
a aplicar, con sus chispas y sus piezas, al pasar por él; al ir hacia atrás el coche vuelve a estar como estaba, y al
salir quedan los de la carrera. En calidad baja no hay piezas sueltas ni humo. Para otros módulos, `veh.gripMul`
(1 de serie) multiplica el agarre de las cuatro ruedas y `model.danos` dice cómo está cada coche:
`{ morro, trasera, izq, der, techo, farosRotos: [izq, der], pilotosRotos: [izq, der], piezas, cristales }`. Prueba:
`tools/test/danos.mjs` (golpes de verdad contra un rival, de lado, de frente y marcha atrás contra un muro y un roce;
capturas, también de cada vista con los daños apagados en el mismo instante y a la distancia de la cámara de
persecución; estado, coste y repetición).

### Noche y lluvia

En la pantalla de salida y en **Ajustes › Juego** se elige la **hora** (mañana, mediodía, tarde, atardecer o
**noche**) y el **clima** (*Despejado*, *Lluvia* o *Al azar*, que se decide al salir a la pista y se repite al
reiniciar). Las pruebas del campeonato traen los suyos (`play({ hora, clima })`); en línea siempre es seco. El tiempo es
del mapa (`src/world/weather.js`, en Gavá City: cielo de noche, farolas, ventanas encendidas, suelo mojado y
charcos, cortina de lluvia, rayos) y lo del juego va en `src/game/clima.js`:

- **Faros que alumbran la calle** (`src/game/luces.js`): cada faro es un foco con su corte de cruce que entra como
  una luz más en el asfalto, las fachadas y los coches. El coche del jugador lleva los dos; cada rival cercano, uno
  (sus dos faros vistos como una luz); en total 2 en calidad baja, 5 en media y 10 en alta. Los pilotos y el freno
  tiñen de rojo lo que tienen detrás; halos en faros y pilotos (más fuertes de frente) y sus reflejos alargados en el
  suelo mojado. Los faros del jugador dibujan de noche su cono en el asfalto, con el corte de cruce, hasta unos 90 m.
  Con lluvia o de noche los pilotos de los rivales dejan **estelas** de luz (más fuertes al frenar). De día y en seco
  no sale nada de esto: ni focos, ni halos, ni estelas, ni reflejos (las llamas y las estelas rojas del nitro son de
  `src/game/fx.js`). Un faro o un piloto roto (`model.danos`) no luce ni alumbra.
- **Agua de las ruedas**: con el suelo mojado cada coche levanta una nube tras las ruedas, más cuanto más corre,
  iluminada por el cielo, las farolas y los faros de detrás (ninguna en calidad baja).
- **Gotas en el cristal** (`src/game/post.js`): desde fuera, unas pocas gotas grandes y desenfocadas en el objetivo
  que llegan y se secan; desde dentro, el parabrisas se llena de gotas de varios tamaños que refractan lo de detrás
  (la imagen invertida, un brillo pequeño, sin aro oscuro) y que, con velocidad, corren hacia atrás dejando un
  reguero; el limpiaparabrisas las barre (dos brazos que suben desde abajo, con su escobilla y su roce, colocados en
  cada coche para que no pasen por las ventanillas; el Marina, con el asiento en el centro, lleva uno solo). En las
  ventanillas las gotas se quedan y corren hacia atrás. Sin posproceso (calidad baja), sin gotas.
- **Reflejos en el asfalto mojado** (`src/game/post.js`): el suelo mojado del mapa dice en el alfa de la imagen
  cuánto espejo es (`weather.reflOut`) y el posproceso estira hacia la cámara, solo ahí, lo que brilla: las farolas,
  los faros, los pilotos y las ventanas dejan largas estelas verticales de noche, y de día nublado el cielo se ve en
  los charcos. 10 muestras en alta, 7 en media; sin posproceso, solo los reflejos cortos del mapa.
- **Agarre**: con lluvia, `veh.gripMul = 0,82` en todos los coches, y los rivales y el piloto automático lo saben
  (su velocidad de paso, por √0,82).
- **Sonido** (`src/game/audio/lluvia.js`, todo sintetizado): la lluvia (siseo y repiqueteo; desde dentro, golpeteo en
  el techo), los neumáticos en mojado, los truenos con su retraso según la distancia del rayo y el limpia.
- La presentación de la carrera, los resultados y la **repetición** tienen el mismo tiempo (es del mundo, no de la
  sesión). `?directo=carrera&hora=noche&clima=lluvia` lo pone en una carrera directa.

Coste medido (calidad media, RTX 3060 Ti, mediana de 24 fotogramas con la gráfica esperada; Can Tintorer y
Centre, desde fuera y desde dentro): el tiempo no encarece el fotograma. En 1280×720, de día 14–16 ms y 970–1 180
llamadas de dibujo; de noche o con lluvia 13–15 ms y 745–940. En el móvil de 844×390 (2532×1170 píxeles), de día
14–17 ms y 1 045–1 230 llamadas; de noche o con lluvia 13–16 ms y 825–980. Unas 220 llamadas menos porque de noche
y bajo el cielo cubierto no hay sombras del sol, que pagan los faros, la cortina de agua (una llamada), los halos,
las estelas y el agua de las ruedas (una llamada cada cosa); las diferencias de milisegundos están dentro del ruido
de la medida (±2 ms). En calidad baja: 2 focos (los del jugador), un piloto que alumbra, sin estelas, sin agua de
las ruedas, sin salpicaduras, 2 200 gotas, farolas solo difusas y sin gotas en el cristal. Prueba: `tools/test/clima.mjs` (día, noche, lluvia y noche con lluvia en dos circuitos,
desde fuera y desde dentro; agarre, el día igual tras pasar por los demás, de día y en seco en marcha con freno y
nitro la misma imagen con todo lo del tiempo apagado, coste; `MOVIL=1` en 844×390), capturas en
`tools/test/capturas/clima`.

### Modos

En el menú principal, **Modos** abre cuatro maneras más de correr, cada una con su icono, su explicación y lo que
llevas hecho en ella; después se elige circuito (solo los que valen para ese modo), coche y salida, como siempre. La
lógica va en `src/game/modos/` (cada modo es un complemento de la sesión, `src/game/extras.js`), las pantallas y el
HUD en `src/ui/modos.js` y el estilo en `css/modos.css`.

- **Eliminación** (circuitos cerrados, de 3 a 7 rivales): en cada punto de eliminación queda fuera el último en
  pasar: en cuanto todos los demás lo han cruzado, el que falta está eliminado. Hay una eliminación por rival, en la
  meta de cada vuelta y, en los circuitos de más de 1,5 km, también en líneas de sector (una por kilómetro),
  contadas hacia atrás desde la meta final: la última se decide en la meta y la primera llega con la parrilla ya
  estirada (cae alguien cada 20–50 s). Las vueltas salen solas. El HUD dice el próximo punto y a cuántos metros, la
  torre de posiciones con las diferencias, quién está en la **zona de eliminación** (borde rojo en la pantalla si
  eres tú) y el cartel «Eliminado: …». El eliminado sale limpio: deja de chocar al momento, frena con el motor
  apagado echando humo y se desvanece en un fantasma rojo con un anillo en el suelo; en la repetición ya no sale. Si
  el eliminado eres tú, la carrera se acaba ahí con tu puesto. Los resultados traen el orden de eliminación (ronda,
  vuelta y punto de cada uno).
- **Derrape por puntos** (solo, todos los circuitos menos la avenida del Mar; dos vueltas en los sprints y una en
  el resto): puntúan el ángulo (de 10° hasta 30°, a tope), la velocidad y lo que dura cada derrape (hasta un 50 %
  más a partir de 4 s); a menos de metro y pico de un muro o de un rival, otro 50 % cada uno. Los puntos van a un
  **combo** que se apunta al enderezar más de 2,2 s (la barra); enlazar otro derrape antes, o cambiar de lado sin
  enderezar, sube el multiplicador hasta ×10 (un derrape largo, solo, lo sube cada 2,5 s hasta ×5), y cada punto vale
  lo que marque el multiplicador al ganarlo. Un golpe de más de 3,2 m/s o un trompo pierden el combo entero (y 1,2 s
  sin puntuar). HUD: puntos grandes, multiplicador, barra del combo, lo que hay en juego, medalla siguiente y récord,
  y carteles («¡Gran derrape!», «Combo ×5», «Rozando el muro», «Combo perdido»…). **Medallas** por circuito: piden
  puntos por radián de curva del trazado (300, 700, 1 400 y 2 600 por radián para bronce, plata, oro y platino,
  calibrado con el piloto de pruebas que derrapa en todas las curvas, `tools/test/derrapador.mjs`). Se guardan el
  mejor resultado y la mejor medalla de cada circuito.
- **Radares de velocidad** (solo, todos los circuitos; dos vueltas en los cerrados): de 2 a 4 radares en las rectas
  más largas de cada circuito, calculadas de la geometría: tramos que giran menos que una curva de 450 m de radio,
  con el radar donde el coche llega más rápido (perfil de velocidad con aceleración y frenada del coche), lejos de
  la salida y de los arcos. Cada uno es un pórtico propio: poste en el bordillo derecho, brazo sobre la calzada,
  cámara ámbar y un panel que enseña la última velocidad (morado si es marca) o la tuya mejor, dos líneas ámbar en
  el asfalto y un destello al pasar; todo junto son tres llamadas de dibujo, y el poste choca. **Puntuación: la suma
  de las velocidades** de todas las pasadas, porque premia lo mismo que el modo pide (salir bien de la curva de antes
  para llegar lanzado a cada radar) sin que un solo radar decida la prueba, y deja comparar cada radar con su marca;
  una carrera con bonificación por radar mezclaría dos cosas y dependería de los rivales. Cada medida es la
  velocidad real del coche al cruzar la línea (interpolada dentro del paso de física). HUD: la suma, el próximo radar
  y a cuántos metros (con su marca), y la medida grande al pasar. Se guardan la mejor suma y la mejor velocidad de
  cada radar.
- **Punta a punta** (los cinco tramos, con rivales): carrera de una sola pasada de un barrio a otro. Hay tres tramos
  nuevos de unos 3 km: *La Barceloneta – Les Bòbiles*, *Can Tries – La Barceloneta* y *Ca n'Espinós – Centre*. HUD:
  la tira del recorrido de origen a destino con todos los coches, lo que falta y a cuántos segundos van el de delante
  y el de detrás. Minimapa, mapa de la pausa, parciales, repetición, contrarreloj con fantasma y medallas funcionan
  igual que en los circuitos (los tramos tienen su tiempo de referencia).

En el **campeonato**, los cuatro modos están registrados con `registrarModo` y hay pruebas de modo en tres copas
(mismos circuitos y mismo número de pruebas, así que las copas guardadas siguen valiendo): Copa Centre, la Diagonal
en **eliminación** (6 vueltas); Copa Gavà Mar, la avenida del Mar con **radares**; Copa de la Muntanya, Bruguers
**punta a punta** y Ca n'Espinós con **derrape**. En las pruebas solas los rivales de la copa no salen a la pista:
tienen una puntuación simulada con su ritmo (siempre la misma para esa prueba), y los puntos se reparten igual. El
**perfil** suma estadísticas (eliminaciones superadas y ganadas, puntos y récord de derrape, mejor combo, radares
pasados y el más rápido, rutas ganadas), experiencia por modo y seis logros (Último superviviente, 25 eliminaciones
superadas, Combo ×10, Oro de derrape, 180 km/h en un radar y las cinco rutas ganadas); la página del piloto tiene una
tarjeta por modo.

Para usarlos fuera de un modo (la conducción libre por Gavà, por ejemplo):

- `new Derrape({ muro, otros, alEvento })` (`src/game/modos/derrape.js`, sin three.js): `d.paso(veh, dt)` en cada paso
  de física de cualquier coche, `d.fotograma()` si se vacía `veh.impacts`, `d.golpe(v)`, `d.fin()`; se leen `d.puntos`,
  `d.enJuego`, `d.mult`, `d.barra`, `d.combo` y los eventos. `muroPorPista(track, entrada)` mide el muro con el pasillo
  de un circuito; `muroPorMapa(statics, ground)`, con las colisiones del mapa.
- `new Radar({ x, z, dx, dz, ancho })` y `new Medidor([radares])` (`src/game/modos/radares.js`, sin three.js):
  `medidor.paso(veh, dt, t)` devuelve `{ radar, i, kmh, t }` al cruzar uno en su sentido; `colocarRadares(track,
  driver, { spec })` los pone en un circuito y `RadarVista` (`src/game/modos/vista.js`) los dibuja.

`?directo=eliminacion|derrape|radares|punta&circuito=…&vueltas=…&rivales=…&auto=1` arranca un modo sin menús (con
`vueltas=` se fijan las de la prueba). Pruebas: `tools/test/modos_logica.mjs` (sin navegador, sobre el mapa real:
eliminación con parrillas de pilotos automáticos, derrape con el piloto que derrapa y calibración de las medallas,
radares que miden la velocidad del cruce y los tramos de punta a punta corridos enteros) y `tools/test/modos.mjs`
(en el juego: cada modo con el piloto automático, capturas, coste; `MOVIL=1` en 844×390).
Coste, medido en el juego con esa prueba (1600×900 y 844×390, calidad media): los ganchos de cada modo cuestan de media
0,02–0,03 ms por fotograma (p95 0,1 ms), sin crear objetos por fotograma (el estado del HUD es uno solo y el DOM solo se
toca cuando cambia lo que se ve); los radares son tres llamadas de dibujo para todos juntos (410 triángulos) y su panel
se redibuja solo al pasar por él; la salida de un eliminado es un fantasma por modelo de coche mientras se desvanece.
`tools/test/atascos.mjs` corre todos los circuitos con los paneles de las curvas en las colisiones y cuenta dónde se
quedan parados los coches.

### Gavà abierta

En el menú principal, **Gavà abierta** es conducir por toda la ciudad sin vallas, con tráfico. Se elige coche y color,
la salida (plaça de Catalunya, la rambla de Pompeu Fabra, la estació de Gavà o Gavà Mar), cuánto tráfico (sin tráfico,
poco, normal u hora punta), la hora y el clima; la pantalla de salida enseña en un plano dónde están las pruebas y
cuántas llevas hechas. La lógica va en `src/game/libre.js` y `src/game/libre/`, las pantallas y el HUD en
`src/ui/libre.js` y el estilo en `css/libre.css`.

- **Conducción**: el mismo coche, cámaras, cabina, daños, luces, lluvia y sonido que en las carreras. El HUD lleva el
  velocímetro, el minimapa girando con el plano de la ciudad, la ruta y las pruebas, el nombre de la calle y el barrio,
  y un contador de **infracciones** de broma (semáforo en rojo, dirección prohibida y exceso de velocidad, con la
  racha de metros limpios). **R** devuelve el coche al carril más cercano, en su sentido. La **pausa** tiene el mapa
  grande de la ciudad (con las pruebas y la ruta), lo hecho en la sesión, «Volver a la calle», «Abandonar la prueba»,
  «Ir a una prueba» (la lista por distancia; la guía lleva hasta la elegida) y salir al menú.
- **Tráfico** (`src/game/libre/trafico.js`, sobre `world/traffic.js` del mapa): de 16 a 56 coches según la calidad
  (por la densidad elegida), que obedecen los semáforos, ceden y pitan (claxon sintetizado, `libre/claxon.js`). El
  jugador es un coche más para ellos: frenan detrás, se apartan y pitan si se les echa encima. Los choques son de
  verdad: el coche del tráfico golpeado se suelta de su carril como un objeto con su masa (impulso, chispas, sonido y
  daños en los dos), y al rato vuelve a su carril si nadie lo ve. De noche y con lluvia llevan las luces encendidas.
  Los «aparcados» que el LiDAR cogió en medio de un carril (unos 1 500) se quitan mientras se juega.
- **Pruebas** repartidas por la ciudad, cada una con su columna de luz (se ven de lejos y de noche) y su anillo en el
  suelo, también en el minimapa: seis **rutas de punta a punta** (se para dentro del círculo, cuenta atrás y a
  contrarreloj hasta la llegada por las calles que se quiera: la guía pinta la ruta más rápida en el asfalto por el
  centro del carril, con cheurones que avanzan, y dice cada maniobra con el nombre de la calle; si se deja, se
  recalcula), tres **zonas de derrape** en rotondas grandes (tandas de 45 s puntuadas como el modo Derrape) y cinco
  **radares fijos** en las rectas largas, en los dos sentidos, con el pórtico de los radares de los circuitos.
  Medallas por prueba: las rutas, contra el tiempo de la ruta a la velocidad de cada calle (bronce al 95 % de ese
  tiempo, oro al 66 %, platino al 54 %); los derrapes, por puntos según el tamaño de la rotonda; los radares, por la
  velocidad sobre el límite de la calle (+30 a +120 km/h). Se guardan la mejor marca, la medalla y el coche de cada
  prueba.
- **Perfil**: kilómetros en Gavà abierta, pruebas hechas, infracciones y la racha limpia más larga, y cuatro logros
  (10 km por la ciudad, 10 pruebas, 5 oros y 3 km sin infracciones).

`?directo=libre&salida=catalunya|rambla|estacio|mar&trafico=no|poco|normal|mucho&hora=…&clima=…` arranca sin menús;
con `auto=1` conduce un piloto automático (`libre/piloto.js`: va a la salida de una ruta, para en el círculo, la corre
siguiendo la guía, frena detrás de los coches y en los semáforos, y sigue con la siguiente; si no avanza, contra un
seto del mapa o detrás de un coche soltado de un golpe, se recoloca más allá en su ruta como con la R; `prueba=<id>`
empieza por esa). Pruebas: `tools/test/libre_logica.mjs` (sin navegador, sobre el mapa real: la red de calles, las salidas, cada
prueba en su sitio, las maniobras con nombre y cada ruta conducida entera por el piloto) y `tools/test/libre.mjs` (en el
juego: el tráfico circula y no atraviesa al jugador, un choque contra el tráfico da daños, una ruta completa con su
marca en el perfil, coste del tráfico y de la carga de la ciudad a 150 km/h, noche con lluvia; `MOVIL=1`, `Q=low`).
Coste, medido en el juego con esa prueba (calidad media, 1600×900 y 844×390 táctil): entrar en la ciudad monta la red
de calles (~330–380 ms), el tráfico (~500 ms) y las pruebas (~100 ms), 1,1 s en total una sola vez por sesión; el
tráfico (28 coches en calidad media) cuesta 0,20 ms por fotograma de mediana (p95 0,4 ms) con su física contra el
jugador, sus modelos, luces y bocinas; `world.update` 0,10 ms por la ciudad y 0,30 ms llevado a 150 km/h durante 9,6 km
(p95 1,7–1,9 ms), a 56–58 fps sin tirones; de noche con lluvia, 60 fps. Nada se crea por fotograma: los dobles de física
del tráfico y de los sueltos, la guía (una malla de sitio fijo), las balizas (columnas instanciadas y anillos en una malla) y el
estado del HUD se reutilizan.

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
- **Se gira deslizando el dedo**, sin flechas en pantalla: se toca en cualquier sitio que no sea un botón y se desliza
  a izquierda o derecha. Es como una palanca que sale donde se apoya el dedo: cuanto más se desliza, más gira, y a
  fondo con una cuarta parte del lado corto de la pantalla (98 px en un móvil de 844×390, 150 px como mucho en una
  tableta; «Sensibilidad de la dirección» lo acorta o lo alarga). Si el dedo se pasa, el punto de partida lo sigue y al
  volver gira en el acto hacia el otro lado; al levantarlo el volante vuelve al centro como al soltar una tecla. No se
  ve nada en pantalla: ni guía ni aviso. Se conduce con dos dedos a la vez (uno en el gas y otro deslizando); un dedo
  que empieza en un botón no gira. `DEDO` y `giroDedo` en `src/game/input.js`, la zona en `src/ui/hud.js`.
- En el móvil y la tableta **el velocímetro va arriba, al lado de las vueltas** (`_colocaVel` en `src/ui/hud.js`; el
  minimapa, debajo), y abajo a la izquierda queda sitio libre para el pulgar que gira. El cartel de «Dirección
  contraria» es pequeño y sale bajo el cronómetro, sin tapar la pista; mientras sale, la diferencia con la mejor vuelta
  se esconde (yendo al revés no sirve).
- Acelerador automático y giro inclinando el teléfono opcionales (Ajustes › Mandos; inclinando no hay zona del dedo).
- **El móvil vibra en los golpes** (Android; el iPhone no deja vibrar desde una página): un toque corto, de 15 a 55 ms
  según lo fuerte del golpe, y no más de uno cada 0,15 s (`rumble` en `src/game/input.js`; Ajustes › Mandos ›
  Vibración, que también es la del mando). Desde la 0.18.0 los valores de serie de vibración, cambio, acelerador
  automático e inclinar se habían quedado dentro de un comentario en `src/game/settings.js`: la vibración venía
  quitada hasta tocarla en Ajustes.
- **Sin pantallazos negros.** Cambiar el tamaño del lienzo 3D lo borra, y en el móvil pasa a menudo: la resolución
  dinámica sube o baja un escalón, se gira el teléfono o se esconde la barra del navegador. Antes se cambiaba al
  momento (después de dibujar) y la pantalla se quedaba en negro hasta el fotograma siguiente, que tardaba porque
  hay que rehacer los búferes de posproceso; ahora el tamaño se cambia solo al empezar un fotograma, justo antes de
  dibujarlo. Si el teléfono se queda sin memoria gráfica y el navegador quita el contexto WebGL, la carrera se pone en
  pausa con el aviso «Recuperando la imagen…» y sigue sola al volver; si a los 12 s no ha vuelto, el aviso lo dice y
  saca un botón para reintentar. Al ponerlo en vertical, también pausa.
  En pantallas táctiles de alta densidad el antialiasing usa 2 muestras en vez de 4 (menos memoria y menos trabajo).
- **El sol no deslumbra en la pintura** (2027-01-02). Con el sol bajo y de cara, el techo de un coche negro salía blanco
  desde la persecución (entre la mitad y tres cuartos del techo quemados, según la calidad) y su resplandor tapaba la
  pista. Lo que brilla al sol en un coche es el barniz, no la pintura de debajo: la base ya no devuelve a ras toda la luz,
  y el destello y el cielo de alrededor del sol tienen un tope que sigue a la exposición de la cámara (`brilloSol` en
  `src/game/carModel.js`, `topeSol` en `src/game/reflejos.js`); también las llantas. En calidad media y baja, donde no se
  fotografía la calle, los coches reflejan una **calle pintada** (`CallePintada`: el cielo del momento sin el disco del
  sol, un corro de fachadas, el suelo y, de noche, la luz de las farolas), que se pinta una vez por hora y tiempo. Lo
  vigila `tools/test/brillo.mjs`.
- **Sin coches negros.** Los reflejos de los coches salen de una foto de la calle que se rehace varias veces por segundo
  (`src/game/reflejos.js`, calidad alta y ultra) y en la que salen los rivales, que llevan puesto ese mismo reflejo. Un
  solo píxel que no fuera un número, o demasiado brillante para media precisión, se lo repartía el filtro de three a todo
  el reflejo: todos los coches en negro (pintura, cristales, ruedas y luces) y, al volver a salir así en la foto, hasta el
  final de la carrera (visto en un OnePlus 12). Ahora la foto se revisa antes de filtrarla, los materiales no escriben
  esos píxeles (`src/render/pixelSano.js`, del mapa) y el posproceso los aparta, que el resplandor y el desenfoque de
  velocidad los convertían en manchas y rayas. En los sombreadores propios, nada de `pow()` de un número que pueda ser
  negativo: no está definido, y las estelas de los pilotos daban así píxeles inválidos en la mitad o más de los fotogramas de
  noche. Las luces que se suman usan `ADITIVO` (`src/render/mezcla.js`, del mapa), que no toca el alfa: ahí va la marca
  del suelo mojado. No se sabe qué píxel lo empezó en aquel teléfono; está reproducido metiendo uno a mano.

**Instalar.** En el menú principal, junto a la versión, sale el botón **Instalar** cuando el navegador lo permite
(Chrome, Edge, Samsung Internet; en ordenador también). En iPhone y iPad el botón explica el camino de Safari:
Compartir → «Añadir a pantalla de inicio». Instalado, el juego tiene su icono, se abre sin barras y apaisado.

**Sin conexión y arranque rápido.** `sw.js` (un service worker) guarda al instalarse la página y todo el código
(189 ficheros, 5,7 MB) y, sobre la marcha, cada fichero del mapa, de los coches y del sonido que se va pidiendo (unos
60 MB que no se vuelven a bajar) y las teselas de ortofoto vistas (260 como mucho). La segunda vez el juego abre en un
par de segundos, también sin red; lo único que necesita conexión son las clasificaciones y las salas en línea. Solo
guarda un fichero si su contenido es exactamente el de esa versión (compara su huella), así que nunca mezcla dos
versiones.

**Versión y actualizaciones.** La versión (`VERSION` en `src/game/config.js`, ahora **0.29.0**) se ve pequeña en la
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
| `assets/models/racecars.min.glb` | Los coches del juego (se generan con `tools/blender` y se comprimen con `tools/modelos`) |
| `assets/models/racecars_int.min.glb` | Los habitáculos de la vista interior (`tools/blender/build_interiors.py`, comprimidos igual) |
| `assets/models/*cars*.glb` sin `.min` | Los de la 0.27, sin comprimir (el Urbano, el de antes): los piden las versiones hasta esa. No se borran ni se cambian |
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

**Edificios en cuadros compactos** (mapa del 2027-01-01). Los muros y tejados de todo el pueblo van ahora en 102 cuadros
siempre puestos, en vez de dos mallas por manzana (lo cuenta el README de Gavá City). En carrera (`llamadas.mjs`,
1600×900), la imagen pasa de 427 a 287 llamadas de dibujo en Centre (media) y de 317 a 288 en Can Tintorer (alta), y la
pasada previa de alta, de 237 a 210. Lo que el juego espera detrás de la pantalla de carga lo dice
`buildings.readyAround()`, que usa `readyAround` de `src/game/world.js`: `buildings.chunks` ya solo lleva los balcones
(las manzanas construidas, para las pruebas, las cuenta `buildings.built`). En `update()` del mundo, el terreno y los
árboles van detrás del cielo: en la pasada del sol solo dibujan lo que cabe en su mapa de sombras.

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

Todas las pruebas de una vez, una detrás de otra y con prioridad baja (unas dos horas con la gráfica por software; deja
el registro de cada una en `tools/test/registros/` y un resumen al final):

```bash
bash tools/test/todas.sh             # todas
bash tools/test/todas.sh rapidas     # solo las de lógica y las de siempre (flujo, móvil, deslizar, negro, pwa)
SOLO="danos clima" bash tools/test/todas.sh
```

Pruebas sin navegador (física, vueltas de los rivales, carreras completas y validación del servidor):

```bash
node --import ./tools/test/three-hook.mjs tools/test/vuelta.mjs centre todos 1
```

```bash
node --import ./tools/test/three-hook.mjs tools/test/carrera.mjs bruguers garraf 5
```

La dificultad (`tools/test/dificultad.mjs`, sin navegador): `comprueba` (unos 4 minutos, en `todas.sh`) da la vuelta
lanzada del rival más rápido y del más lento de cada nivel en todos los circuitos con todos los coches y mira que vayan
al ritmo de su medalla y que de un nivel a otro se note (un 3 % por vuelta o más); `carreras [circuito,…]` corre
carreras enteras con la goma y un «jugador» a ritmo de cada medalla que sale el último, y dice en qué puesto acaba en
cada nivel; `tabla` vuelve a medir los mandos y escribe `src/game/data/ritmos.js` (hay que pasarlo cuando cambien la
física, los coches, los circuitos o `mandos`, después de las referencias de las medallas).

`vuelta.mjs todos todos 2` da dos vueltas a cada circuito con cada coche (unos minutos) y es la prueba de
referencia del piloto automático: no debe fallar ninguna. Con `DONDE=1` dice dónde golpea cada coche (y `carrera.mjs`,
dónde se recoloca cada uno). Cuando un coche se sale, `tools/test/traza.mjs` y
`tools/test/traza_fina.mjs` enseñan los segundos anteriores (mandos, guiñada, carga y deslizamiento de cada eje), y
`tools/test/lento.mjs <circuito> <coche>` dice dónde se queda parado y qué controles cruza por fuera de su ancho (una
vuelta el doble de larga en `vuelta.mjs` es un control que no contó).
`tools/test/flujo.mjs` recorre los menús de verdad con teclado en un navegador sin ventana (portada → sitio →
recorrido → coche → carrera → pausa) y guarda una captura de cada pantalla.
`tools/test/movil.mjs [movil|movil-pequeno|movil-ancho|movil-vertical|tableta|tableta-vertical]` hace ese mismo
recorrido **tocando la pantalla** en un teléfono o una tableta emulados (pisa el acelerador táctil 5 s) y revisa cada
pantalla: nada fuera, botones de 40 px, letra de 9 px (`PANTALLAS=1` añade ajustes, clasificaciones y créditos).
`tools/test/circuitos.mjs [ancho] [alto] [movil]` prueba el menú de circuitos: los sitios, sus recorridos, a dónde lleva
cada camino (carrera, modos, sala) y que nada se corta ni se pisa (hasta 844×340, un móvil con las barras del navegador); `tools/test/zonas.mjs`, sin navegador, que ningún
circuito se quede fuera. `tools/test/cuentas.mjs` (con el servidor local en marcha) prueba la cuenta en línea con dos
navegadores que se llaman igual: el aviso, el código, los tiempos juntos, los récords de uno en el otro, y salir de la
cuenta o sacar al otro.
`tools/test/deslizar.mjs [movil|tableta]` conduce una contrarreloj con dos dedos en un teléfono o una tableta
emulados (uno en el gas, otro deslizando) y comprueba el giro con el dedo: sin flechas, la zona bajo los botones, cuánto
gira a medio recorrido y a fondo, que el coche gira, que al pasarse y volver gira en el acto, que al levantar el dedo
vuelve al centro con el gas aún pisado, que arrastrar desde un botón no gira, dos dedos en la zona, la pausa y el
ajuste de inclinar; también que el deslizar no se ve (ni guía ni aviso), que el velocímetro va arriba junto a las
vueltas y la vibración en los golpes (de serie, más larga cuanto más fuerte, una cada 0,15 s, nada con el ajuste
quitado); deja una captura al empezar y otra girando.
`tools/test/vista.mjs [circuito …]` (en `todas.sh`) comprueba que nada tapa el coche: la vuelta de cámara de la
presentación en cada puesto de salida de cada circuito, antes y ahora (con edificios o muros por medio, y para saber
con copas por medio o la cámara dentro de una), y la cámara metida en la copa de un árbol junto a la salida mirando al
coche, con las hojas pintadas de verde: cuánto verde hay sobre el coche con el aclarado y sin él (capturas
`vista-hojas-con.png` y `vista-hojas-sin.png`), y lo que cuesta dibujarlo.
`tools/ui_capturas.mjs --tam=844x390,667x375,1024x768t,1920x1080` saca las 61 pantallas de la interfaz con datos de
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
`tools/test/llamadas.mjs ["q=medium"] [circuito] [ancho] [alto]` cuenta las llamadas de dibujo de un fotograma por
pasada (imagen, sombras, reflejo) y por objeto (`MODO=carrera` con siete rivales, `FILAS=` cuántas filas enseña), y
`tools/test/parrilla.mjs [nombre] [calidad] [circuito]` saca la foto de la parrilla parada con su cuenta: son la vara
de medir del dibujo cuando la máquina está ocupada y los milisegundos no son de fiar.
`tools/test/compara_vueltas.mjs <antes.log> <despues.log>` compara dos tandas de `vuelta.mjs todos todos 2` (88 vueltas
de prueba del piloto automático): por circuito y en total, la mejor vuelta, los golpes, los golpes fuertes y el tiempo
fuera del asfalto. Es la vara de medir de cualquier cambio en el mapa, en el generador de circuitos o en el piloto.
`tools/test/recorre.mjs <circuito> [paso=60]` coloca el coche cada tantos metros de la pista y junta las fotos de la
cámara de carrera en hojas numeradas, para repasar el mapa calle a calle sin conducir (`ALTO=1` añade la vista cenital).

**Lo que cuesta dibujar los coches.** Cada coche son muchas piezas, y cada pieza es una llamada de dibujo en la imagen
y otra en las sombras; con siete rivales los coches eran más de la mitad de las llamadas del fotograma. Ahora
(`src/game/carModel.js`): en las sombras solo entran la carrocería, las ruedas y el alerón (cristales, faros y cromados
no dan una sombra que se distinga); lo menudo de las ruedas (pinzas, tornillos, tapacubos) solo se dibuja cerca, y el
modelo sencillo entra antes según la calidad (`FINO` y `LEJOS`: a 11 y 24 m en baja, 16 y 34 en media, 28 y 45 en alta;
el alerón se queda hasta los 45 m en todas); la cabina detallada solo se dibuja desde fuera en alta y ultra (desde
dentro, siempre). Medido en carrera en Les Bòbiles con siete rivales (`MODO=carrera tools/test/llamadas.mjs`, imagen +
sombras): en baja, de 535 + 279 a 410 + 165 llamadas (−29 %); en media, de 536 + 288 a 437 + 187 (−24 %); en alta, la
parrilla entera pasa de 932 a 721. La foto de la parrilla es la misma.
**Más ligero en el móvil** (2026-12-20). Las cuatro ruedas de cada coche se dibujan juntas: cada pieza (neumático,
llanta, disco, tornillos, pinza) es una malla con cuatro instancias que `_ruedas()` pone donde están los pivotes, en
vez de una malla por rueda y pieza. Son 7 llamadas en vez de 28 por coche, y en las sombras 2 en vez de 8. Los pivotes
siguen en la escena, para el clima y la repetición. Además, el mapa (Gavá City) oculta las mallas con instancias que
no tienen ninguna que dibujar, calcula los árboles al vuelo sin guardar una matriz por árbol (unos 100 MB menos de
memoria) y en el móvil carga la foto del suelo y el mapa de mezcla de suelos a media resolución (`src/core/bigTexture.js`, que
sustituye a la `loadBig` que había aquí; 112 MB menos de gráfica). Medido en carrera en Les Bòbiles con rivales, en un móvil apaisado
de 844×390 (`MODO=carrera tools/test/llamadas.mjs "q=low" cantintorer 844 390`, imagen + sombras): en baja, de 430 + 164
a 272 + 114 llamadas (−35 %); en media, de 443 + 181 a 299 + 129 (−31 %), con los mismos triángulos. Con el procesador
frenado cuatro veces, como el de un móvil (`FRENO=4 PARTES=1 tools/test/rendimiento.mjs "q=low&pr=0.85" 15 844 390`):
el dibujado pasa de 20,1 a 17,1 ms por fotograma, la actualización del mundo de 2,75 a 1,45 ms (los árboles de 1,9 a
0,9) y los fps de 25,9 a 29,8 en baja y de 22,3 a 26,6 en media. `FRENO=` frena el procesador y `PARTES=1` desglosa
lo que se lleva cada pieza del mundo; `llamadas.mjs` cuenta también las llamadas vacías.

**Como mucho 60 fps en móviles y tabletas** (2026-12-21). Los móviles de 90, 120 o 144 Hz se calentarían y gastarían
batería sin que se note más suavidad; el ordenador dibuja a lo que pida su pantalla. `src/main.js` pasa cada llamada de `requestAnimationFrame` por el tope del mapa
(`src/core/frameCap.js`, que viene de Gavá City): suma el tiempo entre llamadas y dibuja cuando se junta un
fotograma entero. Así 120 Hz dibuja uno de cada dos refrescos, 90 Hz dos de cada tres, 144 Hz alterna dos y tres, y
60 Hz no se salta ninguno. Qué es un móvil lo dice `isMobileDevice()` de `src/core/quality.js` al cargar, también
con la calidad elegida a mano en Ajustes. Antes eso solo lo miraba `detectTier`, que con una calidad elegida no se
llama, y ese móvil se quedaba sin los ahorros de memoria. `?fps=N` lo pone en cualquier aparato y `?fps=0` lo quita.
`tools/test/tope_fps.mjs` (en `todas.sh`) lo comprueba en una contrarreloj con una pantalla de mentira (un
`requestAnimationFrame` cambiado que salta a la frecuencia que se le diga) y, para el móvil, el agente de usuario de
un Android. `rendimiento.mjs` cuenta ahora los fotogramas dibujados, no las llamadas.

**Sin tirones al empezar la carrera** (2026-12-21). Lo que pedían los primeros fotogramas de la presentación se hace
ahora con la pantalla de carga delante (`play()` en `src/main.js`):
- los sombreadores de los coches, de su interior y de las piezas que se sueltan en los golpes (`compila()` en
  `src/game/world.js`, `Danos.listo` en `src/game/danos.js`), y el primer uso de cada programa, que three hace al
  dibujar por primera vez y que son consultas a la gráfica que paran todo;
- el plano del minimapa con el HUD ya montado (`prepara()` en `src/ui/hud.js`);
- los motores del sonido: la voz de tu coche (unos 80 nodos), las voces de los rivales y las ondas de cada motor
  (`Motores.prepara` en `src/game/audio/motor.js`);
- en Gavá City, los edificios singulares reciben el ajuste del clima en cuanto aparecen, y no hasta 64 fotogramas
  después (antes se compilaban dos veces, la segunda ya en la presentación; también al acercarse a uno en carrera).

En el ordenador (1600×900, alta), el peor fotograma de la presentación pasa de 458 a 104 ms, y los programas que se
compilan en ella pasan de 22 a 2. En un móvil emulado con el procesador frenado cuatro veces (844×390, media) pasa de
559 a 151 ms. En la cuenta atrás y los primeros 20 s de carrera, como mucho algún fotograma suelto. A cambio, la
pantalla de carga dura algo más: unos 0,6 s en ese móvil y 0,8 s en el ordenador.
`node tools/test/arranque.mjs [movil|ordenador] [freno] [calidad]` lo mide: pide una carrera desde el menú y apunta
cada fotograma de la carga, la presentación, la cuenta atrás y los primeros 20 s con el piloto automático. De cada
tirón dice qué pasó en él (subidas a la gráfica, sombreadores compilados, cada parte del mundo, la sesión, el HUD y
los cambios de resolución); `TRAZA=1` lo detalla y `PROGRAMAS=1` lista cada programa nuevo con su fase.

**Los coches, comprimidos** (2027-01-02). Los modelos de los coches viajaban sin comprimir: 10,7 MB de los 49 de la primera
visita. Ahora son 3,5 (`racecars.min.glb`, 1,9 en vez de 7,1; los habitáculos, 1,3 en vez de 3; los aparcados, 0,27 en vez
de 0,65). `tools/modelos/comprime.mjs` los lee con glTF Transform, redondea los vértices a una rejilla de 0,06 mm (la misma para
todas las piezas: no se abren rendijas) y los empaqueta con meshopt; después los vuelve a abrir y los compara con el
original triángulo a triángulo, y si algo no cuadra no escribe nada. El juego los abre con `src/core/gltf.js`, del mapa, y
recibe lo mismo que antes, números con coma en metros: de eso dependen los daños, las piezas que se sueltan y las
cabinas. La herramienta se instala aparte (`cd tools/modelos && npm install --ignore-scripts --no-bin-links`) y el juego no la
usa. Blender 5.3 abre los comprimidos tal cual; `--abre` deshace la compresión para lo que no los entienda, como
`tools/blender/check_racecars.py`. Lo vigila `node --import ./tools/test/three-hook.mjs tools/test/modelos.mjs`.

**Un fichero que cambia de formato cambia de nombre.** Los comprimidos llevan `.min.glb` y los de antes siguen en la web sin
tocar. Quien ha abierto el juego una sola vez tiene guardado el código, pero no los coches: su versión vieja los pide a la
web nueva, y con el nombre de siempre habría recibido unos que no sabe abrir y se habría quedado en la pantalla de carga,
sin llegar al botón «Actualizar». Al instalarse, una versión nueva trae también los coches si el jugador ya los tenía
guardados: así quien actualiza y abre sin red no se queda sin ellos. `node tools/test/actualiza.mjs` hace ese camino de
verdad, desde la versión publicada (`origin/main`, o la referencia de git que se le diga) hasta esta: un minuto, y hay que
pasarla antes de publicar cuando cambie un fichero de `assets`. Sin los modelos (la red, o un navegador sin WebAssembly) se juega con coches de cajas.

**Las sombras de los árboles se mueven** (2027-01-02). Es del mapa (README de Gavá City, «El viento, también en la
sombra»): hojas, ramas y sombra con el mismo viento. `node tools/test/viento.mjs [low|medium|high]` comprueba que la sombra
de la calle cambie con viento y esté quieta sin él.

**La resolución se queda quieta en carrera** (2026-12-21). En el móvil, la resolución dinámica buscaba su nivel en cada
carrera: bajaba y subía de escalón en la presentación, la cuenta atrás y los primeros segundos (cada cambio rehace el
lienzo y los búferes del posproceso, un tirón a la vista), y en un móvil frenado por el procesador, no por la gráfica,
seguía probando escalones más bajos que no servían de nada. Ahora el nivel se guarda en el aparato
(`gavacircuit.resolucion`) y cada carrera empieza en el suyo con la pantalla de carga delante, también al volver a abrir
el juego; con la pantalla de carga no se mide (lo que tarda ahí un fotograma es la carga, no el dibujo).
`tools/test/resolucion.mjs` (en `todas.sh`, unos 10 minutos) lo comprueba en un móvil emulado (844×390, procesador ×4,
media): corre la primera carrera de la sesión, otra seguida, y al volver a abrir el juego con la memoria y sin ella, y
cuenta los cambios de resolución a la vista de cada una.

**Y se decide entre carreras** (2026-12-26). El nivel guardado se buscaba en plena carrera y solo bajaba: una carrera con
otro programa ocupando la gráfica (o, en el móvil, varias con la salida frenada por el procesador) dejaba el juego
borroso para siempre. Ahora lo lleva `SceneGovernor` (`src/core/sceneGovernor.js`, del mapa): sube o baja un escalón
según cómo haya ido la carrera anterior entera, detrás de la pantalla de carga, y lo que no sirve se prueba cada vez menos.
Las reglas están en el README de Gavá City y en la cabecera del fichero. `tools/test/resolucion_logica.mjs [chivato]` las
comprueba sin navegador (2 segundos: gráficas ocupadas, móviles justos, ahorro de batería, salidas lentas, circuitos de
peso distinto, recuerdos estropeados) y `tools/test/resolucion_ocupada.mjs`, en el juego de verdad con tiempos de fotograma
de mentira.

**La calidad cambiada desde la pausa** se aplica al volver al menú, como dice la nota del ajuste: el lienzo, el mapa y
los coches se montan con ella, así que el juego se recarga (hasta la 0.24.0 no pasaba nada hasta recargar la página a
mano). Lo que se iba a enseñar (la copa, el podio, los circuitos si se pidió «Otro circuito», los carteles de logro sin
leer) y el modo elegido esperan al otro lado, tras el toque de la portada, y las vueltas por enviar (la del circuito y la
del reto de hoy) quedan apuntadas antes de mandar la primera, para que la recarga no se lleve ninguna. En línea no se recarga dentro de la sala, porque echaría de ella:
al salir. `tools/test/calidad_pausa.mjs [carrera] [reto] [copa] [sala]` lo comprueba con los menús de verdad.

`CIRCUITO=cantintorer tools/test/minimapa.mjs [fotos=6]` corre una carrera y saca recortes del minimapa con el plano
(circuito entero y girando), con la calle y el barrio que pone y lo que cuesta pintarlo (`MOVIL=1` en un teléfono).
`CIRCUITO=cantintorer tools/test/repeticion.mjs [rivales=3]` corre una carrera de una vuelta con el piloto
automático, abre la repetición desde los resultados y la recorre: los planos que pone el realizador, las cámaras de
pista que encuentra, cada plano a mano en dos momentos, los mandos, que se escondan solos y que al salir se vuelva a
los resultados con la carrera en marcha; saca capturas de todo (`MOVIL=1` en un teléfono, `MODO=contrarreloj`).
`tools/test/negro.mjs [calidad]` busca fotogramas en negro en un teléfono emulado: en carrera, con la resolución
dinámica cambiando de escalón, girando el teléfono, al perder y recuperar el contexto WebGL y cuando no vuelve.
`tools/test/negros.mjs` (medio minuto) mete un píxel que no es un número, y otro infinito, en la foto de los reflejos y en
la escena y comprueba que no contagian a los coches ni dejan una raya; que el reflejo sigue siendo el de three; y que una
carrera de noche en seco no tiene píxeles inválidos ni suelo marcado como mojado.
`node --import ./tools/test/three-hook.mjs tools/test/derrape.mjs [coche|todos]` prueba el derrape en llano: curvas de
90° a 60, 90, 120 y 160 km/h sin derrapar, con freno y volante y con freno de mano (que no trompee, que se enderece,
que derrapando se gire más cerrado que con agarre) y un derrape sostenido de 4 s.
`node tools/test/audio_motores.mjs [coche …]` renderiza los motores sin altavoces: un recorrido de 18 s por coche
(ralentí, acelerón, barrido hasta la línea roja, corte, retención, marchas y reducciones), regímenes fijos, un rival que
pasa, la llegada de las grabaciones a media carrera, el navegador que no sabe decodificarlas, los derrapes y golpes uno a
uno, y lo que cuesta. Comprueba que no haya chasquidos ni recortes, que las explosiones vayan a rpm × cilindros / 120 y que el
nivel sea el de antes, y deja `despues_<coche>.wav` y `efectos.wav` en `tools/audio_pruebas/wav/` (con `ANTES=1`, los
mismos con la síntesis: `antes_<coche>.wav`).
`node tools/audio_pruebas/pruebas.mjs --puerto=8140` pasa las pruebas del sonido (nivel, tono, textura, chirrido,
mezcla con la música, coste y compatibilidad) con el juego servido en ese puerto, y deja WAV para escuchar en
`tools/audio_pruebas/wav/`.
`tools/test/pwa.mjs` comprueba la aplicación instalable de verdad: manifiesto e iconos, que el navegador la dé por
instalable, que el service worker guarde el juego, que abra sin red y que una versión nueva espere y entre con el
botón «Actualizar».
`node tools/test/perfil.mjs [logica]` prueba el perfil del piloto: primero en node (medallas, niveles, títulos, logros
y que se guarde) y después en un navegador sin ventana con el piloto automático (una carrera que apunta estadísticas,
medalla, logros y su cartel, una contrarreloj, una carrera abandonada y la página Piloto).
`node tools/test/campeonato.mjs [logica]` prueba el campeonato: la lógica en node (puntos, flechas, parrillas, premios,
copas que se abren, repetir, abandonar, un modo nuevo) y la Copa Can Tintorer entera por los menús con el piloto
automático: empezar, recargar la página y seguir, repetir una prueba, salir a medias de otra y terminar en el podio.
Las dos van con el cerrojo de siempre (`flock /tmp/claude-1000/gc-pruebas.lock nice -n 15 …`).

### El sonido

`src/game/audio.js` es la mezcla y lo que usa el resto del juego. Los motores, derrapes y golpes salen de
`assets/audio/` (31 ficheros, 3,55 MB en total, FLAC mono a 32 kHz, que decodifican todos los navegadores actuales y no
deja huecos en los bucles). Se piden después del primer gesto, de uno en uno y sin bloquear nada: primero el coche que se
conduce, luego los efectos y luego los demás coches (`src/game/audio/muestras.js`). Mientras no están, o si no se pueden
bajar o decodificar, suena la síntesis de antes (motor por explosiones en `motorWorklet.js` y, sin AudioWorklet,
osciladores), y cuando llegan toman su sitio con un fundido.

- **Cómo se hacen**: `tools/audio/construye.py` genera todo `assets/audio/` a partir de las grabaciones originales, que no
  están en el repositorio (carpeta `sounds/`, ver «Sonidos»). Sigue las vueltas de cada toma por sus armónicos y fija
  dónde empieza cada ciclo del motor; quita retumbe, zumbido y ruido que no casa con las vueltas; pasa el motor grabado a
  los cilindros del coche (a igual frecuencia de explosión); junta varias tomas y micrófonos, en fase, en una subida
  continua de ralentí a línea roja (a fondo) y una bajada (soltando gas) de 10 a 12 s; ecualiza e iguala. Deja en
  `sonidos.json` la muestra donde empieza cada ciclo. `--mide` compara las vueltas medidas con las anotadas, `--solo=`
  rehace una parte y `--wav carpeta` saca las tiras para escucharlas. Necesita numpy y scipy
  (`PYTHONPATH=/media/alejandro/WDBLACK4T/GavaNite/tools/pylibs`), sox, lame y flac.
- **Cómo suenan**: `granoWorklet.js` busca en la grabación los ciclos que iban a las vueltas de ahora (± 4,5 %), avanza por
  ella unas décimas de segundo y salta a otro sitio parecido con un fundido de un ciclo. Funde carga y retención según
  el gas y corta la inyección en la línea roja. Los rivales llevan la misma grabación con una lectura más barata, y su
  distancia, paneo y Doppler.
- **Lo que cuesta** (medido con `audio_motores.mjs`; entre paréntesis, la síntesis de antes): `audio.frame()` 32 µs por
  fotograma con un coche (32) y 74 con ocho (81). En el hilo del sonido, por cada bloque de 2,67 ms, el coche que se
  conduce 2,4–3,7 µs (4,2) y cada rival 1,2–1,8. Todo el sonido de 12 s con ocho coches se calcula en 1 497 ms (1 344).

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

Las carrocerías se construyen todas con `build_racecars.py` (unos minutos) o una sola, sin tocar las demás:

```bash
blender -b --factory-startup -P tools/blender/build_racecars.py -- --only urbano --out tools/blender/cache/uno.glb
node tools/modelos/comprime.mjs --abre assets/models/racecars.min.glb tools/blender/cache/base.glb
python3 tools/blender/swap_car.py tools/blender/cache/base.glb tools/blender/cache/uno.glb tools/blender/cache/racecars.glb
node tools/modelos/comprime.mjs tools/blender/cache/racecars.glb assets/models/racecars.min.glb
```

`swap_car.py` cambia ese coche en un fichero que ya tiene los cuatro y deja los otros tres como estaban. Vale igual para los
habitáculos (`build_interiors.py -- --lod 1 --only urbano`, y `--ordena` al comprimir). La base es siempre el `.min.glb` del
juego, abierto con `--abre`. **Ojo:** `assets/models/racecars.glb` y `racecars_int.glb` son los de la 0.27, con el Urbano viejo:
partiendo de ellos, al rehacer otro coche volvería el Urbano de antes. Al rehacer un coche hay que volver a medir las cajas de
sus piezas sueltas (`PIEZAS` en `src/game/carModel.js`), mirar dónde cae la cámara del capó (`hood_cam` en los `extras` del
modelo o `hoodCam` en `src/game/cars.js`) y rehacer su habitáculo, que se recorta con su misma
carrocería y no puede asomar por ella. Las cajas y el habitáculo los comprueba `tools/test/modelos.mjs`.

Los habitáculos se construyen en Blender con `tools/blender/rc_interior.py` (asientos, salpicaderos, volantes, relojes,
puertas, jaula) y la función `interior()` del módulo de cada coche, a partir de la marca `# cockpit`:

```bash
bash tools/blender/int.sh rambla "driver,ahead,dash,back"
```

enseña el habitáculo de un coche desde el asiento (hoja en `tools/blender/cache/it/int_<coche>.jpg`; con `--open`, sin
techo y en arcilla), y

```bash
blender -b --factory-startup -P tools/blender/build_interiors.py -- --lod 1 --out tools/blender/cache/racecars_int.glb
node tools/modelos/comprime.mjs tools/blender/cache/racecars_int.glb assets/models/racecars_int.min.glb --ordena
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
- **El servidor**: `bash server/publicar_servidor.sh` lo publica en Cloudflare preguntando antes de tocar la cuenta
  (crea la base de datos la primera vez; `--prueba` hace solo lo local); los pasos a mano, en `server/README.md`. Hay
  que volver a publicarlo cada vez que cambien los circuitos o la comprobación de vueltas. Las salas en línea usan el
  servidor `multijugador` ya publicado, que no necesita nada nuevo para este juego. Si una versión trae cambios en los
  dos, **primero el servidor y después la web**: el juego de antes sigue entendiéndose con el servidor nuevo, y el nuevo
  con el de antes se queda sin cuentas.

## Créditos y licencias de los datos

- Ortofoto, relieve y cartografía: **Institut Cartogràfic i Geològic de Catalunya (ICGC)**, CC BY 4.0.
- Calles y edificios: **© colaboradores de OpenStreetMap**, ODbL.
- Motor gráfico: [three.js](https://threejs.org), licencia MIT.
- Coches, interfaz, música y sonidos sintetizados: hechos para este juego.

### Sonidos

Los motores, derrapes, golpes y cristales están hechos con estas grabaciones de [freesound.org](https://freesound.org),
todas de dominio público (**CC0 1.0**): no obligan a citar, pero gracias. Las originales no se distribuyen aquí; para
rehacer `assets/audio/` hay que bajarlas a `sounds/`.

| Dónde suena | Grabación | Autor | Licencia |
| --- | --- | --- | --- |
| Urbano Uno; Garraf RS al soltar gas | [acceleration-sweep-4062](https://freesound.org/s/162499/), [17 shortsweep distant](https://freesound.org/s/162500/), [17 shortsweep d6](https://freesound.org/s/162501/), [18 medsweep 4062](https://freesound.org/s/162502/), [17 medsweep distant](https://freesound.org/s/162503/), [17 medsweep d6](https://freesound.org/s/162504/), [19 500 distant](https://freesound.org/s/162505/), [19 500 d6](https://freesound.org/s/162506/), [19 500 4062](https://freesound.org/s/162507/), [19 2500 distant](https://freesound.org/s/162508/), [19 2500 d6](https://freesound.org/s/162509/), [19 2500 4062](https://freesound.org/s/162510/), [20 6500 distant](https://freesound.org/s/162511/), [20 6500 d6](https://freesound.org/s/162512/), [20 6500 4062](https://freesound.org/s/162513/), [21 500 distant](https://freesound.org/s/162514/), [21 500 d6](https://freesound.org/s/162515/), [21 500 4062](https://freesound.org/s/162516/), [21 2500 distant](https://freesound.org/s/162517/), [21 2500 d6](https://freesound.org/s/162518/) | chippy569, «The Dyno Sessions: 190E» | CC0 |
| Rambla GT | [Dr015 dyno run, GM Holden V8 supercharged 951hp](https://freesound.org/s/177184/), [Dynomometer pulls 1700hp](https://freesound.org/s/213665/) | Ears68 | CC0 |
| Rambla GT, a bajas vueltas | [Mustang 9](https://freesound.org/s/205511/) | vacekh | CC0 |
| Garraf RS | [Import car revs on chassis dyno with turbo](https://freesound.org/s/496171/) | editboy23 | CC0 |
| Marina Hyper; ralentí del Rambla GT | [Ferrari 360 Spider engine sound](https://freesound.org/s/241083/) | pritzproductions | CC0 |
| Marina Hyper, arriba | [F-1 racecar, idle and race start demo](https://freesound.org/s/181187/) | Ears68 | CC0 |
| Derrapes | [S07 02 3 cars in skid sequentially](https://freesound.org/s/675270/), [S07 01 big optical car skids](https://freesound.org/s/675271/), [S36 12 car in and skids several connected pieces](https://freesound.org/s/675276/), [S36 17 car skid on dirt no engine](https://freesound.org/s/675277/), [S36 15 car skids dirt](https://freesound.org/s/675282/) | craigsmith, «SSE Vintage Vehicles: Cars 2» | CC0 |
| Golpes, cristales y piezas | [S10 21 pottery fall and breaks several takes](https://freesound.org/s/675897/), [S38 24 big heavy car crash](https://freesound.org/s/675902/), [S37 31 cadillac in skids rear ends car bright](https://freesound.org/s/675903/), [S37 03 car hits two phone booths metal glass](https://freesound.org/s/675911/), [S37 09 car in and around corner with skids hits metal](https://freesound.org/s/675912/), [S37 08 car in breaks hits trash can](https://freesound.org/s/675913/), [S37 10 car in long skid pause crashes](https://freesound.org/s/675915/) | craigsmith, «SSE Vintage Destruction 1» | CC0 |
