/** Instante agendado (dia + hora local) ou null se faltar ou for inválido. */
export function scheduledAt(values: {
  scheduleDate: string
  scheduleTime: string
}): Date | null {
  const day = new Date(values.scheduleDate)
  const match = /^(\d{2}):(\d{2})$/.exec(values.scheduleTime)
  if (!values.scheduleDate || Number.isNaN(day.getTime()) || !match) return null
  const at = new Date(day)
  at.setHours(Number(match[1]), Number(match[2]), 0, 0)
  return at
}
