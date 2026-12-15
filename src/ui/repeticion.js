// Pantalla de la repetición: franjas de cine arriba y abajo, el sello «Repetición» con el plano que se está viendo, el
// rótulo del coche que se sigue (puesto, piloto, coche, vuelta y velocidad), la línea de tiempo con las vueltas y los
// mandos (reiniciar, atrás y adelante 10 s, pausa, velocidad, cámara, coche y salir). Los mandos se esconden solos
// cuando no se toca nada; cualquier tecla, botón o toque los vuelve a sacar.
// El juego la actualiza en cada fotograma con ui.repeticion(info) (game/repeticion.js → Repeticion.info).
import { h, tiempo, hex } from './dom.js';
import { icono } from './iconos.js';

const VEL = { 0.25: '×¼', 0.5: '×½', 1: '×1', 2: '×2' };
const QUIETO = 3.2;                   // segundos sin tocar nada para que se escondan los mandos

export function pRepeticion(ui, d) {
  const em = (accion, valor) => ui.emit('repeticion', { accion, valor });
  const circ = d.circuito && typeof d.circuito === 'object' ? d.circuito : d.circuito ? ui.circuito(d.circuito) : null;
  const varios = !!d.varios;

  const bt = (ic, texto, titulo, fn, clase = '') => h('div.rep-b' + clase, { role: 'button', 'data-f': true, title: titulo, 'aria-label': titulo, onclick: fn }, icono(ic), texto != null ? h('span', texto) : null);
  const bPausa = bt('pausa', null, 'Pausa', () => em('pausa'), '.rep-pp');
  const bVel = bt('reloj', '×1', 'Velocidad', () => em('velocidad'));
  const bCam = bt('camara', 'Automática', 'Cámara', () => em('camara'), '.rep-cam');
  const bCoche = varios ? bt('piloto', 'Tú', 'Coche que se sigue', () => em('foco', 1), '.rep-coche') : null;
  const bts = h('div.rep-bts',
    bt('reiniciar', null, 'Desde el principio', () => em('reinicia')),
    bt('izq', '10 s', 'Atrás 10 segundos', () => em('salta', -10)),
    bPausa,
    bt('der', '10 s', 'Adelante 10 segundos', () => em('salta', 10)),
    bVel, bCam, bCoche,
    bt('salir', 'Salir', 'Salir de la repetición', () => em('salir'), '.rep-salir'));

  // línea de tiempo: se puede tocar o arrastrar para ir a otro momento
  const lleno = h('i.rep-lleno'), bola = h('i.rep-bola');
  const marcas = (d.marcas || []).map((m) => h('i.rep-m' + (m.tipo === 'meta' ? '.meta' : ''), { style: { left: (m.u * 100).toFixed(2) + '%' } }));
  const pista = h('div.rep-pista', lleno, marcas, bola);
  const tT = h('b', '0:00'), tD = h('span', '/ ' + reloj(d.dur || 0));
  const barra = h('div.rep-barra', h('div.rep-t', tT, tD), pista);
  let arrastra = false;
  const ir = (e) => { const r = pista.getBoundingClientRect(); if (r.width > 0) em('ir', Math.max(0, Math.min(1, (e.clientX - r.left) / r.width))); };
  pista.addEventListener('pointerdown', (e) => { arrastra = true; pista.setPointerCapture(e.pointerId); ir(e); e.stopPropagation(); });
  pista.addEventListener('pointermove', (e) => { if (arrastra) ir(e); });
  pista.addEventListener('pointerup', () => { arrastra = false; });
  pista.addEventListener('pointercancel', () => { arrastra = false; });

  // rótulo del coche que se sigue
  const rP = h('b.rep-p'), rN = h('b.rep-n'), rC = h('small.rep-c'), rK = h('b.rep-k'), rColor = h('i.rep-color');
  const rotulo = h('div.rep-rot', rP, rColor, h('div.rep-nc', rN, rC), h('div.rep-kmh', rK, h('small', 'km/h')));
  const plano = h('b.rep-plano'), lento = h('em.rep-lento', 'Cámara lenta');
  const sello = h('div.rep-sello', h('div.rep-sello-1', h('i.rep-punto'), h('b', 'Repetición'), circ ? h('span', circ.nombre) : null), h('div.rep-sello-2', plano, lento));
  const ctl = h('div.rep-ctl', barra, bts);
  const el = h('section.p-rep', h('i.rep-franja.arriba'), h('i.rep-franja.abajo'), sello, rotulo, ctl);

  // los mandos se esconden solos
  let quieto = 0, oculto = false;
  const despierta = () => { quieto = 0; if (oculto) { oculto = false; el.classList.remove('quieto'); ui.root.dataset.quieto = ''; } };
  el.addEventListener('pointerdown', despierta, true);
  el.addEventListener('pointermove', despierta, true);
  el.addEventListener('pointerdown', (e) => { if (e.target === el) e.preventDefault(); });

  // lo que ya se ha escrito, para tocar el DOM solo cuando algo cambia
  const ya = {};
  const pon = (clave, valor, fn) => { if (ya[clave] !== valor) { ya[clave] = valor; fn(valor); } };
  let tUlt = 0;
  return {
    id: 'repeticion', el, velo: '',
    ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['x', 'Cámara'], ['y', 'Velocidad']].concat(varios ? [['pest', 'Coche']] : [], [['pausa', 'Pausa'], ['atras', 'Salir']]),
    foco: () => bPausa,
    atras() { em('salir'); return true; },
    despierta,
    espacio() { despierta(); em('pausa'); },
    tecla(k) {
      despierta();
      if (k === 'KeyX' || k === 'KeyC') { em('camara'); return true; }
      if (k === 'KeyY' || k === 'KeyV') { em('velocidad'); return true; }
      if (varios && (k === 'KeyQ' || k === 'KeyE')) { em('foco', k === 'KeyQ' ? -1 : 1); return true; }
      if (k === 'KeyP') { em('pausa'); return true; }
      if (k === 'KeyR') { em('reinicia'); return true; }
      return false;
    },
    salir() { ui.root.dataset.quieto = ''; },
    // cada fotograma: info = Repeticion.info
    actualizar(I) {
      const ahora = performance.now() / 1000, dt = tUlt ? Math.min(0.25, ahora - tUlt) : 0;
      tUlt = ahora;
      const u = I.dur > 0 ? Math.max(0, Math.min(1, I.t / I.dur)) : 0;
      lleno.style.transform = `scaleX(${u.toFixed(4)})`; bola.style.left = (u * 100).toFixed(2) + '%';
      pon('t', reloj(I.t), (v) => { tT.textContent = v; });
      pon('pausa', I.pausa ? (I.fin ? 'fin' : 'si') : 'no', (v) => {
        bPausa.replaceChildren(icono(v === 'no' ? 'pausa' : 'play'));
        bPausa.title = v === 'no' ? 'Pausa' : v === 'fin' ? 'Otra vez' : 'Seguir';
        el.classList.toggle('en-pausa', v !== 'no');
      });
      pon('vel', I.vel, (v) => { bVel.querySelector('span').textContent = VEL[v] || '×' + v; });
      pon('modo', I.modo, (v) => { bCam.querySelector('span').textContent = v === 'Realización automática' ? 'Automática' : v; });
      pon('plano', I.plano, (v) => { plano.textContent = v; });
      pon('lento', I.lento, (v) => { lento.classList.toggle('si', !!v); });
      const f = I.foco || {};
      pon('p', f.puesto ? f.puesto + '.º' : '', (v) => { rP.textContent = v; rP.hidden = !v; });
      pon('n', f.nombre + (f.yo ? ' · Tú' : ''), (v) => { rN.textContent = v; });
      pon('color', f.color, (v) => { rColor.style.background = v != null ? hex(v) : 'transparent'; });
      const coche = f.coche ? ui.coche(f.coche) : null;
      const linea = (coche ? coche.nombre : '') + (f.crono != null ? ' · ' + tiempo(Math.round(f.crono)) : f.vueltas > 1 ? ' · Vuelta ' + f.vuelta + '/' + f.vueltas : '');
      pon('c', linea, (v) => { rC.textContent = v; });
      pon('k', f.kmh, (v) => { rK.textContent = v; });
      if (bCoche) pon('yo', f.yo ? 'Tú' : (f.nombre || '').split(' ')[0], (v) => { bCoche.querySelector('span').textContent = v; });
      // sin tocar nada, los mandos se van (en pausa se quedan)
      if (I.pausa) quieto = 0; else quieto += dt;
      if (!oculto && quieto > QUIETO) { oculto = true; el.classList.add('quieto'); ui.root.dataset.quieto = '1'; }
    },
  };
}

// 83.4 → «1:23»
function reloj(s) {
  s = Math.max(0, Math.floor(s || 0));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
