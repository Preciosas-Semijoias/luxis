'use client'

import { CART_MAX_QUANTITY } from '@/lib/cart'

const stepButton =
  'inline-flex size-11 items-center justify-center rounded-md border border-border text-lg font-medium hover:bg-secondary/60 disabled:pointer-events-none disabled:opacity-50'

// Seletor de quantidade (− / número / +) com alvos de 44 px, limitado a
// 1..CART_MAX_QUANTITY. Os rótulos vêm prontos do chamador (i18n).
export function QuantityStepper({
  value,
  onChange,
  groupLabel,
  decreaseLabel,
  increaseLabel
}: {
  value: number
  onChange: (next: number) => void
  groupLabel: string
  decreaseLabel: string
  increaseLabel: string
}) {
  return (
    <div
      role="group"
      aria-label={groupLabel}
      className="flex items-center gap-1"
    >
      <button
        type="button"
        className={stepButton}
        aria-label={decreaseLabel}
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        −
      </button>
      <span
        aria-live="polite"
        className="min-w-8 text-center text-lg font-medium"
      >
        {value}
      </span>
      <button
        type="button"
        className={stepButton}
        aria-label={increaseLabel}
        disabled={value >= CART_MAX_QUANTITY}
        onClick={() => onChange(value + 1)}
      >
        +
      </button>
    </div>
  )
}
