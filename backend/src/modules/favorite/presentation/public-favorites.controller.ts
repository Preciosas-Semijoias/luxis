import {
  Body,
  Controller,
  Delete,
  HttpCode,
  HttpException,
  HttpStatus,
  Param,
  Put,
  Req,
  Res
} from '@nestjs/common'
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { Throttle } from '@nestjs/throttler'
import { FastifyReply, FastifyRequest } from 'fastify'
import { AnonymousFavoriteDto } from '@/modules/favorite/application/dtos/favorite.dto'
import { AnonymousFavoriteLimiter } from '@/modules/favorite/application/services/anonymous-favorite-limiter'
import { SetAnonymousFavoriteUseCase } from '@/modules/favorite/application/use-cases/set-anonymous-favorite.use-case'
import { SlugParamPipe } from '@/modules/favorite/presentation/slug-param.pipe'
import { Public } from '@/shared/infra/auth/decorators/public.decorator'
import { ClientIpService } from '@/shared/infra/http/client-ip.service'

/**
 * Contador de interesse da visitante anônima (sem cookie, sem IP gravado).
 * Sempre 204 para peça desconhecida (sem enumeração) e para o teto de 100 por
 * visitante. Throttle por IP: 30/min e 300/dia (anti-inflar o contador).
 */
@ApiTags('public')
@Public()
@Throttle({ default: { limit: 30, ttl: 60_000 } })
@Controller('public/v1/catalog/:slug/anonymous-favorite')
export class PublicFavoritesController {
  constructor(
    private readonly setAnonymous: SetAnonymousFavoriteUseCase,
    private readonly limiter: AnonymousFavoriteLimiter,
    private readonly clientIp: ClientIpService
  ) {}

  @ApiOperation({
    summary: 'Conta o favorito de um aparelho anônimo',
    operationId: 'addAnonymousFavorite'
  })
  @ApiResponse({ status: 204, description: 'Registrado (ou ignorado).' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas.' })
  @HttpCode(204)
  @Put()
  async add(
    @Param('slug', SlugParamPipe) slug: string,
    @Body() dto: AnonymousFavoriteDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    this.enforce(req, reply)
    await this.setAnonymous.execute(slug, dto.visitorId, true)
  }

  @ApiOperation({
    summary: 'Tira o favorito de um aparelho anônimo',
    operationId: 'removeAnonymousFavorite'
  })
  @ApiResponse({ status: 204, description: 'Removido (ou não estava).' })
  @ApiResponse({ status: 429, description: 'Muitas tentativas.' })
  @HttpCode(204)
  @Delete()
  async remove(
    @Param('slug', SlugParamPipe) slug: string,
    @Body() dto: AnonymousFavoriteDto,
    @Req() req: FastifyRequest,
    @Res({ passthrough: true }) reply: FastifyReply
  ): Promise<void> {
    this.enforce(req, reply)
    await this.setAnonymous.execute(slug, dto.visitorId, false)
  }

  private enforce(req: FastifyRequest, reply: FastifyReply) {
    const result = this.limiter.consume(this.clientIp.resolve(req))
    if (result.allowed) return
    reply.header('Retry-After', String(result.retryAfterSec))
    throw new HttpException(
      'Muitas tentativas. Tente novamente mais tarde.',
      HttpStatus.TOO_MANY_REQUESTS
    )
  }
}
