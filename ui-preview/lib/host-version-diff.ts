export type HostTextHighlightRange = {
  start: number
  end: number
}

export type HostTextSegment = {
  text: string
  changed: boolean
}

type DiffToken = {
  start: number
  end: number
  key: string
}

const IGNORED_PUNCTUATION = /^[,，。！？!?;；:：、'"“”‘’（）()【】\[\]{}<>《》…—~·]+$/u
const NUMERIC_PUNCTUATION = /^[.,，:：/%％+＋\-−]$/u
const WORD_OR_NUMBER = /[\p{L}\p{N}]/u
const EXACT_DIFF_TOKEN_PRODUCT_LIMIT = 1_000_000

function numericPunctuationIsMeaningful(text: string, start: number, end: number) {
  if (!NUMERIC_PUNCTUATION.test(text.slice(start, end))) return false
  const before = text.slice(0, start).match(/[0-9０-９]\s*$/u)
  const after = text.slice(end).match(/^\s*[0-9０-９]/u)
  const symbol = text.slice(start, end)
  if (symbol === '%' || symbol === '％') return Boolean(before)
  if (symbol === '+' || symbol === '＋' || symbol === '-' || symbol === '−') {
    return Boolean(before || after)
  }
  return Boolean(before && after)
}

function tokenKey(text: string, fullText: string, start: number, end: number) {
  if (/^\s+$/u.test(text)) return null
  if (IGNORED_PUNCTUATION.test(text) && !numericPunctuationIsMeaningful(fullText, start, end)) {
    return null
  }
  if (!WORD_OR_NUMBER.test(text) && !numericPunctuationIsMeaningful(fullText, start, end)) {
    return null
  }
  return text.normalize('NFKC').toLocaleLowerCase('zh-CN')
}

function fallbackSegments(text: string) {
  const segments: { segment: string; index: number }[] = []
  let index = 0
  for (const part of text.matchAll(/\s+|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]|[\p{L}\p{N}]+|./gu)) {
    const segment = part[0]
    segments.push({ segment, index })
    index += segment.length
  }
  return segments
}

function meaningfulTokens(text: string): DiffToken[] {
  const Segmenter = typeof Intl !== 'undefined' ? Intl.Segmenter : undefined
  const segments = Segmenter
    ? Array.from(new Segmenter('zh-CN', { granularity: 'word' }).segment(text), item => ({
        segment: item.segment,
        index: item.index,
      }))
    : fallbackSegments(text)
  const tokens: DiffToken[] = []
  for (const item of segments) {
    const start = item.index
    const end = start + item.segment.length
    const key = tokenKey(item.segment, text, start, end)
    if (key !== null) tokens.push({ start, end, key })
  }
  return tokens
}

function greedilyMatchedNewTokenIndexes(base: DiffToken[], next: DiffToken[]) {
  const positions = new Map<string, number[]>()
  for (const [index, token] of base.entries()) {
    const matches = positions.get(token.key)
    if (matches) matches.push(index)
    else positions.set(token.key, [index])
  }

  const consumed = new Map<string, number>()
  const matched = new Set<number>()
  let lastBaseIndex = -1
  for (const [nextIndex, token] of next.entries()) {
    const matches = positions.get(token.key)
    if (!matches) continue
    let cursor = consumed.get(token.key) ?? 0
    while (cursor < matches.length && matches[cursor] <= lastBaseIndex) cursor += 1
    if (cursor >= matches.length) continue
    lastBaseIndex = matches[cursor]
    consumed.set(token.key, cursor + 1)
    matched.add(nextIndex)
  }
  return matched
}

function matchedNewTokenIndexes(base: DiffToken[], next: DiffToken[]) {
  const n = base.length
  const m = next.length
  if (n === 0 || m === 0) return new Set<number>()
  // The exact path keeps normal revisions precise. For exceptionally long or
  // near-total rewrites, use a linear, order-preserving fallback so opening the
  // display-only highlighter can never freeze the writing workspace.
  if (n * m > EXACT_DIFF_TOKEN_PRODUCT_LIMIT) {
    return greedilyMatchedNewTokenIndexes(base, next)
  }
  const max = n + m
  let frontier = new Map<number, number>([[1, 0]])
  const trace: Map<number, number>[] = []

  for (let distance = 0; distance <= max; distance += 1) {
    trace.push(new Map(frontier))
    for (let diagonal = -distance; diagonal <= distance; diagonal += 2) {
      const down = frontier.get(diagonal + 1) ?? Number.NEGATIVE_INFINITY
      const right = frontier.get(diagonal - 1) ?? Number.NEGATIVE_INFINITY
      let x = diagonal === -distance || (diagonal !== distance && right < down)
        ? down
        : right + 1
      if (!Number.isFinite(x)) x = 0
      let y = x - diagonal
      while (x < n && y < m && base[x].key === next[y].key) {
        x += 1
        y += 1
      }
      frontier.set(diagonal, x)
      if (x >= n && y >= m) {
        const matched = new Set<number>()
        let backX = n
        let backY = m
        for (let backDistance = trace.length - 1; backDistance >= 0; backDistance -= 1) {
          const state = trace[backDistance]
          const backDiagonal = backX - backY
          const previousDown = state.get(backDiagonal + 1) ?? Number.NEGATIVE_INFINITY
          const previousRight = state.get(backDiagonal - 1) ?? Number.NEGATIVE_INFINITY
          const previousDiagonal = backDiagonal === -backDistance ||
            (backDiagonal !== backDistance && previousRight < previousDown)
            ? backDiagonal + 1
            : backDiagonal - 1
          const previousX = Math.max(0, state.get(previousDiagonal) ?? 0)
          const previousY = previousX - previousDiagonal
          while (backX > previousX && backY > previousY) {
            backX -= 1
            backY -= 1
            matched.add(backY)
          }
          backX = previousX
          backY = previousY
        }
        return matched
      }
    }
  }
  return new Set<number>()
}

function mergeRanges(text: string, ranges: HostTextHighlightRange[]) {
  const merged: HostTextHighlightRange[] = []
  for (const range of ranges) {
    const previous = merged[merged.length - 1]
    if (previous && /^[\s,，。！？!?;；:：、'"“”‘’（）()【】\[\]{}<>《》…—~·]*$/u.test(
      text.slice(previous.end, range.start),
    )) {
      previous.end = range.end
    } else {
      merged.push({ ...range })
    }
  }
  return merged
}

/**
 * Returns only meaningful additions/replacements in `nextText`.
 * Deletions, whitespace and ordinary punctuation-only changes intentionally have no range.
 */
export function hostMeaningfulAdditionRanges(baseText: string, nextText: string) {
  if (!nextText || baseText === nextText) return []
  const base = meaningfulTokens(baseText)
  const next = meaningfulTokens(nextText)
  if (next.length === 0) return []
  const matched = matchedNewTokenIndexes(base, next)
  return mergeRanges(
    nextText,
    next.flatMap((token, index) => matched.has(index)
      ? []
      : [{ start: token.start, end: token.end }]),
  )
}

export function hostTextSegments(text: string, ranges: HostTextHighlightRange[]): HostTextSegment[] {
  if (ranges.length === 0) return [{ text, changed: false }]
  const segments: HostTextSegment[] = []
  let cursor = 0
  for (const range of ranges) {
    if (range.start > cursor) segments.push({ text: text.slice(cursor, range.start), changed: false })
    if (range.end > range.start) segments.push({ text: text.slice(range.start, range.end), changed: true })
    cursor = Math.max(cursor, range.end)
  }
  if (cursor < text.length) segments.push({ text: text.slice(cursor), changed: false })
  return segments
}
