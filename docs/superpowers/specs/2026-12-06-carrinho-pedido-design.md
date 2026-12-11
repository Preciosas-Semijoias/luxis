# Carrinho e pedido (projeto 1 de 3 das campanhas sazonais)

Data: 2026-12-06. Status: rascunho para aprovação.

## Contexto e por quê

As administradoras querem fazer **campanhas sazonais** (Natal, Dia das Mães, Páscoa...) dentro do Luxis: banner e tema próprios no site, preços promocionais reais e promoções de vários tipos (de/por, compre X leve Y, combos, primeira compra, desconto por quantidade ou valor, peças limitadas, timers). O trabalho foi dividido em três projetos, nesta ordem:

1. **Carrinho e pedido** (este documento).
2. **Campanha e preços reais** (promoções, escopo por modelo, peças ou quantidade, agendamento, quantidade limitada, reserva).
3. **Visual do site** (banner, timers, tema e cores, previewer).

Este projeto vem primeiro porque preço promocional só é confiável quando o **servidor** calcula o pedido. Hoje a cliente clica em "Quero esta peça" e nasce um `Lead` de **um modelo só**, **sem preço**, atribuído por distância à revendedora que tenha aquela peça. Ele vira "Vendido" à mão e **não gera venda** no Luxis.

A ideia do dono do negócio, em suas palavras: a cliente monta um carrinho; ao ir para o WhatsApp, o carrinho vira um **pedido com ID**, e o ID (não os valores) vai no corpo da mensagem, para que ninguém altere preços na mão. A revendedora (ou a administradora) abre o pedido no Luxis e confere: tenho todas as peças? algum preço promocional não bate? Isso dá mais razão para o catálogo existir e faz uso dos dados da cliente.

As revendedoras e a administradora também conversam com as clientes **fora do Luxis** (WhatsApp, ligação). O Luxis registra e confere, não substitui essa conversa.

## Objetivos

- Carrinho no site, com várias peças e quantidades.
- Fechar o carrinho cria um **pedido** com código curto, preços **gravados pelo servidor** e atribuição a uma revendedora (ou à administração).
- A mensagem do WhatsApp leva só o código (e o que já levava de inofensivo), **nunca valores**.
- A revendedora confere item a item (tenho / não tenho) e **confirma** o pedido, o que cria a **venda** no Luxis.
- Um único cálculo de preço no servidor (`PricingService`) usado ao criar o pedido e ao confirmar, preparado para o projeto 2 se encaixar sem refazer nada.
- Nomes certos: o conceito passa a se chamar **Pedido** (`Order`) em código, banco, API, telas, Ajuda, tour e documentação (LGPD).

## Não objetivos (ficam para depois ou nunca)

- Promoções, campanhas, quantidade limitada, reserva por prazo e timers (projeto 2).
- Banner, tema e cores (projeto 3).
- Comissão da revendedora que cede a peça (a regra de comissão ainda não existe no sistema).
- Pagamento online, frete, cupom.
- Carrinho guardado no servidor ou sincronizado entre aparelhos.
- Dividir um pedido em sub-pedidos por revendedora.

## Anti-objetivos (falha mesmo que "funcione")

- Qualquer valor monetário ou dado pessoal da cliente na mensagem do WhatsApp.
- O cliente conseguir influenciar o preço do pedido por qualquer campo enviado.
- Perder pedidos existentes ou o histórico de leads na migração.
- Dois conceitos paralelos (Lead e Pedido) convivendo.

## Restrições

- Retenção e LGPD: hoje leads NEW expiram em 14 dias e são apagados em 24 meses; a política de privacidade e `docs/LGPD.md` falam em "leads". Tudo isso precisa seguir valendo com o novo nome e para os itens.
- A atribuição hoje roda em SQL direto, serializada por lock consultivo global, com Haversine, raio e faixa de empate lidos das Configurações do site, e rodízio por `last_lead_at`. A nova regra deve preservar a serialização e a justiça do rodízio.
- Idempotência atual: mesma cliente e mesma peça em 10 minutos devolve o lead existente.
- O site é estático/ISR; o carrinho e o checkout são do navegador e consultam a sessão lá (padrão do `WantButton`).
- Permissões (CASL): a revendedora lê e atualiza só os próprios pedidos; a administração vê todos.
- A venda hoje guarda `productIds` (peças físicas), `totalAmount` calculado a partir do `salePrice` de cada peça, forma de pagamento e parcelas; o `ProductModel.suggestedPrice` é o preço que o site mostra. São dois preços distintos.
- Padrões de UI do admin: listagens com `DataTable` e painel de detalhe; checagem visual antes de dar por pronto; Ajuda e tour atualizados.
- Migrações no Postgres real (sem `down` quando destrutivas é aceitável apenas se avisado), contrato da API regenerado (`api:check`).

## Abordagens consideradas

- **A. Evoluir o `Lead` mantendo o nome**: menor churn, mas o nome deixa de dizer o que é.
- **B. Criar `Order` ao lado do `Lead`**: menos risco imediato, mas dois conceitos quase iguais, atribuição duplicada e duas listas para a revendedora. Descartada.
- **C. Trocar `Lead` por `Order` com renomeação total (escolhida)**: nome certo; é a maior migração (KPIs, LGPD, retenção, telas), mas sem ganho de complexidade de comportamento sobre A.

Onde mora o carrinho: **no navegador** (escolhido) ou no servidor. No navegador é simples e seguro porque o preço sempre vem do servidor; o servidor revalida tudo ao fechar.

## Decisões

### Pedido e itens
- Módulo `order`: entidade `Order` (cliente, revendedora ou administração, código, status, quem atribuiu e distância, marcas de tempo) e `OrderItem` (modelo, quantidade, **preço unitário gravado**, disponibilidade conferida pela revendedora: desconhecida, tem, não tem).
- O código curto atual (6 caracteres, sem caracteres ambíguos) continua sendo o ID que a cliente e a revendedora usam no WhatsApp.
- O preço gravado do item é o **preço que o site mostra** (`suggestedPrice`) no instante do pedido, vindo do `PricingService`. No projeto 1 o serviço devolve esse preço sem promoção.

### Carrinho e site
- O carrinho vive no navegador: lista de (slug do modelo, quantidade). Nenhum preço é guardado nem enviado.
- "Quero esta peça" vira "Adicionar ao carrinho"; há uma página `/carrinho` e um indicador no cabeçalho.
- Fechar o carrinho exige login (como hoje); depois do login a cliente volta ao carrinho. Ao concluir, o site mostra o código e o link "Abrir o WhatsApp" (padrão atual: o toque da cliente abre o WhatsApp e é ele que registra `wa-opened`).
- O servidor valida cada item com a mesma regra de visibilidade do catálogo (404/erro se o modelo não aparece lá) e recalcula preços; ignora qualquer preço vindo do cliente.
- Texto do WhatsApp: código do pedido e resumo dos itens (nomes e quantidades), sem valores e sem dados pessoais.

### Atribuição
- Passa a ser pela revendedora do raio que cobre **mais unidades do carrinho** (soma, por modelo, de min(quantidade pedida, peças dela em estoque)); empate pela mais próxima dentro da faixa de empate e, depois, rodízio, como hoje.
- Se nenhuma revendedora do raio cobre qualquer item (ou a cliente não tem coordenadas, ou o telefone da escolhida não vira WhatsApp), o pedido vai para a **administração**, como hoje.
- O pedido nunca é bloqueado por falta de estoque: quem recebe vê o que falta e resolve fora do pedido (romaneio curto, transferência entre revendedoras; a administração faz o mesmo com devolução). O Luxis mostra, por item faltante, quantas peças outras revendedoras do raio têm; os fluxos de romaneio, transferência e devolução existentes não mudam.

### Status e confirmação
- Estados: NOVO, CONTATADO, CONFIRMADO, PERDIDO, EXPIRADO. CONFIRMADO substitui o antigo "Vendido manual"; EXPIRADO continua só pela rotina de retenção.
- **Confirmar** cria uma **venda** no Luxis: a revendedora escolhe as peças físicas de cada item (do inventário dela), a forma de pagamento e as parcelas, usando o fluxo de venda existente.
- A venda passa a registrar o **preço aplicado por peça** (o do pedido, mesmo que o `salePrice` da peça física seja outro). Vendas antigas, sem esse registro, continuam usando o `salePrice`.
- Na confirmação o `PricingService` **recalcula** o pedido com os preços de agora e o Luxis mostra a diferença linha a linha; a revendedora escolhe entre confirmar com o novo total (avisando a cliente fora do Luxis) ou recusar/cancelar. Manter o preço antigo só é possível para a **administração**, com motivo registrado.
- Como hoje, pedido CONTATADO ou CONFIRMADO põe a cliente na carteira da revendedora.
- **Confirmação parcial (decidido pelo dono):** se a revendedora não tem todas as unidades e não consegue buscar as que faltam, ela confirma só o que tem. As unidades que faltam ficam no pedido como **retiradas** (combinadas com a cliente fora do Luxis), o total é recalculado pelo `PricingService` (as promoções de combo do projeto 2 entram nesse recálculo) e a venda sai só com as peças escolhidas. O pedido preserva o que a cliente pediu e o que foi retirado. A alternativa de só confirmar com tudo foi descartada porque faria a cliente perder a venda das peças que existem.
- **Qual preço vai para a venda:** o do momento da confirmação. Se a revendedora confirma com o novo total recalculado, a venda grava o preço novo; o `OrderItem` guarda sempre o preço original do pedido, só como histórico e para mostrar a diferença.
- **Pedido da administração:** a administração tem estoque central e já tem uma estratégia própria de criação de venda (peças do estoque central, venda nasce pendente). O pedido atribuído à administração é confirmado por essa estratégia, escolhendo peças do estoque central; nada novo precisa existir no inventário.
- **Vínculo pedido e venda:** a venda guarda o `order_id` (opcional; `ON DELETE SET NULL`). A venda é registro financeiro e permanece quando o pedido é apagado pela retenção.

### Regras menores (decisão de quem desenhou)
- **Idempotência com vários itens:** a chave é a cliente mais o conjunto normalizado de (modelo, quantidade). Reenvio idêntico em 10 minutos devolve o pedido existente. Se a cliente muda o carrinho nesse intervalo, nasce um **novo** pedido, e o pedido NOVO anterior da mesma cliente, ainda sem `wa-opened`, passa a EXPIRADO, para não duplicar a carga da revendedora.
- **Retenção:** igual à de hoje, contada da criação do pedido para todos os estados: NOVO sem andamento há 14 dias vira EXPIRADO; pedidos (e seus itens, em cascata) são apagados após 24 meses. Texto da política de privacidade e `docs/LGPD.md` atualizados para "pedidos".
- **Migração e vendas antigas:** lead antigo não tem vínculo com venda; o pedido migrado fica sem `order_id` na venda, marcado como migrado, e **não** gera aviso de diferença de preço (o preço gravado é só informativo).
- **Item inválido no fechamento:** modelo sem preço (nulo ou zero) ou que saiu do site entre o carrinho e o fechamento conta como indisponível. O servidor recusa o fechamento inteiro (409) listando os itens indisponíveis; o carrinho mostra o aviso e remove esses itens, e a cliente fecha de novo. Nada é ignorado em silêncio.

### Migração
- Todo lead existente vira um pedido de um item (o modelo do lead), com preço gravado igual ao `suggestedPrice` atual do modelo e marcado como migrado; status SOLD vira CONFIRMADO; código, datas, atribuição e revendedora são preservados.
- Renomeação completa: tabelas, colunas, API pública e privada, hooks e telas do admin (Leads vira Pedidos), chaves de tradução, Ajuda, tour, KPIs, notificações, seeds, documentação e política de privacidade.

### Admin
- A página de Leads vira **Pedidos**, no padrão `DataTable` com painel de detalhe: itens com preço, conferência tem/não tem, aviso de diferença de preço e ação Confirmar/Recusar.
- Ajuda e tour atualizados para pedido, carrinho e confirmação.

## Pontos em aberto (decididos adiante, não bloqueiam este projeto)

- Comissão de quem cede a peça.
- Prazo de reserva e o número "reservadas" na vitrine (projeto 2).
- Como as promoções se encaixam no `PricingService` (projeto 2).

## O que fica para quem for construir

- Nomes exatos de tabelas, colunas e estados em inglês no banco; ordem das migrações; estratégia de renomeação sem perder dados.
- Limites do carrinho (quantidade máxima por item e de itens), limites de taxa do endpoint de pedido.
- Forma exata da idempotência para pedidos com vários itens.
- Layout das telas, textos e chaves de tradução.
- Como mostrar "quem tem perto" sem expor dados indevidos.
- Estratégia de testes e verificação (Postgres real, conferência visual em 1280 e 390 px).
