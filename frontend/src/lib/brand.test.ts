import { expect, it } from 'vitest'
import { brandOf } from '@/lib/brand'

it('cada marca traz as próprias cores e o próprio símbolo', () => {
  expect(brandOf('Preciosas Semijoias')).toMatchObject({
    accent: '#3c7170',
    logo: '/favicon-preciosas.png'
  })
  expect(brandOf('Outra')).toMatchObject({ accent: '#8a0a96', logo: null })
})
