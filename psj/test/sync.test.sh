#!/usr/bin/env bash
# Testa psj/sync.sh com repositórios git locais temporários (nenhum remoto real).
# "UP" faz o papel do upstream (Luxis); "PSJ" é o espelho com psj/, workflows e a doc da marca.
set -uo pipefail
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PSJ_SRC="$(cd "$HERE/.." && pwd)"
W="$(mktemp -d)"; trap 'rm -rf "$W"' EXIT
UP="$W/up"; PSJ="$W/psj"; OUT="$W/out"
FAIL=0
ok()  { echo "ok   - $1"; }
bad() { echo "FAIL - $1"; FAIL=1; }

export GIT_AUTHOR_NAME=teste GIT_AUTHOR_EMAIL=teste@example.com
export GIT_COMMITTER_NAME=teste GIT_COMMITTER_EMAIL=teste@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1
unset GITHUB_OUTPUT GITHUB_STEP_SUMMARY RUNNER_TEMP

g() { git -C "$1" "${@:2}"; }

# --- upstream: árvore com "Luxis" (fixtures do rebrand, sem psj/) ---
git -c init.defaultBranch=main init -q "$UP"
cp -R "$HERE/fixtures/." "$UP/"
rm -rf "$UP/psj"
printf '.github\nnode_modules\n' > "$UP/.gitignore"
printf 'export const antigo = "Luxis"\n' > "$UP/frontend/src/old.ts"
g "$UP" add -A; g "$UP" add -f .github/workflows/ci.yml
g "$UP" commit -qm "upstream 1"

# --- PSJ: commit inicial com psj/, workflows e doc da marca ---
git -c init.defaultBranch=main init -q "$PSJ"
cp "$UP/.gitignore" "$PSJ/"
mkdir -p "$PSJ/psj" "$PSJ/.github/workflows" "$PSJ/docs/superpowers/specs" "$PSJ/docs/superpowers/plans"
cp -R "$PSJ_SRC/." "$PSJ/psj/"
cp "$UP/.github/workflows/ci.yml" "$PSJ/.github/workflows/ci.yml"
printf 'name: Sync upstream\n' > "$PSJ/.github/workflows/sync-upstream.yml"
printf 'Spec Luxis\n' > "$PSJ/docs/superpowers/specs/2026-12-11-marca-configuravel-design.md"
printf 'Plano Luxis\n' > "$PSJ/docs/superpowers/plans/2026-12-11-marca-configuravel.md"
printf 'só no PSJ\n' > "$PSJ/so-no-psj.txt"
g "$PSJ" add -A; g "$PSJ" add -f .github/workflows
g "$PSJ" commit -qm "psj inicial"

run_sync() { (cd "$PSJ" && UPSTREAM_URL="$UP" GITHUB_OUTPUT="$W/gh_output" GITHUB_STEP_SUMMARY="$W/summary" \
  SYNC_WARNINGS_FILE="$W/warnings.md" bash psj/sync.sh) >"$OUT" 2>&1; }
promote() { g "$PSJ" checkout -q main && g "$PSJ" merge -q --ff-only sync/upstream; }
tree_has() { g "$PSJ" cat-file -e "sync/upstream:$1" 2>/dev/null; }
show() { g "$PSJ" show "sync/upstream:$1"; }
out_has() { grep -qF -- "$1" "$W/gh_output"; }

# (a) primeira sincronização, sem psj/UPSTREAM_SHA
MAIN0="$(g "$PSJ" rev-parse main)"; UP1="$(g "$UP" rev-parse HEAD)"
rm -f "$W/gh_output" "$W/summary"
run_sync; RC=$?
[ "$RC" -eq 0 ] && ok "(a) 1ª sync sai com 0" || bad "(a) 1ª sync saiu com $RC: $(cat "$OUT")"
[ "$(g "$PSJ" rev-parse main)" = "$MAIN0" ] && ok "(a) main local intacto" || bad "(a) main local mudou"
[ "$(g "$PSJ" rev-parse sync/upstream^)" = "$MAIN0" ] && ok "(a) sync/upstream é filho do main" || bad "(a) sync/upstream não descende do main"
[ "$(show psj/UPSTREAM_SHA | tr -d '[:space:]')" = "$UP1" ] && ok "(a) UPSTREAM_SHA registrado" || bad "(a) UPSTREAM_SHA errado"
g "$PSJ" log -1 --format=%s sync/upstream | grep -qF "chore(sync): upstream ${UP1:0:8}" && ok "(a) mensagem do commit" || bad "(a) mensagem: $(g "$PSJ" log -1 --format=%s sync/upstream)"
out_has "changed=true" && out_has "rebrand=ok" && out_has "upstream_sha=$UP1" && out_has "base_sha=$MAIN0" \
  && ok "(a) saídas do GITHUB_OUTPUT" || bad "(a) GITHUB_OUTPUT: $(cat "$W/gh_output" 2>/dev/null)"
out_has "sync_sha=$(g "$PSJ" rev-parse sync/upstream)" && ok "(a) sync_sha = commit criado" || bad "(a) sync_sha ausente/errado: $(cat "$W/gh_output" 2>/dev/null)"
grep -qF "sync_sha=$(g "$PSJ" rev-parse sync/upstream)" "$OUT" && ok "(a) sync_sha impresso no log" || bad "(a) sync_sha fora do log"
[ -z "$(g "$PSJ" status --porcelain)" ] && ok "(a) árvore limpa após sync" || bad "(a) árvore suja: $(g "$PSJ" status --porcelain)"

# (b) árvore rebrandada e preservados mantidos
show frontend/src/session.ts | grep -qF preciosas_auth_token && ok "(b) rebrand aplicado" || bad "(b) rebrand não aplicado"
tree_has frontend/public/preciosas-light.png && ! tree_has frontend/public/luxis-light.png && ok "(b) arquivo renomeado" || bad "(b) renomeio"
for p in psj/rebrand.sh psj/rules.txt psj/sync.sh .github/workflows/sync-upstream.yml .github/workflows/ci.yml \
         docs/superpowers/specs/2026-12-11-marca-configuravel-design.md docs/superpowers/plans/2026-12-11-marca-configuravel.md; do
  [ "$(g "$PSJ" rev-parse "sync/upstream:$p" 2>/dev/null)" = "$(g "$PSJ" rev-parse "main:$p")" ] && ok "(b) preservado: $p" || bad "(b) não preservado: $p"
done
show docs/superpowers/plan.md | grep -qF 'Luxis fica aqui' && ok "(b) doc do upstream vem sem rebrand" || bad "(b) docs/superpowers/plan.md"
! tree_has so-no-psj.txt && ok "(b) arquivo só do PSJ (não preservado) removido" || bad "(b) so-no-psj.txt ficou"
tree_has frontend/src/styles/psj-theme.css && ok "(b) overlay copiado" || bad "(b) overlay ausente"
promote

# (c) arquivo removido no upstream some no PSJ
g "$UP" rm -q frontend/src/old.ts
mkdir -p "$UP/psj"; printf 'do upstream\n' > "$UP/psj/intruso.txt"; printf 'regra do upstream\n' > "$UP/psj/rules.txt"
g "$UP" add -A; g "$UP" commit -qm "upstream 2: remove old.ts, mexe em psj/"
tree_has frontend/src/old.ts && ok "(c) old.ts presente antes" || bad "(c) old.ts ausente antes"
run_sync; RC=$?
[ "$RC" -eq 0 ] && ok "(c) sync sai com 0" || bad "(c) sync saiu com $RC: $(cat "$OUT")"
! tree_has frontend/src/old.ts && ok "(c) old.ts removido" || bad "(c) old.ts continua"
! tree_has psj/intruso.txt && ok "(c) psj/ do upstream ignorado (arquivo novo)" || bad "(c) psj/intruso.txt entrou"
[ "$(g "$PSJ" rev-parse sync/upstream:psj/rules.txt)" = "$(g "$PSJ" rev-parse main:psj/rules.txt)" ] \
  && ok "(c) psj/rules.txt do PSJ mantido" || bad "(c) psj/rules.txt veio do upstream"
promote

# (d) segunda execução sem mudanças: nada a fazer, sem commit
MAIN1="$(g "$PSJ" rev-parse main)"; SYNC1="$(g "$PSJ" rev-parse sync/upstream)"
rm -f "$W/gh_output"
run_sync; RC=$?
[ "$RC" -eq 0 ] && ok "(d) sai com 0" || bad "(d) saiu com $RC: $(cat "$OUT")"
grep -qF "nada a fazer" "$OUT" && ok "(d) diz 'nada a fazer'" || bad "(d) saída: $(cat "$OUT")"
[ "$(g "$PSJ" rev-parse main)" = "$MAIN1" ] && [ "$(g "$PSJ" rev-parse sync/upstream)" = "$SYNC1" ] \
  && ok "(d) nenhum commit novo" || bad "(d) refs mudaram"
out_has "changed=false" && ! out_has "sync_sha=" && ok "(d) changed=false, sem sync_sha" || bad "(d) GITHUB_OUTPUT: $(cat "$W/gh_output" 2>/dev/null)"

# (d2) SYNC_FORCE com o mesmo upstream e sem mudança de regra: roda, mas não comita vazio
rm -f "$W/gh_output"
export SYNC_FORCE=true; run_sync; RC=$?; unset SYNC_FORCE
[ "$RC" -eq 0 ] && ok "(d2) force sem mudança sai com 0" || bad "(d2) saiu com $RC: $(cat "$OUT")"
grep -qF "reaplicando" "$OUT" && grep -qF "nada a commitar" "$OUT" && ok "(d2) reaplica e diz 'nada a commitar'" || bad "(d2) saída: $(cat "$OUT")"
[ "$(g "$PSJ" rev-parse main)" = "$MAIN1" ] && [ "$(g "$PSJ" rev-parse sync/upstream)" = "$SYNC1" ] \
  && ok "(d2) nenhum commit novo e sync/upstream restaurada" || bad "(d2) refs mudaram"
[ "$(g "$PSJ" symbolic-ref --short HEAD)" = main ] && [ -z "$(g "$PSJ" status --porcelain)" ] \
  && ok "(d2) volta para o main, árvore limpa" || bad "(d2) HEAD/árvore: $(g "$PSJ" status --short --branch)"
out_has "changed=false" && ! out_has "changed=true" && ! out_has "sync_sha=" && ok "(d2) changed=false, sem sync_sha" || bad "(d2) GITHUB_OUTPUT: $(cat "$W/gh_output" 2>/dev/null)"

# (d3) regra nova no main do PSJ + SYNC_FORCE com o mesmo upstream: comita a árvore nova
printf 's{const p = }{const senha = }g\n' >> "$PSJ/psj/rules.txt"
g "$PSJ" commit -qam "psj: regra nova"
MAIN1="$(g "$PSJ" rev-parse main)"
rm -f "$W/gh_output"
run_sync; RC=$?
[ "$RC" -eq 0 ] && grep -qF "nada a fazer" "$OUT" && ok "(d3) sem force continua 'nada a fazer'" || bad "(d3) sem force: rc=$RC $(cat "$OUT")"
rm -f "$W/gh_output"
export SYNC_FORCE=true; run_sync; RC=$?; unset SYNC_FORCE
[ "$RC" -eq 0 ] && ok "(d3) force com regra nova sai com 0" || bad "(d3) saiu com $RC: $(cat "$OUT")"
[ "$(g "$PSJ" rev-parse sync/upstream^)" = "$MAIN1" ] && show frontend/src/session.ts | grep -qF 'const senha = ' \
  && ok "(d3) commit com a regra nova aplicada" || bad "(d3) regra nova não aplicada"
g "$PSJ" log -1 --format=%s sync/upstream | grep -qF "(reaplicado)" && ok "(d3) commit marcado (reaplicado)" || bad "(d3) mensagem: $(g "$PSJ" log -1 --format=%s sync/upstream)"
[ "$(show psj/UPSTREAM_SHA | tr -d '[:space:]')" = "$(g "$UP" rev-parse HEAD)" ] && ok "(d3) UPSTREAM_SHA igual" || bad "(d3) UPSTREAM_SHA mudou"
out_has "changed=true" && out_has "sync_sha=$(g "$PSJ" rev-parse sync/upstream)" && ok "(d3) changed=true e sync_sha" || bad "(d3) GITHUB_OUTPUT: $(cat "$W/gh_output" 2>/dev/null)"
promote

# (e) mudança de workflow no upstream: aviso, sem copiar
printf '# mudança\n' >> "$UP/.github/workflows/ci.yml"
printf 'name: novo\n' > "$UP/.github/workflows/novo.yml"
g "$UP" add -f .github/workflows; g "$UP" commit -qm "upstream 3: workflows"
rm -f "$W/gh_output" "$W/summary" "$W/warnings.md"
run_sync; RC=$?
[ "$RC" -eq 0 ] && ok "(e) sync sai com 0" || bad "(e) sync saiu com $RC: $(cat "$OUT")"
grep -qF ".github/workflows/ci.yml" "$W/summary" 2>/dev/null && grep -qF ".github/workflows/novo.yml" "$W/summary" \
  && ok "(e) aviso no GITHUB_STEP_SUMMARY" || bad "(e) summary: $(cat "$W/summary" 2>/dev/null)"
grep -qF ".github/workflows/ci.yml" "$W/warnings.md" 2>/dev/null && ok "(e) aviso no arquivo de avisos" || bad "(e) warnings.md sem aviso"
! grep -qF "sync-upstream.yml" "$W/summary" && ok "(e) workflow só do PSJ não gera aviso" || bad "(e) aviso indevido de sync-upstream.yml"
out_has "workflows_changed=true" && ok "(e) workflows_changed=true" || bad "(e) GITHUB_OUTPUT: $(cat "$W/gh_output" 2>/dev/null)"
[ "$(g "$PSJ" rev-parse sync/upstream:.github/workflows/ci.yml)" = "$(g "$PSJ" rev-parse main:.github/workflows/ci.yml)" ] \
  && ok "(e) ci.yml do upstream não copiado" || bad "(e) ci.yml foi copiado"
! tree_has .github/workflows/novo.yml && ok "(e) novo.yml não copiado" || bad "(e) novo.yml foi copiado"
g "$PSJ" log -1 --format=%b sync/upstream | grep -qF -- "- .github/workflows/ci.yml" \
  && g "$PSJ" log -1 --format=%b sync/upstream | grep -qF -- "- .github/workflows/novo.yml" \
  && ok "(e) aviso de workflows no corpo do commit" || bad "(e) corpo do commit: $(g "$PSJ" log -1 --format=%b sync/upstream)"
# sem mudança de workflow (d) não houve aviso
promote

# (f) rebrand falha: main intacto, saída != 0, rebrand=failed
printf 'export const x = "LuXis"\n' > "$UP/frontend/src/bad.ts"
g "$UP" add -A; g "$UP" commit -qm "upstream 4: sobra luxis"
MAIN2="$(g "$PSJ" rev-parse main)"
rm -f "$W/gh_output"
run_sync; RC=$?
[ "$RC" -eq 3 ] && ok "(f) sai com 3 quando o rebrand falha" || bad "(f) saiu com $RC: $(cat "$OUT")"
[ "$(g "$PSJ" rev-parse main)" = "$MAIN2" ] && ok "(f) main local intacto" || bad "(f) main mudou"
out_has "rebrand=failed" && out_has "sync_sha=$(g "$PSJ" rev-parse sync/upstream)" && ok "(f) rebrand=failed e sync_sha do commit de falha" || bad "(f) GITHUB_OUTPUT: $(cat "$W/gh_output" 2>/dev/null)"
g "$PSJ" log -1 --format=%s sync/upstream | grep -qF "FALHOU" && ok "(f) commit de falha marcado" || bad "(f) mensagem: $(g "$PSJ" log -1 --format=%s sync/upstream)"
grep -qF "sobrou luxis" "$OUT" && ok "(f) log mostra o motivo" || bad "(f) log sem motivo"

# (g) recusa árvore suja
g "$PSJ" checkout -q main; printf 'x\n' > "$PSJ/sujo.txt"
run_sync; RC=$?
[ "$RC" -ne 0 ] && grep -qi "suj" "$OUT" && ok "(g) recusa árvore suja" || bad "(g) rc=$RC: $(cat "$OUT")"
rm -f "$PSJ/sujo.txt"

# (h) upstream inacessível: falha sem mexer no main
MAIN3="$(g "$PSJ" rev-parse main)"
(cd "$PSJ" && UPSTREAM_URL="$W/nao-existe" bash psj/sync.sh) >"$OUT" 2>&1; RC=$?
[ "$RC" -ne 0 ] && [ "$RC" -ne 3 ] && [ "$(g "$PSJ" rev-parse main)" = "$MAIN3" ] && ok "(h) falha no fetch sai com erro" || bad "(h) rc=$RC"

[ "$FAIL" -eq 0 ] && echo "TODOS OK" || { echo "HÁ FALHAS"; exit 1; }
