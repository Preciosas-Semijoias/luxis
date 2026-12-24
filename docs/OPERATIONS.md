# Operacao e deploy

## Topologia

Produção é o perfil `standard` do Terraform, na AWS (`us-east-2`): **uma instância EC2 `t4g.small`** com quatro contêineres em Docker Compose (`infra/host/compose.yml`) e um RDS PostgreSQL privado.

| Endereço | Contêiner |
| --- | --- |
| `<dominio>` e `www.<dominio>` | `site` |
| `app.<dominio>` | `admin` (painel) |
| `api.<dominio>` | `backend` |

O `caddy` recebe as portas 80 e 443, cuida dos certificados (Let's Encrypt) e repassa a cada um. As fotos saem direto do S3 pelo CloudFront e os e-mails, pelo SES. Para ativar do zero: [AWS-ATIVACAO.md](AWS-ATIVACAO.md). Para operar: [AWS (runbook)](#aws-runbook). **O perfil `standard` ainda não foi aplicado.**

É uma máquina só: deploy e reinício causam uma queda de segundos a minutos, e isso é aceito.

## Logs e observabilidade

O backend usa Pino:

- desenvolvimento: `pino-pretty` para leitura local;
- producao: logs estruturados para o provedor;
- nivel configuravel por `LOG_LEVEL`; sem a variavel, producao usa `warn` (nao registra cada requisicao, o que mantem baixa a conta do CloudWatch).

Use `GET /health` para disponibilidade basica: ele nao consulta o banco. A verificacao externa (`uptime.yml`, a cada 15 minutos) chama `/health`, o site, o painel e `GET /public/v1/site-settings`, que le o banco e falha quando ele esta fora. Os logs de producao ficam no CloudWatch por 30 dias, um grupo por conteiner (nomes no [runbook](#aws-runbook)).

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
| `ses` | Amazon SES v2. Regiao em `AWS_REGION` (padrao `us-east-2`), remetente em `EMAIL_FROM`, `SES_CONFIGURATION_SET` opcional. Credenciais pela cadeia padrao do SDK (papel da instancia); nunca ha chave no codigo nem no `.env` |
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

Fonte dos nomes: `infra/` (Terraform) e `infra/host/` (arquivos da máquina). **Tudo abaixo só existe no perfil `standard`**; no `free` há apenas ECR, logs, SSM, Cognito, SES e mídia. Os procedimentos foram conferidos contra o código, **não executados na AWS**.

| Recurso | Nome |
| --- | --- |
| Instância | tag `Name=preciosas-app`; arquivos em `/opt/preciosas`, segredos em `/run/preciosas` (memória) |
| Contêineres (serviços do Compose) | `caddy`, `backend`, `admin`, `site`; `migracao` é tarefa avulsa |
| ECR | `preciosas-backend`, `preciosas-admin`, `preciosas-site` (10 últimas imagens de cada, tag = SHA do commit) |
| Logs | `/preciosas/backend`, `/preciosas/admin`, `/preciosas/site`, `/preciosas/caddy`, `/preciosas/migrations`, `/aws/rds/instance/preciosas-db/postgresql` |
| RDS | instância `preciosas-db`, subnet group `preciosas-db`, parameter group `preciosas-postgres16`, snapshot final `preciosas-db-final` |
| SSM (segredos) | `/preciosas/prod/`: `db-password`, `db-app-password`, `jwt-secret`, `site-proxy-secret`, `cpf-hash-key`, `cpf-vault-key`, `cognito/backend-client-secret` |
| KMS | `alias/preciosas-cpf` |
| SNS | `preciosas-alerts` |

O Terraform publica os arquivos de `infra/host/` e o `env.json` (variáveis não sensíveis e **nomes** dos segredos; lista em `infra/modules/app_host/main.tf`) num bucket privado. Cada deploy os traz para a máquina, e o `render-env.sh` monta com eles e com o SSM os arquivos `/run/preciosas/{backend,admin,site}.env`.

### Entrar na instância

Não há SSH. No seu computador, com as credenciais carregadas ([passo 0](AWS-ATIVACAO.md#0-preparar-o-shell-repetir-em-cada-sessão-sem-custo)) e o plugin do Session Manager:

```bash
ID="$(terraform -chdir=infra/envs/prod output -raw app_instance_id)"
aws ssm start-session --target "$ID"
```

Na instância:

```bash
sudo -i
cd /opt/preciosas
docker compose ps
cat current-tag previous-tag       # versão no ar e a anterior
docker compose restart backend     # reinicia com as mesmas variáveis; não relê o SSM
```

O `docker compose` só funciona nessa pasta e depois do primeiro deploy, que grava ali o `.env`.

### IP do cliente, limites de taxa e configuracao recusada no boot

- **`TRUST_PROXY_HOPS`** (backend): numero de saltos de proxy confiaveis para o `request.ip` (Fastify `trustProxy`). Padrao **1 em producao** (o Caddy) e 0 em dev/teste; o Terraform (`infra/modules/app_host`) injeta `1`. Nunca use `true`: quem chama a API direto forjaria o `X-Forwarded-For` e escaparia de todo limite por IP. Se colocar um CDN na frente do backend, aumente o valor.
- **Caminho site e painel -> backend.** O backend ve o IP do servidor do site (ou do painel), nao o de quem usa. Por isso o proxy do site (`site/src/app/api/backend/[...path]/route.ts`) e as rotas de servidor do painel (`frontend/src/lib/backend-server.ts`) enviam `x-preciosas-client-ip` junto de `x-preciosas-proxy-secret`. O backend so usa esse IP quando o segredo confere (comparacao em tempo constante) e o valor e um IP valido; senao ignora o cabecalho. Sem `SITE_PROXY_SECRET` o recurso fica desligado (e os limites por IP desses caminhos valem para o site inteiro e para a equipe inteira). O segredo (>= 16 caracteres) deve ser **o mesmo** no backend, no servidor do site e no do painel, vem do SSM e nunca vai a arquivo. O Terraform (perfil `standard`) cria o parametro `/preciosas/prod/site-proxy-secret` no SSM e o injeta no backend, no site e no painel; no perfil `free` nao ha aplicacao. No site e no painel, `TRUST_PROXY_HOPS` (o `render-env.sh` escreve `1`) diz quantos saltos de proxy ha antes dele (o IP e o n-esimo do fim do `X-Forwarded-For`).
- **Um unico ponto decide o IP:** `backend/src/shared/infra/http/client-ip.ts` (`resolveClientIp`), usado pelo ThrottlerGuard global, pelo `AuthRateLimitGuard` e pelo limite de CPF do `PATCH /me`.
- **Limites por conta/dia:** `LEADS_PER_CUSTOMER_PER_DAY` (padrao 20; limita os **pedidos** criados por conta por dia, e o nome da variavel nao mudou com a troca de lead por pedido) e `CEP_CHANGES_PER_CUSTOMER_PER_DAY` (padrao 5); excesso devolve 429 generico. Como os demais limites em memoria, valem por processo e zeram quando o backend reinicia.
- **Producao recusa subir** (erro no boot, `backend/src/shared/config/env.validation.ts`) com: Cognito `fake`/`local` ou sem pool/client id, `CPF_VAULT_PROVIDER` ausente (ou `kms` sem `CPF_KMS_KEY_ID`, ou `local` sem `CPF_VAULT_KEY`), `GEOCODING_PROVIDER=fixed`, `CORS_ORIGINS=*`.
- **Risco aceito (JWT interno).** O JWT do painel dura 1 dia e carrega `role` e `status` sem nova consulta: uma revendedora desativada ou rebaixada continua valida ate o token expirar. Aceito por ora; encurtar a duracao ou reconsultar o status esta fora desta etapa.

### Conexao com o banco (SSL)

**Sem volta simples para versoes anteriores a 2026-12-23.** O endereco dos usuarios passou a ser gravado em JSON; uma versao anterior nao le esse formato (quem foi salvo depois disso nao entra, e a lista de usuarios falha). Vale antes da primeira publicacao em producao; se ja houver usuarios gravados, corrija para a frente.

**Dois usuarios de banco.** A aplicacao conecta como `preciosas_app`, que le e grava o negocio mas nao e dono de nada: nao desliga gatilho, nao muda o esquema e, no historico de acoes (`audit_log`), so le e acrescenta. O administrador do RDS fica so na tarefa `migracao` (`/run/preciosas/migracao.env`), que roda as migracoes e, em seguida, cria ou atualiza o `preciosas_app` (`ensure-app-role`). Para trocar a senha dele: troque `/preciosas/prod/db-app-password` (pelo Terraform) e faca um deploy. **Limite:** o backend em execucao usa o papel da instancia, que le os parametros de `/preciosas/prod/*`, inclusive a senha do administrador. O usuario restrito barra quem so alcanca o banco (injecao de SQL), nao quem executa codigo dentro do conteiner.

Em producao o backend usa `DATABASE_URL` se existir (nao e o caso na AWS); senao monta a conexao por `DB_HOST`, `DB_PORT` (padrao 5432), `DB_NAME`, `DB_USER` e `DB_PASSWORD`. Se faltar alguma, o backend nao sobe e o erro lista quais (`backend/src/shared/config/postgres-connection.ts`). O SSL e sempre ligado (o RDS exige: `rds.force_ssl=1`). Validacao do certificado:

- Com `DB_SSL_CA_PATH` (arquivo PEM do bundle do RDS) o certificado e validado (`rejectUnauthorized=true`).
- `DB_SSL_REJECT_UNAUTHORIZED=true|false` sobrepoe o padrao.
- **Na instancia o certificado e validado:** o `setup.sh` baixa a CA do RDS para `/opt/preciosas/rds-ca.pem`, o Compose a monta no conteiner e o `render-env.sh` define `DB_SSL_CA_PATH`. Sem o arquivo, o deploy aborta. Sem CA e sem override (fora dali) a conexao e criptografada, mas o certificado nao e validado.
- `DB_SSL=false` desliga o SSL e existe so para teste local contra Postgres sem SSL. Nunca em producao.

### Deploy

Só por disparo manual, no **repositório da marca** (`.github/workflows/deploy.yml`, ligado por `DEPLOY_ENABLED`). O código chega lá pela sincronização diária; confira que ela trouxe o que você quer publicar.

```bash
gh workflow run deploy.yml -R Preciosas-Semijoias/luxis --ref main
gh run list --workflow deploy.yml -R Preciosas-Semijoias/luxis --limit 1
```

Os jobs rodam no Environment `production`: com revisores configurados, a execução espera a aprovação (**Review deployments**) em cada um dos dois jobs ([configuração](AWS-ATIVACAO.md#52-configurar-o-environment-production-no-repositório-da-marca-antes-do-53-sem-custo)).

O workflow constrói as três imagens ARM64, envia ao ECR com a tag do commit e manda a instância rodar `/opt/preciosas/deploy.sh <sha>` pelo documento `preciosas-deploy` do Systems Manager, a única coisa que o papel do GitHub consegue mandar rodar (não há shell livre). O script:

1. baixa os arquivos da máquina para uma área separada, lê os segredos, baixa as imagens, confere `compose.yml` e `Caddyfile` e **roda a migração com a versão anterior no ar**. Falha até aqui: nada muda;
2. troca os contêineres e espera backend, painel, site e Caddy responderem (até 180 s). Falha aqui: **volta sozinho** à versão e aos arquivos anteriores, e o job fica vermelho.

A migração não é desfeita na volta: **toda migração precisa funcionar também com a versão anterior do backend** (expandir primeiro, contrair num deploy seguinte). Faça um snapshot antes de migração destrutiva.

- O log do GitHub só traz os passos, porque é público. O detalhe fica em `/run/preciosas/deploy.log` na instância (root; some no reinício) e em `aws logs tail /preciosas/migrations --since 1h`.
- Com `preciosas-creditos-cpu-baixos` em alarme, adie: a máquina está perto de ficar lenta, e um deploy que não responde no prazo volta sozinho à versão anterior. Se isso acontecer, espere o OK e dispare de novo.
- Cancelar o job **não** para o deploy na instância.
- Mudar `PUBLIC_DOMAIN` exige um **commit novo**: o domínio fica embutido nas imagens, e a tag de um commit já enviado não é refeita.

**Republicar a mesma versão** (depois de mudar segredo, variável ou arquivo de `infra/host/`), na instância:

```bash
sudo -i
/opt/preciosas/deploy.sh "$(cat /opt/preciosas/current-tag)"
```

Mudança em `infra/` só chega ao bucket com `terraform apply`; o deploy vem depois. O deploy **não** aplica o que está nas unidades do systemd, no `imds-block.sh`, no `cloudwatch-agent.json` ou na CA do banco: nesses casos, depois do deploy, rode `/opt/preciosas/setup.sh`. Mudar o `user_data` faz o Terraform **parar e religar a instância sem executar o script**; para ele valer, recrie a instância. Mudança na rede do `compose.yml` pede uma parada planejada (não ensaiada).

Ensaio local da pilha, sem AWS: `bash dev/ensaio.sh`.

### Voltar de versão

O deploy já volta sozinho quando a versão nova não responde. Para voltar por outro motivo, na instância:

```bash
sudo -i
/opt/preciosas/deploy.sh "$(cat /opt/preciosas/previous-tag)"
```

Serve qualquer SHA ainda no ECR. No seu computador:

```bash
aws ecr describe-images --repository-name preciosas-backend \
  --query 'reverse(sort_by(imageDetails,&imagePushedAt))[].imageTags[0]' --output text
```

Voltam só as imagens; os arquivos da máquina continuam sendo os do bucket. O próximo deploy publica de novo a `main`: reverta o commit ruim nela.

**Desfazer uma migração** `[IRREVERSÍVEL]` (perde dados) é o último recurso. Tem de ser **antes** de voltar a versão, porque a imagem antiga não conhece a migração nova. Faça um snapshot e, em `/opt/preciosas`:

```bash
docker compose run --rm --no-deps migracao npm run prod:migration:revert     # desfaz só a última
```

### Restaurar o banco

O RDS guarda backup de 7 dias, com volta a qualquer instante. A restauração cria sempre uma instância **nova**; depois ela assume o nome `preciosas-db`, e com ele o mesmo endereço. **Nunca ensaiado.** `[CUSTO]` Enquanto as duas existirem, paga-se por ambas.

**Tudo o que foi gravado depois do instante escolhido sai da produção** (pedidos, vendas, cadastros, estoque). Fica só no banco antigo (`preciosas-db-antigo`, passo 3), e não há rotina para trazer de volta. Escolha o instante com isso em vista.

**1. Parar as escritas** (na instância, em `/opt/preciosas`, como root). O sistema fica fora do ar até o passo 6:

```bash
systemctl disable preciosas-app.service
docker compose stop backend
```

Só o `stop` não sobrevive a um reinício (a atualização de domingo às 04:00, um alarme ou a própria AWS): o `preciosas-app.service` religaria o backend no meio da restauração. O deploy do passo 6 não o reabilita.

**2. Restaurar ao lado** (no seu computador). O instante é em UTC (Brasília + 3 h) e não pode passar do `LatestRestorableTime`:

```bash
aws rds describe-db-instances --db-instance-identifier preciosas-db \
  --query 'DBInstances[0].[LatestRestorableTime,VpcSecurityGroups[0].VpcSecurityGroupId]' --output text

aws rds restore-db-instance-to-point-in-time \
  --source-db-instance-identifier preciosas-db \
  --target-db-instance-identifier preciosas-db-restaurado \
  --restore-time <AAAA-MM-DDTHH:MM:SSZ> \
  --db-instance-class db.t4g.micro \
  --db-subnet-group-name preciosas-db \
  --db-parameter-group-name preciosas-postgres16 \
  --vpc-security-group-ids <sg-da-consulta-acima> \
  --no-publicly-accessible --no-multi-az --deletion-protection --copy-tags-to-snapshot \
  --engine-lifecycle-support open-source-rds-extended-support-disabled
aws rds wait db-instance-available --db-instance-identifier preciosas-db-restaurado
```

A partir de um snapshot (`aws rds describe-db-snapshots --db-instance-identifier preciosas-db`), o comando é `restore-db-instance-from-db-snapshot`, com `--db-instance-identifier preciosas-db-restaurado --db-snapshot-identifier <snapshot>` no lugar das três primeiras opções; as demais são iguais.

**3. Trocar os nomes** `[INTERROMPE]` (a partir daqui `preciosas-db` passa a ser o banco restaurado; confira o passo 2 antes):

```bash
esperar_banco() { until aws rds describe-db-instances --db-instance-identifier "$1" \
  --query 'DBInstances[0].DBInstanceStatus' --output text 2>/dev/null | grep -qx available; do sleep 15; done; }

aws rds modify-db-instance --db-instance-identifier preciosas-db \
  --new-db-instance-identifier preciosas-db-antigo --apply-immediately
esperar_banco preciosas-db-antigo
aws rds modify-db-instance --db-instance-identifier preciosas-db-restaurado \
  --new-db-instance-identifier preciosas-db --apply-immediately
esperar_banco preciosas-db
```

**4. Fazer o Terraform adotar a instância nova** `[ALTERA O ESTADO]`. O `state rm` só tira o banco do estado do Terraform, sem apagar nada na AWS; um `apply` antes do `import` criaria outro banco. Ele segue a antiga pelo ID interno; sem isto, o próximo `apply` tentaria mexer nela. Não rode nenhum `apply` entre os dois comandos:

```bash
cd infra/envs/prod
terraform state rm 'module.database[0].aws_db_instance.main'
terraform import 'module.database[0].aws_db_instance.main' preciosas-db
```

**5. Alinhar a senha e a configuração.** A instância restaurada vem com a senha que valia **no instante do backup**. O `apply` grava nela a que está no estado, a mesma do SSM:

```bash
terraform plan -out=restauracao.tfplan
terraform show restauracao.tfplan | less
terraform apply restauracao.tfplan && rm restauracao.tfplan
```

O plano deve só **alterar** `aws_db_instance.main` (incluindo `password`). Se quiser criar ou substituir o banco, pare. **Não ligue a senha gerenciada pelo RDS** (*Manage master credentials in Secrets Manager*), nem que o console ofereça: ela gira sozinha a cada 7 dias, o backend só a lê ao subir, e o sistema cairia.

**6. Subir de novo:** republique a mesma versão (seção Deploy). O deploy aplica as migrações que faltarem no banco restaurado e religa o backend. Depois, na instância, `systemctl enable preciosas-app.service`.

**7. Conferir** `https://api.<dominio>/health`, o login e os dados. Contas de cliente apagadas depois do instante restaurado **reaparecem**: refaça as exclusões (`docs/LGPD.md`).

**8. Apagar a antiga, dias depois** `[IRREVERSÍVEL]`:

```bash
aws rds modify-db-instance --db-instance-identifier preciosas-db-antigo --no-deletion-protection --apply-immediately
aws rds delete-db-instance --db-instance-identifier preciosas-db-antigo \
  --final-db-snapshot-identifier "preciosas-db-antigo-$(date +%Y%m%d)"
```

### Recriar a instância do zero

`[INTERROMPE]` `[IRREVERSÍVEL]` O `apply` abaixo apaga a instância atual e o disco dela. Para máquina corrompida ou mudança no `user_data`. Banco, fotos e segredos não ficam nela. Perdem-se os certificados (o Caddy pede outros; o Let's Encrypt limita emissões repetidas para os mesmos nomes, então não faça isto várias vezes na semana) e os logs locais. O sistema fica **fora do ar até o deploy**.

Anote a versão no ar (`cat /opt/preciosas/current-tag`, ou a última do ECR). Depois:

```bash
cd infra/envs/prod
terraform plan -replace='module.app_host[0].aws_instance.app' -out=instancia.tfplan
terraform show instancia.tfplan | less
terraform apply instancia.tfplan && rm instancia.tfplan
```

O plano deve **substituir só** `aws_instance.app` e alterar os alarmes, que passam a apontar para o ID novo. O IP é o mesmo, então o DNS não muda; a imagem do sistema passa a ser a mais recente. Então:

1. Espere a preparação terminar ([roteiro, 6.3](AWS-ATIVACAO.md#63-a-instância-terminou-de-se-preparar)).
2. Na instância: `/opt/preciosas/deploy.sh <sha anotado>` (ou dispare o workflow, que publica a `main`). A máquina nova começa sem créditos de CPU e o deploy é mais lento; com o sistema fora do ar, não vale esperar juntar. Se estourar o prazo, rode de novo.
3. Refaça a prova dos metadados ([roteiro, 10.1](AWS-ATIVACAO.md#101-só-o-backend-alcança-as-credenciais-da-máquina)).

Os alarmes de memória e disco disparam até o agente voltar a publicar, e o de créditos de CPU, nas primeiras 2 a 3 horas.

Arquivo apagado de `infra/host/` some do bucket de configuração no `apply`, mas **continua na instância** (o deploy copia por cima, sem apagar). Para removê-lo, apague à mão em `/opt/preciosas` ou recrie a instância.

### Rotacionar segredos

A aplicação lê os segredos **no deploy e no boot**. Toda troca só vale depois de republicar a mesma versão (seção Deploy); `docker compose restart` não basta.

- **JWT** (derruba todas as sessões do painel) e **`SITE_PROXY_SECRET`** (reinicia backend, site e painel juntos, que precisam ter o mesmo valor). O Terraform não sobrescreve esses dois:

```bash
aws ssm put-parameter --name /preciosas/prod/jwt-secret --type SecureString --overwrite \
  --value "$(openssl rand -hex 32)"
aws ssm put-parameter --name /preciosas/prod/site-proxy-secret --type SecureString --overwrite \
  --value "$(openssl rand -hex 32)"
```

- **Senha do banco.** Só pelo Terraform, que troca RDS e SSM juntos. Não use `put-parameter`, o console nem a senha gerenciada pelo RDS:

```bash
cd infra/envs/prod
terraform plan -replace='module.database[0].random_password.db' -out=senha.tfplan
terraform show senha.tfplan | less    # substitui random_password.db; altera db_password e aws_db_instance.main
terraform apply senha.tfplan && rm senha.tfplan
```

  Republique **em seguida**: até lá o backend segue com a senha antiga e as conexões novas falham.
- **Segredo do cliente Cognito.** `terraform plan -replace='module.auth.aws_cognito_user_pool_client.backend' -out=cognito.tfplan`, leia, aplique e republique. O cliente ganha ID novo, e as clientes precisam entrar de novo.
- **Chaves do CPF (`cpf-hash-key`, `cpf-vault-key`). Não troque.** `CPF_HASH_KEY` gera o hash de busca: trocá-la invalida todas as buscas. `CPF_VAULT_KEY` é a do cofre local; na AWS a cifra usa a chave KMS `alias/preciosas-cpf`, que gira sozinha uma vez por ano, de forma transparente. Não há rotina pronta para recalcular os hashes.

### Tarefas avulsas

`docker compose run backend` falha com `Address already in use`: o contêiner novo pede o IP fixo do que está no ar.

- Só precisa do banco (migração, administrador): `docker compose run --rm --no-deps migracao <comando>`. Esse serviço **não** alcança as credenciais da AWS.
- Precisa da AWS (por exemplo, recifrar CPF pelo KMS): dentro do backend que está no ar, `docker compose exec backend npm run prod:cpf:reencrypt`.

Criar administrador ou recuperar o acesso dele: [roteiro, passo 9](AWS-ATIVACAO.md#9-primeiro-administrador).

### Atualizações do sistema

Todo domingo às 04:00 (Brasília) a máquina instala as correções de segurança e **reinicia**. A pilha volta sozinha; a verificação externa pode acusar uma falha nesse horário. Conferir: `systemctl list-timers preciosas-atualizacao.timer` e `journalctl -u preciosas-atualizacao`.

### Custo

- `free`: zero (o `infra/scripts/free-guard.sh` barra planos com recurso pago). `standard`: **≈ US$ 34/mês** de tabela, teto do projeto US$ 45 (parcelas no [roteiro, 6.1](AWS-ATIVACAO.md#61-quanto-custa)). Só com ordem explícita do Gabriel.
- **CPU excedente:** só o banco pode gerar. O RDS `t4g` é sempre `unlimited`: até ≈ US$ 99/mês a mais no pior caso. Quanto já foi cobrado: métrica `CPUSurplusCreditsCharged` (AWS/RDS). A instância usa créditos `standard`: fica lenta, mas não cobra a mais. Não mude para `unlimited`, nem pelo console: somaria até ≈ US$ 47/mês.
- Orçamentos: **`preciosas-mensal-45usd` é o teto** e só avisa quando o gasto passa dele ou vai passar. `preciosas-mensal-20usd` e `preciosas-mensal-90usd` avisam em 50%, 80% e 100% do gasto e 100% do previsto; o de 20 existe só no `free`. Todos contam o gasto antes do crédito promocional, chegam por e-mail e **não desligam nada**.
- Gasto por serviço (`End` é exclusivo):

```bash
aws ce get-cost-and-usage --time-period Start=AAAA-MM-01,End=AAAA-MM-DD --granularity MONTHLY \
  --metrics UnblendedCost --group-by Type=DIMENSION,Key=SERVICE
```

- Se o aviso chegar, os suspeitos são: CPU excedente do banco, snapshots ou banco antigo esquecidos, logs, buscas no Amazon Location e tráfego de saída.

### Se um alarme disparar

Os alarmes chegam por e-mail (`alert_email`) pelo SNS `preciosas-alerts`, se a assinatura foi confirmada. O tópico não é cifrado (o CloudWatch não publica em tópico com a chave gerenciada); as mensagens levam só nome e estado do alarme. Comece por `aws logs tail /preciosas/backend --since 30m` e, na instância, `docker compose ps`, `free -m` e `df -h /`.

| Alarme | Dispara quando | O que fazer |
| --- | --- | --- |
| `preciosas-instancia-status` | falha do lado da AWS por 2 min | a AWS recupera a máquina sozinha; confira que a pilha voltou |
| `preciosas-instancia-reinicio` | o sistema da máquina não responde por 3 min | a AWS reinicia sozinha; se repetir, veja memória e disco ou recrie a instância |
| `preciosas-cpu-alta` | CPU média acima de 40% por 30 min (o dobro da base) | achar o contêiner (`docker stats`); se coincide com deploy recente, voltar de versão. O OK pode ser só a CPU presa em 20%: confira o alarme de créditos |
| `preciosas-creditos-cpu-baixos` | menos de 48 créditos de CPU | **normal nas primeiras 2 a 3 h de uma instância nova.** Fora disso, o site vai ficar lento: achar o contêiner como acima e não fazer deploy até o OK |
| `preciosas-memoria-alta` | memória acima de 85% por 10 min, **ou o agente parou** | `docker stats`; reiniciar o contêiner que cresceu; se recorrente, instância maior |
| `preciosas-disco-alto` | disco acima de 80% por 10 min, **ou o agente parou** | `df -h /`, `docker system df`; o deploy já apaga imagens antigas |
| `preciosas-rds-disco-baixo` | menos de 2 GB livres | aumentar `allocated_storage` no módulo `database` e aplicar (só aumenta); ver o que cresceu |
| `preciosas-rds-cpu-excedente` | CPU do banco acima da base por horas (mais de 144 créditos excedentes) | passando de 288, a AWS **cobra a mais**. Ver se há consulta pesada em laço (`/preciosas/backend`, listagens grandes do painel); se coincide com deploy recente, voltar de versão |
| `preciosas-rds-conexoes-altas` | acima de 60 conexões por 10 min | ver se o backend reinicia em laço; `docker compose restart backend` |

Memória e disco em alarme **ao mesmo tempo** quase sempre é o agente: `systemctl status amazon-cloudwatch-agent` e, para refazer a configuração, `/opt/preciosas/setup.sh`. Logo após criar a instância é esperado. Para testar o envio, use `preciosas-cpu-alta` (comando no [roteiro, 6.4](AWS-ATIVACAO.md#64-alarmes-sem-custo)); `set-alarm-state` nos dois `preciosas-instancia-*` mexe na máquina de verdade.

Sem alarme, mas o site não abre: a pilha pode estar de pé e doente, o que o boot não conserta sozinho. Veja `docker compose ps` e os logs; o conserto é um deploy. A verificação externa (`uptime.yml`) é quem avisa nesse caso.

Banco fora do ar não aparece em `/health` nem no site (200 com o catálogo vazio). Quem acusa é a verificação externa, pela falha em `https://api.<dominio>/public/v1/site-settings`: confira o estado do RDS e `aws logs tail /preciosas/backend --since 30m`.

## Promocoes

- **Nao ha rotina nem variavel de ambiente**: o estado (agendada, ativa, encerrada, esgotada) e calculado na leitura a partir das datas (`timestamptz`), de `ended_at` e do consumo. Nada vira "encerrada" por job.
- **Consumo:** `promotion_targets.units_consumed` so sobe na confirmacao do pedido: um `UPDATE` atomico feito depois que o pedido passa para confirmado e antes de criar a venda (**nao** na mesma transacao da venda). Falha na venda reverte o pedido e devolve as unidades; se o processo cair entre consumir e devolver, as unidades ficam consumidas sem venda e nao ha reconciliacao automatica (ajuste manual de `units_consumed`). Se a promocao acabou so por data entre o pedido e a confirmacao, ela e estendida para aquele pedido; se o limite esgotou, o item volta ao preco base e a administracao pode manter o preco do pedido (a unidade sai acima do limite e **nao e contada**).
- **Reservas** sao os itens de pedidos `CONTACTED` e de pedidos `NEW` criados ha menos de 48 h com a promocao. Depois disso o pedido `NEW` continua aberto, mas deixa de segurar unidades. Um pedido `CONTACTED` segura ate ser confirmado, perdido ou expirado (14 dias sem andamento, rotina de pedidos). Se o `restam` parecer preso, confira os pedidos abertos daquela promocao.
- **Cache da vitrine:** o `remaining` publico pode atrasar cerca de 6 minutos (cache de 60 s no servidor mais ate 5 min de CDN). Nao e defeito; o limite real e conferido na confirmacao.
- **Encerrar** e definitivo (nao ha reabrir); para repetir, duplicar cria um rascunho sem datas.
- **Diagnostico:** `SELECT p.name, t.unit_limit, t.units_consumed FROM promotions p JOIN promotion_targets t ON t.promotion_id = p.id;` e, para as reservas, `order_items` com `promotion_id` em pedidos `CONTACTED` e em `NEW` das ultimas 48 h. Consumo contado acima do limite nao deveria existir (a constraint `units_consumed <= unit_limit` barra).

## Regras de carrinho e cupons

- **Nao ha rotina nem variavel de ambiente**: o estado (agendada, ativa, encerrada, esgotada) e calculado na leitura a partir das datas (`timestamptz`), de `ended_at` e do consumo.
- **Consumo:** `cart_rules.uses_consumed` so sobe na confirmacao do pedido, logo depois que ele passa para confirmado e **antes** de criar a venda (**fora** da transacao da venda, como nas promocoes). **Toda** regra aplicada grava um resgate em `cart_rule_redemptions` (um por regra e pedido), tambem a sem limite (contagem e relatorio de usos). Cupom novo vale 1 uso por cliente por padrao; regra de primeira compra so se consome uma vez por cliente. Regra vencida ou encerrada a mao continua valendo para pedido ja aberto. Falha na venda reverte o pedido e devolve os usos; se o processo cair entre consumir e devolver, os usos ficam consumidos sem venda, sem reconciliacao: ajuste manual de `uses_consumed`.
- **Devolucao e cancelamento nao devolvem usos** (limite aceito). O cupom de revendedora so aparece em relatorio.
- **Reservas** sao os pedidos `CONTACTED`, e os `NEW` criados ha menos de 48 h, com a regra aplicada. Servem so para o `restam` do painel: o cupom esgota apenas com pedidos confirmados. Se o `restam` parecer preso, confira os pedidos abertos daquela regra.
- **Cotacao publica** (`POST /public/v1/cart/quote`): anonima, so le e nao grava; throttle de 20/min por origem (limitador em memoria, zera ao reiniciar). 429 = esperar o minuto (clientes atras do mesmo IP, como CGNAT movel, dividem o balde: acompanhar 429 em producao). O backend responde `Cache-Control: private, no-store` e o proxy do site repassa.
- **`confirmed_discount`** (`order_items` e `order_applied_rules`) e gravado na confirmacao. Pedidos confirmados antes da migracao `1789082100000` nao tem o valor (sem backfill).
- **Encerrar** e definitivo; para repetir, duplicar cria um rascunho sem datas nem codigo.
- **Diagnostico:** `SELECT name, code, uses_consumed, max_uses FROM cart_rules;` e, para as reservas, `order_applied_rules` de pedidos `CONTACTED` e `NEW` das ultimas 48 h. `uses_consumed` acima de `max_uses` nao deveria existir (constraint `CHK_cart_rules_uses`).
- **Migracoes:** `1789082000000` (tabelas), `1789082100000` (`confirmed_discount`) e `1789082200000` (cascata de clientes nas exclusivas e resgates, `per_customer_uses = 1` nos cupons existentes sem limite, CHECKs de `max_uses`, codigo e `order_items.discount`; o `down` nao desfaz o backfill) tem `down`; conferidas em copia do dump de dev (up/down/up).

## Midia do catalogo (S3 + CloudFront)

Fotos do catalogo ficam no bucket S3 privado atras do CloudFront (modulo `media`, ver `infra/README.md`; validado por `terraform test`; nao confirmado na AWS). O backend usa o papel da instancia (sem chave de acesso) com `s3:PutObject` e `s3:DeleteObject` so em `product-models/*` e `campaigns/*`. Variaveis: `MEDIA_BUCKET`, `MEDIA_REGION`, `MEDIA_PUBLIC_BASE_URL` (dominio do CloudFront; nunca fixo no codigo) e, **so em dev**, `MEDIA_ENDPOINT` (mock em `dev/mock-services`, endereço do navegador) e `MEDIA_INTERNAL_ENDPOINT` (o mesmo mock como o backend o alcança, usado na exclusão; no Docker, `http://mocks:4010/media`). So o backend usa `MEDIA_PUBLIC_BASE_URL`: o site escolhe o tamanho da foto pelo proprio endereco (*loader* do `next/image`, sem passar pelo servidor) e o admin usa `<img>`; nenhum dos dois precisa de variavel. Envio: o painel aceita JPEG, PNG ou WebP de ate 50 MB, reduz no navegador e envia por POST pre-assinado (original ate 10 MB; 300 s). Se o upload der 403 no navegador, confira o CORS do bucket (origens do painel) e a validade da politica. Imagem removida no admin apaga o objeto; falha do S3 so aparece no log do backend.

**Tres tamanhos por foto (o servidor nao processa imagem).** O navegador do painel gera tres JPEG, sem ampliar e com a transparencia sobre branco: original (lado maior ate 1600 px; 2400 px em campanha), media (960 px) e miniatura (480 px). A politica de envio devolve, alem do POST do original, `medium` e `thumb` (`url`, `fields`, `key`, `publicUrl`), com o MESMO uuid: `<pasta>/<uuid>-medium.jpg` (ate 1536 KB) e `<pasta>/<uuid>-thumb.jpg` (ate 512 KB), `image/jpeg` fixo, 300 s; o original vai ate 10 MB. Os tres sobem com `Cache-Control: public, max-age=31536000, immutable`. **Se qualquer um dos tres falhar, o envio falha** com mensagem e nenhuma URL e gravada (objeto que ja subiu fica sem uso no bucket). Convencao: `thumbUrlFor` (backend, `media.service.ts`) e `thumbUrl` (frontend, `lib/photo.ts`) trocam `<uuid>.(jpg|png|webp)` por `<uuid>-thumb.jpg` em `product-models/` e `campaigns/`; outra URL volta intacta, e o admin cai no original no `onError` se a miniatura nao existir. As variantes NUNCA sao gravadas no banco nem aceitas como URL de entrada (`assertOwnUrl` so aceita o original). Apagar o original (modelo, troca ou remocao de foto, respeitando "URL ainda referenciada") apaga tambem a media e a miniatura; falha do S3 so vai para o log. Nao ha backfill de fotos antigas.


### Imagens de campanha (`campaigns/`)

As campanhas sazonais guardam as imagens no **mesmo bucket** das fotos de peça, na pasta `campaigns/<uuid>.(jpg|png|webp)`, com a mesma politica de envio e as mesmas regras de tres tamanhos (acima): `campaigns/<uuid>-medium.jpg` e `campaigns/<uuid>-thumb.jpg`. O backend so aceita, num campo de imagem de campanha, uma URL dessa pasta (e recusa `product-models/` ali e `campaigns/` em foto de peca). Trocar uma imagem apaga a antiga e as variantes se nenhuma outra campanha a usa; erro do S3 so vai para o log. **IAM e cache:** o modulo `media` do Terraform precisa permitir `s3:PutObject`/`s3:DeleteObject` tambem em `campaigns/*` e dar o cache longo a esse prefixo; isso ja esta no codigo (`infra/modules/media`) e passa a valer no `terraform apply` do `standard`.

**Atraso de ate 60 s.** O site busca a campanha ativa com cache de 60 s (ISR) e o endpoint publico responde com `max-age=15`; uma campanha que comeca, termina ou muda leva ate cerca de 1 minuto para aparecer no site. Backend fora do ar: o site renderiza o tema padrao, sem erro.

**Seed de exemplo.** `npm run seed` (dev) cria uma campanha de exemplo **agendada para depois do fim do ano seguinte** (nao afeta o site) e nao repete se ja existir; remova-a no painel (Campanhas > Arquivar) quando nao precisar dela.

## Retencao de dados da cliente (LGPD)

Contexto e prazos: `docs/LGPD.md` (rascunho, pendente de revisao juridica H4).

- **Purge de contas nao confirmadas** (`CustomerAccountPurgeService`): apaga no Cognito contas nao confirmadas ha mais de 7 dias, ate 100 por execucao, uma execucao por dia (a primeira 1 min depois de o backend subir).
- **Conferir que rodou:** `aws logs tail /preciosas/backend --since 25h --filter-pattern "Remoção de contas não confirmadas"`. Em producao o nivel de log e `warn`, entao **so a falha aparece**: `Remoção de contas não confirmadas falhou` (Cognito indisponivel ou permissao; a proxima tentativa e em 24 h). Sem nenhuma linha, nao houve falha registrada. A contagem (`N removidas, M falhas`) sai no nivel `info`, que tambem liga uma linha por requisicao e aumenta a conta de logs. O mesmo vale para as duas rotinas abaixo.
- **Ligar e desligar:** `CUSTOMER_PURGE_ENABLED=true|false`. Sem a variavel, a rotina fica **ligada so quando `NODE_ENV=production`**. Em producao o Terraform a injeta (`customer_purge_enabled`, padrao `true`); para desligar, mude a variavel, aplique e republique a versao. Em dev local, `CUSTOMER_PURGE_ENABLED=true` no `.env` a liga.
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

Antes da correcao da confirmacao de venda (branch `fix/auditoria-mobile-regras`), pecas vendidas continuavam no inventario da revendedora. O sistema ja filtra por status `ASSIGNED` nas leituras, entao o reparo e opcional e **nao roda sozinho no deploy**. Num banco criado depois dela nao ha o que reparar. Para executar, num cliente SQL ligado ao banco:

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
