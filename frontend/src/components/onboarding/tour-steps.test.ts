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

  it('ADMIN apresenta a página Catálogo (previewer, ordem e Fora do site); os outros perfis não', () => {
    const ids = getTourSteps('ADMIN').map((s) => s.id)
    expect(ids).toContain('catalog')
    expect(ids).toContain('catalogOrder')
    // vem depois de devoluções e antes da busca
    expect(ids.indexOf('catalog')).toBeGreaterThan(ids.indexOf('returns'))
    expect(ids.indexOf('catalogOrder')).toBeLessThan(ids.indexOf('search'))
    for (const step of getTourSteps('ADMIN').filter((s) =>
      s.id.startsWith('catalog')
    )) {
      expect(step.inSidebar).toBe(true)
      expect(step.target).toEqual([
        '[data-tour-id="nav-catalog"]',
        '[data-tour="nav-catalog"]',
        '[data-sidebar="menu-button"][href$="/home/catalog"]'
      ])
    }
    for (const role of ['ASSISTANT', 'RESELLER'] as const) {
      expect(getTourSteps(role).map((s) => s.id)).not.toContain('catalog')
    }
  })

  it('o texto do tour explica o previewer, a ordem dos destaques, o Fora do site e a diferença para Modelos', () => {
    const steps = pt.Onboarding.admin.steps as Record<
      string,
      { title: string; description: string }
    >
    expect(steps.catalog.description).toMatch(/celular ou no computador/)
    expect(steps.catalog.description).toMatch(/Modelos/)
    expect(steps.catalogOrder.description).toMatch(/ordem/)
    expect(steps.catalogOrder.description).toMatch(/4 destaques/)
    expect(steps.catalogOrder.description).toMatch(/Fora do site/)
  })

  it('ADMIN apresenta Pedidos, Clientes e Configurações do site pelo item do menu; os outros perfis não têm esses passos', () => {
    const admin = getTourSteps('ADMIN')
    const ids = admin.map((s) => s.id)
    const expected = {
      orders: '/home/orders',
      customers: '/home/customers',
      siteSettings: '/home/site-settings'
    }
    for (const [id, href] of Object.entries(expected)) {
      const step = admin.find((s) => s.id === id)
      expect(step?.kind, id).toBe('spot')
      expect(step?.inSidebar, id).toBe(true)
      expect(step?.target?.at(-1), id).toBe(
        `[data-sidebar="menu-button"][href$="${href}"]`
      )
    }
    expect(ids.indexOf('orders')).toBeGreaterThan(ids.indexOf('returns'))
    expect(ids.indexOf('orders')).toBeLessThan(ids.indexOf('catalog'))
    expect(ids.indexOf('siteSettings')).toBeLessThan(ids.indexOf('search'))
    for (const role of ['ASSISTANT', 'RESELLER'] as const) {
      const other = getTourSteps(role).map((s) => s.id)
      expect(other).not.toContain('orders')
      expect(other).not.toContain('siteSettings')
    }
    expect(getTourSteps('ASSISTANT').map((s) => s.id)).not.toContain(
      'customers'
    )
  })

  it('o texto do tour de Pedidos explica a expiração em 14 dias', () => {
    const steps = pt.Onboarding.admin.steps as Record<
      string,
      { title: string; description: string }
    >
    expect(steps.orders.description).toMatch(/14 dias/)
    expect(steps.orders.description).toMatch(/Expirado/)
    expect(steps.siteSettings.description).toMatch(/WhatsApp/)
    expect(steps.customers.description).toMatch(/consulta/)
  })

  it('Qualidade: ADMIN e ASSISTANT têm o passo (item do menu); a revendedora não', () => {
    for (const role of ['ADMIN', 'ASSISTANT'] as const) {
      const step = getTourSteps(role).find((s) => s.id === 'quality')
      expect(step?.kind, role).toBe('spot')
      expect(step?.inSidebar, role).toBe(true)
      expect(step?.target, role).toEqual([
        '[data-tour-id="nav-quality"]',
        '[data-tour="nav-quality"]',
        '[data-sidebar="menu-button"][href$="/home/quality"]'
      ])
    }
    const admin = getTourSteps('ADMIN').map((s) => s.id)
    expect(admin.indexOf('quality')).toBeGreaterThan(admin.indexOf('batches'))
    expect(admin.indexOf('quality')).toBeLessThan(admin.indexOf('shipments'))
    const assistant = getTourSteps('ASSISTANT').map((s) => s.id)
    expect(assistant.indexOf('quality')).toBeLessThan(
      assistant.indexOf('shipments')
    )
    expect(getTourSteps('RESELLER').map((s) => s.id)).not.toContain('quality')
  })

  it('ADMIN apresenta Promoções pelo item do menu, depois do Catálogo; os outros perfis não', () => {
    const admin = getTourSteps('ADMIN')
    const ids = admin.map((s) => s.id)
    const step = admin.find((s) => s.id === 'promotions')
    expect(step?.kind).toBe('spot')
    expect(step?.inSidebar).toBe(true)
    expect(step?.target?.at(-1)).toBe(
      '[data-sidebar="menu-button"][href$="/home/promotions"]'
    )
    expect(ids.indexOf('promotions')).toBeGreaterThan(
      ids.indexOf('catalogOrder')
    )
    expect(ids.indexOf('promotions')).toBeLessThan(ids.indexOf('search'))
    for (const role of ['ASSISTANT', 'RESELLER'] as const) {
      expect(getTourSteps(role).map((s) => s.id)).not.toContain('promotions')
    }
    for (const lang of [pt, en]) {
      const text = (
        lang.Onboarding.admin.steps as Record<string, { description: string }>
      ).promotions.description
      expect(text).toBeTruthy()
    }
  })

  it('ADMIN apresenta Campanhas pelo item do menu, logo depois de Promoções; os outros perfis não', () => {
    const admin = getTourSteps('ADMIN')
    const ids = admin.map((s) => s.id)
    const step = admin.find((s) => s.id === 'campaigns')
    expect(step?.kind).toBe('spot')
    expect(step?.inSidebar).toBe(true)
    expect(step?.target?.at(-1)).toBe(
      '[data-sidebar="menu-button"][href$="/home/campaigns"]'
    )
    expect(ids.indexOf('campaigns')).toBe(ids.indexOf('promotions') + 1)
    for (const role of ['ASSISTANT', 'RESELLER'] as const) {
      expect(getTourSteps(role).map((s) => s.id)).not.toContain('campaigns')
    }
    for (const lang of [pt, en]) {
      const text = (
        lang.Onboarding.admin.steps as Record<string, { description: string }>
      ).campaigns.description
      expect(text).toBeTruthy()
    }
  })

  it('número de passos por perfil (muda de propósito quando o tour muda)', () => {
    expect(getTourSteps('ADMIN')).toHaveLength(19)
    expect(getTourSteps('ASSISTANT')).toHaveLength(10)
    expect(getTourSteps('RESELLER')).toHaveLength(10)
  })

  it('o texto do tour de Qualidade explica reserva, remessa, desfechos e custo (pt e en)', () => {
    for (const role of ['admin', 'assistant'] as const) {
      const step = (
        pt.Onboarding[role].steps as Record<string, { description: string }>
      ).quality
      expect(step.description).toMatch(/reserva/)
      expect(step.description).toMatch(/remessa/)
      expect(step.description).toMatch(/fornecedor/)
      expect(step.description).toMatch(/custo/)
      const english = (
        en.Onboarding[role].steps as Record<string, { description: string }>
      ).quality
      expect(english.description).toMatch(/reserv/i)
      expect(english.description).toMatch(/cost/i)
    }
  })

  it('Combinado e conferência: ADMIN (Lotes) e ASSISTANT (Modelos) têm o passo; a revendedora não', () => {
    const admin = getTourSteps('ADMIN')
    const assistant = getTourSteps('ASSISTANT')
    expect(admin.find((s) => s.id === 'conference')?.target?.at(-1)).toBe(
      '[data-sidebar="menu-button"][href$="/home/batches"]'
    )
    expect(assistant.find((s) => s.id === 'conference')?.target?.at(-1)).toBe(
      '[data-sidebar="menu-button"][href$="/home/models"]'
    )
    const ids = admin.map((s) => s.id)
    expect(ids.indexOf('conference')).toBeGreaterThan(ids.indexOf('quality'))
    expect(ids.indexOf('conference')).toBeLessThan(ids.indexOf('shipments'))
    expect(getTourSteps('RESELLER').map((s) => s.id)).not.toContain(
      'conference'
    )
  })

  it('o texto do tour de conferência explica combinado, laudo, fora do combinado e comparação (pt e en)', () => {
    const adminPt = (
      pt.Onboarding.admin.steps as Record<string, { description: string }>
    ).conference.description
    expect(adminPt).toMatch(/combinado/)
    expect(adminPt).toMatch(/laudo/)
    expect(adminPt).toMatch(/Fora do combinado/)
    expect(adminPt).toMatch(/compare fornecedores/)
    const assistantPt = (
      pt.Onboarding.assistant.steps as Record<string, { description: string }>
    ).conference.description
    expect(assistantPt).toMatch(/tolerância/)
    const adminEn = (
      en.Onboarding.admin.steps as Record<string, { description: string }>
    ).conference.description
    expect(adminEn).toMatch(/agreement/)
    expect(adminEn).toMatch(/Out of agreement/)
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
