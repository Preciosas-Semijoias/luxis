# Cupons e regras de carrinho (projeto 2b de 3 das campanhas sazonais)

Continuação do projeto 2a (promoção por peça, já entregue). Este projeto cobre os descontos que dependem do **carrinho todo**: cupom com limite de uso, desconto por valor mínimo, compre X leve Y, primeira compra, combo (conjunto por preço fechado) e desconto por quantidade. Banner e tema da campanha continuam no projeto 3.

## Intenção

A administração monta ofertas como "as 300 primeiras a usar o cupom XPTO ganham 15%", "compre 3 leve 2", "combo colar + brinco por R$ 120", "10% na primeira compra" ou "acima de R$ 300, R$ 30 de desconto". O site mostra o desconto no carrinho antes do WhatsApp; o servidor calcula tudo no pedido; a revendedora confirma e o desconto fica **rateado por peça** na venda, para que comissão, relatórios e KPIs (que leem `applied_price` por peça) continuem certos sem mudar nada neles.

## Decisões do dono (já tomadas)

- Mesmas regras do 2a: o limite de uso só é **consumido na confirmação**; a regra que vence por tempo entre pedido e confirmação continua valendo para aquele pedido; se o limite esgotar antes, perde-se o desconto, o diff da confirmação mostra e só a administração mantém.
- Cupom com limite de uso ("as 300 primeiras") e outros usos comuns de cupom; fazer **todas** as regras: cupom, valor mínimo, compre X leve Y, primeira compra, combo e desconto por quantidade.

## Objetivos

- Uma tabela de **regras de carrinho** tipadas, avaliadas por um `CartRuleEngine` dentro do `PricingService`, depois do preço por peça (promoções do 2a).
- Cotação pública do carrinho (`POST` com itens e cupom opcional) que devolve linhas, descontos aplicados, total e mensagens úteis ("faltam R$ 40 para o desconto", "cupom esgotado").
- O pedido grava as regras aplicadas e o desconto por item; a confirmação recalcula sobre as peças que saem (parcial) e **rateia o desconto por peça** em centavos exatos.
- Admin: página para criar e acompanhar regras e cupons (usos consumidos, reservados e restantes).
- Site: campo "Tenho um cupom" no carrinho e no drawer, descontos visíveis por linha e no total.

## Não-objetivos

- Mais de um cupom por pedido, brinde (peça grátis fora do compre X leve Y), frete, teste A/B, segmentos de cliente além de "primeira compra" e "exclusivo de clientes escolhidas", cupom que muda a atribuição da revendedora (só relatório de usos), comissão de quem cede a peça.

## Desenho (escolhas minhas, para você corrigir)

**Tipos de regra** (`cart_rules.kind`):
1. `ORDER_DISCOUNT`: desconto percentual (com teto opcional em reais) ou em reais sobre o pedido ou sobre as linhas do escopo. Condições: valor mínimo do pedido, mínimo de peças, só primeira compra. Com faixas opcionais (`tiers`: "3 peças 10%, 5 peças 15%", "acima de R$ 200 5%, acima de R$ 400 10%"; vale a maior faixa atingida) cobre **desconto por quantidade ou valor**.
2. `BUY_X_GET_Y`: no escopo (modelos, categorias ou tudo), a cada `X + Y` unidades elegíveis, as `Y` **mais baratas** saem com 100% (ou `percent` configurável) de desconto. "Compre 3 leve 2" = X=2, Y=1... configurado como X pagas e Y grátis.
3. `BUNDLE` (combo): conjunto de modelos com quantidades; para cada conjunto completo no carrinho, o desconto é `soma dos preços do conjunto − preço fechado`. Conjuntos repetidos valem várias vezes.

**Cupom** = qualquer regra com `code` (único, sem diferenciar maiúsculas). Sem código, a regra é **automática**. A cliente informa no máximo um código por pedido.

**Escopo, condições e limites comuns:** janela de datas; escopo por modelos, categorias ou tudo; opção "não vale em peça já em promoção" (do 2a); `max_uses` total, `per_customer_uses` (padrão 1 para cupom); exclusiva de clientes escolhidas; `stackable` (soma com as outras) com padrão sim.

**Avaliação.** Base de cálculo: o preço por peça já resolvido (2a). Regras automáticas e o cupom passam por prioridade (campo `priority`; empate: a mais antiga). Descontos somam sobre o **valor restante** de cada linha, nunca deixando linha abaixo de zero; uma regra `stackable = false` só vale se for a que dá o maior desconto total, e nesse caso as outras não se aplicam. Preço final de cada linha nunca fica abaixo de zero.

**Rateio na venda.** O desconto de cada regra é distribuído pelas linhas elegíveis proporcionalmente ao valor da linha, em centavos inteiros (resto para a linha de maior valor, desempate por ordem); dentro da linha, distribuído por unidade (diferença de 1 centavo cai nas primeiras unidades). O `applied_price` de cada peça passa a ser `preço unitário − desconto rateado`. O pedido guarda `order_items.discount` (soma por item) e `order_applied_rules` (regra, desconto total, usos reservados) para o diff e a Ajuda.

**Confirmação.** Recalcula as regras sobre as unidades que **saem na venda** (parcial recalcula, inclusive faixas, X leve Y e combos que deixam de fechar). Consome o uso das regras com limite (usando `consumeUsage` do 2a) **depois da troca de status**, com devolução em qualquer falha, e o uso por cliente conta em `cart_rule_redemptions (rule_id, order_id, customer_id)` dentro da mesma transação (único por regra e pedido). Regra vencida por tempo continua valendo; regra esgotada ou já usada pela cliente além do limite perde o desconto no diff e só a administração mantém. "Primeira compra" é avaliada no pedido e continua valendo na confirmação (extensão), mas só é consumida uma vez.

**Primeira compra** = a cliente não tem venda confirmada anterior (vendas, qualquer revendedora).

**Cotação pública.** `POST /public/v1/cart/quote { items: {slug, quantity}[], coupon?: string }` (anônima permitida, throttle; cliente logada habilita "primeira compra" e "exclusiva"). Resposta: linhas (`unitPrice`, `basePrice`, promoção do 2a), descontos aplicados por regra, total, e `hints` ("faltam R$ X para a regra Y", "cupom não encontrado", "cupom esgotado", "cupom vence em…"). O mesmo cálculo roda no checkout, e o servidor é a verdade.

**Usos reservados e restantes.** `reservados` = pedidos `NEW`/`CONTACTED` com a regra; `restam = max(0, max_uses − consumidos − reservados)` só para exibir; o consumo real só checa `consumidos + 1 <= max_uses`.

**Admin.** Nova aba "Regras e cupons" na página de Promoções: lista com estado (agendada, ativa, encerrada, esgotada), tipo, código, janela e usos (consumidos/reservados/limite); formulário por tipo (com prévia sobre um carrinho de exemplo), encerrar e duplicar; mesmas regras de edição do 2a (depois de começar só nome, fim e aumentar limite).

## Abordagens consideradas

- **A (escolhida):** uma tabela de regras tipadas + motor puro (`CartRuleEngine`) chamado pelo `PricingService`, com rateio por peça na confirmação. Um único cálculo para vitrine, pedido e venda; serve cupom, faixas, X leve Y e combo com a mesma base.
- **B:** um módulo por tipo (cupom, X leve Y, combo). Fácil de entender isolado, mas repete limites, janelas, estado e consumo três vezes e dificulta a ordem de aplicação.
- **C:** estender a tabela de promoções do 2a para carregar tudo. Mistura preço por peça (um alvo, um preço) com desconto de pedido (rateio, vários alvos), e deixaria o 2a mais frágil.

## Em aberto para o construtor

- Forma de armazenar parâmetros por tipo (colunas ou `jsonb` validado por DTO por tipo) e a validação cruzada.
- Arredondamento do percentual (2 casas, desconto para baixo) e do rateio (resto determinístico).
- Cálculo de "mais baratas" no X leve Y com várias linhas do mesmo modelo e promoção do 2a.
- Unicidade e normalização do código (maiúsculas, sem espaços) e mensagens pt-BR dos `hints`.
- Índices para o `reservados` (sem N+1 nas listas) e throttle da cotação pública.
- Textos de Ajuda e tour, seeds e documentação.
