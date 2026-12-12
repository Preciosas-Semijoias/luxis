#!/usr/bin/env bash
# Pré-visualiza a marca da Preciosas Semijoias a partir de um checkout do Luxis.
#
# Copia a árvore de trabalho do Luxis (com o que estiver sem commit) para uma pasta de cache e
# aplica o rebrand NA CÓPIA; o seu checkout nunca é modificado. Dois modos:
#
#   hml (padrão)  Perfil "label": troca só o texto visível (nomes, logo, tema). Painel (3101) e
#                 loja (3102) rodam da cópia contra o backend e o banco de desenvolvimento do
#                 Luxis (http://localhost:3000, o mesmo de `npm run dev:up` / `npm start`).
#   --mock        Rebrand completo (como no PSJ) e painel com API simulada, sem Docker.
#
# Uso (de dentro do checkout do Luxis):
#   bash /caminho/do/psj/preview.sh                 # hml: painel 3101 + loja 3102
#   bash /caminho/do/psj/preview.sh --mock          # painel simulado em 3101
#   bash /caminho/do/psj/preview.sh --port 3200     # painel em 3200, loja em 3201
#   bash /caminho/do/psj/preview.sh --api http://localhost:3000
#   bash /caminho/do/psj/preview.sh --no-run        # só prepara a cópia e imprime o caminho
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SRC="$(pwd -P)"
DEST=""
PORT=3101
API="http://localhost:3000"
MODE=hml
RUN=1

while [ $# -gt 0 ]; do
  case "$1" in
    --src)    SRC="$(cd "$2" && pwd -P)"; shift 2 ;;
    --dest)   DEST="$2"; shift 2 ;;
    --port)   PORT="$2"; shift 2 ;;
    --api)    API="$2"; shift 2 ;;
    --mock)   MODE=mock; shift ;;
    --no-run) RUN=0; shift ;;
    -h|--help) sed -n '2,20p' "$0"; exit 0 ;;
    *) echo "preview: argumento desconhecido: $1 (use --help)" >&2; exit 2 ;;
  esac
done

[ -f "$SRC/frontend/package.json" ] || { echo "preview: $SRC não parece o checkout do Luxis (sem frontend/package.json). Rode de dentro dele ou use --src." >&2; exit 2; }
command -v rsync >/dev/null || { echo "preview: rsync não encontrado." >&2; exit 2; }

[ -n "$DEST" ] || DEST="${XDG_CACHE_HOME:-$HOME/.cache}/psj-preview/$(basename "$SRC")"
mkdir -p "$DEST"
DEST="$(cd "$DEST" && pwd -P)"
case "$DEST/" in "$SRC/"*) echo "preview: o destino não pode ficar dentro da origem." >&2; exit 2 ;; esac
[ "$DEST" != "$SRC" ] || { echo "preview: destino igual à origem." >&2; exit 2; }

echo "preview: copiando $SRC -> $DEST (a primeira vez demora por causa do node_modules)"
# Copia só o que o git versiona (mais o que ainda não foi adicionado, respeitando o .gitignore),
# nunca .claude, .git, .next etc. Os arquivos ignorados que já existem no destino (cache do
# Next, node_modules) ficam intocados. O git do destino só serve para o rebrand listar os arquivos.
rsync -a --delete --exclude='/.git' --exclude='/.claude' --exclude='/.superpowers' \
  --filter=':- .gitignore' "$SRC/" "$DEST/"
# node_modules é ignorado pelo git mas necessário para rodar: copia (incremental) cada um.
for nm in node_modules frontend/node_modules site/node_modules backend/node_modules; do
  [ -d "$SRC/$nm" ] && rsync -a --delete "$SRC/$nm/" "$DEST/$nm/"
done
# Arquivos de ambiente locais (ignorados pelo git) que o dev usa.
for e in frontend/.env.local site/.env.local frontend/.env site/.env; do
  [ -f "$SRC/$e" ] && cp "$SRC/$e" "$DEST/$e"
done
[ -d "$DEST/.git" ] || git -C "$DEST" init -q

if [ "$MODE" = mock ]; then
  bash "$HERE/rebrand.sh" "$DEST"
else
  PSJ_PROFILE=label bash "$HERE/rebrand.sh" "$DEST"
fi

if [ "$RUN" -eq 0 ]; then echo "$DEST"; exit 0; fi

if [ "$MODE" = mock ]; then
  cd "$DEST/frontend"
  echo "preview: painel com a marca da Preciosas Semijoias em http://localhost:$PORT (API simulada)"
  exec npm run dev:mock -- -p "$PORT"
fi

SITE_PORT=$((PORT + 1))
if ! curl -sf -o /dev/null "$API/health"; then
  echo "preview: o backend de desenvolvimento não responde em $API/health." >&2
  echo "         Suba o ambiente do Luxis (npm run dev:up ou npm start) e rode de novo." >&2
  exit 1
fi
echo "preview: painel http://localhost:$PORT e loja http://localhost:$SITE_PORT, com a marca da Preciosas Semijoias,"
echo "         contra o backend/banco de desenvolvimento do Luxis ($API). Ctrl+C encerra os dois."
trap 'kill 0 2>/dev/null || true' EXIT INT TERM
( cd "$DEST/frontend" && NEXT_TELEMETRY_DISABLED=1 NEXT_PUBLIC_API_URL="$API" \
    NEXT_PUBLIC_MOCKS_URL="${NEXT_PUBLIC_MOCKS_URL:-http://localhost:4010}" \
    NEXT_PUBLIC_MAILPIT_URL="${NEXT_PUBLIC_MAILPIT_URL:-http://localhost:8025}" \
    NEXT_PUBLIC_DEV_PASSWORD="${NEXT_PUBLIC_DEV_PASSWORD:-Luxis@2026dev}" \
    npx next dev --turbopack -p "$PORT" -H 0.0.0.0 ) &
( cd "$DEST/site" && NEXT_TELEMETRY_DISABLED=1 BACKEND_URL="$API" \
    NEXT_PUBLIC_SITE_URL="http://localhost:$SITE_PORT" IMAGES_UNOPTIMIZED=true \
    IMAGE_EXTRA_HOSTS=picsum.photos,placehold.co \
    npx next dev --turbopack -p "$SITE_PORT" -H 0.0.0.0 ) &
wait
