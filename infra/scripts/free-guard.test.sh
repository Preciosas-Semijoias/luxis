#!/usr/bin/env bash
# Testa free-guard.sh com planos mínimos de exemplo.
set -uo pipefail

dir="$(cd "$(dirname "$0")" && pwd)"
guard="$dir/free-guard.sh"
falhas=0

esperar() {
  local nome="$1" esperado="$2" arquivo="$3"
  "$guard" "$dir/testdata/$arquivo" >/dev/null 2>&1
  local rc=$?
  if [[ $rc -eq $esperado ]]; then
    echo "ok   - $nome (exit $rc)"
  else
    echo "FAIL - $nome (esperado $esperado, obtido $rc)"
    falhas=$((falhas + 1))
  fi
}

esperar "plano permitido passa" 0 permitido.json
esperar "aws_db_instance em create falha" 1 proibido-rds.json
esperar "aws_lb em delete passa" 0 delete-lb.json

exit $((falhas > 0 ? 1 : 0))
