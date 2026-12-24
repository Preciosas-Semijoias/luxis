# Roteiro de ativação da AWS (do perfil `free` ao `standard`)

Leva a conta do perfil `free` ao sistema no ar: uma instância EC2 `t4g.small` (Caddy, backend, painel e site em Docker Compose) mais um RDS PostgreSQL. **Nada daqui foi executado na AWS.** Os comandos foram conferidos contra `infra/`, `infra/host/` e `.github/workflows/`; quando o código mudar, o código vale mais que este texto. Contexto: [infra/README.md](../infra/README.md) (perfis e decisões), [OPERATIONS.md](OPERATIONS.md#aws-runbook) (o dia a dia: deploy, volta, restauração, segredos, alarmes) e a [spec](superpowers/specs/2026-12-22-aws-instancia-unica-fotos-design.md).

**Legenda.** `[CUSTO]` o passo gera cobrança. `[IRREVERSÍVEL]` não se desfaz (ou só com perda). `[SEM CUSTO]` é leitura ou recurso gratuito. `<dominio>` é o domínio sem `https://` nem subdomínio (ex.: `exemplo.com.br`).

## Estado de partida

- Perfil `free` aplicado em 2026-12-05: `infra/bootstrap` (bucket de estado, OIDC do GitHub, papel `preciosas-github-actions`) e `infra/envs/prod` (ECR `preciosas-backend`, logs, SSM, Cognito, SES). O código mudou depois disso; o que falta aplicar aparece no `plan` do passo 1.1.
- O estado do `bootstrap` é **local** (`infra/bootstrap/terraform.tfstate`, ignorado pelo git): os passos 5 e 7 só funcionam na máquina que o tem. O de `envs/prod` fica no S3 (`infra/envs/prod/backend.hcl`, também local).
- Plano da conta (leitura de 2026-12-04): `FREE`, US$ 100 de crédito, **expira em 2027-06-04**.
- Não existe ainda: domínio, orçamento, rede, banco, instância.
- O código desta topologia precisa estar na `main` do repositório `preciosas`.

## Regras

1. **A infraestrutura só se aplica a partir do repositório `preciosas`.** No da marca (`Preciosas-Semijoias/luxis`) o rebrand troca os nomes dentro de `infra/`. As **imagens**, ao contrário, só são construídas no da marca.
2. **A ordem importa:** orçamentos antes do upgrade; upgrade antes do `standard`; `main` da marca protegida e Environment `production` configurado antes do `bootstrap`; domínio verificado no SES antes do `apply` completo.
3. **Todo `apply` usa um plano salvo e lido por inteiro.** Salve com o final `.tfplan`: é o que o `.gitignore` cobre, e o plano pode conter segredos.
4. **Segredo nunca vai para arquivo.** `terraform.tfvars` é ignorado pelo git e só leva valores não sensíveis.
5. **Nada de `terraform destroy`.** Para voltar ao `free`, ver o passo 12.

## 0. Preparar o shell (repetir em cada sessão) `[SEM CUSTO]`

```sh
cd /caminho/do/preciosas    # raiz do repositório; os comandos daqui em diante partem dela
export AWS_ACCESS_KEY_ID="$(security find-generic-password -s preciosas-aws-access-key-id -w)"
export AWS_SECRET_ACCESS_KEY="$(security find-generic-password -s preciosas-aws-secret-access-key -w)"
export AWS_DEFAULT_REGION="$(security find-generic-password -s preciosas-aws-region -w)"
export AWS_REGION="$AWS_DEFAULT_REGION"
export D="<dominio>"                                      # a partir do passo 3
aws sts get-caller-identity --query Arn --output text     # termina em :user/terraform-admin
```

Não imprima nem grave essas variáveis em arquivo. Se algum valor vier vazio, pare.

## 1. Conferências

### 1.1 Ferramentas e estado `[SEM CUSTO]`

Precisa de `terraform` (>= 1.10), `aws`, `jq`, `gh`, `dig` e do plugin do Session Manager, que abre o terminal na instância (não há SSH): `brew install --cask session-manager-plugin`.

`infra/envs/prod/terraform.tfvars` (crie se não existir):

```hcl
deployment_profile = "free"
```

```sh
terraform -chdir=infra/envs/prod init -backend-config=backend.hcl
terraform -chdir=infra/envs/prod plan
```

**O que esperar:** nenhuma destruição. Aparecem os repositórios ECR `preciosas-admin` e `preciosas-site` com suas políticas, e a mídia (`module.media`: bucket e CloudFront) sendo criada; se ela já existir, só a mudança para `PriceClass_All`. Tudo isso é gratuito e entra no passo 2. Outra mudança: entenda antes de seguir.

### 1.2 MFA do usuário raiz `[SEM CUSTO]`

O raiz faz upgrade, vê a fatura e fecha a conta. Console, entrar como raiz, *Security credentials*, *Multi-factor authentication (MFA)*. **Verificar:** o dispositivo aparece ativo. Faça o mesmo no `terraform-admin` e não crie chave de acesso para o raiz.

### 1.3 Plano da conta e créditos `[SEM CUSTO]`

```sh
aws freetier get-account-plan-state --region us-east-1
```

Anote tipo de plano, saldo e data de fim. Sem upgrade até o fim do período (ou do crédito), a conta é encerrada.

## 2. Orçamentos `[SEM CUSTO]`

Os orçamentos só **avisam por e-mail**; nada desliga recursos. Acrescente ao `terraform.tfvars`:

```hcl
enable_budgets = true
alert_email    = "<seu e-mail>"   # sem e-mail o orçamento é criado, mas não avisa ninguém
```

```sh
cd infra/envs/prod
terraform plan -out=orcamentos.tfplan
terraform show orcamentos.tfplan | less
terraform show -json orcamentos.tfplan > plan.json
../../scripts/free-guard.sh plan.json
```

**A guarda vai falhar, e só pode falhar por `aws_budgets_budget`** (o tipo não está na lista dela). Se apontar qualquer outro tipo, pare. **No plano:** os itens do passo 1.1 mais `module.monitoring[0].aws_budgets_budget.monthly["20"]`, `["45"]` e `["90"]`.

```sh
terraform apply orcamentos.tfplan
rm plan.json orcamentos.tfplan
aws budgets describe-budgets --account-id "$(aws sts get-caller-identity --query Account --output text)" \
  --query 'Budgets[].[BudgetName,BudgetLimit.Amount]' --output table
cd ../../..
```

**Verificar:** `preciosas-mensal-20usd`, `preciosas-mensal-45usd` e `preciosas-mensal-90usd`. Como ler os avisos:

- **`preciosas-mensal-45usd` é o que importa:** 45 é o teto do projeto, e ele só avisa quando o gasto passa disso ou vai passar (previsto). Todo aviso dele merece ação.
- Os de 20 e de 90 avisam em 50%, 80% e 100% do gasto e 100% do previsto. O de 20 vale só no `free`: com o `standard` no ar (≈ US$ 34) ele avisaria todo mês, então o `apply` do `standard` o remove.
- Todos medem o gasto **antes do crédito promocional**: avisam mesmo enquanto o crédito paga a conta. A previsão da AWS precisa de algumas semanas de histórico; até lá só valem os avisos do gasto real.

**Desfazer:** `enable_budgets = false` e `apply`.

## 3. Domínio, zona e SES (primeira fase do `standard`)

O Cognito só aceita enviar pelo SES com o domínio **já verificado**, e a verificação depende de DNS. Por isso o primeiro `apply` tem duas fases: aqui, e-mail e DNS; no passo 6, o resto.

### 3.1 Registrar o domínio `[CUSTO]` `[IRREVERSÍVEL]` (compra anual)

Route 53 (*Registered domains*) ou outro registrador, como o Registro.br. O Terraform não gerencia o registro. Prefira um final de até três letras por parte (`.com`, `.com.br`): a validação de e-mail do backend recusa finais maiores, como `.store`.

### 3.2 Criar identidade de e-mail, zona e DKIM `[CUSTO]` (≈ US$ 0,50/mês pela zona)

`terraform.tfvars` completo:

```hcl
deployment_profile  = "standard"
enable_budgets      = true
alert_email         = "<seu e-mail>"
domain_name         = "<dominio>"
ses_test_recipients = ["<seu e-mail>"]   # recebe e-mail enquanto o SES estiver em modo de teste
```

> **A partir daqui, um `terraform apply` sem `-target` cria tudo e começa a cobrar.** E não volte o perfil a `free` entre as fases: o plano apagaria a zona (a `free-guard` não olha exclusões), e a delegação quebraria.

```sh
cd infra/envs/prod
terraform plan -out=fase1.tfplan \
  -target='module.email' \
  -target='module.dns[0].aws_route53_zone.main' \
  -target='module.dns[0].aws_route53_record.dkim'
terraform show fase1.tfplan | less
```

**O plano só pode ter** `module.email.*`, a zona e os três registros `dkim[0..2]`. O que já existe em `module.email` pode aparecer com mudança de etiqueta (`Profile`) e a política `preciosas-ses-send` com o domínio a mais. Se aparecer `module.app_host`, `module.database` ou `module.auth`, pare. **Nunca mire `module.dns` inteiro:** os registros A dependem da instância e a trariam junto.

```sh
terraform apply fase1.tfplan
terraform output name_servers       # os 4 servidores de nomes da zona do Terraform
cd ../../..
```

A AWS manda um e-mail a cada endereço de `ses_test_recipients`: clique no link.

### 3.3 Delegar os servidores de nomes

**Domínio em outro registrador:** troque os servidores de nomes, no painel dele, pelos quatro acima.

**Domínio registrado no Route 53:** o registro criou **uma zona própria**, com outros servidores. Vale a do Terraform:

```sh
aws route53domains update-domain-nameservers --region us-east-1 --domain-name "$D" \
  --nameservers Name=<ns1> Name=<ns2> Name=<ns3> Name=<ns4>
aws route53 list-hosted-zones-by-name --dns-name "$D" \
  --query 'HostedZones[].[Id,Name,Config.Comment]' --output table
```

A do Terraform tem o comentário `Zona publica do sistema`. Depois que o `dig` abaixo estiver certo, apague a **outra** (cobra à parte e confunde): `aws route53 delete-hosted-zone --id <id-da-automatica>`. O comando só aceita zona sem registros além de NS e SOA. `[IRREVERSÍVEL]` Confira o ID duas vezes.

**Verificar** (de minutos a horas):

```sh
dig +short NS "$D"      # os mesmos 4 do output
```

### 3.4 Esperar o SES verificar o domínio

```sh
aws sesv2 get-email-identity --email-identity "$D" \
  --query '[DkimAttributes.Status,VerifiedForSendingStatus]' --output text
```

**Só siga para o passo 6 com `SUCCESS` e `True`.** Se ficar em `PENDING` com a delegação certa, espere: a AWS repete a consulta sozinha.

### 3.5 Pedir a saída do modo de teste do SES `[SEM CUSTO]`

Em modo de teste o SES só entrega a endereços verificados, e **nenhuma cliente receberia o código de cadastro**. Console do SES (região `us-east-2`), *Account dashboard*, *Request production access*, com o texto de [OPERATIONS.md, "Sandbox do SES"](OPERATIONS.md#sandbox-do-ses). A resposta costuma levar cerca de um dia; não impede os próximos passos, mas **impede abrir para clientes**.

```sh
aws sesv2 get-account --query ProductionAccessEnabled     # true quando liberado
```

## 4. Upgrade do plano da conta `[CUSTO]` `[IRREVERSÍVEL]`

> Depois do upgrade há cobrança por uso **sem teto automático**. O crédito é consumido primeiro; o que passar vai para o cartão. Confirme antes que o passo 2 está aplicado.

Console, como raiz, *Billing and Cost Management*, *Account plan*, plano pago. **Verificar:** `aws freetier get-account-plan-state --region us-east-1` mostra o plano pago.

Se o passo 3 for recusado por causa do plano gratuito, faça este passo antes e volte.

## 5. Acesso do GitHub à AWS

### 5.1 Proteger a `main` do repositório da marca (ANTES do 5.3) `[SEM CUSTO]`

O papel de deploy confia na `main` de `Preciosas-Semijoias/luxis`. **Quem consegue escrever nela roda comandos como root na instância** e alcança todos os segredos. Antes de dar esse poder:

1. *Settings, Collaborators and teams*: escrita só para quem pode mexer em produção.
2. *Settings, Rules, Rulesets, New branch ruleset*: *Enforcement status* **Active**, alvo *Default branch*, regras **Restrict deletions** e **Block force pushes**.

Não ligue *Require a pull request* nem *Require status checks* sem liberar a sincronização: ela empurra direto na `main` todo dia, como `github-actions[bot]`, em avanço simples (as duas regras acima não a barram). Para exigir PR, quem empurra precisa estar na *Bypass list*; **não foi confirmado** que o GitHub aceite ali o ator dessa sincronização.

```sh
gh api repos/Preciosas-Semijoias/luxis/rules/branches/main --jq '.[].type'   # deletion e non_fast_forward
```

A prova de que a sincronização continua passando é o passo 7.1. "Push para o main rejeitado" no log dela é a proteção barrando.

### 5.2 Configurar o Environment `production` no repositório da marca (ANTES do 5.3) `[SEM CUSTO]`

O papel da AWS passa a confiar só num job do Environment `production` (e na `main`). Um environment sem configuração **não protege nada**: não pede aprovação nem limita o ramo, e o GitHub o cria sozinho quando um workflow o cita.

O repositório da marca já tem um environment **`Production`**, criado pela integração da Vercel. Pelo que se sabe, o GitHub não diferencia maiúsculas nesses nomes (não confirmado na documentação oficial; o papel aceita as duas grafias), então o workflow usa esse mesmo: configure o que existe. Se a Vercel ainda publicar por ele, confira um deploy dela depois.

Entre como **administrador** (a conta `Preciosas-Semijoias`; quem tem só `write` não configura) em *Settings → Environments → Production*:

1. **Required reviewers:** marque quem aprova (até 6; basta um aprovar). Com **Prevent self-review**, quem dispara não aprova o próprio deploy: só ligue se houver outra pessoa (ou conta) para aprovar.
2. **Deployment branches and tags:** *Selected branches and tags*, só `main`.
3. Desmarque **Allow administrators to bypass configured protection rules**.
4. Salve.

Disponibilidade (documentação do GitHub lida em 2026-12-23): o repositório da marca é **público** e de conta pessoal, então revisores, regra de ramo e o bloqueio do bypass estão disponíveis. Se ele virar **privado**, revisores obrigatórios **não** existem em Free, Pro nem Team, a regra de ramo exige Pro ou Team, e em Free nem há environment: reveja este passo antes. Fontes: [Deployments and environments](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments) e [Managing environments](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments).

**Verificar:**

```sh
gh api repos/Preciosas-Semijoias/luxis/environments/production \
  --jq '{name, regras: [.protection_rules[].type], ramos: .deployment_branch_policy}'
```

**Esperado:** `required_reviewers` e `branch_policy` em `regras`, e `custom_branch_policies: true` em `ramos`.

### 5.3 Reaplicar o `bootstrap` `[SEM CUSTO]`

O papel aplicado em 2026-12-05 ainda é o da topologia antiga.

```sh
cd infra/bootstrap
terraform init
terraform plan -out=bootstrap.tfplan
terraform show bootstrap.tfplan | less
```

**Esperado:** **uma criação**, `aws_ssm_document.deploy` (o documento `preciosas-deploy`), e duas alterações: `aws_iam_role.github_actions` (passa a confiar só no Environment `production` de `Preciosas-Semijoias/luxis`, na `main`) e `aws_iam_policy.github_actions` (troca o `AWS-RunShellScript` pelo `preciosas-deploy`). Se o plano quiser **criar** o resto (bucket, OIDC, papel), falta o `terraform.tfstate` local: pare.

Depois do `apply`, o `deploy.yml` antigo deixa de funcionar: o novo tem de estar no repositório da marca (7.3).

```sh
terraform apply bootstrap.tfplan
cd ../..
```

## 6. Aplicar o `standard` `[CUSTO]` (daqui em diante paga-se por hora)

### 6.1 Quanto custa

Preços de tabela em `us-east-2`, 730 h/mês (os da `t4g.small`, do disco e da zona não foram reconferidos na AWS; a soma bate com a da spec):

| Item | US$/mês |
|---|---|
| EC2 `t4g.small` | 12,26 |
| Disco gp3 de 30 GB | 2,40 |
| IPv4 público | 3,65 |
| RDS `db.t4g.micro` | 11,68 |
| RDS, 20 GB gp3 (backup até 20 GB incluído) | 2,30 |
| Chave KMS do CPF | 1,00 |
| Zona do Route 53 | 0,50 |
| **Total** | **≈ 34** (≈ R$ 217 com impostos, pela estimativa da spec) |

À parte, por uso: buscas de CEP no Amazon Location (US$ 4,00 por mil), logs e tráfego acima da franquia.

**CPU da instância:** créditos no modo `standard`, **sem cobrança à parte**. Em troca, quando os créditos acabam a máquina cai para a base (20% de CPU) e o site fica lento até juntar mais. O alarme `preciosas-creditos-cpu-baixos` avisa antes.

**CPU do banco (risco que não dá para desligar):** o RDS `t4g` roda sempre no modo `unlimited`. Uso contínuo acima da base de 10% custa US$ 0,075 por vCPU-hora: **até ≈ US$ 99/mês a mais** no pior caso, com a CPU no teto o mês inteiro. O alarme `preciosas-rds-cpu-excedente` avisa antes de a cobrança começar.

A chave KMS sobe US$ 1/mês depois da primeira rotação anual e mais US$ 1 depois da segunda, e para aí. As imagens no ECR (até 10 de cada) custam centavos.

**Teto do projeto: US$ 45/mês.**

### 6.2 Plano e `apply`

Confira de novo o 3.4 (`SUCCESS True`) e que o `terraform.tfvars` tem `alert_email`: sem ele os alarmes não avisam ninguém. Variáveis opcionais em [infra/README.md](../infra/README.md#variáveis-do-standard-opcionais).

```sh
cd infra/envs/prod
terraform plan -out=standard.tfplan
terraform show standard.tfplan | less
```

A `free-guard` não se aplica aqui: ela reprovaria de propósito.

**Esperado:**

- **Criação:** tudo em `module.network[0]`, `module.database[0]`, `module.app_host[0]` (instância, IP, papel, chave KMS, segredos, grupos de log, bucket de configuração e seus arquivos) e `module.location[0]` (não existe com `enable_place_index = false`); em `module.dns[0]`, os 4 registros A (`api`, `app`, domínio e `www`); em `module.monitoring[0]`, o tópico SNS, a assinatura por e-mail e 9 alarmes; em `module.media`, a política `preciosas-media-write` e seu anexo ao papel da instância.
- **Alteração:** o Cognito (passa a enviar pelo SES), o CORS do bucket de mídia (passa às origens do domínio, se os orçamentos foram aplicados sem `domain_name`), o parâmetro SSM do perfil em `module.base` e a etiqueta `Profile` do que já existia.
- **Só um `destroy` é esperado:** `module.monitoring[0].aws_budgets_budget.monthly["20"]`, se os orçamentos foram aplicados no passo 2. Qualquer outro `destroy` ou `replace`, pare.

```sh
terraform apply standard.tfplan
rm -f *.tfplan
```

O RDS leva uns 10 minutos. Se falhar no Cognito por identidade não verificada, volte ao 3.4 e repita `plan` e `apply`: o que já foi criado permanece.

**Proteções criadas:**

| Recurso | Proteção |
|---|---|
| RDS `preciosas-db` | `prevent_destroy`, `deletion_protection`, snapshot final `preciosas-db-final` |
| Chave `alias/preciosas-cpf` | `prevent_destroy`, 30 dias até apagar. **Apagar torna ilegíveis os CPFs** `[IRREVERSÍVEL]` |
| Cognito, bucket de estado | `prevent_destroy` |

**Verificar:**

```sh
terraform output deployment_profile     # "standard"
terraform output app_public_ip
aws rds describe-db-instances --db-instance-identifier preciosas-db \
  --query 'DBInstances[0].DBInstanceStatus' --output text        # available
cd ../../..
dig +short "api.$D"                      # o app_public_ip
```

### 6.3 A instância terminou de se preparar?

```sh
export ID="$(terraform -chdir=infra/envs/prod output -raw app_instance_id)"
aws ssm describe-instance-information \
  --query 'InstanceInformationList[].[InstanceId,PingStatus]' --output text     # Online
aws ssm start-session --target "$ID"
```

Dentro da instância (é assim que se entra nela em todo o roteiro; `sudo -i` abre o shell de root):

```sh
sudo -i
cloud-init status --wait                          # status: done
tail -n 5 /var/log/cloud-init-output.log          # "Instância pronta. Falta o deploy: ..."
systemctl is-active docker preciosas-imds             # active / active
```

Se deu erro, o log acima diz onde. Mudar o `user_data` no Terraform **não** o executa de novo (só para e religa a máquina): corrija, aplique e recrie a instância ([OPERATIONS.md](OPERATIONS.md#recriar-a-instância-do-zero)).

### 6.4 Alarmes `[SEM CUSTO]`

1. **Confirme a assinatura** no e-mail do SNS (*Confirm subscription*). Sem o clique nenhum alarme chega.
2. **Teste o envio:**

```sh
aws sns list-subscriptions-by-topic \
  --topic-arn "$(aws sns list-topics --query "Topics[?contains(TopicArn,'preciosas-alerts')].TopicArn" --output text)" \
  --query 'Subscriptions[].SubscriptionArn' --output text        # um ARN, não "PendingConfirmation"
aws cloudwatch set-alarm-state --alarm-name preciosas-cpu-alta \
  --state-value ALARM --state-reason "teste de envio"
```

Chega um e-mail, e outro quando o alarme volta sozinho a OK. **Não teste com `preciosas-instancia-status` nem `preciosas-instancia-reinicio`:** eles recuperam e reiniciam a máquina de verdade.

`preciosas-memoria-alta` e `preciosas-disco-alto` tratam falta de dados como alarme: **disparam logo após o `apply`** e voltam a OK quando o agente publica, alguns minutos depois do 6.3. Se não voltarem, o agente não está enviando. O tópico SNS não é cifrado: as mensagens levam só nome e estado do alarme.

`preciosas-creditos-cpu-baixos` também **dispara logo após o `apply`, e é esperado**: a instância nova começa sem créditos de CPU e junta até 24 por hora. Ele volta a OK acima de 48, umas 2 a 3 horas depois. **Esse e-mail de OK é o sinal verde para o primeiro deploy.**

```sh
aws cloudwatch describe-alarms --alarm-name-prefix preciosas- \
  --query 'MetricAlarms[].[AlarmName,StateValue]' --output table        # 9 alarmes em OK
```

## 7. Repositório da marca

### 7.1 Trazer o código

```sh
gh workflow run sync-upstream.yml -R Preciosas-Semijoias/luxis
gh run list --workflow sync-upstream.yml -R Preciosas-Semijoias/luxis --limit 1
```

**Verificar:** terminou verde e os dois valores são iguais:

```sh
git fetch origin && git rev-parse origin/main
gh api repos/Preciosas-Semijoias/luxis/contents/psj/UPSTREAM_SHA -H 'Accept: application/vnd.github.raw'
```

### 7.2 Segredo e variáveis

```sh
R=Preciosas-Semijoias/luxis
terraform -chdir=infra/bootstrap output -raw github_actions_role_arn | gh secret set AWS_DEPLOY_ROLE_ARN -R $R
gh variable set AWS_REGION --body us-east-2 -R $R
gh variable set PUBLIC_DOMAIN --body "$D" -R $R
gh secret list -R $R; gh variable list -R $R
```

O ARN é **segredo**, não variável: contém o ID da conta, e o log de repositório público é público. `PUBLIC_DOMAIN` é o mesmo `domain_name` do Terraform. No repositório `preciosas` não configure nada disso: o papel não confia nele.

### 7.3 Levar os workflows por PR

A sincronização não copia workflows. Copie os dois **sem alterar** (os nomes `preciosas-*` neles são os recursos da AWS). O token do `gh` precisa do escopo `workflow` (`gh auth refresh -s workflow`).

```sh
PRECIOSAS="$PWD"
gh repo clone Preciosas-Semijoias/luxis ../preciosas-marca && cd ../preciosas-marca
git switch -c ci/deploy-aws
for f in deploy.yml uptime.yml; do
  git -C "$PRECIOSAS" show "origin/main:.github/workflows/$f" > ".github/workflows/$f"
done
git add .github/workflows/deploy.yml .github/workflows/uptime.yml
git commit -m "ci: deploy na instância e verificação externa"
git push -u origin ci/deploy-aws
gh pr create -R Preciosas-Semijoias/luxis --base main --fill
cd "$PRECIOSAS"
```

Leia e faça o merge. Os workflows nascem desativados.

## 8. Primeiro deploy

**Espere algumas horas depois do 6.2.** A instância nova começa **sem créditos de CPU** e trabalha a 20% da capacidade até juntar alguns. O sinal é o e-mail de OK do `preciosas-creditos-cpu-baixos` (umas 2 a 3 horas), ou o saldo acima de 48:

```sh
aws cloudwatch get-metric-statistics --namespace AWS/EC2 --metric-name CPUCreditBalance \
  --dimensions Name=InstanceId,Value="$ID" --period 300 --statistics Minimum \
  --start-time "$(date -u -v-15M +%Y-%m-%dT%H:%M:%SZ)" --end-time "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  --query 'sort_by(Datapoints,&Timestamp)[-1].Minimum' --output text
```

Sem esperar, o deploy ainda deve caber nos prazos (180 s para responder, 30 min no total), só que devagar. No ensaio local, com a CPU limitada a 0,4 (a base), levou 1 min; limitada a 0,1, 9 min e meio, dos quais 1 min esperando as respostas. **O tempo na AWS não foi medido.** Se estourar o prazo, espere e **dispare o deploy de novo**: as imagens já enviadas são reaproveitadas.

Antes, na instância (6.3), confira que o Docker da máquina sabe rodar com `--init`, que o `compose.yml` usa:

```sh
sudo docker run --rm --init public.ecr.aws/docker/library/busybox:stable true && echo ok
```

**Esperado:** `ok`. Se falhar, não publique: veja a mensagem (o provável é faltar o `docker-init`).

No seu computador:

```sh
gh variable set DEPLOY_ENABLED --body true -R Preciosas-Semijoias/luxis
gh workflow run deploy.yml -R Preciosas-Semijoias/luxis --ref main
gh run list --workflow deploy.yml -R Preciosas-Semijoias/luxis --limit 1    # pegue o ID
gh run watch <id> -R Preciosas-Semijoias/luxis
```

Com revisores no environment, a execução para em *Waiting* até alguém aprovar (botão **Review deployments** na página da execução). São dois jobs no environment (imagens e instância): conte com uma aprovação para cada um.

Constrói as três imagens, envia ao ECR e roda `/opt/preciosas/deploy.sh <sha>` na instância (pelo documento `preciosas-deploy`), que migra o banco vazio e sobe a pilha. O deploy é **sempre manual**. **Verificar:** job verde e:

```sh
curl -fsS "https://api.$D/health"
for h in "$D" "www.$D" "app.$D"; do curl -sS -o /dev/null -w "$h %{http_code}\n" "https://$h/"; done   # 200 ou 3xx
```

**Se falhar:** o log do GitHub só traz os passos. O detalhe está na instância, em `/run/preciosas/deploy.log` (como root), e no CloudWatch: `aws logs tail /preciosas/backend --since 30m` (também `/preciosas/migrations`, `/preciosas/admin`, `/preciosas/site` e `/preciosas/caddy`). No primeiro deploy não há versão anterior para voltar: os contêineres ficam de pé para diagnóstico.

O job confere o Caddy só na porta 80. Se os `curl` acima derem erro de certificado, espere alguns minutos e veja `/preciosas/caddy`; a causa mais comum é o DNS ainda não apontar para a instância.

## 9. Primeiro administrador

Depois do primeiro deploy, pelo Session Manager (6.3):

```sh
sudo -i
cd /opt/preciosas
read -rsp 'Senha: ' SUPERUSER_PASSWORD; echo; export SUPERUSER_PASSWORD
docker compose run --rm --no-deps \
  -e SUPERUSER_PASSWORD \
  -e SUPERUSER_NAME='<nome>' \
  -e SUPERUSER_SURNAME='<sobrenome>' \
  -e SUPERUSER_EMAIL='<e-mail>' \
  -e SUPERUSER_PHONE='<DDD + número>' \
  migracao npm run prod:seed:superuser
unset SUPERUSER_PASSWORD
```

- `-e SUPERUSER_PASSWORD` vai **sem valor** de propósito: o Compose o pega do shell, e a senha não entra no histórico nem na lista de processos. Não escreva `-e SUPERUSER_PASSWORD=...`.
- A tarefa `migracao` conecta como administrador do banco (o backend, como `preciosas_app`, criado por ela no deploy).
- O serviço é **`migracao`**, não `backend`: `docker compose run backend` falha com `Address already in use`, porque pede o IP fixo do backend que está no ar.
- Funciona só em `/opt/preciosas` e depois do deploy, que grava ali o `.env` (sem segredos) com as variáveis que o Compose exige.
- Senha: ao menos 10 caracteres, com maiúscula, minúscula, número e caractere especial. As cinco variáveis são obrigatórias.

**Verificar:** a saída tem `Superuser created: <e-mail>`, e o login em `https://app.<dominio>` funciona. Rodar de novo com o mesmo e-mail **troca a senha** e reativa a conta como administradora: serve também para recuperar o acesso.

**Estado do teste:** este comando foi exercitado localmente com o `compose.yml` e a imagem de produção, num banco vazio recém-migrado. **Não foi testado numa instância real.**

## 10. Conferências depois do `apply`

Nada abaixo foi executado contra a AWS. Siga a ordem e anote o resultado.

### 10.1 Só o backend alcança as credenciais da máquina

Na instância, como root, em `/opt/preciosas`:

```sh
for s in site admin backend; do
  printf '%s: ' "$s"
  docker compose exec -T "$s" node -e "fetch('http://169.254.169.254/latest/api/token',{method:'PUT',headers:{'X-aws-ec2-metadata-token-ttl-seconds':'60'},signal:AbortSignal.timeout(4000)}).then(r=>console.log('ALCANÇA',r.status),()=>console.log('bloqueado'))"
done
docker compose exec -T caddy wget -q -T 4 -O /dev/null http://169.254.169.254/ && echo 'caddy: ALCANÇA' || echo 'caddy: ver a mensagem acima'
```

**Esperado:** `site: bloqueado`, `admin: bloqueado`, `backend: ALCANÇA 200`; no Caddy, `download timed out` (uma resposta `401` significaria que ele **alcança**). Se site, painel ou Caddy alcançarem, **pare os contêineres** (`docker compose stop`): eles poderiam usar a chave do CPF. Confira `iptables -S DOCKER-USER` e rode `/opt/preciosas/setup.sh`. Depois religue a pilha e **repita a conferência acima**:

```sh
systemctl restart preciosas-app.service      # "start" não faz nada: a unidade continua ativa
docker compose ps
```

### 10.2 O painel alcança a API de dentro da instância

```sh
docker compose exec -T admin node -e "
for (const u of [process.env.BACKEND_URL, process.env.NEXT_PUBLIC_API_URL])
  fetch(u + '/health').then(r => console.log(u, r.status), e => console.log(u, 'FALHOU', e.cause?.code))"
```

**Esperado:** 200 em `http://backend:3000` e em `https://api.<dominio>` (este passa pelo Caddy, com o certificado de verdade).

### 10.3 Reinício sem ação manual

Ainda na instância: `reboot`. Em alguns minutos, sem tocar em nada, no seu computador, `curl -fsS "https://api.$D/health"` volta a responder. **Repita o 10.1.**

### 10.4 Limite de login por cliente

São 5 tentativas por minuto **por IP**. Do seu computador:

```sh
for i in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w '%{http_code}\n' -X POST "https://app.$D/api/auth/login" \
    -H 'Content-Type: application/json' -d '{"email":"teste-limite@exemplo.com.br","password":"Errada#12345"}'
done
```

**Esperado:** cinco `401` e um `429`. **No mesmo minuto**, entre no painel por outra rede (celular no 4G): tem de funcionar. Se der 429, todos estão dividindo o mesmo limite, e o `SITE_PROXY_SECRET` ou o `TRUST_PROXY_HOPS` não chegou certo.

Espere um minuto e repita direto na API, forjando o IP; o sexto também tem de dar `429`:

```sh
for i in 1 2 3 4 5 6; do
  curl -s -o /dev/null -w '%{http_code}\n' -X POST "https://api.$D/auth/login" -H "X-Forwarded-For: 203.0.113.$i" \
    -H 'Content-Type: application/json' -d '{"email":"teste-limite@exemplo.com.br","password":"Errada#12345"}'
done
```

### 10.5 E-mails

- Cadastre uma cliente pelo site e confirme com o código recebido, vindo de `nao-responda@<dominio>`. Em modo de teste do SES, só com um endereço de `ses_test_recipients`.
- Peça a redefinição de senha no painel: o link do e-mail abre `https://app.<dominio>/reset-password/...`.

### 10.6 Fotos

Envie uma foto de modelo pelo painel e veja-a no site. No navegador, o endereço dela começa com `terraform -chdir=infra/envs/prod output -raw media_public_base_url`. Nada passa pelo servidor: `curl -s "https://$D/" | grep -c '_next/image'` devolve `0`.

### 10.7 CPF e CEP

- **KMS:** grave um CPF numa conta de teste, exporte os dados (`GET /me/export`) e veja-o voltar. No banco, a cifra começa com `v2k:`. A política da chave tem de recusar uso sem contexto: `aws kms generate-data-key --key-id alias/preciosas-cpf --key-spec AES_256 --query KeyId` devolve `AccessDeniedException`.
- **Amazon Location:** cadastre revendedoras com CEP de capital e de cidade pequena e confira as coordenadas. Se o provedor errar, mude `place_index_data_source` para `"Here"`.

### 10.8 Verificação externa e custo

```sh
gh variable set UPTIME_ENABLED --body true -R Preciosas-Semijoias/luxis
gh workflow run uptime.yml -R Preciosas-Semijoias/luxis --ref main
```

A cada 15 minutos chama API, site e painel; o aviso é o job vermelho (confira se as notificações do GitHub Actions chegam a você). O GitHub desliga agendamentos de repositório público após 60 dias sem atividade.

No dia seguinte, e por mais uma semana, olhe o custo por serviço (comando em [OPERATIONS.md, "Custo"](OPERATIONS.md#custo)).

**Só abra para clientes** com tudo acima certo e o SES fora do modo de teste.

## 11. Restaurar o banco e recriar a instância

Procedimentos em [OPERATIONS.md, "Restaurar o banco"](OPERATIONS.md#restaurar-o-banco) e [OPERATIONS.md, "Recriar a instância do zero"](OPERATIONS.md#recriar-a-instância-do-zero). Ensaie os dois **antes** de haver dados reais: é a única hora em que errar não custa nada.

## 12. Voltar ao `free` `[IRREVERSÍVEL]`

Trocar o perfil para `free` faz o Terraform tentar apagar banco e chave do CPF. O plano **falha de propósito** (`prevent_destroy`) e nada muda. Não contorne por pressa.

1. Desligue `DEPLOY_ENABLED` e `UPTIME_ENABLED` (`--body false`).
2. Snapshot manual do banco e espera:

```sh
S="preciosas-db-manual-$(date +%Y%m%d%H%M)"
aws rds create-db-snapshot --db-instance-identifier preciosas-db --db-snapshot-identifier "$S"
aws rds wait db-snapshot-available --db-snapshot-identifier "$S"
```

3. Num commit consciente, tire o `prevent_destroy` do RDS e da chave KMS e ponha `deletion_protection = false` no RDS. Aplique **ainda no `standard`**.
4. Só então `deployment_profile = "free"`, plano lido por inteiro e `apply`.

**Some:** instância, banco, rede, alarmes, chave do CPF (30 dias) e a zona DNS; se for recriada, os servidores de nomes mudam e é preciso delegar de novo. **Fica:** domínio, ECR, Cognito, SES, mídia, snapshots (cobrados até serem apagados), orçamentos e o plano pago da conta. Um snapshot **não** recupera os CPFs se a chave for apagada. `terraform state rm` não é atalho: o recurso continua cobrando, só que fora do Terraform.

## Checklist

| # | Passo | Como saber que deu certo | Custo / irreversível | Como desfazer |
|---|---|---|---|---|
| 1 | Conferências, MFA, plano | `plan` sem destruição; MFA ativo | sem custo | n/a |
| 2 | Orçamentos | três na lista | sem custo | `enable_budgets = false` |
| 3 | Domínio, zona, SES | `dig` certo; `SUCCESS True`; saída do modo de teste pedida | **domínio irreversível**; zona ≈ US$ 0,50/mês | deixar de renovar |
| 4 | Upgrade | plano pago | **sem teto automático; irreversível** | não há volta |
| 5 | `main` protegida, Environment `production` e `bootstrap` | regras listadas; 1 criação e 2 alterações | sem custo | reverter e reaplicar |
| 6 | `standard` | RDS `available`; instância pronta; alarme de teste recebido | **≈ US$ 34/mês, mais CPU excedente do banco** | passo 12 |
| 7 | Repositório da marca | sincronizado; PR com os workflows no ar | sem custo | reverter a PR |
| 8 | Primeiro deploy | job verde; `/health` responde | incluído | [Voltar de versão](OPERATIONS.md#voltar-de-versão) |
| 9 | Primeiro administrador | login no painel | sem custo | desativar no painel |
| 10 | Conferências | todas como esperado | sem custo | n/a |

## O que não foi verificado

- Nenhum `apply` do `standard`, e nenhuma execução do `deploy.yml` ou do `uptime.yml`, aconteceu.
- Se o plano gratuito aceita a zona e o SES do passo 3; se a conta permite o Run Command do Systems Manager.
- A preparação da instância (`user_data` e `setup.sh`), a emissão do certificado e o agente do CloudWatch numa máquina real. O ensaio local (`bash dev/ensaio.sh`) cobre deploy, volta, bloqueio dos metadados e memória, não esses pontos.
- Restauração do banco, troca de senha e recriação da instância.
