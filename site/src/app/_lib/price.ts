const brl = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL'
})

// Preco do backend e uma string decimal ("89.90"); aqui vira "R$ 89,90".
export function formatPrice(price: string): string {
  const value = Number(price)
  return Number.isFinite(value) ? brl.format(value) : price
}
