'use client'

// Painel de desenvolvimento: só é carregado fora de produção (ver
// dev-tools-mount.tsx). Texto fixo em pt de propósito: é ferramenta interna.

import { useState } from 'react'
import { toast } from 'sonner'
import { Wrench, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/use-auth-store'
import { useRouter } from '@/lib/i18n/navigation'

const DEV_PASSWORD = process.env.NEXT_PUBLIC_DEV_PASSWORD
const MOCKS_URL = process.env.NEXT_PUBLIC_MOCKS_URL ?? 'http://localhost:4010'
const MAILPIT_URL =
  process.env.NEXT_PUBLIC_MAILPIT_URL ?? 'http://localhost:8025'

// Mesmas contas criadas pelo seed de desenvolvimento (npm run dev:reset)
const PROFILES = [
  { label: 'Administradora', email: 'admin@preciosas.dev', area: '/home' },
  { label: 'Suporte', email: 'suporte@preciosas.dev', area: '/home' },
  {
    label: 'Marina (revendedora)',
    email: 'marina@preciosas.dev',
    area: '/my-space'
  },
  {
    label: 'Renata (revendedora)',
    email: 'renata@preciosas.dev',
    area: '/my-space'
  },
  {
    label: 'Júlia (revendedora)',
    email: 'julia@preciosas.dev',
    area: '/my-space'
  }
] as const

export default function DevTools() {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const { user, login, logout } = useAuthStore()
  const router = useRouter()

  const loginAs = async (profile: (typeof PROFILES)[number]) => {
    if (!DEV_PASSWORD) return
    setBusy(profile.email)
    try {
      if (user) logout()
      await login({ email: profile.email, password: DEV_PASSWORD })
      toast.success(`Entrou como ${profile.label}`)
      setOpen(false)
      router.push(profile.area)
    } catch (error) {
      toast.error(
        `Não deu para entrar como ${profile.label}. Rodou o seed (npm run dev:reset)? ${
          error instanceof Error ? error.message : ''
        }`
      )
    } finally {
      setBusy(null)
    }
  }

  const simulateColdStart = async () => {
    await fetch('/api/dev/cold-start?ms=25000', { method: 'POST' })
    toast.info(
      'A próxima chamada ao servidor vai demorar 25 s, como o servidor gratuito acordando. Navegue para outra tela.'
    )
    setOpen(false)
  }

  const resetTour = () => {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('preciosas-onboarding-complete'))
        localStorage.removeItem(key)
    }
    toast.success('Tour reiniciado. Recarregue a página.')
  }

  return (
    <div className="fixed bottom-[max(0.75rem,env(safe-area-inset-bottom))] left-3 z-[100] print:hidden">
      {open ? (
        <div className="bg-background w-72 max-w-[calc(100vw-1.5rem)] space-y-3 rounded-xl border p-4 text-sm shadow-2xl">
          <div className="flex items-center justify-between">
            <strong>Ferramentas de dev</strong>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Fechar"
              onClick={() => setOpen(false)}
            >
              <X className="size-4" />
            </Button>
          </div>
          <p className="text-muted-foreground text-xs">
            {user ? `Logada: ${user.email} (${user.role})` : 'Ninguém logado'}
          </p>

          <div className="space-y-1.5">
            <p className="font-medium">Entrar como</p>
            {DEV_PASSWORD ? (
              PROFILES.map((profile) => (
                <Button
                  key={profile.email}
                  variant="outline"
                  className="w-full justify-start"
                  loading={busy === profile.email}
                  disabled={busy !== null}
                  onClick={() => loginAs(profile)}
                >
                  {profile.label}
                </Button>
              ))
            ) : (
              <p className="text-muted-foreground text-xs">
                Defina NEXT_PUBLIC_DEV_PASSWORD para o login rápido.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <p className="font-medium">Simular</p>
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={simulateColdStart}
            >
              Servidor dormindo (25 s)
            </Button>
            <Button
              variant="outline"
              className="w-full justify-start"
              onClick={resetTour}
            >
              Rever tour de primeiro acesso
            </Button>
          </div>

          <div className="flex flex-col gap-1 pt-1">
            <a
              className="text-primary underline"
              href={MOCKS_URL}
              target="_blank"
              rel="noreferrer"
            >
              Painel dos serviços simulados (imagens e e-mails)
            </a>
            <a
              className="text-primary underline"
              href={MAILPIT_URL}
              target="_blank"
              rel="noreferrer"
            >
              Caixa de e-mails (Mailpit)
            </a>
          </div>
        </div>
      ) : (
        <Button
          size="icon"
          variant="outline"
          aria-label="Ferramentas de desenvolvimento"
          className="rounded-full opacity-70 shadow-lg hover:opacity-100"
          onClick={() => setOpen(true)}
        >
          <Wrench className="size-4" />
        </Button>
      )}
    </div>
  )
}
