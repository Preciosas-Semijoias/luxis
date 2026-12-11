import { describe, expect, it } from 'vitest'
import en from '@/messages/en.json'
import pt from '@/messages/pt.json'
import {
  availableTourSteps,
  clampStep,
  getTourSteps,
  onboardingStorageKey,
  readTourCompleted,
  roleMessageKey,
  TOUR_ROLES,
  tourKeyAction,
  toTourRole,
  writeTourCompleted
} from './tour-steps'

describe('passos do tour', () => {
  it.each(TOUR_ROLES)(
    '%s: começa com boas-vindas e termina com CTA',
    (role) => {
      const steps = getTourSteps(role)
      expect(steps[0].kind).toBe('intro')
      expect(steps.at(-1)?.kind).toBe('outro')
      expect(steps.at(-1)?.href).toBeTruthy()
      for (const step of steps.slice(1, -1)) {
        expect(step.kind).toBe('spot')
        expect(step.target?.[0]).toMatch(/^\[data-tour-id="/)
      }
      expect(new Set(steps.map((s) => s.id)).size).toBe(steps.length)
    }
  )

  it.each(TOUR_ROLES)(
    '%s: todo passo tem título e descrição em pt e en',
    (role) => {
      for (const messages of [pt, en]) {
        const section = (
          messages.Onboarding as unknown as Record<
            string,
            {
              steps: Record<
                string,
                { title: string; description: string; cta?: string }
              >
            }
          >
        )[roleMessageKey[role]]
        for (const step of getTourSteps(role)) {
          const text = section.steps[step.id]
          expect(text?.title, `${role}.${step.id}`).toBeTruthy()
          expect(text?.description, `${role}.${step.id}`).toBeTruthy()
          if (step.kind === 'outro') expect(text.cta).toBeTruthy()
        }
      }
    }
  )

  it('itens do menu apontam para o link da sidebar como reserva', () => {
    const suppliers = getTourSteps('ADMIN').find((s) => s.id === 'suppliers')
    expect(suppliers?.inSidebar).toBe(true)
    expect(suppliers?.target).toEqual([
      '[data-tour-id="nav-suppliers"]',
      '[data-tour="nav-suppliers"]',
      '[data-sidebar="menu-button"][href$="/home/suppliers"]'
    ])
    // Devoluções e transferências entram no mesmo recorte.
    const returns = getTourSteps('RESELLER').find((s) => s.id === 'returns')
    expect(returns?.also).toContain(
      '[data-sidebar="menu-button"][href$="/my-space/transfers"]'
    )
  })

  it('passo opcional sai do tour quando o alvo não existe', () => {
    const steps = getTourSteps('ADMIN')
    const without = availableTourSteps(steps, () => false)
    expect(without.map((s) => s.id)).not.toContain('notifications')
    expect(without).toHaveLength(steps.length - 1)
    const withBell = availableTourSteps(steps, (selectors) =>
      selectors.includes('[data-tour="notifications"]')
    )
    expect(withBell.map((s) => s.id)).toContain('notifications')
  })

  it('sem perfil, sem tour', () => {
    expect(getTourSteps(null)).toEqual([])
    expect(toTourRole('SUPERADMIN')).toBeNull()
    expect(toTourRole('RESELLER')).toBe('RESELLER')
  })

  it('clampStep mantém o índice dentro do tour', () => {
    expect(clampStep(-3, 5)).toBe(0)
    expect(clampStep(9, 5)).toBe(4)
    expect(clampStep(2, 5)).toBe(2)
    expect(clampStep(Number.NaN, 5)).toBe(0)
    expect(clampStep(3, 0)).toBe(0)
  })

  it('teclado: setas navegam, Esc pula, o resto é ignorado', () => {
    expect(tourKeyAction('ArrowRight')).toBe('next')
    expect(tourKeyAction('ArrowLeft')).toBe('previous')
    expect(tourKeyAction('Escape')).toBe('skip')
    expect(tourKeyAction('Enter')).toBeNull()
  })
})

describe('persistência por perfil', () => {
  it('grava, lê e limpa a chave do perfil', () => {
    const store = new Map<string, string>()
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k)
    }
    expect(onboardingStorageKey('ADMIN')).toBe(
      'preciosas-onboarding-complete:ADMIN'
    )
    expect(readTourCompleted('ADMIN', storage)).toBe(false)
    writeTourCompleted('ADMIN', true, storage)
    expect(store.get('preciosas-onboarding-complete:ADMIN')).toBe('true')
    expect(readTourCompleted('ADMIN', storage)).toBe(true)
    expect(readTourCompleted('RESELLER', storage)).toBe(false)
    writeTourCompleted('ADMIN', false, storage)
    expect(readTourCompleted('ADMIN', storage)).toBe(false)
  })

  it('localStorage indisponível não quebra', () => {
    const broken = {
      getItem: () => {
        throw new Error('blocked')
      },
      setItem: () => {
        throw new Error('blocked')
      },
      removeItem: () => {
        throw new Error('blocked')
      }
    }
    expect(readTourCompleted('ADMIN', broken)).toBe(false)
    expect(() => writeTourCompleted('ADMIN', true, broken)).not.toThrow()
  })
})
