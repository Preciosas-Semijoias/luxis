import * as React from 'react'

/**
 * Radix Select não abre no jsdom: um <select> nativo basta para o comportamento.
 * Uso: `vi.mock('@/components/ui/select', async () =>
 *   (await import('@/test/native-select')).nativeSelectModule())`.
 */
export function nativeSelectModule() {
  const Ctx = React.createContext<{
    value: string
    onValueChange: (v: string) => void
    items: React.ReactNode
  }>({ value: '', onValueChange: () => undefined, items: null })
  const SelectContent = (_props: { children: React.ReactNode }) => null
  return {
    Select: ({
      value,
      onValueChange,
      children
    }: {
      value: string
      onValueChange: (v: string) => void
      children: React.ReactNode
    }) => {
      const content = React.Children.toArray(children).find(
        (child) => React.isValidElement(child) && child.type === SelectContent
      ) as React.ReactElement<{ children: React.ReactNode }> | undefined
      return (
        <Ctx.Provider
          value={{ value, onValueChange, items: content?.props.children }}
        >
          {children}
        </Ctx.Provider>
      )
    },
    SelectTrigger: ({ id }: { id?: string }) => {
      const ctx = React.useContext(Ctx)
      return (
        <select
          id={id}
          value={ctx.value}
          onChange={(event) => ctx.onValueChange(event.target.value)}
        >
          <option value="" />
          {ctx.items}
        </select>
      )
    },
    SelectValue: () => null,
    SelectContent,
    SelectItem: ({
      value,
      children
    }: {
      value: string
      children: React.ReactNode
    }) => <option value={value}>{children}</option>
  }
}
