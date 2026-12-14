#!/usr/bin/env bash
# Trae el mapa de Gavá City (../GavaNite) a este proyecto: el motor del mundo (src/core, src/world, src/render),
# three.js (vendor/) y los datos del mapa (assets/map sin la ortofoto de 10 cm, assets/models, assets/landmarks).
# El juego de carreras vive en src/game, src/ui, src/net y src/main.js: este script no los toca.
#   bash tools/sync_mapa.sh [ruta de GavaNite]
# La ortofoto de 10 cm (assets/map/ortho_hi, 1,8 GB) no se copia: en local la sirve tools/dev_server.mjs desde
# GavaNite y publicado se lee de https://gavacity.torrecillas.cat (src/game/config.js, ORTHO_BASE).
set -euo pipefail
AQUI="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
MAPA="${1:-$AQUI/../GavaNite}"
[ -f "$MAPA/src/world/terrain.js" ] || { echo "No encuentro Gavá City en $MAPA" >&2; exit 1; }
copia() { mkdir -p "$2"; rsync -a --delete --no-perms --no-owner --no-group "${@:3}" "$1/" "$2/"; }
copia "$MAPA/src/core" "$AQUI/src/core"
copia "$MAPA/src/world" "$AQUI/src/world"
copia "$MAPA/src/render" "$AQUI/src/render"
copia "$MAPA/vendor" "$AQUI/vendor"
copia "$MAPA/assets/map" "$AQUI/assets/map" --exclude 'ortho_hi/' --exclude 'omarks.det.bin.gz'
copia "$MAPA/assets/models" "$AQUI/assets/models" --exclude 'racecars*.glb'
copia "$MAPA/assets/landmarks" "$AQUI/assets/landmarks"
mkdir -p "$AQUI/assets/map/ortho_hi"
cp "$MAPA/assets/map/ortho_hi/index.json" "$AQUI/assets/map/ortho_hi/index.json"
V="$(git -C "$MAPA" -c safe.directory='*' rev-parse --short HEAD 2>/dev/null || echo desconocida)"
printf 'Mapa de Gavá City (altorrecillas/gavacity) en la versión %s, copiado el %s.\n' "$V" "$(date +%d/%m/%Y)" > "$AQUI/MAPA_VERSION.txt"
cat "$AQUI/MAPA_VERSION.txt"
