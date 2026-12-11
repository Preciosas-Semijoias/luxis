// @vitest-environment jsdom
import { cleanup, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { RegionStock } from './RegionStock'

const session = vi.hoisted(() => ({ status: 'authenticated' }))
const api = vi.hoisted(() => ({ getRegionStock: vi.fn() }))
vi.mock('../account/SessionProvider', () => ({
  useSession: () => ({ status: session.status, setStatus: () => undefined })
}))
vi.mock('@/lib/account-api', () => api)

beforeEach(() => {
  session.status = 'authenticated'
  api.getRegionStock.mockReset()
})
afterEach(cleanup)

describe('RegionStock', () => {
  it('cliente logada vê só a contagem', async () => {
    api.getRegionStock.mockResolvedValue({ ok: true, data: { units: 3 } })
    renderIntl(<RegionStock slug="anel" />)
    expect(await screen.findByText('3 peças na sua região')).toBeTruthy()
    expect(api.getRegionStock).toHaveBeenCalledWith('anel')
  })

  it('singular', async () => {
    api.getRegionStock.mockResolvedValue({ ok: true, data: { units: 1 } })
    renderIntl(<RegionStock slug="anel" />)
    expect(await screen.findByText('1 peça na sua região')).toBeTruthy()
  })

  it('some quando 0', async () => {
    api.getRegionStock.mockResolvedValue({ ok: true, data: { units: 0 } })
    const { container } = renderIntl(<RegionStock slug="anel" />)
    await waitFor(() => expect(api.getRegionStock).toHaveBeenCalled())
    expect(container.textContent).toBe('')
  })

  it('não consulta nem mostra sem login', () => {
    session.status = 'anonymous'
    const { container } = renderIntl(<RegionStock slug="anel" />)
    expect(api.getRegionStock).not.toHaveBeenCalled()
    expect(container.textContent).toBe('')
  })
})
