import { useState } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import { describe, expect, it } from 'vitest'
import pt from '@/messages/pt.json'
import { CodeField, MODEL_CODE } from './code-field'

const owners = [{ id: 'm1', name: 'Anel Lua', code: 'LUA' }]

function Harness({ initial = null }: { initial?: string | null }) {
  const [value, setValue] = useState<string | null>(initial)
  return (
    <NextIntlClientProvider locale="pt" messages={pt as never}>
      <CodeField
        value={value}
        onChange={setValue}
        suggestion="LUNA"
        size={MODEL_CODE}
        owners={owners}
        example={(code) => `ANEI-${code}-001`}
      />
    </NextIntlClientProvider>
  )
}
const input = () => screen.getByLabelText('Sigla')
const type = (value: string) => fireEvent.change(input(), { target: { value } })

describe('CodeField', () => {
  it('começa na sugestão e mostra como fica a tag', () => {
    render(<Harness />)
    expect(input()).toHaveValue('LUNA')
    expect(screen.getByText(/ANEI-LUNA-001/)).toBeInTheDocument()
  })

  it('aceita a que a pessoa quiser, em maiúsculas e sem símbolos', () => {
    render(<Harness />)
    type('é-pr')
    expect(input()).toHaveValue('EPR')
    expect(screen.getByText(/ANEI-EPR-001/)).toBeInTheDocument()
  })

  it('repetida diz de quem é e troca pela livre com um clique', () => {
    render(<Harness initial="LUA" />)
    expect(
      screen.getByText(/A sigla LUA já é de "Anel Lua"\./)
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: 'Usar LUNA' }))
    expect(input()).toHaveValue('LUNA')
    expect(screen.queryByRole('button')).toBeNull()
  })

  it('pode ser apagada para digitar outra; vazia volta à sugestão ao sair', () => {
    render(<Harness />)
    type('')
    expect(input()).toHaveValue('')
    fireEvent.blur(input())
    expect(input()).toHaveValue('LUNA')
  })

  it('curta demais é explicada', () => {
    render(<Harness initial="L" />)
    expect(screen.getByText(/Use de 2 a 5 letras/)).toBeInTheDocument()
  })
})
