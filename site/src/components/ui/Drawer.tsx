'use client'

import { useTranslations } from 'next-intl'
import {
  type ReactNode,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore
} from 'react'
import { Drawer as Vaul } from 'vaul'
import { cn } from './cn'

type Direction = 'right' | 'bottom'
const LEAVE_FALLBACK_MS = 700
const DESKTOP = '(min-width: 768px)'

// Painel à direita a partir de md, folha do rodapé abaixo disso. No servidor
// (e na hidratação) vale "bottom"; a gaveta só aparece depois de aberta no
// cliente, então não há descompasso de marcação.
function subscribe(callback: () => void) {
  const query = window.matchMedia(DESKTOP)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

function useDirection(): Direction {
  return useSyncExternalStore<Direction>(
    subscribe,
    () => (window.matchMedia(DESKTOP).matches ? 'right' : 'bottom'),
    () => 'bottom'
  )
}

// Gaveta modal sobre o vaul (Radix Dialog por baixo): foco preso e devolvido ao
// gatilho, Esc, rolagem da página travada, animação de entrada e de saída,
// arrastar para fechar. O estado é do pai (`open`/`onClose`).
export function Drawer({
  open,
  onClose,
  title,
  children,
  className
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  className?: string
}) {
  const t = useTranslations('Common')
  const live = useDirection()
  // Girar o aparelho com a gaveta aberta não troca o lado dela no meio do uso.
  const locked = useRef(live)
  if (!open) locked.current = live
  const direction = open ? locked.current : live

  // Os chamadores desmontam a gaveta ao fechar (`onClose` zera o estado deles).
  // Para a animação de saída rodar, o fechamento do usuário (X, Esc, fundo,
  // arrastar) esconde a gaveta primeiro e só avisa o pai quando ela termina.
  const [leaving, setLeaving] = useState(false)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  // Sem <Vaul.Trigger>, o Radix não sabe para onde devolver o foco: guardamos
  // quem tinha o foco quando a gaveta abriu (lido na renderização, antes de o
  // Radix mover o foco para dentro).
  const opener = useRef<HTMLElement | null>(null)
  if (open && !opener.current && typeof document !== 'undefined') {
    const active = document.activeElement
    if (active instanceof HTMLElement && active !== document.body) {
      opener.current = active
    }
  }
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const finish = () => {
    clearTimeout(timer.current)
    timer.current = undefined
    onCloseRef.current()
  }
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (open) setLeaving(false)
  }, [open])

  return (
    <Vaul.Root
      open={open && !leaving}
      onOpenChange={(next) => {
        if (next || leaving) return
        setLeaving(true)
        // Plano B se o fim da animação não vier (movimento reduzido, jsdom).
        timer.current = setTimeout(finish, LEAVE_FALLBACK_MS)
      }}
      onAnimationEnd={(isOpen) => {
        if (!isOpen && leaving) finish()
      }}
      direction={direction}
      // O vaul desliga o foco automático por padrão; sem ele o foco não é preso.
      autoFocus
    >
      <Vaul.Portal>
        <Vaul.Overlay className="fixed inset-0 z-50 bg-[rgb(43_33_24/0.45)]" />
        <Vaul.Content
          aria-describedby={undefined}
          // Foco no painel (não no X): sem anel de foco logo ao abrir.
          onOpenAutoFocus={(event) => {
            event.preventDefault()
            if (event.currentTarget instanceof HTMLElement) {
              event.currentTarget.focus()
            }
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            const target = opener.current
            opener.current = null
            if (target?.isConnected) target.focus()
          }}
          className={cn(
            'group/drawer fixed z-50 flex flex-col bg-background text-text shadow-drawer outline-none',
            'data-[vaul-drawer-direction=bottom]:inset-x-0 data-[vaul-drawer-direction=bottom]:bottom-0 data-[vaul-drawer-direction=bottom]:max-h-[90dvh] data-[vaul-drawer-direction=bottom]:rounded-t-lg',
            'data-[vaul-drawer-direction=right]:inset-y-0 data-[vaul-drawer-direction=right]:right-0 data-[vaul-drawer-direction=right]:w-full data-[vaul-drawer-direction=right]:max-w-md',
            className
          )}
        >
          <div
            aria-hidden="true"
            className="mx-auto mt-2 hidden h-1.5 w-12 shrink-0 rounded-full bg-border group-data-[vaul-drawer-direction=bottom]/drawer:block"
          />
          <div className="flex items-center justify-between gap-4 border-b border-border px-4 py-2 sm:px-6">
            <Vaul.Title className="text-2xl font-semibold text-primary">
              {title}
            </Vaul.Title>
            <Vaul.Close
              aria-label={t('close')}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-md text-text hover:bg-secondary/60"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Vaul.Close>
          </div>
          <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-6">
            {children}
          </div>
        </Vaul.Content>
      </Vaul.Portal>
    </Vaul.Root>
  )
}
