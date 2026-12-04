import { Decimal } from 'decimal.js'

import {
  Bracket,
  PromptTagKind,
  newId,
} from './prompt-tag'
import type {
  GroupPromptTag,
  PromptTag,
  SubTagPromptTag,
} from './prompt-tag'

export type SourceMode = 'positive' | 'negative'

export interface SourceDocument {
  version: 1
  mode: SourceMode
  tags: PromptTag[]
}

export class SourceParseError extends Error {
  line: number
  column?: number

  constructor(line: number, message: string, column?: number) {
    super(message)
    this.name = 'SourceParseError'
    this.line = line
    this.column = column
  }
}

export function sourceErrorAt(error: unknown): { line: number; column?: number; message: string } {
  if (error instanceof SourceParseError) {
    return { line: error.line, column: error.column, message: error.message }
  }
  const message = error instanceof Error ? error.message : String(error)
  return { line: 1, message }
}

const WEIGHT_RE = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/
const BRACKETS = new Set<string>([Bracket.Round, Bracket.Square])

function isWeight(value: string): boolean {
  if (!WEIGHT_RE.test(value)) {
    return false
  }
  try {
    return new Decimal(value).isFinite()
  } catch {
    return false
  }
}

function keywordAt(line: string, index: number): { kind: 'lora' | 'special' | 'eol'; next: number } | null {
  const rest = line.slice(index)
  const match = rest.match(/^(lora|special|eol)\b/)
  if (!match) {
    return null
  }
  return { kind: match[1] as 'lora' | 'special' | 'eol', next: index + match[0].length }
}

function readString(
  line: string,
  index: number,
  lineNo: number,
): { value: string; next: number } {
  let cursor = index
  while (cursor < line.length && /\s/.test(line[cursor])) {
    cursor += 1
  }
  if (line[cursor] !== '"') {
    throw new SourceParseError(lineNo, '此处需要双引号字符串', cursor + 1)
  }
  let escaped = false
  for (let i = cursor + 1; i < line.length; i += 1) {
    const char = line[i]
    if (escaped) {
      escaped = false
      continue
    }
    if (char === '\\') {
      escaped = true
      continue
    }
    if (char === '"') {
      try {
        return { value: JSON.parse(line.slice(cursor, i + 1)) as string, next: i + 1 }
      } catch {
        throw new SourceParseError(lineNo, '字符串转义非法', cursor + 1)
      }
    }
  }
  throw new SourceParseError(lineNo, '字符串未闭合', cursor + 1)
}

interface ParsedLine {
  tag: PromptTag
  groupOpen: boolean
}

function parseLine(line: string, lineNo: number, inGroup: boolean): ParsedLine {
  let index = 0
  const skip = () => {
    while (index < line.length && /\s/.test(line[index])) {
      index += 1
    }
  }
  skip()

  const keyword = keywordAt(line, index)
  const kind = keyword ? keyword.kind : 'default'
  if (keyword) {
    index = keyword.next
  }
  if (inGroup && (kind === 'special' || kind === 'eol')) {
    throw new SourceParseError(lineNo, '组内只能使用普通标签或 lora')
  }
  skip()

  let text = ''
  if (kind !== 'eol') {
    if (line[index] !== '"') {
      throw new SourceParseError(
        lineNo,
        '默认标签必须以双引号字符串开头；其他类型用 lora / special / eol',
        index + 1,
      )
    }
    const parsed = readString(line, index, lineNo)
    text = parsed.value
    index = parsed.next
  }

  let weight = ''
  let translation = ''
  let disabled = false
  let collapsed = false
  let brackets: Bracket[] = []
  const seen = new Set<string>()
  let groupOpen = false

  while (true) {
    skip()
    if (index >= line.length) {
      break
    }
    if (line[index] === '{') {
      if (kind !== 'default') {
        throw new SourceParseError(lineNo, '只有默认标签可以打开组块')
      }
      if (inGroup) {
        throw new SourceParseError(lineNo, '组内不能嵌套组')
      }
      groupOpen = true
      index += 1
      skip()
      if (index < line.length) {
        throw new SourceParseError(lineNo, '组头 { 后不能再有内容')
      }
      break
    }
    if (line.startsWith('t=', index)) {
      if (seen.has('t')) {
        throw new SourceParseError(lineNo, '重复属性 t=')
      }
      if (kind !== 'default') {
        throw new SourceParseError(lineNo, 't= 只允许用于普通标签')
      }
      seen.add('t')
      index += 2
      const parsed = readString(line, index, lineNo)
      translation = parsed.value
      index = parsed.next
      continue
    }

    const start = index
    while (index < line.length && !/\s/.test(line[index]) && line[index] !== '{') {
      index += 1
    }
    const token = line.slice(start, index)
    if (token.length === 0) {
      continue
    }
    if (token === 'off') {
      if (seen.has('off')) {
        throw new SourceParseError(lineNo, '重复属性 off')
      }
      seen.add('off')
      disabled = true
      continue
    }
    if (token === 'collapsed') {
      if (seen.has('collapsed')) {
        throw new SourceParseError(lineNo, '重复属性 collapsed')
      }
      if (kind !== 'default') {
        throw new SourceParseError(lineNo, 'collapsed 只允许用于组头')
      }
      seen.add('collapsed')
      collapsed = true
      continue
    }
    if (token.startsWith('w=')) {
      if (seen.has('w')) {
        throw new SourceParseError(lineNo, '重复属性 w=')
      }
      if (kind !== 'default' && kind !== 'lora') {
        throw new SourceParseError(lineNo, 'w= 只允许用于普通标签 / lora')
      }
      seen.add('w')
      const value = token.slice(2)
      if (!isWeight(value)) {
        throw new SourceParseError(lineNo, `w 不是合法数字：${value || '(空)'}`)
      }
      weight = value
      continue
    }
    if (token.startsWith('b=')) {
      if (seen.has('b')) {
        throw new SourceParseError(lineNo, '重复属性 b=')
      }
      if (kind !== 'default') {
        throw new SourceParseError(lineNo, 'b= 只允许用于普通标签')
      }
      seen.add('b')
      const value = token.slice(2)
      if (value.length === 0) {
        throw new SourceParseError(lineNo, 'b= 不能为空')
      }
      const parts = value.split(',')
      for (const part of parts) {
        if (!BRACKETS.has(part)) {
          throw new SourceParseError(lineNo, `未知括号类型：${part}`)
        }
      }
      brackets = parts as Bracket[]
      continue
    }
    throw new SourceParseError(lineNo, `未知属性：${token}`)
  }

  if (groupOpen) {
    if (seen.has('w') || seen.has('b') || seen.has('t')) {
      throw new SourceParseError(lineNo, '组只允许 off / collapsed 属性')
    }
  } else if (seen.has('collapsed')) {
    throw new SourceParseError(lineNo, 'collapsed 只允许用于组头')
  } else if (kind === 'special' || kind === 'eol') {
    if (seen.has('w') || seen.has('b') || seen.has('t')) {
      throw new SourceParseError(lineNo, `${kind} 只允许 off 属性`)
    }
  } else if (kind === 'lora' && (seen.has('b') || seen.has('t'))) {
    throw new SourceParseError(lineNo, 'lora 只允许 w= 和 off')
  }

  if (groupOpen) {
    const group: GroupPromptTag = {
      id: newId(),
      kind: PromptTagKind.Group,
      text,
      subTags: [],
      disabled,
      collapsed,
    }
    return { tag: group, groupOpen: true }
  }
  if (kind === 'lora') {
    return {
      tag: {
        id: newId(),
        kind: PromptTagKind.Lora,
        text,
        weight,
        disabled,
      },
      groupOpen: false,
    }
  }
  if (kind === 'special') {
    return {
      tag: {
        id: newId(),
        kind: PromptTagKind.Special,
        text,
        disabled,
      },
      groupOpen: false,
    }
  }
  if (kind === 'eol') {
    return {
      tag: {
        id: newId(),
        kind: PromptTagKind.Eol,
        disabled,
      },
      groupOpen: false,
    }
  }
  return {
    tag: {
      id: newId(),
      kind: PromptTagKind.Mono,
      text,
      translation,
      weight,
      brackets,
      disabled,
    },
    groupOpen: false,
  }
}

export function parseSource(text: string): SourceDocument {
  const lines = text.split(/\r?\n/)
  const tags: PromptTag[] = []
  let mode: SourceMode = 'positive'

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]
    const lineNo = i + 1
    const trimmed = line.trim()
    if (trimmed.length === 0) {
      continue
    }
    if (trimmed.startsWith('#!pts')) {
      const match = trimmed.match(/^#!pts\s+(\d+)\s*$/)
      if (!match) {
        throw new SourceParseError(lineNo, '版本头格式应为 #!pts 1')
      }
      if (match[1] !== '1') {
        throw new SourceParseError(lineNo, `不支持的 PTS 版本：${match[1]}`)
      }
      continue
    }
    if (trimmed.startsWith('# mode:')) {
      const value = trimmed.slice('# mode:'.length).trim()
      if (value !== 'positive' && value !== 'negative') {
        throw new SourceParseError(lineNo, 'mode 只能是 positive 或 negative')
      }
      mode = value
      continue
    }
    if (trimmed.startsWith('#')) {
      continue
    }
    if (trimmed === '}') {
      throw new SourceParseError(lineNo, '多余的组块结束 }')
    }

    const parsed = parseLine(line, lineNo, false)
    if (!parsed.groupOpen) {
      tags.push(parsed.tag)
      continue
    }

    const group = parsed.tag as GroupPromptTag
    let closed = false
    for (i += 1; i < lines.length; i += 1) {
      const childLine = lines[i]
      const childNo = i + 1
      const childTrimmed = childLine.trim()
      if (childTrimmed.length === 0 || childTrimmed.startsWith('#')) {
        continue
      }
      if (childTrimmed === '}') {
        closed = true
        break
      }
      const child = parseLine(childLine, childNo, true)
      group.subTags.push(child.tag as SubTagPromptTag)
    }
    if (!closed) {
      throw new SourceParseError(lineNo, `组 "${group.text}" 未闭合`)
    }
    tags.push(group)
  }

  return { version: 1, mode, tags }
}

function serializeAttrs(tag: PromptTag): string {
  if (tag.kind === PromptTagKind.Group) {
    let attrs = ''
    if (tag.disabled) {
      attrs += ' off'
    }
    if (tag.collapsed) {
      attrs += ' collapsed'
    }
    return attrs
  }
  if (tag.kind === PromptTagKind.Eol) {
    return tag.disabled ? ' off' : ''
  }
  if (tag.kind === PromptTagKind.Special) {
    return tag.disabled ? ' off' : ''
  }
  if (tag.kind === PromptTagKind.Lora) {
    let attrs = ''
    if (tag.weight.length > 0) {
      attrs += ` w=${tag.weight}`
    }
    if (tag.disabled) {
      attrs += ' off'
    }
    return attrs
  }
  let attrs = ''
  if (tag.weight.length > 0) {
    attrs += ` w=${tag.weight}`
  }
  if (tag.brackets.length > 0) {
    attrs += ` b=${tag.brackets.join(',')}`
  }
  if (tag.disabled) {
    attrs += ' off'
  }
  if (tag.translation.length > 0) {
    attrs += ` t=${JSON.stringify(tag.translation)}`
  }
  return attrs
}

function serializeTag(tag: PromptTag, indent: string): string {
  if (tag.kind === PromptTagKind.Group) {
    const head = `${indent}${JSON.stringify(tag.text)}${serializeAttrs(tag)} {`
    const children = tag.subTags.map((sub) => serializeTag(sub, `${indent}  `))
    return [head, ...children, `${indent}}`].join('\n')
  }
  if (tag.kind === PromptTagKind.Eol) {
    return `${indent}eol${serializeAttrs(tag)}`
  }
  if (tag.kind === PromptTagKind.Special) {
    return `${indent}special ${JSON.stringify(tag.text)}${serializeAttrs(tag)}`
  }
  if (tag.kind === PromptTagKind.Lora) {
    return `${indent}lora ${JSON.stringify(tag.text)}${serializeAttrs(tag)}`
  }
  return `${indent}${JSON.stringify(tag.text)}${serializeAttrs(tag)}`
}

export function serializeSource(doc: SourceDocument): string {
  const lines = ['#!pts 1', `# mode: ${doc.mode}`, '']
  for (const tag of doc.tags) {
    lines.push(serializeTag(tag, ''))
  }
  return `${lines.join('\n')}\n`
}

/** 只序列化标签行（无头部），用于在光标处插入或替换源码选区。 */
export function serializeSourceFragment(tags: PromptTag[]): string {
  return tags.length === 0 ? '' : `${tags.map((tag) => serializeTag(tag, '')).join('\n')}\n`
}

/** 源码面板搜索：大小写不敏感，返回所有匹配的起始下标。 */
export function findSourceMatches(source: string, query: string): number[] {
  if (query.length === 0) {
    return []
  }
  const haystack = source.toLowerCase()
  const needle = query.toLowerCase()
  const matches: number[] = []
  let index = haystack.indexOf(needle)
  while (index !== -1) {
    matches.push(index)
    index = haystack.indexOf(needle, index + needle.length)
  }
  return matches
}

/** 把不重叠的匹配一次性替换为 replacement。 */
export function replaceSourceMatches(
  source: string,
  matches: number[],
  queryLength: number,
  replacement: string,
): string {
  let result = ''
  let last = 0
  for (const start of matches) {
    result += source.slice(last, start) + replacement
    last = start + queryLength
  }
  return `${result}${source.slice(last)}`
}

/** 用片段替换 [start, end)；start === end 时即为光标处插入。caret 为插入后的光标位置。 */
export function spliceSourceFragment(
  source: string,
  start: number,
  end: number,
  fragment: string,
): { text: string; caret: number } {
  const left = source.slice(0, start)
  let right = source.slice(end)
  // 片段自带结尾换行，所以光标落在行中间时只需补一个前置换行，片段之后天然位于行首。
  const head = left.length > 0 && !left.endsWith('\n') ? '\n' : ''
  if (right.startsWith('\n')) {
    // 光标在行尾或选区止于行尾时，吃掉原本的行尾换行，避免插入点和片段之间空出一行。
    // 光标位于空行行首时（left 以换行结尾且是纯插入）保留这个空行。
    if (head !== '' || start !== end) {
      right = right.slice(1)
    }
  }
  const prefix = `${left}${head}${fragment}`
  return {
    text: `${prefix}${right}`,
    caret: prefix.length,
  }
}
