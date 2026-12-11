'use client'

import { CircleCheck, TriangleAlert } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import type { CatalogHealth } from '@/lib/catalog-health'

type CatalogHealthProps = {
  health: CatalogHealth
  /** Abre o catálogo do modelo para corrigir. */
  onOpenModel: (modelId: string) => void
}

/** Relatório de saúde do catálogo (R6): publicados sem foto ou sem estoque. */
export function CatalogHealthReport({
  health,
  onOpenModel
}: CatalogHealthProps) {
  const t = useTranslations('CatalogAdmin.health')

  if (health.issues.length === 0) {
    return (
      <p className="text-muted-foreground flex items-center gap-2 px-4 py-3 text-sm">
        <CircleCheck className="size-4 shrink-0" />
        {t('allGood', { count: health.publishedCount })}
      </p>
    )
  }

  return (
    <section aria-label={t('title')} className="flex flex-col gap-2 p-4">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <TriangleAlert className="size-4 shrink-0" />
        {t('summary', {
          count: health.issues.length,
          published: health.publishedCount
        })}
      </h3>
      <ul className="flex flex-col gap-1">
        {health.issues.map((issue) => (
          <li
            key={issue.modelId}
            className="flex items-center justify-between gap-2 rounded-lg border px-3 py-2"
          >
            <div className="min-w-0 text-sm">
              <p className="truncate font-medium">{issue.name}</p>
              <p className="text-muted-foreground text-xs">
                {[
                  issue.noPhoto ? t('noPhoto') : null,
                  issue.noStock ? t('noStock') : null
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            </div>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-10 shrink-0"
              onClick={() => onOpenModel(issue.modelId)}
            >
              {t('fix')}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
