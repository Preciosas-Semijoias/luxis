import { randomUUID } from 'node:crypto'
import {
  BadRequestException,
  Injectable,
  Logger,
  Optional
} from '@nestjs/common'
import { DeleteObjectCommand, S3Client } from '@aws-sdk/client-s3'
import { createPresignedPost } from '@aws-sdk/s3-presigned-post'
import { AppConfigService } from '@/shared/config/app-config.service'

export const MEDIA_CONTENT_TYPES = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp'
} as const

export type MediaContentType = keyof typeof MEDIA_CONTENT_TYPES

/** Pastas do bucket: fotos de peça e imagens de campanha nunca se misturam. */
export const MEDIA_FOLDERS = ['product-models', 'campaigns'] as const
export type MediaFolder = (typeof MEDIA_FOLDERS)[number]

const UUID_RE = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const keyPattern = (folder: MediaFolder) =>
  new RegExp(`^${folder}/${UUID_RE}\\.(jpg|png|webp)$`, 'i')
export const MEDIA_MAX_BYTES = 10 * 1024 * 1024
export const MEDIA_THUMB_MAX_BYTES = 512 * 1024
export const MEDIA_THUMB_CONTENT_TYPE = 'image/webp'
const ORIGINAL_KEY_ONLY = new RegExp(
  `^((?:${MEDIA_FOLDERS.join('|')})/${UUID_RE})\\.(jpg|png|webp)$`,
  'i'
)

/**
 * Convenção da miniatura (só exibição no admin, nunca gravada no banco nem
 * aceita como entrada): `<uuid>.<ext>` -> `<uuid>-thumb.webp`. URL fora da
 * convenção (legada, ou já miniatura) volta intacta.
 */
export function thumbUrlFor(publicUrl: string): string {
  return publicUrl.replace(
    new RegExp(
      `(\\/(?:${MEDIA_FOLDERS.join('|')})\\/${UUID_RE})\\.(jpg|png|webp)$`,
      'i'
    ),
    '$1-thumb.webp'
  )
}

/** Chave da miniatura derivada da chave do original (ou undefined). */
function thumbKeyFor(key: string): string | undefined {
  const m = ORIGINAL_KEY_ONLY.exec(key)
  return m ? `${m[1]}-thumb.webp` : undefined
}
export const MEDIA_UPLOAD_TTL_SECONDS = 300

export interface MediaThumbPolicy {
  url: string
  fields: Record<string, string>
  key: string
  publicUrl: string
}

export interface MediaUploadPolicy {
  url: string
  fields: Record<string, string>
  key: string
  publicUrl: string
  expiresAt: number
  thumb: MediaThumbPolicy
}

@Injectable()
export class MediaService {
  private readonly logger = new Logger(MediaService.name)
  private client?: S3Client
  private serverClient?: S3Client

  // `client` só é injetado nos testes; em produção usa a cadeia padrão de
  // credenciais da AWS (papel da tarefa) e, em dev, o endpoint simulado.
  constructor(
    private readonly config: AppConfigService,
    @Optional() client?: S3Client
  ) {
    this.client = client
    this.serverClient = client
  }

  async createUploadPolicy(
    contentType: MediaContentType,
    folder: MediaFolder = 'product-models'
  ): Promise<MediaUploadPolicy> {
    const ext = Object.hasOwn(MEDIA_CONTENT_TYPES, contentType)
      ? MEDIA_CONTENT_TYPES[contentType]
      : undefined
    if (!ext) {
      throw new BadRequestException(
        'Tipo de imagem não permitido (use JPEG, PNG ou WebP)'
      )
    }
    const bucket = this.requireBucket()
    const baseUrl = this.requireBaseUrl()
    const id = randomUUID()
    const key = `${folder}/${id}.${ext}`
    const thumbKey = `${folder}/${id}-thumb.webp`
    const expiresAt = Math.floor(Date.now() / 1000) + MEDIA_UPLOAD_TTL_SECONDS

    const { url, fields } = await createPresignedPost(this.getClient(), {
      Bucket: bucket,
      Key: key,
      Conditions: [
        ['content-length-range', 1, MEDIA_MAX_BYTES],
        ['eq', '$Content-Type', contentType]
      ],
      Fields: { 'Content-Type': contentType },
      Expires: MEDIA_UPLOAD_TTL_SECONDS
    })
    const thumb = await createPresignedPost(this.getClient(), {
      Bucket: bucket,
      Key: thumbKey,
      Conditions: [
        ['content-length-range', 1, MEDIA_THUMB_MAX_BYTES],
        ['eq', '$Content-Type', MEDIA_THUMB_CONTENT_TYPE]
      ],
      Fields: { 'Content-Type': MEDIA_THUMB_CONTENT_TYPE },
      Expires: MEDIA_UPLOAD_TTL_SECONDS
    })
    return {
      url,
      fields,
      key,
      publicUrl: `${baseUrl}/${key}`,
      expiresAt,
      thumb: {
        url: thumb.url,
        fields: thumb.fields,
        key: thumbKey,
        publicUrl: `${baseUrl}/${thumbKey}`
      }
    }
  }

  /**
   * Lança 400 se a URL não é um objeto nosso: precisa estar no
   * `MEDIA_PUBLIC_BASE_URL` com chave `<pasta>/<uuid>.(jpg|png|webp)`. A pasta
   * é a do uso (foto de peça = `product-models`, imagem de campanha =
   * `campaigns`): uma não vale no lugar da outra.
   */
  assertOwnUrl(url: string, folder: MediaFolder = 'product-models'): void {
    const key = this.keyFromUrl(url)
    if (!key || !keyPattern(folder).test(key)) {
      throw new BadRequestException(
        'A imagem precisa ter sido enviada pelo sistema (URL fora do armazenamento de mídia)'
      )
    }
  }

  /**
   * Apaga o objeto atrás da URL pública. Ignora URL que não seja do nosso
   * `MEDIA_PUBLIC_BASE_URL` (nunca apaga objeto de outro lugar) e não derruba
   * a operação se o S3 falhar.
   */
  async deleteByPublicUrl(url: string): Promise<void> {
    const key = this.keyFromUrl(url)
    const bucket = this.config.getMediaBucket()
    if (!key || !bucket) return
    // A miniatura é derivada por convenção; falha em um não impede o outro.
    const keys = [key, thumbKeyFor(key)].filter((k): k is string => !!k)
    for (const k of keys) {
      try {
        await this.getServerClient().send(
          new DeleteObjectCommand({ Bucket: bucket, Key: k })
        )
      } catch (error) {
        this.logger.warn(
          `Não consegui apagar ${k} do S3: ${(error as Error).message}`
        )
      }
    }
  }

  /** Chave do objeto atrás da URL; só pastas conhecidas (nunca apaga/valida fora delas). */
  private keyFromUrl(url: string): string | undefined {
    const base = this.config.getMediaPublicBaseUrl()?.replace(/\/+$/, '')
    if (!base || typeof url !== 'string' || !url.startsWith(`${base}/`)) {
      return undefined
    }
    let parsed: URL
    try {
      parsed = new URL(url)
    } catch {
      return undefined
    }
    if (parsed.origin !== new URL(base).origin) return undefined
    let key: string
    try {
      key = decodeURIComponent(parsed.pathname.slice(1))
    } catch {
      return undefined
    }
    const basePath = new URL(base).pathname.replace(/^\/|\/$/g, '')
    if (basePath) {
      if (!key.startsWith(`${basePath}/`)) return undefined
      key = key.slice(basePath.length + 1)
    }
    if (!key || key.split('/').includes('..')) return undefined
    if (!MEDIA_FOLDERS.some((f) => key.startsWith(`${f}/`))) return undefined
    return key
  }

  private requireBucket(): string {
    const bucket = this.config.getMediaBucket()
    if (!bucket) throw new Error('MEDIA_BUCKET não configurado')
    return bucket
  }

  private requireBaseUrl(): string {
    const base = this.config.getMediaPublicBaseUrl()?.replace(/\/+$/, '')
    if (!base) throw new Error('MEDIA_PUBLIC_BASE_URL não configurado')
    return base
  }

  // O POST pré-assinado aponta para o endereço que o NAVEGADOR enxerga.
  private getClient(): S3Client {
    this.client ??= this.buildClient(this.config.getMediaEndpoint())
    return this.client
  }

  // A exclusão sai do backend: em dev usa o endereço que o backend enxerga.
  private getServerClient(): S3Client {
    this.serverClient ??= this.buildClient(
      this.config.getMediaInternalEndpoint()
    )
    return this.serverClient
  }

  private buildClient(endpoint: string | undefined): S3Client {
    return new S3Client({
      region: this.config.getMediaRegion(),
      ...(endpoint
        ? {
            endpoint,
            forcePathStyle: true,
            credentials: { accessKeyId: 'dev', secretAccessKey: 'dev' }
          }
        : {})
    })
  }
}
