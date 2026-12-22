import { describe, expect, it } from 'vitest'
import { friendlyErrorMessage, getNetworkMessages } from './network-messages'

describe('friendlyErrorMessage', () => {
  it('mostra o texto do servidor quando está em português', () => {
    expect(
      friendlyErrorMessage(400, { message: 'O romaneio já foi entregue.' })
    ).toBe('O romaneio já foi entregue.')
  })

  it.each([
    'Invalid category name format',
    'Sale must have at least one product',
    'Cannot delete shipment with status: DELIVERED',
    'Product not available in your inventory'
  ])('não deixa passar texto em inglês: %s', (message) => {
    expect(friendlyErrorMessage(400, { message })).toBe(
      getNetworkMessages().validation
    )
  })

  it('mostra a primeira regra em português da validação', () => {
    expect(
      friendlyErrorMessage(400, {
        message: [
          'name should not be empty',
          'Preço sugerido deve usar decimal com ponto, como 149.90.',
          'Nome é obrigatório.'
        ]
      })
    ).toBe('Preço sugerido deve usar decimal com ponto, como 149.90.')
  })

  it('validação só em inglês cai no texto geral', () => {
    expect(
      friendlyErrorMessage(400, { message: ['name must be a string'] })
    ).toBe(getNetworkMessages().validation)
  })

  it.each([403, 404])(
    '%i com motivo em português mostra o motivo',
    (status) => {
      expect(
        friendlyErrorMessage(status, {
          message: 'Só dá para excluir vendas pendentes.'
        })
      ).toBe('Só dá para excluir vendas pendentes.')
    }
  )

  it.each([
    [403, 'Access denied', 'forbidden'],
    [403, 'You do not have permission to access this resource', 'forbidden'],
    [404, 'Sale not found', 'notFound']
  ] as const)('%i "%s" fica no texto geral', (status, message, key) => {
    expect(friendlyErrorMessage(status, { message })).toBe(
      getNetworkMessages()[key]
    )
  })
})
