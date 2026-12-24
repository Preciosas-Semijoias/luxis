// Loader do next/image (next.config.ts, `images.loaderFile`). Não há otimizador:
// cada envio grava três JPEG e aqui só se escolhe o objeto pela largura pedida.
// Sem 'use client': o getImageProps de componente de servidor também o chama.

// Só o original da mídia do sistema casa; variante, query string, arquivo de
// public/ e URL de fora (seed) passam intactos.
const ORIGINAL_RE =
  /(\/(?:product-models|campaigns)\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.(?:jpg|png|webp)$/i

// Largura que cada variante de fato tem. O painel limita o lado maior (480 e 960):
// na campanha (paisagem) ele é a largura; no produto (3:4) a largura é 3/4 dele.
const CAMPAIGN_WIDTHS = { thumb: 480, medium: 960 }
const PRODUCT_WIDTHS = { thumb: 360, medium: 720 }

export default function imageLoader({
  src,
  width
}: {
  src: string
  width: number
  quality?: number
}): string {
  const widths = src.includes('/campaigns/') ? CAMPAIGN_WIDTHS : PRODUCT_WIDTHS
  if (width > widths.medium) return src
  const variant = width <= widths.thumb ? 'thumb' : 'medium'
  return src.replace(ORIGINAL_RE, `$1-${variant}.jpg`)
}
