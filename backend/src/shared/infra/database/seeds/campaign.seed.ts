/**
 * Campanha de EXEMPLO para desenvolvimento (projeto 3).
 *
 * Agendada para depois do fim do ano seguinte (1–26 de dezembro de
 * "ano atual + 2", UTC), em modo TEXT e sem imagens: aparece na página
 * Campanhas como "Agendada" e não muda o site hoje.
 *
 * Idempotente: não grava se o slug já existe nem se a janela cruza a de outra
 * campanha ativa (não arquivada).
 */
import { randomUUID } from 'crypto'
import { DataSource } from 'typeorm'

export function buildCampaignSample(now: Date = new Date()) {
  const year = now.getUTCFullYear() + 2
  return {
    name: 'Natal de exemplo',
    slug: 'natal-de-exemplo',
    startsAt: new Date(Date.UTC(year, 11, 1, 3, 0, 0)),
    endsAt: new Date(Date.UTC(year, 11, 26, 3, 0, 0)),
    palette: 'vinho',
    headerMode: 'TEXT' as const,
    title: 'Natal brilhante',
    subtitle: 'Peças para presentear quem você ama'
  }
}

export async function seedCampaign(
  ds: DataSource,
  now: Date = new Date()
): Promise<{ created: boolean; skipped?: string }> {
  const admins: { id: string }[] = await ds.query(
    `SELECT id FROM users WHERE role = 'ADMIN' ORDER BY email LIMIT 1`
  )
  if (admins.length === 0) {
    return { created: false, skipped: 'campanha: sem administradora' }
  }
  const s = buildCampaignSample(now)

  const existing: { id: string }[] = await ds.query(
    `SELECT id FROM campaigns WHERE slug = $1`,
    [s.slug]
  )
  if (existing.length > 0) {
    return { created: false, skipped: 'campanha de exemplo já existe' }
  }
  const overlap: { id: string }[] = await ds.query(
    `SELECT id FROM campaigns
      WHERE archived_at IS NULL AND starts_at < $2 AND ends_at > $1 LIMIT 1`,
    [s.startsAt, s.endsAt]
  )
  if (overlap.length > 0) {
    return { created: false, skipped: 'campanha: janela cruza outra campanha' }
  }

  await ds.query(
    `INSERT INTO campaigns
       (id, name, slug, starts_at, ends_at, palette, header_mode, title, subtitle, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [
      randomUUID(),
      s.name,
      s.slug,
      s.startsAt,
      s.endsAt,
      s.palette,
      s.headerMode,
      s.title,
      s.subtitle,
      admins[0].id
    ]
  )
  return { created: true }
}
