#!/usr/bin/env bash
# Uso: psj/checks.sh [--plan]   (na raiz do repositório)
#
# Checagens do sync, descobertas pelos workspaces do package.json da raiz (nada fixo em
# frontend/backend: um workspace novo do upstream, como site/, entra sozinho).
# Para cada workspace com package.json:
#   lint       script "check"                         (obrigatório)
#   typecheck  script "typecheck"; senão tsc --noEmit se houver tsconfig.json
#   unit       script "test:unit"; senão script "test"
# Faltou algum? Falha alto ("FALTA: <ws> <tipo>" no --plan; "FALHOU: <ws> <tipo>" na execução).
# Padrões de workspace aceitos: "dir" e "dir/*". Outros falham.
#
# Sem --plan: npm ci, as checagens acima e os testes de psj/test (pule com
# CHECKS_SKIP_PSJ_TESTS=1). Resumo em $CHECKS_SUMMARY, log em $CHECKS_LOG (padrão $RUNNER_TEMP
# ou temporário). Sai 1 se alguma falhar.
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLAN_ONLY=0
[ "${1:-}" = "--plan" ] && PLAN_ONLY=1

[ -f package.json ] || { echo "checks: ERRO: sem package.json em $(pwd)" >&2; exit 1; }

# Linhas: "<ws>\t<tipo>\t<modo>" com modo = script:<nome> | tsc | FALTA
RAW="$(node -e '
  const fs = require("fs"), path = require("path");
  const root = JSON.parse(fs.readFileSync("package.json", "utf8"));
  let ws = root.workspaces || [];
  if (!Array.isArray(ws)) ws = ws.packages || [];
  if (ws.length === 0) { console.error("checks: ERRO: nenhum workspace no package.json da raiz"); process.exit(2); }
  const dirs = [];
  for (const p of ws) {
    const clean = p.replace(/^\.\//, "").replace(/\/$/, "");
    if (!/[*?[{!]/.test(clean)) { dirs.push(clean); continue; }
    const m = clean.match(/^([^*?[{!]+)\/\*$/);
    if (!m) { console.error(`checks: ERRO: padrão de workspace não suportado: ${p}`); process.exit(2); }
    if (!fs.existsSync(m[1])) continue;
    for (const d of fs.readdirSync(m[1]).sort()) {
      const full = `${m[1]}/${d}`;
      if (fs.statSync(full).isDirectory()) dirs.push(full);
    }
  }
  // package.json fora dos workspaces (até 3 níveis, sem node_modules, psj/ e ocultos): não seria
  // instalado nem checado; falha alto para alguém incluí-lo nos workspaces.
  const known = new Set(dirs);
  const walk = (dir, depth) => {
    for (const e of fs.readdirSync(dir || ".", { withFileTypes: true })) {
      if (!e.isDirectory() || e.name.startsWith(".") || e.name === "node_modules") continue;
      const sub = dir ? `${dir}/${e.name}` : e.name;
      if (sub === "psj") continue;
      if (fs.existsSync(path.join(sub, "package.json")) && !known.has(sub)) console.log(`${sub}\tfora dos workspaces\tFALTA`);
      if (depth < 3) walk(sub, depth + 1);
    }
  };
  walk("", 1);
  for (const d of dirs) {
    const pj = path.join(d, "package.json");
    if (!fs.existsSync(pj)) continue;
    const s = (JSON.parse(fs.readFileSync(pj, "utf8")).scripts) || {};
    const has = (n) => typeof s[n] === "string" && s[n].trim() !== "";
    const out = (k, m) => console.log(`${d}\t${k}\t${m}`);
    out("lint", has("check") ? "script:check" : "FALTA");
    out("typecheck", has("typecheck") ? "script:typecheck" : fs.existsSync(path.join(d, "tsconfig.json")) ? "tsc" : "FALTA");
    out("unit", has("test:unit") ? "script:test:unit" : has("test") ? "script:test" : "FALTA");
  }
')" || exit 1

NAMES=(); CMDS=(); MISSING=()
while IFS=$'\t' read -r ws kind mode; do
  [ -n "$ws" ] || continue
  q="$(printf '%q' "$ws")"
  case "$mode" in
    script:*) cmd="npm run ${mode#script:} -w $q" ;;
    tsc)      cmd="cd $q && npx tsc --noEmit" ;;
    FALTA)    MISSING+=("$ws $kind"); cmd="" ;;
  esac
  NAMES+=("$ws $kind"); CMDS+=("$cmd")
  [ "$PLAN_ONLY" -eq 1 ] && [ -n "$cmd" ] && printf '%s\t%s\t%s\n' "$ws" "$kind" "$cmd"
done <<< "$RAW"

if [ "$PLAN_ONLY" -eq 1 ]; then
  for m in "${MISSING[@]+"${MISSING[@]}"}"; do echo "FALTA: $m (sem script nem alternativa)"; done
  [ "${#MISSING[@]}" -eq 0 ] || exit 1
  exit 0
fi

TMP="${RUNNER_TEMP:-$(mktemp -d)}"
SUMMARY="${CHECKS_SUMMARY:-$TMP/checks-summary.txt}"
LOG="${CHECKS_LOG:-$TMP/checks.log}"
: > "$SUMMARY"; : > "$LOG"
FAILED=0
ROOT="$(pwd)"

run_check() {
  local name="$1" cmd="$2"
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::group::$name"
  echo "\$ $cmd" | tee -a "$LOG"
  if (cd "$ROOT" && bash -c "$cmd") 2>&1 | tee -a "$LOG"; then
    echo "ok: $name" >> "$SUMMARY"
  else
    echo "FALHOU: $name" >> "$SUMMARY"; FAILED=1
  fi
  [ -z "${GITHUB_ACTIONS:-}" ] || echo "::endgroup::"
}

run_check "npm ci" "npm ci"
if [ "$FAILED" -eq 0 ]; then
  for i in "${!NAMES[@]}"; do
    if [ -z "${CMDS[$i]}" ]; then
      echo "FALHOU: ${NAMES[$i]} (workspace sem script nem alternativa)" >> "$SUMMARY"; FAILED=1
    else
      run_check "${NAMES[$i]}" "${CMDS[$i]}"
    fi
  done
fi
if [ -z "${CHECKS_SKIP_PSJ_TESTS:-}" ]; then
  run_check "psj rebrand.test.sh" "bash $(printf '%q' "$HERE/test/rebrand.test.sh")"
  run_check "psj theme-contrast.test.mjs" "node $(printf '%q' "$HERE/test/theme-contrast.test.mjs")"
  run_check "psj checks.test.sh" "bash $(printf '%q' "$HERE/test/checks.test.sh")"
  run_check "psj sync.test.sh" "bash $(printf '%q' "$HERE/test/sync.test.sh")"
fi

cat "$SUMMARY"
[ "$FAILED" -eq 0 ]
