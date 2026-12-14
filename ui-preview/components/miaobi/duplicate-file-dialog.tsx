'use client'

import { CircleCheck } from 'lucide-react'
import { DialogButton, StandardDialog } from './standard-dialog'

export function DuplicateFileDialog({ onClose }: { onClose: () => void }) {
  return (
    <StandardDialog
      layout="notice"
      onClose={onClose}
      icon={<CircleCheck className="mx-auto mb-4 size-12 text-brand" aria-hidden="true" />}
      actions={<DialogButton onClick={onClose}>知道了</DialogButton>}
    >
      <p className="text-[14px] leading-relaxed text-ink-soft">这个文件已经上传过了，不用重复上传。</p>
    </StandardDialog>
  )
}
