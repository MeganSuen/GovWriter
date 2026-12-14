'use client'

import { useState, useRef, useEffect, useCallback } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import {
  Plus,
  PenTool,
  MoreHorizontal,
  Pin,
  Pencil,
  Trash2,
  AlertTriangle,
  UserCheck,
  Database,
  BookOpen,
  MessageSquareText,
} from 'lucide-react'
import { type WorkContainerSidebarItem } from './work-container-sidebar-items'
import { cn } from '@/lib/utils'
import { useApiSnapshot, logout } from '@/lib/activity-api'
import { isLocalDevelopment } from '@/lib/deployment-mode'
import styles from './workspace-representative.module.css'
import { DialogButton, StandardDialog } from './standard-dialog'

function emailInitial(email: string): string {
  const match = email.match(/[a-zA-Z]/)
  return match ? match[0].toUpperCase() : '?'
}

function accountAbbreviation(readableCode: string, email: string): string {
  const issued = /^GW-([A-Z0-9]{1,32})-[0-9A-F]{12}$/i.exec(readableCode.trim())
  if (issued) return issued[1].toLowerCase()
  const emailLocalPart = email.trim().toLowerCase().split('@', 1)[0]
  const fallback = emailLocalPart.match(/^[a-z0-9]+/)?.[0]
  return fallback || '未验证'
}

// ─── Sidebar width constants ────────────────────────────────
const MIN_WIDTH = 200
const MAX_WIDTH = 340
const DEFAULT_WIDTH = 240

// ─── Types passed in from page ──────────────────────────────
export type SidebarProps = {
  visualVariant?: 'workspace-v8-representative' | 'workspace-v8-host-prep' | 'workspace-v8-generation' | 'workspace-v8-core-journey'
  items: WorkContainerSidebarItem[]
  activeId: string
  onSelect: (id: string) => void
  onPin: (id: string) => void | Promise<void>
  onRename: (id: string, title: string) => void | Promise<void>
  onDelete: (id: string) => void | Promise<void>
  onNew: () => void
  width: number
  onWidthChange: (w: number) => void
}

// ─── Context menu state ─────────────────────────────────────
type MenuState = {
  itemId: string
  kind: 'activity' | 'ppt'
  x: number
  y: number
} | null

// ─── Delete confirm state ───────────────────────────────────
type DeleteConfirm = {
  itemId: string
  title: string
  kind: 'activity' | 'ppt'
} | null

const SIDEBAR_ROW_ACTION =
  'mr-1.5 shrink-0 rounded p-1 text-ink-faint transition-colors hover:text-ink'

/** 标题占剩余空间；溢出时末端约 1em 渐隐，不占用右侧 action 区 */
function SidebarItemTitle({
  children,
  className,
  representative = false,
}: {
  children: React.ReactNode
  className?: string
  representative?: boolean
}) {
  return (
    <span
      className={cn('min-w-0 flex-1 overflow-hidden whitespace-nowrap', className)}
      style={representative ? undefined : {
        maskImage: 'linear-gradient(to right, #000 calc(100% - 1em), transparent 100%)',
        WebkitMaskImage: 'linear-gradient(to right, #000 calc(100% - 1em), transparent 100%)',
      }}
    >
      {children}
    </span>
  )
}

export function Sidebar({
  visualVariant,
  items,
  activeId,
  onSelect,
  onPin,
  onRename,
  onDelete,
  onNew,
  width,
  onWidthChange,
}: SidebarProps) {
  const { actor } = useApiSnapshot()
  const [actionError, setActionError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const actionPending = useRef(false)
  const runAction = async (action: () => void | Promise<void>, done: () => void) => {
    if (actionPending.current) return
    actionPending.current = true; setActionBusy(true); setActionError('')
    try { await action(); done() }
    catch (error) { setActionError(error instanceof Error ? error.message : '操作未完成，请重试。') }
    finally { actionPending.current = false; setActionBusy(false) }
  }
  const representative = visualVariant === 'workspace-v8-representative' || visualVariant === 'workspace-v8-host-prep' || visualVariant === 'workspace-v8-generation' || visualVariant === 'workspace-v8-core-journey'
  const [menu, setMenu] = useState<MenuState>(null)
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const [deleteConfirm, setDeleteConfirm] = useState<DeleteConfirm>(null)
  const [userMenuOpen, setUserMenuOpen] = useState(false)
  const resizerRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const userMenuRef = useRef<HTMLDivElement>(null)
  const renameInputRef = useRef<HTMLInputElement>(null)
  const isDragging = useRef(false)
  const router = useRouter()
  const pathname = usePathname()

  // ── 证书菜单：点击菜单外空白 / 按 Esc 关闭（再次点击三点由按钮自身 toggle）──
  useEffect(() => {
    if (!userMenuOpen) return
    const onPointer = (e: MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setUserMenuOpen(false)
    }
    window.addEventListener('mousedown', onPointer)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onPointer)
      window.removeEventListener('keydown', onKey)
    }
  }, [userMenuOpen])

  // ── Resizer ──────────────────────────────────────────────
  const handleResizerMouseDown = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault()
      isDragging.current = true
      document.body.style.cursor = 'col-resize'
      document.body.style.userSelect = 'none'

      const startX = e.clientX
      const startWidth = width

      const onMove = (ev: MouseEvent) => {
        const newWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, startWidth + ev.clientX - startX))
        onWidthChange(newWidth)
      }
      const onUp = () => {
        isDragging.current = false
        document.body.style.cursor = ''
        document.body.style.userSelect = ''
        window.removeEventListener('mousemove', onMove)
        window.removeEventListener('mouseup', onUp)
      }
      window.addEventListener('mousemove', onMove)
      window.addEventListener('mouseup', onUp)
    },
    [width, onWidthChange],
  )

  // ── Close menu on outside click ──────────────────────────
  useEffect(() => {
    if (!menu) return
    const handler = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenu(null)
      }
    }
    window.addEventListener('mousedown', handler)
    return () => window.removeEventListener('mousedown', handler)
  }, [menu])

  // ── Focus rename input ────────────────────────────────────
  useEffect(() => {
    if (renaming && renameInputRef.current) {
      renameInputRef.current.focus()
      renameInputRef.current.select()
    }
  }, [renaming])

  const openItemMenu = (e: React.MouseEvent, item: WorkContainerSidebarItem) => {
    e.stopPropagation()
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    setMenu({
      itemId: item.id,
      kind: item.kind === 'standalone_ppt' ? 'ppt' : 'activity',
      x: rect.left,
      y: rect.bottom + 4,
    })
  }

  // ── Rename helpers ────────────────────────────────────────
  const startRename = (id: string, title: string) => {
    setMenu(null)
    setRenaming(id)
    setRenameValue(title)
  }
  const commitRename = () => {
    if (renaming && renameValue.trim()) {
      void runAction(() => onRename(renaming, renameValue.trim()), () => setRenaming(null))
      return
    }
    setRenaming(null)
  }
  const cancelRename = () => setRenaming(null)

  // ── Delete helpers ────────────────────────────────────────
  const askDelete = (itemId: string, title: string, kind: 'activity' | 'ppt') => {
    setMenu(null)
    setDeleteConfirm({ itemId, title, kind })
  }
  const confirmDelete = () => {
    if (deleteConfirm) void runAction(() => onDelete(deleteConfirm.itemId), () => setDeleteConfirm(null))
  }

  const menuItem = menu ? items.find((item) => item.id === menu.itemId) : null

  return (
    <>
      <aside
        className={representative ? styles.sidebar : 'desk-grain flex shrink-0 flex-col border-r border-hairline bg-sidebar'}
        style={{ width }}
      >
        {/* 品牌 */}
        {representative ? (
          <div className={styles.brandRow}>
            <img src="/govwriter-wordmark.png" width={340} height={260} alt="稿主任" draggable={false} fetchPriority="high" className={styles.logo} />
          </div>
        ) : (
        <div className="flex items-center gap-2.5 px-6 pt-7 pb-6">
          <PenTool className="size-6 shrink-0 text-brand-strong" strokeWidth={1.75} aria-hidden />
          <span className="brand-wordmark text-[22px] leading-none">稿主任</span>
        </div>
        )}

        {/* 新建活动 */}
        <div className={representative ? styles.sidebarActions : 'px-4'}>
          <button
            type="button"
            onClick={onNew}
            className={representative ? cn(styles.control, styles.newActivity, visualVariant === 'workspace-v8-core-journey' && pathname === '/new-activity' && styles.journeyNewActivityCurrent) : 'brand-btn flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-[14px] font-medium'}
          >
            <Plus className="size-4" strokeWidth={representative ? 1.65 : 2.25} />
            新建活动
          </button>
        </div>

        {/* WorkContainer 列表（Activity + standalone PPT 统一排序） */}
        <div className={representative ? styles.sidebarList : 'mt-5 flex min-h-0 flex-1 flex-col px-4'}>
          <nav className={representative ? styles.sidebarNav : 'min-h-0 flex-1 overflow-y-auto'}>
            {items.map((item) => (
              <div
                key={item.id}
                className={representative ? cn(styles.activityRow, item.id === activeId && styles.activitySelected) : cn(
                  'group relative flex min-w-0 items-center rounded-sm transition-colors',
                  item.id === activeId
                    ? 'bg-paper-sink'
                    : 'hover:bg-paper-sink/60',
                )}
              >
                {!representative && item.id === activeId && (
                  <span className="absolute left-0 top-1/2 h-4 w-[3px] -translate-y-1/2 rounded-full bg-brand" />
                )}

                {renaming === item.id ? (
                  <input
                    ref={renameInputRef}
                    value={item.kind === 'standalone_ppt' && renameValue === '屁屁替' ? 'PPT' : renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.nativeEvent.isComposing && e.keyCode !== 229)
                        commitRename()
                      if (e.key === 'Escape') cancelRename()
                    }}
                    onBlur={commitRename}
                    className="ml-3.5 min-w-0 flex-1 rounded border border-brand bg-sheet px-2 py-1.5 text-[13px] text-ink focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => onSelect(item.id)}
                    className={representative ? cn(styles.control, styles.activityOpen) : cn(
                      'flex min-w-0 flex-1 items-center gap-1.5 px-2 py-2.5 text-left text-[14px] transition-colors',
                      item.id === activeId ? 'font-medium text-ink' : 'text-ink-soft',
                    )}
                  >
                    {item.pinnedAt != null && (
                      <Pin
                        className="shrink-0 text-ink-faint"
                        style={{ width: 11, height: 11 }}
                        strokeWidth={2}
                        aria-label="已置顶"
                      />
                    )}
                    {item.kind === 'standalone_ppt' && (
                      <span className="shrink-0 rounded bg-brand/15 px-1 py-px text-[10px] font-semibold uppercase tracking-wide text-brand">
                        PPT
                      </span>
                    )}
                    <SidebarItemTitle
                      representative={representative}
                      className={representative ? styles.activityTitle : item.kind === 'standalone_ppt' ? 'pl-0.5' : 'pl-1'}
                    >
                      {item.kind === 'standalone_ppt' && item.title === '屁屁替' ? 'PPT' : item.title}
                    </SidebarItemTitle>
                  </button>
                )}

                {renaming !== item.id && (
                  <button
                    type="button"
                    aria-label={item.kind === 'standalone_ppt' ? 'PPT操作' : '活动操作'}
                    onClick={(e) => openItemMenu(e, item)}
                    className={representative ? cn(styles.control, styles.iconButton, styles.activityMore) : SIDEBAR_ROW_ACTION}
                  >
                    <MoreHorizontal className={representative ? styles.activityMoreIcon : 'size-3.5'} strokeWidth={representative ? 1.65 : 2} />
                  </button>
                )}
              </div>
            ))}
          </nav>
        </div>

        {/* 证书身份区域 */}
        <div ref={userMenuRef} className={representative ? styles.identityRoot : 'relative border-t border-hairline'}>
          {/* 向上弹出的证书菜单：位于身份区上方，不遮挡身份区 */}
          {userMenuOpen && (
            <div
              role="menu"
              aria-label="证书菜单"
              className={representative ? cn(styles.menuSurface, styles.userMenu) : 'absolute bottom-full left-3 right-3 mb-2 overflow-hidden rounded-xl border border-hairline bg-sheet py-1.5'}
              style={representative ? undefined : { boxShadow: '0 8px 24px rgba(15, 23, 42, 0.12)' }}
            >
              {false && actor?.is_admin && (
                <>
                  <UserMenuItem
                    representative={representative}
                    icon={<UserCheck size={16} strokeWidth={1.8} />}
                    onClick={() => {
                      setUserMenuOpen(false)
                      router.push('/whitelist-management')
                    }}
                  >
                    证书管理
                  </UserMenuItem>
                  <UserMenuItem
                    representative={representative}
                    icon={<Database size={16} strokeWidth={1.8} />}
                    onClick={() => {
                      setUserMenuOpen(false)
                      router.push('/admin/operations')
                    }}
                  >
                    管理员运营看板
                  </UserMenuItem>
                </>
              )}
              <UserMenuItem
                representative={representative}
                icon={<BookOpen size={16} strokeWidth={1.8} />}
                onClick={() => {
                  setUserMenuOpen(false)
                  router.push('/user-guide')
                }}
              >
                使用指南
              </UserMenuItem>
              <UserMenuItem
                representative={representative}
                icon={<MessageSquareText size={16} strokeWidth={1.8} />}
                onClick={() => {
                  setUserMenuOpen(false)
                  router.push('/feedback')
                }}
              >
                反馈建议
              </UserMenuItem>
              {isLocalDevelopment && <UserMenuItem representative={representative} icon={<UserCheck size={16} />} onClick={() => {
                void runAction(logout, () => router.push('/dev-access'))
              }}>退出本地会话</UserMenuItem>}
            </div>
          )}

          <div className={representative ? styles.identity : 'flex items-center gap-3 px-5 py-4'}>
            <span
              aria-hidden
              className={representative ? styles.avatar : 'flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft/55 text-[14px] font-medium leading-none text-white'}
            >
              {emailInitial(actor?.email ?? '')}
            </span>
            <div className="min-w-0 flex-1">
              <p className={representative ? styles.nickname : 'truncate text-[14px] font-medium leading-snug text-ink'}>
                {accountAbbreviation(actor?.certificate_readable_code ?? '', actor?.email ?? '')}
              </p>
              <p className={representative ? styles.email : 'truncate text-[12px] leading-snug text-ink-faint'}>
                {actor?.email ?? ''}
              </p>
            </div>
            <button
              type="button"
              aria-label="更多设置"
              aria-haspopup="menu"
              aria-expanded={userMenuOpen}
              onClick={() => setUserMenuOpen((v) => !v)}
              className={representative ? cn(styles.control, styles.iconButton, styles.accountMore) : cn(
                'rounded-md p-1 transition-colors',
                userMenuOpen ? 'bg-paper-sink text-ink' : 'text-ink-faint hover:text-ink',
              )}
            >
              <MoreHorizontal className={representative ? styles.accountMoreIcon : 'size-4'} strokeWidth={representative ? 1.65 : 2} />
            </button>
          </div>
        </div>
      </aside>

      {/* Resizer */}
      <div
        ref={resizerRef}
        onMouseDown={handleResizerMouseDown}
        className={representative ? styles.resizer : 'group w-[5px] shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-brand/20'}
        aria-hidden
      />

      {/* Context menu */}
      {menu && menuItem && (
        <div
          ref={menuRef}
          role="menu"
          className={representative ? cn(styles.menuSurface, styles.contextMenu) : 'fixed z-50 min-w-[128px] overflow-hidden rounded-md border border-hairline bg-sheet py-1 shadow-raise'}
          style={{ left: menu.x, top: menu.y }}
        >
          <ContextItem
            representative={representative}
            icon={<Pin className="size-3.5" />}
            onClick={() => { void runAction(() => onPin(menu.itemId), () => setMenu(null)) }}
          >
            {menuItem.pinnedAt != null ? '取消置顶' : '置顶'}
          </ContextItem>
          <ContextItem
            representative={representative}
            icon={<Pencil className="size-3.5" />}
            onClick={() => startRename(menuItem.id, menuItem.title)}
          >
            重命名
          </ContextItem>
          <div className={representative ? styles.menuDivider : 'my-1 h-px bg-hairline'} />
          <ContextItem
            representative={representative}
            icon={<Trash2 className="size-3.5" />}
            danger
            onClick={() =>
              askDelete(
                menuItem.id,
                menuItem.title,
                menuItem.kind === 'standalone_ppt' ? 'ppt' : 'activity',
              )
            }
          >
            删除
          </ContextItem>
        </div>
      )}

      {actionError && (
        <StandardDialog
          layout="notice"
          onClose={() => setActionError('')}
          icon={<AlertTriangle className="mx-auto mb-4 size-12 text-brand" aria-hidden="true" />}
          actions={<DialogButton onClick={() => setActionError('')}>知道了</DialogButton>}
        >
          <p className="text-[14px] leading-relaxed text-ink-soft">{actionError}</p>
        </StandardDialog>
      )}
      {/* Delete confirm modal */}
      {deleteConfirm && !actionError && (
        <StandardDialog
          title={deleteConfirm.kind === 'ppt' ? '删除PPT' : '删除活动'}
          onClose={() => setDeleteConfirm(null)}
          actions={(
            <>
              <DialogButton variant="secondary" onClick={() => setDeleteConfirm(null)}>取消</DialogButton>
              <DialogButton variant="danger" onClick={confirmDelete} disabled={actionBusy}>确认删除</DialogButton>
            </>
          )}
        >
          <p className="text-[14px] leading-relaxed text-ink-soft">
            确认删除「{deleteConfirm.kind === 'ppt' && deleteConfirm.title === '屁屁替' ? 'PPT' : deleteConfirm.title}」？此操作不可恢复。
          </p>
        </StandardDialog>
      )}
    </>
  )
}

function UserMenuItem({
  representative = false,
  icon,
  onClick,
  children,
}: {
  representative?: boolean
  icon: React.ReactNode
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={representative ? cn(styles.control, styles.menuItem) : 'flex w-full items-center gap-[10px] px-4 py-2 text-left text-[13px] text-ink-soft transition-colors hover:bg-paper-sink hover:text-ink active:bg-paper-sink/80 active:scale-[0.99]'}
    >
      {/* 图标继承 currentColor，故颜色随文字在 hover/按压时变化 */}
      {!representative && <span className="flex shrink-0 items-center justify-center text-current">{icon}</span>}
      <span className="whitespace-nowrap">{children}</span>
    </button>
  )
}

function ContextItem({
  representative = false,
  icon,
  danger,
  onClick,
  children,
}: {
  representative?: boolean
  icon: React.ReactNode
  danger?: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={representative ? cn(styles.control, styles.menuItem) : cn(
        'flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13px] transition-colors hover:bg-paper',
        danger ? 'text-cinnabar-strong' : 'text-ink-soft hover:text-ink',
      )}
    >
      {!representative && icon}
      {children}
    </button>
  )
}
