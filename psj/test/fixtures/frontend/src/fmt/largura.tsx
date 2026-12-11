// Linhas longas depois do rebrand quebram como o biome.
const devUsers = [
  { label: 'Júlia (revendedora)', email: 'julia@luxis.dev', area: '/my-space' },
  { label: 'Ana', email: 'ana@luxis.dev', area: '/x' }
] as const

export function Sidebar() {
  return (
    <div>
      <div>
        <div>
          <div>
            <div>
              <div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-medium">Luxis</span>
                  <span className="font-semibold">Luxis</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export function Receipt() {
  return (
    <View>
      <Document title={`${labels.title} ${sale.id}`} author="Luxis">
        <View>
          <View>
            <View>
              <View>
                <View>
                  <Text style={styles.footerText}>Luxis · ID {sale.id}</Text>
                </View>
              </View>
            </View>
          </View>
        </View>
      </Document>
    </View>
  )
}

it('x', async () => {
  expect(localStorage.getItem('luxis-getting-started-dismissed')).toBe('true')
  expect(localStorage.getItem('luxis:a')).toBe('1')
  await screen.findByRole('dialog', { name: 'Bem-vinda ao Luxis' })
  expect(
    await screen.findByRole('dialog', { name: 'Bem-vinda ao Luxis' })
  ).toBeInTheDocument()
  await screen.findByRole('dialog', { name: 'Luxis' })
})

describe('guard', () => {
  it('y', async () => {
    for (const bad of ['a']) {
      expect((await me({ authorization: `Bearer ${bad}` })).statusCode).toBe(
        401
      )
      expect((await me({ cookie: `luxis_session=${bad}` })).statusCode).toBe(
        401
      )
    }
    expect(
      (await internal({ cookie: `luxis_session=${t.accessToken}` })).statusCode
    ).toBe(401)
    expect(
      (await internal({ cookie: `luxis_s=${t.accessToken}` })).statusCode
    ).toBe(401)
    window.localStorage.setItem('luxis.favorites', JSON.stringify(['old', 'b']))
    window.localStorage.setItem('luxis.f', JSON.stringify(['old']))
  })
})
