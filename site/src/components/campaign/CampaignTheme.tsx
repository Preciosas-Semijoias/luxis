const KEY_RE = /^--color-[a-z-]+$/
const VALUE_RE = /^#[0-9a-f]{6}$/

// So variaveis `--color-*` com `#rrggbb` passam: o resto (inclusive `</style>`
// ou `url(...)`) e descartado, entao o CSS emitido nunca carrega conteudo livre.
export function themeToCss(
  theme: Record<string, string> | undefined
): string | null {
  if (!theme) return null
  const decls = Object.entries(theme)
    .filter(([k, v]) => KEY_RE.test(k) && VALUE_RE.test(v))
    .map(([k, v]) => `${k}:${v}`)
  return decls.length > 0 ? `:root{${decls.join(';')}}` : null
}

// Tema da campanha ativa: sobrescreve os tokens do @theme em :root.
export function CampaignTheme({
  theme
}: {
  theme: Record<string, string> | undefined
}) {
  const css = themeToCss(theme)
  if (!css) return null
  return <style dangerouslySetInnerHTML={{ __html: css }} />
}
