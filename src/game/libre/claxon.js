// Gavà abierta · las bocinas del tráfico, sintetizadas (como todo el sonido del juego: game/audio.js). Una bocina de
// coche son dos bocinas de membrana a la vez (dos notas a una tercera, unos 400 y 500 Hz) con un timbre áspero: dos
// ondas cuadradas algo desafinadas, saturadas y por un filtro de banda en la zona del chillido. Cada coche tiene sus dos
// notas; pita una vez largo o dos cortas, según el caso. Se oye donde está (paneo y distancia, audio/util.js: espacial).
//   const c = new Claxon(audio);  c.oyente(camera);  c.toca(x, y, z, i);  c.dispose();
import * as THREE from 'three';
import { espacial, curvaSaturar } from '../audio/util.js';

const LEJOS = 170;            // m: más allá no se oye
const _f = new THREE.Vector3();

export class Claxon {
  constructor(audio) {
    this.audio = audio;
    this.oy = { x: 0, y: 0, z: 0, fx: 1, fz: 0, vx: 0, vz: 0 };
    this.e = {};
    this.tG = -9;
    this.porCoche = new Float64Array(256).fill(-9);
    this.curva = null;
    this.vivos = 0;
    this.n = 0;                 // bocinas que han sonado (pruebas)
  }
  oyente(cam) {
    const o = this.oy, p = cam.position;
    cam.getWorldDirection(_f);
    const l = Math.hypot(_f.x, _f.z) || 1;
    o.x = p.x; o.y = p.y; o.z = p.z; o.fx = _f.x / l; o.fz = _f.z / l;
  }
  // el coche i del tráfico pita en (x, y, z)
  toca(x, y, z, i = 0) {
    const a = this.audio, ctx = a && a.ctx;
    if (!ctx || !a.busEfectos || ctx.state !== 'running') return false;
    const t = ctx.currentTime, k = i & 255;
    if (t - this.tG < 0.3 || t - this.porCoche[k] < 2.6 || this.vivos >= 4) return false;
    const e = espacial(this.oy, x, y, z, 0, 0, LEJOS, this.e);
    if (e.gan < 0.015) return false;
    this.tG = t; this.porCoche[k] = t; this.n++;
    if (!this.curva) this.curva = curvaSaturar(2.6, 1025, 0.15);
    // las dos notas de este coche (siempre las mismas para el mismo coche)
    const h = Math.imul(i + 1, 2654435761) >>> 0, u = (h % 1000) / 1000, w = ((h >>> 10) % 1000) / 1000;
    const f1 = 345 + 130 * u, f2 = f1 * (1.18 + 0.08 * w);
    const corto = ((h >>> 20) & 3) === 0;                     // uno de cada cuatro: dos toques cortos
    const lejos = e.d;
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator();
    o1.type = 'square'; o2.type = 'square';
    o1.frequency.value = f1; o2.frequency.value = f2; o2.detune.value = 7;
    const mezcla = ctx.createGain(); mezcla.gain.value = 0.32;
    const sat = ctx.createWaveShaper(); sat.curve = this.curva;
    const banda = ctx.createBiquadFilter(); banda.type = 'bandpass'; banda.frequency.value = 1900 + 600 * w; banda.Q.value = 0.8;
    const grave = ctx.createBiquadFilter(); grave.type = 'peaking'; grave.frequency.value = f1; grave.gain.value = 8; grave.Q.value = 1.2;
    const aire = ctx.createBiquadFilter(); aire.type = 'lowpass'; aire.frequency.value = 7500 / (1 + lejos / 45); aire.Q.value = 0.5;
    const env = ctx.createGain(); env.gain.value = 0;
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
    if (pan.pan) pan.pan.value = e.pan;
    o1.connect(mezcla); o2.connect(mezcla);
    mezcla.connect(sat).connect(banda);
    banda.connect(grave).connect(aire).connect(env).connect(pan).connect(a.busEfectos);
    const G = Math.min(1, e.gan / 0.618) * 0.55;
    const toque = (t0, d) => {
      env.gain.setValueAtTime(0, t0);
      env.gain.linearRampToValueAtTime(G, t0 + 0.012);
      env.gain.setValueAtTime(G * 0.92, t0 + d);
      env.gain.linearRampToValueAtTime(0, t0 + d + 0.045);
    };
    let fin;
    if (corto) { toque(t, 0.11); toque(t + 0.2, 0.13); fin = t + 0.4; }
    else { const d = 0.32 + 0.35 * u; toque(t, d); fin = t + d + 0.06; }
    o1.start(t); o2.start(t); o1.stop(fin + 0.02); o2.stop(fin + 0.02);
    this.vivos++;
    o1.onended = () => {
      this.vivos--;
      for (const n of [o1, o2, mezcla, sat, banda, grave, aire, env, pan]) { try { n.disconnect(); } catch (_) {} }
    };
    return true;
  }
  dispose() { this.audio = null; }
}
