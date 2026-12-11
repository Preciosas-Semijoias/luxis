import { ForbiddenException } from '@nestjs/common'
import { GetSalesSummaryUseCase } from '@/modules/sale/application/use-cases/get-sales-summary.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const userOf = (role: Role) =>
  ({ id: 'u-1', email: 'u@preciosas.dev', role }) as unknown as UserPayload

function setup() {
  const repo = {
    summarize: jest.fn().mockResolvedValue({ daily: [], byStatus: [] }),
    customerFacts: jest.fn().mockResolvedValue({ customers: [], recent: [] })
  }
  return { repo, useCase: new GetSalesSummaryUseCase(repo as never) }
}

describe('GetSalesSummaryUseCase', () => {
  it('admin e assistente resumem todas as vendas, sem escopo', async () => {
    for (const role of [Role.ADMIN, Role.ASSISTANT]) {
      const { repo, useCase } = setup()
      await useCase.summary(userOf(role))
      await useCase.customerFacts(userOf(role))
      expect(repo.summarize).toHaveBeenCalledWith(undefined)
      expect(repo.customerFacts).toHaveBeenCalledWith(undefined)
    }
  })

  it('revendedora resume só as próprias vendas', async () => {
    const { repo, useCase } = setup()
    await useCase.summary(userOf(Role.RESELLER))
    await useCase.customerFacts(userOf(Role.RESELLER))
    expect(repo.summarize).toHaveBeenCalledWith('u-1')
    expect(repo.customerFacts).toHaveBeenCalledWith('u-1')
  })

  it('perfil sem papel não consulta', () => {
    const { useCase } = setup()
    expect(() => useCase.summary(userOf(Role.UNASSIGNED))).toThrow(
      ForbiddenException
    )
  })
})
