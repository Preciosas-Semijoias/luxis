'use client'

import { useState } from 'react'
import { Copy, Pencil, Power } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { CartRuleDto } from '@/api/model'
import { CartRuleStatusChip } from '@/components/cart-rules/cart-rule-status-chip'
import { useRuleSummary } from '@/components/cart-rules/use-rule-summary'
import {
  DetailBody,
  DetailDivider,
  DetailField,
  DetailFooter,
  DetailHeader,
  DetailPanel,
  DetailSection,
  DetailStats,
  IconAction
} from '@/components/data-table/detail-panel'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import { useFormatters } from '@/lib/use-formatters'

/**
 * Detalhe da regra. "Encerrar" e "Duplicar" ficam só aqui, cada um com
 * confirmação; encerrada à mão não oferece "Encerrar".
 */
export function CartRuleDetailPanel({
  rule,
  onClose,
  onNext,
  onPrevious,
  onEdit,
  onEnd,
  onDuplicate
}: {
  rule: CartRuleDto
  onClose?: () => void
  onNext?: () => void
  onPrevious?: () => void
  onEdit: (rule: CartRuleDto) => void
  onEnd: (id: string) => Promise<unknown>
  onDuplicate: (id: string) => Promise<unknown>
}) {
  const t = useTranslations('CartRules')
  const f = useFormatters()
  const summary = useRuleSummary()
  const [confirm, setConfirm] = useState<'end' | 'duplicate' | null>(null)
  const canEnd = rule.endedAt === null

  const run = async (action: 'end' | 'duplicate') => {
    setConfirm(null)
    try {
      await (action === 'end' ? onEnd : onDuplicate)(rule.id)
    } catch {
      // o hook já avisou o erro
    }
  }

  const copy = async () => {
    if (!rule.code) return
    try {
      await navigator.clipboard.writeText(rule.code)
      toast.success(t('codeCopied'))
    } catch {
      toast.error(t('codeCopyError'))
    }
  }

  const scope = rule.scope
  const scopeText =
    scope.all || (!scope.models?.length && !scope.categories?.length)
      ? t('scope.all')
      : [
          scope.models?.length &&
            t('scope.models', { count: scope.models.length }),
          scope.categories?.length &&
            t('scope.categories', { count: scope.categories.length })
        ]
          .filter(Boolean)
          .join(' · ')
  const stats: [string, string][] = [
    [t('usageStats.consumed'), f.number(rule.usage.consumed)],
    [t('usageStats.reserved'), f.number(rule.usage.reserved)],
    [
      t('usageStats.remaining'),
      rule.usage.remaining === null ? '—' : f.number(rule.usage.remaining)
    ],
    [
      t('usageStats.limit'),
      rule.maxUses === null ? '—' : f.number(rule.maxUses)
    ]
  ]
  const yesNo = (v: boolean) => (v ? t('yes') : t('no'))

  return (
    <DetailPanel>
      <DetailHeader
        overline={t('overline')}
        title={rule.name}
        subtitle={<CartRuleStatusChip status={rule.status} />}
        onClose={onClose}
        onNext={onNext}
        onPrevious={onPrevious}
        actions={
          <IconAction label={t('edit')} onClick={() => onEdit(rule)}>
            <Pencil />
          </IconAction>
        }
      />
      <DetailStats
        items={[
          { label: t('kind'), value: t(`kinds.${rule.kind}`) },
          { label: t('starts'), value: f.dateShort(rule.startsAt) },
          {
            label: t('ends'),
            value: f.dateShort(rule.endedAt ?? rule.endsAt)
          }
        ]}
      />
      <DetailDivider />
      <DetailBody>
        <DetailSection title={t('ruleTitle')}>
          <p className="text-sm font-medium">{summary(rule)}</p>
          <div className="flex items-center justify-between gap-3 py-1.5 text-sm">
            <span className="text-muted-foreground">{t('code')}</span>
            {rule.code ? (
              <span className="flex items-center gap-2">
                <span className="font-mono font-medium">{rule.code}</span>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="size-11 md:size-8"
                  aria-label={t('copyCode')}
                  onClick={copy}
                >
                  <Copy />
                </Button>
              </span>
            ) : (
              <span className="font-medium">{t('automatic')}</span>
            )}
          </div>
          <DetailField label={t('scope.label')} value={scopeText} />
        </DetailSection>
        <DetailSection title={t('usageTitle')}>
          <dl data-testid="usage" className="grid grid-cols-4 gap-2 py-1">
            {stats.map(([name, amount]) => (
              <div key={name} className="min-w-0">
                <dt className="text-muted-foreground truncate text-[10px] tracking-wider uppercase">
                  {name}
                </dt>
                <dd className="text-sm font-medium tabular">{amount}</dd>
              </div>
            ))}
          </dl>
          {rule.perCustomerUses !== null && (
            <DetailField
              label={t('perCustomerUses')}
              value={f.number(rule.perCustomerUses)}
            />
          )}
        </DetailSection>
        <DetailSection title={t('conditionsTitle')}>
          <DetailField label={t('priority')} value={f.number(rule.priority)} />
          <DetailField
            label={t('stackableShort')}
            value={yesNo(rule.stackable)}
          />
          <DetailField
            label={t('excludePromotedShort')}
            value={yesNo(rule.excludePromoted)}
          />
          <DetailField
            label={t('firstPurchaseOnlyShort')}
            value={yesNo(rule.firstPurchaseOnly)}
          />
          {rule.minOrderTotal !== null && (
            <DetailField
              label={t('minOrderTotalShort')}
              value={f.currency(rule.minOrderTotal)}
            />
          )}
          {rule.minItems !== null && (
            <DetailField
              label={t('minItemsShort')}
              value={f.number(rule.minItems)}
            />
          )}
          {rule.customerIds.length > 0 && (
            <DetailField
              label={t('exclusiveShort')}
              value={t('exclusiveCount', { count: rule.customerIds.length })}
            />
          )}
        </DetailSection>
        <p className="text-muted-foreground pb-2 text-xs">
          {f.dateTime(rule.startsAt)} — {f.dateTime(rule.endsAt)}
          {rule.endedAt && (
            <>
              {' · '}
              {t('endedAt')} {f.dateTime(rule.endedAt)}
            </>
          )}
        </p>
      </DetailBody>
      <DetailDivider />
      <DetailFooter>
        <div className="grid grid-cols-2 gap-2">
          <Button
            variant="outline"
            className="min-h-11"
            onClick={() => setConfirm('duplicate')}
          >
            <Copy />
            {t('duplicate')}
          </Button>
          {canEnd && (
            <Button
              variant="outline"
              className="text-text-destructive hover:text-text-destructive min-h-11"
              onClick={() => setConfirm('end')}
            >
              <Power />
              {t('end')}
            </Button>
          )}
        </div>
      </DetailFooter>

      <AlertDialog
        open={confirm !== null}
        onOpenChange={(open) => !open && setConfirm(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirm === 'end'
                ? t('endConfirm.title')
                : t('duplicateConfirm.title')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirm === 'end'
                ? t('endConfirm.description', { name: rule.name })
                : t('duplicateConfirm.description', { name: rule.name })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <Button
              variant="secondary"
              className="min-h-11"
              onClick={() => setConfirm(null)}
            >
              {t('cancel')}
            </Button>
            <Button
              variant={confirm === 'end' ? 'destructive' : 'default'}
              className="min-h-11"
              onClick={() => confirm && run(confirm)}
            >
              {confirm === 'end'
                ? t('endConfirm.confirm')
                : t('duplicateConfirm.confirm')}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </DetailPanel>
  )
}
