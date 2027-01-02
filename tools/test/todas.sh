#!/usr/bin/env bash
# Gava Circuit · todas las pruebas, una detrás de otra, con prioridad baja y el cerrojo de las pruebas con navegador
# (para no pisarse con otras pruebas que estén en marcha). Cada una deja su registro en tools/test/registros/ y al
# final sale un resumen: «bien» si la prueba acabó sin error, «FALLA» si no (con las últimas líneas de su registro).
#   bash tools/test/todas.sh            todas (unas dos horas con la gráfica por software)
#   bash tools/test/todas.sh rapidas    solo las de lógica (sin navegador) y las de siempre: flujo, móvil, negro, pwa, sonido
#   SOLO="danos clima" bash tools/test/todas.sh      solo esas
# Necesita el servidor de desarrollo del juego en el puerto 8140 (y el de Gavá City en el 8151 para la del tráfico).
cd "$(dirname "$0")/../.." || exit 1
LOG=tools/test/registros; mkdir -p "$LOG"
CERROJO=/tmp/claude-1000/gc-pruebas.lock; mkdir -p "$(dirname "$CERROJO")"
GAVANITE=/media/alejandro/WDBLACK4T/GavaNite
HOOK="--import ./tools/test/three-hook.mjs"
declare -a NOMBRES=() ESTADOS=() TIEMPOS=()

# nombre, tipo (logica|navegador), orden
prueba() {
  local nombre=$1 tipo=$2; shift 2
  if [ -n "$SOLO" ] && [[ " $SOLO " != *" $nombre "* ]]; then return; fi
  if [ "$MODO" = rapidas ] && [ "$tipo" = navegador ] && [[ " flujo movil deslizar negro pwa actualiza audio_motores " != *" $nombre "* ]]; then return; fi
  local t0=$SECONDS
  printf '%-22s ' "$nombre"
  if [ "$tipo" = navegador ]; then
    timeout 3600 flock "$CERROJO" nice -n 15 env -u SOLO "$@" > "$LOG/$nombre.log" 2>&1
  else
    timeout 3600 nice -n 15 env -u SOLO "$@" > "$LOG/$nombre.log" 2>&1
  fi
  local r=$? s=bien
  # (algunas pruebas no cambian el código de salida: también cuenta un «FALLA» o «N fallos» en su registro, o errores
  # de consola que no sean cero)
  if [ $r -ne 0 ] || grep -q '^FALLA\|^ *FALLA \|^[1-9][0-9]* fallos\|^errores: [1-9]\|^errores de consola: [1-9]' "$LOG/$nombre.log"; then s=FALLA; fi
  NOMBRES+=("$nombre"); ESTADOS+=("$s"); TIEMPOS+=($((SECONDS - t0)))
  printf '%-6s %4d s\n' "$s" $((SECONDS - t0))
}

MODO=$1
echo "Gava Circuit · pruebas ($(date '+%d/%m/%Y %H:%M'))"
# sin navegador
prueba fisica        logica    node $HOOK tools/test/fisica.mjs
prueba derrape       logica    node $HOOK tools/test/derrape.mjs
prueba giro          logica    CHIVATO=1 node $HOOK tools/test/giro.mjs
prueba rompibles     logica    node $HOOK tools/test/rompibles.mjs
prueba vale          logica    node $HOOK tools/test/vale.mjs todos 8
prueba vuelta        logica    node $HOOK tools/test/vuelta.mjs cantintorer todos
prueba atascos       logica    node $HOOK tools/test/atascos.mjs todos
prueba vallas        logica    node $HOOK tools/test/vallas.mjs todos
prueba modos_logica  logica    node $HOOK tools/test/modos_logica.mjs
prueba libre_logica  logica    node $HOOK tools/test/libre_logica.mjs
prueba perfil_log    logica    node tools/test/perfil.mjs logica
prueba campeon_log   logica    node tools/test/campeonato.mjs logica
prueba dificultad   logica    node $HOOK tools/test/dificultad.mjs comprueba
prueba resol_logica logica    node tools/test/resolucion_logica.mjs
prueba zonas         logica    node tools/test/zonas.mjs
prueba modelos       logica    node $HOOK tools/test/modelos.mjs
prueba pwa_comprueba logica    node tools/pwa/construye.mjs --comprueba
# con navegador: las de siempre
prueba flujo         navegador node tools/test/flujo.mjs
prueba movil         navegador PANTALLAS=1 node tools/test/movil.mjs movil
prueba deslizar      navegador node tools/test/deslizar.mjs movil
prueba negro         navegador node tools/test/negro.mjs medium
prueba tope_fps      navegador node tools/test/tope_fps.mjs low
prueba resolucion   navegador node tools/test/resolucion.mjs
prueba resol_ocupada navegador node tools/test/resolucion_ocupada.mjs
prueba calidad_pausa navegador node tools/test/calidad_pausa.mjs
prueba negros navegador node tools/test/negros.mjs
prueba pwa           navegador node tools/test/pwa.mjs
prueba actualiza     navegador node tools/test/actualiza.mjs
prueba audio_motores navegador SOLO= node tools/test/audio_motores.mjs
# con navegador: cada parte
prueba ayudas        navegador node tools/test/ayudas.mjs
prueba luna          navegador node tools/test/luna.mjs
prueba minimapa      navegador CIRCUITO=cantintorer node tools/test/minimapa.mjs
prueba vista         navegador node tools/test/vista.mjs
prueba repeticion    navegador CIRCUITO=cantintorer node tools/test/repeticion.mjs
prueba viento        navegador node tools/test/viento.mjs medium
prueba flechas       navegador CIRCUITO=centre Q=high node tools/test/flechas.mjs
prueba danos         navegador node tools/test/danos.mjs
prueba brillo        navegador node tools/test/brillo.mjs
prueba rompibles_j   navegador node tools/test/rompibles_juego.mjs medium
prueba clima         navegador node tools/test/clima.mjs
prueba clima_movil   navegador MOVIL=1 CIRCUITOS=cantintorer node tools/test/clima.mjs
prueba circuitos     navegador node tools/test/circuitos.mjs
prueba circuitos_mv  navegador node tools/test/circuitos.mjs 844 390 movil
prueba circuitos_bajo navegador node tools/test/circuitos.mjs 844 340 movil
prueba perfil        navegador node tools/test/perfil.mjs
prueba campeonato    navegador node tools/test/campeonato.mjs
prueba modos         navegador node tools/test/modos.mjs
prueba libre         navegador node tools/test/libre.mjs
prueba libre_movil   navegador MOVIL=1 node tools/test/libre.mjs
prueba capturas      navegador node tools/ui_capturas.mjs --base=http://127.0.0.1:8140
# (clasif, rival y cuentas necesitan además el servidor LOCAL de clasificaciones en el 8788: npm --prefix server run dev)
if curl -s -o /dev/null http://127.0.0.1:8788/api/salud; then
  prueba clasif navegador node tools/test/clasif.mjs
  prueba rival  navegador CIRCUITO=bobiles node tools/test/rival.mjs
  prueba cuentas navegador node tools/test/cuentas.mjs
fi
# (online, el servidor de salas LOCAL en el 8787: en servidor-multijugador, wrangler dev --port 8787)
if curl -s -o /dev/null http://127.0.0.1:8787/; then
  prueba online navegador node tools/test/online.mjs bobiles 1
fi
prueba trafico_mapa  navegador node "$GAVANITE/tools/review/trafico/trafico.mjs" "$GAVANITE/tools/review/trafico/capturas"

echo
mal=0
for i in "${!NOMBRES[@]}"; do
  if [ "${ESTADOS[$i]}" != bien ]; then
    mal=$((mal + 1)); echo "── ${NOMBRES[$i]} (FALLA): últimas líneas de $LOG/${NOMBRES[$i]}.log"
    tail -8 "$LOG/${NOMBRES[$i]}.log" | sed 's/^/   /'
  fi
done
echo "${#NOMBRES[@]} pruebas, $mal con fallos"
[ $mal -eq 0 ]
