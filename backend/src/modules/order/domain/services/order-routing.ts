import { OrderAssignedBy } from '@/modules/order/domain/enums/order-assigned-by.enum'

/** Revendedora que passou nos filtros do SQL (raio, estoque da peça, opt-in...). */
export interface RouteCandidate {
  id: string
  distanceKm: number
  lastOrderAt: Date | null
  phone: string
  /** Unidades do carrinho que ela cobre: soma de min(qtd pedida, peças dela). */
  coverage: number
}

export interface RouteChoice {
  candidate: RouteCandidate
  assignedBy: OrderAssignedBy.NEAREST | OrderAssignedBy.ROUND_ROBIN
}

const lastOrderKey = (c: RouteCandidate) =>
  c.lastOrderAt ? c.lastOrderAt.getTime() : Number.NEGATIVE_INFINITY

const compareId = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)

/**
 * Escolha (ADR-3): a mais próxima; quem estiver a até `tieBandKm` da melhor
 * entra em empate, que se resolve por menor `last_order_at` (nulo primeiro) e,
 * por fim, menor `id`. Sem candidata: null (cai na administração).
 */
export function pickReseller(
  candidates: RouteCandidate[],
  tieBandKm: number
): RouteChoice | null {
  if (candidates.length === 0) return null
  const best = Math.min(...candidates.map((c) => c.distanceKm))
  // epsilon: distâncias vêm de ponto flutuante e a borda da faixa conta
  const tied = candidates
    .filter((c) => c.distanceKm - best <= tieBandKm + 1e-9)
    .sort((a, b) => {
      const byLast = lastOrderKey(a) - lastOrderKey(b)
      // -Infinity - -Infinity é NaN: dois nulos empatam e seguem para o id
      if (byLast !== 0 && !Number.isNaN(byLast)) return byLast
      return compareId(a.id, b.id)
    })
  return {
    candidate: tied[0],
    assignedBy:
      tied.length > 1 ? OrderAssignedBy.ROUND_ROBIN : OrderAssignedBy.NEAREST
  }
}

/**
 * Escolha por cobertura do carrinho: só a(s) de maior cobertura disputam, e
 * dentro desse grupo vale a escolha de sempre (mais próxima, faixa, rodízio).
 */
export function pickResellerByCoverage(
  candidates: RouteCandidate[],
  tieBandKm: number
): RouteChoice | null {
  if (candidates.length === 0) return null
  const top = Math.max(...candidates.map((c) => c.coverage))
  return pickReseller(
    candidates.filter((c) => c.coverage === top),
    tieBandKm
  )
}
