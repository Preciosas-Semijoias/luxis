# Roteiro de ativação da AWS (do perfil `free` ao `standard`)

Roteiro para o Gabriel executar **numa sessão futura**. Nada aqui foi executado: o documento só descreve. Os nomes e as variáveis foram conferidos contra `infra/` (Terraform) e `.github/workflows/deploy-backend.yml`; quando o código mudar, o código vale mais que este texto. Contexto: [infra/README.md](../infra/README.md) (perfis e decisões), [OPERATIONS.md](OPERATIONS.md#aws-runbook) (runbook: deploy, rollback, restauração, segredos, alarmes) e a seção 6.1 do [plano](superpowers/plans/2026-12-04-institucional-catalogo-aws.md).

**Legenda.** `[CUSTO]` o passo gera cobrança. `[IRREVERSÍVEL]` não se desfaz (ou só com perda). `[SEM CUSTO]` é leitura ou recurso gratuito.

## Estado de partida (2026-12-05)

- Perfil `free` **já aplicado**: `infra/bootstrap` (bucket de estado, OIDC do GitHub, papel `preciosas-github-actions`) e `infra/envs/prod` (ECR `preciosas-backend`, grupos de log `/preciosas/backend` e `/preciosas/migrations`, parâmetros SSM `/preciosas/prod/...`, Cognito LITE, SES configuration set e política `preciosas-ses-send`).
- Estado remoto em S3 (`infra/envs/prod/backend.hcl`, local e ignorado pelo git). Região `us-east-2`, prefixo `preciosas`.
- Credenciais do usuário IAM `terraform-admin` no Keychain (`preciosas-aws-access-key-id`, `preciosas-aws-secret-access-key`, `preciosas-aws-region`).
- Plano da conta (leitura de 2026-12-04): `FREE`, US$ 100 de crédito, **expira em 2027-06-04**. Refazer a leitura (passo 1.3).
- Não existe, ainda: domínio, orçamento, imagem no ECR, rede, RDS, ECS, ALB, KMS, Route 53, Amplify.

## Regras do roteiro

1. **Ordem importa.** Orçamentos (passo 2) antes do upgrade (passo 4); upgrade antes do `standard` (passo 5).
2. **Todo `apply` é precedido de `plan` lido por inteiro.** No perfil `free`, `infra/scripts/free-guard.sh` também. No `standard` a guarda **não se aplica** (ela só admite recursos gratuitos e reprovaria o plano de propósito).
3. **Segredo nunca vai para arquivo versionado.** `terraform.tfvars` (ignorado pelo git, regra `*.tfvars` do `.gitignore`) só leva valores não sensíveis. O token do GitHub entra por `TF_VAR_github_access_token` (passo 8).
4. **Nada de `terraform destroy`.** Para voltar ao `free`, ver o passo 9.

## 0. Preparar o shell (repetir em cada sessão)

Carrega as credenciais do Keychain para variáveis de ambiente **apenas deste terminal** (não imprima, não grave em arquivo):

```sh
cd ~/Documents/git/preciosas    # raiz do repositório (ajuste ao caminho real)
export AWS_ACCESS_KEY_ID="$(security find-generic-password -s preciosas-aws-access-key-id -w)"
export AWS_SECRET_ACCESS_KEY="$(security find-generic-password -s preciosas-aws-secret-access-key -w)"
export AWS_DEFAULT_REGION="$(security find-generic-password -s preciosas-aws-region -w)"
export AWS_REGION="$AWS_DEFAULT_REGION"
aws sts get-caller-identity --query Arn --output text    # [SEM CUSTO] confere o usuário
```

**Verificar:** a saída termina em `:user/terraform-admin`. Se o Keychain pedir senha ou vier vazio, pare: o segredo não foi gravado direito (ver `~/.claude/CLAUDE.md`, seção Segredos).

Arquivo local de variáveis (`infra/envs/prod/terraform.tfvars`, ignorado pelo git). Comece assim e vá acrescentando conforme os passos:

```hcl
deployment_profile = "free"
```

Depois de cada alteração: `terraform -chdir=infra/envs/prod init -backend-config=backend.hcl` (só na primeira vez da sessão) e `terraform -chdir=infra/envs/prod plan -out=tfplan`.

## 1. Pré-requisitos e conferências

### 1.1 Ferramentas e estado remoto `[SEM CUSTO]`

```sh
terraform version && aws --version && jq --version && docker --version
terraform -chdir=infra/envs/prod init -backend-config=backend.hcl
terraform -chdir=infra/envs/prod plan -out=tfplan
```

**Verificar:** o `plan` termina em `No changes.` (o perfil `free` está aplicado e sem deriva). Qualquer mudança inesperada deve ser entendida antes de seguir.

### 1.2 MFA do usuário raiz (risco registrado) `[SEM CUSTO]`

A conta foi criada em 2026-12-04 e o MFA do usuário **raiz** é um risco registrado: o raiz é quem faz upgrade de plano, vê o Billing e fecha a conta. Console AWS, entrar como raiz, *Security credentials*, *Multi-factor authentication (MFA)*, registrar um autenticador. **Verificar:** o console lista o dispositivo MFA como ativo. Recomendado também: MFA no usuário `terraform-admin` e nenhuma chave de acesso no raiz.

### 1.3 Plano da conta e créditos (H9) `[SEM CUSTO]`

```sh
aws freetier get-account-plan-state --region us-east-1
```

Anote no `STATE.md`: tipo de plano, saldo de créditos e data de fim. **Esperado hoje:** `FREE`, US$ 100, fim em 2027-06-04. Confira também no console (Billing and Cost Management, *Credits*). Ao fim do período a conta precisa migrar para o plano pago ou é encerrada, com carência para reabrir; confirme os termos vigentes antes de depender do prazo. Refaça esta leitura antes de cada `apply` do `standard`.

## 2. Orçamentos e e-mail de alerta (H10) `[SEM CUSTO]` (orçamentos de custo, **sem** "budget actions")

Orçamentos antes de qualquer upgrade: depois dele **não há teto automático** de gasto.

Em `infra/envs/prod/terraform.tfvars`:

```hcl
deployment_profile = "free"
enable_budgets     = true
alert_email        = "<seu e-mail>"   # sem e-mail o orçamento é criado mas não avisa ninguém
```

```sh
cd infra/envs/prod
terraform plan -out=tfplan
terraform show -json tfplan > plan.json
terraform show tfplan | less    # ler tudo
```

**O que esperar no plano:** só `module.monitoring[0].aws_budgets_budget.monthly["20"]` e `["90"]` (nomes `preciosas-mensal-20usd` e `preciosas-mensal-90usd`), com avisos em 50%, 80% e 100% do real e 100% do previsto. Com `deployment_profile = "free"` não há SNS nem alarmes (`enable_alarms = false`).

**Atenção (divergência conhecida):** `infra/scripts/free-guard.sh` não lista `aws_budgets_*` entre os tipos permitidos, então `../../scripts/free-guard.sh plan.json` **vai falhar** só por causa de `aws_budgets_budget`. Se for esse o único tipo apontado, é o esperado: confira que nada mais aparece e aplique mesmo assim. (Corrigir a guarda é uma tarefa de `infra/`, fora deste roteiro.)

```sh
terraform apply tfplan
aws budgets describe-budgets --account-id "$(aws sts get-caller-identity --query Account --output text)" \
  --query 'Budgets[].[BudgetName,BudgetLimit.Amount]' --output table
```

**Verificar:** a tabela lista os dois orçamentos (20 e 90). A AWS pode exigir confirmar a inscrição por e-mail: abra a caixa de entrada. Se a API responder que criar orçamento exige plano pago, **pare**, registre `BLOCKED(H10)` no `STATE.md` e siga para o passo 4 (o upgrade) antes de voltar aqui, com o risco de ficar sem alerta por um tempo.

**Desfazer:** `enable_budgets = false` e `apply` (sem custo, reversível).

## 3. Domínio e DNS (H2) e e-mail (H3)

Domínio é **opcional no começo**: sem `domain_name` o ALB só atende HTTP na porta 80 (provisório, sem certificado), o backend usa `EMAIL_PROVIDER=log` (nenhum e-mail sai) e os front-ends no modo `ecs` não são criados. Para produção de verdade o domínio é necessário.

### 3.1 Registrar o domínio `[CUSTO]` `[IRREVERSÍVEL]` (compra anual não reembolsável)

Console, Route 53, *Registered domains*, *Register domains*, ou outro registrador de sua preferência. O preço depende do TLD e aparece antes de confirmar. A compra **não é gerenciada pelo Terraform** e não sai do estado ao voltar ao `free`.

**Armadilha:** registrar pelo Route 53 cria **automaticamente uma zona hospedada** própria. O Terraform (módulo `dns`) cria outra, com outros name servers. Só vale a zona do Terraform: no passo 3.3 você aponta o registro do domínio para ela e apaga a zona automática.

### 3.2 Ligar o domínio ao Terraform (ainda no `free`) `[SEM CUSTO]`

```hcl
# terraform.tfvars
deployment_profile  = "free"
enable_budgets      = true
alert_email         = "<seu e-mail>"
domain_name         = "<dominio.com.br>"
ses_test_recipients = ["<seu e-mail>"]   # identidades de teste do SES em sandbox
```

```sh
cd infra/envs/prod
terraform plan -out=tfplan && terraform show -json tfplan > plan.json
../../scripts/free-guard.sh plan.json     # no máximo o aviso de aws_budgets_budget (passo 2)
terraform apply tfplan
```

**O que passa a existir no `free`:** identidade SES do domínio (`aws_sesv2_email_identity.domain`, com Easy DKIM) e identidades de e-mail de teste. **Verificar:**

```sh
terraform output ses_dkim_tokens                       # 3 tokens
aws sesv2 get-email-identity --email-identity "<dominio.com.br>" --region us-east-2 \
  --query 'DkimAttributes.Status' --output text         # PENDING até existirem os CNAMEs (passo 3.3)
```

Para cada e-mail em `ses_test_recipients` a AWS envia uma mensagem de verificação: clique no link. **Verificar:** `aws sesv2 get-email-identity --email-identity "<seu e-mail>" --query VerifiedForSendingStatus` devolve `true`.

### 3.3 Zona Route 53 e delegação dos name servers `[CUSTO]` (zona hospedada, valor pequeno e fixo)

A zona só existe no `standard` (`module.dns` tem `count = is_standard && domain_name != ""`). Para criar **só a zona** antes do resto (evita que o `apply` completo trave esperando a validação do certificado), faça um apply direcionado, que é exceção deliberada ao "plano inteiro":

```sh
cd infra/envs/prod
terraform plan -var deployment_profile=standard -target='module.dns[0].aws_route53_zone.main' -out=tfplan-zona
terraform show tfplan-zona      # deve criar SÓ a zona; nenhuma outra coisa
terraform apply tfplan-zona
ZONA=$(aws route53 list-hosted-zones-by-name --dns-name "<dominio.com.br>" \
  --query 'HostedZones[?Name==`<dominio.com.br>.`].Id' --output text)
aws route53 get-hosted-zone --id "$ZONA" --query 'DelegationSet.NameServers' --output text
```

Se o domínio foi registrado na **Route 53**: troque os name servers do registro pelos quatro acima (a API de domínios vive em `us-east-1`):

```sh
aws route53domains update-domain-nameservers --region us-east-1 --domain-name "<dominio.com.br>" \
  --nameservers Name=<ns1> Name=<ns2> Name=<ns3> Name=<ns4>
```

Se foi em outro registrador, troque os name servers no painel dele. Depois apague a zona automática que o registro criou (aquela cujo ID **não** é o `$ZONA`): `aws route53 list-hosted-zones-by-name --dns-name "<dominio.com.br>"` mostra as duas; `aws route53 delete-hosted-zone --id <id-da-automatica>` (só remove a zona vazia de registros além de NS/SOA; confira antes).

**Verificar a delegação** (pode levar de minutos a horas):

```sh
dig +short NS <dominio.com.br>        # devolve os 4 name servers da zona do Terraform
```

**Não prossiga para o passo 5 enquanto o `dig` não mostrar os name servers certos.** O certificado ACM (domínio e curinga) valida por DNS e o `apply` completo fica esperando a validação.

### 3.4 DKIM e SES fora do sandbox (H3)

Os CNAMEs do DKIM são criados pelo módulo `dns` (3 registros `<token>._domainkey.<dominio>`) no `apply` completo do passo 5. Depois dele:

```sh
aws sesv2 get-email-identity --email-identity "<dominio.com.br>" --region us-east-2 \
  --query '[DkimAttributes.Status,VerifiedForSendingStatus]' --output text    # SUCCESS true
aws sesv2 get-account --region us-east-2 --query 'ProductionAccessEnabled'
```

Pedido de produção `[SEM CUSTO]`: console SES (região `us-east-2`), *Account dashboard*, *Request production access*, usando o texto pronto em [OPERATIONS.md, "Sandbox do SES"](OPERATIONS.md#sandbox-do-ses). A resposta leva cerca de 24 h; enquanto vier negada ou pendente, o SES só entrega a endereços verificados.

**Divergência conhecida (limite do Terraform atual):** o módulo `auth` é chamado com `ses_from_identity_arn = ""` em `infra/envs/prod/main.tf`, então o Cognito continua com o remetente padrão (`COGNITO_DEFAULT`, limite diário baixo) mesmo depois do SES sair do sandbox. Ligar o Cognito ao SES exige alterar o Terraform (fora deste roteiro).

## 4. Upgrade do plano da conta (H9/H11) `[CUSTO]` `[IRREVERSÍVEL na prática]`

> **AVISO DE CUSTO.** Depois do upgrade passa a haver cobrança por uso **sem teto automático**: os orçamentos (passo 2) só **avisam por e-mail** e não desligam nada. Os créditos (US$ 100, validade até 2027-06-04) são consumidos primeiro, mas o que passar deles é cobrado no cartão. Confirme que o passo 2 está aplicado e que o e-mail de alerta chega antes de continuar.

Console, Billing and Cost Management, *Account plan* (ou *Upgrade plan*), escolher o plano pago. Com o raiz e MFA ativo (passo 1.2). Não há como "voltar" ao plano gratuito depois; ao parar de usar recursos, o custo cai a quase zero, mas a conta continua no plano pago.

**Verificar:**

```sh
aws freetier get-account-plan-state --region us-east-1     # tipo de plano agora PAID
```

Registre no `STATE.md` (data, plano, créditos restantes).

## 5. Ativar o perfil `standard` `[CUSTO]` (a partir daqui paga-se por hora)

### 5.1 Custo esperado e portão de US$ 90

**Reconferido em 2026-12-05 (preços de tabela da API pública de preços da AWS, us-east-2, 730 h/mês; `infracost` segue sem chave).** O que o Terraform cria hoje, no mínimo (1 tarefa do backend, 1 do painel e 1 do site, ou seja, `frontend_hosting = "ecs"` com `site_enabled = true`):

| Item | Cálculo | US$/mês |
|---|---|---|
| ALB (hora) | 0,0225 × 730 | 16,43 |
| ALB (LCU) | 0,008 × 730 × 1 LCU (premissa, tráfego baixo) | 5,84 |
| IPv4 público (5: 2 do ALB + 3 tarefas) | 0,005 × 730 × 5 | 18,25 |
| Fargate ARM backend 0,5 vCPU / 1 GB | (0,5 × 0,03238 + 1 × 0,00356) × 730 | 14,42 |
| Fargate ARM 2 front-ends 0,25 vCPU / 0,5 GB | 2 × 7,21 | 14,42 |
| RDS `db.t4g.micro` Postgres Single-AZ | 0,016 × 730 | 11,68 |
| RDS gp3 20 GB (backup até 20 GB é grátis) | 20 × 0,115 | 2,30 |
| KMS (1 chave) + Secrets Manager (1 segredo) | 1,00 + 0,40 | 1,40 |
| Alarmes (5) + logs (~1 GB) + Route 53 (1 zona) + ECR (~3 GB) | 0,50 + 0,50 + 0,50 + 0,30 | 1,80 |
| **Total mínimo** | | **≈ 86,5** |

Com folga para o que varia (transferência de saída acima da franquia, mais logs, buscas no Amazon Location a US$ 4,00 por mil endereços com `intended_use = "Storage"`, LCU acima de 1): **≈ US$ 87–96 por mês com `ecs`**, ou seja, **na borda do teto de US$ 90 e podendo passar dele**. Se o autoscaling subir a 2ª tarefa do backend o tempo todo, soma-se **≈ US$ 18** (Fargate 14,42 + IPv4 3,65). Sem NAT (o NAT sozinho custaria 0,045 × 730 ≈ US$ 33 mais tráfego; não existe no desenho). Com `"amplify"` o piso é ≈ US$ 65 (sem os 2 front-ends Fargate e seus 2 IPv4) **mais** o custo do Amplify (build 0,01/min, hospedagem 0,15/GB servido, SSR 0,30/milhão de requisições e 0,20/GB-hora de computação; consumo não estimado), mas o modo `amplify` continua sem suporte a Node 26 confirmado (R1).

**Premissas e o que NÃO deu para confirmar:** (1) preços de ALB, Fargate ARM, IPv4 público, RDS, gp3, backup, KMS, Secrets Manager, CloudWatch, ECR, Amplify e Amazon Location vieram dos arquivos de preço oficiais; **não confirmei** o preço da zona do Route 53 (US$ 0,50, de memória), nem franquias de transferência de saída, KMS e SNS/SES; (2) o consumo real de LCU, logs, transferência e buscas de CEP é premissa, não medição; (3) a conta está no plano `FREE` com US$ 100 de crédito até 2027-06-04: ~US$ 90 por mês consomem o crédito em pouco mais de um mês; (4) para cair abaixo de US$ 90 sem a variante EC2: `site_enabled = false` (tira 1 Fargate e 1 IPv4, ≈ US$ 10,9, total ≈ US$ 75,7) ou `enable_place_index = false` (tira só o gasto por busca).

**Portão de custo da spec:** se o `infracost` passar de **US$ 90 por mês**, não ative o `standard` como está; a spec prevê a variante enxuta (uma instância EC2 `t4g.small` com Docker e Caddy, mais RDS, sem ALB, ≈ US$ 40–55, um único ponto de falha) e o registro da troca no `STATE.md`.

Atenção ao modo de front-end: a diferença entre `ecs` (padrão, ver passo 8) e `amplify` já está na estimativa acima (≈ US$ 21–22 a mais no `ecs`: 2 Fargate + 2 IPv4, menos o Amplify). Rode o `infracost` com a combinação real de variáveis e compare com o teto de US$ 90:

```sh
infracost auth login     # uma vez; se faltar chave, use a tabela acima / a calculadora da AWS e registre no STATE.md
infracost breakdown --path infra/envs/prod \
  --terraform-var deployment_profile=standard --terraform-var domain_name=<dominio.com.br> \
  --terraform-var frontend_hosting=ecs --terraform-var site_enabled=false
```

(O ALB, o Fargate e o RDS cobram por hora desde a criação, mesmo sem tráfego.)

### 5.2 Subir uma imagem antes do `standard` (obrigatório) `[SEM CUSTO ou quase]`

O ECR já existe (perfil `free`) e é **IMMUTABLE**. A task definition do backend aponta para `preciosas-backend:<image_tag>` e o padrão de `image_tag` é `bootstrap`. Se o serviço for criado sem essa imagem, o ECS fica tentando puxar uma imagem inexistente (o circuit breaker marca o deploy como falho). Por isso suba a imagem `bootstrap` **antes** do `apply`:

```sh
ECR_URL=$(terraform -chdir=infra/envs/prod output -raw ecr_repository_url)     # <conta>.dkr.ecr.us-east-2.amazonaws.com/preciosas-backend
aws ecr get-login-password --region us-east-2 | docker login --username AWS --password-stdin "${ECR_URL%%/*}"
docker buildx build --platform linux/arm64 -f backend/Dockerfile -t "$ECR_URL:bootstrap" --push .
aws ecr describe-images --repository-name preciosas-backend --query 'imageDetails[].imageTags' --output text   # mostra "bootstrap"
```

A imagem precisa ser `linux/arm64` (Fargate ARM64). O contexto é a raiz do monorepo (`backend/Dockerfile` lê o `package-lock.json` da raiz). Por ser IMMUTABLE, **a tag `bootstrap` não pode ser sobrescrita**: para uma imagem nova use outra tag (por exemplo o SHA do commit) e passe `-var image_tag=<tag>`.

### 5.3 Variáveis do `standard`

```hcl
# terraform.tfvars
deployment_profile  = "standard"
enable_budgets      = true
alert_email         = "<seu e-mail>"
domain_name         = "<dominio.com.br>"     # vazio = ALB só em HTTP e e-mail em modo log
ses_test_recipients = ["<seu e-mail>"]
site_enabled        = false                  # só ligue com a imagem preciosas-site publicada (passo 8)
frontend_hosting    = "ecs"                  # ou "amplify" (passo 8)
image_tag           = "bootstrap"
# Opcionais (valores abaixo são os padrões; ver infra/README.md, "Variáveis do standard"):
# enable_place_index       = true     # índice do Amazon Location (LOCATION_PLACE_INDEX); false = tabela de capitais por UF
# customer_purge_enabled   = true     # CUSTOMER_PURGE_ENABLED
# lead_retention_enabled   = true     # LEAD_RETENTION_ENABLED (retenção dos pedidos; o nome da variável não mudou com a troca de lead por pedido)
# extra_cors_origins       = []       # além de app.<dominio> e (com site_enabled) <dominio> e www.<dominio>
# site_trust_proxy_hops    = 1        # 2 se houver CDN (CloudFront etc.) na frente do site
# backend_trust_proxy_hops = 1        # só aumente com CDN na frente do backend
# enable_flow_logs  = false (padrão; ligar custa ingestão de logs)
# github_access_token: NUNCA aqui; só por TF_VAR_github_access_token (passo 8)
```

### 5.4 Plan revisado e apply

```sh
cd infra/envs/prod
terraform plan -out=tfplan
terraform show tfplan | less      # ler TUDO
```

**Esperado no plano (só `create`, nenhum `destroy`/`replace` de recurso do `free`):** `module.network[0]` (VPC `10.20.0.0/16`, 2 subnets públicas e 2 privadas, IGW, SGs `alb`/`app`/`db`, sem NAT), `module.database[0]` (RDS `preciosas-db`, Postgres 16, `db.t4g.micro`, 20 GB gp3, segredo da senha no Secrets Manager), `module.backend[0]` (cluster `preciosas-cluster`, serviço `preciosas-backend`, famílias `preciosas-backend` e `preciosas-migrate`, ALB, KMS `alias/preciosas-cpf`, parâmetros `/preciosas/prod/jwt-secret` e `/preciosas/prod/site-proxy-secret`, autoscaling), `module.location[0]` (índice `preciosas-places` do Amazon Location, sem taxa fixa), `module.frontends[0]`, `module.dns[0]` (com `domain_name`) e `module.monitoring[0]` (SNS `preciosas-alerts` e 5 alarmes: `preciosas-alb-5xx`, `preciosas-unhealthy-hosts`, `preciosas-ecs-cpu-alta`, `preciosas-rds-disco-baixo`, `preciosas-rds-conexoes-altas`).

**Chaves `prevent_destroy` (o plano deve ser lido com isto em mente):**

| Recurso | Proteção | Consequência |
|---|---|---|
| RDS `preciosas-db` | `prevent_destroy` + `deletion_protection = true`, snapshot final `preciosas-db-final` | não se apaga por engano |
| Chave KMS `alias/preciosas-cpf` | `prevent_destroy`, janela de exclusão de 30 dias | **apagar torna ilegíveis os CPFs cifrados com ela** `[IRREVERSÍVEL]` |
| ALB | `enable_deletion_protection = true` | |
| User pool do Cognito, bucket de estado | `prevent_destroy` (já aplicados) | |

Se o plano mostrar **qualquer** destruição ou substituição de recurso já existente (Cognito, ECR, SSM), **pare** e investigue.

```sh
terraform apply tfplan
```

O RDS leva cerca de 10 minutos. Se `domain_name` estiver preenchido e a delegação (3.3) já valer, o ACM valida sozinho; se travar esperando validação, o `dig +short NS <dominio>` está errado (volte ao 3.3).

**Verificar:**

```sh
terraform output deployment_profile        # standard
terraform output alb_dns_name
terraform output name_servers              # com domínio: 4 name servers (conferem com o dig do 3.3)
aws ecs describe-clusters --clusters preciosas-cluster --query 'clusters[0].status' --output text   # ACTIVE
aws rds describe-db-instances --db-instance-identifier preciosas-db --query 'DBInstances[0].DBInstanceStatus' --output text   # available
aws sns list-subscriptions-by-topic --topic-arn "$(aws sns list-topics --query "Topics[?contains(TopicArn,'preciosas-alerts')].TopicArn" --output text)" \
  --query 'Subscriptions[].SubscriptionArn' --output text    # "PendingConfirmation" até clicar no e-mail
```

Clique no e-mail de confirmação do SNS (sem isso os alarmes não chegam). Nota do `infra/README.md`: o tópico usa `alias/aws/sns`, e o CloudWatch pode não conseguir publicar em tópico cifrado só com a chave gerenciada; **valide o envio** com um alarme de teste:

```sh
aws cloudwatch set-alarm-state --alarm-name preciosas-alb-5xx --state-value ALARM --state-reason "teste de envio"
# o e-mail deve chegar; o alarme volta a OK sozinho
```

**Chaves do CPF:** o plano original citava `CPF_VAULT=local` para `kms`; **essa variável não existe**. O que o Terraform injeta de fato é `CPF_KMS_KEY_ID` (alias da chave KMS, texto) e, como segredos do SSM, `CPF_HASH_KEY` e `CPF_VAULT_KEY`. Não há nada para trocar à mão; hoje o backend só lê esses valores de configuração (`app-config.service.ts`). Sem dados reais, as cifras de teste podem ser descartadas.

**Desfazer:** ver o passo 9 (não é um `apply` simples).

## 6. Primeira imagem, migração, serviço e `/health` `[CUSTO]`

Se o 5.2 foi feito, o serviço já tenta subir com `preciosas-backend:bootstrap`, mas o banco está **vazio**: a migração precisa rodar. Os comandos abaixo são os mesmos do workflow e do runbook (`docs/OPERATIONS.md`).

```sh
# 6.1 Rede copiada do serviço e tarefa de migração (familia preciosas-migrate, comando prod:migration:run)
REDE=$(aws ecs describe-services --cluster preciosas-cluster --services preciosas-backend \
  --query 'services[0].networkConfiguration' --output json)
TASK=$(aws ecs run-task --cluster preciosas-cluster --launch-type FARGATE \
  --task-definition preciosas-migrate --network-configuration "$REDE" \
  --query 'tasks[0].taskArn' --output text)
aws ecs wait tasks-stopped --cluster preciosas-cluster --tasks "$TASK"
aws ecs describe-tasks --cluster preciosas-cluster --tasks "$TASK" \
  --query 'tasks[0].containers[0].exitCode' --output text          # esperado: 0
aws logs tail /preciosas/migrations --since 30m

# 6.2 Reiniciar o serviço para ele subir com o banco migrado
aws ecs update-service --cluster preciosas-cluster --service preciosas-backend --force-new-deployment
aws ecs wait services-stable --cluster preciosas-cluster --services preciosas-backend
aws logs tail /preciosas/backend --since 10m
```

**Verificar `/health`:**

```sh
# com domínio
curl -fsS https://api.<dominio.com.br>/health
# sem domínio (HTTP provisório, só para teste)
curl -fsS "http://$(terraform -chdir=infra/envs/prod output -raw alb_dns_name)/health"
```

Se a migração sair com código diferente de 0, **não force o serviço**: leia `aws logs tail /preciosas/migrations`. Se o serviço não ficar estável, o circuit breaker volta sozinho à revisão anterior; veja `aws ecs describe-services --cluster preciosas-cluster --services preciosas-backend --query 'services[0].events[:10]'`.

**Nota:** como o RDS está em subnet privada e não há ECS Exec nem acesso direto, qualquer diagnóstico é por logs e métricas (ver "Se um alarme disparar" no `docs/OPERATIONS.md`).

## 7. Ligar o CI de deploy (`DEPLOY_ENABLED`)

Só depois de o passo 6 funcionar à mão. O workflow `.github/workflows/deploy-backend.yml` **nasce desativado**: o job inteiro exige `vars.DEPLOY_ENABLED == 'true'`. O papel OIDC `preciosas-github-actions` só aceita o repositório `Preciosas-Semijoias/luxis` nos eventos da branch `main` (ou ambiente `production`, que o workflow não usa); portanto o deploy só roda a partir da `main`.

```sh
ROLE=$(terraform -chdir=infra/bootstrap output -raw github_actions_role_arn)
gh variable set AWS_DEPLOY_ROLE_ARN --body "$ROLE" --repo Preciosas-Semijoias/luxis
gh variable set AWS_REGION --body "us-east-2" --repo Preciosas-Semijoias/luxis
gh variable list --repo Preciosas-Semijoias/luxis      # confere (o ARN contém o ID da conta: nunca commitar)
```

(O `output` do bootstrap exige o estado local do bootstrap, que não é versionado; se ele não estiver nesta máquina, pegue o ARN no console IAM, papel `preciosas-github-actions`.) As variáveis opcionais `ECR_REPOSITORY`, `ECS_CLUSTER`, `ECS_SERVICE`, `ECS_TASK_FAMILY` e `ECS_MIGRATE_FAMILY` já têm padrão certo (`preciosas-backend`, `preciosas-cluster`, `preciosas-backend`, `preciosas-backend`, `preciosas-migrate`); só defina se o nome mudar.

Ligar:

```sh
gh variable set DEPLOY_ENABLED --body "true" --repo Preciosas-Semijoias/luxis
gh workflow run deploy-backend.yml --repo Preciosas-Semijoias/luxis --ref main
gh run watch --repo Preciosas-Semijoias/luxis
```

**Verificar:** o job termina verde; `aws ecs describe-services --cluster preciosas-cluster --services preciosas-backend --query 'services[0].deployments'` mostra uma única implantação `PRIMARY` com a tag igual ao SHA do commit; `/health` continua respondendo. A tag do workflow é o SHA, então a tag `bootstrap` não é reutilizada.

**Armadilha (deriva Terraform x CI):** o CI registra revisões novas da task definition com a imagem do SHA e atualiza o serviço; o Terraform ainda aponta para `image_tag` (padrão `bootstrap`) e **não ignora** a troca de `task_definition`. Um `terraform apply` posterior pode **reverter o serviço para a imagem antiga**. Antes de qualquer `apply` depois do CI ligado, passe `-var image_tag=<SHA em produção>` (o SHA está em `aws ecs describe-task-definition --task-definition preciosas-backend --query taskDefinition.containerDefinitions[0].image`) e leia o plano.

**Desligar o CI:** `gh variable set DEPLOY_ENABLED --body "false" --repo Preciosas-Semijoias/luxis` (ou apagar a variável). Reversível, sem custo.

## 8. Front-ends: modo `ecs` ou `amplify` (risco R1)

Decisão (R1): o repositório exige Node >= 26.8.2; o build do Amplify é documentado com Node 24 e **não há confirmação de Node 26 nem de que o "novo Amplify" seja gerenciável por `aws_amplify_app`**. Por isso o padrão é `frontend_hosting = "ecs"` (um serviço Fargate por app no cluster do backend, regras por host no ALB). Custo extra do modo `ecs`: ≈ US$ 21–22 por mês (2 Fargate + 2 IPv4, ver 5.1).

**Modo `ecs`** (padrão; exige `domain_name`, porque as regras por host precisam dele: sem domínio os serviços de front-end não são criados):

- `module.frontends` cria os ECR `preciosas-admin` (host `app.<dominio>`) e, com `site_enabled = true`, `preciosas-site` (host apex e `www`), grupos de log e serviços Fargate.
- **Imagens:** `frontend/Dockerfile` (painel) e `site/Dockerfile` (site) existem (Next standalone, multi-stage, usuário `node`, contexto = raiz do monorepo, arm64 para o Fargate). `NEXT_PUBLIC_*` são embutidas no build, então vão como `--build-arg` (a variável da tarefa não as muda no navegador):

  ```sh
  D=<dominio.com.br>; ECR_ADMIN=$(terraform -chdir=infra/envs/prod output -json frontend_ecr_repository_urls | jq -r .admin)
  docker buildx build --platform linux/arm64 -f frontend/Dockerfile -t "$ECR_ADMIN:bootstrap" \
    --build-arg NEXT_PUBLIC_API_URL=https://api.$D --build-arg NEXT_PUBLIC_SITE_URL=https://$D --push .
  # site (com site_enabled = true):
  docker buildx build --platform linux/arm64 -f site/Dockerfile -t "$ECR_SITE:bootstrap" \
    --build-arg NEXT_PUBLIC_SITE_URL=https://$D \
    --build-arg MEDIA_PUBLIC_BASE_URL=$(terraform -chdir=infra/envs/prod output -raw media_public_base_url) --push .
  ```

  Os repositórios `preciosas-admin` e `preciosas-site` só existem **depois** do `apply` (módulo `frontends`); como os serviços sobem na mesma `apply`, o primeiro `apply` deixa os serviços de front-end tentando puxar uma imagem inexistente até o push (o circuit breaker marca falha e o ECS repete). Alternativa: `apply -target=module.frontends[0].aws_ecr_repository.this` primeiro, empurrar as imagens e então o `apply` completo. As imagens foram construídas e executadas localmente (porta 3000, `healthy`, usuário não-root); **o deploy no ECS nunca foi verificado**. As imagens seguintes (tag = SHA) são publicadas pelo workflow `deploy-frontends.yml` (passo 7.1).
- **`SITE_PROXY_SECRET`:** o Terraform cria `/preciosas/prod/site-proxy-secret` (SSM SecureString, 48 caracteres aleatórios gerados pelo provedor `random`; o valor fica só no estado remoto cifrado e no SSM, nunca em arquivo) e o injeta como segredo no backend e no **site** (o painel não recebe). Sem ele o IP real da cliente não chega ao backend. **Rotação:** troque o valor no SSM e force novo deploy do backend e do site (o Terraform ignora mudanças no valor).
- **`TRUST_PROXY_HOPS`:** backend (`backend_trust_proxy_hops`, padrão 1 = ALB) e site (`site_trust_proxy_hops`, padrão 1 = ALB). **Com CDN na frente do site, o do site passa a 2** (cada CDN soma um salto); o do backend só muda se houver CDN na frente da API. Nunca `true`.
- **`CORS_ORIGINS`:** `https://app.<dominio>` e, com `site_enabled`, `https://<dominio>` e `https://www.<dominio>`, mais `extra_cors_origins`. Sem domínio vai uma origem `.invalid` (o backend em produção recusa subir com a lista vazia ou com `*`).

**Modo `amplify`** (só depois de confirmar suporte a Node 26 e a gestão pelo Terraform):

```sh
export TF_VAR_github_access_token="$(security find-generic-password -s preciosas-github-amplify-token -w)"   # nome sugerido; grave antes no Keychain
```

```hcl
frontend_hosting  = "amplify"
enable_auto_build = false     # padrão; ligar só por decisão (build a cada push)
```

Cria `preciosas-admin` (e `preciosas-site` com `site_enabled`) como `WEB_COMPUTE`, com `appRoot` de monorepo (`frontend`/`site`) e branch `main` sem build automático; o apex, `www` e `app` são criados pelo próprio Amplify na zona Route 53. Sem `github_access_token` o app é criado sem repositório conectado. Não escreva o token em `terraform.tfvars`.

**Verificar** (qualquer modo): `terraform plan` sem diferenças; `curl -fsSI https://app.<dominio.com.br>` devolve 200 ou redireciona ao login; no modo `ecs`, `aws ecs list-services --cluster preciosas-cluster` lista também os serviços `preciosas-admin` (e `preciosas-site`).

## 9. Voltar ao `free` (o que `prevent_destroy` impede de propósito)

Trocar `deployment_profile` de volta a `free` faz o Terraform tentar **destruir** o RDS, a chave KMS e o resto (`count` 1 para 0). O plano **falha de propósito** (`prevent_destroy`) e nada é aplicado. Isso é a proteção funcionando; não contorne por pressa.

**Antes de qualquer coisa:**

1. Desligue o CI (`DEPLOY_ENABLED=false`, passo 7).
2. **Dados:** a chave KMS apagada **inutiliza os CPFs cifrados** `[IRREVERSÍVEL]`; o RDS apagado só se recupera pelo snapshot. Faça um snapshot manual e exporte o que importa: `aws rds create-db-snapshot --db-instance-identifier preciosas-db --db-snapshot-identifier preciosas-db-manual-$(date +%Y%m%d)` e `aws rds wait db-snapshot-available --db-snapshot-identifier <id>`.
3. O snapshot final automático chama-se `preciosas-db-final` (`skip_final_snapshot = false`); **snapshots continuam sendo cobrados** pelo armazenamento até serem apagados conscientemente (`aws rds delete-db-snapshot`).

**Caminho consciente (decisão do Gabriel):** (a) um commit que remove `prevent_destroy` do RDS e da chave KMS e coloca `deletion_protection = false` no RDS e `enable_deletion_protection = false` no ALB (a proteção também existe na própria AWS: sem o `apply` que a baixa, a API recusa a exclusão); (b) `terraform apply` ainda no `standard` para baixar as proteções; (c) só então `deployment_profile = "free"`, `plan` lido por inteiro, `apply`. O `terraform state rm` **não** é o caminho recomendado: ele só esquece o recurso, e o RDS e o ALB **continuam cobrando** fora do Terraform.

**O que desaparece:** RDS (e o segredo da senha), ECS/ALB, rede, Route 53 (a **zona** é destruída; se for recriada, os name servers mudam e a delegação do registrador quebra), KMS (apagamento agendado em 30 dias), Amplify, alarmes e SNS. **O que permanece:** o domínio (compra anual, fora do Terraform), ECR e imagens, Cognito, SES, SSM, bucket de estado, snapshots manuais, orçamentos (`enable_budgets`) e o **plano pago da conta**.

**Verificar:** `terraform output deployment_profile` devolve `free`; `aws ecs list-clusters`, `aws rds describe-db-instances` e `aws elbv2 describe-load-balancers` vêm vazios; acompanhe o Billing por mais 2 dias.

## 10. Checklist final e como desfazer cada passo

| # | Passo | Verificação | Custo / irreversível | Como desfazer |
|---|---|---|---|---|
| 0 | Shell com credenciais | `aws sts get-caller-identity` termina em `user/terraform-admin` | sem custo | fechar o terminal |
| 1 | MFA do raiz, plano e créditos | `aws freetier get-account-plan-state --region us-east-1`; MFA ativo no console | sem custo | n/a |
| 2 | Orçamentos | `aws budgets describe-budgets` lista `preciosas-mensal-20usd` e `preciosas-mensal-90usd` | sem custo | `enable_budgets = false` e `apply` |
| 3.1 | Registrar domínio | domínio listado no registrador | **custo anual, irreversível** | não há reembolso; deixar de renovar |
| 3.2 | `domain_name` no `free` | `ses_dkim_tokens` com 3 tokens; e-mails de teste verificados | sem custo | `domain_name = ""` e `apply` |
| 3.3 | Zona e delegação | `dig +short NS <dominio>` mostra os 4 name servers do Terraform | custo pequeno da zona | `terraform destroy -target` da zona **só com ordem do Gabriel** (passo 9) |
| 3.4 | DKIM e SES de produção | `DkimAttributes.Status` = `SUCCESS`; `ProductionAccessEnabled` verdadeiro | sem custo | pedido não se retira |
| 4 | Upgrade do plano | `get-account-plan-state` mostra plano pago | **custo por uso sem teto, irreversível** | não há retorno ao gratuito; apagar recursos |
| 5 | Perfil `standard` | `terraform output deployment_profile` = `standard`; cluster ACTIVE; RDS `available`; SNS confirmado | **custo por hora (spec 4.2 (0.13): ≈ US$ 87–96/mês com ecs (mínimo ≈ 86,5), piso ≈ 65 + Amplify com amplify; portão US$ 90)** | passo 9 (não é um `apply` simples) |
| 6 | Migração, serviço e `/health` | migração com código de saída 0; `/health` 200 | custo do 5 | rollback: `docs/OPERATIONS.md` (Rollback) |
| 7 | CI | job verde; `deployments` com tag igual ao SHA | sem custo extra | `DEPLOY_ENABLED=false` |
| 8 | Front-ends | `app.<dominio>` responde; serviços listados | **US$ 15–25/mês a mais no modo `ecs`** | `site_enabled = false` ou `frontend_hosting` de volta e `apply` (destrói só os serviços de front-end, sem `prevent_destroy`) |
| 9 | Voltar ao `free` | perfil `free`; sem cluster, RDS ou ALB | exclui RDS e KMS (**irreversível**) | restaurar do snapshot (`docs/OPERATIONS.md`, Restaurar o banco) |

### 7.1 CI dos front-ends (`DEPLOY_FRONTENDS_ENABLED`)

O workflow `.github/workflows/deploy-frontends.yml` constrói e publica `preciosas-admin` (`frontend/Dockerfile`) e `preciosas-site` (`site/Dockerfile`) no ECR (linux/arm64, tag = SHA do commit, tags IMMUTABLE, cache de build no GitHub Actions), registra uma revisão nova da task definition com a imagem e atualiza o serviço ECS (`preciosas-admin`, `preciosas-site`; a família tem o mesmo nome do serviço), esperando `services-stable`. Uma matriz roda um job por app; o segundo deploy espera o primeiro (`concurrency`). Gatilhos: push na `main` em `frontend/**`, `site/**`, `package*.json`, `.npmrc` e no próprio workflow, mais `workflow_dispatch`. Como o do backend, **nasce desativado**: o job exige `vars.DEPLOY_FRONTENDS_ENABLED == 'true'`, então não falha em push enquanto só o perfil `free` existe. Usa o mesmo papel OIDC (só a `main`) e não usa `environment`.

**Pré-requisito no bootstrap (código pronto, falta aplicar):** o bloco de push no ECR da política do papel `preciosas-github-actions` (`infra/bootstrap/main.tf`) agora lista `preciosas-backend`, `preciosas-admin` e `preciosas-site`. Como o bootstrap já está aplicado com a versão antiga, rode `terraform plan` e `apply` nele (muda só essa política IAM, sem custo) antes de ligar `DEPLOY_FRONTENDS_ENABLED`; sem isso o push falha com `AccessDenied`. As ações de ECS já valem para `*`.

Variáveis de repositório (nenhum segredo; as `NEXT_PUBLIC_*` são públicas por natureza e entram por `--build-arg`):

| Variável | Obrigatória | Valor |
| --- | --- | --- |
| `DEPLOY_FRONTENDS_ENABLED` | sim | `true` liga |
| `AWS_DEPLOY_ROLE_ARN`, `AWS_REGION` | sim | as mesmas do passo 7 |
| `NEXT_PUBLIC_API_URL` | sim | `https://api.<dominio>` (build-arg do painel; igual a `backend_url` do Terraform) |
| `NEXT_PUBLIC_SITE_URL` | sim | `https://<dominio>` (build-arg do painel e do site) |
| `MEDIA_PUBLIC_BASE_URL` | recomendada | `https://<dominio-cloudfront>` (saída `media_public_base_url` do Terraform; build-arg do site, senão `next/image` recusa as fotos) |
| `DEPLOY_SITE_ENABLED` | não (padrão `true`) | `false` se `site_enabled = false` no Terraform: publica só o painel |
| `ECS_CLUSTER` | não | padrão `preciosas-cluster` |
| `ECR_REPOSITORY_ADMIN`, `ECR_REPOSITORY_SITE` | não | padrões `preciosas-admin`, `preciosas-site` |
| `ECS_SERVICE_ADMIN`, `ECS_SERVICE_SITE` | não | padrões `preciosas-admin`, `preciosas-site` |

Ativar (só depois do `apply` do standard com `frontend_hosting = "ecs"` e das imagens `bootstrap` do passo 8, e do ajuste do bootstrap acima):

```sh
gh variable set NEXT_PUBLIC_API_URL --body "https://api.$D" --repo Preciosas-Semijoias/luxis
gh variable set NEXT_PUBLIC_SITE_URL --body "https://$D" --repo Preciosas-Semijoias/luxis
gh variable set DEPLOY_FRONTENDS_ENABLED --body "true" --repo Preciosas-Semijoias/luxis
gh workflow run deploy-frontends.yml --repo Preciosas-Semijoias/luxis --ref main
gh run watch --repo Preciosas-Semijoias/luxis
```

**Verificar:** os dois jobs verdes; `aws ecs describe-services --cluster preciosas-cluster --services preciosas-admin preciosas-site --query 'services[].deployments'` mostra uma só implantação `PRIMARY` por serviço; `https://app.<dominio>` e `https://<dominio>` respondem. Reexecutar o mesmo commit não reconstrói a imagem (a tag do SHA já existe), só registra a revisão e atualiza o serviço. **Mesma armadilha de deriva do passo 7:** antes de um `terraform apply` depois do CI ligado, passe `-var image_tag=<SHA em produção>` (a variável vale para os três serviços; se backend e front-ends estiverem em SHAs diferentes, ajuste a imagem na leitura do plano). Alterar `NEXT_PUBLIC_*` exige novo build (disparar o workflow), não basta mudar a task definition.

**Depois de 24 horas do passo 5** (o custo aparece no Billing com cerca de um dia de atraso): conferir o Billing e o Cost Explorer por serviço (`aws ce get-cost-and-usage --time-period Start=AAAA-MM-01,End=AAAA-MM-DD --granularity MONTHLY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE`), confirmar que os alarmes chegam por e-mail e fazer a fumaça: `/health`, login do admin, cadastro de cliente, lead.

## Divergências e limites conhecidos (conferidos em 2026-12-05)

- O texto original da seção 6.1 do plano cita `CPF_VAULT=local`/`kms`: **a variável não existe** no backend nem no Terraform (ver 5.4).
- `infra/scripts/free-guard.sh` não permite `aws_budgets_*`: o passo 2 reprova na guarda mesmo sendo o esperado.
- (Resolvida) `docs/OPERATIONS.md` dizia que `EMAIL_PROVIDER` e `EMAIL_FROM` não eram injetados; o `infra/modules/backend/main.tf` os injeta (`ses`/`log` conforme `domain_name`) e o OPERATIONS foi corrigido.
- O módulo `auth` não usa o SES (`ses_from_identity_arn = ""`): Cognito segue no remetente padrão.
- O `deploy-frontends.yml` nunca rodou (validado só por parsing de YAML; `actionlint` não estava instalado). O papel OIDC do bootstrap só tem permissão de push no ECR `preciosas-backend`: veja o passo 7.1.
- `image_tag` fixo no Terraform pode reverter o serviço depois do CI (passo 7).

## 12. Roteiro de verificação com a AWS real (depois do `apply`)

Nada abaixo foi executado até hoje: os testes automáticos usam simulados (`cognito-local`, cofre local, tabela de capitais). Rode na ordem e anote o resultado.

1. **Cognito real.** Cadastre uma cliente de teste pelo site, confirme o código recebido por e-mail (SES) e entre. Confira que os cookies saem `httpOnly` e `Secure`, que `POST /public/v1/me/...` com origem fora do `CORS_ORIGINS` é recusado e que `PATCH /me` grava `terms_version`.
2. **KMS real (CPF).** Grave um CPF pelo `PATCH /me` e confira no banco o prefixo `v2k:`. Exporte os dados (`GET /me/export`) e veja o CPF voltar. Prove a política: `aws kms decrypt` sem `EncryptionContext` deve dar `AccessDeniedException`.
3. **Ordem do KMS (passo 2 do plano).** Só depois de a etapa anterior passar: numa tarefa avulsa do ECS, `npm run prod:cpf:reencrypt` até a segunda execução devolver 0; então acrescente `customer_id` em `cpf_kms_required_context_keys` e aplique. Detalhes na lacuna 15 de `docs/LGPD.md`.
4. **Amazon Location.** Cadastre uma revendedora com CEP de cidade pequena e de capital de cada região. Confira latitude e longitude gravadas e o roteamento do pedido. Se o provedor Esri errar CEPs no Brasil, troque `place_index_data_source` para `Here` e repita.
5. **ALB e IP do cliente.** Com `SITE_PROXY_SECRET` e `site_trust_proxy_hops` corretos, faça 6 logins errados seguidos a partir de uma rede e depois de outra: o limite por IP deve contar cada rede à parte (e não bloquear as duas juntas).
6. **Imagens e deploy.** Aplique o bootstrap (política do papel OIDC), ligue `DEPLOY_FRONTENDS_ENABLED` e rode o workflow `deploy-frontends` à mão; confira os dois serviços estáveis no ECS.
