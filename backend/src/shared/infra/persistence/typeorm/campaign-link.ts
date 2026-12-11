import { ConflictException } from '@nestjs/common'
import type { EntityManager } from 'typeorm'

/**
 * Oferta (promoção ou regra de carrinho) ligada a uma campanha fica dentro da
 * janela dela. Roda na transação da gravação, com `FOR SHARE` na campanha:
 * encurtar/estender a campanha (que a trava para escrita) não corre junto.
 * Campanha inexistente = 400; fora da janela = 409 `OFFER_OUTSIDE_CAMPAIGN_WINDOW`.
 */
export async function assertOfferInsideCampaign(
  em: EntityManager,
  campaignId: string,
  startsAt: Date,
  endsAt: Date
): Promise<void> {
  const rows: { starts_at: Date; ends_at: Date }[] = await em.query(
    `SELECT starts_at, ends_at FROM campaigns WHERE id = $1 FOR SHARE`,
    [campaignId]
  )
  if (rows.length === 0) {
    throw new ConflictException({
      statusCode: 409,
      code: 'CAMPAIGN_NOT_FOUND',
      message: 'A campanha informada não existe.'
    })
  }
  const { starts_at, ends_at } = rows[0]
  if (
    startsAt.getTime() < starts_at.getTime() ||
    endsAt.getTime() > ends_at.getTime()
  ) {
    throw new ConflictException({
      statusCode: 409,
      code: 'OFFER_OUTSIDE_CAMPAIGN_WINDOW',
      message:
        'As datas da oferta precisam ficar dentro da janela da campanha.',
      campaignStartsAt: starts_at,
      campaignEndsAt: ends_at
    })
  }
}
