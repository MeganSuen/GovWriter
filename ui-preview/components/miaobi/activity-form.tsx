'use client'

import { useState, useRef, useCallback, useEffect, type DragEvent } from 'react'
import {
  Upload,
  FileText,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ChevronRight,
  ChevronLeft,
  Check,
  X,
  Plus,
  Loader2,
  FileUp,
  FileWarning,
  BookOpen,
  Calendar,
  MapPin,
  FolderOpen,
  Paperclip,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { ApiError } from '@/lib/activity-api'
import { PendingStorageError } from '@/lib/activity-pending'
import { ACTIVITY_MATERIAL_ACCEPT, useActivityMaterials } from '@/lib/activity-materials'
import { useAgendaPreflight } from '@/lib/agenda-preflight'
import { applyAgendaFields } from '@/lib/agenda-autofill'
import { hasEffectiveAgendaItem } from '@/lib/activity-agenda'
import styles from './workspace-representative.module.css'
import type {
  ActivityFormData,
  ActivityAttachment,
  AgendaFile,
  ExampleActivity,
} from './activity-form-types'
import { MOCK_AGENDA_PARSED, MOCK_EXAMPLE_ACTIVITIES } from './data'
import {
  isFileReadBlocking,
  isFileReadReady,
  startMockFileReadLifecycle,
  type FileReadLifecyclePhase,
} from './file-read-lifecycle'
import { FileReadBlockingHint, FileReadChip } from './file-read-lifecycle-ui'
import { DuplicateFileDialog } from './duplicate-file-dialog'
import { DialogButton, StandardDialog } from './standard-dialog'
import { StatusToast } from './status-toast'

// ─── Constants ────────────────────────────────────────────────────────────────
const AGENDA_MAX_BYTES = 50 * 1024 * 1024 // 50 MB

// Base input — height kept at h-9 (36px) via py-[7px] to be the single height baseline
const inputBase = styles.journeyFormInput

// ─── Props ────────────────────────────────────────────────────────────────────
export type ActivityFormProps = {
  activityId: string
  initialData: ActivityFormData
  onSubmit: (data: ActivityFormData) => void | ActivityFormData | Promise<void | ActivityFormData>
  onAccepted?: (data: ActivityFormData) => void
  initialUnresolved?: boolean
  realHttp?: boolean
  /** 'create'（默认）= 新建活动；'edit' = 修改活动信息 */
  mode?: 'create' | 'edit'
  /** 新建模式下：跳过活动，直接进入 standalone 屁屁替 */
  onSkipToPpt?: () => void
  /** 编辑模式下预填的议程文件状态（已上传 / 已解析） */
  initialAgendaFile?: AgendaFile | null
}

// ─── Mock location suggestions ────────────────────────────────────────────────
const LOCATION_MOCK_POOL: { keyword: string; suggestions: string[] }[] = [
  {
    keyword: '漕河泾',
    suggestions: [
      '上海市徐汇区漕河泾开发区明谷文化园 A座',
      '上海市徐汇区漕河泾开发区浦汇广场 3号楼',
      '上海市闵行区漕河泾新兴技术开发区紫竹科学园区',
      '上海市徐汇区漕溪路399号 · 漕河泾会议中心',
      '上海市徐汇区桂平路391号 · 漕河泾创业中心',
    ],
  },
  {
    keyword: '国家会议',
    suggestions: [
      '北京市朝阳区天辰东路7号 · 国家会议中心 A厅',
      '北京市朝阳区天辰东路7号 · 国家会议中心 多功能厅',
      '北京市朝阳区天辰东路7号 · 国家会议中心 新闻发布厅',
      '北京市朝阳区天辰东路7号 · 国家会议中心 二层宴会厅',
      '北京市朝阳区天辰东路7号 · 国家会议中心 会议室E',
    ],
  },
  {
    keyword: '虹桥',
    suggestions: [
      '上海市闵行区申贵路333号 · 国家会展中心（虹桥）4.2馆',
      '上海市长宁区虹桥路1号 · 虹桥国际会展中心 B厅',
      '上海市闵行区虹桥商务区协和路600号 · 虹桥丽笙酒店大宴会厅',
      '上海市闵行区申长路688号 · 虹桥绿地中心 会议中心',
      '上海市长宁区延安西路2201号 · 虹桥迎宾馆 5号楼',
    ],
  },
]

// Returns mock suggestions for a given input value
function getMockLocationSuggestions(input: string): string[] {
  if (!input || input.length < 2) return []
  const lower = input.toLowerCase()
  for (const pool of LOCATION_MOCK_POOL) {
    if (lower.includes(pool.keyword) || pool.keyword.includes(lower)) {
      return pool.suggestions
    }
  }
  // Generic fallback for any 2+ char input
  return [
    `${input} · 多功能报告厅（东区）`,
    `${input} · 贵宾厅 VIP-3`,
    `${input} · 国际会议中心 主会场`,
    `${input} · 大礼堂 一楼`,
    `${input} · 培训中心 会议室B`,
  ]
}

// ─── DateTimePicker ────────────────────────────────────────────────────────────
// Custom date-time picker: left calendar, right two-column (hour/minute).
const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'))
const MINUTES = ['00', '05', '10', '15', '20', '25', '30', '35', '40', '45', '50', '55']

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}
function getFirstDayOfWeek(year: number, month: number) {
  // Monday-based: 0=Mon … 6=Sun
  const d = new Date(year, month, 1).getDay()
  return (d + 6) % 7
}

function DateTimePicker({
  value,
  onChange,
}: {
  value: string // ISO "YYYY-MM-DDTHH:mm" or ""
  onChange: (v: string) => void
}) {
  const [open, setOpen] = useState(false)
  const today = new Date()

  // Parse current value
  const parsed = value ? new Date(value) : null
  const initYear = parsed ? parsed.getFullYear() : today.getFullYear()
  const initMonth = parsed ? parsed.getMonth() : today.getMonth()
  const initDay = parsed ? parsed.getDate() : today.getDate()
  const initHour = parsed ? String(parsed.getHours()).padStart(2, '0') : '09'
  const initMinute = parsed
    ? MINUTES.find((m) => m === String(Math.round(parsed.getMinutes() / 5) * 5).padStart(2, '0')) ?? '00'
    : '00'

  const [viewYear, setViewYear] = useState(initYear)
  const [viewMonth, setViewMonth] = useState(initMonth)
  const [selDate, setSelDate] = useState<{ y: number; m: number; d: number } | null>(
    parsed ? { y: initYear, m: initMonth, d: initDay } : null,
  )
  const [selHour, setSelHour] = useState(initHour)
  const [selMinute, setSelMinute] = useState(initMinute)

  const hourRef = useRef<HTMLDivElement>(null)
  const minRef = useRef<HTMLDivElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)

  // Native agenda suggestions arrive after mount. Editing starts from the
  // displayed value, rather than the empty form's initial calendar selection.
  useEffect(() => {
    if (!value) { setSelDate(null); return }
    const date = new Date(value)
    if (!Number.isFinite(date.getTime())) return
    setViewYear(date.getFullYear()); setViewMonth(date.getMonth())
    setSelDate({ y: date.getFullYear(), m: date.getMonth(), d: date.getDate() })
    setSelHour(String(date.getHours()).padStart(2, '0'))
    setSelMinute(String(date.getMinutes()).padStart(2, '0'))
  }, [value])

  // Close on outside click
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // Scroll selected hour/minute into view when opening
  useEffect(() => {
    if (!open) return
    setTimeout(() => {
      hourRef.current
        ?.querySelector('[data-selected="true"]')
        ?.scrollIntoView({ block: 'center', behavior: 'instant' })
      minRef.current
        ?.querySelector('[data-selected="true"]')
        ?.scrollIntoView({ block: 'center', behavior: 'instant' })
    }, 30)
  }, [open])

  const displayValue = value
    ? value.replace('T', ' ').replace(/-/g, '/').slice(0, 16)
    : ''

  const daysInMonth = getDaysInMonth(viewYear, viewMonth)
  const firstDow = getFirstDayOfWeek(viewYear, viewMonth)
  const dayCells: (number | null)[] = [
    ...Array(firstDow).fill(null),
    ...Array.from({ length: daysInMonth }, (_, i) => i + 1),
  ]
  while (dayCells.length % 7 !== 0) dayCells.push(null)

  const prevMonth = () => {
    if (viewMonth === 0) { setViewYear((y) => y - 1); setViewMonth(11) }
    else setViewMonth((m) => m - 1)
  }
  const nextMonth = () => {
    if (viewMonth === 11) { setViewYear((y) => y + 1); setViewMonth(0) }
    else setViewMonth((m) => m + 1)
  }

  const handleConfirm = () => {
    if (!selDate) return
    const mm = String(selDate.m + 1).padStart(2, '0')
    const dd = String(selDate.d).padStart(2, '0')
    onChange(`${selDate.y}-${mm}-${dd}T${selHour}:${selMinute}`)
    setOpen(false)
  }

  const handleClear = () => { onChange(''); setSelDate(null); setOpen(false) }

  const goToday = () => {
    setViewYear(today.getFullYear())
    setViewMonth(today.getMonth())
    setSelDate({ y: today.getFullYear(), m: today.getMonth(), d: today.getDate() })
  }

  const MONTH_NAMES = ['1月', '2月', '3月', '4月', '5月', '6月', '7月', '8月', '9月', '10月', '11月', '12月']
  const DOW_NAMES = ['一', '二', '三', '四', '五', '六', '日']

  const toolBtnCls = 'text-[12px] text-ink-faint hover:text-brand transition-colors cursor-pointer'

  return (
    <div ref={wrapRef} className="relative">
      {/* Trigger input */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={cn(
          inputBase,
          'flex items-center justify-between text-left',
          !displayValue && 'text-ink-faint',
        )}
      >
        <span className={displayValue ? 'text-ink' : 'text-ink-faint'}>
          {displayValue || '选择日期和时间（选填）'}
        </span>
        <Calendar className="ml-2 size-4 shrink-0 text-ink-faint" />
      </button>

      {/* Popover */}
      {open && (
        <div className="absolute left-0 top-[calc(100%+4px)] z-50 flex overflow-hidden rounded-xl border border-hairline bg-sheet shadow-sheet">
          {/* Left: Calendar */}
          <div className="w-[236px] p-3">
            {/* Header */}
            <div className="mb-2 flex items-center justify-between">
              <button type="button" onClick={prevMonth} className="rounded p-1 hover:bg-paper-sink text-ink-soft">
                <ChevronLeft className="size-4" />
              </button>
              <span className="text-[13px] font-semibold text-ink">
                {viewYear}年 {MONTH_NAMES[viewMonth]}
              </span>
              <button type="button" onClick={nextMonth} className="rounded p-1 hover:bg-paper-sink text-ink-soft">
                <ChevronRight className="size-4" />
              </button>
            </div>
            {/* DoW row */}
            <div className="mb-1 grid grid-cols-7">
              {DOW_NAMES.map((d) => (
                <div key={d} className="py-0.5 text-center text-[11px] text-ink-faint">{d}</div>
              ))}
            </div>
            {/* Day grid */}
            <div className="grid grid-cols-7 gap-y-0.5">
              {dayCells.map((day, idx) => {
                if (day === null) return <div key={`e-${idx}`} />
                const isSel = selDate && selDate.y === viewYear && selDate.m === viewMonth && selDate.d === day
                const isToday = today.getFullYear() === viewYear && today.getMonth() === viewMonth && today.getDate() === day
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => setSelDate({ y: viewYear, m: viewMonth, d: day })}
                    className={cn(
                      'mx-auto flex size-7 items-center justify-center rounded-full text-[13px] transition-colors',
                      isSel
                        ? 'bg-brand text-white font-semibold'
                        : isToday
                          ? 'border border-brand text-brand font-medium hover:bg-brand-wash'
                          : 'text-ink hover:bg-paper-sink',
                    )}
                  >
                    {day}
                  </button>
                )
              })}
            </div>
            {/* Footer actions */}
            <div className="mt-2 flex items-center gap-3 border-t border-hairline pt-2">
              <button type="button" onClick={handleClear} className={toolBtnCls}>清除</button>
              <button type="button" onClick={goToday} className={toolBtnCls}>今天</button>
            </div>
          </div>

          {/* Divider */}
          <div className="w-px self-stretch bg-hairline" />

          {/* Right: Hour + Minute */}
          <div className="flex w-[140px] flex-col p-3">
            {/* Column headers */}
            <div className="mb-1 grid grid-cols-2 gap-2">
              <div className="text-center text-[12px] text-ink-faint">时</div>
              <div className="text-center text-[12px] text-ink-faint">分</div>
            </div>
            {/* Scroll area */}
            <div className="grid flex-1 grid-cols-2 gap-2 overflow-hidden">
              {/* Hours */}
              <div ref={hourRef} className="overflow-y-auto scrollbar-none" style={{ maxHeight: 200 }}>
                {HOURS.map((h) => (
                  <button
                    key={h}
                    type="button"
                    data-selected={selHour === h}
                    onClick={() => setSelHour(h)}
                    className={cn(
                      'mb-0.5 flex h-7 w-full items-center justify-center rounded-md text-[13px] transition-colors',
                      selHour === h
                        ? 'bg-brand text-white font-semibold'
                        : 'text-ink hover:bg-paper-sink',
                    )}
                  >
                    {h}
                  </button>
                ))}
              </div>
              {/* Minutes */}
              <div ref={minRef} className="overflow-y-auto scrollbar-none" style={{ maxHeight: 200 }}>
                {MINUTES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    data-selected={selMinute === m}
                    onClick={() => setSelMinute(m)}
                    className={cn(
                      'mb-0.5 flex h-7 w-full items-center justify-center rounded-md text-[13px] transition-colors',
                      selMinute === m
                        ? 'bg-brand text-white font-semibold'
                        : 'text-ink hover:bg-paper-sink',
                    )}
                  >
                    {m}
                  </button>
                ))}
              </div>
            </div>
            {/* Confirm button */}
            <button
              type="button"
              onClick={handleConfirm}
              disabled={!selDate}
              className="brand-btn mt-3 w-full rounded-lg py-1.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-40"
            >
              确认
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ─── LocationSuggest ──────────────────────────────────────────────────────────
function LocationSuggest({
  value,
  onChange,
  realHttp = false,
}: {
  value: string
  onChange: (v: string) => void
  realHttp?: boolean
}) {
  const [suggestions, setSuggestions] = useState<string[]>([])
  const [showList, setShowList] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  const handleInput = (val: string) => {
    onChange(val)
    const sug = realHttp ? [] : getMockLocationSuggestions(val)
    setSuggestions(sug)
    setShowList(sug.length > 0)
  }

  const handlePick = (s: string) => {
    onChange(s)
    setShowList(false)
  }

  // Close on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setShowList(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  return (
    <div ref={wrapRef} className="relative">
      <div className="relative">
        <input
          className={cn(inputBase, styles.journeyLocationInput)}
          placeholder="城市 · 场馆（选填）"
          value={value}
          onChange={(e) => handleInput(e.target.value)}
          onFocus={() => {
            const sug = getMockLocationSuggestions(value)
            if (sug.length) { setSuggestions(sug); setShowList(true) }
          }}
        />
        {value && (
          <MapPin className="pointer-events-none absolute right-3 top-1/2 size-3.5 -translate-y-1/2 text-ink-faint" />
        )}
      </div>
      {showList && (
        <ul className="absolute left-0 top-[calc(100%+4px)] z-40 w-full overflow-hidden rounded-lg border border-hairline bg-sheet shadow-sheet">
          {suggestions.map((s, i) => (
            <li key={i}>
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); handlePick(s) }}
                className="flex w-full items-start gap-2 px-3 py-2 text-left text-[13px] text-ink hover:bg-paper-sink"
              >
                <MapPin className="mt-[2px] size-3.5 shrink-0 text-ink-faint" />
                <span>{s}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Internal sub-components
// ═══════════════════════════════════════════════════════════════════════════════

// ─── Section Tab Label — trapezoid hanging from section divider ───────────────
// Shape: top edge = full 140px, bottom edge = 140-(14*2)=112px, sides tuck inward.
// Pixel-based clip-path avoids percentage ambiguity inside flex containers.
// mt-[-1px] overlaps the 1px divider so there is no visible gap between them.
const TAB_W = 140
const TAB_H = 28
const TAB_INSET = 14 // each side tucks in by this many px toward the bottom

function SectionTab({ children }: { children: React.ReactNode }) {
  const cp = `polygon(0px 0px, ${TAB_W}px 0px, ${TAB_W - TAB_INSET}px ${TAB_H}px, ${TAB_INSET}px ${TAB_H}px)`
  return (
    // Relative wrapper: reserves vertical space (TAB_H px) so content below
    // is not overlapped. The tab itself is absolutely positioned within it,
    // centred on the section width and top-edge flush with the divider above.
    <div
      style={{ position: 'relative', height: TAB_H, marginBottom: 20 }}
    >
      <div
        className="cursor-default select-none"
        style={{
          position: 'absolute',
          top: -1,          // overlap the 1px divider line — zero visible gap
          left: '50%',
          transform: 'translateX(-50%)',
          width: TAB_W,
          height: TAB_H,
        }}
      >
        {/* Background layer — clipped to trapezoid */}
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            inset: 0,
            background: 'linear-gradient(100deg, #2d5d8b, #477ca9)',
            clipPath: cp,
            WebkitClipPath: cp,
          }}
        />
        {/* Text layer */}
        <div className="relative flex h-full items-center justify-center text-[13px] font-medium tracking-[0.04em] text-white">
          {children}
        </div>
      </div>
    </div>
  )
}

// ─── Field Label ──────────────────────────────────────────────────────────────
function FieldLabel({
  children,
  required,
}: {
  children: React.ReactNode
  required?: boolean
}) {
  return (
    <p className={styles.journeyFieldLabel}>
      {children}
      {required && (
        <span className="ml-0.5 text-cinnabar" aria-hidden>
          *
        </span>
      )}
    </p>
  )
}

// ─── Compact Segmented Control ────────────────────────────────────────────────
// variant "neutral" (default): grey trough, white pill for selected
// variant "brand": grey trough, brand-blue pill for selected (活动性质)
type SegOption = { value: string; label: string }

function SegmentedControl({
  value,
  onChange,
  options,
  variant = 'neutral',
}: {
  value: string
  onChange: (v: string) => void
  options: SegOption[]
  variant?: 'neutral' | 'brand'
}) {
  return (
    <div
      className={cn(styles.journeySegment, variant === 'brand' && styles.journeyBrandSegment)}
      role="group"
    >
      {options.map((opt) => {
        const selected = value === opt.value
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={selected}
            className={cn(
              'relative inline-flex h-[26px] items-center rounded-[5px] px-3 text-[12.5px] font-medium transition-all',
              selected
                ? variant === 'brand'
                  ? 'bg-brand text-white shadow-chip'
                  : 'bg-sheet text-ink shadow-chip'
                : 'text-ink-faint hover:text-ink-soft',
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}

// ─── Single-row Upload Trigger (matches h-9 input baseline) ──────────────────
function UploadBox({
  label,
  accept = '.pdf,.doc,.docx,.txt,.jpg,.jpeg,.png',
  onFile,
}: {
  label: string
  accept?: string
  onFile: (file: File) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className={cn(styles.control, styles.journeyUploadEntry)}
      >
        <Upload className="size-3.5 shrink-0" />
        <span className="truncate">{label}</span>
      </button>
    </div>
  )
}

// ─── Form File Chip (local, styled same as workspace AttachmentChip) ──────────
function FormFileChip({
  name,
  onRemove,
  readPhase,
  speechRecognition,
}: {
  name: string
  onRemove: () => void
  readPhase?: FileReadLifecyclePhase
  speechRecognition?: ActivityAttachment['speech_recognition']
}) {
  if (readPhase && readPhase !== 'ready') {
    return null
  }

  return (
    <div className={styles.journeyFileChip}>
      <FileText className="size-3.5 shrink-0 text-brand" />
      <div className="min-w-0">
        <span className="block max-w-[200px] truncate">{name}</span>
        {speechRecognition?.status === 'matched' && speechRecognition.speaker_name ? (
          <span className={cn("block max-w-[220px] truncate text-[10px]", styles.journeyFileRecognition)}>
            已识别为“{speechRecognition.speaker_name}”讲话稿
          </span>
        ) : speechRecognition?.status === 'unresolved' ? (
          <span className="block max-w-[220px] truncate text-[10px] text-ink-faint/80">
            未确认发言人，按普通材料处理
          </span>
        ) : readPhase === 'ready' && (
          <span className="text-[10px] text-ink-faint/80">已读取</span>
        )}
      </div>
      <button
        type="button"
        aria-label={`移除 ${name}`}
        onClick={onRemove}
        className="ml-0.5 text-ink-faint transition-colors hover:text-ink"
      >
        <X className="size-3" />
      </button>
    </div>
  )
}

// ─── AttachmentSlot ───────────────────────────────────────────────────────────
// Multi-file slot: shows upload box when empty; switches to chips + "继续上传"
// button once at least one file has been added.
function AttachmentSlot({
  label,
  files,
  onFile,
  onRemove,
  getReadPhase,
  onRetry,
  accept = '.pdf,.doc,.docx,.txt,.jpg,.jpeg,.png',
}: {
  label: string
  files: ActivityAttachment[]
  onFile: (file: File) => void
  onRemove: (id: string) => void
  getReadPhase: (att: ActivityAttachment) => FileReadLifecyclePhase | undefined
  onRetry: (id: string) => void
  accept?: string
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)
  const [dragging, setDragging] = useState(false)
  const handleDragEnter = (event: DragEvent<HTMLElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return
    event.preventDefault()
    dragDepthRef.current += 1
    setDragging(true)
  }
  const handleDragOver = (event: DragEvent<HTMLElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const handleDragLeave = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragging(false)
  }
  const handleDrop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault()
    dragDepthRef.current = 0
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onFile(file)
  }

  if (files.length === 0) {
    return (
      <div>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFile(f)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(styles.control, styles.journeyUploadEntry, dragging && styles.uploadDragging)}
        >
          <Upload className="size-3.5 shrink-0" />
          <span className="truncate">{dragging ? '释放鼠标，上传文件' : label}</span>
        </button>
      </div>
    )
  }

  return (
    <div
      className={cn('space-y-2 rounded-md', styles.journeyAttachmentDrop, dragging && styles.uploadDragging)}
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) onFile(f)
          e.target.value = ''
        }}
      />
      {/* Chips wrap within this slot's width only */}
      <div className="flex flex-wrap gap-1.5">
        {files.map((att) => {
          const phase = att.source_type === 'upload' ? getReadPhase(att) : 'ready'
          if (att.source_type === 'upload' && phase && !isFileReadReady(phase)) {
            return (
              <FileReadChip
                key={att.id}
                name={att.name}
                phase={phase}
                className={cn(styles.journeyFileChip, styles.journeyFilePending, (phase === 'upload_failed' || phase === 'read_failed') && styles.journeyFileFailed)}
                onRemove={() => onRemove(att.id)}
                onRetry={() => onRetry(att.id)}
                leadingIcon={<FileText className="size-3.5 shrink-0 text-brand" />}
                activeLabel="正在读取..."
              />
            )
          }
          return (
            <FormFileChip
              key={att.id}
              name={att.name}
              onRemove={() => onRemove(att.id)}
              readPhase={att.source_type === 'upload' ? phase : undefined}
              speechRecognition={att.speech_recognition}
            />
          )
        })}
      </div>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex h-7 items-center gap-1.5 text-[12px] text-ink-faint transition-colors hover:text-brand"
      >
        <Plus className="size-3.5 shrink-0" />
        继续上传
      </button>
    </div>
  )
}

// ─── Agenda Upload Zone (5-state) ─────────────────────────────────────────────
function AgendaUploadZone({
  agendaFile,
  onFileSelect,
  onReset,
  unavailable = false,
  materials,
  preflight = false,
  transportFailed = false,
  autofillAvailable = true,
}: {
  agendaFile: AgendaFile | null
  onFileSelect: (file: File) => void
  onReset: () => void
  unavailable?: boolean
  materials?: ReturnType<typeof useActivityMaterials>
  preflight?: boolean
  transportFailed?: boolean
  autofillAvailable?: boolean
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const dragDepthRef = useRef(0)
  const [dragging, setDragging] = useState(false)

  const status = agendaFile?.status ?? 'idle'

  const handleDragEnter = (event: DragEvent<HTMLButtonElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return
    event.preventDefault()
    dragDepthRef.current += 1
    setDragging(true)
  }
  const handleDragOver = (event: DragEvent<HTMLButtonElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const handleDragLeave = (event: DragEvent<HTMLButtonElement>) => {
    event.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragging(false)
  }
  const handleDrop = (event: DragEvent<HTMLButtonElement>, onFile: (file: File) => void) => {
    event.preventDefault()
    dragDepthRef.current = 0
    setDragging(false)
    const file = event.dataTransfer.files?.[0]
    if (file) onFile(file)
  }
  const uploadIcon = <span className={styles.combinedUploadIcon} aria-hidden>
    <FolderOpen />
    <Paperclip />
  </span>

  if (materials) {
    const agendas = materials.rows.filter(row => row.purpose === 'agenda')
    if (agendas.length) return <div className="space-y-2">{agendas.map(row => (
      <div key={row.key} className={styles.journeyAgendaSuccess}>
        {row.phase ? <FileReadChip name={row.name} phase={row.phase} onRemove={() => void materials.remove(row.key)} onRetry={() => void materials.retry(row.key)} />
          : <FormFileChip name={row.name} onRemove={() => void materials.remove(row.key)} />}
      </div>
    ))}</div>
    return <div>
      <input ref={inputRef} type="file" accept={ACTIVITY_MATERIAL_ACCEPT} className="sr-only" onChange={e => {
        const file = e.target.files?.[0]
        if (file) void materials.add(file, 'agenda')
        e.target.value = ''
      }} />
      <button type="button" onClick={() => inputRef.current?.click()}
        onDragEnter={handleDragEnter} onDragOver={handleDragOver} onDragLeave={handleDragLeave}
        onDrop={(event) => handleDrop(event, (file) => { void materials.add(file, 'agenda') })}
        className={cn(styles.control, styles.journeyAgendaUpload, dragging && styles.uploadDragging)}>
        {uploadIcon}{dragging ? '释放鼠标，上传议程' : '上传议程文件，支持 PDF / Word（DOCX）/ TXT'}
      </button>
      <p className="mt-1.5 text-[12px] text-ink-faint">上传后读取文件文字并保存为活动材料；活动信息仍可在下方手动填写。</p>
    </div>
  }

  if (status === 'idle') {
    return (
      <div>
        <input
          ref={inputRef}
          type="file"
          accept={preflight ? ACTIVITY_MATERIAL_ACCEPT : '.pdf,.doc,.docx,.txt'}
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) onFileSelect(f)
            e.target.value = ''
          }}
        />
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={(event) => handleDrop(event, onFileSelect)}
          className={cn(styles.control, styles.journeyAgendaUpload, dragging && styles.uploadDragging)}
        >
          {uploadIcon}
          {dragging
            ? '释放鼠标，上传议程'
            : preflight ? '上传议程文件，支持 PDF / Word（DOCX）/ TXT' : '上传议程文件，支持 PDF / Word / TXT'}
        </button>
        <p className="mt-1.5 text-[12px] text-ink-faint">
          {unavailable ? '议程文件上传与解析尚未开放，请在下方手动填写活动议程。' : '上传后稿主任将自动解析并回填活动信息，你可继续修改；没有文件可在下方直接手填'}
        </p>
      </div>
    )
  }

  if (status === 'parsing') {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-hairline bg-paper px-4 py-4">
        <Loader2 className="size-4 shrink-0 animate-spin text-brand" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-ink">{agendaFile!.name}</p>
          <p className="text-[12px] text-ink-faint">稿主任正在解析议程文件……</p>
        </div>
      </div>
    )
  }

  if (status === 'success') {
    return (
      <div className={styles.journeyAgendaSuccess}>
        <CheckCircle2 className="size-4 shrink-0 text-news" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium text-ink">{agendaFile!.name}</p>
          <p className="text-[12px] text-ink-soft">{autofillAvailable ? '解析成功，已自动回填活动信息，你可继续修改' : '解析成功，请核对或填写下方活动信息'}</p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="shrink-0 text-[12px] text-brand underline-offset-2 hover:underline"
        >
          重新上传
        </button>
      </div>
    )
  }

  if (status === 'too_large') {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-banner-border bg-banner px-4 py-4">
        <AlertTriangle className="size-4 shrink-0 text-speech" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-banner-ink">
            你上传的文件太大啦，稿主任吃不下
          </p>
          <p className="text-[12px] text-banner-ink/70">
            文件上限为 50 MB，请压缩后重新上传
          </p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="shrink-0 text-[12px] text-speech underline-offset-2 hover:underline"
        >
          重新上传
        </button>
      </div>
    )
  }

  if (status === 'failed') {
    return (
      <div className="flex items-center gap-3 rounded-xl border border-cinnabar/25 bg-cinnabar/5 px-4 py-4">
        <XCircle className="size-4 shrink-0 text-cinnabar" />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] font-medium text-ink">{transportFailed ? '上传或读取请求未完成，请重试或移除后直接手填活动信息' : '解析失败，请重试或直接手填活动信息'}</p>
          <p className="truncate text-[12px] text-ink-faint">{agendaFile!.name}</p>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="shrink-0 text-[12px] text-brand underline-offset-2 hover:underline"
        >
          重新上传
        </button>
      </div>
    )
  }

  return null
}

// ─── TooLargeModal ────────────────────────────────────────────────────────────
// Shown when an uploaded agenda file exceeds 50 MB.
function TooLargeModal({ onClose }: { onClose: () => void }) {
  return (
    <StandardDialog
      layout="notice"
      onClose={onClose}
      icon={<FileWarning className="mx-auto mb-4 size-12 text-brand" aria-hidden="true" />}
      actions={<DialogButton onClick={onClose}>知道了</DialogButton>}
    >
      <p className="text-[14px] leading-relaxed text-ink-soft">上传文件大小不得超过 50 MB。</p>
    </StandardDialog>
  )
}

function AgendaRequiredModal({ onClose }: { onClose: () => void }) {
  return (
    <StandardDialog
      layout="notice"
      onClose={onClose}
      icon={<AlertTriangle className="mx-auto mb-4 size-12 text-brand" aria-hidden="true" />}
      actions={<DialogButton onClick={onClose}>知道了</DialogButton>}
    >
      <p className="text-[14px] leading-relaxed text-ink-soft">请至少输入一条有效议程环节。</p>
    </StandardDialog>
  )
}

function UnsupportedFormatModal({ onClose }: { onClose: () => void }) {
  return (
    <StandardDialog
      layout="notice"
      onClose={onClose}
      icon={<FileWarning className="mx-auto mb-4 size-12 text-brand" aria-hidden="true" />}
      actions={<DialogButton onClick={onClose}>知道了</DialogButton>}
    >
      <p className="text-[14px] leading-relaxed text-ink-soft">目前仅支持 PDF、Word（DOCX）和 TXT 格式。</p>
    </StandardDialog>
  )
}

// ─── ParsingModal ─────────────────────────────────────────────────────────────
// Shown while the agenda file is being parsed.
// Chubby blue bird flies right→left with trailing dots, linear 2 s loop.
function ParsingModal() {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 backdrop-blur-[2px]">
      <div className="flex w-[380px] flex-col items-center rounded-xl border border-hairline bg-sheet px-8 py-8 shadow-sheet text-center">

        {/* Keyframes injected once per render — global scope is fine for a modal */}
        <style>{`
          @keyframes rtl-fly {
            0%   { transform: translateX(260px)  translateY(0px); }
            25%  { transform: translateX(130px)  translateY(-2px); }
            50%  { transform: translateX(0px)    translateY(0px); }
            75%  { transform: translateX(-130px) translateY(2px); }
            100% { transform: translateX(-260px) translateY(0px); }
          }
        `}</style>

        {/*
          Outer wrapper clips the animation.
          Inner runway (500 px) is wider than the card (316 px inner) so the
          bird group fully enters from the right and exits to the left before
          being clipped, giving a clean crossing without mid-flight cut-off.
        */}
        <div className="mb-6 h-20 w-full overflow-hidden flex items-center justify-center">
          <div className="h-full w-[500px] flex items-center justify-center overflow-hidden">
            <div
              className="flex items-center"
              style={{ animation: 'rtl-fly 2s linear infinite' }}
            >
              {/* Bird SVG — faces left */}
              <svg
                width="72"
                height="60"
                viewBox="0 0 72 60"
                fill="none"
                aria-hidden="true"
                style={{ flexShrink: 0 }}
              >
                <ellipse cx="34" cy="34" rx="22" ry="18" fill="#3e78c2" />
                <ellipse cx="34" cy="38" rx="13" ry="10" fill="white" opacity="0.55" />
                <circle cx="14" cy="22" r="14" fill="#3e78c2" />
                <circle cx="10" cy="17" r="4" fill="#5b96d8" opacity="0.5" />
                <path d="M4 24 L-4 22 L4 28Z" fill="#f0a500" />
                <circle cx="10" cy="21" r="4.5" fill="white" />
                <circle cx="9" cy="21" r="2.5" fill="#0e3d7a" />
                <circle cx="8" cy="20" r="0.9" fill="white" />
                <path d="M34 30 Q44 18 52 24 Q44 27 34 30Z" fill="#1352a2" opacity="0.85" />
                <path d="M54 34 Q64 28 66 36 Q60 36 54 34Z" fill="#1352a2" opacity="0.7" />
                <path d="M54 38 Q65 36 65 44 Q59 41 54 38Z" fill="#2a65b5" opacity="0.6" />
                <path d="M30 51 Q28 55 24 56 M30 51 Q30 55 30 57 M30 51 Q32 55 36 56" stroke="#f0a500" strokeWidth="1.5" strokeLinecap="round" />
                <path d="M42 51 Q40 55 36 56 M42 51 Q42 55 42 57 M42 51 Q44 55 48 56" stroke="#f0a500" strokeWidth="1.5" strokeLinecap="round" />
              </svg>

              {/* Trailing dots — right of bird = behind it while flying left */}
              <div className="ml-3 flex items-center gap-2">
                {[0, 1, 2].map((i) => (
                  <span
                    key={i}
                    className="inline-block rounded-full bg-brand"
                    style={{
                      width: 7 - i,
                      height: 7 - i,
                      opacity: 0.85 - i * 0.2,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>

        <p className="mb-1 text-[15px] font-semibold text-ink">
          稿主任正在卖命解读议程内容
        </p>
        <p className="text-[13px] leading-relaxed text-ink-soft">
          稍等一下，马上把信息填好给你过目
        </p>
      </div>
    </div>
  )
}

// ─── Example Draft Modal ──────────────────────────────────────────────────────
type ModalStep =
  | { kind: 'choice' }
  | { kind: 'activity-list' }
  | { kind: 'draft-list'; activityId: string }

export function ExampleDraftModal({
  activities,
  onConfirmHistory,
  onConfirmUpload,
  onClose,
  toneLabel,
}: {
  activities: ExampleActivity[]
  onConfirmHistory: (payload: {
    name: string
    activityId: string
    draftId: string
  }) => void
  onConfirmUpload: (file: File) => void
  onClose: () => void
  /** 当提供时，往期稿件仅显示该稿型（如「主持稿」），并隐藏无匹配稿件的活动 */
  toneLabel?: string
}) {
  const [step, setStep] = useState<ModalStep>({ kind: 'choice' })
  const [selectedActivityId, setSelectedActivityId] = useState<string | null>(null)
  const [selectedDraftId, setSelectedDraftId] = useState<string | null>(null)
  const uploadRef = useRef<HTMLInputElement>(null)

  // ESC closes modal
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [onClose])

  // 按当前稿型过滤往期稿件；无匹配稿件的活动不显示
  const filteredActivities = toneLabel
    ? activities
        .map((a) => ({ ...a, drafts: a.drafts.filter((d) => d.label === toneLabel) }))
        .filter((a) => a.drafts.length > 0)
    : activities

  const selectedActivity = filteredActivities.find((a) => a.id === selectedActivityId)
  const selectedDraft = selectedActivity?.drafts.find((d) => d.id === selectedDraftId)

  const goToActivityList = () => {
    setStep({ kind: 'activity-list' })
    setSelectedActivityId(null)
    setSelectedDraftId(null)
  }

  const goToDraftList = (activityId: string) => {
    setSelectedActivityId(activityId)
    setSelectedDraftId(null)
    setStep({ kind: 'draft-list', activityId })
  }

  const handleConfirm = () => {
    if (!selectedActivity || !selectedDraft) return
    onConfirmHistory({
      name: `${selectedActivity.title} · ${selectedDraft.label}`,
      activityId: selectedActivity.id,
      draftId: selectedDraft.id,
    })
  }

  const titleEl = () => {
    if (step.kind === 'choice') {
      return (
        <h3 className="text-[15px] font-semibold text-ink">添加范例稿件</h3>
      )
    }
    if (step.kind === 'activity-list') {
      return (
        <h3 className="text-[15px] font-semibold text-ink">选择往期活动</h3>
      )
    }
    return (
      <button
        type="button"
        onClick={goToActivityList}
        className="flex items-center gap-1 text-[13px] text-brand transition-colors hover:text-brand-strong"
      >
        <ChevronLeft className="size-4" />
        重新选择活动
      </button>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 backdrop-blur-[2px]"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div
        className="relative w-[480px] rounded-xl border border-hairline bg-sheet shadow-sheet"
        role="dialog"
        aria-modal="true"
      >
        {/* Modal header */}
        <div className="flex items-center justify-between border-b border-hairline px-5 py-4">
          {titleEl()}
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭"
            className="text-ink-faint transition-colors hover:text-ink"
          >
            <X className="size-4" />
          </button>
        </div>

        {/* Modal body */}
        <div className="p-5">
          {/* Step: choice */}
          {step.kind === 'choice' && (
            <>
              <input
                ref={uploadRef}
                type="file"
                accept=".pdf,.doc,.docx,.txt"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  if (f) {
                    onConfirmUpload(f)
                    onClose()
                  }
                  e.target.value = ''
                }}
              />
              <div className="flex gap-4">
                {/* Option 1: local upload */}
                <button
                  type="button"
                  onClick={() => uploadRef.current?.click()}
                  className="flex flex-1 flex-col items-center gap-3 rounded-lg border-2 border-hairline-strong bg-paper px-4 py-6 text-center transition-all duration-150 will-change-transform hover:-translate-y-0.5 hover:border-brand hover:bg-brand-wash/30 hover:shadow-md active:translate-y-0 active:shadow-sm"
                >
                  <div className="flex size-10 items-center justify-center rounded-full bg-brand-wash">
                    <FileUp className="size-5 text-brand" />
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-ink">上传本地范例稿件</p>
                    <p className="mt-1 text-[12px] text-ink-faint">从本机选择文件上传</p>
                  </div>
                </button>
                {/* Option 2: reference history */}
                <button
                  type="button"
                  onClick={goToActivityList}
                  className="flex flex-1 flex-col items-center gap-3 rounded-lg border-2 border-hairline-strong bg-paper px-4 py-6 text-center transition-all duration-150 will-change-transform hover:-translate-y-0.5 hover:border-brand hover:bg-brand-wash/30 hover:shadow-md active:translate-y-0 active:shadow-sm"
                >
                  <div className="flex size-10 items-center justify-center rounded-full bg-brand-wash">
                    <BookOpen className="size-5 text-brand" />
                  </div>
                  <div>
                    <p className="text-[13px] font-medium text-ink">
                      参考稿主任以前写过的稿件
                    </p>
                    <p className="mt-1 text-[12px] text-ink-faint">从往期活动中选择</p>
                  </div>
                </button>
              </div>
            </>
          )}

          {/* Step: activity list — max 5 rows visible, list-only scrollbar */}
          {step.kind === 'activity-list' && (
            <div>
              <p className="mb-3 text-[12px] text-ink-faint">
                选择一个往期活动，然后从该活动中指定稿件
              </p>
              {filteredActivities.length === 0 && (
                <div className="rounded-md border border-dashed border-hairline-strong bg-paper px-4 py-8 text-center text-[13px] text-ink-faint">
                  暂无同类型的往期稿件可参考
                </div>
              )}
              {/* Each row ~64px; 5 rows = 320px + gap. Overflow only on this div. */}
              <div className="overflow-y-auto" style={{ maxHeight: 340 }}>
                <div className="space-y-2">
                  {filteredActivities.map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => goToDraftList(a.id)}
                      className="flex w-full items-center justify-between rounded-md border border-hairline bg-paper px-4 py-3 text-left transition-colors hover:border-brand hover:bg-brand-wash/30"
                    >
                      <div>
                        <p className="text-[13px] font-medium text-ink">{a.title}</p>
                        <p className="mt-0.5 text-[12px] text-ink-faint">
                          {a.drafts.length} 个稿型 · 最近更新 {a.drafts[0].updated_at}
                        </p>
                      </div>
                      <ChevronRight className="size-4 shrink-0 text-ink-faint" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Step: draft list (single select) */}
          {step.kind === 'draft-list' && selectedActivity && (
            <div>
              <p className="mb-3 text-[13px] font-semibold text-ink">
                {selectedActivity.title}
              </p>
              <div className="space-y-2">
                {selectedActivity.drafts.map((d) => {
                  const isSelected = selectedDraftId === d.id
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => setSelectedDraftId(d.id)}
                      className={cn(
                        'flex w-full items-start gap-3 rounded-md border px-4 py-3 text-left transition-colors',
                        isSelected
                          ? 'border-brand bg-brand-wash/50'
                          : 'border-hairline bg-paper hover:border-brand/40 hover:bg-brand-wash/20',
                      )}
                    >
                      {/* Radio indicator */}
                      <div
                        className={cn(
                          'mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors',
                          isSelected ? 'border-brand' : 'border-hairline-strong',
                        )}
                      >
                        {isSelected && (
                          <div className="size-2 rounded-full bg-brand" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="text-[13px] font-medium text-ink">{d.label}</span>
                          <span className="text-[11px] text-ink-faint">{d.updated_at}</span>
                        </div>
                        <p className="mt-1 truncate text-[12px] text-ink-faint">{d.excerpt}</p>
                      </div>
                    </button>
                  )
                })}
              </div>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={handleConfirm}
                  disabled={!selectedDraft}
                  className="brand-btn rounded-md px-5 py-2 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-40"
                >
                  确认引用
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

// ═══════════════════════════════════════════════════════════════════════════════
// Main ActivityForm
// ═══════════════════════════════════════════════════════════════════════════════
export function ActivityForm({ activityId, initialData, onSubmit, onAccepted, mode = 'create', initialAgendaFile = null, onSkipToPpt, realHttp = false, initialUnresolved = false }: ActivityFormProps) {
  const [showTooLargeModal, setShowTooLargeModal] = useState(false)
  const [showUnsupportedFormatModal, setShowUnsupportedFormatModal] = useState(false)
  const [showDuplicateModal, setShowDuplicateModal] = useState(false)
  const [form, setForm] = useState<ActivityFormData>({ ...initialData, activityId })
  const materials = useActivityMaterials(
    activityId,
    realHttp,
    () => setShowUnsupportedFormatModal(true),
    () => setShowTooLargeModal(true),
    () => setShowDuplicateModal(true),
    form.agenda_raw,
  )
  const realAttachments: ActivityAttachment[] = materials.rows.filter(row => row.purpose !== 'agenda').map(row => ({
    id: row.key, name: row.name, purpose: row.purpose === 'org_info' ? 'org' : row.purpose as 'minutes' | 'other', source_type: 'upload',
    speech_recognition: row.recognition ?? row.raw?.speech_recognition,
  }))
  const editedFields = useRef(new Set<keyof ActivityFormData>())
  const newAgenda = realHttp && mode === 'create'
  const preflight = useAgendaPreflight(
    newAgenda,
    fields => setForm(current => applyAgendaFields(current, fields, editedFields.current)),
    () => setShowUnsupportedFormatModal(true),
    () => setShowTooLargeModal(true),
  )
  const [saveError, setSaveError] = useState(initialUnresolved ? '已恢复尚未确认的原请求，请重试保存以确认结果。' : '')
  const [saving, setSaving] = useState(false)
  const [uncertain, setUncertain] = useState(initialUnresolved)
  const [requiresSave, setRequiresSave] = useState(initialUnresolved)
  const savingRef = useRef(false)
  const [agendaFile, setAgendaFile] = useState<AgendaFile | null>(initialAgendaFile)
  const [showParsingModal, setShowParsingModal] = useState(false)
  const [showAgendaRequiredModal, setShowAgendaRequiredModal] = useState(false)
  /** IMPLEMENTATION_ONLY — UI mock read lifecycle keyed by attachment id. */
  const [uploadReadPhases, setUploadReadPhases] = useState<Record<string, FileReadLifecyclePhase>>({})
  const localFileByAttId = useRef<Map<string, File>>(new Map())
  const lifecycleCancelByAttId = useRef<Map<string, () => void>>(new Map())

  // Global dedup set — keyed by "name|size|lastModified" for File objects,
  // or just "name" for history refs (no File metadata available).
  // Stored in a ref so mutations never trigger re-renders.
  const fileKeys = useRef<Set<string>>(new Set())

  // Generic field setter
  const setField = useCallback(
    <K extends keyof ActivityFormData>(key: K, value: ActivityFormData[K]) => {
      editedFields.current.add(key)
      setForm((prev) => ({ ...prev, [key]: value }))
    },
    [],
  )

  // Key used to track the current agenda file in the global dedup set
  const agendaKey = useRef<string | null>(null)

  // ── Agenda file handling ───────────────────────────────────────────────────
  const handleAgendaFile = useCallback((file: File) => {
    if (newAgenda) {
      void preflight.select(file)
      return
    }
    if (realHttp) { setSaveError('议程文件上传和读取尚未开放，请手动填写活动议程。'); return }
    if (file.size > AGENDA_MAX_BYTES) {
      setShowTooLargeModal(true)
      return
    }
    const dedupKey = `${file.name}|${file.size}|${file.lastModified}`
    if (fileKeys.current.has(dedupKey)) {
      setShowDuplicateModal(true)
      return
    }
    // Remove previous agenda key from dedup set before registering new one
    if (agendaKey.current) {
      fileKeys.current.delete(agendaKey.current)
    }
    agendaKey.current = dedupKey
    fileKeys.current.add(dedupKey)
    setAgendaFile({ name: file.name, size: file.size, status: 'parsing' })
    setShowParsingModal(true)

    // Ensure the loading modal is visible for AT LEAST 2 s, regardless of how
    // fast (or slow) the actual parse takes.  Both the minimum-display timer
    // and the parse result must be ready before we close the modal.
    const MIN_MS = 2000
    const startTs = Date.now()

    // MOCK: replace the Promise below with the real parse API call in production.
    const parsePromise: Promise<Partial<ActivityFormData>> = new Promise((resolve) => {
      setTimeout(() => resolve(MOCK_AGENDA_PARSED as Partial<ActivityFormData>), 0)
    })

    parsePromise
      .then((parsed) => {
        const elapsed = Date.now() - startTs
        const remaining = Math.max(0, MIN_MS - elapsed)
        setTimeout(() => {
          setShowParsingModal(false)
          setAgendaFile((prev) => (prev ? { ...prev, status: 'success' } : prev))
          setForm((prev) => ({ ...prev, ...parsed }))
        }, remaining)
      })
      .catch(() => {
        const elapsed = Date.now() - startTs
        const remaining = Math.max(0, MIN_MS - elapsed)
        setTimeout(() => {
          setShowParsingModal(false)
          setAgendaFile((prev) => (prev ? { ...prev, status: 'failed' } : prev))
        }, remaining)
      })
  }, [realHttp, newAgenda, preflight.select])

  const resetAgenda = useCallback(() => {
    if (newAgenda) { preflight.clear(); return }
    if (agendaKey.current) {
      fileKeys.current.delete(agendaKey.current)
      agendaKey.current = null
    }
    setAgendaFile(null)
  }, [newAgenda, preflight.clear])

  // ── Attachments ───────────────────────────────────────────────────────────
  // Map from attachment id → the dedup key registered for it, so we can
  // clean up fileKeys when an attachment is removed.
  const attachKeyMap = useRef<Map<string, string>>(new Map())

  const getAttachmentReadPhase = useCallback(
    (att: ActivityAttachment): FileReadLifecyclePhase => {
      if (att.source_type !== 'upload') return 'ready'
      return uploadReadPhases[att.id] ?? 'ready'
    },
    [uploadReadPhases],
  )

  const beginUploadAttachmentLifecycle = useCallback((attachmentId: string, file: File) => {
    lifecycleCancelByAttId.current.get(attachmentId)?.()
    localFileByAttId.current.set(attachmentId, file)
    setUploadReadPhases((prev) => ({ ...prev, [attachmentId]: 'uploading' }))
    const cancel = startMockFileReadLifecycle(file.name, (phase) => {
      setUploadReadPhases((prev) => ({ ...prev, [attachmentId]: phase }))
    })
    lifecycleCancelByAttId.current.set(attachmentId, cancel)
  }, [])

  const addAttachment = useCallback((att: ActivityAttachment, dedupKey: string) => {
    if (realHttp) { setSaveError('材料上传和历史引用尚未开放。'); return }
    attachKeyMap.current.set(att.id, dedupKey)
    fileKeys.current.add(dedupKey)
    setForm((prev) => ({ ...prev, attachments: [...prev.attachments, att] }))
  }, [realHttp])

  const removeAttachment = useCallback((id: string) => {
    lifecycleCancelByAttId.current.get(id)?.()
    lifecycleCancelByAttId.current.delete(id)
    localFileByAttId.current.delete(id)
    setUploadReadPhases((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    const key = attachKeyMap.current.get(id)
    if (key) {
      fileKeys.current.delete(key)
      attachKeyMap.current.delete(id)
    }
    setForm((prev) => ({
      ...prev,
      attachments: prev.attachments.filter((a) => a.id !== id),
    }))
  }, [])

  const retryUploadAttachment = useCallback((id: string) => {
    const file = localFileByAttId.current.get(id)
    if (!file) return
    beginUploadAttachmentLifecycle(id, file)
  }, [beginUploadAttachmentLifecycle])

  const handleUploadFile = useCallback(
    (file: File, purpose: ActivityAttachment['purpose']) => {
      if (realHttp) { setSaveError('材料上传尚未开放。'); return }
      const dedupKey = `${file.name}|${file.size}|${file.lastModified}`
      if (fileKeys.current.has(dedupKey)) {
        setShowDuplicateModal(true)
        return
      }
      const id = `att-${Date.now()}`
      addAttachment(
        { id, name: file.name, purpose, source_type: 'upload' },
        dedupKey,
      )
      beginUploadAttachmentLifecycle(id, file)
    },
    [addAttachment, beginUploadAttachmentLifecycle, realHttp],
  )

  // ── Undo / Save 基准（编辑模式） ─────────────────────────────────────────────
  // 基准 = “最近一次保存成功后的完整活动信息”。首次为预填快照，之后每次保存成功后
  // 用当前完整状态刷新。快照覆盖全部可保存字段 + 活动级附件列表 + 议程文件状态，
  // 以及去重用的 ref 集合。焦点/滚动/校验提示不算变化。
  type Snapshot = {
    form: ActivityFormData
    agendaFile: AgendaFile | null
    fileKeys: string[]
    attachEntries: [string, string][]
    agendaKey: string | null
  }

  // 采集“当前完整状态”为一份深拷贝快照（保存成功后写回基准，用它刷新）。
  const captureSnapshot = useCallback(
    (): Snapshot => ({
      form: { ...form, attachments: form.attachments.map((a) => ({ ...a })) },
      agendaFile: agendaFile ? { ...agendaFile } : null,
      fileKeys: Array.from(fileKeys.current),
      attachEntries: Array.from(attachKeyMap.current.entries()),
      agendaKey: agendaKey.current,
    }),
    [form, agendaFile],
  )

  // 基准快照用 state 保存：首次渲染即从预填数据捕获（初始 state 同步来自 props）。
  const [baseline, setBaseline] = useState<Snapshot>(() => ({
    form: { ...initialData, activityId, attachments: initialData.attachments.map((a) => ({ ...a })) },
    agendaFile: initialAgendaFile ? { ...initialAgendaFile } : null,
    fileKeys: Array.from(fileKeys.current),
    attachEntries: Array.from(attachKeyMap.current.entries()),
    agendaKey: agendaKey.current,
  }))

  // 与基准比较：任一可保存内容变化即为 dirty（编辑模式才计算）。
  const isDirty =
    mode === 'edit' &&
    (requiresSave || (realHttp && materials.pending) || JSON.stringify(form) !== JSON.stringify(baseline.form) ||
      JSON.stringify(agendaFile) !== JSON.stringify(baseline.agendaFile))

  // 撤销：一次恢复到基准的全部字段、附件与议程文件状态，并同步重建去重 ref。
  const handleUndo = useCallback(() => {
    if (realHttp) materials.clearPending()
    lifecycleCancelByAttId.current.forEach((cancel) => cancel())
    lifecycleCancelByAttId.current.clear()
    localFileByAttId.current.clear()
    setUploadReadPhases({})
    setForm({ ...baseline.form, attachments: baseline.form.attachments.map((a) => ({ ...a })) })
    setAgendaFile(baseline.agendaFile ? { ...baseline.agendaFile } : null)
    fileKeys.current = new Set(baseline.fileKeys)
    attachKeyMap.current = new Map(baseline.attachEntries)
    agendaKey.current = baseline.agendaKey
  }, [baseline, realHttp, materials.clearPending])

  // 保存确认框 & “保存成功”轻提示的可见状态。
  const [showSaveConfirm, setShowSaveConfirm] = useState(false)
  const [showSavedToast, setShowSavedToast] = useState(false)

  // 点击“确认”：保存当前活动信息（旧稿不变），刷新基准 → 两键重新禁用，
  // 关闭确认框、留在本页并弹出“保存成功”轻提示。
  const handleConfirmSave = useCallback(async () => {
    if (savingRef.current) return
    if (!hasEffectiveAgendaItem(form.agenda_raw)) {
      setShowSaveConfirm(false)
      setShowAgendaRequiredModal(true)
      return
    }
    savingRef.current = true; setSaving(true); setSaveError('')
    const snapshot = captureSnapshot()
    setShowSaveConfirm(false)
    try {
      if (realHttp && (snapshot.agendaFile || snapshot.form.attachments.length)) throw new ApiError('unsupported_activity_materials', 422)
      if (newAgenda) await preflight.beforeSave()
      const accepted = await onSubmit(snapshot.form)
      const acceptedSnapshot = accepted ? { ...snapshot, form: accepted } : snapshot
      if (accepted) setForm(accepted)
      setBaseline(acceptedSnapshot); setUncertain(false); setRequiresSave(false)
      if (newAgenda && accepted) await preflight.afterSave(accepted.activityId)
      if (realHttp && accepted) await materials.afterSave(accepted.activityId)
      if (mode === 'edit') { setShowSavedToast(true); window.setTimeout(() => setShowSavedToast(false), 2000) }
      if (accepted) onAccepted?.(accepted)
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : '保存未完成，请重试。')
      setUncertain(error instanceof ApiError && (error.status === 0 || error.status >= 500) || error instanceof PendingStorageError)
    } finally { savingRef.current = false; setSaving(false) }
  }, [form.agenda_raw, captureSnapshot, onSubmit, onAccepted, mode, realHttp, materials.afterSave, newAgenda, preflight.beforeSave, preflight.afterSave])

  // ── Submit guard: title AND style_nature both required ─────────────────────
  const hasBlockingUploads = realHttp ? materials.blocking || (newAgenda && preflight.blocking) : form.attachments.some(
    (a) => a.source_type === 'upload' && isFileReadBlocking(getAttachmentReadPhase(a)),
  )
  const canSubmit =
    form.title.trim().length > 0 && form.style_nature !== '' && !hasBlockingUploads

  return (
    <>
      {/* ── Outer container: fills remaining flex space beside Sidebar ──────── */}
      <div className={styles.journeyActivityShell}>
        {/* Top breadcrumb bar — shows only "新建活动" / "修改活动信息", no brand prefix */}
        <div className={styles.journeyFormHeader}>
          <span className="text-[14px] font-medium text-ink">
            {mode === 'edit' ? '修改活动信息' : '新建活动'}
          </span>
        </div>

        {/* Scrollable form area — flex-1 + min-h-0 ensures it never grows past viewport */}
        <fieldset disabled={saving || uncertain} className={cn(styles.journeyFormScroll, 'min-w-0 border-0 p-0')}>
          <div className={styles.journeyFormColumn}>
            <div className={styles.journeyActivityForm}>

              {/* ── Section A: Agenda file ──────────────────────────────────── */}
              <div className={styles.journeyFormSection}>
                <SectionTab>议程文件</SectionTab>
                <fieldset disabled={realHttp && !materials.loaded} className="min-w-0">
                <AgendaUploadZone
                  agendaFile={newAgenda ? preflight.agendaFile : agendaFile}
                  onFileSelect={handleAgendaFile}
                  onReset={resetAgenda}
                  unavailable={realHttp && !newAgenda}
                  materials={realHttp && !newAgenda ? materials : undefined}
                  preflight={newAgenda}
                  transportFailed={preflight.transportFailed}
                  autofillAvailable={!newAgenda || preflight.hasSuggestions}
                />
                </fieldset>
              </div>

              <div className={styles.journeyFormDivider} />

              {/* ── Section B: Activity info ───────────��───────────────────���── */}
              <div className={styles.journeyFormSection}>
                <SectionTab>活动信息</SectionTab>
                <div className="space-y-4">
                  {/* Title (required) */}
                  <div>
                    <FieldLabel required>活动主题</FieldLabel>
                    <input
                      className={inputBase}
                      placeholder="例：2026年度科技金融创新峰会"
                      value={form.title}
                      onChange={(e) => setField('title', e.target.value)}
                    />
                  </div>

                  {/* Industry */}
                  <div>
                    <FieldLabel>行业 / 主题背景</FieldLabel>
                    <input
                      className={inputBase}
                      placeholder="如：银行业、教育、政务（选填）"
                      value={form.industry}
                      onChange={(e) => setField('industry', e.target.value)}
                    />
                  </div>

                  {/* Time + Venue */}
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <FieldLabel>活动时间</FieldLabel>
                      <DateTimePicker
                        value={form.event_time}
                        onChange={(v) => setField('event_time', v)}
                      />
                      {realHttp && <p className="mt-1 text-[11px] text-ink-faint">按当前设备时区显示</p>}
                    </div>
                    <div>
                      <FieldLabel>活动地点</FieldLabel>
                      <LocationSuggest
                        realHttp={realHttp}
                        value={form.location}
                        onChange={(v) => setField('location', v)}
                      />
                    </div>
                  </div>

                  {/* Agenda textarea — multi-line, not constrained to h-9 */}
                  <div>
                    <FieldLabel required>活动议程</FieldLabel>
                    <textarea
                      rows={4}
                      className={cn(inputBase, 'resize-y py-2')}
                      placeholder={'例：\n14:00 开场致辞\n14:30 主旨演讲\n15:30 圆桌论坛'}
                      value={form.agenda_raw}
                      onChange={(e) => setField('agenda_raw', e.target.value)}
                    />
                  </div>
                </div>
              </div>

              <div className={styles.journeyFormDivider} />

              {/* ── Section C: Writing style — two-column table layout ──────── */}
              <div className={styles.journeyFormSection}>
                <SectionTab>写作风格</SectionTab>

                {/* Two-column grid: label col (fixed) + control col (auto) */}
                <div className="space-y-0">
                  {/* Row: liveliness */}
                  <StyleRow label="口吻活泼度">
                    <SegmentedControl
                      value={form.style_liveliness}
                      onChange={(v) => setField('style_liveliness', v as ActivityFormData['style_liveliness'])}
                      options={[
                        { value: 'lively', label: '活泼' },
                        { value: 'normal', label: '一般' },
                        { value: 'serious', label: '严肃' },
                      ]}
                    />
                  </StyleRow>

                  {/* Row: party building */}
                  <StyleRow label="党建口吻">
                    <div>
                      <SegmentedControl
                        value={form.style_party_building ? 'yes' : 'no'}
                        onChange={(v) => setField('style_party_building', v === 'yes')}
                        options={[
                          { value: 'yes', label: '是' },
                          { value: 'no', label: '否' },
                        ]}
                      />
                      {form.style_party_building && (
                        <div className="mt-2 flex items-start gap-2 rounded-md border border-brand/20 bg-brand-wash/40 px-3 py-2">
                          <div className="mt-[3px] size-1.5 shrink-0 rounded-full bg-brand" />
                          <p className="text-[12px] text-ink-soft">
                            {realHttp ? '党建口吻设置将随活动保存；参考文件上传尚未开放。' : '可在下方「参考材料」处上传党建参考文件，稿主任将参考用词与风格（选填）'}
                          </p>
                        </div>
                      )}
                    </div>
                  </StyleRow>

                  {/* Row: expertise */}
                  <StyleRow label="专业度">
                    <SegmentedControl
                      value={form.style_expertise}
                      onChange={(v) => setField('style_expertise', v as ActivityFormData['style_expertise'])}
                      options={[
                        { value: 'professional', label: '专业' },
                        { value: 'general', label: '普世' },
                      ]}
                    />
                  </StyleRow>

                  {/* Row: content style */}
                  <StyleRow label="内容风格">
                    <SegmentedControl
                      value={form.style_content}
                      onChange={(v) => setField('style_content', v as ActivityFormData['style_content'])}
                      options={[
                        { value: 'vision', label: '务虚' },
                        { value: 'vision_opinion', label: '务虚有观点' },
                        { value: 'practical', label: '务实' },
                      ]}
                    />
                  </StyleRow>

                  {/* Row: nature (required) */}
                  <StyleRow label={<>活动性质<span className="ml-0.5 text-cinnabar" aria-hidden>*</span></>}>
                    <div>
                      <SegmentedControl
                        variant="brand"
                        value={form.style_nature}
                        onChange={(v) => setField('style_nature', v as ActivityFormData['style_nature'])}
                        options={[
                          { value: 'closed', label: '闭门活动' },
                          { value: 'open', label: '开放活动' },
                        ]}
                      />
                      {form.style_nature === '' && (
                        <p className="mt-1.5 text-[12px] text-ink-faint">
                          请选择活动性质，这将影响稿件的脱敏措辞与受众定位
                        </p>
                      )}
                    </div>
                  </StyleRow>
                </div>
              </div>

              <div className={styles.journeyFormDivider} />

              {/* ── Section D: Reference materials ─────────────────────────── */}
              <div className={styles.journeyFormSection}>
                <SectionTab>参考材料</SectionTab>
                {realHttp && <p className="mb-2 text-[12px] text-ink-faint">支持 PDF / Word（DOCX）/ TXT；文件上传后自动保存。历史引用尚未开放。</p>}
                <div className="space-y-4">
                  {/* Org material + website — left: slot grows, right: input pinned to top */}
                  <div>
                    <FieldLabel>相关机构材料 / 官网</FieldLabel>
                    <div className="grid grid-cols-2 items-start gap-3">
                      <fieldset disabled={realHttp && !materials.loaded} className="min-w-0"><AttachmentSlot
                        label="上传机构材料"
                        accept={realHttp ? ACTIVITY_MATERIAL_ACCEPT : undefined}
                        files={(realHttp ? realAttachments : form.attachments).filter((a) => a.purpose === 'org')}
                        onFile={(f) => realHttp ? void materials.add(f, 'org_info') : handleUploadFile(f, 'org')}
                        onRemove={realHttp ? materials.remove : removeAttachment}
                        getReadPhase={realHttp ? att => materials.rows.find(row => row.key === att.id)?.phase : getAttachmentReadPhase}
                        onRetry={realHttp ? materials.retry : retryUploadAttachment}
                      /></fieldset>
                      <input
                        className={inputBase}
                        placeholder="机构官网网址（选填）"
                        value={form.org_website}
                        onChange={(e) => setField('org_website', e.target.value)}
                      />
                    </div>
                  </div>

                  {/* Minutes + Other — side by side slots */}
                  <div>
                    <FieldLabel>活动纪要 / 其他参考资料</FieldLabel>
                    <div className="grid grid-cols-2 gap-3">
                      <fieldset disabled={realHttp && !materials.loaded} className="min-w-0"><AttachmentSlot
                        label="活动纪要"
                        accept={realHttp ? ACTIVITY_MATERIAL_ACCEPT : undefined}
                        files={(realHttp ? realAttachments : form.attachments).filter((a) => a.purpose === 'minutes')}
                        onFile={(f) => realHttp ? void materials.add(f, 'minutes') : handleUploadFile(f, 'minutes')}
                        onRemove={realHttp ? materials.remove : removeAttachment}
                        getReadPhase={realHttp ? att => materials.rows.find(row => row.key === att.id)?.phase : getAttachmentReadPhase}
                        onRetry={realHttp ? materials.retry : retryUploadAttachment}
                      /></fieldset>
                      <fieldset disabled={realHttp && !materials.loaded} className="min-w-0"><AttachmentSlot
                        label="其他参考资料"
                        accept={realHttp ? ACTIVITY_MATERIAL_ACCEPT : undefined}
                        files={(realHttp ? realAttachments : form.attachments).filter((a) => a.purpose === 'other')}
                        onFile={(f) => realHttp ? void materials.add(f, 'other') : handleUploadFile(f, 'other')}
                        onRemove={realHttp ? materials.remove : removeAttachment}
                        getReadPhase={realHttp ? att => materials.rows.find(row => row.key === att.id)?.phase : getAttachmentReadPhase}
                        onRetry={realHttp ? materials.retry : retryUploadAttachment}
                      /></fieldset>
                    </div>
                  </div>

                  {/* Supplement note — multi-line, not constrained to h-9 */}
                  <div>
                    <FieldLabel>补充说明</FieldLabel>
                    <textarea
                      rows={3}
                      className={cn(inputBase, 'resize-y py-2')}
                      placeholder="有什么特别要注意的地方，都可以告诉稿主任（选填）"
                      value={form.supplement_note}
                      onChange={(e) => setField('supplement_note', e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </fieldset>

        {saveError && <p role="alert" className="border-t border-hairline px-6 py-3 text-[13px] text-destructive">{saveError}</p>}
        {realHttp && materials.error && <p role="alert" className="border-t border-hairline px-6 py-3 text-[13px] text-destructive">{materials.error}</p>}
        {newAgenda && preflight.error && <p role="alert" className="border-t border-hairline px-6 py-3 text-[13px] text-destructive">{preflight.error}</p>}
        {realHttp && materials.pending && <p className="px-6 py-2 text-[12px] text-ink-faint">已选文件将在活动创建成功后上传。</p>}
        {/* ── Bottom action bar (outside scroll) ──────────────────────────── */}
        <div className={styles.journeyFormFooter}>
          {!canSubmit && mode === 'create' && !hasBlockingUploads && (
            <p className="mr-4 text-[12px] text-ink-faint">
              {form.title.trim().length === 0 && form.style_nature === ''
                ? '请填写活动主题并选择活动性质'
                : form.title.trim().length === 0
                  ? '请填写活动主题'
                  : '请选择活动性质'}
            </p>
          )}
          {hasBlockingUploads && (
            <div className="mr-4">
              <FileReadBlockingHint message="请等待附件读取完成" />
            </div>
          )}
          {mode === 'edit' && (
            <button
              type="button"
              onClick={handleUndo}
              disabled={!isDirty || saving || uncertain}
              className={cn(styles.control, styles.journeySecondary)}
            >
              撤销
            </button>
          )}
          <div className={styles.journeyFormButtons}>
            <button
              type="button"
              onClick={() => (mode === 'edit' && !uncertain ? setShowSaveConfirm(true) : void handleConfirmSave())}
              disabled={saving || !canSubmit || (mode === 'edit' && !isDirty)}
              className={cn(styles.control, styles.journeyPrimary, mode === 'create' && styles.journeyCreateAction)}
            >
              {saving ? '正在保存…' : uncertain ? '重试保存' : mode === 'edit' ? (
                '保存修改'
              ) : (
                <span className="pl-[1em] tracking-[1em]">完成</span>
              )}
            </button>
            {mode === 'create' && onSkipToPpt && (
              <button
                type="button"
                onClick={onSkipToPpt}
                className={cn(styles.control, styles.journeySecondary, styles.journeyCreateAction)}
              >
                <span className="flex flex-col items-center leading-snug">
                  <span>跳过活动</span>
                  <span>直接做PPT</span>
                </span>
              </button>
            )}
          </div>
        </div>

      </div>

      {/* ── Too-large file modal ────────────────────────────────────────── */}
      {showTooLargeModal && (
        <TooLargeModal onClose={() => setShowTooLargeModal(false)} />
      )}

      {/* ── Duplicate file modal ─────────────────────────────────────────── */}
      {showDuplicateModal && (
        <DuplicateFileDialog onClose={() => setShowDuplicateModal(false)} />
      )}

      {showAgendaRequiredModal && (
        <AgendaRequiredModal onClose={() => setShowAgendaRequiredModal(false)} />
      )}

      {showUnsupportedFormatModal && (
        <UnsupportedFormatModal onClose={() => setShowUnsupportedFormatModal(false)} />
      )}

      {/* The established animation follows actual preflight work on the real path. */}
      {(newAgenda ? preflight.loading : showParsingModal) && <ParsingModal />}

      {/* ── Save confirm modal（沿用全站确认框样式） ─────────────────────── */}
      {showSaveConfirm && (
        <StandardDialog
          title="保存修改"
          onClose={() => setShowSaveConfirm(false)}
          actions={(
            <>
              <DialogButton variant="secondary" onClick={() => setShowSaveConfirm(false)}>返回</DialogButton>
              <DialogButton onClick={handleConfirmSave}>确认</DialogButton>
            </>
          )}
        >
          <p className="text-[14px] leading-relaxed text-ink-soft">
            修改活动信息不会自动改动已经生成的稿件；之后新生成或继续修改的内容，将使用最新活动信息。确认保存吗？
          </p>
        </StandardDialog>
      )}

      {/* ── “保存成功” 轻提示（约 2s 自动消失） ───────────────────────────── */}
      {/* 与“保存修改”确认弹窗面板同一中心点，相对浏览器视口固定居中：
          left:50% / top:50% / translate(-50%,-50%)，不随滚动移动、不加蒙层。 */}
      {/* 样式参考 /login 提示：浅黑半透明底、圆角、阴影、白字，尺寸加大更醒目。 */}
      {showSavedToast && (
        <StatusToast message="保存成功" />
      )}

    </>
  )
}

// ─── Style Row helper (two-column layout for writing style section) ───────────
function StyleRow({
  label,
  children,
}: {
  label: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="flex items-start gap-0 py-3 [&:not(:last-child)]:border-b [&:not(:last-child)]:border-hairline/60">
      {/* Label column — fixed 100px, vertically centered with first line of control */}
      <div className="w-[100px] shrink-0 pt-[7px] text-[13px] font-medium text-ink-soft">
        {label}
      </div>
      {/* Control column — takes remaining space */}
      <div className="min-w-0 flex-1">
        {children}
      </div>
    </div>
  )
}
