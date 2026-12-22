# Criação em painel único — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** criar modelo e categoria (lote), fornecedor (lote) e cliente (venda) em um único painel lateral, sem diálogo sobre diálogo.

**Architecture:** o `FormShell` ganha uma ação secundária de envio e o `FormCombobox` passa o texto buscado ao "criar novo". Um componente novo, `BatchModelPanel`, substitui os três diálogos do lote (`NewModelDialog`, `NewCategoryDialog`, `ModelAddFields`). Fornecedor e cliente reaproveitam seus formulários, agora esperando a gravação e devolvendo o registro selecionado.

**Tech Stack:** Next 16, React, react-hook-form + zod, next-intl, Vitest + Testing Library, Biome.

**Spec:** `docs/superpowers/specs/2026-12-22-criacao-em-painel-unico-design.md`

## Global Constraints

- Só `frontend/`; backend e contrato da API não mudam. `ProductPicker` não muda.
- Nenhum diálogo de criação abre sobre outro (a confirmação "Descartar alterações?" continua).
- Categoria só é gravada no envio do painel, nunca antes.
- Painéis: `variant="sheet"`, `wizard="never"`.
- Textos novos em `src/messages/pt.json` e `en.json`, com as mesmas chaves.
- Quantidade: inteiro de 1 a 1000 (limite do backend). Preços enviados por `toCurrencyString` ("40.00").
- Formatar com `npx biome format --write <arquivos>`; nunca prettier.
- Testes: `cd frontend && npx vitest run <arquivo>`.
- Commits terminam com `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.

## Review Focus

1. Nome de categoria que já existe com outra caixa/acento ("brincos " × "Brincos"): usa a existente, não grava outra (Task 2).
2. Categoria gravada e novo envio depois de um erro: não grava duas vezes (Task 2).
3. Mesmo modelo novo adicionado duas vezes no lote: recusa e aponta o item já na lista (Task 2).
4. Fechar o painel com dados digitados: pede confirmação; ao descartar, nenhuma categoria foi gravada (Task 2).
5. Falha ao gravar fornecedor: painel aberto com os dados (Task 4).

---

### Task 1: Base — ação secundária e texto buscado

**Files:**
- Modify: `frontend/src/components/form/form-shell.tsx`, `form-combobox.tsx`, `README.md`
- Test: `frontend/src/components/form/form-shell.test.tsx`; Create `form-combobox.test.tsx`

**Interfaces (Produces):**
- `FormShellProps<T>.secondaryAction?: { label: string; onSubmit: (values: T) => unknown }`: botão `type="button"`, `variant="outline"`, entre Cancelar e o principal; passa pela mesma validação do envio; some nos passos que não são o último do passo a passo; desabilitado durante o envio. No celular os três botões cabem em 390 px: o secundário ocupa uma linha própria acima dos outros dois.
- `FormComboboxProps.createAction?: { label: string; onSelect: (search: string) => void }`: recebe o texto digitado, com `trim()`.

- [ ] **Step 1: testes que falham.** No `form-shell.test.tsx`:
  - `'ação secundária valida e envia os valores'`: com campo obrigatório vazio, o clique não chama `secondaryAction.onSubmit`; preenchido, chama uma vez com os valores e não chama o `onSubmit` principal.
  - `'sem secondaryAction o rodapé não muda'`: só Cancelar e o principal.

  No `form-combobox.test.tsx`: `'criar novo recebe o texto buscado'`: digitar `" Argola "` e escolher "Criar" chama `onSelect` com `'Argola'`.
- [ ] **Step 2:** rodar os dois arquivos; os testes novos falham.
- [ ] **Step 3:** implementar. `submit` passa a receber o handler: `submit(handler: (values: T) => unknown = onSubmit)`. Documentar as duas props no README.
- [ ] **Step 4:** rodar os dois arquivos e `npx tsc --noEmit`; tudo passa.
- [ ] **Step 5:** commit `feat(form): ação secundária no FormShell e texto buscado no criar novo`.

### Task 2: `BatchModelPanel`

**Files:**
- Create: `frontend/src/components/batches/batch-model-panel.tsx`, `batch-entry.ts`
- Modify: `frontend/src/messages/pt.json`, `en.json` (namespace `BatchModelPanel`)
- Test: `frontend/src/components/batches/batch-model-panel.test.tsx`

**Interfaces:**
- Consumes: Task 1.
- Produces, em `batch-entry.ts`:
```ts
export type BatchEntry = {
  modelId?: string; modelName?: string; categoryId?: string
  quantity: number; unitCost: string; salePrice: string; photoUrl?: string
}
export type BatchModelTarget =
  | { mode: 'new'; name?: string }
  | { mode: 'existing'; model: ProductModel }
  | { mode: 'edit'; index: number; entry: BatchEntry; model?: ProductModel }
/** Índice do item com o mesmo modelo (id, ou categoria + modelIdentityKey do nome); -1 se não há. */
export function findSameModel(entries: BatchEntry[], candidate: BatchEntry, ignoreIndex?: number): number
```
- Produces, em `batch-model-panel.tsx`:
```ts
export function BatchModelPanel(props: {
  target: BatchModelTarget | null   // null = fechado
  onClose: () => void
  categories: Category[]
  models: ProductModel[]
  entries: BatchEntry[]
  onSave: (entry: BatchEntry, index?: number) => void  // index só na edição
}): JSX.Element
```

**Comportamento decidido:**
- Seção "Modelo" (nome, categoria, foto) aparece em `new` e em `edit` sem `model`. Nos outros casos, só "Neste lote", com o nome do modelo na descrição.
- `photoUrl` fica nos valores do formulário (conta como alteração não salva).
- `categoryMode: 'existing' | 'new'` e `newCategoryName` são valores do formulário. "Criar nova categoria" muda para `new` com o texto buscado e foca o campo; "Escolher uma existente" volta. Nome mínimo: 2 caracteres.
- Envio em `new` category: procurar por `modelIdentityKey` em `categories`; se achar, usar; se não, `useCreateCategory(...).mutateAsync({ name })` (o registro vem em `response.data`). Depois de gravar, fixar `categoryId` e `categoryMode: 'existing'` no formulário antes de seguir; manter a categoria gravada entre as opções até a lista recarregar.
- A checagem de repetido (`findSameModel`) roda antes de gravar a categoria.
- Aviso de modelo já cadastrado: considera a categoria escolhida ou a que o nome novo resolve. "Usar o existente" troca o painel para `existing`, mantendo quantidade, custo e venda.
- `existing` já traz `salePrice` = `suggestedPrice` do modelo; custo vazio; quantidade 1.
- Modelo novo: `modelId: uuidv4()`; na edição mantém o id. Sem foto, usa a imagem padrão que o `NewModelDialog` usa hoje.
- Botões: `new` = "Adicionar e criar outro" + "Adicionar"; `existing` = "Adicionar"; `edit` = "Salvar". O secundário salva, limpa tudo e foca o nome, sem fechar.

- [ ] **Step 1: testes que falham** (mock de `@/hooks/use-categories` e `@/hooks/use-media-upload`; categorias `[{id:'c1', name:{value:'Brincos'}}]`):
  - `'adiciona modelo novo com quantidade, custo e venda'`: `onSave` recebe `expect.objectContaining({ modelName:'Gota', categoryId:'c1', quantity:10, unitCost:'40.00', salePrice:'149.90' })`.
  - `'cria a categoria só ao adicionar, no mesmo painel'`: ao abrir o bloco, um único `role="dialog"` e `createCategory` não chamado; ao adicionar, chamado uma vez com `{ name:'Colares' }` e `onSave` com o id devolvido.
  - `'categoria existente com outra grafia é reaproveitada'`: `"brincos "` → `createCategory` não chamado, `categoryId:'c1'`.
  - `'falha ao gravar a categoria mantém o painel preenchido'`: rejeição → `role="alert"`, nome e quantidade no lugar, `onSave` e `onClose` não chamados.
  - `'não grava a categoria duas vezes'`: `createCategory` resolve e `onSave` lança na primeira vez; no segundo envio `createCategory` continua com 1 chamada.
  - `'descartar não grava categoria'`: Cancelar → confirmação → Descartar: `onClose` chamado, `createCategory` não.
  - `'recusa modelo que já está no lote'`: `entries` com "Gota" em c1, digitar "gôta" → `role="alert"`, `onSave` não chamado.
  - `'usar o existente mantém os valores digitados'`: `onSave` com `modelId:'m1'` e `quantity:10`.
  - `'adicionar e criar outro limpa e mantém aberto'`: `onSave` 1 vez, `onClose` 0, nome vazio e com foco.
  - `'quantidade fora de 1 a 1000 é recusada'`: 0 e 1001.
  - `'edição devolve o índice'`: `onSave(entry, 2)`; com `model`, sem campo de nome; sem `model`, com campo de nome.
- [ ] **Step 2:** rodar; falha por módulo inexistente.
- [ ] **Step 3:** implementar os dois arquivos e as mensagens pt/en.
- [ ] **Step 4:** rodar o teste e `npx tsc --noEmit`; tudo passa.
- [ ] **Step 5:** commit `feat(lotes): painel único de modelo com categoria embutida`.

### Task 3: Usar o painel no lote e remover os diálogos

**Files:**
- Modify: `frontend/src/components/batches/batch-create-form.tsx`, `src/messages/pt.json`, `en.json`
- Delete: `batches/model-add-fields-dialog.tsx`, `models/new-model-dialog.tsx`, `categories/new-category-dialog.tsx`
- Test: Create `frontend/src/components/batches/batch-create-form.test.tsx`

**Interfaces:** Consumes `BatchModelPanel`, `BatchModelTarget`, `BatchEntry`. Um único estado, `const [target, setTarget] = useState<BatchModelTarget | null>(null)`, substitui os cinco de hoje (`selectedModel`, `editingEntryIdx`, `showModelAddDialog`, `showNewModelDialog` e derivados).

- [ ] **Step 1: testes que falham:**
  - `'criar novo modelo abre o painel com o texto buscado'`.
  - `'modelo adicionado aparece na lista com quantidade, custo e venda'`.
  - `'escolher um modelo que já está no lote abre a edição dele'`.
  - `'o lote envia as entradas no formato da API'`: `createBatch` recebe `entries[0]` só com `modelId, modelName, categoryId, quantity, unitCost, salePrice, photoUrl`.
- [ ] **Step 2:** rodar; falham.
- [ ] **Step 3:** ligar o painel, apagar os três arquivos e as mensagens sem uso (`NewModelDialog`, `BatchCreateForm.modelDialog`). O `grep -rnE "NewModelDialog|NewCategoryDialog|ModelAddFields" frontend/src` não retorna nada.
- [ ] **Step 4:** rodar `npx vitest run src/components/batches` e `npx tsc --noEmit`; tudo passa.
- [ ] **Step 5:** commit `feat(lotes): cadastro de lote usa o painel único`.

### Task 4: Fornecedor e cliente

**Files:**
- Modify: `suppliers/supplier-create-dialog.tsx`, `suppliers/suppliers-page.tsx`, `batches/batch-create-form.tsx`, `sales/add-customer-dialog.tsx`, `sales/sale-create-form.tsx` (em `frontend/src/components/`)
- Test: Create `suppliers/supplier-create-dialog.test.tsx`, `sales/add-customer-dialog.test.tsx`; Modify `batches/batch-create-form.test.tsx`

**Interfaces (Produces):**
- `SupplierCreateDialog.onCreate: (dto: CreateSupplierDto) => Promise<unknown>` e `initialName?: string`. Só fecha quando a promessa resolve; em rejeição fica aberto e preenchido (o hook já mostra o toast).
- `AddCustomerDialog.onCreate: (values: CustomerFormValues) => Promise<unknown>`, `variant="sheet"`, mesmo comportamento. O texto buscado preenche o nome por `newCustomerForm.reset({ name, phone: '' })`.
- As telas passam a usar `mutateAsync`; o id vem em `response.data.id`. O registro criado entra nas opções do combobox até a lista recarregar.

- [ ] **Step 1: testes que falham:**
  - Fornecedor e cliente: `'fecha só depois de gravar'` e `'erro mantém aberto e preenchido'`.
  - Lote: `'fornecedor criado volta selecionado'`: o gatilho do combobox mostra o nome do novo fornecedor.
- [ ] **Step 2:** rodar; falham.
- [ ] **Step 3:** implementar. Ajustar o mock de `useCreateCustomer` em `sale-forms.test.tsx` para ter `mutateAsync`.
- [ ] **Step 4:** rodar `npx vitest run src/components/{suppliers,sales,batches}` e `npx tsc --noEmit`; tudo passa.
- [ ] **Step 5:** commit `feat(form): fornecedor e cliente novos voltam selecionados`.

### Task 5: Verificação final

- [ ] **Step 1:** `cd frontend && npm test && npm run check && npx tsc --noEmit`: sem falhas e sem avisos novos (os 4 de lint conhecidos já existiam).
- [ ] **Step 2:** com o dev no ar (`:3001`), conferir em Chrome headless (`puppeteer-core`, como em `dev/mobile-check.mjs`), em 1280 px e 390 px, tema claro e escuro: lote → novo modelo → nova categoria → adicionar → editar; fornecedor novo; venda → cliente novo. Em cada passo há no máximo um painel aberto, os botões do rodapé cabem e nada fica cortado. Ler as capturas.
- [ ] **Step 3:** corrigir o que aparecer, repetir o Step 1 e fazer o commit.
