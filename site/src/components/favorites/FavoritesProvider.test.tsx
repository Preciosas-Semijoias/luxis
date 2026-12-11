// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SessionProvider } from '../account/SessionProvider'
import { FavoritesProvider, useFavorites } from './FavoritesProvider'

const api = vi.hoisted(() => ({
  checkSession: vi.fn(),
  listMyFavorites: vi.fn(),
  addMyFavorite: vi.fn(),
  removeMyFavorite: vi.fn(),
  mergeMyFavorites: vi.fn(),
  setAnonymousFavorite: vi.fn()
}))
vi.mock('@/lib/account-api', () => ({
  ...api,
  API_BASE: '/api/backend/public/v1'
}))

const ok = <T,>(data: T) => ({
  ok: true,
  status: 200,
  data,
  error: null,
  network: false
})
const fail = (status = 500) => ({
  ok: false,
  status,
  data: null,
  error: null,
  network: false
})

let ctx: ReturnType<typeof useFavorites>
function Probe() {
  ctx = useFavorites()
  return (
    <p data-testid="out">
      {ctx.source}:{ctx.slugs.join(',')}:{String(ctx.ready)}
    </p>
  )
}
const renderAll = () =>
  render(
    <SessionProvider>
      <FavoritesProvider>
        <Probe />
      </FavoritesProvider>
    </SessionProvider>
  )
const out = () => screen.getByTestId('out').textContent

beforeEach(() => {
  window.localStorage.clear()
  for (const fn of Object.values(api)) fn.mockReset()
  api.checkSession.mockResolvedValue(false)
  api.setAnonymousFavorite.mockResolvedValue(ok(null))
})
afterEach(cleanup)

describe('FavoritesProvider anônima', () => {
  it('toggle grava no localStorage (mais recente primeiro) e cria o visitorId', async () => {
    renderAll()
    await waitFor(() => expect(out()).toContain(':true'))
    expect(window.localStorage.getItem('preciosas.visitorId')).toBeNull()
    act(() => ctx.toggle('a'))
    act(() => ctx.toggle('b'))
    expect(
      JSON.parse(window.localStorage.getItem('preciosas.favorites') ?? '')
    ).toEqual(['b', 'a'])
    expect(window.localStorage.getItem('preciosas.visitorId')).toMatch(
      /^[0-9a-f-]{36}$/
    )
    expect(ctx.isFavorite('a')).toBe(true)
    expect(ctx.count).toBe(2)
    expect(ctx.source).toBe('local')
  })

  it('avisa o servidor em segundo plano e ignora a falha', async () => {
    api.setAnonymousFavorite.mockRejectedValue(new Error('rede'))
    renderAll()
    await waitFor(() => expect(out()).toContain(':true'))
    act(() => ctx.toggle('a'))
    const id = window.localStorage.getItem('preciosas.visitorId')
    expect(api.setAnonymousFavorite).toHaveBeenCalledWith('a', id, true)
    expect(ctx.isFavorite('a')).toBe(true)
    act(() => ctx.remove('a'))
    expect(api.setAnonymousFavorite).toHaveBeenLastCalledWith('a', id, false)
    expect(ctx.isFavorite('a')).toBe(false)
  })

  it('JSON inválido no storage não quebra', async () => {
    window.localStorage.setItem('preciosas.favorites', '{ruim')
    renderAll()
    await waitFor(() => expect(out()).toBe('local::true'))
  })

  it('localStorage indisponível não quebra o coração', async () => {
    const get = vi
      .spyOn(Storage.prototype, 'getItem')
      .mockImplementation(() => {
        throw new Error('bloqueado')
      })
    const set = vi
      .spyOn(Storage.prototype, 'setItem')
      .mockImplementation(() => {
        throw new Error('bloqueado')
      })
    renderAll()
    await waitFor(() => expect(out()).toContain(':true'))
    act(() => ctx.toggle('a'))
    expect(ctx.isFavorite('a')).toBe(true)
    get.mockRestore()
    set.mockRestore()
  })

  it('sincroniza entre abas pelo evento storage', async () => {
    renderAll()
    await waitFor(() => expect(out()).toContain(':true'))
    window.localStorage.setItem('preciosas.favorites', JSON.stringify(['x']))
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: 'preciosas.favorites' })
      )
    })
    expect(out()).toBe('local:x:true')
  })
})

describe('FavoritesProvider logada', () => {
  beforeEach(() => api.checkSession.mockResolvedValue(true))

  it('ao entrar faz merge da lista local com o visitorId e passa a usar a do servidor', async () => {
    const id = '11111111-1111-4111-8111-111111111111'
    window.localStorage.setItem('preciosas.favorites', JSON.stringify(['a']))
    window.localStorage.setItem('preciosas.visitorId', id)
    api.mergeMyFavorites.mockResolvedValue(ok({ slugs: ['a', 's1'] }))
    renderAll()
    await waitFor(() => expect(out()).toBe('server:a,s1:true'))
    expect(api.mergeMyFavorites).toHaveBeenCalledWith({
      slugs: ['a'],
      visitorId: id
    })
    expect(window.localStorage.getItem('preciosas.favorites')).toBeNull()
  })

  it('se o merge falha cai em listar e mantém a cópia local', async () => {
    window.localStorage.setItem('preciosas.favorites', JSON.stringify(['a']))
    api.mergeMyFavorites.mockResolvedValue(fail())
    api.listMyFavorites.mockResolvedValue(ok({ slugs: ['s1'] }))
    renderAll()
    await waitFor(() => expect(out()).toBe('server:s1:true'))
    expect(window.localStorage.getItem('preciosas.favorites')).not.toBeNull()
  })

  it('conta sem perfil (409 PROFILE_REQUIRED) mantém a lista local e não desfaz o coração', async () => {
    window.localStorage.setItem('preciosas.favorites', JSON.stringify(['a']))
    api.mergeMyFavorites.mockResolvedValue({
      ok: false,
      status: 409,
      data: null,
      error: 'PROFILE_REQUIRED',
      network: false
    })
    renderAll()
    await waitFor(() => expect(out()).toBe('local:a:true'))
    expect(api.listMyFavorites).not.toHaveBeenCalled()
    expect(window.localStorage.getItem('preciosas.favorites')).toBe('["a"]')
    act(() => ctx.toggle('b'))
    expect(api.addMyFavorite).not.toHaveBeenCalled()
    expect(ctx.slugs).toEqual(['b', 'a'])
  })

  it('sem perfil, volta a tentar o servidor quando a aba ganha foco e o perfil já existe', async () => {
    window.localStorage.setItem('preciosas.favorites', JSON.stringify(['a']))
    api.mergeMyFavorites.mockResolvedValueOnce({
      ok: false,
      status: 409,
      data: null,
      error: 'PROFILE_REQUIRED',
      network: false
    })
    renderAll()
    await waitFor(() => expect(out()).toBe('local:a:true'))
    api.mergeMyFavorites.mockResolvedValueOnce(ok({ slugs: ['a', 's1'] }))
    await act(async () => {
      window.dispatchEvent(new Event('focus'))
    })
    await waitFor(() => expect(out()).toBe('server:a,s1:true'))
  })

  it('toggle é otimista e desfaz em erro', async () => {
    api.mergeMyFavorites.mockResolvedValue(ok({ slugs: ['s1'] }))
    let release: (v: unknown) => void = () => undefined
    api.addMyFavorite.mockReturnValue(
      new Promise((r) => {
        release = r
      })
    )
    renderAll()
    await waitFor(() => expect(out()).toBe('server:s1:true'))
    act(() => ctx.toggle('novo'))
    expect(ctx.isFavorite('novo')).toBe(true)
    await act(async () => release(fail(409)))
    expect(ctx.isFavorite('novo')).toBe(false)
    expect(ctx.slugs).toEqual(['s1'])
  })

  it('remover chama o servidor e desfaz em erro de rede', async () => {
    api.mergeMyFavorites.mockResolvedValue(ok({ slugs: ['s1', 's2'] }))
    api.removeMyFavorite.mockRejectedValue(new Error('rede'))
    renderAll()
    await waitFor(() => expect(out()).toBe('server:s1,s2:true'))
    await act(async () => ctx.remove('s1'))
    expect(api.removeMyFavorite).toHaveBeenCalledWith('s1')
    expect(ctx.slugs).toEqual(['s1', 's2'])
  })

  it('não avisa o contador anônimo quando logada', async () => {
    api.mergeMyFavorites.mockResolvedValue(ok({ slugs: [] }))
    api.addMyFavorite.mockResolvedValue({ ...ok(null), status: 204 })
    renderAll()
    await waitFor(() => expect(out()).toBe('server::true'))
    await act(async () => ctx.toggle('a'))
    expect(api.setAnonymousFavorite).not.toHaveBeenCalled()
    expect(api.addMyFavorite).toHaveBeenCalledWith('a')
  })
})

describe('FavoritesProvider sair da conta', () => {
  it('ao sair esvazia a cópia local', async () => {
    api.checkSession.mockResolvedValue(true)
    api.mergeMyFavorites.mockResolvedValue(ok({ slugs: ['s1'] }))
    const { rerender } = renderAll()
    await waitFor(() => expect(out()).toBe('server:s1:true'))
    window.localStorage.setItem(
      'preciosas.favorites',
      JSON.stringify(['resto'])
    )
    // simula logout: o SessionProvider real só muda por setStatus; usa o consumidor
    const { useSession } = await import('../account/SessionProvider')
    function Out() {
      const { setStatus } = useSession()
      return (
        <button type="button" onClick={() => setStatus('anonymous')}>
          sair
        </button>
      )
    }
    rerender(
      <SessionProvider>
        <FavoritesProvider>
          <Probe />
          <Out />
        </FavoritesProvider>
      </SessionProvider>
    )
    await waitFor(() => expect(out()).toContain('server:s1'))
    act(() => screen.getByText('sair').click())
    await waitFor(() => expect(out()).toBe('local::true'))
    expect(window.localStorage.getItem('preciosas.favorites')).toBeNull()
  })

  describe('limite de 100', () => {
    const full = Array.from({ length: 100 }, (_, i) => `p${i}`)

    it('anônima: o 101º não é salvo e limitReached sobe; dismiss limpa', async () => {
      window.localStorage.setItem('preciosas.favorites', JSON.stringify(full))
      renderAll()
      await waitFor(() => expect(out()).toMatch(/true$/))
      act(() => ctx.toggle('novo'))
      expect(ctx.slugs).toEqual(full)
      expect(ctx.limitReached).toBe(true)
      act(() => ctx.dismissLimit())
      expect(ctx.limitReached).toBe(false)
    })

    it('logada: 409 FAVORITES_LIMIT desfaz e sobe limitReached', async () => {
      api.checkSession.mockResolvedValue(true)
      api.mergeMyFavorites.mockResolvedValue(ok({ slugs: full.slice(0, 99) }))
      api.addMyFavorite.mockResolvedValue({
        ...fail(409),
        error: 'FAVORITES_LIMIT'
      })
      renderAll()
      await waitFor(() => expect(out()).toMatch(/^server:.*true$/))
      act(() => ctx.toggle('novo'))
      await waitFor(() => expect(ctx.limitReached).toBe(true))
      expect(ctx.slugs).not.toContain('novo')
    })
  })
})

describe('FavoritesProvider applyRenamed', () => {
  it('anônima: troca o slug antigo pelo novo no estado e no localStorage', async () => {
    window.localStorage.setItem(
      'preciosas.favorites',
      JSON.stringify(['a', 'old', 'new2'])
    )
    renderAll()
    await waitFor(() => expect(out()).toContain(':true'))
    act(() => ctx.applyRenamed({ old: 'new' }))
    expect(out()).toBe('local:a,new,new2:true')
    expect(ctx.isFavorite('new')).toBe(true)
    expect(
      JSON.parse(window.localStorage.getItem('preciosas.favorites') ?? '')
    ).toEqual(['a', 'new', 'new2'])
  })

  it('anônima: não duplica quando o novo já existe', async () => {
    window.localStorage.setItem(
      'preciosas.favorites',
      JSON.stringify(['old', 'b', 'new'])
    )
    renderAll()
    await waitFor(() => expect(out()).toContain(':true'))
    act(() => ctx.applyRenamed({ old: 'new' }))
    expect(out()).toBe('local:new,b:true')
  })

  it('logada: ajusta só a exibição, sem chamar o servidor', async () => {
    api.checkSession.mockResolvedValue(true)
    api.mergeMyFavorites.mockResolvedValue(ok({ slugs: ['old', 'z'] }))
    renderAll()
    await waitFor(() => expect(out()).toBe('server:old,z:true'))
    act(() => ctx.applyRenamed({ old: 'new' }))
    expect(out()).toBe('server:new,z:true')
    expect(api.addMyFavorite).not.toHaveBeenCalled()
    expect(api.removeMyFavorite).not.toHaveBeenCalled()
  })
})
