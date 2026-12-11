'use client'

import { type ReactNode, useEffect, useState } from 'react'
import { can } from '@/lib/permissions'
import { useAuthStore } from '@/stores/use-auth-store'

/**
 * Combinado, conferência e comparação são só da administração (ADMIN e
 * ASSISTANT). Quem não tem acesso não vê a seção e nenhuma API é chamada: o
 * conteúdo (e seus hooks) só monta depois da checagem.
 */
export function SpecsGate({ children }: { children: ReactNode }) {
  const storedRole = useAuthStore((state) => state.user?.role)
  // Só confia no papel depois de montar: evita hidratação divergente e chamadas de quem não pode.
  const [mounted, setMounted] = useState(false)
  useEffect(() => setMounted(true), [])
  if (!mounted || !can(storedRole, 'read', 'specs')) return null
  return <>{children}</>
}
