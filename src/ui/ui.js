// Interfaz de Gavá Circuit: menús, HUD, pantallas y mandos táctiles. Entrada única del módulo.
//
//   const ui = new UI(document.getElementById('ui'), { settings, records, cars, circuitos, pista, api, input, version });
//   ui.on('jugar', (d) => …);  ui.show('menu');  ui.hud.frame(estado);  ui.navegar(input.pollPad().pressed);
//
// Pantallas que decide el juego (ui.show): carga, portada, menu, hud, pausa, resultado, repeticion, sala.
// Desde 'menu' la interfaz navega sola (ui.subpantalla: principal, circuito, recorrido, coche, salida, online,
// clasificaciones, garaje, ajustes, creditos, piloto, campeonato, copa-salida, copa, podio, modos, modo-circuito, modo-coche,
// modo-salida, cuenta) y avisa de lo que hace el jugador con eventos (ui.on).
// Se maneja con ratón, táctil, teclado (flechas, Intro, Escape, Q/E para pestañas) y mando (ui.navegar).
import { h, reducido } from './dom.js';
import { icono } from './iconos.js';
import { Pistas } from './trazado.js';
import { HUD } from './hud.js';
import { pCarga, pPortada } from './inicio.js';
import { pPrincipal, pCircuito, pRecorrido, pCoche, pSalida, pGaraje, pCreditos } from './menus.js';
import { pAjustes } from './ajustes.js';
import { pClasificaciones } from './tablas.js';
import { pOnline, pSala } from './sala.js';
import { pPausa, pResultado } from './carrera.js';
import { pRepeticion } from './repeticion.js';
import { pPiloto, instalarPiloto } from './perfil.js';
import { pCampeonato, pCopaSalida, pCopa, pPodio } from './campeonato.js';
import { pModos, pModoCircuito, pModoCoche, pModoSalida, instalarModos, esModoUI } from './modos.js';
import { pCuenta } from './cuenta.js';
import { pLibre, pLibreSalida, pLibrePruebas, instalarLibre } from './libre.js';

const DIRS = { ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha' };
const PAD_DIR = { 12: 'arriba', 13: 'abajo', 14: 'izquierda', 15: 'derecha' };

export class UI {
  constructor(root, o = {}) {
    this.root = root; this.o = o;
    this.settings = o.settings; this.records = o.records; this.cars = o.cars || []; this.circuitos = o.circuitos || [];
    this.api = o.api || null; this.input = o.input || null; this.version = o.version || '';
    this.cuenta = o.cuenta || null;     // el nombre en línea y sus aparatos (game/cuenta.js)
    if (this.cuenta) this.cuenta.on(() => { for (const p of this.pila) if (p.cuenta) p.cuenta(); });
    this.pwa = o.pwa || null;           // instalar y actualizar la aplicación (game/pwa.js); sin él no sale nada de eso
    this.camaras = o.camaras || ['Persecución', 'Persecución lejana', 'Capó', 'Parachoques', 'Interior'];
    this.horas = o.horas || [{ v: 'manana', t: 'Mañana' }, { v: 'mediodia', t: 'Mediodía' }, { v: 'tarde', t: 'Tarde' }, { v: 'atardecer', t: 'Atardecer' }, { v: 'noche', t: 'Noche' }];
    this.climas = o.climas || [{ v: 'despejado', t: 'Despejado' }, { v: 'lluvia', t: 'Lluvia' }, { v: 'azar', t: 'Al azar' }];
    this.pistas = new Pistas(o.pista || (() => null));
    this.subs = {};
    this.sonido = null;                 // ui.sonido = (nombre) => …   'mover' | 'ok' | 'atras' | 'error'
    this.pila = [];                     // pantallas del menú, la última es la visible
    this.actual = null;                 // pantalla montada
    this._pantalla = null;
    this._foco = null;
    this._vista = '';
    this._tras = null;                  // qué abrir al volver al menú ('otro': elegir circuito)
    this.modo = 'contrarreloj';         // último modo elegido
    this.red = { resumen: undefined };  // lo último que ha contestado el servidor (undefined = sin pedir, null = sin conexión)

    root.classList.add('gc');
    this.velo = h('div.gc-velo', { 'aria-hidden': 'true' }, h('i.v-lleno'), h('i.v-izq'), h('i.v-abajo'), h('i.v-arriba'), h('i.v-oscuro'));
    this.capaHud = h('div.gc-hud');
    this.escena = h('div.gc-escena');
    this.pie = h('div.gc-pie');
    const grande = typeof screen !== 'undefined' && Math.min(screen.width || 0, screen.height || 0) >= 600;      // tableta
    this.gira = h('div.gc-gira', h('div.gira-caja', icono('girar'), h('b', grande ? 'Gira la tableta' : 'Gira el móvil'), h('span', 'Gavá Circuit se juega en horizontal')));
    root.append(this.velo, this.capaHud, this.escena, this.pie, this.gira);

    this.tactil = !!(o.tactil ?? (this.input && this.input.kind === 'touch')) || (typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches);
    this._entrada(this.tactil ? 'tactil' : 'teclado');
    root.dataset.tactil = this.tactil ? '1' : '0';

    this.hud = new HUD(this, this.capaHud);
    instalarPiloto(this);               // los carteles de logros, medallas y nivel (ui/perfil.js)
    instalarModos(this);                // el HUD de los modos: eliminación, derrape, radares, punta a punta (ui/modos.js)
    instalarLibre(this);                // Gavà abierta: su HUD, su pausa y lo que pinta en los mapas (ui/libre.js)

    this._enTecla = (e) => this._tecla(e);
    addEventListener('keydown', this._enTecla);
    root.addEventListener('pointerover', (e) => {
      if (e.pointerType === 'touch') return;
      const el = e.target.closest && e.target.closest('[data-f]');
      if (el && this._enCapa(el)) this.foco(el, { raton: true });
    });
    root.addEventListener('pointerdown', (e) => {
      this._entrada(e.pointerType === 'touch' ? 'tactil' : 'raton');
      if (e.pointerType === 'touch' && !this.tactil) { this.tactil = true; root.dataset.tactil = '1'; this.hud.alTactil(); }
      // (el clic de esa misma pulsación llega cuando ya se ve el menú: no tiene que elegir lo que haya debajo del dedo)
      if (this._pantalla === 'portada') { e.preventDefault(); this._empezar(); this._tragaClic = performance.now() + 800; return; }
      const el = e.target.closest && e.target.closest('[data-f]');
      if (el && this._enCapa(el)) this.foco(el, { raton: true, silencio: true });
    });
    root.addEventListener('click', (e) => {
      if (this._tragaClic) { const t = this._tragaClic; this._tragaClic = 0; if (performance.now() < t) { e.stopPropagation(); e.preventDefault(); return; } }
      const el = e.target.closest && e.target.closest('[data-f]');
      if (!el) return;
      if (el.hasAttribute('data-off')) { this._son('error'); e.stopPropagation(); return; }
      const s = el.dataset.son;
      if (s !== 'no') this._son(s || 'ok');
    }, true);
    // la rueda del ratón mueve las tiras de tarjetas, que se desplazan de lado (con un panel táctil ya va sola)
    root.addEventListener('wheel', (e) => {
      const t = e.target.closest && e.target.closest('.tira');
      if (!t || t.scrollWidth <= t.clientWidth || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      e.preventDefault(); t.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 33 : 1);
    }, { passive: false });
    root.addEventListener('contextmenu', (e) => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });
    if (this.settings && this.settings.onChange) this.settings.onChange((k, v) => this.hud.alAjuste(k, v));
  }

  // ------------------------------------------------------------ eventos
  on(ev, fn) { (this.subs[ev] || (this.subs[ev] = [])).push(fn); return this; }
  off(ev, fn) { const l = this.subs[ev]; if (l) { const i = l.indexOf(fn); if (i >= 0) l.splice(i, 1); } return this; }
  emit(ev, datos = {}) {
    const l = this.subs[ev];
    if (l) for (const f of l.slice()) { try { f(datos); } catch (err) { console.error('[ui] error en el oyente de «' + ev + '»', err); } }
  }
  _son(n) { if (this.sonido) { try { this.sonido(n); } catch (_) {} } }
  // qué debe enseñar el fondo 3D (no repite avisos idénticos)
  vista(v) {
    const k = JSON.stringify(v);
    if (k === this._vista) return;
    this._vista = k; this.emit('vista', v);
  }
  // guarda un ajuste y lo anuncia
  ajuste(clave, valor) {
    if (!this.settings) return;
    this.settings.set(clave, valor);
    this.emit('ajuste', { clave, valor });
  }
  // color elegido para un coche (por defecto, el primero de su paleta)
  colorDe(coche) {
    const c = typeof coche === 'string' ? this.cars.find((x) => x.id === coche) : coche;
    if (!c) return 0xffffff;
    const g = (this.settings && this.settings.get('color')) || {};
    const v = g[c.id];
    return typeof v === 'number' ? v : c.colores[0];
  }
  ponColor(coche, color) {
    const g = { ...((this.settings && this.settings.get('color')) || {}) };
    g[coche] = color;
    this.ajuste('color', g);
  }
  coche(id) { return this.cars.find((c) => c.id === id) || this.cars[0]; }
  circuito(id) { return this.circuitos.find((c) => c.id === id) || this.circuitos[0]; }
  nombre() { return (this.settings && this.settings.get('nombre')) || 'Piloto'; }
  // resumen del servidor (récords mundiales, tu puesto, reto diario); se refresca al volver al menú y, si hace más de 20 s
  // que se pidió (o no contestó), al entrar en otra pantalla que lo use: los tiempos de los demás van llegando
  resumen(forzar) {
    if (!this.api || !this.api.resumen) return Promise.resolve(null);
    if (!this._resumen || forzar || this.red.resumen === null || Date.now() - this._resumenT > 20000) {
      this._resumenT = Date.now();
      this._resumen = Promise.resolve().then(() => this.api.resumen()).catch(() => null).then((r) => { this.red.resumen = r || null; return this.red.resumen; });
    }
    return this._resumen;
  }

  // ------------------------------------------------------------ pantallas
  get pantalla() { return this._pantalla; }
  get subpantalla() { return this.actual ? this.actual.id : null; }

  // con la pantalla de carga delante: el menú principal se crea ya (la primera vez cuesta: iconos, trazados y el
  // código que lo construye aún sin compilar), y el toque de la portada solo tiene que montarlo
  prepara() { if (!this._preMenu) this._preMenu = pPrincipal(this); }
  show(nombre, datos) {
    switch (nombre) {
      case 'carga':
        this.hud.ocultar(); this.pila = [];
        if (this._pantalla === 'carga' && this.actual && this.actual === this._carga) break;
        this._pantalla = 'carga';
        this._montar(this._carga = pCarga(this, datos));
        this.vista({ tipo: 'ninguna' });
        break;
      case 'portada':
        this.hud.ocultar(); this.pila = [];
        this._pantalla = 'portada';
        this._montar(pPortada(this));
        this.vista({ tipo: 'portada' });
        break;
      case 'menu': {
        this.hud.ocultar();
        this._pantalla = 'menu';
        const ir = (datos && datos.ir) || (this._tras === 'otro' ? 'circuito' : null);
        this._tras = null;
        this.pila = [this._preMenu || pPrincipal(this)];
        this._preMenu = null;
        this.resumen(true);
        if (ir) this.ir(ir, datos, { directo: true });
        else this._montar(this.pila[0]);
        break;
      }
      case 'hud':
        this.pila = [];
        // al volver de la pausa el juego repite los mismos datos: el HUD sigue como estaba (cronos, sectores, minimapa)
        // (si la carga de la carrera ya lo dejó montado con estos datos, hud.prepara, no se vuelve a montar)
        if (this.hud._preparado !== datos && (!this.hud.montado || !this.hud.visible || (datos && !this.hud.mismaSesion(datos)))) { this.hud.montar(datos || {}); this._online = null; }
        this.hud._preparado = null;
        this.hud.mostrar();
        this._pantalla = 'hud';
        this._montar(null);
        this.vista({ tipo: 'ninguna' });
        break;
      case 'pausa':
        if (this._pantalla === 'pausa') break;
        this._pantalla = 'pausa';
        this.hud.pausar(true);
        this.pila = [pPausa(this, datos)];
        this._montar(this.pila[0]);
        break;
      case 'resultado':
        this.hud.ocultar();
        this._pantalla = 'resultado';
        if (datos && datos.online === undefined && this._online) datos = { ...datos, online: this._online };
        this.pila = [this._resultado = pResultado(this, datos || {})];
        this._montar(this.pila[0]);
        this.vista({ tipo: 'ninguna' });
        break;
      case 'repeticion':
        this.hud.ocultar();
        this._pantalla = 'repeticion';
        this.pila = [this._rep = pRepeticion(this, datos || {})];
        this._montar(this.pila[0]);
        this.vista({ tipo: 'ninguna' });
        break;
      case 'sala':
        this.hud.ocultar();
        {
          // si la sala ya está abierta se actualiza en el sitio (aunque encima esté el selector de coche o de circuito)
          const s = this._pantalla === 'sala' ? this.pila.find((p) => p.id === 'sala') : null;
          if (s) {
            s.actualizar(datos || {});
            if (this.actual !== s && (datos || {}).estado !== 'dentro') { this.pila.length = this.pila.indexOf(s) + 1; this._montar(s, -1); }
            break;
          }
        }
        this._pantalla = 'sala';
        // debajo queda el menú, para volver a él al salir de la sala
        this.pila = [pPrincipal(this), pOnline(this), pSala(this, datos || {})];
        this._montar(this.pila[2]);
        break;
      default:
        console.warn('[ui] pantalla desconocida:', nombre);
    }
  }

  // carga: progreso 0..1, texto de detalle y nombre de la fase
  loading(p, texto, fase) {
    if (!this._carga || this._pantalla !== 'carga') { if (this._pantalla == null) this.show('carga'); else return; }
    this._carga.progreso(p, texto, fase);
  }

  // la repetición, cada fotograma (game/repeticion.js → Repeticion.info)
  repeticion(info) { if (this._pantalla === 'repeticion' && this._rep && this.actual === this._rep) this._rep.actualizar(info); }

  // lo que contesta el servidor al enviar una vuelta; fuera de la pantalla de resultados solo se guarda
  resultadoOnline(online) {
    this._online = online || null;
    if (this._pantalla === 'resultado' && this._resultado && this._resultado.online && online) this._resultado.online(online);
  }

  // navegación propia dentro del menú: ui.ir('circuito', { modo }) …
  ir(sub, datos, { directo = false } = {}) {
    const fab = { principal: pPrincipal, circuito: pCircuito, recorrido: pRecorrido, coche: pCoche, salida: pSalida, garaje: pGaraje, creditos: pCreditos,
      ajustes: pAjustes, clasificaciones: pClasificaciones, online: pOnline,
      piloto: pPiloto, campeonato: pCampeonato, 'copa-salida': pCopaSalida, copa: pCopa, podio: pPodio,
      ...(this.cuenta ? { cuenta: pCuenta } : {}),
      modos: pModos, 'modo-circuito': pModoCircuito, 'modo-coche': pModoCoche, 'modo-salida': pModoSalida,
      libre: pLibre, 'libre-salida': pLibreSalida, 'libre-pruebas': pLibrePruebas }[sub];
    if (!fab) { console.warn('[ui] subpantalla desconocida:', sub); return; }
    if (sub === 'circuito' && !(datos && datos.modo)) datos = { ...(datos || {}), modo: this.modo };
    // un modo de ui/modos.js («otro circuito» desde los resultados, «sigue corriendo»): su propio camino
    if ((sub === 'circuito' || sub === 'salida') && datos && esModoUI(datos.modo)) { this.ir('modo-' + sub, datos, { directo }); return; }
    const p = fab(this, datos || {});
    this.pila.push(p);
    this._montar(p, directo ? 0 : 1);
  }
  atras() {
    const p = this.actual;
    if (!p) return;
    if (p.capa) { p.cerrarCapa && p.cerrarCapa(); this._son('atras'); return; }
    if (p.atras && p.atras() === true) return;
    if (this.pila.length > 1) {
      this._son('atras');
      this.pila.pop();
      this._montar(this.pila[this.pila.length - 1], -1);
    }
  }
  // vuelve a una pantalla que está debajo en la pila (lo elegido en varias seguidas: la sala, al cambiar de circuito)
  vuelve(id) {
    const i = this.pila.findLastIndex((p) => p.id === id);
    if (i < 0) { this.atras(); return; }
    if (i === this.pila.length - 1) return;
    this._son('atras');
    this.pila.length = i + 1;
    this._montar(this.pila[i], -1);
  }
  // pregunta encima de la pantalla visible; el foco se queda dentro hasta que se contesta
  confirmar({ titulo, texto, si = 'Aceptar', no = 'Cancelar', alSi, peligro = false }) {
    const p = this.actual;
    if (!p || p.capa) return;
    const cerrar = () => {
      capa.classList.add('sale');
      setTimeout(() => capa.remove(), reducido() ? 0 : 180);
      p.capa = null; p.cerrarCapa = null;
      if (this._foco) this._foco.classList.remove('foco');
      this._foco = null;
      if (this.actual === p && p._ultimo && p._ultimo.isConnected) this.foco(p._ultimo, { silencio: true });
    };
    const bNo = no ? h('div.bt.bt-sec', { role: 'button', 'data-f': true, 'data-son': 'atras', onclick: cerrar }, h('span.bt-t', no)) : null;      // no: null → un aviso con un solo botón
    const bSi = h('div.bt.bt-pral' + (peligro ? '.bt-rojo' : ''), { role: 'button', 'data-f': true, onclick: () => { cerrar(); if (alSi) alSi(); } }, h('span.bt-t', si));
    const capa = h('div.capa', { role: 'dialog', 'aria-label': titulo }, h('div.capa-caja', h('h3', titulo), h('p', texto), h('div.capa-bt', bNo, bSi)));
    p.el.appendChild(capa);
    p.capa = capa; p.cerrarCapa = cerrar;
    if (this._foco) this._foco.classList.remove('foco');
    this._foco = null;
    this.foco(bNo, { silencio: true });
  }
  // vuelve a la raíz del menú
  inicio() {
    if (this.pila.length > 1) { this.pila.length = 1; this._montar(this.pila[0], -1); }
  }

  _montar(p, dir = 1) {
    const ant = this.actual;
    if (ant === p) return;
    if (ant) {
      // (al quitar del documento un campo de texto con el cursor dentro, el navegador puede no avisar de que se ha salido)
      if (ant.el.contains(document.activeElement)) document.activeElement.blur();
      if (ant.salir) ant.salir();
      const el = ant.el;
      el.classList.remove('entra'); el.classList.add('sale'); el.dataset.dir = dir;
      // (con dos cambios muy seguidos puede ser otra vez la que se ve: entonces no se quita)
      setTimeout(() => { if (this.actual !== ant) el.remove(); }, reducido() ? 0 : 240);
    }
    this.actual = p;
    this._foco = null;
    const r = this.root;
    r.dataset.pantalla = this._pantalla || '';
    r.dataset.sub = p ? p.id : '';
    r.dataset.velo = p ? (p.velo || '') : '';
    if (!p) { this._ayuda(null); return; }
    p.el.classList.remove('sale'); p.el.classList.add('pant', 'entra'); p.el.dataset.dir = dir;
    this.escena.appendChild(p.el);
    this._ayuda(p.ayuda);
    if (p.entrar) p.entrar(dir);
    const f = (p._ultimo && p._ultimo.isConnected && p._ultimo) || (p.foco && p.foco()) || this._focables(p.el)[0];
    if (f) this.foco(f, { silencio: true, inicial: true });
  }

  // ------------------------------------------------------------ foco y mandos
  _raiz() { const p = this.actual; return p ? (p.capa || p.el) : null; }
  _enCapa(el) { const r = this._raiz(); return !!r && r.contains(el); }
  _focables(raiz) {
    if (!raiz) return [];
    return Array.from(raiz.querySelectorAll('[data-f]')).filter((el) => !el.hasAttribute('data-off') && el.getClientRects().length > 0);
  }
  foco(el, { raton = false, silencio = false, inicial = false } = {}) {
    if (!el || el === this._foco) return;
    if (this._foco) this._foco.classList.remove('foco');
    const activo = document.activeElement;
    if (!raton && activo && activo !== el && activo instanceof HTMLInputElement && this.root.contains(activo)) activo.blur();
    this._foco = el; el.classList.add('foco');
    if (!raton && el.scrollIntoView) el.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: inicial || reducido() ? 'auto' : 'smooth' });
    if (!silencio) this._son('mover');
    if (el._alFoco) el._alFoco(raton);
    if (this.actual && !this.actual.capa) this.actual._ultimo = el;
  }
  mover(dir) {
    const raiz = this._raiz();
    if (!raiz) return;
    const f = this._foco && this._foco.isConnected && raiz.contains(this._foco) ? this._foco : null;
    if (f) {
      // el propio elemento puede quedarse la flecha (selectores, deslizadores, listas con desplazamiento)
      const propio = f[dir === 'izquierda' ? '_izq' : dir === 'derecha' ? '_der' : dir === 'arriba' ? '_arr' : '_aba'];
      if (propio && propio() !== false) return;
    }
    const lista = this._focables(raiz);
    if (!lista.length) return;
    if (!f) { this.foco(lista[0]); return; }
    const a = f.getBoundingClientRect();
    const hor = dir === 'izquierda' || dir === 'derecha', sg = dir === 'derecha' || dir === 'abajo' ? 1 : -1;
    const acx = (a.left + a.right) / 2, acy = (a.top + a.bottom) / 2;
    let mejor = null, nota = Infinity;
    for (const c of lista) {
      if (c === f) continue;
      const b = c.getBoundingClientRect();
      const bcx = (b.left + b.right) / 2, bcy = (b.top + b.bottom) / 2;
      const d = hor ? (bcx - acx) * sg : (bcy - acy) * sg;
      if (d <= 2) continue;
      // distancia en el eje del movimiento (entre bordes) y separación en el otro eje
      const prim = Math.max(0, hor ? (sg > 0 ? b.left - a.right : a.left - b.right) : (sg > 0 ? b.top - a.bottom : a.top - b.bottom));
      const sep = hor ? Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom)) : Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right));
      const centro = hor ? Math.abs(bcy - acy) : Math.abs(bcx - acx);
      const n = prim + sep * 3 + centro * 0.35 + d * 0.02;
      if (n < nota) { nota = n; mejor = c; }
    }
    // al entrar en una tira de tarjetas, la elegida: la más cercana sería otra, y el foco ya la elige
    const tira = mejor && mejor.closest('.tira');
    if (tira && !tira.contains(f)) mejor = tira.querySelector('.tarjeta.sel') || mejor;
    if (mejor) this.foco(mejor);
  }
  aceptar() {
    const raiz = this._raiz();
    if (!raiz) return;
    let f = this._foco && this._foco.isConnected ? this._foco : null;
    if (!f) { f = this._focables(raiz)[0]; if (f) this.foco(f); return; }
    f.click();
  }
  _entrada(tipo) {
    if (this.entrada === tipo) return;
    this.entrada = tipo;
    this.root.dataset.entrada = tipo;
  }
  _empezar() {
    if (this._pantalla !== 'portada' || this._empezado) return;
    this._empezado = true;
    setTimeout(() => { this._empezado = false; }, 600);
    this._son('ok');
    this.emit('empezar', {});
  }
  _sinPausaDeInput() {
    // la pausa la lleva la interfaz: que input.read() no la vuelva a dar por la misma pulsación
    const e = this.input && this.input.edges;
    if (e) { e.pause = false; queueMicrotask(() => { e.pause = false; }); }
  }
  pedirPausa() {
    if (this._pantalla !== 'hud') return;
    this._sinPausaDeInput();
    this.emit('pausa', {});
  }

  _tecla(e) {
    const pant = this._pantalla;
    if (!pant || pant === 'carga' || e.ctrlKey || e.metaKey || e.altKey) return;
    const k = e.code;
    if (pant === 'portada') {
      if (e.repeat || k === 'F5' || k === 'F11' || k === 'F12' || k === 'Tab') return;
      this._entrada('teclado'); e.preventDefault(); this._sinPausaDeInput(); this._empezar();
      return;
    }
    if (pant === 'hud') {
      if (!e.repeat && (k === 'Escape' || k === 'KeyP')) { this._entrada('teclado'); this.pedirPausa(); }
      return;
    }
    const enTexto = e.target instanceof HTMLInputElement;
    if (enTexto) {
      // dentro de un campo de texto solo se atienden salir (Esc), confirmar (Intro) y subir o bajar
      if (k === 'Escape' || k === 'Enter' || k === 'NumpadEnter') { e.preventDefault(); e.target.blur(); this._sinPausaDeInput(); if (k !== 'Escape' && e.target._alIntro) e.target._alIntro(); return; }
      if (k !== 'ArrowUp' && k !== 'ArrowDown') return;
      e.target.blur();
    }
    this._entrada('teclado');
    const p = this.actual;
    if (p && p.despierta) p.despierta();
    // en la repetición, la barra espaciadora es pausa (como en cualquier vídeo), esté donde esté el foco
    if (k === 'Space' && p && p.espacio) { e.preventDefault(); if (!e.repeat) p.espacio(); return; }
    if (DIRS[k]) { e.preventDefault(); this.mover(DIRS[k]); return; }
    if (k === 'Enter' || k === 'NumpadEnter' || k === 'Space') { e.preventDefault(); if (!e.repeat) this.aceptar(); return; }
    if (k === 'Escape' || k === 'Backspace') { e.preventDefault(); this._sinPausaDeInput(); if (!e.repeat) this.atras(); return; }
    if (pant === 'pausa' && k === 'KeyP' && !e.repeat) { this._sinPausaDeInput(); if (p && p.id === 'pausa') p.continuar(); return; }
    if (p && p.tecla && !e.repeat && p.tecla(k) === true) e.preventDefault();
  }

  // botones del mando pulsados este fotograma (input.pollPad().pressed)
  navegar(pressed) {
    if (!pressed || !pressed.length) return;
    const pant = this._pantalla;
    if (!pant || pant === 'carga') return;
    this._entrada('mando');
    if (this.actual && this.actual.despierta) this.actual.despierta();
    for (const b of pressed) {
      if (pant === 'portada') { this._empezar(); return; }
      // Start (9) lo atiende el propio juego, en carrera y en pausa: aquí no se toca para no pausar dos veces
      if (pant === 'hud' || b === 9) continue;
      if (PAD_DIR[b]) this.mover(PAD_DIR[b]);
      else if (b === 0) this.aceptar();
      else if (b === 1) this.atras();
      else if (this.actual && this.actual.tecla) this.actual.tecla(b === 4 ? 'KeyQ' : b === 5 ? 'KeyE' : b === 2 ? 'KeyX' : b === 3 ? 'KeyY' : '');
      if (this._pantalla !== pant) return;
    }
  }

  // barra de ayuda inferior: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Atrás'], ['pest', 'Pestaña']]
  _ayuda(lista) {
    const pie = this.pie;
    pie.textContent = '';
    if (!lista) return;
    const T = {
      mover: [['↑', '↓', '←', '→'], ['cruceta']], lados: [['←', '→'], ['cruceta']], ok: [['Intro'], ['A']], atras: [['Esc'], ['B']],
      pest: [['Q', 'E'], ['LB', 'RB']], x: [['X'], ['X']], y: [['Y'], ['Y']], pausa: [['P'], ['Start']],
    };
    for (const [tipo, texto] of lista) {
      const t = T[tipo]; if (!t) continue;
      pie.appendChild(h('span.pista',
        h('span.tk', t[0].map((x) => h('kbd', x))),
        h('span.tm', t[1].map((x) => (x === 'cruceta' ? h('i.cruceta') : h('i.bm.bm-' + x.toLowerCase(), x)))),
        h('em', texto)));
    }
  }
}
