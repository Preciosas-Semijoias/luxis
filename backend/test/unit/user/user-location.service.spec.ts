import { UserLocationService } from '@/modules/user/application/services/user-location.service'
import { PostalCode } from '@/modules/user/domain/value-objects/postal-code.vo'
import { GeocodingUnavailable } from '@/shared/infra/geocoding/geocoding.port'

describe('UserLocationService', () => {
  const build = (geocodeCep: jest.Mock) => {
    const logger = { warn: jest.fn(), log: jest.fn() }
    return {
      logger,
      geocodeCep,
      service: new UserLocationService({ geocodeCep } as never, logger as never)
    }
  }

  it('geocodifica o CEP e arredonda para 5 casas', async () => {
    const { service, geocodeCep } = build(
      jest.fn().mockResolvedValue({ lat: -23.55123456, lng: -46.63 })
    )
    await expect(service.resolve(new PostalCode('01001000'))).resolves.toEqual({
      lat: -23.55123,
      lng: -46.63
    })
    expect(geocodeCep).toHaveBeenCalledWith('01001000')
  })

  it('CEP não encontrado devolve coordenadas nulas', async () => {
    const { service } = build(jest.fn().mockResolvedValue(null))
    await expect(service.resolve(new PostalCode('01001000'))).resolves.toEqual({
      lat: null,
      lng: null
    })
  })

  it('falha do serviço NUNCA lança e o log não traz o CEP', async () => {
    const { service, logger } = build(
      jest.fn().mockRejectedValue(new GeocodingUnavailable('timeout'))
    )
    await expect(service.resolve(new PostalCode('01001000'))).resolves.toEqual({
      lat: null,
      lng: null
    })
    expect(logger.warn).toHaveBeenCalledTimes(1)
    expect(JSON.stringify(logger.warn.mock.calls)).not.toContain('01001')
  })
})
