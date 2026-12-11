STATUS: DONE

# Estado da execução — Cupons e regras de carrinho (projeto 2b de 3 das campanhas sazonais)

> Plano: `2026-12-06-regras-de-carrinho.md`. Spec: `../specs/2026-12-06-regras-de-carrinho-design.md`.

- **Branch:** `feat/regras-de-carrinho` (de `feat/institucional-catalogo-aws`, 2026-12-06)
- **Última atualização:** 2026-12-07 (tarefa 10: seeds, documentação, Ajuda e tour, verificação final)

## Tarefas

| ID | Tarefa | Status | Notas |
|---|---|---|---|
| 1 | Esquema e `consumeUsage` para `cart_rules` | DONE | Migração `1789082000000`; sem gatilhos por tipo (validação por tipo no DTO); índice único em `UPPER(code)` |
| 2 | Motor puro (desconto no pedido, faixas, escopo, empilhamento) | DONE | Despacho por tipo; revisão limpa |
| 3 | Compre X leve Y e combo | DONE | Regra malformada vale "sem desconto" e não derruba o carrinho |
| 4 | `quoteCart` e primeira compra | DONE | Primeira compra = venda com status fora de `PENDING`/`CANCELLED` |
| 5 | Cotação pública e checkout com cupom | DONE | Cupom que não gera desconto = 409 `COUPON_NOT_ELIGIBLE` |
| 6 | Confirmação: recálculo, rateio e consumo | DONE | Migração `1789082100000` (`confirmed_discount`) |
| 7 | API admin de regras e cupons | DONE | Só administração; revalidação da edição sob lock |
| 8 | Admin: aba "Regras e cupons" e diálogo de confirmação | DONE | Total do rodapé corrigido na tarefa 10 |
| 9 | Site: campo de cupom e descontos do carrinho | DONE | Cupom sai do navegador em `UNKNOWN`/`ENDED`/`EXHAUSTED`/`NOT_STARTED` |
| 10 | Seeds, documentação, Ajuda (pt/en), tour, verificação | DONE | Resultados em `.superpowers/sdd/2026-12-06-regras-de-carrinho/task-10-report.md` |

## Decisões aceitas

- **Onda de correções da revisão final.** `COUPON_NOT_ELIGIBLE` = cupom válido sem desconto nos itens (cotação e 409); cupom exclusivo para quem não está na lista responde `COUPON_UNKNOWN`. Cupom novo vale 1 uso por cliente (`null` explícito = sem limite). Toda regra aplicada grava resgate e sobe `uses_consumed` na confirmação (sem limite: só contagem); primeira compra só se consome uma vez por cliente e também é falsa com pedido `CONFIRMED`. A confirmação não reavalia a exclusividade de regra já gravada no pedido. Migração `1789082200000` (cascata de clientes, backfill de 1 uso por cliente, CHECKs).

- **Um cupom por pedido.** Várias regras automáticas somam; o cupom é uma só.
- **Sem brinde.** Compre X leve Y dá desconto percentual nas Y mais baratas do grupo (100% = grátis), não uma peça de graça no estoque.
- **Rateio por linha.** Os descontos de todas as regras são somados por linha e divididos entre as peças (depois entre as unidades), em centavos exatos. Devolver uma peça estorna a média da linha e a soma fecha; num X leve Y a peça "grátis" não aparece com preço zero.
- **Mínimos e faixas medem o valor original do escopo**, não o que sobra depois de outras regras. Uma cliente pode ver a regra mínima satisfeita mesmo que outra regra reduza o restante abaixo do mínimo.
- **Regra não somável** só vale se o desconto isolado for estritamente maior que a soma das somáveis; empate fica com as somáveis.
- **Combo consome as peças mais baratas** de cada modelo (favorece a loja); o X leve Y dá o melhor agrupamento à cliente. O combo pode dar menos desconto que a cliente espera com preços mistos.
- **Primeira compra forçada válida na confirmação** do pedido (a regra de primeira compra não é reavaliada contra vendas novas entre o pedido e a confirmação) e só vale para cliente logada; a anônima recebe a dica `COUPON_NOT_FIRST_PURCHASE`.
- **Regra automática esgotada some sem dica** (não há o que mostrar sem código).
- **`confirmed_discount` gravado na confirmação** (por item e por regra aplicada). Pedidos confirmados antes da migração não têm o valor (sem backfill) e seguem mostrando o desconto da hora do pedido, que pode divergir da venda.
- **Reservas** são os usos de pedidos `NEW` ou `CONTACTED`; não expiram sozinhas (como no 2a).
- **`KEEP_ORDER`** (só administração, com motivo) mantém os descontos do pedido, escalados pela parte mantida de cada regra.
- **Estado calculado na leitura**, nunca gravado; encerrar é definitivo; duplicar devolve um rascunho sem datas nem código.
- **Cotação pública anônima**, só lê, throttle 20/min, `private, no-store`.

## Riscos e limites aceitos

- **Consumo fora da transação da venda.** Como no 2a, o uso é consumido depois do CAS para confirmado, num `UPDATE` próprio. Se o processo cair entre consumir e devolver (deploy, OOM, timeout), ou se o `release` falhar, o uso fica consumido sem venda, sem reconciliação: ajuste manual de `uses_consumed`.
- **Devolução e cancelamento não devolvem usos** do cupom nem da regra. A spec não trata.
- **Cupom de revendedora só relatório.** Não gera comissão nem tratamento próprio: o desconto do cupom só aparece no relatório.
- **Prévia da confirmação não recebe as retiradas do diálogo** (só o id do pedido; igual ao 2a). Com retirada no diálogo, o total do rodapé escala o desconto de cada linha pela parte mantida, uma aproximação: o recálculo do servidor (faixas, X leve Y, combo, mínimos) pode dar outro valor. O total gravado na venda é o do servidor.
- **Chave de idempotência ignora o valor do desconto (M8).** Com o mesmo carrinho, cupom e regras, um reenvio na janela de 10 min depois de mudar a faixa ou o valor da regra reaproveita o pedido com o desconto antigo. Raro; a confirmação recalcula o desconto.
- **Throttle da cotação: 20/min por IP, debounce de 300 ms (M11).** Clientes atrás do mesmo IP (CGNAT móvel) dividem o balde e podem ver o aviso "valor sujeito a conferência". Acompanhar 429 em produção; se aparecer, subir o limite só da cotação.
- **Armadilha da prévia com retiradas já gravadas (M12).** `preview-order-confirmation.use-case.ts` calcula as regras com `quantity - retiredQuantity`, mas `summarizeConfirmation` multiplica pela `quantity` cheia. Hoje não aparece (`retiredQuantity` só é gravado na confirmação); se a prévia passar a valer para pedido com retirada gravada, unificar as duas contas.
- **Cupom agendado e não exclusivo é enumerável.** `COUPON_NOT_STARTED` só some para cupom exclusivo (que responde `COUPON_UNKNOWN`); o código de um cupom aberto agendado pode ser confirmado por dicionário (20/min por IP). Não dá para usá-lo antes do início.
- **Sem CHECK `order_items.discount <= quantity * unit_price`.** Só `discount >= 0`; o teto vale pelo motor e pela conferência da soma na confirmação.
- **Apagar a cliente apaga os resgates dela sem devolver `uses_consumed`.** A cascata de `cart_rule_redemptions` não decrementa o contador (a regra fica com o uso gasto).
- **Primeira compra considera pedido `CONFIRMED` mesmo se a venda criada depois for cancelada.** A cliente deixa de ser "primeira compra" mesmo sem venda efetiva.
- **O rótulo da recusa na confirmação pode variar.** Sem limite total a recusa vira `CUSTOMER_LIMIT`; com limite total e contadores velhos (outro pedido consumiu no meio) pode sair `LIMIT_EXHAUSTED` no lugar.
- **Cupom `COUPON_UNKNOWN` sem sessão fica guardado no navegador.** Pode ser exclusivo (o servidor não distingue de código inexistente): o site avisa "Se for exclusivo, entre na sua conta" e só descarta com a sessão confirmada. Cupom com mínimo não atendido mostra a falta (`MISSING_*`) no campo do cupom, sem `COUPON_NOT_ELIGIBLE`.
- **Migração 1789082200000 falha se dois códigos colidem depois de normalizar** (trim + maiúsculas), listando os códigos; resolver antes de rodar.
- **AddToCartDrawer não mostra os efeitos do carrinho** (cupom, faixa, X leve Y, combo); eles aparecem no carrinho.
- **Seed fora de transação.** `cart-rule.seed.ts` apaga e recria cada regra (e seus resgates) sem transação; só dev.
- **Pendência visual (usuário):** no celular de 390 px o preço promocional do segundo card passa por cima do ícone do carrinho (`CardAddButton` absoluto) e "Adicionar ao carrinho" ficou só ícone; rodapé do drawer no celular alto. Estado "cupom aplicado" do site só visto com cotação simulada nos testes da tarefa 9.

## Fora deste projeto

- **Projeto 3:** banner, timers, tema e cores do site.
- **Projeto à parte (pedido do usuário):** favoritos (coração e lista da cliente), nova proporção e exibição das fotos (referências Vivara/Pandora, fundo cinza claro) e cards do previewer no admin.
- **Margem, comissão e preço por peso** continuam não iniciados.

## Pendências humanas

- Revisão jurídica (H4) dos termos, que agora citam cupom e descontos do carrinho, e da nota de LGPD sobre resgates (vínculo regra, pedido e cliente).
