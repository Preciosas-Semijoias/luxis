import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { customerOrigin } from '@/lib/customer-status'
import { CustomerStatusChip } from './customer-status-chip'

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => `rotulo:${key}`
}))

describe('chip de status da cliente', () => {
  it.each(['LEGACY', 'PENDING_PROFILE', 'ACTIVE', 'DELETED'] as const)(
    'mostra o rótulo de %s',
    (status) => {
      render(<CustomerStatusChip status={status} />)
      expect(screen.getByText(`rotulo:${status}`)).toBeTruthy()
    }
  )
})

describe('origem da cliente', () => {
  it('antiga é cadastro manual, sem conta no site', () => {
    expect(customerOrigin('LEGACY')).toBe('manual')
  })
  it.each(['PENDING_PROFILE', 'ACTIVE', 'DELETED'] as const)(
    '%s veio do site',
    (status) => {
      expect(customerOrigin(status)).toBe('site')
    }
  )
  it('sem status (revendedora) não afirma nada', () => {
    expect(customerOrigin(undefined)).toBeUndefined()
  })
})
