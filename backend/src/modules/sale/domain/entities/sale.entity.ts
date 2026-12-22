import { Unit } from '@/shared/common/value-object/unit.vo'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { PaymentMethod } from '@/modules/sale/domain/enums/payment-method.enum'
import { Currency } from '@/shared/common/value-object/currency.vo'
import { UUID } from 'crypto'
import { BadRequestException } from '@nestjs/common'

export class Sale {
  private _installments: boolean[] = []

  public readonly id: UUID

  public readonly customerId: UUID

  public resellerId: UUID

  public productIds: UUID[]

  public saleDate: Date

  public totalAmount: Currency

  public paymentMethod: PaymentMethod

  public numberInstallments: Unit

  public status: SaleStatus

  public installmentsInterval: Unit

  public installmentsPaid: Unit

  /** Pedido de origem (vínculo opcional; some se o pedido for apagado). */
  public orderId: UUID | null

  /** Preço aplicado por peça (chave: productId); sem entrada vale o `salePrice`. */
  public appliedPrices: Map<UUID, string>

  constructor(
    id: UUID,
    customerId: UUID,
    resellerId: UUID,
    productIds: UUID[] = [],
    saleDate: Date,
    totalAmount: Currency,
    paymentMethod: PaymentMethod,
    numberInstallments: Unit = new Unit(1),
    status: SaleStatus = SaleStatus.CONFIRMED,
    installmentsInterval: Unit = new Unit(0),
    installmentsPaid: Unit = new Unit(0),
    installments?: boolean[],
    orderId: UUID | null = null,
    appliedPrices: Map<UUID, string> = new Map()
  ) {
    this.validateProductIds(productIds)
    this.validateInstallmentPlan(
      numberInstallments,
      installmentsInterval,
      installmentsPaid,
      installments
    )

    this.id = id
    this.customerId = customerId
    this.resellerId = resellerId
    this.productIds = productIds
    this.saleDate = saleDate
    this.totalAmount = totalAmount
    this.paymentMethod = paymentMethod
    this.numberInstallments = numberInstallments
    this.installmentsInterval = installmentsInterval
    this.installmentsPaid = installmentsPaid
    this.orderId = orderId
    this.appliedPrices = appliedPrices
    this._initializeInstallments(installmentsPaid.getValue(), installments)
    // Mantém o status passado no construtor ao invés de sobrescrever
    this.status = status
  }

  private validateProductIds(productIds: UUID[]): void {
    if (productIds.length === 0) {
      throw new BadRequestException('A venda precisa ter ao menos uma peça.')
    }

    if (new Set(productIds).size !== productIds.length) {
      throw new BadRequestException(
        'A mesma peça foi incluída mais de uma vez na venda.'
      )
    }
  }

  private validateInstallmentPlan(
    numberInstallments: Unit,
    installmentsInterval: Unit,
    installmentsPaid: Unit,
    installments?: boolean[]
  ): void {
    const totalInstallments = numberInstallments.getValue()
    const paidInstallments = installmentsPaid.getValue()

    if (totalInstallments < 1) {
      throw new BadRequestException('A venda precisa ter ao menos uma parcela.')
    }

    if (totalInstallments > 1 && installmentsInterval.getValue() < 1) {
      throw new BadRequestException(
        'Informe o intervalo em dias entre as parcelas.'
      )
    }

    if (paidInstallments > totalInstallments) {
      throw new BadRequestException(
        'As parcelas pagas não podem passar do total de parcelas.'
      )
    }

    if (installments && installments.length > totalInstallments) {
      throw new BadRequestException(
        'O histórico tem mais parcelas do que a venda.'
      )
    }
  }

  private _initializeInstallments(
    paidCount: number = 0,
    installments?: boolean[]
  ): void {
    const totalInstallments = this.numberInstallments.getValue()

    if (installments) {
      this._installments = installments.slice(0, totalInstallments)
      while (this._installments.length < totalInstallments) {
        this._installments.push(false)
      }
      this.installmentsPaid = new Unit(
        this._installments.filter(Boolean).length
      )
      return
    }

    this._installments = Array(totalInstallments).fill(false)
    // Marca as parcelas já pagas
    for (let i = 0; i < paidCount && i < this._installments.length; i++) {
      this._installments[i] = true
    }
  }

  public markInstallmentAsPaid(installmentNumber: Unit): void {
    if (
      installmentNumber.getValue() < 1 ||
      installmentNumber.getValue() > this.numberInstallments.getValue()
    ) {
      throw new BadRequestException('Installment number out of range')
    }

    const index = installmentNumber.getValue() - 1

    // Só incrementa se a parcela ainda não estava paga
    if (!this._installments[index]) {
      this._installments[index] = true
      this.installmentsPaid = new Unit(this.installmentsPaid.getValue() + 1)
      this._updateStatus()
    }
  }

  private _updateStatus(): void {
    if (this._installments.every((paid) => paid)) {
      this.status = SaleStatus.INSTALLMENTS_PAID
    } else if (this._installments.some((paid) => paid)) {
      this.status = SaleStatus.INSTALLMENTS_PENDING
    }
  }

  public getInstallments(): boolean[] {
    return this._installments
  }
}
