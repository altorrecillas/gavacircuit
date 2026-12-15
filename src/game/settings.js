// Ajustes y perfil del jugador, guardados en el navegador.
const KEY = 'gavacircuit.ajustes';
const DEF = {
  nombre: '', coche: 'urbano', color: {}, circuito: '', camara: 0,
  calidad: 'auto', volGeneral: 0.8, volMotor: 0.8, volEfectos: 0.8, volMusica: 0.5,
  // conduccion: 'derrape' (tocar el freno girando cruza el coche) o 'agarre' (solo derrapa con el freno de mano)
  musicaCarrera: 0.6,          // cuánto suena la música durante la carrera, respecto a la del menú (0 = sin música en carrera)
  unidades: 'kmh', conduccion: 'derrape', sensibilidad: 1, fov: 0, vibracion: true, autoGas: false, inclinar: false, cambio: 'auto',
  fantasmaPropio: true, fantasmaMundial: true, minimapa: true, minimapaGiro: false, ayudaTrazada: false, flechasCurva: true,
  rivales: 5, dificultad: 1, vueltas: 3, hora: 'tarde', desenfoque: true, resplandor: true,
  clima: 'despejado',       // el tiempo de las carreras (game/clima.js): 'despejado' | 'lluvia' | 'azar'
  danos: 'visual',          // daños de los coches (game/danos.js): 'visual' | 'efecto' (también se notan al conducir) | 'off'
};
export class Settings {
  constructor() {
    this.v = { ...DEF };
    try { Object.assign(this.v, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) {}
    this.subs = [];
  }
  get(k) { return this.v[k]; }
  set(k, val) { this.v[k] = val; this.save(); for (const f of this.subs) f(k, val); }
  save() { try { localStorage.setItem(KEY, JSON.stringify(this.v)); } catch (_) {} }
  onChange(f) { this.subs.push(f); }
}
// récords locales por circuito y coche: { ms, sectores, fecha }, y el fantasma propio en IndexedDB (game/ghost.js)
const RKEY = 'gavacircuit.records';
export const records = {
  all() { try { return JSON.parse(localStorage.getItem(RKEY) || '{}'); } catch (_) { return {}; } },
  get(circuito, coche) { const a = this.all(); return a[circuito + '|' + coche] || null; },
  best(circuito) { const a = this.all(); let b = null; for (const k in a) if (k.startsWith(circuito + '|') && (!b || a[k].ms < b.ms)) b = { ...a[k], coche: k.split('|')[1] }; return b; },
  set(circuito, coche, rec) { const a = this.all(); a[circuito + '|' + coche] = rec; try { localStorage.setItem(RKEY, JSON.stringify(a)); } catch (_) {} },
};
