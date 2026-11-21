import type { Prompt } from './models'
import {
  isEolPromptTag,
  isGroupPromptTag,
  isLoraPromptTag,
  isMonoPromptTag,
  isSpecialPromptTag,
} from './prompt-tag'
import type { PromptTag } from './prompt-tag'

/** Prompt texts referenced by a single editor tag (groups expand to their members). */
export function promptTagTexts(tag: PromptTag): string[] {
  if (isGroupPromptTag(tag)) {
    return tag.subTags.map((sub) => sub.text)
  }
  if (isMonoPromptTag(tag) || isLoraPromptTag(tag) || isSpecialPromptTag(tag)) {
    return [tag.text]
  }
  return []
}

/** Label shown in previews; EOL tags have no text and are skipped by callers. */
export function promptTagLabel(tag: PromptTag): string | null {
  if (isEolPromptTag(tag)) {
    return null
  }
  return tag.text
}

/** Distinct prompt ids referenced by the given editor arrays. */
export function collectUsedPromptIds(
  positive: PromptTag[],
  negative: PromptTag[],
  prompts: Prompt[],
): string[] {
  const texts = new Set<string>()
  for (const tag of positive) {
    for (const text of promptTagTexts(tag)) {
      texts.add(text)
    }
  }
  for (const tag of negative) {
    for (const text of promptTagTexts(tag)) {
      texts.add(text)
    }
  }
  const ids: string[] = []
  for (const prompt of prompts) {
    if (texts.has(prompt.text)) {
      ids.push(prompt.id)
    }
  }
  return ids
}
