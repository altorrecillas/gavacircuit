// Los circuitos llevan el nombre de los barrios de Gavà por los que pasan (tal como los escribe el Ayuntamiento) y el id
// en minúsculas y sin acentos. Hay tres tipos (tipo):
//   circuito  vuelta larga que une dos o más barrios vecinos (2 a 5 km, de un minuto y cuarto a tres minutos por vuelta)
//   tramo     de un punto a otro, una sola pasada
//   sprint    vuelta corta dentro de un solo barrio (0,5 a 1,6 km, vueltas de menos de un minuto y cuarto)
// El orden de esta lista es el del menú: circuitos, tramos y sprints, cada grupo de fácil a difícil.
// La Sentiu no tiene circuito todavía: el barrio queda fuera del mapa (acaba en x = -3500 y el barrio está en x = -3900)
// y su carretera cruza una zona sin detalle (sin calzada ni arbolado dibujados). Hay que ampliar antes el mapa base.
// Dónde cae cada barrio: tools/circuitos/barrios.mjs (nodos place=neighbourhood de OSM).
// Por dónde pasa cada circuito: puntos de paso sobre el mapa (x este, z sur, en metros), en orden. Un punto puede
// llevar delante un trozo del nombre de la calle para engancharse a ella: ['Eramprunyà', -1650, -1985].
// Un cuarto número es el radio de la zona de paso (25 m si no se da); con 0 se pasa justo por el nudo más cercano
// (para elegir una de las dos calzadas de una avenida: tools/circuitos/calzadas.mjs dice dónde está cada una).
// El trazador (construye.mjs) une los puntos por las calles más anchas y rectas, sin repetir tramo.
//   cerrado   circuito (vuelve a la salida) o tramo de un punto a otro
//   salida    dónde va la línea de salida (se engancha al punto más cercano de la pista)
//   unePuntas el mapa parte algunas calles en trozos que no llegan a tocarse (1–2 m): con esto el trazador los une
// Enlaces a mano (solo para los circuitos con unePuntas): trozos de calzada que al mapa le faltan y dejan la calle
// cortada para el trazador. [x0, z0, x1, z1]: une los nudos más cercanos a esos dos puntos.
export const ENLACES = [
  [-1484, -948, -1481, -950],     // Joan Carles I, calzada hacia el noroeste: 4 m sin dibujar antes de entrar a la rotonda de Joanot Martorell
  [-1955, -1667, -1960, -1668],   // Joan Carles I a la salida de la rotonda de Sant Lluís: 5 m sin dibujar
  [-1971, -1686, -1974, -1700],   // Joan Carles I pasada la rotonda de Sant Lluís: la calzada ancha empieza 14 m más allá
  [-2104, -1786, -2102, -1790],   // y acaba 4 m antes del trozo que llega a la rotonda de la carretera de Begues
  [-2290, -1359, -2289, -1379],   // calle de l'Argila: el puente sobre el torrente (los puentes no entran en la red)
  [186, 1344, 188, 1359],         // avenida del Mar: puente sobre la corredora
  [199, 1664, 199, 1675],         // avenida del Mar: otro puente pequeño
  [197, 2335, 197, 2398],         // avenida del Mar: el puente sobre la autovía de Castelldefels
  [-1760, -790, -1757, -789],     // avenida del Vuit de Març: 3 m sin dibujar antes de la carretera d'Enllaç
];
export const DEFINICIONES = [
  {
    id: 'colomeres-perebori', tipo: 'circuito', nombre: 'Les Colomeres – Can Pere Bori', lugar: 'Avenida de l\'Eramprunyà', dificultad: 1, cerrado: true, vueltas: 4,
    descripcion: 'La vuelta rápida: la calle de Sant Lluís, Joan Carles I, la avenida de l\'Eramprunyà de punta a punta y la rotonda de la plaza de Catalunya.',
    paso: [['Sant Lluís', -1650, -1745], ['Sant Lluís', -1900, -1660], ['Avinguda de Joan Carles', -2080, -1769], ['Eramprunyà', -2050, -1960], ['Eramprunyà', -1620, -2010], ['Eramprunyà', -1336, -1951], [-1280, -1923, 14], ['Sant Lluís', -1400, -1840]],
    salida: [-1650, -1745], unePuntas: true,
  },
  {
    id: 'tintorer-tries', tipo: 'circuito', nombre: 'Can Tintorer – Can Tries', lugar: 'De la rambla a la montaña', dificultad: 2, cerrado: true, vueltas: 3,
    descripcion: 'Dos barrios en una vuelta: la calle de la Riera de Sant Llorenç a fondo hasta las calles de los ríos de Can Tries, la bajada por la calle de Can Tries y la vuelta por la rambla de Pompeu Fabra.',
    paso: [['Riera de Sant Llorenç', -1550, -2255], [-1840, -2310], ['Riera de Sant Llorenç', -2000, -2360], ['Riera de Sant Llorenç', -2245, -2484], ['Riu Ebre', -2340, -2452], ['Riu Segre', -2360, -2397], ['Riu Fluvià', -2312, -2389], ['Riu Anoia', -2259, -2408], ['Can Tries', -2000, -2240], ['Joan I', -1860, -2200], ['Pompeu Fabra', -1700, -2140], ['Pompeu Fabra', -1420, -2105], ['Lluís Millet', -1350, -2165]],
    salida: [-1550, -2255], unePuntas: true,
  },
  {
    id: 'bobiles-diagonal', tipo: 'circuito', nombre: 'Les Bòbiles – Diagonal', lugar: 'De la avenida de les Bòbiles a la Diagonal', dificultad: 2, cerrado: true, vueltas: 3,
    descripcion: 'La avenida de les Bòbiles, la calle de Sant Lluís cruzando Joan Carles I, la avenida Diagonal y la vuelta por la calle de Sant Pere.',
    paso: [['Bòbiles', -2000, -1420], ['Bòbiles', -2100, -1480], ['Sant Lluís', -2080, -1590], ['Sant Lluís', -1800, -1690], ['Dolors', -1680, -1660], ['Diagonal', -1597, -1510, 8], ['Centre', -1460, -1437], ['Montflorit', -1425, -1400], ['Sant Pere', -1560, -1320], ['Sant Pere', -1700, -1262], ['Bòbiles', -1850, -1335]],
    salida: [-2000, -1420], unePuntas: true,
  },
  {
    id: 'ausiasmarch-angelaroca', tipo: 'circuito', nombre: 'Ausiàs March – Àngela Roca', lugar: 'Joan Carles I y Santa Creu de Calafell', dificultad: 2, cerrado: true, vueltas: 3,
    descripcion: 'Dos avenidas y dos barrios: Joan Carles I, las calles de Lluís Borrassà, Joan Maragall y Àngela Roca, y la carretera de Santa Creu de Calafell.',
    paso: [['Avinguda de Joan Carles', -1624, -1100], [-1740, -1240], ['Borrassà', -1500, -1205], ['Joan Maragall', -1280, -1240], ['Apel·les Mestres', -1090, -1222], ['Àngela Roca', -980, -1200], ['Santa Creu', -950, -1040], ['Avinguda de Joan Carles', -1250, -830]],
    salida: [-1620, -1100], unePuntas: true,
  },
  {
    id: 'gavamar', tipo: 'circuito', nombre: 'Gavà Mar', lugar: 'Junto a la playa', dificultad: 2, cerrado: true, vueltas: 3,
    descripcion: 'La recta de la avenida de Europa a toda velocidad y la vuelta entre pinos por la calle de los Tellinaires.',
    paso: [['Europa', 400, 2438], [987, 2367], [984, 2596], ['Tellinaires', 500, 2640], ['Tellinaires', -53, 2707], ['Amposta', -58, 2600]],
    salida: [400, 2438],
  },
  {
    id: 'gava', tipo: 'circuito', nombre: 'Gran Premi de Gavà', lugar: 'La vuelta a la ciudad', dificultad: 2, cerrado: true, vueltas: 2,
    descripcion: 'La vuelta entera a Gavà por sus avenidas: Joan Carles I de punta a punta, la avenida de l\'Eramprunyà, la rambla de Pompeu Fabra, la riera hasta la Barceloneta y la carretera de Santa Creu de Calafell.',
    paso: [['Avinguda de Joan Carles', -1603, -1078], ['Avinguda de Joan Carles', -1756, -1239, 0], ['Avinguda de Joan Carles', -1796, -1295, 0], ['Avinguda de Joan Carles', -1857, -1388, 0], ['Avinguda de Joan Carles', -1911, -1533, 0], ['Avinguda de Joan Carles', -2013, -1735, 0], ['Avinguda de Joan Carles', -2070, -1770, 0], ['Eramprunyà', -2050, -1960], ['Pompeu Fabra', -1700, -2140], ['Pompeu Fabra', -1420, -2105], ['Pompeu Fabra', -1150, -1960], ['Pompeu Fabra', -1065, -1850], ['Riera de Sant Llorenç', -935, -1846, 0], ['Riera de Sant Llorenç', -833, -1709, 0], ['Riera de Sant Llorenç', -700, -1660], [-465, -1660, 14], ['Santa Creu', -530, -1555], ['Santa Creu', -690, -1345], ['Santa Creu', -950, -1040], ['Avinguda de Joan Carles', -1250, -830]],
    salida: [-1620, -1100], unePuntas: true,
  },
  {
    id: 'centre-barceloneta', tipo: 'circuito', nombre: 'Centre – La Barceloneta', lugar: 'Del casco antiguo a la riera', dificultad: 3, cerrado: true, vueltas: 3,
    descripcion: 'La calle del Centre, la rambla de Maria Casas entre plátanos, la riera hasta la Barceloneta y la vuelta por la carretera, las calles de les Moreres y Artur Costa y la plaza de la Iglesia.',
    paso: [['Generalitat', -1040, -1312], ['Sant Joan', -1240, -1450], ['Centre', -1100, -1560], ['Rambla de Maria', -899, -1628, 6], ['Rambla de Maria', -980, -1760, 6], ['Riera de Sant Llorenç', -900, -1790], ['Riera de Sant Llorenç', -700, -1665], [-465, -1660, 14], ['Santa Creu', -530, -1555], ['Santa Creu', -690, -1345], ['Moreres', -765, -1343], ['Artur Costa', -900, -1310]],
    salida: [-1040, -1312], anchoMin: 3.5, unePuntas: true,
  },
  {
    id: 'canespinos', tipo: 'circuito', nombre: 'Ca n\'Espinós', lugar: 'Montaña de Gavà', dificultad: 3, cerrado: true, vueltas: 2,
    descripcion: 'La vuelta de montaña: se sube por la carretera de Begues, se baja por el camino de Ca n\'Espinós y se cierra por Joan Carles I.',
    paso: [[-2717, -1570], ['Sant Llu', -2100, -1580], ['Joan Carles', -2050, -1720], ['Gavà a Begues', -2271, -1790], ['Gavà a Begues', -2885, -1886], ['Gavà a Begues', -3323, -2039], ['Principal', -3270, -1720], ['Principal', -3150, -1560]],
    salida: [-2700, -1790], anchoMax: 3.6, anchoMin: 3,
  },
  {
    id: 'avmar', tipo: 'tramo', nombre: 'Avinguda del Mar', lugar: 'De la ciudad a la playa', dificultad: 2, cerrado: false, vueltas: 1,
    descripcion: 'El tramo de velocidad: sale de la ciudad por la avenida de Bertran i Güell, cruza la autopista y enfila los tres kilómetros de la avenida del Mar, recta entre campos, hasta Gavà Mar. Las rotondas son los únicos frenos.',
    paso: [['Bertran', -700, -935], ['Bertran', -450, -520], ['Avinguda del Mar', -290, -228], ['Avinguda del Mar', -130, 240], ['Avinguda del Mar', 150, 1190], ['Avinguda del Mar', 198, 1940], ['Avinguda del Mar', 197, 2300], ['Avinguda del Mar', 200, 2500], ['Avinguda del Mar', 201, 2640]],
    unePuntas: true, frenada: 150,
  },
  {
    id: 'bruguers', tipo: 'tramo', nombre: 'Bruguers', lugar: 'De la ciudad a la montaña', dificultad: 3, cerrado: false, vueltas: 1,
    descripcion: 'Tramo cuesta arriba: sale de la ciudad a fondo por la calle de l\'Argila, rodea la rotonda y trepa por la carretera de Begues, camino de Bruguers, entre curvas enlazadas, quitamiedos y nada de margen.',
    paso: [['Argila', -2250, -1119], ['Argila', -2292, -1300], ['Argila', -2270, -1462], ['Argila', -2190, -1650], ['Gavà a Begues', -2271, -1790], ['Gavà a Begues', -2885, -1886], ['Gavà a Begues', -3418, -2068]],
    anchoMax: 3.6, anchoMin: 3, rodadura: 60, frenada: 80, unePuntas: true,
  },
  {
    id: 'barceloneta-bobiles', tipo: 'tramo', nombre: 'La Barceloneta – Les Bòbiles', lugar: 'Por las carreteras del sur', dificultad: 1, cerrado: false, vueltas: 1,
    descripcion: 'Por las carreteras del sur: baja a fondo por la carretera de Santa Creu de Calafell hasta la rotonda de los Joncs, sube por la carretera d\'Enllaç y la avenida del Vuit de Març, ancha y recta, y acaba por la avenida de Joan Carles I, la de les Bòbiles y la cuesta de la calle de l\'Argila, en la plaza dels Forns.',
    paso: [['Santa Creu', -505, -1595], ['Santa Creu', -640, -1410], ['Santa Creu', -984, -984], ['Santa Creu', -1135, -781], [-1303, -579, 0], ['Enllaç', -1500, -560], ['Enllaç', -1700, -785], ['Vuit de Març', -1758, -830], ['Vuit de Març', -1745, -1150], ['Joan Carles I', -1785, -1290], ['Bòbiles', -1925, -1356], ['Bòbiles', -2124, -1487], ['Argila', -2196, -1585], ['Argila', -2189, -1722], ['Eramprunyà', -2100, -1893]],
    unePuntas: true,
  },
  {
    id: 'cantries-barceloneta', tipo: 'tramo', nombre: 'Can Tries – La Barceloneta', lugar: 'La riera de punta a punta', dificultad: 2, cerrado: false, vueltas: 1,
    descripcion: 'La riera de una punta a otra: sube a Can Tries por su calle y las de los ríos, baja a fondo por la calle de la Riera de Sant Llorenç, enlaza con la rambla de Pompeu Fabra y la avenida de la Riera y acaba en la Barceloneta, pasada la rotonda.',
    paso: [['Can Tries', -1905, -2128], ['Can Tries', -2077, -2259], ['Riu Anoia', -2259, -2408], ['Riu Fluvià', -2312, -2389], ['Riu Segre', -2360, -2397], ['Riu Ebre', -2340, -2452], ['Riera de Sant Llorenç', -2245, -2484], ['Riera de Sant Llorenç', -2000, -2360], ['Riera de Sant Llorenç', -1550, -2255], ['Riera de Sant Llorenç', -1350, -2225], ['Lluís Millet', -1350, -2165], ['Pompeu Fabra', -1250, -2040], ['Pompeu Fabra', -1100, -1890], ['Riera de Sant Llorenç', -935, -1846, 0], ['Riera de Sant Llorenç', -833, -1709, 0], ['Riera de Sant Llorenç', -700, -1660], [-465, -1660, 14], ['Santa Creu', -530, -1555], ['Santa Creu', -625, -1430]],
    unePuntas: true,
  },
  {
    id: 'canespinos-centre', tipo: 'tramo', nombre: 'Ca n\'Espinós – Centre', lugar: 'De la montaña al casco antiguo', dificultad: 3, cerrado: false, vueltas: 1,
    descripcion: 'De la montaña al casco antiguo: baja la calle Principal de Ca n\'Espinós entre curvas, sigue el camino de Ca n\'Espinós hasta la plaza dels Forns, cruza la ciudad por la calle de Sant Lluís y la avenida Diagonal y acaba por la calle del Centre, estrecha y entre casas viejas, junto a la Rambla.',
    paso: [['Principal', -3420, -1971], ['Principal', -3270, -1720], ['Principal', -3150, -1560], ['Espinós', -2717, -1570], ['Sant Lluís', -2080, -1590], ['Sant Lluís', -1800, -1690], ['Dolors', -1680, -1660], ['Diagonal', -1597, -1510, 8], ['Centre', -1460, -1437], ['Centre', -1100, -1560], ['Centre', -900, -1630]],
    unePuntas: true,
  },
  {
    id: 'cantintorer', tipo: 'sprint', nombre: 'Can Tintorer', lugar: 'Riera de Sant Llorenç y Pompeu Fabra', dificultad: 1, cerrado: true, vueltas: 3,
    descripcion: 'La calle de la Riera de Sant Llorenç a fondo hasta la rotonda, el enlace por Pep Ventura y la vuelta por la rambla de Pompeu Fabra. Ancho y rápido: el mejor para empezar.',
    paso: [['Riera de Sant Llorenç', -1550, -2255], [-1840, -2310], ['Joan I', -1860, -2200], ['Pompeu Fabra', -1700, -2140], ['Pompeu Fabra', -1420, -2105], ['Lluís Millet', -1350, -2165]],
    salida: [-1550, -2255],
  },
  {
    id: 'bobiles', tipo: 'sprint', nombre: 'Les Bòbiles', lugar: 'Avenida de les Bòbiles', dificultad: 1, cerrado: true, vueltas: 4,
    descripcion: 'Un triángulo rápido: la calle de Sant Lluís, la avenida de Joan Carles I y una horquilla para volver por la avenida de les Bòbiles hasta la plaza dels Forns.',
    paso: [['Sant Lluís', -2080, -1590], [-1950, -1640], ['Joan Carles', -1850, -1400], ['Bòbiles', -1900, -1360], ['Bòbiles', -2100, -1480]],
    salida: [-2000, -1420], unePuntas: true,
  },
  {
    id: 'ausiasmarch', tipo: 'sprint', nombre: 'Ausiàs March', lugar: 'Avenida de Joan Carles I', dificultad: 1, cerrado: true, vueltas: 4,
    descripcion: 'La recta de Joan Carles I entre dos rotondas y la vuelta por las calles de Joanot Martorell y Lluís Borrassà.',
    paso: [['Joan Carles', -1620, -1100], [-1505, -965], ['Joanot Martorell', -1450, -1060], ['Borrassà', -1500, -1205], [-1740, -1240]],
    salida: [-1620, -1100],
  },
  {
    id: 'barceloneta', tipo: 'sprint', nombre: 'La Barceloneta', lugar: 'Junto a la riera', dificultad: 1, cerrado: true, vueltas: 6,
    descripcion: 'El más corto: la calle de la Riera, la rotonda, la carretera de Santa Creu de Calafell y la avenida del Mas Sellarès. Vueltas de medio minuto, sin respiro.',
    paso: [['Riera de Sant Llorenç', -560, -1662], [-465, -1660], ['Santa Creu', -530, -1555], ['Mas Sellarès', -610, -1565]],
    salida: [-560, -1662],
  },
  {
    id: 'angelaroca', tipo: 'sprint', nombre: 'Àngela Roca', lugar: 'Calle de Àngela Roca', dificultad: 2, cerrado: true, vueltas: 5,
    descripcion: 'Calles de barrio y un tramo de carretera: Àngela Roca, Apel·les Mestres, la Riera de les Parets y la vuelta por Santa Creu de Calafell.',
    paso: [['Àngela Roca', -980, -1200], ['Apel·les Mestres', -1090, -1222], ['Riera de les Parets', -1090, -1100], ['Riera de les Parets', -1040, -1000], ['Santa Creu', -950, -1040]],
    salida: [-980, -1200],
  },
  {
    id: 'diagonal', tipo: 'sprint', nombre: 'Diagonal', lugar: 'Avenida Diagonal', dificultad: 2, cerrado: true, vueltas: 4,
    descripcion: 'La avenida Diagonal de punta a punta, la curva larga del General Moragues y la calle de Sant Pere, con una rotonda pequeña en medio.',
    paso: [['Diagonal', -1597, -1510, 8], ['Santa Teresa', -1780, -1560], ['Moragues', -1800, -1440], ['Moragues', -1700, -1300], ['Sant Pere', -1560, -1320], ['Montflorit', -1425, -1400], ['Centre', -1460, -1437]],
    salida: [-1520, -1462], unePuntas: true,
  },
  {
    id: 'colomeres', tipo: 'sprint', nombre: 'Les Colomeres', lugar: 'Calles de Sant Lluís y Pi i Margall', dificultad: 2, cerrado: true, vueltas: 4,
    descripcion: 'La cuadrícula del barrio: Sant Lluís, Colomeres, Pi i Margall, Treball y Sant Martí. Rectas cortas, esquinas de noventa grados y cuestas.',
    paso: [['Sant Lluís', -1650, -1745], ['Sant Lluís', -1480, -1810], ['Colomeres', -1510, -1880], ['Pi i Margall', -1650, -1855], ['Sant Martí', -1900, -1820]],
    salida: [-1650, -1745],
  },
  {
    id: 'cantries', tipo: 'sprint', nombre: 'Can Tries', lugar: 'Al pie de la montaña', dificultad: 2, cerrado: true, vueltas: 3,
    descripcion: 'Sube junto a la riera hasta las calles de los ríos, el Ebre, el Segre, el Fluvià y el Anoia, y baja por la calle de Can Tries.',
    paso: [['Riera de Sant Llorenç', -2000, -2360], ['Riera de Sant Llorenç', -2245, -2484], ['Riu Ebre', -2340, -2452], ['Riu Segre', -2360, -2397], ['Riu Fluvià', -2312, -2389], ['Riu Anoia', -2259, -2408], ['Can Tries', -2000, -2240], ['Joan I', -1860, -2200]],
    salida: [-2000, -2360], unePuntas: true,
  },
  {
    id: 'centre', tipo: 'sprint', nombre: 'Centre', lugar: 'Casco antiguo', dificultad: 3, cerrado: true, vueltas: 3,
    descripcion: 'La vuelta al casco antiguo: la Rambla entre plátanos y terrazas, la carretera, las calles de les Moreres y Artur Costa, la plaza de la Iglesia y la calle del Centre. Estrecho y técnico.',
    paso: [['Rambla de Maria', -899, -1628, 6], ['Rambla de Joaquim', -770, -1510, 6], ['Rambla de Joaquim', -721, -1465, 6], ['Santa Creu', -690, -1345], ['Moreres', -765, -1343], ['Artur Costa', -900, -1310], ['Generalitat', -1040, -1312], ['Sant Joan', -1240, -1450], ['Centre', -1100, -1560]],
    salida: [-1040, -1312], anchoMin: 3.5, unePuntas: true,
  },
];
