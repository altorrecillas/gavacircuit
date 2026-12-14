// Calles cerradas al tráfico: quita de los paquetes del mapa los coches aparcados y los contenedores que estorban
// en las pistas (la lista `despeje` de cada pista, de tools/circuitos/construye.mjs). Hay que llamarlo antes de
// extraer las colisiones y de crear los coches y el mobiliario del mapa.
export function despejar(cpack, ppack, puntos) {
  const cells = new Map();
  for (const p of puntos) { const k = Math.round(p[0]) + ':' + Math.round(p[1]); (cells.get(k) || cells.set(k, []).get(k)).push(p); }
  const hit = (x, z) => {
    const cx = Math.round(x), cz = Math.round(z);
    for (let i = cx - 1; i <= cx + 1; i++) for (let j = cz - 1; j <= cz + 1; j++) {
      const l = cells.get(i + ':' + j);
      if (l) for (const p of l) if (Math.abs(p[0] - x) < 0.2 && Math.abs(p[1] - z) < 0.2) return true;
    }
    return false;
  };
  const filter = (pack, name, keep) => {
    const st = pack.meta.stride, D = pack.arrays[name], F = pack.arrays.chunkFirst, C = pack.arrays.chunkCount;
    const out = new Float32Array(D.length);
    let n = 0;
    for (let c = 0; c < F.length; c++) {
      const f = F[c], cnt = C[c];
      F[c] = n; let k = 0;
      for (let i = f; i < f + cnt; i++) { if (!keep(D, i * st)) continue; out.set(D.subarray(i * st, i * st + st), n * st); n++; k++; }
      C[c] = k;
    }
    pack.arrays[name] = out.slice(0, n * st);
    return D.length / st - n;
  };
  const cars = filter(cpack, 'cars', (D, o) => !hit(D[o], D[o + 1]));
  const cont = ppack.meta.types.indexOf('container');
  const props = filter(ppack, 'props', (D, o) => (D[o + 3] | 0) !== cont || !hit(D[o], D[o + 1]));
  return { cars, props };
}
