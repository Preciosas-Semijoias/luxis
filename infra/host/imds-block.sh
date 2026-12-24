#!/bin/bash
# Só o backend (172.28.0.10) alcança os metadados da instância, e com eles as credenciais do papel IAM.
# Roda antes do Docker (preciosas-imds.service). O Docker cria a DOCKER-USER se ela faltar e preserva as
# regras que já existem. Pode rodar quantas vezes for preciso.
#
# A regra vale para qualquer contêiner de qualquer rede, não só da 172.28.0.0/24. A própria máquina não
# passa por aqui (o tráfego dela não é encaminhado).
set -euo pipefail

regra=(! -s 172.28.0.10/32 -d 169.254.169.254/32 -j DROP)

iptables -w -n -L DOCKER-USER >/dev/null 2>&1 || iptables -w -N DOCKER-USER
iptables -w -C DOCKER-USER "${regra[@]}" 2>/dev/null || iptables -w -I DOCKER-USER 1 "${regra[@]}"
