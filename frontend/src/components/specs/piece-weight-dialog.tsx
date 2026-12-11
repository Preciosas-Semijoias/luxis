'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select'
import {
  HeavyWeightConfirm,
  NumberField,
  useSpecFormat
} from '@/components/specs/spec-ui'
import {
  type FieldError,
  heaviestWeight,
  validatePieceWeight
} from '@/lib/specs'

export type PieceWeightTarget = {
  modelName: string
  pieces: {
    id: string
    serialNumber: string
    /** Peso próprio da peça em gramas (texto do backend); ausente/nulo = sem peso próprio. */
    measuredWeightG?: string | null
  }[]
}

/** Peso de uma peça específica: prevalece sobre o médio do item. `null` remove o peso próprio. */
export function PieceWeightDialog({
  target,
  busy,
  onClose,
  onSubmit
}: {
  target: PieceWeightTarget | null
  busy?: boolean
  onClose: () => void
  /** Rejeitar a promessa mantém o diálogo aberto com o que foi digitado; só o sucesso fecha. */
  onSubmit: (
    productId: string,
    weight: number | null
  ) => Promise<unknown> | void
}) {
  if (!target) return null
  return (
    <PieceWeightBody
      target={target}
      busy={busy}
      onClose={onClose}
      onSubmit={onSubmit}
    />
  )
}

function PieceWeightBody({
  target,
  busy,
  onClose,
  onSubmit
}: {
  target: PieceWeightTarget
  busy?: boolean
  onClose: () => void
  onSubmit: (
    productId: string,
    weight: number | null
  ) => Promise<unknown> | void
}) {
  const t = useTranslations('Specs.pieceDialog')
  const fmt = useSpecFormat()
  const [pieceId, setPieceId] = useState(
    target.pieces.length === 1 ? target.pieces[0].id : ''
  )
  const [weight, setWeight] = useState('')
  const [pieceError, setPieceError] = useState(false)
  const [weightError, setWeightError] = useState<FieldError | undefined>()
  const [heavy, setHeavy] = useState<number | null>(null)

  const chosen = target.pieces.find((piece) => piece.id === pieceId)
  const ownWeight =
    chosen?.measuredWeightG != null && chosen.measuredWeightG !== ''
      ? Number(chosen.measuredWeightG)
      : null

  const send = async (value: number | null) => {
    try {
      await onSubmit(pieceId, value)
      onClose()
    } catch {
      // O aviso de erro já saiu no toast do hook; o diálogo fica como está.
    }
  }

  const save = async () => {
    setWeightError(undefined)
    if (!pieceId) {
      setPieceError(true)
      return
    }
    setPieceError(false)
    const parsed = validatePieceWeight(weight)
    if (!parsed.ok) {
      setWeightError(parsed.error)
      return
    }
    if (heaviestWeight(parsed.value)) {
      setHeavy(parsed.value)
      return
    }
    await send(parsed.value)
  }

  const remove = async () => {
    setWeightError(undefined)
    if (!pieceId) {
      setPieceError(true)
      return
    }
    setPieceError(false)
    await send(null)
  }

  return (
    <>
      <Dialog open onOpenChange={(open) => !open && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t('title')}</DialogTitle>
            <DialogDescription>
              {t('description', { model: target.modelName })}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="piece-weight-piece">{t('piece')}</Label>
              <Select
                value={pieceId}
                onValueChange={(value) => {
                  setPieceId(value)
                  setPieceError(false)
                }}
              >
                <SelectTrigger id="piece-weight-piece" className="w-full">
                  <SelectValue placeholder={t('piecePlaceholder')} />
                </SelectTrigger>
                <SelectContent>
                  {target.pieces.map((piece) => (
                    <SelectItem key={piece.id} value={piece.id}>
                      {piece.serialNumber}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {chosen && (
              <p className="text-muted-foreground text-xs">
                {ownWeight !== null
                  ? t('current', { weight: fmt.weight(ownWeight) })
                  : t('currentNone')}
              </p>
            )}

            <NumberField
              id="piece-weight-value"
              label={t('weight')}
              value={weight}
              error={weightError}
              hint={t('weightHint')}
              onChange={(value) => {
                setWeight(value)
                setWeightError(undefined)
              }}
            />

            {pieceError && (
              <p role="alert" className="text-destructive text-xs">
                {t('pieceRequired')}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t('cancel')}
            </Button>
            {ownWeight !== null && (
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={remove}
              >
                {t('remove')}
              </Button>
            )}
            <Button type="button" disabled={busy} onClick={save}>
              {t('save')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <HeavyWeightConfirm
        weight={heavy}
        busy={busy}
        onCancel={() => setHeavy(null)}
        onConfirm={() => {
          const value = heavy
          setHeavy(null)
          if (value !== null) void send(value)
        }}
      />
    </>
  )
}
