# Especificações do combinado e conferência (2b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Registrar o combinado com cada fornecedor (peso, milésimos, metal-base), conferir na chegada do lote o que veio (peso pesado, laudo) e comparar fornecedores, só para a administração.

**Architecture:** Duas tabelas novas (`model_supplier_specs` e `batch_item_specs`, o "item do lote" é só o par lote × modelo) e uma coluna anulável `products.measured_weight_g`. A avaliação (dentro/fora/sem conferência) é uma função pura de domínio, sem estado gravado. Módulo novo `backend/src/modules/specs` com casos de uso e controllers atrás de `ManageQualityPolicy`; ocorrência "Fora do combinado" reaproveita o fluxo de qualidade existente.

**Tech Stack:** NestJS, TypeORM, Postgres, Orval (clientes gerados), Next 16 (admin), vitest/jest.

**Spec:** `docs/superpowers/specs/2026-12-06-especificacoes-conferencia-design.md` (inclui a seção "Decisões pós-revisão do construtor"; é a autoridade).

## Global Constraints
- Branch `feat/institucional-catalogo-aws`; sem push, nada em `main`; commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`; não commitar `.superpowers`.
- Respostas e textos de UI em pt-BR (admin também em en); segredos nunca em arquivo.
- Acesso: ADMIN e ASSISTANT via `ManageQualityPolicy` (sujeito CASL `QualityOccurrence`); revendedora nada (403); nada de combinado/laudo/conferência em respostas de revendedora ou do site.
- Peso em gramas **por peça**, 3 casas; milésimos 1 casa; nenhum negativo; metal-base em lista fechada `BRASS`, `ZAMAC`, `COPPER`, `STEEL`, `OTHER`.
- Regras da conferência (por item): peso efetivo médio = média das peças contáveis usando `products.measured_weight_g` quando houver, senão o padrão do item; **fora** se `peso < combinado × (1 − tolerância%)` (folga 0,0005 g; exatamente na tolerância é dentro; peso maior nunca reprova); **fora** se `milésimos declarados < combinado`; **fora** se `metal declarado ≠ combinado`; critério sem dado (ou sem combinado) é "sem dado" e não reprova nem aprova; todos sem dado = "sem conferência". Peças nascidas de troca (`NOT_EXCHANGE_BORN`) ficam fora; `LOST` e `SOLD` contam.
- Cópia do combinado no lote é preguiçosa (primeiro registro do item), `UNIQUE (batch_id, model_id)` com upsert em transação; alterar o combinado cadastrado não muda lote já conferido.
- FKs de fornecedor/modelo/lote nas tabelas novas são `RESTRICT` e constam nas entidades (o drift check aceita só as 3 FKs de base); apagar fornecedor com combinado ou conferência dá 409 claro em pt.
- `OUT_OF_SPEC` entra em `QualityReason` por `ALTER TYPE ... ADD VALUE`; o `down` documenta que o valor não é removido.
- `products.unit_cost`, preços, venda e estoque não mudam. Fora de escopo: margem, comissão, preço por peso, site público, histórico de revisões, anexo de laudo.
- Migrações: timestamps depois da última de `backend/src/shared/infra/database/migrations/index.ts` no momento da execução (hoje `1789081100000`); registrar em `index.ts`.
- Mudança de contrato exige `npm run api:generate` (raiz) e `npm run api:check` limpo. Testes Postgres real: `LUXIS_PG_TEMP_DB=1 DB_PORT=5433` com banco descartável migrado (`migration:run` em `backend`, depois `npx jest --maxWorkers=1`); `migration:drift` só com as 3 FKs de base.

## Review Focus
Entradas que a spec implica e nenhuma tarefa exercita sozinha; cada linha ganha um teste na tarefa dona:
1. Item sem nada registrado nunca aparece "dentro do combinado" (T1, T4).
2. Peso exatamente na tolerância, peso maior e milésimos iguais ficam dentro (T1).
3. Mudar o combinado cadastrado depois da conferência não altera o resultado do lote (T2).
4. Duas pessoas registrando o mesmo item ao mesmo tempo geram uma só cópia (T2).
5. Revendedora e site nunca recebem combinado, laudo ou conferência, e toda rota nova tem policy (T3).
6. Abrir ocorrência por item com peças vendidas, em romaneio pendente, já reservadas ou de lote sem fornecedor ignora essas peças com motivo, sem 500 (T3).

---

### Task 1: Domínio, tabelas e avaliação da conferência

**Files:**
- Create: `backend/src/modules/specs/domain/enums/base-metal.enum.ts`, `backend/src/modules/specs/domain/services/evaluate-item-spec.ts`, `backend/src/shared/infra/persistence/typeorm/specs/{model-supplier-spec,batch-item-spec}.typeorm.entity.ts`, migração `<ts>-CreateSpecsAndConference.ts`, migração `<ts+1>-AddOutOfSpecQualityReason.ts`
- Modify: `backend/src/modules/quality/domain/enums/quality-reason.enum.ts`, `backend/src/shared/infra/persistence/typeorm/product/product.typeorm.entity.ts` (+ `measuredWeightG`), `typeorm-datasource.ts`, `seeds/seeds.module.ts`, `migrations/index.ts`
- Test: `backend/test/unit/specs/evaluate-item-spec.spec.ts`, `backend/test/integration/specs/specs-migration.spec.ts`

**Interfaces:**
- Produces: `enum BaseMetal { BRASS='BRASS', ZAMAC='ZAMAC', COPPER='COPPER', STEEL='STEEL', OTHER='OTHER' }`; `QualityReason.OUT_OF_SPEC = 'OUT_OF_SPEC'`.
- Produces: `evaluateItemSpec(input: { agreedWeightG: number | null; agreedPlatingMilesimos: number | null; agreedBaseMetal: BaseMetal | null; tolerancePct: number; effectiveAvgWeightG: number | null; declaredPlatingMilesimos: number | null; declaredBaseMetal: BaseMetal | null }): { status: 'WITHIN' | 'OUT' | 'NOT_CONFERRED'; criteria: { weight: Criterion; plating: Criterion; metal: Criterion }; weightDeviationPct: number | null }` onde `Criterion = 'OK' | 'OUT' | 'NO_DATA'`.
- Produces: tabela `model_supplier_specs(id, model_id, supplier_id, agreed_weight_g numeric(8,3) null, agreed_plating_milesimos numeric(5,1) null, agreed_base_metal enum null, weight_tolerance_pct numeric(5,2) default 5, UNIQUE(model_id,supplier_id), FKs RESTRICT)`; tabela `batch_item_specs(id, batch_id, model_id, supplier_id, agreed_* e weight_tolerance_pct (cópia), measured_avg_weight_g, declared_plating_milesimos, declared_base_metal, report_ref text, conferred_at, updated_at, UNIQUE(batch_id,model_id), FKs RESTRICT)`; `products.measured_weight_g numeric(8,3) null`.

- [ ] **Step 1: Write the failing tests** em `evaluate-item-spec.spec.ts`: sem nenhum dado registrado → `NOT_CONFERRED` (nunca `WITHIN`); peso exatamente em `combinado×(1−tol)` → `WITHIN`; peso 0,001 g abaixo da fronteira → `OUT` com `criteria.weight='OUT'`; peso maior que o combinado → `WITHIN`; milésimos iguais → `WITHIN`, menores → `OUT`; metal diferente → `OUT`; combinado ausente num critério → `NO_DATA` e o item segue só pelos demais; todos `NO_DATA` → `NOT_CONFERRED`; `weightDeviationPct` = `(efetivo − combinado)/combinado×100` arredondado a 2 casas, `null` sem os dois. Em `specs-migration.spec.ts` (Postgres real, helper `migrated-temp-db.ts`): as duas tabelas existem com as FKs e o `UNIQUE`; `OUT_OF_SPEC` é aceito pela coluna `reason` de `quality_occurrences`; `products.measured_weight_g` aceita `null`.
- [ ] **Step 2: Run to verify they fail**
  Run (em `backend`): `LUXIS_PG_TEMP_DB=1 DB_PORT=5433 NODE_ENV=test npx jest test/unit/specs test/integration/specs --maxWorkers=1` → FAIL (módulos e tabelas inexistentes).
- [ ] **Step 3: Implement** a função pura (sem I/O, constantes nomeadas para a folga `0.0005`), as entidades, as duas migrações (a do `ALTER TYPE` fora de transação como as migrações de enum existentes, `down` documentado) e o registro em `index.ts`/datasource/`seeds.module.ts`.
- [ ] **Step 4: Run to verify they pass**, mais `npm run migration:drift` (só as 3 FKs de base) e `npx tsc --noEmit` no backend.
- [ ] **Step 5: Commit** `feat(especificacoes): tabelas, enums e avaliação da conferência`

### Task 2: Combinado por modelo e fornecedor, conferência do item e peso por peça

**Files:**
- Create: `backend/src/modules/specs/application/use-cases/{upsert-model-supplier-spec,delete-model-supplier-spec,list-model-supplier-specs,get-batch-item-specs,upsert-batch-item-spec,set-product-measured-weight}.use-case.ts`, `domain/repositories/*.ts`, `application/dto/*.ts`, `presentation/{model-supplier-spec,batch-item-spec}.controller.ts`, `specs.module.ts`, repositórios TypeORM em `shared/infra/persistence/typeorm/specs/`
- Modify: `backend/src/app.module.ts`, `delete-supplier.use-case.ts` (409 com combinado/conferência), `delete-batch.use-case.ts` (409 com conferência registrada), DTO de peça do admin (expor `measuredWeightG`)
- Test: `backend/test/integration/specs/{model-supplier-spec,batch-item-spec,concurrency}.spec.ts`, `backend/test/unit/specs/specs-policy.spec.ts`

**Interfaces:**
- Consumes (T1): `evaluateItemSpec`, entidades, `BaseMetal`.
- Produces (rotas, todas com `@CheckPolicies(new ManageQualityPolicy())`, `JwtAuthGuard` + `PoliciesGuard`):
  - `GET /specs/models/:modelId/suppliers` → `ModelSupplierSpecDto[]`; `PUT /specs/models/:modelId/suppliers/:supplierId` body `{ agreedWeightG?, agreedPlatingMilesimos?, agreedBaseMetal?, weightTolerancePct? }` → `ModelSupplierSpecDto`; `DELETE` mesma rota.
  - `GET /specs/batches/:batchId/items` → `BatchItemSpecDto[]` (um por modelo do lote: `modelId, modelName, pieceCount, agreed*, tolerancePct, measuredAvgWeightG, declaredPlatingMilesimos, declaredBaseMetal, reportRef, conferredAt, effectiveAvgWeightG, evaluation: { status, criteria, weightDeviationPct }`).
  - `PUT /specs/batches/:batchId/items/:modelId` body `{ agreed*?, weightTolerancePct?, measuredAvgWeightG?, declaredPlatingMilesimos?, declaredBaseMetal?, reportRef? }` → `BatchItemSpecDto` (cria a cópia do combinado vigente do par (modelo, fornecedor do lote) na primeira gravação).
  - `PUT /specs/products/:productId/measured-weight` body `{ measuredWeightG: number | null }` (`null` remove o peso próprio).
  - `ModelSupplierSpecDto { id, modelId, supplierId, supplierName, agreedWeightG, agreedPlatingMilesimos, agreedBaseMetal, weightTolerancePct }`.

- [ ] **Step 1: Write the failing tests** (Postgres real): upsert/lista/remoção do combinado; validação (negativo → 422, metal fora da lista → 400/422, tolerância 0–100); `PUT` do item cria a cópia com o combinado vigente e uma segunda chamada atualiza a mesma linha; **mudar `model_supplier_specs` depois não altera `agreed_*` nem a `evaluation` do item já copiado** (Review Focus 3); peso por peça muda `effectiveAvgWeightG` (média das peças contáveis, troca excluída, `LOST`/`SOLD` contam) e `null` volta ao padrão; item sem registro algum devolve `NOT_CONFERRED` (Review Focus 1); lote sem fornecedor existente → 422; **duas chamadas simultâneas** a `PUT` do mesmo item resultam em uma única linha (Review Focus 4); apagar fornecedor com combinado ou conferência → 409 pt; apagar lote conferido → 409; unitário: toda rota dos dois controllers tem `ManageQualityPolicy` e a revendedora não passa (403).
- [ ] **Step 2: Run to verify they fail** (`npx jest test/integration/specs test/unit/specs --maxWorkers=1` com o ambiente do Step 2 da T1).
- [ ] **Step 3: Implement** casos de uso e controllers seguindo `quality-occurrence.controller.ts`; o `PUT` do item faz o upsert em transação (`INSERT ... ON CONFLICT (batch_id, model_id) DO UPDATE`); peso efetivo e contagem calculados em uma consulta agregada por item (sem N+1), excluindo `NOT_EXCHANGE_BORN`; mensagens de erro em pt.
- [ ] **Step 4: Run to verify they pass**, `tsc`, `biome`.
- [ ] **Step 5: Commit** `feat(especificacoes): combinado por fornecedor e conferência do item do lote`

### Task 3: Ocorrência "fora do combinado", comparação de fornecedores e acesso

**Files:**
- Create: `backend/src/modules/specs/application/use-cases/{open-out-of-spec-occurrences,get-model-supplier-comparison}.use-case.ts`, `presentation/specs-comparison.controller.ts`, repositório de consulta em `shared/infra/persistence/typeorm/specs/`
- Modify: `get-supplier-quality-summary.use-case.ts` e `SupplierQualityDto` (colunas `itemsConferred`, `itemsOutOfSpec`, `avgWeightDeviationPct: number | null`) e o repositório de resumo
- Test: `backend/test/integration/specs/{out-of-spec,comparison}.spec.ts`, `backend/test/integration/specs/specs-leak.spec.ts`

**Interfaces:**
- Consumes (T1–T2): `evaluateItemSpec`, `BatchItemSpecDto`, `openQualityOccurrence` (caso de uso existente da parte 2).
- Produces: `POST /specs/batches/:batchId/items/:modelId/occurrences` body `{ note?: string }` → `{ opened: QualityOccurrenceDto[]; skipped: { productId: string; serialNumber: string; reason: 'NOT_IN_STOCK' | 'IN_PENDING_SHIPMENT' | 'IN_PENDING_SALE' | 'ALREADY_OPEN' | 'NO_SUPPLIER' }[] }` (motivo da ocorrência `OUT_OF_SPEC`, origem existente `ARRIVAL`; uma transação por peça; erro em uma peça nunca derruba as outras; item que não está fora do combinado → 409 "o item está dentro do combinado ou sem conferência").
- Produces: `GET /specs/models/:modelId/comparison` → `ModelSupplierComparisonDto[]` `{ supplierId, supplierName, agreedWeightG, agreedPlatingMilesimos, agreedBaseMetal, avgMeasuredWeightG: number | null, weightDeviationPct: number | null, itemsConferred, itemsOutOfSpec, outOfSpecOccurrences }` (média ponderada pela quantidade de peças contáveis, só itens conferidos).

- [ ] **Step 1: Write the failing tests**: item fora → abre ocorrência `OUT_OF_SPEC` só nas peças `IN_STOCK`, as demais voltam em `skipped` com o motivo certo (vendida, em romaneio pendente, já com ocorrência aberta, lote com fornecedor apagado) e **sem 500** (Review Focus 6); item dentro ou sem conferência → 409; resumo por fornecedor: `itemsConferred`, `itemsOutOfSpec`, `avgWeightDeviationPct` ponderado contra um conjunto conhecido com dois fornecedores no mesmo modelo, e fornecedor sem conferência com `null`; comparação por modelo idem; **vazamento** (Review Focus 5): nenhuma resposta das rotas de revendedora, estoque, venda, romaneio, devolução e catálogo público contém `agreedWeightG`, `declaredPlatingMilesimos`, `reportRef` nem `evaluation` (percorrer o OpenAPI como em `quality-leak.spec.ts` e serializar o catálogo real), e toda rota de `/specs` tem a policy (teste que itera os controllers do módulo).
- [ ] **Step 2: Run to verify they fail**
- [ ] **Step 3: Implement** reaproveitando as travas e a ordem de locks do módulo de qualidade (`remessa → ocorrência → peça`; aqui só ocorrência → peça); a lista de motivos de "ignorada" vem de uma consulta única; estender o resumo existente sem duplicar a regra de avaliação (chamar `evaluateItemSpec`).
- [ ] **Step 4: Run** a suíte do backend completa (banco descartável migrado), `tsc`, `biome`, depois `npm run api:generate` na raiz e, **após commitar**, `npm run api:check` limpo (frontend e site compilam: `npx tsc --noEmit` nos dois).
- [ ] **Step 5: Commit** `feat(especificacoes): ocorrência fora do combinado, comparação de fornecedores e acesso`

### Task 4: Frontend — combinado, conferência e comparação

**Files:**
- Create: `frontend/src/components/specs/{model-supplier-specs,batch-item-specs,batch-item-spec-dialog,piece-weight-dialog,out-of-spec-dialog,model-comparison}.tsx`, `frontend/src/hooks/use-specs.ts`, `frontend/src/lib/specs.ts` (parse/format e rótulos; reaproveitar `parseMoneyDetailed` para números pt-BR com limite de casas)
- Modify: detalhe do modelo (seção "Combinado por fornecedor" e "Comparar fornecedores"), detalhe do lote (seção "Conferência da chegada"), `components/quality/supplier-summary.tsx` (3 colunas novas), rótulos de motivo `OUT_OF_SPEC` em `messages/{pt,en}.json` e nos diálogos de qualidade, `lib/permissions.ts` (`specs` só `ADMIN`/`ASSISTANT`), `mocks/handlers.ts`
- Test: `frontend/src/components/specs/*.test.tsx`, `frontend/src/lib/specs.test.ts`, `frontend/src/lib/permissions.test.ts`

**Interfaces:**
- Consumes (T2–T3): clientes gerados `specs` e os DTOs acima.
- Produces: hooks `useModelSupplierSpecs(modelId)`, `useUpsertModelSupplierSpec()`, `useBatchItemSpecs(batchId)`, `useUpsertBatchItemSpec()`, `useSetProductMeasuredWeight()`, `useOpenOutOfSpecOccurrences()`, `useModelComparison(modelId)`; toda mutação invalida `specs`, `quality`, `products`, `inventory` e `batches`.

- [ ] **Step 1: Write the failing tests**: item sem registro mostra "Sem conferência", nunca "Dentro do combinado" (Review Focus 1); badge e motivos por critério (peso/banho/metal) e "sem dado"; formulário valida negativos, mais de 3 casas no peso, mais de 1 casa nos milésimos, tolerância de 0 a 100, aceita "1.250,5" e "1250.5"; editar a cópia de um item já conferido pede confirmação; peso por peça com `null` remove; "Abrir ocorrência" mostra, na resposta, quantas peças foram abertas e quais foram ignoradas e por quê; a revendedora não vê as seções nem chama as APIs; rótulos pt/en de `OUT_OF_SPEC` e das colunas novas sem chave faltando.
- [ ] **Step 2: Run to verify they fail** (`npm test -w frontend -- specs`).
- [ ] **Step 3: Implement** no padrão das telas existentes (DataTable e painéis de detalhe; diálogos que só fecham no sucesso e mantêm o digitado no erro; estados vazios e de erro como nas demais). As seções entram nos detalhes existentes de modelo e de lote; não criar item de menu novo.
- [ ] **Step 4: Run** suíte do frontend, `tsc`, `biome`, `npm run build -w frontend`; conferir no Chrome o detalhe do lote, o do modelo e a aba Fornecedores (desktop e 390 px) e dizer no relatório se não for possível.
- [ ] **Step 5: Commit** `feat(admin): combinado, conferência da chegada e comparação de fornecedores`

### Task 5: Seeds, tour/Ajuda, verificação e documentação

**Files:**
- Modify: `seeds/main.seed.ts` ou novo `seeds/specs.seed.ts` (registrado como os demais), tour e Ajuda do frontend, `docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.RELATORIO.md`
- Test: `backend/test/integration/specs/seed.spec.ts`

**Interfaces:**
- Consumes (T1–T4): casos de uso de combinado e conferência.

- [ ] **Step 1: Write the failing tests** do seed: existem itens `WITHIN`, `OUT` (com cada motivo) e `NOT_CONFERRED`; o mesmo modelo com dois fornecedores de combinado diferente; ao menos uma peça com peso próprio; ao menos uma ocorrência `OUT_OF_SPEC`; o catálogo gerado continua sem peça de estado novo e sem dado de especificação.
- [ ] **Step 2: Run to verify they fail**
- [ ] **Step 3: Implement** o seed só pelos casos de uso (data ajustada por SQL apenas quando necessário), idempotente ou com guarda clara como o `seedQuality`; passos do tour e itens da Ajuda explicando combinado, laudo, tolerância, "fora do combinado" e comparação.
- [ ] **Step 4: Verificação ponta a ponta:** `npm run dev:reset`; migração sobre um dump do dev anterior à 2b (contagem de peças igual, nenhum estado alterado); fluxo por HTTP (combinar, registrar a chegada do lote com peso e laudo, peso por peça, abrir ocorrência fora do combinado, comparação por modelo e resumo por fornecedor); rotas novas com revendedora → 403; `api:check`, `tsc` nos três pacotes, `biome` e suítes completas (backend com `--maxWorkers=1`, frontend, site) verdes; Chrome nas telas novas, ou registrar que não foi possível.
- [ ] **Step 5: Commit** `feat(especificacoes): seeds, tour e Ajuda da parte 2b` e, depois de atualizar o RELATORIO com a seção "Especificações do combinado e conferência — parte 2b (2026-12-06)", `docs: especificações e conferência`

## Autorrevisão
- **Cobertura da spec:** objetivos 1–2 (T1, T2), 3 (T2), 4 (T1, T2, T4), 5 (T3, T4), 6 (T3, T4). Anti-objetivos: dentro sem dado (T1, T2, T4), combinado alterando lote antigo (T2), vazamento (T3), falso fora por arredondamento ou peso maior (T1). Não-objetivos respeitados (sem margem, comissão, preço automático, site).
- **Consistência de tipos:** `evaluateItemSpec` (T1) usado em T2 e T3; `BatchItemSpecDto` (T2) em T3 e T4; `SupplierQualityDto` estendido (T3) em T4.
- **Deixado ao construtor:** precisões já pinadas nas migrações (`numeric(8,3)`, `numeric(5,1)`, `numeric(5,2)`); organização interna dos repositórios; onde exatamente entram as seções nos detalhes de modelo e lote.
