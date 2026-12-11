# Favoritos, fotos em 3:4 e mídia na AWS — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Tirar o Cloudinary (S3 + CloudFront), mostrar todas as fotos em 3:4 com ponto de foco, adicionar favoritos (localStorage para anônima, perfil para logada, contagem para a administração) e fazer o previewer do admin espelhar o cartão do site.

**Architecture:** Imagens originais no S3 privado atrás do CloudFront (envio direto do admin por POST pré-assinado); o recorte 3:4 é feito na exibição por `next/image` + `object-cover` + `object-position` vindo de `focus_x/focus_y` por imagem. Favoritos: hook `useFavorites()` com duas fontes (localStorage + `visitorId` anônimo contado no servidor / API do perfil), tabelas `customer_favorites` e `anonymous_favorites`, contagem agregada em lote nas telas do admin.

**Tech Stack:** NestJS + TypeORM (Postgres), `@aws-sdk/client-s3` e `@aws-sdk/s3-presigned-post`, Terraform (módulo `media`, `terraform test` com `mock_provider`), Next.js (site e admin), next-intl, TanStack Query, orval (`npm run api:generate` / `api:check`), Jest/Vitest, Biome.

**Spec:** `docs/superpowers/specs/2026-12-07-favoritos-fotos-midia-design.md` (ler antes; o plano argumenta a partir dela).

## Global Constraints

- Proporção das fotos **3:4** em todo lugar onde a peça aparece; fundo do contêiner `bg-secondary/50` (site) / `bg-site-secondary/50` (previewer); nunca esticar (`object-cover`).
- Terraform: **não aplicar** nada (`terraform apply` proibido); só escrever e validar (`terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod test`). Região `us-east-2`. Repositório público: nenhum segredo, ID de conta ou domínio real.
- Bucket privado, sem ACL pública; leitura só pelo CloudFront (OAC). Envio: POST pré-assinado com condições `content-type` ∈ {`image/jpeg`,`image/png`,`image/webp`}, tamanho ≤ 10 MB, chave `product-models/<uuid>.<ext>`, validade 300 s.
- Favoritos: máximo 100 por cliente e por visitante anônimo. A administração só vê **números agregados** (`logged`, `anonymous`, `total`), nunca nomes nem listas. O `visitorId` é um UUID aleatório sem dado pessoal; sem cookie e sem IP gravado.
- Site só em pt-BR; admin em pt/en (`frontend/src/messages/pt.json` e `en.json`).
- Comandos de teste e Postgres real: ver `/Users/gabriel_aguiar/.claude/projects/-Volumes-nm790-Documentos-git-luxis/memory/luxis-verificacao-e-testes.md`. Biome (nunca prettier): `npx biome format --write <arquivos>`; lint por pastas `frontend/src site/src backend/src backend/test` (4 avisos antigos esperados). Globs do zsh entre aspas.
- Commits lógicos com caminhos explícitos (nunca `git add -A`), terminando com `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Sem push.

## Review Focus

- Upload recusa tipo/tamanho fora da política e nunca devolve segredo (a política não vaza a chave secreta; `publicUrl` é só CloudFront). Teste no `MediaService`.
- `deleteByPublicUrl` ignora URL que não seja do `MEDIA_PUBLIC_BASE_URL` (nunca apaga objeto de outro bucket) e não derruba a operação se o S3 falhar.
- Foco fora de 0–100 ou não inteiro é recusado (DTO e CHECK do banco); imagens antigas ficam com 50/50.
- Foto sem imagem, imagem quebrada ou foco ausente não quebra o cartão (placeholder 3:4).
- Favorito de peça que saiu do catálogo não aparece como à venda (`/favoritos` mostra "saiu do catálogo" e permite remover).
- Merge ao entrar: sem contar em dobro (linhas anônimas do `visitorId` apagadas), respeita o limite de 100, ignora slug desconhecido, idempotente em repetição.
- Contagem anônima não pode ser inflada à mão: unicidade `(visitor_id, product_model_id)`, throttle por IP, máximo de 100 por visitante.
- Apagar a conta (LGPD) remove `customer_favorites`; o export da cliente inclui os favoritos.
- Falha do aviso anônimo ao servidor nunca atrapalha o coração; localStorage indisponível ou JSON inválido não quebra a página.

---

### Task 1: Terraform — módulo `media` (S3 + CloudFront + política)

**Files:**
- Create: `infra/modules/media/{main.tf,variables.tf,outputs.tf,versions.tf}`
- Modify: `infra/envs/prod/main.tf` (módulo `media` nos dois perfis; passar o papel da tarefa do backend), `infra/envs/prod/tests/profiles.tftest.hcl`, `infra/README.md`
- Modify (se necessário): `infra/modules/backend/{main.tf,variables.tf,outputs.tf}` para expor o nome do papel `task` e receber as variáveis de ambiente `MEDIA_*`.

**Interfaces:**
- Produces (outputs do módulo): `bucket_name`, `distribution_domain`, `public_base_url` (`https://<dominio>`), `task_policy_arn`. Variáveis de entrada: `task_role_name` (nome do papel do backend, vazio no perfil `free` sem backend), `allowed_origins` (CORS do admin).
- Backend env (nomes fixos, usados na Task 2): `MEDIA_BUCKET`, `MEDIA_REGION`, `MEDIA_PUBLIC_BASE_URL`.

- [ ] **Step 1: Teste primeiro.** Em `profiles.tftest.hcl` adicione `run` (command = plan, `mock_provider`) afirmando que, nos perfis `free` e `standard`, o bucket tem bloqueio de acesso público, criptografia SSE-S3, política do CloudFront com OAC e que a política IAM só permite `s3:PutObject` e `s3:DeleteObject` em `product-models/*`. Rode e veja falhar.
- [ ] **Step 2: Implementar o módulo** com: `aws_s3_bucket` + `aws_s3_bucket_public_access_block` (tudo `true`) + `aws_s3_bucket_server_side_encryption_configuration` (AES256) + `aws_s3_bucket_cors_configuration` (POST/PUT/GET/HEAD, origens `allowed_origins`), `aws_cloudfront_origin_access_control` (s3, sigv4), `aws_cloudfront_distribution` (origem S3 via OAC, `redirect-to-https`, cache longo para `product-models/*`, preço `PriceClass_100`), `aws_s3_bucket_policy` (só o CloudFront por `AWS:SourceArn`) e `aws_iam_policy` + anexo ao papel `task_role_name` (count 0 se vazio).
- [ ] **Step 3:** ligue o módulo em `envs/prod/main.tf`, adicione as variáveis `MEDIA_*` ao backend (Parameter/variável de ambiente do container no padrão do módulo `backend`) e documente em `infra/README.md` (perfis, custo ≈ zero, e que **não foi aplicado**).
- [ ] **Step 4:** `terraform -chdir=infra/envs/prod init -backend=false && terraform -chdir=infra/envs/prod test` passa; `terraform fmt -check -recursive infra` limpo; `infra/scripts/free-guard.test.sh` passa.
- [ ] **Step 5: Commit** `feat(infra): módulo media (S3 + CloudFront) para as imagens do catálogo`.

### Task 2: Backend — `MediaService` (S3) substitui o Cloudinary; mock S3 em dev

**Files:**
- Create: `backend/src/shared/infra/media/media.service.ts` (+ `media.module.ts`, `media.service.spec.ts`)
- Modify: `backend/src/modules/product-model/presentation/product-model.controller.ts` (troca `cloudinary-signature` por `POST images/upload-url`), `create-product-model.use-case.ts`, `update-product-model.use-case.ts`, `delete-product-model.use-case.ts`, `replace-product-model-images.use-case.ts` (apaga objetos removidos da galeria), `backend/src/shared/config/app-config.service.ts` (+ validação de env), `backend/.env.example`, `docker-compose.yml` (variáveis dev), `dev/mock-services/server.mjs`
- Delete: `backend/src/shared/infra/cloudinary/*`

**Interfaces:**
- Produces: `MediaService.createUploadPolicy(contentType: 'image/jpeg'|'image/png'|'image/webp'): Promise<{ url: string; fields: Record<string,string>; key: string; publicUrl: string; expiresAt: number }>` e `MediaService.deleteByPublicUrl(url: string): Promise<void>`.
- Endpoint: `POST /product-models/images/upload-url` (policy `CreateProductModelPolicy`), body `{ contentType }`, `operationId: 'createProductModelImageUploadUrl'`, resposta 200 com o objeto acima.

- [ ] **Step 1: Testes do `MediaService` (RED).** Cobrem: política só aceita os 3 content-types e ≤ 10 MB, chave `product-models/<uuid>.<ext>` coerente com o content-type, `publicUrl` começa por `MEDIA_PUBLIC_BASE_URL`, `deleteByPublicUrl` ignora URL de fora do base URL, engole erro do S3 (log) e chama `DeleteObject` com a chave certa. Mock do cliente S3 por injeção.
- [ ] **Step 2: Implementar** `MediaService` com `@aws-sdk/client-s3` e `@aws-sdk/s3-presigned-post` (adicione as dependências no `backend/package.json`); se `MEDIA_ENDPOINT` (dev) existir, use-o com `forcePathStyle`. `AppConfigService` lê `MEDIA_BUCKET`, `MEDIA_REGION`, `MEDIA_PUBLIC_BASE_URL`, `MEDIA_ENDPOINT?` com a mesma validação das outras variáveis.
- [ ] **Step 3:** troque os use-cases (create/update/delete/replace-images) para `MediaService`; `uploadImage` por arquivo/base64 deixa de existir (a foto agora chega como URL já enviada; recuse URL fora do `MEDIA_PUBLIC_BASE_URL` com 400). Atualize os specs desses use-cases. Remova o `cloudinaryService['…']` do controller.
- [ ] **Step 4: Mock de dev.** `dev/mock-services/server.mjs`: troque `/cloudinary/...` por um S3 simulado: `POST /media/<bucket>` (aceita multipart como o POST pré-assinado, grava em memória/disco temporário) e `GET /media/files/<key>` (serve o arquivo); variáveis do compose apontam `MEDIA_ENDPOINT`, `MEDIA_PUBLIC_BASE_URL=http://localhost:4010/media/files`. O mock aceita qualquer assinatura.
- [ ] **Step 5:** `npm run api:generate` e `npm run api:check` limpo depois do commit; suíte unit do backend e a suíte Postgres real completa (0 puladas).
- [ ] **Step 6: Commit** `feat(media): envio direto ao S3 por POST pré-assinado no lugar do Cloudinary`.

### Task 3: Foco por imagem (banco, domínio, DTOs, contratos)

**Files:**
- Create: `backend/src/migrations/<ts>-AddImageFocus.ts` (próximo timestamp livre, `ls backend/src/migrations`) e spec de migração
- Modify: `product-model-image.typeorm.entity.ts`, `product-model.mapper.ts`, `product-model.entity.ts` (`setImages` aceita `focusX/focusY`), `update-product-model.dto.ts`/`create-product-model.dto.ts` (`ReplaceProductModelImagesDto`), `modules/catalog/application/dtos/public-catalog.dto.ts` (`PublicCatalogImageDto` ganha `focusX`, `focusY`), `catalog.typeorm-query.repository.ts` (leitura das imagens), seeds que criam imagens, specs correspondentes.

**Interfaces:**
- Produces: `ProductModelImage { url: string; alt: string | null; focusX: number; focusY: number }` (inteiros 0–100); `PublicCatalogImageDto { url; alt; focusX: number; focusY: number }`; `ReplaceProductModelImagesDto.images[]: { url; alt?; focusX?: number; focusY?: number }` com `@IsInt() @Min(0) @Max(100)` e padrão 50.

- [ ] **Step 1: Testes (RED):** migração up/down (colunas `focus_x`, `focus_y` `smallint NOT NULL DEFAULT 50`, CHECK `BETWEEN 0 AND 100`); DTO recusa 101, -1 e 12.5; `setImages` sem foco usa 50/50; catálogo público devolve `focusX/focusY`.
- [ ] **Step 2: Implementar** migração (down remove CHECK e colunas), entidade, mapper, domínio, DTOs, repositório do catálogo e seeds.
- [ ] **Step 3:** suíte Postgres real completa; migração up/down/up no container de dev; `npm run api:generate`, commite os gerados e `npm run api:check` limpo.
- [ ] **Step 4: Commit** `feat(catalog): ponto de foco por imagem do modelo`.

### Task 4: Admin — envio ao S3, galeria e seletor de foco

**Files:**
- Create: `frontend/src/hooks/use-media-upload.ts` (+ teste), `frontend/src/lib/photo.ts` (`photoObjectPosition`, `photoWidthHint`), `frontend/src/components/models/focus-picker-dialog.tsx` (+ teste)
- Modify: `frontend/src/components/models/catalog-gallery.tsx`, `catalog-dialog.tsx`, `model-dialog.tsx`, `new-model-dialog.tsx`, `frontend/src/lib/api-paths.ts`, `frontend/next.config.ts` (remotePatterns: CloudFront via `NEXT_PUBLIC_MEDIA_HOST` e mock `localhost:4010`), `frontend/src/messages/{pt,en}.json`, mocks MSW (`frontend/src/mocks/handlers.ts`)
- Delete: `frontend/src/hooks/use-cloudinary-upload.ts`, `frontend/src/lib/cloudinary.ts` (+ testes)

**Interfaces:**
- Consumes: `createProductModelImageUploadUrl` (Task 2), imagens com `focusX/focusY` (Task 3).
- Produces: `useMediaUpload(): { upload(files: File[]): Promise<string[]>; uploading: boolean }`; `photoObjectPosition(image: { focusX: number; focusY: number }): string` (`"{x}% {y}%"`).

- [ ] **Step 1: Testes (RED):** `useMediaUpload` pede a política com o `content-type` do arquivo, envia `FormData` (campos da política + `file` por último) ao `url` e devolve `publicUrl`; recusa arquivo > 10 MB e tipo fora da lista antes de chamar a rede; o seletor de foco devolve `{focusX, focusY}` em inteiros 0–100 ao clicar na foto 3:4 (posição relativa ao retângulo) e mostra a prévia do recorte; a galeria exibe miniaturas 3:4, avisa (sem bloquear) quando a imagem tem menos de 900 × 1200 px (lido do arquivo no navegador).
- [ ] **Step 2: Implementar** hook, galeria (envio por `useMediaUpload`, miniaturas 3:4 com `object-position`, botão "Ajustar foco" por imagem, aviso de resolução), diálogos e textos pt/en; remover todo uso de Cloudinary no frontend; `next.config.ts`; mock MSW da política.
- [ ] **Step 3:** `npx tsc --noEmit` e vitest do frontend; `npx biome lint frontend/src`.
- [ ] **Step 4: Commit** `feat(admin): envio de fotos ao S3 e ajuste de foco 3:4`.

### Task 5: Site — foto 3:4 em todo lugar (`ProductPhoto`)

**Files:**
- Create: `site/src/components/ui/ProductPhoto.tsx` (+ teste), `site/src/lib/photo.ts`
- Modify: `site/src/components/catalog/ProductCard.tsx`, `site/src/components/ui/Gallery.tsx`, `site/src/components/catalog/ProductView.tsx`, `site/src/app/_components/HomeView.tsx` (destaques; imagens institucionais ficam como estão), `site/src/components/cart/CartView.tsx`, `site/src/components/cart/AddToCartDrawer.tsx`, `site/src/app/[locale]/catalogo/(lista)/loading.tsx` (skeletons 3:4), `site/next.config.ts` (remotePatterns: CloudFront e mock; remover Cloudinary), env `.env.example`, seeds de dev que apontem para Cloudinary

**Interfaces:**
- Produces: `ProductPhoto({ image: { url: string; alt: string | null; focusX: number; focusY: number } | undefined; fallbackAlt: string; sizes: string; priority?: boolean; className?: string })` — contêiner `relative aspect-[3/4] overflow-hidden bg-secondary/50`, `next/image` com `fill`, `object-cover`, `style.objectPosition` por `photoObjectPosition`; sem imagem mostra placeholder 3:4 com o texto "Sem foto".
- `photoObjectPosition(image): string` em `site/src/lib/photo.ts`.

- [ ] **Step 1: Testes (RED):** `ProductPhoto` aplica `aspect-[3/4]`, `object-cover` e `object-position` correto (50/50 e 20/80), usa `fallbackAlt` quando `alt` é nulo e mostra o placeholder sem imagem; `Gallery` troca a foto principal e as miniaturas para 3:4 mantendo o foco por imagem; `ProductCard` renderiza a foto principal pelo `ProductPhoto` (e a segunda no hover).
- [ ] **Step 2: Implementar** o componente e trocar os usos listados. No `Gallery.tsx` manter a navegação existente (setas, miniaturas, deslizar). Carrinho e drawer usam miniatura 3:4 (`aspect-[3/4]` com largura fixa).
- [ ] **Step 3:** `npx tsc --noEmit`, vitest do site, `npx biome lint site/src`; verificação visual em 390 px e 1280 px com o navegador (Chrome headless se a extensão não conectar): cartão, página da peça, carrinho.
- [ ] **Step 4: Commit** `feat(site): fotos em 3:4 com ponto de foco (ProductPhoto)`.

### Task 6: Admin — previewer espelha o cartão do site

**Files:**
- Modify: `frontend/src/components/catalog/preview/piece-grid.tsx` (`PieceImage` 3:4 com foco e fundo `bg-site-secondary/50`; cartão com o markup e as classes do `ProductCard` do site: nome em até 2 linhas, preço/de-por com o `@container` do `PromoPrice`, botão de carrinho inferior direito e coração inativo superior direito), `featured-tab.tsx`, `catalog-tab.tsx`, `piece-tab.tsx` (galeria 3:4), `hidden-tab.tsx`, `frontend/src/lib/catalog-preview.ts` (`PreviewItem.images` com foco), `frontend/src/messages/*.json`
- Test: `frontend/src/components/catalog/preview/*.test.tsx`, `catalog-page.test.tsx`

**Interfaces:**
- Consumes: `photoObjectPosition` (Task 4), imagens com foco (Task 3).
- Produces: `PieceCard` (previewer) com a mesma estrutura de classes principais do `ProductCard` do site (foto 3:4, nome, preço, ação, coração) e controles de curadoria **fora** do bloco espelhado. Contador `♥ N` entra na Task 9.

- [ ] **Step 1: Testes (RED):** o cartão do previewer tem a foto `aspect-[3/4]` com `object-position` do foco, o coração inativo (`aria-disabled`, sem `onClick`), o de/por da promoção e o botão de carrinho; teste de paridade que compara as classes principais com as do `ProductCard` do site (lista de classes-chave importada de um arquivo compartilhado de constantes, ou snapshot da estrutura) para uma mudança em um lado quebrar o outro.
- [ ] **Step 2: Implementar** a troca em todas as abas e nos dois aparelhos (`DEVICE_COLUMNS` mantém as colunas); curadoria (arrastar, destacar, editar) continua sob o cartão.
- [ ] **Step 3:** tsc, vitest do frontend, biome; conferência visual da página Catálogo (desktop e mobile do previewer).
- [ ] **Step 4: Commit** `feat(admin): previewer do catálogo espelha o cartão 3:4 do site`.

### Task 7: Backend — favoritos (perfil, anônimos, merge, by-slugs, contagem)

**Files:**
- Create: módulo `backend/src/modules/favorite/` (`favorite.module.ts`, entidades TypeORM em `backend/src/shared/infra/persistence/typeorm/favorite/` (`customer-favorite.typeorm.entity.ts`, `anonymous-favorite.typeorm.entity.ts`), repositório, use-cases `list-my-favorites`, `add-my-favorite`, `remove-my-favorite`, `merge-favorites`, `set-anonymous-favorite`, `purge-stale-anonymous-favorites` (rotina diária), `get-favorite-counts`, controllers `me-favorites.controller.ts` e `public-favorites.controller.ts`), migração `<ts>-CreateFavorites.ts`, specs e testes Postgres reais
- Modify: `modules/catalog/presentation/public-catalog.controller.ts` (+ use-case `list-catalog-by-slugs`), módulo de clientes (export `GET /public/v1/me/export` inclui `favorites: string[]`; apagamento já cai na cascata), `app.module.ts`

**Interfaces:**
- Tabelas: `customer_favorites(customer_id uuid FK customers ON DELETE CASCADE, product_model_id uuid FK product_models ON DELETE CASCADE, created_at timestamptz, PK(customer_id, product_model_id))`; `anonymous_favorites(visitor_id uuid, product_model_id uuid FK ON DELETE CASCADE, created_at, last_seen_at timestamptz, PK(visitor_id, product_model_id))`; índices por `product_model_id` em ambas.
- Endpoints (cliente logada, guard e throttle como `customer-profile.controller.ts`): `GET /public/v1/me/favorites` → `{ slugs: string[] }`; `PUT|DELETE /public/v1/me/favorites/{slug}` (idempotentes; PUT na 101ª → 409 `FAVORITES_LIMIT`); `POST /public/v1/me/favorites/merge` body `{ slugs: string[] (≤100), visitorId?: uuid }` → `{ slugs: string[] }` (junta, ignora slug desconhecido, apaga as linhas anônimas do `visitorId`).
- Anônimo: `PUT|DELETE /public/v1/catalog/{slug}/anonymous-favorite` body `{ visitorId: uuid }` → 204; throttle por IP; limite de 100 por visitante; sempre 204 para slug desconhecido (sem enumeração); nunca grava IP.
- `GET /public/v1/catalog/by-slugs?slugs=a,b,c` → `{ items: PublicCatalogItemDto[]; missing: string[] }` (até 100 slugs, mesma visibilidade, preços e promoções do catálogo).
- Contagem: `FavoriteCountsService.countByModelIds(ids: UUID[]): Promise<Map<UUID, { logged: number; anonymous: number }>>` e `countByCategory(): Promise<Map<UUID, { logged: number; anonymous: number }>>` — um `GROUP BY` por tabela, sem N+1.

- [ ] **Step 1: Testes primeiro (Postgres real):** adicionar/remover idempotente; 101º recusado; merge (junta, respeita limite, ignora desconhecido, apaga as anônimas do visitante, repetição não duplica); anônimo (unicidade, 100 por visitante, slug desconhecido → 204 sem criar, remoção); by-slugs (invisível vai em `missing`, preços/promoção iguais aos do catálogo, limite 100); contagem por modelo e por categoria (modelo com 2 logadas + 3 anônimas → 5; categoria soma sem duplicar); apagar cliente remove `customer_favorites`; export traz os slugs; rotina apaga anônimas com `last_seen_at` > 12 meses.
- [ ] **Step 2: Implementar** migração (down remove tabelas), entidades, repositórios, use-cases, controllers com `@Throttle`, a rotina (`@nestjs/schedule` se já existir no projeto, senão o padrão de rotinas existente), DTOs com Swagger e `operationId`s; registre no `AppModule`.
- [ ] **Step 3:** suíte Postgres real completa; migração up/down/up no dev; `npm run api:generate`, commite os gerados e `npm run api:check` limpo.
- [ ] **Step 4: Commit(s)** `feat(favorite): favoritos no perfil, anônimos contados, merge e by-slugs`.

### Task 8: Site — coração, `useFavorites`, `/favoritos`, cabeçalho

**Files:**
- Create: `site/src/lib/favorites.ts` (armazenamento local: chave `luxis.favorites`, `luxis.visitorId`; parse tolerante), `site/src/components/favorites/{FavoritesProvider.tsx,FavoriteButton.tsx,FavoritesView.tsx,FavoritesLink.tsx}` (+ testes), `site/src/app/[locale]/favoritos/page.tsx` (+ `loading.tsx`)
- Modify: `site/src/components/catalog/ProductCard.tsx` (coração no canto superior direito da foto, **fora do `<a>`**), `ProductView.tsx` (coração), `site/src/components/layout/Header.tsx` (+ link com contador), `site/src/app/[locale]/layout.tsx` (provider), `site/src/components/account/SessionProvider.tsx` ou ponto de login (disparar o merge ao entrar e limpar a cópia local ao sair), `site/src/messages/pt.json`, política de privacidade (rascunho: linha sobre o contador anônimo)

**Interfaces:**
- Consumes: endpoints da Task 7 (hooks gerados pelo orval).
- Produces: `useFavorites(): { slugs: string[]; isFavorite(slug: string): boolean; toggle(slug: string): void; remove(slug: string): void; count: number; source: 'local' | 'server' }`; `FavoriteButton({ slug: string; name: string; className?: string })` com `aria-pressed`, rótulo "Favoritar {nome}" / "Remover {nome} dos favoritos", alvo ≥ 44 px, ícone `HeartIcon` preenchido na cor `primary` quando salvo.

- [ ] **Step 1: Testes (RED):** anônima: toggle grava no localStorage (máx. 100, mais recente primeiro), cria o `visitorId` no primeiro favorito, avisa o servidor em segundo plano e **ignora falha**; JSON inválido e storage indisponível não quebram; sincroniza entre abas (`storage`); logada: lista vem da API, toggle é otimista e desfaz em erro; ao entrar dispara `merge` com a lista local e o `visitorId` e passa a usar a do servidor; ao sair esvazia a cópia local; `FavoriteButton` não fica dentro de `<a>`; `FavoritesView` busca `by-slugs`, mostra cartões iguais aos do catálogo, mostra "Esta peça saiu do catálogo" com remover para `missing`, estado vazio, aviso "Entre na sua conta…" para anônima.
- [ ] **Step 2: Implementar** provider/hook/botão/página/link, integrar nos cartões e na página da peça, textos pt-BR e a linha da política de privacidade.
- [ ] **Step 3:** tsc, vitest do site, biome; verificação visual em 390 px e 1280 px (cartão com coração, `/favoritos` anônima e logada).
- [ ] **Step 4: Commit(s)** `feat(site): favoritos (localStorage para anônima, perfil para logada)`.

### Task 9: Admin — indicador de favoritos (catálogo, modelos, categorias)

**Files:**
- Modify (backend): DTOs/use-cases de listagem de modelos e de categorias do admin (`modules/product-model/.../get-all`, módulo `category`) e do catálogo do admin para incluir `favorites: { logged: number; anonymous: number; total: number }` via `FavoriteCountsService` (Task 7), com ordenação `favorites` onde houver ordenação; specs
- Modify (frontend): `frontend/src/components/models/models-table.tsx` e `model-dialog.tsx` (coluna "Favoritos" ordenável, tooltip logadas/anônimas, número no detalhe), tela de categorias (coluna "Favoritos" com a soma, ordenável; no detalhe, o modelo mais favoritado), `frontend/src/components/catalog/catalog-table.tsx`, `preview/piece-grid.tsx` (contador `♥ N` no cartão), `preview/featured-tab.tsx` (destaque "mais favoritadas", top 5), `frontend/src/messages/{pt,en}.json`, contratos gerados

**Interfaces:**
- Consumes: `FavoriteCountsService.countByModelIds` / `countByCategory` (Task 7).
- Produces: `favorites: { logged: number; anonymous: number; total: number }` em cada item de modelo e de categoria do admin (`total = logged + anonymous`); `PreviewItem.favorites` no previewer.

- [ ] **Step 1: Testes (RED):** backend: listagem de modelos e de categorias devolve os números certos, em lote (uma consulta de contagem por lista, não por linha — afirmar o número de queries), modelo sem favoritos devolve 0/0/0; frontend: colunas ordenam por `total`, o tooltip mostra os dois números, o top 5 do destaque ordena corretamente e some se todos forem 0, o cartão do previewer mostra `♥ N`.
- [ ] **Step 2: Implementar** backend e frontend; `npm run api:generate`, commite os gerados, `npm run api:check` limpo.
- [ ] **Step 3:** suíte Postgres real completa, vitest e tsc do frontend, biome.
- [ ] **Step 4: Commit(s)** `feat(admin): indicador de favoritos em catálogo, modelos e categorias`.

### Task 10: Limpeza do Cloudinary, seeds, Ajuda/tour, documentação e verificação final

**Files:**
- Modify: `backend/src/shared/infra/database/seeds/*` (imagens de seed servidas pelo mock de mídia ou por hosts de teste já permitidos), `frontend/src/components/help/*` e `onboarding/tour-steps.ts` (textos: fotos 3:4, ponto de foco, favoritos e indicador), `README.md`/`README.PT_BR.md`, `docs/` (API.md, OPERATIONS.md, LGPD.md: bucket/CloudFront, favoritos e contador anônimo, retenção de 12 meses), `docker-compose.yml`, `.env.example`s, `render.yaml` se citar Cloudinary
- Test: varredura `git grep -il cloudinary` fora de `docs/superpowers` e de migrações antigas retorna vazio

- [ ] **Step 1:** `git grep -il cloudinary` e remova/ajuste cada ocorrência restante (código, env, docs, mocks, testes).
- [ ] **Step 2:** seeds idempotentes rodando em banco descartável; textos de Ajuda e tour atualizados (pt/en no admin).
- [ ] **Step 3: Verificação final:** backend unit; Postgres real completo (0 puladas); vitest do frontend e do site; `tsc` dos três; `npx biome lint` por pastas; `terraform test`; `npm run api:check` depois do commit; drift de schema (só as 3 FKs de base esperadas); migrações up/down/up no dev; verificação visual no navegador (catálogo, página da peça, carrinho, `/favoritos`, admin: previewer, modelos, categorias, seletor de foco).
- [ ] **Step 4: Commit** `chore: remove o Cloudinary, seeds e documentação da mídia e dos favoritos`.
