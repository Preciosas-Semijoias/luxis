import { Logger } from '@nestjs/common'
import { MediaService } from '@/shared/infra/media/media.service'

/** Quem sabe dizer se algum registro ainda referencia a URL (fotos de peça, imagens de campanha). */
export interface ImageReferences {
  isImageUrlReferenced(url: string): Promise<boolean>
}

/**
 * Apaga do S3 só as URLs que NENHUM registro referencia mais: a mesma imagem
 * pode estar em vários registros. Chamar DEPOIS de gravar a mudança. Nunca lança.
 */
export async function deleteUnreferencedImages(
  repository: ImageReferences,
  media: Pick<MediaService, 'deleteByPublicUrl'>,
  urls: Iterable<string>
): Promise<void> {
  for (const url of new Set(urls)) {
    try {
      if (await repository.isImageUrlReferenced(url)) continue
      await media.deleteByPublicUrl(url)
    } catch (error) {
      new Logger('deleteUnreferencedImages').warn(
        `Não consegui limpar a imagem ${url}: ${(error as Error).message}`
      )
    }
  }
}
