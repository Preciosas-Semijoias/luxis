#!/bin/bash
# Escreve /run/preciosas/{backend,migracao,admin,site}.env (tmpfs, 0600) a partir do env.json e dos segredos do SSM.
# Falta algum parâmetro: sai com erro, diz qual e não troca nenhum arquivo.
set -euo pipefail
umask 077

DIR="${PRECIOSAS_DIR:-/opt/preciosas}"
RUN="${PRECIOSAS_RUN:-/run/preciosas}"
CONF="$DIR/env.json"

AWS_DEFAULT_REGION="$(jq -er .aws_region "$CONF")"
export AWS_DEFAULT_REGION

mkdir -p "$RUN"
chmod 0700 "$RUN"
tmp="$(mktemp -d "$RUN/.novo.XXXXXX")"
trap 'rm -rf "$tmp"' EXIT

# O papel não tem ssm:GetParametersByPath: lê pelos nomes, 10 por chamada (limite do SSM).
jq -er '[.secret_parameters[]] | unique as $n | range(0; $n | length; 10) as $i | $n[$i:$i + 10] | join(" ")' \
  "$CONF" > "$tmp/nomes"
while read -r -a nomes; do
  aws ssm get-parameters --with-decryption --output json --names "${nomes[@]}" < /dev/null >> "$tmp/ssm"
done < "$tmp/nomes"
jq -s '[.[].Parameters[] | {key: .Name, value: .Value}] | from_entries' "$tmp/ssm" > "$tmp/valores"

# O get-parameters sai com 0 mesmo quando um nome não existe.
faltando="$(jq -r --slurpfile v "$tmp/valores" \
  '.secret_parameters | to_entries[] | select(($v[0][.value] // "") == "") | "\(.key) (\(.value))"' "$CONF")"
if [ -n "$faltando" ]; then
  while read -r nome; do echo "Parâmetro ausente ou vazio no SSM: $nome"; done <<< "$faltando" >&2
  exit 1
fi

# Uma linha VAR=valor por variável (o Compose lê como "raw", sem interpretar o valor).
linhas='to_entries[] | if (.value | tostring | test("[\\n\\r]")) then error("quebra de linha em \(.key)") else "\(.key)=\(.value)" end'

todas="(.environment + {DB_SSL_CA_PATH: \"/etc/preciosas/rds-ca.pem\"} + (.secret_parameters | map_values(\$v[0][.])))"

# A aplicação conecta com um usuário que não é dono das tabelas; só a migração recebe o administrador e
# prepara esse usuário. Sem DB_APP_PASSWORD no env.json, os dois arquivos saem iguais.
do_backend='if .DB_APP_PASSWORD then .DB_PASSWORD = .DB_APP_PASSWORD else . end
  | del(.DB_APP_PASSWORD, .DB_MASTER_USER)'
da_migracao='if .DB_APP_PASSWORD then .DB_APP_USER = .DB_USER | .DB_USER = .DB_MASTER_USER else . end
  | del(.DB_MASTER_USER)'

jq -r --slurpfile v "$tmp/valores" "$todas | $do_backend | $linhas" "$CONF" > "$tmp/backend.env"
jq -r --slurpfile v "$tmp/valores" "$todas | $da_migracao | $linhas" "$CONF" > "$tmp/migracao.env"

# Painel e site são proxies do backend: com o segredo, informam o IP real de cada cliente (limites de taxa).
jq -er --slurpfile v "$tmp/valores" \
  "{BACKEND_URL: \"http://backend:3000\", SITE_PROXY_SECRET: \$v[0][.secret_parameters.SITE_PROXY_SECRET],
    TRUST_PROXY_HOPS: \"1\", NEXT_PUBLIC_API_URL: \"https://api.\(.domain_name)\"} | $linhas" \
  "$CONF" > "$tmp/admin.env"

jq -er --slurpfile v "$tmp/valores" \
  "{BACKEND_URL: \"http://backend:3000\", SITE_PROXY_SECRET: \$v[0][.secret_parameters.SITE_PROXY_SECRET],
    TRUST_PROXY_HOPS: \"1\", NEXT_PUBLIC_SITE_URL: \"https://\(.domain_name)\"} | $linhas" \
  "$CONF" > "$tmp/site.env"

mv -f "$tmp/backend.env" "$tmp/migracao.env" "$tmp/admin.env" "$tmp/site.env" "$RUN/"
