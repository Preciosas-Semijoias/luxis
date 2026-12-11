# Promoções por peça (projeto 2a de 3 das campanhas sazonais)

Projeto 2 ("Campanha e preços reais") dividido em **2a** (este: promoção de/por por peça, com agendamento, quantidade limitada e vitrine) e **2b** (regras de carrinho: **cupom com limite de uso**, compre X leve Y, combos, primeira compra, desconto por quantidade ou valor; spec própria depois). Banner e tema da campanha são o projeto 3.

## Intenção

A administradora faz uma promoção real ("de R$ 240 por R$ 160"), com início e fim, às vezes com número limitado de peças, e a anuncia às revendedoras por fora (WhatsApp). O site mostra o preço promocional, o timer e quantas peças restam. O pedido nasce com o preço promocional calculado no servidor, e a promoção só é "gasta" quando a revendedora **confirma** o pedido.

## Decisões do dono (já tomadas)

- Se a promoção acaba (por tempo) entre o pedido e a confirmação, ela é **estendida** para aquele pedido.
- A quantidade limitada **só é consumida na confirmação**. Ao esgotar, a peça por aquele preço passa a esgotada.
- A cliente vê quantas peças há na região dela, quantas estão reservadas pelos pedidos em aberto e quantas restam.
- Pedido vem com preço promocional; a revendedora deve fechar o quanto antes.
- Só a administração mantém um preço antigo na confirmação (já existe, projeto 1).

## Objetivos

- Entidade de promoção com escopo, preço, janela de datas e limite opcional.
- Um único cálculo no `PricingService`: o preço do pedido, o preço de vitrine e o recálculo na confirmação usam a mesma função.
- Admin: página "Promoções" (DataTable + formulário em painel), com estado calculado (agendada, ativa, encerrada, esgotada).
- Site: de/por, selo, timer e "restam N" no card, na página da peça e no carrinho.
- Consumo atômico na confirmação, junto da criação da venda.

## Não-objetivos

- Regras de carrinho (2b), banner e tema (3), comissão de quem cede a peça, prazo de reserva automático (a reserva é só a contagem dos pedidos em aberto, sem expirar sozinha), promoção por cliente.

## Desenho (escolhas minhas, para você corrigir)

**Dados.** `promotions` (id, nome, tipo `FIXED_PRICE | PERCENT_OFF`, `starts_at`, `ends_at`, ativa/arquivada, criada por) e `promotion_targets` (promoção, alvo: `model_id` **ou** `category_id` **ou** todo o catálogo; valor: preço fixo ou percentual; `unit_limit` e `units_consumed` opcionais). Preço fixo só vale com alvo por modelo; categoria e catálogo todo só aceitam percentual e não têm limite. O limite é por modelo.

**Qual promoção vale.** Entre as ativas na data, vence o **menor preço final**; empate vai para a mais antiga. Modelo sem preço base > 0 continua indisponível. O preço final nunca passa do preço base.

**`PricingService`.** `quoteForCheckout` devolve por linha `unitPrice`, `basePrice`, `promotionId?`, `endsAt?`, `remaining?`. A vitrine usa a mesma resolução (leitura em lote por modelo). O item do pedido grava `unit_price` (já existe), `base_price` e `promotion_id`.

**Quantidade acima do que resta.** A promoção cobre no máximo `remaining` unidades. O excedente vira outra linha do mesmo modelo pelo preço normal (o pedido aceita duas linhas do mesmo modelo, diferenciadas por `promotion_id`; o construtor confere se há unicidade a ajustar). O carrinho mostra as duas linhas.

**Reservadas.** `reservadas` = unidades dos itens de pedidos NOVO ou CONTATADO com aquela `promotion_id`. `restam` = `unit_limit` − `units_consumed` − `reservadas`, nunca abaixo de zero. Na vitrine pública só aparece o número `restam` (nada de pedido, cliente ou revendedora).

**Na região da cliente.** Cliente logada com localização vê "N peças na sua região" (unidades em estoque das revendedoras dentro do raio das configurações, só a contagem, sem nome de revendedora). Sem localização, não aparece.

**Confirmação.** Dentro da transação da venda: para cada item com promoção, `UPDATE ... SET units_consumed = units_consumed + q WHERE units_consumed + q <= unit_limit`. Se a promoção expirou **por tempo**, vale para o pedido (extensão). Se o **limite** esgotou, o item volta ao preço atual, o diff da confirmação mostra a mudança (mecanismo do projeto 1), e a administração pode manter o preço do pedido. Confirmação parcial só consome as unidades que saem na venda; unidades retiradas não consomem.

**Admin.** Página "Promoções": lista com estado, janela, alvos e consumo (consumidas/reservadas/limite); formulário com escolha do alvo, tipo, valor, datas e limite, prévia do preço final de um modelo escolhido; encerrar antes do prazo e duplicar. Só administração cria e edita; revendedora vê a promoção no catálogo e nos pedidos.

## Cupom (previsto no 2b; o 2a já deixa a base)

Exemplo do dono: "as 300 primeiras a usar o cupom XPTO ganham XYZ". Em vez de um cupom fixo, o desenho prevê um cupom **configurável por recompensa, condições e limites**, que cobre os usos comuns:

**Recompensa (o que ganha)**
- Desconto percentual (com **teto** opcional em reais: "10% até R$ 30").
- Desconto em reais (valor fixo no pedido).
- Brinde (peça de graça): previsto no modelo de dados, fora da primeira entrega.
- Frete grátis não se aplica: o Luxis não calcula frete (a entrega é combinada com a revendedora).

**Condições (quando vale)**
- Valor mínimo do pedido e/ou mínimo de peças.
- Só na **primeira compra** da cliente (sem venda confirmada anterior).
- Escopo: pedido todo, ou só certos modelos/categorias; opção "não vale em peça já em promoção".
- Janela de datas (início e fim).
- Exclusivo de uma cliente ou lista (aniversário, recompra, pedido de desculpas).
- Cupom **da revendedora** (código de indicação): quem o usou fica atribuído a ela e o uso entra nos números dela.

**Limites (quanto vale)**
- Total de usos ("as 300 primeiras"), consumido **na confirmação**, de forma atômica.
- Usos por cliente (padrão: 1).
- As "reservadas" são os pedidos em aberto com o cupom; o site mostra quantos usos restam.

**Combinação**
- Um cupom por pedido. Cada cupom diz se **soma** com promoção por peça (o cupom incide sobre o preço já promocional) ou se é exclusivo; padrão: soma. O total nunca fica abaixo de zero.
- Se o limite esgotar antes da confirmação, vale a regra da promoção: o diff mostra a perda e só a administração mantém o desconto.

**Dados (previsto):** `coupons` (código único, recompensa e valor, teto, mínimos, primeira compra, escopo, `stackable`, datas, `max_uses`, `per_customer_uses`, cliente ou revendedora opcionais) e `coupon_redemptions` (cupom, pedido, cliente, desconto aplicado; é o que limita o uso por cliente e dá o histórico). O pedido grava o cupom e o desconto.

Para o 2a servir de base sem retrabalho: o contador consumido/limite e o consumo atômico ficam num serviço compartilhado (`UsageLimit`), usado pela promoção por peça agora e pelo cupom no 2b.

## Abordagens consideradas

- **A (escolhida):** módulo `promotion` com alvos e limite por alvo; `PricingService` resolve. Cobre o limite consumido atômico, as datas e o histórico, e o 2b entra como outro tipo de regra no mesmo serviço.
- **B:** campo "preço promocional" e datas no próprio modelo. Mais simples, mas não tem limite com consumo nem várias promoções nem histórico, e teria de ser refeito para o 2b.
- **C:** motor de regras genérico já com 2a e 2b. Resolve tudo de uma vez, mas é grande demais para um plano só e aumenta o risco no cálculo de preço.

## Em aberto para o construtor

- Índice e forma da leitura em lote do `restam` para a lista do catálogo (evitar N+1).
- Unicidade em `order_items` para aceitar duas linhas do mesmo modelo.
- Fuso das datas (usar o do site) e arredondamento de percentual (2 casas, para baixo).
- Textos pt-BR da vitrine, do admin e da Ajuda/tour.
