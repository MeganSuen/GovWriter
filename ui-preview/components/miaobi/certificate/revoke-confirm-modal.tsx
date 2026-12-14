'use client'

import { DialogButton, StandardDialog } from '../standard-dialog'

type RevokeConfirmModalProps = {
  nickname: string
  loading: boolean
  onConfirm: () => void
  onCancel: () => void
}

export function RevokeConfirmModal({
  nickname,
  loading,
  onConfirm,
  onCancel,
}: RevokeConfirmModalProps) {
  return (
    <StandardDialog
      title="确认注销证书？"
      onClose={onCancel}
      closeDisabled={loading}
      actions={(
        <>
          <DialogButton variant="secondary" onClick={onCancel} disabled={loading}>取消</DialogButton>
          <DialogButton onClick={onConfirm} disabled={loading}>
            {loading ? '处理中…' : '确认注销'}
          </DialogButton>
        </>
      )}
    >
      <p className="text-[14px] leading-relaxed text-ink-soft">
        将注销「{nickname}」对应的证书。注销后状态变为「已注销」，且本轮不提供恢复。
      </p>
    </StandardDialog>
  )
}
