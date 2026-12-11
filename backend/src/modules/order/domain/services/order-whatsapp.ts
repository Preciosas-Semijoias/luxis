import {
  cleanPhoneNumber,
  isValidPhoneLength
} from '@/shared/common/utils/phone.helper'

/**
 * Telefone cadastrado → dígitos com DDI 55 (formato do wa.me). Devolve null
 * quando inválido (10-11 dígitos ganham o 55; 12-13 precisam começar com 55).
 */
export function normalizeWhatsapp(
  phone: string | null | undefined
): string | null {
  if (!phone) return null
  const digits = cleanPhoneNumber(phone)
  if (!isValidPhoneLength(digits)) return null
  if (digits.length <= 11) return `55${digits}`
  return digits.startsWith('55') ? digits : null
}

/** Itens que aparecem por nome na mensagem; o resto vira "e mais N". */
const MAX_LISTED_ITEMS = 5

/**
 * URL do WhatsApp com a mensagem pronta. O texto leva só o código do pedido e
 * "Nx Nome" por modelo (sem preço nem dado pessoal da cliente): linhas do mesmo
 * modelo (promocional + preço normal) viram uma só com a quantidade somada.
 */
export function buildWaUrl(
  number: string,
  rawLines: { name: string; quantity: number; modelId?: string }[],
  code: string
): string {
  const grouped = new Map<string, { name: string; quantity: number }>()
  for (const l of rawLines) {
    const key = l.modelId ?? l.name
    const prev = grouped.get(key)
    if (prev) prev.quantity += l.quantity
    else grouped.set(key, { name: l.name, quantity: l.quantity })
  }
  const lines = [...grouped.values()]
  const listed = lines
    .slice(0, MAX_LISTED_ITEMS)
    .map((l) => `${l.quantity}x ${l.name}`)
  const extra = lines.length - MAX_LISTED_ITEMS
  if (extra > 0) listed.push(`e mais ${extra}`)
  const text = `Olá! Tenho interesse nestas peças (código ${code}):\n${listed.join('\n')}\nPedido feito pelo site.`
  return `https://wa.me/${number}?text=${encodeURIComponent(text)}`
}
