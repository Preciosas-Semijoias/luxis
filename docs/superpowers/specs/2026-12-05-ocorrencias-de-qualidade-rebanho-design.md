# Ocorrências de qualidade e rebanho (parte 2)

Data: 2026-12-05. Branch de trabalho: `feat/institucional-catalogo-aws`.
Continuação da parte 1 (`2026-12-05-modelos-precos-agrupados-design.md`, já entregue: um modelo por nome e categoria, preços derivados das peças).

## Intenção e por quê

A administradora quer **controlar os custos e a qualidade da semijoia**. Na operação real (relato da usuária, não verificado em dados):

- Quando um lote chega, a responsável confere peça a peça. Às vezes vem tudo certo; às vezes vêm peças com **avaria**.
- Peças com problema são **reservadas** e devolvidas ao fornecedor para **rebanho** (o caso normal), **troca** ou, em tese, **reembolso em dinheiro**.
- Também há problema que só aparece **depois**: **escurecimento precoce** ou **tom que destoa do dourado**.
- O fornecedor às vezes **não devolve tudo** (rebanho parcial); outras vezes a remessa **demora muito** ou nem é enviada.
- **Rebanho em geral não tem custo, mas pode ter.** Os pagamentos dos lotes são acertados **antes** de as peças chegarem, então "desconto no pagamento" não é um desfecho real.

Hoje o sistema não representa nada disso: uma peça é `IN_STOCK`, `ASSIGNED` ou `SOLD`, e o custo é um único `products.unit_cost`. Não há como dizer "esta peça está reservada", "estas 10 foram ao fornecedor e voltaram 7" ou "quanto o fornecedor X já me custou em rebanhos".

**Objetivo de fundo:** a administradora enxerga, por peça e por fornecedor, o que está com problema, onde está, há quanto tempo e como terminou, e a peça com problema **deixa de contar como estoque vendável** enquanto não resolver.

## Objetivos
1. **Ocorrência de qualidade** por peça: motivo, origem (chegada ou depois), etapa e desfecho.
2. **Remessa ao fornecedor**: agrupa as peças enviadas e confere **peça a peça** o que voltou, para tornar visível o rebanho parcial e o que ficou pendente.
3. **Estados novos da peça** (reservada e com o fornecedor) que a tiram do estoque vendável, do catálogo do site e dos totais de estoque.
4. **Desfechos:** rebanhada (volta ao estoque), troca (peça nova entra), reembolso (dinheiro devolvido pelo fornecedor) e sem resolução (o fornecedor ficou com a peça: perda).
5. **Custo opcional do rebanho** (padrão R$ 0), reembolso com valor, e perda registrada pelo custo da peça, tudo **por ocorrência**, somável por fornecedor e por período.
6. **Pendências**: lista do que está com o fornecedor, com há quantos dias, por fornecedor.

## Não-objetivos
- Desconto no pagamento do lote.
- Especificações técnicas do modelo (**peso, milésimos do banho, metal-base**): ficam para um passo separado e menor (2b), no **modelo**, não na peça. Não criar essas colunas agora.
- Margem recalculada, comissão da revendedora, e mudar KPIs de margem existentes.
- Sobrescrever `products.unit_cost`: o custo de compra continua como está; custos de rebanho e reembolso ficam na ocorrência.
- Migrar dados antigos: as peças existentes continuam como estão.
- Mudar o fluxo de romaneio (envio a revendedoras) ou o de devolução de revendedoras além do vínculo opcional abaixo.

## Anti-objetivos (seria fracasso mesmo que "funcione")
- Uma peça reservada ou com o fornecedor continuar **vendável**, atribuível a romaneio ou aparecendo no site.
- Uma peça **sumir** do sistema (nem estoque, nem ocorrência aberta, nem perda registrada) ao ir para o fornecedor.
- Fechar uma remessa sem que cada peça tenha desfecho ou fique explicitamente **pendente**.
- Expor custo de rebanho, reembolso ou perda a revendedora ou ao site público.
- Quebrar KPIs, totais de estoque, venda ou catálogo existentes ao acrescentar estados à peça.

## Restrições
- Backend NestJS + TypeORM + Postgres; migrações em `backend/src/shared/infra/database/migrations` (a última tem o timestamp `1789080800000`); o drift check aceita só as 3 FKs de linha de base: qualquer tabela ou FK nova entra nas entidades e em `typeorm-datasource.ts` e `seeds.module.ts`.
- `ProductStatus` hoje: `IN_STOCK`, `ASSIGNED`, `SOLD`. Esses valores são lidos em dezenas de pontos (venda, romaneio, devolução, catálogo `CATALOG_AVAILABLE_STATUSES`, KPIs de administradora e de revendedora, estoque ocioso por dias). Estados novos **não** podem entrar nesses conjuntos por acidente; o construtor deve levantar cada ponto.
- Padrão de nomes: já existe "Shipment" (romaneio a revendedoras). A remessa ao fornecedor precisa de nome que não confunda no código e na tela.
- Acesso: `ADMIN` e `ASSISTANT` criam e gerenciam ocorrências e remessas (a usuária relatou que quem confere o lote é a administradora). Revendedora não vê custos de rebanho. Custos de ocorrência nunca vão ao site.
- Seeds (`seeds/*.seed.ts`) devem gerar exemplos de ocorrências em todos os estados e desfechos, e continuar passando nos testes.
- Contrato por OpenAPI (`npm run api:generate` / `api:check`); testes com Postgres real usam as flags já documentadas (`LUXIS_PG_TEMP_DB=1 DB_PORT=5433`).

## Abordagens consideradas
1. **Ocorrência por peça + remessa ao fornecedor (escolhida).** Duas entidades: a ocorrência (o problema) e a remessa (o grupo enviado, conferido peça a peça). Cobre o rebanho parcial e as pendências. Troca: é a maior das três, parecida com o romaneio.
2. **Só estados na peça, com datas e motivo, sem remessa.** Mais simples, mas "mandei 10, voltaram 7" fica invisível e um segundo rebanho da mesma peça apaga o primeiro.
3. **Só um histórico de ocorrências sem mudar o estado da peça.** A peça reservada continuaria vendável. Descartada.

## Decisões tomadas pela usuária
- Caminho **1**.
- Rebanho em geral sem custo, podendo ter custo.
- Sem desconto no pagamento (acerto antes de pegar as peças; a usuária lembra disso como palpite).
- O fornecedor às vezes não devolve parte das peças (rebanho parcial) e isso deve ser tratado como possibilidade normal.
- "Não devolvida por dinheiro devolvido" **não é troca**: é reembolso, um desfecho próprio.

## Escolhas do autor do desenho (decisões minhas; corrijam se discordarem)
- **Desfechos de uma peça numa remessa:** `REBATHED` (rebanhada, volta ao estoque central), `EXCHANGED` (troca: entra **peça nova** do mesmo modelo, com o mesmo custo de compra da original e no mesmo lote), `REFUNDED` (reembolso: o fornecedor devolveu dinheiro; guarda o valor, padrão = custo da peça), `UNRESOLVED_LOSS` (sem resolução: o fornecedor ficou com a peça; vira perda). Enquanto não há desfecho, a peça fica **pendente** (`AT_SUPPLIER`).
- **Estados novos da peça:** `QUARANTINE` (reservada, ainda com a administradora), `AT_SUPPLIER` (em uma remessa enviada), `LOST` (perda: reembolsada ou sem resolução; peça fora do estoque e do catálogo, mas preservada no histórico). Rebanhada volta a `IN_STOCK`; trocada gera nova peça `IN_STOCK` e a original vai a `LOST` (a ocorrência guarda a ligação).
- **Origem da ocorrência:** `ARRIVAL` (conferência na chegada) ou `LATER` (escurecimento ou tom, descoberto depois). Para `LATER`, a ocorrência pode nascer no estoque **ou** a partir de uma devolução de revendedora, com `return_id` **opcional** (sem mudar o fluxo de devolução). Peça que está com revendedora precisa voltar ao estoque central (pelo fluxo de devolução existente) antes de ser reservada; este desenho não cria um caminho novo para isso.
- **Motivos:** lista fixa: avaria, escurecimento, tom diferente, outro (com texto livre).
- **Custo:** `rebath_cost` (padrão 0, opcional) e `refund_amount` ficam **na ocorrência**. O custo de compra da peça não muda. A peça passa a ter "custo total derivado" = custo de compra + custo de rebanho − reembolso; este desenho não altera `unit_cost` nem os KPIs existentes, só expõe o derivado nas telas novas.
- **Pendência atrasada:** peça `AT_SUPPLIER` há mais de **30 dias** aparece como atrasada (limite fixo, constante nomeada; configurável fica para depois).
- **Fornecedor da remessa:** uma remessa é de **um** fornecedor (o do lote de origem de cada peça); não mistura fornecedores.
- **Remessa:** estados `OPEN` (montando), `SENT` (enviada), `CLOSED` (encerrada). Só encerra com todas as peças com desfecho ou marcadas explicitamente como pendentes (e então elas continuam `AT_SUPPLIER` numa nova remessa ou na mesma reaberta; o construtor decide o mecanismo, desde que nenhuma peça fique sem rastro).
- **Quem usa:** admin e assistente. Revendedora não acessa.

## Escolhas do autor do desenho após a revisão do construtor (decisões minhas; corrijam se discordarem)
- **Quanto cada desfecho custa (tabela fechada).** "Custo com o fornecedor" de uma ocorrência é a soma de:
  - `REBATHED`: `rebath_cost` (padrão 0).
  - `EXCHANGED`: **0**. A troca é feita pelo fornecedor sem custo, a original **não** conta como perda (evita contar duas vezes) e a peça nova herda o custo de compra, que continua sendo o custo do lote. Se houver custo de frete ou similar, vai em `rebath_cost`.
  - `REFUNDED`: `unit_cost da peça − refund_amount` (zero quando o reembolso cobre o custo; positivo se reembolsou menos; `refund_amount` não passa do custo).
  - `UNRESOLVED_LOSS`: `unit_cost` da peça (perda integral).
  - Peça ainda pendente (`AT_SUPPLIER`) e ocorrência cancelada: **0**.
  O custo por peça mostrado nas telas novas segue a mesma regra: `custo de compra + soma dos custos com o fornecedor das suas ocorrências` (sem subtrair o reembolso duas vezes). A visão por fornecedor soma só os custos com o fornecedor.
- **Saída da reserva sem remessa.** A ocorrência tem estado próprio: `OPEN`, `CLOSED` (com desfecho) e `CANCELLED` (marcada por engano ou falso alarme: a peça volta de `QUARANTINE` a `IN_STOCK`, sem custo). Descartar sem enviar ao fornecedor é desfecho `UNRESOLVED_LOSS` registrado direto, sem remessa. Reserva pode ficar aberta por tempo indeterminado (sem prazo automático).
- **Ligações.** Uma ocorrência tem **N** itens de remessa ao longo do tempo (uma peça pendente pode ir em outra remessa). O **desfecho, `rebath_cost`, `refund_amount` e a ligação da troca ficam na ocorrência**; o item da remessa guarda só `sent_at` e `returned_at`. No máximo **uma ocorrência `OPEN` por peça**.
- **Contagem de dias.** Parte do **primeiro envio** (`sent_at` do primeiro item da ocorrência) e **não reinicia** quando a peça pendente vai em outra remessa. Esse é o número usado em "atrasada (30 dias)" e na demora média por fornecedor (média entre `sent_at` do primeiro item e o desfecho).
- **Quais peças podem ser reservadas.** Só `IN_STOCK`. Peça `ASSIGNED` (com revendedora) volta primeiro pela devolução existente; peça `SOLD` com problema posterior **fica fora deste desenho** (é tratada pelo fluxo de devolução de venda que já existe); peça já em `QUARANTINE`, `AT_SUPPLIER` ou `LOST` não pode ser reservada de novo.
- **Lote.** Não há estado de "lote conferido": marcar problema na chegada é a mesma ação de abrir ocorrência `ARRIVAL` numa peça `IN_STOCK` do lote, sem estado novo do lote. A peça nova de uma troca entra no **mesmo lote**; o construtor deve conferir se quantidade e custo total do lote são derivados das peças (então mudam) ou gravados, e manter os totais de compra do lote **iguais** (a troca não é compra nova): se forem derivados, excluir as peças de troca desses totais.

## Como fica para quem usa (resumo)
- **Conferir o lote:** na tela do lote, marcar peças com problema (motivo); elas viram `QUARANTINE` e saem do estoque vendável.
- **Enviar ao fornecedor:** montar uma remessa com peças reservadas do mesmo fornecedor e marcar como enviada; as peças viram `AT_SUPPLIER`.
- **Receber de volta:** abrir a remessa e, peça a peça, marcar rebanhada, trocada, reembolsada ou sem resolução; o que não voltou fica pendente à vista, com os dias.
- **Visão por fornecedor:** quantas peças com problema, quantas voltaram, quantas pendentes, quantos dias demora, quanto custou (rebanho + perdas − reembolsos).
- **Problema descoberto depois:** abrir ocorrência a partir de uma peça em estoque (ou da devolução) com o motivo.

## Critérios de aceitação
- Peça em `QUARANTINE`, `AT_SUPPLIER` ou `LOST` **não** aparece em: peças disponíveis para venda, romaneio, catálogo do site, totais de estoque e KPIs de estoque (admin e revendedora), nem em "estoque ocioso por dias".
- Nenhuma peça some: para toda peça enviada existe ocorrência aberta ou fechada com desfecho, ou perda registrada.
- Remessa com 10 peças em que voltam 7 rebanhadas e 3 ficam pendentes mostra 7 de volta, 3 pendentes e os dias; fechar sem decidir as 3 não as perde.
- Trocada cria peça nova `IN_STOCK` com o custo da original, e a original fica `LOST` ligada à ocorrência.
- Custo de rebanho, reembolso e perda **nunca** aparecem para revendedora, em respostas da API de revendedora nem no site (teste de vazamento).
- Seed de dev regenerado com ocorrências em todos os estados e desfechos; testes, `api:check`, `tsc` e `biome` passam; migração rodada no banco de dev existente e com seed novo.

## O que fica para quem for construir
- Modelagem das tabelas (ocorrência, remessa, itens da remessa), colunas, índices e como a ocorrência liga peça, remessa, lote e devolução.
- Como o `ProductStatus` ganha os três valores sem tocar nos pontos que contam estoque: levantar todos os usos de `IN_STOCK`/`ASSIGNED`/`SOLD` e decidir caso a caso (inclusive o enum no banco, que exige migração).
- Máquina de estados e validações (ex.: não reservar peça com revendedora; não enviar peça de dois fornecedores; não reabrir remessa fechada).
- Mecanismo exato de "pendente" ao encerrar remessa sem desfecho para todas as peças.
- Contrato da API (endpoints, DTOs, OpenAPI), políticas CASL, telas, rótulos, acessibilidade, tour e Ajuda, seguindo os padrões das telas existentes (romaneio e devolução como referência).
- Nome da entidade "remessa ao fornecedor" no código (evitar colidir com `Shipment`).
