# Carteira de clientes

A carteira de cada revendedora é uma relação **N:N** com as clientes (`customer_portfolio_customers`, chave `(portfolio_id, customer_id)`): a mesma cliente pode estar em várias carteiras. A cliente em si (nome, telefone, conta do site) é única.

## Quem vê o quê

| Perfil | Quais clientes | Campos |
|---|---|---|
| Revendedora | **só** as da própria carteira | `id`, `name`, `phone`, `status` (e os agregados de compra dela). **Nunca** `cpfMask` nem `email` |
| Assistente | todas | como a revendedora, mais `cpfMask`; sem `email` |
| Admin | todas | tudo o que é público: `email`, `cpfMask` |
| A própria cliente (área da cliente) | só ela | os próprios dados |

- Ninguém, em nenhuma resposta, recebe `cpfHash`, `cpfCipher`, CEP, coordenadas ou `cognitoSub` (campos não enumeráveis da entidade). O CPF decifrado só sai no `GET /me/export` da própria cliente.
- Cliente de outra carteira e cliente inexistente respondem **igual** (404 `Customer not found`) em `GET /customers/:id`, `PATCH /customers/:id` e `DELETE /customers/:id/from/:fromResellerId`: não dá para descobrir se um id existe. Listagem, página, busca e filtros sempre aplicam o escopo da carteira no banco.
- A visão por perfil fica em `customer/application/mappers/customer-view.mapper.ts`.

## Como a cliente entra na carteira

Todas as entradas são idempotentes (a cliente nunca é duplicada na mesma carteira).

1. **Cadastro manual** (`POST /customers`): entra na carteira de quem cadastrou.
2. **Venda**: a venda da revendedora chama `addCustomerOnSale` depois de gravar. Hoje a venda já exige a cliente na carteira (403 caso contrário), então o gancho só protege a regra se esse portão for relaxado; a venda feita pelo admin é do estoque central e não tem carteira.
3. **Pedido atendido** (`CONTACTED`/`CONFIRMED`): `addCustomerOnOrderHandled(resellerId, customerId)` no serviço de carteira, chamado ao mudar o status do pedido. O pedido apenas criado (`NEW`) não entra. Confirmar o pedido cria a venda (a carteira já tem a cliente).
4. **Transferência** de outra revendedora (abaixo).

Os métodos de venda e pedido criam a carteira da revendedora se ela ainda não tiver.

## Transferência (`POST /customers/:id/transfer`)

Só a revendedora dona da carteira de origem, e só de cliente que está nela (senão 404; origem alheia 403).

- `keepInSource` ausente ou `false` (padrão): **move**. Sai da origem e entra no destino.
- `keepInSource: true`: **copia**. Permanece na origem e entra no destino. Repetir a cópia não duplica.

## Remover da carteira (`DELETE /customers/:id/from/:fromResellerId`)

Revendedora só remove da própria carteira (outra origem: 403). Remover da carteira de A **nunca** tira a cliente da carteira de B. A linha da cliente só é apagada se era cadastro manual (`LEGACY`, sem conta no site) e nenhuma outra carteira a mantém; cliente com conta no site só sai da carteira.

## KPIs

Os KPIs de clientes partem das **vendas**, não da carteira: por revendedora filtram `sales.reseller_id`; no total do admin usam `COUNT(DISTINCT customer_id)`/`GROUP BY customer_id`, então uma cliente que comprou de duas revendedoras é uma pessoa só. A página de clientes do admin lê a tabela `customers` (uma linha por cliente).
