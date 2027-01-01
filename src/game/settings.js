// Ajustes y perfil del jugador, guardados en el navegador.
const KEY = 'gavacircuit.ajustes';
const DEF = {
  nombre: '', coche: 'urbano', color: {}, circuito: '',
  camara: 1,                // la de game/camera.js (CAM_MODES): 1, la persecución lejana
  calidad: 'auto', volGeneral: 0.8, volMotor: 0.8, volEfectos: 0.8, volMusica: 0.5,
  // conduccion: 'derrape' (tocar el freno girando cruza el coche) o 'agarre' (solo derrapa con el freno de mano)
  musicaCarrera: 0.6,          // cuánto suena la música durante la carrera, respecto a la del menú (0 = sin música en carrera)
  unidades: 'kmh', conduccion: 'derrape', sensibilidad: 1, fov: 0,
  giro: 1,                  // «Giro del coche»: cuánto gira el coche del jugador (game/vehicle.js, giroAjuste), 0,6 a 1,6
  // (desde la 0.18.0 hasta la 0.22.0 esta línea se quedó dentro del comentario de arriba: sin vibración ni cambio
  // elegidos hasta tocarlos en Ajustes)
  vibracion: true, autoGas: false, inclinar: false, cambio: 'auto',
  fantasmaPropio: true, fantasmaMundial: true, fantasmaRival: true, minimapa: true, minimapaGiro: false, ayudaTrazada: true, flechasCurva: true,
  rivales: 5, dificultad: 1, vueltas: 3, hora: 'tarde', desenfoque: true, resplandor: true,
  clima: 'despejado',       // el tiempo de las carreras (game/clima.js): 'despejado' | 'lluvia' | 'azar'
  danos: 'visual',          // daños de los coches (game/danos.js): 'visual' | 'efecto' (también se notan al conducir) | 'off'
};
export class Settings {
  constructor() {
    this.v = { ...DEF };
    let g = null;
    try { g = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (_) {}
    // valores de serie que han cambiado: quien ya jugaba los tiene guardados como estaban y se los pone esta vez (luego
    // manda lo que elija). 2: la ayuda de trazada viene puesta. 3: la cámara es la persecución lejana (a quien juegue desde
    // el capó, el parachoques o dentro no se le toca)
    if (g) { if (!(g.v >= 2)) g.ayudaTrazada = true; if (!(g.v >= 3) && !g.camara) g.camara = DEF.camara; delete g.facil; Object.assign(this.v, g); }
    this.v.v = 3;
    if (g) this.save();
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
// Hasta la 0.25 había un «modo fácil» (farolas y árboles no paraban el coche) con sus récords aparte. Ahora siempre es así:
// esta vez, los dos se juntan y queda el mejor de cada circuito y coche. Los que vienen de allí llevan `aparte`: se
// guardaron con el aviso de que no irían a la clasificación mundial, y no van (game/session.js, _ghostDone; envios.js)
try {
  const f = JSON.parse(localStorage.getItem(RKEY + '.facil') || 'null');
  if (f) {
    const a = records.all();
    for (const k in f) if (f[k] && f[k].ms > 0 && (!a[k] || f[k].ms < a[k].ms)) a[k] = { ...f[k], aparte: true };
    localStorage.setItem(RKEY, JSON.stringify(a)); localStorage.removeItem(RKEY + '.facil');
  }
} catch (_) { /* sin almacén: nada que juntar */ }
