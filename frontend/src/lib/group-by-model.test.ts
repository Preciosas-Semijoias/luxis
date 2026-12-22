import { describe, expect, it } from 'vitest'
import { chargedPrice, groupByModel, uniformPrice } from './group-by-model'

const piece = (
  id: string,
  modelId: string | undefined,
  modelName: string | null,
  price = 10
) => ({ id, modelId, modelName, price })

describe('groupByModel', () => {
  it('junta as peças do mesmo modelo, na ordem em que o modelo aparece', () => {
    const groups = groupByModel([
      piece('1', 'b', 'Lua'),
      piece('2', 'a', 'Gota'),
      piece('3', 'b', 'Lua')
    ])
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([
      ['Lua', ['1', '3']],
      ['Gota', ['2']]
    ])
  })

  it('modelos diferentes com o mesmo nome não se misturam', () => {
    expect(
      groupByModel([piece('1', 'a', 'Lua'), piece('2', 'b', 'Lua')])
    ).toHaveLength(2)
  })

  it('sem id de modelo, agrupa pelo nome', () => {
    expect(
      groupByModel([piece('1', undefined, 'Lua'), piece('2', undefined, 'Lua')])
    ).toHaveLength(1)
  })

  it('peças sem modelo ficam separadas', () => {
    expect(
      groupByModel([piece('1', undefined, null), piece('2', undefined, null)])
    ).toHaveLength(2)
  })
})

describe('uniformPrice', () => {
  it('devolve o preço quando é o mesmo em todas, senão null', () => {
    expect(uniformPrice([{ price: 10 }, { price: 10 }])).toBe(10)
    expect(uniformPrice([{ price: 10 }, { price: 12 }])).toBeNull()
  })
})

describe('chargedPrice', () => {
  it('usa o preço aplicado pelo pedido, quando há', () => {
    expect(chargedPrice({ appliedPrice: '90.00', salePrice: '120.00' })).toBe(
      90
    )
    expect(chargedPrice({ appliedPrice: null, salePrice: '120.00' })).toBe(120)
  })
})
