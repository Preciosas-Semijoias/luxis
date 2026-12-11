import { Logger } from '@nestjs/common'
import {
  CustomerAccountPurgeService,
  PURGE_AFTER_DAYS,
  PURGE_BATCH_LIMIT
} from '@/modules/customer-auth/application/services/customer-account-purge.service'
import { FakeCognitoAdapter } from '@/shared/infra/cognito/fake-cognito.adapter'

const PASS = 'Senha12345x'

function setup(enabled = true) {
  const cognito = new FakeCognitoAdapter()
  const config = { isCustomerPurgeEnabled: () => enabled }
  const service = new CustomerAccountPurgeService(cognito, config as never)
  return { cognito, service }
}

describe('CustomerAccountPurgeService', () => {
  afterEach(() => {
    jest.useRealTimers()
    jest.restoreAllMocks()
  })

  it('remove só as não confirmadas há mais de 7 dias', async () => {
    const { cognito, service } = setup()
    await cognito.signUp('velha@example.com', PASS)
    await cognito.signUp('recente@example.com', PASS)
    await cognito.signUp('confirmada@example.com', PASS)
    await cognito.confirmSignUp('confirmada@example.com', '123456')
    cognito.backdate('velha@example.com', PURGE_AFTER_DAYS + 1)
    cognito.backdate('recente@example.com', PURGE_AFTER_DAYS - 1)
    cognito.backdate('confirmada@example.com', 90)

    await expect(service.runOnce()).resolves.toEqual({ deleted: 1 })

    expect(await cognito.adminGetUserByEmail('velha@example.com')).toBeNull()
    expect(
      await cognito.adminGetUserByEmail('recente@example.com')
    ).not.toBeNull()
    expect(
      await cognito.adminGetUserByEmail('confirmada@example.com')
    ).not.toBeNull()
  })

  it('respeita o lote: o resto fica para a próxima execução', async () => {
    const { cognito, service } = setup()
    const total = PURGE_BATCH_LIMIT + 5
    for (let i = 0; i < total; i++) {
      await cognito.signUp(`u${i}@example.com`, PASS)
      cognito.backdate(`u${i}@example.com`, 30)
    }
    await expect(service.runOnce()).resolves.toEqual({
      deleted: PURGE_BATCH_LIMIT
    })
    await expect(service.runOnce()).resolves.toEqual({ deleted: 5 })
    await expect(service.runOnce()).resolves.toEqual({ deleted: 0 })
  })

  it('uma falha ao apagar não interrompe o lote', async () => {
    const { cognito, service } = setup()
    await cognito.signUp('a@example.com', PASS)
    await cognito.signUp('b@example.com', PASS)
    cognito.backdate('a@example.com', 30)
    cognito.backdate('b@example.com', 30)
    const real = cognito.adminDeleteUser.bind(cognito)
    jest
      .spyOn(cognito, 'adminDeleteUser')
      .mockRejectedValueOnce(new Error('falha'))
      .mockImplementation(real)
    await expect(service.runOnce()).resolves.toEqual({ deleted: 1 })
  })

  it('o log só tem contagem, nunca e-mail nem sub', async () => {
    const { cognito, service } = setup()
    const spy = jest.spyOn(Logger.prototype, 'log').mockImplementation()
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation()
    await cognito.signUp('privado@example.com', PASS)
    cognito.backdate('privado@example.com', 30)
    jest
      .spyOn(cognito, 'adminDeleteUser')
      .mockRejectedValueOnce(new Error('privado@example.com'))
    await service.runOnce()
    await service.runOnce()
    const logged = JSON.stringify([...spy.mock.calls, ...warn.mock.calls])
    expect(logged).not.toContain('privado')
    expect(logged).not.toContain('fake-sub')
    expect(logged).toMatch(/\d/)
  })

  it('agendamento: desligado não cria timer; ligado roda uma vez por dia e para no destroy', async () => {
    jest.useFakeTimers()
    const off = setup(false)
    const offRun = jest.spyOn(off.service, 'runOnce')
    off.service.onModuleInit()
    jest.advanceTimersByTime(3 * 86_400_000)
    expect(offRun).not.toHaveBeenCalled()

    const on = setup(true)
    const run = jest
      .spyOn(on.service, 'runOnce')
      .mockResolvedValue({ deleted: 0 })
    on.service.onModuleInit()
    // primeira passada depois de um pequeno atraso e depois a cada 24 h
    jest.advanceTimersByTime(2 * 60_000)
    expect(run).toHaveBeenCalledTimes(1)
    jest.advanceTimersByTime(86_400_000)
    expect(run).toHaveBeenCalledTimes(2)
    on.service.onModuleDestroy()
    jest.advanceTimersByTime(5 * 86_400_000)
    expect(run).toHaveBeenCalledTimes(2)
  })
})
