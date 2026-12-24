'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { Copy, Share2 } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import type { CatalogLinkResponseDto } from '@/api/model'
import {
  getGetMyCatalogLinkQueryKey,
  useDisableMyCatalogLink,
  useGetMyCatalogLink,
  useRotateMyCatalogLink
} from '@/api/users/users'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle
} from '@/components/ui/alert-dialog'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from '@/components/ui/dialog'
import { ErrorState } from '@/components/ui/error-state'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ApiError } from '@/lib/api-client'
import { siteResellerCatalogUrl } from '@/lib/catalog-page'
import { unwrapResponse } from '@/lib/unwrap-response'
import { useAuthStore } from '@/stores/use-auth-store'

/** Link do catálogo da própria revendedora (`/r/<código>` no site). */
export function ShareCatalogButton() {
  const t = useTranslations('CatalogShare')
  const isReseller = useAuthStore((state) => state.user?.role === 'RESELLER')

  if (!isReseller) return null

  return (
    <Dialog>
      <DialogTrigger asChild>
        {/* No celular o cabeçalho não comporta o rótulo: fica só o ícone. */}
        <Button
          variant="outline"
          size="sm"
          className="min-h-11 min-w-11 md:min-h-8 md:min-w-0"
          aria-label={t('button')}
        >
          <Share2 />
          <span className="hidden sm:inline">{t('button')}</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t('button')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        {/* Só monta com o diálogo aberto: a consulta não roda antes disso. */}
        <CatalogLink />
      </DialogContent>
    </Dialog>
  )
}

function CatalogLink() {
  const t = useTranslations('CatalogShare')
  const queryClient = useQueryClient()
  // A ação fica guardada ao fechar: o texto não muda durante a animação.
  const [action, setAction] = useState<'rotate' | 'disable'>('rotate')
  const [confirming, setConfirming] = useState(false)
  const [phoneRequired, setPhoneRequired] = useState(false)
  const link = useGetMyCatalogLink()

  const save = (response: unknown) =>
    queryClient.setQueryData(getGetMyCatalogLinkQueryKey(), response)
  const fail = (error: unknown) => {
    // O código vem em `error` no corpo do 409.
    if (error instanceof ApiError && error.data?.error === 'PHONE_REQUIRED') {
      setPhoneRequired(true)
    } else {
      toast.error(t('saveError'))
    }
  }
  const rotate = useRotateMyCatalogLink({
    mutation: { onSuccess: save, onError: fail }
  })
  const disable = useDisableMyCatalogLink({
    mutation: { onSuccess: save, onError: fail }
  })
  const busy = rotate.isPending || disable.isPending

  if (link.isError) return <ErrorState onRetry={() => link.refetch()} />
  const data = unwrapResponse<CatalogLinkResponseDto>(link.data)
  if (!data) return <Skeleton className="h-9 w-full" />

  const url = data.code ? siteResellerCatalogUrl(data.code) : null

  const generate = () => {
    setPhoneRequired(false)
    rotate.mutate()
  }

  const ask = (next: 'rotate' | 'disable') => {
    setAction(next)
    setConfirming(true)
  }

  const copy = async () => {
    if (!url) return
    try {
      await navigator.clipboard.writeText(url)
      toast.success(t('copied'))
    } catch {
      toast.error(t('copyError'))
    }
  }

  return (
    <div className="space-y-3">
      {url ? (
        <>
          <div className="flex gap-2">
            <Input
              readOnly
              aria-label={t('linkLabel')}
              value={url}
              onFocus={(event) => event.target.select()}
            />
            <Button type="button" onClick={copy}>
              <Copy />
              {t('copy')}
            </Button>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => ask('rotate')}
            >
              {t('rotate')}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => ask('disable')}
            >
              {t('disable')}
            </Button>
          </div>
        </>
      ) : (
        <>
          <p className="text-muted-foreground text-sm">{t('enableNotice')}</p>
          <Button
            type="button"
            className="min-h-11 w-full"
            disabled={busy}
            onClick={generate}
          >
            {t('enable')}
          </Button>
        </>
      )}

      {phoneRequired ? (
        <p role="alert" className="text-destructive text-sm">
          {t('phoneRequired')}
        </p>
      ) : null}

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {t(action === 'disable' ? 'disableTitle' : 'rotateTitle')}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {t(action === 'disable' ? 'disableWarning' : 'rotateWarning')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                action === 'disable' ? disable.mutate() : generate()
              }
            >
              {t(action === 'disable' ? 'disableConfirm' : 'rotateConfirm')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
