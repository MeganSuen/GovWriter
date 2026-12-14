'use client'

import { TACTILE_BTN_CLASS } from './constants'

type TablePaginationProps = {
  showPrev: boolean
  showNext: boolean
  onPrev: () => void
  onNext: () => void
}

export function TablePagination({ showPrev, showNext, onPrev, onNext }: TablePaginationProps) {
  if (!showPrev && !showNext) return null

  return (
    <div className="flex justify-end gap-2 pt-3 pr-4 pb-4">
      {showPrev && (
        <button type="button" className={TACTILE_BTN_CLASS} onClick={onPrev}>
          上一页
        </button>
      )}
      {showNext && (
        <button type="button" className={TACTILE_BTN_CLASS} onClick={onNext}>
          下一页
        </button>
      )}
    </div>
  )
}
