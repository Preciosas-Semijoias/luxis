import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { UUID } from 'crypto'
import { SalePageQueryDto } from '@/modules/sale/application/dtos/sale-page-query.dto'

export type SalePage = {
  items: Sale[]
  total: number
  statusCounts: Record<string, number>
  totals: { totalAmount: string }
}

/** Vendas que valem (sem pendentes e canceladas) por dia, nos últimos 6 meses. */
export type SaleDailyRow = {
  /** Dia da venda, `AAAA-MM-DD`. */
  day: string
  count: number
  totalAmount: string
  pieces: number
}

/** Faturamento do mês corrente por revendedora (para o ranking). */
export type SaleResellerRow = {
  resellerId: string
  resellerName: string
  count: number
  totalAmount: string
}

/** Totais por status, sem recorte de data (a receber, atrasadas, a confirmar). */
export type SaleStatusRow = {
  status: string
  count: number
  totalAmount: string
  /** Saldo a receber das parcelas em aberto. */
  outstanding: string
  /** Vendas com saldo maior que zero. */
  openCount: number
}

export type SaleOverdueItem = {
  id: string
  customerId: string | null
  customerName: string
  resellerName: string
  saleDate: string
  outstanding: string
}

export type SaleSummary = {
  daily: SaleDailyRow[]
  byReseller: SaleResellerRow[]
  byStatus: SaleStatusRow[]
  /** As atrasadas de maior saldo (para o card de KPI). */
  topOverdue: SaleOverdueItem[]
}

/** Compras agregadas por cliente (sem canceladas), já em números prontos. */
export type CustomerPurchaseFacts = {
  /** Clientes cuja primeira compra foi neste mês. */
  newThisMonth: number
  /** Clientes com 2 ou mais compras. */
  recurring: number
  /** Compradoras distintas no mês corrente, do dia 1 até hoje. */
  buyersThisMonth: number
  /** Compradoras distintas no mês anterior, do dia 1 até o mesmo dia. */
  buyersPreviousMonth: number
  /** Compradoras distintas por mês, nos últimos 6 meses. */
  buyersByMonth: { month: string; buyers: number }[]
}

export abstract class SaleRepository {
  abstract summarize(scopeResellerId?: UUID): Promise<SaleSummary>
  abstract customerFacts(scopeResellerId?: UUID): Promise<CustomerPurchaseFacts>
  abstract findById(id: UUID): Promise<Sale | null>
  /** `scopeResellerId` restringe a consulta às vendas de uma revendedora. */
  abstract findPage(
    query: SalePageQueryDto,
    scopeResellerId?: UUID
  ): Promise<SalePage>
  abstract create(sale: Sale): Promise<Sale>
  /**
   * Trava a venda, relê e grava o que `change` devolver, na mesma transação.
   * `change` é síncrono de propósito: consultar o banco com a trava na mão
   * pediria uma segunda conexão do pool.
   */
  abstract updateLocked(
    id: UUID,
    change: (current: Sale) => Sale
  ): Promise<Sale>
  /** Trava a venda, relê e só apaga se `assertCanDelete` não lançar erro. */
  abstract delete(
    id: UUID,
    assertCanDelete: (current: Sale) => void
  ): Promise<void>
}
