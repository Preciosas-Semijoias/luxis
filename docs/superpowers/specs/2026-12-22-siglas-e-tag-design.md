# Siglas editáveis, tag e número de série

Aprovado em 2026-12-22 (formato definido pelo usuário).

**Intenção:** identificar a peça de um jeito legível. A **tag** vai na peça e é o que revendedora e
administradora leem; o **número de série** é a tag com o lote na frente, só para a administradora.

| | Exemplo |
|---|---|
| Tag | `BRAC-TORCI-004` |
| Número de série | `1226B-BRAC-TORCI-004` |

**Siglas**
- Categoria: até 4 caracteres (`BRAC`). Modelo: até 5 (`TORCI`). Letras e números;
  mínimo 3 na categoria (com 2 se confundiria com o formato antigo) e 2 no modelo.
- Sugestão do modelo: ignora a primeira palavra se for a categoria (singular ou plural) e as
  partículas (de, da, com…). Uma palavra: 5 primeiras letras (`DOURA`). Duas: sílaba de cada
  (`COR`+`RU`). Três ou mais: três primeiras (`ME`+`NO`+`S`).
- A pessoa escreve a sigla que quiser. Repetida não salva: categoria é única entre categorias; modelo,
  dentro da categoria. O sistema diz de quem é e oferece uma livre.
- Mudar a sigla vale para os próximos lotes; peça existente não muda (etiqueta impressa).

**Numeração (decisão de implementação):** contínua por categoria + modelo, entre lotes. Se
recomeçasse por lote, a mesma tag existiria em vários. Passa de 999 com 4 dígitos.

**Letra do lote:** a próxima depois da maior usada no mês (antes era a contagem, que repetia após
excluir um lote); depois de Z vem AA.

**A tag não é gravada:** é o número de série sem o primeiro trecho. Assim as duas não divergem.

**Dados existentes:** a migração cria as siglas de todas as categorias e modelos, sem repetição, e não
mexe nas peças. `npm run serials:renumber -w backend` renumera as peças no formato novo; é para o banco
de dev. Em produção só com decisão explícita, por causa das etiquetas já impressas. Peça que fica no
formato antigo continua sendo mostrada pelo número de série inteiro (sem o lote ela se repetiria).

**Onde aparece:** tag em todas as telas, no comprovante e nas mensagens; número de série completo na
tabela, no detalhe e na edição de produtos da administradora. A busca aceita os dois.

**Abordagens:** (1) tag derivada do número de série (escolhida); (2) coluna própria para a tag: duas
fontes para o mesmo dado; (3) numeração por lote: tag ambígua.
