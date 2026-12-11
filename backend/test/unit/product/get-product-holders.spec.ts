import { ForbiddenException } from '@nestjs/common'
import { GetProductHoldersUseCase } from '@/modules/product/application/use-cases/get-product-holders.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const userOf = (role: Role) =>
  ({ id: 'u-1', email: 'u@preciosas.dev', role }) as unknown as UserPayload
const ID = '00000000-0000-0000-0000-000000000001' as const

describe('GetProductHoldersUseCase', () => {
  it('admin e assistente consultam os titulares das peças pedidas', async () => {
    for (const role of [Role.ADMIN, Role.ASSISTANT]) {
      const rows = [{ productId: ID, name: 'Marina', since: '2026-12-01' }]
      const repo = { holders: jest.fn().mockResolvedValue(rows) }
      const useCase = new GetProductHoldersUseCase(repo as never)
      expect(await useCase.execute([ID], userOf(role))).toBe(rows)
      expect(repo.holders).toHaveBeenCalledWith([ID])
    }
  })

  it('revendedora não consulta quem está com as peças', async () => {
    const repo = { holders: jest.fn() }
    const useCase = new GetProductHoldersUseCase(repo as never)
    await expect(
      useCase.execute([ID], userOf(Role.RESELLER))
    ).rejects.toBeInstanceOf(ForbiddenException)
    expect(repo.holders).not.toHaveBeenCalled()
  })
})
