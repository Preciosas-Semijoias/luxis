import { randomUUID, UUID } from 'crypto'
import { ForbiddenException, NotFoundException } from '@nestjs/common'
import { DeleteCustomerUseCase } from '@/modules/customer/application/use-cases/delete-customer.use-case'
import { GetAllCustomerUseCase } from '@/modules/customer/application/use-cases/get-all-customer.use-case'
import { GetCustomerPageUseCase } from '@/modules/customer/application/use-cases/get-customer-page.use-case'
import { GetOneCustomerUseCase } from '@/modules/customer/application/use-cases/get-one-customer.use-case'
import { TransferCustomerUseCase } from '@/modules/customer/application/use-cases/transfer-customer.use-case'
import { UpdateCustomerUseCase } from '@/modules/customer/application/use-cases/update-customer.use-case'
import { Role } from '@/modules/user/domain/enums/user-role.enum'
import { makeUser } from '../helpers/stock-fixtures'
import { buildPortfolioWorld, makeCustomer } from './portfolio-fakes'

// Campos que nenhuma resposta pode conter, para nenhum perfil.
const NUNCA = [
  'cpfHash',
  'cpfCipher',
  'cep',
  'lat',
  'lng',
  'cognitoSub',
  'hash-secreto',
  'v1:cifra-secreta',
  'sub-secreto'
]
const serializado = (value: unknown) => JSON.stringify(value)

function setup() {
  const world = buildPortfolioWorld()
  const { customers, service, dispatcher } = world
  const repo = customers as never
  const svc = service as never
  return {
    ...world,
    getAll: new GetAllCustomerUseCase(repo, svc),
    getPage: new GetCustomerPageUseCase(repo, svc),
    getOne: new GetOneCustomerUseCase(repo, svc),
    update: new UpdateCustomerUseCase(repo, svc),
    remove: new DeleteCustomerUseCase(repo, svc, dispatcher),
    transfer: new TransferCustomerUseCase(repo, dispatcher, svc),
    a: makeUser(Role.RESELLER),
    b: makeUser(Role.RESELLER),
    admin: makeUser(Role.ADMIN),
    assistant: makeUser(Role.ASSISTANT)
  }
}

describe('Carteira: isolamento entre revendedoras', () => {
  describe('(a) A não vê cliente exclusiva de B', () => {
    it('nem por listagem, página, id ou busca', async () => {
      const s = setup()
      const minha = makeCustomer('Ana Minha')
      const deB = makeCustomer('Beatriz Exclusiva')
      s.customers.add(minha, deB)
      s.portfolios.give(s.a.id, minha)
      s.portfolios.give(s.b.id, deB)

      const lista = await s.getAll.execute(s.a)
      expect(lista.map((c) => c.id)).toEqual([minha.id])

      const pagina = await s.getPage.execute({}, s.a)
      expect(pagina.items.map((c) => c.id)).toEqual([minha.id])
      expect(pagina.total).toBe(1)

      const busca = await s.getPage.execute({ search: 'Beatriz' }, s.a)
      expect(busca.items).toHaveLength(0)
      expect(busca.total).toBe(0)

      await expect(s.getOne.execute(deB.id, s.a)).rejects.toBeInstanceOf(
        NotFoundException
      )
    })

    it('id de outra carteira e id inexistente respondem IGUAL (não vaza existência)', async () => {
      const s = setup()
      const minha = makeCustomer('Ana Minha')
      const deB = makeCustomer('Beatriz Exclusiva')
      s.customers.add(minha, deB)
      s.portfolios.give(s.a.id, minha)
      s.portfolios.give(s.b.id, deB)

      const resposta = async (fn: () => Promise<unknown>) => {
        try {
          await fn()
          return null
        } catch (e) {
          return {
            tipo: (e as Error).constructor.name,
            msg: (e as Error).message
          }
        }
      }
      const inexistente = randomUUID() as UUID
      const dto = { name: 'X' }

      for (const op of [
        (id: UUID) => s.getOne.execute(id, s.a),
        (id: UUID) => s.update.execute(id, dto, s.a),
        (id: UUID) => s.remove.execute(id, s.a.id, s.a)
      ]) {
        const alheia = await resposta(() => op(deB.id))
        const nenhuma = await resposta(() => op(inexistente))
        expect(alheia).not.toBeNull()
        expect(alheia).toEqual(nenhuma)
      }
      // a cliente de B continua intacta
      expect(s.portfolios.idsOf(s.b.id)).toEqual([deB.id])
      expect(s.customers.rows.has(deB.id)).toBe(true)
    })

    it('revendedora sem carteira não recebe o universo', async () => {
      const s = setup()
      s.customers.add(makeCustomer('Alguém'))
      await expect(s.getAll.execute(s.a)).rejects.toBeInstanceOf(
        NotFoundException
      )
      await expect(s.getPage.execute({}, s.a)).rejects.toBeInstanceOf(
        NotFoundException
      )
    })

    it('A não remove cliente da carteira de B passando fromResellerId alheio', async () => {
      const s = setup()
      const deB = makeCustomer('Beatriz Exclusiva')
      s.customers.add(deB)
      s.portfolios.give(s.b.id, deB)
      await expect(
        s.remove.execute(deB.id, s.b.id, s.a)
      ).rejects.toBeInstanceOf(ForbiddenException)
      expect(s.portfolios.idsOf(s.b.id)).toEqual([deB.id])
    })
  })

  describe('(b) cliente nas duas carteiras', () => {
    it('aparece para ambas e A remover da sua não remove de B', async () => {
      const s = setup()
      const comum = makeCustomer('Carla Comum')
      s.customers.add(comum)
      s.portfolios.give(s.a.id, comum)
      s.portfolios.give(s.b.id, comum)

      expect((await s.getAll.execute(s.a)).map((c) => c.id)).toEqual([comum.id])
      expect((await s.getAll.execute(s.b)).map((c) => c.id)).toEqual([comum.id])

      await s.remove.execute(comum.id, s.a.id, s.a)

      expect(s.portfolios.idsOf(s.a.id)).toEqual([])
      expect(s.portfolios.idsOf(s.b.id)).toEqual([comum.id])
      // a linha da cliente fica: B ainda a atende
      expect(s.customers.rows.has(comum.id)).toBe(true)
      await expect(s.getOne.execute(comum.id, s.b)).resolves.toMatchObject({
        id: comum.id
      })
      await expect(s.getOne.execute(comum.id, s.a)).rejects.toBeInstanceOf(
        NotFoundException
      )
    })

    it('cliente só da carteira de A (sem conta) some de vez quando A a remove', async () => {
      const s = setup()
      const so = makeCustomer('Somente Alice')
      s.customers.add(so)
      s.portfolios.give(s.a.id, so)
      await s.remove.execute(so.id, s.a.id, s.a)
      expect(s.customers.rows.has(so.id)).toBe(false)
      expect(s.portfolios.idsOf(s.a.id)).toEqual([])
    })

    it('cliente só da carteira de A, mas com venda, sai da carteira e a linha fica (registro financeiro)', async () => {
      const s = setup()
      const comVenda = makeCustomer('Com Venda')
      s.customers.add(comVenda)
      s.customers.withSales.add(comVenda.id)
      s.portfolios.give(s.a.id, comVenda)
      await s.remove.execute(comVenda.id, s.a.id, s.a)
      expect(s.customers.rows.has(comVenda.id)).toBe(true)
      expect(s.portfolios.idsOf(s.a.id)).toEqual([])
    })

    it('cliente com conta no site nunca é apagada por revendedora (só sai da carteira)', async () => {
      const s = setup()
      const doSite = makeCustomer('Cliente do Site', true)
      s.customers.add(doSite)
      s.portfolios.give(s.a.id, doSite)
      await s.remove.execute(doSite.id, s.a.id, s.a)
      expect(s.customers.rows.has(doSite.id)).toBe(true)
      expect(s.portfolios.idsOf(s.a.id)).toEqual([])
    })
  })

  describe('(c) transferência', () => {
    it('sem a flag move: sai da origem e entra no destino', async () => {
      const s = setup()
      const c = makeCustomer('Dani')
      s.customers.add(c)
      s.portfolios.give(s.a.id, c)
      s.portfolios.give(s.b.id)
      await s.transfer.execute(
        c.id,
        { fromResellerId: s.a.id, toResellerId: s.b.id },
        s.a
      )
      expect(s.portfolios.idsOf(s.a.id)).toEqual([])
      expect(s.portfolios.idsOf(s.b.id)).toEqual([c.id])
    })

    it('keepInSource=false explícito também move', async () => {
      const s = setup()
      const c = makeCustomer('Dani')
      s.customers.add(c)
      s.portfolios.give(s.a.id, c)
      s.portfolios.give(s.b.id)
      await s.transfer.execute(
        c.id,
        { fromResellerId: s.a.id, toResellerId: s.b.id, keepInSource: false },
        s.a
      )
      expect(s.portfolios.idsOf(s.a.id)).toEqual([])
      expect(s.portfolios.idsOf(s.b.id)).toEqual([c.id])
    })

    it('com keepInSource=true copia: permanece na origem e entra no destino', async () => {
      const s = setup()
      const c = makeCustomer('Dani')
      s.customers.add(c)
      s.portfolios.give(s.a.id, c)
      s.portfolios.give(s.b.id)
      await s.transfer.execute(
        c.id,
        { fromResellerId: s.a.id, toResellerId: s.b.id, keepInSource: true },
        s.a
      )
      expect(s.portfolios.idsOf(s.a.id)).toEqual([c.id])
      expect(s.portfolios.idsOf(s.b.id)).toEqual([c.id])
      // e a cópia é idempotente
      await s.transfer.execute(
        c.id,
        { fromResellerId: s.a.id, toResellerId: s.b.id, keepInSource: true },
        s.a
      )
      expect(s.portfolios.idsOf(s.b.id)).toEqual([c.id])
    })
  })

  describe('(d) A não transfere o que não está na carteira dela', () => {
    it('cliente só de B: 404, nada muda', async () => {
      const s = setup()
      const deB = makeCustomer('Beatriz')
      s.customers.add(deB)
      s.portfolios.give(s.a.id)
      s.portfolios.give(s.b.id, deB)
      for (const keepInSource of [false, true]) {
        await expect(
          s.transfer.execute(
            deB.id,
            {
              fromResellerId: s.a.id,
              toResellerId: randomUUID() as UUID,
              keepInSource
            },
            s.a
          )
        ).rejects.toBeInstanceOf(NotFoundException)
      }
      expect(s.portfolios.idsOf(s.b.id)).toEqual([deB.id])
    })

    it('usar a carteira de B como origem: 403', async () => {
      const s = setup()
      const deB = makeCustomer('Beatriz')
      s.customers.add(deB)
      s.portfolios.give(s.b.id, deB)
      s.portfolios.give(s.a.id)
      await expect(
        s.transfer.execute(
          deB.id,
          { fromResellerId: s.b.id, toResellerId: s.a.id, keepInSource: true },
          s.a
        )
      ).rejects.toBeInstanceOf(ForbiddenException)
      expect(s.portfolios.idsOf(s.a.id)).toEqual([])
    })
  })

  describe('(e) o que cada perfil enxerga da cliente', () => {
    const preparar = () => {
      const s = setup()
      const doSite = makeCustomer('Cliente do Site', true)
      s.customers.add(doSite)
      s.portfolios.give(s.a.id, doSite)
      return { s, doSite }
    }

    it('REVENDEDORA não recebe cpfMask nem email (listagem, página e id)', async () => {
      const { s, doSite } = preparar()
      const lista = await s.getAll.execute(s.a)
      const pagina = await s.getPage.execute({}, s.a)
      const um = await s.getOne.execute(doSite.id, s.a)
      for (const resposta of [lista, pagina, um]) {
        const json = serializado(resposta)
        expect(json).not.toContain('cpfMask')
        expect(json).not.toContain('***.***.***-25')
        expect(json).not.toContain('email')
        expect(json).not.toContain('cliente@exemplo.com')
        for (const proibido of NUNCA) expect(json).not.toContain(proibido)
        // o que a tela usa continua lá
        expect(json).toContain('Cliente do Site')
        expect(json).toContain('11987654321')
      }
    })

    it('ADMIN recebe cpfMask e email, nunca hash/cifra/CEP/coordenadas', async () => {
      const { s, doSite } = preparar()
      const lista = await s.getAll.execute(s.admin)
      const pagina = await s.getPage.execute({}, s.admin)
      const um = await s.getOne.execute(doSite.id, s.admin)
      for (const resposta of [lista, pagina, um]) {
        const json = serializado(resposta)
        expect(json).toContain('***.***.***-25')
        expect(json).toContain('cliente@exemplo.com')
        for (const proibido of NUNCA) expect(json).not.toContain(proibido)
      }
    })

    it('ASSISTENTE vê todas, com cpfMask, mas sem email', async () => {
      const { s } = preparar()
      const outra = makeCustomer('Outra')
      s.customers.add(outra)
      const lista = await s.getAll.execute(s.assistant)
      expect(lista).toHaveLength(2)
      const json = serializado(lista)
      expect(json).toContain('***.***.***-25')
      expect(json).not.toContain('cliente@exemplo.com')
      for (const proibido of NUNCA) expect(json).not.toContain(proibido)
    })

    it('a visão da revendedora não altera a cliente guardada (admin segue vendo)', async () => {
      const { s, doSite } = preparar()
      await s.getOne.execute(doSite.id, s.a)
      expect(s.customers.rows.get(doSite.id)?.cpfMask).toBe('***.***.***-25')
      expect(s.customers.rows.get(doSite.id)?.email).toBe('cliente@exemplo.com')
    })
  })
})
