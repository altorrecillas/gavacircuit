// Dibuja los iconos de la aplicación (assets/pwa/): el monograma GC con las letras del logotipo (las mismas de
// src/ui/iconos.js: un trazo de ancho constante, como una pista), la G en blanco y la C en ámbar sobre negro carbón
// con un resplandor ámbar, y debajo el piano de una curva (bloques ámbar y blanco, los dos últimos en azul eléctrico). Son dibujos propios: no se descarga nada.
//   node tools/pwa/iconos.mjs
// Salen: icono.svg (pestaña del navegador), icono-192.png e icono-512.png (cualquier uso, esquinas redondeadas),
// icono-mascara-512.png (a sangre, con el dibujo dentro de la zona segura que recortan Android y otros) e
// icono-apple-180.png (iPhone y iPad: cuadrado y sin transparencia).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const SHOT = '/media/alejandro/WDBLACK4T/GavaNite/tools/review/shot/';
const puppeteer = (await import(SHOT + 'node_modules/puppeteer-core/lib/esm/puppeteer/puppeteer-core.js')).default;

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../assets/pwa');
fs.mkdirSync(OUT, { recursive: true });

// letras del logotipo, en una caja de 100 de alto: [ancho, trazo]
const G = [84, 'M75 30V26Q75 9 58 9H26Q9 9 9 26V74Q9 91 26 91H58Q75 91 75 74V52H44'];
const C = [80, 'M71 30V26Q71 9 54 9H26Q9 9 9 26V74Q9 91 26 91H54Q71 91 71 74V70'];
const AMBAR = '#f2b33d', BLANCO = '#f1ede4', ELECTRICO = '#19c8ff';

// esc: tamaño del monograma (1 = 100 px de alto en un lienzo de 512) · radio: esquinas del fondo (0 = a sangre)
function dibujo({ esc = 1.9, radio = 112 } = {}) {
  const sep = 15, ancho = G[0] + sep + C[0], inclina = Math.tan(12 * Math.PI / 180);
  const altoTodo = 100 + 40;                              // letras + piano de pista
  const x0 = 256 - (ancho * esc) / 2 + (inclina * altoTodo * esc) / 2 - (inclina * 40 * esc) / 2, y0 = 256 - (altoTodo * esc) / 2;
  // el piano: bloques inclinados ámbar y blanco, como el bordillo de una curva, con los dos últimos en azul eléctrico
  let piano = '';
  const n = 8, paso = ancho / n;
  for (let i = 0; i < n; i++) piano += `<path d="M${(i * paso + 1.5).toFixed(1)} 122h${(paso - 3).toFixed(1)}v16h-${(paso - 3).toFixed(1)}z" fill="${i >= n - 2 ? ELECTRICO : i % 2 ? BLANCO : AMBAR}"/>`;
  const letras = (extra) => `<path d="${G[1]}" ${extra(BLANCO)}/><path d="${C[1]}" transform="translate(${G[0] + sep} 0)" ${extra(AMBAR)}/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
<defs>
  <linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#262b34"/><stop offset=".5" stop-color="#12151a"/><stop offset="1" stop-color="#06070a"/></linearGradient>
  <radialGradient id="r" cx=".68" cy=".46" r=".5"><stop offset="0" stop-color="${AMBAR}" stop-opacity=".3"/><stop offset=".55" stop-color="${AMBAR}" stop-opacity=".07"/><stop offset="1" stop-color="${AMBAR}" stop-opacity="0"/></radialGradient>
  <linearGradient id="l" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".09"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
  <linearGradient id="b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".28"/><stop offset=".35" stop-color="#fff" stop-opacity=".04"/><stop offset="1" stop-color="#000" stop-opacity=".35"/></linearGradient>
  <filter id="s" x="-20%" y="-20%" width="140%" height="150%"><feGaussianBlur stdDeviation="5"/></filter>
  <clipPath id="c"><rect width="512" height="512" rx="${radio}"/></clipPath>
</defs>
<g clip-path="url(#c)">
  <rect width="512" height="512" fill="url(#f)"/>
  <rect width="512" height="512" fill="url(#r)"/>
  <path d="M-60 512L236 -20H400L104 512Z" fill="url(#l)"/>
  <path d="M250 512L546 -20H600L304 512Z" fill="url(#l)" opacity=".6"/>
  <g transform="translate(${x0.toFixed(1)} ${y0.toFixed(1)}) scale(${esc}) skewX(-12)" fill="none" stroke-linejoin="round" stroke-linecap="butt">
    <g transform="translate(2.5 5)" opacity=".7" filter="url(#s)">${letras(() => 'stroke="#000" stroke-width="20"')}</g>
    ${letras((c) => `stroke="${c}" stroke-width="20"`)}
    ${piano}
  </g>
  ${radio ? `<rect x="3" y="3" width="506" height="506" rx="${radio - 3}" fill="none" stroke="url(#b)" stroke-width="6"/>` : ''}
</g>
</svg>`;
}

const SALIDAS = [
  ['icono-512.png', 512, { esc: 1.9, radio: 112 }, true],
  ['icono-192.png', 192, { esc: 1.9, radio: 112 }, true],
  ['icono-mascara-512.png', 512, { esc: 1.42, radio: 0 }, false],
  ['icono-apple-180.png', 180, { esc: 1.84, radio: 0 }, false],
];
fs.writeFileSync(path.join(OUT, 'icono.svg'), dibujo({ esc: 1.9, radio: 112 }).replace(' width="512" height="512"', ''));
const browser = await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox'] });
const page = await browser.newPage();
for (const [nombre, lado, op, transparente] of SALIDAS) {
  await page.setViewport({ width: lado, height: lado, deviceScaleFactor: 1 });
  await page.setContent(`<body style="margin:0;background:${transparente ? 'transparent' : '#0b0d10'}">${dibujo(op).replace('width="512" height="512"', `width="${lado}" height="${lado}" style="display:block"`)}</body>`);
  await page.screenshot({ path: path.join(OUT, nombre), omitBackground: transparente, clip: { x: 0, y: 0, width: lado, height: lado } });
  console.log(nombre, lado + '×' + lado, (fs.statSync(path.join(OUT, nombre)).size / 1024).toFixed(1) + ' kB');
}
await browser.close();
