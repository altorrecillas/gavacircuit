// La cuenta en línea: el nombre del piloto, que es de una sola cuenta, y los aparatos en los que se usa.
//   cuenta.pon(nombre)        pide ese nombre al servidor (con una pausa: se llama a cada letra)
//   cuenta.escribiendo(si)    se entra o se sale del campo del nombre: hasta que se sale no se pide nada
//   cuenta.repasa()           al abrir el juego: el nombre que se puso sin conexión, o el que se ha puesto en otro aparato
//   cuenta.codigo()           un código para usar esta cuenta en otro aparato
//   cuenta.mira(codigo)       de quién es un código; cuenta.une(codigo): pasa este aparato a esa cuenta
//   cuenta.sal()              este aparato deja la cuenta o, desde el que la creó, la dejan todos los demás
//   cuenta.trae(circuitos)    las mejores vueltas de la cuenta que se hicieron en otro aparato pasan a ser récords de este
//   cuenta.estado             '' · 'mirando' · 'tuyo' · 'ocupado' · 'mal' · 'sinred'
// El nombre que se ve en este aparato es el de los ajustes; este módulo los lleva a la par con el servidor. Sin nombre no
// se manda nada: quien no lo ha puesto sale como «Piloto 3F2A» (game/envios.js).
const CLAVE = 'gavacircuit.cuenta';
const limpio = (v) => String(v || '').replace(/\s+/g, ' ').trim();

export class Cuenta {
  constructor({ api, settings, records, ghostStore }) {
    this.api = api; this.settings = settings; this.records = records; this.ghosts = ghostStore;
    // nombre: el último que confirmó el servidor · visible: como sale en las tablas · ocupado: el que se pidió y es de otra
    // cuenta · titular: si este aparato es el que la creó · enviado: el último que se pidió sin saber qué contestó el servidor
    this.d = { enviado: '', nombre: '', visible: '', ocupado: '', aparatos: 1, tiempos: 0, titular: true };
    try { this.d = { ...this.d, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') }; } catch (_) {}
    this.estado = this.ocupado ? 'ocupado' : this.d.nombre && this.d.nombre === this.pedido ? 'tuyo' : '';
    this.detalle = ''; this.turno = 0; this.reloj = 0; this.oyentes = new Set();
  }
  on(f) { this.oyentes.add(f); return () => this.oyentes.delete(f); }
  _guarda(d) { Object.assign(this.d, d); try { localStorage.setItem(CLAVE, JSON.stringify(this.d)); } catch (_) {} }
  _pasa(estado, detalle = '') { this.estado = estado; this.detalle = detalle; for (const f of this.oyentes) try { f(this); } catch (e) { console.error(e); } }

  get pedido() { return limpio(this.settings.get('nombre')); }
  // ¿el nombre que hay puesto aquí es de otra cuenta?
  get ocupado() { return !!this.d.ocupado && this.d.ocupado === this.pedido; }
  avisado() { this._guarda({ avisado: this.pedido }); }
  // con el que sale en las tablas y se entra en una sala: el de los ajustes o, si es de otro, el que tenía la cuenta
  visible(serie) { return this.ocupado ? this.d.visible || serie : this.pedido || 'Piloto'; }

  pon(nombre) {
    clearTimeout(this.reloj); this.turno++;                    // (lo que estuviera en camino ya no es lo que pone)
    if (limpio(nombre).length < 2) { this._pasa(''); return; }
    if (limpio(nombre) === this.d.nombre && !this.d.enviado) { this._guarda({ ocupado: '' }); this._pasa('tuyo'); return; }
    if (this.editando) { this._pasa(''); return; }
    this._pasa('mirando');
    this.reloj = setTimeout(() => this.repasa(), 900);
  }

  // Un nombre a medio escribir no se pide: de camino a «Anabel» la cuenta pasaría a llamarse «Anab» y soltaría el suyo.
  escribiendo(si) {
    if (this.editando === si) return;
    this.editando = si;
    if (si) return;
    const n = this.pedido;
    if (n.length >= 2 && (n !== this.d.nombre || this.d.enviado)) { this._pasa('mirando'); this.repasa(); } else this._pasa(this.estado, this.detalle);
  }

  async repasa() {
    clearTimeout(this.reloj);
    if (this.editando) return null;
    const quiere = this.pedido, mi = ++this.turno;
    // (con uno enviado del que no se supo nada, el servidor puede tener puesto ese: se pide otra vez el que se quiere)
    const nuevo = quiere.length >= 2 && (quiere !== this.d.nombre || !!this.d.enviado);
    if (nuevo) this._guarda({ enviado: quiere });
    const r = await this.api.cuenta(nuevo ? { nombre: quiere } : {});
    if (nuevo) {
      if (!r || !(r.ok || r.cuenta)) this._guarda({ enviado: quiere });
      else if (this.d.enviado === quiere) this._guarda({ enviado: '' });
    }
    if (mi !== this.turno) {
      // Mientras tanto se ha escrito otro. Si este se lo ha quedado, el servidor ya lo tiene puesto: se apunta, y si al
      // final se ha vuelto al de antes hay que pedirlo otra vez.
      if (r && r.ok && nuevo) { this._guarda({ nombre: r.nombre || '', visible: r.visible }); if (this.pedido !== this.d.nombre) this.pon(this.pedido); }
      return r;
    }
    if (!r) { this._pasa(quiere.length >= 2 ? 'sinred' : ''); return null; }
    if (r.cuenta) this._ficha(r.cuenta);                       // (también cuando dice que no: cómo sigue la cuenta)
    if (r.ok && !r.nombre && quiere.length >= 2) {             // era de la cuenta y ya no está en ella: a ver si está libre
      this._ficha(r);
      if (!nuevo) return this.repasa();
    }
    if (r.ok) this._confirma(r);
    else if (r.error === 'nombre_ocupado') { this._guarda({ ocupado: quiere }); this._pasa('ocupado'); }
    else this._pasa(r.estado === 429 ? 'sinred' : 'mal', r.error === 'nombre_no_permitido' ? 'Ese nombre no se puede usar' : r.estado === 422 ? 'Ese nombre no vale: de 2 a 16 letras' : '');
    return r;
  }
  // lo que dice el servidor: su nombre manda (puede haberse cambiado en otro aparato, o haberle quitado un signo)
  _ficha(f) {
    if (this.d.titular === false && f.titular !== false) this._deja();
    this._guarda({ nombre: f.nombre || '', visible: f.visible, aparatos: f.aparatos, tiempos: f.tiempos, titular: f.titular !== false });
  }
  // Al dejar una cuenta, los récords de aquí se quedan, pero sus tiempos son de ella: con `aparte` (game/settings.js) no se
  // mandan como si fueran de la nueva, y sus vueltas salen en la clasificación aunque no mejoren esos récords.
  _deja() {
    for (const [k, r] of Object.entries(this.records.all())) if (!r.aparte) this.records.set(...k.split('|'), { ...r, aparte: true });
  }
  _confirma(f) {
    this._ficha(f); this._guarda({ ocupado: '' });
    if (f.nombre && f.nombre !== this.settings.get('nombre')) this.settings.set('nombre', f.nombre);
    // La identidad solo está en este navegador: si se borra por falta de sitio, el nombre se queda sin dueño.
    if (f.nombre) try { navigator.storage?.persist?.().catch(() => {}); } catch (_) {}
    this._pasa(f.nombre ? 'tuyo' : '');
  }
  // lo que contesta al enviar una vuelta (game/envios.js): estrena el nombre, si nadie lo tenía
  vuelta(r, pedido) {
    if (!r || !r.aceptado || !r.nombre) return;
    if (r.nombreOcupado) { this._guarda({ ocupado: pedido, visible: r.nombre }); this._pasa('ocupado'); }
    else if (r.nombre === pedido && this.d.nombre !== pedido) { this._guarda({ nombre: pedido, visible: pedido, ocupado: '' }); this._pasa('tuyo'); }
  }

  codigo() { return this.api.codigoCuenta(); }
  // (misma_cuenta: ya se había unido y se perdió la respuesta, o es un código de este mismo aparato)
  _ya(r) { if (r && r.error === 'misma_cuenta' && r.cuenta) { this.turno++; clearTimeout(this.reloj); this._confirma(r.cuenta); } return r; }
  async mira(codigo) { return this._ya(await this.api.unirCuenta(codigo)); }
  async une(codigo) {
    clearTimeout(this.reloj); this.turno++;
    const r = await this.api.unirCuenta(codigo, true);
    // (un aparato que no creó la cuenta en la que estaba se va solo: los tiempos se quedan allí)
    if (this.d.titular === false && (!r || r.ok)) this._deja();
    if (r && r.ok) this._confirma(r.cuenta);
    return this._ya(r);
  }
  // El que se va se queda sin nombre (el de la cuenta es de ella); al que la creó no le cambia nada suyo.
  async sal() {
    clearTimeout(this.reloj); this.turno++;
    const r = await this.api.salirCuenta();
    if (r && r.ok) { if (!r.nombre && !this.d.titular) this.settings.set('nombre', ''); this._confirma(r); }
    return r;
  }

  // Los tiempos de la cuenta hechos en otro aparato, que aquí mejoren lo que hay: el récord y su vuelta grabada, para que
  // «Tu récord» y «Tu fantasma» sean los mismos en todos. De uno en uno. Devuelve cuántos ha traído.
  async trae(resumen) {
    if (this._trayendo || !resumen || !resumen.circuitos) return 0;
    this._trayendo = true;
    let n = 0;
    try {
      for (const { circuito, tuyo } of resumen.circuitos) {
        const mio = this.records.best(circuito);
        if (!tuyo || (mio && mio.ms <= tuyo.ms)) continue;
        const c = await this.api.cerca(circuito, undefined, 0), fila = c && c.tiempos && c.tiempos.find((t) => t.id === c.tuyo);
        if (!fila) break;                                      // sin conexión: la próxima vez
        const bytes = await this.api.fantasma(fila.id);
        if (!bytes) continue;
        const ahora = this.records.get(circuito, fila.coche);  // (puede haberse corrido mientras llegaba)
        if (ahora && ahora.ms <= fila.ms) continue;
        const fecha = Date.parse(fila.fecha) || Date.now();
        await this.ghosts.put(circuito, fila.coche, bytes, { ms: fila.ms, fecha });
        const ya = this.records.get(circuito, fila.coche);     // (o mientras se guardaba)
        if (ya && ya.ms <= fila.ms) continue;
        this.records.set(circuito, fila.coche, { ms: fila.ms, sectores: fila.sectores, fecha });
        n++;
      }
    } finally { this._trayendo = false; }
    return n;
  }
}
