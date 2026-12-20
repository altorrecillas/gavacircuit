// Compara dos registros de tools/test/vuelta.mjs (antes y después de un cambio en el mapa, en los circuitos o en el
// piloto automático): por circuito, la mejor vuelta de cada coche, los golpes, los golpes fuertes y el tiempo fuera
// del asfalto, y al final el total. Para decidir con números si un cambio mejora o empeora.
//   node tools/test/compara_vueltas.mjs <antes.log> <despues.log>
import fs from 'node:fs';
const [fa, fb] = process.argv.slice(2);
if (!fa || !fb) { console.log('uso: node tools/test/compara_vueltas.mjs <antes.log> <despues.log>'); process.exit(1); }
const seg = (t) => { const m = /^(\d+):(\d+\.\d+)$/.exec(t); return m ? +m[1] * 60 + +m[2] : NaN; };
const lee = (f) => {
  const out = new Map();
  for (const l of fs.readFileSync(f, 'utf8').split('\n')) {
    const m = /^(ok|FALLA|MAL)\s+(\S+)\s+(\S+)\s+(.*?)· punta .*?golpes (\d+) \((\d+) fuertes\) · fuera del asfalto ([\d.]+) s/.exec(l);
    if (!m) continue;
    const ts = m[4].trim().split(/\s+/).map(seg).filter((x) => x === x);
    out.set(m[2] + ' ' + m[3], { circuito: m[2], ok: m[1] === 'ok', mejor: ts.length ? Math.min(...ts) : NaN, golpes: +m[5], fuertes: +m[6], fuera: +m[7] });
  }
  return out;
};
const A = lee(fa), B = lee(fb);
const por = new Map();
const T = { n: 0, dt: 0, ga: 0, gb: 0, fa: 0, fb: 0, oa: 0, ob: 0, mal: 0 };
for (const [k, b] of B) {
  const a = A.get(k);
  if (!a) continue;
  const c = por.get(b.circuito) || por.set(b.circuito, { n: 0, dt: 0, ga: 0, gb: 0, fa: 0, fb: 0, oa: 0, ob: 0, mal: 0 }).get(b.circuito);
  for (const o of [c, T]) {
    o.n++; if (a.mejor === a.mejor && b.mejor === b.mejor) o.dt += b.mejor - a.mejor;
    o.ga += a.golpes; o.gb += b.golpes; o.fa += a.fuertes; o.fb += b.fuertes; o.oa += a.fuera; o.ob += b.fuera; if (!b.ok) o.mal++;
  }
}
const fila = (n, o) => `${n.padEnd(24)} vuelta ${(o.dt / o.n >= 0 ? '+' : '') + (o.dt / o.n).toFixed(2).padStart(5)} s · golpes ${String(o.ga).padStart(3)} → ${String(o.gb).padStart(3)} · fuertes ${String(o.fa).padStart(2)} → ${String(o.fb).padStart(2)} · fuera del asfalto ${o.oa.toFixed(0).padStart(3)} → ${o.ob.toFixed(0).padStart(3)} s${o.mal ? ' · FALLAN ' + o.mal : ''}`;
for (const [n, o] of por) console.log(fila(n, o));
console.log(fila(`TOTAL (${T.n} comparables)`, T));
for (const k of B.keys()) if (!A.has(k)) console.log('solo en el segundo:', k);
