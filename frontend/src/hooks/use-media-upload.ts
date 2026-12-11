import { useState } from 'react'
import imageCompression from 'browser-image-compression'
import { useTranslations } from 'next-intl'
import { createCampaignImageUploadUrl } from '@/api/campaigns/campaigns'
import { createProductModelImageUploadUrl } from '@/api/product-models/product-models'
import type { CreateImageUploadUrlDtoContentType } from '@/api/model/createImageUploadUrlDtoContentType'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const THUMB_MAX_SIDE = 480
export const THUMB_MAX_BYTES = 512 * 1024
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp']

type PostPolicy = {
  url: string
  fields: Record<string, string>
}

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
 * Miniatura (só exibição): webp de ~480 px no lado maior, mesma política de
 * tipo/tamanho do servidor (image/webp, até 512 KB). Nunca lança: qualquer
 * falha só deixa o cadastro sem miniatura (o admin cai no original).
 */
async function sendThumb(file: File, thumb?: PostPolicy): Promise<void> {
  if (!thumb) return
  try {
    const small = await imageCompression(file, {
      maxWidthOrHeight: THUMB_MAX_SIDE,
      fileType: 'image/webp',
      initialQuality: 0.7,
      maxSizeMB: THUMB_MAX_BYTES / (1024 * 1024) / 2,
      useWebWorker: true
    })
    if (
      small.type !== 'image/webp' ||
      small.size < 1 ||
      small.size > THUMB_MAX_BYTES
    ) {
      console.warn('Miniatura fora da política; seguindo sem ela')
      return
    }
    if (!(await postToS3(thumb, small))) {
      console.warn('Envio da miniatura recusado; seguindo sem ela')
    }
  } catch (error) {
    console.warn('Não consegui gerar/enviar a miniatura', error)
  }
}

/**
 * Envio direto ao S3 por POST pré-assinado: pede a política ao backend,
 * manda os campos da política e o arquivo (sempre por último) e devolve a
 * URL pública (CloudFront) do original; a miniatura sobe junto (política `thumb`). Recusa tipo e tamanho fora da política antes
 * de chamar a rede.
 */
export type UploadTarget = 'product-model' | 'campaign'

export function useMediaUpload(target: UploadTarget = 'product-model') {
  const t = useTranslations('HookFeedback.media')
  const [uploading, setUploading] = useState(false)

  async function uploadOne(file: File): Promise<string> {
    if (!ALLOWED_TYPES.includes(file.type)) throw new Error(t('badType'))
    if (file.size > MAX_UPLOAD_BYTES) throw new Error(t('tooBig'))
    const createPolicy =
      target === 'campaign'
        ? createCampaignImageUploadUrl
        : createProductModelImageUploadUrl
    const response = await createPolicy({
      contentType: file.type as CreateImageUploadUrlDtoContentType
    })
    const policy = response.data as {
      url: string
      fields: Record<string, string>
      publicUrl: string
      thumb?: PostPolicy
    }
    if (!(await postToS3(policy, file))) throw new Error(t('uploadError'))
    // A URL do original só volta depois de tentar a miniatura; falha dela não bloqueia.
    await sendThumb(file, policy.thumb)
    return policy.publicUrl
  }

  async function upload(files: File[]): Promise<string[]> {
    setUploading(true)
    try {
      const urls: string[] = []
      for (const file of files) urls.push(await uploadOne(file))
      return urls
    } finally {
      setUploading(false)
    }
  }

  return { upload, uploading }
}
