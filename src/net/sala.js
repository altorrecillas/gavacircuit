// Carreras en línea: una sala de hasta 8 jugadores sobre el servidor de salas compartido (la librería
// multijugador.js, que conecta los navegadores entre sí y solo usa Cloudflare para presentarlos).
// Cada jugador simula su propio coche y manda su posición 15 veces por segundo; los demás lo ven interpolado.
//
//   const sala = new Sala({ base, nombre, coche, color });
//   sala.on('cambio', () => pintar(sala.vista()));          // alguien entra, sale, cambia de coche o está listo
//   sala.on('salida', ({ circuito, vueltas, orden }) => …);  // el anfitrión ha dado la salida: a cargar
//   sala.on('ya', () => …);                                  // todos cargados: empieza la cuenta atrás
//   await sala.entrar('K7QM');   // o entrar() para crear una sala nueva
//
// Mensajes fiables: perfil { coche, color, listo } · config { circuito, vueltas, fase } · salida · cargado · ya ·
// meta { total, mejor }. Estado (rápido): [x, y, z, rumbo, cabeceo, balanceo, volante, velocidad, marcas, distancia,
// vuelta, rpm, gas].
const JUEGO = 'gavacircuit';
export const SALA_PUBLICA = 'GAVA';
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export class Sala {
  constructor({ base, nombre, coche, color, circuito = 'cantintorer', vueltas = 3 }) {
    this.base = base.replace(/\/+$/, '');
    this.perfil = { nombre: nombre || 'Piloto', coche, color, listo: false };
    this.config = { circuito, vueltas, fase: 'sala' };
    this.jugadores = new Map();       // id → { id, nombre, coche, color, listo, cargado, buf: [], meta }
    this.oyentes = new Map();
    this.estado = 'cerrada'; this.codigo = ''; this.mensaje = '';
    this.partida = null; this.fase = 'sala';
  }
  on(ev, fn) { (this.oyentes.get(ev) || this.oyentes.set(ev, new Set()).get(ev)).add(fn); return () => this.oyentes.get(ev).delete(fn); }
  _emit(ev, ...a) { const s = this.oyentes.get(ev); if (s) for (const f of s) try { f(...a); } catch (e) { console.error(e); } }
  get yo() { return this.partida ? this.partida.id : null; }
  get anfitrion() { return !!this.partida && this.partida.esAnfitrion; }

  async entrar(codigo) {
    this.estado = 'conectando'; this.mensaje = ''; this._emit('cambio');
    try {
      const lib = await import(/* @vite-ignore */ this.base + '/multijugador.js');
      this.codigo = (codigo || lib.crearCodigoSala(4)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
      if (this.codigo.length < 3) throw new Error('El código tiene que tener al menos 3 letras o números');
      const p = this.partida = await lib.conectar({ juego: JUEGO, sala: this.codigo, nombre: this.perfil.nombre, servidor: this.base, max: 8, hz: 15 });
      for (const j of p.jugadores.values()) if (j.id !== p.id) this._alta(j);
      p.on('entra', (j) => { this._alta(j); this._perfil(j.id); if (this.anfitrion) p.enviar({ t: 'config', ...this.config, fase: this.fase }, { a: [j.id] }); this._emit('cambio'); });
      p.on('sale', (j) => { const x = this.jugadores.get(j.id); this.jugadores.delete(j.id); this._emit('sale', j.id, x); this._emit('cambio'); this._todos(); });
      p.on('anfitrion', () => this._emit('cambio'));
      p.on('mensaje', (d, de) => this._mensaje(d, de));
      p.on('estado', (d, de) => { const j = this.jugadores.get(de); if (j && Array.isArray(d)) { j.buf.push({ t: performance.now() / 1000, d }); if (j.buf.length > 12) j.buf.shift(); } });
      p.on('cerrada', (motivo) => { if (this.estado !== 'cerrada') { this.estado = 'error'; this.mensaje = 'Se ha perdido la conexión con la sala' + (motivo ? ` (${motivo})` : ''); this._emit('cambio'); this._emit('cerrada'); } });
      this.estado = 'dentro';
      this._perfil();
    } catch (e) {
      this.estado = 'error';
      this.mensaje = /llena/i.test(String(e && e.message)) ? 'La sala está llena' : 'No se ha podido entrar en la sala. Comprueba la conexión.';
      console.warn('sala:', e);
    }
    this._emit('cambio');
    return this.estado === 'dentro';
  }
  _alta(j) { if (!this.jugadores.has(j.id)) this.jugadores.set(j.id, { id: j.id, nombre: j.nombre, coche: 'urbano', color: 0xcccccc, listo: false, cargado: false, buf: [], meta: null }); }
  _perfil(a) { if (this.partida) this.partida.enviar({ t: 'perfil', coche: this.perfil.coche, color: this.perfil.color, listo: this.perfil.listo }, a ? { a: [a] } : undefined); }

  _mensaje(d, de) {
    const j = this.jugadores.get(de);
    if (!d || typeof d !== 'object') return;
    if (d.t === 'perfil' && j) { j.coche = String(d.coche || 'urbano'); j.color = d.color | 0; j.listo = !!d.listo; this._emit('cambio'); }
    else if (d.t === 'config' && de === this.partida.anfitrionId) {
      this.config.circuito = String(d.circuito); this.config.vueltas = Math.max(1, Math.min(20, d.vueltas | 0));
      if (d.fase && this.fase === 'sala') this.config.fase = d.fase;
      this._emit('cambio');
    } else if (d.t === 'salida' && de === this.partida.anfitrionId) this._salida(d);
    else if (d.t === 'cargado' && j) { j.cargado = true; this._todos(); }
    else if (d.t === 'ya' && de === this.partida.anfitrionId) { this.fase = 'carrera'; this._emit('ya'); }
    else if (d.t === 'meta' && j) { j.meta = { total: d.total | 0, mejor: d.mejor | 0 }; this._emit('meta', de, j.meta); }
  }
  _salida(d) {
    this.fase = 'carga'; this.cargado = false;
    this.config.circuito = String(d.circuito); this.config.vueltas = d.vueltas | 0;
    for (const j of this.jugadores.values()) { j.cargado = false; j.meta = null; j.buf.length = 0; }
    this.orden = Array.isArray(d.orden) ? d.orden.filter((id) => id === this.yo || this.jugadores.has(id)) : [this.yo];
    if (!this.orden.includes(this.yo)) this.orden.push(this.yo);
    this._emit('salida', { circuito: this.config.circuito, vueltas: this.config.vueltas, orden: this.orden });
  }
  // el anfitrión da la señal cuando todos han cargado (o han pasado 20 s)
  _todos() {
    if (!this.anfitrion || this.fase !== 'carga' || !this.cargado) return;
    const faltan = this.orden.filter((id) => id !== this.yo && this.jugadores.has(id) && !this.jugadores.get(id).cargado);
    if (faltan.length && performance.now() - this._t0 < 20000) return;
    this.partida.enviar({ t: 'ya' }); this.fase = 'carrera'; this._emit('ya');
  }

  // ---- lo que hace el jugador
  setPerfil(o) { Object.assign(this.perfil, o); this._perfil(); this._emit('cambio'); }
  listo(v) { this.setPerfil({ listo: !!v }); }
  setConfig(o) {
    if (!this.anfitrion) return;
    Object.assign(this.config, o);
    this.partida.enviar({ t: 'config', ...this.config, fase: this.fase }); this._emit('cambio');
  }
  // el anfitrión da la salida: la parrilla, en orden aleatorio
  empezar() {
    if (!this.anfitrion || this.fase !== 'sala') return false;
    const orden = [this.yo, ...this.jugadores.keys()].sort(() => Math.random() - 0.5).slice(0, 8);
    const d = { t: 'salida', circuito: this.config.circuito, vueltas: this.config.vueltas, orden };
    this.partida.enviar(d); this._salida(d);
    return true;
  }
  // este jugador ya tiene el circuito cargado
  cargadoYa() {
    this.cargado = true; this._t0 = this._t0 || performance.now();
    if (this.partida) this.partida.enviar({ t: 'cargado' });
    if (this.anfitrion) { this._t0 = performance.now(); this._todos(); clearTimeout(this._tm); this._tm = setTimeout(() => this._todos(), 20500); }
  }
  enviarEstado(d) { if (this.partida) this.partida.estado(d); }
  meta(total, mejor) { if (this.partida) this.partida.enviar({ t: 'meta', total, mejor }); }
  // de vuelta a la sala después de una carrera
  volver() { this.fase = 'sala'; this.perfil.listo = false; this._perfil(); if (this.anfitrion) this.setConfig({}); this._emit('cambio'); }
  cerrar() { this.estado = 'cerrada'; clearTimeout(this._tm); try { if (this.partida) this.partida.cerrar(); } catch (_) {} this.partida = null; this.jugadores.clear(); }

  // pose interpolada de un jugador (120 ms por detrás de lo último recibido; si falta, se extrapola un poco)
  pose(id, out) {
    const j = this.jugadores.get(id), B = j && j.buf;
    if (!B || !B.length) return null;
    const t = performance.now() / 1000 - 0.12;
    let a = B[0], b = B[B.length - 1];
    for (let i = B.length - 1; i > 0; i--) if (B[i - 1].t <= t) { a = B[i - 1]; b = B[i]; break; }
    if (t <= B[0].t) a = b = B[0];
    const span = b.t - a.t, k = span > 1e-4 ? Math.min(1.6, Math.max(0, (t - a.t) / span)) : 0, A = a.d, D = b.d;
    out.x = A[0] + (D[0] - A[0]) * k; out.y = A[1] + (D[1] - A[1]) * k; out.z = A[2] + (D[2] - A[2]) * k;
    out.yaw = A[3] + wrap(D[3] - A[3]) * k; out.pitch = A[4] + (D[4] - A[4]) * k; out.roll = A[5] + (D[5] - A[5]) * k;
    out.steer = D[6]; out.speed = D[7]; out.brake = !!(D[8] & 1); out.reverse = !!(D[8] & 4);
    out.dist = A[9] + (D[9] - A[9]) * k; out.lap = D[10]; out.rpm = D[11]; out.gas = D[12];
    out.stale = performance.now() / 1000 - b.t > 3;
    // (entre una pose y la otra lo han recolocado: por donde pasa deslizándose no ha estado)
    out.salto = Math.hypot(D[0] - A[0], D[2] - A[2]) > 130 * span + 3;
    return out;
  }

  // para la pantalla de la sala
  vista() {
    const yo = this.yo, host = this.partida ? this.partida.anfitrionId : null;
    const js = [];
    if (this.partida) js.push({ id: yo, nombre: this.perfil.nombre, coche: this.perfil.coche, color: this.perfil.color, listo: this.perfil.listo, anfitrion: yo === host, yo: true });
    for (const j of this.jugadores.values()) js.push({ id: j.id, nombre: j.nombre, coche: j.coche, color: j.color, listo: j.listo, anfitrion: j.id === host, yo: false });
    return { estado: this.estado, codigo: this.codigo, jugadores: js, circuito: this.config.circuito, vueltas: this.config.vueltas, anfitrion: this.anfitrion, mensaje: this.mensaje || (this.config.fase === 'carrera' && this.fase === 'sala' ? 'Hay una carrera en marcha: entrarás en la siguiente' : '') };
  }
}
