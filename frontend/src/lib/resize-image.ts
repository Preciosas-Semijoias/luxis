/**
 * Redução no navegador, antes do envio (o servidor não processa imagem):
 * devolve um JPEG com o lado maior limitado a `maxSide`, sem nunca ampliar.
 * A rotação do EXIF é aplicada e a transparência vira branco (JPEG não tem
 * canal alfa; sem o fundo ela sairia preta).
 */
export async function resizeToJpeg(
  file: Blob,
  maxSide: number,
  quality: number
): Promise<File> {
  const bitmap = await createImageBitmap(file, {
    imageOrientation: 'from-image'
  })
  try {
    const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(bitmap.width * scale))
    canvas.height = Math.max(1, Math.round(bitmap.height * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('canvas-unavailable')
    context.fillStyle = '#fff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingQuality = 'high'
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality)
    )
    if (!blob) throw new Error('image-encode-failed')
    return new File([blob], 'photo.jpg', { type: 'image/jpeg' })
  } finally {
    bitmap.close()
  }
}
