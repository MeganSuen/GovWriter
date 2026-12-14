import type { DraftTone } from './data'
import type {
  AgentDraftVersionTurn,
  AgentLocalRevisionTurn,
  AgentNoteTurn,
  CopyBehaviorEvent,
  CopyMethod,
  CopyTextAnchor,
  DraftBlock,
  DraftVersion,
  LocalSampleUploadRef,
  MessageAttachmentSnapshot,
  SelectionAnchor,
  Turn,
  UserTurn,
} from './draft-evidence-types'

const CONTEXT_LEN = 24

let idCounter = 0

export function nextEvidenceId(prefix: string): string {
  idCounter += 1
  return `${prefix}-${Date.now()}-${idCounter}`
}

// ─── Canonical plaintext model (single char-count / offset contract) ───

export type CanonicalParagraphUnit = {
  blockIndex: number
  paraIndex: number
  canonicalStart: number
  text: string
}

export type CanonicalBlockUnit = {
  blockIndex: number
  blockStart: number
  headingStart: number
  headingText: string
  bodyStart: number
  paragraphs: CanonicalParagraphUnit[]
}

export type VersionCanonicalModel = {
  fullText: string
  blocks: CanonicalBlockUnit[]
}

export function formatDraftFullText(blocks: DraftBlock[]): string {
  return blocks.map((b) => `【${b.heading}】\n\n${b.body}`).join('\n\n')
}

/** Single canonical plain text for a Version — same contract as version.fullText. */
export function getDraftVersionPlainText(version: DraftVersion): string {
  return version.fullText
}

export function getDraftVersionPlainTextFromBlocks(blocks: DraftBlock[]): string {
  return formatDraftFullText(blocks)
}

/** Character count using canonical plain text (includes heading markers and newlines). */
export function getDraftVersionCharCount(version: DraftVersion): number {
  return version.fullText.length
}

/** @deprecated Use getDraftVersionPlainTextFromBlocks().length — kept as alias for UI call sites. */
export function draftVersionCharCount(blocks: DraftBlock[]): number {
  return getDraftVersionPlainTextFromBlocks(blocks).length
}

export function buildVersionCanonicalModel(blocks: DraftBlock[]): VersionCanonicalModel {
  let offset = 0
  const blockUnits: CanonicalBlockUnit[] = []

  for (let i = 0; i < blocks.length; i += 1) {
    if (i > 0) {
      offset += 2 // `\n\n` between blocks
    }

    const block = blocks[i]
    const blockStart = offset
    const headingText = `【${block.heading}】`
    const headingStart = offset
    offset += headingText.length
    offset += 2 // `\n\n` after heading

    const bodyStart = offset
    const bodyParts = block.body.split('\n\n')
    const paragraphs: CanonicalParagraphUnit[] = []

    for (let j = 0; j < bodyParts.length; j += 1) {
      if (j > 0) {
        offset += 2 // `\n\n` between body paragraphs
      }
      const text = bodyParts[j]
      paragraphs.push({
        blockIndex: i,
        paraIndex: j,
        canonicalStart: offset,
        text,
      })
      offset += text.length
    }

    blockUnits.push({
      blockIndex: i,
      blockStart,
      headingStart,
      headingText,
      bodyStart,
      paragraphs,
    })
  }

  return {
    fullText: formatDraftFullText(blocks),
    blocks: blockUnits,
  }
}

function resolveTextNodeToCanonicalOffset(
  textNode: Text,
  offsetInNode: number,
  bodyRoot: HTMLElement,
): number | null {
  const parent = textNode.parentElement
  if (!parent || !bodyRoot.contains(parent)) return null

  const startAttr = parent.getAttribute('data-canonical-start')
  if (startAttr === null) return null

  const base = Number.parseInt(startAttr, 10)
  if (Number.isNaN(base)) return null

  let localBefore = 0
  for (const child of parent.childNodes) {
    if (child === textNode) {
      return base + localBefore + offsetInNode
    }
    if (child.nodeType === Node.TEXT_NODE) {
      localBefore += (child.textContent ?? '').length
    }
  }

  return base + offsetInNode
}

function resolveRangePointToCanonicalOffset(
  container: Node,
  offset: number,
  bodyRoot: HTMLElement,
): number | null {
  if (container.nodeType === Node.TEXT_NODE) {
    return resolveTextNodeToCanonicalOffset(container as Text, offset, bodyRoot)
  }

  if (container.nodeType === Node.ELEMENT_NODE) {
    const el = container as Element
    if (!bodyRoot.contains(el)) return null

    const child = el.childNodes[offset]
    if (child?.nodeType === Node.TEXT_NODE) {
      return resolveTextNodeToCanonicalOffset(child as Text, 0, bodyRoot)
    }
    if (offset > 0) {
      const prev = el.childNodes[offset - 1]
      if (prev) {
        const textLen = prev.textContent?.length ?? 0
        if (prev.nodeType === Node.TEXT_NODE) {
          return resolveTextNodeToCanonicalOffset(prev as Text, textLen, bodyRoot)
        }
        if (prev.nodeType === Node.ELEMENT_NODE) {
          const lastText = getDeepestTextNode(prev)
          if (lastText) {
            return resolveTextNodeToCanonicalOffset(
              lastText,
              lastText.textContent?.length ?? 0,
              bodyRoot,
            )
          }
        }
      }
    }
    if (el.hasAttribute('data-canonical-start')) {
      return Number.parseInt(el.getAttribute('data-canonical-start')!, 10)
    }
  }

  return null
}

function getDeepestTextNode(node: Node): Text | null {
  if (node.nodeType === Node.TEXT_NODE) return node as Text
  for (let i = node.childNodes.length - 1; i >= 0; i -= 1) {
    const found = getDeepestTextNode(node.childNodes[i])
    if (found) return found
  }
  return null
}

function findAllOccurrences(text: string, needle: string): number[] {
  if (!needle) return []
  const indices: number[] = []
  let pos = 0
  while (pos <= text.length - needle.length) {
    const idx = text.indexOf(needle, pos)
    if (idx < 0) break
    indices.push(idx)
    pos = idx + 1
  }
  return indices
}

function disambiguateOffsets(
  fullText: string,
  selectedText: string,
  domStart: number | null,
  domEnd: number | null,
): { start: number | null; end: number | null } {
  const candidates = findAllOccurrences(fullText, selectedText)
  if (candidates.length === 0) return { start: null, end: null }
  if (candidates.length === 1) {
    const start = candidates[0]
    return { start, end: start + selectedText.length }
  }

  if (domStart !== null) {
    const start = candidates.reduce((best, cur) =>
      Math.abs(cur - domStart) < Math.abs(best - domStart) ? cur : best,
    )
    return { start, end: start + selectedText.length }
  }

  if (domEnd !== null) {
    const start = candidates.reduce((best, cur) => {
      const curEnd = cur + selectedText.length
      return Math.abs(curEnd - domEnd) < Math.abs(best + selectedText.length - domEnd)
        ? cur
        : best
    })
    return { start, end: start + selectedText.length }
  }

  return { start: null, end: null }
}

/**
 * Map a DOM Range within a draft version body to a SelectionAnchor.
 * Ask 小孙 and manual copy share this builder.
 */
export function resolveVersionSelectionAnchor(
  version: DraftVersion,
  range: Range,
  bodyRoot: HTMLElement,
): SelectionAnchor {
  const selectedText = range.toString()
  const fullText = getDraftVersionPlainText(version)

  const domStart = resolveRangePointToCanonicalOffset(
    range.startContainer,
    range.startOffset,
    bodyRoot,
  )
  const domEnd = resolveRangePointToCanonicalOffset(
    range.endContainer,
    range.endOffset,
    bodyRoot,
  )

  let startOffset: number | null = null
  let endOffset: number | null = null

  if (domStart !== null && domEnd !== null && domEnd >= domStart) {
    const slice = fullText.slice(domStart, domEnd)
    if (slice === selectedText) {
      startOffset = domStart
      endOffset = domEnd
    }
  }

  if (startOffset === null || endOffset === null) {
    const disambiguated = disambiguateOffsets(fullText, selectedText, domStart, domEnd)
    startOffset = disambiguated.start
    endOffset = disambiguated.end
  }

  return buildSelectionAnchor(version, selectedText, startOffset, endOffset)
}

/** Resolve from a live Selection object (must be within bodyRoot). */
export function resolveVersionSelectionFromSelection(
  version: DraftVersion,
  selection: Selection,
  bodyRoot: HTMLElement,
): SelectionAnchor | null {
  if (selection.isCollapsed || selection.rangeCount === 0) return null
  const range = selection.getRangeAt(0)
  if (!bodyRoot.contains(range.commonAncestorContainer)) return null
  const text = selection.toString()
  if (!text.trim()) return null
  return resolveVersionSelectionAnchor(version, range, bodyRoot)
}

export function getLatestVersionId(turns: Turn[]): string | null {
  for (let i = turns.length - 1; i >= 0; i -= 1) {
    const t = turns[i]
    if (t.kind === 'agent-draft') return t.version.id
  }
  return null
}

export function getVersionOrdinal(turns: Turn[]): number {
  return turns.filter((t) => t.kind === 'agent-draft').length
}

export function findVersionById(turns: Turn[], versionId: string): DraftVersion | null {
  for (const t of turns) {
    if (t.kind === 'agent-draft' && t.version.id === versionId) return t.version
  }
  return null
}

export function createDraftVersion(params: {
  activityId: string
  draftType: DraftTone
  ordinal: number
  parentVersionId: string | null
  sourceMessageId: string | null
  blocks: DraftBlock[]
}): DraftVersion {
  const fullText = formatDraftFullText(params.blocks)
  return {
    id: nextEvidenceId('ver'),
    activityId: params.activityId,
    draftType: params.draftType,
    ordinal: params.ordinal,
    parentVersionId: params.parentVersionId,
    sourceMessageId: params.sourceMessageId,
    blocks: params.blocks,
    fullText,
    createdAt: Date.now(),
  }
}

export function createAgentDraftTurn(params: {
  activityId: string
  draftType: DraftTone
  ordinal: number
  parentVersionId: string | null
  sourceMessageId: string | null
  blocks: DraftBlock[]
}): AgentDraftVersionTurn {
  const version = createDraftVersion(params)
  return {
    kind: 'agent-draft',
    id: nextEvidenceId('turn'),
    version,
    blocks: params.blocks,
  }
}

export function createUserTurn(params: {
  text: string
  attachments?: MessageAttachmentSnapshot[]
  selectionAnchor?: SelectionAnchor
  respondingToVersionId: string | null
}): UserTurn {
  const id = nextEvidenceId('msg')
  return {
    kind: 'user',
    id,
    text: params.text,
    attachments: params.attachments?.map((a) => ({ ...a, messageId: id })),
    selectionAnchor: params.selectionAnchor
      ? { ...params.selectionAnchor, messageId: id }
      : undefined,
    respondingToVersionId: params.respondingToVersionId,
  }
}

export function buildSelectionAnchor(
  version: DraftVersion,
  selectedText: string,
  startOffset: number | null,
  endOffset: number | null,
): SelectionAnchor {
  const fullText = getDraftVersionPlainText(version)
  const start = startOffset
  const end = endOffset

  let prefixContext = ''
  let suffixContext = ''
  if (start !== null && start >= 0) {
    prefixContext = fullText.slice(Math.max(0, start - CONTEXT_LEN), start)
    suffixContext =
      end !== null
        ? fullText.slice(end, Math.min(fullText.length, end + CONTEXT_LEN))
        : ''
  }

  return {
    sourceVersionId: version.id,
    selectedText,
    startOffset: start,
    endOffset: end,
    prefixContext,
    suffixContext,
  }
}

export function resolveRespondingToVersionId(
  turns: Turn[],
  selectionAnchor: SelectionAnchor | null,
): string | null {
  if (selectionAnchor) return selectionAnchor.sourceVersionId
  return getLatestVersionId(turns)
}

export function createCopyBehaviorEvent(params: {
  sourceVersionId: string
  method: CopyMethod
  copiedText: string
  sourceVersionCharCount: number
  anchor?: CopyTextAnchor
}): CopyBehaviorEvent {
  const copiedCharCount = params.copiedText.length
  const copiedRatio =
    params.sourceVersionCharCount > 0
      ? copiedCharCount / params.sourceVersionCharCount
      : 0
  return {
    id: nextEvidenceId('copy'),
    sourceVersionId: params.sourceVersionId,
    method: params.method,
    copiedText: params.copiedText,
    copiedCharCount,
    sourceVersionCharCount: params.sourceVersionCharCount,
    copiedRatio,
    timestamp: Date.now(),
    anchor: params.anchor,
  }
}

export function createLocalSampleUploadRef(
  file: File,
  activityId: string,
  draftType: DraftTone,
): LocalSampleUploadRef {
  const name = file.name
  const dot = name.lastIndexOf('.')
  const extension = dot >= 0 ? name.slice(dot + 1).toLowerCase() : ''
  return {
    clientUploadId: nextEvidenceId('upload'),
    originalFileName: name,
    mimeType: file.type || guessMimeFromExt(extension),
    extension,
    sizeBytes: file.size,
    uploadedAt: Date.now(),
    activityId,
    draftType,
    source: 'upload',
  }
}

export function snapshotComposerAttachments(
  files: { id: string; name: string; ext: string; sizeBytes?: number | null }[],
  activityId: string,
  draftType: DraftTone,
  respondingToVersionId: string | null,
  selectionAnchor?: SelectionAnchor,
): MessageAttachmentSnapshot[] {
  return files.map((f) => ({
    clientAttachmentId: f.id,
    originalFileName: f.name,
    mimeType: guessMimeFromExt(f.ext),
    extension: f.ext,
    sizeBytes: f.sizeBytes ?? null,
    uploadSourceScope: 'composer' as const,
    activityId,
    draftType,
    respondingToVersionId,
    selectionAnchor,
  }))
}

function guessMimeFromExt(ext: string): string {
  const map: Record<string, string> = {
    DOC: 'application/msword',
    DOCX: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    PDF: 'application/pdf',
    TXT: 'text/plain',
    MD: 'text/markdown',
    PPT: 'application/vnd.ms-powerpoint',
    PPTX: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  }
  return map[ext.toUpperCase()] ?? 'application/octet-stream'
}

/** @deprecated Prefer resolveVersionSelectionAnchor — kept for legacy call sites during migration. */
export function computeTextOffsets(
  fullText: string,
  selectedText: string,
): { start: number | null; end: number | null } {
  if (!selectedText) return { start: null, end: null }
  const candidates = findAllOccurrences(fullText, selectedText)
  if (candidates.length === 0) return { start: null, end: null }
  const start = candidates[0]
  return { start, end: start + selectedText.length }
}

export function truncateQuote(text: string, maxLen = 80): string {
  const normalized = text.replace(/\s+/g, ' ').trim()
  if (normalized.length <= maxLen) return normalized
  return `${normalized.slice(0, maxLen)}…`
}

export function buildLocalRevisionMockText(anchor: SelectionAnchor): string {
  const excerpt = anchor.selectedText.slice(0, 40)
  const ellipsis = anchor.selectedText.length > 40 ? '…' : ''
  return `（局部改写示例）${excerpt}${ellipsis} — 此处为针对选中段落的改写结果，不构成新的完整稿版本。`
}

export function createAgentNoteTurn(text: string): AgentNoteTurn {
  return {
    kind: 'agent-note',
    id: nextEvidenceId('turn'),
    text,
  }
}

export function createLocalRevisionTurn(
  anchor: SelectionAnchor,
  sourceVersionId: string,
): AgentLocalRevisionTurn {
  return {
    kind: 'agent-local-revision',
    id: nextEvidenceId('turn'),
    text: buildLocalRevisionMockText(anchor),
    anchor,
    sourceVersionId,
  }
}

export function isDraftTone(value: string): value is DraftTone {
  return value === 'host' || value === 'speech' || value === 'news'
}
