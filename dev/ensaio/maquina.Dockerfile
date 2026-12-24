# A "instância" do ensaio: mesma versão maior do Docker que o Amazon Linux 2023 instala (25) e o mesmo Compose
# do user_data.
FROM docker:25-dind
RUN apk add --no-cache bash jq curl coreutils flock
ARG COMPOSE_VERSION COMPOSE_SHA256
RUN p=/usr/local/lib/docker/cli-plugins/docker-compose \
  && mkdir -p "$(dirname "$p")" \
  && curl -fsSL --retry 5 -o "$p" "https://github.com/docker/compose/releases/download/$COMPOSE_VERSION/docker-compose-linux-aarch64" \
  && echo "$COMPOSE_SHA256  $p" | sha256sum -c - \
  && chmod 0755 "$p"
# Na instância quem garante esta ordem é o preciosas-imds.service: o bloqueio entra antes do Docker.
RUN printf '#!/bin/sh\nset -e\n/bin/bash /ensaio/host/imds-block.sh\nexec dockerd-entrypoint.sh "$@"\n' > /usr/local/bin/ligar \
  && chmod 0755 /usr/local/bin/ligar
ENTRYPOINT ["ligar"]
