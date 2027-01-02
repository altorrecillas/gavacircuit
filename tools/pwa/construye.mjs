// Genera sw.js, el service worker que hace de Gavá Circuit una aplicación instalable que abre al momento y funciona
// sin conexión. Lleva dentro la versión del juego y la lista de sus ficheros con la huella del contenido de cada uno:
// basta que cambie un fichero para que sw.js cambie, el navegador lo note y se baje solo lo que ha cambiado.
//   node tools/pwa/construye.mjs                    regenera sw.js (hay que hacerlo antes de cada subida)
//   node tools/pwa/construye.mjs --version 0.9.1    además cambia la versión del juego (src/game/config.js)
//   node tools/pwa/construye.mjs --comprueba        no escribe: sale con error si sw.js no está al día
//   node tools/pwa/construye.mjs --gancho           instala un gancho de git que lo regenera en cada commit
// Qué guarda el service worker (ver la plantilla de abajo):
//   - al instalarse, el «núcleo»: la página, los estilos, los iconos, los datos de los circuitos y todo el código que
//     el juego importa (se sigue el grafo de import desde src/main.js, three.js incluido);
//   - sobre la marcha, cada fichero del mapa, coche o sonido que el juego pide (60 MB que no se bajan dos veces);
//   - las teselas de la ortofoto que se han visto, con un tope.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const arg = (k) => process.argv.includes('--' + k);
const valor = (k) => { const i = process.argv.indexOf('--' + k); return i >= 0 ? process.argv[i + 1] : null; };
const lee = (r) => fs.readFileSync(path.join(RAIZ, r));
const CONFIG = 'src/game/config.js';

if (arg('gancho')) {
  const g = path.join(RAIZ, '.git/hooks/pre-commit');
  fs.writeFileSync(g, '#!/bin/sh\n# Gavá Circuit: sw.js al día en cada commit (tools/pwa/construye.mjs). Nunca impide el commit.\n'
    + 'cd "$(git rev-parse --show-toplevel)" || exit 0\nnode tools/pwa/construye.mjs --silencio && git add sw.js\nexit 0\n', { mode: 0o755 });
  console.log('gancho instalado en .git/hooks/pre-commit');
  process.exit(0);
}

// ---- versión
let config = lee(CONFIG).toString();
const mv = config.match(/export const VERSION = '([^']+)'/);
if (!mv) { console.error('no encuentro VERSION en ' + CONFIG); process.exit(1); }
let VERSION = mv[1];
const nueva = valor('version');
if (nueva) {
  if (!/^\d+\.\d+\.\d+$/.test(nueva)) { console.error('la versión se escribe como 1.2.3'); process.exit(1); }
  config = config.replace(mv[0], `export const VERSION = '${nueva}'`);
  fs.writeFileSync(path.join(RAIZ, CONFIG), config);
  VERSION = nueva;
}

// ---- ficheros del juego (lo que sirve la web) con su huella
const DENTRO = ['index.html', 'manifest.webmanifest', 'css', 'src', 'vendor', 'assets'];
// (los coches sin comprimir siguen en la web para las versiones viejas del juego, 0.27 y anteriores: esta pide los .min.glb)
const FUERA = [/^assets\/map\/ortho_hi\//, /^assets\/models\/(race)?cars(_int)?\.glb$/, /(^|\/)\.[^/]+$/, /\.map$/, /\.md$/i, /(^|\/)LICENSE/i];
const archivos = {};
const anda = (rel) => {
  const abs = path.join(RAIZ, rel), st = fs.statSync(abs, { throwIfNoEntry: false });
  if (!st) return;
  if (st.isDirectory()) { for (const n of fs.readdirSync(abs).sort()) anda(rel + '/' + n); return; }
  if (FUERA.some((r) => r.test(rel))) return;
  archivos[rel] = crypto.createHash('sha1').update(fs.readFileSync(abs)).digest('hex').slice(0, 10);
};
for (const d of DENTRO) anda(d);

// ---- el núcleo: el grafo de módulos desde la página (import, import(), new URL(…, import.meta.url), Worker)
const MAPA_IMPORT = { three: 'vendor/three/build/three.module.js', 'three/addons/': 'vendor/three/jsm/' };
const nucleo = new Set(['index.html', 'manifest.webmanifest']);
const resuelve = (desde, spec) => {
  if (spec.startsWith('.')) return path.posix.normalize(path.posix.join(path.posix.dirname(desde), spec));
  if (MAPA_IMPORT[spec]) return MAPA_IMPORT[spec];
  for (const k in MAPA_IMPORT) if (k.endsWith('/') && spec.startsWith(k)) return MAPA_IMPORT[k] + spec.slice(k.length);
  return null;
};
const sigue = (rel) => {
  if (nucleo.has(rel) || !(rel in archivos)) return;
  nucleo.add(rel);
  if (!/\.(m?js)$/.test(rel)) return;
  const txt = lee(rel).toString();
  const re = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|new URL\(\s*)(['"])([^'"\n]+)\1/g;
  for (let m; (m = re.exec(txt));) { const r = resuelve(rel, m[2]); if (r) sigue(r); }
};
sigue('src/main.js');
for (const r in archivos) if (/^css\/|^assets\/pwa\/|^src\/game\/data\/.*\.json$/.test(r)) nucleo.add(r);
const NUCLEO = [...nucleo].filter((r) => r in archivos).sort();

const huella = crypto.createHash('sha1').update(Object.entries(archivos).map(([k, v]) => k + ':' + v).join('\n')).digest('hex').slice(0, 8);
const peso = (l) => l.reduce((s, r) => s + fs.statSync(path.join(RAIZ, r)).size, 0) / 1e6;

// ---- la plantilla
const sw = `// Gavá Circuit ${VERSION}: service worker. GENERADO por tools/pwa/construye.mjs: no se edita a mano.
const VERSION = ${JSON.stringify(VERSION)};
const HUELLA = ${JSON.stringify(huella)};
// lo que se guarda al instalar: la página y todo el código (${NUCLEO.length} ficheros, ${peso(NUCLEO).toFixed(1)} MB)
const NUCLEO = ${JSON.stringify(NUCLEO)};
// todos los ficheros del juego y la huella de su contenido (${Object.keys(archivos).length} ficheros, ${peso(Object.keys(archivos)).toFixed(0)} MB)
const ARCHIVOS = ${JSON.stringify(archivos)};

const CACHE = 'gc-juego';                    // una entrada por fichero, con su huella en la clave: ruta?h=huella
const ORTO = 'gc-ortofoto';                  // teselas de la ortofoto de 10 cm (vienen de la web del mapa)
const ORTO_BASE = 'https://gavacity.torrecillas.cat/assets/map/ortho_hi/';
const ORTO_TOPE = 260;                       // teselas guardadas como mucho (unos 100 m de calle cada una)
const BASE = new URL(self.registration.scope).pathname;
const clave = (ruta) => new Request(BASE + ruta + '?h=' + ARCHIVOS[ruta]);

async function guarda(cache, k, res) { try { await cache.put(k, res); } catch (_) { /* sin sitio: se sirve de la red */ } }
// Guarda un fichero del juego solo si su contenido es el de esta versión (misma huella que en la lista). Recién
// publicada una versión, la red puede servir durante unos minutos algún fichero de la anterior: ese no se guarda.
async function guardaSiEs(cache, ruta, res) {
  try {
    const buf = await res.arrayBuffer();
    const h = new Uint8Array(await crypto.subtle.digest('SHA-1', buf));
    let hex = ''; for (let i = 0; i < 5; i++) hex += h[i].toString(16).padStart(2, '0');
    if (hex !== ARCHIVOS[ruta]) return false;
    await cache.put(clave(ruta), new Response(buf, { status: 200, headers: { 'content-type': res.headers.get('content-type') || 'application/octet-stream', 'content-length': String(buf.byteLength) } }));
    return true;
  } catch (_) { return false; }          // sin sitio: se sirve de la red
}

// un fichero del juego: su copia guardada (la de esta versión exacta) o, si no está, la red, y se guarda
async function delJuego(ruta) {
  const cache = await caches.open(CACHE), k = clave(ruta);
  const hay = await cache.match(k);
  if (hay) return hay;
  const res = await fetch(BASE + ruta, { cache: 'no-cache' });
  if (res.ok && res.status === 200) guardaSiEs(cache, ruta, res.clone());
  return res;
}
// algo del mismo sitio que no está en la lista: la red, y si no hay red, lo último que se vio
async function redPrimero(req) {
  const cache = await caches.open(CACHE);
  try {
    const res = await fetch(req);
    if (res.ok && res.status === 200 && res.type === 'basic') guarda(cache, req, res.clone());
    return res;
  } catch (e) { const hay = await cache.match(req); if (hay) return hay; throw e; }
}
let puestas = 0;
async function ortofoto(req) {
  const cache = await caches.open(ORTO);
  const hay = await cache.match(req.url);
  if (hay) return hay;
  const res = await fetch(req);
  if (res.ok && res.status === 200) {
    await guarda(cache, req.url, res.clone());
    if (++puestas % 20 === 0) { const ks = await cache.keys(); for (let i = 0; i < ks.length - ORTO_TOPE; i++) cache.delete(ks[i]); }
  }
  return res;
}

self.addEventListener('install', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const faltan = [];
    for (const r of NUCLEO) if (!(await cache.match(clave(r)))) faltan.push(r);
    let i = 0;
    const tanda = async () => { while (i < faltan.length) { const r = faltan[i++]; const res = await fetch(BASE + r, { cache: 'no-cache' }); if (!res.ok) throw new Error(r + ' ' + res.status); if (!(await guardaSiEs(cache, r, res))) throw new Error(r + ' no es el de esta versión'); } };
    await Promise.all([tanda(), tanda(), tanda(), tanda(), tanda(), tanda()]);
    // al actualizar, también los coches de esta versión: al entrar se borran los viejos, y sin esto quien actualiza y abre sin
    // red se queda con coches de cajas. Todos, los tuviera guardados o no: quien solo abrió una vez la versión anterior no
    // los tiene (ese día aún no mandaba el service worker) y los va a pedir igual en cuanto entre en esta. Lo demás de esa
    // carpeta, solo si ya lo tenía. (son 3,5 MB; si no se puede, se bajarán al pedirlos)
    try {
      const tenia = new Set((await cache.keys()).map((k) => new URL(k.url).pathname.slice(BASE.length)));
      for (const r in ARCHIVOS) {
        if (!r.startsWith('assets/models/') || !(tenia.has(r) || (self.registration.active && r.includes('cars'))) || await cache.match(clave(r))) continue;
        const res = await fetch(BASE + r, { cache: 'no-cache' });
        if (res.ok) await guardaSiEs(cache, r, res);
      }
    } catch (_) { /* sin red o sin sitio */ }
    // (si un fichero no es el de esta versión, la instalación falla y se reintenta en la siguiente comprobación:
    // mientras tanto sigue sirviendo la versión anterior, entera)
    // la primera vez no hay versión anterior que respetar: se pone a trabajar ya. Una actualización espera a que
    // la página le dé paso (mensaje «actualizar») o a que se cierre el juego, para no mezclar dos versiones.
    if (!self.registration.active) await self.skipWaiting();
  })());
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const buenas = new Set(Object.keys(ARCHIVOS).map((r) => clave(r).url));
    for (const k of await cache.keys()) if (!buenas.has(k.url)) await cache.delete(k);        // lo de versiones anteriores
    for (const n of await caches.keys()) if (n.startsWith('gc-') && n !== CACHE && n !== ORTO) await caches.delete(n);
    await self.clients.claim();
  })());
});

self.addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.tipo === 'actualizar') self.skipWaiting();
  else if (d.tipo === 'version' && e.ports[0]) e.ports[0].postMessage({ version: VERSION, huella: HUELLA });
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || req.headers.has('range')) return;
  const url = new URL(req.url);
  if (url.origin === self.location.origin) {
    if (!url.pathname.startsWith(BASE)) return;
    let ruta;
    try { ruta = decodeURIComponent(url.pathname.slice(BASE.length)); } catch (_) { return; }
    if (ruta === '' || ruta.endsWith('/')) ruta += 'index.html';
    if (ruta === 'sw.js') return;
    if (ruta.startsWith('assets/map/ortho_hi/') && !(ruta in ARCHIVOS)) { e.respondWith(ortofoto(req)); return; }
    e.respondWith(ruta in ARCHIVOS ? delJuego(ruta) : redPrimero(req));
    return;
  }
  if (req.url.startsWith(ORTO_BASE)) e.respondWith(ortofoto(req));
  // lo demás (servidor de récords y de salas) va directo a la red
});
`;

const destino = path.join(RAIZ, 'sw.js');
const actual = fs.existsSync(destino) ? fs.readFileSync(destino).toString() : '';
if (arg('comprueba')) {
  if (actual !== sw) { console.error('sw.js no está al día: node tools/pwa/construye.mjs'); process.exit(1); }
  console.log(`sw.js al día · versión ${VERSION} · huella ${huella}`);
  process.exit(0);
}
if (actual !== sw) fs.writeFileSync(destino, sw);
if (!arg('silencio')) console.log(`sw.js ${actual !== sw ? 'regenerado' : 'sin cambios'} · versión ${VERSION} · huella ${huella} · núcleo ${NUCLEO.length} ficheros (${peso(NUCLEO).toFixed(1)} MB) de ${Object.keys(archivos).length} (${peso(Object.keys(archivos)).toFixed(0)} MB)`);
