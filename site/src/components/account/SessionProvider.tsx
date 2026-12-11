'use client'

import {
  createContext,
  type ReactNode,
  useContext,
  useEffect,
  useMemo,
  useState
} from 'react'
import { checkSession } from '@/lib/account-api'

// "unknown" é o estado inicial (servidor e primeira pintura): a interface
// mostra um espaço neutro em vez de piscar "Entrar" para quem já está logada.
export type SessionStatus = 'unknown' | 'anonymous' | 'authenticated'

type SessionContextValue = {
  status: SessionStatus
  setStatus: (status: SessionStatus) => void
}

const SessionContext = createContext<SessionContextValue>({
  status: 'unknown',
  setStatus: () => undefined
})

// Consulta `GET /auth/session` no navegador (a página continua estática/ISR:
// nenhum cookie é lido no servidor).
export function SessionProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SessionStatus>('unknown')

  useEffect(() => {
    let alive = true
    checkSession().then((ok) => {
      if (alive) setStatus(ok ? 'authenticated' : 'anonymous')
    })
    return () => {
      alive = false
    }
  }, [])

  const value = useMemo(() => ({ status, setStatus }), [status])
  return (
    <SessionContext.Provider value={value}>{children}</SessionContext.Provider>
  )
}

export const useSession = () => useContext(SessionContext)
