# Fundação de formulários (`@/components/form`)

Um formulário = **um `useForm` + uma lista de seções**. O `FormShell` decide a
apresentação:

| Tela | `variant="sheet"` | `variant="page"` | `variant="dialog"` |
| --- | --- | --- | --- |
| Desktop (≥ 768px) | painel lateral direito (608px, `size="lg"` 704px) com todas as seções | página com as seções num cartão e rodapé fixo | janela central |
| Mobile (< 768px) | folha que sobe de baixo (92% da altura), **passo a passo** se houver 2+ seções | página, passo a passo se houver 2+ seções | folha de baixo |

Passo a passo = indicador de etapas no topo, uma seção por etapa em uma coluna,
Voltar/Continuar fixos embaixo, validação por etapa (não avança, foca o
primeiro erro) e etapa final de **Revisão** com "Editar" por seção. Os valores
ficam no react-hook-form; trocar de etapa não perde nada.

Comportamentos de graça: Enter envia (no passo a passo, avança), Esc/fechar/
Cancelar perguntam antes de descartar alterações, foco e rolagem no primeiro
erro (inclusive voltando para a etapa certa), botão primário com estado de
envio, `error` mostrado acima do rodapé, `beforeunload` em páginas.

## Exemplo

```tsx
const form = useForm<Values>({ resolver: zodResolver(schema), defaultValues })

<FormShell
  variant="sheet"            // 'sheet' | 'page' | 'dialog'
  open={open}
  onClose={handleClose}      // chamado só depois da confirmação de descarte
  form={form}
  onSubmit={onSubmit}        // recebe os valores já validados
  title={t('title')}
  description={t('description')}
  submitLabel={t('save')}
  footerSummary={`${n} peças · ${currency(total)}`}  // opcional
  sections={[
    {
      id: 'customer',
      title: t('sections.customer'),
      stepLabel: t('short'),        // rótulo curto no indicador (opcional)
      icon: UserRound,
      fields: ['customerId', 'saleDate'],   // validados ao sair da etapa
      validate: (values) => true,  // regra extra; devolva a mensagem se falhar
      content: (
        <FormRow>
          <FormField control={form.control} name="customerId" label="Cliente" required
            render={({ field }) => <FormCombobox {...field} options={options} placeholder="…" />} />
          <FormField control={form.control} name="saleDate" label="Data" required
            render={({ field }) => <FormDatePicker {...field} />} />
        </FormRow>
      ),
      summary: <FormSummary items={[{ label: 'Cliente', value: name }]} />,
      hidden: false                 // some com a seção (ex.: campo só de admin)
    }
  ]}
/>
```

## Peças

- `FormShell` — casca (ver tabela). Props extras: `wizard` (`auto` | `always` |
  `never`), `isSubmitting` (padrão: `formState.isSubmitting`), `isDirty`
  (padrão: valores atuais ≠ `defaultValues`), `confirmDiscard`, `cancelLabel`,
  `secondaryAction` (segundo botão de envio, ex.: "Adicionar e criar outro"; mesma
  validação do principal),
  `size`, `sidePanel` (conteúdo fixo à esquerda do formulário, só em `sheet` a
  partir de 1024px — ex.: preview ao vivo; abaixo disso não renderiza, então
  mostre o mesmo conteúdo numa seção).
- `FormSection` / `FormSectionDivider` — título + ícone + campos; divisor
  tracejado (`.divider-dashed`). O `FormShell` já usa os dois.
- `FormRow` — par de campos curtos (cidade/UF, parcelas/intervalo). Duas colunas
  só no desktop com espaço (container query `@md/form`); uma coluna no mobile e
  no passo a passo.
- `FormField` — rótulo, `required`/`optional`, `hint`, erro (mensagem do zod,
  traduzida no schema), `labelAction`. O `render` deve devolver **um** controle;
  ele recebe `id`, `aria-invalid`, `aria-describedby` e `ref`.
- `FormFieldLayout` — mesma aparência para estado fora do react-hook-form.
- `FormInput` — input com `icon`, `prefix` ("R$", "+55") e `suffix` ("un").
- `FormCombobox` — seleção única com busca sem acento, `description` por opção,
  `createAction` ("Criar novo cliente"; recebe o texto buscado), `loading`, `fallbackLabel`.
- `FormDatePicker` — data em ISO; `captionLayout="dropdown"` para datas longe.
- `FormChoiceGroup` — poucas opções em "chips" (forma de pagamento).
- `FormCheckboxCard` — checkbox numa linha inteira clicável.
- `ProductPicker` — seleção múltipla de peças em listas grandes: busca por
  modelo/categoria/serial, grupos por modelo com "selecionar todas", filtro
  "Selecionadas", resumo e total; abre janela no desktop e tela cheia no mobile.
  Dados via `PickerGroup[]` (`groupProductsByModel`, `categoriesToPickerGroups`
  em `sales/picker-groups.ts`). `SelectedProductsList` serve para o resumo.
- `FormSummary` — pares rótulo/valor para `section.summary`.
- `resellerOptions(users)`, `readValue`, `readPrice` — adaptadores da API
  (que manda ora `"79.90"`, ora `{ value: "79.90" }`).

Tamanhos: controles têm 44px e fonte 16px no mobile (alvo de toque e sem zoom
no iPhone), 36px no desktop. Cores só pelos tokens do tema (claro e escuro).
Textos da casca em `Forms.*` (`messages/*.json`).

## Convertendo um formulário (próxima etapa)

1. Mantenha schema zod, `useForm`, hooks e chamadas de API como estão; mova as
   mensagens de erro fixas para o `messages/*.json`.
2. Troque `Dialog`/`Card` + campos soltos por `FormShell` + seções. Formulário
   de 1–3 campos: `variant="dialog"`. Cadastro/edição de entidade: `sheet`.
   Rota própria: `page`.
3. Valores carregados depois (edição) entram com `reset(values)` ou
   `resetField(name, { defaultValue })` — assim não contam como "alteração não
   salva". Listas mudadas por `setValue` devem passar `shouldDirty: true`.
4. Falta converter: produtos, modelos, fornecedores, clientes, usuários,
   configurações, login/cadastro/esqueci a senha.

## Apresentação no celular

O padrão é a folha que sobe de baixo (`drawer`). Quando não servir (formulário
muito longo, seletor que precisa de espaço), use `mobilePresentation="fullscreen"`
no `FormShell` ou `variant="page"`. Diálogos avulsos (`DialogContent`) também
viram folha de baixo abaixo de 640px.
