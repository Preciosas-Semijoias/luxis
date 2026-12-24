import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { resizeToJpeg } from './resize-image'

const calls: string[] = []
const close = vi.fn()
const createBitmap = vi.fn()
const context = {
  fillStyle: '',
  imageSmoothingQuality: 'low',
  fillRect: vi.fn(),
  drawImage: vi.fn()
}
let canvasSize = { width: 0, height: 0 }
let encoded: { type?: string; quality?: unknown } = {}
let encodeFails = false

const source = new File(['png'], 'a.png', { type: 'image/png' })
const bitmapOf = (width: number, height: number) =>
  createBitmap.mockResolvedValue({ width, height, close })

beforeEach(() => {
  calls.length = 0
  encodeFails = false
  close.mockReset()
  createBitmap.mockReset()
  context.fillRect.mockReset().mockImplementation(() => {
    calls.push(`fill:${context.fillStyle}`)
  })
  context.drawImage.mockReset().mockImplementation(() => {
    calls.push('draw')
  })
  vi.stubGlobal('createImageBitmap', createBitmap)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(
    context as never
  )
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (
    this: HTMLCanvasElement,
    callback,
    type,
    quality
  ) {
    canvasSize = { width: this.width, height: this.height }
    encoded = { type, quality }
    callback(encodeFails ? null : new Blob(['jpeg'], { type }))
  })
})

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('resizeToJpeg', () => {
  it('pinta o fundo de branco antes de desenhar', async () => {
    bitmapOf(100, 200)
    await resizeToJpeg(source, 480, 0.8)
    expect(calls).toEqual(['fill:#fff', 'draw'])
    expect(context.fillRect).toHaveBeenCalledWith(0, 0, 100, 200)
  })

  it('respeita a rotação do EXIF', async () => {
    bitmapOf(100, 200)
    await resizeToJpeg(source, 480, 0.8)
    expect(createBitmap).toHaveBeenCalledWith(source, {
      imageOrientation: 'from-image'
    })
  })

  it.each([
    [3000, 4000, 1200, 1600],
    [4000, 3000, 1600, 1200]
  ])(
    'reduz pelo lado maior mantendo a proporção (%ix%i)',
    async (width, height, outWidth, outHeight) => {
      bitmapOf(width, height)
      await resizeToJpeg(source, 1600, 0.8)
      expect(canvasSize).toEqual({ width: outWidth, height: outHeight })
      expect(context.drawImage).toHaveBeenCalledWith(
        expect.anything(),
        0,
        0,
        outWidth,
        outHeight
      )
    }
  )

  it('não amplia imagem menor', async () => {
    bitmapOf(300, 400)
    await resizeToJpeg(source, 480, 0.8)
    expect(canvasSize).toEqual({ width: 300, height: 400 })
  })

  it('devolve image/jpeg na qualidade pedida e fecha o bitmap', async () => {
    bitmapOf(300, 400)
    const file = await resizeToJpeg(source, 480, 0.72)
    expect(file).toBeInstanceOf(File)
    expect(file.type).toBe('image/jpeg')
    expect(encoded).toEqual({ type: 'image/jpeg', quality: 0.72 })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('rejeita quando o canvas não gera o JPEG e fecha o bitmap', async () => {
    bitmapOf(300, 400)
    encodeFails = true
    await expect(resizeToJpeg(source, 480, 0.8)).rejects.toThrow()
    expect(close).toHaveBeenCalledTimes(1)
  })
})
