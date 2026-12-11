# Institucional + catálogo + contas de clientes na AWS — Plano de implementação

> **Para o agente orquestrador:** leia este arquivo inteiro, depois o `STATE.md` do mesmo diretório e a spec. Execute tarefa por tarefa, atualize o `STATE.md` a cada tarefa e **não peça permissão ao Gabriel** (seção 1). Use as skills `superpowers:subagent-driven-development`, `superpowers:test-driven-development`, `superpowers:using-git-worktrees`, `superpowers:requesting-code-review` e `superpowers:verification-before-completion` quando elas se aplicarem.

**Objetivo:** entregar as Fases 0, 1 e 2 da spec: base na AWS (Terraform), site institucional e catálogo público, contas de clientes (Cognito), carteira compartilhada e leads com roteamento por proximidade. A Fase 3 (loja completa e app) fica registrada na spec e **não** é implementada.

**Modo teste:** a execução acontece no **plano gratuito da AWS**. O perfil `free` do Terraform só cria o que cabe no uso gratuito; produção (`standard`), upgrade de plano e orçamentos ficam **escritos e não ativados**, com roteiro na seção 6.1.

**Spec (decisões e desenho):** `docs/superpowers/specs/2026-12-04-institucional-catalogo-aws-design.md`
**Estado (checkpoint de retomada):** `docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.STATE.md`
**Supervisor para retomar após o limite de uso:** `dev/plan-runner.sh`

## Índice

1. Autorização e limites
2. Orquestração: quem faz o quê
3. Branches, worktrees, commits e PR
4. Ritmo, checkpoint e retomada após o limite
5. Portões de qualidade e armadilhas do ambiente
6. Portões humanos (nunca bloqueiam a execução) e modo teste da AWS (6.1)
7. Tarefas por fase
8. Definição de pronto
9. Prompt de partida

---

## 1. Autorização e limites

**Autorização do usuário (2026-12-04), literal:** "eu quero que vc vá fazendo com total liberdade, sem me pedir qualquer permissão". Isso cobre: criar branches e worktrees, commitar, **dar push na branch de integração**, instalar ferramentas locais (`brew`), criar e alterar arquivos, rodar Docker e testes, abrir o PR final **em rascunho**, e (quando houver credenciais) aplicar o Terraform dentro dos limites abaixo. Decida sozinho, registre a decisão no `STATE.md` e siga.

**Limites que protegem o projeto (não são pedidos de permissão):**

1. **Nunca** dar push, merge ou force-push em `main`. O PR final é aberto em rascunho; **quem faz o merge é o Gabriel**.
2. **O repositório é público.** Nunca versionar segredo, `tfstate`, `*.tfvars`, chave de acesso, dado pessoal real. Antes de cada push: `git diff origin/<branch>..HEAD` e uma busca por padrões de segredo (`AKIA`, `secret`, `password=`, `BEGIN PRIVATE KEY`).
3. **AWS, modo teste (plano gratuito):** credenciais só do Keychain (seção 6). Enquanto o perfil for `free` (seção 6.1), **só se aplica o que passa na guarda do free tier** (`infra/scripts/free-guard.sh`, lista de recursos permitidos) e o `infracost` do perfil `free` fica em ≈ US$ 0 (teto US$ 5). **Nada que exija plano pago ou a criação de orçamento é ativado:** o agente escreve, valida e deixa tudo pronto atrás de variáveis, e descreve a ativação na seção 6.1. O perfil `standard` e o upgrade do plano são decisão do Gabriel, numa sessão futura. `prevent_destroy` em Cognito, KMS e bucket de estado (e RDS no `standard`). **`terraform destroy`, remover recurso com dado e tocar no ambiente atual do Render só com instrução explícita do Gabriel.**
4. **Instagram:** só conteúdo público e autorizado (as donas autorizaram). **Não contornar login, bloqueio ou limite**, não usar credenciais de ninguém além da sessão que o Gabriel já mantém aberta no Chrome. Registrar a origem de cada imagem.
5. **Nenhum dado real de cliente** nesta execução: fixtures sintéticas. Não enviar e-mail nem WhatsApp a pessoas reais; o SES só para endereços de teste.
6. **Escopo:** não alterar regras de negócio fora do escopo (KPIs, vendas, devoluções), salvo o estritamente necessário para a carteira compartilhada; registrar cada exceção.
7. **Custo:** no perfil `free`, nada fora do free tier. No `standard` (futuro), nada que leve a previsão acima de US$ 90/mês sem acionar a variante enxuta (spec, seção 4.2).

**Quando algo exigir ação humana** (conta AWS, domínio, pedido de produção do SES, revisão jurídica…), **marque o portão no `STATE.md`, siga com as demais tarefas e nunca pare a execução inteira por isso.** Deixe tudo pronto para o gesto humano ser o último passo.

---

## 2. Orquestração: quem faz o quê

### 2.1 Papéis

| Papel | Modelo (`Agent.model`) | Faz | Não faz |
|---|---|---|---|
| **Orquestrador** | **Claude Opus 5.5** (`claude-opus-5-5`, `opus`) | Lê plano, spec e estado; decompõe; escreve briefs; despacha; **revisa cada diff**; roda os portões; decide merges; mantém o `STATE.md`; decisões de arquitetura; revisão de segurança; cutover; resolve o que os subagentes não conseguem. | Escrever grandes volumes de código que um subagente faz (gasta limite à toa). |
| **Subagente de criação e migração** | **Claude Sonnet 5.5** (`claude-sonnet-5-5`, `sonnet`) | Implementa uma tarefa de ponta a ponta: módulos, migrações, Terraform, páginas, testes (TDD), integração. Um agente por tarefa, em worktree isolada. | Decidir arquitetura, mexer fora dos arquivos da tarefa, dar merge. |
| **Subagente de edições pontuais** | **Claude Haiku 5.5** (`claude-haiku-5-5`, `haiku`) | Traduções `pt.json`/`en.json`, texto lorem ipsum, `alt` de imagens, renomeações, `npm run format`, correção de lint, regenerar o cliente OpenAPI (`npm run api:generate`), ajustes de documentação, atualizar índice de docs, pequenas mudanças em seed. | Lógica de negócio, segurança, migrações, Terraform. |

**Regra de escalonamento:** Haiku falhou duas vezes → Sonnet. Sonnet falhou duas vezes na mesma tarefa → o orquestrador assume (ou reescreve o brief com o que aprendeu). Tarefa de **segurança, migração de dados, Terraform de recurso imutável (Cognito, KMS, RDS)** tem **revisão obrigatória do orquestrador** e, onde marcada, de um revisor independente (agente novo, que recebe o código e **não** a sua conclusão).

### 2.2 Como despachar

- Ferramenta: `Agent` com `model: "sonnet"` ou `"haiku"`, `isolation: "worktree"` para tarefas que alteram código e podem rodar em paralelo, `description` curta e um **brief completo** (2.3). Quem lê muito para responder (varredura de código): `subagent_type: "Explore"`, modelo Haiku.
- **Paralelismo:** no máximo **3 Sonnet e 5 Haiku** ao mesmo tempo, e só entre tarefas cujas colunas **Toca** não se sobreponham e cujas dependências estejam concluídas. Despache as independentes na **mesma mensagem**.
- O orquestrador **não refaz** o trabalho que delegou nem duplica a verificação: lê o diff, roda os portões e decide.
- Tarefas sequenciais e pequenas podem rodar direto na checkout de integração, sem worktree.

### 2.3 Brief padrão para subagentes (copiar e preencher)

```text
OBJETIVO: <uma frase, com o resultado observável>
CONTEXTO: <spec seção X; decisões D#/A# relevantes; o que já existe (arquivos e módulos)>
TOCA (só estes caminhos): <lista>   NÃO TOCAR: <lista>
ENTREGA E ACEITE: <critérios verificáveis, copiados da tabela do plano>
COMO VERIFICAR: <comandos exatos dos portões da seção 5 que se aplicam>
REGRAS: TDD (teste falhando primeiro) para lógica; nunca editar frontend/src/api à mão
  (corrigir o @ApiProperty no backend e rodar npm run api:generate); sem segredo no repositório (é público);
  commits pequenos no padrão do repositório (feat(...)/fix(...)/chore(...), português),
  terminando com a linha de coautoria que o ambiente indicar; não commitar em main.
ARMADILHAS: zsh (glob sem correspondência aborta; use find -delete; aspas em --include='*.ts';
  git --no-pager; não existe `timeout`); depois de editar o backend rodar `docker restart luxis-backend-1`
  e esperar ~25 s antes de testar ao vivo; migrações: docker exec luxis-backend-1 sh -c 'cd /app/backend && npm run migration:run'.
DEVOLVA: resumo curto do que mudou, comandos rodados com o resultado real (sem "deve passar"),
  o que ficou de fora e por quê, riscos que viu.
```

### 2.4 Revisão

Para cada tarefa devolvida, o orquestrador: (1) lê o diff completo; (2) confere o aceite item a item; (3) roda os portões **ele mesmo**, sem confiar no relato; (4) procura vazamento de PII, segredos e regressão de permissão; (5) só então faz o merge na branch de integração e marca `DONE` no `STATE.md`. Falhou: devolve com a lista exata do que falta.

---

## 3. Branches, worktrees, commits e PR

- **Branch de integração:** `feat/institucional-catalogo-aws` (já criada a partir de `main`). Todo o trabalho converge para ela. `main` nunca é tocada.
- **Branch por tarefa:** `task/<id>` (ex.: `task/0.3-database`), em worktree isolada (`.worktrees/<id>`; garantir `.worktrees` no `.gitignore`). Cada worktree roda `npm ci --prefer-offline` uma vez.
- **Merge:** o orquestrador integra com `git merge --no-ff task/<id>` na branch de integração, depois remove a worktree.
- **Commits:** padrão do repositório (`feat(catalogo): …`, `feat(infra): …`, `fix(...)`, `docs(...)`, `chore(...)`, descrições em português), com a linha de coautoria que o ambiente informar. Cada tarefa fecha com o `STATE.md` atualizado no mesmo commit de merge.
- **Push:** da branch de integração, ao fim de cada tarefa e de cada fase (backup e visibilidade).
- **Marcos:** tag leve `fase-0-pronta`, `fase-1-pronta`, `fase-2-pronta` ao passar cada portão de fase.
- **PR:** ao concluir cada fase, abrir/atualizar **um PR em rascunho** `feat/institucional-catalogo-aws → main`, com resumo, evidência dos portões e pendências humanas. **Não fazer merge.**
- **`.github` está no `.gitignore`.** Na tarefa 0.0, trocar a linha `.github` por `.github/instructions` para versionar `.github/workflows`.

---

## 4. Ritmo, checkpoint e retomada após o limite

O limite de uso do Claude Code pode encerrar a sessão a qualquer momento. Por isso **todo o estado vive em arquivo**, nunca só na conversa.

**Protocolo de checkpoint (obrigatório):**

1. **Ao começar (ou ao acordar):** ler o `STATE.md`, rodar `git status` e `git --no-pager log --oneline -15`, e escolher a primeira tarefa `PENDING` ou `IN_PROGRESS` com dependências `DONE`.
2. **Antes de despachar:** marcar a tarefa `IN_PROGRESS` com data/hora e o nome da branch.
3. **Ao integrar:** marcar `DONE` com o hash do merge e uma linha de notas. Commitar o `STATE.md` junto.
4. **`IN_PROGRESS` encontrado ao retomar** = o trabalho foi interrompido: inspecionar a worktree e a branch da tarefa; continuar se estiver coerente, senão descartar e refazer a tarefa.
5. **Decisões e desvios** vão para o "Registro de decisões" do `STATE.md` com data, motivo e efeito.
6. **Ao concluir tudo:** a primeira linha do `STATE.md` vira `STATUS: DONE`. Enquanto não for `DONE`, o supervisor reinicia.

**Esperar e continuar quando o limite resetar — duas camadas:**

- **Camada 1 (garantia real): `dev/plan-runner.sh`.** Supervisor externo que roda `claude -p` em loop com uma sessão nova a cada volta (o estado está no `STATE.md`), detecta limite/erro, dorme com recuo exponencial e tenta de novo até o `STATE.md` dizer `STATUS: DONE`. Mantém o Mac acordado com `caffeinate`. Uso na seção 9.
- **Camada 2 (dentro de uma sessão interativa):** se a sessão estiver em modo `/loop` dinâmico e uma chamada falhar por limite, chamar `ScheduleWakeup` (1200–3600 s) com o mesmo prompt de partida e **não** insistir em chamadas em sequência. Isso só funciona enquanto a sessão estiver aberta; **não depender dela** para a retomada.

**Economia do limite:** deixar a leitura e a varredura para o Haiku/`Explore`; o Opus só desenha, revisa e decide; não reler arquivos já lidos; briefs completos evitam idas e vindas; respostas dos subagentes curtas.

---

## 5. Portões de qualidade e armadilhas do ambiente

### 5.1 Portões (todos rodados a partir da raiz, pelo próprio orquestrador)

| Portão | Comando | Quando |
|---|---|---|
| Estilo | `npm run check` | Toda tarefa |
| Tipos | `npm run typecheck` | Toda tarefa de código |
| Backend | `npm --prefix backend test` | Tarefas de backend (as de integração: `npm --prefix backend run test:integration`) |
| Front admin | `npm --prefix frontend test` | Tarefas do `frontend/` |
| Site | `npm --prefix site test` e `npm --prefix site run build` | Tarefas do `site/` |
| Contrato | `npm run api:check` | Toda mudança de DTO/controller (não deve haver diferença após `api:generate`) |
| Migração | `npm --prefix backend run migration:drift` | Tarefas com entidade ou migração |
| Terraform | `terraform fmt -check -recursive && terraform validate` por módulo; `tflint`; `checkov -d infra` | Tarefas de `infra/` |
| Guarda do free tier | `infra/scripts/free-guard.sh` sobre o `terraform show -json` do plano | **Antes de todo `apply`** no perfil `free` |
| Custo | `infracost breakdown --path infra/envs/prod` (`free` ≈ US$ 0, teto US$ 5; `standard` ≤ US$ 90/mês) | Tarefa 0.13 e a cada mudança relevante de infra |
| Mobile | `npm run dev:mobile-check` (estendido ao `site/` na tarefa 1.10) | Telas novas |
| Segredos | busca por padrões de segredo no diff antes do push | Todo push |

**Linha de base:** a 0.0 mede os testes e registra no `STATE.md` (na última medição do `main`: backend 227, frontend 177 testes passando). **Nunca terminar uma tarefa com portão vermelho que estava verde.**

### 5.2 Armadilhas desta máquina e deste repositório

- **zsh:** glob sem correspondência aborta o comando (usar `find … -delete`); aspas em `--include='*.ts'`; `git --no-pager`; **não existe `timeout`**; `$VAR` sem aspas não separa palavras (usar array ou escrever as flags).
- **Caminho real:** o repositório é acessado por `/Volumes/nm790/Documentos/git-luxis`.
- **Backend em Docker não recarrega ao editar:** `docker restart luxis-backend-1`, esperar ~25 s, então testar. Migrações: `docker exec luxis-backend-1 sh -c 'cd /app/backend && npm run migration:run'` (no host dá `ECONNREFUSED`). O front (`:3001`) recarrega sozinho.
- **Ambiente local:** `npm run dev:setup` / `dev:up` / `dev:reset`; Postgres em `localhost:5433`; senha das contas de teste `Luxis@2026dev`; Cloudinary e MailerSend são simulados em `:4010`; e-mails caem no Mailpit (`:8025`). Node `26.8.2` (`.nvmrc`), npm 11.
- **Contrato gerado:** **nunca** editar `frontend/src/api` (nem `site/src/api`) à mão; corrigir `@ApiProperty` no backend e rodar `npm run api:generate`.
- **Ferramentas de infraestrutura:** **Instalados em 2026-12-04** (terraform 1.17.3 via `hashicorp/tap`, awscli 2.43.2, tflint 0.66.0 via `terraform-linters/tap`, checkov 3.4.14, infracost 2.22.1, gitleaks 8.30.1); a 0.0 só confere as versões. O `terraform` não está mais no Homebrew principal: usar `brew install hashicorp/tap/terraform`. O `infracost` pede `infracost auth login` uma vez (chave gratuita; se faltar, vale o cálculo manual pela calculadora da AWS e o registro no `STATE.md`).
- **Segredos:** do Keychain, direto no comando que precisa (ex.: `security find-generic-password -s luxis-aws-access-key-id -w`). Nunca para arquivo, doc, memória ou commit.
- **Memória do projeto:** `~/.claude/projects/-Volumes-nm790-Documentos-git-luxis/memory/` — atualizar ao fim de cada fase com o que não está no repositório.

---

## 6. Portões humanos (nunca bloqueiam a execução)

Cada item abaixo vira uma linha na tabela de portões do `STATE.md`. O agente **prepara tudo** e segue com o resto; o gesto humano é o último passo.

| # | Portão | O que o agente deixa pronto | Fallback enquanto não vier |
|---|---|---|---|
| H1 | **Credenciais da conta AWS** (conta criada em 2026-12-04, região `us-east-2`) | Terraform completo, validado, com `terraform plan` pronto para rodar; guia para o Gabriel criar o usuário IAM `terraform-admin` e gravar no Keychain (`luxis-aws-access-key-id`, `luxis-aws-secret-access-key`, `luxis-aws-region`) | Tudo roda local; a 0.12 (aplicar o perfil `free`) fica `BLOCKED(H1)` |
| H2 | **Domínio** | Módulo Route 53 com `count`, variável `domain_name` | Domínios padrão do Amplify/ALB |
| H3 | **SES fora do sandbox** | Identidade, DKIM e texto do pedido de produção | E-mail padrão do Cognito (limite diário baixo) |
| H4 | **Revisão jurídica** da política e dos termos | Rascunho estruturado e lista do que revisar | Páginas no ar com aviso "rascunho" **somente em ambientes de teste** |
| H5 | **WhatsApp da administração** | Campo em `site_settings` e no admin | Placeholder `5500000000000` |
| H6 | **Textos, fotos e depoimentos finais** | `PLACEHOLDERS.md` listando cada trecho em lorem ipsum | Lorem ipsum e fotos do Instagram |
| H7 | **Instagram bloqueado** | Script de coleta e `BRAND-PENDING.md` | Placeholders neutros na paleta |
| H8 | **Merge do PR para `main`** | PR em rascunho com evidências | Branch de integração segue atualizada |
| H9 | **Tipo de plano, créditos e data de fim da conta** (Billing) | Roteiro 6.1, passo 0 | Perfil `free` (nada exige plano pago) |
| H10 | **Criar orçamentos (AWS Budgets)** | Módulo `monitoring` pronto, com `enable_budgets = false` | Sem alerta; a proteção é estrutural (perfil `free` + guarda) |
| H11 | **Upgrade para o plano pago e ativar o perfil `standard`** | Todos os módulos escritos e validados; `docs/AWS-ATIVACAO.md` (tarefa 0.14) | Backend, banco, site e painel rodam locais |

### 6.1 Modo teste (plano gratuito) e roteiro de ativação

**Decisão do Gabriel (2026-12-04):** "como ainda estamos testando, vamos nos focar em não estourar o plano free (caso alguma funcionalidade peça o plano pago ou a criação de budget, faça tudo que for possível ao redor dela sem ativá-la)".

**Como o plano cumpre isso:** o Terraform tem dois perfis (`deployment_profile`). O padrão é **`free`**: só cria o que cabe no uso gratuito. O perfil **`standard`** é a produção da spec (seção 4) e **fica escrito, validado e coberto por `infracost`, mas não é aplicado.** Quem decide ativá-lo é o Gabriel, pelo roteiro abaixo.

| Recurso | `free` (agora) | `standard` (futuro) |
|---|---|---|
| Estado do Terraform (S3, trava nativa) | sim | sim |
| IAM: papel OIDC do GitHub e políticas | sim | sim |
| Cognito (user pool de clientes) | sim | sim |
| SES (identidades de teste, DKIM), em sandbox | sim | sim, mais o pedido de produção (H3) |
| ECR (repositório, **sem imagem**) | sim | sim, com imagem |
| CloudWatch Logs (grupos com retenção curta) | sim | sim |
| SSM Parameter Store (parâmetros padrão) | sim | sim |
| Rede de produção, RDS, ECS Fargate, ALB | **não** | sim |
| Amplify (site e painel), Route 53 | **não** | sim |
| KMS (chave própria, ~US$ 1/mês) | **não**: o `CpfVault` usa AES-GCM com chave em parâmetro SSM | sim |
| AWS Budgets e alarmes | **escritos e desativados** (`enable_budgets = false`) | ativados |
| Backend, Postgres, site e painel | **locais** (Docker); só Cognito e SES reais podem ser usados no desenvolvimento | na AWS |

**Regras do agente no modo teste:**

- Antes de **todo** `terraform apply`: `infra/scripts/free-guard.sh` (lê o plano em JSON e falha se houver recurso fora da lista permitida) **e** `infracost` do perfil `free` ≈ US$ 0 (teto US$ 5).
- Se algum recurso do perfil `free` responder "exige plano pago" (ou pedir a criação de orçamento), **não ativar nem contornar:** deixar o módulo completo e validado atrás da variável, registrar no `STATE.md` como `BLOCKED(H9/H10/H11)` e seguir com o resto.
- Não enviar imagem ao ECR, não criar zona do Route 53, não criar orçamento, não subir ALB/RDS/Fargate/Amplify.
- A tarefa 0.14 transforma o roteiro abaixo em `docs/AWS-ATIVACAO.md`, conferido contra as variáveis reais do Terraform.

**Conta criada em 2026-12-04** (região `us-east-2`; o ID **não** vai para o repositório, que é público). Ela deve estar no plano gratuito da AWS, com créditos por tempo limitado. **Conferir o tipo de plano, o saldo e a data de fim** (`aws freetier get-account-plan-state --region us-east-1`, ou o console em Billing) e registrar no `STATE.md`. Leitura de 2026-12-04: plano `FREE`, US$ 100 de crédito, expira em 2027-06-04; refazer a leitura no início da execução e antes de cada `apply`. Pelo que conheço, ao fim do período a conta precisa migrar para o plano pago ou é encerrada, com carência para reabrir; confirmar os termos vigentes antes de depender do prazo.

**Roteiro de ativação (para o Gabriel, numa sessão futura; o agente não executa nenhum destes passos):**

0. **Plano e créditos (H9).** Billing → conferir plano, saldo de créditos e data de fim. Anotar no `STATE.md`.
1. **Orçamentos (H10), antes de qualquer upgrade.** `terraform apply -var enable_budgets=true` (módulo `monitoring`) ou pelo console: orçamentos de US$ 20 e US$ 90 por mês, avisos em 50/80/100% e por previsão, no e-mail do Gabriel. **Não usar "ações de orçamento"** (têm custo).
2. **Upgrade para o plano pago (H11).** Billing → *Upgrade plan*. Efeito: passa a haver cobrança por uso **sem teto automático**; por isso o passo 1 vem antes.
3. **Pré-requisitos do `standard`:** `infracost` do `standard` ≤ US$ 90 (tarefa 0.13); domínio comprado (H2, opcional no começo); pedido de produção do SES enviado (H3).
4. **Aplicar o `standard`:** `terraform plan -var deployment_profile=standard`, ler o plano inteiro, depois `terraform apply`. O RDS leva uns 10 minutos. Trocar `CPF_VAULT=local` por `kms` no ambiente do backend (sem dados reais, as cifras de teste podem ser descartadas).
5. **Deploy do backend:** no GitHub, definir a variável de repositório `DEPLOY_ENABLED=true` e rodar o workflow `deploy-backend` (imagem → ECR → tarefa de migração → serviço).
6. **Domínio e DNS (H2):** zona do Route 53, domínios do Amplify, `api.` no ALB.
7. **Fumaça e custo:** `/health`, login do admin, cadastro de cliente, lead. **24 h depois**, conferir o Billing (o custo aparece com cerca de um dia de atraso) e disparar um alarme de teste.
8. **Para pausar:** `terraform apply -var deployment_profile=free` **destrói** os recursos do `standard`, inclusive o RDS. Fazer snapshot antes e só com ordem do Gabriel.

---

## 7. Tarefas por fase

Legenda de **Tier:** `O` = orquestrador (Opus 5.5) · `S` = Sonnet 5.5 · `H` = Haiku 5.5 · `S+O` = Sonnet implementa, Opus revisa com atenção redobrada. **Dep.** = dependências. **Toca** = caminhos permitidos.

### Fase 0 — Base na nuvem (AWS) · referência humana: 30 h

| ID | Tier | Dep. | Entrega e critério de aceite | Toca |
|---|---|---|---|---|
| **0.0** | O (+H) | — | **Preflight.** Commitar spec, plano, `STATE.md` e `dev/plan-runner.sh` na branch de integração. Conferir as ferramentas já instaladas (seção 5.2). Ajustar `.gitignore` (`.github/instructions`, `.worktrees`). Medir e registrar a linha de base dos portões no `STATE.md`. | `.gitignore`, `docs/superpowers/**` |
| **0.1** | S | 0.0 | **Esqueleto Terraform.** `infra/bootstrap` (bucket de estado S3 versionado, criptografado, com trava nativa; papel OIDC do GitHub), `infra/envs/prod`, `infra/modules/{network,database,backend,frontends,email,auth,dns,monitoring}`. Provedores fixados, `.terraform.lock.hcl` versionado, `*.tfvars`/`tfstate` no `.gitignore`. `fmt`, `validate`, `tflint` e `checkov` verdes. **Perfis de implantação:** variável `deployment_profile` (`free` padrão | `standard`) e `enable_budgets` (padrão `false`); em `free` os módulos de produção (rede, banco, backend, front-ends, DNS, KMS, alarmes) têm `count = 0`; `infra/scripts/free-guard.sh` lê o `terraform show -json` do plano e **falha** se houver recurso fora da lista permitida (S3, IAM, Cognito, SES, ECR, CloudWatch Logs, parâmetros SSM padrão); trava de estado S3 nativa (sem DynamoDB). `infra/README.md` explica os perfis. | `infra/**`, `.gitignore` |
| **0.2** | S | 0.1 | **Módulo `network`.** VPC, 2 subnets públicas e 2 privadas, rotas, grupos de segurança (ALB → tarefa → RDS), **sem NAT**. Aceite: `validate` e `plan` (ou `validate` se H1 pendente). Em `free`, `count = 0`. | `infra/modules/network` |
| **0.3** | S+O | 0.2 | **Módulo `database`.** RDS PostgreSQL 16 `db.t4g.micro`, 20 GB gp3, privado, backup 7 dias, SSL obrigatório, `deletion_protection`, `prevent_destroy`, senha gerenciada pelo RDS (Secrets Manager), grupo de parâmetros. **Só no `standard`:** módulo escrito, validado e coberto por `infracost`, **não aplicado**. | `infra/modules/database` |
| **0.4** | S+O | 0.2, 0.3 | **Backend na AWS.** `backend/Dockerfile` multi-estágio (Node 26 slim, usuário não-root, `npm prune --omit=dev`) e `.dockerignore`; módulo `backend`: ECR, cluster ECS, serviço Fargate ARM64 (0,5 vCPU/1 GB, min 1/max 2), ALB + ACM + HTTPS, health check `/health`, papel da tarefa (SES, Cognito, KMS, Location), logs, **tarefa avulsa de migração**. Aceite: imagem sobe localmente contra o Postgres do `docker-compose` e `/health` responde. O repositório ECR pode existir em `free`; ECS, ALB e tarefa de migração só no `standard`. **Não enviar imagem ao ECR em `free`.** | `backend/Dockerfile`, `backend/.dockerignore`, `infra/modules/backend` |
| **0.5** | S | 0.1 | **Hospedagem dos front-ends.** Módulo `frontends`: apps Amplify para `frontend/` e para `site/` (variável `site_enabled`, falso até a 1.0), `appRoot` do monorepo, variáveis de ambiente, regras de domínio. **Verificar o suporte a Next 16/Node 26 (risco R1)** e registrar; se não houver, implementar o plano B (contêineres no ECS com regras por host no ALB) e atualizar a estimativa de custo. Amplify só no `standard`. | `infra/modules/frontends`, `infra/modules/backend` |
| **0.6** | S | 0.1 | **E-mail.** Módulo `email` (identidade SES, DKIM, conjunto de configuração, política). No backend, extrair do `EmailService` (`modules/auth/application/services/email.service.ts`) uma interface com adaptadores `ses`, `mailersend` e `log`, escolhidos por `EMAIL_PROVIDER`; MailerSend continua funcionando em dev. Testes unitários do adaptador (SDK simulado). Texto do pedido de produção do SES (H3) em `docs/OPERATIONS.md`. | `infra/modules/email`, `backend/src/modules/auth/application/services/**`, `backend/src/shared/config/**` |
| **0.7** | S | 0.1 | **DNS.** Módulo `dns` (zona Route 53, registros para site, `www`, `app`, `api`, DKIM) com `count` por `domain_name` (H2) **e** pelo perfil `standard` (a zona hospedada custa ~US$ 0,50/mês e não existe em `free`). | `infra/modules/dns` |
| **0.8** | S+O | 0.1 | **Cognito.** Módulo `auth` com o user pool de clientes. **O orquestrador desenha o esquema antes** e registra no `STATE.md`: login por e-mail sem diferenciar maiúsculas, atributos padrão mínimos, política de senha, MFA opcional, e-mail via SES quando houver, `prevent_destroy`, cliente de app sem segredo para o app futuro e com segredo para o backend. **Aplicado também em `free`** (uso dentro do limite gratuito de usuários ativos; conferir o limite vigente). | `infra/modules/auth` |
| **0.9** | S | 0.2–0.5 | **Alertas e custo.** Módulo `monitoring`: AWS Budgets (50/80/100% e previsão, limite US$ 90), alarmes (5xx do ALB, hosts não saudáveis, CPU da tarefa, disco e conexões do RDS), tópico SNS por e-mail (variável), retenção de logs de 30 dias. **Orçamentos e alarmes ficam escritos e validados, mas desativados** (`enable_budgets = false`; alarmes só no `standard`); ativação na seção 6.1. | `infra/modules/monitoring` |
| **0.10** | S | 0.4, 0.5 | **CI/CD.** `.github/workflows/ci.yml` (check, typecheck, testes, `api:check`, Terraform fmt/validate/tflint/checkov, `infracost` em PR) e `deploy-backend.yml` (OIDC → ECR → tarefa de migração → atualiza o serviço → espera estabilizar). **Sem chave de longa duração.** Frontends pelo Amplify conectado ao repositório. O workflow de deploy nasce **desativado** (só roda com a variável de repositório `DEPLOY_ENABLED = true`, no `standard`). | `.github/workflows/**` |
| **0.11** | S + H | 0.4, 0.6 | **Configuração e documentação.** Novas variáveis em `AppConfigService`, `backend/.env.example` e `frontend/.env.example`; seção AWS e **runbook** (deploy, rollback, restaurar o banco, rotacionar segredos, custo, o que fazer se o alarme disparar) em `docs/OPERATIONS.md`; nota de descontinuação em `render.yaml` (sem remover); índice em `docs/README.md`. | `backend/src/shared/config/**`, `*/.env.example`, `docs/**`, `render.yaml` |
| **0.12** | O | todas da fase, **H1** | **Aplicar o perfil `free` (gate H1).** Com as credenciais no Keychain: `aws sts get-caller-identity`; `terraform apply` do `bootstrap` e de `envs/prod` **no perfil `free`**, sempre depois de `free-guard.sh` verde. Resultado: estado remoto, papéis OIDC, user pool do Cognito, identidades SES, repositório ECR, grupos de log e parâmetros SSM. Fumaça local: o backend do `docker-compose` falando com o Cognito e o SES reais (variáveis do ambiente de dev), só com endereços de teste. **Não aplicar `standard`, não criar orçamento, não subir imagem.** Registrar tudo no `STATE.md`. Sem credenciais: `BLOCKED(H1)` e seguir. | `infra/**`, `docs/**` |
| **0.13** | O | 0.1–0.9 | **Validação de custo.** `infracost breakdown` do perfil `free` ≈ US$ 0 (teto US$ 5) e do `standard` ≤ US$ 90/mês; atualizar a tabela da spec (4.2) com o valor real do `standard`; se estourar, implementar a variante enxuta (EC2 + Caddy) e registrar. Sem `infracost` autenticado, usar a calculadora da AWS e registrar. | `docs/**`, `infra/**` |
| **0.14** | S+O | 0.1–0.13 | **Roteiro de ativação.** Transformar o roteiro da seção 6.1 em `docs/AWS-ATIVACAO.md`, passo a passo, conferido contra as variáveis reais do Terraform (`deployment_profile`, `enable_budgets`, `DEPLOY_ENABLED`, `CPF_VAULT`), com os comandos exatos e como verificar cada passo. **Documenta; não ativa nada.** | `docs/AWS-ATIVACAO.md`, `docs/README.md` |

**Portão da Fase 0:** `fmt/validate/tflint/checkov` verdes; imagem do backend sobe localmente; `free-guard` verde; `infracost` do `free` ≈ US$ 0 e do `standard` ≤ US$ 90; `docs/AWS-ATIVACAO.md` e runbook completos; (se H1) perfil `free` aplicado e fumaça verde. **O `standard` não é aplicado nesta fase (H9–H11).** Tag `fase-0-pronta`.

### Fase 1 — Institucional e catálogo · referência humana: 55 h

| ID | Tier | Dep. | Entrega e critério de aceite | Toca |
|---|---|---|---|---|
| **1.0** | S (+H) | 0.0 | **Workspace `site/`.** Next 16, React 19, Tailwind 4, `next-intl` (só `pt-BR` por ora, estrutura pronta para `en`), Biome, Vitest, rota `/api/*` de proxy same-origin. Adicionar `site` aos `workspaces` e aos scripts `check`/`lint`/`format`/`typecheck` da raiz. Habilitar `site_enabled` no módulo `frontends`. | `site/**`, `package.json`, `biome.json`, `infra/modules/frontends` |
| **1.1** | S (revisão O) | 1.0 | **Identidade e fotos do Instagram.** Abrir https://www.instagram.com/preciosastt_semijoias/ no Chrome (ferramentas `claude-in-chrome`; **sem contornar bloqueio**). Coletar: nome, bio, avatar/logo, imagens públicas dos posts (até 40, ≤ 300 KB cada, otimizadas com `sharp`), paleta de cores extraída das imagens, tom de voz. Gravar em `site/public/brand/**`, `site/src/config/brand.ts` (nome, @, links, paleta), `site/BRAND.md` (origem de cada arquivo, data, nota de que as donas autorizaram o uso). Tipografia: par elegante (ex.: serifada para títulos + sans para texto), marcada como proposta. Se bloqueado: placeholders neutros na paleta, `site/BRAND-PENDING.md` e portão H7. | `site/public/brand/**`, `site/src/config/**`, `site/BRAND*.md` |
| **1.2** | S | 1.0, 1.1 | **Sistema de design.** Tokens (cores, tipografia, espaçamento, raio) no tema do Tailwind a partir da marca; layout, cabeçalho com menu mobile, rodapé, botão, cartão, galeria, chip de categoria, esqueletos de carregamento. **390 px primeiro**, contraste AA, foco visível. | `site/src/components/**`, `site/src/app/globals.css` |
| **1.3** | S (+H lorem) | 1.2 | **Páginas institucionais.** Home (hero, destaques do catálogo, sobre resumido, depoimentos, CTA "Seja revendedora" → cadastro do painel, Instagram e WhatsApp), Sobre, Contato, Seja revendedora, Política de privacidade e Termos (**rascunho, H4**), 404. **Lorem ipsum onde faltar texto**, centralizado em `site/src/content/placeholders.ts`, com `site/PLACEHOLDERS.md` listando cada trecho (H6). Haiku preenche o texto e o `alt` das imagens. | `site/src/app/**`, `site/src/content/**`, `site/PLACEHOLDERS.md` |
| **1.4** | S+O | 0.0 | **Esquema de publicação.** Migração + entidades + DTOs: `product_models` ganha `slug` (único), `published_at`, `is_featured`, `sort_order`; tabela `product_model_images` (migração copia o `photo_url` para a posição 0); casos de uso e políticas CASL **só admin**; `slug` gerado do nome com colisão resolvida. Testes unitários; `migration:drift` limpo. | `backend/src/modules/product-model/**`, `backend/src/shared/infra/persistence/typeorm/product-model/**`, `backend/src/shared/infra/database/migrations/**`, `backend/src/shared/infra/auth/policies/product-model/**` |
| **1.5** | S+O | 1.4 | **Módulo público `catalog`.** `GET /public/v1/catalog`, `/catalog/featured`, `/catalog/:slug`, `/categories`: só modelo **publicado, com foto e com unidade disponível** (`IN_STOCK` ou `ASSIGNED` não vendida). DTO público explícito (spec, seção 6): **nunca** série, custo, quantidade, dono, endereço. `@Public()`, cache + `Cache-Control`, throttling, paginação. **Teste de vazamento** (R7). Tag OpenAPI `public`; `orval` do `site/` gera o cliente só dessa tag; `api:generate` e `api:check` cobrem `site/src/api`. | `backend/src/modules/catalog/**`, `backend/src/app.module.ts`, `site/orval.config.ts`, `package.json` |
| **1.6** | S | 0.0 | **Configurações do site.** Tabela `site_settings` (linha única), migração, `GET /public/v1/site-settings` (somente campos públicos), tela de edição no admin (WhatsApp da administração, Instagram, nome; raio e faixa de empate entram na 2.8). | `backend/src/modules/site-settings/**`, `frontend/src/components/settings/**`, `backend/src/shared/infra/database/migrations/**` |
| **1.7** | S + H | 1.4, 1.5 | **Admin do catálogo.** Na tela de Modelos: publicar/despublicar, destaque, ordem, galeria com várias fotos e reordenação (Cloudinary existente), prévia do slug, e um **relatório de saúde do catálogo** (modelos publicados sem foto ou sem estoque; R6). Haiku: textos `pt.json`/`en.json`. Mobile 390 px. | `frontend/src/components/models/**`, `frontend/src/messages/*.json`, `frontend/src/hooks/**` |
| **1.8** | S | 1.2, 1.5, 1.6 | **Catálogo no site.** Listagem (chips de categoria, busca, paginação, esqueleto), página da peça (galeria, preço, descrição, disponibilidade), botão **"Comprar pelo WhatsApp"** → WhatsApp da administração com mensagem pronta e nome da peça (a Fase 2 troca pelo fluxo de lead). SEO: metadados, Open Graph, JSON-LD `Product`, `sitemap.xml`, `robots.txt`. ISR de 60 s. Estados de erro e vazio. | `site/src/app/catalogo/**`, `site/src/components/catalog/**` |
| **1.9** | S/H | 1.4 | **Seed de desenvolvimento.** O `dev:reset` passa a produzir modelos publicados, destaques e galerias (fotos da marca quando houver, senão placeholders) e as configurações do site, para o catálogo aparecer pronto. | `backend/src/shared/infra/database/seeds/**` |
| **1.10** | S | 1.8 | **Verificação mobile e desempenho.** Estender `dev/mobile-check.mjs` ao `site/`; script de Lighthouse local (mobile, 4G simulado) com meta: desempenho, acessibilidade e SEO ≥ 90; LCP < 2,5 s; CLS < 0,1. | `dev/**`, `site/package.json` |
| **1.11** | O | 1.0–1.10 | **Portão da fase.** Rodar todos os portões; Lighthouse; teste de vazamento; verificar `PLACEHOLDERS.md` e `BRAND.md`; navegar o site no ambiente local (desktop e 390 px); abrir/atualizar o PR em rascunho; tag `fase-1-pronta`; atualizar a memória do projeto. | `docs/**` |

### Fase 2 — Contas, carteira e leads · referência humana: 110 h

| ID | Tier | Dep. | Entrega e critério de aceite | Toca |
|---|---|---|---|---|
| **2.0** | O | 1.11 | **Revisão de desenho.** Reler spec 5 a 8 contra o código real (entidade `Customer` com `name` e `phone`; carteira N:N no esquema e exclusiva nas regras; `User.residence` com CEP). Escrever ADRs curtos no `STATE.md`: fluxos do Cognito, CPF (hash/cifra/máscara), roteamento, retenção. Ajustar a spec se o código exigir. | `docs/**` |
| **2.1** | S | 2.0 | **Cognito: porta e adaptadores.** `CognitoPort` com adaptador AWS (SDK), adaptador `fake` (testes) e serviço **`cognito-local`** no `docker-compose` para o ambiente de dev (`dev:setup` sobe). | `backend/src/shared/infra/cognito/**`, `docker-compose.yml`, `dev/**` |
| **2.2** | S | 2.0 | **Geocodificação: porta e adaptadores.** `GeocodingPort`: ViaCEP + Amazon Location em produção; tabela fixa por prefixo de CEP em dev/teste (determinística). Coordenadas **grosseiras** (arredondadas). | `backend/src/shared/infra/geocoding/**` |
| **2.3** | S+O | 2.0 | **Modelo de cliente e cofre de CPF.** Migração (colunas da spec, seção 5), entidade/VO `Cpf` (validação dos dígitos, normalização), `CpfVault` (KMS em produção; AES-GCM com chave de ambiente em dev/teste), `cpf_hash` HMAC-SHA256 com chave em `CPF_HASH_KEY`, máscara. Índice único parcial. Testes: CPF inválido, duplicado, máscara, hash estável. **Nenhum endpoint decifra** (exceto a exportação da própria cliente na 2.5). | `backend/src/modules/customer/**`, `backend/src/shared/infra/persistence/typeorm/customer/**`, `backend/src/shared/infra/crypto/**`, migrações |
| **2.4** | S+O | 2.1, 2.3 | **Autenticação da cliente (BFF).** `/public/v1/auth/*` (spec, seção 6) sobre o Cognito; cookie `httpOnly/secure/sameSite=lax` com nome próprio **e** suporte a `Bearer`; guard de cliente que valida o JWT do Cognito (JWKS); respostas **genéricas** (sem enumeração); limite de taxa estrito; verificação de `Origin` em POST por cookie; remoção de contas não confirmadas após 7 dias; Pino omitindo `cpf`, `email`, `phone`, `authorization`, `cookie`. Testes de segurança (enumeração, taxa, cookie). | `backend/src/modules/customer-auth/**`, `backend/src/shared/infra/auth/**`, `backend/src/shared/infra/logging/**` |
| **2.5** | S | 2.3, 2.4 | **Perfil e LGPD.** `GET/PATCH /public/v1/me` (nome, telefone, CEP → geocodifica, CPF, consentimentos), conflito de CPF **genérico** e limitado, vínculo com cliente antiga só com e-mail verificado; `GET /me/export` (inclui o CPF da própria cliente) e `DELETE /me` (apaga no Luxis e no Cognito). | `backend/src/modules/customer/**` |
| **2.6** | S | 2.2 | **Revendedora: opt-in e localização.** `users.leads_opt_in`, `lat`, `lng` derivadas do CEP da residência (e ajustáveis pelo admin), `last_lead_at`; chave de opt-in em "Meu espaço" (mobile primeiro). **Teste de privacidade:** nenhum endpoint público retorna endereço ou coordenadas. | `backend/src/modules/user/**`, `frontend/src/components/**`, migrações |
| **2.7** | S+O | 2.3 | **Carteira compartilhada.** Relaxar as regras exclusivas (`customer-created`, `customer-transferred`, `transfer-customer`) mantendo a PK N:N; a revendedora vê **só** as clientes da própria carteira, o admin vê todas (CPF mascarado), **ninguém além da própria cliente vê CPF decifrado**; entradas na carteira por cadastro manual, venda e lead atendido; revisar os KPIs que supunham exclusividade ("vendas por revendedora", "clientes"); testes de permissão **entre revendedoras** (isolamento). Documentar. | `backend/src/modules/customer/**`, `backend/src/modules/customer-portfolio/**`, `backend/src/modules/kpi/**`, `backend/src/shared/infra/auth/policies/customer/**` |
| **2.8** | S+O | 2.5, 2.6, 1.6 | **Leads e roteamento.** Tabela `leads` (spec, seção 5); `POST /public/v1/leads` (cliente autenticada, idempotente por cliente + modelo em 10 min) → **roteamento** (spec 7.2): candidatas ativas, com opt-in, com a peça em estoque próprio, dentro de `radius_km`; mais próxima; empate na faixa `tie_band_km` por `last_lead_at`; senão administração; devolve a URL `wa.me` com a peça e o código. Haversine em SQL com caixa envolvente. `radius_km` e `tie_band_km` editáveis no admin. Rotas internas `GET /leads/my`, `PATCH /leads/:id/status`, `GET /leads/page`, KPIs (leads por revendedora, conversão, tempo até o contato). **Testes unitários do roteamento:** ninguém no raio, empate, revendedora inativa, sem estoque, sem opt-in, mesma peça duas vezes, cliente sem CEP. | `backend/src/modules/lead/**`, `backend/src/modules/site-settings/**`, `backend/src/modules/kpi/**`, migrações |
| **2.9** | S (+H) | 2.4, 2.5, 2.8 | **Contas no site.** Cadastro em passos (e-mail e senha → código → perfil com CPF, CEP, telefone, consentimentos), login, recuperar senha, "Minha conta" (dados, consentimento, exportar e apagar). CTA do catálogo: sem login → entra e volta; logada → `POST /leads` → abre o `wa.me`. Tratamento de erros genéricos. Haiku: microtextos. | `site/src/app/conta/**`, `site/src/app/catalogo/**`, `site/src/components/**` |
| **2.10** | S + H | 2.7, 2.8 | **Painéis internos.** Revendedora: "Meus contatos" (leads e andamento). Admin: página de Leads, configurações (raio, faixa de empate, WhatsApp), clientes com campos novos e CPF mascarado. Mobile 390 px; Haiku: i18n pt/en. | `frontend/src/**`, `frontend/src/messages/*.json` |
| **2.11** | S/H | 2.3–2.8 | **LGPD documentada.** Política de privacidade e termos com estrutura completa (finalidades, bases legais, dados, prazos, direitos, canal do encarregado), mapa de dados e textos de consentimento — **rascunho marcado como pendente de revisão jurídica (H4); sem apresentar como aconselhamento legal.** Rotina de retenção (contas não confirmadas; leads antigos). | `site/src/content/legal/**`, `docs/LGPD.md` |
| **2.12** | O + revisor | 2.1–2.11 | **Segurança e ponta a ponta.** (a) **Revisão de segurança** por um agente **novo** (recebe o diff e o checklist, não a conclusão): matriz de autorização, enumeração, limites de taxa, cookie e CSRF, validação de entrada, CORS do `site`, logs sem PII, `npm audit`. (b) **Teste de ponta a ponta** no ambiente local: cadastro (cognito-local) → perfil → escolhe peça → lead roteado à revendedora mais próxima (seed com coordenadas) → URL `wa.me` correta; caso sem revendedora → administração; caso de isolamento entre revendedoras. (c) `dev:mobile-check` e Lighthouse no `site/`. | `backend/test/**`, `dev/**` |
| **2.13** | O | 2.12 | **Portão da fase.** Todos os portões; atualizar spec e docs; PR em rascunho; tag `fase-2-pronta`; atualizar memória do projeto. | `docs/**` |

### Fechamento

| ID | Tier | Entrega |
|---|---|---|
| **F.1** | O | Relatório final no `STATE.md`: o que foi feito, evidências dos portões, portões humanos pendentes (H1–H8), custo estimado real, riscos remanescentes e **o que a Fase 3 exige** (spec, seção 11). |
| **F.2** | H | Índice `docs/README.md` e README atualizados (site, AWS, catálogo, leads). |
| **F.3** | O | `STATUS: DONE` na primeira linha do `STATE.md`. |

---

## 8. Definição de pronto

**Por tarefa:** aceite cumprido item a item; portões aplicáveis verdes **rodados pelo orquestrador**; sem regressão nos que estavam verdes; sem segredo nem PII no diff; documentação e `STATE.md` atualizados; merge feito.

**Por fase:** todas as tarefas `DONE` (ou `BLOCKED` apenas por portão humano, com tudo pronto); portão da fase verde; PR em rascunho atualizado; tag; memória do projeto atualizada.

**Do projeto:** Fases 0 a 2 prontas; spec, plano e `STATE.md` coerentes; o PR em rascunho aponta as pendências humanas; Fase 3 documentada e **não** iniciada.

---

## 9. Prompt de partida

### 9.1 Sessão interativa (nova sessão no diretório do Luxis)

```text
Execute o plano docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.md.
Leia o plano, a spec (docs/superpowers/specs/2026-12-04-institucional-catalogo-aws-design.md) e o STATE.md,
e siga o protocolo de checkpoint da seção 4. Você é o orquestrador (Opus 5.5): despache subagentes Sonnet 5.5
para criação e migração e Haiku 5.5 para edições pontuais, revise todos os diffs e rode os portões você mesmo.
Tenho autorização total do Gabriel (seção 1): não peça permissão, registre decisões no STATE.md.
Se o limite de uso bater, use ScheduleWakeup com este mesmo prompt. Continue até STATUS: DONE.
```

### 9.2 Sem supervisão (recomendado): `dev/plan-runner.sh`

```bash
# em um terminal do Mac, na raiz do projeto
RUNNER_PERMISSION_MODE=auto dev/plan-runner.sh
```

O supervisor inicia uma sessão nova do Claude Code por volta (modelo Opus 5.5), espera e tenta de novo quando o limite de uso bate, e só termina com `STATUS: DONE`. O modo de permissão é uma escolha do Gabriel (`auto`, `acceptEdits` ou `bypassPermissions`); veja o cabeçalho do script. Logs em `dev/.plan-runner/`.
