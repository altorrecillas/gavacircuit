// Las vueltas (de contrarreloj, de carrera, de campeonato y de las salas) que van a la clasificación mundial (net/api.js) y a la del reto de hoy. Cada una se apunta
// primero aquí, con su grabación, y no se borra de la lista hasta que el servidor contesta: si no hay conexión (o se
// cierra el juego a medias) sale sola más tarde, al volver a abrirlo o al recuperar la red.
//   envios.manda({ destino, circuito, coche, ms, sectores }, bytes) → la respuesta del servidor, o null si queda pendiente
//   envios.apunta(vuelta, bytes)    solo la deja en la lista (manda ya lo hace; para cuando hay varias que mandar)
//   envios.vacia()                  intenta mandar lo pendiente; devuelve cuántas vueltas han entrado
//   envios.mejoraReto(id, ms)       ¿es esta la mejor vuelta de este dispositivo en ese reto diario?
// La lista va en localStorage y las grabaciones, en el almacén de los fantasmas (IndexedDB, game/ghost.js). Por cada
// destino solo hace falta la más rápida: el servidor guarda una por piloto.
import { VERSION, FISICA } from './config.js';
import { ghostStore, alisaBytes } from './ghost.js';

const CLAVE = 'gavacircuit.envios', REPASO = 2;
const llave = (destino) => 'envio:' + destino;

export class Envios {
  constructor({ api, settings, records, cuenta, alEnviar }) {
    this.api = api; this.settings = settings; this.records = records;
    this.cuenta = cuenta || null;            // el nombre en línea (game/cuenta.js): se entera de con cuál ha entrado
    this.alEnviar = alEnviar || null;        // se llama cuando entra alguna vuelta que estaba pendiente
    this.mem = new Map();                    // las grabaciones de esta sesión (por si no hay IndexedDB)
    this.d = { cola: {}, retos: {} };
    try { const g = JSON.parse(localStorage.getItem(CLAVE) || 'null'); if (g && g.cola) this.d = { cola: {}, retos: {}, ...g }; } catch (_) {}
    this.reloj = 0; this.intento = 0; this.pausa = 0; this.turno = Promise.resolve();
    if (typeof addEventListener === 'function') addEventListener('online', () => { this.intento = 0; this.vacia(); });
  }
  _guarda() { try { localStorage.setItem(CLAVE, JSON.stringify(this.d)); } catch (_) {} }
  get pendientes() { return Object.keys(this.d.cola).length; }

  // sin nombre puesto, «Piloto» y cuatro letras propias de cada dispositivo: que no salgan todos iguales
  nombreDeSerie() { return 'Piloto ' + this.api.identidad().jugador.slice(0, 4).toUpperCase(); }
  nombre() { const n = String(this.settings.get('nombre') || '').trim(); return n.length >= 2 ? n : this.nombreDeSerie(); }

  mejoraReto(id, ms) { return !(this.d.retos[id] <= ms); }

  // las marcas que ya estaban guardadas y puede que no llegaran a salir: una vez, la mejor de cada circuito. Si el
  // servidor ya la tenía, no pasa nada. (REPASO 2: hasta la 0.14.0 rechazaba las vueltas en las que se había pedido volver
  // a la pista; alisaBytes las arregla)
  async repasa(circuitos) {
    if (this.d.repaso >= REPASO) return;
    for (const c of circuitos) {
      const r = this.records.best(c.id);
      if (!r || r.aparte || !Array.isArray(r.sectores) || this.d.cola[c.id]) continue;
      const g = await ghostStore.get(c.id, r.coche);
      if (g && g.bytes && g.ms === r.ms) await this.apunta({ destino: c.id, circuito: c.id, coche: r.coche, ms: r.ms, sectores: r.sectores, version: VERSION + '-previa' }, alisaBytes(g.bytes));
    }
    this.d.repaso = REPASO; this._guarda();
  }

  async apunta(v, bytes) {
    const q = this.d.cola[v.destino];
    if (q && q.ms <= v.ms) return false;
    this.mem.set(v.destino, bytes);
    await ghostStore.put(llave(v.destino), '', bytes, { ms: v.ms });
    this.d.cola[v.destino] = { ...v, version: v.version || VERSION + '-' + FISICA, fecha: Date.now() };
    if (v.destino !== v.circuito) {
      this.d.retos[v.destino] = v.ms;
      const ids = Object.keys(this.d.retos).sort(); while (ids.length > 5) delete this.d.retos[ids.shift()];
    }
    this._guarda();
    return true;
  }
  _quita(destino, ms) {
    const q = this.d.cola[destino];
    if (!q || q.ms !== ms) return;           // (mientras tanto ha entrado otra mejor)
    delete this.d.cola[destino]; this.mem.delete(destino); this._guarda();
    ghostStore.del(llave(destino), '');
  }

  // manda una vuelta de la lista. Devuelve lo que diga el servidor, o null si tiene que esperar
  async _una(destino) {
    const v = this.d.cola[destino];
    if (!v) return null;
    let bytes = this.mem.get(destino);
    if (!bytes) { const g = await ghostStore.get(llave(destino), ''); bytes = g && g.ms === v.ms ? g.bytes : null; }
    if (!bytes) { this._quita(destino, v.ms); return { aceptado: false, error: 'fantasma_falta' }; }
    const datos = { circuito: destino, coche: v.coche, nombre: this.nombre(), ms: v.ms, sectores: v.sectores, version: v.version, fantasma: bytes };
    let r = await this.api.enviarTiempo(datos);
    if (r && r.error === 'nombre_invalido') r = await this.api.enviarTiempo({ ...datos, nombre: this.nombreDeSerie() });
    if (!r || (!r.aceptado && (r.estado === 429 || r.estado >= 500))) {
      this.pausa = r && r.espera > 0 ? Date.now() + r.espera * 1000 : 0;
      this._masTarde();
      return null;
    }
    this.intento = 0;
    if (this.cuenta) this.cuenta.vuelta(r, datos.nombre);
    if (!r.aceptado) console.warn('[clasificación] vuelta no admitida en «' + destino + '»: ' + (r.error || '') + ' ' + (r.detalle || ''));
    this._quita(destino, v.ms);
    return r;
  }
  // otro intento al cabo de un rato: 30 s, 1 min, 2 min… hasta 10 min (o cuando diga el servidor)
  _masTarde() {
    clearTimeout(this.reloj);
    const ms = Math.max(this.pausa - Date.now(), Math.min(600000, 30000 * 2 ** this.intento++));
    this.reloj = setTimeout(() => this.vacia(), ms);
  }
  // de una en una, en el orden en que se piden
  _enTurno(f) { const p = this.turno.then(f, f); this.turno = p.catch(() => {}); return p; }

  async manda(v, bytes) {
    await this.apunta(v, bytes);
    if (Date.now() < this.pausa) return null;
    return this._enTurno(() => this._una(v.destino));
  }
  vacia() {
    return this._enTurno(async () => {
      let n = 0;
      if (Date.now() < this.pausa) return n;
      for (const destino of Object.keys(this.d.cola)) {
        if (!this.d.cola[destino]) continue;
        const r = await this._una(destino);
        if (!r) break;                        // sin conexión: las demás tampoco saldrían
        if (r.aceptado) n++;
      }
      if (n && this.alEnviar) this.alEnviar(n);
      return n;
    });
  }
}
