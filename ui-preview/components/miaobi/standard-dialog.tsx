'use client'

import { useEffect, useId, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { cn } from '@/lib/utils'

type StandardDialogProps = {
  title?: ReactNode
  children: ReactNode
  actions: ReactNode
  icon?: ReactNode
  layout?: 'notice' | 'confirmation'
  onClose: () => void
  closeDisabled?: boolean
}

export function StandardDialog({
  title,
  children,
  actions,
  icon,
  layout = 'confirmation',
  onClose,
  closeDisabled = false,
}: StandardDialogProps) {
  const titleId = useId()
  const descriptionId = useId()

  useEffect(() => {
    const handler = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !closeDisabled) onClose()
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [closeDisabled, onClose])

  const notice = layout === 'notice'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/30 backdrop-blur-[2px]"
      onClick={(event) => {
        if (!closeDisabled && event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className={cn(
          'relative w-[360px] rounded-2xl border border-hairline bg-sheet shadow-sheet',
          notice ? 'px-6 pb-6 pt-7 text-center' : 'p-6',
        )}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={descriptionId}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={closeDisabled}
          aria-label="关闭"
          className="absolute right-4 top-4 text-ink-faint transition-colors hover:text-ink disabled:opacity-50"
        >
          <X className="size-4" />
        </button>

        {icon}
        {title && <h3 id={titleId} className="text-[16px] font-semibold text-ink">{title}</h3>}
        <div id={descriptionId} className={title ? 'mt-3' : undefined}>{children}</div>
        <div className={cn('mt-6 flex justify-end', !notice && 'gap-3')}>{actions}</div>
      </div>
    </div>
  )
}

type DialogButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'danger'
}

export function DialogButton({ className, variant = 'primary', type = 'button', ...props }: DialogButtonProps) {
  return (
    <button
      type={type}
      className={cn(
        'min-h-9 rounded-sm px-4 py-2 text-[13px] leading-5 transition-colors disabled:opacity-50',
        variant === 'primary' && 'border border-[#2b6aaf] bg-[#2b6aaf] font-medium text-white hover:bg-[#3070b4] active:bg-[#275f9e]',
        variant === 'secondary' && 'border border-hairline-strong text-ink-soft hover:border-ink-faint hover:text-ink',
        variant === 'danger' && 'border border-cinnabar bg-cinnabar font-medium text-sheet hover:border-cinnabar-strong hover:bg-cinnabar-strong',
        className,
      )}
      {...props}
    />
  )
}
