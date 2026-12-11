STATUS: DONE

# Estado da execução — Promoções por peça (projeto 2a de 3 das campanhas sazonais)

> Plano: `2026-12-06-promocoes.md`. Spec: `../specs/2026-12-06-promocoes-design.md`.

- **Branch:** `feat/promocoes` (de `main`, 2026-12-06)
- **Última atualização:** 2026-12-06 (onda de correções da revisão final)

## Tarefas

| ID | Tarefa | Status | Notas |
|---|---|---|---|
| 1 | Esquema, entidades e `consumeUsage` | DONE | Migração `1789081900000`; gatilhos plpgsql |
| 2 | Resolução pura do preço | DONE | Menor preço final; empate vai para a mais antiga |
| 3 | Repositório e `PricingService` com promoções | DONE | Leitura em lote, sem N+1 |
| 4 | Pedido grava preço base e promoção por item | DONE | Duas linhas do mesmo modelo quando passa do que resta |
| 5 | Confirmação consome o limite | DONE | Extensão por tempo, fallback ao preço base no limite |
| 6 | API pública (catálogo e região) e API admin | DONE | `remaining` público; contagem na região só agregada |
| 7 | Admin: página Promoções | DONE | Só administração; encerrar e duplicar |
| 8 | Site: vitrine, peça, drawer e carrinho | DONE | |
| 9 | Seeds, documentação, Ajuda (pt/en), tour, termos, verificação | DONE | Resultados em `.superpowers/sdd/2026-12-06-promocoes/task-9-report.md` |

## Decisões aceitas

- **Limite esgotado antes da confirmação:** o item volta ao **preço base** (fallback); o diff da confirmação mostra a mudança.
- **Fim por tempo antes da confirmação:** a promoção é **estendida** para aquele pedido.
- **Limite só por modelo.** Categoria e catálogo todo só aceitam percentual e não têm limite.
- **Reservas** são os itens de pedidos `NEW` ou `CONTACTED`; não expiram sozinhas.
- **Janelas** em `timestamptz`; o estado é calculado na leitura, nunca gravado.
- **Preço mantido pela administração** continua exigindo motivo (projeto 1).

## Riscos e limites aceitos

- **Regras que dependem do tipo em gatilhos plpgsql (T1).** Preço fixo só por modelo e percentual até 100 vivem em gatilho, porque o tipo está em outra tabela; mudanças futuras no tipo exigem migração do gatilho.
- **Prévia ignora reservas alheias.** A prévia da confirmação não desconta as reservas dos outros pedidos; só o consumo real, na confirmação, decide.
- **Consumo depois do CAS, fora da transação da venda (revisão final, I3 e Minor 1).** O consumo do limite acontece só depois de o pedido vencer o swap para CONFIRMED, então duas confirmações do mesmo pedido nunca disputam unidades (a perdedora recebe 409 sem consumir). Falha na venda reverte o pedido e devolve as unidades. Mas o consumo é um `UPDATE` próprio, não faz parte da transação da venda: se o processo cair (deploy, OOM, timeout) entre consumir e devolver, ou se o próprio `release` falhar (só gera log), as unidades ficam consumidas sem venda, sem reconciliação. Ajuste manual de `units_consumed`.
- **Preço mantido pela administração pode vender acima do limite, sem contar.** A unidade sai com o preço promocional, fora do contador.
- **`duplicate` devolve um rascunho não salvo**, sem datas; nada é gravado até um `POST`.
- **`remaining` público pode atrasar cerca de 6 minutos** (cache de 60 s no servidor mais até 5 min de CDN).
- **Reserva sem prazo automático:** um pedido esquecido segura unidades até ser confirmado, perdido ou expirado (14 dias).

- **Excedente sempre a preço base (Minor 3).** A parte que passa do limite sai a preço base mesmo que exista outra promoção sem limite (ex.: percentual na categoria) que a cobriria; depois de esgotar, a unidade seguinte pode sair com esse desconto. Aceito.
- **Formulário x servidor no limite (Minor 9).** O formulário admin bloqueia baixar o limite também em promoção agendada (onde o servidor aceita) e deixa tentar criar limite em promoção iniciada sem limite (o servidor recusa com 409). Aceito.
- **Promoção cadastrada por engano não se retira de pedidos abertos (Minor 13).** Encerrar à mão estende o preço aos pedidos abertos, como o fim por data; a revendedora não consegue aplicar o preço atual e a administração só tem manter o preço ou os outros caminhos existentes.
- **Nome repetido nas listas de pedidos (Minor 14).** `product_name`, `items_summary` e `item_count` mostram o mesmo modelo duas vezes quando há linha promocional e normal ("Brinco, Brinco"). Cosmético.
- **Triangulação do estoque por CEP (Minor 15).** A cliente escolhe o CEP e consulta `region-stock` por peça; trocando o CEP dá para aproximar onde fica o estoque de uma revendedora (throttle de 60/min e troca de CEP limitada por dia). Registrado na pendência H4 (LGPD).
- **Devolução e cancelamento não devolvem unidades ao limite (Minor 16).** A spec não trata; unidades consumidas ficam consumidas.
- **Seed fora de transação (Minor 17).** `promotion.seed.ts` insere promoção e alvo sem transação; falha no meio deixa promoção sem alvo. Só dev.
- **Reenvio do carrinho e reservas (revisão final, I1).** A cotação do checkout ignora as reservas dos pedidos abertos da própria cliente na janela de idempotência (o reenvio os reaproveita ou expira). Se o pedido anterior já teve o WhatsApp aberto e o carrinho mudou, ele segue reservando e o pedido novo reserva também (a reserva é só informativa; o consumo na confirmação é que trava).
- **Prévia usa as retiradas gravadas (Minor 2).** `GET /orders/:id/confirmation-preview` não recebe as retiradas do diálogo (só o id do pedido); com retirada no diálogo, o total mostrado pode divergir do da venda quando o limite estava no fio. Aceito (mudar exige novo parâmetro de contrato).

## Fora deste projeto

- **Projeto 2b:** cupom com limite de uso, compre X leve Y, combos, primeira compra, desconto por quantidade ou valor. O contador consumido/limite fica pronto para o cupom reaproveitar.
- **Comissão da revendedora que cede a peça:** continua em aberto (a Ajuda avisa).
- Projeto 3: banner, timers, tema e cores do site.

## Pendências humanas

- Revisão jurídica (H4) dos termos, que agora citam preço promocional e o limite de peças, e da nota de LGPD sobre a contagem de peças na região.

## Limites aceitos após a re-revisão da revisão final

- A cotação do checkout ignora as reservas dos pedidos abertos da própria cliente na janela de reenvio; isso vale também para um pedido já aberto no WhatsApp, então uma cliente que muda o carrinho depois de abrir o WhatsApp pode reservar o dobro (reserva é só informativa; o consumo atômico na confirmação limita as unidades e o perdedor cai para o preço base).
- Entre o CAS para CONFIRMED e o consumo, as unidades do pedido deixam de contar como reservadas sem ainda estarem consumidas (janela de milissegundos em que outra cotação vê "restam" a mais).
