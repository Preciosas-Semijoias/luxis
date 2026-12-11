# Modelos com preços agrupados (parte 1) — Plano de implementação

> **Para agentes:** SUB-SKILL OBRIGATÓRIA: usar superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Passos usam checkbox (`- [ ]`).

**Goal:** Um único modelo por (nome, categoria), com os preços derivados das peças exibidos como faixa e detalhe, sem perder peça, lead ou foto.

**Architecture:** Migração transacional une duplicados e cria índice único sobre chave normalizada + categoria; a criação de lote passa a achar-ou-criar de forma segura contra concorrência; um endpoint novo (ADMIN/ASSISTANT, sem custo) entrega a faixa e o detalhe por preço; o frontend lista um modelo por linha e o site resolve slugs antigos.

**Tech Stack:** NestJS, TypeORM, Postgres, CASL, Orval/OpenAPI (`npm run api:generate`), Next (admin 3001, site 3002), Jest/Vitest.

**Spec:** `docs/superpowers/specs/2026-12-05-modelos-precos-agrupados-design.md`

## Global Constraints
- Identidade = nome normalizado (minúsculas, sem acentos, espaços das pontas removidos e repetidos colapsados) + `category_id`.
- Sobrevivente: publicado; senão mais peças; senão mais antigo (`created_at`). `suggested_price` do sobrevivente = `sale_price` da peça mais recente (`created_at`) do nome+categoria.
- Galeria: sobrevivente primeiro, depois as dos descartados sem repetir URL, até **10**; excedentes ficam em `product_model_merges`.
- Só três tabelas apontam ao modelo: `products.model_id` (sem FK), `product_model_images.product_model_id`, `leads.product_model_id`.
- "Em estoque" = `CATALOG_AVAILABLE_STATUSES` (`catalog.typeorm-query.repository.ts`). Sem estoque → faixa sobre todas as peças.
- Detalhe por preço: só ADMIN e ASSISTANT; **nunca** `unit_cost`.
- Tabelas/FKs novas entram na entidade e em `typeorm-datasource.ts` (drift check aceita só as 3 FKs de linha de base).
- Migração nova com timestamp > `1789080700000`, registrada em `migrations/index.ts`.
- Testes com Postgres real: `LUXIS_PG_TEST_DB=<banco migrado>` e `--maxWorkers=1`. Commits terminam com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Não mudar cálculo de venda nem roteamento de leads. Sem colunas da parte 2.

## Review Focus
1. Nome com espaços internos repetidos, acento ou caixa diferente → mesmo modelo (teste na migração e no resolver).
2. Mesmo nome, categorias diferentes → continuam dois modelos.
3. Duas criações de lote simultâneas com nome novo → um só modelo.
4. Modelo sem nenhuma peça no grupo e modelo sem estoque → faixa sobre todas / sem faixa, sem erro.
5. Slug antigo inexistente → 404; slug antigo de modelo unido → modelo atual; slug de modelo não publicado continua 404.

## Estrutura de arquivos
- Criar `backend/src/shared/infra/database/migrations/1789080800000-MergeDuplicateProductModels.ts` — chave, união, registro, índice único.
- Criar `backend/src/shared/infra/persistence/typeorm/product-model/product-model-merge.typeorm.entity.ts`.
- Criar `backend/src/modules/product-model/application/use-cases/get-model-prices.use-case.ts` e `.../infra` query repo `product-model-price.typeorm-query.repository.ts`.
- Criar `shared/infra/auth/policies/product-model/read-product-model-prices.policy.ts`.
- Modificar: `product-entry-resolver.service.ts`, `product-model.typeorm.entity.ts`, `product-model.typeorm.repository.ts`, `product-model.controller.ts`, `product-model.module.ts`, `catalog.typeorm-query.repository.ts`, `get-catalog-item.use-case.ts`, `typeorm-datasource.ts`, `seeds/seeds.module.ts`, frontend `models-page.tsx`, `models-table.tsx`, `model-dialog.tsx`, `new-model-dialog.tsx`, `use-product-models.ts`, `batch-create-form.tsx`, `product-picker.tsx`, e `site/.../catalogo/[slug]/page.tsx` se preciso.

---

### Task 1: Chave de identidade e função de normalização

**Files:** Create `backend/src/modules/product-model/domain/model-identity-key.ts`; Test `backend/test/unit/product-model/model-identity-key.spec.ts`.

**Interfaces:**
- Produces: `modelIdentityKey(name: string): string` — minúsculas, NFD sem diacríticos, trim e espaços colapsados. Deve coincidir com a expressão SQL usada na migração (Task 2): `lower(unaccent-equivalente)`; para não depender da extensão `unaccent`, a migração usa `translate()` com a mesma tabela de caracteres acentuados exportada como `ACCENT_FROM`/`ACCENT_TO`.

- [ ] **Step 1:** Teste: `modelIdentityKey('  Anel  Solitário ')==='anel solitario'`; `'ANEL SOLITARIO'` igual; `'Brinco Pérola'!=='Brinco Perola x'`.
- [ ] **Step 2:** Rodar `npx jest test/unit/product-model/model-identity-key.spec.ts` (em `backend`) → FALHA.
- [ ] **Step 3:** Implementar a função e exportar as duas constantes de tradução.
- [ ] **Step 4:** Rodar → PASSA.
- [ ] **Step 5:** Commit `feat(modelos): chave de identidade do modelo`.

### Task 2: Migração de união + registro + índice único

**Files:** Create a migração e `product-model-merge.typeorm.entity.ts`; Modify `product-model.typeorm.entity.ts` (coluna `identityKey` `identity_key varchar NOT NULL`, índice único `(identity_key, category_id)`), `typeorm-datasource.ts` e `seeds.module.ts` (registrar entidade nova), `migrations/index.ts`; Test `backend/test/integration/product-model/merge-duplicates.migration.spec.ts`.

**Interfaces:**
- Produces: tabela `product_model_merges(old_id uuid PK, old_slug varchar, kept_id uuid, overflow_image_urls text[] default '{}', merged_at timestamptz default now())` (índice em `old_slug`); coluna `product_models.identity_key`; índice único `UQ_product_models_identity_category`.

- [ ] **Step 1:** Teste de integração: monta banco no estado anterior (migra até `1789080700000`), insere 3 modelos "Anel Solitário"/"anel  solitario" na categoria A (um publicado, com 6 imagens; outro com 7 imagens, 1 repetida; um com mais peças), 1 modelo mesmo nome na categoria B, peças com `created_at` distintos e 2 leads; roda a migração; asserta: 1 modelo em A + 1 em B; contagem de peças e de leads iguais; todas as peças/leads apontam ao sobrevivente (o publicado); galeria = 10 URLs sem repetição, sobrevivente primeiro; excedentes em `product_model_merges.overflow_image_urls` do descartado de origem; `suggested_price` = `sale_price` da peça mais recente; `product_model_merges` tem uma linha por descartado com `old_slug` e `kept_id`; segunda criação de (nome normalizado, categoria) viola o índice único. Caso extra: dois publicados → sobra um, ambos os slugs resolvem. Caso sem peças: `suggested_price` permanece.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar `up` em uma transação única: (a) criar `product_model_merges`; (b) adicionar `identity_key` nullable e preencher com a expressão normalizada (usa `translate`, `lower`, `regexp_replace(btrim(...), '\s+', ' ', 'g')`); (c) escolher sobrevivente por grupo com `row_number()` ordenando por publicado desc, nº de peças desc, `created_at` asc; (d) registrar descartados; (e) repontar `products`, `leads`, `product_model_images` (galeria: reindexar `sort_order` do sobrevivente, anexar as demais por ordem, sem URL repetida, até 10; sobras em `overflow_image_urls`); (f) atualizar `suggested_price`; (g) apagar descartados; (h) `identity_key` NOT NULL + índice único. `down`: remover índice, coluna e tabela (a união não é revertida; comentar isso).
- [ ] **Step 4:** Rodar o teste e `npm run migration:drift` (em `backend`) → PASSA, drift só nas 3 FKs de base.
- [ ] **Step 5:** Commit `feat(modelos): migração que une modelos duplicados`.

### Task 3: Repositório mantém a chave; find-or-create seguro

**Files:** Modify `product-model.typeorm.repository.ts`, `modules/product-model/domain/repositories/product-model.repository.ts`, `product-model.typeorm.entity.ts` mapper, `product-entry-resolver.service.ts`; Test `backend/test/integration/product-model/find-or-create.spec.ts`, ajustar `test/unit/batch/*resolver*`.

**Interfaces:**
- Consumes: `modelIdentityKey` (Task 1).
- Produces: `ProductModelRepository.findOrCreate(model: ProductModel): Promise<ProductModel>` — insere com `INSERT ... ON CONFLICT (identity_key, category_id) DO NOTHING` e relê pela chave; `persist/create/update` sempre gravam `identity_key = modelIdentityKey(name)`.

- [ ] **Step 1:** Testes: (a) resolver com `modelName` existente (outra caixa/acento) e mesma categoria retorna o id existente e não cria; (b) categoria diferente cria outro; (c) `Promise.all` de 5 `resolve` com nome novo produz 1 linha só e 5 ids iguais; (d) `modelId` explícito segue valendo; (e) renomear um modelo para nome já existente na categoria → erro de negócio claro (409 `ConflictException`), não 500.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar `findOrCreate`; o resolver passa a chamá-lo no ramo sem `modelId`; capturar violação do índice único em `create/update` e converter em conflito.
- [ ] **Step 4:** Rodar suites de batch, product-model e seeds (`--maxWorkers=1`) → PASSA.
- [ ] **Step 5:** Commit `feat(lote): reaproveita o modelo de mesmo nome e categoria`.

### Task 4: Endpoint de preços do modelo (faixa + detalhe)

**Files:** Create policy `read-product-model-prices.policy.ts`, use case `get-model-prices.use-case.ts`, query repo `product-model-price.typeorm-query.repository.ts`; Modify controller e module; Test `backend/test/integration/product-model/prices.spec.ts`, unit da policy.

**Interfaces:**
- Produces: `GET /product-models/prices` → `ModelPricesDto[]`: `{ modelId: string; inStockCount: number; minPrice: number | null; maxPrice: number | null; prices: { salePrice: number; quantity: number; batchCodes: string[]; suppliers: string[]; lastArrivalAt: string }[] }`. Faixa = peças em `CATALOG_AVAILABLE_STATUSES`; sem estoque, faixa e `prices` sobre todas as peças, `inStockCount = 0`. Sem `unit_cost` em nenhum campo. Rota declarada **antes** de `GET :id`. Policy: ADMIN e ASSISTANT; revendedora e demais → 403.
- Obs.: nomes reais de colunas de lote e fornecedor devem ser conferidos nas entidades `batch`/`supplier` ao implementar; se o lote não tiver código legível, usar o id curto.

- [ ] **Step 1:** Testes: um modelo com peças a 100 (2 em estoque), 120 (1 em estoque, 1 vendida) → `minPrice 100`, `maxPrice 120`, `prices` com 2 linhas e quantidades certas; modelo todo vendido → faixa sobre todas e `inStockCount 0`; modelo sem peças → `prices: []`, faixa `null`; resposta serializada **não contém** `unitCost`/`unit_cost`; ASSISTANT 200, RESELLER 403, anônimo 401.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar com uma consulta agregada (GROUP BY modelo e `sale_price`) sem N+1.
- [ ] **Step 4:** Rodar → PASSA; `npm run api:generate` na raiz e conferir diff dos clientes gerados.
- [ ] **Step 5:** Commit `feat(modelos): endpoint de preços por modelo (sem custo)`.

### Task 5: Slug antigo no catálogo público

**Files:** Modify `catalog.typeorm-query.repository.ts` (`findBySlug`), `get-catalog-item.use-case.ts`, DTO público se preciso; Test `backend/test/integration/catalog/old-slug.spec.ts`.

**Interfaces:** `GET /catalog/:slug` com slug de `product_model_merges.old_slug` responde o item do `kept_id` **com o `slug` canônico no corpo**; só se o sobrevivente estiver visível, senão 404. Slug sem registro → 404.

- [ ] **Step 1:** Testes conforme Review Focus 5 (inclui sobrevivente não publicado → 404).
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar o fallback na consulta por slug.
- [ ] **Step 4:** No site, se `item.slug !== slug` da URL, `redirect()` (308) para `/catalogo/<canônico>` em `catalogo/[slug]/page.tsx`, com teste do site (vitest) simulando a resposta.
- [ ] **Step 5:** Rodar testes do backend e do site → PASSA. Commit `feat(catalogo): links antigos de modelos unidos continuam funcionando`.

### Task 6: Frontend — lista de modelos com faixa e detalhe

**Files:** Modify `use-product-models.ts` (hook `useModelPrices()` sobre o cliente gerado, apenas ADMIN/ASSISTANT), `models-table.tsx`, `models-page.tsx`, `model-dialog.tsx`, `new-model-dialog.tsx`; Test `models-table.test.tsx`, `model-dialog.test.tsx`.

**Interfaces:** Consumes `ModelPricesDto` (Task 4). Linha: nome, faixa `R$ min – R$ max` (ou único valor), `inStockCount`; expandir mostra uma linha por preço (preço, quantidade, lote(s), fornecedor(es), última chegada) com botão acessível (`aria-expanded`). Revendedora não chama o endpoint nem vê o expandir. `model-dialog.tsx`: aviso não bloqueante "Fora da faixa atual das peças (R$ min – R$ max)" ao editar `suggestedPrice`. `new-model-dialog.tsx`: ao digitar nome+categoria que já existem, avisa e oferece abrir o existente.

- [ ] **Step 1:** Testes: linha única com faixa; expandir mostra linhas; `aria-expanded` alterna; sem estoque mostra "sem estoque"; aviso aparece fora da faixa e some dentro; ADMIN vê, RESELLER não vê o expandir.
- [ ] **Step 2:** Rodar `npm test -w frontend -- models` → FALHA.
- [ ] **Step 3:** Implementar seguindo o padrão das tabelas existentes.
- [ ] **Step 4:** Rodar → PASSA; `tsc` e `biome` do frontend limpos.
- [ ] **Step 5:** Commit `feat(admin): modelos com faixa de preço e detalhe por preço`.

### Task 7: Selects/comboboxes e seletor de peças

**Files:** Modify `batch-create-form.tsx`, `product-picker.tsx` e os selects de modelo achados por `grep -rn "useProductModels" frontend/src`; Test dos componentes tocados.

**Interfaces:** cada nome de modelo aparece uma vez; opção do modelo mostra a faixa quando houver dado de preço (ADMIN/ASSISTANT). `product-picker` continua agrupando por modelo, com a faixa no cabeçalho do grupo e o preço por peça. Em `batch-create-form`, escolher modelo existente já cobre o caso; digitar nome novo continua mandando `modelName` e o backend reaproveita.

- [ ] **Step 1:** Testes: dado 3 peças do mesmo modelo, o select lista 1 opção; picker mostra a faixa no grupo.
- [ ] **Step 2:** Rodar → FALHA. **Step 3:** Implementar. **Step 4:** Rodar suíte do frontend → PASSA.
- [ ] **Step 5:** Commit `feat(admin): selects mostram cada modelo uma vez`.

### Task 8: Seeds, verificação ponta a ponta e documentação

**Files:** Modify `seeds/main.seed.ts`, `bulk.seed.ts`, `catalog.seed.ts` só se algum assumir um modelo por preço; `docs/superpowers/plans/2026-12-04-institucional-catalogo-aws.RELATORIO.md`, `docs/DEVELOPMENT.md` se citar modelos; Test: specs dos seeds.

- [ ] **Step 1:** Rodar specs dos seeds; ajustar o que presumir modelo por preço (esperado: nada, o resolver já dedupe).
- [ ] **Step 2:** `npm run dev:reset` (apaga o banco de dev) e conferir por SQL: `select count(*), count(distinct (identity_key, category_id)) from product_models` com os dois números iguais e muito menor que 998; peças em vários preços por modelo.
- [ ] **Step 3:** Rodar migração sobre um dump do banco antigo duplicado (antes do reset): contagens de `products` e `leads` iguais, nenhum slug antigo em 404.
- [ ] **Step 4:** Conferir no Chrome a lista de modelos (faixa, expandir), um select e o site `/catalogo`.
- [ ] **Step 5:** `npm run api:check`, `tsc`, `biome` e suítes completas (backend com `--maxWorkers=1`, frontend, site) limpos.
- [ ] **Step 6:** Registrar no RELATORIO a seção "Modelos com preços agrupados (parte 1)" e commit `docs: modelos com preços agrupados`.

## Autorrevisão
- **Cobertura da spec:** objetivos 1–5 → Tasks 2, 3, 4/6/7, 6, 5. Anti-objetivos: perda de dados (T2 asserts), links (T5), categorias (T2/T3), duplicata concorrente (T3). FK de `products.model_id`: **não incluída** (opcional na spec); decisão do plano: adiar para não arriscar o drift check e o seed, registrar no relatório.
- **Consistência de tipos:** `modelIdentityKey` (T1) usada em T2/T3; `ModelPricesDto` (T4) usado em T6/T7; `product_model_merges` (T2) lida em T5.
- **Fora de escopo:** parte 2 (custos, peso, milésimos, metal-base, margem).
