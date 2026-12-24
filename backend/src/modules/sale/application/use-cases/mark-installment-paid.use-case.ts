import {
  ForbiddenException,
  Inject,
  Injectable,
  BadRequestException
} from '@nestjs/common'
import { UUID } from 'crypto'
import { SaleRepository } from '@/modules/sale/domain/repositories/sale.repository'
import { MarkInstallmentPaidDto } from '@/modules/sale/application/dtos/mark-installment-paid.dto'
import { Unit } from '@/shared/common/value-object/unit.vo'
import { Sale } from '@/modules/sale/domain/entities/sale.entity'
import { SaleStatus } from '@/modules/sale/domain/enums/sale-status.enum'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const PAYABLE_STATUS = [
  SaleStatus.CONFIRMED,
  SaleStatus.INSTALLMENTS_PENDING,
  SaleStatus.INSTALLMENTS_OVERDUE
]

@Injectable()
export class MarkInstallmentPaidUseCase {
  constructor(
    @Inject('SaleRepository')
    private readonly saleRepository: SaleRepository
  ) {}

  async execute(
    saleId: UUID,
    dto: MarkInstallmentPaidDto,
    user: UserPayload
  ): Promise<Sale> {
    // Status e parcelas são lidos sob a trava da venda: um cancelamento
    // concorrente não é desfeito pelo pagamento.
    return await this.saleRepository.updateLocked(saleId, (sale) =>
      this.pay(sale, dto, user)
    )
  }

  private pay(
    sale: Sale,
    dto: MarkInstallmentPaidDto,
    user: UserPayload
  ): Sale {
    if (user.role === Role.RESELLER && sale.resellerId !== user.id) {
      throw new ForbiddenException(
        'Você não tem permissão para alterar esta venda.'
      )
    }

    if (!PAYABLE_STATUS.includes(sale.status)) {
      throw new BadRequestException(
        sale.status === SaleStatus.PENDING
          ? 'A venda ainda não foi confirmada. Confirme a venda antes de registrar pagamentos.'
          : 'Esta venda não aceita registro de pagamento.'
      )
    }

    const currentPaid = sale.installmentsPaid.getValue()
    const totalInstallments = sale.numberInstallments.getValue()
    const requestedToPay = dto.installmentNumber

    // Validar se não está tentando pagar mais do que o restante
    const remainingInstallments = totalInstallments - currentPaid
    if (requestedToPay > remainingInstallments) {
      throw new BadRequestException(
        `Não é possível pagar ${requestedToPay} parcela(s). Restam apenas ${remainingInstallments}.`
      )
    }

    // Marcar as próximas N parcelas como pagas
    for (let i = 0; i < requestedToPay; i++) {
      const installmentNumber = currentPaid + i + 1
      sale.markInstallmentAsPaid(new Unit(installmentNumber))
    }

    return sale
  }
}
