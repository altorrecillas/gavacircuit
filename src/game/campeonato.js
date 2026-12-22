// Modo campeonato: copas por los barrios de Gavà, de tres a cinco pruebas con los circuitos del juego, una parrilla
// fija de rivales (nombre, barrio, coche y color) que corre toda la copa, puntos por puesto, clasificación entre
// pruebas y premios (copas que se abren, títulos y pinturas del perfil: game/perfil.js). La copa en curso se guarda en
// el dispositivo (localStorage «gavacircuit.campeonato») después de cada prueba: se deja a medias y se sigue otro día.
// Sin DOM ni three.js; las pantallas están en ui/campeonato.js.
//
// Cada prueba es { circuito, modo: 'carrera', vueltas, rivales?, hora?, clima? } (hora: manana | mediodia | tarde |
// atardecer | noche; clima: despejado | lluvia). Un modo nuevo entra en las copas así:
//   registrarModo('eliminacion', { nombre: 'Eliminación', ico: 'bandera', texto: (p) => '…',
//     opciones: (prueba, copa) => ({ modo: 'eliminacion', vueltas: prueba.vueltas }),     // lo que recibe play()
//     clasificar: (r, sesion) => [{ nombre, yo, coche, mejor, fuera }…] });                 // orden final de la prueba
// y luego, en COPAS, una prueba { circuito: 'centre', modo: 'eliminacion', vueltas: 5 }.
import { perfil, TITULOS_COPA } from './perfil.js';
import { NIVELES, nivelDe } from './dificultad.js';
import { carById } from './cars.js';
import { MODOS_COPA } from './modos/copa.js';

const KEY = 'gavacircuit.campeonato';
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// puntos por puesto (ocho coches como mucho) y por la vuelta rápida de la prueba
export const PUNTOS = [25, 18, 15, 12, 10, 8, 6, 4];
export const PUNTOS_VUELTA = 2;
// dificultad de la copa: los niveles de game/dificultad.js (lo rápido que van los rivales y cuánta experiencia da)
export const DIFICULTADES = NIVELES;
// lo que exige cada copa dentro de su nivel, en veces la referencia de las medallas (+: rivales más lentos): la
// primera es para empezar y el Gran Premi, la más dura
const EXIGE = { cantintorer: 0.025, centre: 0.012, gavamar: 0, muntanya: -0.01, granpremi: -0.02 };
export const HORAS = { manana: 'Mañana', mediodia: 'Mediodía', tarde: 'Tarde', atardecer: 'Atardecer', noche: 'Noche' };
export const CLIMAS = { despejado: 'Despejado', lluvia: 'Lluvia' };

// ---------------------------------------------------------------- modos de prueba
const porTabla = (r) => (r && r.tabla ? r.tabla.filter((f) => !f.abandono).concat(r.tabla.filter((f) => f.abandono)) : []);
export const MODOS = {
  carrera: {
    nombre: 'Carrera', ico: 'bandera',
    texto: (p) => (p.vueltas > 1 ? p.vueltas + ' vueltas' : 'Una vuelta'),
    opciones: (p) => ({ modo: 'carrera', vueltas: p.vueltas }),
    clasificar: porTabla,
  },
};
export function registrarModo(id, def) { MODOS[id] = { ...MODOS.carrera, ...def }; return MODOS[id]; }
export const modoDe = (p) => MODOS[p.modo] || MODOS.carrera;
// los modos de game/modos/ (solo: sin rivales en pista; la parrilla de la copa corre en simulado con su ritmo)
for (const [id, def] of Object.entries(MODOS_COPA)) registrarModo(id, def);

// ---------------------------------------------------------------- rivales y copas
// ritmo: lo rápido que es cada rival frente a los demás de su copa (el de más ritmo, el más rápido; parrilla(), abajo,
// lo pasa al nivel de dificultad); nivel: su carácter al volante (driver.js: por encima de 0,9, más fino)
const R = (id, nombre, barrio, coche, color, ritmo, nivel = 0.9) => ({ id, nombre, barrio, coche, color, ritmo, nivel });
export const COPAS = [
  {
    id: 'cantintorer', nombre: 'Copa Can Tintorer', barrio: 'Can Tintorer · Can Tries · Les Bòbiles', categoria: 'Utilitarios', coches: ['urbano'],
    desc: 'La de los que empiezan: sprints cortos entre la riera y la montaña con el Urbano Uno, todos con el mismo coche.',
    rivales: [
      R('pol', 'Pol Riera', 'Can Tintorer', 'urbano', 0xd21f2b, 0.925, 0.92), R('laia', 'Laia Ferrer', 'Les Colomeres', 'urbano', 0xf4f4f1, 0.915),
      R('quim', 'Quim Soler', 'Centre', 'urbano', 0x1c3f8f, 0.905), R('aina', 'Aina Vidal', 'Can Tries', 'urbano', 0x2f9e58, 0.895),
      R('biel', 'Biel Montané', 'Les Bòbiles', 'urbano', 0xf2b33d, 0.88, 0.86),
    ],
    pruebas: [
      { circuito: 'cantintorer', modo: 'carrera', vueltas: 3, hora: 'tarde' },
      { circuito: 'bobiles', modo: 'carrera', vueltas: 3, hora: 'manana' },
      { circuito: 'tintorer-tries', modo: 'carrera', vueltas: 2, hora: 'atardecer' },
    ],
    premio: { titulo: { id: 'copa-cantintorer', nombre: 'Campeón de Can Tintorer' }, pintura: 'teja' },
  },
  {
    id: 'centre', nombre: 'Copa Centre', barrio: 'Centre · La Barceloneta · Diagonal', categoria: 'Gran turismo', coches: ['rambla', 'garraf'], requiere: 'cantintorer',
    desc: 'El casco antiguo y sus calles estrechas, con los gran turismo. La última prueba, de noche.',
    rivales: [
      R('marc', 'Marc Casals', 'Centre', 'rambla', 0xb81d24, 0.945, 0.95), R('nuria', 'Núria Sala', 'La Barceloneta', 'garraf', 0x1c5fd0, 0.94),
      R('jordi', 'Jordi Pons', 'Diagonal', 'rambla', 0x1d4e89, 0.93), R('carla', 'Carla Bosch', 'Les Bòbiles', 'garraf', 0xe24a1a, 0.925),
      R('arnau', 'Arnau Martí', 'Centre', 'rambla', 0xdfe3e6, 0.915), R('julia', 'Júlia Roig', 'Can Tries', 'garraf', 0xf2c230, 0.905, 0.88),
    ],
    pruebas: [
      { circuito: 'centre', modo: 'carrera', vueltas: 3, hora: 'mediodia' },
      { circuito: 'diagonal', modo: 'eliminacion', vueltas: 6, hora: 'tarde' },
      { circuito: 'bobiles-diagonal', modo: 'carrera', vueltas: 2, hora: 'atardecer' },
      { circuito: 'centre-barceloneta', modo: 'carrera', vueltas: 2, hora: 'noche' },
    ],
    premio: { titulo: { id: 'copa-centre', nombre: 'Campeón del Centre' }, pintura: 'granate' },
  },
  {
    id: 'gavamar', nombre: 'Copa Gavà Mar', barrio: 'Gavà Mar · Avinguda del Mar · Joan Carles I', categoria: 'Gran turismo', coches: ['rambla', 'garraf'], requiere: 'centre',
    desc: 'De la ciudad a la playa por las avenidas anchas: rectas largas, rebufo y una prueba con lluvia.',
    rivales: [
      R('mar', 'Mar Ribas', 'Gavà Mar', 'garraf', 0x2a7d4f, 0.96, 0.96), R('oriol', 'Oriol Tous', 'Gavà Mar', 'rambla', 0x5c6b73, 0.955),
      R('didac', 'Dídac Serra', 'Ausiàs March', 'rambla', 0xe0a020, 0.945), R('berta', 'Berta Comas', 'Àngela Roca', 'garraf', 0xf4f4f1, 0.94),
      R('sergi', 'Sergi Puig', 'Les Colomeres', 'rambla', 0x1b1e22, 0.93), R('clara', 'Clara Valls', 'Can Pere Bori', 'garraf', 0xe24a1a, 0.92, 0.9),
    ],
    pruebas: [
      { circuito: 'gavamar', modo: 'carrera', vueltas: 2, hora: 'mediodia' },
      { circuito: 'avmar', modo: 'radares', vueltas: 1, hora: 'tarde' },
      { circuito: 'ausiasmarch-angelaroca', modo: 'carrera', vueltas: 2, hora: 'tarde', clima: 'lluvia' },
      { circuito: 'colomeres-perebori', modo: 'carrera', vueltas: 2, hora: 'atardecer' },
    ],
    premio: { titulo: { id: 'copa-gavamar', nombre: 'Señor de Gavà Mar' }, pintura: 'turquesa' },
  },
  {
    id: 'muntanya', nombre: 'Copa de la Muntanya', barrio: 'Bruguers · Ca n\'Espinós · Can Tries', categoria: 'Tracción total', coches: ['garraf'], requiere: 'gavamar',
    desc: 'Carreteras de montaña con el Garraf RS: subidas, curvas ciegas y una noche de lluvia al pie de la sierra.',
    rivales: [
      R('roger', 'Roger Bru', 'Bruguers', 'garraf', 0x16191d, 0.97, 0.96), R('ona', 'Ona Planas', 'Ca n\'Espinós', 'garraf', 0xf2c230, 0.96),
      R('eloi', 'Eloi Mas', 'Can Tries', 'garraf', 0x1c5fd0, 0.955), R('irene', 'Irene Font', 'Bruguers', 'garraf', 0xf4f4f1, 0.945),
      R('ferran', 'Ferran Coll', 'Les Colomeres', 'garraf', 0xe24a1a, 0.935), R('mireia', 'Mireia Grau', 'Centre', 'garraf', 0x2a7d4f, 0.925, 0.9),
    ],
    pruebas: [
      { circuito: 'bruguers', modo: 'punta', vueltas: 1, hora: 'manana' },
      { circuito: 'cantries', modo: 'carrera', vueltas: 3, hora: 'noche', clima: 'lluvia' },
      { circuito: 'canespinos', modo: 'derrape', vueltas: 1, hora: 'atardecer' },
    ],
    premio: { titulo: { id: 'copa-muntanya', nombre: 'Rey de la montaña' }, pintura: 'pino' },
  },
  {
    id: 'granpremi', nombre: 'Gran Premi de Gavà', barrio: 'Toda la ciudad', categoria: 'Hiperdeportivos', coches: ['marina'], requiere: 'muntanya', final: true,
    desc: 'La final: los campeones de cada barrio con el Marina Hyper, cinco pruebas y la vuelta entera a la ciudad de noche.',
    rivales: [
      R('pol', 'Pol Riera', 'Can Tintorer', 'marina', 0xc8102e, 0.985, 0.98), R('marc', 'Marc Casals', 'Centre', 'marina', 0xf2b33d, 0.98, 0.97),
      R('mar', 'Mar Ribas', 'Gavà Mar', 'marina', 0x0e7c86, 0.975, 0.97), R('roger', 'Roger Bru', 'Bruguers', 'marina', 0x10151c, 0.97, 0.96),
      R('vera', 'Vera Alsina', 'Les Bòbiles', 'marina', 0xe9ecef, 0.965), R('alex', 'Àlex Rovira', 'Ausiàs March', 'marina', 0x6a3fb5, 0.955),
      R('nuria', 'Núria Sala', 'La Barceloneta', 'marina', 0xf2b33d, 0.95, 0.92),
    ],
    pruebas: [
      { circuito: 'ausiasmarch', modo: 'carrera', vueltas: 4, hora: 'manana' },
      { circuito: 'angelaroca', modo: 'carrera', vueltas: 5, hora: 'mediodia' },
      { circuito: 'centre-barceloneta', modo: 'carrera', vueltas: 2, hora: 'tarde', clima: 'lluvia' },
      { circuito: 'tintorer-tries', modo: 'carrera', vueltas: 2, hora: 'atardecer' },
      { circuito: 'gava', modo: 'carrera', vueltas: 2, hora: 'noche' },
    ],
    premio: { titulo: { id: 'copa-granpremi', nombre: 'Campeón del Gran Premi' }, pintura: 'oro' },
  },
];
for (const c of COPAS) if (c.premio && c.premio.titulo && !TITULOS_COPA.find((t) => t.id === c.premio.titulo.id)) TITULOS_COPA.push(c.premio.titulo);
export const copaDe = (id) => COPAS.find((c) => c.id === id) || null;
// el color con el que corre un rival: el suyo, salvo que el jugador lleve ese mismo coche y ese color (entonces, otro
// de la paleta de su coche que no lleve nadie de la copa)
function colorRival(c, e, r) {
  if (r.coche !== e.coche || r.color !== e.color) return r.color;
  const libre = (carById(r.coche).colores || []).find((x) => x !== e.color && !c.rivales.some((y) => y.coche === r.coche && y.color === x));
  return libre ?? r.color;
}
// trofeo por el puesto final: 3 oro, 2 plata, 1 bronce, 0 sin podio
export const trofeoDe = (puesto) => (puesto === 1 ? 3 : puesto === 2 ? 2 : puesto === 3 ? 1 : 0);
export const TROFEOS = ['Participación', 'Bronce', 'Plata', 'Oro'];
const XP_TROFEO = [0, 400, 650, 1000];

// ---------------------------------------------------------------- lo guardado
const nuevo = () => ({ v: 1, enCurso: {}, copas: {} });
export class Campeonato {
  constructor() { this._d = null; this.subs = []; this.maxVueltas = 0; }
  get d() {
    if (this._d) return this._d;
    let d = null;
    try { d = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
    d = d && typeof d === 'object' ? { ...nuevo(), ...d } : nuevo();
    if (!d.enCurso || typeof d.enCurso !== 'object') d.enCurso = {};
    if (!d.copas || typeof d.copas !== 'object') d.copas = {};
    return (this._d = d);
  }
  guardar() { try { localStorage.setItem(KEY, JSON.stringify(this.d)); } catch (_) {} for (const f of this.subs) { try { f(); } catch (_) {} } }
  reemplazar(d) { this._d = null; try { if (d) localStorage.setItem(KEY, JSON.stringify(d)); else localStorage.removeItem(KEY); } catch (_) {} return this.d; }
  alCambiar(f) { this.subs.push(f); return () => { const i = this.subs.indexOf(f); if (i >= 0) this.subs.splice(i, 1); }; }

  // ---- estado de cada copa
  abierta(id) { const c = copaDe(id); if (!c) return false; if (!c.requiere) return true; const r = this.d.copas[c.requiere]; return !!(r && r.mejor && r.mejor <= 3); }
  enCurso(id) { return this.d.enCurso[id] || null; }
  historial(id) { return this.d.copas[id] || null; }
  // 'cerrada' | 'nueva' | 'en_curso' | 'terminada' (la última prueba ya está y falta ver el podio o empezarla otra vez)
  estado(id) { if (!this.abierta(id)) return 'cerrada'; const e = this.enCurso(id); return !e ? 'nueva' : e.fin ? 'terminada' : 'en_curso'; }

  empezar(id, { coche, color, dif = 1 } = {}) {
    const c = copaDe(id); if (!c) return null;
    const k = c.coches.includes(coche) ? coche : c.coches[0];
    const e = { copa: id, dif: clamp(dif | 0, 0, NIVELES.length - 1), coche: k, color, prueba: 0, resultados: [], inicio: Date.now(), fin: false };
    this.d.enCurso[id] = e; this.guardar();
    return e;
  }
  abandonar(id) { delete this.d.enCurso[id]; this.guardar(); }

  // la parrilla de la próxima prueba: la primera, del más rápido al más lento; después, por la clasificación
  parrilla(id) {
    const c = copaDe(id), e = this.enCurso(id); if (!c || !e) return [];
    const p = c.pruebas[Math.min(e.prueba, c.pruebas.length - 1)], dif = nivelDe(e.dif);
    let orden = c.rivales.slice().sort((a, b) => b.ritmo - a.ritmo);
    if (e.resultados.length) { const t = this.clasificacion(id).filas; orden.sort((a, b) => t.findIndex((f) => f.id === a.id) - t.findIndex((f) => f.id === b.id)); }
    const n = clamp(p.rivales ?? c.rivales.length, 1, 7);
    // vuelta: lo que tarda su vuelta frente a la referencia de las medallas (game/dificultad.js): la del nivel, lo que
    // exige la copa, su sitio entre los rivales de la copa (el más rápido, el abanico entero por detrás) y un poco
    // menos en cada prueba (la copa se pone más exigente). ritmo, al revés (1 / vuelta): con él puntúan los rivales
    // simulados de los modos sin rivales en pista (game/modos/base.js)
    const rs = c.rivales.map((r) => r.ritmo), top = Math.max(...rs), abajo = Math.min(...rs);
    return orden.slice(0, n).map((r) => {
      const rel = top > abajo ? (top - r.ritmo) / (top - abajo) : 0;
      const vuelta = Math.max(1, dif.vuelta + (EXIGE[c.id] || 0) + dif.abanico * rel - 0.004 * e.prueba);
      return { id: r.id, nombre: r.nombre, barrio: r.barrio, coche: r.coche, color: colorRival(c, e, r), nivel: r.nivel, vuelta: +vuelta.toFixed(4), ritmo: +(1 / vuelta).toFixed(4) };
    });
  }
  // lo que se le pasa a play() para correr la próxima prueba
  opciones(id) {
    const c = copaDe(id), e = this.enCurso(id); if (!c || !e || e.fin) return null;
    const p = c.pruebas[e.prueba], m = modoDe(p), par = this.parrilla(id);
    const o = { dificultad: e.dif, ...m.opciones(p, c), circuito: p.circuito, coche: e.coche, color: e.color, rivales: m.solo ? 0 : par.length, parrilla: par,
      campeonato: { copa: id, prueba: e.prueba, de: c.pruebas.length } };
    if (p.hora) o.hora = p.hora;
    if (p.clima) o.clima = p.clima;
    if (this.maxVueltas > 0 && o.vueltas > this.maxVueltas) o.vueltas = this.maxVueltas;          // para las pruebas automáticas
    return o;
  }

  // clasificación de la copa tras n pruebas (por defecto, todas las corridas): filas ordenadas con puntos, victorias,
  // podios, el último resultado y cuántos puestos se ha subido (+) o bajado (−) con la última prueba
  clasificacion(id, n) {
    const c = copaDe(id), e = this.enCurso(id) || { resultados: [] };
    const hasta = n == null ? e.resultados.length : clamp(n, 0, e.resultados.length);
    const tabla = (k) => {
      const t = new Map();
      t.set('yo', { id: 'yo', yo: true, puntos: 0, victorias: 0, podios: 0, ultimo: null, ultimosPuntos: 0, puestos: [] });
      for (const r of c.rivales) t.set(r.id, { id: r.id, yo: false, puntos: 0, victorias: 0, podios: 0, ultimo: null, ultimosPuntos: 0, puestos: [] });
      for (let i = 0; i < k; i++) for (const f of e.resultados[i].filas) {
        const x = t.get(f.id); if (!x) continue;
        x.puntos += f.puntos; if (f.puesto === 1) x.victorias++; if (f.puesto <= 3) x.podios++;
        x.ultimo = f.puesto; x.puestos[i] = f.puesto;
        if (i === k - 1) x.ultimosPuntos = f.puntos;
      }
      return [...t.values()].sort((a, b) => b.puntos - a.puntos || b.victorias - a.victorias || b.podios - a.podios || (a.ultimo || 99) - (b.ultimo || 99) || (a.yo ? -1 : b.yo ? 1 : 0));
    };
    const ahora = tabla(hasta), antes = hasta > 0 ? tabla(hasta - 1) : null;
    ahora.forEach((f, i) => {
      f.pos = i + 1;
      f.cambio = antes && hasta > 1 ? antes.findIndex((x) => x.id === f.id) + 1 - f.pos : 0;
      const r = f.yo ? null : c.rivales.find((x) => x.id === f.id);
      f.nombre = r ? r.nombre : null; f.barrio = r ? r.barrio : null; f.coche = r ? r.coche : e.coche; f.color = r ? colorRival(c, e, r) : e.color;
    });
    return { filas: ahora, pruebas: hasta, de: c.pruebas.length };
  }
  puestoMio(id) { const t = this.clasificacion(id); const f = t.filas.find((x) => x.yo); return f ? f.pos : 0; }

  // apunta el resultado de una prueba (lo llama el perfil al cerrar la sesión: ver abajo). Devuelve lo que enseña la
  // pantalla de resultados, o null si la sesión no era la prueba que tocaba
  anotar(sesion, r) {
    const o = sesion.o.campeonato; if (!o || !r) return null;
    const c = copaDe(o.copa), e = this.enCurso(o.copa);
    if (!c || !e || e.fin || e.prueba !== o.prueba) return null;
    const p = c.pruebas[e.prueba], orden = modoDe(p).clasificar(r, sesion) || [];
    const porNombre = new Map(c.rivales.map((x) => [x.nombre, x.id]));
    const mejores = orden.map((f) => f.mejor).filter((x) => x > 0), rapida = mejores.length ? Math.min(...mejores) : 0;
    const filas = [];
    orden.forEach((f, i) => {
      const id = f.yo ? 'yo' : porNombre.get(f.nombre); if (!id || filas.find((x) => x.id === id)) return;
      const vr = !f.abandono && f.mejor > 0 && f.mejor === rapida;
      filas.push({ id, puesto: filas.length + 1, puntos: f.abandono || f.fuera ? 0 : (PUNTOS[filas.length] || 0) + (vr ? PUNTOS_VUELTA : 0), vuelta: vr, ms: f.total || null, mejor: f.mejor || null });
    });
    if (!filas.find((f) => f.id === 'yo')) return null;
    const antes = this.clasificacion(o.copa);
    e.resultados.push({ circuito: p.circuito, fecha: Date.now(), filas });
    e.prueba++;
    const mio = filas.find((f) => f.id === 'yo');
    const out = { copa: c.id, nombre: c.nombre, prueba: e.prueba - 1, de: c.pruebas.length, puesto: mio.puesto, puntos: mio.puntos, vuelta: mio.vuelta, premios: [], fin: false, xp: 0 };
    const dif = nivelDe(e.dif);
    out.xp = Math.round(mio.puntos * 6 * dif.xp);
    perfil.d.stats = perfil.suma({ pruebas: 1, pruebasGanadas: mio.puesto === 1 ? 1 : 0 });
    if (e.prueba >= c.pruebas.length) {
      // la copa, terminada: trofeo, premios y la siguiente copa
      e.fin = true;
      const t = this.clasificacion(c.id), yo = t.filas.find((f) => f.yo), pos = yo.pos;
      const h = this.d.copas[c.id] || (this.d.copas[c.id] = { veces: 0, mejor: 0, ganadas: 0, dificultad: -1 });
      const trofeoAntes = trofeoDe(h.mejor || 99), trofeo = trofeoDe(pos);
      h.veces++; if (!h.mejor || pos < h.mejor) h.mejor = pos; if (pos === 1) { h.ganadas++; h.dificultad = Math.max(h.dificultad, e.dif); }
      h.ultima = { pos, dif: e.dif, fecha: Date.now(), puntos: yo.puntos };
      e.final = { pos, puntos: yo.puntos, trofeo };
      const st = { copas: 1 };
      if (pos === 1) { st.copasGanadas = 1; if (e.dif >= 2) st.copasDificil = 1; if (c.final) st.granPremi = 1; }
      perfil.d.stats = perfil.suma(st);
      if (trofeo > trofeoAntes) out.xp += Math.round((XP_TROFEO[trofeo] - XP_TROFEO[trofeoAntes]) * dif.xp);
      if (pos === 1 && c.premio) out.premios.push(...perfil.premio(c.premio));
      const sig = COPAS.find((x) => x.requiere === c.id);
      if (sig && pos <= 3 && trofeoAntes === 0) out.premios.push({ tipo: 'copa', id: sig.id, nombre: sig.nombre });
      out.fin = true; out.final = e.final;
    }
    out.clasificacion = this.clasificacion(c.id).filas;
    out.antes = antes.filas.map((f) => f.id);
    out.siguiente = e.fin ? null : { ...c.pruebas[e.prueba], n: e.prueba };
    e.ultimo = out;
    this.guardar();
    return out;
  }
  // «Repetir» en los resultados de una prueba: se borra ese resultado y se vuelve a la parrilla. Lo ya ganado al
  // terminar la copa (trofeo, título, pintura) se queda
  deshacer(id, prueba) {
    const e = this.enCurso(id);
    if (!e || e.resultados.length !== prueba + 1) return false;
    e.resultados.pop(); e.prueba = prueba; e.fin = false; e.final = null; e.ultimo = null;
    this.guardar();
    return true;
  }
}
export const campeonato = new Campeonato();

// al cerrar una sesión de campeonato, el perfil (game/perfil.js) apunta la prueba y su experiencia
perfil.alCerrar((sesion, r, cuenta) => {
  if (!r || !sesion.o.campeonato) return;
  // (los resultados se piden más de una vez: al acabar y al volver de la repetición)
  const x = sesion._campeonato || (sesion._campeonato = campeonato.anotar(sesion, r));
  if (x) { r.campeonato = x; if (x.xp) cuenta.xp(x.xp, x.fin ? 'Copa: ' + x.nombre : 'Puntos de la copa'); }
});
