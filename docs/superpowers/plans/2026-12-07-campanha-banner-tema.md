# Campanha: banner, tema e ofertas ancoradas — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A administradora monta uma campanha pelo Luxis (janela, paleta fechada, cabeçalho em 3 modos, imagens desktop/celular, bloco da home) e liga a ela promoções e regras de carrinho; o site aplica o tema e o cabeçalho só durante a janela.

**Architecture:** Módulo `campaign` no backend é a fonte única das paletas (catálogo fechado + teste de contraste) e devolve a campanha ativa já com os tokens resolvidos. O layout do site (revalidação de 60 s) injeta um `<style>` com os tokens; `PageHeader` do Catálogo e o bloco da home leem a mesma campanha. O admin ganha a página "Campanhas" com previewer que reaproveita o componente de cabeçalho e as mesmas variáveis. Promoções e regras de carrinho ganham `campaign_id` opcional com a regra da janela.

**Tech Stack:** NestJS + TypeORM (Postgres), MediaService S3 (já existente), Next.js (site e admin), next-intl, TanStack Query, orval (`npm run api:generate` / `api:check`), Jest/Vitest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-07-campanha-banner-tema-design.md` (ler antes; o plano argumenta a partir dela).

## Global Constraints

- Uma campanha ativa por vez; "ativa" = `starts_at <= agora < ends_at` (início inclusivo, fim exclusivo); encerrar antes = `ends_at` passa a ser agora. Janelas que se cruzam são recusadas (409) com o nome da campanha em conflito; arquivada não conta.
- Paleta é chave de um catálogo fechado (Padrão, Natal, Dia das Mães, Páscoa, Namorados, Black Friday, Verão, Outono — a refinar pelo teste de contraste); **nunca cor livre**; só tema claro. Todo par texto/fundo usado pelo site passa **WCAG AA** (4,5:1; 3:1 para texto grande e ícones), por teste.
- Cabeçalho: modos `TEXT | BANNER | HERO`; hero tem imagem com texto **ao lado** (`hero_side` `LEFT|RIGHT`), no celular imagem em cima e texto embaixo; cabeçalho mais alto que o atual; versão desktop e versão celular, cada uma com imagem própria (+ `focus_x/focus_y` 0–100 como nas fotos de peça). Texto editado só pelos campos do formulário; arrastar e soltar vale para imagens (campo do formulário ou área da imagem no previewer).
- Home: `home_title`, `home_text`, `home_desktop_image_url`, `home_mobile_image_url` opcionais; vazio mantém o padrão do site; **nunca reaproveitar** a imagem do cabeçalho na home.
- Ofertas (promoção e **toda** regra de carrinho, com ou sem código) ligadas a uma campanha ficam dentro da janela dela. Encurtar reescreve o `ends_at` das ofertas que passariam da nova data (nunca usa `ended_at`; ofertas encerradas à mão continuam encerradas); estender não estende ofertas sozinho (a tela oferece); reabrir campanha encerrada = estender `ends_at` se nenhuma outra tomou o lugar. Início segue a mesma regra espelhada.
- Arquivar: esconde da lista padrão; só campanha encerrada ou agendada; vínculos permanecem.
- Imagens no mesmo bucket das fotos: chave `campaigns/<uuid>.<ext>`, mesma política de envio (jpeg/png/webp, ≤ 10 MB, 300 s, POST pré-assinado) e miniatura derivada `-thumb.webp`. Terraform: **não aplicar**.
- Site só em pt-BR; admin em pt/en (`frontend/src/messages/{pt,en}.json`). Sem campanha ativa o site fica idêntico ao de hoje. Campanha entra/sai em até 60 s.
- Comandos de teste e Postgres real: `/Users/gabriel_aguiar/.claude/projects/-Volumes-nm790-Documentos-git-luxis/memory/luxis-verificacao-e-testes.md`. Biome (nunca prettier): `npx biome format --write <arquivos>`; lint por pastas `frontend/src site/src backend/src backend/test`. Globs do zsh entre aspas. DataTable é o padrão das telas do admin (`luxis-preferencias-ui.md`).
- Commits lógicos com caminhos explícitos (nunca `git add -A`), terminando com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Sem push. Sem `git stash`.

## Review Focus

- Sobreposição: salvar, estender, reabrir e arquivar nunca deixam duas ativas; janela de uma agendada colada na outra (fim == início) é válida (fim exclusivo). Teste de integração.
- Encurtar reescreve só ofertas que passariam da data e nunca mexe em `ended_at`; oferta encerrada à mão não reabre ao estender; desligar do vínculo não altera datas.
- Contraste: o teste falha se uma paleta nova ficar abaixo de AA em qualquer par; texto sobre `primary`, `secondary`, `accent`, `background`, `surface`.
- Campanha ativa sem imagem, imagem quebrada ou URL fora do bucket não quebra o cabeçalho (cai no modo texto/padrão); URL de imagem aceita só chave `campaigns/<uuid>.<ext>`.
- Backend fora do ar ou `active` vazio: o site renderiza o padrão sem erro e sem `<style>` extra.
- Texto da campanha é escapado (nada de HTML nem CSS injetável: `<style>` só recebe tokens da paleta resolvida pelo backend, nunca valores digitados).
- Filtro do catálogo por campanha: slug desconhecido ou campanha sem ofertas mostra o estado vazio, não erro.

---

### Task 1: Paletas fechadas e teste de contraste (backend)

**Files:**
- Create: `backend/src/modules/campaign/domain/palettes.ts`, `backend/src/modules/campaign/domain/services/contrast.ts`
- Test: `backend/test/unit/campaign/palettes.spec.ts`

**Interfaces:**
- Produces: `PaletteKey` (união das chaves); `PALETTES: Record<PaletteKey, { label: string; tokens: Record<ThemeToken, string> }>` com `ThemeToken` = `primary | primaryHover | secondary | secondaryHover | accent | accentHover | accentStrong | background | surface | text | muted | border | borderStrong` (hex `#rrggbb`); `contrastRatio(fg: string, bg: string): number`; `TEXT_PAIRS: { fg: ThemeToken | '#ffffff'; bg: ThemeToken; min: 4.5 | 3 }[]` (os pares que o site usa: text/background, text/surface, text/secondary, muted/background, `#ffffff`/primary, `#ffffff`/primaryHover, primary/background, primary/secondary, accentStrong/background, …); `paletteTokensToCssVars(key: PaletteKey): Record<string,string>` (`--color-primary` …). A paleta `padrao` espelha exatamente `site/src/app/globals.css` (`@theme`).

- [ ] **Step 1: Testes (RED):** `contrastRatio('#000000','#ffffff')` = 21; `padrao` bate com os valores do `globals.css`; **para cada paleta, cada par de `TEXT_PAIRS` passa o mínimo**; todas as chaves têm todos os tokens em hex válido; `paletteTokensToCssVars` só devolve chaves `--color-*` com valores `#rrggbb`.
- [ ] **Step 2: Implementar** `contrastRatio` (luminância relativa WCAG), o catálogo de 8 paletas (ajuste os hex até o teste passar; mantenha a identidade de cada uma: vinho/dourado, rosé, lavanda, vermelho, grafite/dourado, coral/turquesa, terracota) e `paletteTokensToCssVars`.
- [ ] **Step 3:** `cd backend && npx jest test/unit/campaign` passa; biome limpo.
- [ ] **Step 4: Commit** `feat(campaign): paletas fechadas com teste de contraste AA`.

### Task 2: Campanha — banco, domínio, CRUD admin, sobreposição

**Files:**
- Create: migração `backend/src/shared/infra/database/migrations/1789082600000-CreateCampaigns.ts` (próximo timestamp livre: `ls` antes), entidade TypeORM em `backend/src/shared/infra/persistence/typeorm/campaign/campaign.typeorm.entity.ts`, módulo `backend/src/modules/campaign/` (`campaign.module.ts`, `domain/entities/campaign.entity.ts`, `domain/campaign.types.ts`, `domain/services/campaign-status.ts`, `domain/repositories/campaign.repository.ts`, `infra/campaign.typeorm.repository.ts`, `application/dtos/campaign.dto.ts`, use-cases `create|update|get|get-page|duplicate|archive|list-palettes`, `presentation/campaign.controller.ts`)
- Modify: `backend/src/app.module.ts`, specs de migração em cadeia (`quality/migrations.spec.ts`, `specs/specs-migration.spec.ts`)
- Test: `backend/test/integration/campaign/campaign.integration.spec.ts`, `backend/test/unit/campaign/campaign-status.spec.ts`

**Interfaces:**
- Consumes: `PaletteKey`, `PALETTES` (Task 1); padrão de módulo `promotion` (controller admin, `get-page`, `duplicate`, policy de administração).
- Produces: tabela `campaigns(id, name, slug unique, starts_at, ends_at, palette, header_mode, title, subtitle, button_label, hero_side, desktop_image_url, desktop_focus_x/y, mobile_image_url, mobile_focus_x/y, home_title, home_text, home_desktop_image_url, home_mobile_image_url, archived_at, created_by, created_at)` com CHECK de foco 0–100 e `ends_at > starts_at`; `computeCampaignStatus(c, now): 'SCHEDULED'|'ACTIVE'|'ENDED'` (+ `archived` separado); endpoints admin `GET /campaigns/page` (filtros: status, `archived`), `GET /campaigns/{id}`, `POST /campaigns`, `PATCH /campaigns/{id}` (estender/encurtar entra na Task 3), `POST /campaigns/{id}/duplicate`, `POST /campaigns/{id}/archive`, `GET /campaigns/palettes` (lista chave, rótulo e tokens, para amostras e previewer); `operationId`s `getCampaignPage`, `getCampaign`, `createCampaign`, `updateCampaign`, `duplicateCampaign`, `archiveCampaign`, `listCampaignPalettes`. Erros: 409 `CAMPAIGN_OVERLAP` com `{ id, name }` da campanha em conflito; 409 `CAMPAIGN_NOT_ARCHIVABLE` para ativa.
- Regras: slug derivado do nome (único, sufixo numérico); `home_*` e textos opcionais; texto sem HTML (DTO recusa `<`/`>`); modo `HERO` exige `hero_side`; `BANNER` exige imagem desktop e celular; `TEXT` exige título.

- [ ] **Step 1: Testes (RED):** status (agendada/ativa/encerrada, fim exclusivo, início inclusivo); integração: criar, listar com filtros, sobreposição recusada (cruzar, conter, fim == início aceito, arquivada ignorada), duplicar, arquivar (ativa → 409), validações por modo, slug único, só administração acessa; migração up/down/up.
- [ ] **Step 2: Implementar** migração (down remove tabela), entidade, domínio, repositório (consulta de sobreposição por `tstzrange` ou comparação direta, dentro de transação com trava consultiva para evitar corrida), DTOs com Swagger e validação, use-cases e controller; registre no `AppModule` e some o passo de undo nos testes de migração em cadeia.
- [ ] **Step 3:** suíte Postgres real completa; migração up/down/up no container de dev; `npm run api:generate`, commite os gerados e `npm run api:check` limpo; `migration:drift` só com as 3 FKs de base.
- [ ] **Step 4: Commit(s)** `feat(campaign): campanha com janela única, paleta e cabeçalho`.

### Task 3: Vínculo de ofertas e estender/encurtar

**Files:**
- Create: migração `<ts>-AddCampaignLinks.ts` (`promotions.campaign_id`, `cart_rules.campaign_id` uuid null, FK `ON DELETE SET NULL`, índice), `backend/src/modules/campaign/application/services/campaign-window.ts`, use-cases `preview-campaign-window.use-case.ts`, `change-campaign-window.use-case.ts`
- Modify: entidades/DTOs/use-cases de `create|update` de `promotion` e `cart-rule` (campo `campaignId?: UUID | null`), `campaign.controller.ts`, `update-campaign.use-case.ts`, repositórios admin (filtro e coluna `campaign`), specs de migração em cadeia
- Test: `backend/test/integration/campaign/campaign-links.integration.spec.ts`, `backend/test/unit/campaign/campaign-window.spec.ts`

**Interfaces:**
- Consumes: Task 2 (`Campaign`, repositório, `CAMPAIGN_OVERLAP`).
- Produces: `planWindowChange(campaign, offers, next: { startsAt; endsAt }): { shorten: OfferRef[]; extendable: OfferRef[] }` onde `OfferRef = { kind: 'promotion'|'cart-rule'; id: UUID; name: string; startsAt: Date; endsAt: Date }` (shorten = ofertas ativas/agendadas que passariam da nova janela; extendable = ofertas que terminavam junto com a campanha e podem acompanhar a nova data; ofertas com `ended_at` ficam fora de ambas); `POST /campaigns/{id}/window-preview` body `{ startsAt, endsAt }` → `{ shorten, extendable, conflict: { id, name } | null }` (`previewCampaignWindow`); `PATCH /campaigns/{id}` aceita `{ startsAt?, endsAt?, extendOffers?: { kind, id }[], unlinkOffers?: { kind, id }[] }`: encurtar reescreve o `ends_at`/`starts_at` de **todas** as ofertas de `shorten` (menos as de `unlinkOffers`, que são desligadas e mantêm as datas), estender reescreve só as de `extendOffers`; transação única; 409 `CAMPAIGN_OVERLAP` se cruzar. Criar/editar promoção ou regra com `campaignId` recusa (409 `OFFER_OUTSIDE_CAMPAIGN_WINDOW`, com a janela da campanha) se as datas passarem da janela; sem `campaignId` nada muda.

- [ ] **Step 1: Testes (RED):** `planWindowChange` (encurtar pega só as que passam; oferta com `ended_at` ignorada; estender lista as que acabavam junto); integração: ligar oferta fora da janela → 409; encurtar reescreve `ends_at` (e **não** `ended_at`); `unlinkOffers` mantém datas; estender só reescreve as escolhidas; estender não cruza a próxima (409); reabrir campanha encerrada estendendo `ends_at`; transação desfaz tudo se uma reescrita falhar; regra de carrinho **sem código** também entra; apagar a campanha deixa as ofertas soltas.
- [ ] **Step 2: Implementar** migração (down remove FKs e colunas), serviço de janela, os dois use-cases, o corpo estendido do `PATCH`, o campo `campaignId` nos use-cases de promoção e regra e a coluna/filtro nas listagens admin; espelhe o início.
- [ ] **Step 3:** suíte Postgres real completa; migração up/down/up; `npm run api:generate`, gerados commitados, `api:check` limpo; drift só 3 FKs.
- [ ] **Step 4: Commit(s)** `feat(campaign): vínculo de promoções e regras e janela estendível/encurtável`.

### Task 4: Mídia de campanha (S3)

**Files:**
- Modify: `backend/src/shared/infra/media/media.service.ts` (+ spec), `campaign` DTOs/use-cases (validação e exclusão de imagens), `backend/src/modules/campaign/presentation/campaign.controller.ts`
- Test: `backend/test/unit/media/media.service.spec.ts`, `backend/test/integration/campaign/campaign-media.integration.spec.ts`

**Interfaces:**
- Consumes: `MediaService.createUploadPolicy`, `thumbUrlFor`, `deleteByPublicUrl` (existentes); padrão da Task de mídia do projeto anterior.
- Produces: `MediaService.createUploadPolicy(contentType, folder?: 'product-models' | 'campaigns')` (padrão `product-models`; chave `<folder>/<uuid>.<ext>`; a miniatura segue o folder); `POST /campaigns/images/upload-url` body `{ contentType }` → mesmo objeto do upload de peça (`createCampaignImageUploadUrl`); `assertOwnUrl` passa a aceitar o prefixo `campaigns/<uuid>.(jpg|png|webp)` só nos campos de imagem da campanha (e continua recusando `campaigns/` em fotos de peça e vice-versa); imagens antigas de uma campanha são apagadas do S3 ao serem trocadas/removidas e quando a campanha é arquivada **não** (só ao trocar), respeitando a checagem de URL ainda referenciada (por outra campanha) e o erro de S3 só logado.

- [ ] **Step 1: Testes (RED):** política com `folder='campaigns'` gera `campaigns/<uuid>.<ext>` (+ `-thumb.webp`); URL `product-models/...` recusada num campo de imagem de campanha e `campaigns/...` recusada em foto de peça; URL externa recusada (400); URL idêntica à já salva é aceita no update; trocar imagem apaga a antiga (e a miniatura) se ninguém mais a usa; erro do S3 não derruba.
- [ ] **Step 2: Implementar** parâmetro `folder`, validação por campo e exclusão na troca; endpoint de upload com a mesma política de administração.
- [ ] **Step 3:** suíte Postgres real completa; `api:generate` e `api:check` limpos.
- [ ] **Step 4: Commit** `feat(campaign): envio de imagens de campanha ao S3`.

### Task 5: API pública da campanha ativa e filtro do catálogo

**Files:**
- Create: `backend/src/modules/campaign/presentation/public-campaign.controller.ts`, `application/use-cases/get-active-campaign.use-case.ts`, DTO `PublicCampaignDto`
- Modify: `backend/src/modules/catalog/**` (`catalog-query.dto.ts` ganha `campaign?: string`, repositório de consulta, controller), `campaign.module.ts`
- Test: `backend/test/integration/campaign/public-campaign.integration.spec.ts`, caso em `backend/test/integration/catalog/`

**Interfaces:**
- Consumes: Tasks 1–3.
- Produces: `GET /public/v1/campaign/active` → `PublicCampaignDto | null` (`{ slug, name, headerMode, heroSide, title, subtitle, buttonLabel, desktopImage: {url, focusX, focusY} | null, mobileImage | null, home: { title, text, desktopImage, mobileImage }, theme: Record<string,string> /* --color-* resolvido pelo backend */, endsAt }`; só dados públicos; sem `created_by`), `operationId: 'getActiveCampaign'`, throttle e cache curto como o catálogo; `GET /public/v1/catalog?campaign=<slug>` filtra os modelos com promoção vigente ligada à campanha **ou** em alvo de categoria/catálogo dessa promoção (mesma visibilidade e preços do catálogo); slug desconhecido ou campanha sem ofertas → lista vazia (não erro).

- [ ] **Step 1: Testes (RED):** sem campanha ativa → `null`; ativa retorna `theme` com os tokens da paleta e imagens; agendada/encerrada/arquivada não aparece; `theme` nunca contém valor fora do catálogo; filtro `campaign` devolve só peças da promoção ligada; slug inexistente → `[]`; fora da janela da campanha → `[]`.
- [ ] **Step 2: Implementar** o use-case (campanha com `starts_at <= now < ends_at`, não arquivada), o DTO público, o controller e o filtro no repositório de consulta do catálogo.
- [ ] **Step 3:** suíte Postgres real completa; `api:generate` (gerados do site e do admin) e `api:check` limpos.
- [ ] **Step 4: Commit(s)** `feat(campaign): campanha ativa pública e filtro do catálogo por campanha`.

### Task 6: Site — tema, cabeçalho e home

**Files:**
- Create: `site/src/app/_lib/campaign-data.ts` (fetch com `revalidate: 60` e timeout de 5 s; falha → `null`), `site/src/components/campaign/CampaignTheme.tsx`, `site/src/components/campaign/CampaignHeader.tsx` (+ testes)
- Modify: `site/src/app/[locale]/layout.tsx` (busca a campanha e injeta o tema), `site/src/app/_components/PageHeader.tsx` (aceita `campaign`) e a página do catálogo `site/src/app/[locale]/catalogo/(lista)/page.tsx` (+ `CatalogView.tsx` para `?campanha=`), `site/src/app/_components/HomeView.tsx` e `site/src/app/[locale]/page.tsx` (bloco da home), `site/src/lib/catalog-params` (parâmetro `campanha`), `site/src/messages/pt-BR.json`

**Interfaces:**
- Consumes: `getActiveCampaign` (Task 5, em `site/src/api`).
- Produces: `getActiveCampaignSafe(): Promise<PublicCampaignDto | null>`; `CampaignTheme({ theme }: { theme: Record<string,string> | undefined })` — renderiza `<style>:root{--color-…:#rrggbb}</style>` só para chaves que casam `^--color-[a-z-]+$` e valores `^#[0-9a-f]{6}$` (descarta o resto); `CampaignHeader({ campaign, fallbackTitle, fallbackLead })` com os três modos: `TEXT` (fundo secundário, título e frase), `BANNER` (`<picture>` mobile/desktop, `aria-label` do nome, imagem com `next/image`, sem texto do sistema), `HERO` (imagem + texto lado a lado, `hero_side` respeitado; no celular imagem em cima), altura maior que a atual, botão opcional para `/catalogo?campanha=<slug>`; `h1` único na página; imagem ausente cai no modo texto.

- [ ] **Step 1: Testes (RED):** `CampaignTheme` emite só tokens válidos e nada com valor malicioso (`</style>`, `url(...)`); sem tema não renderiza `<style>`; `CampaignHeader` nos 3 modos (imagem desktop/celular, `hero_side` LEFT/RIGHT, botão opcional, `h1` único, imagem ausente → texto); `HomeView` usa `home.title/text/imagens` quando existem e o padrão quando vazios, **sem** usar as imagens do cabeçalho; catálogo com `?campanha=desconhecida` mostra o estado vazio; backend fora do ar → página padrão sem erro.
- [ ] **Step 2: Implementar** os componentes e ligar no layout (a busca da campanha não pode derrubar a página), no `PageHeader`/catálogo e na home; manter `revalidate = 60`; textos pt-BR.
- [ ] **Step 3:** `npx tsc --noEmit`, vitest do site, `npx biome lint site/src`; verificação visual (Chrome headless) em 390 px e 1280 px com uma campanha ativa de cada modo e sem campanha (a página deve ficar idêntica à de hoje).
- [ ] **Step 4: Commit(s)** `feat(site): tema, cabeçalho e home da campanha`.

### Task 7: Admin — página "Campanhas" (lista, formulário, imagens)

**Files:**
- Create: `frontend/src/components/campaigns/{admin-campaigns-page.tsx,campaigns-table.tsx,campaign-form-dialog.tsx,campaign-status-chip.tsx,palette-picker.tsx,image-dropzone.tsx,fixtures.ts}` (+ testes), `frontend/src/app/[locale]/home/campaigns/page.tsx`
- Modify: `frontend/src/components/admin-sidebar.tsx` (item "Campanhas", só administração, ao lado de Promoções), `frontend/src/components/layout/page-index.ts`, `frontend/src/hooks/use-media-upload.ts` (aceita a política de campanha), `frontend/src/lib/api-paths.ts`, `frontend/src/messages/{pt,en}.json`

**Interfaces:**
- Consumes: hooks gerados das Tasks 2–5; `useMediaUpload`/`Thumb`/`photoObjectPosition` (existentes).
- Produces: `ImageDropzone({ value, onChange, accept, recommendedSize, label })` — arrastar e soltar **e** clique, usa a política de envio de campanha, mostra miniatura 3:4 ou largura conforme o campo, ponto de foco (reaproveita `FocusPickerDialog`), aviso (sem bloquear) abaixo do tamanho recomendado; `PalettePicker({ value, onChange })` com amostras vindas de `listCampaignPalettes`; tabela DataTable (nome, janela, paleta, modo, estado, ofertas ligadas, ações) no padrão de `promotions-table`.

- [ ] **Step 1: Testes (RED):** tabela mostra estado e filtro de arquivadas; formulário valida por modo (BANNER exige as duas imagens, HERO mostra o lado, TEXT exige título) e exibe o erro de sobreposição com o nome da campanha; `ImageDropzone` aceita drop e clique, recusa tipo/tamanho fora da política sem chamar a rede e devolve a URL pública; só administração vê o item e a página.
- [ ] **Step 2: Implementar** a página, a tabela, o formulário em painel (nome, janela, paleta, modo, textos, lado, botão, imagens de cabeçalho desktop/celular, bloco da home com título, texto e imagens opcionais), os chips, o item de menu e os textos pt/en; duplicar, arquivar e encerrar antes (Task 8 liga o diálogo de janela).
- [ ] **Step 3:** `npx tsc --noEmit`, vitest do admin, `npx biome lint frontend/src`; conferência visual da página.
- [ ] **Step 4: Commit(s)** `feat(admin): página Campanhas com paleta e imagens por arrastar e soltar`.

### Task 8: Admin — previewer, ofertas ligadas e estender/encurtar

**Files:**
- Create: `frontend/src/components/campaigns/{campaign-preview.tsx,campaign-offers-panel.tsx,campaign-window-dialog.tsx}` (+ testes)
- Modify: `campaign-form-dialog.tsx`, `admin-campaigns-page.tsx`, `frontend/src/messages/{pt,en}.json`

**Interfaces:**
- Consumes: Task 7; `previewCampaignWindow`, `updateCampaign` com `extendOffers`/`unlinkOffers` (Task 3); `CampaignHeader` do site como **referência de markup** (o previewer espelha a estrutura e as classes principais; teste de paridade que lê `site/src/components/campaign/CampaignHeader.tsx`, como o do cartão).
- Produces: `CampaignPreview({ draft, device: 'desktop' | 'mobile' })` — aplica a paleta por variáveis no contêiner do previewer, renderiza a home (bloco) e o cabeçalho do Catálogo do rascunho, com **área de soltar imagem** sobre a própria imagem do previewer; alternância desktop/celular; `CampaignWindowDialog({ campaign, next })` — mostra o resultado de `previewCampaignWindow` (conflito, ofertas que **encerram junto**, ofertas **estendíveis** com caixas de seleção, opção de desligar do vínculo) e só então chama `updateCampaign`; `CampaignOffersPanel({ campaignId })` lista promoções e regras ligadas (com estado), liga/desliga por seleção.

- [ ] **Step 1: Testes (RED):** o previewer troca de imagem ao soltar um arquivo na área e reflete paleta/textos do rascunho; paridade de classes com `CampaignHeader`; o diálogo de janela mostra a lista de encerramentos antes de confirmar, só envia as ofertas marcadas para estender, bloqueia confirmação com conflito e mostra o nome da campanha em conflito; o painel liga e desliga ofertas e exibe o erro de janela (`OFFER_OUTSIDE_CAMPAIGN_WINDOW`).
- [ ] **Step 2: Implementar** previewer, diálogo e painel; "Encerrar antes" abre o diálogo com `endsAt = agora`; ligar o diálogo ao botão "Alterar janela" da tabela e do formulário.
- [ ] **Step 3:** tsc, vitest do admin, biome; conferência visual (arrastar imagem para o previewer, alternar celular/desktop, estender/encurtar).
- [ ] **Step 4: Commit(s)** `feat(admin): previewer da campanha e estender/encurtar com ofertas ligadas`.

### Task 9: Admin — campo "Campanha" em promoções e regras

**Files:**
- Modify: `frontend/src/components/promotions/{promotion-form-dialog.tsx,promotions-table.tsx,promotion-detail-panel.tsx}` e os equivalentes de regras de carrinho (`frontend/src/components/**/cart-rule*` — `git grep -l "cart-rule\|CartRule" frontend/src` para achar), `frontend/src/messages/{pt,en}.json`
- Test: os testes existentes de cada componente

**Interfaces:**
- Consumes: `campaignId` nos DTOs (Task 3), `getCampaignPage` para a lista de opções.
- Produces: select "Campanha" (opcional, só campanhas agendadas/ativas), coluna e chip da campanha nas tabelas, erro `OFFER_OUTSIDE_CAMPAIGN_WINDOW` mostrado no formulário com a janela; ao escolher a campanha, as datas padrão se ajustam à janela.

- [ ] **Step 1: Testes (RED):** o formulário envia `campaignId`; mostra o erro de janela; a tabela exibe a campanha; sem campanha tudo igual a hoje.
- [ ] **Step 2: Implementar** nos dois formulários e tabelas; textos pt/en.
- [ ] **Step 3:** tsc, vitest do admin, biome.
- [ ] **Step 4: Commit** `feat(admin): vínculo de promoções e regras de carrinho com a campanha`.

### Task 10: Ajuda, documentação e verificação final

**Files:**
- Modify: `frontend/src/components/help/*` e `onboarding/tour-steps.ts` (pt/en: campanha, paleta, cabeçalho, arrastar imagens, estender/encurtar, ofertas ligadas), `docs/API.md`, `docs/OPERATIONS.md` (mídia `campaigns/`, atraso de até 60 s), `README.md`/`README.PT_BR.md`, `backend/src/shared/infra/database/seeds/*` (uma campanha de exemplo idempotente, **desativada por padrão**)
- Test: seeds idempotentes em banco descartável

- [ ] **Step 1:** Ajuda e tour atualizados (pt/en); docs; seed de exemplo idempotente (campanha agendada longe, sem imagens externas).
- [ ] **Step 2: Verificação final:** backend unit; Postgres real completo (0 puladas); vitest do admin e do site; `tsc` dos três; `npx biome lint` por pastas; `npm run api:check` depois do commit; drift só 3 FKs; migrações up/down/up no dev; verificação visual com backend real (site em 390 e 1280 px nos 3 modos, sem campanha idêntico ao atual, campanha entrando/saindo pela janela; admin: criar campanha, arrastar imagem no formulário e no previewer, trocar paleta, ligar oferta, estender e encurtar).
- [ ] **Step 3: Commit** `chore: ajuda, docs e seed da campanha`.
