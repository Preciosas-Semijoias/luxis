STATUS: DONE

# Estado da execução — Carrinho e pedido (projeto 1 de 3 das campanhas sazonais)

> Plano: `2026-12-06-carrinho-pedido.md`. Spec: `../specs/2026-12-06-carrinho-pedido-design.md`.

- **Branch:** `feat/carrinho-pedido` (de `main`, 2026-12-06)
- **Última atualização:** 2026-12-06 (tarefa 12: seeds, documentação, Ajuda, tour e verificação final)

## Tarefas

| ID | Tarefa | Status | Notas |
|---|---|---|---|
| 1-2 | Renomeação `Lead` → `Order` (banco, API, telas) e contrato gerado | DONE | Migrações `1789081500000` a `1789081800000` |
| 3 | `PricingService` único | DONE | |
| 4 | Fechar o carrinho cria o pedido (preço gravado pelo servidor, atribuição, WhatsApp só com o código, idempotência) | DONE | |
| 5 | Conferência tenho/não tenho e quem tem perto | DONE | |
| 6-7 | Venda com preço por peça e vínculo; confirmação do pedido cria a venda | DONE | Parcial, recálculo e preço mantido só pela administração, com motivo |
| 8-9 | Carrinho no navegador e fechamento no site | DONE | |
| 10-11 | Admin: pedidos com itens, conferência e confirmação | DONE | |
| 12 | Seeds, documentação, Ajuda (pt/en), tour, política de privacidade, verificação | DONE | Resultados em `.superpowers/sdd/2026-12-06-carrinho-pedido/task-12-report.md` |

## Riscos aceitos

- **Confirmação sem venda.** Se o processo morrer entre o CAS que leva o pedido a `CONFIRMED` e a criação da venda, o pedido fica `CONFIRMED` **sem venda**. Não há rotina de reconciliação. Detecção manual: pedidos `CONFIRMED` sem venda vinculada.
- **Variáveis de ambiente com o nome antigo.** `LEAD_RETENTION_ENABLED` e `LEADS_PER_CUSTOMER_PER_DAY` mantêm o nome (renomear exigiria mexer no Terraform e nos ambientes); documentado em `docs/OPERATIONS.md`.

## Fora deste projeto (projeto 2, campanha e preços reais)

- Promoções, escopo por modelo, peças ou quantidade, agendamento, quantidade limitada e **reserva** de peças.
- **Comissão da revendedora que cede a peça**: a regra ainda não existe; fica em aberto (a Ajuda avisa).
- Projeto 3: banner, timers, tema e cores do site.

## Pendências humanas

- Revisão jurídica (H4) da política de privacidade e dos termos, que agora descrevem vários itens, preço gravado e retenção de 14 dias e 24 meses.
