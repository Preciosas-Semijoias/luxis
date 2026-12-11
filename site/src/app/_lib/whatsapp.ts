// Numero que o backend usa enquanto a administradora nao cadastra o WhatsApp real.
// O link continua funcionando (abre o WhatsApp), mas o numero e provisorio:
// ver site/PLACEHOLDERS.md.
export const PLACEHOLDER_WHATSAPP = '5500000000000'

const onlyDigits = (value: string) => value.replace(/\D/g, '')

// Funcao pura: `https://wa.me/<numero>` (so digitos, DDI incluso) ou null se o
// numero for ausente/invalido (10 a 15 digitos, limite do formato E.164).
export function buildWhatsappUrl(
  number: string | null | undefined,
  message?: string
): string | null {
  if (!number) return null
  const digits = onlyDigits(number)
  if (digits.length < 10 || digits.length > 15) return null
  const base = `https://wa.me/${digits}`
  return message ? `${base}?text=${encodeURIComponent(message)}` : base
}

export function isPlaceholderWhatsapp(
  number: string | null | undefined
): boolean {
  return !!number && onlyDigits(number) === PLACEHOLDER_WHATSAPP
}
