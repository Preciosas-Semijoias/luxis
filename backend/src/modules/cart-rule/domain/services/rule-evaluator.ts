import type {
  CartHint,
  EngineContext,
  EngineLine,
  EngineRule,
  RuleResult
} from '@/modules/cart-rule/domain/cart-rule.types'

/** Linha elegível com o valor que ainda resta depois das regras anteriores. */
export interface EvalLine extends EngineLine {
  remainingCents: number
}

export interface EvaluatorInput {
  rule: EngineRule
  ctx: EngineContext
  /** Linhas do escopo da regra (escopo + excludePromoted), na ordem do carrinho. */
  eligible: EvalLine[]
  /** Valor original (sem descontos de outras regras) das linhas elegíveis. */
  subtotalCents: number
  /** Peças nas linhas elegíveis. */
  items: number
}

export interface Evaluation {
  result: RuleResult | null
  hints: CartHint[]
}

export type RuleEvaluator = (input: EvaluatorInput) => Evaluation
