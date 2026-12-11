# Modelos com preços agrupados (parte 1)

Data: 2026-12-05. Branch de trabalho: `feat/institucional-catalogo-aws`.
Esta é a **parte 1** de duas. A parte 2 (controle de custos e especificações da semijoia) fica fora e é só preparada aqui (ver Não-objetivos).

## Intenção e por quê

Na operação, o **mesmo modelo** de semijoia chega várias vezes com custo e preço diferentes: remessas de lotes diferentes, peças que voltam para novo banho (e encarecem), ajustes pontuais por oferta e demanda e, excepcionalmente, o mesmo modelo de fornecedores diferentes.

Hoje cada preço vira **um modelo separado com o mesmo nome**. Resultado: listagens, selects e comboboxes mostram o mesmo nome repetido várias vezes, sem nada que distinga as linhas, e o usuário não sabe qual escolher. No banco de dev são 998 modelos para 70 nomes (um nome chega a 28 linhas; os dados de dev vêm de um gerador, então a proporção real é desconhecida, mas o mecanismo é o mesmo).

**Objetivo de fundo:** a administradora enxerga **um modelo** e, dentro dele, os preços que ele tem, de forma clara e elegante.

### Como a repetição nasce (verificado no código)
- `ProductEntryResolver` (criação de lote): se a entrada não traz `modelId`, **cria sempre um modelo novo** a partir de `modelName`, sem procurar um com o mesmo nome. O `suggested_price` do modelo novo recebe o `salePrice` da entrada.
- Custo e preço **reais** já ficam em cada **peça** (`products.unit_cost`, `products.sale_price`). O `product_models.suggested_price` é só o preço do dia em que o modelo foi criado.
- O seletor de peças (`frontend/src/components/form/product-picker.tsx`) já agrupa por modelo e mostra o preço de cada peça. Ele passa a funcionar bem assim que houver um modelo por nome.

## Objetivos
1. Um modelo por (nome, categoria): migração que une os duplicados existentes.
2. A criação de lote **reutiliza** o modelo existente de mesmo nome e categoria (nunca cria duplicata).
3. Mostrar os preços **derivados das peças** em cada lugar que lista modelos: faixa na lista e detalhe por preço ao expandir.
4. O preço de tabela do modelo (`suggested_price`) passa a ser explicitamente o **preço de tabela editável**, não um resíduo.
5. O site público continua mostrando um card por modelo, agora sem duplicatas, e os links antigos continuam funcionando.

## Não-objetivos
- **Parte 2**, fora desta entrega: custo de banho e de rebanho, peso, milésimos, metal-base, margem, comissão. Não criar essas colunas agora.
- Não criar tabela de histórico de preços nem entidade "item de lote". Os preços vêm das peças. (A parte 2 provavelmente introduz o item de lote; este desenho não deve impedir isso.)
- Não mudar como a venda calcula o total (usa `products.sale_price`).
- Não mudar o roteamento de leads além de repontar o modelo.

## Anti-objetivos (seria um fracasso mesmo que "funcione")
- Perder uma peça, um lead ou uma foto na união.
- Quebrar um link público `/catalogo/<slug>` que já funcionava.
- A união juntar modelos que **não** são o mesmo (nome igual, categoria diferente).
- Dois modelos de mesmo nome e categoria voltarem a nascer (inclusive por requisições simultâneas).

## Restrições
- Backend NestJS + TypeORM + Postgres; migrações em `backend/src/shared/infra/database/migrations` (a última tem o timestamp `1789080700000`); o drift check aceita só as 3 FKs de linha de base, então qualquer FK nova precisa estar na entidade.
- Só três tabelas referenciam o modelo (conferido em `information_schema`): `products.model_id` (**sem FK** no banco), `product_model_images.product_model_id` e `leads.product_model_id`. A migração tem de repontar as três na mão. A categoria do modelo é obrigatória (`category_id NOT NULL`), então não há caso de categoria nula.
- O catálogo público (`modules/catalog`) lê `product_models` por visibilidade (publicado e com estoque), `slug`, `is_featured`, `sort_order`, `suggested_price`.
- Dados de dev: o seed (`seeds/bulk.seed.ts`, `main.seed.ts`, `catalog.seed.ts`) hoje gera modelos repetidos por preço. Deve passar a gerar **um modelo por nome com peças em vários preços**, e o seed de catálogo e os testes precisam continuar passando.
- Acesso: preço de custo só para quem já o vê hoje. Não expor custo a revendedora nem ao site público.
- Segurança dos dados: a migração roda em banco com dados reais; precisa ser transacional e deixar um registro do que foi unido.

## Abordagens consideradas
1. **Unir por nome + categoria e manter o preço nas peças (escolhida).** Um modelo por nome; preços derivados das peças; criação de lote deixa de gerar duplicata. Troca: é uma migração de dados.
2. **Tabela de preços do modelo e peças ligadas a ela.** Mais completa, mas repete o que as peças já guardam e é desenho grande. Adiada para a parte 2.
3. **Só agrupar na tela, sem mexer nos dados.** Barato, mas o site continua duplicado, o lote continua criando cópias e a migração fica para depois.

## Decisões tomadas
- **Identidade do modelo:** mesmo **nome + categoria**, ignorando maiúsculas, acentos e espaços nas pontas. Nome igual em categorias diferentes são modelos diferentes.
- **Qual modelo sobra na união:** o que está **publicado** no site; se nenhum, o com **mais peças**; se empatar, o **mais antigo**. Foto, descrição, galeria, destaque e ordem são do que sobra.
- **Se mais de um duplicado estiver publicado:** sobra um só (pela regra acima) e os slugs dos outros passam a levar ao que sobrou.
- **Preço de tabela (`suggested_price`):** é um valor **editável** pela administradora e é o que o site mostra. Na união, o modelo que sobra assume o preço da **peça mais recente** (por `created_at`) daquele nome e categoria.
- **Preços exibidos:** vêm das peças. Faixa = menor e maior `sale_price` entre as peças **em estoque** do modelo (se não há estoque, entre todas). Detalhe = uma linha por preço distinto, com quantidade, lote(s) e fornecedor(es) de origem e data da última chegada.
- **Reaproveitar na criação de lote:** ao receber `modelName` + `categoryId`, procura pelo critério de identidade acima; só cria se não achar. `modelId` explícito continua valendo.
- **Registro da união:** guardar o mapa `id antigo -> id que sobrou` e o `slug` antigo (para os links e para auditoria).

## Escolhas do autor do desenho (a revisão apontou lacunas; estas são decisões minhas, corrijam se discordarem)
- **Registro da união:** tabela nova `product_model_merges` (`old_id`, `old_slug`, `kept_id`, `merged_at`, e as URLs de imagens que não couberam na galeria). Entra na entidade por causa do drift check. A resolução de slug antigo vale **só para a rota pública do catálogo** (`/catalogo/<slug>`); o admin e os leads usam ids, e os leads já são repontados.
- **Imagens na união:** a galeria do modelo que sobra continua em primeiro lugar; as imagens dos descartados entram depois, na ordem, **sem repetir URL**, até o limite de **10** da galeria. O que passar do limite não é apagado do registro: as URLs ficam em `product_model_merges`. A foto principal (`photo_url`) e a descrição são as do que sobra.
- **Chave de identidade:** nome com maiúsculas, acentos e espaços (inclusive repetidos no meio) normalizados, mais `category_id`. Como a categoria é obrigatória, um índice único simples sobre a chave normalizada e a categoria basta.
- **"Em estoque":** usa a mesma definição de peça disponível do catálogo público (`CATALOG_AVAILABLE_STATUSES`), para a lista e o site nunca discordarem. Quantidade = número dessas peças.
- **Quem vê o detalhe por preço (com lote e fornecedor):** `ADMIN` e `ASSISTANT`. A revendedora não recebe esse detalhe; continua vendo só as peças dela. **O detalhe nunca traz custo** (`unit_cost`), só preço de venda, lote, fornecedor, quantidade e data.
- **Preço de tabela fora da faixa das peças:** é permitido (é preço de tabela). A tela de edição do modelo, que já existe (`model-dialog.tsx`), mostra um **aviso** se o valor ficar fora da faixa atual, sem bloquear.
- **Telas a ajustar:** levantadas pelo construtor varrendo o frontend (lista de modelos, página de catálogo do admin, `new-model-dialog`, `batch-create-form`, selects/comboboxes de modelo, seletores de peças). Contrato (endpoint novo ou campo novo) fica com o construtor.

## Como fica para quem usa (resumo)
- Lista de modelos (admin): uma linha por modelo com faixa de preço e quantidade em estoque; ao expandir, uma linha por preço (preço, quantidade, lote, fornecedor, última chegada).
- Selects e comboboxes de modelo: cada nome aparece uma vez.
- Seletor de peças: continua agrupado por modelo, com o preço de cada peça (e a faixa no cabeçalho do grupo, como já faz).
- Site: um card por modelo; preço mostrado = preço de tabela.

## Critérios de aceitação
- Depois da migração não existem dois modelos com o mesmo (nome normalizado, categoria).
- A contagem de peças e de leads é a mesma antes e depois (só mudam os `model_id`). Imagens: nenhuma some sem registro (ver "Imagens na união").
- Todo `/catalogo/<slug>` antigo ainda leva a um modelo existente.
- Criar um lote com um nome/categoria que já existem **não** cria modelo novo e as peças entram no existente; duas criações simultâneas também não duplicam.
- A lista de modelos mostra faixa e detalhe por preço com dados corretos (conferidos contra o banco).
- Seed de dev regenerado: um modelo por nome, peças em preços variados; testes, `api:check`, `tsc` e `biome` passam; migração rodada em banco com os dados antigos duplicados e depois com o seed novo.

## O que fica para quem for construir
- Como garantir a unicidade (índice único sobre o nome normalizado + categoria, ou coluna de chave normalizada) e como migrar os dados antes de criar a restrição.
- Se o detalhe por preço sai de um endpoint novo ou de um campo no endpoint de modelos, e o formato do contrato (OpenAPI, clientes gerados).
- Como resolver o slug antigo no site (redirecionamento ou resposta com o slug canônico) sem quebrar o cache do site.
- Detalhes de interface (animação do expandir, rótulos, acessibilidade) seguindo os padrões das telas existentes.
- Se vale acrescentar a FK de `products.model_id` agora (recomendável, mas só se o drift check e o seed permitirem).
