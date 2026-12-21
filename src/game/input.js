// Mandos: teclado, mando (gamepad) y táctil, mezclados en un solo estado.
//   acelerar  W / ↑ / gatillo derecho / pedal táctil      frenar y marcha atrás  S / ↓ / gatillo izquierdo
//   girar     A D / ← → / palanca izquierda / deslizar el dedo     derrape (freno de mano) Espacio / A (mando) / botón
//   nitro     Mayús izquierda o N / RB / botón táctil
//   volver a la pista  R / Y      cámara  C / X      mirar atrás  B / botón B      pausa  Esc o P / Start
//   girar la cabeza (vista interior)  Q E / palanca derecha
// Las teclas se pueden cambiar en Ajustes (se guardan en el navegador).
import { rampaVolante } from './volante.js';

const DEF_KEYS = {
  gas: ['KeyW', 'ArrowUp'], brake: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  hand: ['Space'], nitro: ['ShiftLeft', 'KeyN'], reset: ['KeyR'], camera: ['KeyC'], back: ['KeyB'], pause: ['Escape', 'KeyP'], horn: ['KeyH'],
};
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
// Girar con el dedo (móvil y tableta): se toca en cualquier sitio de la pantalla que no sea un botón y se desliza a
// izquierda o derecha. Es como una palanca que sale donde se pone el dedo: el volante va con lo que se ha movido el dedo
// desde ahí y llega a fondo con «recorrido» de la pantalla (su lado corto, entre min y max px); si el dedo se pasa, el
// punto de partida lo sigue, así que al volver hacia el otro lado gira en el acto. Los primeros «muerto» px no giran
// (el dedo tiembla al apoyarlo) y la «curva» afina las correcciones pequeñas. Al levantar el dedo vuelve al centro.
export const DEDO = { recorrido: 0.25, min: 70, max: 150, muerto: 4, curva: 1.25 };
export function radioDedo(w, h) { return clamp(Math.min(w, h) * DEDO.recorrido, DEDO.min, DEDO.max); }
// dx: lo que se ha movido el dedo (px), r: el recorrido hasta girar a fondo → volante de −1 a 1 (derecha +)
export function giroDedo(dx, r) {
  const a = Math.min(Math.abs(dx), r);
  return a <= DEDO.muerto ? 0 : Math.sign(dx) * Math.pow((a - DEDO.muerto) / (r - DEDO.muerto), DEDO.curva);
}

export class Input {
  constructor(settings) {
    this.settings = settings;
    this.keys = new Set();
    this.map = JSON.parse(JSON.stringify(DEF_KEYS));
    this.steer = 0;                    // suavizado del teclado
    this.touch = { gas: false, brake: false, hand: false, nitro: false, swipe: 0, swipeOn: false, active: false };
    this.edges = { reset: false, camera: false, pause: false };
    this.pad = null; this.padPrev = [];
    this.kind = 'keyboard';            // último mando usado: keyboard | gamepad | touch
    this._vibra = 0;                   // (hasta cuándo no vuelve a vibrar el teléfono)
    this.enabled = true;
    this.tilt = 0; this.tiltOn = false;
    addEventListener('keydown', (e) => {
      if (e.repeat) { if (this._is(e.code)) e.preventDefault(); return; }
      this.keys.add(e.code); this.kind = 'keyboard';
      if (this.enabled && this._is(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) e.preventDefault();
      if (this.map.reset.includes(e.code)) this.edges.reset = true;
      if (this.map.camera.includes(e.code)) this.edges.camera = true;
      if (this.map.pause.includes(e.code)) this.edges.pause = true;
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.sueltaDedo(); });
    addEventListener('gamepadconnected', () => { this.kind = 'gamepad'; });
  }
  _is(code) { for (const k in this.map) if (this.map[k].includes(code)) return true; return false; }
  _down(name) { for (const c of this.map[name]) if (this.keys.has(c)) return true; return false; }

  // botones táctiles: elementos con data-ctl="gas|brake|hand|nitro|reset|camera"; y la zona para girar con el dedo, el
  // elemento con data-desliza (toda la pantalla, por debajo de los botones)
  bindTouch(root) {
    const set = (name, v) => {
      this.touch.active = true; this.kind = 'touch';
      if (name in this.touch) this.touch[name] = v;
      else if (v && name in this.edges) this.edges[name] = true;
    };
    for (const el of root.querySelectorAll('[data-ctl]')) {
      const name = el.dataset.ctl;
      const on = (e) => { e.preventDefault(); el.classList.add('on'); try { el.setPointerCapture(e.pointerId); } catch (_) {} set(name, true); };
      const off = (e) => { e.preventDefault(); el.classList.remove('on'); set(name, false); };
      el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointercancel', off);
      el.addEventListener('lostpointercapture', off);
      el.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    const zona = root.querySelector('[data-desliza]');
    if (zona) this._dedo(zona);
  }
  _dedo(zona) {
    const dedos = new Map();           // los dedos apoyados en la zona: id → [x, y]
    let id = null, x0 = 0;             // el que gira y dónde empezó
    const empieza = (pid, x) => { id = pid; x0 = x; this.touch.swipe = 0; this.touch.swipeOn = true; };
    const mueve = (x) => {
      const r = radioDedo(innerWidth, innerHeight);
      if (x - x0 > r) x0 = x - r; else if (x - x0 < -r) x0 = x + r;
      this.touch.swipe = giroDedo(x - x0, r);
    };
    zona.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.touch.active = true; this.kind = 'touch';
      try { zona.setPointerCapture(e.pointerId); } catch (_) {}
      dedos.set(e.pointerId, [e.clientX, e.clientY]);
      if (id === null) empieza(e.pointerId, e.clientX);
    });
    zona.addEventListener('pointermove', (e) => {
      if (!dedos.has(e.pointerId)) return;
      dedos.set(e.pointerId, [e.clientX, e.clientY]);
      if (e.pointerId === id) { e.preventDefault(); mueve(e.clientX); }
    });
    const suelta = (e) => {
      if (!dedos.delete(e.pointerId) || e.pointerId !== id) return;
      id = null; this.touch.swipe = 0; this.touch.swipeOn = false;
      const otro = dedos.entries().next().value;          // si queda otro dedo en la zona, ese gira desde donde está
      if (otro) empieza(otro[0], otro[1][0]);
    };
    zona.addEventListener('pointerup', suelta); zona.addEventListener('pointercancel', suelta);
    zona.addEventListener('lostpointercapture', suelta);
    zona.addEventListener('contextmenu', (e) => e.preventDefault());
    this._sueltaZona = () => { dedos.clear(); id = null; this.touch.swipe = 0; this.touch.swipeOn = false; };
  }
  // olvida el dedo que giraba (al pausar o al irse de la ventana: el levantarlo puede no llegar)
  sueltaDedo() { if (this._sueltaZona) this._sueltaZona(); }
  // inclinar el teléfono para girar (opcional)
  enableTilt(on) {
    this.tiltOn = on;
    if (!on || this._tiltBound) return;
    this._tiltBound = true;
    addEventListener('deviceorientation', (e) => {
      if (e.beta == null) return;
      const land = (screen.orientation ? screen.orientation.angle : window.orientation || 0);
      const a = land === 90 ? e.beta : land === 270 || land === -90 ? -e.beta : e.gamma;
      this.tilt = clamp(a / 28, -1, 1);
    });
  }

  // vibración en los golpes: la del mando, o en el teléfono (Android; el iPhone no deja vibrar desde una página) un
  // toque corto, más largo cuanto más fuerte (de 15 a 55 ms) y no más de uno cada 0,15 s, que un zumbido largo cansa
  rumble(strong, weak, ms) {
    if (!this.settings.get('vibracion')) return;
    const a = this.pad && this.pad.vibrationActuator;
    if (a && a.playEffect) { a.playEffect('dual-rumble', { duration: ms, strongMagnitude: clamp(strong, 0, 1), weakMagnitude: clamp(weak, 0, 1) }).catch(() => {}); return; }
    if (this.kind !== 'touch' || typeof navigator.vibrate !== 'function') return;
    const ahora = performance.now();
    if (ahora < this._vibra) return;
    const d = Math.round(15 + 40 * clamp(strong, 0, 1));
    this._vibra = ahora + d + 150;
    try { navigator.vibrate(d); } catch (_) { /* sin permiso (aún no se ha tocado la página) */ }
  }

  // el mando: se lee cada fotograma (también para moverse por los menús: ui/menu.js)
  pollPad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let p = null;
    for (const g of pads) if (g && g.connected && g.buttons.length >= 10) { p = g; break; }
    this.pad = p;
    const out = { pressed: [] };
    if (!p) { this.padPrev = []; return out; }
    for (let i = 0; i < p.buttons.length; i++) {
      const d = p.buttons[i].pressed;
      if (d && !this.padPrev[i]) { out.pressed.push(i); this.kind = 'gamepad'; }
      this.padPrev[i] = d;
    }
    const ax = Math.abs(p.axes[0]) > 0.5 ? Math.sign(p.axes[0]) : 0, ay = Math.abs(p.axes[1]) > 0.5 ? Math.sign(p.axes[1]) : 0;
    if (ax !== this._ax) { this._ax = ax; if (ax) out.pressed.push(ax > 0 ? 15 : 14); }
    if (ay !== this._ay) { this._ay = ay; if (ay) out.pressed.push(ay > 0 ? 13 : 12); }
    out.pad = p;
    return out;
  }

  // estado de conducción para este fotograma
  read(dt, speed = 0) {
    const e = this.edges;
    const out = { throttle: 0, brake: 0, steer: 0, handbrake: false, nitro: false, reset: e.reset, camera: e.camera, pause: e.pause, back: false, look: 0, lookUp: 0 };
    e.reset = e.camera = e.pause = false;
    if (!this.enabled) { this.steer = 0; return out; }
    // teclado: el volante gira poco a poco (más despacio cuanto más rápido se va) y vuelve solo
    const l = this._down('left'), r = this._down('right');
    const tgt = (r ? 1 : 0) - (l ? 1 : 0);
    const sens = this.settings.get('sensibilidad');
    this.steer = rampaVolante(this.steer, tgt, speed, sens, dt);
    out.steer = this.steer;
    // el dedo: analógico, como la palanca del mando; al levantarlo el volante vuelve al centro como al soltar una tecla
    if (this.touch.swipeOn) { out.steer = clamp(this.touch.swipe * sens, -1, 1); this.steer = out.steer; }
    out.throttle = this._down('gas') || this.touch.gas ? 1 : 0;
    out.brake = this._down('brake') || this.touch.brake ? 1 : 0;
    out.handbrake = this._down('hand') || this.touch.hand;
    out.nitro = this._down('nitro') || this.touch.nitro;
    out.back = this._down('back');
    out.look = (this.keys.has('KeyQ') ? 1 : 0) - (this.keys.has('KeyE') ? 1 : 0);       // girar la cabeza (vista interior): + = a la izquierda
    if (this.touch.active && this.tiltOn) out.steer = clamp(this.tilt * sens, -1, 1);
    if (this.touch.active && this.settings.get('autoGas') && this.kind === 'touch' && !out.brake) out.throttle = 1;
    // mando
    const p = this.pad;
    if (p) {
      let x = p.axes[0] || 0;
      const dz = 0.08;
      x = Math.abs(x) < dz ? 0 : (x - Math.sign(x) * dz) / (1 - dz);
      x = Math.sign(x) * Math.pow(Math.abs(x), 1.6);
      const gas = p.buttons[7] ? p.buttons[7].value : 0, brk = p.buttons[6] ? p.buttons[6].value : 0;
      if (Math.abs(x) > 0.02 || gas > 0.03 || brk > 0.03) this.kind = 'gamepad';
      if (this.kind === 'gamepad') { out.steer = clamp(x * sens, -1, 1); this.steer = out.steer; }
      out.throttle = Math.max(out.throttle, gas); out.brake = Math.max(out.brake, brk);
      if (p.buttons[0] && p.buttons[0].pressed) out.handbrake = true;
      if (p.buttons[5] && p.buttons[5].pressed) out.nitro = true;
      if (p.buttons[1] && p.buttons[1].pressed) out.back = true;
      const lx = p.axes[2] || 0, ly = p.axes[3] || 0;                                   // palanca derecha: girar la cabeza
      if (Math.abs(lx) > 0.12) out.look = clamp(-lx, -1, 1);
      if (Math.abs(ly) > 0.12) out.lookUp = clamp(-ly, -1, 1);
    }
    return out;
  }
}
