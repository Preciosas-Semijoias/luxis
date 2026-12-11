import { GetAllUserUseCase } from '@/modules/user/application/use-cases/get-all-user.use-case'
import { GetUserPageUseCase } from '@/modules/user/application/use-cases/get-user-page.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { makeDomainUser } from './user-fixtures'

describe('listas de usuárias: a revendedora só carrega a si mesma', () => {
  const me = makeDomainUser(Role.RESELLER)
  const other = makeDomainUser(Role.RESELLER)
  const repo = () => ({
    findAll: jest.fn().mockResolvedValue([me, other]),
    findById: jest.fn().mockResolvedValue(me),
    findPage: jest.fn().mockResolvedValue({
      items: [me, other],
      total: 2,
      statusCounts: { ACTIVE: 2 }
    })
  })
  const reseller = { ...makeUser(Role.RESELLER), id: me.id }

  it('GetAll: revendedora recebe só a própria linha e não carrega as demais', async () => {
    const r = repo()
    const out = await new GetAllUserUseCase(r as never).execute(reseller)
    expect(out).toEqual([me])
    expect(r.findAll).not.toHaveBeenCalled()
    expect(r.findById).toHaveBeenCalledWith(me.id)
  })

  it('GetAll: assistente e admin continuam vendo todas', async () => {
    for (const role of [Role.ASSISTANT, Role.ADMIN]) {
      const r = repo()
      const out = await new GetAllUserUseCase(r as never).execute(
        makeUser(role)
      )
      expect(out).toHaveLength(2)
    }
  })

  it('Page: revendedora recebe uma página só com ela (total 1) sem consultar a lista', async () => {
    const r = repo()
    const out = await new GetUserPageUseCase(r as never).execute(
      { page: 1, limit: 10 } as never,
      reseller
    )
    expect(out.items).toEqual([me])
    expect(out.total).toBe(1)
    expect(out.statusCounts).toEqual({})
    expect(r.findPage).not.toHaveBeenCalled()
  })

  it('Page: admin e chamada sem requisitante usam a consulta paginada', async () => {
    const r = repo()
    const useCase = new GetUserPageUseCase(r as never)
    await useCase.execute({} as never, makeUser(Role.ADMIN))
    await useCase.execute({} as never)
    expect(r.findPage).toHaveBeenCalledTimes(2)
  })
})
