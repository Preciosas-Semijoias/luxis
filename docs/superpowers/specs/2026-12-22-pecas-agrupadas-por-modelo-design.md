# Peças agrupadas por modelo nos resumos

Aprovado em 2026-12-22.

**Intenção:** no resumo do romaneio, três peças do mesmo modelo aparecem como três linhas "×1".
Deve haver uma linha por modelo; quando o preço muda, ele aparece no fim da linha de cada peça.

**Regras**
- Uma linha por modelo: nome, "×N" e a soma. O total do registro não muda.
- Preços iguais: "R$ X cada", com os números de série juntos.
- Preços diferentes: uma linha por peça, com número de série e preço no fim.
- Uma peça só: como hoje.
- Modelos de mesmo nome e ids diferentes não se misturam (agrupa por id; sem id, pelo nome).
- Peça sem modelo (removida) fica sozinha.

**Onde:** detalhe do romaneio, da venda e do lote (custo; cada peça mantém status e "relatar
problema"), confirmação da venda, comprovante em PDF, devolução e transferência (decisão continua por
peça) e peças da revendedora.

**Fora:** tabela de Produtos (cada linha é uma peça); seleção de peças ao criar (já agrupa);
backend.

**Abordagens:** (1) agrupar no frontend com função e componente únicos (escolhida); (2) devolver
agrupado pela API: muda contrato e quebra as ações por peça; (3) separar por modelo + preço:
descartada pelo usuário, porque ainda repete o modelo.

**Partes:** `lib/group-by-model.ts` (regra), `components/data-table/model-pieces-list.tsx` (painéis) e
adaptação de `ItemDecisionList`, `UserProductsDialog` e `SaleReceiptPDF`.
