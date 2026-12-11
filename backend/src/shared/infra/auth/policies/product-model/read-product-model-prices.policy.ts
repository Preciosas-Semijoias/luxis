import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { Injectable } from '@nestjs/common'

/**
 * Detalhe de preços por modelo (com lote e fornecedor de origem): admin e
 * assistente. Quem só lê modelos (revendedora) não recebe. Usa `update` porque
 * é o que separa os dois papéis de gestão da revendedora.
 */
@Injectable()
export class ReadProductModelPricesPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Update, ProductModel)
  }
}
