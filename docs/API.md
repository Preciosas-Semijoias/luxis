# API

## Enderecos

Em desenvolvimento:

- Base URL: `http://localhost:3000`
- Swagger UI: `http://localhost:3000/api/docs`
- OpenAPI JSON: `http://localhost:3000/api/docs-json`
- Healthcheck: `GET /health`

O contrato versionado localmente fica em `backend/openapi.json` e e gerado pelo script `generate:spec`.

## Autenticacao

A sessao de navegador usa cookie JWT httpOnly configurado por `AUTH_COOKIE_NAME`.

Endpoints centrais:

- `POST /auth/login`: autentica credenciais e cria a sessao.
- `POST /auth/verify`: verifica a sessao atual; Bearer token tambem e aceito para clientes compativeis.
- `POST /auth/logout`: encerra a sessao e limpa o cookie.
- `POST /auth/change-password`: troca a propria senha (exige `currentPassword`), encerra as outras sessoes e devolve um novo cookie.

Para clientes que nao usam cookies:

```http
Authorization: Bearer <jwt>
```

Nunca envie `JWT_SECRET` ao frontend e nunca persista tokens de sessao em localStorage.

## Convencoes HTTP

- JSON e o formato padrao de entrada/saida.
- DTOs rejeitam campos desconhecidos.
- Erros sao normalizados pelo filtro global de excecoes.
- `204 No Content` e usado em operacoes que nao retornam corpo, como login/logout conforme o endpoint.
- Datas devem ser enviadas em formato ISO quando o DTO solicitar uma data.
- UUIDs devem ser enviados como strings UUID validas.

## Areas de endpoints

Os controllers sao agrupados por contexto:

- `auth`: autenticacao, senha e sessao.
- `users`: administracao de usuarios e papeis.
- `users` (localização da revendedora): `PATCH /users/me/orders-opt-in` (`{ enabled }`; só RESELLER, no próprio usuário) liga/desliga o recebimento de pedidos de clientes do site e responde `{ ordersOptIn, hasLocation }`. Ligar sem coordenadas é permitido, mas `hasLocation: false` avisa que ela **não receberá pedidos** até haver `lat`/`lng` (CEP geocodificado ou ajuste da administração). `PATCH /users/:id/location` (`{ lat, lng }`; só ADMIN; lat −34..6, lng −74..−28, até 5 casas) ajusta as coordenadas. As coordenadas são grosseiras (≈ 1 km), derivadas do CEP da residência ao mudar o CEP ou ao virar revendedora; falha de geocodificação nunca bloqueia o cadastro (ficam nulas). `lat`, `lng`, `ordersOptIn` e `lastOrderAt` só aparecem para a administração e para o próprio usuário, e nenhum endpoint `/public/v1/*` devolve endereço ou localização (teste: `backend/test/unit/user/location-privacy.spec.ts`).
- `orders` (pedidos, antes "leads"): `GET /orders/page` e `GET /orders/my` (escopo da revendedora; a administração vê todos), `GET /orders/:id` (itens com preço gravado, disponibilidade e quantidade retirada), `PATCH /orders/:id/status` (corpo `{ status }` com `CONTACTED` ou `LOST`; a confirmação tem rota própria), `PATCH /orders/:id/items/:itemId/availability` (`HAVE`/`MISSING`: conferência tenho/não tenho), `GET /orders/:id/confirmation-preview` (recalcula os preços na hora e mostra a diferença) e `POST /orders/:id/confirm` (escolhe as peças físicas por item, `retired` para o que ficou de fora, `priceMode` `CURRENT` (preço da hora da confirmação) ou `KEEP_ORDER`, este só para a administração e com `keepPriceReason` de 5 caracteres ou mais; cria a venda). Status do pedido: `NEW`, `CONTACTED`, `CONFIRMED`, `LOST`, `EXPIRED`. Confirmar um pedido já `CONFIRMED`, `LOST` ou `EXPIRED` responde 409; duas confirmações simultâneas criam uma venda só. A venda criada guarda o preço por peça e o vínculo com o pedido.
- `public/v1/orders` (cliente do site, sessão obrigatória): `POST /public/v1/orders` fecha o carrinho (`items: [{ slug, quantity }]`; o servidor calcula e grava os preços, o cliente não envia valor algum; 409 `ITEMS_UNAVAILABLE` com `unavailableSlugs` quando há item inválido; mesmo carrinho da mesma cliente em 10 minutos devolve o pedido existente e um carrinho diferente expira o pedido `NEW` anterior que ainda não teve o WhatsApp aberto; limite diário por conta) e `PATCH /public/v1/orders/:code/wa-opened` registra que o WhatsApp foi aberto. A mensagem do WhatsApp leva só o código do pedido, nunca valores.
- Link de catálogo da revendedora (`users/me/catalog-link`, sessão do painel, **só RESELLER**, sempre o próprio): `GET` consulta, `POST` gera um código novo (o anterior deixa de valer) e `DELETE` desativa; os três respondem `{ code }` (`null` sem link). `POST` sem telefone que vire número de WhatsApp responde 409, com `PHONE_REQUIRED` no campo `error`. Outro papel recebe 403. O código tem 12 caracteres e é a credencial do link: nos logs do backend (URL da requisição e filtro de erros) o trecho depois de `reseller-catalogs/` sai como `[Redacted]`.
- `public/v1/reseller-catalogs/:code` (anônimo, `private, no-store`, throttle de 120/min): o catálogo do link `/r/<código>`, restrito às peças do catálogo geral que têm ao menos uma unidade `ASSIGNED` no estoque da dona. `GET` devolve só `{ resellerName }` (primeiro nome); `GET .../items` (mesma consulta e resposta de `GET /public/v1/catalog`), `GET .../items/:slug` e `GET .../categories` são a listagem, a peça e as categorias dentro do link. Código malformado, inexistente, desativado ou de dona inelegível (não é mais revendedora ativa, ou sem WhatsApp) responde o mesmo 404. Nenhuma resposta traz número de série, custo, quantidade, endereço, telefone ou id de usuária.
- Pedido pelo link: `POST /public/v1/orders` aceita `catalogCode`. O pedido vai direto para a dona do link, sem roteamento por distância, com `assigned_by = CATALOG_LINK`, sem distância e sem mexer no rodízio (`last_order_at`). Link que não vale mais responde 409 `CATALOG_UNAVAILABLE` (nada é criado nem redirecionado); peça sem unidade no estoque dela sai em 409 `ITEMS_UNAVAILABLE` (a quantidade não é conferida). A idempotência de 10 minutos, a expiração do pedido anterior e a reserva de promoção na cotação valem só dentro do mesmo link (ou só dentro do catálogo geral).
- `promotions` (promoções por peça, **só a administração**; revendedora recebe 403): `GET /promotions/page` (filtros por estado calculado e nome), `GET /promotions/:id` (alvos com consumidas, reservadas e restam), `POST /promotions`, `PATCH /promotions/:id`, `POST /promotions/:id/end` (encerra na hora, sem volta) e `POST /promotions/:id/duplicate` (devolve um **rascunho não salvo**, sem datas; nada é gravado até um `POST`). Tipos: `FIXED_PRICE` (só alvo por modelo) e `PERCENT_OFF` (modelo, categoria ou catálogo todo; até 100). Cada alvo tem `value` e, só por modelo, `unitLimit`. As datas viajam em ISO 8601 e ficam em `timestamptz`. **Estado** calculado, nunca gravado: `SCHEDULED` (ainda não começou), `ACTIVE`, `ENDED` (passou do fim ou foi encerrada à mão) e `EXHAUSTED` (todos os alvos com limite gastos). **Edição:** antes do início tudo muda; depois, só o nome, o fim e o **aumento** do limite; encerrada, só o nome. Entre as promoções ativas vale o **menor preço final** (empate: a mais antiga) e o preço final nunca passa do preço base.
- Promoção no pedido: o servidor calcula o preço (a mesma função para vitrine, fechamento do carrinho e confirmação) e grava no item `unit_price`, `base_price`, `promotion_id` e o alvo. O limite **só é consumido na confirmação** do pedido (um `UPDATE` atômico no contador, feito logo depois de o pedido passar para confirmado e antes de criar a venda, **fora** da transação da venda; falha depois disso reverte a confirmação e devolve as unidades). Só as unidades que saem na venda contam. O preço de um item que mantém a promoção nunca passa do preço base atual do modelo (vale o menor dos dois). **Reservadas** são os itens de pedidos `NEW` ou `CONTACTED` com a promoção: não expiram sozinhas e saem quando o pedido é confirmado, perdido ou expirado. Se a promoção terminou **só por data** entre o pedido e a confirmação, ela é **estendida** para aquele pedido. Se o **limite esgotou**, o item volta ao preço base e `GET /orders/:id/confirmation-preview` mostra a diferença; `priceMode` `KEEP_ORDER` (só administração, com motivo) mantém o preço do pedido e a unidade sai acima do limite, sem ser contada. Quantidade acima do que resta vira duas linhas do mesmo modelo no pedido (a parte promocional e o excedente pelo preço base). Cupom e regras de carrinho ficam para o projeto 2b.
- Vitrine (`GET /public/v1/catalog` e `/:slug`): modelos em promoção trazem o preço base, o final, `endsAt` e, com limite, `remaining`. O catálogo público tem cache (60 s no servidor, CDN até 5 min), então **`remaining` pode atrasar cerca de 6 minutos**; a conta definitiva é feita na confirmação, nunca pelo número da vitrine. `GET /public/v1/catalog/:slug/region-stock` (cliente logada, `private, no-store`) devolve só a contagem de peças das revendedoras dentro do raio, sem nome nem identificação.
- `cart-rules` (regras de carrinho e cupons, **só a administração**; revendedora recebe 403): `GET /cart-rules/page` (filtros por estado calculado, tipo e nome), `GET /cart-rules/:id` (detalhe com consumidos, reservados e restam), `POST /cart-rules`, `PATCH /cart-rules/:id`, `POST /cart-rules/:id/end` (encerra na hora, sem volta) e `POST /cart-rules/:id/duplicate` (devolve um **rascunho não salvo**, sem datas nem código). **Tipos** (`kind`): `ORDER_DISCOUNT` (percentual ou valor em reais sobre o pedido, com `maxDiscount` e `tiers` por peças `ITEMS` ou total `TOTAL`, todas do mesmo critério e mínimo crescente), `BUY_X_GET_Y` (`buy`, `get`, `percentOff`; a cada X+Y peças as Y mais baratas do grupo levam o desconto) e `BUNDLE` (conjunto de modelos por `bundlePrice`, abaixo da soma dos preços atuais; o escopo precisa cobrir as peças). `params` muda por tipo e é validado no DTO. **Cupom:** `code` (3 a 32 caracteres `A-Z0-9_-`, único sem diferenciar maiúsculas); vazio = regra automática. **Empilhamento e prioridade:** `stackable` e `priority` (menor número aplica primeiro, padrão 100); uma regra **não somável** só vale se o desconto dela sozinha for estritamente maior que a soma das somáveis (empate fica com as somáveis); mínimo de valor/peças e faixas medem o valor **original** do escopo. Um cupom por pedido. **Limites:** `maxUses` (total) e `perCustomerUses` (cupom criado sem o campo = **1**; `null` explícito = sem limite); `firstPurchaseOnly` (primeira compra = cliente sem venda com status diferente de `PENDING` e `CANCELLED` e sem pedido `CONFIRMED`; só é consumida **uma vez por cliente**: o segundo pedido aberto perde o desconto na confirmação com `CUSTOMER_LIMIT`) e regra exclusiva de clientes. **Estado** calculado, nunca gravado: `SCHEDULED`, `ACTIVE`, `ENDED` (passou do fim ou encerrada à mão) e `EXHAUSTED`. **Edição:** antes do início tudo muda; depois, só o nome, o fim e o **aumento** dos limites de uso; encerrada, só o nome (a revalidação roda sob lock).
- `public/v1/cart/quote` (`POST`, cotação do carrinho): **anônima permitida**, não grava nada e não exige `Origin`; com cliente logada vale também primeira compra e regras exclusivas. Corpo `{ items: [{ slug, quantity }], coupon? }`; resposta com preço por peça, descontos por regra, total, `hints` (faltam peças ou valor para a próxima faixa; cupom desconhecido, não iniciado, encerrado, esgotado, fora da primeira compra ou `COUPON_NOT_ELIGIBLE` = o cupom é válido mas não gera desconto nos itens do carrinho; cupom **exclusivo** de clientes para quem não está na lista responde `COUPON_UNKNOWN`, igual a um código que não existe) e `unavailable`. `Cache-Control: private, no-store` (o proxy do site trata `public/v1/cart` como `no-store` e repassa o cabeçalho). Throttle de **20 por minuto** (mesmo do fechamento do carrinho). O site descarta o cupom do navegador em `UNKNOWN`, `ENDED`, `EXHAUSTED` e `NOT_STARTED`.
- Cupom e regras no pedido: `POST /public/v1/orders` aceita `coupon` e recalcula tudo no servidor (cupom que não vale responde 409 `COUPON_NOT_APPLIED` com `hint.kind`: `COUPON_NOT_ELIGIBLE` quando não gera desconto nos itens, `COUPON_UNKNOWN`, `COUPON_ENDED` etc.; a comparação do código é normalizada, trim e maiúsculas). O pedido grava o desconto **rateado por peça** em `order_items.discount` (o desconto de cada regra é dividido entre as linhas e, dentro da linha, entre as unidades; a soma fecha ao centavo) e uma foto de cada regra aplicada em `order_applied_rules` (sobrevive à regra). **A regra só é consumida na confirmação**, logo depois da troca de status para confirmado e **antes** de a venda ser criada (mesmo fluxo e mesma ressalva de transação das promoções; falha na venda reverte o pedido e devolve os usos): **toda** regra aplicada grava um resgate (`cart_rule_redemptions`, um por regra e pedido) e sobe `uses_consumed`, também a que não tem limite (nesse caso só para contagem e relatório). Regra vencida ou encerrada à mão continua valendo para o pedido já feito; exclusividade e primeira compra valem como eram na hora do pedido (não se reavaliam). **Confirmação parcial:** `GET /orders/:id/confirmation-preview` e a confirmação **recalculam** as regras só com as unidades que saem; regra que não vale mais vira `ruleLost` (`CONDITION_NOT_MET`, `LIMIT_EXHAUSTED`, `CUSTOMER_LIMIT` ou `RULE_UNAVAILABLE`) e a venda sai sem ela. Com `priceMode: KEEP_ORDER` (só administração, com motivo) valem os descontos do pedido, escalados pela parte mantida de cada regra. A venda grava `confirmed_discount` (por item e por regra aplicada) no momento da confirmação; pedidos confirmados **antes** dessa coluna não têm o valor (sem backfill) e seguem mostrando o desconto da hora do pedido. **Reservadas** são os usos de pedidos `NEW` ou `CONTACTED`: não expiram sozinhas. Devolução e cancelamento **não devolvem** usos.
- `campaigns` (campanhas sazonais, **só a administração**; revendedora recebe 403): `GET /campaigns/page` (filtros `status`, `archived`, `q`), `GET /campaigns/palettes` (catálogo fechado de paletas: chave, rótulo e tokens), `GET /campaigns/:id`, `POST /campaigns`, `PATCH /campaigns/:id`, `POST /campaigns/:id/duplicate` (devolve um **rascunho não salvo**, sem datas), `POST /campaigns/:id/archive` (campanha ativa não arquiva: 409 `CAMPAIGN_NOT_ARCHIVABLE`), `POST /campaigns/:id/window-preview` (só leitura: `shorten`, `extendable`, `outside` e `conflict`) e `POST /campaigns/images/upload-url` (POST pré-assinado em `campaigns/<uuid>.<ext>`, mesma política das fotos de peça). **Janela única** `[starts_at, ends_at)`: só uma campanha não arquivada fica ativa por vez; cruzar a janela de outra responde 409 `CAMPAIGN_OVERLAP` com `{ id, name }`. **Estado** calculado, nunca gravado: `SCHEDULED`, `ACTIVE`, `ENDED` (`archived` vai à parte). Cabeçalho `TEXT` (exige título), `BANNER` (exige as imagens de desktop e de celular) ou `HERO` (exige o lado). Texto sem `<` nem `>`. **Tamanho da imagem do cabeçalho:** `desktopHeight` e `mobileHeight` (inteiros de 120 a 900 px, padrão 420 e 360) são a altura máxima no site; a imagem aparece **inteira, sem recorte** (`object-contain`), reduzida para caber nessa altura (o ponto de foco não vale mais para banner e hero). Fora da faixa: 400. **Alterar a janela** (`PATCH`) recorta as ofertas ligadas que passariam do novo período (`extendOffers` escolhe as que acompanham uma janela maior; `unlinkOffers` desliga em vez de recortar); oferta inteiramente fora do novo período é desligada, mantendo as datas. Promoção e regra de carrinho aceitam `campaignId` (`null` desliga): as datas precisam caber na janela (409 `OFFER_OUTSIDE_CAMPAIGN_WINDOW`) e as páginas aceitam o filtro `campaignId`.
- `public/v1/campaign/active` (`GET`, anônimo, throttle 120/min): a campanha ativa agora ou `null`. Devolve `theme` (variáveis `--color-*` com `#rrggbb`, resolvidas no servidor a partir do catálogo fechado), cabeçalho (cada imagem traz `height`, a altura máxima em px), bloco da home e `endsAt`; **nunca** id, autoria nem datas de criação. `Cache-Control: public, max-age=15, stale-while-revalidate=30`; o site renova a cada 60 s, então uma mudança leva **até 60 s** para aparecer. `GET /public/v1/catalog?campaign=<slug>` filtra pelas peças das promoções ligadas à campanha ativa (slug desconhecido ou de campanha que não está ativa devolve lista vazia).
- `categories`: categorias. A listagem do admin traz `favorites` (`{ logged, anonymous, total }`) por categoria.
- `product-models`: modelos de produto. `POST /product-models/images/upload-url` (só quem pode criar modelo; corpo `{ contentType }` com `image/jpeg`, `image/png` ou `image/webp`) devolve uma **política de POST pré-assinado** para o S3 (chave `product-models/<uuid>.<ext>`, até 10 MB, validade 300 s) e a `publicUrl` do CloudFront; o admin envia o arquivo direto ao S3 e grava a `publicUrl` em `photoUrl` ou na galeria. Nenhuma chave secreta viaja na resposta. Cada imagem tem `focusX` e `focusY` (inteiros 0 a 100, padrão 50/50; fora disso 400): o ponto de foco do recorte 3:4 que o site aplica com `object-position`. A URL enviada precisa ser do `MEDIA_PUBLIC_BASE_URL` (ou já gravada antes); ao remover imagem ou modelo o backend apaga o objeto no S3 e, se o S3 falhar, só registra no log. A listagem do admin traz `favorites` (`{ logged, anonymous, total }`) por modelo; a administração só vê **números agregados**, nunca quem favoritou.
- `public/v1/me/favorites` (cliente logada, `private, no-store`; máximo **100** por cliente): `GET` (slugs, mais recentes primeiro), `PUT /:slug` e `DELETE /:slug` (idempotentes) e `POST /merge` (junta a lista do localStorage ao perfil: respeita o limite, ignora slug desconhecido, é idempotente e apaga as linhas anônimas do `visitorId` para não contar em dobro). `GET /public/v1/catalog/by-slugs?slugs=a,b,c` (até 100) devolve os cartões pela lista de favoritos; o que saiu do catálogo não vem como à venda. `PUT` e `DELETE /public/v1/catalog/:slug/anonymous-favorite` (corpo `{ visitorId }`, UUID aleatório sem dado pessoal; sem cookie e sem IP gravado) só alimentam o contador anônimo: unicidade `(visitor_id, modelo)`, máximo de 100 por visitante, `@Throttle` de 30/min e teto por IP por dia (IPv6 agrupado por /64), e a falha nunca atrapalha o coração do site.
- `products`: unidades, status e catalogo. `GET /products/page` pagina no banco (`page`, `limit` ≤ 200, `search`, `sort=campo:asc|desc`, `status`, `modelId`, `categoryId`, `supplierId`, `minPrice`, `maxPrice`, `arrivedFrom`, `arrivedTo`) e devolve `{ items, total, statusCounts, totals }`; revendedora só enxerga o próprio estoque.
- `batches`: lotes e entradas.
- `inventory`: consultas e disponibilidade.
- `sales`: `GET /sales/page` (aceita também `customerId`; mesmo contrato de `/products/page`: `page`, `limit`, `search`, `sort`, `status`, `paymentMethod`, `resellerId`, `minTotal`, `maxTotal`, `soldFrom`, `soldTo`; devolve `{ items, total, statusCounts, totals }`). Vendas e pagamentos.
- `returns`: devolucoes.
- `shipments`: envios.
- `ownership-transfers`: transferencias entre revendedores.
- `customers`: clientes e carteira.
- `suppliers`: fornecedores.
- `admins-kpis-*`: indicadores administrativos.
- `reseller-kpis-*`: indicadores do revendedor.

### Valores monetarios nos indicadores

Os valores em R$ chegam como string com 2 casas decimais (`"230.50"`):

- `ReturnProduct.salePrice`: preco de venda de cada peca devolvida (indicadores de devolucao do admin).
- `TotalReturnsInPeriodDto.totalValue`: soma dos precos das pecas devolvidas no periodo (`"0.00"` sem devolucoes).
- `POST /kpi/my-space/returns/value`: valor das pecas devolvidas pelo revendedor logado (`{ "totalValue": "230.50" }`). `POST /kpi/my-space/returns/count` continua devolvendo a contagem.
- `GET /ownership-transfers`: cada item traz `products[]` (`productId`, `serialNumber`, `modelName`, `salePrice`, `status`, `reason`), `status` calculado, `correctsId` e `correctedById`.
- `GET /products/summary`: contagem e somas (`count`, `totalCost`, `totalSalePrice`) por modelo e status (`IN_STOCK|ASSIGNED|SOLD`), agregadas no banco. Admin/assistente veem tudo; a revendedora, so o proprio estoque. Alimenta KPIs de produtos e modelos, a lista de modelos e as contagens do sino do admin, sem baixar peca por peca.
- `GET /kpi/my-space/products/stale-count?days=30`: quantas pecas da revendedora logada estao paradas ha mais de `days` dias (1 a 3650), contadas no banco pela data da ultima chegada (romaneio ou transferencia concluida). Alimenta o aviso "paradas" do sino e do inicio.
- `GET /products/summary/by-category`: contagem e somas (`count`, `totalCost`, `totalSalePrice`) das pecas por categoria e status, agregadas no banco (poucas linhas). Alimenta os KPIs de estoque e o sino/inicio. `GET /products/summary` (por modelo) fica so para a tela de modelos. Escopo: admin/assistente veem tudo; revendedora so o proprio estoque.
- `GET /sales/summary`: vendas agregadas para os KPIs, sem baixar venda por venda. `daily` (vendas que valem, por dia, ultimos 6 meses: `count`, `totalAmount`, `pieces`), `byReseller` (ranking do mes corrente ate hoje: `resellerId`, `resellerName`, `count`, `totalAmount`), `byStatus` (por status, sem recorte de data: `count`, `totalAmount`, `outstanding`, `openCount`) e `topOverdue` (as 20 atrasadas de maior saldo). A revendedora recebe so as proprias vendas.
- `GET /sales/customer-facts`: fatos de compra dos clientes ja agregados no banco: `newThisMonth`, `recurring`, `buyersThisMonth`, `buyersPreviousMonth` (mesma janela de dias do mes anterior) e `buyersByMonth` (compradoras distintas por mes, 6 meses). Alimenta os KPIs de clientes. Escopo igual ao de `/sales/summary`.
- `GET /kpi/admin/products/in-stock/for-more-than/:days/by-model`: pecas paradas ha mais de `days` dias (1 a 3650) agrupadas por modelo: `modelId`, `modelName`, `count`, `value`. Substitui a lista inteira no KPI de estoque parado.
- `GET /logistics-summary`: romaneios, devolucoes e transferencias agregados para os KPIs de logistica. Cada um traz `daily` (por dia, fuso America/Sao_Paulo, e status, ultimos 6 meses) e `byStatus` (sem recorte de data; transferencias por par de revendedoras). Pecas de devolucao nao contam recusadas nem canceladas; valor de transferencia soma so pecas efetivamente transferidas. A revendedora recebe so o que e dela (transferencias que enviou ou recebeu).
- `GET /products/holders?ids=a&ids=b` (admin/assistente, ate 200 ids): quem esta com cada peca informada (`productId`, `name`, `since`), pelo romaneio ou transferencia concluida mais recente. Alimenta a coluna "Com quem" da lista de produtos, apenas para as pecas da pagina.
- Transferencias e devolucoes sao por peca. Status da peca: `PENDING`, `ACCEPTED`, `REJECTED`, `CANCELLED`, `DONE`. Status do registro (calculado): `PENDING`, `APPROVED` (aceito), `PARTIALLY_ACCEPTED`, `REJECTED`, `CANCELLED`, `FINISHED`/`RETURNED` (feito).
- `POST /ownership-transfers` recebe `productIds[]` (e `correctsId` opcional para corrigir uma transferencia concluida: origem/destino invertidos e pecas ja transferidas). `POST /returns` recebe `productIds[]`.
- `PATCH /ownership-transfers/{id}/items` e `PATCH /returns/{id}/items`: `{ decisions: [{ productId, status: ACCEPTED|REJECTED|CANCELLED, reason? }] }`. Admin aceita/recusa/cancela; quem criou so cancela; quem recebe a transferencia so recusa. Tudo ou nada.
- `PATCH /ownership-transfers/{id}/cancel` e `PATCH /returns/{id}/cancel`: cancela as pecas em aberto (admin ou criadora).
- Contestacao de devolucao feita (`RETURNED`): `POST /returns/{id}/contestations` (`{ reason }`, so a revendedora da devolucao, uma em aberto por vez), `GET /returns/contestations?status=OPEN|RESOLVED` (equipe ve todas; revendedora as proprias) e `PATCH /returns/contestations/{id}/resolve` (`{ note? }`, so admin). Nao mexe em estoque nem na devolucao original; a correcao segue pelo romaneio.
- `PATCH /ownership-transfers/{id}/status` e `PATCH /returns/{id}/status` (admin): `APPROVED` aceita as pendentes, `REJECTED`/`CANCELLED` encerram as abertas, `FINISHED`/`RETURNED` executa (move so as aceitas). Demais valores: 400. O antigo `PATCH /{id}` de edicao foi removido.

Consulte o Swagger para parametros, respostas e autorizacao de cada operacao. O arquivo `backend/openapi.json` deve ser atualizado junto com mudancas publicas na API.

## Geracao do cliente frontend

```bash
npm --prefix backend run generate:spec
npm --prefix frontend run generate:types
npm --prefix frontend run generate:api
```

O Orval gera hooks React Query e modelos em `frontend/src/api`. Alteracoes manuais nesses arquivos serao perdidas na proxima geracao.

## CORS

O backend le `CORS_ORIGINS` como lista separada por virgulas. Exemplos:

```env
CORS_ORIGINS=http://localhost:3001,http://127.0.0.1:3001
```

Em desenvolvimento controlado, `CORS_ORIGINS=*` habilita qualquer origem. Em producao, prefira uma lista explicita com HTTPS.

## Healthcheck

```bash
curl http://localhost:3000/health
```

Resposta esperada:

```json
{
  "status": "ok",
  "environment": "development",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

O timestamp e variavel; o exemplo mostra apenas o formato.

## Listagens paginadas
`GET /products/page`, `/sales/page`, `/shipments/page`, `/returns/page` e `/ownership-transfers/page` , `/users/page`, `/batches/summary` (todos os lotes sem pecas, com `totalItems`, `totalCost` e `modelCount` somados no banco), `/batches/page` (busca por fornecedor; ordena por `arrivalDate`, `supplierName`, `totalItems`, `totalCost`) e `/customers/page` (com `purchaseCount`, `totalSpent` e `lastPurchase` por cliente) aceitam `page`, `limit` (≤ 200), `search`, `sort=campo:asc|desc`, `status` e filtros próprios de cada recurso, e devolvem `{ items, total, page, limit, statusCounts }` (produtos e vendas também `totals`). A revendedora só enxerga os próprios registros. As rotas sem `/page` seguem devolvendo o array completo.

## Siglas, tag e número de série

- Número de série: `1226B-BRAC-TORCI-004` (lote, sigla da categoria, sigla do modelo, número). A **tag** é o que vem depois do lote (`BRAC-TORCI-004`); não é um campo à parte. Peças do formato antigo (`1226A-AN-SOL-001`) são mostradas pelo número de série inteiro.
- O número é contínuo por categoria + modelo, entre lotes: a tag não se repete.
- `code` em categoria (3 a 4 caracteres, único) e em modelo (2 a 5, único na categoria): opcional ao criar e editar; sem ele o servidor sugere. Repetido responde 409 dizendo de quem é. Mudar vale só para peças novas.
- `entries[].modelCode` em `POST /batches`: sigla do modelo novo.
- `GET /categories/code-suggestion?name=` e `GET /product-models/code-suggestion?name=&categoryId=|categoryName=&taken=`: sigla livre para o nome.
- `GET /products/page?sort=tag:asc` ordena pela tag.
