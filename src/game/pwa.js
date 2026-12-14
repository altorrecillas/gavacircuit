// Gavá Circuit como aplicación: instalarla (PWA), tenerla al día, pantalla completa y pantalla siempre encendida.
//   import { pwa, arrancarPwa } from './game/pwa.js';
//   arrancarPwa();                      // registra sw.js (en la web publicada; en local solo con ?sw=1)
//   pwa.alCambiar((p) => …)             // cambia p.instalable, p.manual, p.instalada o p.actualizacion
//   pwa.instalar()                      // abre el diálogo de instalación del navegador (Chrome, Edge, Android)
//   pwa.actualizar()                    // pasa a la versión nueva ya descargada y recarga
//   pwa.completa(true|false)            // pantalla completa (y apaisado, donde el navegador deja bloquearlo)
//   pwa.despierta(true|false)           // que la pantalla no se apague (en carrera)
// El service worker (sw.js) lo genera tools/pwa/construye.mjs con la lista de ficheros del juego y sus huellas.
import { VERSION, LOCAL } from './config.js';

const subs = new Set();
const avisa = () => { for (const f of subs) { try { f(pwa); } catch (e) { console.warn(e); } } };
const ua = navigator.userAgent || '';
const ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
const modo = (m) => typeof matchMedia === 'function' && matchMedia(`(display-mode: ${m})`).matches;
const enApp = () => modo('standalone') || modo('fullscreen') || modo('minimal-ui') || navigator.standalone === true;
const raiz = document.documentElement;
const pideCompleta = raiz.requestFullscreen || raiz.webkitRequestFullscreen;
const enCompleta = () => !!(document.fullscreenElement || document.webkitFullscreenElement);

let aviso = null;            // el «beforeinstallprompt» guardado para cuando se pulse Instalar
let registro = null;         // el registro del service worker
let actualizando = false;
let cerrojo = null, quiereDespierta = false;

export const pwa = {
  version: VERSION,
  instalada: enApp(),          // abierta como aplicación
  instalable: false,           // el navegador ofrece instalarla
  manual: ios && !enApp(),     // iPhone y iPad: se instala a mano (Compartir → Añadir a pantalla de inicio)
  actualizacion: false,        // hay una versión nueva descargada, esperando a que se le dé paso
  completaPosible: !!pideCompleta && !!(document.fullscreenEnabled || document.webkitFullscreenEnabled) && !enApp(),
  alCambiar(f) { subs.add(f); return () => subs.delete(f); },
  enCompleta,

  // devuelve 'aceptada', 'rechazada' o 'manual' (no hay diálogo: hay que explicarlo)
  async instalar() {
    if (!aviso) return 'manual';
    const a = aviso; aviso = null; pwa.instalable = false; avisa();
    try { a.prompt(); const r = await a.userChoice; return r && r.outcome === 'accepted' ? 'aceptada' : 'rechazada'; } catch (_) { return 'rechazada'; }
  },

  actualizar() {
    actualizando = true;
    const w = registro && registro.waiting;
    if (w) w.postMessage({ tipo: 'actualizar' }); else location.reload();
    setTimeout(() => location.reload(), 4000);          // por si el aviso de cambio no llega
  },

  // pantalla completa: hay que llamarla desde un toque o una tecla
  async completa(on = true) {
    try {
      if (on && !enCompleta() && pideCompleta) {
        await pideCompleta.call(raiz, { navigationUI: 'hide' });
        if (screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => {});
      } else if (!on && enCompleta()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    } catch (_) { /* el navegador no deja: se sigue en ventana */ }
    return enCompleta();
  },

  despierta(on) {
    quiereDespierta = !!on;
    if (on) pideCerrojo();
    else if (cerrojo) { cerrojo.release().catch(() => {}); cerrojo = null; }
  },
};

async function pideCerrojo() {
  try {
    if (!quiereDespierta || cerrojo || !navigator.wakeLock || document.visibilityState !== 'visible') return;
    cerrojo = await navigator.wakeLock.request('screen');
    cerrojo.addEventListener('release', () => { cerrojo = null; });
  } catch (_) { /* batería baja o sin permiso: la pantalla se apagará como siempre */ }
}
document.addEventListener('visibilitychange', pideCerrojo);       // el sistema lo suelta al cambiar de aplicación
document.addEventListener('fullscreenchange', avisa);

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); aviso = e; pwa.instalable = true; avisa(); });
addEventListener('appinstalled', () => { aviso = null; pwa.instalable = false; pwa.manual = false; pwa.instalada = true; avisa(); });

// En un móvil o una tableta, el primer toque pone el juego a pantalla completa (sin la barra del navegador) y
// apaisado. Solo esa vez: si el jugador sale de ella, se queda como él quiera (está en Ajustes › Imagen).
function completaAlPrimerToque() {
  if (!pwa.completaPosible || typeof matchMedia !== 'function' || !matchMedia('(pointer: coarse)').matches) return;
  const una = (e) => {
    if (e.pointerType !== 'touch') return;
    removeEventListener('pointerup', una, true);
    pwa.completa(true);
  };
  addEventListener('pointerup', una, true);
}

export function arrancarPwa({ sw = !LOCAL || new URLSearchParams(location.search).has('sw') } = {}) {
  completaAlPrimerToque();
  if (!('serviceWorker' in navigator)) return;
  if (!sw) {
    // en desarrollo no se guarda nada: fuera el service worker que quedara de una prueba, con sus copias
    navigator.serviceWorker.getRegistrations().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});
    if (self.caches) caches.keys().then((ks) => ks.filter((k) => k.startsWith('gc-')).forEach((k) => caches.delete(k))).catch(() => {});
    return;
  }
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (actualizando) location.reload(); });
  const alta = () => navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => {
    registro = r;
    // una versión nueva queda «instalada» y en espera mientras la anterior siga sirviendo esta página
    const mira = (w) => {
      if (!w) return;
      const listo = () => { if (w.state === 'installed' && navigator.serviceWorker.controller && !pwa.actualizacion) { pwa.actualizacion = true; avisa(); } };
      listo(); w.addEventListener('statechange', listo);
    };
    mira(r.waiting); mira(r.installing);
    r.addEventListener('updatefound', () => mira(r.installing));
    // ¿hay versión nueva? El navegador lo mira cuando le parece (puede tardar un día): se le pregunta al abrir el
    // juego y al volver a él si ha pasado media hora. Solo baja sw.js (34 kB); si no ha cambiado, no pasa nada.
    let visto = 0;
    const pregunta = () => { if (!r.active || !navigator.onLine || performance.now() - visto < 1800e3 && visto) return; visto = performance.now(); r.update().catch(() => {}); };
    pregunta();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) pregunta(); });
  }).catch((e) => console.warn('sin service worker:', e));
  if (document.readyState === 'complete') alta(); else addEventListener('load', alta, { once: true });
}
