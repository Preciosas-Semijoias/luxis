// Linhas longas depois do rebrand quebram como o biome.
const devUsers = [
  {
    label: 'Júlia (revendedora)',
    email: 'julia@preciosas.dev',
    area: '/my-space'
  },
  { label: 'Ana', email: 'ana@preciosas.dev', area: '/x' }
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
                  <span className="truncate font-medium">
                    Preciosas Semijoias
                  </span>
                  <span className="font-semibold">Preciosas Semijoias</span>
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
      <Document
        title={`${labels.title} ${sale.id}`}
        author="Preciosas Semijoias"
      >
        <View>
          <View>
            <View>
              <View>
                <View>
                  <Text style={styles.footerText}>
                    Preciosas Semijoias · ID {sale.id}
                  </Text>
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
  expect(localStorage.getItem('preciosas-getting-started-dismissed')).toBe(
    'true'
  )
  expect(localStorage.getItem('preciosas:a')).toBe('1')
  await screen.findByRole('dialog', { name: 'Bem-vinda à Preciosas Semijoias' })
  expect(
    await screen.findByRole('dialog', {
      name: 'Bem-vinda à Preciosas Semijoias'
    })
  ).toBeInTheDocument()
  await screen.findByRole('dialog', { name: 'Preciosas Semijoias' })
})

describe('guard', () => {
  it('y', async () => {
    for (const bad of ['a']) {
      expect((await me({ authorization: `Bearer ${bad}` })).statusCode).toBe(
        401
      )
      expect(
        (await me({ cookie: `preciosas_session=${bad}` })).statusCode
      ).toBe(401)
    }
    expect(
      (await internal({ cookie: `preciosas_session=${t.accessToken}` }))
        .statusCode
    ).toBe(401)
    expect(
      (await internal({ cookie: `preciosas_s=${t.accessToken}` })).statusCode
    ).toBe(401)
    window.localStorage.setItem(
      'preciosas.favorites',
      JSON.stringify(['old', 'b'])
    )
    window.localStorage.setItem('preciosas.f', JSON.stringify(['old']))
  })
})
