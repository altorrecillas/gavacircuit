// Servidor local para desarrollar Gava Circuit: sirve esta carpeta y, además, la ortofoto de 10 cm del mapa
// (assets/map/ortho_hi, 1,8 GB) directamente desde la carpeta de Gavá City, que no se copia aquí.
//   node tools/dev_server.mjs [puerto = 8140] [ruta de GavaNite = ../GavaNite]
// Sin caché (los módulos cambian mientras se trabaja) y con CORS abierto.
import http from 'http';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +(process.argv[2] || 8140);
const MAPA = path.resolve(process.argv[3] || path.join(ROOT, '..', 'GavaNite'));
const ORTHO = '/assets/map/ortho_hi/';
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.webp': 'image/webp', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.glb': 'model/gltf-binary', '.gz': 'application/octet-stream',
  '.bin': 'application/octet-stream', '.wasm': 'application/wasm', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json',
  '.mp4': 'video/mp4', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8', '.md': 'text/plain; charset=utf-8',
};

http.createServer((req, res) => {
  let p;
  try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch (e) { res.writeHead(400).end(); return; }
  let file;
  if (p.startsWith(ORTHO) && !fs.existsSync(path.join(ROOT, p))) file = path.join(MAPA, 'assets/map/ortho_hi', p.slice(ORTHO.length));
  else file = path.join(ROOT, p);
  const base = file.startsWith(MAPA) ? MAPA : ROOT;
  if (!path.resolve(file).startsWith(base)) { res.writeHead(403).end(); return; }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) { file = path.join(file, 'index.html'); try { st = fs.statSync(file); } catch (e) { err = e; } }
    if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }).end('404'); return; }
    const head = {
      'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Content-Length': st.size,
      'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'Cross-Origin-Resource-Policy': 'cross-origin',
    };
    res.writeHead(200, head);
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
}).listen(PORT, '127.0.0.1', () => console.log(`Gava Circuit en http://127.0.0.1:${PORT}/  (ortofoto desde ${MAPA})`));
