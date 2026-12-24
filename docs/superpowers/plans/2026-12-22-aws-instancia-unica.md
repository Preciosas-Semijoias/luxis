# Produção numa instância única — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O perfil `standard` passa a ser uma EC2 `t4g.small` mais RDS, com deploy manual por GitHub Actions.

**Architecture:** O Terraform (aplicado do repositório `luxis`) cria a instância, o banco e publica os arquivos da máquina (`infra/host/`) num bucket privado. As imagens são construídas no repositório da marca; o workflow manda a instância rodar `deploy.sh <sha>` via Systems Manager. Quatro contêineres: Caddy, backend, painel e site.

**Tech Stack:** Terraform ≥ 1.10 (AWS provider 6), Amazon Linux 2023 ARM64, Docker Compose, Caddy 2, Bash, GitHub Actions com OIDC, SSM.

**Spec:** `docs/superpowers/specs/2026-12-22-aws-instancia-unica-fotos-design.md`

**Depende de:** `2026-12-22-fotos-variantes-no-envio.md` concluído (o ensaio da tarefa 4 exige zero chamadas a `/_next/image`).

## Global Constraints

- `t4g.small`, 30 GB gp3 cifrado, 2 GB de swap, Elastic IP, entrada só 80 e 443, sem SSH.
- RDS PostgreSQL 16 `db.t4g.micro`, 20 GB, privado, TLS, backup 7 dias, `deletion_protection` e `prevent_destroy`, **sem senha gerenciada pelo RDS**.
- IMDSv2 obrigatório, limite de saltos 2, **só o backend alcança os metadados**.
- Custo ≤ US$ 45/mês. Região `us-east-2`.
- Recursos com prefixo `luxis`. Repositório público: sem segredo, ID de conta, `*.tfstate`, `*.tfvars`.
- **Nenhuma tarefa roda `apply`, compra domínio ou muda o plano da conta.**
- `terraform fmt -check`, `terraform test`, `tflint --recursive`, `checkov` 3.4.15 e `free-guard.test.sh` passam ao fim de cada tarefa de infra.
- O perfil `free` não ganha recurso pago nem muda o que já está aplicado.

## Review Focus

- Reinício da instância: a pilha volta sozinha e o bloqueio de metadados já está ativo antes dos contêineres (tarefas 3 e 4).
- Migração que falha: a versão anterior continua no ar e o job fica vermelho (tarefa 4).
- Imagem nova que não passa no `/health`: volta à anterior (tarefa 4).
- Parâmetro ausente no SSM: o deploy aborta antes de tocar nos contêineres (tarefa 4).
- Disco enchendo com imagens antigas: ficam só a atual e a anterior (tarefa 4).

---

### Task 1: Banco sem senha rotativa

**Files:** Modify `infra/modules/database/{main,variables,outputs}.tf`, `infra/envs/prod/main.tf`; Test `infra/envs/prod/tests/profiles.tftest.hcl`

**Interfaces:**
- Produces: saídas `module.database[0].password_parameter_arn` e `password_parameter_name` (SSM SecureString `/luxis/prod/db-password`); somem `master_secret_arn`. Saída `manages_master_password` (bool, para o teste).

- [ ] **Step 1:** Em `run "standard_sem_dominio"`, asserts: `module.database[0].manages_master_password == false` e `can(regex("db-password", module.database[0].password_parameter_name))`.
- [ ] **Step 2:** `terraform -chdir=infra/envs/prod test` → FAIL.
- [ ] **Step 3:** `random_password` (48, sem especiais) → `password` do RDS e `aws_ssm_parameter` SecureString; remover `manage_master_user_password`. Criar `aws_cloudwatch_log_group` `/aws/rds/instance/luxis-db/postgresql` com retenção 30 e `depends_on` da instância para ele. No módulo `backend` (ainda existente), trocar o segredo por esse parâmetro.
- [ ] **Step 4:** `terraform test` → PASS. **Step 5:** Commit `fix(infra): senha do banco estável em SSM`.

### Task 2: Módulo `app_host` e fim do ECS

**Files:**
- Create: `infra/modules/app_host/{main,variables,outputs,versions}.tf`, `infra/modules/app_host/user_data.sh.tftpl`
- Modify: `infra/modules/{network,base,media,dns,auth}/*.tf`, `infra/envs/prod/{main,variables,outputs}.tf`, `tests/profiles.tftest.hcl`
- Delete: `infra/modules/backend/`, `infra/modules/frontends/`

**Interfaces:**
- Consumes: `password_parameter_arn` (tarefa 1).
- Produces:
  - `module.app_host[0]`: `role_name`, `instance_id`, `public_ip`, `config_bucket`, `cpf_kms_alias`, `cpf_kms_key_policy`, `environment_variables` (mapa não sensível do backend, mesmos nomes e valores que o módulo `backend` injeta hoje, mais `EMAIL_RESET_PASSWORD_URL`), `instance_type`, `metadata_hop_limit`, `open_ports`.
  - Objetos no bucket de configuração: todo `infra/host/**` sob `host/`, mais `host/env.json` (o `environment_variables`, nomes dos parâmetros secretos, registro ECR e domínio).
  - Tag da instância `Name = luxis-app`.
- Saídas novas para os testes: `module.media.price_class` e `module.auth.email_sending_account`.
- O job `infracost` do `ci.yml` passa a informar `--terraform-var domain_name=exemplo.test`, porque `standard` sem domínio vira erro.
- Saem as variáveis `frontend_hosting`, `github_access_token`, `enable_auto_build`, `image_tag`, `app_port`, `*_trust_proxy_hops`, `site_enabled`.

- [ ] **Step 1: Reescrever os testes dos perfis.** `standard` sem domínio passa a ser **erro** de validação (`expect_failures = [var.domain_name]`). `standard` com `exemplo.test`: asserts para `instance_type == "t4g.small"`, `metadata_hop_limit == 2`, `open_ports == [80, 443]`, `cpf_kms_alias == "alias/luxis-cpf"`, `environment_variables["CPF_VAULT_PROVIDER"] == "kms"`, `["TRUST_PROXY_HOPS"] == "1"`, `["EMAIL_RESET_PASSWORD_URL"] == "https://app.exemplo.test/reset-password"`, `["CORS_ORIGINS"] == "https://app.exemplo.test,https://exemplo.test,https://www.exemplo.test"`, `module.media.task_policy_attachment_count == 1`, `module.media.price_class == "PriceClass_All"`, `module.auth.email_sending_account == "DEVELOPER"`. `free`: `length(module.app_host) == 0` e `module.auth.email_sending_account == "COGNITO_DEFAULT"`. Manter os testes de CORS sem curinga e da política do KMS.
- [ ] **Step 2:** `terraform test` → FAIL.
- [ ] **Step 3: Implementar.**
  - `app_host`: AMI pelo parâmetro público SSM do AL2023 ARM64 (`ignore_changes = [ami]`); `user_data_replace_on_change = false`; `metadata_options { http_tokens = "required", http_put_response_hop_limit = 2 }`; EIP; recuperação automática.
  - Papel: permissões que o módulo `backend` dá hoje à tarefa (Cognito `Admin*`, KMS com a chave do CPF, Location, SES) mais leitura dos parâmetros `/luxis/prod/*`, leitura do bucket de configuração, pull dos três ECR, `AmazonSSMManagedInstanceCore` e `CloudWatchAgentServerPolicy`.
  - Chave KMS, `jwt-secret` e `site-proxy-secret` vêm do módulo `backend` sem mudar política nem nomes.
  - `user_data`: swap, Docker, plugin Compose (o AL2023 não o empacota: baixar versão fixada e conferir o SHA-256), agente do CloudWatch, atualização de segurança semanal com reinício de madrugada (`America/Sao_Paulo`), copiar `host/` do bucket para `/opt/luxis` e rodar `/opt/luxis/setup.sh`.
  - `base`: ECR `luxis-admin` e `luxis-site` com a mesma política de ciclo do backend (nos dois perfis; a guarda do free já admite ECR).
  - `dns`: registros A de `api`, `app`, apex e `www` para o EIP; sem ACM nem alias de ALB.
  - `auth`: `ses_from_identity_arn = local.is_standard ? module.email.domain_identity_arn : ""`, remetente `nao-responda@<domínio>`.
  - `media`: `price_class = "PriceClass_All"`; a política se anexa a `app_host.role_name`.
- [ ] **Step 4:** Todas as verificações de infra → PASS.
- [ ] **Step 5:** Commit `feat(infra): perfil standard em instância única`.

### Task 3: Alarmes da instância

**Files:** Modify `infra/modules/monitoring/{main,variables,outputs}.tf`, `infra/envs/prod/main.tf`; Test `profiles.tftest.hcl`

**Interfaces:** Consumes `module.app_host[0].instance_id`. Produces saída `alarm_names`.

- [ ] **Step 1:** Assert no `standard`: `toset(module.monitoring[0].alarm_names) == toset(["luxis-instancia-status","luxis-cpu-alta","luxis-memoria-alta","luxis-disco-alto","luxis-rds-disco-baixo","luxis-rds-conexoes-altas"])`.
- [ ] **Step 2:** `terraform test` → FAIL.
- [ ] **Step 3:** Trocar os alarmes de ALB e ECS. Status: `StatusCheckFailed` > 0 (3×60 s) com ação de recuperação; CPU > 80% (2×300 s); memória > 85% e disco > 80% pelas métricas do agente (namespace `CWAgent`). Orçamentos iguais.
- [ ] **Step 4:** → PASS. **Step 5:** Commit `feat(infra): alarmes da instância`.

### Task 4: Arquivos da máquina

**Files:**
- Create: `infra/host/{compose.yml,Caddyfile,setup.sh,render-env.sh,deploy.sh,imds-block.sh,luxis-imds.service,luxis-app.service,cloudwatch-agent.json}`
- Create: `infra/scripts/deploy.test.sh`, `dev/ensaio.sh`
- Modify: `.github/workflows/ci.yml` (rodar `deploy.test.sh`)

**Interfaces:**
- Consumes: `host/env.json` e a tag `luxis-app` (tarefa 2).
- Produces: na instância, `/opt/luxis/deploy.sh <git-sha>` (saída 0 = no ar na tag pedida). Estado em `/opt/luxis/current-tag` e `previous-tag`.

Decisões fixas:
- Uma só rede Docker, `172.28.0.0/24`; o backend tem IP fixo `172.28.0.10`. `imds-block.sh` insere em `DOCKER-USER`: descartar destino `169.254.169.254` com origem na sub-rede e diferente de `172.28.0.10`. `luxis-imds.service` roda **antes** de `docker.service`.
- Caddy, painel e site: `cap_drop: [ALL]` (Caddy mantém `NET_BIND_SERVICE`).
- Hosts no Caddy: `api.` → `backend:3000`; `app.` → `admin:3000`; apex e `www.` → `site:3000`. Volume persistente em `/data`.
- Site recebe `BACKEND_URL=http://backend:3000`, `SITE_PROXY_SECRET`, `TRUST_PROXY_HOPS=1`, `NEXT_PUBLIC_SITE_URL`. Painel recebe `BACKEND_URL` e `NEXT_PUBLIC_API_URL=https://api.<domínio>`.
- `render-env.sh` grava em `/run/luxis/*.env` com modo 0600.

Ordem do `deploy.sh`: sincronizar `host/` do bucket → `render-env.sh` → login no ECR e `pull` das três imagens → migração (`docker compose run --rm backend npm run prod:migration:run`) → `up -d` → esperar `/health`, painel e site por até 180 s → gravar as tags → apagar imagens fora de {atual, anterior}. Falha antes do `up` sai sem tocar no que está no ar; falha depois volta à `current-tag`. Migração não é revertida.

- [ ] **Step 1: `deploy.test.sh`** com `docker`, `aws` e `curl` falsos no `PATH` que registram as chamadas:

```
sucesso            -> saída 0; current-tag=novo; previous-tag=antigo
parametro_ausente  -> saída ≠0; nenhuma chamada a "docker compose up" nem "pull"
migracao_falha     -> saída ≠0; nenhuma chamada a "up"; current-tag=antigo
health_falha       -> saída ≠0; segundo "up" com a tag antiga; current-tag=antigo
primeiro_deploy_health_falha -> saída ≠0; sem rollback; mensagem clara
limpeza            -> remove só tags fora de {novo, antigo}
```

- [ ] **Step 2:** `bash infra/scripts/deploy.test.sh` → FAIL.
- [ ] **Step 3:** Escrever os arquivos de `infra/host/`.
- [ ] **Step 4:** → PASS; `shellcheck infra/host/*.sh` sem avisos; `docker compose -f infra/host/compose.yml config` válido.
- [ ] **Step 5: `dev/ensaio.sh`** sobe o `infra/host/compose.yml` real dentro de um contêiner `docker:dind` com `--memory 1750m --memory-swap 1750m --cpus 2`, com Postgres e servidor de arquivos de mídia fora dele, Caddy em HTTP, e valores fictícios de Cognito e AWS. Banco: cópia do banco de dev. Carga: percorrer a loja, baixar as imagens e chamar `/products/page`, `/sales/page`, `/batches` e `/customers` com 30 requisições simultâneas. Ao fim imprime pico de memória e `oom_kill`, sai ≠0 se houver estouro, resposta ≠200 ou chamada a `/_next/image`, e remove tudo o que criou.
- [ ] **Step 6:** `bash dev/ensaio.sh` → `oom_kill 0`, todas 200, zero `/_next/image`.
- [ ] **Step 7:** Commit `feat(infra): pilha e deploy da instância`.

### Task 5: Deploy e verificação externa

**Files:**
- Create: `.github/workflows/deploy.yml`, `.github/workflows/uptime.yml`
- Delete: `.github/workflows/deploy-backend.yml`, `deploy-frontends.yml`
- Modify: `infra/bootstrap/{main,variables}.tf`, `psj/`: nada (os workflows entram no repositório da marca por PR)

**Interfaces:** Consumes `deploy.sh <sha>` (tarefa 4) e a tag `luxis-app`.

- [ ] **Step 1: Bootstrap.** `github_repository` vira `github_repositories` (lista; padrão `["Gabriel-Aguiar-Reis/luxis", "Preciosas-Semijoias/luxis"]`), só `refs/heads/main`. Trocar as permissões de ECS e `PassRole` por `ssm:SendCommand` (documento `AWS-RunShellScript` e instâncias com tag `Name=luxis-app`), `ssm:GetCommandInvocation` e `ec2:DescribeInstances`. `terraform -chdir=infra/bootstrap validate` → PASS.
- [ ] **Step 2: `deploy.yml`.** Gatilho **só** `workflow_dispatch`; job condicionado a `vars.DEPLOY_ENABLED == 'true'`; `concurrency: deploy` sem cancelar. Constrói as três imagens `linux/arm64` (runner `ubuntu-24.04-arm`), envia com a tag do SHA (pula se já existe), acha a instância pela tag, envia `/opt/luxis/deploy.sh <sha>`, espera o comando e imprime a saída; status diferente de `Success` falha o job. Variáveis: `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION`, `PUBLIC_DOMAIN`. Ações fixadas por SHA, como nos workflows atuais.
- [ ] **Step 3: `uptime.yml`.** A cada 15 min e `workflow_dispatch`; condicionado a `vars.UPTIME_ENABLED == 'true'`; `curl -fsS --retry 3` em `https://api.<d>/health`, `https://<d>/` e `https://app.<d>/`.
- [ ] **Step 4:** `actionlint .github/workflows/*.yml` → sem erros.
- [ ] **Step 5:** Commit `feat(ci): deploy manual para a instância`.

### Task 6: Roteiro e documentação

**Files:** Modify `docs/AWS-ATIVACAO.md`, `docs/OPERATIONS.md`, `docs/ARCHITECTURE.md`, `infra/README.md`, `render.yaml` (apagar), `README.md`/`README.PT_BR.md` se citarem Render, ECS ou Amplify.

- [ ] **Step 1:** Reescrever o roteiro na ordem: orçamentos; MFA; domínio e zona; SES (DKIM e pedido de saída do modo de teste); upgrade do plano; `bootstrap` e `apply`; variáveis no repositório da marca e PR dos workflows; primeiro deploy; primeiro administrador (`docker compose run --rm -e SUPERUSER_... backend node dist/src/shared/infra/database/seeds/superuser.bootstrap.js` por sessão do Systems Manager, sem gravar a senha); conferências pós-`apply` da spec, incluindo provar que `docker compose exec site` **não** alcança `169.254.169.254`; restaurar o banco; recriar a instância. Marcar `[CUSTO]` e `[IRREVERSÍVEL]` como hoje.
- [ ] **Step 2:** `grep -rniE 'fargate|amplify|\bALB\b|render\.com' docs/*.md infra/README.md README*.md` → só menções históricas intencionais.
- [ ] **Step 3:** Commit `docs(infra): roteiro da instância única`.

### Task 7: Limite de login por cliente no painel

Pedido do usuário durante a execução. Roda antes da tarefa 5.

**Files:** Modify `frontend/src/app/api/{auth/login,auth/reset-password,backend/[...path]}/route.ts`, `infra/host/{render-env.sh,compose.yml}`; Create um helper só de servidor em `frontend/src/lib/`.

**Interfaces:** Consumes o mecanismo que o site já usa (`x-luxis-client-ip` + `x-luxis-proxy-secret`, `SITE_PROXY_SECRET`, `ClientIpThrottlerGuard`).

- [ ] Testes: as três rotas enviam o IP certo; cabeçalhos forjados pelo navegador e prefixo falso no `X-Forwarded-For` não valem; sem segredo não vai cabeçalho; IPs diferentes têm cotas de login separadas e o mesmo IP é barrado depois de 5.
- [ ] O painel recebe `SITE_PROXY_SECRET`, `TRUST_PROXY_HOPS=1` e chama o backend por `BACKEND_URL`.
- [ ] Conferir a rota `api/auth/reset-password` (chama `/api/auth/reset-password`, que o backend não tem).
