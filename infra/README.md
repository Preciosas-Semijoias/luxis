# Infraestrutura do sistema (Terraform / AWS)

Região padrão: `us-east-2`. Repositório público: nada de segredo, ID de conta, `*.tfstate` ou `*.tfvars` aqui.

## Perfis (`deployment_profile`)

| Perfil | O que cria | Custo |
|---|---|---|
| `free` (padrão) | ECR `preciosas-backend`, grupos de log, parâmetros SSM Standard, Cognito (tier LITE), SES (identidades + configuration set + política `preciosas-ses-send`) | Zero (dentro do free tier) |
| `standard` | tudo do `free` + network, database, backend, frontends, dns, monitoring | Pago. **Só com ordem explícita do Gabriel.** |

### free × standard, módulo a módulo

| Módulo | `free` | `standard` |
|---|---|---|
| `base`, `auth`, `email` | sim | sim |
| `media` | sim (S3 privado + CloudFront; sem política IAM, pois não há backend) | sim (+ política IAM `preciosas-media-write` no papel da tarefa) |
| `network` | não | VPC `10.20.0.0/16`, 2 subnets públicas + 2 privadas, IGW, **sem NAT**, SGs `alb`/`app`/`db`, flow logs opcionais (`enable_flow_logs`) |
| `database` | não | RDS Postgres 16 `db.t4g.micro`, 20 GB gp3, privado, SSL obrigatório, backup 7 dias, senha no Secrets Manager |
| `backend` | não | ECS Fargate ARM64 (512/1024), ALB, autoscaling 1-2, tarefa avulsa `preciosas-migrate`, KMS `alias/preciosas-cpf` (política exige `EncryptionContext`), parâmetros `/preciosas/prod/jwt-secret` e `/preciosas/prod/site-proxy-secret` |
| `location` | não | índice `preciosas-places` do Amazon Location (sem taxa fixa; cobra por busca) |
| `frontends` | não | `frontend_hosting = "ecs"` (padrão: ECR + serviço Fargate + regra por host no ALB para `preciosas-admin` e `preciosas-site`) ou `"amplify"` |
| `dns` | não | só com `domain_name`: zona, ACM, alias `api`, DKIM do SES (+ `app`/apex/`www` no modo ecs) |
| `monitoring` | só os Budgets (se `enable_budgets`) | SNS `preciosas-alerts` + 5 alarmes + Budgets (se `enable_budgets`) |

Teste dos perfis (sem AWS): `terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod test`
(`envs/prod/tests/profiles.tftest.hcl`, `command = plan` com `mock_provider`).

### Mídia do catálogo (módulo `media`)

Imagens originais em S3 privado (bloqueio total de acesso público, SSE-S3, CORS só das origens do painel) servidas apenas pelo
CloudFront (OAC sigv4, `PriceClass_100`, cache de 1 ano em `product-models/*` e `campaigns/*`, chaves UUID imutáveis). O backend só pode
`s3:PutObject` e `s3:DeleteObject` em `product-models/*` e `campaigns/*` (política `preciosas-media-write`; `campaigns/*` guarda as imagens das campanhas sazonais); o envio do painel é por POST pré-assinado.
Variáveis injetadas no backend: `MEDIA_BUCKET`, `MEDIA_REGION`, `MEDIA_PUBLIC_BASE_URL`. Custo ≈ zero para uma loja pequena
(free tier de S3 e CloudFront). O `free-guard` permite os três tipos `aws_cloudfront_*` usados aqui.
**Escrito e validado por `terraform test`, mas NÃO aplicado** (nenhum `terraform apply` foi executado).

## Decisões do standard

- **R1 (Amplify x ECS).** A documentação do Amplify ("SSR supported features") confirma Next.js 15.5.15+ (16.2+ recomendado) e roda o
  código de servidor em **Node.js 24**. O repositório exige **Node >= 26.8.2** (`package.json` raiz) e não há confirmação de suporte
  a Node 26 no build do Amplify, nem de que esse "novo Amplify" seja gerenciável por `aws_amplify_app`. Por isso o padrão é
  `frontend_hosting = "ecs"` (plano B: um serviço Fargate por app no cluster do backend, regras por host no ALB, ECR `preciosas-admin` e
  `preciosas-site`). Custo extra: ≈ US$ 21-22/mês (2 Fargate + 2 IPv4). O modo `"amplify"` está pronto (`WEB_COMPUTE`, `appRoot` de monorepo, branch
  `main` sem auto-build) para quando houver confirmação. O token do GitHub (`github_access_token`, sensível) entra por
  `TF_VAR_github_access_token`, nunca em arquivo versionado. No modo ecs sem `domain_name` os serviços de front-end não são criados
  (regra por host exige domínio). No modo amplify, apex/`www`/`app` são criados pelo próprio Amplify na zona Route 53.
- **KMS do CPF** mora no módulo `backend` (`aws_kms_key` com rotação e `prevent_destroy`, alias `alias/preciosas-cpf`), só no standard.
- **`prevent_destroy`** no RDS e na chave KMS: voltar de `standard` para `free` (count 1 -> 0) **falha de propósito**. Para voltar é
  preciso agir à mão: tirar o recurso do estado (`terraform state rm`) ou remover o `prevent_destroy` num commit consciente, após
  conferir o snapshot final (`preciosas-db-final`). O ALB também tem `enable_deletion_protection`.
- **`SITE_PROXY_SECRET`.** Parâmetro SSM `/preciosas/prod/site-proxy-secret` (SecureString, Standard, `random_password` de 48 caracteres,
  `ignore_changes = [value]`) criado no módulo `backend` (só standard; o `free` não ganha recurso nenhum) e injetado como segredo do ECS no
  backend e no **site** (o painel não recebe). O valor nunca vai a arquivo, só ao estado remoto cifrado. `TRUST_PROXY_HOPS`: backend
  `backend_trust_proxy_hops` (padrão 1, o ALB) e site `site_trust_proxy_hops` (padrão 1); **com CDN na frente do site use 2** (cada CDN soma um salto).
- **`CORS_ORIGINS`:** `https://app.<dominio>` + (com `site_enabled`) `https://<dominio>` e `https://www.<dominio>` + `extra_cors_origins`;
  sem domínio, `https://sem-dominio.invalid` (o backend recusa produção com a lista vazia ou `*`).
- **Rotinas de LGPD:** `customer_purge_enabled` e `lead_retention_enabled` (padrão `true`) viram `CUSTOMER_PURGE_ENABLED`/`LEAD_RETENTION_ENABLED`.
- **Amazon Location:** módulo `location` (`enable_place_index`, padrão `true`) cria o índice e o backend ganha `LOCATION_PLACE_INDEX`, `GEOCODING_PROVIDER=aws`
  e a permissão `geo:SearchPlaceIndexForText` só nesse índice. `intended_use = "Storage"` (US$ 4,00/mil buscas) porque o backend **grava**
  as coordenadas; `"SingleUse"` (US$ 0,50/mil) não permite gravar. `enable_place_index = false`: o backend usa a tabela de capitais por UF.
- **KMS do CPF e `EncryptionContext`:** a política da chave dá controle à conta (IAM) e **nega** `Encrypt`, `Decrypt`, `GenerateDataKey` e
  `GenerateDataKeyWithoutPlaintext` a quem não enviar as chaves de contexto de `cpf_kms_required_context_keys` (condição
  `ForAllValues:StringNotEquals` em `kms:EncryptionContextKeys`, uma negação por chave; **não fixa valores**, pois o id da cliente varia).
  Padrão `["purpose"]`: o backend manda `purpose` em toda cifra e decifra, e `customer_id` só nas cifras novas (dado legado decifra só com `purpose`).
  Quando não houver mais dado legado, acrescente `"customer_id"` à lista. `ReEncrypt` não é coberto (nenhum papel o recebe). O papel da tarefa
  perdeu `kms:Encrypt` (o backend só usa `GenerateDataKey` e `Decrypt`). **Nunca verificado contra o KMS real.**
- **Dockerfiles dos front-ends:** `frontend/Dockerfile` (painel) e `site/Dockerfile` (site): multi-stage, Next standalone (o `output: 'standalone'`
  é inserido por `sed` só no build da imagem, sem mexer no `next.config.ts`), usuário `node`, porta 3000, `HEALTHCHECK`. `NEXT_PUBLIC_*` entram por
  `--build-arg` (ver `docs/AWS-ATIVACAO.md`, passo 8). Construídos e executados localmente; deploy no ECS nunca verificado.
  O CI é `.github/workflows/deploy-frontends.yml` (nasce desativado: `DEPLOY_FRONTENDS_ENABLED`; ver `docs/AWS-ATIVACAO.md`, passo 7.1).
- **Sem HTTPS sem domínio:** sem `domain_name` não há certificado ACM; o ALB só tem o listener HTTP 80 (provisório).
- **Migração:** tarefa avulsa `preciosas-migrate` (`aws ecs run-task`), nunca no boot do contêiner.
- **Banco no backend:** em produção o backend lê `DATABASE_URL`. A task definition passa `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER` e
  o segredo `DB_PASSWORD` (`<arn>:password::`); o backend precisa aceitar isso (ajuste da tarefa 0.11).
- Os nomes de variáveis de ambiente de Cognito (`COGNITO_*`) e CPF (`CPF_KMS_KEY_ID`, `CPF_HASH_KEY`, `CPF_VAULT_KEY`) são os adotados
  pela infra; o backend deve ler esses nomes (ou o Terraform é ajustado).
- **Alarmes e SNS:** o tópico usa `alias/aws/sns`, como pedido. O CloudWatch pode não conseguir publicar em tópico cifrado só com a chave
  gerenciada da AWS (exige chave própria com permissão ao serviço `cloudwatch.amazonaws.com`): validar o envio no primeiro apply.
- **Budgets:** US$ 20 e US$ 90 mensais, avisos em 50/80/100% real e 100% previsto, só por e-mail (sem `budget actions`).
- **Custo:** sem NAT, Container Insights, Performance Insights, Multi-AZ, WAF, Shield, GuardDuty; flow logs desligados por padrão.

## Estrutura

- `bootstrap/`: aplicado uma vez, com estado **local** (não versionado). Cria o bucket de estado
  (versionado, SSE-KMS com chave gerenciada pela AWS, sem acesso público, TLS obrigatório) e o
  provedor OIDC do GitHub com o papel `preciosas-github-actions` (sem chave de longa duração).
- `envs/prod/`: composição dos módulos. Estado remoto no S3 com trava nativa (`use_lockfile`, sem DynamoDB).
- `modules/`: `base`, `auth`, `email`, `media` (free) e `network`, `database`, `backend`, `location`, `frontends`, `dns`, `monitoring` (standard; escritos e validados, nunca aplicados).
- `scripts/free-guard.sh`: guarda do free tier (ver abaixo).

## Como rodar

1. Bootstrap (uma vez):
   ```sh
   cd infra/bootstrap
   terraform init && terraform apply
   terraform output state_bucket_name
   ```
2. Backend de `envs/prod`: copie `backend.hcl.example` para `backend.hcl` (ignorado pelo git) e ponha o nome do bucket.
   ```sh
   cd infra/envs/prod
   terraform init -backend-config=backend.hcl
   terraform plan -out=tfplan
   ```
3. Guarda do free tier, antes de qualquer `apply` no perfil `free`:
   ```sh
   terraform show -json tfplan > plan.json
   ../../scripts/free-guard.sh plan.json
   terraform apply tfplan
   ```

Variáveis (passe por `-var` ou um `terraform.tfvars` local, ignorado pelo git): `deployment_profile`,
`enable_budgets`, `domain_name`, `alert_email`, `ses_test_recipients`, `site_enabled`, `github_repository`,
`frontend_hosting`, `github_access_token`, `enable_auto_build`, `app_port`, `image_tag`, `enable_flow_logs`.

### Variáveis do standard (opcionais)

| Variável | Padrão | Efeito |
|---|---|---|
| `extra_cors_origins` | `[]` | origens extras no `CORS_ORIGINS` (`"*"` é recusado) |
| `backend_trust_proxy_hops` | `1` | `TRUST_PROXY_HOPS` do backend (inteiro >= 1; só suba com CDN na frente da API) |
| `site_trust_proxy_hops` | `1` | `TRUST_PROXY_HOPS` do site (**2 com CDN na frente do site**) |
| `customer_purge_enabled` | `true` | `CUSTOMER_PURGE_ENABLED` (contas não confirmadas há > 7 dias) |
| `lead_retention_enabled` | `true` | `LEAD_RETENTION_ENABLED` |
| `enable_place_index` | `true` | cria o índice do Amazon Location e injeta `LOCATION_PLACE_INDEX` |
| `place_index_data_source` | `"Esri"` | `"Esri"` ou `"Here"` |
| `place_index_intended_use` | `"Storage"` | `"Storage"` (US$ 4,00/mil) ou `"SingleUse"` (US$ 0,50/mil, não permite gravar o resultado) |

Módulos: `backend` também tem `cpf_kms_required_context_keys` (padrão `["purpose"]`), sem variável em `envs/prod`.

## Guarda do free tier

`scripts/free-guard.sh <plan.json>` (requer `jq`) falha se o plano cria/atualiza algo fora de
`aws_s3_*`, `aws_iam_*`, `aws_cognito_*`, `aws_sesv2_*`, `aws_ses_*`, `aws_ecr_*`,
`aws_cloudwatch_log_group`, `aws_ssm_parameter` e `random_*`; ou se houver SSM fora do tier `Standard`
ou user pool do Cognito fora de `LITE`/`ESSENTIALS`. Ações `delete`, `no-op` e `read` são ignoradas.
Teste: `infra/scripts/free-guard.test.sh`.

## Validação local (sem tocar a AWS)

```sh
terraform fmt -check -recursive infra
terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod validate
terraform -chdir=infra/bootstrap init -backend=false && terraform -chdir=infra/bootstrap validate
terraform -chdir=infra/envs/prod test
(cd infra && tflint --init && tflint --recursive)
checkov -d infra --quiet --compact
```

**Versão do checkov fixada: `3.4.14`** (estável atual em 2026-12-05; 234 checks passam, 0 falham, 31 pulados com justificativa `#checkov:skip`).
Instale com `pipx install checkov==3.4.14` (ou `pip install checkov==3.4.14`); o `brew install checkov` instala a estável do momento, que pode
diferir. Ao subir a versão, rode o comando acima e registre a nova no README. Não há workflow de CI nem pre-commit que rode o checkov hoje.

Os `.terraform.lock.hcl` de `bootstrap/` e `envs/prod/` são versionados
(`terraform providers lock -platform=darwin_arm64 -platform=linux_amd64`).

## O que NUNCA fazer

- `terraform destroy` (o bucket de estado, o user pool do Cognito e o OIDC têm `prevent_destroy`/proteção; não contorne).
- Aplicar com `deployment_profile=standard` sem ordem do Gabriel (gera custo).
- Commitar `backend.hcl`, `*.tfvars`, `*.tfstate`, `*.tfplan` ou `plan.json`.
- Usar chave de acesso de longa duração no CI (use o papel OIDC).
- Habilitar SES de produção/SMS no Cognito no perfil free (SES em sandbox só entrega a endereços verificados).
