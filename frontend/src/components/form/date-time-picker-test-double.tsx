/**
 * Dublê de teste do FormDateTimePicker (o seletor real tem teste próprio em
 * form-date-time-picker.test.tsx): um campo simples com o mesmo contrato
 * (valor `AAAA-MM-DDTHH:mm`). Uso:
 *   vi.mock('@/components/form/form-date-time-picker', () =>
 *     import('@/components/form/date-time-picker-test-double'))
 */
export function FormDateTimePicker(p: {
  id?: string
  value: string
  onChange: (v: string) => void
  disabled?: boolean
}) {
  return (
    <input
      id={p.id}
      type="datetime-local"
      value={p.value}
      disabled={p.disabled}
      onChange={(e) => p.onChange(e.target.value)}
    />
  )
}
