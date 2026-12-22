# Criação em painel único (lote e venda)

Aprovado em 2026-12-22.

## Intenção

Registrar a chegada de mercadoria (e uma venda) sem janela sobre janela. Hoje, criar um modelo
no lote e, dentro dele, uma categoria, empilha dois diálogos; acertar a quantidade e o custo exige
um terceiro.

## Objetivos

- **Modelo novo no lote:** um painel lateral (`FormShell variant="sheet"`) com nome, categoria,
  foto opcional e "Neste lote" (quantidade, custo, venda).
- **Categoria nova:** "Criar nova categoria" abre um bloco dentro do mesmo painel, com o texto
  buscado já preenchido e a opção "Escolher uma existente". Só é gravada ao clicar em "Adicionar".
  Se o nome já existir (sem diferenciar caixa/acentos), usa a categoria existente.
- **Falha ao gravar a categoria:** o painel continua aberto e preenchido, com o erro visível.
  Tentar de novo não duplica a categoria.
- **"Adicionar e criar outro":** adiciona o item e limpa o painel para o próximo modelo.
- **Modelo repetido:** o aviso de modelo existente na categoria e o "usar existente" continuam,
  levando a quantidade e os preços digitados.
- **Modelo existente e edição de item:** o mesmo painel. Modelo já cadastrado mostra só
  "Neste lote"; item com modelo ainda não gravado permite editar também os dados do modelo.
- **Fornecedor novo (lote) e cliente nova (venda):** painel lateral; ao gravar, voltam selecionados.
  Em erro, o painel continua aberto e preenchido.
- **Celular:** o painel sobe de baixo, numa etapa só (`wizard="never"`).

## Fora do escopo

- Seletor de peças (`ProductPicker`) em remessa, devolução, transferência, venda e pedido: fica
  para um projeto separado.
- Backend e contrato da API: o modelo continua sendo criado junto com o lote.
- Gestão de categorias na tela de modelos.

## O que não pode acontecer

- Um diálogo de criação abrir sobre outro.
- Categoria gravada por quem desistiu do modelo.
- Perder o que foi digitado por causa de erro da API.

## Abordagens

1. **Bloco da categoria dentro do painel (escolhida):** tudo à vista, um só envio.
2. **Painel com navegação interna (modelo → categoria → voltar):** sem empilhar, mas ainda troca de
   contexto para preencher um único campo.
3. **Tudo embutido na página do lote:** sem painel, mas alonga a página e piora no celular.

## A cargo de quem implementa

Nomes de componentes, textos (pt e en em `messages/*.json`) e divisão dos arquivos, seguindo
`frontend/src/components/form/README.md`. Conferir visualmente no computador e no celular.
