import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'
import { ProductModel } from '@/modules/product-model/domain/entities/product-model.entity'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { Injectable } from '@nestjs/common'

/**
 * Publicação do catálogo (publicar, destacar, ordenar, galeria e slug): só
 * quem tem `manage` sobre o modelo, ou seja, o admin. Assistente e
 * revendedora, que têm ações pontuais, ficam de fora.
 */
@Injectable()
export class ManageProductModelCatalogPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Manage, ProductModel)
  }
}
