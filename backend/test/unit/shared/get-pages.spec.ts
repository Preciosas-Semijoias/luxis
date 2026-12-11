import { ForbiddenException } from '@nestjs/common'
import { plainToInstance } from 'class-transformer'
import { validate } from 'class-validator'
import { GetShipmentPageUseCase } from '@/modules/shipment/application/use-cases/get-shipment-page.use-case'
import { ShipmentPageQueryDto } from '@/modules/shipment/application/dtos/shipment-page-query.dto'
import { GetReturnPageUseCase } from '@/modules/return/application/use-cases/get-return-page.use-case'
import { ReturnPageQueryDto } from '@/modules/return/application/dtos/return-page-query.dto'
import { GetOwnershipTransferPageUseCase } from '@/modules/ownership-transfer/application/use-cases/get-ownership-transfer-page.use-case'
import { OwnershipTransferPageQueryDto } from '@/modules/ownership-transfer/application/dtos/ownership-transfer-page-query.dto'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'

const userOf = (role: Role) =>
  ({ id: 'u-1', email: 'u@preciosas.dev', role }) as unknown as UserPayload

const cases = [
  {
    name: 'romaneios',
    UseCase: GetShipmentPageUseCase,
    Query: ShipmentPageQueryDto,
    badStatus: 'LOST',
    badSort: 'password:asc'
  },
  {
    name: 'devoluções',
    UseCase: GetReturnPageUseCase,
    Query: ReturnPageQueryDto,
    badStatus: 'LOST',
    badSort: 'password:asc'
  },
  {
    name: 'transferências',
    UseCase: GetOwnershipTransferPageUseCase,
    Query: OwnershipTransferPageQueryDto,
    badStatus: 'LOST',
    badSort: 'password:asc'
  }
] as const

describe.each(cases)('página de $name', ({ UseCase, Query, ...bad }) => {
  const page = {
    items: [{ id: 'x' }],
    total: 1,
    statusCounts: { PENDING: 1 }
  }
  function setup() {
    const repo = { findPage: jest.fn().mockResolvedValue(page) }
    const getAll = { enrich: jest.fn().mockResolvedValue([{ id: 'dto' }]) }
    const useCase = new (
      UseCase as new (
        r: never,
        g: never
      ) => {
        execute: (q: object, u: UserPayload) => Promise<unknown>
      }
    )(repo as never, getAll as never)
    return { useCase, repo, getAll }
  }

  it('admin e suporte consultam tudo', async () => {
    for (const role of [Role.ADMIN, Role.ASSISTANT]) {
      const { useCase, repo } = setup()
      const query = { page: 2 }
      await useCase.execute(query, userOf(role))
      expect(repo.findPage).toHaveBeenCalledWith(query)
    }
  })

  it('revendedora só pagina os próprios registros', async () => {
    const { useCase, repo } = setup()
    const query = {}
    await useCase.execute(query, userOf(Role.RESELLER))
    expect(repo.findPage).toHaveBeenCalledWith(query, 'u-1')
  })

  it('enriquece os itens e devolve página, limite e contagens', async () => {
    const { useCase, getAll } = setup()
    const result = await useCase.execute(
      { page: 3, limit: 10 },
      userOf(Role.ADMIN)
    )
    expect(getAll.enrich).toHaveBeenCalledWith(page.items)
    expect(result).toEqual({
      items: [{ id: 'dto' }],
      total: 1,
      page: 3,
      limit: 10,
      statusCounts: { PENDING: 1 }
    })
  })

  it('perfil sem permissão é barrado', async () => {
    const { useCase, repo } = setup()
    await expect(
      useCase.execute({}, userOf(Role.UNASSIGNED))
    ).rejects.toBeInstanceOf(ForbiddenException)
    expect(repo.findPage).not.toHaveBeenCalled()
  })

  it('valida a consulta', async () => {
    const parse = (plain: Record<string, unknown>) =>
      plainToInstance(Query as never, plain) as object
    expect(
      await validate(parse({ limit: '25', status: 'PENDING,APPROVED' }))
    ).toHaveLength(0)
    for (const plain of [
      { limit: '500' },
      { sort: bad.badSort },
      { status: bad.badStatus },
      { page: '0' }
    ]) {
      expect((await validate(parse(plain))).length).toBeGreaterThan(0)
    }
  })
})
