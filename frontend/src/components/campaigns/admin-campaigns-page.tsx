'use client'

import { useState } from 'react'
import { Plus } from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { CampaignDraftDto, CampaignDto } from '@/api/model'
import { CampaignFormDialog } from '@/components/campaigns/campaign-form-dialog'
import { CampaignWindowDialog } from '@/components/campaigns/campaign-window-dialog'
import { CampaignsTable } from '@/components/campaigns/campaigns-table'
import { useCreateIntent } from '@/components/layout/command-menu'
import { HeaderActions } from '@/components/layout/page-shell'
import { Button } from '@/components/ui/button'
import { useCampaignActions } from '@/hooks/use-campaigns'
import {
  type CampaignFormValues,
  toCreateDto,
  toUpdateDto
} from '@/lib/campaigns'
import { useAuthStore } from '@/stores/use-auth-store'

type FormState = {
  /** Muda a cada abertura: o formulário remonta com os valores novos. */
  key: number
  campaign?: CampaignDto
  draft?: CampaignDraftDto
}

/** Campanhas sazonais (só ADMIN): lista com formulário em painel lateral. */
export function AdminCampaignsPage() {
  const t = useTranslations('Campaigns')
  const isAdmin = useAuthStore((state) => state.user?.role === 'ADMIN')
  const actions = useCampaignActions()
  const [form, setForm] = useState<FormState | null>(null)
  const [opened, setOpened] = useState(0)
  const [windowFor, setWindowFor] = useState<{
    campaign: CampaignDto
    endNow: boolean
    key: number
  } | null>(null)

  const open = (next: Omit<FormState, 'key'> = {}) => {
    setOpened((n) => n + 1)
    setForm({ key: opened + 1, ...next })
  }
  useCreateIntent(() => open())

  if (!isAdmin) {
    return <p className="text-muted-foreground p-4 text-sm">{t('adminOnly')}</p>
  }

  const save = async (values: CampaignFormValues) => {
    if (form?.campaign) {
      await actions.update(
        form.campaign.id,
        toUpdateDto(values, { withWindow: false })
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

      <CampaignsTable
        onEdit={(campaign) => open({ campaign })}
        onArchive={actions.archive}
        onDuplicate={async (id) => open({ draft: await actions.duplicate(id) })}
        onChangeWindow={(campaign) =>
          setWindowFor({ campaign, endNow: false, key: Date.now() })
        }
        onEndNow={(campaign) =>
          setWindowFor({ campaign, endNow: true, key: Date.now() })
        }
      />

      {windowFor && (
        <CampaignWindowDialog
          key={windowFor.key}
          open
          campaign={windowFor.campaign}
          endNow={windowFor.endNow}
          onClose={() => setWindowFor(null)}
        />
      )}

      {form && (
        <CampaignFormDialog
          key={form.key}
          open
          onClose={() => setForm(null)}
          campaign={form.campaign}
          draft={form.draft}
          onSubmit={save}
        />
      )}
    </>
  )
}
