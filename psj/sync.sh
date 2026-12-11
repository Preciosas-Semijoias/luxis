#!/usr/bin/env bash
# Uso: psj/sync.sh   (na raiz do clone do PSJ, com o main do PSJ em HEAD)
#
# Busca o main do upstream, monta a branch local sync/upstream a partir de HEAD com a árvore do
# upstream rebrandada por psj/rebrand.sh e faz um commit. Nunca empurra nada e nunca mexe em
# outra ref local além de sync/upstream e refs/remotes/upstream/main. A promoção para o main é
# do workflow, depois das checagens.
#
# Árvore resultante = árvore de upstream/main, rebrandada, mas com estes caminhos vindos do PSJ
# (os do upstream nesses caminhos são descartados):
#   .github/workflows/**   psj/**   docs/superpowers/**/2026-12-11-marca-configuravel*
# Arquivos do PSJ que não existem no upstream e não são preservados somem.
#
# Variáveis:
#   UPSTREAM_URL        padrão https://github.com/Gabriel-Aguiar-Reis/luxis.git
#   UPSTREAM_BRANCH     padrão main
#   SYNC_BRANCH         padrão sync/upstream
#   SYNC_FORCE          true/1: refaz mesmo com o upstream já integrado (para aplicar regras novas
#                       de psj/ ao mesmo upstream). Se a árvore não mudar, não há commit
#                       (changed=false, "nada a commitar").
#   SYNC_WARNINGS_FILE  onde escrever os avisos em Markdown (padrão $RUNNER_TEMP ou temporário)
#   GITHUB_OUTPUT / GITHUB_STEP_SUMMARY  usados se existirem (GitHub Actions)
#
# Saídas (GITHUB_OUTPUT): changed, rebrand (ok|failed), upstream_sha, base_sha, sync_sha,
#   workflows_changed, warnings_file.
# Código de saída: 0 = commit feito ou nada a fazer; 3 = rebrand falhou (commit de falha feito
#   em sync/upstream, para a PR); outro = erro antes de qualquer commit.
set -euo pipefail

UPSTREAM_URL="${UPSTREAM_URL:-https://github.com/Gabriel-Aguiar-Reis/luxis.git}"
UPSTREAM_BRANCH="${UPSTREAM_BRANCH:-main}"
SYNC_BRANCH="${SYNC_BRANCH:-sync/upstream}"
UPSTREAM_REF="refs/remotes/upstream/$UPSTREAM_BRANCH"
SHA_FILE="psj/UPSTREAM_SHA"

die() { echo "sync: ERRO: $*" >&2; exit 1; }
output() { [ -z "${GITHUB_OUTPUT:-}" ] || printf '%s=%s\n' "$1" "$2" >> "$GITHUB_OUTPUT"; }

ROOT="$(git rev-parse --show-toplevel 2>/dev/null)" || die "não estou dentro de um repositório git"
cd "$ROOT"
[ -x psj/rebrand.sh ] || [ -f psj/rebrand.sh ] || die "psj/rebrand.sh não encontrado em $ROOT"
[ -z "$(git status --porcelain)" ] || die "árvore de trabalho suja; faça commit ou descarte antes do sync"

case "$SYNC_BRANCH" in main|master|"") die "SYNC_BRANCH inválida: '$SYNC_BRANCH'" ;; esac

BASE="$(git rev-parse --verify HEAD^{commit})"
output base_sha "$BASE"

# 1. Busca o upstream (público, sem credencial). Histórico completo do branch.
echo "sync: buscando $UPSTREAM_BRANCH de $UPSTREAM_URL" >&2
git fetch --quiet --no-tags "$UPSTREAM_URL" "+refs/heads/$UPSTREAM_BRANCH:$UPSTREAM_REF" \
  || die "falha ao buscar $UPSTREAM_URL ($UPSTREAM_BRANCH)"
UP="$(git rev-parse --verify "$UPSTREAM_REF^{commit}")"
output upstream_sha "$UP"

# 2. Já integrado?
PREV=""
if git cat-file -e "$BASE:$SHA_FILE" 2>/dev/null; then
  PREV="$(git show "$BASE:$SHA_FILE" | tr -d '[:space:]')"
fi
FORCE=0
case "${SYNC_FORCE:-}" in true|1) FORCE=1 ;; esac
if [ "$PREV" = "$UP" ]; then
  if [ "$FORCE" -eq 0 ]; then
    echo "sync: upstream $UP já integrado; nada a fazer" >&2
    output changed false
    exit 0
  fi
  echo "sync: upstream $UP já integrado, mas SYNC_FORCE=${SYNC_FORCE}: reaplicando" >&2
elif [ -n "$PREV" ]; then
  echo "sync: último integrado $PREV, novo $UP" >&2
else
  echo "sync: sem $SHA_FILE (nunca sincronizado); integrando $UP" >&2
fi

# 3. Avisos de workflow: arquivos de .github/workflows do upstream ausentes ou diferentes no PSJ.
#    Nunca são copiados (o GITHUB_TOKEN não pode alterar workflows); aplicar à mão.
WARN_FILE="${SYNC_WARNINGS_FILE:-${RUNNER_TEMP:-$(mktemp -d)}/psj-sync-warnings.md}"
: > "$WARN_FILE"
output warnings_file "$WARN_FILE"
WF_DIFF=()
while IFS= read -r -d '' f; do
  up_blob="$(git rev-parse "$UP:$f")"
  psj_blob="$(git rev-parse -q --verify "$BASE:$f" 2>/dev/null || true)"
  [ "$up_blob" = "$psj_blob" ] || WF_DIFF+=("$f")
done < <(git ls-tree -r -z --name-only "$UP" -- .github/workflows)
if [ "${#WF_DIFF[@]}" -gt 0 ]; then
  output workflows_changed true
  {
    echo "### Aviso: workflows do upstream diferentes dos do PSJ"
    echo
    echo "A sincronização **não** copia \`.github/workflows\` (o \`GITHUB_TOKEN\` não pode alterá-los)."
    echo "Revise e aplique à mão, se fizer sentido (upstream \`${UP:0:8}\`):"
    echo
    for f in "${WF_DIFF[@]}"; do echo "- \`$f\`"; done
    echo
  } >> "$WARN_FILE"
  for f in "${WF_DIFF[@]}"; do
    if [ -n "${GITHUB_ACTIONS:-}" ]; then
      echo "::warning title=Workflow do upstream não sincronizado::$f difere do PSJ; aplicar à mão"
    fi
  done
  if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then cat "$WARN_FILE" >> "$GITHUB_STEP_SUMMARY"; else cat "$WARN_FILE"; fi
else
  output workflows_changed false
fi

# 4. Branch de sync a partir do main do PSJ e troca de árvore.
is_preserved() {
  case "$1" in
    .github/workflows/*|psj/*) return 0 ;;
    docs/superpowers/2026-12-11-marca-configuravel*|docs/superpowers/*/2026-12-11-marca-configuravel*) return 0 ;;
  esac
  return 1
}

ORIG_REF="$(git symbolic-ref -q --short HEAD || git rev-parse HEAD)"
OLD_SYNC="$(git rev-parse -q --verify "refs/heads/$SYNC_BRANCH" || true)"
git checkout --quiet -B "$SYNC_BRANCH" "$BASE"
# Índice e árvore = upstream (remove o que era rastreado e não existe no upstream).
git read-tree --reset -u "$UP"
# Caminhos preservados: descarta a versão do upstream e restaura a do PSJ.
UP_PRESERVED=()
while IFS= read -r -d '' p; do
  is_preserved "$p" && UP_PRESERVED+=("$p")
done < <(git ls-files -z)
if [ "${#UP_PRESERVED[@]}" -gt 0 ]; then
  git rm --quiet --cached -- "${UP_PRESERVED[@]}"
  for p in "${UP_PRESERVED[@]}"; do rm -f -- "$p"; done
fi
PSJ_PRESERVED=()
while IFS= read -r -d '' p; do
  is_preserved "$p" && PSJ_PRESERVED+=("$p")
done < <(git ls-tree -r -z --name-only "$BASE")
[ "${#PSJ_PRESERVED[@]}" -gt 0 ] && git checkout --quiet "$BASE" -- "${PSJ_PRESERVED[@]}"
[ -f psj/rebrand.sh ] || die "psj/rebrand.sh sumiu após a troca de árvore"

# 5. Rebrand.
REBRAND=ok
if bash psj/rebrand.sh . ; then
  echo "sync: rebrand ok" >&2
else
  REBRAND=failed
  echo "sync: rebrand FALHOU; o commit em $SYNC_BRANCH fica marcado e não deve ir para o main" >&2
fi
output rebrand "$REBRAND"

# 6. Commit.
printf '%s\n' "$UP" > "$SHA_FILE"
git add -A
git add -f -- "$SHA_FILE"
if [ "$REBRAND" = ok ] && git diff --cached --quiet "$BASE"; then
  # Só acontece com SYNC_FORCE e o mesmo upstream: as regras de psj/ não mudaram nada.
  echo "sync: árvore igual à do main; nada a commitar" >&2
  git checkout --quiet "$ORIG_REF"
  if [ -n "$OLD_SYNC" ]; then git branch --quiet -f "$SYNC_BRANCH" "$OLD_SYNC"; else git branch --quiet -D "$SYNC_BRANCH"; fi
  output changed false
  exit 0
fi
output changed true
SUBJECT="chore(sync): upstream ${UP:0:8}"
[ "$PREV" = "$UP" ] && SUBJECT="$SUBJECT (reaplicado)"
[ "$REBRAND" = ok ] || SUBJECT="$SUBJECT (rebrand FALHOU)"
BODY="Upstream: $UPSTREAM_URL@$UP
Anterior: ${PREV:-nenhum}"
if [ "${#WF_DIFF[@]}" -gt 0 ]; then
  BODY="$BODY

Aviso: workflows do upstream diferentes dos do PSJ (não copiados; aplicar à mão):"
  for f in "${WF_DIFF[@]}"; do BODY="$BODY
- $f"; done
fi
ID=()
if [ -z "$(git config user.email || true)" ]; then
  ID=(-c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com")
fi
git "${ID[@]+"${ID[@]}"}" commit --quiet --no-verify -m "$SUBJECT" -m "$BODY"
SYNC_SHA="$(git rev-parse HEAD)"
echo "sync: commit $(git rev-parse --short HEAD) em $SYNC_BRANCH: $SUBJECT" >&2
echo "sync: sync_sha=$SYNC_SHA" >&2
output sync_sha "$SYNC_SHA"

[ "$REBRAND" = ok ] || exit 3
exit 0
