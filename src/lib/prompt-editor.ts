import type { PromptTag } from './prompt-tag'

export type EditorSide = 'positive' | 'negative'

/**
 * Builds a partial workspace update for exactly one direction. Keeping the two
 * sides in separate patches is what guarantees switching directions can never
 * overwrite the other side.
 */
export function directionPatch(
  side: EditorSide,
  tags: PromptTag[],
): { positive?: PromptTag[]; negative?: PromptTag[] } {
  return side === 'positive' ? { positive: tags } : { negative: tags }
}
