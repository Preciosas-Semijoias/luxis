# Carrinho e pedido Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o `Lead` (um modelo, sem preço) por `Order` (pedido com vários itens e preço gravado pelo servidor), com carrinho no site, atribuição por cobertura, conferência item a item e confirmação que cria a venda.

**Architecture:** Primeiro a renomeação mecânica Lead→Order (backend, depois admin e site), sem mudar comportamento. Depois as mudanças de comportamento em camadas: `PricingService`, itens e checkout, leitura e conferência, extensões da venda, confirmação, carrinho e checkout no site, telas do admin. O preço do pedido sai sempre do servidor; o cliente envia só slug e quantidade.

**Tech Stack:** NestJS + TypeORM (SQL direto na atribuição) + Postgres, Next.js (admin `frontend/`, site `site/`), next-intl, TanStack Query, orval (contrato), Vitest e Jest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-06-carrinho-pedido-design.md`

## Global Constraints

- UI, mensagens e documentação em português (BR); `pt.json` e `en.json` com a mesma estrutura (há teste que compara).
- Código curto do pedido: 6 caracteres, alfabeto sem ambíguos `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (igual ao atual).
- Texto do WhatsApp: código, nomes e quantidades dos itens; **nenhum valor em reais e nenhum dado pessoal da cliente**.
- Retenção: pedido NOVO sem andamento há **14 dias** vira EXPIRADO; pedidos (e itens, em cascata) são apagados após **24 meses**, contados da criação.
- Idempotência: janela de **10 minutos** por cliente + conjunto normalizado de (modelo, quantidade).
- Estados: `NEW`, `CONTACTED`, `CONFIRMED`, `LOST`, `EXPIRED` (CONFIRMED substitui SOLD). `EXPIRED` só pela rotina.
- Carrinho: no máximo **20 itens distintos**, quantidade de **1 a 20** por item (escolha do plano; o spec deixou em aberto).
- Variáveis de ambiente e tfvars **não mudam de nome** (`LEAD_RETENTION_ENABLED`, `LEADS_PER_CUSTOMER_PER_DAY`, `lead_retention_enabled`): renomear exigiria mudar a infra já provisionada. Fica registrado em `docs/OPERATIONS.md`.
- Permissões CASL: administração gerencia todos os pedidos; revendedora lê e atualiza só os dela; só a administração pode manter o preço antigo na confirmação.
- Admin: listagens em `DataTable` + painel de detalhe; botões e alvos de toque de 44 px; conferir visualmente em 1280 e 390 px antes de dar por pronto.
- Formatação e lint com **Biome** (`npx biome format --write <arquivos>`, `npx biome lint`), nunca `prettier`.
- Backend de dev em Docker não recarrega: `docker restart luxis-backend-1` e esperar ~25 s; migrações dentro do container (`docker exec luxis-backend-1 sh -c 'cd /app/backend && npm run migration:run'`).
- Testes de backend em Postgres real: comandos em `/Users/gabriel_aguiar/.claude/projects/-Volumes-nm790-Documentos-git-luxis/memory/luxis-verificacao-e-testes.md`. Contrato: `npm run api:generate`; `npm run api:check` só depois de commitar os gerados. `npm run migration:drift` deve mostrar só as 3 FKs de base (`transfer_items`, `return_items`, `return_contestations`).

## Review Focus

Entradas e falhas que o spec implica mas as tarefas de comportamento não exercitam por si:

1. Carrinho com slug repetido, quantidade 0, negativa, fracionária ou acima de 20, e mais de 20 itens: 400 (slug repetido é somado antes do limite). Teste na Task 4.
2. Cliente tentando impor preço (`unitPrice`, `price`, `total` no corpo do pedido): ignorado/recusado; o preço gravado é sempre o do servidor. Teste na Task 4.
3. Confirmar o mesmo pedido duas vezes ao mesmo tempo: uma venda só e a segunda recebe 409. Teste na Task 7.
4. Editar uma venda vinda de pedido (trocar peças ou parcelas): os preços aplicados das peças que ficam são preservados e o total não volta ao `salePrice`. Teste na Task 6.
5. Carrinho guardado no navegador corrompido ou antigo (JSON inválido, item sem slug, quantidade enorme): vira carrinho vazio ou é saneado, sem quebrar a página. Teste na Task 8.

---

## Task 1: Renomeação mecânica no backend (Lead → Order)

Sem mudança de comportamento: um pedido continua sendo de **um modelo** (`orders.product_model_id` ainda existe até a Task 4). Os testes existentes, renomeados, são a prova.

**Files:**
- Move: `backend/src/modules/lead/` → `backend/src/modules/order/`; `backend/test/unit/lead/` → `backend/test/unit/order/`; `backend/test/integration/lead/` → `backend/test/integration/order/` (use `git mv`, mantendo o histórico).
- Move/rename dentro de `shared/infra`: `persistence/typeorm/lead/` → `persistence/typeorm/order/`; `persistence/typeorm/kpi/admin/lead-read.typeorm.repository.ts`; `auth/casl/rules/lead.rules.ts`; `auth/policies/lead/` → `auth/policies/order/`.
- Modify: todos os arquivos de `backend/src` e `backend/test` que citam lead (lista com `git grep -il lead -- backend`): `app.module.ts`, `customer-auth.module.ts`, `customer-portfolio/*`, `customer/**/lead-export.contributor.ts` → `order-export.contributor.ts`, `kpi/admin/**/lead*`, `user/**` (opt-in), `shared/config/*`, `customer-daily-limit.guard.ts`, `seeds/*`, `casl-types.ts`.
- Create: `backend/src/shared/infra/database/migrations/1789081500000-RenameLeadsToOrders.ts` (e registrar em `migrations/index.ts`).
- Test: `backend/test/integration/order/rename-orders.migration.spec.ts` (modelo: `test/integration/product-model/merge-duplicates.migration.spec.ts`).

**Interfaces:**
- Produces (nomes que as tarefas seguintes usam):
  - Domínio: `Order`, `OrderStatus` (`NEW|CONTACTED|CONFIRMED|LOST|EXPIRED`), `OrderAssignedBy` (valores iguais aos atuais), `ORDER_REPOSITORY`, `OrderRepository` (mesmos métodos, trocando `Lead` por `Order`; `routeAndCreate(command: RouteOrderCommand): Promise<RoutedOrder>`), `OrderRetentionService`, `generateOrderCode`.
  - HTTP: `@Controller('public/v1/orders')` (`PublicOrderController`) com `POST /` (operationId `createPublicOrder`, corpo ainda `{slug}`) e `PATCH :code/wa-opened` (`markPublicOrderWaOpened`); `@Controller('orders')` (`OrderController`) com `GET my` (`getMyOrders`), `GET page` (`getOrdersPage`), `PATCH :id/status` (`updateOrderStatus`; aceita `CONTACTED|CONFIRMED|LOST` nesta tarefa).
  - DTOs: `PublicOrderDto`, `OrderPageQueryDto`, `AdminOrderPageDto`, `ResellerOrderPageDto`; KPI: tag e operationIds `getOrderKpiSummary`, `getOrdersByReseller`.
  - CASL: subject `Order`; policies `ManageOrderPolicy`, `ReadOrderPolicy`, `UpdateOrderPolicy`.
  - Escopo de limite diário: `'orders'` (a env continua `LEADS_PER_CUSTOMER_PER_DAY`).
  - Usuário: coluna `orders_opt_in` (prop `ordersOptIn`), `last_order_at` (prop `lastOrderAt`); rota e DTO do opt-in passam a `orders-opt-in`.

- [ ] **Step 1: Escrever o teste da migração** (`rename-orders.migration.spec.ts`): sobre um banco migrado até `1789081400000`, inserir um cliente, uma revendedora e dois leads (um `SOLD`, um `NEW`); rodar a migração; afirmar que `orders` existe e `leads` não; que o `SOLD` virou `CONFIRMED` e o `NEW` ficou `NEW`; que `UQ_orders_code`, `IDX_orders_reseller_status`, `IDX_orders_customer_id`, `IDX_orders_created_at` e a CHECK `CHK_orders_status` (`NEW,CONTACTED,CONFIRMED,LOST,EXPIRED`) existem; que `users.orders_opt_in` e `users.last_order_at` existem e `leads_opt_in`/`last_lead_at` não; e que o `down` desfaz tudo (CONFIRMED volta a SOLD).
- [ ] **Step 2: Rodar o teste e ver falhar** (migração inexistente).
- [ ] **Step 3: Implementar `RenameLeadsToOrders1789081500000`**: `ALTER TABLE leads RENAME TO orders`; renomear índices, constraints e FKs (`UQ_leads_code`→`UQ_orders_code`, etc.); trocar a CHECK de status e `UPDATE orders SET status='CONFIRMED' WHERE status='SOLD'` (e o inverso no `down`); renomear as duas colunas de `users`. Registrar em `migrations/index.ts`.
- [ ] **Step 4: Renomear código e testes** com `git mv` e substituição guiada pelo mapa acima (símbolos, rotas, operationIds, nomes de arquivo, comentários, mensagens de log). Atualizar `@Entity('orders')`, os `@Index`/`@Check` e todo o SQL cru de `order.typeorm.repository.ts` (`FROM orders`, `UPDATE users SET last_order_at`). Atualizar `SETTABLE_ORDER_STATUSES` para `[CONTACTED, CONFIRMED, LOST]`.
- [ ] **Step 5: Verificar:** `cd backend && npx tsc --noEmit` limpo; `npx jest test/unit` verde; suíte de integração em Postgres real (comando da memória) verde; `npm run migration:drift` só com as 3 FKs de base; `git grep -in "lead" -- backend/src backend/test` só deve sobrar nas três variáveis de ambiente, em comentários históricos de migrações antigas e no nome das migrações antigas.
- [ ] **Step 6: Commit** `refactor(order): renomeia Lead para Order no backend (tabela, rotas, estados)`.

---

## Task 2: Renomeação no admin e no site, e contrato regenerado

**Files:**
- Move (admin): `frontend/src/components/leads/*` → `components/orders/*` (`admin-orders-page.tsx`, `admin-orders-table.tsx`, `my-orders-page.tsx`, `order-kpis.tsx`, `order-status-chip.tsx` e os testes), `hooks/use-leads*.ts(x)` → `use-orders*`, `lib/leads*.ts` → `lib/orders*.ts`, `components/settings/leads-opt-in-card*` → `orders-opt-in-card*`, `hooks/use-leads-opt-in.ts` → `use-orders-opt-in.ts`, `app/[locale]/home/leads/` → `home/orders/`, `app/[locale]/my-space/leads/` → `my-space/orders/`.
- Modify (admin): `lib/query-keys.ts` (`queryKeys.leads` → `queryKeys.orders`), `admin-sidebar.tsx`, `reseller-sidebar.tsx`, `layout/page-index.ts`, `layout/header-menu.tsx`, `dashboard/*` (atenção, atalhos, início), `notifications/*`, `onboarding/tour-steps.ts` (ids `leads*` → `orders*`), `help/help-page.tsx`, `settings/*`, `messages/pt.json` e `en.json` (namespaces `Leads*` → `Orders*`, textos "lead/leads" → "pedido/pedidos"), testes correspondentes.
- Modify (site): `site/src/lib/account-api.ts` (`createLead` → `createOrder`, caminho `orders`), `site/src/components/catalog/WantButton.tsx` e teste (só trocam as chamadas; o componente some na Task 9), `site/src/app/api/backend/[...path]/route.ts` (`NO_STORE_PREFIXES`: `public/v1/orders`) e seus testes, `site/src/content/legal/privacy.ts` ("leads" → "pedidos" quando se refere ao registro), `site/src/messages/*.json`.
- Generated: `backend/openapi.json`, `frontend/src/api/**`, `frontend/src/types/openapi.d.ts`, `site/src/api/**` (via `npm run api:generate`).
- Redirects: `frontend/next.config.*` (ou `page.tsx` com `redirect`) de `/home/leads` → `/home/orders` e `/my-space/leads` → `/my-space/orders`, para favoritos antigos.

**Interfaces:**
- Consumes: operationIds e DTOs da Task 1 (hooks gerados `useGetOrdersPage`, `useGetMyOrders`, `useUpdateOrderStatus`, `useGetOrderKpiSummary`, `useGetOrdersByReseller`).
- Produces: `lib/orders.ts` exporta `OrderStatus` (`'NEW'|'CONTACTED'|'CONFIRMED'|'LOST'|'EXPIRED'`), `OrderAction`, `validNextStatuses`, `customerEntersPortfolio`, `orderStatusClass`; hooks `useMyOrders`, `useOrdersPage`, `useOrderKpiSummary`, `useOrdersByReseller`, `useUpdateOrderStatus`.

- [ ] **Step 1: Regenerar o contrato** (`npm run api:generate` na raiz) e conferir que só mudam nomes (Leads→Orders).
- [ ] **Step 2: Renomear arquivos, símbolos, chaves de tradução e rotas** conforme as listas acima; o teste de estrutura de mensagens (`help-page.test.tsx`) e o de ids do tour (`tour-steps.test.ts`) precisam passar com os novos nomes.
- [ ] **Step 3: Verificar:** `cd frontend && npx tsc --noEmit && npx vitest run`; `cd site && npx tsc --noEmit && npx vitest run`; `npx biome lint` (só os 4 avisos antigos).
- [ ] **Step 4: Conferir no Chrome headless** que `/pt/home/orders` e `/pt/my-space/orders` abrem, e que `/pt/home/leads` redireciona.
- [ ] **Step 5: Commit** `refactor(order): renomeia leads para pedidos no admin, no site e no contrato`.

---

## Task 3: PricingService

**Files:**
- Create: `backend/src/modules/pricing/pricing.module.ts`, `backend/src/modules/pricing/domain/pricing.types.ts`, `backend/src/modules/pricing/application/services/pricing.service.ts`.
- Modify: `backend/src/modules/catalog/domain/repositories/catalog-query.repository.ts` e `catalog.typeorm-query.repository.ts` (novo método de visibilidade por ids).
- Test: `backend/test/unit/pricing/pricing.service.spec.ts`.

**Interfaces:**
- Produces:
  ```ts
  export interface CartLine { productModelId: UUID; quantity: number }
  export interface QuotedLine extends CartLine { unitPrice: string } // "160.00", duas casas
  export interface CheckoutQuote { lines: QuotedLine[]; unavailable: UUID[] }
  export const PRICING_SERVICE = 'PricingService'
  // PricingService (Injectable):
  quoteForCheckout(lines: CartLine[]): Promise<CheckoutQuote>
  currentPrices(modelIds: UUID[]): Promise<Map<UUID, string>>
  ```
  `CatalogQueryRepository.findVisibleByModelIds(ids: UUID[]): Promise<{ modelId: UUID; suggestedPrice: string }[]>` (mesma regra de visibilidade do catálogo público: publicado e já no ar, modelo e categoria ativos, com foto e peça disponível).
- Contrato para o projeto 2: este serviço é o **único** ponto que calcula preço; promoções entrarão aqui sem mudar quem o chama.

- [ ] **Step 1: Escrever os testes** (`pricing.service.spec.ts`, repositórios falsos): `quoteForCheckout devolve o suggestedPrice com duas casas para modelo visível` (ex.: `'99.9'` → `'99.90'`, quantidade preservada); `modelo visível com preço 0 vai para unavailable`; `modelo que não é visível vai para unavailable e sai de lines`; `lista vazia devolve lines e unavailable vazios`; `currentPrices devolve preço de modelo não visível (arquivado)` e `omite ids inexistentes`.
- [ ] **Step 2: Rodar e ver falhar:** `cd backend && npx jest test/unit/pricing -t "PricingService"`.
- [ ] **Step 3: Implementar** `findVisibleByModelIds` reaproveitando o mesmo `WHERE`/JOINs de `findBySlug`/listagem (uma única fonte de visibilidade) e o `PricingService` com as assinaturas acima; `currentPrices` lê `product_models.suggested_price` direto (ignora visibilidade). Registrar `PricingModule` exportando `PRICING_SERVICE`.
- [ ] **Step 4: Rodar e ver passar**, mais `npx jest test/unit/catalog`.
- [ ] **Step 5: Commit** `feat(pricing): PricingService com cotação de checkout e preços atuais`.

---

## Task 4: Itens do pedido e checkout (backend)

**Files:**
- Create: `backend/src/shared/infra/database/migrations/1789081600000-CreateOrderItems.ts`; `backend/src/modules/order/domain/entities/order-item.entity.ts`; `backend/src/modules/order/domain/enums/order-item-availability.enum.ts`; `backend/src/modules/order/domain/services/order-idempotency.ts`; `backend/src/shared/infra/persistence/typeorm/order/order-item.typeorm.entity.ts`.
- Modify: `order.entity.ts` (ganha `items: OrderItem[]`, `migrated: boolean`, perde `productModelId`), `order-routing.ts`, `order-whatsapp.ts`, `order.repository.ts` (`RouteOrderCommand`, `RoutedOrder`), `order.typeorm.repository.ts` (SQL de atribuição, idempotência e substituição), `create-order.use-case.ts`, `order.dto.ts` (`CreateOrderDto`), `public-order.controller.ts`, `order.module.ts`, `order-export.contributor.ts` (itens no export LGPD), `order-retention.service.ts` (sem mudança de regra), `migrations/index.ts`.
- Test: `backend/test/unit/order/order-routing.spec.ts`, `order-idempotency.spec.ts`, `order-whatsapp.spec.ts`, `create-order.spec.ts` (já existente, adaptar), `backend/test/integration/order/order-checkout.integration.spec.ts` (novo), `order-routing.integration.spec.ts` (adaptar).

**Interfaces:**
- Consumes: `PRICING_SERVICE` (`quoteForCheckout`), `CATALOG_QUERY_REPOSITORY` (slug → modelo).
- Produces:
  ```ts
  // domain/enums/order-item-availability.enum.ts
  export enum OrderItemAvailability { UNKNOWN='UNKNOWN', HAVE='HAVE', MISSING='MISSING' }
  // domain/entities/order-item.entity.ts
  export class OrderItem { constructor(
    public readonly id: UUID, public readonly productModelId: UUID,
    public readonly quantity: number, public readonly unitPrice: string,
    public readonly availability: OrderItemAvailability, public readonly retiredQuantity: number) {} }
  // order-idempotency.ts
  export function orderItemsKey(lines: { productModelId: string; quantity: number }[]): string // md5 hex de "id:qtd" ordenado por id, juntado por "|"
  // order-routing.ts
  export interface RouteCandidate { id: string; distanceKm: number; lastOrderAt: Date|null; phone: string; coverage: number }
  export function pickResellerByCoverage(candidates: RouteCandidate[], tieBandKm: number): RouteChoice | null
  // order-whatsapp.ts
  export function buildWaUrl(number: string, lines: { name: string; quantity: number }[], code: string): string
  // dto
  CreateOrderDto { items: CreateOrderItemDto[] }  // ArrayMinSize(1), ArrayMaxSize(20)
  CreateOrderItemDto { slug: string; quantity: number } // slug no padrão SLUG_PATTERN, quantity @IsInt 1..20
  // erro
  export class ItemsUnavailableException extends ConflictException // 409, corpo { error: 'ITEMS_UNAVAILABLE', message, unavailableSlugs: string[] }
  ```
- Migração `CreateOrderItems1789081600000`: cria `order_items` (`id uuid PK`, `order_id` FK `ON DELETE CASCADE`, `product_model_id` FK, `quantity int` CHECK `>= 1`, `unit_price numeric(10,2) NOT NULL`, `availability varchar(10) NOT NULL DEFAULT 'UNKNOWN'` CHECK nos três valores, `retired_quantity int NOT NULL DEFAULT 0` CHECK `BETWEEN 0 AND quantity`); copia cada `orders.product_model_id` para um item (`quantity 1`, `unit_price` = `product_models.suggested_price`); adiciona `orders.items_key varchar(32) NOT NULL` (para linhas antigas: `md5(product_model_id::text || ':1')`) e `orders.migrated boolean NOT NULL DEFAULT false` (marca `true` nas linhas existentes); remove `orders.product_model_id` (e o índice/FK dele); cria `IDX_orders_customer_items_created (customer_id, items_key, created_at)`.

- [ ] **Step 1: Testes puros.**
  - `order-idempotency.spec.ts`: `a ordem dos itens não muda a chave`; `quantidades diferentes geram chaves diferentes`; `um item de quantidade 1 gera md5 de "id:1"` (compatível com a migração).
  - `order-routing.spec.ts`: `entre candidatas, vence a de maior cobertura mesmo estando mais longe`; `empate de cobertura cai na mais próxima dentro da faixa e depois no rodízio (lastOrderAt nulo primeiro)`; `sem candidatas devolve null`.
  - `order-whatsapp.spec.ts`: `o texto tem o código e "2x Brinco Pérola"`; `não contém "R$" nem dígitos além do código e das quantidades`; `mais de 5 itens vira "e mais N"`; `nomes são codificados na URL`.
- [ ] **Step 2: Rodar e ver falhar:** `cd backend && npx jest test/unit/order/order-idempotency test/unit/order/order-routing test/unit/order/order-whatsapp`.
- [ ] **Step 3: Implementar** as três funções; `pickResellerByCoverage` filtra pela cobertura máxima e aplica a escolha atual (mais próxima/faixa/rodízio) dentro desse grupo.
- [ ] **Step 4: Teste do caso de uso** (`create-order.spec.ts`, fakes): `preço enviado no corpo é ignorado (corpo com unitPrice não altera o preço gravado)`; `slug repetido é somado antes do limite de 20`; `quantidade 0, negativa, fracionária ou 21 dá 400`; `mais de 20 itens dá 400`; `modelo fora do catálogo ou com preço 0 dá 409 ITEMS_UNAVAILABLE com unavailableSlugs`; `cliente sem perfil dá PROFILE_INCOMPLETE`; `resposta traz code, waUrl e assignedTo`. (O `ValidationPipe` global precisa recusar propriedades desconhecidas; confirmar o ajuste em `main.ts` e no harness de teste HTTP.)
- [ ] **Step 5: Teste de integração em Postgres real** (`order-checkout.integration.spec.ts`): `pedido com 2 modelos grava 2 itens com preço do servidor`; `atribui à revendedora com mais unidades do carrinho; empate pela mais próxima`; `ninguém cobre nada, cliente sem coordenadas ou telefone inválido vai para a administração`; `reenvio idêntico em 10 minutos devolve o mesmo pedido (duas requisições simultâneas criam um só)`; `carrinho alterado cria pedido novo e expira o NOVO anterior sem wa_opened_at, mas não expira o que já teve wa-opened`; `apagar o pedido apaga os itens`; `migração de leads existentes gera um item por pedido, preço do modelo, migrated=true e items_key correspondente`.
- [ ] **Step 6: Implementar** migração, entidades, repositório (SQL: candidatas com `coverage = SUM(LEAST(qtd, peças ASSIGNED dela do modelo))`, só `coverage > 0`; a substituição e a idempotência dentro do mesmo lock consultivo), `CreateOrderUseCase` (resolve slugs → modelos via catálogo, soma duplicados, cota com `PRICING_SERVICE`, lança `ItemsUnavailableException`; confirmar que o filtro global de exceções repassa `unavailableSlugs` e cobrir isso em `lead-http.spec` renomeado).
- [ ] **Step 7: Rodar:** unit, integração em Postgres real e `npm run migration:drift`; `npm run api:generate`.
- [ ] **Step 8: Commit** `feat(order): pedido com vários itens, preço do servidor e atribuição por cobertura`.

---

## Task 5: Leitura do pedido, conferência por item e quem tem perto

**Files:**
- Create: `backend/src/modules/order/application/use-cases/get-order.use-case.ts`, `set-order-item-availability.use-case.ts`; DTOs de detalhe em `order.dto.ts`.
- Modify: `order.controller.ts`, `order.repository.ts` e `order.typeorm.repository.ts` (linhas de lista com itens; `findDetail`; `setItemAvailability`; `nearbyHolders`), `order-export.contributor.ts`, `kpi/admin/**/order-*` (nomes de campo `soldCount` → `confirmedCount` quando existirem).
- Test: `backend/test/unit/order/order-detail.spec.ts`, `backend/test/integration/order/order-detail.integration.spec.ts`; ajustar `order-policies.spec.ts` e `reseller-visibility.spec.ts`.

**Interfaces:**
- Consumes: `OrderRepository`, CASL `Order`.
- Produces:
  ```ts
  GET   /orders/:id                                  → OrderDetailDto  (operationId getOrder)
  PATCH /orders/:id/items/:itemId/availability       → OrderDetailDto  (operationId setOrderItemAvailability), corpo { availability: 'UNKNOWN'|'HAVE'|'MISSING' }
  OrderDetailDto { id, code, status, createdAt, migrated, customer: {id,name,phone|null}, assignedTo, total: string,
                   items: { id, productModelId, name, quantity, unitPrice, lineTotal, availability, retiredQuantity,
                            nearby: { resellerName: string; units: number }[] }[] }
  ```
  `nearby` só vem preenchido para itens `MISSING` (outras revendedoras do raio, a partir das coordenadas da cliente, com `units` = peças ASSIGNED do modelo; sem distância). As linhas de lista (`ResellerOrderRow`, `AdminOrderRow`) ganham `itemCount: number`, `itemsSummary: string` ("2x Brinco, 1x Anel") e `total: string`.

- [ ] **Step 1: Testes.** `revendedora lê detalhe do próprio pedido e recebe 404/403 no de outra` (via CASL); `administração lê qualquer pedido`; `total é a soma de quantidade × unitPrice`; `marcar MISSING só é aceito pela dona do pedido ou pela administração`; `availability inválida dá 400`; `nearby só aparece em itens MISSING, nunca traz a revendedora dona, nem telefone, nem distância`; `export LGPD inclui itens (nome, quantidade, preço) e continua sem revendedora nem distância`; `lista traz itemCount, itemsSummary e total`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** os dois casos de uso e consultas SQL parametrizadas (o `nearby` reutiliza o filtro de raio e opt-in da atribuição).
- [ ] **Step 4: Rodar** unit e integração; `npm run api:generate`.
- [ ] **Step 5: Commit** `feat(order): detalhe do pedido, conferência por item e revendedoras próximas`.

---

## Task 6: Extensões da venda (preço aplicado e vínculo com o pedido)

**Files:**
- Create: `backend/src/shared/infra/database/migrations/1789081700000-SaleOrderLink.ts` (e registrar).
- Modify: `sale.typeorm.entity.ts` (`order_id`), `sale-product.typeorm.entity.ts` (`applied_price`), `sale.mapper.ts`, `sale.typeorm.repository.ts`, `modules/sale/domain/entities/sale.entity.ts` (`orderId`, `appliedPrices`), `sale-price-calculator.interface.ts` e `.service.ts`, `create-sale.strategy.ts` + as duas strategies de criação, as duas strategies de atualização (`update-sale-admin|reseller.strategy.ts`), `get-sale-product.dto.ts`, `kpi/admin/application/helpers/sale-read.helpers.ts`.
- Test: `backend/test/unit/sale/sale-applied-price.spec.ts`, `backend/test/integration/sale/sale-applied-price.integration.spec.ts` (ou o diretório de testes de venda existente).

**Interfaces:**
- Produces:
  ```ts
  export interface SaleExtras { orderId?: UUID; appliedPrices?: Map<UUID, string> } // chave: productId
  // CreateSaleStrategy.execute(dto: CreateSaleDto, user: UserPayload, extras?: SaleExtras): Promise<Sale>
  // CreateSaleUseCase.execute(dto, user, extras?: SaleExtras)
  // ISalePriceCalculator.calculateTotal(productIds: UUID[], appliedPrices?: Map<UUID, string>): Promise<Currency>
  // Sale: orderId: UUID | null; appliedPrices: Map<UUID, string>
  // GetSaleProductDto: + appliedPrice: string | null
  ```
- Migração: `sales.order_id uuid NULL` FK para `orders(id)` `ON DELETE SET NULL` + índice; `sale_products.applied_price numeric(10,2) NULL`.
- Regra: preço efetivo de uma peça da venda = `applied_price` se houver, senão `product.salePrice`. Vendas antigas não mudam.

- [ ] **Step 1: Testes.** `calculateTotal usa o preço aplicado quando informado e o salePrice nos demais`; `criar venda com extras grava order_id e applied_price por peça`; `venda sem extras continua igual (applied_price nulo)`; **`atualizar uma venda com preço aplicado (trocar parcelas) preserva o preço aplicado e o total`**; `trocar uma peça mantém o aplicado das que ficam e usa salePrice na nova`; `GetSaleProductDto expõe appliedPrice`; `KPI de venda usa COALESCE(applied_price, salePrice)`; `apagar o pedido deixa a venda com order_id nulo`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** migração, colunas, mapper (lê/grava `applied_price` por linha de `sale_products`), calculador, assinaturas das strategies (o terceiro parâmetro é opcional, então nenhum chamador atual muda) e as strategies de atualização (carregam os preços aplicados atuais antes de recalcular).
- [ ] **Step 4: Rodar** unit, integração de venda e KPI; `npm run api:generate`.
- [ ] **Step 5: Commit** `feat(sale): preço aplicado por peça e vínculo com o pedido`.

---

## Task 7: Confirmação do pedido (backend)

**Files:**
- Create: `backend/src/modules/order/domain/services/order-confirmation.ts`; `application/use-cases/preview-order-confirmation.use-case.ts`, `confirm-order.use-case.ts`; DTOs `ConfirmOrderDto`, `OrderConfirmationPreviewDto` em `order.dto.ts`.
- Modify: `order.controller.ts`, `order.module.ts` (importar `SaleModule`/`CreateSaleUseCase`, `PricingModule`), `order.repository.ts` e `.typeorm.repository.ts` (`saveRetiredQuantities`, transição com `confirmedAt`), `order-status.ts` e `SETTABLE_ORDER_STATUSES` (PATCH deixa de aceitar `CONFIRMED`: fica `[CONTACTED, LOST]`), `order.typeorm.entity.ts` (`confirmed_at timestamp NULL`, `price_kept_reason text NULL`).
- Create: `backend/src/shared/infra/database/migrations/1789081800000-AddOrderConfirmationFields.ts` (e registrar em `migrations/index.ts`).
- Test: `backend/test/unit/order/order-confirmation.spec.ts`, `confirm-order.spec.ts`, `backend/test/integration/order/confirm-order.integration.spec.ts`.

**Interfaces:**
- Consumes: `PricingService.currentPrices`, `CreateSaleUseCase.execute(dto, user, extras)`, `UpdateOrderStatus` (transição + carteira).
- Produces:
  ```ts
  GET  /orders/:id/confirmation-preview → OrderConfirmationPreviewDto (operationId previewOrderConfirmation)
  POST /orders/:id/confirm              → { saleId: string }          (operationId confirmOrder)
  OrderConfirmationPreviewDto { lines: { itemId, name, quantity, orderUnitPrice, currentUnitPrice, changed: boolean }[],
                                orderTotal: string, currentTotal: string, changed: boolean }
  ConfirmOrderDto {
    retired?: { itemId: string; quantity: number }[]
    pieces: { itemId: string; productIds: string[] }[]
    priceMode: 'CURRENT' | 'KEEP_ORDER'
    keepPriceReason?: string        // obrigatório (>= 5 caracteres) com KEEP_ORDER
    saleDate: Date; paymentMethod: PaymentMethod; numberInstallments: number; installmentsInterval: number
  }
  // order-confirmation.ts
  export function diffConfirmation(
    items: { id: string; name: string; quantity: number; unitPrice: string }[],
    current: Map<string, string>, // por productModelId — o chamador monta
    migrated: boolean
  ): OrderConfirmationPreviewDto['lines']
  ```
- Regras: pedido `migrated` nunca marca `changed` e usa o preço atual; `KEEP_ORDER` só para administração (403 para revendedora) e exige motivo; por item, `productIds.length === quantity - retiredQuantity` e cada peça precisa ser do modelo do item; ao menos uma peça no total (tudo retirado → 400, usar "Perdido"); o pedido precisa estar `NEW` ou `CONTACTED` (de `NEW` passa antes por `CONTACTED`, entrando na carteira); a venda sai pela strategy do papel (revendedora: peças do inventário dela; administração: estoque central) com `extras = { orderId, appliedPrices }` (preço por peça: o atual do modelo em `CURRENT`, o `unitPrice` do item em `KEEP_ORDER`).

- [ ] **Step 1: Testes puros** (`order-confirmation.spec.ts`): `sem mudança de preço changed é falso em todas as linhas`; `preço do modelo mudou marca a linha e o total`; `pedido migrado nunca marca mudança`; `totais consideram quantidade`.
- [ ] **Step 2: Testes do caso de uso** (`confirm-order.spec.ts`): `KEEP_ORDER por revendedora dá 403`; `KEEP_ORDER sem motivo dá 400`; `contagem de peças diferente de quantidade menos retirada dá 400`; `peça de outro modelo dá 400`; `tudo retirado dá 400`; `confirmação parcial grava retiredQuantity, cria a venda só com as peças escolhidas e total recalculado`; `pedido já CONFIRMED, LOST ou EXPIRED dá 409`; `de NEW passa por CONTACTED e a cliente entra na carteira`; `se a criação da venda falha, o status volta ao anterior`; `PATCH status com CONFIRMED dá 400`.
- [ ] **Step 3: Teste de concorrência** (integração, Postgres real): **`duas confirmações simultâneas do mesmo pedido criam uma venda só; a outra recebe 409`**; `administração confirma pedido seu com peças do estoque central e venda nasce PENDING`; `a venda criada guarda order_id e applied_price`.
- [ ] **Step 4: Rodar e ver falhar.**
- [ ] **Step 5: Implementar** `diffConfirmation`, os dois casos de uso e os endpoints (transição por compare-and-swap antes de criar a venda, com compensação se a venda falhar); remover `CONFIRMED` de `SETTABLE_ORDER_STATUSES` e ajustar `update-order-status.spec`.
- [ ] **Step 6: Rodar** unit e integração; `npm run api:generate`; `docker restart luxis-backend-1` e testar um pedido real com curl (login de dev dos seeds, sem imprimir senha).
- [ ] **Step 7: Commit** `feat(order): confirmação do pedido cria a venda (parcial, recálculo e preço mantido pela administração)`.

---

## Task 8: Carrinho no site

**Files:**
- Create: `site/src/lib/cart.ts`, `site/src/lib/cart.test.ts`, `site/src/components/cart/CartProvider.tsx`, `AddToCartButton.tsx`, `AddToCartButton.test.tsx`, `CartLink.tsx`, `CartView.tsx`, `CartView.test.tsx`, `site/src/app/[locale]/carrinho/page.tsx`.
- Modify: `site/src/components/catalog/ProductView.tsx` (troca `WantButton` por `AddToCartButton`), `site/src/components/layout/Header.tsx` (+ `Header.test.tsx`) e `navItems.ts` (indicador do carrinho), `site/src/app/[locale]/layout.tsx` (provider), `site/src/messages/pt.json` e `en.json`, `site/src/app/robots.ts` e `sitemap.ts` (carrinho fora do índice).

**Interfaces:**
- Produces:
  ```ts
  // lib/cart.ts — puro, sem React
  export const CART_STORAGE_KEY = 'luxis-cart:v1'
  export const CART_MAX_ITEMS = 20, CART_MAX_QUANTITY = 20
  export type CartItem = { slug: string; quantity: number }
  export function parseCart(raw: string | null): CartItem[]       // saneia; JSON inválido → []
  export function addItem(cart: CartItem[], slug: string, quantity?: number): CartItem[]  // soma, limita
  export function setQuantity(cart: CartItem[], slug: string, quantity: number): CartItem[] // 0 remove
  export function removeItem(cart: CartItem[], slug: string): CartItem[]
  export function removeSlugs(cart: CartItem[], slugs: string[]): CartItem[]
  export function cartCount(cart: CartItem[]): number              // soma das quantidades
  // CartProvider: useCart(): { items: CartItem[]; add; setQty; remove; removeMany; clear; count }
  ```
- O carrinho guarda **só slug e quantidade**. `CartView` busca nome, foto e preço de cada slug no catálogo público (preço apenas informativo; mostrar "o valor final é confirmado no pedido").

- [ ] **Step 1: Testes de `cart.ts`:** `parseCart de JSON inválido, de não-lista ou null devolve []`; **`parseCart descarta itens sem slug, com slug fora do padrão ou quantidade não inteira, e limita quantidade a 20 e itens a 20`**; `addItem soma quantidade do mesmo slug e respeita o limite de 20`; `addItem recusa o 21º item distinto (devolve o carrinho igual)`; `setQuantity 0 remove`; `removeSlugs remove vários`; `cartCount soma quantidades`.
- [ ] **Step 2: Testes de componentes:** `AddToCartButton adiciona e mostra "No carrinho"/link Ver carrinho`; `CartLink mostra a contagem e some o número quando vazio`; `CartView lista itens, altera quantidade, remove, e mostra estado vazio com link para o catálogo`; `CartView não mostra total como valor final`.
- [ ] **Step 3: Rodar e ver falhar:** `cd site && npx vitest run src/lib/cart.test.ts src/components/cart`.
- [ ] **Step 4: Implementar** `cart.ts`, o provider (lê `localStorage` só no cliente, evita erro de hidratação, ouve o evento `storage` para outras abas), os componentes e a página `/carrinho` (`noindex`), com textos em `pt`/`en`.
- [ ] **Step 5: Rodar** `npx vitest run`, `npx tsc --noEmit`, `npx biome lint`; conferir no Chrome headless (1280 e 390) a página da peça, o cabeçalho e `/carrinho`.
- [ ] **Step 6: Commit** `feat(site): carrinho no navegador (slug e quantidade)`.

---

## Task 9: Checkout no site

**Files:**
- Create: `site/src/components/cart/CheckoutButton.tsx`, `CheckoutButton.test.tsx`, `OrderPlaced.tsx`.
- Modify: `site/src/lib/account-api.ts` (+ `account-api.test.ts`), `site/src/components/cart/CartView.tsx`, `site/src/messages/*.json`.
- Delete: `site/src/components/catalog/WantButton.tsx` e `WantButton.test.tsx` (a lógica de sessão, login, perfil incompleto e `wa-opened` migra para o checkout).

**Interfaces:**
- Consumes: `useCart()`; `POST /api/backend/public/v1/orders` com `{ items: {slug, quantity}[] }`; `PATCH .../orders/:code/wa-opened`.
- Produces: `createOrder(input: { items: CartItem[] }): Promise<ApiResult<PublicOrderDto>>` (sobre o `ApiResult` atual; o 409 `ITEMS_UNAVAILABLE` expõe `unavailableSlugs: string[]` em `result.data`).

- [ ] **Step 1: Testes** (`CheckoutButton.test.tsx`, fetch falso): `sem sessão manda para /conta/entrar?next=/carrinho e não cria pedido`; `perfil incompleto manda para /conta/criar?etapa=perfil&next=/carrinho`; `sucesso limpa o carrinho e mostra o código e o link "Abrir o WhatsApp"`; `o corpo enviado tem só slug e quantidade (nenhum preço)`; `tocar em "Abrir o WhatsApp" chama wa-opened uma vez`; **`409 ITEMS_UNAVAILABLE remove do carrinho só os slugs listados, mantém os demais e mostra o aviso`**; `429 e erro de rede mostram a mensagem certa e mantêm o carrinho`; `carrinho vazio deixa o botão desabilitado`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** `createOrder`, `CheckoutButton` (porta o fluxo do antigo `WantButton`) e `OrderPlaced` (código em destaque e link do WhatsApp com `target=_blank rel=noopener`); remover `WantButton` e ajustar `ProductView`.
- [ ] **Step 4: Rodar** `cd site && npx vitest run && npx tsc --noEmit && npx biome lint`.
- [ ] **Step 5: Ponta a ponta no Chrome headless** contra o dev (cliente de seed): adicionar duas peças, fechar o pedido, conferir o código na tela, o link do WhatsApp (sem valores no texto) e o pedido em `/pt/home/orders` com os dois itens.
- [ ] **Step 6: Commit** `feat(site): fechar o carrinho cria o pedido e abre o WhatsApp`.

---

## Task 10: Pedidos no admin (lista, itens e conferência)

**Files:**
- Modify: `frontend/src/components/orders/admin-orders-table.tsx` e `my-orders-page.tsx` (colunas `Itens` e `Total`; busca por código, peça ou cliente continua), `admin-orders-page.tsx` (painel de detalhe), `lib/orders.ts` (`OrderAction` = `'CONTACTED' | 'LOST'`; `validNextStatuses` coerente com o backend), `hooks/use-orders.ts` (`useOrder(id)`, `useSetOrderItemAvailability()` com atualização otimista), `messages/pt.json` e `en.json`.
- Create: `frontend/src/components/orders/order-detail-panel.tsx`, `order-detail-panel.test.tsx`, `order-items-checklist.tsx`.

**Interfaces:**
- Consumes: `useGetOrder`, `useSetOrderItemAvailability` (gerados), `OrderDetailDto`.
- Produces: `<OrderDetailPanel orderId onClose onConfirm />` (usado também pela página da revendedora); `onConfirm(order)` abre o diálogo da Task 11.

- [ ] **Step 1: Testes** (`order-detail-panel.test.tsx`): `mostra itens com quantidade, preço unitário e subtotal, e o total`; `marcar "Não tenho" chama a API e mostra revendedoras próximas do item (nome e unidades, sem telefone nem distância)`; `item "Tenho" não mostra proximidade`; `Contatado e Perdido seguem as transições válidas e Confirmar só aparece em NOVO ou CONTATADO`; `pedido migrado mostra o selo "Pedido antigo"`; `revendedora vê só os próprios pedidos` (via página dela).
- [ ] **Step 2: Rodar e ver falhar:** `cd frontend && npx vitest run src/components/orders`.
- [ ] **Step 3: Implementar** o painel no padrão `DataTable` + detalhe (como suppliers/shipments), com alvos de 44 px e atualização otimista da conferência.
- [ ] **Step 4: Verificar:** `npx tsc --noEmit`, `npx vitest run`, `npx biome lint`; Chrome headless a 1280 e 390 px (lista e painel), com captura lida na ferramenta de imagem.
- [ ] **Step 5: Commit** `feat(admin): pedidos com itens e conferência tenho/não tenho`.

---

## Task 11: Diálogo de confirmação do pedido (admin e revendedora)

**Files:**
- Create: `frontend/src/components/orders/confirm-order-dialog.tsx`, `confirm-order-dialog.test.tsx`, `order-price-diff.tsx`.
- Modify: `frontend/src/hooks/use-orders.ts` (`useOrderConfirmationPreview(id, enabled)`, `useConfirmOrder()` que invalida pedidos e vendas), `order-detail-panel.tsx` (botão Confirmar), `messages/pt.json` e `en.json`.

**Interfaces:**
- Consumes: `OrderConfirmationPreviewDto`, `ConfirmOrderDto` (gerados), seletor de peças existente (`components/form/product-picker.tsx`, `ProductPicker`) filtrado pelo modelo do item, campos de pagamento e parcelas como em `sales/sale-create-form.tsx`.
- Produces: `<ConfirmOrderDialog order isAdmin open onClose />`.

- [ ] **Step 1: Testes:** `mostra a diferença de preço linha a linha quando o preço atual mudou e esconde quando não mudou`; `pedido migrado nunca mostra diferença`; `escolher peças exige exatamente quantidade menos retirada por item`; `retirar unidades reduz o número de peças exigido e o total`; `retirar tudo desabilita Confirmar e sugere Perdido`; `"Manter o preço do pedido" só aparece para administração e exige motivo`; `enviar chama confirm com priceMode CURRENT por padrão`; `sucesso fecha, avisa e atualiza lista e vendas`; `erro 409 (já confirmado) mostra mensagem e recarrega`.
- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar** o diálogo (em `FormShell` como os demais formulários).
- [ ] **Step 4: Verificar** com vitest, tsc, biome e Chrome headless (1280 e 390), confirmando um pedido de ponta a ponta e a venda resultante na tela de Vendas com o preço aplicado.
- [ ] **Step 5: Commit** `feat(admin): confirmar pedido gera a venda (parcial, diferença de preço e preço mantido)`.

---

## Task 12: Seeds, documentação, Ajuda, tour e verificação final

**Files:**
- Modify: `backend/src/shared/infra/database/seeds/accounts.seed.ts`, `main.seed.ts` (pedidos de exemplo com itens, um deles agendado para conferência e um migrado), `docs/LGPD.md`, `docs/API.md`, `docs/CARTEIRA.md`, `docs/DEVELOPMENT.md`, `docs/OPERATIONS.md` (incluir a nota das variáveis de ambiente que não mudaram de nome), `docs/README.md`, `docs/AWS-ATIVACAO.md`, `site/src/content/legal/privacy.ts`, `frontend/src/messages/pt.json` e `en.json` (Ajuda e tour), `frontend/src/components/onboarding/tour-steps.ts` (+ testes), `frontend/src/components/help/help-page.test.tsx`.
- Create: `docs/superpowers/plans/2026-12-06-carrinho-pedido.STATE.md`.

- [ ] **Step 1: Ajuda** (pt e en): tarefas "Atender um pedido do site" (abrir o pedido, conferir tenho/não tenho, o que fazer com o que falta: romaneio curto, transferência, devolução), "Confirmar um pedido" (peças, retirar o que falta, diferença de preço, pagamento) e a pergunta "Por que o valor do pedido mudou?"; seção "Carrinho e pedido" explicando o ID no WhatsApp e que valores nunca vão na mensagem. Atualizar o texto das buscas e palavras-chave.
- [ ] **Step 2: Tour:** atualizar os passos que falam de Leads para Pedidos (título e descrição) e manter a contagem esperada em `onboarding.test.tsx` e `tour-steps.test.ts`.
- [ ] **Step 3: Documentação e política de privacidade:** trocar "lead" por "pedido" onde é o registro; descrever itens, preço gravado, retenção (14 dias e 24 meses) e o que entra na exportação LGPD; registrar em `OPERATIONS.md` que `LEAD_RETENTION_ENABLED` e `LEADS_PER_CUSTOMER_PER_DAY` mantêm o nome.
- [ ] **Step 4: Seeds** com pedidos de 1 e de 3 itens; `backend/test/unit/seeds/*.spec.ts` ajustados.
- [ ] **Step 5: Verificação final:** `npm run api:check` (depois de commitar os gerados); `cd backend && npx tsc --noEmit && npx jest test/unit` e integração em Postgres real; `cd frontend && npx tsc --noEmit && npx vitest run`; `cd site && npx tsc --noEmit && npx vitest run`; `npx biome lint` na raiz; `npm run migration:drift` só com as 3 FKs de base; aplicar as migrações `1789081500000` a `1789081800000` sobre um dump do banco de dev (docker) e conferir a contagem de pedidos e itens antes e depois; Chrome headless a 1280 e 390 px cobrindo site (peça, carrinho, pedido feito) e admin (lista, painel, confirmação).
- [ ] **Step 6: Commit** `docs(order): ajuda, tour, LGPD, seeds e estado do projeto 1`.

---

## Self-review

- **Cobertura do spec:** carrinho no navegador (T8), pedido com preço gravado pelo servidor (T4), WhatsApp sem valores (T4), atribuição por cobertura e fallback para a administração (T4), conferência tenho/não tenho e quem tem perto (T5, T10), confirmação que cria a venda, parcial, com recálculo e preço mantido só pela administração (T7, T11), venda com preço por peça e vínculo (T6), `PricingService` único (T3), renomeação completa (T1, T2, T12), idempotência e substituição de pedidos NOVOS (T4), retenção e LGPD (T1, T4, T5, T12), migração de leads existentes sem aviso falso (T4, T7), pedido da administração com estoque central (T7), item inválido no fechamento com 409 (T4, T9), Ajuda e tour (T12).
- **Consistência de tipos:** `OrderStatus`/`OrderAction` (T1, T2, T7, T10), `OrderItemAvailability` (T4, T5), `QuotedLine`/`CartLine` (T3, T4), `SaleExtras` (T6, T7), `CartItem` (T8, T9), operationIds (T1 e as seguintes geram os hooks de T2, T10, T11).
- **Proporção:** o spec tem cerca de 150 linhas; o plano é maior porque lista arquivos, assinaturas e testes de 12 tarefas, e não traz corpos de código.
