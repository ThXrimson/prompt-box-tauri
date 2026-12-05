import { Decimal } from 'decimal.js'

export const DEFAULT_WEIGHT = '1'

export function weightIsDefault(weight: string): boolean {
  if (weight.trim().length === 0) {
    return true
  }
  try {
    const parsed = new Decimal(weight)
    return parsed.equals(DEFAULT_WEIGHT)
  } catch {
    return false
  }
}

export const EOL = '\n'

export const Bracket = {
  Square: 'square',
  Round: 'round',
} as const
export type Bracket = (typeof Bracket)[keyof typeof Bracket]

const openBrackets: Record<Bracket, string> = {
  [Bracket.Square]: '[',
  [Bracket.Round]: '(',
}
const closeBrackets: Record<Bracket, string> = {
  [Bracket.Square]: ']',
  [Bracket.Round]: ')',
}
const openBracketToEnum: Record<string, Bracket> = {
  '[': Bracket.Square,
  '(': Bracket.Round,
}

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (char) => {
    const random = (Math.random() * 16) | 0
    const value = char === 'x' ? random : (random & 0x3) | 0x8
    return value.toString(16)
  })
}

function splitStringIgnoringBrackets(inputString: string): string[] {
  const result: string[] = []
  let currentSegment = ''

  let roundBracketCount = 0
  let squareBracketCount = 0
  for (let i = 0; i < inputString.length; i++) {
    const char = inputString[i]
    if (char === '(') {
      roundBracketCount++
    } else if (char === ')') {
      roundBracketCount--
    } else if (char === '[') {
      squareBracketCount++
    } else if (char === ']') {
      squareBracketCount--
    }
    if (char === ',') {
      if (roundBracketCount === 0 && squareBracketCount === 0) {
        result.push(currentSegment.trim())
        currentSegment = ''
        continue
      }
    }
    currentSegment += char
  }
  if (currentSegment.length > 0) {
    result.push(currentSegment.trim())
  }
  if (roundBracketCount !== 0 || squareBracketCount !== 0) {
    throw new Error('brackets not balanced')
  }
  return result
}

export const PromptTagKind = {
  Mono: 'mono',
  Group: 'group',
  Lora: 'lora',
  Special: 'special',
  Eol: 'eol',
} as const
export type PromptTagKind = (typeof PromptTagKind)[keyof typeof PromptTagKind]

export type PromptTag =
  | MonoPromptTag
  | GroupPromptTag
  | LoraPromptTag
  | SpecialPromptTag
  | EolPromptTag
export type WeightedPromptTag = PromptTag & { weight: string }
export type BracketedPromptTag = PromptTag & { brackets: Bracket[] }
export type SubTagPromptTag = MonoPromptTag | LoraPromptTag

export interface MonoPromptTag {
  id: string
  text: string
  translation: string
  weight: string
  brackets: Bracket[]
  disabled: boolean
  kind: typeof PromptTagKind.Mono
}

export interface SpecialPromptTag {
  id: string
  text: string
  disabled: boolean
  kind: typeof PromptTagKind.Special
}

export interface EolPromptTag {
  id: string
  disabled: boolean
  kind: typeof PromptTagKind.Eol
}

export function newEolPromptTag(): EolPromptTag {
  return {
    id: newId(),
    disabled: false,
    kind: PromptTagKind.Eol,
  }
}

export interface GroupPromptTag {
  id: string
  text: string
  subTags: SubTagPromptTag[]
  disabled: boolean
  collapsed: boolean
  kind: typeof PromptTagKind.Group
}

export interface LoraPromptTag {
  id: string
  text: string
  weight: string
  disabled: boolean
  kind: typeof PromptTagKind.Lora
}

export function isMonoPromptTag(tag: PromptTag): tag is MonoPromptTag {
  return tag.kind === PromptTagKind.Mono
}
export function isGroupPromptTag(tag: PromptTag): tag is GroupPromptTag {
  return tag.kind === PromptTagKind.Group
}
export function isLoraPromptTag(tag: PromptTag): tag is LoraPromptTag {
  return tag.kind === PromptTagKind.Lora
}
export function isLoraString(value: string): boolean {
  const trimmed = value.trim()
  return trimmed.startsWith('<lora:') && trimmed.endsWith('>')
}
export function isSpecialPromptTag(tag: PromptTag): tag is SpecialPromptTag {
  return tag.kind === PromptTagKind.Special
}
export function isEolPromptTag(tag: PromptTag): tag is EolPromptTag {
  return tag.kind === PromptTagKind.Eol
}

function isValidNumber(value: string): boolean {
  try {
    new Decimal(value)
    return true
  } catch {
    return false
  }
}

export function promptTagToString(
  tag: PromptTag,
  includeWeight: boolean = true,
  hideWeightIfDefault: boolean = true,
  includeBrackets: boolean = true,
  ignoreDisabled: boolean = false,
  useTranslation: boolean = false,
): string {
  if (ignoreDisabled && tag.disabled) {
    return ''
  }
  const modifyWeight = (weight: string): string => {
    if (
      !isValidNumber(weight) ||
      (hideWeightIfDefault && weightIsDefault(weight)) ||
      !includeWeight
    ) {
      return ''
    }
    return weight
  }
  if (isMonoPromptTag(tag)) {
    let prefix = tag.brackets.map((bracket) => openBrackets[bracket]).join('')
    let suffix = [...tag.brackets]
      .reverse()
      .map((bracket) => closeBrackets[bracket])
      .join('')
    const weight = modifyWeight(tag.weight)
    const weightStr = prefix.length > 0 && isValidNumber(weight) ? `:${weight}` : ''
    if (!includeBrackets) {
      prefix = ''
      suffix = ''
    }
    const text = useTranslation && tag.translation.length > 0 ? tag.translation : tag.text
    return `${prefix}${text}${weightStr}${suffix}`
  } else if (isGroupPromptTag(tag)) {
    const text = tag.subTags
      .map((sub) =>
        promptTagToString(sub, includeWeight, hideWeightIfDefault, includeBrackets, ignoreDisabled),
      )
      .filter((item) => item.length > 0)
      .join(', ')
    return text
  } else if (isLoraPromptTag(tag)) {
    const weight = modifyWeight(tag.weight)
    const weightStr = weight.length > 0 ? `:${weight}` : ''
    return `<lora:${tag.text}${weightStr}>`
  } else if (isEolPromptTag(tag)) {
    return '\n'
  } else if (isSpecialPromptTag(tag)) {
    return tag.text
  }
  throw new Error('Unknown prompt tag kind')
}

const DISABLE_MARKER = '~~'

export function editorToString(
  editor: PromptTag[],
  removeDisabled: boolean = true,
  removeLora: boolean = false,
  includeGroupPattern: boolean = true,
): string {
  const segments: string[] = []
  for (const tag of editor) {
    if (tag.disabled && removeDisabled) {
      continue
    }
    if (removeLora && isLoraPromptTag(tag)) {
      continue
    }
    if (isGroupPromptTag(tag)) {
      const subTexts = tag.subTags
        .filter((sub) => !(sub.disabled && removeDisabled))
        .map((sub) => {
          const text = promptTagToString(sub, true, true, true, removeDisabled)
          if (sub.disabled && !removeDisabled && text.length > 0) {
            return `${DISABLE_MARKER}${text}${DISABLE_MARKER}`
          }
          return text
        })
        .filter((text) => text.length > 0)
      if (subTexts.length > 0) {
        if (includeGroupPattern) {
          let groupText = `【${tag.text}】${subTexts.join(', ')}【/】`
          if (tag.disabled && !removeDisabled) {
            groupText = `${DISABLE_MARKER}${groupText}${DISABLE_MARKER}`
          }
          segments.push(groupText)
        } else {
          segments.push(subTexts.join(', '))
        }
        segments.push(', ')
      }
    } else if (isSpecialPromptTag(tag)) {
      if (segments.length > 0 && segments[segments.length - 1] === ', ') {
        segments.pop()
        segments.push(' ')
      }
      const text =
        tag.disabled && !removeDisabled ? `${DISABLE_MARKER}${tag.text}${DISABLE_MARKER}` : tag.text
      segments.push(text)
      segments.push('\n')
    } else if (isEolPromptTag(tag)) {
      segments.push('\n')
    } else {
      const text = promptTagToString(tag, true, true, true, removeDisabled)
      if (text.length > 0) {
        if (tag.disabled && !removeDisabled) {
          segments.push(`${DISABLE_MARKER}${text}${DISABLE_MARKER}`)
        } else {
          segments.push(text)
        }
        segments.push(', ')
      }
    }
  }
  if (segments.length > 0 && segments[segments.length - 1] === ', ') {
    segments.pop()
  }
  return segments.join('')
}

/**
 * Standard text for the selected editor entries. A selected group contributes
 * its child tags; a selected child inside an unselected group contributes only
 * itself. Entries keep editor order and disabled entries are omitted.
 */
export function selectedTagsToString(
  editor: PromptTag[],
  selectedIds: Iterable<string>,
  removeLora: boolean = false,
): string {
  const wanted = new Set(selectedIds)
  const selected: PromptTag[] = []
  for (const tag of editor) {
    if (wanted.has(tag.id)) {
      selected.push(tag)
    } else if (isGroupPromptTag(tag)) {
      for (const sub of tag.subTags) {
        if (wanted.has(sub.id)) {
          selected.push(sub)
        }
      }
    }
  }
  return editorToString(selected, true, removeLora, false)
}

export function stringToMonoPromptTag(value: string): MonoPromptTag {
  const str = value.trim()
  const brackets: Bracket[] = []
  let left = 0
  let right = str.length - 1
  while (left <= right) {
    const bracket = openBracketToEnum[str[left]]
    if (bracket == null) {
      break
    }
    if (str[right] !== closeBrackets[bracket]) {
      break
    }
    brackets.push(bracket)
    left++
    right--
  }
  let rest = str.slice(left, right + 1)
  const totalColonIndex = rest.lastIndexOf(':')
  let totalWeightStr = ''
  if (totalColonIndex >= 0 && isValidNumber(rest.slice(totalColonIndex + 1))) {
    totalWeightStr = rest.slice(totalColonIndex + 1)
    rest = rest.slice(0, totalColonIndex)
  }
  return {
    id: newId(),
    text: rest,
    translation: '',
    weight: totalWeightStr,
    brackets,
    disabled: false,
    kind: PromptTagKind.Mono,
  }
}

export function stringToLoraPromptTag(value: string): LoraPromptTag | null | undefined {
  const str = value.trim()
  if (!isLoraString(str)) {
    return undefined
  }
  const loraName = str.slice('<lora:'.length, str.length - 1)
  const colonIndex = loraName.lastIndexOf(':')
  let weightStr = ''
  let text = loraName
  if (colonIndex >= 0 && isValidNumber(loraName.slice(colonIndex + 1))) {
    weightStr = loraName.slice(colonIndex + 1)
    text = loraName.slice(0, colonIndex)
  }
  return {
    id: newId(),
    text,
    weight: weightStr,
    disabled: false,
    kind: PromptTagKind.Lora,
  }
}

export function stringToSpecialPromptTag(str: string): SpecialPromptTag {
  return {
    id: newId(),
    text: str,
    disabled: false,
    kind: PromptTagKind.Special,
  }
}

const GROUP_OPEN_RE = /【(.+?)】/
const GROUP_CLOSE = '【/】'

function stripDisablePattern(value: string): { text: string; disabled: boolean } {
  const trimmed = value.trim()
  if (
    trimmed.startsWith(DISABLE_MARKER) &&
    trimmed.endsWith(DISABLE_MARKER) &&
    trimmed.length > DISABLE_MARKER.length * 2
  ) {
    return {
      text: trimmed.slice(DISABLE_MARKER.length, -DISABLE_MARKER.length),
      disabled: true,
    }
  }
  return { text: trimmed, disabled: false }
}

interface TextSegment {
  type: 'text' | 'group'
  text: string
  groupName?: string
  disabled?: boolean
}

function splitGroupSpans(str: string): TextSegment[] {
  const result: TextSegment[] = []
  let remaining = str
  while (remaining.length > 0) {
    const openMatch = remaining.match(GROUP_OPEN_RE)
    if (!openMatch || openMatch.index === undefined) {
      const text = remaining.replace(/^[, ]+/, '').replace(/[, ]+$/, '')
      if (text.length > 0) {
        result.push({ type: 'text', text })
      }
      break
    }
    if (openMatch.index > 0) {
      const before = remaining.slice(0, openMatch.index).replace(/[, ]+$/, '')
      if (before.length > 0) {
        result.push({ type: 'text', text: before })
      }
    }
    const groupName = openMatch[1]
    const afterOpen = remaining.slice(openMatch.index + openMatch[0].length)
    const closeIndex = afterOpen.indexOf(GROUP_CLOSE)
    if (closeIndex === -1) {
      const text = remaining.replace(/^[, ]+/, '').replace(/[, ]+$/, '')
      if (text.length > 0) {
        result.push({ type: 'text', text })
      }
      break
    }
    const content = afterOpen.slice(0, closeIndex).trim()
    let afterClose = afterOpen.slice(closeIndex + GROUP_CLOSE.length)
    let isDisabled = false
    const lastResult = result[result.length - 1]
    if (
      lastResult &&
      lastResult.type === 'text' &&
      lastResult.text.endsWith(DISABLE_MARKER) &&
      afterClose.startsWith(DISABLE_MARKER)
    ) {
      isDisabled = true
      lastResult.text = lastResult.text.slice(0, -DISABLE_MARKER.length).replace(/[, ]+$/, '')
      if (lastResult.text.length === 0) {
        result.pop()
      }
      afterClose = afterClose.slice(DISABLE_MARKER.length)
    }
    result.push({ type: 'group', text: content, groupName, disabled: isDisabled })
    remaining = afterClose.replace(/^[, ]+/, '')
  }
  return result
}

export function stringToEditor(str: string, specialWords: string[] = []): PromptTag[] {
  const input = str.trim()
  const segments: string[] = []
  if (specialWords.length > 0) {
    const specialPattern = new RegExp(
      specialWords.map((word) => `\\s*\\b${word}\\b\\s*`).join('|'),
      'g',
    )
    let lastIndex = 0
    for (const match of input.matchAll(specialPattern)) {
      const index = match.index ?? 0
      const prefix = input.slice(lastIndex, index).trim()
      if (prefix.length > 0) {
        segments.push(prefix)
      }
      if (match[0].trim().length > 0) {
        segments.push(match[0].trim())
      }
      lastIndex = index + match[0].length
    }
    const suffix = input.slice(lastIndex).trim()
    if (suffix.length > 0) {
      segments.push(suffix)
    }
  } else {
    segments.push(input)
  }

  const tags: PromptTag[] = []
  for (const segment of segments) {
    if (segment.length <= 0) {
      continue
    }
    if (specialWords.includes(segment)) {
      tags.push({
        id: newId(),
        text: segment,
        disabled: false,
        kind: PromptTagKind.Special,
      })
      continue
    }
    const { text: strippedSegment, disabled: isSegmentDisabled } = stripDisablePattern(segment)
    if (isSegmentDisabled && specialWords.includes(strippedSegment)) {
      tags.push({
        id: newId(),
        text: strippedSegment,
        disabled: true,
        kind: PromptTagKind.Special,
      })
      continue
    }
    const textSegments = splitGroupSpans(segment)
    for (const seg of textSegments) {
      if (seg.type === 'group' && seg.groupName && seg.groupName.length > 0) {
        const subTags = parseContentToSubTags(seg.text)
        if (seg.disabled) {
          for (const sub of subTags) {
            sub.disabled = true
          }
        }
        tags.push({
          id: newId(),
          text: seg.groupName,
          subTags,
          disabled: seg.disabled ?? false,
          collapsed: false,
          kind: PromptTagKind.Group,
        })
      } else {
        tags.push(...parseContentToTags(seg.text))
      }
    }
  }
  return tags
}

function parseContentToSubTags(content: string): SubTagPromptTag[] {
  const subTags: SubTagPromptTag[] = []
  for (const raw of splitStringIgnoringBrackets(content.trim())) {
    const { text, disabled } = stripDisablePattern(raw)
    if (isLoraString(text)) {
      const tag = stringToLoraPromptTag(text)
      if (tag != null) {
        if (disabled) tag.disabled = true
        subTags.push(tag)
      }
    } else {
      const tag = stringToMonoPromptTag(text)
      if (tag != null) {
        if (disabled) tag.disabled = true
        subTags.push(tag)
      }
    }
  }
  return subTags
}

function parseContentToTags(content: string): PromptTag[] {
  const tags: PromptTag[] = []
  const splitEol = content.split(new RegExp(`(${EOL})`, 'g'))
  for (let subSegment of splitEol) {
    if (subSegment === EOL) {
      tags.push({
        id: newId(),
        disabled: false,
        kind: PromptTagKind.Eol,
      })
      continue
    }
    subSegment = subSegment.trim()
    for (const raw of splitStringIgnoringBrackets(subSegment)) {
      const { text, disabled } = stripDisablePattern(raw)
      if (isLoraString(text)) {
        const tag = stringToLoraPromptTag(text)
        if (tag != null) {
          if (disabled) tag.disabled = true
          tags.push(tag)
        }
        continue
      }
      const tag = stringToMonoPromptTag(text)
      if (tag != null) {
        if (disabled) tag.disabled = true
        tags.push(tag)
      }
    }
  }
  return tags
}

export function addWeightString(weight: string, delta: number = 0.1): string {
  let num = new Decimal(1)
  try {
    num = new Decimal(weight)
  } catch {
    // ignore
  }
  return num.plus(delta).toFixed(2).replace(/\.?0+$/, '')
}

export function addWeight(promptTag: PromptTag, delta: number = 0.1): PromptTag {
  if (isSpecialPromptTag(promptTag) || isEolPromptTag(promptTag)) {
    return promptTag
  }
  if (isMonoPromptTag(promptTag) || isLoraPromptTag(promptTag)) {
    const newWeight = addWeightString(promptTag.weight, delta)
    const newTag = { ...promptTag, weight: newWeight }
    if (isMonoPromptTag(promptTag) && promptTag.brackets.length === 0) {
      ;(newTag as MonoPromptTag).brackets = [Bracket.Round]
    }
    return newTag
  }
  if (isGroupPromptTag(promptTag)) {
    const newSubTags = structuredClone(promptTag.subTags)
    for (const [index, sub] of newSubTags.entries()) {
      const newSub = addWeight(sub, delta)
      if (!isMonoPromptTag(newSub) && !isLoraPromptTag(newSub)) {
        continue
      }
      newSubTags[index] = newSub
    }
    return {
      ...promptTag,
      subTags: newSubTags,
    }
  }
  return promptTag
}

export function clearWeight(promptTag: PromptTag): PromptTag {
  if (isSpecialPromptTag(promptTag) || isEolPromptTag(promptTag)) return promptTag
  if (isMonoPromptTag(promptTag)) {
    return {
      ...promptTag,
      weight: '',
    }
  }
  if (isLoraPromptTag(promptTag)) {
    return { ...promptTag, weight: '' }
  }
  if (isGroupPromptTag(promptTag)) {
    return {
      ...promptTag,
      subTags: promptTag.subTags.map((sub) => clearWeight(sub) as SubTagPromptTag),
    }
  }
  return promptTag
}

export function addBrackets(promptTag: PromptTag, ...brackets: Bracket[]): PromptTag {
  if (isGroupPromptTag(promptTag)) {
    return {
      ...promptTag,
      subTags: promptTag.subTags.map((sub) => addBrackets(sub, ...brackets) as SubTagPromptTag),
    }
  }
  if (!isMonoPromptTag(promptTag)) {
    return promptTag
  }
  return { ...promptTag, brackets: [...brackets, ...promptTag.brackets] }
}

export function clearBrackets(promptTag: PromptTag): PromptTag {
  if (isMonoPromptTag(promptTag)) {
    return {
      ...promptTag,
      brackets: [],
      weight: weightIsDefault(promptTag.weight) ? promptTag.weight : '',
    }
  } else if (isGroupPromptTag(promptTag)) {
    return {
      ...promptTag,
      subTags: promptTag.subTags.map(clearBrackets) as SubTagPromptTag[],
    }
  }
  return promptTag
}

/**
 * Loads workspace tag JSON into the editor shape. The only field older data can
 * be missing is `group.collapsed`; it defaults to expanded. Unknown entries are
 * dropped instead of crashing the canvas.
 */
export function normalizePromptTags(value: unknown): PromptTag[] {
  if (!Array.isArray(value)) {
    return []
  }
  const tags: PromptTag[] = []
  for (const item of value) {
    if (item === null || typeof item !== 'object') {
      continue
    }
    const raw = structuredClone(item) as PromptTag
    if (isGroupPromptTag(raw)) {
      raw.collapsed = raw.collapsed === true
      raw.disabled = raw.disabled === true
      raw.subTags = (
        Array.isArray(raw.subTags) ? raw.subTags : []
      )
        .filter(
          (sub): sub is SubTagPromptTag =>
            sub !== null &&
            typeof sub === 'object' &&
            (isMonoPromptTag(sub) || isLoraPromptTag(sub)),
        )
        .map(normalizeSubTag)
      tags.push(raw)
      continue
    }
    if (isMonoPromptTag(raw)) {
      readTextFields(raw)
      raw.weight = typeof raw.weight === 'string' ? raw.weight : ''
      raw.brackets = Array.isArray(raw.brackets) ? raw.brackets : []
      tags.push(raw)
      continue
    }
    if (isLoraPromptTag(raw)) {
      readTextFields(raw)
      raw.weight = typeof raw.weight === 'string' ? raw.weight : ''
      tags.push(raw)
      continue
    }
    if (isSpecialPromptTag(raw)) {
      readTextFields(raw)
      raw.disabled = raw.disabled === true
      tags.push(raw)
      continue
    }
    if (isEolPromptTag(raw)) {
      raw.disabled = raw.disabled === true
      tags.push(raw)
    }
  }
  return tags
}

function readTextFields(tag: { text: string; disabled: boolean; translation?: string }): void {
  tag.text = typeof tag.text === 'string' ? tag.text : ''
  tag.disabled = tag.disabled === true
  if (typeof tag.translation !== 'string') {
    tag.translation = ''
  }
}

function normalizeSubTag(tag: SubTagPromptTag): SubTagPromptTag {
  readTextFields(tag)
  tag.weight = typeof tag.weight === 'string' ? tag.weight : ''
  if (isMonoPromptTag(tag)) {
    tag.brackets = Array.isArray(tag.brackets) ? tag.brackets : []
  }
  return tag
}
