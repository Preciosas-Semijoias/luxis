import { BadRequestException } from '@nestjs/common'
import { Slug } from '@/modules/product-model/domain/value-objects/slug.vo'
import { generateUniqueSlug } from '@/modules/product-model/domain/services/generate-unique-slug'

describe('Slug', () => {
  it('remove acentos, põe em minúsculas e troca espaços por hífen', () => {
    expect(Slug.fromText('Anel Coração de Ouro').getValue()).toBe(
      'anel-coracao-de-ouro'
    )
  })

  it('descarta símbolos e colapsa hífens duplicados e das pontas', () => {
    expect(Slug.fromText('  --Brinco   &  Pérola!! (P)--  ').getValue()).toBe(
      'brinco-perola-p'
    )
  })

  it('limita a 80 caracteres sem hífen na ponta', () => {
    const slug = Slug.fromText(`${'a'.repeat(79)} bbbb`).getValue()
    expect(slug.length).toBeLessThanOrEqual(80)
    expect(slug.endsWith('-')).toBe(false)
  })

  it('usa um valor padrão quando o texto não tem caractere aproveitável', () => {
    expect(Slug.fromText('!!!').getValue()).toBe('modelo')
  })

  it('o construtor rejeita valor fora do padrão', () => {
    const invalidos = [
      '',
      'Anel',
      'a--b',
      '-a',
      'a-',
      'a b',
      'ação',
      'a'.repeat(81)
    ]
    for (const bad of invalidos)
      expect(() => new Slug(bad)).toThrow(BadRequestException)
    expect(new Slug('anel-2').getValue()).toBe('anel-2')
  })

  it('o sufixo respeita o limite de 80 caracteres', () => {
    const slug = new Slug('a'.repeat(80)).withSuffix(12).getValue()
    expect(slug.length).toBeLessThanOrEqual(80)
    expect(slug.endsWith('-12')).toBe(true)
  })

  it('serializa como texto simples', () => {
    expect(JSON.stringify({ s: new Slug('anel') })).toBe('{"s":"anel"}')
  })
})

describe('generateUniqueSlug', () => {
  const repoWith = (taken: string[]) => ({
    existsBySlug: jest.fn(async (s: string) => taken.includes(s))
  })

  it('devolve o slug-base quando livre', async () => {
    const slug = await generateUniqueSlug(
      'Anel Solitário',
      repoWith([]) as never
    )
    expect(slug.getValue()).toBe('anel-solitario')
  })

  it('resolve colisão com sufixo -2, -3...', async () => {
    const repo = repoWith(['anel', 'anel-2'])
    expect((await generateUniqueSlug('Anel', repo as never)).getValue()).toBe(
      'anel-3'
    )
  })

  it('repassa o id a ignorar na consulta', async () => {
    const repo = repoWith([])
    await generateUniqueSlug('Anel', repo as never, 'id-1' as never)
    expect(repo.existsBySlug).toHaveBeenCalledWith('anel', 'id-1')
  })
})
