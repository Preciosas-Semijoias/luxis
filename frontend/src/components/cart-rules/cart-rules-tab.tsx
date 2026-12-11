'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { CartRuleDraftDto, CartRuleDto } from '@/api/model'
import { CartRuleFormDialog } from '@/components/cart-rules/cart-rule-form-dialog'
import { CartRulesTable } from '@/components/cart-rules/cart-rules-table'
import { useCreateIntent } from '@/components/layout/command-menu'
import { HeaderActions } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { useCartRuleActions } from '@/hooks/use-cart-rules'
import {
  type CartRuleFormValues,
  toCreateDto,
  toUpdateDto
} from '@/lib/cart-rules'

type FormState = {
  /** Muda a cada abertura: o formulário remonta com os valores novos. */
  key: number
  rule?: CartRuleDto
  draft?: CartRuleDraftDto
}

/** Aba "Regras e cupons" (só ADMIN): lista com painel de detalhe e formulário lateral. */
export function CartRulesTab() {
  const t = useTranslations('CartRules')
  const actions = useCartRuleActions()
  const [form, setForm] = useState<FormState | null>(null)
  const [opened, setOpened] = useState(0)

  const open = (next: Omit<FormState, 'key'> = {}) => {
    setOpened((n) => n + 1)
    setForm({ key: opened + 1, ...next })
  }
  useCreateIntent(() => open())

  const save = async (values: CartRuleFormValues) => {
    if (form?.rule) {
      await actions.update(form.rule.id, toUpdateDto(values, form.rule))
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

      <CartRulesTable
        onEdit={(rule) => open({ rule })}
        onEnd={actions.end}
        onDuplicate={async (id) => open({ draft: await actions.duplicate(id) })}
      />

      {form && (
        <CartRuleFormDialog
          key={form.key}
          open
          onClose={() => setForm(null)}
          rule={form.rule}
          draft={form.draft}
          onSubmit={save}
        />
      )}
    </>
  )
}
