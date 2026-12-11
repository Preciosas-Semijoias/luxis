#!/usr/bin/env bash
# Testa a descoberta de workspaces e a execução de psj/checks.sh com npm/npx falsos.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
CK="$HERE/../checks.sh"
REPO="$(cd "$HERE/../.." && pwd)"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
FAIL=0
ok()  { echo "ok   - $1"; }
bad() { echo "FAIL - $1"; FAIL=1; }

# Repo temporário: backend, frontend e um workspace extra por glob (apps/site).
R="$W/repo"; mkdir -p "$R/backend" "$R/frontend" "$R/apps/site" "$R/apps/sem-pkg"
cat > "$R/package.json" <<'EOF'
{ "name": "raiz", "workspaces": ["backend", "frontend", "apps/*"] }
EOF
cat > "$R/backend/package.json" <<'EOF'
{ "name": "backend", "scripts": { "check": "x", "test": "x", "test:unit": "x" } }
EOF
cat > "$R/frontend/package.json" <<'EOF'
{ "name": "frontend", "scripts": { "check": "x", "test": "x" } }
EOF
cat > "$R/apps/site/package.json" <<'EOF'
{ "name": "site", "scripts": { "check": "x", "typecheck": "x", "test": "x" } }
EOF
echo '{}' > "$R/backend/tsconfig.json"; echo '{}' > "$R/frontend/tsconfig.json"

# npm/npx falsos: registram a chamada; falham se bater com FAKE_FAIL.
mkdir -p "$W/bin"
for b in npm npx; do
  cat > "$W/bin/$b" <<EOF
#!/usr/bin/env bash
echo "$b \$* @ \$(pwd)" >> "$W/calls"
[ "$b \$*" = "\${FAKE_FAIL:-}" ] && exit 1
exit 0
EOF
  chmod +x "$W/bin/$b"
done

plan() { (cd "$1" && bash "$CK" --plan) >"$W/plan" 2>&1; }
plan_has() { grep -qF -- "$1" "$W/plan" && ok "plano: $1" || bad "plano sem: $1 :: $(cat "$W/plan")"; }

# 1. descoberta
plan "$R"; RC=$?
[ "$RC" -eq 0 ] && ok "--plan sai com 0" || bad "--plan saiu com $RC: $(cat "$W/plan")"
plan_has $'backend\tlint\tnpm run check -w backend'
plan_has $'backend\ttypecheck\tcd backend && npx tsc --noEmit'
plan_has $'backend\tunit\tnpm run test:unit -w backend'
plan_has $'frontend\ttypecheck\tcd frontend && npx tsc --noEmit'
plan_has $'frontend\tunit\tnpm run test -w frontend'
plan_has $'apps/site\tlint\tnpm run check -w apps/site'
plan_has $'apps/site\ttypecheck\tnpm run typecheck -w apps/site'
plan_has $'apps/site\tunit\tnpm run test -w apps/site'
! grep -q 'sem-pkg' "$W/plan" && ok "diretório sem package.json ignorado" || bad "sem-pkg entrou no plano"

# 2. execução: tudo verde
export CHECKS_SKIP_PSJ_TESTS=1
rm -f "$W/calls"
(cd "$R" && PATH="$W/bin:$PATH" CHECKS_SUMMARY="$W/sum" CHECKS_LOG="$W/log" bash "$CK") >/dev/null 2>&1; RC=$?
[ "$RC" -eq 0 ] && ok "execução verde sai com 0" || bad "execução verde saiu com $RC: $(cat "$W/sum")"
head -1 "$W/calls" | grep -q '^npm ci ' && ok "npm ci primeiro" || bad "npm ci não foi o primeiro: $(head -1 "$W/calls")"
grep -qF "npm run typecheck -w apps/site" "$W/calls" && grep -qF "npx tsc --noEmit @ $R/frontend" "$W/calls" \
  && ok "comandos executados nos workspaces" || bad "chamadas: $(cat "$W/calls")"
[ "$(grep -c '^ok:' "$W/sum")" -eq 10 ] && ok "10 checagens ok (ci + 3x3)" || bad "resumo: $(cat "$W/sum")"

# 3. execução: uma checagem vermelha
(cd "$R" && PATH="$W/bin:$PATH" FAKE_FAIL="npm run test -w apps/site" CHECKS_SUMMARY="$W/sum" CHECKS_LOG="$W/log" bash "$CK") >/dev/null 2>&1; RC=$?
[ "$RC" -ne 0 ] && ok "checagem vermelha sai com erro" || bad "checagem vermelha saiu com 0"
grep -qF "FALHOU: apps/site unit" "$W/sum" && ok "resumo aponta apps/site unit" || bad "resumo: $(cat "$W/sum")"

# 4. npm ci vermelho: nada mais roda além dele
rm -f "$W/calls"
(cd "$R" && PATH="$W/bin:$PATH" FAKE_FAIL="npm ci" CHECKS_SUMMARY="$W/sum" CHECKS_LOG="$W/log" bash "$CK") >/dev/null 2>&1; RC=$?
[ "$RC" -ne 0 ] && [ "$(wc -l < "$W/calls" | tr -d ' ')" -eq 1 ] && ok "npm ci vermelho interrompe" || bad "rc=$RC chamadas: $(cat "$W/calls")"

# 5. workspace sem script de teste nem tsconfig: falha alto (plano e execução)
cat > "$R/apps/site/package.json" <<'EOF'
{ "name": "site", "scripts": { "check": "x" } }
EOF
plan "$R"; RC=$?
[ "$RC" -ne 0 ] && ok "--plan falha com workspace incompleto" || bad "--plan saiu com 0"
grep -qF "FALTA: apps/site unit" "$W/plan" && grep -qF "FALTA: apps/site typecheck" "$W/plan" \
  && ok "--plan aponta o que falta" || bad "plano: $(cat "$W/plan")"
(cd "$R" && PATH="$W/bin:$PATH" CHECKS_SUMMARY="$W/sum" CHECKS_LOG="$W/log" bash "$CK") >/dev/null 2>&1; RC=$?
[ "$RC" -ne 0 ] && grep -qF "FALHOU: apps/site unit" "$W/sum" && ok "execução falha com workspace incompleto" || bad "rc=$RC resumo: $(cat "$W/sum")"

# 5b. pacote fora dos workspaces: falha alto
cat > "$R/apps/site/package.json" <<'EOF2'
{ "name": "site", "scripts": { "check": "x", "typecheck": "x", "test": "x" } }
EOF2
mkdir -p "$R/site"; echo '{ "name": "site-solto" }' > "$R/site/package.json"
mkdir -p "$R/frontend/node_modules/x"; echo '{}' > "$R/frontend/node_modules/x/package.json"
plan "$R"; RC=$?
[ "$RC" -ne 0 ] && grep -qF "FALTA: site fora dos workspaces" "$W/plan" && ok "pacote fora dos workspaces falha" || bad "rc=$RC: $(cat "$W/plan")"
! grep -q node_modules "$W/plan" && ok "node_modules ignorado" || bad "node_modules no plano"
rm -rf "$R/site"
plan "$R"; RC=$?
[ "$RC" -eq 0 ] && ok "sem pacote solto volta a passar" || bad "rc=$RC: $(cat "$W/plan")"

# 6. padrão de workspace não suportado: falha alto
echo '{ "workspaces": ["packages/**"] }' > "$R/package.json"
plan "$R"; RC=$?
[ "$RC" -ne 0 ] && grep -qi "não suportado" "$W/plan" && ok "glob não suportado falha" || bad "rc=$RC: $(cat "$W/plan")"

# 7. o repositório real
plan "$REPO"; RC=$?
[ "$RC" -eq 0 ] && ok "repo real: --plan sai com 0" || bad "repo real: $(cat "$W/plan")"
plan_has $'backend\tunit\tnpm run test:unit -w backend'
plan_has $'frontend\tunit\tnpm run test -w frontend'

[ "$FAIL" -eq 0 ] && echo "TODOS OK" || { echo "HÁ FALHAS"; exit 1; }
