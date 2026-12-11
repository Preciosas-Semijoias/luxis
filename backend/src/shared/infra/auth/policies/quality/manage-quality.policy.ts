import { AppAbility } from '@/shared/infra/auth/casl/casl-ability.factory'
import { IPolicy } from '@/shared/infra/auth/interfaces/policy-handler.interface'
import { QualityOccurrence } from '@/modules/quality/domain/entities/quality-occurrence.entity'
import { Actions } from '@/shared/infra/auth/enums/actions.enum'
import { Injectable } from '@nestjs/common'

/** Qualidade e remessas a fornecedores: admin e assistente; revendedora não. */
@Injectable()
export class ManageQualityPolicy implements IPolicy {
  handle(ability: AppAbility): boolean {
    return ability.can(Actions.Manage, QualityOccurrence)
  }
}
