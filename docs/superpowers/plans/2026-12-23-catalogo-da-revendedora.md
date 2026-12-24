# Catálogo da revendedora — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** a revendedora ativa um link `/r/<código>` que mostra o catálogo público só com as peças dela, e o pedido feito ali vai para ela.

**Architecture:** um código por revendedora em `users.catalog_code`; rotas públicas `/public/v1/reseller-catalogs/:code/...` que reaproveitam os casos de uso do catálogo com um escopo `resellerId`; o pedido leva `catalogCode` e pula o roteamento; no site, rotas `/r/[code]` e um escopo guardado em `sessionStorage`.

**Tech Stack:** NestJS 11, TypeORM, PostgreSQL, Next 16, React 19, next-intl, Orval, Jest (backend), Vitest (site e painel).

**Spec:** `docs/superpowers/specs/2026-12-23-catalogo-da-revendedora-design.md`

## Antes de começar

O endurecimento de segurança já está na `main` (PR #29, `82fc6bcc`) e a branch foi rebaseada sobre ele. Testes HTTP autenticados seguem o que a `main` faz agora (versão do token: `backend/test/unit/helpers/token-accounts.ts`).

## Global Constraints

- Trabalhar só em `/Volumes/nm790/Documentos/git-luxis-catalogo`, branch `feat/catalogo-revendedora`.
- Código do link: 12 caracteres de `abcdefghjkmnpqrstuvwxyz23456789`, aleatório (`crypto.randomInt`). Regex: `^[abcdefghjkmnpqrstuvwxyz23456789]{12}$`.
- Resposta pública nunca traz número de série, custo, quantidade, endereço, coordenadas, telefone ou id de usuário. O único dado novo é o primeiro nome.
- Peça visível no link: regra do catálogo geral **e** ao menos uma unidade `ASSIGNED` em `inventory_products` da dona.
- Link válido: papel `RESELLER`, status `ACTIVE`, código igual, telefone que `normalizeWhatsapp` aceita.
- Textos, exatos: "Peças disponíveis com {name}"; "Este catálogo não está mais disponível. Fale com quem te enviou."; "Esta peça não está mais disponível".
- Site só em `pt-BR` (`site/src/messages/pt-BR.json`); painel em `frontend/src/messages/pt.json` e `en.json`.
- Sem dependência nova e sem infraestrutura nova. Formatador: `npx biome format --write <arquivos>`; nunca Prettier.
- Commits terminam com `Co-Authored-By: Claude Sonnet 5.6 <noreply@anthropic.com>`.

## Review Focus

- Revendedora desativada ou com papel trocado depois de compartilhar: o link responde como inexistente (Task 1).
- Código malformado ou gigante na URL: 404, sem consultar o banco (Task 2).
- `?next=/r/<código>/carrinho` depois do login volta ao carrinho do link (Task 5).
- `sessionStorage` bloqueado (modo privado): dentro de `/r/` tudo funciona; fora, o site se comporta como geral, sem erro (Task 4).
- Modelo com slug `carrinho` ficaria escondido pela rota do carrinho do link: a página da peça dele precisa continuar acessível no catálogo geral e o card no link não pode levar ao carrinho (Task 4).

---

### Task 1: Código do link (banco, repositório, rotas da revendedora)

**Files:**
- Create: `backend/src/shared/infra/database/migrations/1789083200000-AddResellerCatalogLink.ts` (registrar em `migrations/index.ts`)
- Create em `backend/src/modules/reseller-catalog/`: `domain/catalog-code.ts`, `domain/reseller-catalog.repository.ts`, `infra/reseller-catalog.typeorm.repository.ts`, `application/use-cases/manage-catalog-link.use-case.ts`, `application/dtos/reseller-catalog.dto.ts`, `presentation/reseller-catalog-link.controller.ts`, `reseller-catalog.module.ts`
- Create: `backend/src/shared/infra/auth/policies/user/manage-catalog-link.policy.ts` (igual a `update-orders-opt-in.policy.ts`)
- Modify: `user.typeorm.entity.ts` (coluna com `select: false`; **não** entra na entidade de domínio nem no mapper), `order-assigned-by.enum.ts`, `app.module.ts`, `migrations/index.ts`, entidade/`@Check` de `orders` se existir
- Test: `backend/test/unit/reseller-catalog/catalog-link.spec.ts`, `backend/test/integration/reseller-catalog/reseller-catalog.integration.spec.ts`

**Interfaces — Produces:**
```ts
generateCatalogCode(): string
CATALOG_CODE_PATTERN: RegExp
interface CatalogOwner { resellerId: UUID; firstName: string; phone: string }
abstract class ResellerCatalogRepository {
  findActiveOwner(code: string): Promise<CatalogOwner | null>   // fora do padrão: null sem consultar
  getCode(resellerId: UUID): Promise<string | null>
  setCode(resellerId: UUID, code: string | null): Promise<void>
  findHeldModelIds(resellerId: UUID, modelIds: UUID[]): Promise<Set<UUID>>  // ASSIGNED no estoque dela
}
RESELLER_CATALOG_REPOSITORY = 'ResellerCatalogRepository'   // exportado pelo módulo
OrderAssignedBy.CATALOG_LINK = 'CATALOG_LINK'
```
Rotas privadas (autenticação atual): `GET | POST | DELETE users/me/catalog-link` → `{ code: string | null }`. `POST` sempre gera um código novo. `operationId`: `getMyCatalogLink`, `rotateMyCatalogLink`, `disableMyCatalogLink`.

**Migração:** `users.catalog_code varchar(12) NULL`; índice único parcial `IDX_users_catalog_code ... WHERE catalog_code IS NOT NULL`; recriar `CHK_orders_assigned_by` com os três valores atuais mais `CATALOG_LINK`. `down` apaga os `CATALOG_LINK` trocando para `FALLBACK_ADMIN` antes de restaurar a restrição.

- [ ] **Step 1: testes unitários que falham**
```ts
it('gera 12 caracteres do alfabeto, sem repetir em 1000 sorteios', ...)
  // expect(code).toMatch(CATALOG_CODE_PATTERN); expect(new Set(codes).size).toBe(1000)
it('POST gera código e o segundo POST troca', ...)        // expect(second.code).not.toBe(first.code)
it('DELETE devolve code null', ...)
it('quem não é RESELLER recebe 403', ...)
it('telefone que não vira WhatsApp: 409 PHONE_REQUIRED, nada gravado', ...)
it('respostas de usuário (lista e detalhe) não têm catalogCode', ...)
```
- [ ] **Step 2: testes em Postgres real** (padrão de `region-stock.integration.spec.ts`, `createMigratedTempDb`)
```ts
it('findActiveOwner acha a dona ativa e devolve só o primeiro nome')
it('devolve null para inativa, papel trocado, telefone inválido, código trocado e código desativado')
it('findHeldModelIds: só ASSIGNED dela; ignora SOLD, IN_STOCK e de outra revendedora')
it('a restrição de orders aceita CATALOG_LINK')
```
- [ ] **Step 3: rodar e ver falhar** — `npm --prefix backend test -- reseller-catalog`
- [ ] **Step 4: implementar.** O `findActiveOwner` usa SQL direto e `normalizeWhatsapp` de `order/domain/services/order-whatsapp.ts`.
- [ ] **Step 5: verificar** — os testes acima passam; a suíte de integração com `LUXIS_PG_TEMP_DB=1 DB_PORT=5433`; `npm --prefix backend run migration:run` e `migration:drift` (só as 3 FKs de base); `migrations-index.spec` passa.
- [ ] **Step 6: commit** `feat(backend): link de catálogo da revendedora`

### Task 2: Catálogo público com escopo

**Files:**
- Modify: `catalog-query.repository.ts`, `catalog.typeorm-query.repository.ts`, `list-catalog.use-case.ts`, `get-catalog-item.use-case.ts`, `list-public-categories.use-case.ts`, `catalog.module.ts` (exportar os três casos de uso)
- Create: `backend/src/modules/reseller-catalog/presentation/public-reseller-catalog.controller.ts`
- Test: `backend/test/unit/reseller-catalog/public-reseller-catalog-http.spec.ts`, ampliar o spec de integração da Task 1

**Interfaces:**
- Consumes: `ResellerCatalogRepository.findActiveOwner`
- Produces: `CatalogListFilter.resellerId?: UUID`; `findBySlug(slug, resellerId?)`; `listCategories(resellerId?)`; `ListCatalogUseCase.execute(query, resellerId?)`; `GetCatalogItemUseCase.execute(slug, resellerId?)`; `ListPublicCategoriesUseCase.execute(resellerId?)`

Rotas públicas (`@Public()`, `@ApiTags('public')`, mesmo `@Throttle` do catálogo, **sem** `CacheInterceptor`, `Cache-Control: private, no-store`):

| Rota | operationId | Resposta |
|---|---|---|
| `GET public/v1/reseller-catalogs/:code` | `getPublicResellerCatalog` | `{ resellerName: string }` |
| `GET .../:code/items` | `listPublicResellerCatalogItems` | `PublicCatalogPageDto` |
| `GET .../:code/items/:slug` | `getPublicResellerCatalogItem` | `PublicCatalogItemDto` |
| `GET .../:code/categories` | `listPublicResellerCatalogCategories` | `PublicCatalogCategoryDto[]` |

Código sem dona: 404 igual em todas. O filtro de estoque entra em `visibleModels(resellerId?)` como semi-join `IN` (roda em pg-mem). `findVisibleByModelIds` e `featured` seguem sem escopo.

- [ ] **Step 1: testes que falham**
```ts
it('lista só o que está ASSIGNED com a dona; fora: de outra, IN_STOCK, SOLD, sem foto, não publicado')
it('por slug, por slug antigo, categorias e ?campaign= respeitam o escopo')
it('código inexistente, desativado ou malformado: 404 (malformado sem chamar o repositório)')
it('a resposta tem exatamente as chaves do catálogo geral; /:code tem só resellerName')
it('as rotas gerais continuam listando tudo')
```
- [ ] **Step 2: rodar e ver falhar** — `npm --prefix backend test -- reseller-catalog`
- [ ] **Step 3: implementar**
- [ ] **Step 4: verificar** — `npm --prefix backend test -- reseller-catalog catalog` passa, inclusive em Postgres real
- [ ] **Step 5: gerar contrato e commitar** — `npm run api:generate`; commit `feat(backend): catálogo público restrito à revendedora` com `openapi.json`, `frontend/src/api`, `openapi.d.ts`, `site/src/api`; depois `npm run api:check` limpo

### Task 3: Pedido pelo link

**Files:**
- Modify: `order.dto.ts`, `public-order.controller.ts`, `create-order.use-case.ts`, `order.repository.ts`, `order.typeorm.repository.ts`, `order-idempotency.ts`, `order.module.ts`, `promotion.repository.ts`, `promotion.typeorm.repository.ts`, `frontend/src/components/orders/admin-orders-table.tsx` + mensagens (`assignedBy.CATALOG_LINK`: "Link da revendedora" / "Reseller link")
- Test: `backend/test/unit/order/create-order-catalog.spec.ts`, ampliar `order-routing.integration.spec.ts` e `create-order-promotion.integration.spec.ts`

**Interfaces:**
- Consumes: `findActiveOwner`, `findHeldModelIds`, `OrderAssignedBy.CATALOG_LINK`
- Produces: `CreateOrderDto.catalogCode?: string` (`@Matches(CATALOG_CODE_PATTERN)`); `CreateOrderUseCase.execute(principal, items, coupon?, catalogCode?)`; `RouteOrderCommand.catalogOwner?: { id: UUID; phone: string } | null`; `orderItemsKey(lines, { couponCode, ruleIds, catalogResellerId? })` (sem o campo, a chave é idêntica à de hoje; com ele, acrescenta `#l:<id>`); `ReservationExclusion.catalogResellerId?: UUID | null`

Regras:
- Código sem dona → `409 CATALOG_UNAVAILABLE` (exceção nova, no padrão de `ItemsUnavailableException`); nada é criado nem roteado.
- Modelo que a dona não tem (`findHeldModelIds`) entra em `unavailableSlugs`, na ordem pedida.
- Com `catalogOwner`: `reseller_id` = dona, `assigned_by` = `CATALOG_LINK`, `distance_km` nulo, sem candidatas e sem mexer em `last_order_at`. `orders_opt_in` e coordenadas são irrelevantes.
- Canal = (link de uma dona) ou (geral). A expiração de `NEW` anteriores e a exclusão de reservas na cotação valem só dentro do mesmo canal: geral é `assigned_by <> 'CATALOG_LINK'`. A reserva de promoção vem de `promotion/infra/reserved-units.sql.ts` (NEW só segura por 48 h): o filtro de canal entra no `andWhere` que `findCandidates` passa, sem mudar a regra para os demais.

- [ ] **Step 1: testes que falham**
```ts
it('pedido com catalogCode vai para a dona, assignedTo RESELLER, waUrl com o número dela')
it('código desativado: CATALOG_UNAVAILABLE e nenhum pedido')
it('peça que a dona não tem: ITEMS_UNAVAILABLE com o slug')
it('quantidade acima do estoque dela é aceita')
it('chave sem catalogResellerId é igual à anterior')                 // expect(key).toBe(md5('id:1'))
// Postgres real
it('mesmo carrinho no geral e no link: dois pedidos; reenvio no link reaproveita')
it('pedido no link não expira o NEW do geral, e vice-versa')
it('pedido no link não altera last_order_at')
it('promoção com limite: a reserva do pedido aberto no geral conta na cotação do link')
```
- [ ] **Step 2: rodar e ver falhar** — `npm --prefix backend test -- order`
- [ ] **Step 3: implementar**
- [ ] **Step 4: verificar** — `npm --prefix backend test` inteiro, mais Postgres real; `npm --prefix frontend test -- admin-orders-table`
- [ ] **Step 5: gerar contrato e commitar** — `npm run api:generate`; commit `feat(backend): pedido pelo link vai para a revendedora`

### Task 4: Site — escopo da visita e páginas do link

**Files:**
- Create: `site/src/lib/catalog-scope.ts`, `site/src/components/scope/CatalogScopeProvider.tsx`, `ScopedButton.tsx`, `site/src/app/_lib/reseller-catalog-data.ts`, `site/src/app/[locale]/r/[code]/page.tsx`, `r/[code]/[slug]/page.tsx`, `site/src/components/catalog/CatalogUnavailable.tsx`
- Modify: `app/_lib/catalog-params.ts`, `components/catalog/{CatalogView,ProductCard,ProductView}.tsx`, `components/campaign/CampaignHeader.tsx`, `proxy.ts`, `messages/pt-BR.json`
- Test: `lib/catalog-scope.test.ts`, `components/scope/CatalogScopeProvider.test.tsx`, `app/reseller-catalog-pages.test.tsx`, `proxy.test.ts`

**Interfaces:**
- Consumes: clientes Orval da Task 2
- Produces:
```ts
CATALOG_SCOPE_KEY = 'luxis-catalog-scope:v1'        // sessionStorage
codeFromPath(pathname: string): string | null        // /r/<code>[/...], com ou sem /pt-BR
scopedHref(code: string | null, href: string): string
useCatalogScope(): { code: string | null; ready: boolean; href: (to: string) => string }
catalogHref(params: Partial<CatalogParams>, base = '/catalogo'): string
getResellerCatalog(code): Promise<{ state: 'found'; name: string } | { state: 'not-found' } | { state: 'error' }>   // cache: 'no-store'
getResellerCatalogPage(code, params), getResellerCategories(code), getResellerCatalogItem(code, slug)   // revalidate 60, como catalog-data.ts
// toda busca do servidor parte de serverFetchOptions() (app/_lib/server-fetch.ts): leva o segredo que dá o teto maior.
// No getResellerCatalog, manter headers e signal, trocando `next` por cache: 'no-store'.
```
`scopedHref` com código: `/` e `/catalogo` → `/r/<code>`; `/catalogo?q` → `/r/<code>?q`; `/catalogo/<slug>` → `/r/<code>/<slug>` (se `<slug>` for `carrinho`, mantém `/catalogo/carrinho`); `/carrinho` → `/r/<code>/carrinho`; o resto não muda. Dentro de `/r/`, o código vem do caminho (também no servidor) e é gravado na sessão; fora, vem da sessão depois de montar. `<CatalogScopeProvider>` entra no `layout.tsx` envolvendo o `CartProvider`.

Páginas: `generateMetadata` com `robots: { index: false, follow: false }`, sem canonical e sem JSON-LD (`ProductView` ganha `jsonLd?: boolean`). `CatalogView` ganha `base?: string` e `ownerName?: string`: título "Peças disponíveis com {name}"; com campanha ativa, o cabeçalho é o da campanha e a frase aparece como linha acima dos filtros. `CatalogUnavailable` cobre link inválido e peça fora do estoque (esta com botão "Ver catálogo" para `/r/<code>`). `proxy.ts`: o limite por IP (`CATALOG_PAGE`, hoje só `/catalogo`) passa a valer também para `/r/`, e o `matcher` ganha `/r/:path*` e `/pt-BR/r/:path*`.

- [ ] **Step 1: testes que falham**
```ts
expect(scopedHref('abcdefgh2345', '/catalogo?campanha=natal')).toBe('/r/abcdefgh2345?campanha=natal')
expect(scopedHref(null, '/catalogo/anel')).toBe('/catalogo/anel')
expect(scopedHref('abcdefgh2345', '/catalogo/carrinho')).toBe('/catalogo/carrinho')
expect(scopedHref('abcdefgh2345', '/sobre')).toBe('/sobre')
it('guarda o código ao entrar em /r/ e o mantém em /sobre')
it('sessionStorage que lança erro não quebra: dentro de /r/ vale, fora fica geral')
it('listagem do link: título com o nome, noindex, e nenhum href começa com /catalogo ou é /carrinho')
it('link inválido mostra o texto de indisponível; peça fora do estoque mostra o dela')
it('proxy devolve 429 em /r/<code> depois do teto')
```
- [ ] **Step 2: rodar e ver falhar** — `npm --prefix site test`
- [ ] **Step 3: implementar**
- [ ] **Step 4: verificar** — `npm --prefix site test` passa; `cd site && npx tsc --noEmit`
- [ ] **Step 5: commit** `feat(site): catálogo da revendedora em /r/<código>`

### Task 5: Site — carrinho, pedido e o que some dentro do link

**Files:**
- Create: `site/src/app/[locale]/r/[code]/carrinho/page.tsx`
- Modify: `lib/cart.ts`, `components/cart/{CartProvider,CartView,CartDrawer,CheckoutButton,CartLink}.tsx`, `components/layout/{Header,Footer}.tsx`, `components/favorites/{FavoriteButton,FavoritesLink}.tsx`, `components/catalog/{RegionStock,ProductView}.tsx`, `app/_components/HomeView.tsx`, `app/[locale]/{sobre,contato,seja-revendedora,not-found}.tsx` (ou `page.tsx`), `app/globals.css`, `app/[locale]/layout.tsx`, `messages/pt-BR.json`
- Test: `lib/cart.test.ts`, `components/cart/{CartView,CheckoutButton}.test.tsx`, `components/layout/{Header,Footer}.test.tsx`, `lib/safe-next.test.ts`

**Interfaces:**
- Consumes: `useCatalogScope`, `ScopedButton`, `CreateOrderDto.catalogCode`, `getPublicResellerCatalogItem`
- Produces: `cartStorageKeys(code: string | null): { cart: string; coupon: string }` — sem código, `CART_STORAGE_KEY` e `COUPON_STORAGE_KEY`; com código, os mesmos com o sufixo `:r:<code>`

Regras:
- `CartProvider` usa as chaves do escopo, relê ao mudar de escopo e fica `ready: false` até o escopo estar pronto (nunca grava no carrinho errado).
- Em `site/src/app/api/backend/[...path]/route.ts`, `public/v1/reseller-catalogs` entra em `NO_STORE_PREFIXES` (teste no spec do proxy, ou crie um).
- `CartView` busca a peça em `reseller-catalogs/<code>/items/<slug>` quando há escopo; o cache interno é zerado ao mudar de escopo.
- `CheckoutButton` envia `catalogCode`, usa o carrinho escopado no `next=` e trata `409 CATALOG_UNAVAILABLE` com a mensagem de link indisponível, sem limpar o carrinho.
- Ocultar no escopo, sem piscar: `CatalogScopeProvider` mantém `data-catalog-scope` no `<html>` e um script inline no `<head>` o define antes da pintura (lendo caminho e sessão, em `try`); `globals.css`: `[data-catalog-scope] [data-general-only] { display: none !important }`. Marcar com `data-general-only`: WhatsApp da administração (rodapé, home, contato, seja-revendedora, página da peça, inclusive o botão alternativo do Instagram na peça), destaques da home, favoritar, link de favoritos e `RegionStock`.
- Logo, menu "Catálogo"/"Início" e todo botão de catálogo ou carrinho passam por `href()` / `ScopedButton`.

- [ ] **Step 1: testes que falham**
```ts
expect(cartStorageKeys('abcdefgh2345').cart).toBe('luxis-cart:v1:r:abcdefgh2345')
it('carrinho do link não vê o geral e vice-versa; cupom também')
it('checkout no link envia catalogCode e manda para next=/r/<code>/carrinho')
it('CATALOG_UNAVAILABLE mostra o aviso e mantém o carrinho')
it('safeNext aceita /r/abcdefgh2345/carrinho')
it('no escopo, header leva logo e Catálogo para /r/<code>')
it('WhatsApp do rodapé, favoritos e destaques têm data-general-only')
```
- [ ] **Step 2: rodar e ver falhar** — `npm --prefix site test`
- [ ] **Step 3: implementar**
- [ ] **Step 4: verificar** — `npm --prefix site test`, `npx tsc --noEmit`, e `grep -rn "href=\"/catalogo\|href=\"/carrinho" site/src --include='*.tsx'` sem link fora de `ScopedButton`/`href()`
- [ ] **Step 5: commit** `feat(site): carrinho e pedido dentro do link`

### Task 6: Painel, documentos e verificação de ponta a ponta

**Files:**
- Create: `frontend/src/components/products/share-catalog-button.tsx` e `.test.tsx`
- Modify: `frontend/src/components/products/products-page.tsx` (ação do cabeçalho, só `isReseller`), `frontend/src/lib/catalog-page.ts`, `messages/{pt,en}.json`, `docs/LGPD.md`, `docs/API.md`, `docs/superpowers/specs/2026-12-04-institucional-catalogo-aws-design.md`

**Interfaces:**
- Consumes: hooks Orval de `getMyCatalogLink`, `rotateMyCatalogLink`, `disableMyCatalogLink`
- Produces: `siteResellerCatalogUrl(code: string, rawBase?: string): string` → `<base>/r/<code>`, mesma normalização de `siteCatalogUrl`

Botão "Compartilhar catálogo" abre um diálogo (componentes de diálogo já usados no painel). Sem link: texto "Quem tiver o link verá seu primeiro nome e as peças que estão com você." e "Ativar link". Com link: endereço, "Copiar" (`navigator.clipboard`, como em `cart-rule-detail-panel.tsx`), "Gerar novo link" com aviso de que o antigo para de funcionar, e "Desativar". `PHONE_REQUIRED` → "Cadastre um telefone com WhatsApp para ativar o link."

- [ ] **Step 1: testes que falham**
```ts
it('sem link mostra o aviso e ativa')
it('com link mostra a URL do site e copia')
it('gerar novo e desativar pedem confirmação e atualizam')
it('PHONE_REQUIRED mostra a orientação')
it('admin não vê o botão')
```
- [ ] **Step 2: rodar e ver falhar** — `npm --prefix frontend test -- share-catalog`
- [ ] **Step 3: implementar e documentar.** Na spec de 2026-12-04, anotar a exceção ao lado de "nunca contém … dono da peça"; em `LGPD.md`, o primeiro nome e o sortimento passam a ser visíveis a quem tiver o link, por ativação da revendedora, que pode desativar.
- [ ] **Step 4: verificar** — testes do painel, `npm run typecheck`, `npm run lint`
- [ ] **Step 5: ponta a ponta no ambiente de dev** (`npm run dev:up`; reiniciar `luxis-backend-1`; rodar a migração no contêiner): como revendedora, ativar o link; abrir em janela anônima com campanha e promoção ativas; conferir listagem, peça, carrinho, pedido (aparece em "pedidos" dela como `CATALOG_LINK`), "Sobre" → "Catálogo" volta ao link; desativar e ver o link indisponível. Capturas em celular e desktop com o Chrome headless.
- [ ] **Step 6: commit** `feat(frontend): revendedora compartilha o catálogo`
