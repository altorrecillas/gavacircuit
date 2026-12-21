// Gava Circuit · sonido, con Web Audio y sin dependencias. Los motores, los derrapes y los golpes son grabaciones de coches
// de verdad (assets/audio, hechas por tools/audio/construye.py; audio/muestras.js las carga después del primer gesto); lo
// demás —y todo, mientras esas no están o si el navegador no puede con ellas— se sintetiza.
//
//   const audio = new Audio(settings);       // no crea el AudioContext todavía (los navegadores lo exigen tras un gesto)
//   audio.unlock();                          // en el primer gesto del usuario: crea o reanuda el contexto (se puede repetir)
//   audio.frame(dt, oyente, coches);         // cada fotograma en carrera
//   audio.golpe(v, tipo, x, y, z);  audio.roce(0..1);  audio.rompe(tipo, fuerza, x, y, z);  audio.cuenta(n);  audio.aviso(tipo);  audio.ui(nombre);
//   audio.musica('menu' | 'resultado' | 'carrera' | null);  audio.pausa(bool);  audio.silencio();
//
// Antes de unlock() todas las llamadas son inofensivas; la música pedida se recuerda y empieza al desbloquear.
// Para pruebas sin conexión: new Audio(settings, { contexto: new OfflineAudioContext(...) }) monta todo sobre ese
// contexto y no usa temporizadores (la música avanza con frame() o con tic()).
//
// Mezcla:   motores ─┐
//           efectos ─┴→ juego (se atenúa y se apaga de agudos en pausa) ─┬───────────→┐
//                                                                         └→ calle ──→ │
//           interfaz, semáforo y avisos ────────────────────────────────────────────→ maestro → compresor → limitador → techo
//           música ──────────────────────────────────────────────────────────────────→┘
// Partes: audio/muestras.js (las grabaciones), audio/motor.js (motores), audio/entorno.js (neumáticos, viento, golpes), audio/interfaz.js, audio/musica.js,
// audio/lluvia.js (lluvia, neumáticos en mojado y truenos: audio.tiempo(lluvia, mojado), audio.trueno(retardo, fuerza)).
import { clamp, Par, Comunes, impulsoCalle } from './audio/util.js';
import { Motores } from './audio/motor.js';
import { cargaMotor } from './audio/motorWorklet.js';
import { cargaMuestras } from './audio/muestras.js';
import { Entorno } from './audio/entorno.js';
import { Interfaz } from './audio/interfaz.js';
import { Musica } from './audio/musica.js';
import { Lluvia } from './audio/lluvia.js';

const GESTOS = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'];

// volúmenes por defecto si no hay ajustes (los mismos de game/settings.js)
const DEF = { volGeneral: 0.8, volMotor: 0.8, volEfectos: 0.8, volMusica: 0.5, musicaCarrera: 0.6 };
const curva = (v) => Math.pow(clamp(+v || 0, 0, 1), 1.5);     // del deslizador a la ganancia: más fino por abajo
const K_MAESTRO = 0.5, K_MUSICA = 2.6, K_INTERFAZ = 1.8;

const F_CABINA = 3200;           // corte de agudos (Hz) de lo que se oye desde dentro del coche

export class Audio {
  // settings: game/settings.js (o nada). opc.contexto: un AudioContext u OfflineAudioContext ya creado.
  constructor(settings, opc = {}) {
    this.settings = settings || null;
    this.ctx = null; this.fuera = false;
    this.enPausa = false; this.oculto = false; this.sonando = false; this.tFrame = -9;
    this.pendMusica = undefined; this.nombreMusica = null;
    this._oy = { x: 0, y: 0, z: 0, fx: 1, fz: 0, vx: 0, vz: 0 };
    if (settings && settings.onChange) settings.onChange((k) => { if (this.ctx && k in DEF) this._volumenes(); });
    if (opc.contexto) this._monta(opc.contexto);
  }
  get listo() { return !!this.ctx; }
  // Carga en un contexto el procesador del motor y las grabaciones antes de montar nada sobre él (pruebas con
  // OfflineAudioContext). Resuelve en true si el contexto lo admite; si no, el sonido sale igual, con los osciladores.
  // opc.muestras: false → sin grabaciones: todo sintetizado.
  static prepara(ctx, opc = {}) { return Promise.all([cargaMotor(ctx), opc.muestras === false ? false : cargaMuestras(ctx)]).then(([a]) => a); }
  _ajuste(k) { const v = this.settings && this.settings.get ? this.settings.get(k) : undefined; return v === undefined || v === null ? DEF[k] : v; }

  // En el primer gesto del usuario: crea el contexto (o lo reanuda si estaba parado: por el navegador, o porque se
  // montó antes con adelanta()). Devuelve si hay sonido.
  unlock() {
    if (!this.ctx) return this._crea(true);
    if (!this.fuera && this.ctx.state !== 'running' && this.ctx.resume) this.ctx.resume().catch(() => {});
    this._grabaciones();
    return true;
  }
  // Las grabaciones se piden con el primer gesto (no antes: la pantalla de carga tiene bastante con el mapa) y llegan
  // de una en una; cada voz las toma cuando están.
  _grabaciones() { if (this.ctx && !this.fuera) cargaMuestras(this.ctx); }
  // Antes del primer gesto, con la pantalla de carga aún delante: crea el contexto y monta toda la mezcla, que es lo
  // que tarda (unos 190 ms con el procesador de un móvil: los ruidos de base y la música, tools/test/fluidez.mjs).
  // El navegador lo deja en pausa hasta que el usuario toque o pulse algo; entonces unlock() o el oyente de gestos de
  // _monta lo reanudan y suena al instante, sin montar nada en ese momento. (Chrome avisa en la consola de que el
  // contexto no ha podido arrancar solo: es lo esperado.)
  adelanta() { return this.ctx ? true : this._crea(false); }
  _crea(reanuda) {
    const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!C) return false;
    let ctx;
    try { ctx = new C({ latencyHint: 'interactive' }); } catch (_) { try { ctx = new C(); } catch (e) { return false; } }
    if (reanuda && ctx.resume) ctx.resume().catch(() => {});          // dentro del gesto, antes de montar nada (iOS)
    this._propio = true;
    // (un navegador viejo al que le falte algo: el juego sigue, sin sonido)
    try { this._monta(ctx); if (reanuda) this._grabaciones(); } catch (e) { console.warn('sin sonido:', e); this.ctx = null; try { ctx.close(); } catch (_) {} return false; }
    return true;
  }

  _monta(ctx) {
    this.ctx = ctx; this.fuera = typeof ctx.startRendering === 'function';
    const g = (v) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    // cadena maestra: compresor que pega la mezcla, limitador rápido y un techo que no deja pasar de 0,98
    this.maestro = g(0);
    const comp = ctx.createDynamicsCompressor(), lim = ctx.createDynamicsCompressor(), pre = g(0.5), techo = ctx.createWaveShaper();
    comp.threshold.value = -12; comp.knee.value = 10; comp.ratio.value = 2.5; comp.attack.value = 0.012; comp.release.value = 0.22;
    lim.threshold.value = -2.5; lim.knee.value = 2; lim.ratio.value = 20; lim.attack.value = 0.002; lim.release.value = 0.09;
    const N = 4097, c = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = (i / (N - 1) * 2 - 1) * 2, a = Math.abs(x); c[i] = Math.sign(x) * (a <= 0.82 ? a : 0.82 + 0.16 * Math.tanh((a - 0.82) / 0.16)); }
    techo.curve = c;
    this.maestro.connect(comp).connect(lim).connect(pre).connect(techo).connect(ctx.destination);
    this.comp = comp; this.lim = lim; this.salida = techo;   // (a la vista para medidores: tools/audio_demo.html y las pruebas)
    // juego (motores + efectos): en pausa se atenúa y pierde agudos
    this.busJuego = g(1);
    this.lpPausa = ctx.createBiquadFilter(); this.lpPausa.type = 'lowpass'; this.lpPausa.Q.value = 0.5;
    this.fAbierto = Math.min(20000, ctx.sampleRate * 0.45); this.lpPausa.frequency.value = this.fAbierto;
    this.busJuego.connect(this.lpPausa).connect(this.maestro);
    // la calle: un poco de eco de fachadas para que los coches suenen en un sitio
    const calle = ctx.createConvolver(); calle.buffer = impulsoCalle(ctx);
    this.lpPausa.connect(g(0.16)).connect(calle).connect(this.maestro);
    this.busMotor = g(0); this.busEfectos = g(0); this.busInterfaz = g(0); this.busMusica = g(0);
    this.busMotor.connect(this.busJuego); this.busEfectos.connect(this.busJuego);
    this.busInterfaz.connect(this.maestro); this.busMusica.connect(this.maestro);
    this.p = {
      maestro: new Par(this.maestro.gain, 0), motor: new Par(this.busMotor.gain, 0), efectos: new Par(this.busEfectos.gain, 0),
      interfaz: new Par(this.busInterfaz.gain, 0), musica: new Par(this.busMusica.gain, 0), juego: new Par(this.busJuego.gain, 1),
      lpPausa: new Par(this.lpPausa.frequency, this.fAbierto),
    };
    this.com = new Comunes(ctx);
    this.motores = new Motores(ctx, this.com, this.busMotor);
    // el motor por explosiones del coche que se conduce (audio/motorWorklet.js): se carga aparte y la voz lo toma en
    // cuanto está; mientras tanto, o si el navegador no puede, suena con los osciladores de tabla. Sobre un contexto
    // sin conexión no se carga solo (cambiaría de fuente a mitad del render): quien lo quiera, `await Audio.prepara(ctx)`
    if (!this.fuera) cargaMotor(ctx);
    this.entorno = new Entorno(ctx, this.com, this.busEfectos);
    this.lluvia = new Lluvia(ctx, this.com, this.busEfectos);           // la lluvia y los truenos (game/clima.js)
    this.lluvia.pon(ctx.currentTime, this._lluvia || 0, this.dentro);
    this.interfaz = new Interfaz(ctx, this.busInterfaz);
    this.mus = new Musica(ctx, this.com, this.busMusica);
    this._volumenes(0.005);
    if (!this.fuera) {
      // el reloj del contexto manda; este temporizador solo despierta al planificador de la música
      this._timer = setInterval(() => this.tic(), 40);
      if (typeof document !== 'undefined') {
        this._visible = () => { this.oculto = document.hidden; this._volumenes(0.08); if (!this.oculto && ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {}); };
        document.addEventListener('visibilitychange', this._visible);
        // tras una interrupción (llamada en el móvil, auriculares…), el siguiente toque lo reanuda
        // (en una pantalla táctil el navegador deja arrancar el sonido al levantar el dedo, en pointerup o touchend,
        // no al tocar: se escucha en la fase de captura para que nada de la interfaz lo retrase)
        this._gesto = () => { if (ctx.state !== 'running' && ctx.resume) ctx.resume().catch(() => {}); this._grabaciones(); };
        for (const ev of GESTOS) window.addEventListener(ev, this._gesto, { passive: true, capture: true });
      }
    }
    if (this.pendMusica !== undefined) { const m = this.pendMusica; this.pendMusica = undefined; this.musica(m); }
  }
  _volumenes(tau = 0.04) {
    const t = this.ctx.currentTime, p = this.p;
    p.maestro.a(this.oculto ? 0 : K_MAESTRO * curva(this._ajuste('volGeneral')), t, tau);
    p.motor.a(curva(this._ajuste('volMotor')), t, tau);
    p.efectos.a(curva(this._ajuste('volEfectos')), t, tau);
    p.interfaz.a(K_INTERFAZ * curva(this._ajuste('volEfectos')), t, tau);
    p.musica.a(K_MUSICA * curva(this._ajuste('volMusica')) * (this.enPausa ? 0.6 : 1), t, Math.max(tau, 0.08));
    this.mus.nivel('carrera', clamp(+this._ajuste('musicaCarrera') || 0, 0, 1), t);
  }

  // Cada fotograma en carrera.
  //   oyente = { x, y, z, fx, fz, vx, vz }: la cámara, hacia dónde mira (unitario, en planta) y su velocidad
  //   coches = [{ id, coche, yo, x, y, z, vx, vz, rpm, redline, gas, freno, marcha, kmh, derrape, suelo, ruedas, nitro }]
  //     (nitro 0..1 = intensidad del nitro encendido; si no viene, 0. marcha puede ser 'R')
  frame(dt, oyente, coches) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, oy = oyente || this._oy, lista = coches || [];
    dt = dt > 0 ? Math.min(dt, 0.1) : 0.016;
    this.tFrame = t; this.sonando = true;
    this.motores.frame(t, dt, oy, lista);
    this.entorno.frame(t, dt, oy, lista);
    this.lluvia.frame(t, dt, oy, lista, this._mojado || 0);
    this.tic();
  }
  // los motores de la carrera, preparados antes de que suene nada (game/audio/motor.js, Motores.prepara)
  prepara(coches) { if (this.ctx) this.motores.prepara(coches); }
  // choque: v en m/s; tipo 0 edificio, 1 muro, 2 valla, 3 quitamiedos, 4 seto, 5 valla de plástico, 10 árbol, 11 farola, 20+ coche o contenedor
  golpe(v, tipo, x, y, z) { if (this.ctx) this.entorno.golpe(this.ctx.currentTime, v, tipo, x, y, z); }
  // el coche del jugador rozando un muro: intensidad 0..1, cada fotograma (si deja de llamarse, se apaga solo)
  roce(intensidad) { if (this.ctx) this.entorno.roce(this.ctx.currentTime, intensidad); }
  // daños (game/danos.js): 'cristal' | 'faro' | 'pieza' que se rompe o rebota en (x, y, z), fuerza 0..1
  rompe(tipo, fuerza, x, y, z) { if (this.ctx) this.entorno.rompe(this.ctx.currentTime, tipo, fuerza, x, y, z); }
  // semáforo: 3, 2, 1 → pitido; 0 → pitido largo y agudo de salida
  cuenta(n) { if (this.ctx) this.interfaz.cuenta(n); }
  // 'sector' | 'vuelta' | 'record' | 'meta' | 'mal'
  aviso(tipo) { if (this.ctx) this.interfaz.aviso(tipo); }
  // 'mover' | 'ok' | 'atras' | 'error'
  ui(nombre) { if (this.ctx) this.interfaz.ui(nombre); }
  // 'menu' | 'resultado' | 'carrera' | null, con fundidos de alrededor de un segundo
  musica(nombre) {
    nombre = nombre || null;
    if (!this.ctx) { this.pendMusica = nombre; return; }
    this.nombreMusica = nombre;
    this.mus.pon(nombre, this.ctx.currentTime, nombre === 'carrera' ? clamp(+this._ajuste('musicaCarrera') || 0, 0, 1) : 1);
    this.tic();
  }
  // en pausa: motores y efectos se atenúan y se filtran; la música sigue, algo más baja. El juego puede dejar de
  // llamar a frame() mientras dura: los coches se quedan sonando como estaban, de fondo
  pausa(si) {
    this.enPausa = !!si;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.tFrame = t;                                         // al volver, un respiro hasta el siguiente frame()
    this.p.juego.a(si ? 0.22 : 1, t, 0.07);
    this.p.lpPausa.a(si ? 480 : this.dentro ? F_CABINA : this.fAbierto, t, si ? 0.07 : 0.05);
    this._volumenes(0.15);
  }
  // vista interior: el motor y la calle suenan a través de la carrocería, con menos agudos
  cabina(si) {
    si = !!si;
    if (!this.ctx || si === !!this.dentro) return;           // (sin contexto aún: se aplicará en cuanto lo haya)
    this.dentro = si;
    if (!this.enPausa) this.p.lpPausa.a(si ? F_CABINA : this.fAbierto, this.ctx.currentTime, 0.12);
    this.lluvia.pon(this.ctx.currentTime, this._lluvia || 0, si);
  }
  // el tiempo (game/clima.js): lluvia que cae y suelo mojado, 0..1; un trueno dentro de `retardo` s; un barrido del limpia
  tiempo(lluvia, mojado) { this._lluvia = lluvia; this._mojado = mojado; if (this.ctx) this.lluvia.pon(this.ctx.currentTime, lluvia, this.dentro); }
  trueno(retardo, fuerza) { if (this.ctx) this.lluvia.truena(this.ctx.currentTime, retardo, fuerza); }
  limpia() { if (this.ctx) this.lluvia.limpia(this.ctx.currentTime); }
  // apaga todos los coches y sus ruidos (fin de carrera, vuelta al menú)
  silencio() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.motores.silencio(t); this.entorno.silencio(t); this.lluvia.silencio(t); this.sonando = false;
  }
  // Avanza el planificador de la música (lo llaman frame() y, en vivo, un temporizador). Con un contexto sin
  // conexión y sin frame(), hay que llamarlo a mano de vez en cuando (cada 0,1 s de audio basta).
  tic() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.mus.tic(t, !this.fuera && this.oculto ? 1.6 : 0.25);
    // si el juego deja de llamar a frame() sin estar en pausa (otra pantalla), los coches no se quedan sonando
    if (this.sonando && !this.enPausa && t - this.tFrame > 0.3) this.silencio();
  }
  // suelta todo (el contexto solo se cierra si lo creó unlock())
  destruye() {
    if (!this.ctx) return;
    if (this._timer) clearInterval(this._timer);
    if (this._visible) document.removeEventListener('visibilitychange', this._visible);
    if (this._gesto) for (const ev of GESTOS) window.removeEventListener(ev, this._gesto, { capture: true });
    this.motores.destruye(); this.mus.destruye(); this.lluvia.destruye(); this.com.destruye();
    try { this.maestro.disconnect(); } catch (_) {}
    if (!this.fuera && this.ctx.close && this._propio) this.ctx.close();
    this.ctx = null;
  }
}
