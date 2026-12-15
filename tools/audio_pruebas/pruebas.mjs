// Pruebas de sonido de Gava Circuit: renderiza con OfflineAudioContext en Chromium sin cabeza y mide (nadie escucha).
//   node tools/audio_pruebas/pruebas.mjs [prueba ...] [--puerto=8143] [--sin-wav] [--navegador=firefox]
// Pruebas: barrido fundamental brillo chirrido mezcla nodos musica planificador fundidos efectos doppler estados vuelta
//          vivo nitro pasada textura coste compat      (pasada admite --coche=<id> y --sufijo=_antes para el nombre del WAV)
// Sin argumentos, todas. Arranca tools/dev_server.mjs en el puerto dado si no hay nada escuchando y lo para al acabar.
// Con --navegador=firefox solo corren compat y vivo (Firefox no tiene OfflineAudioContext.suspend, que es con lo que
// las demás pruebas simulan los fotogramas). Para WebKit (el motor de Safari), tools/audio_pruebas/webkit.py.
// Deja muestras para escuchar en tools/audio_pruebas/wav/ y devuelve código 1 si alguna comprobación falla.
// Los navegadores se lanzan mudos: la prueba «vivo» usa un AudioContext de verdad, pero no suena por los altavoces.
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';

const AQUI = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(AQUI, '../..');
const args = process.argv.slice(2), opc = Object.fromEntries(args.filter((a) => a.startsWith('--')).map((a) => a.slice(2).split('=')));
const cuales = args.filter((a) => !a.startsWith('--'));
const PUERTO = +(opc.puerto || 8143), WAV = path.join(AQUI, 'wav');
const FIREFOX = opc.navegador === 'firefox';
const quiere = (n) => (FIREFOX ? ['compat', 'vivo'].includes(n) : true) && (!cuales.length || cuales.includes(n));

const responde = () => new Promise((ok) => { const r = http.get(`http://127.0.0.1:${PUERTO}/tools/audio_pruebas/pagina.html`, (res) => { res.resume(); ok(res.statusCode === 200); }); r.on('error', () => ok(false)); r.setTimeout(1500, () => { r.destroy(); ok(false); }); });
let servidor = null;
if (!(await responde())) {
  servidor = spawn(process.execPath, [path.join(ROOT, 'tools/dev_server.mjs'), String(PUERTO)], { stdio: 'ignore' });
  for (let i = 0; i < 40 && !(await responde()); i++) await new Promise((r) => setTimeout(r, 150));
}
const require = createRequire(path.join(ROOT, '../GavaNite/tools/review/shot/x.js'));
const puppeteer = require('puppeteer-core');
const browser = FIREFOX
  ? await puppeteer.launch({ browser: 'firefox', executablePath: '/usr/bin/firefox', headless: true, protocolTimeout: 600000, extraPrefsFirefox: { 'media.autoplay.default': 0, 'media.autoplay.blocking_policy': 0, 'media.autoplay.block-webaudio': false, 'media.volume_scale': '0.0' } })
  : await puppeteer.launch({ executablePath: '/usr/bin/chromium', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'], protocolTimeout: 600000 });
let fallos = 0;
const resumen = {};
try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => { console.log('ERROR en la página:', e.message); fallos++; });
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${m.type()}]`, m.text()); });
  const trozos = new Map();
  await page.exposeFunction('__guarda', (nombre, sr, canales, b64, k, partes) => {
    if (opc['sin-wav'] !== undefined) return;
    const lista = trozos.get(nombre) || []; lista[k] = Buffer.from(b64, 'base64'); trozos.set(nombre, lista);
    if (k < partes - 1) return;
    const pcm = Buffer.concat(lista), cab = Buffer.alloc(44); trozos.delete(nombre);
    cab.write('RIFF', 0); cab.writeUInt32LE(36 + pcm.length, 4); cab.write('WAVEfmt ', 8); cab.writeUInt32LE(16, 16); cab.writeUInt16LE(1, 20); cab.writeUInt16LE(canales, 22);
    cab.writeUInt32LE(sr, 24); cab.writeUInt32LE(sr * canales * 2, 28); cab.writeUInt16LE(canales * 2, 32); cab.writeUInt16LE(16, 34); cab.write('data', 36); cab.writeUInt32LE(pcm.length, 40);
    fs.mkdirSync(WAV, { recursive: true }); fs.writeFileSync(path.join(WAV, nombre), Buffer.concat([cab, pcm]));
  });
  await page.goto(`http://127.0.0.1:${PUERTO}/tools/audio_pruebas/pagina.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.listo === true', { timeout: 20000 });
  const P = (n, ...a) => page.evaluate((n, a) => window.P[n](...a), n, a);
  const mira = (ok, texto) => { if (!ok) fallos++; console.log(`   ${ok ? 'bien' : 'MAL '}  ${texto}`); };
  const sano = (r, n) => mira(r.nan === 0 && r.pico < 1, `${n}: sin NaN (${r.nan}) y pico ${r.pico} < 1`);
  const tipos = await P('tipos');

  if (quiere('barrido')) {
    console.log('\n== Motor: de ralentí a la línea roja, corte y retención (dBFS eficaces)');
    resumen.barrido = {};
    for (const t of tipos) {
      const r = resumen.barrido[t] = await P('barrido', t);
      console.log(`  ${t.padEnd(7)} ralentí ${r.ralenti}  medio ${r.medio}  arriba ${r.arriba}  corte ${r.corte}  retención ${r.retencion}  | pico ${r.pico}`);
      sano(r, t);
      mira(r.arriba > r.ralenti + 3, `${t}: arriba suena más que al ralentí (${(r.arriba - r.ralenti).toFixed(1)} dB)`);
      mira(r.retencion < r.arriba - 3, `${t}: en retención baja (${(r.retencion - r.arriba).toFixed(1)} dB)`);
    }
  }
  if (quiere('fundamental')) {
    console.log('\n== Motor: el tono sigue a las vueltas (energía del espectro en múltiplos de rpm/120)');
    resumen.fundamental = {};
    for (const t of tipos) {
      const r = resumen.fundamental[t] = await P('fundamental', t);
      for (const m of r) {
        console.log(`  ${t.padEnd(7)} ${String(m.rpm).padStart(5)} rpm  explosiones ${m.explosiones} Hz → medido ${m.fMedida} Hz (${m.dbExplosiones} dB)  | energía en armónicos de rpm/120: ${m.enArmonicos} (con +6 %: ${m.enArmonicosMal})  | pico mayor: ${m.mayor} Hz, armónico ${m.ordenMayor}`);
        // (el motor por explosiones deja a propósito algo de energía entre armónicos: es su aspereza. Con la tabla de
        // ondas de antes casi todo caía en el peine, y el umbral era 0,85; lo que importa es que no caiga en el de otro régimen)
        // (un motor grabado lleva más soplido entre armónicos que uno sintetizado: de 0,7 para arriba)
        mira(m.enArmonicos >= 0.68 && m.enArmonicosMal <= 0.1, `${t} a ${m.rpm}: la energía está en los armónicos del ciclo y no en los de otro régimen`);
        mira(m.fMedida !== null && Math.abs(m.fMedida / m.explosiones - 1) < 0.01 && m.dbExplosiones > -22, `${t} a ${m.rpm}: armónico de las explosiones presente (error ${m.fMedida ? ((m.fMedida / m.explosiones - 1) * 100).toFixed(2) : '?'} %)`);
      }
    }
  }
  if (quiere('brillo')) {
    console.log('\n== Motor: brillo (centroide) y nivel con gas y sin gas; niveles entre coches');
    resumen.brillo = {};
    const arriba = [], medio = [];
    for (const t of tipos) {
      const r = resumen.brillo[t] = await P('brillo', t);
      console.log(`  ${t.padEnd(7)} ${r.rpm} rpm  con gas ${r.conGas.rms} dB / ${r.conGas.centroide} Hz   sin gas ${r.sinGas.rms} dB / ${r.sinGas.centroide} Hz   | al 90 %: ${r.alto.rms} dB / ${r.alto.centroide} Hz   ralentí ${r.ralenti.rms} dB / ${r.ralenti.centroide} Hz   | a fondo: pico ${r.conGas.pico}, compresor ${r.conGas.comp} dB, limitador ${r.conGas.lim} dB`);
      mira(r.conGas.centroide > r.sinGas.centroide * 1.3, `${t}: más brillante con gas (×${(r.conGas.centroide / r.sinGas.centroide).toFixed(2)})`);
      mira(r.conGas.rms > r.sinGas.rms + 4, `${t}: más fuerte con gas (+${(r.conGas.rms - r.sinGas.rms).toFixed(1)} dB)`);
      mira(r.conGas.rms > -26 && r.conGas.rms < -9, `${t}: nivel razonable a fondo (${r.conGas.rms} dBFS)`);
      mira(r.ralenti.rms > -40, `${t}: el ralentí se oye (${r.ralenti.rms} dBFS)`);
      arriba.push(r.alto.rms); medio.push(r.conGas.rms);
    }
    const dif = (a) => Math.max(...a) - Math.min(...a);
    mira(dif(medio) < 3 && dif(arriba) < 3, `niveles parecidos entre coches (difieren ${dif(medio).toFixed(1)} dB al 60 % y ${dif(arriba).toFixed(1)} dB al 90 %)`);
  }
  if (quiere('chirrido')) {
    console.log('\n== Neumáticos: el chirrido aparece con derrape y desaparece sin él (energía en 700–4000 Hz)');
    const r = resumen.chirrido = await P('chirrido');
    console.log(`  antes ${r.antes} dB   durante ${r.durante} dB   después ${r.despues} dB   | nivel durante ${r.nivelDurante} dBFS`);
    sano(r, 'chirrido');
    mira(r.durante > r.antes + 12, `aparece (+${(r.durante - r.antes).toFixed(1)} dB)`);
    mira(r.despues < r.antes + 3, `desaparece (queda a ${(r.despues - r.antes).toFixed(1)} dB de como estaba)`);
  }
  if (quiere('mezcla')) {
    console.log('\n== Mezcla: 8 coches + música + derrape + roce + golpes, con todos los volúmenes a tope');
    const r = resumen.mezcla = await P('mezcla');
    console.log(`  pico ${r.pico}   eficaz ${r.rms} dBFS   muestras por encima de 0,9: ${(r.alto * 100).toFixed(3)} %   | compresor ${r.comp} dB (máx. ${r.compMax}), limitador ${r.lim} dB (máx. ${r.limMax})`);
    sano(r, 'mezcla');
    mira(r.alto < 0.01, 'el techo casi no trabaja (menos del 1 % de las muestras por encima de 0,9)');
  }
  if (quiere('nodos')) {
    console.log('\n== Rendimiento: un minuto a 60 fotogramas/s con 8 coches');
    const r = resumen.nodos = await P('nodos');
    console.log(`  ${r.cuadros} fotogramas   nodos creados tras el arranque: ${r.nodosCreados}   órdenes a parámetros por fotograma: ${r.ordenesPorCuadro}   render: ${r.msRender} ms (${r.tiempoReal} × tiempo real)`);
    sano(r, 'un minuto');
    mira(r.nodosCreados === 0, 'frame() no crea nodos');
    mira(r.tiempoReal < 0.5, 'se renderiza bastante más deprisa que el tiempo real');
  }
  if (quiere('musica')) {
    console.log('\n== Música: nivel, equilibrio y tempo (con la música al máximo)');
    resumen.musica = {};
    for (const [n, dur, bpm] of [['menu', 118, 116], ['resultado', 60, 92], ['carrera', 60, 132]]) {
      const r = resumen.musica[n] = await P('musica', n, dur, bpm, true);
      console.log(`  ${n.padEnd(9)} pico ${r.pico}  eficaz ${r.rms} dBFS  | graves ${r.graves} medios ${r.medios} agudos ${r.agudos} dB  | ${r.golpes} ataques en graves, tempo medido ${r.bpmMedido} (pedido ${bpm})  | compresor ${r.comp} dB, limitador ${r.lim} dB`);
      sano(r, n);
      mira(r.rms > -24 && r.rms < -9, `${n}: nivel razonable (${r.rms} dBFS con la música al máximo)`);
      mira(r.medios > -9 && r.agudos > -24 && r.graves > -8, `${n}: ni solo graves ni sin ellos`);
      mira(r.golpes > 20 && Math.abs(r.bpmMedido - bpm) < 0.15, `${n}: el tempo medido es el pedido (${bpm} pulsos por minuto)`);
    }
  }
  if (quiere('planificador')) {
    console.log('\n== Música: el planificador no depende de cada cuánto se le llame');
    const r = resumen.planificador = await P('planificador');
    console.log(`  diferencia máxima entre dos renders con ritmos de llamada distintos: ${r.difMax}`);
    mira(r.difMax < 1e-3, `sale lo mismo (la diferencia, ${(20 * Math.log10(r.difMax + 1e-12)).toFixed(0)} dB, es redondeo del navegador; una nota fuera de sitio daría del orden de −20 dB)`);
  }
  if (quiere('fundidos')) {
    console.log('\n== Música: cambio de pieza y parada');
    const r = resumen.fundidos = await P('fundidos');
    console.log(`  menú ${r.menu} dB → cruce ${r.cruce} dB → resultado ${r.resultado} dB → tras quitarla ${r.final} dB   | mayor salto entre muestras ${r.saltoMax}`);
    sano(r, 'fundidos');
    mira(r.cruce > r.menu - 14 && r.resultado > -40 && r.final < -70, 'funde de una a otra y se calla al quitarla');
  }
  if (quiere('efectos')) {
    console.log('\n== Sonidos sueltos (interfaz, semáforo, avisos, golpes)');
    const r = resumen.efectos = await P('efectos');
    for (const [n, m] of Object.entries(r)) {
      console.log(`  ${n.padEnd(26)} pico ${String(m.pico).padEnd(6)} eficaz ${String(m.rms).padStart(6)} dB  dura ${m.dura} s`);
      if (!(m.nan === 0 && m.pico < 1 && m.pico > 0.01 && m.dura > 0.02 && m.dura < 2.3)) mira(false, `${n}: suena, no recorta y se acaba`);
    }
    const g = (n) => r[n].pico;
    mira(Object.keys(r).filter((n) => n.startsWith('golpe') && n.endsWith('12 m/s')).every((n) => g(n) > g(n.replace('12 m/s', '3 m/s')) * 1.3), 'los golpes fuertes suenan más que los flojos');
    mira(true, `${Object.keys(r).length} sonidos comprobados`);
  }
  if (quiere('doppler')) {
    console.log('\n== Rivales: Doppler, paneo y distancia (pasada a 40 m/s)');
    const r = resumen.doppler = await P('doppler');
    console.log(`  al llegar ${r.fLlega} Hz (esperado ${r.esperadoLlega})   al irse ${r.fSeVa} Hz (esperado ${r.esperadoSeVa})   | izq−der: ${r.izqMenosDerAlLlegar} dB → ${r.izqMenosDerAlIrse} dB   | lejos ${r.lejos} dB, cerca ${r.cerca} dB`);
    sano(r, 'pasada');
    mira(Math.abs(r.fLlega / r.esperadoLlega - 1) < 0.015 && Math.abs(r.fSeVa / r.esperadoSeVa - 1) < 0.015, 'el tono sube al acercarse y baja al alejarse lo que toca');
    mira(r.izqMenosDerAlLlegar > 3 && r.izqMenosDerAlIrse < -3, 'pasa de la izquierda a la derecha');
    mira(r.cerca > r.lejos + 12, `cerca suena más que lejos (+${(r.cerca - r.lejos).toFixed(1)} dB)`);
  }
  if (quiere('estados')) {
    console.log('\n== Apagado, silencio, pausa y volúmenes en vivo');
    const r = resumen.estados = await P('estados');
    console.log(`  coches fuera de la lista: ${r.apagado.antes} → ${r.apagado.a02s} (a 0,2 s) → ${r.apagado.despues} dB`);
    console.log(`  silencio(): ${r.silencio.antes} → ${r.silencio.despues} dB   | sin llamar a frame(): ${r.sinFrame.antes} → ${r.sinFrame.despues} dB`);
    console.log(`  pausa: ${r.pausa.antes} → ${r.pausa.enPausa} → ${r.pausa.despues} dB, brillo ${r.pausa.brilloAntes} → ${r.pausa.brilloEnPausa} Hz`);
    console.log(`  pausa sin llamar a frame(): ${r.pausaSinFrame.antes} → ${r.pausaSinFrame.enPausa} → ${r.pausaSinFrame.despues} dB; y de la pausa al menú: ${r.pausaSinFrame.alMenu} dB`);
    console.log(`  volMotor 0,8 → 0,2: ${r.volumen.a08} → ${r.volumen.a02} dB   | volGeneral 0: ${r.generalACero} dB`);
    mira(r.apagado.despues < -70 && r.apagado.a02s < r.apagado.antes - 15, 'los coches que dejan de venir se apagan con un fundido corto');
    mira(r.silencio.despues < -70 && r.sinFrame.despues < -70, 'silencio() calla, y sin frame() no se queda nada sonando');
    mira(r.pausa.enPausa < r.pausa.antes - 8 && r.pausa.brilloEnPausa < r.pausa.brilloAntes * 0.6 && Math.abs(r.pausa.despues - r.pausa.antes) < 1.5, 'la pausa atenúa y apaga, y al volver queda como estaba');
    mira(r.pausaSinFrame.enPausa < r.pausaSinFrame.antes - 8 && r.pausaSinFrame.enPausa > -45 && Math.abs(r.pausaSinFrame.despues - r.pausaSinFrame.antes) < 1.5 && r.pausaSinFrame.alMenu < -70, 'en pausa sin frame() los coches siguen de fondo; al volver, como estaban; y si se sale al menú, se callan');
    mira(r.volumen.a02 < r.volumen.a08 - 8 && r.generalACero < -90, 'los volúmenes de los ajustes actúan en vivo');
  }
  if (quiere('vuelta')) {
    console.log('\n== Una vuelta de mentira con de todo (muestra para escuchar)');
    resumen.vuelta = {};
    for (const t of cuales.includes('vuelta') && opc.coche ? [opc.coche] : ['garraf', 'rambla']) {
      const r = resumen.vuelta[t] = await P('vuelta', t);
      console.log(`  ${t}: pico ${r.pico}  eficaz ${r.rms} dBFS  por encima de 0,9: ${(r.alto * 100).toFixed(3)} %  | compresor ${r.comp} dB (máx. ${r.compMax}), limitador ${r.lim} dB (máx. ${r.limMax})`);
      sano(r, `vuelta ${t}`);
    }
  }
  if (quiere('vivo')) {
    console.log('\n== En vivo (AudioContext de verdad, sin altavoces): nada falla antes de unlock() y después corre');
    const r = resumen.vivo = await P('enVivo');
    console.log(`  estado ${r.estado}  ${r.sr} Hz  latencia base ${r.latencia}  pico en el analizador ${r.picoAnalizador}  (${r.cuadros} fotogramas)  fallos: ${r.fallos.length ? r.fallos.join(' | ') : 'ninguno'}`);
    mira(r.ok && r.fallos.length === 0, 'ninguna llamada lanza errores, ni antes ni después de unlock()');
    mira(r.estado === 'running' && r.picoAnalizador > 0.01, 'el contexto corre y sale señal');
  }
  if (quiere('nitro')) {
    console.log('\n== Nitro');
    const r = resumen.nitro = await P('nitro');
    console.log(`  jugador: agudos (5–10 kHz) +${r.agudosDb} dB, graves (35–130 Hz) +${r.gravesDb} dB, nivel total +${r.nivelDb} dB, brillo del motor ${r.brilloMotor[0]} → ${r.brilloMotor[1]} Hz   | entra en ${r.subeMs} ms, sale en ${r.bajaMs} ms, después queda a ${r.despuesDb} dB de como estaba`);
    console.log(`  rival: agudos +${r.rivalAgudosDb} dB, derecha − izquierda ${r.rivalDerMenosIzq} dB, nivel ${r.rivalNivel} dBFS   | sin el campo frente a nitro 0: diferencia ${r.sinCampoIgualQueCero}   | pico ${r.pico}, compresor ${r.comp} dB, limitador ${r.lim} dB`);
    sano(r, 'nitro');
    // (el motor grabado ya trae agudos: el soplido asoma menos dB que sobre el sintetizado, con el doble de nivel)
    mira(r.agudosDb > 6 && r.gravesDb > 3 && r.brilloMotor[1] > r.brilloMotor[0] * 1.08, 'con nitro: soplido agudo, capa grave y motor más abierto');
    mira(r.subeMs !== null && r.subeMs <= 90 && r.bajaMs !== null && r.bajaMs <= 320 && Math.abs(r.despuesDb) < 1.5, 'entra de golpe (≤ 90 ms), sale en un cuarto de segundo (≤ 320 ms) y no deja rastro');
    mira(r.rivalAgudosDb > 4 && r.rivalDerMenosIzq > 3, 'el nitro de un rival se oye, por su lado');
    mira(r.sinCampoIgualQueCero < 1e-6, 'si el campo nitro no viene es como si fuera 0');
  }
  if (quiere('pasada')) {
    const suf = opc.sufijo || '';
    console.log(`\n== Pasada del jugador, solo el motor (WAV: pasada_<coche>${suf}.wav). Niveles en dBFS; bandas en dB respecto al total`);
    resumen['pasada' + suf] = {};
    for (const t of opc.coche ? [opc.coche] : tipos) {
      const r = resumen['pasada' + suf][t] = await P('pasada', t, suf), f = r.fases, a = r.acel;
      console.log(`  ${t.padEnd(7)} ralentí ${f.ralenti}  acelerones ${f.acelerones}  aceleración ${f.aceleracion}  corte ${f.corte}  retención ${f.retencion}  reducción ${f.reduccion}  | pico ${r.pico}  salto ${r.saltoMax} (${r.raros} raros)  | compresor ${r.comp} dB (máx. ${r.compMax}), limitador ${r.lim} (máx. ${r.limMax})`);
      console.log(`  ${''.padEnd(7)} acelerando: <150 Hz ${a.graves}  150–600 ${a.cuerpo}  600–2000 ${a.medios}  2000–6000 ${a.presencia}  >6000 ${a.aire}  | por encima de 300 Hz ${a.sobre300} dBFS  en un móvil ${a.movil} dBFS  centroide ${a.centroide} Hz`);
      sano(r, `pasada ${t}`);
      mira(r.raros === 0, `pasada ${t}: sin chasquidos (segundas diferencias desmedidas: ${r.raros})`);
    }
  }
  if (quiere('textura')) {
    console.log('\n== Textura a régimen fijo (60 % y 90 % de la línea roja, a fondo): armónicos frente a lo que hay entre ellos');
    resumen.textura = {};
    for (const t of tipos) for (const k of [0.6, 0.9]) {
      const r = resumen.textura[t + '@' + k] = await P('textura', t, k);
      console.log(`  ${t.padEnd(7)} ${String(r.rpm).padStart(5)} rpm  armónicos/ruido ${r.armonicosRuido} dB  variación de un ciclo a otro ${r.variacionCiclo} %  | ${r.rms} dBFS  <150 ${r.graves}  150–600 ${r.cuerpo}  600–2000 ${r.medios}  2000–6000 ${r.presencia}  | en un móvil ${r.movil} dBFS  centroide ${r.centroide} Hz`);
      // (los sintetizados pasaban de 8; un motor grabado de verdad, con su aire y su mecánica, ronda los 4 o 6)
      mira(r.armonicosRuido >= 3, `${t} a ${r.rpm} rpm: suena a motor, no a ruido (armónicos ${r.armonicosRuido} dB por encima de lo que hay entre ellos)`);
    }
  }
  if (quiere('coste')) {
    console.log('\n== Coste: 30 s con el jugador y 7 rivales');
    const r = resumen.coste = await P('coste');
    console.log(`  render ${r.ms} ms (${r.tiempoReal} × tiempo real)  pico ${r.pico}  ${r.rms} dBFS`);
    sano(r, 'coste');
  }
  if (quiere('compat')) {
    console.log(`\n== Compatibilidad (${FIREFOX ? 'Firefox' : 'Chromium'}): todo ordenado en el instante 0, sin OfflineAudioContext.suspend`);
    const r = resumen.compat = await P('compat');
    console.log(`  ${r.cosas.ua}`);
    console.log(`  suspend sin conexión: ${r.cosas.suspend}   StereoPanner: ${r.cosas.stereoPanner}   ConstantSource: ${r.cosas.constantSource}   solo con prefijo webkit: ${r.cosas.webkitPrefijo}`);
    console.log(`  mezcla: pico ${r.mezcla.pico}, ${r.mezcla.rms} dBFS   | motor urbano a 4200: ${r.motor.rms} dBFS, explosiones ${r.motor.explosiones} Hz (140), centroide ${r.motor.centroide} Hz   | rival: ${r.rival.rms} dBFS, ${r.rival.centroide} Hz   | música: ${r.musica.rms} dBFS, pico ${r.musica.pico}   | sin StereoPanner: ${r.sinStereoPanner.error || r.sinStereoPanner.rms + ' dBFS'}`);
    for (const k of ['mezcla', 'motor', 'rival', 'musica']) sano(r[k], k);
    mira(r.motor.explosiones !== null && Math.abs(r.motor.explosiones / 140 - 1) < 0.01, 'el motor da el tono que toca');
    mira(r.motor.rms > -22 && r.motor.rms < -10 && r.rival.rms > -40 && r.musica.rms > -35, 'motor, rival y música suenan');
    mira(!r.sinStereoPanner.error && r.sinStereoPanner.nan === 0 && r.sinStereoPanner.rms > -30, 'funciona sin StereoPanner');
  }
  const fich = path.join(AQUI, `ultimo_resultado${FIREFOX ? '_firefox' : ''}.json`);
  let previo = {}; try { previo = JSON.parse(fs.readFileSync(fich, 'utf8')); } catch (_) {}
  fs.writeFileSync(fich, JSON.stringify({ ...previo, ...resumen }, null, 1));
} catch (e) {
  console.log('ERROR:', e); fallos++;
} finally {
  await browser.close();
  if (servidor) servidor.kill();
}
console.log(fallos ? `\n${fallos} comprobaciones MAL` : '\nTodo bien');
process.exit(fallos ? 1 : 0);
