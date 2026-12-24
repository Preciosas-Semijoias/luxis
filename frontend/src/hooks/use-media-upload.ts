import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { createCampaignImageUploadUrl } from '@/api/campaigns/campaigns'
import { createProductModelImageUploadUrl } from '@/api/product-models/product-models'
import type { ImageVariantUploadDto } from '@/api/model/imageVariantUploadDto'
import { resizeToJpeg } from '@/lib/resize-image'
import { BatchUploadError } from '@/lib/upload-error'

/** Arquivo escolhido: a foto do celular é grande, mas sobe reduzida. */
export const MAX_INPUT_BYTES = 50 * 1024 * 1024
/** Original já reduzido: o mesmo teto da política do S3. */
export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
/** Lado maior do original por destino; a redução nunca amplia. */
export const ORIGINAL_MAX_SIDE = { 'product-model': 1600, campaign: 2400 }
export const MEDIUM_MAX_SIDE = 960
export const THUMB_MAX_SIDE = 480
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

type PostPolicy = Pick<ImageVariantUploadDto, 'url' | 'fields'>

async function postToS3(policy: PostPolicy, file: Blob): Promise<boolean> {
  const form = new FormData()
  for (const [name, value] of Object.entries(policy.fields)) {
    form.append(name, value)
  }
  form.append('file', file)
  const sent = await fetch(policy.url, { method: 'POST', body: form })
  return sent.ok
}

/**
 * Envio direto ao S3 por POST pré-assinado. Gera no navegador os três JPEG
 * (original reduzido, média e miniatura), pede a política ao backend e manda
 * os campos de cada POST e o arquivo (sempre por último). Só devolve a URL
 * pública (CloudFront) do original se os três subirem: o site depende das
 * variantes. Recusa tipo e tamanho fora da política antes de chamar a rede.
 * Num lote, a falha de uma foto não descarta as outras: ver BatchUploadError.
 */
export type UploadTarget = keyof typeof ORIGINAL_MAX_SIDE

export function useMediaUpload(target: UploadTarget = 'product-model') {
  const t = useTranslations('HookFeedback.media')
  const [uploading, setUploading] = useState(false)

  async function resizeAll(file: File) {
    // Um de cada vez: cada redução decodifica a foto inteira na memória.
    try {
      return {
        original: await resizeToJpeg(file, ORIGINAL_MAX_SIDE[target], 0.82),
        medium: await resizeToJpeg(file, MEDIUM_MAX_SIDE, 0.8),
        thumb: await resizeToJpeg(file, THUMB_MAX_SIDE, 0.72)
      }
    } catch (cause) {
      throw new Error(t('uploadError'), { cause })
    }
  }

  async function uploadOne(file: File): Promise<string> {
    if (!ALLOWED_TYPES.includes(file.type)) throw new Error(t('badType'))
    if (file.size > MAX_INPUT_BYTES) throw new Error(t('tooBig'))
    const sizes = await resizeAll(file)
    if (sizes.original.size > MAX_UPLOAD_BYTES) {
      throw new Error(t('reducedTooBig'))
    }
    const createPolicy =
      target === 'campaign'
        ? createCampaignImageUploadUrl
        : createProductModelImageUploadUrl
    const response = await createPolicy({ contentType: 'image/jpeg' })
    const policy = response.data as PostPolicy & {
      publicUrl: string
      medium: PostPolicy
      thumb: PostPolicy
    }
    const posts: [PostPolicy, File][] = [
      [policy, sizes.original],
      [policy.medium, sizes.medium],
      [policy.thumb, sizes.thumb]
    ]
    for (const [post, body] of posts) {
      if (!(await postToS3(post, body))) throw new Error(t('uploadError'))
    }
    return policy.publicUrl
  }

  async function upload(files: File[]): Promise<string[]> {
    setUploading(true)
    try {
      const urls: string[] = []
      const failures: string[] = []
      for (const file of files) {
        try {
          urls.push(await uploadOne(file))
        } catch (cause) {
          // Foto única: o motivo sobe como está.
          if (files.length === 1) throw cause
          const reason =
            cause instanceof Error && cause.message
              ? cause.message
              : t('uploadError')
          failures.push(`${file.name} (${reason})`)
        }
      }
      if (failures.length > 0) {
        throw new BatchUploadError(
          t('batchError', { failures: failures.join('; ') }),
          urls
        )
      }
      return urls
    } finally {
      setUploading(false)
    }
  }

  return { upload, uploading }
}
