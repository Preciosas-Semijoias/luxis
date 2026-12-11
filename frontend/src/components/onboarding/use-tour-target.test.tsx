import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it } from 'vitest'
import { SidebarProvider } from '@/components/ui/sidebar'
import { useSidebarGroups } from '@/stores/use-sidebar-groups'
import type { TourStep } from './tour-steps'
import { useTourTarget } from './use-tour-target'

const wrapper = ({ children }: { children: ReactNode }) => (
  <SidebarProvider>{children}</SidebarProvider>
)

const menuStep: TourStep = {
  id: 'sales',
  kind: 'spot',
  inSidebar: true,
  target: ['[data-tour-id="nav-sales"]']
} as TourStep
const bodyStep: TourStep = {
  id: 'search',
  kind: 'spot',
  target: ['[data-tour-id="search"]']
} as TourStep

beforeEach(() => {
  useSidebarGroups.setState({ closed: {}, forceOpen: false })
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {}
    })
  })
})

describe('useTourTarget × grupos do menu', () => {
  it('passo no menu força os grupos abertos e devolve ao sair', () => {
    useSidebarGroups.setState({ closed: { 'admin:resellers': true } })
    const { rerender, unmount } = renderHook(
      ({ step }) => useTourTarget(step, true, 0),
      { wrapper, initialProps: { step: menuStep } }
    )
    expect(useSidebarGroups.getState().forceOpen).toBe(true)
    rerender({ step: bodyStep })
    expect(useSidebarGroups.getState().forceOpen).toBe(false)
    rerender({ step: menuStep })
    expect(useSidebarGroups.getState().forceOpen).toBe(true)
    unmount()
    expect(useSidebarGroups.getState().forceOpen).toBe(false)
    // a escolha da usuária não foi mexida
    expect(useSidebarGroups.getState().closed['admin:resellers']).toBe(true)
  })

  it('tour inativo não força nada', () => {
    renderHook(() => useTourTarget(menuStep, false, 0), { wrapper })
    expect(useSidebarGroups.getState().forceOpen).toBe(false)
  })
})
