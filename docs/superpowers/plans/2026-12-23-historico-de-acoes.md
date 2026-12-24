# Histórico de ações Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registrar quem fez o quê, quando, de onde e o que era antes, e mostrar isso às administradoras em Configurações.

**Architecture:** Gatilhos no Postgres gravam `audit_log` na mesma transação da mudança. A aplicação informa autor, IP, requisição e ação em variáveis de sessão a cada conexão entregue pelo pool. Eventos de acesso são gravados pela aplicação. Em produção a aplicação usa um usuário de banco sem posse das tabelas.

**Tech Stack:** NestJS (Fastify), TypeORM, Postgres 16, Next.js, Terraform.

**Spec:** `docs/superpowers/specs/2026-12-23-historico-de-acoes-design.md`

## Global Constraints

- Sem serviço novo na AWS e sem custo mensal; sem dependência npm nova.
- Retenção de 12 meses.
- Nunca gravar senha, hash, token, `token_version`, `catalog_code`, `cpf_hash`, `cpf_cipher`, `cpf_mask`, `cognito_sub`.
- Cliente: `name`, `phone`, `email`, `cep`, `lat`, `lng` e endereço viram `"***"`; autor cliente só com `actor_id`.
- Tela e API do histórico: só ADMIN. Textos em pt e en.
- Testes de gatilho rodam em Postgres real (`createMigratedTempDb`, `LUXIS_PG_TEMP_DB=1`); o resto da suíte segue em SQLite e não pode quebrar.
- Formatador Biome. Commits na branch `fix/seguranca-2`, sem push.
- Postgres de teste: contêiner descartável (`docker run --rm -d --name luxis-sec-pg -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5499:5432 postgres:16-alpine`). Não tocar no volume de dev.

## Review Focus

- Duas requisições simultâneas com o pool cheio: cada linha leva o autor da própria requisição (teste na Task 3).
- Conexão reaproveitada por um job depois de uma requisição: autor `SYSTEM`, nunca a pessoa anterior (Task 3).
- Alteração que não muda nada (salvar formulário igual, regravar estoque): nenhuma linha (Tasks 2 e 4).
- Exclusão de um lote com centenas de peças: a ação conclui e aparece como uma linha na tela (Task 6).
- Ataque de força bruta: os eventos repetidos não crescem linha a linha, inclusive nas falhas de login (Task 5).

---

### Task 1: Contexto da requisição, IP real e id

**Files:**
- Create: `backend/src/shared/infra/audit/audit-context.ts`, `audit-request.hook.ts`, `audit-actor.interceptor.ts`
- Modify: `backend/src/main.ts`, `backend/src/app.module.ts`, `backend/src/shared/infra/logging/redact.config.ts` (nada a redigir a mais; conferir que `ip` do contexto é logado)
- Test: `backend/test/unit/audit/audit-context.spec.ts`

**Interfaces:**
- Produces:
  - `type AuditActorType = 'USER' | 'CUSTOMER' | 'SYSTEM' | 'ANONYMOUS'`
  - `interface AuditContext { actorType: AuditActorType; actorId?: string; actorName?: string; actorRole?: string; ip?: string; requestId?: string; action?: string }`
  - `auditContext.run<T>(ctx: AuditContext, fn: () => T): T`, `auditContext.current(): AuditContext | undefined`
  - `runAsJob<T>(name: string, fn: () => Promise<T>): Promise<T>` → `{ actorType: 'SYSTEM', action: 'job:<name>', requestId: randomUUID() }`
  - `registerAuditHook(fastify, clientIp: ClientIpService): void` (hook `onRequest`: contexto `ANONYMOUS`, `requestId` UUID, header de resposta `x-request-id`, `action` = `"<MÉTODO> <rota com parâmetros>"` via `request.routeOptions.url`)
  - `AuditActorInterceptor` (global): `request.user` → `USER` com `id`, `name`, `role`; `request.customer` → `CUSTOMER` com `actorId = sub`, sem nome. Muta o objeto do contexto.

- [ ] **Step 1:** Testes: `'contextos concorrentes não se misturam'` (dois `run` com `await` intercalado devolvem cada um o seu `actorId`); `'o hook usa o IP do ClientIpService e devolve x-request-id'` (app Fastify mínimo, `inject`, header casa UUID); `'o interceptor de cliente não guarda nome'` (`actorName` undefined).
- [ ] **Step 2:** `npx jest test/unit/audit` → FAIL (módulo inexistente).
- [ ] **Step 3:** Implementar com `AsyncLocalStorage`; registrar o hook em `main.ts` antes das rotas e o interceptor como `APP_INTERCEPTOR`. Envolver as três rotinas (`customer-account-purge`, `order-retention`, `purge-stale-anonymous-favorites`) em `runAsJob`. Incluir `ip` e `requestId` no `customProps` do pino.
- [ ] **Step 4:** `npx jest test/unit/audit test/unit/order test/unit/favorite` → PASS.
- [ ] **Step 5:** Commit `feat(audit): contexto da requisição com autor, IP e id`.

### Task 2: Tabela `audit_log` e gatilhos

**Files:**
- Create: `backend/src/shared/infra/database/migrations/1789083300000-AddAuditLog.ts`, `backend/src/shared/infra/audit/audit-tables.ts`, `backend/src/shared/infra/persistence/typeorm/audit/audit-log.typeorm.entity.ts`
- Modify: `migrations/index.ts`, `typeorm-datasource.ts`, `shared/config/database.config.ts` (registrar a entidade)
- Test: `backend/test/integration/audit/audit-triggers.integration.spec.ts`

**Interfaces:**
- Produces:
  - Tabela `audit_log(id uuid pk default uuid_generate_v4(), occurred_at timestamptz default now(), kind varchar(10) check in ('CHANGE','ACCESS'), action text, actor_type varchar(10) not null, actor_id uuid, actor_name text, actor_role text, ip text, request_id uuid, entity text, entity_id text, before jsonb, after jsonb)`; índices em `(occurred_at desc)`, `(request_id)`, `(actor_id, occurred_at)`, `(entity, entity_id)`.
  - Variáveis de sessão lidas pelo gatilho: `luxis.actor_type`, `luxis.actor_id`, `luxis.actor_name`, `luxis.actor_role`, `luxis.ip`, `luxis.request_id`, `luxis.action` (vazias ⇒ `SYSTEM` e nulos).
  - `audit-tables.ts`: `UNAUDITED_TABLES = ['audit_log','migrations','anonymous_favorites','customer_favorites']`; `OMITTED_COLUMNS` (os segredos das Global Constraints mais `updated_at`, `units_consumed`, `uses_consumed`, `last_order_at`); `MASKED_COLUMNS = { customers: ['name','phone','email','cep','lat','lng'] }`.
  - Função SQL `luxis_purge_audit_log() returns integer`, `SECURITY DEFINER`.

- [ ] **Step 1:** Testes (Postgres real):
  - `'INSERT, UPDATE e DELETE gravam antes e depois'` em `categories`; no UPDATE, `before`/`after` só com a coluna mudada.
  - `'UPDATE sem mudança não grava'` (inclusive mudando só `updated_at`).
  - `'segredo nunca aparece'`: insere e altera `users` e `password_reset_requests`; `before::text || after::text` não casa `/password_hash|token|catalog_code/`.
  - `'dado de cliente é mascarado'`: `after->>'phone' = '***'`; `cpf_mask` e `cognito_sub` ausentes.
  - `'toda tabela é auditada ou está na lista'`: cada `pg_tables` do schema `public` tem o gatilho `luxis_audit` ou está em `UNAUDITED_TABLES`.
  - `'o histórico é só inclusão'`: `UPDATE audit_log` e `DELETE` de linha nova rejeitam; `SELECT luxis_purge_audit_log()` apaga só a linha com `occurred_at` de 13 meses.
- [ ] **Step 2:** `LUXIS_PG_TEMP_DB=1 DB_PORT=5499 NODE_ENV=test npx jest --maxWorkers=1 audit-triggers` → FAIL.
- [ ] **Step 3:** Migração: função genérica `luxis_audit()` (`to_jsonb(OLD/NEW)`, `TG_ARGV[0]` colunas omitidas, `TG_ARGV[1]` mascaradas; `entity_id` = `id` ou a chave primária como texto), um gatilho `AFTER INSERT OR UPDATE OR DELETE FOR EACH ROW` por tabela, gatilho `BEFORE UPDATE OR DELETE` em `audit_log` (DELETE só se `occurred_at < now() - interval '12 months'`), função de limpeza. `down` remove tudo.
- [ ] **Step 4:** Rodar de novo → PASS; `npm run migration:drift` mostra só as 3 FKs de base.
- [ ] **Step 5:** Commit `feat(audit): tabela e gatilhos do histórico`.

### Task 3: Autor em cada conexão do pool

**Files:**
- Create: `backend/src/shared/infra/audit/audit-connection.ts`
- Modify: onde o `DataSource` é criado em `app.module.ts` (`dataSourceFactory`) e em `typeorm-datasource.ts`
- Test: `backend/test/integration/audit/audit-connection.integration.spec.ts`

**Interfaces:**
- Consumes: `auditContext.current()`; variáveis de sessão da Task 2.
- Produces: `applyAuditContext(ds: DataSource): DataSource` (só `postgres`; idempotente).

- [ ] **Step 1:** Testes: `'save dentro do contexto grava o autor'`; `'SQL solto (ds.query) também'`; `'conexão reaproveitada sem contexto vira SYSTEM'` (pool `max: 1`); `'pool cheio não troca autores'` (pool `max: 1`, 10 transações concorrentes com autores distintos, cada linha com o seu).
- [ ] **Step 2:** `... npx jest --maxWorkers=1 audit-connection` → FAIL.
- [ ] **Step 3:** Envolver `driver.obtainMasterConnection`: capturar `current()` **antes** de chamar o original; na conexão recebida, um único `SELECT set_config(..., false)` com as sete variáveis (vazio quando ausente). Se o `set_config` falhar, liberar a conexão e propagar o erro.
- [ ] **Step 4:** PASS, mais a suíte inteira em Postgres real.
- [ ] **Step 5:** Commit `feat(audit): autor informado ao banco em cada conexão`.

### Task 4: Repositórios gravam só a diferença

**Files:**
- Modify: `inventory.typeorm.repository.ts:26`, `sale.typeorm.repository.ts:293`, `product-model.typeorm.repository.ts:200`, `customer-portfolio.typeorm.repository.ts:17`
- Test: `backend/test/integration/audit/audit-noise.integration.spec.ts`

**Interfaces:**
- Consumes: Tasks 2 e 3.
- Produces: assinaturas dos repositórios inalteradas.

- [ ] **Step 1:** Para cada repositório, `'salvar de novo sem mudar não gera linha'` e `'mudar um filho gera só as linhas dele'` (ex.: estoque com 3 peças, tira 1 → uma linha `DELETE` em `inventory_products`).
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Ler os filhos atuais dentro da transação, apagar os que saíram, inserir os novos e atualizar os alterados (chave: id do filho; na falta dele, o par de chaves).
- [ ] **Step 4:** PASS, mais `npx jest sale inventory product-model customer-portfolio` em Postgres real.
- [ ] **Step 5:** Commit `refactor(audit): gravação de filhos por diferença`.

### Task 5: Eventos de acesso

**Files:**
- Create: `backend/src/shared/infra/audit/access-audit.service.ts`, `audit.module.ts` (global)
- Modify: `auth.service.ts`, casos de uso de reset em `modules/auth/application/use-cases/`, `customer-auth.service.ts`, `http-exceptions.filter.ts`
- Test: `backend/test/unit/audit/access-audit.spec.ts`

**Interfaces:**
- Consumes: `auditContext.current()`, entidade `audit_log`.
- Produces: `AccessAuditService.record(event: { action: AccessAction; actorId?: string; actorType?: AuditActorType; actorName?: string; actorRole?: string }): Promise<void>` e `flush(): Promise<void>`.
  `AccessAction = 'auth.login' | 'auth.login_failed' | 'auth.logout' | 'auth.password_changed' | 'auth.password_reset' | 'auth.reset_requested' | 'auth.reset_approved' | 'auth.reset_rejected' | 'customer.login' | 'customer.login_failed' | 'customer.logout' | 'customer.password_reset' | 'access.denied' | 'access.rate_limited'`

- [ ] **Step 1:** Testes: `'login certo grava quem'`; `'e-mail inexistente grava só o IP'` (linha sem o e-mail); `'falha ao gravar não derruba o login'`; `'mil 429 do mesmo IP e rota viram uma linha com after.count = 1000'` (idem `auth.login_failed`, `customer.login_failed`, `access.denied`); `'403 e 429 passam pelo filtro'`.
- [ ] **Step 2:** `npx jest test/unit/audit/access-audit` → FAIL.
- [ ] **Step 3:** `record` engole o erro e chama `logger.error`. Ações repetíveis (`*_failed`, `access.*`) acumulam num `Map` por `ação|ip|rota|actorId`, descarregado a cada 60 s e no `onModuleDestroy`; teto de 1000 chaves (cheio ⇒ descarrega).
- [ ] **Step 4:** `npx jest test/unit/audit test/unit/auth test/unit/customer-auth` → PASS.
- [ ] **Step 5:** Commit `feat(audit): eventos de acesso`.

### Task 6: API do histórico e limpeza

**Files:**
- Create: `backend/src/modules/audit/` (`audit.module.ts`, `presentation/audit.controller.ts`, `application/dtos/audit-log.dto.ts`, `application/use-cases/list-audit-log.use-case.ts`, `application/services/audit-retention.service.ts`), política `shared/infra/auth/policies/audit/`
- Modify: `app.module.ts`, `backend/openapi.json`, clientes gerados (`npm run api:generate`), `docs/LGPD.md`
- Test: `backend/test/integration/audit/audit-api.integration.spec.ts`

**Interfaces:**
- Consumes: tabela, `luxis_purge_audit_log()`, `runAsJob`.
- Produces: `GET /audit-log?page=1&limit=25&from&to&actorId&entity&kind` → `{ items: AuditEntryDto[]; total: number }`, com
  `AuditEntryDto { id; occurredAt; kind; action; actorType; actorId?; actorName?; actorRole?; ip?; changes: { entity; entityId; op: 'INSERT'|'UPDATE'|'DELETE'; before?; after? }[]; changeCount }`.
  `limit` máximo 100; `changes` máximo 50 por item (`changeCount` é o total).

- [ ] **Step 1:** Testes: `'uma requisição com várias linhas é um item'`; `'excluir um lote de 300 peças é um item com changeCount > 300 e 50 changes'`; `'nome da cliente é resolvido na leitura'`; `'filtros por período, pessoa, tabela e tipo'`; `'ASSISTANT e RESELLER recebem 403'`; `'a limpeza roda luxis_purge_audit_log uma vez por dia como SYSTEM'`.
- [ ] **Step 2:** Rodar → FAIL.
- [ ] **Step 3:** Agrupar por `COALESCE(request_id, id)`, ordenar por `max(occurred_at)`; política só ADMIN no padrão de `ManageCampaignPolicy`; a rotina de limpeza segue o padrão de `order-retention.service.ts`. Em `docs/LGPD.md`, o que é guardado, por quanto tempo e o que é mascarado.
- [ ] **Step 4:** PASS; `npm run api:check` depois de commitar os gerados.
- [ ] **Step 5:** Commit `feat(audit): consulta do histórico e retenção de 12 meses`.

### Task 7: Aba "Histórico" no painel

**Files:**
- Create: `frontend/src/components/settings/history-tab.tsx`, `frontend/src/hooks/use-audit-log.ts`, `frontend/src/lib/audit-labels.ts`
- Modify: `settings-page.tsx` (seção `'history'`, ícone `History`, só ADMIN), mensagens pt/en, `lib/api-paths.ts`, `mocks/handlers.ts`
- Test: `frontend/src/components/settings/history-tab.test.tsx`, `settings-page.test.tsx`

**Interfaces:**
- Consumes: `GET /audit-log` e tipos gerados.
- Produces: `actionLabel(entry, t): string` (rotas conhecidas em linguagem de pessoa, como "Alterou uma peça"; desconhecida ⇒ "Alterou <tabela>"; nunca vazio).

- [ ] **Step 1:** Testes: `'ADMIN vê a aba; ASSISTANT e RESELLER não'`; `'lista data, quem, ação e IP'`; `'abrir a linha mostra antes e depois'`; `'filtro por tipo refaz a consulta no servidor'`; `'rota desconhecida ganha rótulo genérico'`.
- [ ] **Step 2:** `npx vitest run history-tab settings-page` → FAIL.
- [ ] **Step 3:** `DataTable` em modo servidor, como em `products-table.tsx`; detalhe em painel lateral.
- [ ] **Step 4:** PASS; `npx tsc --noEmit`; captura em Chrome headless da aba em 1280 px e 390 px.
- [ ] **Step 5:** Commit `feat(audit): aba Histórico em Configurações`.

### Task 8: Usuário de banco da aplicação

**Files:**
- Create: `backend/src/shared/infra/database/maintenance/ensure-app-role.ts`
- Modify: `backend/package.json` (`prod:migration:run` termina rodando o `ensure-app-role` compilado), `infra/modules/database/{main,outputs}.tf`, `infra/modules/app_host/{main,variables}.tf`, `infra/envs/prod/main.tf`, `infra/envs/prod/tests/profiles.tftest.hcl`, `infra/host/render-env.sh`, `infra/host/compose.yml`, `infra/scripts/deploy.test.sh`, `docs/OPERATIONS.md`, `docs/AWS-ATIVACAO.md`
- Test: `backend/test/integration/audit/app-role.integration.spec.ts`

**Interfaces:**
- Produces:
  - `ensureAppRole(ds: DataSource, user: string, password: string): Promise<void>` (idempotente; sem `DB_APP_USER`/`DB_APP_PASSWORD` o script não faz nada).
  - Permissões: `CONNECT`, `USAGE` no schema, `SELECT/INSERT/UPDATE/DELETE` nas tabelas e `USAGE` nas sequências, `ALTER DEFAULT PRIVILEGES` igual; em `audit_log` só `SELECT, INSERT`; `EXECUTE` em `luxis_purge_audit_log()`; nada em `migrations` além de `SELECT`.
  - SSM `/luxis/prod/db-app-password`. `backend.env`: `DB_USER=luxis_app`. `migracao.env`: `DB_USER=<master>`, `DB_PASSWORD`, `DB_APP_USER`, `DB_APP_PASSWORD`. O serviço `migracao` do Compose usa `migracao.env`.

- [ ] **Step 1:** Teste (Postgres real), conectado como o usuário criado: `'lê e grava negócio'`; `'não apaga nem altera o histórico'`; `'não desliga gatilho'` (`ALTER TABLE categories DISABLE TRIGGER luxis_audit` rejeita); `'rodar duas vezes troca a senha sem erro'`. Em `deploy.test.sh`: `backend.env` sem a senha do master; `migracao.env` com 0600. No `tftest`: os dois parâmetros e `DB_USER = "luxis_app"`.
- [ ] **Step 2:** Rodar os três → FAIL.
- [ ] **Step 3:** Implementar; nomes de papel por `format('%I', …)` e senha por `%L`.
- [ ] **Step 4:** `npx jest app-role`, `bash infra/scripts/deploy.test.sh`, `terraform -chdir=infra/envs/prod test` → PASS. Sem `terraform apply`.
- [ ] **Step 5:** Commit `feat(infra): aplicação conecta com usuário de banco sem posse das tabelas`.
