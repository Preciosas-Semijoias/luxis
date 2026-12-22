import { brandAccent } from '@/shared/config/brand'

describe('brandAccent', () => {
  it('cada marca sai com a própria cor nos e-mails', () => {
    expect(brandAccent('Preciosas Semijoias')).toBe('#3c7170')
    expect(brandAccent('Outra')).toBe('#a21caf')
  })
})
