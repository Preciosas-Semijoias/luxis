'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import type { CreateSupplierDispatchDto } from '@/api/model'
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
import { Textarea } from '@/components/ui/textarea'
import { OccurrencePicker } from '@/components/quality/occurrence-picker'
import {
  useBusyOccurrenceIds,
  useQualityOccurrences
} from '@/hooks/use-quality'

/**
 * Monta uma remessa: escolhe o fornecedor e as peças reservadas (ou pendentes)
 * dele. A remessa nasce aberta; o envio é um passo à parte.
 */
export function DispatchCreateDialog({
  isOpen,
  suppliers,
  busy,
  onClose,
  onSubmit
}: {
  isOpen: boolean
  suppliers: { id: string; name: string }[]
  busy?: boolean
  onClose: () => void
  /**
   * Cria a remessa (já com as peças). Rejeitar a promessa mantém o diálogo
   * aberto, com o que foi digitado; só o sucesso fecha.
   */
  onSubmit: (dto: CreateSupplierDispatchDto) => Promise<unknown> | void
}) {
  const t = useTranslations('QualityDispatch')
  const [supplierId, setSupplierId] = useState('')
  const [notes, setNotes] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [error, setError] = useState(false)

  const { data: occurrences } = useQualityOccurrences(
    { status: 'OPEN', supplierId },
    isOpen && !!supplierId
  )
  const busyIds = useBusyOccurrenceIds(supplierId, isOpen)
  const available = (occurrences ?? []).filter(
    (occ) => !busyIds.ids.has(occ.id)
  )

  const close = () => {
    setSupplierId('')
    setNotes('')
    setSelected([])
    setError(false)
    onClose()
  }

  const submit = async () => {
    if (!supplierId || selected.length === 0) {
      setError(true)
      return
    }
    try {
      await onSubmit({
        supplierId,
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        occurrenceIds: selected
      })
      close()
    } catch {
      // O aviso de erro já saiu no toast do hook; o diálogo fica como está.
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !open && close()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('createTitle')}</DialogTitle>
          <DialogDescription>{t('createDescription')}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="dispatch-supplier">{t('supplier')}</Label>
            <Select
              value={supplierId}
              onValueChange={(value) => {
                setSupplierId(value)
                setSelected([])
                setError(false)
              }}
            >
              <SelectTrigger id="dispatch-supplier" className="w-full">
                <SelectValue placeholder={t('supplierPlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                {suppliers.map((supplier) => (
                  <SelectItem key={supplier.id} value={supplier.id}>
                    {supplier.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {supplierId && (
            <div className="space-y-1.5">
              <Label>{t('pieces')}</Label>
              <OccurrencePicker
                occurrences={available}
                selected={selected}
                onChange={(ids) => {
                  setSelected(ids)
                  setError(false)
                }}
              />
              <p className="text-muted-foreground text-xs">
                {t('selectedCount', { count: selected.length })}
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="dispatch-notes">{t('notes')}</Label>
            <Textarea
              id="dispatch-notes"
              value={notes}
              maxLength={500}
              placeholder={t('notesPlaceholder')}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>

          {error && (
            <p role="alert" className="text-destructive text-sm">
              {t('selectAtLeastOne')}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={close}>
            {t('cancel')}
          </Button>
          <Button type="button" disabled={busy} onClick={submit}>
            {t('createSubmit')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
