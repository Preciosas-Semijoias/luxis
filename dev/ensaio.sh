#!/usr/bin/env bash
# Ensaio da produção (perfil standard) nesta máquina, sem AWS: os arquivos reais de infra/host/ rodando num
# contêiner com o tamanho da t4g.small (1750 MB, 2 CPUs, sem swap).
#
#   bash dev/ensaio.sh
#   ENSAIO_MANTER_IMAGENS=1 bash dev/ensaio.sh   guarda as imagens e o builder para a próxima rodada
#   ENSAIO_CPUS_DEPLOY=0.4 bash dev/ensaio.sh    os dois deploys com a CPU da base da t4g.small (sem créditos)
#
# Constrói as três imagens de produção, copia o banco de dev (só leitura), faz dois deploys, confere o bloqueio
# dos metadados, aplica carga, força um deploy com defeito (tem de voltar sozinho) e reinicia a "instância".
# Precisa do Postgres de dev no ar, de um Mac/Linux ARM64 e de uns 2 GB livres no Docker.
#
# Tudo o que cria se chama ensaio-* e é removido no fim. A rede é interna: nada daqui alcança a AWS.
# O que NÃO ensaia: systemd, setup.sh, HTTPS, CloudWatch, SSM/ECR/S3 reais, desempenho.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

MEMORIA=1750m
CPUS_DEPLOY="${ENSAIO_CPUS_DEPLOY:-2}"
V1=1111111
V2=2222222
RUIM=3333333
MAQUINA=ensaio-maquina
CONTEINERES=(ensaio-maquina ensaio-postgres ensaio-registro ensaio-carregador ensaio-apoio ensaio-carga)
REDES=(ensaio-rede ensaio-imds)
VOLUME=ensaio-docker
BUILDER=ensaio-builder
REGISTRO=ensaio-registro:5000
IMAGENS=(ensaio-backend ensaio-admin ensaio-site ensaio-caddy ensaio-maquina)
DE_FORA=(registry:2 moby/buildkit:buildx-stable-1)
MANTER="${ENSAIO_MANTER_IMAGENS:-}"

log() { printf '\n== %s\n' "$*"; }
morrer() {
  echo "ensaio: $*" >&2
  exit 1
}
docker_no_ar() { # <contêiner>
  for _ in $(seq 60); do
    if docker exec "$1" docker info >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  morrer "o Docker de $1 não subiu"
}
tem_imagem() { docker image inspect "$1" >/dev/null 2>&1; }

# ------------------------------------------------------------ antes de criar qualquer coisa
[ "$(docker info --format '{{.Architecture}}')" = aarch64 ] || morrer "precisa de Docker em ARM64, como a instância"
docker exec preciosas-postgres-1 pg_isready -q -U postgres || morrer "o Postgres de dev não está no ar (npm run dev:up)"
for c in "${CONTEINERES[@]}"; do
  if docker container inspect "$c" >/dev/null 2>&1; then morrer "já existe um contêiner $c; remova-o antes"; fi
done

tmp="$(mktemp -d)"
baixadas=()
for i in "${DE_FORA[@]}"; do tem_imagem "$i" || baixadas+=("$i"); done

limpar() {
  rc=$?
  set +e
  if [ "$rc" -ne 0 ] && docker container inspect "$MAQUINA" >/dev/null 2>&1; then
    echo "--- detalhe do último deploy"
    docker exec "$MAQUINA" sh -c 'grep -vE "^(Deleted|Untagged):" /run/preciosas/deploy.log | tail -n 40'
    echo "--- contêineres"
    docker exec "$MAQUINA" docker ps -a
    for s in backend admin site caddy; do
      echo "--- $s"
      docker exec "$MAQUINA" docker logs --tail 15 "preciosas-$s-1" 2>&1 | cut -c1-400
    done
  fi
  echo
  echo "Removendo o que o ensaio criou"
  docker rm -fv "${CONTEINERES[@]}" >/dev/null 2>&1
  docker network rm "${REDES[@]}" >/dev/null 2>&1
  docker volume rm "$VOLUME" >/dev/null 2>&1
  if [ -z "$MANTER" ]; then
    docker buildx rm "$BUILDER" >/dev/null 2>&1
    docker image rm "${IMAGENS[@]}" >/dev/null 2>&1
    if [ "${#baixadas[@]}" -gt 0 ]; then docker image rm "${baixadas[@]}" >/dev/null 2>&1; fi
  fi
  rm -rf "$tmp"
  exit "$rc"
}
trap limpar EXIT
trap 'exit 130' INT TERM

# ------------------------------------------------------------ imagens
# Builder próprio: tem teto de memória, para não derrubar os contêineres de dev, e leva o cache embora quando
# é removido.
construir() { # <nome> <Dockerfile> <contexto> [--build-arg ...]
  local nome="$1" arquivo="$2" contexto="$3"
  shift 3
  if [ -n "$MANTER" ] && tem_imagem "$nome"; then
    echo "$nome: reaproveitada"
    return
  fi
  docker buildx build --builder "$BUILDER" --load -q -t "$nome" -f "$arquivo" "$@" "$contexto"
}

# Dockerfile real de um front-end, só que sem a checagem de tipos do `next build`: ela sozinha passa de 1,6 GB
# e não muda o JavaScript gerado (o CI já confere os tipos).
sem_tipos() { # <pasta>
  local novo="$tmp/$1.Dockerfile"
  awk -v pasta="$1" '$0 == "RUN npm run build -w " pasta {
    print "RUN sed -i \"s/reactStrictMode: true,/reactStrictMode: true, typescript: { ignoreBuildErrors: true },/\" " pasta "/next.config.ts \\"
    print "  && grep -q ignoreBuildErrors " pasta "/next.config.ts"
    achou = 1
  } { print } END { exit !achou }' "$1/Dockerfile" > "$novo" || morrer "$1/Dockerfile mudou: ajuste sem_tipos()"
  cp "$1/Dockerfile.dockerignore" "$novo.dockerignore"
  echo "$novo"
}

log "Construindo as imagens (demora alguns minutos)"
docker buildx inspect "$BUILDER" >/dev/null 2>&1 ||
  docker buildx create --name "$BUILDER" --driver docker-container \
    --driver-opt "memory=${ENSAIO_MEMORIA_BUILD:-1700m}" >/dev/null
tf=infra/modules/app_host/main.tf
construir ensaio-maquina dev/ensaio/maquina.Dockerfile dev/ensaio \
  --build-arg "COMPOSE_VERSION=$(sed -n 's/^ *compose_version *= *"\(.*\)"/\1/p' "$tf")" \
  --build-arg "COMPOSE_SHA256=$(sed -n 's/^ *compose_sha256 *= *"\(.*\)"/\1/p' "$tf")"
construir ensaio-backend backend/Dockerfile .
construir ensaio-admin "$(sem_tipos frontend)" . \
  --build-arg NEXT_PUBLIC_API_URL=http://api.ensaio.test --build-arg NEXT_PUBLIC_SITE_URL=http://ensaio.test
construir ensaio-site "$(sem_tipos site)" . --build-arg NEXT_PUBLIC_SITE_URL=http://ensaio.test
# O builder parado não ocupa memória durante a carga.
docker buildx stop "$BUILDER"

# ------------------------------------------------------------ fora da máquina: registro, banco e apoio
log "Subindo registro, banco e apoio"
docker network create --internal ensaio-rede >/dev/null
docker network create --internal --subnet 169.254.169.0/24 ensaio-imds >/dev/null

docker run -d --name ensaio-registro --network ensaio-rede registry:2 >/dev/null
# Um Docker à parte leva as imagens ao registro: o do Mac não alcança a rede interna, e carregá-las na máquina
# pouparia o download que se quer ensaiar.
caddy="$(sed -n 's/^ *image: \(caddy:.*\)/\1/p' infra/host/compose.yml)"
tem_imagem "$caddy" || baixadas+=("$caddy")
docker pull -q "$caddy" >/dev/null
docker tag "$caddy" ensaio-caddy
docker run -d --name ensaio-carregador --privileged --network ensaio-rede -e DOCKER_TLS_CERTDIR= \
  --entrypoint dockerd-entrypoint.sh ensaio-maquina \
  dockerd --host unix:///var/run/docker.sock --insecure-registry "$REGISTRO" >/dev/null
docker_no_ar ensaio-carregador
empurrar() { # <imagem> <nome no registro>
  docker exec ensaio-carregador docker tag "$1" "$REGISTRO/$2"
  docker exec ensaio-carregador docker push -q "$REGISTRO/$2" >/dev/null
}
for r in caddy backend admin site; do
  docker save --platform linux/arm64 "ensaio-$r" | docker exec -i ensaio-carregador docker load -q
done
empurrar ensaio-caddy caddy:ensaio
for v in $V1 $V2 $RUIM; do
  for r in backend admin site; do empurrar "ensaio-$r" "preciosas-$r:$v"; done
done
# A versão com defeito: a migração passa, mas o painel não responde na porta 3000.
empurrar ensaio-caddy "preciosas-admin:$RUIM"
docker rm -fv ensaio-carregador >/dev/null

# CA própria, para o backend validar o certificado do banco como faz com o RDS.
openssl req -x509 -newkey rsa:2048 -nodes -days 2 -subj /CN=ensaio-ca \
  -keyout "$tmp/ca.key" -out "$tmp/ca.pem" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -subj /CN=ensaio-postgres \
  -keyout "$tmp/db.key" -out "$tmp/db.csr" 2>/dev/null
printf 'subjectAltName=DNS:ensaio-postgres\n' > "$tmp/san"
openssl x509 -req -in "$tmp/db.csr" -CA "$tmp/ca.pem" -CAkey "$tmp/ca.key" -CAcreateserial \
  -days 2 -extfile "$tmp/san" -out "$tmp/db.pem" 2>/dev/null

# Senha com caracteres que o Compose interpretaria se os .env não fossem lidos como "raw".
senha_db="ens\$aio#\"$(openssl rand -hex 12)"
docker create --name ensaio-postgres --network ensaio-rede --memory 512m \
  -e POSTGRES_PASSWORD="$senha_db" -e POSTGRES_DB=preciosas --entrypoint sh postgres:16-alpine -c \
  'chown postgres /db.key && chmod 600 /db.key && exec docker-entrypoint.sh postgres -c ssl=on -c ssl_cert_file=/db.pem -c ssl_key_file=/db.key' >/dev/null
docker cp -q "$tmp/db.key" ensaio-postgres:/db.key
docker cp -q "$tmp/db.pem" ensaio-postgres:/db.pem
docker start ensaio-postgres >/dev/null
# Pelo TCP: durante a inicialização o Postgres só escuta no soquete local.
until docker exec ensaio-postgres pg_isready -q -h 127.0.0.1 -U postgres; do sleep 1; done
docker exec preciosas-postgres-1 pg_dump -U postgres -Fc preciosas |
  docker exec -i ensaio-postgres pg_restore -U postgres -d preciosas --no-owner --exit-on-error
# As fotos do seed são de um site externo; aqui (só na cópia) viram mídia do sistema, para o loader agir.
docker exec ensaio-postgres psql -q -v ON_ERROR_STOP=1 -U postgres -d preciosas -c \
  "UPDATE product_model_images SET url = 'http://ensaio-apoio:4010/product-models/' || gen_random_uuid() || '.jpg'"

docker create --name ensaio-apoio --network ensaio-rede --user root node:26-bookworm-slim node /apoio.mjs >/dev/null
docker cp -q dev/ensaio/apoio.mjs ensaio-apoio:/apoio.mjs
docker network connect --ip 169.254.169.254 ensaio-imds ensaio-apoio
docker start ensaio-apoio >/dev/null

# ------------------------------------------------------------ a máquina
log "Ligando a máquina ($MEMORIA, 2 CPUs, sem swap)"
mkdir -p "$tmp/ensaio/extra"
cp -R infra/host "$tmp/ensaio/host"
cp "$tmp/ca.pem" "$tmp/ensaio/extra/rds-ca.pem"
# Só o que não existe fora da AWS: logs no CloudWatch, HTTPS e a imagem do Caddy no Docker Hub. O endereço do
# banco vai fixo porque o DNS da rede de fora não atravessa um Docker dentro do outro.
ip_banco="$(docker inspect -f '{{(index .NetworkSettings.Networks "ensaio-rede").IPAddress}}' ensaio-postgres)"
cat > "$tmp/ensaio/extra/compose.override.yml" <<Y
services:
  caddy:
    image: ensaio-registro:5000/caddy:ensaio
    environment: { PRECIOSAS_ESQUEMA: "http://" }
    logging: !override { driver: json-file }
  backend:
    extra_hosts: ["ensaio-postgres:$ip_banco"]
    logging: !override { driver: json-file }
  admin:
    logging: !override { driver: json-file }
  site:
    logging: !override { driver: json-file }
  migracao:
    extra_hosts: ["ensaio-postgres:$ip_banco"]
    logging: !override { driver: json-file }
Y
# As mesmas variáveis do módulo app_host, com valores fictícios.
cat > "$tmp/ensaio/extra/env.json" <<'J'
{
  "domain_name": "ensaio.test",
  "aws_region": "us-east-2",
  "config_bucket": "ensaio",
  "ecr_registry": "ensaio-registro:5000",
  "environment": {
    "NODE_ENV": "production",
    "PORT": "3000",
    "JWT_EXPIRATION_TIME": "1d",
    "CORS_ORIGINS": "https://ensaio.test,https://www.ensaio.test,https://app.ensaio.test",
    "AWS_REGION": "us-east-2",
    "DB_HOST": "ensaio-postgres",
    "DB_PORT": "5432",
    "DB_NAME": "preciosas",
    "DB_USER": "postgres",
    "EMAIL_PROVIDER": "ses",
    "EMAIL_FROM": "nao-responda@ensaio.test",
    "EMAIL_RESET_PASSWORD_URL": "https://app.ensaio.test/reset-password",
    "SES_CONFIGURATION_SET": "ensaio",
    "COGNITO_USER_POOL_ID": "us-east-2_ensaio",
    "COGNITO_ISSUER": "https://cognito-idp.us-east-2.amazonaws.com/us-east-2_ensaio",
    "COGNITO_BACKEND_CLIENT_ID": "ensaio",
    "CPF_KMS_KEY_ID": "alias/ensaio",
    "CPF_VAULT_PROVIDER": "kms",
    "TRUST_PROXY_HOPS": "1",
    "CUSTOMER_PURGE_ENABLED": "false",
    "LEAD_RETENTION_ENABLED": "false",
    "GEOCODING_PROVIDER": "aws",
    "MEDIA_BUCKET": "ensaio",
    "MEDIA_REGION": "us-east-2",
    "MEDIA_PUBLIC_BASE_URL": "http://ensaio-apoio:4010"
  },
  "secret_parameters": {
    "DB_PASSWORD": "/preciosas/prod/db-password",
    "JWT_SECRET": "/preciosas/prod/jwt-secret",
    "CPF_HASH_KEY": "/preciosas/prod/cpf-hash-key",
    "CPF_VAULT_KEY": "/preciosas/prod/cpf-vault-key",
    "COGNITO_BACKEND_CLIENT_SECRET": "/preciosas/prod/cognito/backend-client-secret",
    "SITE_PROXY_SECRET": "/preciosas/prod/site-proxy-secret"
  }
}
J
# Variável a mais ou a menos aqui esconderia um defeito da produção.
diff <(sed -n '/^  environment = merge(/,/^  )/s/^ *\([A-Z_]*\) *= .*/\1/p' "$tf" | sort) \
  <(jq -r '.environment | keys[]' "$tmp/ensaio/extra/env.json" | sort) ||
  morrer "as variáveis do ensaio (>) não são as do módulo app_host (<)"
jq -n --arg db "$senha_db" --arg jwt "$(openssl rand -hex 32)" --arg k1 "$(openssl rand -base64 32)" \
  --arg k2 "$(openssl rand -base64 32)" --arg site "$(openssl rand -hex 24)" '{Parameters: [
    {Name: "/preciosas/prod/db-password", Value: $db},
    {Name: "/preciosas/prod/jwt-secret", Value: $jwt},
    {Name: "/preciosas/prod/cpf-hash-key", Value: $k1},
    {Name: "/preciosas/prod/cpf-vault-key", Value: $k2},
    {Name: "/preciosas/prod/cognito/backend-client-secret", Value: "ficticio"},
    {Name: "/preciosas/prod/site-proxy-secret", Value: $site}
  ], InvalidParameters: []}' > "$tmp/ensaio/ssm.json"

docker create --name "$MAQUINA" --privileged --memory "$MEMORIA" --memory-swap "$MEMORIA" --cpus 2 \
  --network ensaio-rede --network-alias ensaio.test --network-alias www.ensaio.test \
  --network-alias app.ensaio.test --network-alias api.ensaio.test \
  -e DOCKER_TLS_CERTDIR= -v "$VOLUME:/var/lib/docker" ensaio-maquina \
  dockerd --host unix:///var/run/docker.sock --insecure-registry ensaio-registro:5000 >/dev/null
docker cp -q "$tmp/ensaio" "$MAQUINA:/ensaio"
docker cp -q dev/ensaio/aws "$MAQUINA:/usr/local/bin/aws"
docker network connect ensaio-imds "$MAQUINA"
docker start "$MAQUINA" >/dev/null

na_maquina() { docker exec "$MAQUINA" "$@"; }
docker_no_ar "$MAQUINA"
# O que o user_data faz: traz os arquivos e devolve o bit de execução.
na_maquina bash -c 'mkdir -p /opt/preciosas && cp /ensaio/host/* /ensaio/extra/* /opt/preciosas/ && chmod 0755 /opt/preciosas/*.sh'

# Memória em uso = total menos o cache de arquivos que o kernel pode descartar (a conta do `docker stats`).
medir() {
  docker exec -d "$MAQUINA" sh -c 'pico=0; while :; do
    uso=$(( $(cat /sys/fs/cgroup/memory.current) - $(sed -n "s/^inactive_file //p" /sys/fs/cgroup/memory.stat) ))
    if [ "$uso" -gt "$pico" ]; then pico=$uso; echo "$pico" > /tmp/pico.novo; mv /tmp/pico.novo "/tmp/pico-$(cat /tmp/fase)"; fi
    if [ -f /tmp/zerar ]; then rm /tmp/zerar; pico=0; fi
    sleep 0.5
  done'
}
fase() { na_maquina sh -c "echo $1 > /tmp/fase; touch /tmp/zerar"; sleep 1; }
pico_mb() { echo $(($(na_maquina cat "/tmp/pico-$1") / 1048576)); }
estouros() { na_maquina sed -n 's/^oom_kill //p' /sys/fs/cgroup/memory.events; }
na_maquina sh -c 'echo deploy > /tmp/fase'
medir

# ------------------------------------------------------------ deploys
# Com o processador consumido dá para estimar o deploy em outra máquina; o relógio daqui não representa a AWS.
cpu_us() { na_maquina sed -n 's/^usage_usec //p' /sys/fs/cgroup/cpu.stat; }
deploy_medido() { # <tag>
  local cpu inicio=$SECONDS
  cpu="$(cpu_us)"
  na_maquina /opt/preciosas/deploy.sh "$1"
  echo "deploy com $CPUS_DEPLOY CPU: $((SECONDS - inicio)) s de relógio, $((($(cpu_us) - cpu) / 1000000)) s de processador"
}
docker update --cpus "$CPUS_DEPLOY" "$MAQUINA" >/dev/null
log "Primeiro deploy ($V1)"
deploy_medido $V1
log "Segundo deploy ($V2), com o primeiro no ar"
deploy_medido $V2
docker update --cpus 2 "$MAQUINA" >/dev/null
[ "$(na_maquina cat /opt/preciosas/current-tag /opt/preciosas/previous-tag | tr '\n' ' ')" = "$V2 $V1 " ] ||
  morrer "current-tag/previous-tag erradas"

# ------------------------------------------------------------ metadados
log "Bloqueio dos metadados"
alcanca() { # <contêiner da pilha>: imprime sim ou nao
  if na_maquina docker exec "preciosas-$1-1" node -e \
    "fetch('http://169.254.169.254/latest/api/token',{method:'PUT',signal:AbortSignal.timeout(4000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"; then
    echo sim
  else
    echo nao
  fi
}
conferir_metadados() {
  local backend admin site caddy avulso
  backend="$(alcanca backend)" admin="$(alcanca admin)" site="$(alcanca site)" caddy=nao avulso=nao
  if na_maquina docker exec preciosas-caddy-1 wget -q -T 4 -O /dev/null http://169.254.169.254/; then caddy=sim; fi
  if na_maquina docker run --rm ensaio-registro:5000/caddy:ensaio wget -q -T 4 -O /dev/null http://169.254.169.254/; then avulso=sim; fi
  echo "alcançam: backend=$backend painel=$admin site=$site caddy=$caddy contêiner avulso=$avulso"
  [ "$backend $admin $site $caddy $avulso" = "sim nao nao nao nao" ] || morrer "bloqueio dos metadados errado"
}
conferir_metadados 2>/dev/null

# ------------------------------------------------------------ carga
log "Carga"
fase carga
docker create --name ensaio-carga --network ensaio-rede --memory 512m \
  -e ENSAIO_EMAIL=admin@preciosas.dev -e ENSAIO_SENHA=Preciosas@2026dev \
  node:26-bookworm-slim node /carga.mjs >/dev/null
docker cp -q dev/ensaio/carga.mjs ensaio-carga:/carga.mjs
carga=0
docker start -a ensaio-carga || carga=$?
if [ "$carga" -ne 0 ]; then na_maquina docker logs --tail 20 preciosas-backend-1 2>&1 | cut -c1-600; fi
na_maquina docker stats --no-stream --format '{{.Name}}: {{.MemUsage}}' | sed 's, /.*,,'
estouros_carga="$(estouros)"

# ------------------------------------------------------------ deploy com defeito e reinício
log "Deploy com defeito ($RUIM): tem de falhar e voltar a $V2"
fase volta
# Junto vem um compose.yml diferente, que a volta tem de desfazer.
na_maquina sh -c 'echo "# defeito" >> /ensaio/host/compose.yml'
if docker exec -e PRECIOSAS_ESPERA=45 "$MAQUINA" /opt/preciosas/deploy.sh $RUIM; then morrer "o deploy com defeito passou"; fi
[ "$(na_maquina cat /opt/preciosas/current-tag)" = $V2 ] || morrer "current-tag mudou"
if na_maquina grep -q defeito /opt/preciosas/compose.yml; then morrer "o compose.yml anterior não voltou"; fi
na_maquina curl -fsS -o /dev/null -H 'Host: app.ensaio.test' http://127.0.0.1/ || morrer "o painel não voltou"
imagens="$(na_maquina docker image ls --format '{{.Repository}}:{{.Tag}}' | grep -c /preciosas-)"
[ "$imagens" -eq 6 ] || morrer "esperava 6 imagens preciosas-* (atual e anterior), achei $imagens"
estouros_total="$(estouros)"
picos="deploys $(pico_mb deploy) MB, carga $(pico_mb carga) MB, volta $(pico_mb volta) MB"

log "Reinício da máquina: a pilha tem de voltar sozinha"
docker restart "$MAQUINA" >/dev/null
docker_no_ar "$MAQUINA"
voltou=""
for _ in $(seq 60); do
  if na_maquina curl -fsS -o /dev/null --max-time 5 -H 'Host: api.ensaio.test' http://127.0.0.1/health 2>/dev/null &&
    na_maquina curl -fsS -o /dev/null --max-time 5 -H 'Host: ensaio.test' http://127.0.0.1/ 2>/dev/null; then
    voltou=1
    break
  fi
  sleep 2
done
[ -n "$voltou" ] || morrer "a pilha não voltou depois do reinício"
echo "voltou sem ajuda; agora o que o preciosas-app.service faz:"
na_maquina /opt/preciosas/deploy.sh --boot
conferir_metadados 2>/dev/null
estouros_total=$((estouros_total + $(estouros)))

# ------------------------------------------------------------ resultado
log "Resultado"
echo "pico de memória: $picos (teto $MEMORIA)"
echo "oom_kill: $estouros_total (até o fim da carga: $estouros_carga)"
[ "$estouros_total" -eq 0 ] || morrer "houve estouro de memória"
[ "$carga" -eq 0 ] || morrer "a carga teve resposta errada ou chamada a /_next/image"
echo "ensaio aprovado"
