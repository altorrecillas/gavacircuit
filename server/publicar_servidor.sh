#!/usr/bin/env bash
# ------------------------------------------------------------------------------------------------------------
#  PUBLICAR EL SERVIDOR DE «GAVÁ CIRCUIT» EN CLOUDFLARE (clasificaciones mundiales y fantasmas)
#
#  Hace, en orden y preguntando antes de tocar tu cuenta:
#    1. instala Wrangler si falta y pasa las pruebas en local;
#    2. comprueba que Wrangler tiene tu sesión de Cloudflare (si no, abre el navegador para iniciarla);
#    3. busca la base de datos D1 «gavacircuit» en tu cuenta y, si no está, la crea (en Europa occidental);
#    4. pone su id en wrangler.jsonc;
#    5. crea o pone al día sus tablas (migrations/);
#    6. publica el Worker «gavacircuit»;
#    7. comprueba que responde y que el juego apunta a esa dirección.
#  Se puede repetir: la segunda vez reutiliza la base de datos y solo aplica lo que falte.
#
#  Uso:   bash server/publicar_servidor.sh             (desde la carpeta del juego o desde server/)
#         bash server/publicar_servidor.sh --prueba    (solo lo local: instalar, pruebas y tablas locales)
#         bash server/publicar_servidor.sh --sin-pruebas
#
#  Plan gratuito de Cloudflare: no hace falta tarjeta; si se pasa un límite, deja de responder hasta el día
#  siguiente y no se cobra nada (README.md de esta carpeta).
# ------------------------------------------------------------------------------------------------------------
set -Eeuo pipefail

AQUI="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"     # server/
JUEGO="$(cd "$AQUI/.." && pwd)"
NOMBRE_BD="gavacircuit"
PRUEBA=0; PRUEBAS=1
for a in "$@"; do
  case "$a" in
    --prueba) PRUEBA=1 ;;
    --sin-pruebas) PRUEBAS=0 ;;
    *) printf 'Opción desconocida: %s\n' "$a" >&2; exit 2 ;;
  esac
done

info()  { printf '\033[1;36m» %s\033[0m\n' "$*" >&2; }
ok()    { printf '\033[1;32m✔ %s\033[0m\n' "$*" >&2; }
aviso() { printf '\033[1;33m! %b\033[0m\n' "$*" >&2; }
salir() { printf '\033[1;31m✘ %b\033[0m\n' "$*" >&2; exit 3; }
trap 'rc=$?; [ "$rc" != 3 ] && printf "\033[1;31m✘ Algo ha fallado (línea %s). Revisa el mensaje de arriba.\033[0m\n" "$LINENO" >&2; exit "$rc"' ERR
si() {          # si "pregunta" → 0 si responde que sí (Intro = sí; sin terminal, siempre no)
  local r; read -r -p "$1 [S/n] " r </dev/tty 2>/dev/null || r="n"
  case "${r,,}" in ""|s|si|sí|y|yes) return 0 ;; *) return 1 ;; esac
}

cd "$AQUI"
W=(node node_modules/wrangler/bin/wrangler.js)
export WRANGLER_HIDE_BANNER=true WRANGLER_SEND_METRICS=false     # sin anuncios ni estadísticas de uso

# ------------------------------------------------------------------ 1. local
command -v node >/dev/null || salir "Falta Node.js (https://nodejs.org)."
if [ ! -f node_modules/wrangler/bin/wrangler.js ]; then
  info "Instalando Wrangler (solo la primera vez)…"
  npm install --no-bin-links          # --no-bin-links: el disco es exFAT
fi
ok "Wrangler $("${W[@]}" --version 2>/dev/null | tail -1)"
[ -f "$JUEGO/src/game/data/circuitos.json" ] || salir "No encuentro ../src/game/data/circuitos.json (los circuitos del juego)."
if [ $PRUEBAS = 1 ]; then
  info "Pasando las pruebas en local (unos 15 s)…"
  npm test >/tmp/gavacircuit-pruebas.log 2>&1 || { tail -30 /tmp/gavacircuit-pruebas.log >&2; salir "Las pruebas fallan: no se publica. Registro completo en /tmp/gavacircuit-pruebas.log"; }
  ok "Pruebas: $(grep -Eo '^ℹ pass [0-9]+' /tmp/gavacircuit-pruebas.log | grep -Eo '[0-9]+') bien, 0 mal"
fi
if [ $PRUEBA = 1 ]; then
  info "Tablas en la base de datos local (.wrangler/state)…"
  CI=1 "${W[@]}" d1 migrations apply DB --local >/dev/null
  ok "Todo listo en local. Para publicar: bash server/publicar_servidor.sh"
  exit 0
fi

# ------------------------------------------------------------------ 2. sesión de Cloudflare
info "Comprobando tu sesión de Cloudflare…"
# (a un fichero y luego se mira: con «whoami | tee | grep -q», grep corta en cuanto encuentra la línea, tee acaba en error y,
# con pipefail, parecía que no había sesión)
"${W[@]}" whoami >/tmp/gavacircuit-cuenta.log 2>&1 || true
if ! grep -qiE 'associated with the email|You are logged in' /tmp/gavacircuit-cuenta.log; then
  aviso "Wrangler no tiene sesión iniciada: se abrirá el navegador para autorizarlo en tu cuenta."
  "${W[@]}" login
  "${W[@]}" whoami >/tmp/gavacircuit-cuenta.log 2>&1 || salir "No se ha podido iniciar sesión."
fi
grep -iE 'email|Account Name|│' /tmp/gavacircuit-cuenta.log | sed 's/^/   /' >&2 || true
si "¿Publicar el servidor en esta cuenta?" || salir "Cancelado: no se ha tocado nada."

# ------------------------------------------------------------------ 3-4. base de datos D1
idDe() { "${W[@]}" d1 list --json 2>/dev/null | node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    try { const i = s.indexOf("["), l = JSON.parse(s.slice(i)); const b = l.find((x) => x.name === process.argv[1]); if (b) console.log(b.uuid || b.id || ""); } catch (_) {}
  });' "$NOMBRE_BD"; }
ID="$(idDe)"
if [ -z "$ID" ]; then
  info "Creando la base de datos D1 «$NOMBRE_BD» en Europa occidental…"
  cp wrangler.jsonc /tmp/gavacircuit-wrangler.jsonc        # (por si Wrangler intenta tocar la configuración)
  "${W[@]}" d1 create "$NOMBRE_BD" --location weur </dev/null | tee /tmp/gavacircuit-d1.log >&2 || true
  cp /tmp/gavacircuit-wrangler.jsonc wrangler.jsonc
  ID="$(idDe)"
  [ -n "$ID" ] || ID="$(grep -Eo '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}' /tmp/gavacircuit-d1.log | head -1 || true)"
  [ -n "$ID" ] || salir "No se ha podido crear la base de datos (mensaje arriba)."
  ok "Base de datos creada: $ID"
else
  ok "La base de datos «$NOMBRE_BD» ya existe: $ID"
fi
if ! grep -q "\"database_id\": \"$ID\"" wrangler.jsonc; then
  sed -i -E "s/(\"database_id\": *\")[^\"]*\"/\1$ID\"/" wrangler.jsonc
  grep -q "\"database_id\": \"$ID\"" wrangler.jsonc || salir "No he podido poner el id en wrangler.jsonc: ponlo a mano en \"database_id\"."
  ok "Id puesto en wrangler.jsonc (súbelo con el juego para que quede guardado)"
fi

# ------------------------------------------------------------------ 5. tablas
info "Creando o poniendo al día las tablas…"
CI=1 "${W[@]}" d1 migrations apply "$NOMBRE_BD" --remote 2>&1 | grep -vE '^\s*$' | tail -8 >&2
ok "Tablas al día"

# ------------------------------------------------------------------ 6. publicar
info "Publicando el Worker «gavacircuit»…"
"${W[@]}" deploy 2>&1 | tee /tmp/gavacircuit-deploy.log | grep -vE '^\s*$' | tail -12 >&2
URL="$(grep -Eo 'https://[a-z0-9.-]+\.workers\.dev' /tmp/gavacircuit-deploy.log | head -1 || true)"
[ -n "$URL" ] || salir "No veo la dirección del Worker en la salida de «deploy» (arriba)."

# ------------------------------------------------------------------ 7. comprobar
info "Comprobando $URL/api/salud…"
R=""
for _ in $(seq 1 12); do R="$(curl -s -m 10 "$URL/api/salud" || true)"; case "$R" in *'"ok":true'*) break ;; esac; sleep 5; done
case "$R" in *'"ok":true'*) ok "Responde: $R" ;; *) salir "El servidor no responde todavía ($R). Prueba en un minuto: curl $URL/api/salud" ;; esac

EN_JUEGO="$(grep -Eo "https://[a-z0-9.-]+\.workers\.dev" "$JUEGO/src/game/config.js" | head -1 || true)"
if [ "$EN_JUEGO" = "$URL" ]; then
  ok "El juego ya apunta a $URL: las clasificaciones funcionan en cuanto esté subido."
else
  aviso "El juego apunta a ${EN_JUEGO:-(nada)} y el servidor está en $URL."
  if si "¿Cambio la dirección en src/game/config.js y src/net/api.js?"; then
    sed -i "s#${EN_JUEGO:-https://gavacircuit.servidor-multijugador.workers.dev}#$URL#g" "$JUEGO/src/game/config.js" "$JUEGO/src/net/api.js"
    ( cd "$JUEGO" && node tools/pwa/construye.mjs >/dev/null )
    ok "Cambiado (y sw.js regenerado). Sube el juego: bash subir_a_github.sh"
  fi
fi
ok "Servidor publicado: $URL"
