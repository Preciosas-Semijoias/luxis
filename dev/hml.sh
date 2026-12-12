#!/usr/bin/env bash
# O sistema com a marca da Preciosas Semijoias, contra o MESMO backend e banco de desenvolvimento.
# O painel sobe em :3101 e a loja em :3102, de uma cópia rebrandada em ~/.cache/psj-preview;
# este checkout não é alterado. Mesmo padrão do dev:
#
#   npm run hml:up      sobe em segundo plano e devolve o terminal (alias: npm run hml)
#   npm run hml:logs    acompanha os logs
#   npm run hml:down    encerra o painel e a loja e também derruba o dev (dev:down)
#   npm run hml:up -- --port 3200   outra porta (painel 3200, loja 3201)
#   bash dev/hml.sh run             em primeiro plano (Ctrl+C encerra)
#
# As ferramentas de rebrand vivem no repositório do PSJ (remoto `semijoias`, pasta psj/). Para
# usar uma cópia local delas (ex.: antes de mergear uma PR): PSJ_DIR=/caminho/do/psj npm run hml:up
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

CACHE="${XDG_CACHE_HOME:-$HOME/.cache}/psj-preview"
LOG="$CACHE/hml.log"
CMD="${1:-up}"
[ $# -gt 0 ] && shift

case "$CMD" in
  down)
    pkill -f 'psj-preview(-tools)?/' 2>/dev/null || true
    for port in 3101 3102 3201 3202; do
      for pid in $(lsof -ti "tcp:$port" -sTCP:LISTEN 2>/dev/null); do
        lsof -p "$pid" -a -d cwd -Fn 2>/dev/null | grep -q 'psj-preview' && kill "$pid" 2>/dev/null || true
      done
    done
    echo "hml: painel e loja encerrados"
    npm run dev:down
    exit 0 ;;
  logs)
    [ -f "$LOG" ] || { echo "hml: ainda não há log (rode npm run hml:up)." >&2; exit 1; }
    exec tail -n 100 -f "$LOG" ;;
  up|run) ;;
  *) echo "uso: dev/hml.sh up|down|logs|run [--port N] [--api URL]" >&2; exit 2 ;;
esac

TOOLS="${PSJ_DIR:-}"
if [ -z "$TOOLS" ]; then
  git remote get-url semijoias >/dev/null 2>&1 || {
    echo "hml: remoto 'semijoias' não configurado. Rode: git remote add semijoias https://github.com/Preciosas-Semijoias/luxis.git" >&2; exit 1; }
  git fetch -q semijoias main
  git cat-file -e semijoias/main:psj/preview.sh 2>/dev/null || {
    echo "hml: semijoias/main ainda não tem psj/preview.sh (PR não mergeada). Use PSJ_DIR=/caminho/do/psj npm run hml:up." >&2; exit 1; }
  TOOLS="${XDG_CACHE_HOME:-$HOME/.cache}/psj-preview-tools"
  rm -rf "$TOOLS" && mkdir -p "$TOOLS"
  git archive semijoias/main psj | tar -x -C "$TOOLS"
  TOOLS="$TOOLS/psj"
fi
[ -f "$TOOLS/preview.sh" ] || { echo "hml: $TOOLS/preview.sh não existe." >&2; exit 1; }

# Backend de desenvolvimento no ar? Se não, sobe o ambiente padrão (precisa do Docker).
if ! curl -sf -o /dev/null http://localhost:3000/health; then
  echo "hml: backend de desenvolvimento fora do ar; rodando npm run dev:up"
  npm run dev:up
fi

if [ "$CMD" = "run" ]; then exec bash "$TOOLS/preview.sh" "$@"; fi

# up: segundo plano, numa sessão própria (sobrevive ao terminal; o hml:down a encerra).
PORT=3101
prev=""
for a in "$@"; do [ "$prev" = "--port" ] && PORT="$a"; prev="$a"; done
if curl -s -o /dev/null "http://localhost:$PORT/"; then
  echo "hml: já está no ar em http://localhost:$PORT (npm run hml:down para encerrar)"
  exit 0
fi
mkdir -p "$CACHE"
: > "$LOG"
nohup perl -MPOSIX -e 'POSIX::setsid(); exec @ARGV' bash "$TOOLS/preview.sh" "$@" > "$LOG" 2>&1 &
echo "hml: preparando a cópia e subindo (a primeira vez leva ~1 min; log: npm run hml:logs)"
for _ in $(seq 1 150); do
  sleep 2
  if curl -s -o /dev/null -w '%{http_code}' "http://localhost:$PORT/pt/login" | grep -q 200; then
    echo "hml: no ar com a marca da Preciosas Semijoias"
    echo "     painel http://localhost:$PORT   loja http://localhost:$((PORT + 1))"
    echo "     npm run hml:logs | npm run hml:down"
    exit 0
  fi
  grep -q '^preview: .*não responde\|^rebrand: FALHOU\|^ERRO' "$LOG" 2>/dev/null && break
done
echo "hml: não subiu a tempo. Últimas linhas do log:" >&2
tail -n 15 "$LOG" >&2
exit 1
