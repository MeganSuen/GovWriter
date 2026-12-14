'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react'
import { GripVertical } from 'lucide-react'
import type { HostConversationTurn, HostConversationVersion } from '@/lib/host-generation'
import { hostVersionBookmarks } from '@/lib/host-version-bookmarks'
import styles from './workspace-representative.module.css'

const EDGE_GAP = 12

type Position = { left: number; top: number }

function storageKey(workItemId: string) {
  return `govwriter.host-version-bookmarks.position.v2:${workItemId}`
}

function readPosition(workItemId: string): Position | null {
  try {
    const raw = window.localStorage.getItem(storageKey(workItemId))
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<Position>
    return Number.isFinite(value.left) && Number.isFinite(value.top)
      ? { left: value.left!, top: value.top! }
      : null
  } catch {
    return null
  }
}

function retainPosition(workItemId: string, position: Position) {
  try {
    window.localStorage.setItem(storageKey(workItemId), JSON.stringify(position))
  } catch {
    // Position is a disposable local preference; storage failure must not affect the task.
  }
}

function clampPosition(position: Position, width: number, height: number) {
  return {
    left: Math.min(Math.max(EDGE_GAP, position.left), Math.max(EDGE_GAP, window.innerWidth - width - EDGE_GAP)),
    top: Math.min(Math.max(64, position.top), Math.max(64, window.innerHeight - height - EDGE_GAP)),
  }
}

export function HostVersionBookmarks({
  workItemId,
  versions,
  turns,
  modificationBaseVersionId,
  onSelectModificationBase,
}: {
  workItemId: string
  versions: HostConversationVersion[]
  turns: HostConversationTurn[]
  modificationBaseVersionId?: string | null
  onSelectModificationBase?: (workVersionId: string) => void
}) {
  const entries = useMemo(() => hostVersionBookmarks(versions, turns), [turns, versions])
  const panelRef = useRef<HTMLElement>(null)
  const dragRef = useRef<{
    pointerId: number
    offsetX: number
    offsetY: number
  } | null>(null)
  const locatedTimerRef = useRef<number | null>(null)
  const [position, setPosition] = useState<Position | null>(null)
  const [dragging, setDragging] = useState(false)

  const clamped = useCallback((next: Position) => {
    const rect = panelRef.current?.getBoundingClientRect()
    return clampPosition(next, rect?.width ?? 184, rect?.height ?? 240)
  }, [])

  useEffect(() => {
    const stored = readPosition(workItemId)
    setPosition(stored ? clamped(stored) : null)
  }, [clamped, workItemId])

  useEffect(() => {
    const handleResize = () => {
      setPosition(current => current ? clamped(current) : current)
    }
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [clamped])

  useEffect(() => () => {
    if (locatedTimerRef.current !== null) window.clearTimeout(locatedTimerRef.current)
  }, [])

  if (entries.length === 0) return null

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0) return
    const panel = panelRef.current
    if (!panel) return
    const rect = panel.getBoundingClientRect()
    dragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    }
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging(true)
  }

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    setPosition(clamped({
      left: event.clientX - drag.offsetX,
      top: event.clientY - drag.offsetY,
    }))
  }

  const finishDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== event.pointerId) return
    dragRef.current = null
    setDragging(false)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }
    setPosition(current => {
      if (current) retainPosition(workItemId, current)
      return current
    })
  }

  const locateVersion = (workVersionId: string) => {
    const target = Array.from(document.querySelectorAll<HTMLElement>('[data-work-version-id]'))
      .find(element => element.dataset.workVersionId === workVersionId)
    if (!target) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'center' })
    target.focus({ preventScroll: true })
    target.dataset.versionLocated = 'true'
    if (locatedTimerRef.current !== null) window.clearTimeout(locatedTimerRef.current)
    locatedTimerRef.current = window.setTimeout(() => {
      delete target.dataset.versionLocated
      locatedTimerRef.current = null
    }, reduceMotion ? 0 : 1000)
  }

  return <aside
    ref={panelRef}
    className={styles.versionBookmarks}
    aria-label="版本书签，仅用于定位历史稿件"
    style={position
      ? { left: position.left, top: position.top }
      : { right: 22, top: '50%', transform: 'translateY(-50%)' }}
  >
    <button
      type="button"
      className={styles.versionBookmarksHandle}
      aria-label="拖动版本书签"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      data-dragging={dragging ? 'true' : undefined}
    >
      <span>版本</span>
      <GripVertical aria-hidden />
    </button>
    <div
      className={styles.versionBookmarksList}
      data-base-selection={onSelectModificationBase ? 'true' : undefined}
    >
      {entries.map(entry => <button
        key={entry.workVersionId}
        type="button"
        className={styles.versionBookmarkEntry}
        aria-pressed={onSelectModificationBase
          ? entry.workVersionId === modificationBaseVersionId
          : undefined}
        onClick={() => {
          locateVersion(entry.workVersionId)
          onSelectModificationBase?.(entry.workVersionId)
        }}
        title={onSelectModificationBase
          ? `选择主持稿 v${entry.versionNo} 作为修改基础并定位：${entry.note}`
          : `定位到主持稿 v${entry.versionNo}：${entry.note}`}
      >
        <span className={styles.versionBookmarkNumber}>v{entry.versionNo}</span>
        <span className={styles.versionBookmarkNote}>{entry.note}</span>
      </button>)}
    </div>
  </aside>
}
