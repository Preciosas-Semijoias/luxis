# Operacao e deploy

> O backend esta migrando do Render para a AWS (ECS Fargate + RDS). Ate o corte, o Render segue valido (secoes abaixo); o `render.yaml` esta marcado como descontinuado. A operacao na AWS esta em [AWS (runbook)](#aws-runbook).

## Topologia (Render, em descontinuacao)

O ambiente publicado separa frontend e backend:

- Backend: Render, definido em `render.yaml`.
- Banco: PostgreSQL gerenciado pelo Render.
- Frontend: Vercel, configurado em `frontend/vercel.json`.
- Imagens: S3 + CloudFront (módulo `media` do Terraform; ver `infra/README.md`).
- Emails: MailerSend.

O backend escuta em `0.0.0.0` e usa `PORT` fornecida pelo ambiente. O healthcheck do Render e `GET /health`.

## Deploy do backend (Render, descontinuado)

O `render.yaml` cria:

1. banco `preciosas-db`;
2. servico Node `preciosas-backend` com `rootDir: backend`;
3. build por `backend/build.sh`;
4. start por `npm run start:prod`;
5. variaveis de banco e aplicacao.

Segredos preenchidos manualmente no Render:

- `JWT_SECRET`;
- `CORS_ORIGINS`;
- variaveis de midia `MEDIA_BUCKET`, `MEDIA_REGION` e `MEDIA_PUBLIC_BASE_URL` (S3 + CloudFront, ver abaixo);
- credenciais do superusuario inicial;
- MailerSend (`MAILERSEND_API_KEY`) e `EMAIL_FROM`;
- `EMAIL_RESET_PASSWORD_URL` = endereço do frontend + `/reset-password` (ex.: `https://preciosas.vercel.app/reset-password`). O e-mail leva `<essa URL>/<token>`.

Sem `MAILERSEND_API_KEY` o backend sobe normalmente e só não envia e-mail: a administradora copia o link na tela e envia pelo WhatsApp.

Nunca armazene esses valores no Git.

## Deploy do frontend

Configure no provedor do frontend:

```env
NEXT_PUBLIC_API_URL=https://<backend-publico>
```

`NEXT_PUBLIC_*` fica exposto ao navegador; use apenas valores que podem ser publicos. Segredos permanecem no backend.

## Banco em producao

Fluxo recomendado:

```bash
npm run build --workspace backend
npm --prefix backend run prod:migration:run
```

Revise o plano da migracao e mantenha backup antes de alteracoes destrutivas. A aplicacao nao deve executar `migration:revert` automaticamente no deploy.

## Logs e observabilidade

O backend usa Pino:

- desenvolvimento: `pino-pretty` para leitura local;
- producao: logs estruturados para o provedor;
- nivel configuravel por `LOG_LEVEL`.

Use `GET /health` para disponibilidade basica. Erros de aplicacao devem ser acompanhados pelos logs do Render e pelos logs do frontend/Vercel.

## Operacoes locais

```bash
npm run db:up
npm run db:logs
npm run db:down
npm run db:reset
```

O volume `postgres_data` persiste os dados entre reinicios. `db:reset` remove esse volume e e destrutivo.

## E-mail (SES)

O envio de e-mail passa pela porta `EmailSender`; o adaptador vem de `EMAIL_PROVIDER`.

| `EMAIL_PROVIDER` | Comportamento |
| --- | --- |
| `mailersend` | MailerSend (`MAILERSEND_API_KEY`; em dev, `MAILERSEND_API_URL` aponta o simulado que entrega no Mailpit) |
| `ses` | Amazon SES v2. Regiao em `AWS_REGION` (padrao `us-east-2`), remetente em `EMAIL_FROM`, `SES_CONFIGURATION_SET` opcional. Credenciais pela cadeia padrao do SDK (papel da tarefa); nunca ha chave no codigo nem no `.env` |
| `log` | Nao envia: registra assunto e destinatario mascarado (`a***@dominio`). Util em teste/CI |
| ausente | Usa MailerSend se houver `MAILERSEND_API_KEY`; senao e-mails desligados (aviso no log) |

Para trocar de provedor, mude `EMAIL_PROVIDER` no ambiente e reinicie o backend. Falha de envio nunca derruba a operacao: o servico devolve `false` e o fluxo manual segue valendo. Os logs de envio nao trazem o e-mail em claro.

### Sandbox do SES

Conta nova do SES comeca em sandbox: so envia para destinatarios (e remetentes) verificados e com cota baixa. Para producao, verifique a identidade do dominio (DKIM) e peca a saida do sandbox (pedido H3) no console do SES, em Account dashboard, Request production access.

Texto pronto do pedido (portugues):

> Tipo de e-mail: transacional. Enviamos confirmacao de cadastro, recuperacao de senha e avisos de conta da plataforma Preciosas Semijoias (`<dominio>`). Volume estimado: baixo, menos de 1.000 e-mails por mes. Tratamento de bounce e complaint: usamos um configuration set com a lista de supressao do SES habilitada, de modo que enderecos que retornam bounce ou reclamacao deixam de receber. A lista de destinatarios e formada somente por usuarios que se cadastraram na plataforma; nao ha compra nem importacao de listas e nao enviamos marketing.

Texto pronto do pedido (ingles):

> Mail type: transactional. We send sign-up confirmation, password recovery and account notices for the Preciosas Semijoias platform (`<dominio>`). Estimated volume: low, under 1,000 emails per month. Bounce and complaint handling: we use a configuration set with the SES suppression list enabled, so addresses that bounce or complain stop receiving mail. Recipients are only users who signed up on the platform; we do not buy or import lists and we do not send marketing email.

## AWS (runbook)

Fonte dos nomes: `infra/` (Terraform). Regiao `us-east-2`, prefixo `preciosas`. Ver `infra/README.md` para os perfis `free` e `standard`; **tudo abaixo que toca ECS, RDS, ALB e alarmes so existe no perfil `standard`** (que so se aplica com ordem explicita do Gabriel). No `free` existem apenas ECR, logs, SSM, Cognito e SES.

Nomes reais usados nos comandos:

| Recurso | Nome |
| --- | --- |
| Cluster / servico ECS | `preciosas-cluster` / `preciosas-backend` |
| Familias de tarefa | `preciosas-backend` (API) e `preciosas-migrate` (migracao avulsa) |
| ECR | `preciosas-backend` |
| Logs | `/preciosas/backend` e `/preciosas/migrations` |
| RDS | instancia `preciosas-db`, snapshot final `preciosas-db-final`, subnet group `preciosas-db`, parameter group `preciosas-postgres16` |
| SSM | `/preciosas/prod/jwt-secret`, `/preciosas/prod/cpf-hash-key`, `/preciosas/prod/cpf-vault-key`, `/preciosas/prod/cognito/backend-client-secret` |
| KMS | `alias/preciosas-cpf` |
| SNS | `preciosas-alerts` |

Variaveis que a task definition injeta no backend (`infra/modules/backend/main.tf`): `NODE_ENV`, `PORT`, `CORS_ORIGINS`, `AWS_REGION`, `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `SES_CONFIGURATION_SET`, `COGNITO_USER_POOL_ID`, `COGNITO_ISSUER`, `COGNITO_BACKEND_CLIENT_ID`, `CPF_KMS_KEY_ID` (texto), `CPF_VAULT_PROVIDER` (`kms`), `TRUST_PROXY_HOPS` (`1`) e, como segredos, `DB_PASSWORD` (Secrets Manager, gerenciado pelo RDS), `JWT_SECRET`, `CPF_HASH_KEY`, `CPF_VAULT_KEY`, `COGNITO_BACKEND_CLIENT_SECRET` (SSM). `EMAIL_PROVIDER` e `EMAIL_FROM` tambem sao injetados: `ses` e `nao-responda@<dominio>` quando ha `domain_name`; sem dominio, `log` (nada sai por e-mail) e um remetente invalido de proposito (ver secao E-mail).

### IP do cliente, limites de taxa e configuracao recusada no boot

- **`TRUST_PROXY_HOPS`** (backend): numero de saltos de proxy confiaveis para o `request.ip` (Fastify `trustProxy`). Padrao **1 em producao** (o ALB) e 0 em dev/teste; o Terraform (`infra/modules/backend`) injeta `1`. Nunca use `true`: quem chama o ALB direto forjaria o `X-Forwarded-For` e escaparia de todo limite por IP. Se colocar um CDN na frente do backend, aumente o valor.
- **Caminho site -> backend.** O backend ve o IP do servidor do site, nao o do visitante. Por isso o proxy do site (`site/src/app/api/backend/[...path]/route.ts`) envia `x-preciosas-client-ip` junto de `x-preciosas-proxy-secret`. O backend so usa esse IP quando o segredo confere (comparacao em tempo constante) e o valor e um IP valido; senao ignora o cabecalho. Sem `SITE_PROXY_SECRET` o recurso fica desligado (e os limites por IP do caminho site -> backend valem para o site inteiro). O segredo (>= 16 caracteres) deve ser **o mesmo** no backend e no servidor do site, vem do SSM e nunca vai a arquivo. O Terraform (perfil `standard`) cria o parametro `/preciosas/prod/site-proxy-secret` no SSM e o injeta no backend e no site; no perfil `free` nao ha servico de aplicacao, entao nada a injetar. No site, `TRUST_PROXY_HOPS` (padrao 1) diz quantos saltos de proxy ha antes dele (o IP e o n-esimo do fim do `X-Forwarded-For`).
- **Um unico ponto decide o IP:** `backend/src/shared/infra/http/client-ip.ts` (`resolveClientIp`), usado pelo ThrottlerGuard global, pelo `AuthRateLimitGuard` e pelo limite de CPF do `PATCH /me`.
- **Limites por conta/dia:** `LEADS_PER_CUSTOMER_PER_DAY` (padrao 20; limita os **pedidos** criados por conta por dia, e o nome da variavel nao mudou com a troca de lead por pedido) e `CEP_CHANGES_PER_CUSTOMER_PER_DAY` (padrao 5); excesso devolve 429 generico. Como os demais limites em memoria, valem por tarefa ECS.
- **Producao recusa subir** (erro no boot, `backend/src/shared/config/env.validation.ts`) com: Cognito `fake`/`local` ou sem pool/client id, `CPF_VAULT_PROVIDER` ausente (ou `kms` sem `CPF_KMS_KEY_ID`, ou `local` sem `CPF_VAULT_KEY`), `GEOCODING_PROVIDER=fixed`, `CORS_ORIGINS=*`.
- **Risco aceito (JWT interno).** O JWT do painel dura 1 dia e carrega `role` e `status` sem nova consulta: uma revendedora desativada ou rebaixada continua valida ate o token expirar. Aceito por ora; encurtar a duracao ou reconsultar o status esta fora desta etapa.

### Conexao com o banco (SSL)

Em producao o backend usa `DATABASE_URL` se existir (Render); senao monta a conexao por `DB_HOST`, `DB_PORT` (padrao 5432), `DB_NAME`, `DB_USER` e `DB_PASSWORD`. Se faltar alguma, o backend nao sobe e o erro lista quais (`backend/src/shared/config/postgres-connection.ts`). O SSL e sempre ligado (o RDS exige: `rds.force_ssl=1`). Validacao do certificado:

- Com `DB_SSL_CA_PATH` (arquivo PEM do bundle do RDS) o certificado e validado (`rejectUnauthorized=true`).
- `DB_SSL_REJECT_UNAUTHORIZED=true|false` sobrepoe o padrao.
- **Decisao atual:** a imagem nao embute o bundle do RDS (exigiria baixar arquivo no build) e a task definition ainda nao passa `DB_SSL_CA_PATH`; portanto hoje a conexao e criptografada mas o certificado **nao** e validado (`rejectUnauthorized=false`, igual ao comportamento anterior). Para fechar: incluir o bundle global do RDS na imagem, definir `DB_SSL_CA_PATH` em `infra/modules/backend` e testar no primeiro apply.
- `DB_SSL=false` desliga o SSL e existe so para teste local contra Postgres sem SSL. Nunca em producao.

### Deploy

Workflow `.github/workflows/deploy-backend.yml` (push em `main` que toca `backend/**`, ou `workflow_dispatch`). Ele **nasce desativado**: so roda com a variavel de repositorio `DEPLOY_ENABLED=true` (Settings, Secrets and variables, Actions, Variables). Variaveis de repositorio: `AWS_DEPLOY_ROLE_ARN` (output `github_actions_role_arn` de `infra/bootstrap`), `AWS_REGION`, e opcionais `ECR_REPOSITORY`, `ECS_CLUSTER`, `ECS_SERVICE`, `ECS_TASK_FAMILY`, `ECS_MIGRATE_FAMILY` (padroes na tabela acima). Nao ha chave de longa duracao: o acesso e por OIDC.

Sequencia do workflow: build da imagem `linux/arm64` com tag igual ao SHA do commit, push no ECR, registro de uma revisao nova de cada familia (so a imagem muda), execucao da tarefa `preciosas-migrate` (aborta o deploy se o codigo de saida nao for 0) e `update-service` seguido de espera por estabilidade. O servico tem circuit breaker com rollback automatico: se as tarefas novas nao ficarem saudaveis, o ECS volta sozinho a revisao anterior.

Acompanhar:

```bash
aws ecs describe-services --cluster preciosas-cluster --services preciosas-backend \
  --query 'services[0].deployments'
aws logs tail /preciosas/backend --follow
aws logs tail /preciosas/migrations --since 1h
```

### Rollback

1. Listar as revisoes (a mais nova primeiro) e ver qual imagem cada uma usa:

```bash
aws ecs list-task-definitions --family-prefix preciosas-backend --sort DESC --max-items 5
aws ecs describe-task-definition --task-definition preciosas-backend:<N-1> \
  --query 'taskDefinition.containerDefinitions[0].image'
```

2. Voltar o servico para a revisao anterior (substitua `<N-1>`):

```bash
aws ecs update-service --cluster preciosas-cluster --service preciosas-backend \
  --task-definition preciosas-backend:<N-1>
aws ecs wait services-stable --cluster preciosas-cluster --services preciosas-backend
```

3. Migracoes **nao** voltam sozinhas. Se a versao ruim aplicou uma migracao incompativel com a anterior, reverta uma migracao pela tarefa avulsa, depois do passo 2 e avaliando perda de dados:

```bash
REDE=$(aws ecs describe-services --cluster preciosas-cluster --services preciosas-backend \
  --query 'services[0].networkConfiguration' --output json)
aws ecs run-task --cluster preciosas-cluster --launch-type FARGATE \
  --task-definition preciosas-migrate --network-configuration "$REDE" \
  --overrides '{"containerOverrides":[{"name":"migrate","command":["npm","run","prod:migration:revert"]}]}'
```

`preciosas-migrate` usa a imagem da revisao mais recente da familia; se ela for a ruim, registre antes uma revisao com a imagem boa, como o workflow faz. Prefira migracoes retrocompativeis (expandir, depois contrair) para nao precisar disto.

### Restaurar o banco

O RDS tem backup automatico (retencao de 7 dias, com restauracao para um instante via `restore-db-instance-to-point-in-time`) e, ao ser destruido, gera o snapshot final `preciosas-db-final`. Ha protecao contra exclusao (`deletion_protection`, `prevent_destroy`).

1. Escolher o ponto: snapshots (`aws rds describe-db-snapshots --db-instance-identifier preciosas-db`) ou um instante. Para o snapshot final de uma instancia ja removida use `--db-snapshot-identifier preciosas-db-final`.
2. Restaurar numa instancia **nova** (nunca por cima da atual), reutilizando subnet group, parameter group e security group da original (SG em `aws rds describe-db-instances --db-instance-identifier preciosas-db --query 'DBInstances[0].VpcSecurityGroups'`):

```bash
aws rds restore-db-instance-from-db-snapshot \
  --db-instance-identifier preciosas-db-restaurado \
  --db-snapshot-identifier <snapshot> \
  --db-instance-class db.t4g.micro \
  --db-subnet-group-name preciosas-db \
  --db-parameter-group-name preciosas-postgres16 \
  --vpc-security-group-ids <sg-do-rds> \
  --no-publicly-accessible --deletion-protection
aws rds wait db-instance-available --db-instance-identifier preciosas-db-restaurado
```

3. Apontar o servico: o backend le `DB_HOST` da task definition (variavel `db_host` do Terraform), entao ha duas saidas. (a) Registrar uma revisao das familias `preciosas-backend` e `preciosas-migrate` com o `DB_HOST` novo (`aws rds describe-db-instances --db-instance-identifier preciosas-db-restaurado --query 'DBInstances[0].Endpoint.Address'`) e fazer `update-service`; funciona na hora, mas o Terraform acusara diferenca depois. (b) Trocar os nomes: renomear a original (`aws rds modify-db-instance --db-instance-identifier preciosas-db --new-db-instance-identifier preciosas-db-antigo --apply-immediately`) e restaurar com o identificador `preciosas-db`, mantendo o endereco; depois alinhar o estado do Terraform (`terraform import`/`state rm`, de forma consciente). Em ambos, confirme o segredo da senha: a instancia restaurada pode vir sem a senha gerenciada pelo RDS (confira no console e habilite o gerenciamento se faltar), pois o `DB_PASSWORD` vem desse segredo.
4. Conferir `GET /health` pelo ALB e os logs. Manter a instancia antiga ate validar; remova-a so depois, por decisao explicita.

### Rotacionar segredos

Os valores do SSM sao `SecureString` e tem `ignore_changes` no Terraform: o `terraform apply` nao os sobrescreve. O ECS injeta os segredos **ao iniciar a tarefa**, entao toda troca so vale apos `aws ecs update-service --cluster preciosas-cluster --service preciosas-backend --force-new-deployment`.

- **JWT (`/preciosas/prod/jwt-secret`).** Invalida todas as sessoes (todos precisam entrar de novo):

```bash
aws ssm put-parameter --name /preciosas/prod/jwt-secret --type SecureString --overwrite \
  --value "$(openssl rand -hex 32)"
aws ecs update-service --cluster preciosas-cluster --service preciosas-backend --force-new-deployment
```

- **Senha do RDS.** E gerenciada pelo RDS no Secrets Manager (rotacao automatica periodica). Rotacao manual: `aws rds modify-db-instance --db-instance-identifier preciosas-db --rotate-master-user-password --apply-immediately`, depois `--force-new-deployment` para as tarefas lerem a senha nova. Tarefas antigas continuam com a senha antiga em memoria: **reinicie o servico depois de qualquer rotacao** (manual ou automatica) para evitar falha de conexao.
- **Chaves do CPF (`CPF_HASH_KEY`, `CPF_VAULT_KEY`).** **Nao troque o valor no SSM sem um plano de re-cifragem.** `CPF_VAULT_KEY` cifra o cofre: trocar sem re-cifrar torna ilegiveis os CPFs ja gravados. `CPF_HASH_KEY` gera o hash de busca: trocar invalida as buscas ate recalcular todos os hashes. A rotacao correta e ler tudo com a chave antiga, regravar com a nova e so entao trocar o parametro e reiniciar. Ainda nao existe rotina pronta para isso (o cofre de CPF e criado na Fase 2); documente-a la antes de rotacionar. A chave KMS `alias/preciosas-cpf` tem rotacao automatica anual ligada, transparente para o aplicativo.
- **Segredo do cliente Cognito (`/preciosas/prod/cognito/backend-client-secret`).** Vem do Terraform; qualquer troca no Cognito exige atualizar este parametro e reiniciar o servico (procedimento exato a definir na Fase 2).

### Custo

- Perfil `free`: custo zero (limites do free tier; o `infra/scripts/free-guard.sh` bloqueia planos que criam recurso pago). Perfil `standard`: pago (RDS, Fargate, ALB, IPv4 publicos, logs) e **so com ordem explicita do Gabriel**; voltar ao `free` exige acao manual consciente (protecoes de exclusao, ver `infra/README.md`).
- Ver o gasto: console AWS, Billing and Cost Management, Cost Explorer; ou `aws ce get-cost-and-usage --time-period Start=AAAA-MM-01,End=AAAA-MM-DD --granularity MONTHLY --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE`.
- Budgets (pedido H10, `enable_budgets`): orcamentos mensais `preciosas-mensal-20usd` e `preciosas-mensal-90usd`, com aviso por e-mail (`alert_email`) em 50%, 80% e 100% do real e 100% do previsto. Sao so avisos: nenhuma acao automatica desliga recursos. Sem `enable_budgets=true` e sem `alert_email` nao ha aviso nenhum.
- Se o aviso de custo chegar: abrir o Cost Explorer agrupado por servico e procurar o que subiu (suspeitos: Fargate com mais tarefas pelo autoscaling, ALB, logs, transferencia de dados; NAT nao existe). Se o gasto for inesperado, avisar o Gabriel antes de qualquer mudanca de perfil.

### Se um alarme disparar

Os alarmes publicam no SNS `preciosas-alerts` (e-mail `alert_email`; confirme a assinatura no primeiro apply e valide o envio, ver a nota de SNS em `infra/README.md`). Para todos, comece por `aws logs tail /preciosas/backend --since 30m` e `aws ecs describe-services --cluster preciosas-cluster --services preciosas-backend --query 'services[0].events[:10]'`. Nao ha acesso direto ao banco nem ECS Exec habilitado: diagnostique por metricas e logs.

| Alarme | Dispara quando | O que fazer |
| --- | --- | --- |
| `preciosas-alb-5xx` | mais de 10 erros 5xx de alvo em 5 min | ler os logs do backend; se coincide com deploy, fazer rollback; se for o banco, ver os alarmes do RDS |
| `preciosas-unhealthy-hosts` | alvo nao saudavel por 3 min | ver os logs de boot (variavel faltando, banco inacessivel); rollback se foi deploy |
| `preciosas-ecs-cpu-alta` | CPU media acima de 80% por 10 min | o autoscaling sobe ate 2 tarefas; se persistir, aumentar `cpu`/`memory` no modulo backend (Terraform) ou achar a rota pesada nos logs |
| `preciosas-rds-disco-baixo` | menos de 2 GB livres | aumentar o armazenamento (`aws rds modify-db-instance --db-instance-identifier preciosas-db --allocated-storage <GB> --apply-immediately`; so aumenta) e refletir `allocated_storage` no Terraform; investigar o que cresce |
| `preciosas-rds-conexoes-altas` | acima de `db_connections_threshold` (padrao 60) por 10 min | ver se ha tarefas reiniciando em laco ou o servico escalou; reiniciar o servico; se persistir, rever o pool do backend ou subir a classe da instancia |

Depois de resolvido, o alarme volta a OK sozinho (e avisa por e-mail).

## Promocoes

- **Nao ha rotina nem variavel de ambiente**: o estado (agendada, ativa, encerrada, esgotada) e calculado na leitura a partir das datas (`timestamptz`), de `ended_at` e do consumo. Nada vira "encerrada" por job.
- **Consumo:** `promotion_targets.units_consumed` so sobe na confirmacao do pedido: um `UPDATE` atomico feito depois que o pedido passa para confirmado e antes de criar a venda (**nao** na mesma transacao da venda). Falha na venda reverte o pedido e devolve as unidades; se o processo cair entre consumir e devolver, as unidades ficam consumidas sem venda e nao ha reconciliacao automatica (ajuste manual de `units_consumed`). Se a promocao acabou so por data entre o pedido e a confirmacao, ela e estendida para aquele pedido; se o limite esgotou, o item volta ao preco base e a administracao pode manter o preco do pedido (a unidade sai acima do limite e **nao e contada**).
- **Reservas** sao os itens de pedidos `NEW` ou `CONTACTED` com a promocao. **Nao expiram sozinhas**: um pedido esquecido segura unidades ate ser confirmado, perdido ou expirado (14 dias sem andamento, rotina de pedidos). Se o `restam` parecer preso, confira os pedidos abertos daquela promocao.
- **Cache da vitrine:** o `remaining` publico pode atrasar cerca de 6 minutos (cache de 60 s no servidor mais ate 5 min de CDN). Nao e defeito; o limite real e conferido na confirmacao.
- **Encerrar** e definitivo (nao ha reabrir); para repetir, duplicar cria um rascunho sem datas.
- **Diagnostico:** `SELECT p.name, t.unit_limit, t.units_consumed FROM promotions p JOIN promotion_targets t ON t.promotion_id = p.id;` e, para as reservas, `order_items` com `promotion_id` em pedidos `NEW`/`CONTACTED`. Consumo contado acima do limite nao deveria existir (a constraint `units_consumed <= unit_limit` barra).

## Regras de carrinho e cupons

- **Nao ha rotina nem variavel de ambiente**: o estado (agendada, ativa, encerrada, esgotada) e calculado na leitura a partir das datas (`timestamptz`), de `ended_at` e do consumo.
- **Consumo:** `cart_rules.uses_consumed` so sobe na confirmacao do pedido, logo depois que ele passa para confirmado e **antes** de criar a venda (**fora** da transacao da venda, como nas promocoes). **Toda** regra aplicada grava um resgate em `cart_rule_redemptions` (um por regra e pedido), tambem a sem limite (contagem e relatorio de usos). Cupom novo vale 1 uso por cliente por padrao; regra de primeira compra so se consome uma vez por cliente. Regra vencida ou encerrada a mao continua valendo para pedido ja aberto. Falha na venda reverte o pedido e devolve os usos; se o processo cair entre consumir e devolver, os usos ficam consumidos sem venda, sem reconciliacao: ajuste manual de `uses_consumed`.
- **Devolucao e cancelamento nao devolvem usos** (limite aceito). O cupom de revendedora so aparece em relatorio.
- **Reservas** sao os pedidos `NEW` ou `CONTACTED` com a regra aplicada. **Nao expiram sozinhas**: um pedido esquecido segura usos ate ser confirmado, perdido ou expirado (14 dias sem andamento). Se o `restam` parecer preso, confira os pedidos abertos daquela regra.
- **Cotacao publica** (`POST /public/v1/cart/quote`): anonima, so le e nao grava; throttle de 20/min por origem (limitador em memoria, zera ao reiniciar). 429 = esperar o minuto (clientes atras do mesmo IP, como CGNAT movel, dividem o balde: acompanhar 429 em producao). O backend responde `Cache-Control: private, no-store` e o proxy do site repassa.
- **`confirmed_discount`** (`order_items` e `order_applied_rules`) e gravado na confirmacao. Pedidos confirmados antes da migracao `1789082100000` nao tem o valor (sem backfill).
- **Encerrar** e definitivo; para repetir, duplicar cria um rascunho sem datas nem codigo.
- **Diagnostico:** `SELECT name, code, uses_consumed, max_uses FROM cart_rules;` e, para as reservas, `order_applied_rules` de pedidos `NEW`/`CONTACTED`. `uses_consumed` acima de `max_uses` nao deveria existir (constraint `CHK_cart_rules_uses`).
- **Migracoes:** `1789082000000` (tabelas), `1789082100000` (`confirmed_discount`) e `1789082200000` (cascata de clientes nas exclusivas e resgates, `per_customer_uses = 1` nos cupons existentes sem limite, CHECKs de `max_uses`, codigo e `order_items.discount`; o `down` nao desfaz o backfill) tem `down`; conferidas em copia do dump de dev (up/down/up).

## Midia do catalogo (S3 + CloudFront)

Fotos do catalogo ficam no bucket S3 privado atras do CloudFront (modulo `media`, ver `infra/README.md`; **escrito e validado por `terraform test`, ainda nao aplicado**). O backend usa a role da tarefa (sem chave de acesso) com `s3:PutObject` e `s3:DeleteObject` so em `product-models/*`. Variaveis: `MEDIA_BUCKET`, `MEDIA_REGION`, `MEDIA_PUBLIC_BASE_URL` (dominio do CloudFront; nunca fixo no codigo) e, **so em dev**, `MEDIA_ENDPOINT` (mock em `dev/mock-services`, endereço do navegador) e `MEDIA_INTERNAL_ENDPOINT` (o mesmo mock como o backend o alcança, usado na exclusão; no Docker, `http://mocks:4010/media`). O site usa o mesmo `MEDIA_PUBLIC_BASE_URL` para liberar o host no `next/image`; o admin mostra as fotos com `<img>` e nao precisa de variavel. Envio: POST pre-assinado (jpeg, png, webp; ate 10 MB; 300 s). Se o upload der 403 no navegador, confira o CORS do bucket (origens do painel) e a validade da politica. Imagem removida no admin apaga o objeto; falha do S3 so aparece no log do backend.

**Miniatura (so exibicao no admin).** A politica de envio devolve tambem `thumb` (`url`, `fields`, `key`, `publicUrl`): segunda politica pre-assinada com o MESMO uuid, chave `product-models/<uuid>-thumb.webp`, `image/webp` fixo, 1 B a 512 KB, 300 s. O navegador gera um webp de ~480 px no lado maior e envia pela politica `thumb`; se a geracao ou o envio falhar, o cadastro segue so com o original (o admin cai no original no `onError`). Convencao: `thumbUrlFor` (backend, `media.service.ts`) e `thumbUrl` (frontend, `lib/photo.ts`) trocam `<uuid>.(jpg|png|webp)` por `<uuid>-thumb.webp`; URL legada (fora de `product-models/<uuid>.<ext>`) volta intacta. A miniatura NUNCA e gravada no banco nem aceita como URL de entrada (`assertOwnUrl`/`MEDIA_KEY_PATTERN` so aceitam o original) e o servidor nao confia nela. Apagar o original (modelo, troca ou remocao de foto, respeitando "URL ainda referenciada") apaga tambem a miniatura derivada; falha do S3 so vai para o log. Fotos antigas nao tem miniatura (continuam no original); nao ha backfill. O mock de dev ja aceita a chave `-thumb.webp`.


### Imagens de campanha (`campaigns/`)

As campanhas sazonais guardam as imagens no **mesmo bucket** das fotos de peça, na pasta `campaigns/<uuid>.(jpg|png|webp)`, com a mesma politica de envio (POST pre-assinado, ate 10 MB, 300 s) e a miniatura derivada `campaigns/<uuid>-thumb.webp`. O backend so aceita, num campo de imagem de campanha, uma URL dessa pasta (e recusa `product-models/` ali e `campaigns/` em foto de peca). Trocar uma imagem apaga a antiga e a miniatura se nenhuma outra campanha a usa; erro do S3 so vai para o log. **IAM e cache:** o modulo `media` do Terraform precisa permitir `s3:PutObject`/`s3:DeleteObject` tambem em `campaigns/*` e dar o cache longo a esse prefixo; isso ja esta no codigo (`infra/modules/media`), mas **nada foi aplicado**: ate o `terraform apply` o envio de imagem de campanha falha com 403 em producao.

**Atraso de ate 60 s.** O site busca a campanha ativa com cache de 60 s (ISR) e o endpoint publico responde com `max-age=15`; uma campanha que comeca, termina ou muda leva ate cerca de 1 minuto para aparecer no site. Backend fora do ar: o site renderiza o tema padrao, sem erro.

**Seed de exemplo.** `npm run seed` (dev) cria uma campanha de exemplo **agendada para depois do fim do ano seguinte** (nao afeta o site) e nao repete se ja existir; remova-a no painel (Campanhas > Arquivar) quando nao precisar dela.

## Retencao de dados da cliente (LGPD)

Contexto e prazos: `docs/LGPD.md` (rascunho, pendente de revisao juridica H4).

- **Purge de contas nao confirmadas** (`CustomerAccountPurgeService`): apaga no Cognito contas nao confirmadas ha mais de 7 dias, ate 100 por execucao, uma execucao por dia (a primeira 1 min depois de o backend subir).
- **Conferir que rodou:** `aws logs tail /preciosas/backend --since 25h --filter-pattern "Remoção de contas não confirmadas"`. A linha esperada e `Remoção de contas não confirmadas: N removidas, M falhas`; so ha contagens, nunca e-mail. Se aparecer `Remoção de contas não confirmadas falhou` (aviso), a execucao falhou (Cognito indisponivel ou permissao); a proxima tentativa e em 24 h. Sem nenhuma linha em 25 h com o backend no ar, a rotina esta desligada ou o servico reiniciou antes do primeiro disparo.
- **Ligar e desligar:** `CUSTOMER_PURGE_ENABLED=true|false`. Sem a variavel, a rotina fica **ligada so quando `NODE_ENV=production`**. A task definition (`infra/modules/backend/main.tf`) **nao injeta** essa variavel hoje, entao em producao ela esta ligada pelo padrao; para desligar e preciso acrescentar `CUSTOMER_PURGE_ENABLED=false` ao ambiente da tarefa (Terraform) e reiniciar o servico. Em dev local, `CUSTOMER_PURGE_ENABLED=true` no `.env` a liga.
- **Pedidos (14 dias e 24 meses)** (`OrderRetentionService`): uma execucao por dia (a primeira 1 min depois de o backend subir) expira os pedidos `NEW` com mais de 14 dias sem andamento e apaga os pedidos (e seus itens, em cascata) com mais de 24 meses. O log traz so contagens. Liga com **`LEAD_RETENTION_ENABLED`** (`true`/`false`; sem a variavel, so em producao). **Os nomes `LEAD_RETENTION_ENABLED` e `LEADS_PER_CUSTOMER_PER_DAY` foram mantidos de proposito** quando "lead" virou "pedido": renomear exigiria mexer no Terraform e nos ambientes ja configurados, sem ganho.
- **Favoritos anonimos (12 meses)** (`PurgeStaleAnonymousFavoritesService`): uma execucao por dia (a primeira 2 min depois de o backend subir) apaga as linhas de `anonymous_favorites` sem atividade ha mais de 12 meses; o log traz so a contagem. Liga com **`FAVORITES_PURGE_ENABLED`** (`true`/`false`; sem a variavel, so em producao). Os favoritos da conta logada (`customer_favorites`) ficam enquanto a conta existir e saem com ela (`DELETE /me`) ou na exportacao (`favorites`).
- Backups do RDS guardam dados por ate 7 dias (um dado apagado ainda existe na copia ate la); logs do CloudWatch, 30 dias.

## Troubleshooting

### O frontend nao acessa a API

1. Confira `NEXT_PUBLIC_API_URL`.
2. Confira `CORS_ORIGINS` no backend.
3. Confirme que `credentials: true` e aceito pela origem configurada.
4. Teste `GET /health` diretamente.

### Erro de banco ao iniciar

1. Confirme `docker compose ps`.
2. Verifique se o backend usa `DB_PORT=5433` quando conecta ao PostgreSQL publicado localmente.
3. Confira usuario, senha e nome do banco.
4. Execute `npm --prefix backend run migration:run`.

### Sessao expirada ou redirecionamento inesperado

1. Limpe o cookie de autenticacao do dominio.
2. Confirme `AUTH_COOKIE_NAME` entre ambientes.
3. Verifique `JWT_SECRET`, expiracao e status do usuario.
4. Confirme se o papel e `ADMIN` ou `RESELLER` conforme a area acessada.

### Dependencias com engine incompatível

```bash
nvm install
nvm use
node --version
npm ci
```

A versao esperada e a definida em `.nvmrc`.

### Reparo manual: pecas indisponiveis no estoque da revendedora

Antes da correcao da confirmacao de venda (branch `fix/auditoria-mobile-regras`), pecas vendidas continuavam no inventario da revendedora. O sistema ja filtra por status `ASSIGNED` nas leituras, entao o reparo e opcional e **nao roda sozinho no deploy**. Para executar, no console SQL do Render:

```sql
-- 1. Pre-visualizar o que seria removido (confira antes!)
SELECT u.name, p.serial_number, p.status
FROM inventory_products ip
JOIN products p ON p.id = ip.product_id
JOIN users u ON u.id = ip.reseller_id
WHERE p.status <> 'ASSIGNED'
ORDER BY u.name, p.serial_number;

-- 2. Se a lista estiver correta, remover e reconstruir a coluna legada
BEGIN;
DELETE FROM inventory_products ip USING products p
WHERE ip.product_id = p.id AND p.status <> 'ASSIGNED';
UPDATE inventories inv SET product_ids = COALESCE(
  (SELECT array_agg(ip.product_id) FROM inventory_products ip
   WHERE ip.reseller_id = inv.reseller_id), '{}'::uuid[]);
COMMIT;
```

Nao ha como desfazer o passo 2; faca um backup (`pg_dump`) antes.

## Dependencias: `overrides` do `exceljs` e do `@fastify/static`

O `npm audit --omit=dev` acusava 7 avisos moderados (`glob`, `minimatch`, `uuid`, via `exceljs` e `@fastify/static`). O `npm audit fix --force` propunha rebaixar o `exceljs` para a 3.4.0 (major, quebra a exportacao), entao a correcao esta em `overrides` no `package.json` da raiz, restrita a esses dois pacotes: `exceljs` usa `glob ^14.0.7` e `uuid ^14.0.2`; `@fastify/static` usa `glob ^14.0.7`. O `exceljs` e usado so no navegador (`frontend/src/lib/export-xlsx.ts`), onde o Next carrega o bundle `dist/exceljs.min.js` (campo `browser`), que nem inclui `archiver`/`glob`; os dois sao so instalados. O `@fastify/static` nao e usado pelo backend (nenhum `useStaticAssets`). Verificado: `exceljs` escreve e le um .xlsx em Node com o `glob` 14, e `{ glob }` do 14 funciona. Ao atualizar o `exceljs`/`@fastify/static`, tente remover o override e rode `npm audit --omit=dev`. Depois de mexer nos `overrides`, os containers de dev precisam de `npm run dev:repair` para reinstalar o `node_modules`.
