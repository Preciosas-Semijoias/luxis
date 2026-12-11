// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import { DetailStats } from './detail-panel'

afterEach(cleanup)

describe('DetailStats', () => {
  it('o valor quebra de linha em vez de cortar com reticências ("Em monta...")', () => {
    render(
      <DetailStats
        items={[
          { label: 'Situação', value: 'Em montagem' },
          { label: 'Peças', value: '2' }
        ]}
      />
    )
    const value = screen.getByText('Em montagem')
    expect(value.className).not.toMatch(/\btruncate\b/)
    expect(value.className).toMatch(/wrap-break-word/)
  })
})
