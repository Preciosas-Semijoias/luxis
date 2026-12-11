import { create } from 'zustand'
import { persist } from 'zustand/middleware'

type SidebarGroupsState = {
  /** Grupos recolhidos pela usuária (`escopo:grupo` → true). O padrão é tudo aberto. */
  closed: Record<string, boolean>
  /** Aberto à força enquanto o tour guiado aponta para itens do menu. */
  forceOpen: boolean
  setOpen: (id: string, open: boolean) => void
  setForceOpen: (value: boolean) => void
}

export const useSidebarGroups = create<SidebarGroupsState>()(
  persist(
    (set) => ({
      closed: {},
      forceOpen: false,
      setOpen: (id, open) =>
        set((s) => {
          const closed = { ...s.closed }
          if (open) delete closed[id]
          else closed[id] = true
          return { closed }
        }),
      setForceOpen: (value) => set({ forceOpen: value })
    }),
    { name: 'sidebar-groups', partialize: (s) => ({ closed: s.closed }) }
  )
)
