import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { GetUserPageUseCase } from '@/modules/user/application/use-cases/get-user-page.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPageQueryDto } from '@/modules/user/application/dtos/user-page-query.dto'

describe('GetUserPageUseCase', () => {
  it('devolve página, limite e contagens por status', async () => {
    const repo = {
      findPage: jest.fn().mockResolvedValue({
        items: [{ id: 'u1' }],
        total: 1,
        statusCounts: { ACTIVE: 1 }
      })
    }
    const useCase = new GetUserPageUseCase(repo as never)
    const query = { page: 2, limit: 10 } as UserPageQueryDto
    expect(await useCase.execute(query)).toEqual({
      items: [{ id: 'u1' }],
      total: 1,
      page: 2,
      limit: 10,
      statusCounts: { ACTIVE: 1 }
    })
    expect(repo.findPage).toHaveBeenCalledWith(query, {
      emailHidden: false
    })
  })

  it('assistente: busca e ordem ignoram o e-mail (emailHidden)', async () => {
    const repo = {
      findPage: jest
        .fn()
        .mockResolvedValue({ items: [], total: 0, statusCounts: {} })
    }
    const useCase = new GetUserPageUseCase(repo as never)
    const query = { search: 'maria@' } as UserPageQueryDto
    await useCase.execute(query, { id: 'a' as never, role: Role.ASSISTANT })
    expect(repo.findPage).toHaveBeenCalledWith(query, { emailHidden: true })
    await useCase.execute(query, { id: 'b' as never, role: Role.ADMIN })
    expect(repo.findPage).toHaveBeenLastCalledWith(query, {
      emailHidden: false
    })
  })
})

describe('UserPageQueryDto', () => {
  const parse = (plain: Record<string, unknown>) =>
    plainToInstance(UserPageQueryDto, plain)

  it('converte listas separadas por vírgula', async () => {
    const dto = parse({
      status: 'ACTIVE,PENDING',
      role: 'RESELLER',
      limit: '20'
    })
    expect(await validate(dto)).toHaveLength(0)
    expect(dto).toMatchObject({
      status: ['ACTIVE', 'PENDING'],
      role: ['RESELLER'],
      limit: 20
    })
  })

  it.each([
    ['ordenação fora da lista branca', { sort: 'passwordHash:asc' }],
    ['papel desconhecido', { role: 'ROOT' }],
    ['status desconhecido', { status: 'LOST' }],
    ['limite acima do máximo', { limit: '500' }]
  ])('rejeita %s', async (_name, plain) => {
    expect((await validate(parse(plain))).length).toBeGreaterThan(0)
  })
})
