import { useQueryClient, type QueryClient } from '@tanstack/react-query'
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '@/stores/use-auth-store'
import { QueryProvider } from './query-provider'

const user = (id: string) =>
  ({ id, email: `${id}@t.test`, role: 'RESELLER' }) as never

function renderClient() {
  let client: QueryClient | undefined
  function Probe() {
    client = useQueryClient()
    return null
  }
  render(
    <QueryProvider>
      <Probe />
    </QueryProvider>
  )
  return client as QueryClient
}

const cached = (client: QueryClient) => client.getQueryData(['customers'])
const setUser = (value: never | null) =>
  act(() => useAuthStore.setState({ user: value }))

describe('cache do React Query por sessão', () => {
  beforeEach(() => {
    useAuthStore.setState({ user: user('ana') })
  })

  it.each([
    ['logout', null],
    ['login de outra pessoa', user('bia')]
  ])('é limpo no %s', (_caso, next) => {
    const client = renderClient()
    client.setQueryData(['customers'], ['cliente da ana'])

    setUser(next as never)

    expect(cached(client)).toBeUndefined()
  })

  it('continua quando a mesma sessão é revalidada', () => {
    const client = renderClient()
    client.setQueryData(['customers'], ['cliente da ana'])

    setUser(user('ana'))

    expect(cached(client)).toEqual(['cliente da ana'])
  })
})
