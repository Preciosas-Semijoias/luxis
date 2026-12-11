import { ForbiddenException } from '@nestjs/common'
import { GetLogisticsSummaryUseCase } from '@/modules/shipment/application/use-cases/get-logistics-summary.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const userOf = (role: Role) =>
  ({ id: 'u-1', email: 'u@preciosas.dev', role }) as unknown as UserPayload

function setup() {
  const dataSource = { query: jest.fn().mockResolvedValue([]) }
  return {
    dataSource,
    useCase: new GetLogisticsSummaryUseCase(dataSource as never)
  }
}

describe('GetLogisticsSummaryUseCase', () => {
  it('admin consulta sem filtrar por revendedora', async () => {
    const { dataSource, useCase } = setup()
    const result = await useCase.execute(userOf(Role.ADMIN))
    expect(Object.keys(result).sort()).toEqual([
      'returns',
      'shipments',
      'transfers'
    ])
    for (const [sql, params] of dataSource.query.mock.calls) {
      expect(params).toEqual([])
      expect(sql).not.toContain('$1')
    }
  })

  it('revendedora só vê o que é dela (id passado como parâmetro)', async () => {
    const { dataSource, useCase } = setup()
    await useCase.execute(userOf(Role.RESELLER))
    expect(dataSource.query).toHaveBeenCalledTimes(6)
    for (const [sql, params] of dataSource.query.mock.calls) {
      expect(params).toEqual(['u-1'])
      expect(sql).toContain('$1')
    }
  })

  it('perfil sem papel não consulta', async () => {
    const { dataSource, useCase } = setup()
    await expect(
      useCase.execute(userOf(Role.UNASSIGNED))
    ).rejects.toBeInstanceOf(ForbiddenException)
    expect(dataSource.query).not.toHaveBeenCalled()
  })
})
