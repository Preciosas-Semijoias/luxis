import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { CONSENT_VERSION, consentPlainLabel, consentTexts } from './consent'
import { DRAFT_NOTICE, PENDING, pendingMarkers } from './pending'
import { privacySections } from './privacy'
import { termsSections } from './terms'

const texto = (sections: typeof privacySections) =>
  sections.flatMap((s) => [s.title, ...s.body]).join('\n')

describe('textos legais (rascunho, H4)', () => {
  it.each([
    ['privacidade', privacySections],
    ['termos', termsSections]
  ])(
    '%s abre com o aviso de rascunho e nao vira aconselhamento',
    (_, sections) => {
      expect(sections[0].body[0]).toContain(DRAFT_NOTICE)
      expect(DRAFT_NOTICE).toContain('não constitui aconselhamento jurídico')
      for (const s of sections) {
        expect(s.title.length).toBeGreaterThan(0)
        expect(s.body.length).toBeGreaterThan(0)
      }
    }
  )

  it('todo marcador [A PREENCHER] usado esta em PENDING e em PLACEHOLDERS.md', () => {
    const md = readFileSync(join(process.cwd(), 'PLACEHOLDERS.md'), 'utf8')
    const validos = new Set<string>(Object.values(PENDING))
    const usados = [
      ...pendingMarkers(texto(privacySections)),
      ...pendingMarkers(texto(termsSections))
    ]
    expect(usados.length).toBeGreaterThan(0)
    for (const m of usados) expect(validos.has(m), m).toBe(true)
    for (const m of validos) expect(md, `PLACEHOLDERS.md sem ${m}`).toContain(m)
  })

  it('a politica cobre os temas exigidos e os prazos reais do codigo', () => {
    const t = texto(privacySections)
    for (const tema of [
      'Quem somos',
      'Que dados coletamos',
      'base legal',
      'Com quem compartilhamos',
      'Cookies',
      'Por quanto tempo',
      'direitos',
      'proteg',
      'Crianças',
      'Mudanças',
      'Encarregado'
    ]) {
      expect(t, tema).toContain(tema)
    }
    expect(t).toContain('7 dias')
    expect(t).toContain('24 meses')
    expect(t).toContain('preciosas_session')
    expect(t).toContain('preciosas_refresh')
  })

  it('os termos deixam claro que o site nao vende', () => {
    const t = texto(termsSections)
    expect(t).toContain('não vende')
    expect(t).toContain('WhatsApp')
    expect(t).toContain('Lei e foro')
  })
})

describe('textos de consentimento', () => {
  it('tem versao e nada vem pre-marcado', () => {
    expect(CONSENT_VERSION).toBe('2026-12-rascunho')
    for (const c of Object.values(consentTexts)) {
      expect(c.version).toBe(CONSENT_VERSION)
      expect(c.defaultChecked).toBe(false)
    }
  })

  it('termos obrigatorio, novidades opcional', () => {
    expect(consentTexts.terms.required).toBe(true)
    expect(consentTexts.terms.field).toBe('acceptTerms')
    expect(consentTexts.marketing.required).toBe(false)
    expect(consentTexts.marketing.field).toBe('marketingConsent')
    expect(consentPlainLabel(consentTexts.terms)).toBe(
      'Li e aceito os Termos de uso e a Política de privacidade.'
    )
  })
})
