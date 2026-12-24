#!/usr/bin/env bash
# Testa infra/host/deploy.sh e render-env.sh com aws, docker e curl falsos no PATH.
# Nada é chamado de verdade; as chamadas ficam registradas em um arquivo e são conferidas aqui.
# shellcheck disable=SC2016,SC2317,SC2329  # comandos falsos entre aspas simples; funções chamadas por conferir()
set -uo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"
base="$(mktemp -d)"
trap 'rm -rf "$base"' EXIT
falhas=0

ANTIGO=aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa
NOVO=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb
VELHO=cccccccccccccccccccccccccccccccccccccccc
REGISTRO=000000000000.dkr.ecr.us-east-2.amazonaws.com

# ------------------------------------------------------------ comandos falsos
falsos="$base/bin"
mkdir -p "$falsos"

cat > "$falsos/aws" <<'FALSO'
#!/usr/bin/env bash
echo "aws $*" >> "$CHAMADAS"
case "$1 $2" in
  "s3 sync")
    mkdir -p "$4"
    if [ -n "${FALHA_SYNC:-}" ]; then cp "$S3/compose.yml" "$S3/deploy.sh" "$4"; exit 1; fi
    cp "$S3"/* "$4"
    # O S3 não guarda o bit de execução.
    chmod 0644 "$4"/*.sh
    ;;
  "ssm get-parameters")
    shift 2
    nomes=()
    while [ $# -gt 0 ]; do
      case "$1" in
        --names) shift; while [ $# -gt 0 ] && [ "${1#--}" = "$1" ]; do nomes+=("$1"); shift; done ;;
        *) shift ;;
      esac
    done
    [ "${#nomes[@]}" -le 10 ] || { echo "mais de 10 nomes" >&2; exit 255; }
    # Como a AWS: parâmetro ausente vai para InvalidParameters e a saída continua 0.
    printf '%s\n' "${nomes[@]}" | jq -R . | jq -s --arg ausente "${PARAMETRO_AUSENTE:-}" '{
      Parameters: [.[] | select(. != $ausente) | {Name: ., Value: ("$val#\u0027or\"" + .)}],
      InvalidParameters: [.[] | select(. == $ausente)]
    }'
    ;;
  "ecr get-login-password") echo senha-falsa ;;
  *) echo "aws inesperado: $*" >&2; exit 99 ;;
esac
FALSO

cat > "$falsos/docker" <<'FALSO'
#!/usr/bin/env bash
linha="docker $*"
if [ "$1" = compose ]; then
  arquivo="$(printf '%s\n' "$@" | grep -A1 -x -- --env-file | tail -1)"
  tag="$(sed -n 's/^PRECIOSAS_BACKEND_IMAGE=.*://p' "$arquivo")"
  # Registro sem o --env-file, com a tag no fim: "docker compose up -d ... tag=<tag>"
  arquivos=antigos
  if grep -q versao-nova compose.yml; then arquivos=novos; fi
  linha="$(echo "$linha" | sed "s|--env-file [^ ]* ||") tag=$tag arquivos=$arquivos"
  # Como no Compose, o ambiente vale mais que o --env-file.
  linha="$linha env=$(basename "${PRECIOSAS_RUN:-$(sed -n 's/^PRECIOSAS_RUN=//p' "$arquivo")}")"
fi
echo "$linha" >> "$CHAMADAS"
case "$linha" in
  "docker login "*) cat >/dev/null ;;
  "docker compose config "*) [ -z "${FALHA_COMPOSE:-}" ] || exit 1 ;;
  "docker compose pull "*) [ -z "${FALHA_PULL:-}" ] || exit 1 ;;
  "docker compose run "*" caddy "*) [ -z "${FALHA_CADDYFILE:-}" ] || exit 1 ;;
  "docker compose run "*" migracao "*)
    echo "SEGREDO-NA-SAIDA-DA-MIGRACAO"
    [ -z "${FALHA_MIGRACAO:-}" ] || exit 1 ;;
  "docker compose up "*)
    [ -z "${FALHA_UP:-}" ] || exit 1
    echo "$tag" > "$NO_AR" ;;
  "docker image ls "*) cat "$IMAGENS" ;;
esac
exit 0
FALSO

cat > "$falsos/curl" <<'FALSO'
#!/usr/bin/env bash
echo "curl $*" >> "$CHAMADAS"
[ "$(cat "$NO_AR")" != "${TAG_DOENTE:-}" ] || exit 22
FALSO

printf '#!/usr/bin/env bash\necho "flock $*" >> "$CHAMADAS"\n[ -z "${OCUPADO:-}" ]\n' > "$falsos/flock"
printf '#!/usr/bin/env bash\nexit 0\n' > "$falsos/sleep"
# Registra se a cópia anterior já tem o nome final e se os arquivos novos já são os ativos.
cat > "$falsos/sync" <<'FALSO'
#!/usr/bin/env bash
copia=sem-copia ativos=antigos
[ ! -d "$PRECIOSAS_DIR/.anterior" ] || copia=copia-pronta
if grep -q versao-nova "$PRECIOSAS_DIR/compose.yml"; then ativos=novos; fi
echo "sync $copia $ativos" >> "$CHAMADAS"
FALSO
chmod +x "$falsos"/*

# ------------------------------------------------------------ apoio
# preparar <cenário> <current-tag ou ""> <previous-tag ou "">
preparar() {
  cenario="$1"
  export PRECIOSAS_DIR="$base/$cenario/opt" PRECIOSAS_RUN="$base/$cenario/run" PRECIOSAS_ESPERA=1
  export S3="$base/$cenario/s3"
  export CHAMADAS="$base/$cenario/chamadas" NO_AR="$base/$cenario/no-ar" IMAGENS="$base/$cenario/imagens"
  mkdir -p "$PRECIOSAS_DIR"
  cp "$raiz"/host/* "$PRECIOSAS_DIR/" 2>/dev/null
  chmod 0755 "$PRECIOSAS_DIR"/*.sh 2>/dev/null
  echo "certificado falso" > "$PRECIOSAS_DIR/rds-ca.pem"
  : > "$CHAMADAS"
  echo "$2" > "$NO_AR"
  if [ -n "$2" ]; then echo "$2" > "$PRECIOSAS_DIR/current-tag"; fi
  if [ -n "$3" ]; then echo "$3" > "$PRECIOSAS_DIR/previous-tag"; fi
  for t in "$NOVO" "$ANTIGO" "$VELHO"; do
    for r in backend admin site; do echo "$REGISTRO/preciosas-$r:$t"; done
  done > "$IMAGENS"
  printf 'caddy:2\nredis:%s\n%s/outro:%s\n' "$VELHO" "$REGISTRO" "$VELHO" >> "$IMAGENS"
  # 12 parâmetros: obriga a dividir em mais de uma chamada (o SSM aceita 10 nomes).
  jq -n --arg r "$REGISTRO" '{
    domain_name: "exemplo.test", aws_region: "us-east-2", config_bucket: "balde", ecr_registry: $r,
    environment: {NODE_ENV: "production", DB_HOST: "db.exemplo.test"},
    secret_parameters: ({DB_PASSWORD: "/preciosas/prod/db-password", SITE_PROXY_SECRET: "/preciosas/prod/site-proxy-secret"}
      + ([range(10) | {key: "EXTRA_\(.)", value: "/preciosas/prod/extra-\(.)"}] | from_entries))
  }' > "$PRECIOSAS_DIR/env.json"
  # O bucket tem tudo diferente do que está ativo, e um arquivo a mais.
  mkdir -p "$S3" "$PRECIOSAS_RUN"
  cp "$PRECIOSAS_DIR"/*.* "$S3/"
  rm "$S3/rds-ca.pem"
  for f in compose.yml Caddyfile deploy.sh render-env.sh; do
    cp "$PRECIOSAS_DIR/$f" "$S3/$f"
    echo "# versao-nova" >> "$S3/$f"
  done
  echo novo > "$S3/arquivo-novo.conf"
  jq '.environment.DB_HOST = "db-novo.exemplo.test"' "$PRECIOSAS_DIR/env.json" > "$S3/env.json"
  for f in backend admin site; do echo "ANTIGO=1" > "$PRECIOSAS_RUN/$f.env"; done
  fotografar > "$base/$cenario/antes"
}

# Conteúdo e modo de tudo o que está ativo: arquivos da máquina, tags e .env.
fotografar() {
  find "$PRECIOSAS_DIR" "$PRECIOSAS_RUN"/*.env -type f | sort | while read -r f; do
    echo "$f $(cksum < "$f") $(stat -c %a "$f" 2>/dev/null || stat -f %Lp "$f")"
  done | grep -v '/compose-[0-9a-f]*\.env '
}
intacto() { diff "$base/$cenario/antes" <(fotografar); }

rodar() {
  saida="$(env PATH="$falsos:$PATH" "$@" 2>&1)"
  rc=$?
}

conferir() {
  local nome="$1"
  shift
  if "$@"; then
    echo "ok   - $cenario: $nome"
  else
    echo "FAIL - $cenario: $nome"
    falhas=$((falhas + 1))
    printf '%s\n' "$saida" | sed 's/^/       | /'
  fi
}

passou() { [ "$rc" -eq 0 ]; }
falhou() { [ "$rc" -ne 0 ] && [ "$rc" -lt 126 ]; }
chamou() { grep -q -- "$1" "$CHAMADAS"; }
nao_chamou() { ! grep -q -- "$1" "$CHAMADAS"; }
vezes() { [ "$(grep -c -- "$2" "$CHAMADAS")" -eq "$1" ]; }
disse() { grep -q -- "$1" <<< "$saida"; }
nao_disse() { ! disse "$1"; }
tag() { [ "$(cat "$PRECIOSAS_DIR/$1" 2>/dev/null)" = "$2" ]; }
sem_arquivo() { [ ! -e "$1" ]; }
antes() { # <padrão A> antes de <padrão B>
  local a b
  a="$(grep -n -m1 -- "$1" "$CHAMADAS" | cut -d: -f1)"
  b="$(grep -n -m1 -- "$2" "$CHAMADAS" | cut -d: -f1)"
  [ -n "$a" ] && [ -n "$b" ] && [ "$a" -lt "$b" ]
}
modo() { # stat difere entre macOS e Linux
  [ "$(stat -c %a "$1" 2>/dev/null || stat -f %Lp "$1")" = "$2" ]
}

# ------------------------------------------------------------ cenários
preparar sucesso "$ANTIGO" "$VELHO"
rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída 0" passou
conferir "current-tag = novo" tag current-tag "$NOVO"
conferir "previous-tag = antigo" tag previous-tag "$ANTIGO"
conferir "sincroniza antes de ler os segredos" antes "aws s3 sync s3://balde/host/" "aws ssm"
conferir "lê os segredos antes de baixar" antes "aws ssm" "compose pull"
conferir "login antes de baixar" antes "docker login" "compose pull"
conferir "baixa antes de migrar" antes "compose pull" "migracao"
conferir "migra com a imagem nova" chamou "compose run .*migracao.* tag=$NOVO"
conferir "migra antes de subir" antes "migracao" "compose up"
conferir "grava a cópia no disco antes de dar o nome a ela" chamou "^sync sem-copia antigos"
conferir "grava os arquivos promovidos no disco antes de trocar" antes "^sync copia-pronta novos" "compose up"
conferir "sobe com os arquivos novos" chamou "compose up .*arquivos=novos"
conferir "migra com os .env novos, ainda fora dos ativos" chamou "migracao.* env=novo"
conferir "sobe com os .env ativos" chamou "compose up .* env=run"
conferir "arquivos novos ativos" grep -q versao-nova "$PRECIOSAS_DIR/Caddyfile"
conferir "env.json novo em uso" grep -q '^DB_HOST=db-novo' "$PRECIOSAS_RUN/backend.env"
conferir "não deixa cópias para trás" bash -c '[ -z "$(find "$PRECIOSAS_DIR" "$PRECIOSAS_RUN" -mindepth 1 -type d)" ]'
conferir "pega a trava uma vez só" vezes 1 "^flock"
conferir "sobe uma vez, com a tag nova" vezes 1 "compose up .*tag=$NOVO"
conferir "nenhum outro up" vezes 1 "compose up"
conferir "refaz o bit de execução" test -x "$PRECIOSAS_DIR/imds-block.sh"
conferir "divide os nomes em chamadas de até 10" vezes 2 "aws ssm get-parameters"
conferir "saída sem o registro (ID da conta)" nao_disse "$REGISTRO"
conferir "saída sem o texto da migração" nao_disse "SEGREDO-NA-SAIDA"
for s in backend admin site; do
  conferir "$s.env com modo 0600" modo "$PRECIOSAS_RUN/$s.env" 600
done
conferir "segredo com caracteres especiais fica literal" \
  grep -qxF "DB_PASSWORD=\$val#'or\"/preciosas/prod/db-password" "$PRECIOSAS_RUN/backend.env"
conferir "backend valida o certificado do banco" grep -q '^DB_SSL_CA_PATH=/' "$PRECIOSAS_RUN/backend.env"
conferir "site recebe o segredo do proxy" grep -q '^SITE_PROXY_SECRET=.' "$PRECIOSAS_RUN/site.env"
conferir "site não recebe a senha do banco" bash -c '! grep -q DB_ "$PRECIOSAS_RUN/site.env"'
conferir "painel recebe o segredo do proxy" grep -q '^SITE_PROXY_SECRET=.' "$PRECIOSAS_RUN/admin.env"
conferir "painel confia em um salto (o Caddy)" grep -qx 'TRUST_PROXY_HOPS=1' "$PRECIOSAS_RUN/admin.env"
conferir "painel não recebe outro segredo" \
  bash -c '! grep preciosas/prod "$PRECIOSAS_RUN/admin.env" | grep -vq "^SITE_PROXY_SECRET="'
conferir "Caddy não confia em X-Forwarded-For do cliente" bash -c '! grep -q trusted_proxies "$PRECIOSAS_DIR/Caddyfile"'
conferir "sem usuário de aplicação, a migração usa o mesmo do backend" \
  diff "$PRECIOSAS_RUN/backend.env" "$PRECIOSAS_RUN/migracao.env"

preparar usuario_da_aplicacao "$ANTIGO" "$VELHO"
for f in "$PRECIOSAS_DIR/env.json" "$S3/env.json"; do
  jq '.environment += {DB_USER: "preciosas_app", DB_MASTER_USER: "dono"}
      | .secret_parameters += {DB_APP_PASSWORD: "/preciosas/prod/db-app-password"}' "$f" > "$f.x" && mv "$f.x" "$f"
done
rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída 0" passou
conferir "backend conecta com o usuário da aplicação" grep -qx "DB_USER=preciosas_app" "$PRECIOSAS_RUN/backend.env"
conferir "a senha do backend é a da aplicação" grep -q '^DB_PASSWORD=.*db-app-password$' "$PRECIOSAS_RUN/backend.env"
conferir "backend não recebe a senha do administrador" \
  bash -c '! grep -q "preciosas/prod/db-password\|DB_MASTER_USER\|DB_APP_" "$PRECIOSAS_RUN/backend.env"'
conferir "migração conecta como administrador" grep -qx "DB_USER=dono" "$PRECIOSAS_RUN/migracao.env"
conferir "migração tem a senha do administrador" grep -q '^DB_PASSWORD=.*/db-password$' "$PRECIOSAS_RUN/migracao.env"
conferir "migração sabe qual usuário preparar" grep -qx "DB_APP_USER=preciosas_app" "$PRECIOSAS_RUN/migracao.env"
conferir "migração tem a senha da aplicação" grep -q '^DB_APP_PASSWORD=.*db-app-password$' "$PRECIOSAS_RUN/migracao.env"
conferir "migracao.env com modo 0600" modo "$PRECIOSAS_RUN/migracao.env" 600
conferir "o compose dá o migracao.env só à tarefa de migração" \
  test "$(grep -c 'migracao.env' "$PRECIOSAS_DIR/compose.yml")" -eq 1

preparar parametro_ausente "$ANTIGO" "$VELHO"
PARAMETRO_AUSENTE=/preciosas/prod/db-password rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "não baixa" nao_chamou "compose pull"
conferir "não sobe" nao_chamou "compose up"
conferir "diz qual parâmetro falta" disse "/preciosas/prod/db-password"
conferir "nenhum arquivo ativo mudou" intacto
conferir "current-tag = antigo" tag current-tag "$ANTIGO"

preparar sync_falha "$ANTIGO" ""
FALHA_SYNC=1 rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "não chega ao docker" nao_chamou "^docker"
conferir "sync parcial não muda nenhum arquivo ativo" intacto

preparar compose_invalido "$ANTIGO" ""
FALHA_COMPOSE=1 rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "não baixa" nao_chamou "compose pull"
conferir "nenhum arquivo ativo mudou" intacto

preparar pull_falha "$ANTIGO" ""
FALHA_PULL=1 rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "não migra" nao_chamou "migracao"
conferir "não sobe" nao_chamou "compose up"

preparar caddyfile_invalido "$ANTIGO" ""
FALHA_CADDYFILE=1 rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "valida o Caddyfile novo" chamou "caddy validate .*arquivos=novos"
conferir "nenhum arquivo ativo mudou" intacto
conferir "não migra" nao_chamou "migracao"
conferir "não sobe" nao_chamou "compose up"

preparar migracao_falha "$ANTIGO" "$VELHO"
FALHA_MIGRACAO=1 rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "nenhum arquivo ativo mudou" intacto
conferir "não sobe" nao_chamou "compose up"
conferir "current-tag = antigo" tag current-tag "$ANTIGO"
conferir "previous-tag intacta" tag previous-tag "$VELHO"
conferir "apaga a imagem que não entrou" chamou "image rm $REGISTRO/preciosas-backend:$NOVO"
conferir "mantém a imagem no ar" nao_chamou "image rm .*:$ANTIGO"

preparar health_falha "$ANTIGO" "$VELHO"
TAG_DOENTE="$NOVO" rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "dois up" vezes 2 "compose up"
conferir "o segundo com a tag antiga" bash -c 'grep "compose up" "$CHAMADAS" | sed -n 2p | grep -q "tag='"$ANTIGO"'"'
conferir "current-tag = antigo" tag current-tag "$ANTIGO"
conferir "previous-tag intacta" tag previous-tag "$VELHO"
conferir "não apaga a versão no ar" nao_chamou "image rm .*:$ANTIGO"
conferir "a volta usa o compose.yml antigo" chamou "compose up .*tag=$ANTIGO arquivos=antigos"
conferir "compose.yml antigo no disco" bash -c '! grep -q versao-nova "$PRECIOSAS_DIR/compose.yml"'
conferir "arquivo que só a versão nova tinha some" sem_arquivo "$PRECIOSAS_DIR/arquivo-novo.conf"
conferir ".env refeitos do env.json antigo" grep -qx "DB_HOST=db.exemplo.test" "$PRECIOSAS_RUN/backend.env"
conferir "arquivos da máquina iguais aos de antes" \
  bash -c 'diff <(grep "/opt/" "$1") <(grep "/opt/" <<< "$2")' _ "$base/$cenario/antes" "$(fotografar)"
conferir "não deixa cópias para trás" bash -c '[ -z "$(find "$PRECIOSAS_DIR" "$PRECIOSAS_RUN" -mindepth 1 -type d)" ]'

preparar primeiro_deploy_health_falha "" ""
TAG_DOENTE="$NOVO" rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "um só up (sem volta)" vezes 1 "compose up"
conferir "explica que não há versão anterior" disse "não há versão anterior"
conferir "sem current-tag" sem_arquivo "$PRECIOSAS_DIR/current-tag"

preparar limpeza "$ANTIGO" "$VELHO"
rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída 0" passou
conferir "remove só as três imagens velhas" vezes 3 "docker image rm"
for r in backend admin site; do
  conferir "remove preciosas-$r velha" chamou "docker image rm $REGISTRO/preciosas-$r:$VELHO"
done

preparar mesma_tag "$NOVO" "$ANTIGO"
rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída 0" passou
conferir "previous-tag continua a antiga" tag previous-tag "$ANTIGO"
conferir "não apaga a anterior" nao_chamou "image rm .*:$ANTIGO"

preparar mesma_tag_config_ruim "$NOVO" "$ANTIGO"
TAG_DOENTE="$NOVO" rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "volta aos arquivos antigos" chamou "compose up .*arquivos=antigos"

preparar tag_invalida "$ANTIGO" ""
rodar "$PRECIOSAS_DIR/deploy.sh" 'main; reboot'
conferir "saída diferente de 0" falhou
conferir "não chama nada" test ! -s "$CHAMADAS"

preparar deploy_em_andamento "$ANTIGO" ""
OCUPADO=1 rodar "$PRECIOSAS_DIR/deploy.sh" "$NOVO"
conferir "saída diferente de 0" falhou
conferir "não chama aws nem docker" nao_chamou "^aws\|^docker"

preparar boot "$ANTIGO" ""
rodar "$PRECIOSAS_DIR/deploy.sh" --boot
conferir "saída 0" passou
conferir "sobe a versão atual" chamou "compose up .*tag=$ANTIGO"
conferir "não sincroniza, não baixa e não migra" nao_chamou "s3 sync\|compose pull\|migracao"
conferir "current-tag = antigo" tag current-tag "$ANTIGO"

preparar boot_doente "$ANTIGO" ""
TAG_DOENTE="$ANTIGO" rodar "$PRECIOSAS_DIR/deploy.sh" --boot
conferir "saída 0: o systemd não repete" passou
conferir "avisa que não respondeu" disse "não respondeu"

preparar boot_up_falha "$ANTIGO" ""
FALHA_UP=1 rodar "$PRECIOSAS_DIR/deploy.sh" --boot
conferir "saída diferente de 0: o systemd repete" falhou

preparar boot_ssm_falha "$ANTIGO" ""
PARAMETRO_AUSENTE=/preciosas/prod/db-password rodar "$PRECIOSAS_DIR/deploy.sh" --boot
conferir "saída diferente de 0: o systemd repete" falhou

# Queda de energia no meio da troca: arquivos novos ativos, cópia dos antigos guardada.
preparar boot_troca_interrompida "$ANTIGO" ""
mkdir "$PRECIOSAS_DIR/.anterior"
cp -p "$PRECIOSAS_DIR"/*.* "$PRECIOSAS_DIR/Caddyfile" "$PRECIOSAS_DIR/.anterior/"
echo ./arquivo-novo.conf > "$PRECIOSAS_DIR/.anterior/.novos"
cp "$S3/compose.yml" "$S3/arquivo-novo.conf" "$PRECIOSAS_DIR/"
rodar "$PRECIOSAS_DIR/deploy.sh" --boot
conferir "saída 0" passou
conferir "sobe com os arquivos antigos" chamou "compose up .*tag=$ANTIGO arquivos=antigos"
conferir "arquivo novo some" sem_arquivo "$PRECIOSAS_DIR/arquivo-novo.conf"

# ------------------------------------------------------------ documento do SSM (o que o GitHub consegue mandar rodar)
documento="$raiz/bootstrap/ssm-deploy.json"
padrao="$(jq -r .parameters.sha.allowedPattern "$documento" 2>/dev/null)"
comando="$(jq -r '.mainSteps[].inputs.runCommand[]' "$documento" 2>/dev/null)"
aceita() { [ -n "$padrao" ] && [[ "$1" =~ $padrao ]]; }
recusa() { [ -n "$padrao" ] && [[ ! "$1" =~ $padrao ]]; }

preparar documento_ssm "$ANTIGO" ""
conferir "aceita um SHA completo" aceita "$NOVO"
for ruim in "" main --boot "abc1234" "$NOVO; reboot" "\$(reboot)" "$NOVO"$'\n'reboot; do
  conferir "recusa '$ruim'" recusa "$ruim"
done
conferir "o parâmetro vira variável de ambiente (agente novo)" \
  test "$(jq -r .parameters.sha.interpolationType "$documento" 2>/dev/null)" = ENV_VAR
# Agente novo troca {{ sha }} por $SSM_sha; agente antigo, pelo valor (já validado). Os dois têm de funcionar.
for troca in '$SSM_sha' "$NOVO"; do
  preparar documento_ssm "$ANTIGO" ""
  script="${comando//'{{ sha }}'/$troca}"
  rodar SSM_sha="$NOVO" sh -c "${script//\/opt\/preciosas/$PRECIOSAS_DIR}"
  conferir "com $troca: saída 0" passou
  conferir "com $troca: põe o SHA no ar" tag current-tag "$NOVO"
done
preparar documento_ssm_deploy_falha "$ANTIGO" ""
script="${comando//'{{ sha }}'/$NOVO}"
FALHA_MIGRACAO=1 rodar sh -c "${script//\/opt\/preciosas/$PRECIOSAS_DIR}"
conferir "falha do deploy chega ao Systems Manager" falhou

cenario=workflow
fluxo="$raiz/../.github/workflows/deploy.yml"
conferir "usa o documento próprio" grep -q -- '--document-name preciosas-deploy' "$fluxo"
conferir "não usa o documento de shell livre" bash -c '! grep -q AWS-RunShellScript "$1"' _ "$fluxo"
conferir "os dois jobs no environment production" test "$(grep -c '^    environment: production$' "$fluxo")" -eq 2

echo
[ "$falhas" -eq 0 ] && echo "tudo certo" || echo "$falhas falha(s)"
exit $((falhas > 0 ? 1 : 0))
