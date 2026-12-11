import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import {
  buildSiteSettingsSchema,
  SiteSettingsFormView
} from './site-settings-form'

vi.mock('next-intl', () => ({
  useLocale: () => 'pt',
  useTranslations: () => (key: string) => key
}))

const messages = {
  adminWhatsapp: 'whatsapp-invalido',
  instagramUrl: 'instagram-invalido',
  businessName: 'nome-invalido',
  radiusKm: 'raio-invalido',
  tieBandKm: 'faixa-invalida'
}

const labels = {
  adminWhatsapp: 'WhatsApp',
  adminWhatsappHint: 'dica',
  adminWhatsappPlaceholder: '5511987654321',
  instagramUrl: 'Instagram',
  instagramUrlHint: 'dica',
  businessName: 'Nome',
  businessNameHint: 'dica',
  radiusKm: 'Raio',
  radiusKmHint: 'dica raio',
  tieBandKm: 'Faixa',
  tieBandKmHint: 'dica faixa',
  ordersTitle: 'Pedidos',
  placeholderWarning: 'Este número é provisório',
  save: 'Salvar',
  saving: 'Salvando'
}

const initial = {
  adminWhatsapp: '5500000000000',
  instagramUrl: 'https://www.instagram.com/preciosastt_semijoias/',
  businessName: 'Preciosas Semijoias',
  radiusKm: '50',
  tieBandKm: '5'
}

describe('schema das configurações do site', () => {
  const schema = buildSiteSettingsSchema(messages)
  const parse = (over: Partial<typeof initial>) =>
    schema.safeParse({ ...initial, ...over })

  it.each(['0', '501', '', 'abc', '1.5', '-3'])('rejeita raio %j', (v) => {
    expect(parse({ radiusKm: v }).success).toBe(false)
  })

  it.each(['51', '', 'x', '2.5', '-1'])('rejeita faixa %j', (v) => {
    expect(parse({ tieBandKm: v }).success).toBe(false)
  })

  it('aceita os limites 1 e 500 (raio) e 0 e 50 (faixa)', () => {
    expect(parse({ radiusKm: '1', tieBandKm: '50' }).success).toBe(true)
    expect(parse({ radiusKm: '500', tieBandKm: '0' }).success).toBe(true)
  })

  it('aceita WhatsApp com 12 ou 13 dígitos', () => {
    expect(parse({ adminWhatsapp: '5511987654321' }).success).toBe(true)
    expect(parse({ adminWhatsapp: '551187654321' }).success).toBe(true)
  })

  it.each(['11987654321', '55119876543210', '+5511987654321', 'abc', ''])(
    'rejeita WhatsApp %j',
    (value) => {
      expect(parse({ adminWhatsapp: value }).success).toBe(false)
    }
  )

  it('rejeita Instagram fora do instagram.com ou sem https', () => {
    expect(parse({ instagramUrl: 'http://instagram.com/x' }).success).toBe(
      false
    )
    expect(parse({ instagramUrl: 'https://exemplo.com/x' }).success).toBe(false)
    expect(parse({ instagramUrl: 'https://instagram.com/x' }).success).toBe(
      true
    )
  })

  it('exige nome de 2 a 80 caracteres', () => {
    expect(parse({ businessName: 'A' }).success).toBe(false)
    expect(parse({ businessName: 'x'.repeat(81) }).success).toBe(false)
  })
})

describe('formulário de configurações do site', () => {
  it('bloqueia o envio e mostra o erro quando o WhatsApp é inválido', async () => {
    const onSubmit = vi.fn()
    render(
      <SiteSettingsFormView
        initial={initial}
        messages={messages}
        labels={labels}
        onSubmit={onSubmit}
      />
    )
    fireEvent.change(screen.getByLabelText(/WhatsApp/), {
      target: { value: '11987654321' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('whatsapp-invalido')).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('só aceita dígitos no campo de WhatsApp', () => {
    render(
      <SiteSettingsFormView
        initial={initial}
        messages={messages}
        labels={labels}
        onSubmit={vi.fn()}
      />
    )
    const input = screen.getByLabelText(/WhatsApp/) as HTMLInputElement
    fireEvent.change(input, { target: { value: '+55 (11) 98765-4321' } })
    expect(input.value).toBe('5511987654321')
  })

  it('envia os valores quando tudo é válido', async () => {
    const onSubmit = vi.fn()
    render(
      <SiteSettingsFormView
        initial={initial}
        messages={messages}
        labels={labels}
        onSubmit={onSubmit}
      />
    )
    fireEvent.change(screen.getByLabelText(/WhatsApp/), {
      target: { value: '5511987654321' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1))
    expect(onSubmit.mock.calls[0][0]).toEqual({
      ...initial,
      adminWhatsapp: '5511987654321',
      radiusKm: 50,
      tieBandKm: 5
    })
  })

  it('mostra o bloco Pedidos com raio e faixa e valida o raio', async () => {
    const onSubmit = vi.fn()
    render(
      <SiteSettingsFormView
        initial={initial}
        messages={messages}
        labels={labels}
        onSubmit={onSubmit}
      />
    )
    expect(screen.getByText('Pedidos')).toBeTruthy()
    expect((screen.getByLabelText(/Raio/) as HTMLInputElement).value).toBe('50')
    fireEvent.change(screen.getByLabelText(/Raio/), {
      target: { value: '900' }
    })
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    expect(await screen.findByText('raio-invalido')).toBeTruthy()
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('avisa quando o WhatsApp ainda é o placeholder', () => {
    render(
      <SiteSettingsFormView
        initial={initial}
        messages={messages}
        labels={labels}
        onSubmit={vi.fn()}
      />
    )
    expect(screen.getByText('Este número é provisório')).toBeTruthy()
  })

  it('não avisa quando o WhatsApp é um número real', () => {
    render(
      <SiteSettingsFormView
        initial={{ ...initial, adminWhatsapp: '5511987654321' }}
        messages={messages}
        labels={labels}
        onSubmit={vi.fn()}
      />
    )
    expect(screen.queryByText('Este número é provisório')).toBeNull()
  })
})
