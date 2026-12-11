# Especificações do combinado e conferência na chegada (parte 2b)

Data: 2026-12-06. Branch de trabalho: `feat/institucional-catalogo-aws`.
Continua a parte 2 (ocorrências de qualidade e rebanho). Peso, milésimos do banho e metal-base ficaram de fora dela de propósito (spec de qualidade, "Não-objetivos"); esta é a entrega desse passo.

## Intenção e por quê

Quem opera (administradora e assistente) compra o mesmo modelo de fornecedores diferentes e **combina** com cada um peso, milésimos de banho e metal-base. Na chegada do lote ela **pesa** as peças e confere se o que o fornecedor declara no **laudo** (milésimos e metal) é o que foi pedido. Hoje isso mora no papel ou numa planilha fora do Luxis.

Dois usos, ditos pelo usuário:
1. **Conferir se o banho veio como combinado.**
2. **Comparar fornecedores.**

Só para a administração. Se não estiver no Luxis, continua no papel ou no Excel, fora dele.

## Como o usuário descreveu a conferência (fatos)
- O **peso** ela mede (balança).
- Os **milésimos** e o **metal** vêm no **laudo** do fornecedor, e ela compara com o que pediu. Não são medidos por ela.
- O peso registra-se **por item do lote**, como padrão, e pode ser sobrescrito **por peça específica** quando ela quiser.

## Objetivos
1. Registrar o **combinado** (peso, milésimos, metal-base) por modelo e fornecedor.
2. Registrar, por **item do lote** (lote × modelo), o que **veio**: peso médio pesado, milésimos e metal declarados no laudo, e a referência do laudo.
3. Permitir **peso por peça** que prevalece sobre o do item.
4. Mostrar a conferência (**dentro do combinado**, **fora do combinado**, **sem conferência**) com os motivos.
5. **Comparar fornecedores**: por modelo (fornecedores lado a lado) e na aba Fornecedores de Qualidade.
6. Um item fora do combinado pode virar **ocorrência de qualidade** com um clique (motivo novo "Fora do combinado"), reaproveitando remessa, desfecho e custo.

## Não-objetivos
- **Margem, comissão e preço automático por peso.** Ficam para um passo seguinte, quando o usuário disser as regras (decisão dele nesta conversa).
- Nada no site público nem para a revendedora.
- Sem conversão de unidades, sem histórico de revisões do combinado (o lote guarda uma cópia do que valia na chegada), sem leitura/anexo de arquivo do laudo (só a referência em texto).
- Não alterar `products.unit_cost`, preços, estoque ou a venda.
- Não criar a entidade "item de lote" completa: o item é só o par (lote, modelo).

## Anti-objetivos (fracasso mesmo que "funcione")
- Mostrar "dentro do combinado" quando nada foi registrado (sem dado não é aprovado).
- Mudar o combinado de hoje alterar o resultado de lotes antigos (a conferência usa a cópia do lote).
- Vazar o combinado, o laudo ou a conferência para a revendedora ou o site.
- Marcar fora do combinado por diferença de arredondamento ou por peso **maior** que o combinado.

## Restrições
- Backend NestJS + TypeORM + Postgres; migrações em `backend/src/shared/infra/database/migrations` (última: `1789081000000-AddCancelledToSupplierDispatchStatus`, mais as da correção dos menores); FK nova tem de estar na entidade (o drift check aceita só as 3 FKs de base).
- Acesso: ADMIN e ASSISTANT (reaproveitar `ManageQualityPolicy` / sujeito `QualityOccurrence`; decisão do autor do desenho, o conjunto de quem vê é o mesmo da Qualidade). Revendedora: nada.
- Admin em pt/en; tela segue o padrão `DataTable` + painel de detalhe.
- Peso em gramas (3 casas), milésimos (1 casa), nunca negativos; metal-base em lista fechada.

## Decisões tomadas (do usuário)
- Especificações só para administração; margem depois.
- Combinado por modelo **e fornecedor**; laudo traz milésimos e metal; peso é pesado.
- Peso por item do lote como padrão; por peça sobrescreve.

## Escolhas do autor do desenho (corrijam se discordarem)
- **Tabelas (nomes provisórios):**
  - `model_supplier_specs`: `model_id`, `supplier_id` (único juntos), `agreed_weight_g`, `agreed_plating_milesimos`, `agreed_base_metal`, `weight_tolerance_pct` (padrão 5).
  - `batch_item_specs`: `batch_id`, `model_id` (único juntos), cópia do combinado (`agreed_*`, `weight_tolerance_pct`), `measured_avg_weight_g`, `declared_plating_milesimos`, `declared_base_metal`, `report_ref` (texto), `conferred_at`.
  - `products.measured_weight_g` (anulável): peso da peça específica.
- **Cópia do combinado:** criada preguiçosamente quando ela registra a conferência do item pela primeira vez, copiando o combinado vigente do par (modelo, fornecedor do lote); editável ali (um pedido pode ter sido diferente). Sem combinado cadastrado, ela informa o combinado direto no item.
- **Metal-base:** lista fechada `BRASS` (latão), `ZAMAC`, `COPPER` (cobre), `STEEL` (aço), `OTHER`.
- **Regras da conferência (por item):** peso efetivo = o da peça se houver, senão o médio do item; **fora** se o peso efetivo médio ficar **abaixo** de `combinado × (1 − tolerância)`; **fora** se milésimos declarados < combinado; **fora** se metal declarado ≠ combinado. Peso acima do combinado não marca fora (mostra o desvio). **Sem conferência** se nada foi registrado; campo sem dado ou sem combinado correspondente não reprova nem aprova (aparece "sem dado" por critério).
- **Ocorrência:** `QualityReason` ganha `OUT_OF_SPEC` ("Fora do combinado"); abrir ocorrência a partir do item cria uma ocorrência por peça `IN_STOCK` do item (as demais já saíram do estoque e são ignoradas, informado ao usuário).
- **Comparação por fornecedor:** por modelo — fornecedor, combinado, peso médio medido (ponderado pela quantidade de peças), desvio de peso médio em %, itens conferidos, itens fora, ocorrências OUT_OF_SPEC; na aba Fornecedores de Qualidade — colunas `itens conferidos`, `itens fora do combinado` e `desvio médio de peso`.

## Critérios de aceitação
- Registrar combinado por (modelo, fornecedor), editar e remover.
- Registrar a conferência de um item de lote (lote × modelo) com peso médio, milésimos, metal e referência do laudo; sobrescrever peso numa peça.
- Resultado correto nas três situações (dentro, fora com motivos, sem conferência) e nas bordas: peso exatamente na tolerância (dentro), peso maior (dentro), milésimos iguais (dentro), sem combinado (sem dado), alterar o combinado depois não muda o lote já conferido.
- Abrir ocorrência `OUT_OF_SPEC` pelo item: só peças `IN_STOCK` viram ocorrência, as outras são listadas como ignoradas; reaproveita remessa e custo existentes.
- Comparação por modelo e na aba Fornecedores batem com os dados (conferido contra o banco num conjunto conhecido).
- Revendedora recebe 403 nas rotas novas; nenhuma resposta de revendedora ou do site traz combinado, laudo ou conferência; todas as rotas novas têm policy (teste que percorre os controllers).
- `api:check`, `tsc`, `biome`, suítes do backend (Postgres real, `--maxWorkers=1`), frontend e site verdes; seed com exemplos (dentro, fora, sem conferência, peso por peça, fornecedores diferentes no mesmo modelo); Ajuda e tour explicam.

## O que fica para quem for construir
- Precisão exata das colunas, nomes dos endpoints e DTOs, e a organização dos casos de uso.
- Onde mora a tela do combinado por modelo e fornecedor (seção no detalhe do modelo) e a da conferência do item (detalhe do lote), seguindo o padrão das telas existentes.
- Como calcular o peso efetivo médio do item quando só algumas peças têm peso próprio (média das peças com o padrão do item nas demais).
- Casos de borda: lote com o mesmo modelo em preços diferentes (um item só, pelo par lote × modelo), fornecedor removido, peça LOST/SOLD (continua contando na conferência, não vira ocorrência).

## Decisões pós-revisão do construtor (calls do autor; corrijam se discordarem)
- **Item do lote:** não existe tabela; é o agrupamento de `products` por (`batch_id`, `model_id`). Peças nascidas de troca ficam fora da contagem, da média e da conferência (como já fazem os totais de lote).
- **Fornecedor:** o combinado é o do par (modelo, `batches.supplier_id`). `model_supplier_specs` e `batch_item_specs` usam FK `RESTRICT`; apagar fornecedor com combinado ou conferência dá 409 claro.
- **Unidade do peso:** gramas **por peça** (`agreed_weight_g` e `measured_avg_weight_g` são o peso de uma peça; o médio é a média da amostra pesada).
- **Peso efetivo médio do item:** média simples sobre as peças contáveis, usando `measured_weight_g` da peça quando houver e o padrão do item nas demais. Peças `LOST` e `SOLD` contam; o resultado da conferência vale para sempre e não depende do estoque atual (decisão: a conferência é sobre o que chegou).
- **Comparação de fornecedores:** média **ponderada pela quantidade de peças contáveis**, só dos itens com conferência registrada.
- **Edição da cópia do lote:** livre para ADMIN e ASSISTANT, mas depois de conferido pede confirmação na tela e grava `updated_at`; o combinado cadastrado (por modelo e fornecedor) continua não alterando lotes já conferidos.
- **Ocorrência a partir do item:** uma transação por peça; cada peça é aberta como no fluxo normal, ou ignorada com motivo (não `IN_STOCK`, em romaneio ou venda pendente, ocorrência já aberta, fornecedor ausente). A resposta traz `opened[]` e `skipped[{productId, motivo}]`; não é tudo-ou-nada.
- **Enum:** `OUT_OF_SPEC` entra em `QualityReason` por `ALTER TYPE ... ADD VALUE` (o `down` documenta que não remove o valor); origem reaproveita `QualityOrigin`.
- **Comparações numéricas:** gramas com 3 casas, com folga de 0,0005; "exatamente na tolerância" conta como dentro.
- **Corrida:** a cópia preguiçosa do combinado usa `UNIQUE (batch_id, model_id)` com upsert na transação.
- **Pesar uma peça não confere o item (ruling da revisão da T2):** gravar `measured_weight_g` congela a cópia do combinado do item (a linha de `batch_item_specs` nasce), mas deixa `conferred_at` nulo e o item continua `NOT_CONFERRED`. `conferred_at` só é gravado quando o `PUT` do item traz dado de conferência (peso médio, milésimos, metal declarados ou referência do laudo). As travas de apagar lote/fornecedor (409) checam a existência da linha em `batch_item_specs`, mensagem "este lote tem especificações registradas". Peça nascida de troca pesada não cria a linha. Modelo sem peças contáveis no lote (ou só de troca) dá 422 no `PUT` do item.
- **Média do peso efetivo sem padrão do item:** quando o item não tem `measured_avg_weight_g`, a média usa só as peças que foram pesadas (as demais não entram), e é nula se nenhuma foi pesada.
- **Peso por peça fora do Product de domínio:** `measuredWeightG` não existe na entidade `Product` de domínio nem no seu mapper padrão (assim nenhuma rota que devolve `Product` cru, como a da revendedora, o vaza); só o DTO de staff de peça o inclui, lido por consulta própria (`ProductMeasuredWeightReader`).
