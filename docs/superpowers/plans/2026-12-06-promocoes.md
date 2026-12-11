# Promoções por peça (projeto 2a) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A administração cria promoções de/por (preço fixo ou percentual) por modelo, categoria ou catálogo todo, com datas e limite de unidades; o servidor calcula o preço do pedido com elas, o consumo do limite acontece na confirmação, e o site mostra de/por, timer, "restam N" e a contagem na região.

**Architecture:** Novo módulo `promotion` (entidades `promotions` e `promotion_targets`, resolução pura do preço) usado pelo `PricingService`, que continua sendo o único ponto de cálculo. O item do pedido passa a gravar `base_price`, `promotion_id` e `promotion_target_id`. O consumo do limite é um `UPDATE` atômico num helper compartilhado (`consumeUsage`) que o cupom (2b) reaproveita. Admin ganha a página "Promoções"; o site mostra a promoção nos cards, na peça e no carrinho.

**Tech Stack:** NestJS + TypeORM (Postgres, SQL cru no consumo), Next.js (admin `frontend/`, site `site/`), TanStack Query, orval (`api:generate`/`api:check`), Vitest/Jest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-06-promocoes-design.md` (a spec manda; este plano é o argumento dela). Contexto: projeto 1 (carrinho e pedido) já está na branch, com `PricingService.quoteForCheckout/currentPrices`, `order_items`, `confirm-order.use-case.ts`, `diffConfirmation`.

## Global Constraints

- Preço sempre string com duas casas (`"160.00"`); percentual com 2 casas, arredondando **para baixo** o desconto em centavos; preço final nunca passa do preço base e só vale se > 0.
- Entre promoções ativas vence o **menor preço final**; empate: a mais antiga (`created_at`).
- Preço fixo só em alvo por modelo; categoria e catálogo todo só percentual e **sem limite**.
- O limite só é consumido **na confirmação**; "reservadas" = unidades (quantidade − retirada) de itens de pedidos `NEW`/`CONTACTED` com aquele `promotion_target_id`; `restam = max(0, unit_limit − units_consumed − reservadas)`.
- Promoção que expirou **por tempo** entre pedido e confirmação continua valendo para aquele pedido. Limite esgotado: o item volta ao **preço base** do modelo, o diff da confirmação mostra, e só a administração mantém o preço do pedido.
- Vitrine pública só expõe preço, preço base, fim, `restam` e a contagem na região; nunca pedido, cliente ou revendedora.
- Texto pt-BR (site só pt-BR; admin pt/en com a mesma estrutura de chaves). Biome, nunca prettier. Alvos de toque ≥ 44 px. `api:check` limpo após o commit.
- Migrações novas começam em `1789081900000`.

## Review Focus

- Dois checkouts simultâneos de um pedido que usam as últimas unidades: só um consome, o outro cai para o preço base (teste de concorrência real no Postgres).
- Promoção com `ends_at` passado ou `starts_at` futuro nunca entra na cotação nem na vitrine; fronteira exata de `starts_at`/`ends_at`.
- Confirmação que falha depois de consumir devolve as unidades (compensação); confirmação parcial só consome o que sai na venda.
- Quantidade acima do que resta vira duas linhas (promoção + preço normal) e o `items_key`/idempotência do pedido continua estável.
- Modelo arquivado, sem foto ou sem preço > 0 não ganha promoção na vitrine; percentual de 100% ou preço fixo ≥ base não vira preço zero nem acima do base.

---

### Task 1: Esquema, entidades e `consumeUsage`

**Files:**
- Create: `backend/src/shared/infra/database/migrations/1789081900000-CreatePromotions.ts`, `backend/src/modules/promotion/domain/entities/promotion.entity.ts`, `.../promotion-target.entity.ts`, `backend/src/modules/promotion/domain/promotion.types.ts`, `backend/src/shared/infra/persistence/typeorm/usage-limit.ts`, `backend/src/modules/promotion/promotion.module.ts` (vazio por ora), entidades TypeORM no padrão dos outros módulos (ver `order` em `shared/infra/persistence/typeorm/order/`)
- Modify: registro de entidades/migrações onde `order_items` foi registrado (T4 do projeto 1 mostra onde)
- Test: `backend/test/unit/promotion/usage-limit.spec.ts`, `backend/test/integration/promotion/usage-limit.int-spec.ts` (Postgres real), spec de migração no padrão de `backend/test/**/migrations`

**Interfaces:**
- Produces: tabelas `promotions(id, name, kind 'FIXED_PRICE'|'PERCENT_OFF', starts_at, ends_at, ended_at null, created_by, created_at)` e `promotion_targets(id, promotion_id FK cascade, product_model_id null, category_id null, value numeric(12,2), unit_limit int null, units_consumed int default 0)` com CHECK: exatamente um de `product_model_id`/`category_id` ou ambos nulos (catálogo todo); `FIXED_PRICE` exige `product_model_id`; `unit_limit` só com `product_model_id`; `units_consumed <= unit_limit`; `value > 0`, percentual ≤ 100, `ends_at > starts_at`. Colunas novas em `order_items`: `base_price numeric(12,2) null`, `promotion_id uuid null`, `promotion_target_id uuid null` (FK `ON DELETE SET NULL`). Backfill: `base_price = unit_price` nos itens existentes.
- Produces: `consumeUsage(manager: EntityManager, spec: { table: 'promotion_targets'; counter: 'units_consumed'; limit: 'unit_limit' }, id: string, amount: number): Promise<boolean>` (executa `UPDATE ... SET counter = counter + $amount WHERE id = $id AND (limit IS NULL OR counter + $amount <= limit) RETURNING id`; `true` se atualizou) e `releaseUsage(manager, spec, id, amount): Promise<void>` (nunca abaixo de zero). Whitelist de tabelas/colunas (nada de interpolar texto livre). Pura: `remainingUnits(limit: number | null, consumed: number, reserved: number): number | null` (`null` = sem limite).

- [ ] **Step 1:** Escrever os testes de `remainingUnits` (limite nulo → `null`; nunca negativo) e o de integração de `consumeUsage` (consome até o limite; a chamada que passaria do limite devolve `false` e não altera; `releaseUsage` não passa de zero; duas chamadas concorrentes para a última unidade: exatamente uma vence). Rodar e ver falhar.
- [ ] **Step 2:** Implementar migração (up/down), entidades de domínio e TypeORM, `usage-limit.ts`; registrar entidades. Spec de migração: up, down, up de novo e CHECKs recusando as combinações inválidas acima.
- [ ] **Step 3:** Rodar testes novos, suíte de migrações e `tsc`. Commit `feat(promotion): esquema de promoções, colunas de preço base no item e consumeUsage`.

### Task 2: Resolução pura do preço

**Files:**
- Create: `backend/src/modules/promotion/domain/services/resolve-price.ts`
- Test: `backend/test/unit/promotion/resolve-price.spec.ts`

**Interfaces:**
- Produces (em `promotion.types.ts`): `PromotionCandidate { promotionId: UUID; targetId: UUID; kind: PromotionKind; value: string; startsAt: Date; endsAt: Date; createdAt: Date; productModelId: UUID | null; categoryId: UUID | null; unitLimit: number | null; unitsConsumed: number; reserved: number }` e `PriceResolution { unitPrice: string; basePrice: string; promotionId: UUID | null; targetId: UUID | null; endsAt: Date | null; remaining: number | null }`. Função `resolvePrice(input: { modelId: UUID; categoryId: UUID; basePrice: string; candidates: PromotionCandidate[]; now: Date }): PriceResolution`.

- [ ] **Step 1:** Testes (com os valores da spec): `FIXED_PRICE 160.00` sobre base `240.00` → `unitPrice "160.00"`, `basePrice "240.00"`; percentual 33,33% de `100.00` → `"66.67"` com desconto arredondado para baixo (`33.33`); preço fixo ≥ base → sem promoção; percentual 100 → sem promoção (preço 0 não vale); `now` antes de `startsAt` e igual a `endsAt` → sem promoção (início inclusivo, fim exclusivo); duas ativas → vence o menor preço final, empate a de `createdAt` mais antigo; alvo por modelo de outro modelo e de outra categoria ignorados; alvo catálogo todo vale; candidato com limite esgotado (`restam 0`) é ignorado; `remaining` = `remainingUnits(...)`; sem candidatos → `promotionId null`, `unitPrice = basePrice`. Ver falhar.
- [ ] **Step 2:** Implementar `resolvePrice` (centavos inteiros, sem float).
- [ ] **Step 3:** Testes verdes, commit `feat(promotion): resolução pura do preço promocional`.

### Task 3: Repositório e `PricingService` com promoções

**Files:**
- Create: `backend/src/modules/promotion/domain/repositories/promotion.repository.ts` (porta, token `PROMOTION_REPOSITORY`), `.../infra/promotion.typeorm.repository.ts`
- Modify: `backend/src/modules/pricing/application/services/pricing.service.ts`, `pricing.types.ts`, `pricing.module.ts`, `promotion.module.ts`, `catalog-query.repository.ts` e `catalog.typeorm-query.repository.ts` (devolver `categoryId` nos `ModelPriceRow`)
- Test: `backend/test/unit/pricing/pricing-promotions.spec.ts`, `backend/test/integration/promotion/promotion-repository.int-spec.ts`

**Interfaces:**
- Produces: `PromotionRepository.findCandidates(modelIds: UUID[], categoryIds: UUID[], now: Date): Promise<PromotionCandidate[]>` (ativas na data, não encerradas, com `reserved` já somado por alvo: unidades dos itens de pedidos `NEW`/`CONTACTED` menos retiradas); `consume(manager?, targetId: UUID, units: number): Promise<boolean>` e `release(manager?, targetId: UUID, units: number): Promise<void>` sobre `consumeUsage`.
- `QuotedLine` ganha `basePrice: string; promotionId: UUID | null; promotionTargetId: UUID | null` (`quoteForCheckout(lines, now = new Date())`: por modelo, a promoção cobre no máximo `remaining` unidades; o excedente sai como **outra linha** do mesmo modelo, sem promoção, `unitPrice = basePrice`; ordem: linha promocional antes da normal).
- `PricingService.resolveForCatalog(models: { modelId: UUID; categoryId: UUID; basePrice: string }[], now?: Date): Promise<Map<UUID, PriceResolution>>` (leitura em lote, **uma** consulta de candidatos, sem N+1).
- `PricingService.currentPrices` continua devolvendo o preço **base** (é o fallback de limite esgotado).

- [ ] **Step 1:** Testes unitários do serviço com repositório falso: cotação sem promoção igual à de hoje; com promoção de 5 restantes e quantidade 7 → duas linhas (5 promocionais + 2 a preço normal); `remaining 0` → só preço normal; `resolveForCatalog` chama o repositório uma vez para N modelos. Integração do repositório: janela, encerrada (`ended_at`), `reserved` somando só `NEW`/`CONTACTED` e descontando `retired_quantity`. Ver falhar.
- [ ] **Step 2:** Implementar porta, repositório TypeORM (SQL único com agregação de reservadas), integração no `PricingService`; módulos importam o necessário sem ciclo.
- [ ] **Step 3:** Suítes de pricing e promotion verdes, `tsc`, commit `feat(pricing): cotação e vitrine com promoções`.

### Task 4: Pedido grava preço base e promoção

**Files:**
- Modify: `create-order.use-case.ts` (cada `QuotedLine` vira item; duas linhas do mesmo modelo são permitidas), `order.repository.ts` e `order.typeorm.repository.ts` (`routeAndCreate` grava `base_price`, `promotion_id`, `promotion_target_id`), entidade/mapper de `OrderItem` (campos `basePrice`, `promotionId`, `promotionTargetId`), `order-idempotency.ts`/`items_key` (a chave considera modelo, quantidade **e** `promotion_id`, ordenados), DTOs de leitura do pedido (item mostra `basePrice` e `promotion { name }` quando houver), `order-whatsapp.ts` (mensagem agrupa por modelo: duas linhas do mesmo modelo viram uma só com a soma, **sem valores**)
- Test: specs existentes de create-order, idempotência e whatsapp + novos casos

**Interfaces:**
- Consumes: `QuotedLine` da T3. Produces: `OrderItem` com `basePrice: string | null`, `promotionId: UUID | null`, `promotionTargetId: UUID | null`.

- [ ] **Step 1:** Testes: pedido com promoção grava `unit_price` promocional, `base_price` e `promotion_target_id`; quantidade acima do que resta gera dois itens do mesmo modelo; reenvio idêntico dentro da janela reaproveita o pedido (mesmo `items_key`), mudar a promoção entre os envios gera pedido novo; mensagem do WhatsApp com ID e sem valores, com o modelo uma vez só. Ver falhar.
- [ ] **Step 2:** Implementar. Migração de dados: nada (itens antigos ficam com `base_price = unit_price`, sem promoção).
- [ ] **Step 3:** Suíte do módulo `order` (unit + integração) verde; commit `feat(order): pedido grava preço base e promoção por item`.

### Task 5: Confirmação consome o limite

**Files:**
- Modify: `confirm-order.use-case.ts`, `preview-order-confirmation.use-case.ts`, `order-confirmation.ts` (`diffConfirmation`), `order.typeorm.repository.ts` (`revertConfirmation` devolve também as unidades), módulo `order` importa `PromotionRepository`
- Test: `backend/test/unit/order/confirm-order.spec.ts` e integração Postgres em `backend/test/integration/order/`

**Interfaces:**
- Consumes: `PromotionRepository.consume/release`. Regra por item com `promotionTargetId`: unidades a consumir = `quantity − retiradas` do item; se o alvo tem limite, `consume(...)`; `true` → preço aplicado = `item.unitPrice` (vale mesmo com a promoção vencida por tempo); `false` → preço aplicado = preço base atual do modelo (`currentPrices`), item marcado `limitExhausted` no diff. Modo "manter preço do pedido" (só administração) mantém `item.unitPrice` e **tenta** consumir, sem falhar se esgotou. Ordem: preços e consumo → CAS para CONFIRMED → venda; qualquer falha depois do consumo chama `release` das mesmas unidades, junto da compensação que já existe. `diffConfirmation` ganha `limitExhausted` por item.

- [ ] **Step 1:** Testes: consome só unidades que saem na venda (item 3 un., 1 retirada → 2); `consume` falso → preço base e `limitExhausted`; promoção vencida por tempo continua valendo; falha ao criar a venda devolve as unidades; CAS que perde a corrida devolve; admin mantendo preço esgotado não lança; **concorrência real**: duas confirmações disputando a última unidade, uma ganha. Ver falhar.
- [ ] **Step 2:** Implementar; preview calcula o mesmo sem consumir (usa `remaining` atual).
- [ ] **Step 3:** Suítes unit e Postgres do módulo `order` verdes; commit `feat(order): confirmação consome o limite da promoção`.

### Task 6: API pública (catálogo e região) e API admin de promoções

**Files:**
- Create: `backend/src/modules/promotion/application/dtos/*.ts`, use cases `create-promotion`, `update-promotion`, `end-promotion`, `duplicate-promotion`, `get-promotion-page`, `get-promotion`, `backend/src/modules/promotion/presentation/promotion.controller.ts` (`/promotions`, só administração)
- Modify: `public-catalog.dto.ts`, `public-catalog.mapper.ts`, use cases do catálogo (`list`, `featured`, `get-item`) para chamar `PricingService.resolveForCatalog`, `catalog-query.repository.ts` + implementação (`regionStock`), `public-catalog.controller.ts`, `app.module.ts`
- Test: specs unit dos use cases, e2e dos controllers no padrão existente, integração do `regionStock`

**Interfaces:**
- Produces (público): cada item do catálogo mantém `suggestedPrice` (= preço **base**) e ganha `promotion: { price: string; endsAt: string; remaining: number | null } | null`. `GET /public/catalog/:slug/region-stock` (cliente autenticada com coordenadas) → `{ units: number }` (soma de peças disponíveis desse modelo em revendedoras dentro do raio das Configurações; 0 se sem coordenadas; **sem** nomes). Cache de vitrine: respeitar o que já existe (a vitrine é ISR; o `remaining` pode ter atraso de revalidação, documentado).
- Produces (admin): `POST /promotions` body `{ name, kind, startsAt, endsAt, targets: { productModelId?: UUID; categoryId?: UUID; value: string; unitLimit?: number }[] }`; `PATCH /promotions/:id` (nome e `endsAt` sempre; `startsAt`, alvos e valores só antes de começar; `unitLimit` só pode **aumentar** depois de começar); `POST /promotions/:id/end` (grava `ended_at`); `POST /promotions/:id/duplicate` (copia com nome "… (cópia)", datas vazias a preencher no formulário); `GET /promotions/page` (filtros `status`, `q`) e `GET /promotions/:id`, com `status` calculado `SCHEDULED | ACTIVE | ENDED | EXHAUSTED` (`EXHAUSTED` = todos os alvos limitados consumidos, ativa por data) e por alvo `consumed`, `reserved`, `remaining`. Validações da spec (preço fixo só por modelo, limite só por modelo, percentual ≤ 100, preço fixo < base atual, `endsAt > startsAt`) respondem 400 com mensagem em pt-BR. Revendedora recebe 403.

- [ ] **Step 1:** Testes: payload inválido de cada regra; revendedora 403; edição de promoção iniciada recusa trocar alvo/valor e aceita aumentar limite; `end` tira a promoção da vitrine; catálogo traz `promotion` só para modelo visível; `region-stock` sem login 401 e sem coordenadas `{units:0}`; contagem não vaza nomes. Ver falhar.
- [ ] **Step 2:** Implementar; `npm run api:generate`.
- [ ] **Step 3:** Suítes verdes, `api:check` após commit; commit `feat(promotion): API de promoções, vitrine com promoção e estoque na região`.

### Task 7: Admin — página Promoções

**Files:**
- Create: `frontend/src/components/promotions/{admin-promotions-page,promotions-table,promotion-detail-panel,promotion-form-dialog}.tsx` (+ testes), `frontend/src/hooks/use-promotions.ts`, `frontend/src/lib/promotions.ts`, rota em `frontend/src/app/[locale]/` seguindo a página de fornecedores/envios
- Modify: `admin-sidebar.tsx` (item "Promoções", só administração), `pt.json` e `en.json`, `frontend/src/lib/query-keys` (chave `promotions`)
- Test: componentes e `lib/promotions.test.ts`

**Interfaces:**
- Consumes: hooks gerados da T6. Padrão de UI: `DataTable` + painel de detalhe (preferência do dono), formulário em `FormShell`, alvos ≥ 44 px, `CpfMask` não se aplica.

- [ ] **Step 1:** Testes: lista com colunas Nome, Estado (chip), Janela, Alvos, Consumo (`consumidas/reservadas/limite`); formulário: troca de alvo (modelo, categoria, catálogo todo) mostra/esconde preço fixo e limite conforme a regra; prévia do preço final para um modelo escolhido; erros 400 do servidor aparecem no formulário; "Encerrar" e "Duplicar" só no painel e com confirmação; promoção iniciada trava alvo/valor e mostra aviso. Ver falhar.
- [ ] **Step 2:** Implementar; textos pt/en com estrutura idêntica.
- [ ] **Step 3:** `vitest`, `tsc`, Biome; olhar a página em Chrome headless 1280 e 390 e corrigir. Commit `feat(admin): página de promoções`.

### Task 8: Site — vitrine, peça, drawer e carrinho

**Files:**
- Modify: `site/src/components/catalog/ProductCard.tsx`, `ProductView.tsx`, drawer de adicionar e `CartView`/`CartDrawer`, `site/src/app/_lib/catalog-data.ts` e `price.ts`, página da peça
- Create: `site/src/components/catalog/PromoBadge.tsx`, `PromoTimer.tsx` (+ testes), `site/src/lib/promotion.ts` (divisão em linhas)
- Test: testes dos componentes e de `lib/promotion.ts`

**Interfaces:**
- Consumes: `promotion` e `region-stock` da T6. `splitLines(quantity: number, remaining: number | null): { promo: number; regular: number }`.
- Cartão e peça: preço base riscado ("de"), preço promocional ("por"), selo, `PromoTimer` (contagem regressiva até `endsAt`, atualizando por minuto, sem hidratação divergente; some ao zerar), "restam N" quando há limite; peça esgotada na promoção mostra só o preço normal. Drawer e carrinho: quando a quantidade passa do `remaining`, mostram as duas linhas; o total exibido é informativo e o servidor é a verdade (texto curto avisa que o preço final é o do pedido). Cliente logada vê "N peças na sua região" na peça (somente contagem).

- [ ] **Step 1:** Testes: `splitLines` (7 com 5 restando → 5/2; sem limite → tudo promocional; 0 restando → tudo normal); card com e sem promoção; timer zera e some; "restam" só com limite; região só para cliente logada e sem nomes. Ver falhar.
- [ ] **Step 2:** Implementar; ISR/revalidação do catálogo conforme o que já existe (documentar o atraso do `restam`).
- [ ] **Step 3:** `vitest`, `tsc`, Biome; Chrome headless 1280/390 com uma promoção criada no dev; commit `feat(site): promoções na vitrine, na peça e no carrinho`.

### Task 9: Seeds, docs, Ajuda e tour, verificação final

**Files:**
- Modify: seeds de dev (uma promoção ativa de/por com limite, uma agendada, uma encerrada), `docs/` (API, OPERATIONS, DEVELOPMENT, LGPD se a contagem na região exigir nota, README), Ajuda e tour pt/en do admin (promoções: como criar, estados, consumo na confirmação, quantidade acima do limite, esgotou antes de confirmar), STATE `docs/superpowers/plans/2026-12-06-promocoes.STATE.md`

- [ ] **Step 1:** Escrever seeds, docs, Ajuda/tour e STATE (registrar os rulings: fallback ao preço base, limite por modelo, cupom/2b fora, reservas sem expiração).
- [ ] **Step 2:** Verificação final: `api:check` após commit, suíte backend unit e Postgres real, `vitest` do frontend e do site, `tsc`, Biome por pastas, drift, migração sobre cópia do dump (up/down/up), seeds em banco descartável, Chrome 1280/390 de admin e site.
- [ ] **Step 3:** Commits `docs(promotion): seeds, Ajuda e tour` e `docs(promotion): estado do projeto 2a`.
