export interface WebuiSetting {
  key: string
  value: string
}

export interface WebuiMetadata {
  positive: string
  negative: string
  settings: WebuiSetting[]
  rawSettings: string
}

/**
 * Parses the single `parameters` text chunk written by Stable Diffusion WebUI
 * (A1111/Forge): prompts, an optional `Negative prompt:` block, then one
 * `Steps: ...` settings line.
 */
export function parseWebuiParameters(input: string): WebuiMetadata | null {
  const text = input.replace(/\r\n/g, '\n')
  if (text.trim().length === 0) {
    return null
  }

  const negativeMarker = '\nNegative prompt:'
  const negativeIndex = text.indexOf(negativeMarker)
  const settingsStartsAtLineStart = text.startsWith('Steps: ')
  const settingsIndex = settingsStartsAtLineStart ? 0 : text.lastIndexOf('\nSteps: ')

  let positiveEnd = text.length
  if (negativeIndex >= 0) {
    positiveEnd = Math.min(positiveEnd, negativeIndex)
  }
  if (settingsIndex >= 0) {
    positiveEnd = Math.min(positiveEnd, settingsIndex)
  }

  let negative = ''
  if (negativeIndex >= 0) {
    const negativeStart = negativeIndex + negativeMarker.length
    const negativeEnd =
      settingsIndex > negativeIndex && settingsIndex >= 0 ? settingsIndex : text.length
    negative = text.slice(negativeStart, negativeEnd).trim()
  }

  const settingsStart = settingsIndex >= 0 ? settingsIndex + (settingsStartsAtLineStart ? 0 : 1) : -1
  const rawSettings = settingsStart >= 0 ? text.slice(settingsStart).trim() : ''

  return {
    positive: text.slice(0, positiveEnd).trim(),
    negative,
    settings: rawSettings ? splitSettings(rawSettings) : [],
    rawSettings,
  }
}

/** Splits on commas outside quotes/brackets so Lora hashes and lists survive. */
export function splitSettings(line: string): WebuiSetting[] {
  const parts: string[] = []
  let current = ''
  let quote = false
  let depth = 0
  let escaped = false

  for (const char of line) {
    if (escaped) {
      current += char
      escaped = false
      continue
    }
    if (char === '\\') {
      current += char
      escaped = true
      continue
    }
    if (char === '"') {
      quote = !quote
      current += char
      continue
    }
    if (!quote) {
      if (char === '(' || char === '[' || char === '{') {
        depth++
      } else if (char === ')' || char === ']' || char === '}') {
        depth = Math.max(0, depth - 1)
      } else if (char === ',' && depth === 0) {
        parts.push(current)
        current = ''
        continue
      }
    }
    current += char
  }
  parts.push(current)

  return parts
    .map((part) => part.trim())
    .filter((part) => part.length > 0)
    .map((part) => {
      const separator = part.indexOf(':')
      if (separator < 0) {
        return { key: part, value: '' }
      }
      return {
        key: part.slice(0, separator).trim(),
        value: part.slice(separator + 1).trim(),
      }
    })
}
