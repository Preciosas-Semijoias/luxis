// @vitest-environment jsdom
import { act, cleanup, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderIntl } from '../test-utils'
import { PromoTimer } from './PromoTimer'

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-12-06T12:00:00Z'))
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('PromoTimer', () => {
  it('mostra a contagem e some ao zerar', () => {
    renderIntl(<PromoTimer endsAt="2026-12-06T12:02:00Z" />)
    expect(screen.getByText(/Termina em 2 min/)).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(61_000)
    })
    expect(screen.getByText(/Termina em 59 s/)).toBeTruthy()
    act(() => {
      vi.advanceTimersByTime(60_000)
    })
    expect(screen.queryByText(/Termina em/)).toBeNull()
  })

  it('avisa quando zera', () => {
    const onExpire = vi.fn()
    renderIntl(<PromoTimer endsAt="2026-12-06T12:00:05Z" onExpire={onExpire} />)
    act(() => {
      vi.advanceTimersByTime(6_000)
    })
    expect(onExpire).toHaveBeenCalled()
  })

  it('dias e horas quando falta muito', () => {
    renderIntl(<PromoTimer endsAt="2026-12-08T15:00:00Z" />)
    expect(screen.getByText(/Termina em 2 d 3 h/)).toBeTruthy()
  })
})
