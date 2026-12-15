// Modos de juego además de contrarreloj y carrera: eliminación, derrape por puntos, radares de velocidad y punta a
// punta de Gavà. Cada uno es un complemento de la sesión (game/extras.js) que se monta cuando play() recibe su modo
// ({ modo: 'derrape', circuito, coche, … }); session.js los trata como una carrera (o.modo ≠ 'contrarreloj').
// Al cerrar la sesión apuntan sus estadísticas y su experiencia en el perfil (game/perfil.js).
//   import './game/modos/index.js';      (main.js; las copas lo usan por game/modos/copa.js)
import { registrar } from '../extras.js';
import { perfil, MEDALLAS } from '../perfil.js';
import { ModoEliminacion } from './sesionEliminacion.js';
import { ModoDerrape } from './sesionDerrape.js';
import { ModoRadares } from './sesionRadares.js';
import { ModoPunta } from './sesionPunta.js';

export const MODOS = { eliminacion: ModoEliminacion, derrape: ModoDerrape, radares: ModoRadares, punta: ModoPunta };
export const SOLOS = new Set(['derrape', 'radares']);
export const esModo = (m) => !!MODOS[m];

registrar((s) => { const M = MODOS[s.o && s.o.modo]; return M ? new M(s) : null; });

// estadísticas y experiencia de la prueba (los resultados ya llevan r.modoRes: game/modos/base.js)
perfil.alCerrar((s, r, cuenta) => {
  const x = r && r.modoRes;
  if (!x || !MODOS[s.o.modo]) return;
  if (x.acabado === false) return;
  const add = { modos: 1 };
  if (x.tipo === 'eliminacion' && !x.sin) {
    add.elimRondas = x.superadas || 0;
    if (r.puesto === 1) add.elimGanadas = 1;
    cuenta.xp((x.superadas || 0) * 15, 'Eliminaciones superadas');
    if (r.puesto === 1) cuenta.xp(100, 'Último superviviente');
  } else if (x.tipo === 'derrape') {
    add.derrapePuntos = x.puntos; add.derrapeRecord = x.puntos; add.comboMax = x.combo || 1;
    cuenta.xp(Math.min(300, x.puntos / 150), 'Puntos de derrape');
    if (x.medallaNueva) {
      const a = Math.max(0, x.medallaAntes || 0);
      cuenta.xp(MEDALLAS.slice(a + 1, x.medalla + 1).reduce((t, m) => t + m.xp, 0), 'Medalla de derrape');
    }
    if (x.record && x.antes) cuenta.xp(60, 'Récord de derrape');
  } else if (x.tipo === 'radares') {
    add.radares = (x.lecturas || []).length; add.radarMax = x.vmax || 0;
    cuenta.xp(Math.min(250, x.suma / 8), 'Radares');
    if (x.record && x.antes) cuenta.xp(60, 'Récord de radares');
  } else if (x.tipo === 'punta') {
    if (r.puesto === 1) add.puntaGanadas = 1;
    if (x.record && x.antes) cuenta.xp(40, 'Mejor tiempo de la ruta');
  }
  perfil.d.stats = perfil.suma(add);
});
