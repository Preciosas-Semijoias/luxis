'use client'

import { useCallback, useEffect, useMemo, useSyncExternalStore } from 'react'
import {
  type AppNotification,
  EMPTY_MARKS,
  isDismissed,
  isRead,
  markNotifications,
  type NotificationMarks,
  parseMarks,
  pruneMarks
} from '@/components/dashboard/attention'

/**
 * Pequeno armazenamento em localStorage compartilhado entre o sino e a
 * página de notificações (os dois podem estar na tela ao mesmo tempo), com
 * sincronização entre abas pelo evento `storage`.
 */
const listeners = new Set<() => void>()
const cache = new Map<string, string | null>()

function read(key: string): string | null {
  if (!cache.has(key)) {
    try {
      cache.set(key, localStorage.getItem(key))
    } catch {
      cache.set(key, null)
    }
  }
  return cache.get(key) ?? null
}

function write(key: string, value: string) {
  cache.set(key, value)
  try {
    localStorage.setItem(key, value)
  } catch {
    // modo privado/sem espaço: vale só para esta sessão
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  const onStorage = (event: StorageEvent) => {
    if (!event.key) return
    cache.delete(event.key)
    listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}

function useStoredString(key: string) {
  return useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null
  )
}

export function useNotificationMarks(
  storageKey: string,
  notifications: AppNotification[],
  /** Lista completa e sem erro: só então limpa marcas antigas. */
  complete: boolean
) {
  const key = `preciosas:notifications:${storageKey}`
  const raw = useStoredString(key)
  const marks = useMemo(() => parseMarks(raw), [raw])

  const update = useCallback(
    (fn: (current: NotificationMarks) => NotificationMarks) => {
      write(key, JSON.stringify(fn(parseMarks(read(key)))))
    },
    [key]
  )

  // Limpa marcas de notificações que já não existem (só com a lista pronta).
  useEffect(() => {
    if (!complete || raw === null) return
    const pruned = pruneMarks(marks, notifications)
    const size = (m: NotificationMarks) =>
      Object.keys(m.read).length + Object.keys(m.dismissed).length
    if (size(pruned) !== size(marks)) write(key, JSON.stringify(pruned))
  }, [complete, raw, marks, notifications, key])

  const visible = notifications.filter((n) => !isDismissed(n, marks))
  const dismissedCount = notifications.length - visible.length
  const unread = visible.filter((n) => !isRead(n, marks))

  return {
    marks,
    visible,
    unread,
    dismissedCount,
    isRead: (n: AppNotification) => isRead(n, marks),
    markRead: (list: AppNotification[]) =>
      update((m) => markNotifications(m, list, 'read')),
    dismiss: (list: AppNotification[]) =>
      update((m) => markNotifications(m, list, 'dismissed')),
    restoreDismissed: () => update((m) => ({ ...m, dismissed: {} })),
    reset: () => write(key, JSON.stringify(EMPTY_MARKS))
  }
}

export type HomeView = 'quick' | 'notifications'
const HOME_VIEW_KEY = 'preciosas:home-view'

/** Visualização escolhida na tela inicial (acesso rápido ou notificações). */
export function useHomeView() {
  const raw = useStoredString(HOME_VIEW_KEY)
  const view: HomeView = raw === 'notifications' ? 'notifications' : 'quick'
  const setView = useCallback(
    (next: HomeView) => write(HOME_VIEW_KEY, next),
    []
  )
  return [view, setView] as const
}
