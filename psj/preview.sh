#!/usr/bin/env bash
# Pré-visualiza a marca da Preciosas Semijoias a partir de um checkout do Luxis.
#
# Copia a árvore de trabalho do Luxis (com o que estiver sem commit) para uma pasta de cache,
# aplica o rebrand NA CÓPIA e sobe o painel com a API simulada (sem Docker). O seu checkout
# nunca é modificado. Rode quantas vezes quiser: a cópia é incremental.
#
# Uso (de dentro do checkout do Luxis):
#   bash /caminho/do/psj/preview.sh                 # painel em http://localhost:3101
#   bash /caminho/do/psj/preview.sh --port 3200
#   bash /caminho/do/psj/preview.sh --no-run        # só prepara a cópia e imprime o caminho
#   bash /caminho/do/psj/preview.sh -- sh -c 'cd site && npm run dev'   # outro comando, na raiz da cópia
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
SRC="$(pwd -P)"
DEST=""
PORT=3101
RUN=1

while [ $# -gt 0 ]; do
  case "$1" in
    --src)    SRC="$(cd "$2" && pwd -P)"; shift 2 ;;
    --dest)   DEST="$2"; shift 2 ;;
    --port)   PORT="$2"; shift 2 ;;
    --no-run) RUN=0; shift ;;
    --)       shift; break ;;
    -h|--help) sed -n '2,15p' "$0"; exit 0 ;;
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
[ -d "$DEST/.git" ] || git -C "$DEST" init -q

bash "$HERE/rebrand.sh" "$DEST"

if [ "$RUN" -eq 0 ]; then echo "$DEST"; exit 0; fi

if [ $# -gt 0 ]; then
  cd "$DEST" && exec "$@"
fi
cd "$DEST/frontend"
echo "preview: painel com a marca da Preciosas Semijoias em http://localhost:$PORT (API simulada)"
exec npm run dev:mock -- -p "$PORT"
