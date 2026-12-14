'use client'

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
} from 'react'
import { createPortal } from 'react-dom'
import {
  Check,
  Copy,
  Download,
  FileSearch,
  MessageCircle,
} from 'lucide-react'

import type { SelectionAnchor } from './draft-evidence-types'
import type { HostTextHighlightRange } from '@/lib/host-version-diff'
import type {
  HostDraftAnnotation,
  HostDraftEvidence,
} from '@/lib/host-draft-presentation'
import { cn } from '@/lib/utils'
import styles from './workspace-representative.module.css'

export type { HostDraftAnnotation, HostDraftEvidence } from '@/lib/host-draft-presentation'

type HostDraftPanelProps = {
  draftLabel?: string
  versionNo: number
  baseVersionNo?: number
  text: string
  diffRanges?: HostTextHighlightRange[]
  annotations?: HostDraftAnnotation[]
  workVersionId?: string
  onCopy: (cleanText: string) => void | Promise<void>
  onDownload: (cleanText: string) => void
  onAskSelection?: (anchor: SelectionAnchor) => void
  resolveSelectionEvidence?: (anchor: SelectionAnchor) => HostDraftEvidence | null
  onAnnotationCommit?: (annotationId: string, value: string) => void
}

type SelectionUi = {
  top: number
  left: number
  anchor: SelectionAnchor
}

const EMPTY_DIFF_RANGES: HostTextHighlightRange[] = []
const EMPTY_ANNOTATIONS: HostDraftAnnotation[] = []

function validAnnotations(text: string, annotations: HostDraftAnnotation[]) {
  const sorted = annotations
    .filter((item) => item.start >= 0 && item.end > item.start && item.end <= text.length)
    .sort((left, right) => left.start - right.start || left.end - right.end)
  return sorted.filter((item, index) => index === 0 || sorted[index - 1].end <= item.start)
}

function cleanTextWithAnnotations(
  text: string,
  annotations: HostDraftAnnotation[],
  values: Record<string, string>,
) {
  let cursor = 0
  let result = ''
  for (const annotation of annotations) {
    result += text.slice(cursor, annotation.start)
    result += values[annotation.id] ?? text.slice(annotation.start, annotation.end)
    cursor = annotation.end
  }
  return result + text.slice(cursor)
}

function selectionOffset(root: HTMLElement, node: Node, offset: number) {
  const range = document.createRange()
  range.selectNodeContents(root)
  range.setEnd(node, offset)
  return range.toString().length
}

export function HostDraftPanel({
  versionNo,
  draftLabel = '主持稿',
  baseVersionNo,
  text,
  diffRanges = EMPTY_DIFF_RANGES,
  annotations = EMPTY_ANNOTATIONS,
  workVersionId,
  onCopy,
  onDownload,
  onAskSelection,
  resolveSelectionEvidence,
  onAnnotationCommit,
}: HostDraftPanelProps) {
  const safeAnnotations = useMemo(() => validAnnotations(text, annotations), [annotations, text])
  const [showDiff, setShowDiff] = useState(false)
  const [copied, setCopied] = useState(false)
  const [annotationStates, setAnnotationStates] = useState<Record<string, 'pending' | 'reviewed'>>(
    () => Object.fromEntries(safeAnnotations.map((item) => [item.id, item.state])),
  )
  const [annotationValues, setAnnotationValues] = useState<Record<string, string>>(
    () => Object.fromEntries(safeAnnotations.map((item) => [item.id, text.slice(item.start, item.end)])),
  )
  const [openAnnotationId, setOpenAnnotationId] = useState<string | null>(null)
  const [editingAnnotationId, setEditingAnnotationId] = useState<string | null>(null)
  const [selectionUi, setSelectionUi] = useState<SelectionUi | null>(null)
  const [selectionEvidenceOpen, setSelectionEvidenceOpen] = useState(false)
  const bodyRef = useRef<HTMLDivElement>(null)
  const annotationCloseTimer = useRef<number | null>(null)

  useEffect(() => {
    setAnnotationStates(Object.fromEntries(safeAnnotations.map((item) => [item.id, item.state])))
    setAnnotationValues(Object.fromEntries(
      safeAnnotations.map((item) => [item.id, text.slice(item.start, item.end)]),
    ))
  }, [safeAnnotations, text])

  const pendingCount = safeAnnotations.filter((item) =>
    (annotationStates[item.id] ?? item.state) === 'pending').length
  const cleanText = useMemo(
    () => cleanTextWithAnnotations(text, safeAnnotations, annotationValues),
    [annotationValues, safeAnnotations, text],
  )

  const renderedSegments = useMemo(() => {
    const boundaries = new Set([0, text.length])
    for (const annotation of safeAnnotations) {
      boundaries.add(annotation.start)
      boundaries.add(annotation.end)
    }
    const insideAnnotation = (point: number) => safeAnnotations.some((item) =>
      point > item.start && point < item.end)
    for (const range of diffRanges) {
      const start = Math.max(0, Math.min(text.length, range.start))
      const end = Math.max(0, Math.min(text.length, range.end))
      if (!insideAnnotation(start)) boundaries.add(start)
      if (!insideAnnotation(end)) boundaries.add(end)
    }
    const points = Array.from(boundaries).sort((left, right) => left - right)
    return points.slice(0, -1).map((start, index) => {
      const end = points[index + 1]
      const annotation = safeAnnotations.find((item) => item.start <= start && item.end >= end)
      const changed = diffRanges.some((range) => range.start < end && range.end > start)
      return { start, end, annotation, changed }
    }).filter((item) => item.end > item.start)
  }, [diffRanges, safeAnnotations, text.length])

  useEffect(() => {
    const updateSelection = () => {
      const body = bodyRef.current
      const selection = window.getSelection()
      if (!body || !selection || selection.isCollapsed || selection.rangeCount === 0) {
        setSelectionUi(null)
        setSelectionEvidenceOpen(false)
        return
      }
      const range = selection.getRangeAt(0)
      if (!body.contains(range.commonAncestorContainer)) return
      const selectedText = selection.toString().trim()
      if (!selectedText) return
      const rect = range.getBoundingClientRect()
      const startOffset = selectionOffset(body, range.startContainer, range.startOffset)
      const endOffset = selectionOffset(body, range.endContainer, range.endOffset)
      setSelectionUi({
        top: Math.max(8, rect.top - 49),
        left: rect.left + rect.width / 2,
        anchor: {
          sourceVersionId: workVersionId ?? `preview-version-${versionNo}`,
          selectedText,
          startOffset,
          endOffset,
          prefixContext: cleanText.slice(Math.max(0, startOffset - 24), startOffset),
          suffixContext: cleanText.slice(endOffset, endOffset + 24),
        },
      })
    }
    const dismiss = (event: PointerEvent) => {
      const target = event.target
      if (!(target instanceof Element)) return
      if (target.closest('[data-host-selection-ui]')) return
      setSelectionEvidenceOpen(false)
    }
    document.addEventListener('selectionchange', updateSelection)
    document.addEventListener('pointerdown', dismiss)
    window.addEventListener('scroll', updateSelection, true)
    return () => {
      document.removeEventListener('selectionchange', updateSelection)
      document.removeEventListener('pointerdown', dismiss)
      window.removeEventListener('scroll', updateSelection, true)
    }
  }, [cleanText, versionNo, workVersionId])

  const handleCopy = async () => {
    await onCopy(cleanText)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 2000)
  }

  const openAnnotation = (id: string) => {
    if (annotationCloseTimer.current !== null) window.clearTimeout(annotationCloseTimer.current)
    if (editingAnnotationId !== id) setOpenAnnotationId(id)
  }
  const closeAnnotationSoon = () => {
    if (annotationCloseTimer.current !== null) window.clearTimeout(annotationCloseTimer.current)
    annotationCloseTimer.current = window.setTimeout(() => setOpenAnnotationId(null), 220)
  }
  const selectionEvidence = selectionUi
    ? resolveSelectionEvidence?.(selectionUi.anchor) ?? {
        classification: '未找到已保存依据' as const,
        title: null,
        description: '可结合原始材料核对，或引用该段文字向主任询问。',
        url: undefined,
      }
    : null

  const handleAsk = (event: ReactMouseEvent<HTMLButtonElement>) => {
    event.preventDefault()
    if (!selectionUi || !onAskSelection) return
    onAskSelection(selectionUi.anchor)
    window.getSelection()?.removeAllRanges()
    setSelectionUi(null)
    setSelectionEvidenceOpen(false)
  }

  return <article
    className={styles.draft}
    data-work-version-id={workVersionId}
    data-draft-panel=""
    tabIndex={-1}
  >
    <header className={styles.draftPanelHeader}>
      <div className={styles.draftRibbon} aria-label={`${draftLabel}第 ${versionNo} 版`}>
        <span className={styles.draftRibbonTitle}>{draftLabel} v{versionNo}</span>
        {baseVersionNo !== undefined && <span className={styles.draftRibbonSource}>
          基于 v{baseVersionNo} 修改
        </span>}
      </div>
      <div className={styles.draftHeaderLine}>
        {diffRanges.length > 0 && <button
          type="button"
          className={cn(styles.control, styles.diffToggle, showDiff && styles.diffToggleActive)}
          aria-pressed={showDiff}
          onClick={() => setShowDiff((value) => !value)}
        >
          {showDiff ? '隐藏改动虚线' : '查看本次改动'}
        </button>}
        <span className={styles.draftHeaderSpacer} aria-hidden />
        {pendingCount > 0 && <span className={styles.draftPendingStatus}>
          <span className={styles.draftPendingDot} aria-hidden />
          尚有 {pendingCount} 项表述待确认
        </span>}
        <span className={styles.draftHeaderSeparator} aria-hidden />
        <button
          type="button"
          onClick={() => onDownload(cleanText)}
          aria-label="按公文格式下载 Word"
          title="下载清洁版 Word"
          className={cn(styles.control, styles.draftHeaderIcon)}
        >
          <Download aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label="无格式复制全文"
          title="复制清洁正文"
          className={cn(styles.control, styles.draftHeaderIcon, copied && styles.copied)}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </button>
      </div>
    </header>

    <div ref={bodyRef} className={styles.draftPanelBody} data-draft-version-body="">
      <p className={cn(styles.draftParagraph, styles.draftPanelText)}>
        {renderedSegments.map(({ start, end, annotation, changed }) => {
          if (annotation) {
            const value = annotationValues[annotation.id] ?? text.slice(start, end)
            const state = annotationStates[annotation.id] ?? annotation.state
            const sourceOpen = openAnnotationId === annotation.id && editingAnnotationId !== annotation.id
            return <span
              key={`${start}-${end}-${annotation.id}`}
              className={styles.draftAnnotationWrap}
              onPointerEnter={() => openAnnotation(annotation.id)}
              onPointerLeave={closeAnnotationSoon}
            >
              <span
                className={cn(
                  styles.draftAnnotation,
                  state === 'pending' ? styles.draftAnnotationPending : styles.draftAnnotationReviewed,
                  showDiff && changed && styles.diffUnderline,
                )}
                contentEditable={Boolean(onAnnotationCommit)}
                suppressContentEditableWarning
                spellCheck={false}
                role={onAnnotationCommit ? 'textbox' : undefined}
                tabIndex={onAnnotationCommit ? 0 : undefined}
                aria-label={state === 'pending'
                  ? `待确认表述：${value}`
                  : `已由用户处理的表述：${value}`}
                onFocus={() => {
                  setEditingAnnotationId(annotation.id)
                  setOpenAnnotationId(null)
                }}
                onInput={(event) => setAnnotationValues((current) => ({
                  ...current,
                  [annotation.id]: event.currentTarget.textContent ?? '',
                }))}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    event.currentTarget.blur()
                  }
                }}
                onBlur={(event) => {
                  const nextValue = event.currentTarget.textContent ?? ''
                  setEditingAnnotationId(null)
                  setAnnotationStates((current) => ({ ...current, [annotation.id]: 'reviewed' }))
                  setAnnotationValues((current) => ({ ...current, [annotation.id]: nextValue }))
                  onAnnotationCommit?.(annotation.id, nextValue)
                }}
              >{value}</span>
              {sourceOpen && annotation.evidence && <span
                className={cn(styles.draftEvidencePopover, styles.draftAnnotationPopover)}
                role="dialog"
                onPointerEnter={() => openAnnotation(annotation.id)}
                onPointerLeave={closeAnnotationSoon}
              >
                <span className={styles.draftEvidenceKicker}>{annotation.evidence.classification}</span>
                <strong>{annotation.evidence.title}</strong>
                <span>{annotation.evidence.description}</span>
                {annotation.evidence.url && <a
                  href={annotation.evidence.url}
                  target="_blank"
                  rel="noreferrer"
                  className={styles.draftSourceLink}
                >前往查看</a>}
              </span>}
            </span>
          }
          return <span
            key={`${start}-${end}`}
            className={showDiff && changed ? styles.diffUnderline : undefined}
          >{text.slice(start, end)}</span>
        })}
      </p>
    </div>

    {selectionUi && (onAskSelection || resolveSelectionEvidence) && createPortal(<div
      data-host-selection-ui=""
      className={styles.draftSelectionToolbar}
      style={{ top: selectionUi.top, left: selectionUi.left }}
      role="toolbar"
      aria-label="所选文字操作"
      onPointerDown={(event) => event.preventDefault()}
    >
      <button
        type="button"
        className={styles.draftSelectionAction}
        onClick={handleAsk}
        disabled={!onAskSelection}
      >
        <MessageCircle aria-hidden />
        询问稿主任
      </button>
      <span className={styles.draftToolbarSeparator} aria-hidden />
      <button
        type="button"
        className={styles.draftSelectionAction}
        aria-expanded={selectionEvidenceOpen}
        onClick={(event) => {
          event.stopPropagation()
          setSelectionEvidenceOpen((value) => !value)
        }}
      >
        <FileSearch aria-hidden />
        查看依据
      </button>
      {selectionEvidenceOpen && selectionEvidence && <span
        className={cn(styles.draftEvidencePopover, styles.draftSelectionEvidence)}
        role="dialog"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <span className={styles.draftEvidenceKicker}>{selectionEvidence.classification}</span>
        {selectionEvidence.title && <strong>{selectionEvidence.title}</strong>}
        <span>{selectionEvidence.description}</span>
        {selectionEvidence.url && <a
          href={selectionEvidence.url}
          target="_blank"
          rel="noreferrer"
          className={styles.draftSourceLink}
        >前往查看</a>}
      </span>}
    </div>, document.body)}
  </article>
}
