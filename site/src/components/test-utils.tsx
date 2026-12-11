import { render } from '@testing-library/react'
import { NextIntlClientProvider } from 'next-intl'
import type { ReactElement, ReactNode } from 'react'
import messages from '@/messages/pt-BR.json'

function Providers({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="pt-BR" messages={messages}>
      {children}
    </NextIntlClientProvider>
  )
}

// Renderiza com as mensagens reais de pt-BR (os testes leem o mesmo texto da interface).
// `wrapper` faz o `rerender` manter o provider.
// jsdom não tem matchMedia, ResizeObserver nem PointerEvent/pointer capture,
// que o vaul (Radix) usa. Largura de desktop por padrão (painel lateral).
if (typeof window !== 'undefined') {
  if (!window.matchMedia) {
    window.matchMedia = (query: string) =>
      ({
        matches: /min-width/.test(query),
        media: query,
        onchange: null,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => false
      }) as MediaQueryList
  }
  if (!window.ResizeObserver) {
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  }
  const el = Element.prototype
  el.setPointerCapture ??= () => {}
  el.releasePointerCapture ??= () => {}
  el.hasPointerCapture ??= () => false
  el.scrollIntoView ??= () => {}
}

export function renderIntl(ui: ReactElement) {
  return render(ui, { wrapper: Providers })
}
