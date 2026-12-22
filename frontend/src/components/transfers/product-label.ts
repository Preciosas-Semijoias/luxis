import { tagOf } from '@/lib/serial'
/** Nome da peça numa transferência: modelo, senão nº de série, senão aviso. */
export function transferProductLabel(
  row: { modelName: string | null; serialNumber: string },
  removedLabel: string
): string {
  return row.modelName || tagOf(row.serialNumber) || removedLabel
}

type Piece = {
  modelName: string | null
  serialNumber: string
  salePrice: string | null
  status: string
}

/** Peças que seguem valendo: recusadas e canceladas ficam de fora. */
export const isLivePiece = (piece: { status: string }) =>
  piece.status !== 'REJECTED' && piece.status !== 'CANCELLED'

/**
 * Resumo para listas: o nome da primeira peça viva (ou da primeira) e quantas
 * outras vêm junto.
 */
export function piecesSummary(
  pieces: Piece[],
  removedLabel: string
): { label: string; extra: number } {
  const live = pieces.filter(isLivePiece)
  const shown = live.length ? live : pieces
  if (shown.length === 0) return { label: removedLabel, extra: 0 }
  return {
    label: transferProductLabel(shown[0], removedLabel),
    extra: shown.length - 1
  }
}

/** Valor das peças que seguem valendo (preço de venda; peça removida conta 0). */
export function piecesValue(pieces: Piece[]): number {
  return pieces
    .filter(isLivePiece)
    .reduce((total, piece) => total + (Number(piece.salePrice) || 0), 0)
}
