#!/usr/bin/env bash
# Guarda do free tier: falha se o plano cria/atualiza algo fora da lista permitida.
# Uso: infra/scripts/free-guard.sh <plan.json>   (plan.json = terraform show -json tfplan)
set -euo pipefail

if [[ $# -ne 1 || ! -f "$1" ]]; then
  echo "uso: $0 <plan.json>" >&2
  exit 2
fi
command -v jq >/dev/null || { echo "jq é obrigatório" >&2; exit 2; }

plan="$1"

# Tipos permitidos (regex ancorada). Provider random_* inclusive. CloudFront só os três da mídia do catálogo (custo ≈ zero).
permitidos='^(aws_s3_.*|aws_iam_.*|aws_cognito_.*|aws_sesv2_.*|aws_ses_.*|aws_ecr_.*|aws_cloudfront_(distribution|origin_access_control|cache_policy)|aws_cloudwatch_log_group|aws_ssm_parameter|random_.*)$'

falhou=0

# 1) Tipos fora da lista, só em create/update (no-op, read e delete são ignorados).
proibidos=$(jq -r --arg re "$permitidos" '
  [.resource_changes[]?
   | select(.change.actions | any(. == "create" or . == "update"))
   | select(.type | test($re) | not)
   | .type] | unique | .[]' "$plan")
if [[ -n "$proibidos" ]]; then
  echo "free-guard: tipos fora do perfil free:" >&2
  echo "$proibidos" | sed 's/^/  - /' >&2
  falhou=1
fi

# 2) Parâmetros SSM precisam ser Standard.
ssm_ruins=$(jq -r '
  [.resource_changes[]?
   | select(.type == "aws_ssm_parameter")
   | select(.change.actions | any(. == "create" or . == "update"))
   | select((.change.after.tier // "Standard") != "Standard")
   | .address] | .[]' "$plan")
if [[ -n "$ssm_ruins" ]]; then
  echo "free-guard: aws_ssm_parameter com tier diferente de Standard:" >&2
  echo "$ssm_ruins" | sed 's/^/  - /' >&2
  falhou=1
fi

# 3) User pool do Cognito só em LITE ou ESSENTIALS (PLUS é cobrado diferente).
pool_ruim=$(jq -r '
  [.resource_changes[]?
   | select(.type == "aws_cognito_user_pool")
   | select(.change.actions | any(. == "create" or . == "update"))
   | select((.change.after.user_pool_tier // "ESSENTIALS") as $t | ($t == "LITE" or $t == "ESSENTIALS") | not)
   | .address] | .[]' "$plan")
if [[ -n "$pool_ruim" ]]; then
  echo "free-guard: aws_cognito_user_pool com user_pool_tier fora de LITE/ESSENTIALS:" >&2
  echo "$pool_ruim" | sed 's/^/  - /' >&2
  falhou=1
fi

if [[ $falhou -ne 0 ]]; then
  exit 1
fi
echo "free-guard: ok"
