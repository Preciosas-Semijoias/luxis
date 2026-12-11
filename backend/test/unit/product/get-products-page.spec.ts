import { ForbiddenException } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { GetProductsPageUseCase } from '@/modules/product/application/use-cases/get-products-page.use-case'
import { ProductPageQueryDto } from '@/modules/product/application/dtos/product-page-query.dto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const page = {
  items: [],
  total: 0,
  statusCounts: {},
  totals: { unitCost: '0.00', salePrice: '0.00' }
}

function setup(inventoryProducts?: string[]) {
  const productRepo = { findPage: jest.fn().mockResolvedValue(page) }
  const inventoryService = {
    getInventory: jest
      .fn()
      .mockResolvedValue(
        inventoryProducts ? { products: inventoryProducts } : null
      )
  }
  const useCase = new GetProductsPageUseCase(
    productRepo as never,
    inventoryService as never
  )
  return { useCase, productRepo, inventoryService }
}

const userOf = (role: Role) =>
  ({ id: 'u-1', email: 'u@preciosas.dev', role }) as unknown as UserPayload

describe('GetProductsPageUseCase', () => {
  it('admin e suporte consultam todo o universo (sem escopo)', async () => {
    for (const role of [Role.ADMIN, Role.ASSISTANT]) {
      const { useCase, productRepo } = setup()
      const query = { page: 2, limit: 10 } as ProductPageQueryDto
      await useCase.execute(query, userOf(role))
      expect(productRepo.findPage).toHaveBeenCalledWith(query)
    }
  })

  it('revendedora só pagina as peças do próprio estoque', async () => {
    const { useCase, productRepo } = setup(['p1', 'p2'])
    const query = { search: 'anel' } as ProductPageQueryDto
    await useCase.execute(query, userOf(Role.RESELLER))
    expect(productRepo.findPage).toHaveBeenCalledWith(query, ['p1', 'p2'])
  })

  it('revendedora sem estoque recebe escopo vazio (nunca o universo)', async () => {
    const { useCase, productRepo } = setup(undefined)
    await useCase.execute({} as ProductPageQueryDto, userOf(Role.RESELLER))
    expect(productRepo.findPage).toHaveBeenCalledWith({}, [])
  })

  it('perfil sem permissão é barrado', async () => {
    const { useCase, productRepo } = setup()
    await expect(
      useCase.execute({} as ProductPageQueryDto, userOf(Role.UNASSIGNED))
    ).rejects.toBeInstanceOf(ForbiddenException)
    expect(productRepo.findPage).not.toHaveBeenCalled()
  })
})

describe('ProductPageQueryDto', () => {
  const parse = (plain: Record<string, unknown>) =>
    plainToInstance(ProductPageQueryDto, plain)

  it('converte números e listas separadas por vírgula', async () => {
    const dto = parse({
      page: '2',
      limit: '25',
      status: 'IN_STOCK,SOLD',
      minPrice: '10.5'
    })
    expect(await validate(dto)).toHaveLength(0)
    expect(dto).toMatchObject({
      page: 2,
      limit: 25,
      status: ['IN_STOCK', 'SOLD'],
      minPrice: 10.5
    })
  })

  it('aceita o parâmetro repetido como lista', async () => {
    const dto = parse({ status: ['IN_STOCK', 'ASSIGNED'] })
    expect(await validate(dto)).toHaveLength(0)
    expect(dto.status).toEqual(['IN_STOCK', 'ASSIGNED'])
  })

  it.each([
    ['limit acima do máximo', { limit: '500' }],
    ['página zero', { page: '0' }],
    ['ordenação fora da lista branca', { sort: 'password:asc' }],
    ['direção inválida', { sort: 'salePrice:up' }],
    ['status desconhecido', { status: 'DESCONHECIDO' }],
    ['id que não é UUID', { modelId: 'abc' }]
  ])('rejeita %s', async (_name, plain) => {
    expect((await validate(parse(plain))).length).toBeGreaterThan(0)
  })

  it('aceita ordenação válida em qualquer caixa', async () => {
    expect(await validate(parse({ sort: 'salePrice:DESC' }))).toHaveLength(0)
  })
})
