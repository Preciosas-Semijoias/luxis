import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards
} from '@nestjs/common'
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags
} from '@nestjs/swagger'
import type { UUID } from 'crypto'
import {
  CampaignDraftDto,
  CampaignDto,
  CampaignPageDto,
  CampaignPageQueryDto,
  CampaignWindowPreviewDto,
  CreateCampaignDto,
  PaletteDto,
  UpdateCampaignDto,
  WindowPreviewDto
} from '@/modules/campaign/application/dtos/campaign.dto'
import {
  CreateImageUploadUrlDto,
  ImageUploadUrlResponseDto
} from '@/modules/product-model/application/dtos/catalog-publishing.dto'
import { ArchiveCampaignUseCase } from '@/modules/campaign/application/use-cases/archive-campaign.use-case'
import { CreateCampaignUseCase } from '@/modules/campaign/application/use-cases/create-campaign.use-case'
import { DuplicateCampaignUseCase } from '@/modules/campaign/application/use-cases/duplicate-campaign.use-case'
import { GetCampaignPageUseCase } from '@/modules/campaign/application/use-cases/get-campaign-page.use-case'
import { GetCampaignUseCase } from '@/modules/campaign/application/use-cases/get-campaign.use-case'
import { ListCampaignPalettesUseCase } from '@/modules/campaign/application/use-cases/list-campaign-palettes.use-case'
import { PreviewCampaignWindowUseCase } from '@/modules/campaign/application/use-cases/preview-campaign-window.use-case'
import { UpdateCampaignUseCase } from '@/modules/campaign/application/use-cases/update-campaign.use-case'
import { CheckPolicies } from '@/shared/infra/auth/decorators/check-policies.decorator'
import { CurrentUser } from '@/shared/infra/auth/decorators/current-user.decorator'
import { JwtAuthGuard } from '@/shared/infra/auth/guards/jwt-auth.guard'
import { PoliciesGuard } from '@/shared/infra/auth/guards/policies.guard'
import { UserPayload } from '@/shared/infra/auth/interfaces/user-payload.interface'
import { MediaService } from '@/shared/infra/media/media.service'
import { ManageCampaignPolicy } from '@/shared/infra/auth/policies/campaign/manage-campaign.policy'

/**
 * Campanhas sazonais: só a administração (revendedora recebe 403). O
 * PoliciesGuard só lê a política do método, então ela vai em cada rota.
 * Rotas fixas (`page`, `palettes`) antes de `:id`.
 */
@ApiTags('Campaigns')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, PoliciesGuard)
@Controller('campaigns')
export class CampaignController {
  constructor(
    private readonly createUseCase: CreateCampaignUseCase,
    private readonly updateUseCase: UpdateCampaignUseCase,
    private readonly archiveUseCase: ArchiveCampaignUseCase,
    private readonly duplicateUseCase: DuplicateCampaignUseCase,
    private readonly pageUseCase: GetCampaignPageUseCase,
    private readonly getUseCase: GetCampaignUseCase,
    private readonly palettesUseCase: ListCampaignPalettesUseCase,
    private readonly previewWindowUseCase: PreviewCampaignWindowUseCase,
    private readonly mediaService: MediaService
  ) {}

  @ApiOperation({
    summary:
      'List campaigns (admin), filter by computed status, archived and name',
    operationId: 'getCampaignPage'
  })
  @ApiResponse({ status: 200, type: CampaignPageDto })
  @ApiResponse({ status: 400, description: 'Invalid filter' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Get('page')
  async page(@Query() query: CampaignPageQueryDto): Promise<CampaignPageDto> {
    return this.pageUseCase.execute(query)
  }

  @ApiOperation({
    summary:
      'Closed catalog of palettes (key, label, tokens) for swatches and the previewer',
    operationId: 'listCampaignPalettes'
  })
  @ApiResponse({ status: 200, type: [PaletteDto] })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Get('palettes')
  palettes(): PaletteDto[] {
    return this.palettesUseCase.execute()
  }

  @ApiOperation({
    summary:
      'Pre-signed POST to upload a campaign image straight to the media bucket',
    description:
      'Mesma política das fotos de peça (JPEG/PNG/WebP, até 10 MB, válida por 300 s), mas na pasta `campaigns/` (`campaigns/<uuid>.<ext>` + variantes `-medium.jpg` e `-thumb.jpg`). Envie a URL pública devolvida em `desktopImageUrl`, `mobileImageUrl`, `homeDesktopImageUrl` ou `homeMobileImageUrl`.',
    operationId: 'createCampaignImageUploadUrl'
  })
  @ApiBody({ type: CreateImageUploadUrlDto })
  @ApiResponse({ status: 200, type: ImageUploadUrlResponseDto })
  @ApiResponse({ status: 400, description: 'Invalid content type' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Post('images/upload-url')
  async createImageUploadUrl(
    @Body() dto: CreateImageUploadUrlDto
  ): Promise<ImageUploadUrlResponseDto> {
    return await this.mediaService.createUploadPolicy(
      dto.contentType,
      'campaigns'
    )
  }

  @ApiOperation({ summary: 'Campaign detail', operationId: 'getCampaign' })
  @ApiResponse({ status: 200, type: CampaignDto })
  @ApiResponse({ status: 400, description: 'Invalid id' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Get(':id')
  async detail(@Param('id', ParseUUIDPipe) id: string): Promise<CampaignDto> {
    return this.getUseCase.execute(id as UUID)
  }

  @ApiOperation({
    summary: 'Create a campaign',
    description:
      'Janela única: cruzar a janela de outra campanha não arquivada responde 409 `CAMPAIGN_OVERLAP` com `{ id, name }`. TEXT exige título; BANNER exige as imagens de desktop e celular; HERO exige o lado. Falhas de validação respondem 400 em português.',
    operationId: 'createCampaign'
  })
  @ApiResponse({ status: 201, type: CampaignDto })
  @ApiResponse({ status: 400, description: 'Invalid campaign' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 409, description: 'CAMPAIGN_OVERLAP' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(201)
  @Post()
  async create(
    @Body() dto: CreateCampaignDto,
    @CurrentUser() user: UserPayload
  ): Promise<CampaignDto> {
    return this.createUseCase.execute(user, dto)
  }

  @ApiOperation({
    summary: 'Edit a campaign',
    description:
      'Edição parcial: o que não vier fica como está; `null` limpa um campo opcional. Mudar a janela com ofertas ligadas: encurtar recorta as que passariam (menos as de `unlinkOffers`, que saem do vínculo mantendo as datas); estender só acompanha as de `extendOffers`. Tudo numa transação; cruzar outra campanha responde 409 `CAMPAIGN_OVERLAP`. Veja `window-preview` antes de confirmar.',
    operationId: 'updateCampaign'
  })
  @ApiResponse({ status: 200, type: CampaignDto })
  @ApiResponse({ status: 400, description: 'Invalid campaign' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @ApiResponse({ status: 409, description: 'CAMPAIGN_OVERLAP' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Patch(':id')
  async update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateCampaignDto
  ): Promise<CampaignDto> {
    return this.updateUseCase.execute(id as UUID, dto)
  }

  @ApiOperation({
    summary: 'Preview what a new window does to the linked offers (no writes)',
    description:
      'Devolve as ofertas ligadas que encerram junto (`shorten`), as que podem acompanhar a nova data (`extendable`), as que ficariam fora (`outside`) e a campanha em conflito, se houver.',
    operationId: 'previewCampaignWindow'
  })
  @ApiResponse({ status: 200, type: CampaignWindowPreviewDto })
  @ApiResponse({ status: 400, description: 'Invalid window' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Post(':id/window-preview')
  async windowPreview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: WindowPreviewDto
  ): Promise<CampaignWindowPreviewDto> {
    return this.previewWindowUseCase.execute(id as UUID, dto)
  }

  @ApiOperation({
    summary: 'Draft a copy of a campaign for the form',
    description:
      'Não grava nada: devolve o rascunho com nome "… (cópia)", mesma paleta, cabeçalho e home, e datas vazias, para o formulário preencher e enviar em POST /campaigns.',
    operationId: 'duplicateCampaign'
  })
  @ApiResponse({ status: 200, type: CampaignDraftDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Post(':id/duplicate')
  async duplicate(
    @Param('id', ParseUUIDPipe) id: string
  ): Promise<CampaignDraftDto> {
    return this.duplicateUseCase.execute(id as UUID)
  }

  @ApiOperation({
    summary: 'Archive a campaign (hides from the default list)',
    description:
      'Só campanha encerrada ou agendada; ativa responde 409 `CAMPAIGN_NOT_ARCHIVABLE`. Os vínculos com promoções e regras permanecem.',
    operationId: 'archiveCampaign'
  })
  @ApiResponse({ status: 200, type: CampaignDto })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  @ApiResponse({ status: 403, description: 'Access denied' })
  @ApiResponse({ status: 404, description: 'Campaign not found' })
  @ApiResponse({ status: 409, description: 'CAMPAIGN_NOT_ARCHIVABLE' })
  @CheckPolicies(new ManageCampaignPolicy())
  @HttpCode(200)
  @Post(':id/archive')
  async archive(@Param('id', ParseUUIDPipe) id: string): Promise<CampaignDto> {
    return this.archiveUseCase.execute(id as UUID)
  }
}
