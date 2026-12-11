'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { PromotionDraftDto, PromotionDto } from '@/api/model'
import { useCreateIntent } from '@/components/layout/command-menu'
import { CartRulesTab } from '@/components/cart-rules/cart-rules-tab'
import { HeaderActions } from '@/components/layout/page-shell'
import { PromotionFormDialog } from '@/components/promotions/promotion-form-dialog'
import { PromotionsTable } from '@/components/promotions/promotions-table'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { usePromotionActions } from '@/hooks/use-promotions'
import {
  type PromotionFormValues,
  toCreateDto,
  toUpdateDto
} from '@/lib/promotions'
import { useAuthStore } from '@/stores/use-auth-store'

type FormState = {
  /** Muda a cada abertura: o formulário remonta com os valores novos. */
  key: number
  promotion?: PromotionDto
  draft?: PromotionDraftDto
}

const PANE = 'flex min-h-0 flex-1 flex-col'

/**
 * Promoções (só ADMIN) em duas abas: "Preços por peça" (a promoção de preço
 * por modelo) e "Regras e cupons" (descontos de carrinho).
 */
export function AdminPromotionsPage() {
  const t = useTranslations('Promotions')
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN')
  const [tab, setTab] = useState('prices')

  if (!isAdmin) {
    return <p className="text-muted-foreground p-4 text-sm">{t('adminOnly')}</p>
  }

  return (
    <Tabs value={tab} onValueChange={setTab} className="min-h-0 flex-1 gap-0">
      <div className="bg-background scrollbar-none flex shrink-0 items-center gap-3 overflow-x-auto overflow-y-hidden border-b px-3 py-2 [scrollbar-width:none] md:px-4 [&::-webkit-scrollbar]:hidden">
        <TabsList aria-label={t('title')} className="w-max shrink-0">
          <TabsTrigger value="prices" className="px-3">
            {t('tabs.prices')}
          </TabsTrigger>
          <TabsTrigger value="rules" className="px-3">
            {t('tabs.rules')}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="prices" className={PANE}>
        <PromotionsTab />
      </TabsContent>
      <TabsContent value="rules" className={PANE}>
        <CartRulesTab />
      </TabsContent>
    </Tabs>
  )
}

/** Aba "Preços por peça": lista com painel de detalhe e formulário em painel lateral. */
function PromotionsTab() {
  const t = useTranslations('Promotions')
  const actions = usePromotionActions()
  const [form, setForm] = useState<FormState | null>(null)
  const [opened, setOpened] = useState(0)

  const open = (next: Omit<FormState, 'key'> = {}) => {
    setOpened((n) => n + 1)
    setForm({ key: opened + 1, ...next })
  }
  useCreateIntent(() => open())

  const save = async (values: PromotionFormValues) => {
    if (form?.promotion) {
      await actions.update(
        form.promotion.id,
        toUpdateDto(values, form.promotion)
      )
    } else {
      await actions.create(toCreateDto(values))
    }
  }

  return (
    <>
      <HeaderActions>
        <Button
          size="sm"
          className="min-h-11 md:min-h-8"
          onClick={() => open()}
        >
          <Plus />
          <span className="hidden sm:inline">{t('new')}</span>
          <span className="sr-only sm:hidden">{t('new')}</span>
        </Button>
      </HeaderActions>

      <PromotionsTable
        onEdit={(promotion) => open({ promotion })}
        onEnd={actions.end}
        onDuplicate={async (id) => open({ draft: await actions.duplicate(id) })}
      />

      {form && (
        <PromotionFormDialog
          key={form.key}
          open
          onClose={() => setForm(null)}
          promotion={form.promotion}
          draft={form.draft}
          onSubmit={save}
        />
      )}
    </>
  )
}
