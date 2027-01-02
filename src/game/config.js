// Gava Circuit: lo que cambia entre desarrollo y la web publicada.
const local = /^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname) || location.hostname.endsWith('.localhost');

// versión del juego (mayor.menor.parche: se ve en la esquina del menú y va dentro de sw.js; se cambia con
// node tools/pwa/construye.mjs --version 0.9.1) y de su física (una vuelta guardada con otra física no se compara:
// va en cada tiempo enviado)
export const VERSION = '0.28.0';
export const FISICA = 'f5';              // f5: farolas y árboles se rompen y no paran el coche (game/rompibles.js)

// La ortofoto de 10 cm del mapa (1,8 GB) no viaja con este juego: en local la sirve tools/dev_server.mjs desde la
// carpeta de Gavá City, y publicado se lee de su web (GitHub Pages responde con CORS abierto).
export const ORTHO_BASE = local ? 'assets/map/ortho_hi/' : 'https://gavacity.torrecillas.cat/assets/map/ortho_hi/';

// servidor de clasificaciones y fantasmas (server/, Worker «gavacircuit») y servidor de salas compartido
export const API_BASE = local ? 'http://127.0.0.1:8788' : 'https://gavacircuit.servidor-multijugador.workers.dev';
export const SALAS_BASE = local ? 'http://127.0.0.1:8787' : 'https://multijugador.servidor-multijugador.workers.dev';

export const LOCAL = local;
