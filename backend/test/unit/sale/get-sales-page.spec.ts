import { ForbiddenException } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { GetSalesPageUseCase } from '@/modules/sale/application/use-cases/get-sales-page.use-case'
import { SalePageQueryDto } from '@/modules/sale/application/dtos/sale-page-query.dto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const page = {
  items: [{ id: 's1' }],
  total: 1,
  statusCounts: { CONFIRMED: 1 },
  totals: { totalAmount: '10.00' }
}

function setup() {
  const saleRepo = { findPage: jest.fn().mockResolvedValue(page) }
  const getAll = { enrich: jest.fn().mockResolvedValue([{ id: 's1-dto' }]) }
  const useCase = new GetSalesPageUseCase(saleRepo as never, getAll as never)
  return { useCase, saleRepo, getAll }
}

const userOf = (role: Role) =>
  ({ id: 'u-1', email: 'u@preciosas.dev', role }) as unknown as UserPayload

describe('GetSalesPageUseCase', () => {
  it('admin e suporte consultam todas as vendas', async () => {
    for (const role of [Role.ADMIN, Role.ASSISTANT]) {
      const { useCase, saleRepo } = setup()
      const query = { page: 2 } as SalePageQueryDto
      await useCase.execute(query, userOf(role))
      expect(saleRepo.findPage).toHaveBeenCalledWith(query)
    }
  })

  it('revendedora só pagina as próprias vendas', async () => {
    const { useCase, saleRepo } = setup()
    const query = {} as SalePageQueryDto
    await useCase.execute(query, userOf(Role.RESELLER))
    expect(saleRepo.findPage).toHaveBeenCalledWith(query, 'u-1')
  })

  it('enriquece os itens e devolve página, limite, contagens e totais', async () => {
    const { useCase, getAll } = setup()
    const result = await useCase.execute(
      { page: 3, limit: 10 } as SalePageQueryDto,
      userOf(Role.ADMIN)
    )
    expect(getAll.enrich).toHaveBeenCalledWith(page.items)
    expect(result).toEqual({
      items: [{ id: 's1-dto' }],
      total: 1,
      page: 3,
      limit: 10,
      statusCounts: { CONFIRMED: 1 },
      totals: { totalAmount: '10.00' }
    })
  })

  it('perfil sem permissão é barrado', async () => {
    const { useCase, saleRepo } = setup()
    await expect(
      useCase.execute({} as SalePageQueryDto, userOf(Role.UNASSIGNED))
    ).rejects.toBeInstanceOf(ForbiddenException)
    expect(saleRepo.findPage).not.toHaveBeenCalled()
  })
})

describe('SalePageQueryDto', () => {
  const parse = (plain: Record<string, unknown>) =>
    plainToInstance(SalePageQueryDto, plain)

  it('converte números e listas separadas por vírgula', async () => {
    const dto = parse({
      limit: '25',
      status: 'PENDING,CONFIRMED',
      minTotal: '5'
    })
    expect(await validate(dto)).toHaveLength(0)
    expect(dto).toMatchObject({
      limit: 25,
      status: ['PENDING', 'CONFIRMED'],
      minTotal: 5
    })
  })

  it.each([
    ['limite acima do máximo', { limit: '500' }],
    ['ordenação fora da lista branca', { sort: 'password:asc' }],
    ['status desconhecido', { status: 'LOST' }],
    ['forma de pagamento desconhecida', { paymentMethod: 'BARTER' }],
    ['id que não é UUID', { resellerId: 'abc' }]
  ])('rejeita %s', async (_name, plain) => {
    expect((await validate(parse(plain))).length).toBeGreaterThan(0)
  })
})
