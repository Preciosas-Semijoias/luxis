import { NotFoundException } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { GetCustomerPageUseCase } from '@/modules/customer/application/use-cases/get-customer-page.use-case'
import { CustomerPageQueryDto } from '@/modules/customer/application/dtos/customer-page-query.dto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const userOf = (role: Role) =>
  ({ id: 'r-1', email: 'r@preciosas.dev', role }) as unknown as UserPayload

function setup(portfolio: { customers: string[] } | null = null) {
  const repo = {
    findPage: jest.fn().mockResolvedValue({ items: [{ id: 'c1' }], total: 1 })
  }
  const portfolioService = {
    getPortfolio: jest.fn().mockResolvedValue(portfolio)
  }
  const useCase = new GetCustomerPageUseCase(
    repo as never,
    portfolioService as never
  )
  return { useCase, repo, portfolioService }
}

describe('GetCustomerPageUseCase', () => {
  it('admin consulta todos os clientes, sem escopo', async () => {
    const { useCase, repo } = setup()
    const query = { page: 2, limit: 10 } as CustomerPageQueryDto
    const result = await useCase.execute(query, userOf(Role.ADMIN))
    expect(repo.findPage).toHaveBeenCalledWith(query)
    expect(result).toEqual({
      items: [{ id: 'c1' }],
      total: 1,
      page: 2,
      limit: 10
    })
  })

  it('revendedora pagina só a carteira e agrega só as próprias vendas', async () => {
    const { useCase, repo } = setup({ customers: ['c1', 'c2'] })
    const query = {} as CustomerPageQueryDto
    await useCase.execute(query, userOf(Role.RESELLER))
    expect(repo.findPage).toHaveBeenCalledWith(query, ['c1', 'c2'], 'r-1')
  })

  it('revendedora sem carteira recebe 404 (nunca o universo)', async () => {
    const { useCase, repo } = setup(null)
    await expect(
      useCase.execute({} as CustomerPageQueryDto, userOf(Role.RESELLER))
    ).rejects.toBeInstanceOf(NotFoundException)
    expect(repo.findPage).not.toHaveBeenCalled()
  })
})

describe('CustomerPageQueryDto', () => {
  const parse = (plain: Record<string, unknown>) =>
    plainToInstance(CustomerPageQueryDto, plain)

  it('converte números', async () => {
    const dto = parse({ limit: '20', minPurchases: '2', maxSpent: '99.5' })
    expect(await validate(dto)).toHaveLength(0)
    expect(dto).toMatchObject({ limit: 20, minPurchases: 2, maxSpent: 99.5 })
  })

  it.each([
    ['ordenação fora da lista branca', { sort: 'password:asc' }],
    ['limite acima do máximo', { limit: '500' }]
  ])('rejeita %s', async (_name, plain) => {
    expect((await validate(parse(plain))).length).toBeGreaterThan(0)
  })
})
