#!/usr/bin/env bash
# Testa psj/rebrand.sh sobre uma cópia temporária de psj/test/fixtures.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RB="$HERE/../rebrand.sh"
T="$(mktemp -d)"; E="$(mktemp -d)"; E1="$E/e1"; E2="$E/e2"; trap 'rm -rf "$T" "$E"' EXIT
cp -R "$HERE/fixtures/." "$T/"
FAIL=0
ok()  { echo "ok   - $1"; }
bad() { echo "FAIL - $1"; FAIL=1; }
has() { grep -qF -- "$2" "$T/$1" && ok "$1 contém: $2" || bad "$1 deveria conter: $2"; }
hasnt() { grep -qF -- "$2" "$T/$1" && bad "$1 não deveria conter: $2" || ok "$1 não contém: $2"; }

PNG_SUM="$(shasum "$T/frontend/public/luxis-light.png" | cut -d' ' -f1)"
snap() { (cd "$T" && find . -type f -print0 | sort -z | xargs -0 shasum); }

bash "$RB" "$T" 2>"$E1"; RC=$?
[ "$RC" -eq 0 ] && ok "rebrand.sh sai com 0" || { bad "rebrand.sh saiu com $RC: $(cat "$E1")"; }

M=frontend/src/messages/pt.json
has $M 'Bem-vinda à Preciosas Semijoias'
has $M 'o sistema recalcula'
has $M 'Preciosas Semijoias: crie sua nova senha'
has $M 'In the system you see'
has $M 'Bem-vindo à Preciosas Semijoias!'
has $M 'ação não é ç'
S=frontend/src/session.ts
has $S 'preciosas_auth_token'
has $S 'a@preciosas.dev'
has $S 'noreply@preciosas.com.br'
has $S 'x@preciosas.local'
has $S 'x@preciosas.test'
has $S 'x@preciosas.com"'
has $S 'Preciosas@2026dev'
has backend/.env.example 'PRECIOSAS_PG_TEST_DB=preciosas_test'
has README.md 'Preciosas-Semijoias/luxis.git'
hasnt README.md 'Gabriel-Aguiar-Reis'
has README.md 'cd luxis'
has README.md '/preciosas-light.png'

# binário intacto e renomeado
[ -f "$T/frontend/public/preciosas-light.png" ] && ok "luxis-light.png renomeado" || bad "luxis-light.png não renomeado"
[ ! -e "$T/frontend/public/luxis-light.png" ] && ok "nome antigo removido" || bad "nome antigo ainda existe"
[ "$(shasum "$T/frontend/public/preciosas-light.png" | cut -d' ' -f1)" = "$PNG_SUM" ] && ok "png idêntico" || bad "png alterado"

# exceções intactas
has docs/superpowers/plan.md 'Luxis fica aqui'
has .github/workflows/ci.yml 'name: Luxis'
has package-lock.json '"luxis"'
has psj/nota.txt 'luxis'

# idempotência
BEFORE="$(snap)"
bash "$RB" "$T" 2>"$E2"; RC2=$?
[ "$RC2" -eq 0 ] && ok "2ª execução sai com 0" || bad "2ª execução saiu com $RC2"
[ "$BEFORE" = "$(snap)" ] && ok "2ª execução sem diferenças" || bad "2ª execução alterou arquivos"

# varredura final: luxis solto em arquivo deve falhar
printf 'Luxisx\n' > "$T/sobra.txt"; sed -i.bak 's/Luxisx/LuXis/' "$T/sobra.txt"; rm -f "$T/sobra.txt.bak"
bash "$RB" "$T" >/dev/null 2>&1 && bad "varredura deveria falhar com LuXis" || ok "varredura falha quando sobra luxis"

[ "$FAIL" -eq 0 ] && echo "TODOS OS TESTES PASSARAM" || { echo "HÁ FALHAS"; exit 1; }
