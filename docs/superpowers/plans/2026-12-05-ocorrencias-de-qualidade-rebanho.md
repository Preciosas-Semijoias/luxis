# Ocorrências de qualidade e rebanho (parte 2) — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Passos usam checkbox (`- [ ]`).

**Goal:** Registrar problemas de qualidade por peça (avaria, escurecimento, tom), enviá-las em remessas ao fornecedor, conferir peça a peça o que voltou (rebanho, troca, reembolso, perda) e mostrar custo e pendências por fornecedor, tirando a peça do estoque vendável enquanto durar.

**Architecture:** Módulo novo `quality` (backend) com três tabelas: `quality_occurrences` (o problema e seu desfecho), `supplier_dispatches` (remessa a um fornecedor) e `supplier_dispatch_items` (peça numa remessa, com `sent_at`/`returned_at`). `ProductStatus` ganha `QUARANTINE`, `AT_SUPPLIER` e `LOST`; como quase todas as consultas existentes filtram por `IN_STOCK`/`ASSIGNED`/`SOLD` de forma positiva, os estados novos ficam fora delas, e testes de caracterização provam isso. Telas novas no admin (ADMIN e ASSISTANT).

**Tech Stack:** NestJS, TypeORM, Postgres (enum `products_status_enum`), CASL, Orval/OpenAPI (`npm run api:generate`), Next (admin 3001), Jest/Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-ocorrencias-de-qualidade-rebanho-design.md`

## Global Constraints
- `ProductStatus` ganha exatamente: `QUARANTINE`, `AT_SUPPLIER`, `LOST`. Nenhum deles entra em `CATALOG_AVAILABLE_STATUSES` nem em qualquer conjunto de "estoque", "disponível", "romaneio" ou "venda".
- Só peças `IN_STOCK` podem ser reservadas. `ASSIGNED` volta antes pela devolução existente; `SOLD` fica fora deste desenho; peça já em `QUARANTINE`/`AT_SUPPLIER`/`LOST` não reserva de novo.
- Desfechos: `REBATHED`, `EXCHANGED`, `REFUNDED`, `UNRESOLVED_LOSS`. Motivos: `DAMAGE`, `TARNISH`, `TONE_MISMATCH`, `OTHER` (com texto livre). Origens: `ARRIVAL`, `LATER`. Estados da ocorrência: `OPEN`, `CLOSED`, `CANCELLED`. Estados da remessa: `OPEN`, `SENT`, `CLOSED`.
- **Custo com o fornecedor por ocorrência (tabela fechada):** `REBATHED` = `rebath_cost` (padrão 0); `EXCHANGED` = 0; `REFUNDED` = `unit_cost − refund_amount` (`refund_amount` ≤ `unit_cost`); `UNRESOLVED_LOSS` = `unit_cost`; pendente (`OPEN`) e `CANCELLED` = 0. Custo por peça nas telas novas = `unit_cost + soma dos custos com o fornecedor das suas ocorrências`. `products.unit_cost` nunca é alterado.
- Troca: original vai a `LOST` sem contar como perda (custo 0); nasce peça nova `IN_STOCK`, mesmo modelo, mesmo `unit_cost`, `sale_price` da original e **mesmo lote**; ligada por `exchange_product_id`. Totais de compra do lote não mudam.
- No máximo **uma** ocorrência `OPEN` por peça (índice único parcial). Uma remessa é de **um** fornecedor (o do lote de cada peça). Dias das pendências contam do **primeiro** `sent_at` da ocorrência e não reiniciam; atrasada = mais de **30** dias (constante nomeada `SUPPLIER_OVERDUE_DAYS = 30`).
- Acesso: `ADMIN` e `ASSISTANT` em tudo. Revendedora: nada (403). Custos de ocorrência nunca em respostas de revendedora nem no site.
- Tabelas, FKs e índices novos entram nas entidades, em `typeorm-datasource.ts` e `seeds/seeds.module.ts` (drift check aceita só as 3 FKs de linha de base). Migração nova com timestamp > `1789080800000`, registrada em `migrations/index.ts`. `ALTER TYPE ... ADD VALUE` não pode ser usado na mesma transação em que o valor é consumido: a migração só adiciona os valores.
- Testes com Postgres real: `LUXIS_PG_TEMP_DB=1 DB_PORT=5433` (helper `backend/test/integration/helpers/migrated-temp-db.ts`) e `--maxWorkers=1`. Suíte completa do backend: `LUXIS_PG_TEST_DB=<banco migrado> DB_HOST=localhost`. Commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Sem colunas da parte 2b (peso, milésimos, metal-base), sem margem/comissão, sem alterar KPIs existentes.

## Review Focus
1. Reservar peça `ASSIGNED`, `SOLD`, já reservada ou inexistente → recusar com erro claro (409/422), sem mudar nada.
2. Remessa com peças de dois fornecedores → recusar; remessa vazia não pode ser enviada.
3. Remessa de 10, voltam 7 e 3 ficam pendentes: fechar não perde as 3 (seguem `AT_SUPPLIER` com os dias do primeiro envio, numa remessa nova ou reaberta); reenviar não reinicia o relógio.
4. Troca não gera perda em dobro nem altera os totais de compra do lote; reembolso total dá custo 0; reembolso maior que o custo é recusado.
5. Duas pessoas abrindo ocorrência da mesma peça ao mesmo tempo → uma só nasce (409 na outra); cancelar uma ocorrência devolve a peça a `IN_STOCK`.
6. Estados novos em listas e telas existentes (tabela de peças, filtros, KPIs, dashboard "atenção") → rótulo legível e nenhuma contagem de estoque muda.

## Estrutura de arquivos
- Criar `backend/src/modules/quality/` com `domain/enums/*.ts`, `domain/entities`, `domain/repositories`, `domain/services/occurrence-cost.ts`, `application/use-cases/*.ts`, `application/dtos/*.ts`, `presentation/{quality-occurrence,supplier-dispatch,supplier-quality}.controller.ts`, `quality.module.ts`.
- Criar `backend/src/shared/infra/persistence/typeorm/quality/{quality-occurrence,supplier-dispatch,supplier-dispatch-item}.typeorm.entity.ts` e repositórios TypeORM.
- Criar `backend/src/shared/infra/database/migrations/1789080900000-CreateQualityOccurrences.ts`.
- Criar `backend/src/shared/infra/auth/policies/quality/manage-quality.policy.ts` e regra CASL em `shared/infra/auth/casl/rules/quality.rules.ts`.
- Modificar: `product-status.enum.ts`, `migrations/index.ts`, `typeorm-datasource.ts`, `seeds/seeds.module.ts`, `app.module.ts` (registrar módulo), seeds (`main.seed.ts`, `bulk.seed.ts`), `CASL_RULE_BUILDERS`.
- Frontend: `frontend/src/components/quality/*` (lista de ocorrências, remessas, pendências por fornecedor, diálogos), `frontend/src/app/[locale]/home/quality/page.tsx`, hooks `frontend/src/hooks/use-quality.ts`, rótulos de status em `messages/{pt,en}.json`, tabela e filtros de peças, menu lateral, tour e Ajuda, `frontend/src/mocks/handlers.ts`.

---

### Task 1: Estados novos da peça, tabelas e testes de caracterização

**Files:** Modify `product-status.enum.ts`, `migrations/index.ts`, `typeorm-datasource.ts`, `seeds.module.ts`; Create a migração, as 3 entidades e os enums do módulo; Test `backend/test/integration/quality/schema.spec.ts`, `backend/test/unit/quality/status-isolation.spec.ts`.

**Interfaces:**
- Produces: `ProductStatus.{QUARANTINE,AT_SUPPLIER,LOST}`; enums `QualityReason`, `QualityOrigin`, `OccurrenceStatus`, `QualityOutcome`, `DispatchStatus` (valores acima, strings iguais aos nomes); tabelas `quality_occurrences(id uuid PK, product_id uuid FK products RESTRICT, reason, reason_note varchar null, origin, return_id uuid null FK returns SET NULL, status, outcome null, rebath_cost numeric(10,2) default 0, refund_amount numeric(10,2) null, exchange_product_id uuid null FK products SET NULL, opened_by uuid, opened_at timestamp default now(), closed_at timestamp null)` com índice único parcial `UQ_quality_occurrences_open_product (product_id) WHERE status='OPEN'`; `supplier_dispatches(id, supplier_id FK suppliers RESTRICT, status, notes null, created_by uuid, created_at, sent_at null, closed_at null)`; `supplier_dispatch_items(id, dispatch_id FK CASCADE, occurrence_id FK RESTRICT, sent_at null, returned_at null)` com único `(dispatch_id, occurrence_id)`.

- [ ] **Step 1:** Teste de isolamento (unidade): com `LOST`, `QUARANTINE` e `AT_SUPPLIER`, `CATALOG_AVAILABLE_STATUSES` não os contém; a lista de valores do enum é exatamente `[IN_STOCK, ASSIGNED, SOLD, QUARANTINE, AT_SUPPLIER, LOST]`. Teste de integração: migra até a nova migração, insere peça em cada novo estado e confirma que `INSERT` é aceito; o índice parcial recusa duas ocorrências `OPEN` da mesma peça e aceita uma `OPEN` mais uma `CLOSED`; remover remessa apaga os itens; os FKs recusam peça inexistente.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar enum, migração (`ALTER TYPE "products_status_enum" ADD VALUE IF NOT EXISTS ...` fora de uso na mesma transação; criação das tabelas e tipos enum), entidades, registro nas listas do datasource e do módulo de seeds.
- [ ] **Step 4:** Levantar **todos** os usos de `ProductStatus` e de `'IN_STOCK'|'ASSIGNED'|'SOLD'` em `backend/src` (`grep -rn`) e registrar no teste de isolamento uma asserção por consulta que define "disponível/estoque" (venda `get-available-products-to-sell`, romaneio `create-shipment`, catálogo, KPIs de admin e revendedora, estoque ocioso, `delete-batch`, `update-return-status`): cada uma, com uma peça em cada estado novo, não a conta. Corrigir qualquer ponto que use lógica negativa (`!== SOLD`, `<>`, `NOT IN`) e conte os novos estados.
- [ ] **Step 5:** Rodar `npm run migration:drift` num banco migrado (só as 3 FKs de base) e a suíte do backend. Expected: tudo verde.
- [ ] **Step 6:** Commit `feat(qualidade): estados da peça, tabelas de ocorrência e remessa`.

### Task 2: Ocorrências — reservar, cancelar, custo

**Files:** Create `domain/services/occurrence-cost.ts`, use cases `open-quality-occurrence`, `cancel-quality-occurrence`, `list-quality-occurrences`, DTOs, repositório e `quality.module.ts` (registrar em `app.module.ts`); Test `backend/test/unit/quality/occurrence-cost.spec.ts`, `backend/test/integration/quality/occurrences.spec.ts`.

**Interfaces:**
- Produces: `occurrenceCost(input: { outcome: QualityOutcome | null; status: OccurrenceStatus; unitCost: number; rebathCost: number; refundAmount: number | null }): number` conforme a tabela fechada; `OpenQualityOccurrenceUseCase.execute(dto: { productId: string; reason: QualityReason; reasonNote?: string; origin: QualityOrigin; returnId?: string }, userId: string): Promise<QualityOccurrenceDto>` (peça vai a `QUARANTINE`; só `IN_STOCK`); `CancelQualityOccurrenceUseCase.execute(id: string): Promise<void>` (só `OPEN` e peça em `QUARANTINE`; volta a `IN_STOCK`, `status=CANCELLED`); endpoints `POST /quality/occurrences`, `POST /quality/occurrences/:id/cancel`, `GET /quality/occurrences?status=&supplierId=` (lista com produto, modelo, lote, fornecedor, custo derivado; `ADMIN`/`ASSISTANT`); `QualityOccurrenceDto { id, productId, serialNumber, modelName, supplierId, supplierName, reason, reasonNote, origin, status, outcome, rebathCost, refundAmount, unitCost, supplierCost, openedAt, closedAt, daysAtSupplier }`.

- [ ] **Step 1:** Testes de unidade de `occurrenceCost` com os números da tabela (rebanho com e sem custo; troca 0; reembolso total 0 e parcial; perda = custo; pendente e cancelada 0). Testes de integração: abrir muda a peça para `QUARANTINE` e cria `OPEN`; recusa `ASSIGNED`, `SOLD`, já reservada e inexistente (Review Focus 1); abertura simultânea da mesma peça dá uma só (Review Focus 5); cancelar devolve `IN_STOCK`; cancelar ocorrência não `OPEN` é recusado; `returnId` opcional é aceito.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar; a abertura e a mudança de estado da peça na **mesma transação**; violação do índice parcial vira `ConflictException`.
- [ ] **Step 4:** Rodar os testes → PASSA. Suíte do backend verde.
- [ ] **Step 5:** Commit `feat(qualidade): abrir e cancelar ocorrências de qualidade`.

### Task 3: Remessas ao fornecedor e conferência peça a peça

**Files:** Create use cases `create-supplier-dispatch`, `add-occurrences-to-dispatch`, `send-supplier-dispatch`, `resolve-dispatch-item`, `close-supplier-dispatch`, `discard-quality-occurrence` (perda direta sem remessa), repositório, `supplier-dispatch.controller.ts`; Test `backend/test/integration/quality/dispatches.spec.ts`.

**Interfaces:**
- Consumes: `occurrenceCost` e `QualityOccurrenceDto` (Task 2).
- Produces: `POST /quality/dispatches` (`{ supplierId, notes? }`), `POST /quality/dispatches/:id/occurrences` (`{ occurrenceIds: string[] }`, só `OPEN` com peça `QUARANTINE` do mesmo fornecedor, remessa `OPEN`), `POST /quality/dispatches/:id/send` (remessa `OPEN` e não vazia; itens ganham `sent_at`, peças vão a `AT_SUPPLIER`), `POST /quality/dispatch-items/:id/resolve` (`{ outcome: QualityOutcome; rebathCost?: number; refundAmount?: number }`), `POST /quality/dispatches/:id/close`, `POST /quality/occurrences/:id/discard` (perda direta: `UNRESOLVED_LOSS`, peça `LOST`), `GET /quality/dispatches`, `GET /quality/dispatches/:id`. Resolver: `REBATHED` → peça `IN_STOCK`; `EXCHANGED` → original `LOST`, nova peça `IN_STOCK` (mesmo modelo, lote, `unit_cost`, `sale_price`), `exchange_product_id` preenchido; `REFUNDED` → `refundAmount` obrigatório e ≤ `unit_cost`, peça `LOST`; `UNRESOLVED_LOSS` → peça `LOST`. Resolver fecha a ocorrência (`CLOSED`, `closed_at`) e marca `returned_at`. `close`: itens sem desfecho ficam pendentes: a remessa vai a `CLOSED` e as ocorrências continuam `OPEN` com peça `AT_SUPPLIER`, prontas para entrar em outra remessa (que **mantém o primeiro `sent_at`** para a contagem de dias; o novo item guarda o seu próprio `sent_at`, e `daysAtSupplier` usa o menor `sent_at` da ocorrência).

- [ ] **Step 1:** Testes: criar e montar remessa; recusa de peças de dois fornecedores e de ocorrência não `OPEN`/peça fora de `QUARANTINE` (Review Focus 2); enviar vazia é recusado; fluxo de 10 enviadas, 7 `REBATHED` e fechar com 3 pendentes (peças seguem `AT_SUPPLIER`, ocorrências `OPEN`, remessa `CLOSED`) e reenviar as 3 numa remessa nova mantém os dias do primeiro envio (Review Focus 3); troca cria a peça nova correta e **não altera** a contagem e o custo total do lote nos totais de compra (Review Focus 4); reembolso total custo 0, reembolso > custo recusado; perda direta; resolver o mesmo item duas vezes é recusado; tudo transacional (falha no meio não deixa estado parcial).
- [ ] **Step 2:** Rodar → FALHA. **Step 3:** Implementar, com máquina de estados validada nos use cases e uma transação por comando. **Step 4:** Rodar → PASSA, suíte verde.
- [ ] **Step 5:** Conferir como o lote calcula quantidade e custo total (`batch` queries/DTOs): se derivados das peças, excluir as peças nascidas de troca (marcar por `exchange_product_id` em alguma ocorrência) desses totais e testar.
- [ ] **Step 6:** Commit `feat(qualidade): remessas ao fornecedor com conferência peça a peça`.

### Task 4: Visão por fornecedor, acesso e vazamento

**Files:** Create `get-supplier-quality-summary.use-case.ts`, `supplier-quality.controller.ts`, `manage-quality.policy.ts`, `quality.rules.ts`; Test `backend/test/integration/quality/supplier-summary.spec.ts`, `backend/test/unit/quality/quality-policy.spec.ts`, `backend/test/unit/quality/quality-leak.spec.ts`.

**Interfaces:**
- Consumes: `occurrenceCost`.
- Produces: `GET /quality/suppliers` → `SupplierQualityDto[]` `{ supplierId, supplierName, occurrences, openCount, overdueCount, rebathedCount, exchangedCount, refundedCount, lostCount, averageDaysToResolve: number | null, totalCost: number }`; `ManageQualityPolicy` (`ability.can(Actions.Update, ProductModel)` não serve aqui: criar sujeito CASL `QualityOccurrence` com `manage` para `ADMIN` e `ASSISTANT` e nada para `RESELLER`); todos os controllers do módulo usam `@CheckPolicies(new ManageQualityPolicy())`.

- [ ] **Step 1:** Testes: o resumo bate com um conjunto conhecido (custos pela tabela fechada, atrasadas > 30 dias, demora média entre o primeiro envio e o desfecho); policy: ADMIN e ASSISTANT sim, RESELLER não; vazamento: respostas das rotas de revendedora (`/user/products` e as de estoque, venda, romaneio e devolução) e do catálogo público nunca contêm `rebathCost`, `refundAmount`, `supplierCost` ou ocorrências; peça `QUARANTINE`/`AT_SUPPLIER`/`LOST` não aparece nessas listas.
- [ ] **Step 2:** Rodar → FALHA. **Step 3:** Implementar com uma consulta agregada. **Step 4:** Rodar → PASSA; `npm run api:generate` na raiz e conferir o diff dos clientes gerados; suíte verde.
- [ ] **Step 5:** Commit `feat(qualidade): visão por fornecedor e controle de acesso`.

### Task 5: Frontend — estados da peça e tela de Qualidade

**Files:** Create `frontend/src/components/quality/{quality-page,occurrences-table,dispatch-dialog,resolve-item-dialog,supplier-summary,open-occurrence-dialog}.tsx`, `frontend/src/hooks/use-quality.ts`, `frontend/src/app/[locale]/home/quality/page.tsx`; Modify rótulos de status (`messages/{pt,en}.json`, `products-table.tsx`, `product-dialog.tsx`, `products-query.ts`, `attention.ts`, `metrics.ts`, `user-products-dialog.tsx`), menu lateral, `lib/permissions.ts` (`quality` só `ADMIN`/`ASSISTANT`), `mocks/handlers.ts`; Test `frontend/src/components/quality/*.test.tsx`, `frontend/src/lib/permissions.test.ts`.

**Interfaces:** Consumes os endpoints e DTOs gerados (Task 4). Entrega: abas **Ocorrências**, **Remessas** e **Fornecedores**; abrir ocorrência a partir da peça (tabela de peças) e do lote; montar e enviar remessa; conferir peça a peça (rebanhada, trocada, reembolsada, sem resolução) com campos de custo e reembolso; pendências com dias e selo "atrasada"; custos só para quem tem permissão (a revendedora nem vê o item de menu).

- [ ] **Step 1:** Testes: rótulos pt/en para os 3 estados novos em tabela, filtro e dialog de peça (Review Focus 6, sem texto cru nem erro); formatação de dias e "atrasada" (> 30); resolver exige `refundAmount` para reembolso e recusa valor maior que o custo (validação no formulário); a revendedora não vê o item de menu nem chama as APIs; peça em reserva não aparece como selecionável em seletores de venda e romaneio.
- [ ] **Step 2:** Rodar `npm test -w frontend -- quality` → FALHA. **Step 3:** Implementar seguindo o padrão das telas de romaneio e devolução (DataTable, painel de detalhe, diálogos). **Step 4:** Rodar suíte do frontend, `tsc` e `biome` → verdes.
- [ ] **Step 5:** Commit `feat(admin): tela de Qualidade com ocorrências, remessas e visão por fornecedor`.

### Task 6: Seeds, tour/Ajuda, verificação e documentação

**Files:** Modify `seeds/main.seed.ts`, `bulk.seed.ts` (ocorrências em todos os estados e desfechos, remessa atrasada, remessa com rebanho parcial), tour e Ajuda do frontend, `docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.RELATORIO.md`, `docs/DEVELOPMENT.md` se citar status; Test specs dos seeds.

- [ ] **Step 1:** Testes dos seeds: existe ao menos uma ocorrência por estado (`OPEN`, `CLOSED`, `CANCELLED`) e por desfecho; ao menos uma remessa `SENT` com mais de 30 dias e uma `CLOSED` com pendentes; nenhuma peça em estado novo aparece no catálogo gerado.
- [ ] **Step 2:** Rodar → FALHA. **Step 3:** Implementar os seeds (só via casos de uso, como os demais). **Step 4:** Rodar os specs → PASSA.
- [ ] **Step 5:** Passos do tour e itens da Ajuda explicando reserva, remessa, desfechos e o custo de cada um.
- [ ] **Step 6:** Verificação ponta a ponta: `npm run dev:reset`; migração sobre um dump do banco de dev anterior à parte 2 (contagem de peças igual, nenhum estado antigo alterado); fluxo completo por HTTP (reservar, montar, enviar, receber 7 de 10, fechar, reenviar pendentes, resumo por fornecedor com a tabela de custos); `GET /quality/*` com revendedora → 403; `npm run api:check`, `tsc`, `biome` e suítes completas (backend com `--maxWorkers=1`, frontend, site) verdes; conferência no Chrome da tela de Qualidade e da tabela de peças com os rótulos novos.
- [ ] **Step 7:** Atualizar o RELATORIO com a seção "Ocorrências de qualidade e rebanho (parte 2)" e commit `docs: ocorrências de qualidade e rebanho`.

## Autorrevisão
- **Cobertura da spec:** objetivos 1 (Task 2), 2 (Task 3), 3 (Task 1 e testes de isolamento), 4 (Task 3), 5 (Tasks 2–4), 6 (Task 4 e 5). Não-objetivos respeitados (sem desconto, sem 2b, sem margem/comissão, sem tocar `unit_cost`). Anti-objetivos: vendável (Tasks 1 e 4), peça sumir (Task 3), fechar sem rastro (Task 3), vazamento (Task 4), quebrar KPIs (Task 1).
- **Consistência de tipos:** enums e `occurrenceCost` (Tasks 1–2) usados em 3–4; `QualityOccurrenceDto` (Task 2) usado em 3 e 5; `SupplierQualityDto` (Task 4) usado em 5.
- **Pontos deixados ao construtor com orientação:** nome da entidade "remessa" (`SupplierDispatch`, para não colidir com `Shipment`); mecanismo de pendência ao fechar (remessa `CLOSED` e ocorrência segue `OPEN`, reenvio em remessa nova).
- **Fora de escopo:** parte 2b (peso, milésimos, metal-base), margem, comissão, desconto no pagamento, peça `SOLD`.
