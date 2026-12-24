import { CallHandler, ExecutionContext } from '@nestjs/common'
import { lastValueFrom, of } from 'rxjs'
import { HideCostInterceptor } from '@/shared/infra/interceptors/hide-cost.interceptor'
import { GetProductsPageUseCase } from '@/modules/product/application/use-cases/get-products-page.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'

const context = (role?: Role) =>
  ({
    switchToHttp: () => ({
      getRequest: () => (role ? { user: { id: 'u', role } } : {})
    })
  }) as unknown as ExecutionContext

const run = (role: Role | undefined, body: unknown) =>
  lastValueFrom(
    new HideCostInterceptor().intercept(context(role), {
      handle: () => of(body)
    } as CallHandler)
  )

const body = {
  items: [
    {
      unitCost: { value: '10.00' },
      salePrice: { value: '30.00' },
      nested: { totalCost: '10.00', supplierCost: 3 }
    }
  ],
  totals: { unitCost: '10.00', salePrice: '30.00' }
}

describe('custo escondido da revendedora', () => {
  it('tira todo campo de custo, em qualquer profundidade', async () => {
    const out = JSON.stringify(await run(Role.RESELLER, body))
    expect(out).not.toMatch(/cost/i)
    expect(out).toContain('salePrice')
  })

  it.each([Role.ADMIN, Role.ASSISTANT, undefined])(
    'não mexe na resposta de %s',
    async (role) => {
      expect(await run(role, body)).toBe(body)
    }
  )

  it('aceita resposta vazia', async () => {
    expect(await run(Role.RESELLER, undefined)).toBeUndefined()
  })

  it.each(['unitCost:asc', 'UNITCOST:asc', 'unitcost:desc', ' unitCost'])(
    'revendedora não ordena por custo (%s), que revelaria a ordem dos valores',
    async (sort) => {
      const findPage = jest.fn().mockResolvedValue({})
      const useCase = new GetProductsPageUseCase(
        { findPage } as never,
        { getInventory: jest.fn().mockResolvedValue({ products: [] }) } as never
      )
      await useCase.execute(
        { sort } as never,
        {
          id: 'u',
          role: Role.RESELLER
        } as never
      )
      expect(findPage.mock.calls[0][0].sort).toBeUndefined()
    }
  )
})
