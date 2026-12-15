// Sonido de Gava Circuit · las grabaciones (assets/audio): motores de verdad, derrapes, golpes y cristales.
//
// Las hace tools/audio/construye.py a partir de grabaciones libres (README.md, «Sonidos»). Se piden después del primer
// gesto del usuario (audio.js), de una en una y sin bloquear nada: primero el coche que se conduce, luego los efectos y
// luego los demás coches. Mientras no están —o si no se pueden bajar, el navegador no sabe decodificar FLAC o no tiene
// AudioWorklet— suena la síntesis de siempre: cada voz pregunta (bancoListo, efecto) y toma la grabación cuando la hay.
import { NOMBRE_GRANO, procesadorGrano } from './granoWorklet.js';

const BASE = new URL('../../../assets/audio/', import.meta.url).href;
const estado = new WeakMap();                                // contexto → { promesa, bancos, efectos, nodos, prisa }
const de = (ctx) => { let e = estado.get(ctx); if (!e) estado.set(ctx, e = { promesa: null, bancos: {}, efectos: {}, nodos: [], prisa: null }); return e; };

// ¿están ya en este contexto las dos tiradas (carga y retención) de este coche?
export const bancoListo = (ctx, coche) => { const e = estado.get(ctx); return !!(e && e.bancos[coche]); };
// una grabación suelta: { buf, g, bucle: [desde, hasta] s | undefined }; null si aún no está
export const efecto = (ctx, nombre) => { const e = estado.get(ctx); return (e && e.efectos[nombre]) || null; };
// el coche que se va a conducir: que sea el siguiente en cargarse
export const correPrisa = (ctx, coche) => { de(ctx).prisa = coche; };

// decodeAudioData, también en los Safari que solo lo tienen con funciones de aviso
const decodifica = (ctx, datos) => new Promise((si, no) => {
  const p = ctx.decodeAudioData(datos, si, no);
  if (p && p.then) p.then(si, no);
});
const respira = () => new Promise((r) => setTimeout(r, 0));

// Carga todo en el contexto, una sola vez. Resuelve en true si al final hay motores grabados; nunca rechaza.
export function cargaMuestras(ctx) {
  const e = de(ctx);
  if (!e.promesa) e.promesa = carga(ctx, e).catch(() => false);
  return e.promesa;
}
async function carga(ctx, e) {
  const trae = async (f) => { const r = await fetch(BASE + f); if (!r.ok) throw new Error(f + ': ' + r.status); return r; };
  const J = await (await trae('sonidos.json')).json();
  const hayGrano = await procesador(ctx);
  const suena = async (f) => decodifica(ctx, await (await trae(f + '.flac')).arrayBuffer());
  const faltan = hayGrano ? Object.keys(J.motores) : [];
  let efectos = false;
  const banco = async (coche) => {
    const capas = [];
    for (const n of ['carga', 'retencion']) {
      const m = J.motores[coche][n], b = await suena(`${coche}_${n}`), x = b.getChannelData(0), d = new Int16Array(x.length + 4);
      for (let i = 0; i < x.length; i++) d[i] = x[i] * 32767;
      // dónde empieza cada ciclo: en el fichero van en cuartos de muestra y a su frecuencia; aquí, a la del contexto
      const pos = new Float32Array(m.ciclos.length), k = b.sampleRate / m.sr / 4;
      for (let i = 0, a = 0; i < pos.length; i++) { a += m.ciclos[i]; pos[i] = a * k; }
      capas.push({ d, pos, k: m.g, sr: b.sampleRate });
      await respira();
    }
    // el banco entra en el hilo de audio con un nodo mudo que no se conecta a nada: así vale igual sin conexión
    e.nodos.push(new AudioWorkletNode(ctx, NOMBRE_GRANO, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: { mudo: true, bancos: { [coche]: capas } } }));
    e.bancos[coche] = true;
  };
  const sueltos = async () => {
    for (const n in J.efectos) {
      try { e.efectos[n] = { ...J.efectos[n], buf: await suena(n) }; } catch (_) { /* ese se queda en síntesis */ }
    }
  };
  let alguno = false;
  while (faltan.length || !efectos) {
    const i = e.prisa ? faltan.indexOf(e.prisa) : -1;
    if (i < 0 && !efectos) { efectos = true; await sueltos(); continue; }
    const c = faltan.splice(Math.max(0, i), 1)[0];
    try { await banco(c); alguno = true; } catch (err) { if (err && err.name === 'EncodingError' && !alguno) { faltan.length = 0; } }
    await respira();
  }
  return alguno;
}
// el procesador que recorre las grabaciones por vueltas (granoWorklet.js), cargado como texto igual que el otro
async function procesador(ctx) {
  const w = ctx && ctx.audioWorklet;
  if (!w || typeof w.addModule !== 'function' || typeof AudioWorkletNode === 'undefined' || typeof Blob === 'undefined') return false;
  const codigo = `(${procesadorGrano.toString()})(${JSON.stringify(NOMBRE_GRANO)});\n`;
  let url = null;
  try { url = URL.createObjectURL(new Blob([codigo], { type: 'text/javascript' })); await w.addModule(url); return true; } catch (_) {
    try { await w.addModule('data:text/javascript;charset=utf-8,' + encodeURIComponent(codigo)); return true; } catch (e2) { return false; }
  } finally { if (url) { try { URL.revokeObjectURL(url); } catch (_) {} } }
}
// Un nodo que toca el motor grabado de `coche` (null si no se puede). def: { ret, tubo, cola, pet } de motor.js;
// barato: la versión de los rivales (interpolación sencilla y sin estampidos)
export function nodoGrano(ctx, coche, def, barato = false) {
  if (!bancoListo(ctx, coche)) return null;
  try {
    return new AudioWorkletNode(ctx, NOMBRE_GRANO, { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [1],
      processorOptions: { coche, def, barato, semilla: barato ? 1 + Math.floor(Math.random() * 4e9) : 0 } });
  } catch (_) { return null; }
}
