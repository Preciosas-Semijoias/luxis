#!/usr/bin/env bash
# Supervisor do plano "Institucional + catálogo + contas na AWS".
#
# Roda o Claude Code em modo não interativo, em loop, até o STATE.md dizer
# "STATUS: DONE". O estado do trabalho vive no STATE.md (não na conversa), então
# cada volta abre uma sessão nova e retoma da primeira tarefa pendente. Quando o
# limite de uso do Claude bate (ou a chamada falha), espera com recuo exponencial
# e tenta de novo, sem intervenção.
#
# Uso (na raiz do projeto):
#   RUNNER_PERMISSION_MODE=auto dev/plan-runner.sh
#
# Variáveis (todas opcionais):
#   RUNNER_PERMISSION_MODE   auto | acceptEdits | bypassPermissions | ...   (padrão: auto)
#                            A escolha é sua: o modo decide quanto o agente age sem perguntar.
#   RUNNER_MODEL             modelo do orquestrador                        (padrão: claude-opus-5-5)
#   RUNNER_SLEEP_SEC         espera base após limite/erro, em segundos      (padrão: 1200)
#   RUNNER_MAX_SLEEP_SEC     teto da espera                                 (padrão: 3600)
#   RUNNER_MAX_ITER          máximo de voltas                               (padrão: 500)
#   RUNNER_STAGNANT_MAX      voltas seguidas sem mudança antes de parar     (padrão: 4)
#   RUNNER_MAX_BUDGET_USD    teto de gasto por volta (opcional, só API key)
#   RUNNER_STATE_FILE        caminho do STATE.md                            (padrão: o do plano)
#   CLAUDE_BIN               executável do claude                           (padrão: claude)
#
# Sai com 0 quando o plano termina, 2 se estourar RUNNER_MAX_ITER e 3 se travar sem progresso.

set -u

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STATE="${RUNNER_STATE_FILE:-$ROOT/docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.STATE.md}"
PLAN_REL="docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.md"
SPEC_REL="docs/superpowers/specs/2026-12-04-institucional-catalogo-aws-design.md"
LOG_DIR="$ROOT/dev/.plan-runner"
CLAUDE_BIN="${CLAUDE_BIN:-claude}"
MODEL="${RUNNER_MODEL:-claude-opus-5-5}"
PERM_MODE="${RUNNER_PERMISSION_MODE:-auto}"
SLEEP_BASE="${RUNNER_SLEEP_SEC:-1200}"
SLEEP_MAX="${RUNNER_MAX_SLEEP_SEC:-3600}"
MAX_ITER="${RUNNER_MAX_ITER:-500}"
STAGNANT_MAX="${RUNNER_STAGNANT_MAX:-4}"

mkdir -p "$LOG_DIR"
cd "$ROOT" || exit 1

log() { printf '[%s] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" | tee -a "$LOG_DIR/runner.log"; }

is_done() { head -n 1 "$STATE" 2>/dev/null | grep -q '^STATUS: DONE'; }

fingerprint() {
  {
    git rev-parse HEAD 2>/dev/null
    git status --porcelain 2>/dev/null
    shasum "$STATE" 2>/dev/null
  } | shasum | cut -d' ' -f1
}

# Padrões que indicam limite de uso, sobrecarga ou falha transitória.
looks_throttled() {
  grep -qiE 'usage limit|limit reached|rate.?limit|quota|too many requests|overloaded|resets? (at|in)|try again later|\b429\b|\b529\b' "$1"
}

PROMPT="Execute o plano $PLAN_REL.
Leia o plano, a spec ($SPEC_REL) e o STATE.md do mesmo diretório e siga o protocolo de checkpoint da seção 4 do plano.
Você é o orquestrador (Opus 5.5): despache subagentes Sonnet 5.5 para criação e migração e Haiku 5.5 para edições pontuais, revise todos os diffs e rode os portões você mesmo.
O Gabriel autorizou total liberdade (seção 1 do plano): não peça permissão, registre decisões no STATE.md e respeite os limites da seção 1.
Esta é uma execução sem supervisão: se faltar algo que dependa de uma pessoa, marque o portão humano no STATE.md e siga com o resto.
Trabalhe até concluir tudo e então escreva STATUS: DONE na primeira linha do STATE.md."

if [ ! -f "$STATE" ]; then
  log "STATE.md não encontrado em $STATE"
  exit 1
fi

# Mantém o Mac acordado enquanto o supervisor roda.
if command -v caffeinate >/dev/null 2>&1; then
  caffeinate -dimsu -w $$ &
fi

iter=0
throttled_streak=0
stagnant=0

log "Supervisor iniciado (modelo=$MODEL, permissão=$PERM_MODE, estado=$STATE)"

while :; do
  if is_done; then
    log "STATUS: DONE no STATE.md. Fim."
    exit 0
  fi

  iter=$((iter + 1))
  if [ "$iter" -gt "$MAX_ITER" ]; then
    log "Limite de voltas ($MAX_ITER) atingido. Parando."
    exit 2
  fi

  before="$(fingerprint)"
  out="$LOG_DIR/volta-$(printf '%04d' "$iter").log"
  log "Volta $iter: iniciando sessão nova"

  args=(-p "$PROMPT" --model "$MODEL" --permission-mode "$PERM_MODE" --name "plano-aws-volta-$iter")
  if [ -n "${RUNNER_MAX_BUDGET_USD:-}" ]; then
    args+=(--max-budget-usd "$RUNNER_MAX_BUDGET_USD")
  fi

  "$CLAUDE_BIN" "${args[@]}" >"$out" 2>&1
  code=$?

  if is_done; then
    log "Volta $iter terminou com STATUS: DONE. Fim."
    exit 0
  fi

  if [ "$code" -ne 0 ] || looks_throttled "$out"; then
    throttled_streak=$((throttled_streak + 1))
    wait_sec=$((SLEEP_BASE * (1 << (throttled_streak - 1))))
    if [ "$wait_sec" -gt "$SLEEP_MAX" ] || [ "$wait_sec" -le 0 ]; then
      wait_sec="$SLEEP_MAX"
    fi
    log "Volta $iter: saída $code, limite/erro detectado (sequência $throttled_streak). Esperando ${wait_sec}s. Log: $out"
    sleep "$wait_sec"
    continue
  fi

  throttled_streak=0
  after="$(fingerprint)"
  if [ "$before" = "$after" ]; then
    stagnant=$((stagnant + 1))
    log "Volta $iter: sem mudança no repositório nem no STATE.md ($stagnant/$STAGNANT_MAX)."
    if [ "$stagnant" -ge "$STAGNANT_MAX" ]; then
      log "Sem progresso por $STAGNANT_MAX voltas seguidas. Parando para você olhar $out."
      exit 3
    fi
    sleep 30
  else
    stagnant=0
    log "Volta $iter: progresso registrado. Seguindo."
    sleep 5
  fi
done
