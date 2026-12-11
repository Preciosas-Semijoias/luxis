'use client'

import { useTranslations } from 'next-intl'
import type { ModelSupplierComparisonDto } from '@/api/model'
import { DetailSection } from '@/components/data-table/detail-panel'
import {
  SpecsEmpty,
  SpecsError,
  SpecsLoading,
  useSpecFormat
} from '@/components/specs/spec-ui'
import { SpecsGate } from '@/components/specs/specs-gate'
import { useModelComparison } from '@/hooks/use-specs'
import { useFormatters } from '@/lib/use-formatters'

/** Fornecedores lado a lado para o modelo, no detalhe do modelo. Só ADMIN e ASSISTANT. */
export function ModelComparison({ modelId }: { modelId: string }) {
  return (
    <SpecsGate>
      <ModelComparisonBody modelId={modelId} />
    </SpecsGate>
  )
}

function ModelComparisonBody({ modelId }: { modelId: string }) {
  const t = useTranslations('Specs')
  const fmt = useSpecFormat()
  const f = useFormatters()
  const query = useModelComparison(modelId)
  const rows = query.data ?? []

  const lines: {
    label: string
    value: (row: ModelSupplierComparisonDto) => string
  }[] = [
    {
      label: t('comparison.agreedWeight'),
      value: (r) => fmt.weight(r.agreedWeightG)
    },
    {
      label: t('comparison.agreedPlating'),
      value: (r) => fmt.plating(r.agreedPlatingMilesimos)
    },
    {
      label: t('comparison.agreedMetal'),
      value: (r) => fmt.metal(r.agreedBaseMetal)
    },
    {
      label: t('comparison.avgMeasured'),
      value: (r) => fmt.weight(r.avgMeasuredWeightG)
    },
    {
      label: t('comparison.deviation'),
      value: (r) => fmt.deviation(r.weightDeviationPct)
    },
    {
      label: t('comparison.absDeviation'),
      value: (r) => fmt.absDeviation(r.avgAbsWeightDeviationPct)
    },
    {
      label: t('comparison.conferred'),
      value: (r) => f.number(r.itemsConferred)
    },
    {
      label: t('comparison.outOfSpec'),
      value: (r) => f.number(r.itemsOutOfSpec)
    },
    {
      label: t('comparison.occurrences'),
      value: (r) => f.number(r.outOfSpecOccurrences)
    }
  ]

  return (
    <DetailSection title={t('sectionComparison')}>
      {query.isLoading ? (
        <SpecsLoading />
      ) : query.isError ? (
        <SpecsError onRetry={() => query.refetch()} />
      ) : rows.length === 0 ? (
        <SpecsEmpty>{t('comparison.empty')}</SpecsEmpty>
      ) : (
        <>
          <div className="scrollbar-thin -mx-1 overflow-x-auto px-1">
            <table className="w-full min-w-max text-sm">
              <thead>
                <tr className="text-muted-foreground border-b text-xs">
                  <th
                    scope="col"
                    className="py-1.5 pr-3 text-left font-normal"
                  />
                  {rows.map((row) => (
                    <th
                      key={row.supplierId}
                      scope="col"
                      className="text-foreground px-2 py-1.5 text-right font-medium"
                    >
                      {row.supplierName}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y">
                {lines.map((line) => (
                  <tr key={line.label}>
                    <th
                      scope="row"
                      className="text-muted-foreground max-w-28 py-1.5 pr-3 text-left font-normal whitespace-normal"
                    >
                      {line.label}
                    </th>
                    {rows.map((row) => (
                      <td
                        key={row.supplierId}
                        className="px-2 py-1.5 text-right font-medium tabular"
                      >
                        {line.value(row)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-muted-foreground pt-2 text-xs">
            {t('comparison.hint')}
          </p>
        </>
      )}
    </DetailSection>
  )
}
