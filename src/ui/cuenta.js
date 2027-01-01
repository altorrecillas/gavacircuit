// La cuenta en línea: el nombre del piloto (que es de una sola cuenta) y los aparatos en los que se usa (game/cuenta.js).
//   campoNombre(ui)   el campo del nombre con lo que dice el servidor debajo: en Ajustes, En línea y aquí
//   pCuenta           su pantalla: crear un código para otro aparato, o escribir el que ha dado el otro
import { h, cambiar } from './dom.js';
import { icono } from './iconos.js';
import { boton, cabecera, campoTexto, dato } from './piezas.js';

const ESTADO = { mirando: 'Comprobando…', tuyo: 'Es tuyo: nadie más puede usarlo', ocupado: 'Ya es de otra cuenta', sinred: 'Sin conexión: se comprobará más tarde' };
const RE_COD = /[^A-Z0-9-]/g;

// `pinta()` pone al día el estado; cada pantalla que lo usa lo llama desde su `cuenta()` (ui.js)
export function campoNombre(ui, { etiqueta = 'Nombre', nota } = {}) {
  const st = ui.settings, cu = ui.cuenta, est = h('small.cu-est');
  const f = campoTexto({ etiqueta, nota, valor: (st && st.get('nombre')) || '', max: 16, marcador: 'Piloto', patron: /[<>]/g,
    alCambiar: (v) => { ui.ajuste('nombre', v); if (cu) cu.pon(v); } });
  f.classList.add('cu-campo');
  if (cu) { f.entrada.addEventListener('focus', () => cu.escribiendo(true)); f.entrada.addEventListener('blur', () => cu.escribiendo(false)); }
  f.querySelector('.fila-e').appendChild(est);
  f.pinta = () => {
    const e = cu ? cu.estado : '';
    est.textContent = e === 'mal' ? cu.detalle : ESTADO[e] || '';
    est.dataset.e = e;
    // (el servidor puede devolverlo de otra manera, o haberse cambiado en otro aparato; nunca mientras se escribe)
    if (st && document.activeElement !== f.entrada) f.pon(st.get('nombre') || '');
  };
  f.pinta();
  return f;
}

// por qué no ha podido ser, con lo que hay que hacer
const fallo = (r) => (!r ? 'No hay conexión con el servidor. Prueba dentro de un momento.'
  : r.error === 'codigo_invalido' ? 'Ese código no vale o ha caducado. Crea otro en el otro aparato.'
    : r.estado === 429 ? 'Demasiados intentos. Prueba dentro de un rato.' : 'El servidor no lo ha aceptado. Prueba otra vez.');
const otros = (n) => (n === 1 ? 'el otro aparato' : `los otros ${n} aparatos`);

export function pCuenta(ui) {
  const cu = ui.cuenta;
  let codigo = '', dado = null, reloj = 0, ocupada = false;      // dado: { codigo, hasta }, el creado aquí
  const campo = campoNombre(ui, { etiqueta: 'Nombre de piloto' });
  const aviso = h('div.cu-aviso'), datos = h('div.cu-datos'), caja = h('div.cu-codigo'), sale = h('div.cu-salir'), dice = h('p.cu-dice', { role: 'status' });

  const pinta = () => {
    campo.pinta();
    const d = cu.d, ocupado = cu.estado === 'ocupado';
    cambiar(datos, dato('Aparatos', String(d.aparatos || 1)), dato('Circuitos con tiempo en línea', String(d.tiempos || 0)));
    cambiar(aviso, ocupado ? [icono('candado'), h('p', h('b', `«${cu.pedido}» ya es de otra cuenta. `),
      `Mientras tanto sales como «${cu.visible(ui.envios ? ui.envios.nombreDeSerie() : 'Piloto')}». Si es tuya, de otro aparato, crea allí un código y escríbelo aquí. Si no lo es, o ya no tienes aquel aparato, elige otro nombre.`)] : null);
    aviso.classList.toggle('ver', ocupado);
    const n = (d.aparatos || 1) - 1;
    // (sin rehacerlo si no cambia: puede tener el foco)
    const k = n > 0 ? (d.titular ? 'echa' + n : 'sale') : '';
    if (sale.dataset.k !== k) { sale.dataset.k = k; cambiar(sale, k ? boton(d.titular ? (n === 1 ? 'Sacar el otro aparato' : 'Sacar los demás aparatos') : 'Salir de esta cuenta', { ico: 'salir', clase: 'bt-sec', alPulsar: salir, son: 'no' }) : null); }
  };
  const quedan = () => Math.max(0, Math.ceil((dado.hasta - Date.now()) / 1000));
  function pintaCodigo() {
    clearInterval(reloj);
    if (dado && !quedan()) dado = null;
    if (!dado) { cambiar(caja, boton('Crear código', { ico: 'mas', clase: 'bt-pral', alPulsar: crear, son: 'no' })); return; }
    const s = h('span');
    const cuenta = () => { const q = quedan(); if (!q) { pintaCodigo(); return; } s.textContent = `Vale una vez, durante ${Math.floor(q / 60)}:${String(q % 60).padStart(2, '0')}`; };
    cambiar(caja, h('b', dado.codigo), s);
    cuenta(); reloj = setInterval(cuenta, 1000);
  }
  const di = (t, mal) => { dice.textContent = t; dice.classList.toggle('mal', !!mal); if (mal) ui._son('error'); };
  const aqui = () => ui.actual && ui.actual.el === el;
  // de una en una: mientras contesta el servidor, lo demás no hace nada
  const pide = async (f) => { if (ocupada) return undefined; ocupada = true; el.classList.add('espera'); try { return await f(); } finally { ocupada = false; el.classList.remove('espera'); } };

  async function crear() {
    ui._son('ok');
    const r = await pide(() => cu.codigo());
    if (r === undefined || !aqui()) return;
    if (!r || !r.ok) { di(fallo(r), true); return; }
    dado = { codigo: r.codigo, hasta: Date.now() + r.caduca * 1000 };
    di(''); pintaCodigo();
  }
  async function unir() {
    if (codigo.replace(/-/g, '').length !== 8) {
      fCod.classList.remove('mal'); void fCod.offsetWidth; fCod.classList.add('mal');
      di('El código tiene 8 letras y números.', true); return;
    }
    ui._son('ok'); di(''); fCod.classList.remove('mal');
    const c = codigo, r = await pide(() => cu.mira(c));
    if (r === undefined || !aqui()) return;
    if (r && r.error === 'misma_cuenta') { ya(r); return; }
    if (!r || !r.ok) { di(fallo(r), true); return; }
    // (si este aparato solo es uno de los de su cuenta, se va él: los tiempos y los demás aparatos se quedan en ella)
    const a = r.cuenta, b = r.tuya, mas = b.aparatos - 1;
    ui.confirmar({ titulo: `Unir con «${a.visible}»`, si: 'Unir', no: 'Cancelar',
      texto: `Este aparato pasará a usar la cuenta «${a.visible}». ` + (b.titular === false ? `Deja la de «${b.visible}», que se queda como está. `
        : (mas > 0 ? `Con él va${mas > 1 ? 'n' : ''} también ${otros(mas)} de «${b.visible}». ` : '') + (b.tiempos ? `Se juntan los tiempos en línea de las dos (${a.tiempos} y ${b.tiempos}) y en cada circuito queda el mejor. ` : ''))
        + 'El nivel, los logros y las copas siguen siendo los de cada aparato.',
      alSi: () => une(c) });
  }
  const vacia = () => { codigo = ''; fCod.pon(''); };
  const ya = (r) => { vacia(); di(`Este aparato ya es «${r.cuenta.visible}».`); pinta(); };
  function salir() {
    const mio = cu.d.titular, n = (cu.d.aparatos || 1) - 1, nombre = cu.d.visible || cu.pedido;
    ui._son('ok');
    ui.confirmar({ titulo: mio ? 'Sacar de la cuenta' : `Salir de «${nombre}»`, si: mio ? 'Sacar' : 'Salir', no: 'Cancelar',
      texto: mio ? `Solo este aparato seguirá siendo «${nombre}», con los tiempos de todos. ${n === 1 ? 'El otro se queda' : `Los otros ${n} se quedan`} sin nombre en línea; para volver, otro código.`
        : 'Este aparato se queda sin nombre en línea y los tiempos siguen en la cuenta. Los récords de aquí no se borran. Para volver, otro código.',
      alSi: async () => {
        const r = await pide(() => cu.sal());
        if (r === undefined || !aqui()) return;
        if (!r || !r.ok) { di(fallo(r), true); return; }
        dado = null; pintaCodigo(); pinta(); ui.foco(campo, { silencio: true });
        di(mio ? 'Hecho: esta cuenta ya solo se usa aquí.' : 'Hecho: este aparato ya no usa esa cuenta. Ponle otro nombre.');
      } });
  }
  async function une(c) {
    const r = await pide(() => cu.une(c));
    if (r === undefined) return;
    if (r && r.error === 'misma_cuenta') { if (aqui()) ya(r); return; }
    if (!r || !r.ok) { if (aqui()) di(fallo(r), true); return; }
    vacia(); dado = null; pintaCodigo();                      // (el que se hubiera creado aquí era de la cuenta de antes)
    if (aqui()) { di(`Hecho: este aparato ya es «${r.cuenta.visible}».`); pinta(); }
    const n = await cu.trae(await ui.resumen(true));
    if (n && aqui()) di(`Hecho: este aparato ya es «${r.cuenta.visible}». ${n === 1 ? 'Ha llegado 1 récord' : 'Han llegado ' + n + ' récords'} del otro.`);
  }
  const fCod = campoTexto({ etiqueta: 'Código del otro aparato', valor: '', max: 9, marcador: 'K7QM-3XPA', mayus: true, patron: RE_COD, alCambiar: (v) => { codigo = v; }, alIntro: unir });
  fCod.classList.add('cu-cod');

  const el = h('section.p-sel.p-cuenta',
    cabecera(ui, { titulo: 'Cuenta en línea', sub: 'Piloto' }),
    h('div.cu-cuerpo',
      h('div.panel.cu-yo.an', { style: { '--i': 0 } }, h('h3', 'Tu nombre'), campo,
        h('p.cu-nota', 'Con él sales en las clasificaciones y en las salas. Es de una sola cuenta, y puedes usar la misma en el móvil, en la tableta y en el ordenador.'), datos, aviso, sale),
      h('div.cu-ops',
        h('div.panel.cu-op.an', { style: { '--i': 1 } }, h('h3', 'Usar esta cuenta en otro aparato'),
          h('p.cu-nota', 'Crea un código aquí. En el otro aparato, entra en Piloto › Nombre y cuenta y escríbelo.'), caja),
        h('div.panel.cu-op.an', { style: { '--i': 2 } }, h('h3', 'Tengo un código'),
          h('p.cu-nota', 'Este aparato pasará a usar la cuenta del otro, y se juntan los tiempos de los dos.'),
          h('div.cu-unir', fCod, boton('Unir', { ico: 'der', clase: 'bt-pral', alPulsar: unir, son: 'no' }))),
        dice)));
  pintaCodigo();
  return {
    id: 'cuenta', el, velo: 'lleno', ayuda: [['mover', 'Mover'], ['ok', 'Elegir'], ['atras', 'Atrás']],
    cuenta: pinta,
    entrar() { ui.vista({ tipo: 'menu' }); pinta(); pintaCodigo(); cu.repasa(); },
    salir() { clearInterval(reloj); },
    foco: () => (cu.estado === 'ocupado' ? fCod : campo),
  };
}
