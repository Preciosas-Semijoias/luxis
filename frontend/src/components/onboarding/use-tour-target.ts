'use client'

import { useEffect, useRef, useState } from 'react'
import { useSidebar } from '@/components/ui/sidebar'
import { useSidebarGroups } from '@/stores/use-sidebar-groups'
import {
  isRectVisible,
  type Rect,
  scrollDeltaToReveal,
  type Size,
  unionRect
} from './tour-geometry'
import type { TourStep } from './tour-steps'

/** Tempo máximo esperando o alvo aparecer (menu abrindo, página carregando). */
const FIND_TIMEOUT_MS = 1500
/** Quadros seguidos com o alvo parado para considerar a animação encerrada. */
const STABLE_FRAMES = 3

export type TargetStatus = 'idle' | 'searching' | 'found' | 'missing'

function viewportSize(): Size {
  return { width: window.innerWidth, height: window.innerHeight }
}

function toRect(el: Element): Rect {
  const r = el.getBoundingClientRect()
  return { top: r.top, left: r.left, width: r.width, height: r.height }
}

function sameRect(a: Rect, b: Rect) {
  return (
    Math.abs(a.top - b.top) < 0.5 &&
    Math.abs(a.left - b.left) < 0.5 &&
    Math.abs(a.width - b.width) < 0.5 &&
    Math.abs(a.height - b.height) < 0.5
  )
}

/** Primeiro elemento visível que casa com algum seletor, na ordem dada. */
export function resolveTourTarget(selectors: string[] = []): Element | null {
  const viewport = viewportSize()
  for (const selector of selectors) {
    for (const el of document.querySelectorAll(selector)) {
      const style = window.getComputedStyle(el)
      if (style.visibility === 'hidden' || style.display === 'none') continue
      if (isRectVisible(toRect(el), viewport)) return el
    }
  }
  return null
}

function scrollParent(el: Element): Element | null {
  let node = el.parentElement
  while (node && node !== document.body) {
    const { overflowY } = window.getComputedStyle(node)
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight
    ) {
      return node
    }
    node = node.parentElement
  }
  return null
}

function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
}

/** Folga entre o alvo e a borda do contêiner rolável que o corta. */
const CONTAINER_PADDING = 8

/**
 * Rola o contêiner do alvo até ele ficar livre do cabeçalho e do sheet e
 * também inteiro dentro do próprio contêiner (ex.: lista da sidebar, cortada
 * pelo rodapé mesmo com o alvo dentro da janela).
 */
function reveal(el: Element, rect: Rect, bottomInset: number) {
  const parent = scrollParent(el)
  let delta = scrollDeltaToReveal(rect, viewportSize(), {
    topInset: 64,
    bottomInset
  })
  if (parent) {
    const box = parent.getBoundingClientRect()
    const overBottom = rect.top + rect.height - (box.bottom - CONTAINER_PADDING)
    const overTop = rect.top - (box.top + CONTAINER_PADDING)
    if (delta === 0) {
      if (overBottom > 0) delta = overBottom
      else if (overTop < 0) delta = overTop
    } else if (delta > 0) {
      delta = Math.max(delta, overBottom)
    } else {
      delta = Math.min(delta, overTop)
    }
  }
  if (delta === 0) return
  const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth'
  if (parent) parent.scrollBy({ top: delta, behavior })
  else window.scrollBy({ top: delta, behavior })
}

/**
 * Acha o elemento do passo, abre o menu quando ele mora na sidebar (celular)
 * ou expande a sidebar recolhida (desktop), rola até ele e acompanha a
 * posição. Sem alvo visível em ~1,5 s, devolve `missing` e o passo vira um
 * cartão centrado.
 */
export function useTourTarget(
  step: TourStep | undefined,
  active: boolean,
  bottomInset: number
) {
  const { isMobile, openMobile, setOpenMobile, open, setOpen } = useSidebar()
  const [rect, setRect] = useState<Rect | null>(null)
  const [status, setStatus] = useState<TargetStatus>('idle')
  const openedMobileRef = useRef(false)
  const expandedRef = useRef(false)
  const insetRef = useRef(bottomInset)
  insetRef.current = bottomInset

  const needsSidebar = Boolean(
    active && step?.kind === 'spot' && step.inSidebar
  )

  // Grupos recolhidos do menu escondem os itens: o tour os mantém abertos
  // enquanto aponta para o menu (a escolha da usuária não é alterada).
  useEffect(() => {
    useSidebarGroups.getState().setForceOpen(needsSidebar)
    return () => useSidebarGroups.getState().setForceOpen(false)
  }, [needsSidebar])

  // Abre/fecha o menu conforme o passo e devolve como estava ao terminar.
  useEffect(() => {
    if (needsSidebar) {
      if (isMobile && !openMobile) {
        openedMobileRef.current = true
        setOpenMobile(true)
      }
      if (!isMobile && !open) {
        expandedRef.current = true
        setOpen(true)
      }
      return
    }
    if (openedMobileRef.current) {
      openedMobileRef.current = false
      setOpenMobile(false)
    }
    if (!active && expandedRef.current) {
      expandedRef.current = false
      setOpen(false)
    }
  }, [needsSidebar, active, isMobile, openMobile, open, setOpenMobile, setOpen])

  // Ao desmontar (tour concluído ou pulado), devolve o menu como estava.
  const restoreRef = useRef({ setOpenMobile, setOpen })
  restoreRef.current = { setOpenMobile, setOpen }
  useEffect(
    () => () => {
      if (openedMobileRef.current) restoreRef.current.setOpenMobile(false)
      if (expandedRef.current) restoreRef.current.setOpen(false)
      openedMobileRef.current = false
      expandedRef.current = false
    },
    []
  )

  const selectorsKey = step?.target?.join('|') ?? ''
  const alsoKey = step?.also?.join('|') ?? ''
  const isSpot = active && step?.kind === 'spot'

  useEffect(() => {
    if (!isSpot) {
      setRect(null)
      setStatus('idle')
      return
    }
    const selectors = selectorsKey.split('|').filter(Boolean)
    const alsoSelectors = alsoKey.split('|').filter(Boolean)
    // O recorte cobre o alvo e, se houver, os elementos extras visíveis.
    const measure = (el: Element) => {
      const extra = alsoSelectors.length
        ? resolveTourTarget(alsoSelectors)
        : null
      return extra ? unionRect(toRect(el), toRect(extra)) : toRect(el)
    }
    setStatus('searching')

    let frame = 0
    let cancelled = false
    let revealed = false
    let stableCount = 0
    let last: Rect | null = null
    let found: Element | null = null
    const startedAt = performance.now()
    const cleanups: (() => void)[] = []

    const track = (el: Element) => {
      let pending = 0
      const update = () => {
        cancelAnimationFrame(pending)
        pending = requestAnimationFrame(() => {
          const next = measure(el)
          if (!el.isConnected || !isRectVisible(next, viewportSize())) {
            setStatus('missing')
            setRect(null)
            return
          }
          setRect(next)
          setStatus('found')
        })
      }
      window.addEventListener('resize', update)
      window.addEventListener('scroll', update, true)
      const observer =
        typeof ResizeObserver === 'undefined'
          ? null
          : new ResizeObserver(update)
      observer?.observe(el)
      cleanups.push(() => {
        cancelAnimationFrame(pending)
        window.removeEventListener('resize', update)
        window.removeEventListener('scroll', update, true)
        observer?.disconnect()
      })
    }

    const tick = () => {
      if (cancelled) return
      const elapsed = performance.now() - startedAt
      const el = found?.isConnected ? found : resolveTourTarget(selectors)
      if (el) {
        found = el
        if (!revealed) {
          revealed = true
          reveal(el, measure(el), insetRef.current)
        }
        const current = measure(el)
        stableCount = last && sameRect(last, current) ? stableCount + 1 : 0
        last = current
        if (stableCount >= STABLE_FRAMES) {
          setRect(current)
          setStatus('found')
          track(el)
          return
        }
      }
      if (elapsed > FIND_TIMEOUT_MS) {
        if (found && last && isRectVisible(last, viewportSize())) {
          setRect(last)
          setStatus('found')
          track(found)
        } else {
          setRect(null)
          setStatus('missing')
        }
        return
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)

    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
      for (const cleanup of cleanups) cleanup()
    }
  }, [isSpot, selectorsKey, alsoKey])

  return { rect, status, isMobile }
}
