# Infraestrutura do sistema (Terraform / AWS)

Região padrão: `us-east-2`. Repositório público: nada de segredo, ID de conta, `*.tfstate` ou `*.tfvars` aqui.

## Perfis (`deployment_profile`)

| Perfil | O que cria | Custo |
|---|---|---|
| `free` (padrão) | ECR (três repositórios), mídia (S3 + CloudFront), grupos de log, parâmetros SSM Standard, Cognito (tier LITE), SES (identidades + configuration set + política `preciosas-ses-send`) | Zero (dentro do free tier) |
| `standard` | tudo do `free` + network, database, app_host, location, dns, monitoring. Exige `domain_name` e `alert_email` | Pago (≈ US$ 34/mês, mais CPU excedente do banco). **Só com ordem explícita do Gabriel.** |

### free × standard, módulo a módulo

| Módulo | `free` | `standard` |
|---|---|---|
| `base` | ECR `preciosas-backend`, `preciosas-admin` e `preciosas-site`, logs do backend e das migrações, SSM | igual |
| `auth` | Cognito com o remetente padrão | envia pelo SES (exige o domínio já verificado) |
| `email` | sim | sim |
| `media` | S3 privado + CloudFront, sem política IAM (não há backend) | + política `preciosas-media-write` no papel da instância |
| `network` | não | VPC `10.20.0.0/16`, 2 subnets públicas + 2 privadas, IGW, **sem NAT**, SGs `app`/`db`, flow logs opcionais (`enable_flow_logs`) |
| `database` | não | RDS Postgres 16 `db.t4g.micro`, 20 GB gp3, privado, SSL obrigatório, backup 7 dias, senha gerada pelo Terraform em SSM (**sem senha gerenciada pelo RDS**) |
| `app_host` | não | EC2 `t4g.small` com Elastic IP, papel IAM, KMS `alias/preciosas-cpf`, segredos `/preciosas/prod/jwt-secret` e `/preciosas/prod/site-proxy-secret`, bucket com os arquivos de `infra/host/`, logs dos contêineres |
| `location` | não | índice `preciosas-places` do Amazon Location (sem taxa fixa; cobra por busca) |
| `dns` | não | zona, registros A (`api`, `app`, domínio, `www`) e DKIM do SES |
| `monitoring` | só os Budgets (se `enable_budgets`) | SNS `preciosas-alerts` + 9 alarmes (instância e RDS) + Budgets (se `enable_budgets`) |

Teste dos perfis (sem AWS): `terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod test`
(`envs/prod/tests/profiles.tftest.hcl`, `command = plan` com `mock_provider`).

### Mídia do catálogo (módulo `media`)

Imagens originais em S3 privado (bloqueio total de acesso público, SSE-S3, CORS só de `CORS_ORIGINS`) servidas apenas pelo
CloudFront (OAC sigv4, `PriceClass_All`, cache de 1 ano em `product-models/*` e `campaigns/*`, chaves UUID imutáveis). O backend só pode
`s3:PutObject` e `s3:DeleteObject` em `product-models/*` e `campaigns/*` (política `preciosas-media-write`; `campaigns/*` guarda as imagens das campanhas sazonais); o envio do painel é por POST pré-assinado.
Variáveis injetadas no backend: `MEDIA_BUCKET`, `MEDIA_REGION`, `MEDIA_PUBLIC_BASE_URL`. Custo ≈ zero para uma loja pequena
(free tier de S3 e CloudFront). O `free-guard` permite os três tipos `aws_cloudfront_*` usados aqui.
Validado por `terraform test`; não confirmado na AWS.

## Decisões do standard

- **Instância única.** Uma EC2 com Docker Compose (Caddy, backend, painel e site) mais RDS, no lugar de serviços gerenciados que custariam mais que o
  dobro. Aceita-se queda de segundos no deploy. Decisão e alternativas: `docs/superpowers/specs/2026-12-22-aws-instancia-unica-fotos-design.md`.
- **Primeiro `apply` do `standard` em duas fases:** e-mail, zona e DKIM primeiro (`-target`), o resto depois que o SES verificar o domínio, porque o
  Cognito não aceita identidade não verificada. Passo a passo em `docs/AWS-ATIVACAO.md`, passo 3. Nunca `-target=module.dns` inteiro.
- **Arquivos da máquina** em `infra/host/`: vão para o bucket no `apply` e para a instância em cada deploy. Mudar o `user_data` só para e religa a máquina; o
  script não roda de novo.
- **Metadados da instância:** IMDSv2, limite de 2 saltos, e `imds-block.sh` bloqueia todos os contêineres menos o backend (IP fixo `172.28.0.10`).
- **CPU `standard` na instância:** sem créditos ela cai para a base (20%) e fica lenta, mas nunca há cobrança à parte. Em `unlimited` o pior caso somaria
  ≈ US$ 47/mês e passaria do teto de US$ 45. A instância nova começa sem créditos: ver `docs/AWS-ATIVACAO.md`, passo 8.
- **CPU do RDS:** a classe T4g é sempre `unlimited`, sem como desligar (até ≈ US$ 99/mês a mais no pior caso). O alarme `preciosas-rds-cpu-excedente` avisa antes da cobrança.
- **Sem suporte estendido do RDS** (`engine_lifecycle_support`): por padrão ele seria cobrado sozinho a partir de 2029-03-01 (≈ US$ 146/mês). Desligado, a AWS
  atualiza a versão maior do Postgres quando o suporte padrão do 16 acabar (2029-02-28); atualize antes, com ensaio.
- **KMS do CPF** mora no módulo `app_host` (rotação automática e `prevent_destroy`, alias `alias/preciosas-cpf`), só no standard.
- **`prevent_destroy`** no RDS e na chave KMS: voltar de `standard` para `free` **falha de propósito**. Ver `docs/AWS-ATIVACAO.md`, passo 12.
- **`SITE_PROXY_SECRET`:** parâmetro `/preciosas/prod/site-proxy-secret` (SecureString, 48 caracteres, `ignore_changes = [value]`), lido por backend, **site** e
  **painel**. O valor só existe no estado remoto cifrado e no SSM. `TRUST_PROXY_HOPS` é `1` nos três (o Caddy); um CDN na frente exigiria mudar o código.
- **`CORS_ORIGINS`:** `https://app.<dominio>`, `https://<dominio>`, `https://www.<dominio>` e `extra_cors_origins`.
- **Rotinas de LGPD:** `customer_purge_enabled` e `lead_retention_enabled` (padrão `true`) viram `CUSTOMER_PURGE_ENABLED`/`LEAD_RETENTION_ENABLED`.
- **Amazon Location:** módulo `location` (`enable_place_index`, padrão `true`) cria o índice e o backend ganha `LOCATION_PLACE_INDEX`, `GEOCODING_PROVIDER=aws`
  e a permissão `geo:SearchPlaceIndexForText` só nesse índice. `intended_use = "Storage"` (US$ 4,00/mil buscas) porque o backend **grava**
  as coordenadas; `"SingleUse"` (US$ 0,50/mil) não permite gravar. `enable_place_index = false`: o backend usa a tabela de capitais por UF.
- **KMS do CPF e `EncryptionContext`:** a política da chave dá controle à conta (IAM) e **nega** `Encrypt`, `Decrypt`, `GenerateDataKey` e
  `GenerateDataKeyWithoutPlaintext` a quem não enviar as chaves de contexto de `cpf_kms_required_context_keys` (condição
  `ForAllValues:StringNotEquals` em `kms:EncryptionContextKeys`, uma negação por chave; **não fixa valores**, pois o id da cliente varia).
  Padrão `["purpose"]`: o backend manda `purpose` em toda cifra e decifra, e `customer_id` só nas cifras novas (dado legado decifra só com `purpose`).
  Quando não houver mais dado legado, acrescente `"customer_id"` à lista. `ReEncrypt` não é coberto (nenhum papel o recebe). O papel da instância
  não tem `kms:Encrypt` (o backend só usa `GenerateDataKey` e `Decrypt`). **Nunca verificado contra o KMS real.**
- **Imagens:** `backend/`, `frontend/` e `site/Dockerfile`, ARM64, construídas no repositório da marca por `.github/workflows/deploy.yml` (manual, nasce
  desativado: `DEPLOY_ENABLED`). `NEXT_PUBLIC_*` entram por `--build-arg`. O papel do GitHub (`infra/bootstrap`) só confia num job do Environment `production` de `Preciosas-Semijoias/luxis`, na `main`.
- **O que o GitHub manda a instância rodar:** só o documento SSM `preciosas-deploy` (`bootstrap/ssm-deploy.json`): um parâmetro, `sha`, preso a `^[0-9a-f]{40}$`, que vira `/opt/preciosas/deploy.sh <sha>`. O papel não usa o `AWS-RunShellScript`. **Limite:** quem assume o papel ainda envia imagens novas ao ECR e as publica, e o código dos contêineres (o backend) lê os segredos da aplicação. Por isso a aprovação no environment e a proteção da `main` importam. O Session Manager e o `AWS-RunShellScript` continuam disponíveis para você, com as suas credenciais.
- **Migração:** serviço avulso `migracao` do Compose, rodado pelo `deploy.sh` antes de trocar os contêineres, nunca no boot do backend.
- **Banco no backend:** `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` (`preciosas_app`, sem posse das tabelas) e `DB_PASSWORD` (SSM `/preciosas/prod/db-app-password`; o administrador, `/preciosas/prod/db-password`, vai só para a tarefa `migracao`), com a CA do RDS conferida (`DB_SSL_CA_PATH`).
- Os nomes de variáveis de ambiente de Cognito (`COGNITO_*`) e CPF (`CPF_KMS_KEY_ID`, `CPF_HASH_KEY`, `CPF_VAULT_KEY`) são os adotados
  pela infra; o backend deve ler esses nomes (ou o Terraform é ajustado).
- **Alarmes e SNS:** o tópico `preciosas-alerts` **não é cifrado**: o CloudWatch não publica em tópico cifrado com a chave gerenciada
  `alias/aws/sns`, e uma chave própria custaria ~US$ 1/mês. O envio por e-mail ainda precisa ser validado no primeiro apply.
- **Budgets:** US$ 45 e 90 mensais (no `free`, também 20), só por e-mail (sem `budget actions`). O de 45 é o teto do projeto e só avisa em 100% real ou previsto; os outros, em
  50/80/100% real e 100% previsto. Medem o gasto sem descontar o crédito promocional, que esconderia tudo até acabar.
- **Custo:** sem NAT, Container Insights, Performance Insights, Multi-AZ, WAF, Shield, GuardDuty; flow logs desligados por padrão.

## Estrutura

- `bootstrap/`: aplicado uma vez, com estado **local** (não versionado). Cria o bucket de estado
  (versionado, SSE-KMS com chave gerenciada pela AWS, sem acesso público, TLS obrigatório) e o
  provedor OIDC do GitHub com o papel `preciosas-github-actions` (sem chave de longa duração) e o documento SSM `preciosas-deploy`. Testes: `bootstrap/tests/`.
- `envs/prod/`: composição dos módulos. Estado remoto no S3 com trava nativa (`use_lockfile`, sem DynamoDB).
- `modules/`: `base`, `auth`, `email`, `media` (free) e `network`, `database`, `app_host`, `location`, `dns`, `monitoring` (standard; escritos e validados, nunca aplicados).
- `host/`: arquivos da instância (Compose, Caddy, `deploy.sh`, unidades do systemd). Testes: `scripts/deploy.test.sh` e `scripts/caddyfile.test.sh` (Caddyfile com o Caddy de verdade, em Docker); ensaio completo: `bash dev/ensaio.sh`.
- `scripts/free-guard.sh`: guarda do free tier (ver abaixo).

## Como rodar

1. Bootstrap (uma vez):
   ```sh
   cd infra/bootstrap
   terraform init && terraform apply
   terraform output state_bucket_name
   ```
2. Estado remoto de `envs/prod`: copie `backend.hcl.example` para `backend.hcl` (ignorado pelo git) e ponha o nome do bucket.
   ```sh
   cd infra/envs/prod
   terraform init -backend-config=backend.hcl
   terraform plan -out=prod.tfplan
   ```
3. Guarda do free tier, antes de qualquer `apply` no perfil `free`:
   ```sh
   terraform show -json prod.tfplan > plan.json
   ../../scripts/free-guard.sh plan.json
   terraform apply prod.tfplan
   ```

Variáveis (passe por `-var` ou um `terraform.tfvars` local, ignorado pelo git): `deployment_profile`,
`enable_budgets`, `domain_name`, `alert_email`, `ses_test_recipients`, `enable_flow_logs` e as da tabela abaixo.

### Variáveis do standard (opcionais)

| Variável | Padrão | Efeito |
|---|---|---|
| `extra_cors_origins` | `[]` | origens extras no `CORS_ORIGINS` (`"*"` é recusado) |
| `customer_purge_enabled` | `true` | `CUSTOMER_PURGE_ENABLED` (contas não confirmadas há > 7 dias) |
| `lead_retention_enabled` | `true` | `LEAD_RETENTION_ENABLED` |
| `enable_place_index` | `true` | cria o índice do Amazon Location e injeta `LOCATION_PLACE_INDEX` |
| `place_index_data_source` | `"Esri"` | `"Esri"` ou `"Here"` |
| `place_index_intended_use` | `"Storage"` | `"Storage"` (US$ 4,00/mil) ou `"SingleUse"` (US$ 0,50/mil, não permite gravar o resultado) |

O módulo `app_host` também tem `cpf_kms_required_context_keys` (padrão `["purpose"]`), sem variável em `envs/prod`.

## Guarda do free tier

`scripts/free-guard.sh <plan.json>` (requer `jq`) falha se o plano cria/atualiza algo fora de
`aws_s3_*`, `aws_iam_*`, `aws_cognito_*`, `aws_sesv2_*`, `aws_ses_*`, `aws_ecr_*`, os três `aws_cloudfront_*` da mídia,
`aws_cloudwatch_log_group`, `aws_ssm_parameter` e `random_*`; ou se houver SSM fora do tier `Standard`
ou user pool do Cognito fora de `LITE`/`ESSENTIALS`. Ações `delete`, `no-op` e `read` são ignoradas:
**ela não avisa sobre exclusões**. Também reprova `aws_budgets_budget`, o que é esperado ao criar os orçamentos.
Teste: `infra/scripts/free-guard.test.sh`.

## Validação local (sem tocar a AWS)

```sh
terraform fmt -check -recursive infra
terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod validate
terraform -chdir=infra/bootstrap init -backend=false && terraform -chdir=infra/bootstrap validate
terraform -chdir=infra/bootstrap test
terraform -chdir=infra/envs/prod test
(cd infra && tflint --init && tflint --recursive)
checkov -d infra --quiet --compact
```

**Versão do checkov fixada: `3.4.15`**, a mesma do CI (`.github/workflows/ci.yml`): 243 checks passam, 0 falham, 69 pulados com justificativa `#checkov:skip`.
Instale com `pipx install checkov==3.4.15`. O do `brew` pode ser de outra versão e apontar menos problemas que o CI.
Ao subir a versão, rode o comando acima, corrija o que aparecer e mude aqui e no `ci.yml`.

Os `.terraform.lock.hcl` de `bootstrap/` e `envs/prod/` são versionados
(`terraform providers lock -platform=darwin_arm64 -platform=linux_amd64`).

## O que NUNCA fazer

- `terraform destroy` (o bucket de estado, o user pool do Cognito e o OIDC têm `prevent_destroy`/proteção; não contorne).
- Aplicar com `deployment_profile=standard` sem ordem do Gabriel (gera custo).
- Commitar `backend.hcl`, `*.tfvars`, `*.tfstate`, `*.tfplan` ou `plan.json`.
- Usar chave de acesso de longa duração no CI (use o papel OIDC).
- Habilitar SES de produção/SMS no Cognito no perfil free (SES em sandbox só entrega a endereços verificados).
