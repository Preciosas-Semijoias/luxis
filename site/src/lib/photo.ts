export type PhotoFocus = { focusX?: number | null; focusY?: number | null }

const clamp = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.min(100, Math.max(0, Math.round(value)))
    : 50

// Ponto de foco (0-100) vira `object-position`; ausente ou invalido cai no centro.
export function photoObjectPosition(image: PhotoFocus | undefined): string {
  return `${clamp(image?.focusX)}% ${clamp(image?.focusY)}%`
}
