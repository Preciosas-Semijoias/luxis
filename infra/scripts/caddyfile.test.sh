#!/usr/bin/env bash
# Testa infra/host/Caddyfile com o Caddy de verdade (a imagem do compose.yml) em http, com backend, painel
# e site falsos em uma rede própria: teto do corpo e cabeçalhos de segurança. Precisa de Docker.
set -uo pipefail

raiz="$(cd "$(dirname "$0")/.." && pwd)"
imagem="$(sed -n 's/^ *image: \(caddy:.*\)$/\1/p' "$raiz/host/compose.yml")"
nome="preciosas-caddyfile-$$"
base="$(mktemp -d)"
falhas=0
trap 'docker rm -f "$nome" "$nome-falsos" >/dev/null 2>&1; docker network rm "$nome" >/dev/null 2>&1; rm -rf "$base"' EXIT

# Lê o corpo inteiro antes de responder, como os três serviços fazem.
printf '%s\n' '{' '  admin off' '}' ':3000 {' '  reverse_proxy 127.0.0.1:3001 {' '    request_buffers 4MB' '  }' '}' \
  ':3001 {' '  respond "ok"' '}' > "$base/falsos"

docker network create "$nome" >/dev/null || exit 1
docker run -d --name "$nome-falsos" --network "$nome" --network-alias backend --network-alias admin \
  --network-alias site -v "$base/falsos:/etc/caddy/Caddyfile:ro" "$imagem" >/dev/null || exit 1
docker run -d --name "$nome" --network "$nome" -p 127.0.0.1::80 -e PRECIOSAS_DOMAIN=preciosas.test \
  -e PRECIOSAS_ESQUEMA=http:// -v "$raiz/host/Caddyfile:/etc/caddy/Caddyfile:ro" "$imagem" >/dev/null || exit 1
porta="$(docker port "$nome" 80/tcp | head -n1 | sed 's/.*://')"
url="http://127.0.0.1:$porta/"
for _ in $(seq 50); do curl -s -o /dev/null -H 'Host: api.preciosas.test' "$url" && break; sleep 0.2; done

head -c 1000000 /dev/zero > "$base/cabe"
head -c 2000000 /dev/zero > "$base/grande"

conferir() { # descrição, obtido, esperado
  if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FALHA $1 (obtido '$2', esperado '$3')"; falhas=$((falhas + 1)); fi
}
status() { curl -s -o /dev/null -w '%{http_code}' -H "Host: $1" "${@:2}" "$url"; }
cabecalho() { curl -s -D - -o /dev/null -H "Host: $1" "$url" | tr -d '\r' | sed -n "s/^$2: //Ip"; }

for host in api.preciosas.test app.preciosas.test preciosas.test www.preciosas.test; do
  conferir "$host aceita corpo de 1 MB" "$(status "$host" --data-binary "@$base/cabe")" 200
  conferir "$host recusa corpo de 2 MB" "$(status "$host" --data-binary "@$base/grande")" 413
  conferir "$host recusa 2 MB sem Content-Length" \
    "$(status "$host" -H 'Transfer-Encoding: chunked' --data-binary "@$base/grande")" 413
  conferir "$host manda HSTS" "$(cabecalho "$host" Strict-Transport-Security)" "max-age=31536000"
done
conferir "painel não pode ser emoldurado" "$(cabecalho app.preciosas.test X-Frame-Options)" DENY
conferir "painel manda nosniff" "$(cabecalho app.preciosas.test X-Content-Type-Options)" nosniff
conferir "painel limita o Referer" "$(cabecalho app.preciosas.test Referrer-Policy)" strict-origin-when-cross-origin

echo "falhas: $falhas"
[ "$falhas" -eq 0 ]
