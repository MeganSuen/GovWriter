'use client'

import type { ReactNode } from 'react'
import { Loader2, RefreshCw, X } from 'lucide-react'
import {
  FILE_READ_PHASE_LABEL,
  type FileReadLifecyclePhase,
  isFileReadActive,
  isFileReadFailed,
  isFileReadReady,
} from './file-read-lifecycle'
import { cn } from '@/lib/utils'

export function FileReadPhaseLabel({ phase, activeLabel }: {
  phase: FileReadLifecyclePhase
  activeLabel?: string
}) {
  const active = isFileReadActive(phase)
  const failed = isFileReadFailed(phase)
  const ready = isFileReadReady(phase)

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[11px]',
        active && 'text-ink-faint',
        ready && 'text-ink-faint/80',
        failed && 'text-destructive',
      )}
    >
      {active && <Loader2 className="size-3 shrink-0 animate-spin" aria-hidden />}
      {active && activeLabel ? activeLabel : FILE_READ_PHASE_LABEL[phase]}
    </span>
  )
}

type FileReadChipProps = {
  name: string
  phase: FileReadLifecyclePhase
  onRemove: () => void
  onRetry?: () => void
  leadingIcon?: ReactNode
  className?: string
  activeLabel?: string
}

/** Compact file row/chip with lifecycle status — shared across TEXT surfaces. */
export function FileReadChip({
  name,
  phase,
  onRemove,
  onRetry,
  leadingIcon,
  className,
  activeLabel,
}: FileReadChipProps) {
  const failed = isFileReadFailed(phase)

  return (
    <div
      className={cn(
        'inline-flex max-w-full items-center gap-1.5 rounded-md border bg-paper px-2.5 py-1 text-[12px] shadow-chip',
        failed ? 'border-destructive/30' : 'border-hairline',
        className,
      )}
    >
      {leadingIcon}
      <div className="min-w-0 flex-1">
        <span className="block max-w-[200px] truncate text-ink-soft">{name}</span>
        <FileReadPhaseLabel phase={phase} activeLabel={activeLabel} />
      </div>
      {failed && onRetry && (
        <button
          type="button"
          onClick={onRetry}
          aria-label={`重试 ${name}`}
          className="shrink-0 rounded p-0.5 text-ink-faint transition-colors hover:text-brand"
        >
          <RefreshCw className="size-3" strokeWidth={2} />
        </button>
      )}
      <button
        type="button"
        onClick={onRemove}
        aria-label={`删除 ${name}`}
        className="shrink-0 rounded p-0.5 text-ink-faint transition-colors hover:text-ink"
      >
        <X className="size-3" strokeWidth={2} />
      </button>
    </div>
  )
}

export function FileReadBlockingHint({ message }: { message: string }) {
  return <p className="text-[12px] text-ink-faint">{message}</p>
}
