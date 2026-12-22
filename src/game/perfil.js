// Perfil del piloto: estadísticas, medallas por circuito, logros, nivel y experiencia, títulos y pinturas. Se guarda en
// el dispositivo (localStorage «gavacircuit.perfil»). Lo que pasa en cada sesión se recoge con los ganchos de
// game/extras.js (paso, evento, frame, resultados, dispose: session.js no sabe nada de esto) y se apunta al acabar
// (resultados) o al salir a medias (dispose). Sin DOM ni three.js: la interfaz está en ui/perfil.js.
//   import { perfil, LOGROS, MEDALLAS } from './perfil.js';
//   perfil.nivel()           { nivel, titulo, xp, desde, hasta, k }
//   perfil.medalla(id)       0 sin medalla · 1 bronce · 2 plata · 3 oro · 4 platino (la mejor con cualquier coche)
//   perfil.on('logro', fn)   también 'nivel', 'medalla', 'reto', 'cambio'
//   perfil.rachaReto(hoy)    { racha, hoy, mejor }: días seguidos con el reto del día corrido
import { registrar } from './extras.js';
import { REFERENCIAS } from './data/referencias.js';

const KEY = 'gavacircuit.perfil';
const RKEY = 'gavacircuit.records';        // los récords de contrarreloj de game/settings.js: cuentan para las medallas
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- medallas
// Referencia: la vuelta lanzada del piloto automático con su mejor habilidad, con ese coche y en ese circuito
// (tools/circuitos/referencias.mjs). La medalla es la mejor vuelta válida (contrarreloj o carrera) frente a ella:
// bronce y plata salen con una conducción limpia; el oro pide ir como el automático y el platino, ganarle.
export const MEDALLAS = [
  null,
  { n: 1, id: 'bronce', nombre: 'Bronce', k: 1.12, xp: 60 },
  { n: 2, id: 'plata', nombre: 'Plata', k: 1.06, xp: 120 },
  { n: 3, id: 'oro', nombre: 'Oro', k: 1.02, xp: 250 },
  { n: 4, id: 'platino', nombre: 'Platino', k: 0.99, xp: 500 },
];
export const N_CIRCUITOS = Object.keys(REFERENCIAS.circuitos).length || 19;
export function referencia(circuito, coche, estimadas) {
  const f = REFERENCIAS.circuitos[circuito];
  return (f && f[coche]) || (estimadas && estimadas[circuito + '|' + coche]) || null;
}
export function medallaDe(ms, ref) {
  if (!ms || !ref) return 0;
  let m = 0;
  for (let i = 1; i < MEDALLAS.length; i++) if (ms <= ref * MEDALLAS[i].k) m = i;
  return m;
}
// tiempo que pide cada medalla (redondeado al milisegundo hacia abajo, como se mide)
export const tiempoMedalla = (ref, n) => (ref ? Math.floor(ref * MEDALLAS[n].k) : null);
// referencia aproximada para un circuito que no está en la tabla: lo que dice el plan de la trazada ideal × k
export function estimarReferencia(driver, track) {
  if (!driver || !driver.v || !track || !track.gates) return null;
  const G = track.gates, n = track.n, i0 = G[0].i, i1 = track.closed ? G[0].i + n : G[G.length - 1].i;
  let t = 0;
  for (let q = i0; q < i1; q++) { const a = track.idx(q), b = track.idx(q + 1); t += Math.hypot(driver.px[b] - driver.px[a], driver.pz[b] - driver.pz[a]) / Math.max(4, driver.v[a]); }
  return t > 1 ? Math.round(t * 1000 * (REFERENCIAS.k || 1.24)) : null;
}

// ---------------------------------------------------------------- nivel, títulos y pinturas
export const NIVEL_MAX = 30;
// experiencia para pasar del nivel n al n + 1
export const xpNivel = (n) => 250 + 75 * (n - 1);
export const TITULOS = [
  { id: 'n1', n: 1, nombre: 'Novato de barrio' }, { id: 'n3', n: 3, nombre: 'Conductor de domingo' }, { id: 'n5', n: 5, nombre: 'Aprendiz de la Riera' },
  { id: 'n8', n: 8, nombre: 'Piloto de barrio' }, { id: 'n11', n: 11, nombre: 'Rey de la Rambla' }, { id: 'n14', n: 14, nombre: 'Terror de las rotondas' },
  { id: 'n17', n: 17, nombre: 'As de Can Tintorer' }, { id: 'n20', n: 20, nombre: 'Maestro del derrape' }, { id: 'n23', n: 23, nombre: 'Estrella de Gavà Mar' },
  { id: 'n26', n: 26, nombre: 'Campeón de la ciudad' }, { id: 'n30', n: 30, nombre: 'Leyenda de Gavà' },
];
// los de las copas del campeonato (game/campeonato.js los da al ganar cada una)
export const TITULOS_COPA = [];
export const PINTURAS = [
  { id: 'teja', nombre: 'Teja de Can Tintorer', color: 0xb5532c, como: 'Gana la Copa Can Tintorer' },
  { id: 'granate', nombre: 'Granate de la Rambla', color: 0x7a1427, como: 'Gana la Copa Centre' },
  { id: 'turquesa', nombre: 'Turquesa de la playa', color: 0x13a3a0, como: 'Gana la Copa Gavà Mar' },
  { id: 'pino', nombre: 'Verde pino de Bruguers', color: 0x234d35, como: 'Gana la Copa de la Muntanya' },
  { id: 'oro', nombre: 'Oro del Gran Premi', color: 0xc9a13a, como: 'Gana el Gran Premi de Gavà' },
  { id: 'morado', nombre: 'Morado récord', color: 0x6a3fc8, como: 'Logro «Coleccionista de récords»' },
  { id: 'electrico', nombre: 'Azul nitro', color: 0x1aa8e0, como: 'Logro «Azul eléctrico»' },
  { id: 'platino', nombre: 'Platino', color: 0xd4d9df, como: 'Logro «Platino»' },
];

// ---------------------------------------------------------------- logros
// valor(s, p): cuánto llevas (s: estadísticas, con lo de la sesión en curso; p: el perfil); se consigue al llegar a
// meta (1 si no se dice). ico: dibujo de ui/perfil.js. pintura: la que se gana con él.
const nMed = (p, min) => Object.values(p.medallas).filter((m) => m >= min).length;
export const LOGROS = [
  { id: 'primera', nombre: 'Luz verde', desc: 'Termina tu primera carrera.', ico: 'bandera', xp: 100, valor: (s) => s.carreras },
  { id: 'victoria', nombre: 'Primera victoria', desc: 'Gana una carrera.', ico: 'copa', xp: 200, valor: (s) => s.victorias },
  { id: 'victorias10', nombre: 'Diez coronas', desc: 'Gana diez carreras.', ico: 'corona', xp: 400, meta: 10, valor: (s) => s.victorias },
  { id: 'podios25', nombre: 'Fijo en el podio', desc: 'Sube al podio en 25 carreras.', ico: 'podio', xp: 400, meta: 25, valor: (s) => s.podios },
  { id: 'fondo', nombre: 'Desde el fondo', desc: 'Gana una carrera con cinco rivales o más: siempre sales el último.', ico: 'remontada', xp: 250, valor: (s) => s.victoriasFondo },
  { id: 'limpio', nombre: 'Guante blanco', desc: 'Gana una carrera sin un solo golpe.', ico: 'guante', xp: 300, valor: (s) => s.victoriasLimpias },
  { id: 'adelanta', nombre: 'Rey del adelantamiento', desc: 'Adelanta a 50 coches.', ico: 'adelanta', xp: 250, meta: 50, valor: (s) => s.adelantamientos },
  { id: 'vrapida', nombre: 'Vuelta rápida', desc: 'Marca la vuelta más rápida de una carrera.', ico: 'crono', xp: 150, valor: (s) => s.vueltasRapidas },
  { id: 'km10', nombre: 'Vecino del volante', desc: 'Recorre 10 km por las calles de Gavà.', ico: 'regla', xp: 100, meta: 10, unidad: 'km', valor: (s) => s.metros / 1000 },
  { id: 'km100', nombre: 'Cien por Gavà', desc: 'Recorre 100 km.', ico: 'mapa', xp: 300, meta: 100, unidad: 'km', valor: (s) => s.metros / 1000 },
  { id: 'km500', nombre: 'Taxista de Gavà', desc: 'Recorre 500 km.', ico: 'taxi', xp: 700, meta: 500, unidad: 'km', valor: (s) => s.metros / 1000 },
  { id: 'hora', nombre: 'Una hora al volante', desc: 'Conduce una hora en total.', ico: 'reloj', xp: 250, meta: 60, unidad: 'min', valor: (s) => s.tiempo / 60 },
  { id: 'v200', nombre: 'Doscientos', desc: 'Pasa de 200 km/h.', ico: 'velocimetro', xp: 150, meta: 200, unidad: 'km/h', valor: (s) => s.vmax },
  { id: 'v250', nombre: 'Vuelo rasante', desc: 'Pasa de 250 km/h.', ico: 'cohete', xp: 300, meta: 250, unidad: 'km/h', valor: (s) => s.vmax },
  { id: 'derrape100', nombre: 'Cruzado', desc: 'Derrapa 100 m seguidos.', ico: 'derrape', xp: 250, meta: 100, unidad: 'm', valor: (s) => s.derrapeMax },
  { id: 'derrape5k', nombre: 'Humo de Gavà', desc: 'Suma 5 km derrapando.', ico: 'humo', xp: 400, meta: 5, unidad: 'km', valor: (s) => s.derrape / 1000 },
  { id: 'nitro', nombre: 'Azul eléctrico', desc: 'Gasta cinco minutos de nitro.', ico: 'rayo', xp: 250, meta: 5, unidad: 'min', pintura: 'electrico', valor: (s) => s.nitro / 60 },
  { id: 'record', nombre: 'Contra el reloj', desc: 'Bate uno de tus récords en contrarreloj.', ico: 'cronorec', xp: 150, valor: (s) => s.records },
  { id: 'records10', nombre: 'Coleccionista de récords', desc: 'Bate diez récords en contrarreloj.', ico: 'estrella', xp: 400, meta: 10, pintura: 'morado', valor: (s) => s.records },
  { id: 'oro', nombre: 'Oro de barrio', desc: 'Consigue una medalla de oro.', ico: 'medalla', xp: 250, valor: (s, p) => nMed(p, 3) },
  { id: 'oro5', nombre: 'Cinco de oro', desc: 'Medalla de oro en cinco circuitos.', ico: 'medallas', xp: 500, meta: 5, valor: (s, p) => nMed(p, 3) },
  { id: 'platino', nombre: 'Más rápido que la máquina', desc: 'Consigue una medalla de platino.', ico: 'diamante', xp: 500, pintura: 'platino', valor: (s, p) => nMed(p, 4) },
  { id: 'medallas', nombre: 'Medalla en cada barrio', desc: 'Medalla en todos los circuitos.', ico: 'barrios', xp: 700, meta: N_CIRCUITOS, valor: (s, p) => nMed(p, 1) },
  { id: 'todos', nombre: 'Conozco Gavà', desc: 'Corre en todos los circuitos.', ico: 'brujula', xp: 400, meta: N_CIRCUITOS, valor: (s, p) => Object.keys(p.circuitos).length },
  { id: 'garaje', nombre: 'Probador oficial', desc: 'Termina una carrera con cada coche.', ico: 'llave', xp: 250, meta: 4, valor: (s, p) => Object.keys(p.coches).length },
  { id: 'copa', nombre: 'Primera copa', desc: 'Termina una copa del campeonato.', ico: 'trofeo', xp: 200, valor: (s) => s.copas },
  { id: 'campeon', nombre: 'Campeón', desc: 'Gana una copa del campeonato.', ico: 'laurel', xp: 400, valor: (s) => s.copasGanadas },
  { id: 'gp', nombre: 'Leyenda del Gran Premi', desc: 'Gana el Gran Premi de Gavà.', ico: 'corona', xp: 800, valor: (s) => s.granPremi },
  { id: 'dificil', nombre: 'Sin piedad', desc: 'Gana una copa en dificultad difícil o leyenda.', ico: 'calavera', xp: 500, valor: (s) => s.copasDificil },
  { id: 'leyenda', nombre: 'Más rápido que la máquina', desc: 'Gana una carrera en dificultad leyenda: los rivales van como el mejor piloto automático.', ico: 'rayo', xp: 800, valor: (s) => s.victoriasLeyenda },
  { id: 'noche', nombre: 'Noctámbulo', desc: 'Gana una carrera de noche.', ico: 'luna', xp: 250, valor: (s) => s.victoriasNoche },
  { id: 'lluvia', nombre: 'Bajo la lluvia', desc: 'Termina una carrera con lluvia.', ico: 'lluvia', xp: 250, valor: (s) => s.carrerasLluvia },
  { id: 'golpes', nombre: 'Chapa y pintura', desc: 'Acumula 100 golpes. El taller te lo agradece.', ico: 'golpe', xp: 100, meta: 100, valor: (s) => s.golpes },
  // los modos (game/modos/): eliminación, derrape por puntos, radares y punta a punta
  { id: 'superviviente', nombre: 'Último superviviente', desc: 'Gana una eliminación.', ico: 'superviviente', xp: 250, valor: (s) => s.elimGanadas },
  { id: 'rondas25', nombre: 'Siempre un coche detrás', desc: 'Supera 25 rondas de eliminación.', ico: 'modo-elim', xp: 300, meta: 25, valor: (s) => s.elimRondas },
  { id: 'combo10', nombre: 'Combo ×10', desc: 'Lleva el multiplicador de derrape a ×10.', ico: 'combo', xp: 250, meta: 10, valor: (s) => s.comboMax },
  { id: 'derrapeOro', nombre: 'Oro de lado', desc: 'Medalla de oro en una prueba de derrape.', ico: 'modo-derrape', xp: 300, valor: (s, p) => Object.values((p.modos && p.modos.derrape) || {}).filter((x) => (x.medalla || 0) >= 3).length },
  { id: 'radar180', nombre: 'Foto de récord', desc: 'Pasa por un radar a más de 180 km/h.', ico: 'modo-radar', xp: 200, meta: 180, unidad: 'km/h', valor: (s) => s.radarMax },
  { id: 'rutas', nombre: 'De punta a punta', desc: 'Gana en cinco rutas de punta a punta distintas.', ico: 'modo-punta', xp: 500, meta: 5, valor: (s, p) => Object.values((p.modos && p.modos.punta) || {}).filter((x) => x.ganadas > 0).length },
  // Gavà abierta (game/libre.js): conducción libre por la ciudad, sus pruebas y el contador de infracciones
  { id: 'callejero', nombre: 'Callejero', desc: 'Recorre 10 km en Gavà abierta.', ico: 'libre', xp: 200, meta: 10, unidad: 'km', valor: (s) => s.libreMetros / 1000 },
  { id: 'recadero', nombre: 'Recadero de Gavà', desc: 'Completa diez pruebas de Gavà abierta.', ico: 'modo-punta', xp: 300, meta: 10, valor: (s) => s.librePruebas },
  { id: 'oroCalle', nombre: 'Oro en la calle', desc: 'Medalla de oro en cinco pruebas de Gavà abierta.', ico: 'medallas', xp: 500, meta: 5, valor: (s, p) => Object.values(p.libre || {}).filter((x) => (x.medalla || 0) >= 3).length },
  { id: 'reto3', nombre: 'Tres de tres', desc: 'Corre el reto del día tres días seguidos.', ico: 'llama', xp: 200, meta: 3, unidad: 'días', valor: (s) => s.retoRacha },
  { id: 'reto7', nombre: 'Semana redonda', desc: 'Corre el reto del día siete días seguidos.', ico: 'llama', xp: 500, meta: 7, unidad: 'días', valor: (s) => s.retoRacha },
  { id: 'ejemplar', nombre: 'Conductor ejemplar', desc: 'Conduce 3 km seguidos en Gavà abierta sin una sola infracción.', ico: 'guante', xp: 300, meta: 3, unidad: 'km', valor: (s) => s.libreRacha / 1000 },
];

// ---------------------------------------------------------------- estadísticas
// metros, segundos y km/h; las que se ven en la página del piloto, por este orden (ui/perfil.js)
export const STATS = {
  carreras: 0, victorias: 0, podios: 0, abandonos: 0, sesiones: 0, vueltas: 0, metros: 0, tiempo: 0, vmax: 0, derrape: 0, derrapeMax: 0,
  adelantamientos: 0, vueltasRapidas: 0, records: 0, nitro: 0, golpes: 0, copas: 0, copasGanadas: 0, copasDificil: 0, granPremi: 0,
  pruebas: 0, pruebasGanadas: 0, victoriasFondo: 0, victoriasLimpias: 0, victoriasNoche: 0, carrerasLluvia: 0, victoriasLeyenda: 0,
  // los modos (game/modos/index.js): pruebas terminadas, eliminaciones, derrape, radares y punta a punta
  modos: 0, elimGanadas: 0, elimRondas: 0, derrapePuntos: 0, derrapeRecord: 0, comboMax: 0, radares: 0, radarMax: 0, puntaGanadas: 0,
  // Gavà abierta (game/libre.js): metros, pruebas con medalla, infracciones y la racha más larga sin ninguna (m)
  libreMetros: 0, librePruebas: 0, libreInfracciones: 0, libreRacha: 0,
  // el reto del día: cuántos se han corrido y la racha más larga de días seguidos
  retos: 0, retoRacha: 0,
};
// El reto del día engancha si se vuelve cada día: la primera vuelta válida del reto de cada día da experiencia, y más
// cuantos más días seguidos se lleven (40, 60, 80… hasta 160 desde el séptimo).
export const XP_RETO = (racha) => 40 + 20 * Math.min(Math.max(racha, 1) - 1, 6);
const diaDe = (f) => Math.round(Date.parse(f + 'T00:00:00Z') / 864e5);
// las que se guardan como máximo (no se suman)
const MAXIMOS = new Set(['vmax', 'derrapeMax', 'derrapeRecord', 'comboMax', 'radarMax', 'libreRacha', 'retoRacha']);
const nuevo = () => ({ v: 1, xp: 0, creado: Date.now(), stats: { ...STATS }, mejores: {}, medallas: {}, logros: {}, circuitos: {}, coches: {}, estimadas: {}, titulos: {}, pinturas: {}, modos: {}, libre: {}, titulo: null, reto: { ultima: null, racha: 0, mejor: 0 } });

export class Perfil {
  constructor() { this._d = null; this.subs = {}; this.cierres = []; }
  get d() {
    if (this._d) return this._d;
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
    const n = nuevo();
    d = d && typeof d === 'object' ? { ...n, ...d, stats: { ...n.stats, ...(d.stats || {}) } } : n;
    for (const k of ['mejores', 'medallas', 'logros', 'circuitos', 'coches', 'estimadas', 'titulos', 'pinturas', 'modos', 'libre']) if (!d[k] || typeof d[k] !== 'object') d[k] = {};
    if (!d.reto || typeof d.reto !== 'object') d.reto = { ultima: null, racha: 0, mejor: 0 };
    this._d = d;
    this._deRecords();
    return d;
  }
  guardar() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch (_) {} this.emit('cambio'); }
  // para las pruebas y la demo: otro perfil entero (o uno nuevo con null)
  reemplazar(d) { this._d = null; try { if (d) localStorage.setItem(KEY, JSON.stringify(d)); else localStorage.removeItem(KEY); } catch (_) {} return this.d; }
  on(ev, fn) { (this.subs[ev] || (this.subs[ev] = [])).push(fn); return () => { const l = this.subs[ev]; const i = l ? l.indexOf(fn) : -1; if (i >= 0) l.splice(i, 1); }; }
  emit(ev, a, b) { for (const f of (this.subs[ev] || []).slice()) { try { f(a, b); } catch (e) { console.error('[perfil]', ev, e); } } }
  // lo que se apunta al cerrar una sesión además de lo del perfil (el campeonato: game/campeonato.js)
  //   perfil.alCerrar((sesion, r, cuenta) => …)   cuenta.xp(n, motivo) suma experiencia al resumen de la sesión
  alCerrar(fn) { this.cierres.push(fn); }

  // los récords guardados de contrarreloj también son mejores vueltas (las de antes del perfil cuentan)
  _deRecords() {
    let rs = {};
    try { rs = JSON.parse(localStorage.getItem(RKEY) || '{}') || {}; } catch (_) {}
    const d = this._d;
    for (const k in rs) {
      const ms = rs[k] && rs[k].ms; if (!(ms > 0)) continue;
      if (!d.mejores[k] || ms < d.mejores[k]) d.mejores[k] = ms;
      const [c, coche] = k.split('|'), m = medallaDe(ms, referencia(c, coche, d.estimadas));
      if (m > (d.medallas[c] || 0)) d.medallas[c] = m;
    }
  }

  // ---- nivel
  nivel(xp = this.d.xp) {
    let n = 1, desde = 0;
    while (n < NIVEL_MAX && xp >= desde + xpNivel(n)) { desde += xpNivel(n); n++; }
    const hasta = n < NIVEL_MAX ? desde + xpNivel(n) : desde;
    const t = this.tituloDeNivel(n), sig = TITULOS.find((x) => x.n > n) || null;
    return { nivel: n, xp, desde, hasta, k: n < NIVEL_MAX ? clamp((xp - desde) / (hasta - desde), 0, 1) : 1, titulo: t.nombre, siguiente: sig, max: n >= NIVEL_MAX };
  }
  tituloDeNivel(n) { let t = TITULOS[0]; for (const x of TITULOS) if (x.n <= n) t = x; return t; }
  // los títulos que se pueden llevar: los de nivel alcanzados y los de las copas ganadas
  titulos() {
    const n = this.nivel().nivel, d = this.d;
    return TITULOS.filter((t) => t.n <= n).concat(TITULOS_COPA.filter((t) => d.titulos[t.id]));
  }
  titulo() {
    const d = this.d, l = this.titulos(), t = d.titulo && l.find((x) => x.id === d.titulo);
    return (t || this.tituloDeNivel(this.nivel().nivel)).nombre;
  }
  ponTitulo(id) { this.d.titulo = id || null; this.guardar(); }
  // experiencia: devuelve si se ha subido de nivel
  ganaXP(n, motivo) {
    n = Math.round(n);
    if (!(n > 0)) return false;
    const antes = this.nivel().nivel;
    this.d.xp += n;
    const ahora = this.nivel();
    if (ahora.nivel > antes) { this.emit('nivel', ahora, motivo); return true; }
    return false;
  }

  // ---- medallas
  medalla(circuito) { return this.d.medallas[circuito] || 0; }
  // la mejor vuelta en un circuito: con cualquier coche, o con uno
  mejor(circuito, coche) {
    const d = this.d;
    if (coche) { const ms = d.mejores[circuito + '|' + coche]; return ms ? { ms, coche } : null; }
    let b = null;
    for (const k in d.mejores) { const [c, k2] = k.split('|'); if (c === circuito && (!b || d.mejores[k] < b.ms)) b = { ms: d.mejores[k], coche: k2 }; }
    return b;
  }
  referencia(circuito, coche) { return referencia(circuito, coche, this.d.estimadas); }
  // una vuelta válida: ¿mejora la marca o la medalla? { medalla, antes, nueva, mejora }
  // (en modo fácil la medalla cuenta, pero el tiempo no entra entre las mejores vueltas)
  vuelta(circuito, coche, ms, facil = false) {
    const d = this.d, k = circuito + '|' + coche;
    const mejora = !facil && (!d.mejores[k] || ms < d.mejores[k]);
    if (mejora) d.mejores[k] = ms;
    const m = medallaDe(ms, this.referencia(circuito, coche)), antes = d.medallas[circuito] || 0;
    if (m > antes) d.medallas[circuito] = m;
    return { medalla: m, antes, nueva: m > antes, mejora };
  }
  // ---- el reto del día
  // corrido el reto de `fecha` ('AAAA-MM-DD', el día del servidor): cuenta una vez por día y alarga la racha si el
  // anterior fue el de la víspera. Devuelve { racha, xp, mejor } la primera vez de cada día, y null si ya contaba.
  retoHecho(fecha) {
    const d = this.d, r = d.reto;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || (r.ultima && diaDe(fecha) <= diaDe(r.ultima))) return null;
    r.racha = r.ultima && diaDe(fecha) - diaDe(r.ultima) === 1 ? r.racha + 1 : 1;
    r.ultima = fecha; r.mejor = Math.max(r.mejor || 0, r.racha);
    d.stats = this.suma({ retos: 1, retoRacha: r.racha });
    return { racha: r.racha, xp: XP_RETO(r.racha), mejor: r.mejor };
  }
  // la racha en pie el día `hoy`: sigue viva si el último reto corrido fue el de hoy o el de ayer
  rachaReto(hoy) {
    const r = this.d.reto, dd = r.ultima && /^\d{4}-\d{2}-\d{2}$/.test(hoy || '') ? diaDe(hoy) - diaDe(r.ultima) : NaN;
    return { racha: dd === 0 || dd === 1 ? r.racha : 0, hoy: dd === 0, mejor: r.mejor || 0 };
  }
  // pinturas que se pueden poner a cualquier coche (las ganadas)
  pinturasExtra() { const d = this.d; return PINTURAS.filter((p) => d.pinturas[p.id]); }

  // ---- logros
  logro(id) { return LOGROS.find((l) => l.id === id) || null; }
  conseguido(id) { return !!this.d.logros[id]; }
  progreso(l, s = this.d.stats) { const v = Math.max(0, +l.valor(s, this.d) || 0), m = l.meta || 1; return { v, meta: m, k: clamp(v / m, 0, 1) }; }
  // repasa los logros con estas estadísticas (las guardadas más las de la sesión en curso) y da los nuevos
  revisa(s = this.d.stats) {
    const d = this.d, nuevos = [];
    for (const l of LOGROS) {
      if (d.logros[l.id]) continue;
      if ((+l.valor(s, d) || 0) >= (l.meta || 1)) { d.logros[l.id] = Date.now(); nuevos.push(l); }
    }
    for (const l of nuevos) {
      if (l.pintura) d.pinturas[l.pintura] = d.pinturas[l.pintura] || Date.now();
      this.ganaXP(l.xp, 'logro');
      this.emit('logro', l);
    }
    if (nuevos.length) this.guardar();
    return nuevos;
  }
  // premios del campeonato: { titulo: { id, nombre }, pintura: id, xp }
  premio({ titulo, pintura } = {}) {
    const d = this.d, out = [];
    if (titulo) { if (!TITULOS_COPA.find((t) => t.id === titulo.id)) TITULOS_COPA.push(titulo); if (!d.titulos[titulo.id]) { d.titulos[titulo.id] = Date.now(); out.push({ tipo: 'titulo', ...titulo }); } }
    if (pintura && !d.pinturas[pintura]) { d.pinturas[pintura] = Date.now(); const p = PINTURAS.find((x) => x.id === pintura); if (p) out.push({ tipo: 'pintura', ...p }); }
    return out;
  }
  // sumar las estadísticas de una sesión (los máximos, como máximos)
  suma(acc, s = this.d.stats) {
    const out = { ...s };
    for (const k in acc) {
      if (!(k in STATS)) continue;
      if (MAXIMOS.has(k)) out[k] = Math.max(out[k] || 0, acc[k]); else out[k] = (out[k] || 0) + acc[k];
    }
    return out;
  }
}
export const perfil = new Perfil();

// ---------------------------------------------------------------- lo que se recoge en cada sesión
const XP_PUESTO = [120, 80, 60, 40, 30, 20, 10, 0];
const XP_KM = 25;
class Recolector {
  constructor(s) {
    this.s = s; this.cerrado = false; this.resumen = null;
    this.a = { metros: 0, tiempo: 0, vmax: 0, derrape: 0, derrapeMax: 0, nitro: 0, golpes: 0, adelantamientos: 0, vueltas: 0, records: 0 };
    this.der = 0; this.derT = 0;        // derrape en curso (m) y el respiro antes de darlo por acabado
    this.ki = 0; this.tGolpe = 0; this.tChoque = 0;
    this.puesto = 0; this.puestoT = 0; this.cand = 0;
    this.medallas = [];                 // las medallas de esta sesión (para los resultados)
    this.logros = [];                   // los logros de esta sesión
    this.xp = [];                       // [motivo, xp]
    this.revT = 0;
    this.nivel0 = perfil.nivel();
    this._off = perfil.on('logro', (l) => { this.logros.push(l.id); this.xp.push(['Logro «' + l.nombre + '»', l.xp]); });
  }
  get me() { return this.s.me; }
  get corriendo() { const s = this.s; return s.state === 'carrera' && s.me && !s.me.finished; }
  paso(dt) {
    if (!this.corriendo) return;
    const v = this.s.veh, a = this.a;
    a.metros += Math.abs(v.speed) * dt; a.tiempo += dt;
    if (v.kmh > a.vmax) a.vmax = v.kmh;
    if (v.nitroOn) a.nitro += dt;
    // derrape: como el cartel del HUD (session.js), con un respiro de 0,4 s entre una curva y la siguiente
    if (v.drift > 0.5 && Math.abs(v.driftAng) > 0.14 && v.onGround >= 2) { const m = Math.hypot(v.vel.x, v.vel.z) * dt; this.der += m; a.derrape += m; this.derT = 0.4; }
    else if (this.der > 0 && (this.derT -= dt) <= 0) { a.derrapeMax = Math.max(a.derrapeMax, this.der); this.der = 0; }
    if (this.der > a.derrapeMax) a.derrapeMax = this.der;
    // golpes: contra lo que sea (los choques de un mismo golpe, uno) y contra otro coche
    this.tGolpe -= dt; this.tChoque -= dt;
    const im = v.impacts;
    if (im.length < this.ki) this.ki = 0;
    for (; this.ki < im.length; this.ki++) if (im[this.ki].v > 4 && this.tGolpe <= 0) { a.golpes++; this.tGolpe = 0.6; }
    if (this.s.carHit > 3 && this.tChoque <= 0) { a.golpes++; this.tChoque = 0.8; }
  }
  frame(dt) {
    this.ki = 0;                          // la sesión vacía los golpes del coche antes de este gancho
    if (!dt || !this.corriendo) return;
    const me = this.me;
    // adelantamientos: un puesto ganado que se aguanta un segundo (dos coches lado a lado no cuentan diez veces)
    if (this.s.mode === 'carrera' && this.s.entries.length > 1) {
      if (!this.puesto) this.puesto = me.place;
      if (me.place !== this.puesto) {
        if (me.place !== this.cand) { this.cand = me.place; this.puestoT = 0; }
        else if ((this.puestoT += dt) > 1) { if (me.place < this.puesto) this.a.adelantamientos += this.puesto - me.place; this.puesto = me.place; }
      } else this.cand = 0;
    }
    // los logros que se consiguen conduciendo salen en el momento
    if ((this.revT -= dt) <= 0) { this.revT = 0.5; perfil.revisa(perfil.suma(this.a)); }
  }
  evento(ev) {
    const s = this.s;
    if (ev.e !== s.me || ev.type !== 'vuelta' || !ev.valid) return;
    this.a.vueltas++;
    if (s.mode === 'contrarreloj' && s.record && ev.ms < s.record.ms) this.a.records++;
    const c = s.track.id, coche = s.spec.id;
    // el reto del día: la primera vuelta válida del día (en modo fácil no, como en su clasificación)
    const reto = s.o && s.o.reto;
    if (reto && reto.fecha && !s.facil) {
      const rr = perfil.retoHecho(reto.fecha);
      if (rr) { this.xp.push([rr.racha > 1 ? `Reto del día · ${rr.racha} días seguidos` : 'Reto del día', rr.xp]); perfil.ganaXP(rr.xp, 'reto'); perfil.emit('reto', rr); }
    }
    // un circuito que no está en la tabla de referencias: se estima con la trazada ideal (y se guarda)
    if (!perfil.referencia(c, coche)) { const e = estimarReferencia(s.auto, s.track); if (e) perfil.d.estimadas[c + '|' + coche] = e; }
    const m = perfil.vuelta(c, coche, ev.ms, !!s.facil);
    if (m.nueva) {
      const xp = MEDALLAS.slice(m.antes + 1, m.medalla + 1).reduce((t, x) => t + x.xp, 0);
      this.medallas.push({ circuito: c, n: m.medalla, antes: m.antes, ms: ev.ms, coche });
      this.xp.push(['Medalla de ' + MEDALLAS[m.medalla].nombre.toLowerCase(), xp]);
      perfil.ganaXP(xp, 'medalla');
      perfil.emit('medalla', { circuito: c, n: m.medalla, antes: m.antes, ms: ev.ms, coche, nombre: s.o.circuitoInfo && s.o.circuitoInfo.nombre });
    }
    perfil.guardar();
  }
  resultados(r) {
    // (se piden otra vez al volver de la repetición: lo que añadieron los cierres, como el campeonato, se repite)
    if (!this.cerrado) { const k0 = new Set(Object.keys(r)); this._cerrar(r); this.adj = {}; for (const k of Object.keys(r)) if (!k0.has(k)) this.adj[k] = r[k]; }
    else if (this.adj) Object.assign(r, this.adj);
    if (this.resumen) r.piloto = this.resumen;
  }
  dispose() {
    if (!this.cerrado) this._cerrar(null);
    if (this._off) this._off();
  }
  // apunta la sesión en el perfil: r = resultados (null si se sale a medias)
  _cerrar(r) {
    this.cerrado = true;
    const s = this.s, a = this.a, d = perfil.d, st = d.stats;
    if (this.der > a.derrapeMax) a.derrapeMax = this.der;
    if (a.metros < 5 && !r) return;                    // ni se ha movido: no cuenta
    // (los modos solos, como el derrape o los radares, no son carreras aunque en una copa lleven tabla: r.solo)
    const carrera = s.mode === 'carrera' && !!r && r.de > 1 && !r.solo;
    const add = { ...a, sesiones: s.mode === 'contrarreloj' ? 1 : 0 };
    const c = s.track.id, coche = s.spec.id;
    if (s.mode !== 'libre') d.circuitos[c] = (d.circuitos[c] || 0) + 1;        // (Gavà abierta no es un circuito)
    // la experiencia de la sesión (las medallas y los logros ya la han sumado al conseguirse)
    const xp = this.xp, gana = (m, n) => { n = Math.round(n); if (n > 0) { xp.push([m, n]); perfil.ganaXP(n, m); } };
    d.stats = perfil.suma(add, st);
    gana('Kilómetros', a.metros / 1000 * XP_KM);
    if (s.mode === 'contrarreloj') { gana('Vueltas válidas', a.vueltas * 10); gana('Récords batidos', a.records * 50); }
    if (carrera) {
      const p = r.puesto || 0, hora = s.o.hora || (s.g.settings && s.g.settings.get('hora')), clima = s.o.clima || (s.g.settings && s.g.settings.get('clima'));
      const sum = { carreras: 1 };
      d.coches[coche] = (d.coches[coche] || 0) + 1;
      // (la dificultad, game/dificultad.js: en fácil la carrera da menos experiencia y en difícil y leyenda, más)
      const nv = !s.online && s.nivel ? s.nivel : null, kx = nv ? nv.xp : 1, tn = nv && nv.v !== 1 ? ' · ' + nv.t.toLowerCase() : '';
      if (p === 1) { sum.victorias = 1; if (r.de >= 6) sum.victoriasFondo = 1; if (!a.golpes) sum.victoriasLimpias = 1; if (hora === 'noche') sum.victoriasNoche = 1; if (nv && nv.v === 3) sum.victoriasLeyenda = 1; }
      if (p >= 1 && p <= 3) sum.podios = 1;
      if (clima === 'lluvia') sum.carrerasLluvia = 1;
      const mejores = (r.tabla || []).map((f) => f.mejor).filter((x) => x > 0), mio = (r.tabla || []).find((f) => f.yo);
      if (mio && mio.mejor > 0 && mio.mejor <= Math.min(...mejores)) sum.vueltasRapidas = 1;
      d.stats = perfil.suma(sum);
      gana((p === 1 ? 'Victoria' : 'Carrera terminada · ' + p + '.º') + tn, (40 + (XP_PUESTO[p - 1] || 0) * (r.de >= 3 ? 1 : 0.5)) * kx);
      if (sum.vueltasRapidas) gana('Vuelta rápida', 25);
    } else if (!r && s.mode === 'carrera' && s.state !== 'previa' && s.entries && s.entries.length > 1) d.stats = perfil.suma({ abandonos: 1 });
    // el campeonato (y lo que venga) apunta lo suyo y suma su experiencia al resumen
    const cuenta = { xp: (n, motivo) => gana(motivo, n), sesion: s };
    for (const f of perfil.cierres) { try { f(s, r, cuenta); } catch (e) { console.error('[perfil] cierre', e); } }
    perfil.revisa();
    perfil.guardar();
    if (!r) return;
    const total = xp.reduce((t, [, n]) => t + n, 0);
    this.resumen = {
      xp: total, desglose: xp.slice(),
      antes: this.nivel0, despues: perfil.nivel(), medallas: this.medallas.slice(), logros: this.logros.slice(),
      circuito: c, coche, medalla: perfil.medalla(c), mejor: perfil.mejor(c, coche), referencia: perfil.referencia(c, coche),
    };
  }
}
// las sesiones en línea también cuentan (kilómetros, carreras, victorias)
registrar((s) => new Recolector(s));
