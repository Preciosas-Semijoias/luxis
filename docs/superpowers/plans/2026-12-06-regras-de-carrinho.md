# Cupons e regras de carrinho (projeto 2b) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Regras de carrinho tipadas (desconto de pedido com faixas, compre X leve Y, combo) e cupons com limite de uso, avaliadas no servidor, mostradas na cotação do carrinho, gravadas no pedido e **rateadas por peça** na confirmação.

**Architecture:** Tabela `cart_rules` (tipo, código opcional, escopo, condições, limites, parâmetros por tipo) avaliada por um `CartRuleEngine` puro chamado pelo `PricingService` depois do preço por peça do 2a. O pedido grava o desconto por item e as regras aplicadas; a confirmação reavalia sobre as peças que saem, rateia o desconto em centavos exatos no `applied_price` por peça e consome o uso (`consumeUsage`) depois da troca de status. Admin ganha a aba "Regras e cupons"; o site ganha cotação pública do carrinho e o campo de cupom.

**Tech Stack:** NestJS + TypeORM (Postgres), Next.js (admin `frontend/`, site `site/`), orval (`api:generate`/`api:check`), Jest/Vitest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-06-regras-de-carrinho-design.md` (manda sobre o plano). Base: projeto 2a (`PricingService.quoteForCheckout/resolveForCatalog`, `consumeUsage/releaseUsage/remainingUnits` em `shared/infra/persistence/typeorm/usage-limit.ts`, `order_items.base_price/promotion_*`, confirmação com consumo depois do CAS).

## Global Constraints

- Dinheiro em **centavos inteiros** dentro do motor; strings de duas casas na borda (`"160.00"`). Percentual: desconto arredondado **para baixo** em centavos. Linha nunca abaixo de zero; total nunca negativo.
- Base de cálculo = preço por peça já resolvido (2a). Opção `excludePromoted` tira linhas com promoção do 2a do escopo da regra.
- Cupom = regra com `code` (normalizado: trim, maiúsculas, único); no máximo **um** cupom por pedido; regras sem código são automáticas.
- Ordem de aplicação: `priority` crescente, empate pela mais antiga (`created_at`); descontos somam sobre o **valor restante** de cada linha; regra `stackable = false` só vale se for a que dá o maior desconto total e então as demais não se aplicam.
- Rateio do desconto de uma regra: proporcional ao valor da linha elegível, resto em centavos para a linha de maior valor (empate: menor índice); dentro da linha, por unidade (diferença de 1 centavo nas primeiras unidades). `applied_price` da peça = preço unitário − desconto rateado; a soma dos `applied_price` das peças vendidas é exatamente o total do pedido recalculado.
- Uso só é consumido **na confirmação** (depois do CAS para CONFIRMED), com devolução em qualquer falha; `restam = max(0, max_uses − consumidos − reservados)` só para exibir (reservados = pedidos NEW/CONTACTED com a regra); consumo real checa `consumidos + 1 <= max_uses` e, por cliente, `redemptions da cliente < per_customer_uses`, na mesma transação.
- Regra vencida por tempo continua valendo para o pedido existente; esgotada ou acima do limite por cliente perde o desconto no diff e só a administração mantém (`KEEP_ORDER`). "Primeira compra" = sem venda confirmada anterior da cliente; avaliada no pedido e mantida na confirmação.
- Cotação pública: anônima permitida, com throttle; cliente logada habilita primeira compra e regras exclusivas. O servidor é a verdade; a cotação nunca grava nada.
- Texto pt-BR (site só pt-BR; admin pt/en com a mesma estrutura de chaves). Biome, nunca prettier. Alvos de toque ≥ 44 px. `api:check` limpo após o commit. Migrações novas a partir de `1789082000000`. Janelas de data em `timestamptz`.

## Review Focus

- Rateio exato: a soma dos descontos por peça é igual ao desconto total, sem centavo perdido ou criado, em carrinho de uma linha, de várias linhas, com quantidades e com regra que zera a linha.
- Confirmação parcial: faixas, compre X leve Y e combos que deixam de fechar com as peças retiradas perdem o desconto e o total bate.
- Dois pedidos disputando o último uso do cupom (e o último uso por cliente): só um mantém o desconto, o contador nunca passa de `max_uses`; reenvio do mesmo carrinho com cupom não duplica pedido nem reserva.
- Cupom inexistente, vencido, esgotado, exclusivo de outra cliente, ou com condição não atendida: a cotação devolve dica clara, o checkout nunca aplica silenciosamente e nunca devolve 500.
- Interação com o 2a: linha promocional + `excludePromoted`, excedente a preço normal, promoção que acaba entre pedido e confirmação, e preço final de linha que nunca fica abaixo de zero ou acima do base.

---

### Task 1: Esquema

**Files:**
- Create: migração `backend/src/shared/infra/database/migrations/1789082000000-CreateCartRules.ts`; entidades de domínio e TypeORM em `backend/src/modules/cart-rule/` e `shared/infra/persistence/typeorm/cart-rule/` (padrão do módulo `promotion`)
- Modify: registros de entidades/migrações; `usage-limit.ts` (aceitar `cart_rules.uses_consumed/max_uses` na whitelist); entidade TypeORM de `order_items`
- Test: unit e integração (Postgres real), spec de migração, ajustes nos specs que listam migrações

**Interfaces:**
- Produces: `cart_rules(id, name, kind 'ORDER_DISCOUNT'|'BUY_X_GET_Y'|'BUNDLE', code text null UNIQUE (índice único em UPPER(code)), starts_at, ends_at, ended_at null, scope jsonb {models: uuid[], categories: uuid[], all: bool}, exclude_promoted bool, stackable bool default true, priority int default 100, max_uses int null, uses_consumed int default 0, per_customer_uses int null, first_purchase_only bool, min_order_total numeric(12,2) null, min_items int null, params jsonb, created_by, created_at)` com CHECK (`uses_consumed <= max_uses`, `ends_at > starts_at`, `per_customer_uses >= 1`); `cart_rule_customers(rule_id, customer_id, PK composta)` (exclusiva de clientes); `cart_rule_redemptions(id, rule_id, order_id, customer_id, discount numeric(12,2), created_at, UNIQUE(rule_id, order_id))`; `order_applied_rules(id, order_id, rule_id null (SET NULL), code, name, total_discount numeric(12,2))`; `order_items.discount numeric(12,2) not null default 0`. `params` por tipo (validado no DTO da T7): `ORDER_DISCOUNT { discountKind: 'PERCENT'|'AMOUNT', value: string, maxDiscount?: string, tiers?: { by: 'ITEMS'|'TOTAL', min: string, value: string }[] }`; `BUY_X_GET_Y { buy: int, get: int, percentOff: string (padrão "100.00") }`; `BUNDLE { items: { productModelId: uuid, quantity: int }[], bundlePrice: string }`. Mesmos triggers/CHECKs plpgsql do 2a onde a regra depende do tipo (ver a abordagem usada na migração do 2a).

- [ ] **Step 1:** Testes: spec de migração (up, down, up; CHECKs recusam combinações inválidas; unicidade do código sem diferenciar maiúsculas); integração de `consumeUsage` sobre `cart_rules` (limite, concorrência pela última unidade). Ver falhar.
- [ ] **Step 2:** Implementar migração, entidades, whitelist; ajustar specs de migração que listam a última migração. Commit `feat(cart-rule): esquema de regras de carrinho e desconto por item`.
- [ ] **Step 3:** Suíte unit, Postgres real das pastas tocadas, drift (só as 3 FKs de base) e `tsc`.

### Task 2: Motor puro — desconto de pedido, faixas, escopo, combinação, rateio

**Files:**
- Create: `backend/src/modules/cart-rule/domain/cart-rule.types.ts`, `.../services/cart-rule-engine.ts`, `.../services/allocate-discount.ts`
- Test: `backend/test/unit/cart-rule/engine-order-discount.spec.ts`, `allocate-discount.spec.ts`

**Interfaces:**
- Produces: `EngineLine { index: number; productModelId: UUID; categoryId: UUID; quantity: number; unitCents: number; promoted: boolean }`; `EngineRule` (a regra com `kind`, escopo, condições, `params` tipados, `stackable`, `priority`, `createdAt`, `code`); `EngineContext { now: Date; isFirstPurchase: boolean; customerId: UUID | null; couponCode: string | null; eligibleCustomerIds: Map<ruleId, UUID[]> }`; `RuleResult { ruleId: UUID; discountCents: number; perLine: { index: number; cents: number }[]; hint?: string }`; `evaluateCart(lines: EngineLine[], rules: EngineRule[], ctx: EngineContext): { applied: RuleResult[]; totalDiscountCents: number; hints: CartHint[] }`; `allocateDiscount(lineTotalsCents: number[], discountCents: number): number[]` (proporcional, resto na maior linha) e `splitAcrossUnits(lineDiscountCents: number, quantity: number): number[]` (resto nas primeiras unidades).
- Esta tarefa implementa `ORDER_DISCOUNT` (percentual com teto, em reais, faixas por itens ou por total, valor mínimo, mínimo de peças, primeira compra, escopo por modelos/categorias/tudo, `excludePromoted`, janela de datas, exclusiva de clientes, cupom por código), prioridade e `stackable`. `hints`: `CartHint { ruleId, code?: string, kind: 'MISSING_TOTAL'|'MISSING_ITEMS'|'COUPON_UNKNOWN'|'COUPON_NOT_STARTED'|'COUPON_ENDED'|'COUPON_EXHAUSTED'|'COUPON_NOT_ELIGIBLE'|'COUPON_NOT_FIRST_PURCHASE', missingCents?: number, missingItems?: number }` (a esgotada e a usada pela cliente chegam como entrada de regra com `exhausted: true`; o motor só traduz em hint).

- [ ] **Step 1:** Testes com valores da spec: 10% com teto R$ 30 sobre R$ 400 → 3000 centavos; R$ 30 de desconto com mínimo R$ 300 e carrinho de R$ 299,99 → sem desconto e hint `MISSING_TOTAL` com 1 centavo; faixas (3 peças 10%, 5 peças 15%; 5 peças → 15%); desconto percentual arredondado para baixo (33,33% de R$ 100,01); linha nunca abaixo de zero; `excludePromoted`; escopo por categoria; primeira compra recusada para cliente com compra anterior; cupom por código sem diferenciar maiúsculas; dois descontos somam sobre o valor restante e não passam do total; regra não somável só vale se for a maior; prioridade e empate por `createdAt`; rateio: `allocateDiscount([10000, 5000, 5000], 1001)` soma exatamente 1001 com o resto na primeira linha, `splitAcrossUnits(1001, 3)` → `[334, 334, 333]`; propriedade: soma sempre igual para entradas aleatórias com semente fixa. Ver falhar.
- [ ] **Step 2:** Implementar motor e rateio (inteiros, sem float).
- [ ] **Step 3:** Testes verdes, `tsc`, commit `feat(cart-rule): motor de desconto de pedido, faixas, combinação e rateio`.

### Task 3: Motor puro — compre X leve Y e combo

**Files:**
- Modify: `cart-rule-engine.ts` (despacho por `kind`); Create: `.../services/buy-x-get-y.ts`, `.../services/bundle.ts`
- Test: `engine-bxgy.spec.ts`, `engine-bundle.spec.ts`

**Interfaces:**
- Produces: `evaluateBuyXGetY(lines, rule): RuleResult | null` (a cada `buy + get` unidades elegíveis do escopo, as `get` unidades **mais baratas** do grupo recebem `percentOff`; unidades expandidas por linha, ordenadas por preço crescente e índice; sobra que não completa grupo não conta) e `evaluateBundle(lines, rule): RuleResult | null` (nº de conjuntos completos = mínimo de `floor(qtd_carrinho/qtd_exigida)` por item; desconto = conjuntos × (soma dos preços unitários mais baixos do conjunto − `bundlePrice`), nunca negativo; distribui o desconto pelas unidades usadas). Ambos respeitam `excludePromoted`, janela, escopo/clientes e entram no `stackable`/prioridade do motor.

- [ ] **Step 1:** Testes: "compre 2 leve 1 grátis" com 3 unidades de preços 100/80/60 → desconto 6000; com 5 unidades só um grupo; mesmo modelo em duas linhas (promoção + normal) entra como unidades separadas; `percentOff` 50; combo colar + brinco por R$ 120 com soma R$ 150 → 3000; dois conjuntos completos → 6000; conjunto incompleto → null com hint; combo que custaria mais que a soma → null; interação com `excludePromoted`. Ver falhar.
- [ ] **Step 2:** Implementar; ligar ao despacho do motor.
- [ ] **Step 3:** Verde, commit `feat(cart-rule): compre X leve Y e combo no motor`.

### Task 4: Repositório e `PricingService.quoteCart`

**Files:**
- Create: `backend/src/modules/cart-rule/domain/repositories/cart-rule.repository.ts` (token `CART_RULE_REPOSITORY`), `.../infra/cart-rule.typeorm.repository.ts`, módulo
- Modify: `pricing.service.ts`, `pricing.types.ts`, `pricing.module.ts`
- Test: unit do serviço, integração do repositório (janela, reservados, redemptions por cliente, primeira compra)

**Interfaces:**
- Produces: `CartRuleRepository.findActive(now: Date, couponCode: string | null, customerId: UUID | null): Promise<(EngineRule & { reserved: number; usesConsumed: number; maxUses: number | null; customerRedemptions: number; perCustomerUses: number | null; exhausted: boolean })[]>` (regras automáticas ativas + a do cupom informado, janela `starts_at <= now < ends_at`, `ended_at IS NULL`, `reserved` = unidades de pedidos NEW/CONTACTED via `order_applied_rules`, em **uma** consulta), `hasConfirmedSale(customerId: UUID): Promise<boolean>`; `consume(manager, ruleId, customerId, orderId, discount): Promise<boolean>` e `release(manager, ruleId, orderId): Promise<void>` (consumo atômico + `cart_rule_redemptions`).
- `PricingService.quoteCart(input: { lines: CartLine[]; couponCode?: string | null; customerId?: UUID | null; now?: Date }): Promise<CartQuote>` com `CartQuote { lines: (QuotedLine & { discountCents: number; lineTotal: string })[]; unavailable: UUID[]; applied: { ruleId; code: string | null; name; discount: string }[]; hints: CartHint[]; total: string; subtotal: string }`. Reaproveita `quoteForCheckout` (linhas e divisão promoção/normal do 2a) e roda `evaluateCart`. `quoteForCheckout` continua existindo sem regras (usado pela confirmação do 2a).

- [ ] **Step 1:** Testes: cotação sem regras igual à de hoje; cupom válido, desconhecido, vencido, esgotado, exclusivo de outra cliente (`hints`); `reserved` somando só NEW/CONTACTED; primeira compra com e sem venda anterior; uma única consulta de regras por cotação. Ver falhar.
- [ ] **Step 2:** Implementar; evitar ciclo de módulos.
- [ ] **Step 3:** Suítes de pricing, cart-rule e promotion verdes (Postgres real), `tsc`, commit `feat(pricing): cotação do carrinho com regras e cupom`.

### Task 5: Cotação pública e checkout com cupom

**Files:**
- Create: `backend/src/modules/cart-rule/presentation/public-cart-quote.controller.ts` (`POST public/v1/cart/quote`, throttle, cliente opcional) + DTOs
- Modify: `create-order.use-case.ts`, DTO de criação do pedido (`coupon?: string`), `order.repository.ts` e `order.typeorm.repository.ts` (`routeAndCreate` grava `order_items.discount` e `order_applied_rules`), `order-idempotency.ts` (a chave inclui o código do cupom e os ids das regras aplicadas), leitura do pedido (itens com `discount`, pedido com `appliedRules`), `order-whatsapp.ts` (continua sem valores)
- Test: specs unitários, e2e do controller, integração do checkout

**Interfaces:**
- Consumes: `PricingService.quoteCart`. Produces: `POST /public/v1/cart/quote { items: { slug: string; quantity: number }[]; coupon?: string }` → `CartQuoteDto` (linhas por slug com `unitPrice`, `basePrice`, `discount`, `lineTotal`, promoção do 2a; `applied[]`, `hints[]`, `subtotal`, `total`); slug inexistente ou indisponível vai para `unavailable`; limites iguais aos do checkout (20 itens distintos, 1..20 por item). O checkout aplica as mesmas regras com o cupom informado, grava o desconto por item (rateio por linha com `allocateDiscount`) e as regras aplicadas; **cupom inválido não derruba o pedido**: o checkout responde 409 com o `hint` quando a cliente enviou um cupom que não se aplica, para o site avisar antes de abrir o WhatsApp. Reenvio idêntico (mesmos itens e cupom) na janela reaproveita o pedido, sem contar as reservas próprias da cliente (mesma regra do 2a).

- [ ] **Step 1:** Testes: cotação anônima e logada (primeira compra só logada); throttle; 400 em payload inválido; checkout com cupom grava `discount` por item e `order_applied_rules`; cupom inválido → 409 com hint; reenvio idêntico reaproveita o pedido; carrinho diferente cria pedido novo; mensagem do WhatsApp sem valores. Ver falhar.
- [ ] **Step 2:** Implementar; `npm run api:generate`.
- [ ] **Step 3:** Suítes, `api:check` após commit; commit `feat(order): cotação pública do carrinho e checkout com cupom`.

### Task 6: Confirmação com regras e rateio por peça

**Files:**
- Modify: `confirm-order.use-case.ts`, `preview-order-confirmation.use-case.ts`, `order-confirmation.ts` (`diffConfirmation` com regras), `order.typeorm.repository.ts` (leituras), criação da venda com `appliedPrices` por peça já rateados
- Test: unit e integração Postgres (inclui concorrência real)

**Interfaces:**
- Consumes: `evaluateCart`, `allocateDiscount`, `splitAcrossUnits`, `CartRuleRepository.consume/release`. Fluxo: recalcula as regras sobre as unidades que **saem na venda** (quantidade − retiradas) com o preço do pedido (ou o preço atual quando o item cai para base) → CAS para CONFIRMED → consome cada regra com limite (`consume` verdadeiro mantém o desconto; falso → a regra sai do recálculo, entra no diff como `ruleLost`) e registra a redenção; falha depois do CAS reverte a confirmação e `release` das regras consumidas. Regras do pedido que venceram por tempo continuam valendo; as que o recálculo não satisfaz mais (faixa, X leve Y, combo, mínimo) saem com motivo no diff. `KEEP_ORDER` (só administração) mantém o desconto gravado no pedido sem exigir o limite. O `applied_price` de cada peça = preço unitário da linha − desconto rateado por unidade; a soma das peças vendidas é igual ao total recalculado.
- Preview calcula o mesmo sem consumir e sem contar reservas alheias (consumo real só checa `consumidos + 1 <= max_uses`).

- [ ] **Step 1:** Testes: confirmação total com cupom (soma dos `applied_price` == total recalculado, centavos exatos); parcial que desfaz a faixa e o X leve Y; combo que deixa de fechar; cupom esgotado antes da confirmação (`ruleLost`, preço sem desconto); uso por cliente excedido; `KEEP_ORDER`; falha ao criar a venda libera os usos; concorrência real pelo último uso (exatamente um mantém o desconto, contador não passa do limite); duas confirmações do mesmo pedido (uma venda). Ver falhar.
- [ ] **Step 2:** Implementar; atualizar DTO do preview/diff e regenerar contrato.
- [ ] **Step 3:** Suíte unit e Postgres real completas (0 puladas), `api:check`, commit `feat(order): confirmação aplica regras de carrinho e rateia por peça`.

### Task 7: API admin de regras e cupons

**Files:**
- Create: `backend/src/modules/cart-rule/application/` (DTOs por tipo com validação cruzada, use cases `create`, `update`, `end`, `duplicate`, `get-page`, `get`), `presentation/cart-rule.controller.ts` (`/cart-rules`, só administração, `@CheckPolicies` em **cada** rota)
- Test: unit dos use cases, e2e de autorização (401/403 em todas as rotas, token de revendedora e de cliente), integração

**Interfaces:**
- Produces: `POST /cart-rules`, `PATCH /cart-rules/:id`, `POST /cart-rules/:id/end`, `POST /cart-rules/:id/duplicate` (rascunho não gravado, `code` vazio), `GET /cart-rules/page` (filtros `status`, `kind`, `q`), `GET /cart-rules/:id` com `status` calculado `SCHEDULED|ACTIVE|ENDED|EXHAUSTED` e `usage { consumed, reserved, remaining, perCustomer }`. Validações 400 pt-BR: parâmetros do tipo, percentual entre 0 e 100 exclusivo de 100, valores com teto de dígitos, `max_uses` até 1.000.000, código com 3 a 32 caracteres `[A-Z0-9_-]`, `ends_at > starts_at`, X e Y inteiros positivos, combo com ao menos 2 unidades e preço fechado menor que a soma dos preços atuais. Edição: depois de começar só nome, fim, aumento de `max_uses` e de `per_customer_uses`; antes, tudo; reconferido sob `FOR UPDATE` na transação (lição do 2a); código duplicado → 409.

- [ ] **Step 1:** Testes por regra acima, incluindo a corrida da edição e autorização em todas as rotas. Ver falhar.
- [ ] **Step 2:** Implementar; `api:generate`.
- [ ] **Step 3:** Suítes, `api:check` após commit; commit `feat(cart-rule): API admin de regras e cupons`.

### Task 8: Admin — aba "Regras e cupons" e pedidos

**Files:**
- Create: `frontend/src/components/cart-rules/{cart-rules-table,cart-rule-detail-panel,cart-rule-form-dialog}.tsx` (+ testes), `frontend/src/hooks/use-cart-rules.ts`, `frontend/src/lib/cart-rules.ts`
- Modify: página de Promoções (duas abas: "Preços por peça" e "Regras e cupons"), `order-detail-panel.tsx` e `confirm-order-dialog.tsx` (regras aplicadas, desconto por item, `ruleLost`), `pt.json`/`en.json`, chaves de query

**Interfaces:**
- Padrão da página de Promoções (DataTable + painel + `FormShell`); formulário por tipo com os campos da T1/T7 e **prévia** sobre um carrinho de exemplo (usa o mesmo cálculo em TypeScript espelhado de forma simples só para a prévia, ou uma chamada à cotação do admin; escolher a mais barata e dizer no relatório); copiar código, duplicar e encerrar com confirmação; erros 400 no formulário.

- [ ] **Step 1:** Testes: lista com estado, tipo, código, janela e usos; formulário mostra os campos certos por tipo e recusa 100%; edição pós-início trava campos; painel do pedido mostra regras aplicadas e o rateio; diálogo mostra `ruleLost`. Ver falhar.
- [ ] **Step 2:** Implementar; i18n pt/en idêntico.
- [ ] **Step 3:** `vitest`, `tsc`, Biome; olhar em Chrome headless 1280/390; commit `feat(admin): regras de carrinho e cupons`.

### Task 9: Site — cupom, cotação e descontos no carrinho

**Files:**
- Modify: `site/src/components/cart/{CartView,CartDrawer,CartProvider,CheckoutButton,PriceLines}.tsx`, drawer de adicionar (mostra o efeito do carrinho quando houver), `site/src/lib/cart.ts` (estado do cupom), cliente da API pública
- Create: `site/src/components/cart/CouponField.tsx`, `DiscountSummary.tsx`, `site/src/lib/use-cart-quote.ts` (+ testes)

**Interfaces:**
- Consome `POST /public/v1/cart/quote`. O carrinho passa a mostrar o preço **da cotação do servidor** (linhas, descontos por regra com nome, subtotal e total) com debounce e estado de carregamento sem piscar; `CouponField` ("Tenho um cupom", aplicar/remover, mensagem do `hint`); `hints` de "faltam R$ X" como nudge discreto; falha de rede mostra o último valor com aviso "valor sujeito a conferência"; o checkout envia o cupom e, em 409 com hint, mostra a mensagem sem abrir o WhatsApp; o cupom fica guardado no navegador junto do carrinho (sem dado pessoal) e some quando inválido.

- [ ] **Step 1:** Testes: aplicar cupom válido e inválido; remover; hints; debounce e cancelamento de resposta antiga; total do servidor mostrado; 409 do checkout; cupom persistido e descartado. Ver falhar.
- [ ] **Step 2:** Implementar.
- [ ] **Step 3:** `vitest`, `tsc`, Biome; Chrome headless 1280/390 (drawer do carrinho com cupom e desconto); commit `feat(site): cupom e descontos do carrinho`.

### Task 10: Seeds, docs, Ajuda e tour, verificação final

**Files:**
- Modify: seeds de dev (um cupom limitado ativo, uma regra automática de faixa, um compre 2 leve 1, um combo, uma primeira compra, uma encerrada), `docs/` (API, OPERATIONS, DEVELOPMENT, LGPD: o cupom não guarda dado pessoal além do vínculo cliente/pedido; README), Ajuda e tour do admin pt/en (tipos de regra, cupom, estados, consumo na confirmação, rateio, `KEEP_ORDER`, edição), política/termos do site só se citarem preço, STATE `docs/superpowers/plans/2026-12-06-regras-de-carrinho.STATE.md`

- [ ] **Step 1:** Seeds, docs, Ajuda/tour e STATE (rulings e limites aceitos: um cupom por pedido, sem brinde, consumo fora da transação da venda, cupom de revendedora só relatório, devolução/cancelamento não devolve uso).
- [ ] **Step 2:** Verificação final: `api:check` após commit; unit e Postgres real completos (0 puladas); `vitest` frontend e site; `tsc` dos três; Biome por pastas; drift (3 FKs de base); migração sobre cópia do dump (up/down/up) em banco descartável; seeds em banco descartável duas vezes; Chrome 1280/390 de admin e site.
- [ ] **Step 3:** Commits `docs(cart-rule): seeds, documentação, Ajuda e tour` e `docs(cart-rule): estado do projeto 2b`.
