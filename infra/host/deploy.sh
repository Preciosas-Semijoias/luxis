#!/bin/bash
# Põe uma versão no ar: /opt/preciosas/deploy.sh <git-sha>   (saída 0 = no ar na versão pedida)
# No boot, preciosas-app.service chama: deploy.sh --boot      (sobe a versão atual, sem baixar nada)
#
# Os arquivos novos chegam a uma área separada e só viram os ativos na hora de trocar os contêineres.
# Falha antes disso: nenhum arquivo ativo muda. Falha depois: voltam os arquivos anteriores e a current-tag.
# Migração não é revertida: ela precisa funcionar também com a versão anterior do backend.
#
# A saída padrão só tem os passos, porque o workflow a imprime num log que pode ser público. O detalhe
# (que cita o ID da conta e pode citar dados do banco) fica em /run/preciosas/deploy.log, só para o root.
set -euo pipefail

DIR="${PRECIOSAS_DIR:-/opt/preciosas}"
RUN="${PRECIOSAS_RUN:-/run/preciosas}"
ESPERA="${PRECIOSAS_ESPERA:-180}"
DETALHE="$RUN/deploy.log"
NOVOS="$DIR/.novo"          # arquivos da máquina recém-baixados
NOVOS_ENV="$RUN/novo"       # .env montados com eles (tmpfs)
ANTERIOR="$DIR/.anterior"   # cópia dos ativos; só existe enquanto uma troca não termina

log() { printf '%s %s\n' "$(date -u +%H:%M:%S)" "$*"; }
ler() { if [ -f "$DIR/$1" ]; then cat "$DIR/$1"; fi; }
gravar() {
  printf '%s\n' "$2" > "$DIR/$1.tmp"
  mv -f "$DIR/$1.tmp" "$DIR/$1"
}

# passo <descrição> <comando...>: comando com a saída no arquivo de detalhe.
passo() {
  log "$1"
  shift
  "$@" >> "$DETALHE" 2>&1 < /dev/null
}

# usar <pasta dos arquivos> <pasta dos .env>: de onde a pilha é lida daqui em diante.
usar() {
  BASE="$1"
  ENVS="$2"
  AWS_DEFAULT_REGION="$(jq -er .aws_region "$BASE/env.json")" &&
    DOMINIO="$(jq -er .domain_name "$BASE/env.json")" &&
    REGISTRO="$(jq -er .ecr_registry "$BASE/env.json")" &&
    export AWS_DEFAULT_REGION
}

# pilha <tag> <argumentos do docker compose...>
pilha() {
  local tag="$1" arquivo="$RUN/compose-$1.env"
  shift
  cat > "$arquivo" <<ENV
AWS_REGION=$AWS_DEFAULT_REGION
PRECIOSAS_DOMAIN=$DOMINIO
PRECIOSAS_RUN=$ENVS
PRECIOSAS_BACKEND_IMAGE=$REGISTRO/preciosas-backend:$tag
PRECIOSAS_ADMIN_IMAGE=$REGISTRO/preciosas-admin:$tag
PRECIOSAS_SITE_IMAGE=$REGISTRO/preciosas-site:$tag
CADDYFILE_SHA=$(sha256sum "$BASE/Caddyfile" | cut -d' ' -f1)
ENV
  # O Compose lê o compose.yml (e um compose.override.yml, se houver) da pasta corrente.
  # PRECIOSAS_RUN também no ambiente: o valor herdado venceria o do --env-file.
  (cd "$BASE" && PRECIOSAS_RUN="$ENVS" docker compose --env-file "$arquivo" "$@")
}

montar_env() { PRECIOSAS_DIR="$BASE" PRECIOSAS_RUN="$ENVS" "$BASE/render-env.sh"; }

# ------------------------------------------------------------ arquivos da máquina
sincronizar() {
  rm -rf "$NOVOS" "$NOVOS_ENV" || return 1
  aws s3 sync "s3://$(jq -er .config_bucket "$DIR/env.json")/host/" "$NOVOS/" --no-progress || return 1
  # O S3 não guarda o bit de execução.
  find "$NOVOS" -name '*.sh' -exec chmod 0755 {} + || return 1
  # Quem traz a CA do banco é o setup.sh, não o bucket.
  if [ -f "$DIR/rds-ca.pem" ] && [ ! -f "$NOVOS/rds-ca.pem" ]; then cp -p "$DIR/rds-ca.pem" "$NOVOS/"; fi
}

listar() { (cd "$1" && find . -type f ! -path './.*' ! -name '*.tmp' ! -name current-tag ! -name previous-tag); }

# copiar <origem> <destino>: arquivo a arquivo, cada um trocado de uma vez.
copiar() {
  local lista f
  lista="$(listar "$1")" || return 1
  while read -r f; do
    mkdir -p "$(dirname "$2/$f")" && cp -p "$1/$f" "$2/$f.tmp" && mv -f "$2/$f.tmp" "$2/$f" || return 1
  done <<< "$lista"
}

guardar() {
  local f
  rm -rf "$ANTERIOR" "$ANTERIOR.tmp" && mkdir "$ANTERIOR.tmp" && copiar "$DIR" "$ANTERIOR.tmp" || return 1
  # Os que a volta tem de apagar.
  listar "$NOVOS" | while read -r f; do
    if [ ! -e "$DIR/$f" ]; then echo "$f"; fi
  done > "$ANTERIOR.tmp/.novos" || return 1
  # No disco antes de valer: numa queda de energia, a cópia não pode aparecer com arquivos vazios.
  sync && mv "$ANTERIOR.tmp" "$ANTERIOR"
}

restaurar() {
  local f
  while read -r f; do rm -f "$DIR/$f"; done < "$ANTERIOR/.novos"
  copiar "$ANTERIOR" "$DIR" && rm -rf "$ANTERIOR"
}

# O sync garante os arquivos no disco antes da troca; depois dela a cópia anterior é apagada.
promover() { copiar "$NOVOS" "$DIR" && mv -f "$NOVOS_ENV"/*.env "$RUN/" && sync; }

# Um deploy interrompido (queda de energia, processo morto) no meio da troca.
desfazer_interrompido() {
  if [ -d "$ANTERIOR" ]; then passo "Desfazendo a troca de arquivos de um deploy interrompido" restaurar; fi
}

# Os .env antigos são refeitos do env.json antigo; se o SSM não responder, vale a cópia guardada.
voltar_arquivos() {
  restaurar && usar "$DIR" "$RUN" || return 1
  montar_env || cp -p "$RUN"/anterior/*.env "$RUN/"
}

entrar_no_ecr() { aws ecr get-login-password | docker login --username AWS --password-stdin "$REGISTRO"; }

baixar() {
  pilha "$1" pull --quiet backend admin site &&
    pilha "$1" pull --quiet --policy missing caddy
}

subir() { pilha "$1" up -d --remove-orphans --pull never; }

responde() { curl -fsS -o /dev/null --max-time 5 "$@"; }

# Endereços fixos do compose.yml. No Caddy basta ele responder na porta 80 (em produção, o redirecionamento
# para HTTPS): o primeiro certificado pode levar mais que o prazo daqui.
saudavel() {
  responde http://172.28.0.10:3000/health &&
    responde http://172.28.0.11:3000/ &&
    responde http://172.28.0.12:3000/ &&
    responde -H "Host: api.$DOMINIO" http://127.0.0.1/health
}

esperar() {
  local fim=$((SECONDS + ESPERA))
  until saudavel; do
    [ "$SECONDS" -lt "$fim" ] || return 1
    sleep 3
  done
}

# limpar <tags a manter...>: apaga as outras imagens preciosas-* deste registro.
limpar() {
  local ref
  docker image ls --format '{{.Repository}}:{{.Tag}}' | while read -r ref; do
    case "$ref" in
      "$REGISTRO"/preciosas-backend:* | "$REGISTRO"/preciosas-admin:* | "$REGISTRO"/preciosas-site:*)
        case " $* " in
          *" ${ref##*:} "*) ;;
          *) docker image rm "$ref" || true ;;
        esac
        ;;
    esac
  done
}

deploy() {
  local novo="$1" atual anterior
  trap 'rm -rf "$NOVOS" "$NOVOS_ENV" "$RUN/anterior"' EXIT
  atual="$(ler current-tag)"
  anterior="$(ler previous-tag)"

  # Antes de trocar os contêineres.
  abortar() {
    log "ERRO: $1. Nada foi trocado; no ar: ${atual:-nenhuma versão}. Detalhe na instância: $DETALHE"
    passo "Apagando as imagens que não entraram" limpar "$atual" "$anterior" || true
    exit 1
  }

  usar "$NOVOS" "$NOVOS_ENV" || {
    REGISTRO=
    abortar "env.json inválido"
  }
  [ -s "$NOVOS/rds-ca.pem" ] || abortar "falta $DIR/rds-ca.pem (rode $DIR/setup.sh)"
  if ! passo "Lendo os segredos" montar_env; then
    grep '^Parâmetro ausente' "$DETALHE" || true
    abortar "não deu para montar as variáveis"
  fi
  passo "Conferindo o compose.yml" pilha "$novo" config --quiet || abortar "compose.yml inválido"
  passo "Entrando no ECR" entrar_no_ecr || abortar "login no ECR"
  passo "Baixando as imagens de $novo" baixar "$novo" || abortar "imagem não encontrada ou download interrompido"
  passo "Conferindo o Caddyfile" pilha "$novo" run --rm --no-deps -T caddy \
    caddy validate --config /etc/caddy/Caddyfile || abortar "Caddyfile inválido"
  passo "Rodando a migração" pilha "$novo" run --rm --no-deps -T migracao npm run prod:migration:run ||
    abortar "migração falhou (log em /preciosas/migrations)"

  # Daqui em diante os arquivos novos são os ativos.
  passo "Guardando os arquivos atuais" guardar || abortar "não deu para guardar os arquivos atuais"
  mkdir -p "$RUN/anterior"
  cp -p "$RUN"/*.env "$RUN/anterior/" 2>/dev/null || true
  if passo "Ativando os arquivos novos" promover &&
    usar "$DIR" "$RUN" &&
    passo "Trocando os contêineres" subir "$novo" &&
    passo "Esperando backend, painel, site e Caddy (até $ESPERA s)" esperar; then
    if [ "$novo" != "$atual" ]; then
      anterior="$atual"
      if [ -n "$anterior" ]; then gravar previous-tag "$anterior"; fi
    fi
    gravar current-tag "$novo"
    rm -rf "$ANTERIOR"
    # Permite usar "docker compose ps" etc. à mão em /opt/preciosas.
    cp "$RUN/compose-$novo.env" "$DIR/.env"
    passo "Apagando imagens antigas" limpar "$novo" "$anterior" || true
    log "No ar: $novo"
    return 0
  fi

  log "ERRO: $novo não respondeu. Logs em /preciosas/{backend,admin,site,caddy}; detalhe na instância: $DETALHE"
  docker ps -a >> "$DETALHE" 2>&1 || true
  if [ -z "$atual" ]; then
    rm -rf "$ANTERIOR"
    log "Primeiro deploy: não há versão anterior para voltar. Os contêineres ficaram de pé para diagnóstico."
    exit 1
  fi
  if passo "Voltando aos arquivos anteriores" voltar_arquivos &&
    passo "Voltando a $atual" subir "$atual" && passo "Esperando a versão anterior" esperar; then
    log "De volta a $atual, com os arquivos anteriores. A migração de $novo, se houve, continua aplicada."
  else
    log "ERRO: a versão anterior ($atual) também não respondeu. O sistema pode estar fora do ar."
  fi
  passo "Apagando as imagens que não entraram" limpar "$atual" "$anterior" || true
  exit 1
}

boot() {
  local atual
  atual="$(ler current-tag)"
  if [ -z "$atual" ]; then
    log "Nenhum deploy feito ainda."
    return 0
  fi
  desfazer_interrompido
  usar "$DIR" "$RUN"
  # Falha até aqui (SSM, up): sai com erro e o systemd tenta de novo.
  passo "Lendo os segredos" montar_env
  passo "Subindo $atual" subir "$atual"
  # A partir daqui não segura a trava nem falha: repetir não cura uma versão doente, e o conserto é um deploy.
  exec 9>&-
  if passo "Esperando a pilha responder" esperar; then
    log "No ar: $atual"
  else
    log "AVISO: $atual subiu, mas não respondeu em $ESPERA s. Logs em /preciosas/{backend,admin,site,caddy}."
  fi
}

principal() {
  if [ $# -ne 1 ] || { [ "$1" != --boot ] && [[ ! "$1" =~ ^[0-9a-f]{7,40}$ ]]; }; then
    echo "uso: $0 <git-sha>" >&2
    exit 2
  fi

  mkdir -p "$RUN"
  chmod 0700 "$RUN"
  # Token do ECR em memória, não em /root/.docker.
  export DOCKER_CONFIG="$RUN/docker"
  export COMPOSE_PROGRESS=plain

  # Segunda metade do deploy, já no script novo: a trava veio aberta no descritor 9.
  if [ -n "${PRECIOSAS_SINCRONIZADO:-}" ]; then
    deploy "$1"
    return
  fi

  # Um de cada vez. O boot espera um deploy em curso; o deploy só espera o "up" do boot.
  exec 9> "$RUN.lock"
  if [ "$1" = --boot ]; then
    flock -w 900 9
    boot
    return
  fi
  if ! flock -w 60 9; then
    log "ERRO: já há um deploy em andamento."
    exit 1
  fi
  : > "$DETALHE"
  desfazer_interrompido
  AWS_DEFAULT_REGION="$(jq -er .aws_region "$DIR/env.json")"
  export AWS_DEFAULT_REGION
  if ! passo "Sincronizando os arquivos da máquina" sincronizar; then
    rm -rf "$NOVOS"
    log "ERRO: não deu para sincronizar. Nada foi trocado. Detalhe na instância: $DETALHE"
    exit 1
  fi
  # Continua no deploy.sh que acabou de chegar.
  PRECIOSAS_SINCRONIZADO=1 PRECIOSAS_DIR="$DIR" PRECIOSAS_RUN="$RUN" exec "$NOVOS/deploy.sh" "$1"
}

principal "$@"
