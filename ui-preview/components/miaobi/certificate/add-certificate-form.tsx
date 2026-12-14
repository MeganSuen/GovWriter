'use client'

import { useState } from 'react'
import type { AddCertificatePayload } from '@/lib/certificate'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const INPUT_CLASS = [
  'w-full rounded-md border border-hairline-strong bg-white/80 px-3 py-2.5',
  'text-[14px] text-ink placeholder:text-ink-faint',
  'focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/25',
  'transition-colors duration-150',
].join(' ')

type AddCertificateFormProps = {
  loading: boolean
  onSave: (payload: AddCertificatePayload) => void
}

export function AddCertificateForm({ loading, onSave }: AddCertificateFormProps) {
  const [nickname, setNickname] = useState('')
  const [email, setEmail] = useState('')
  const [isAdmin, setIsAdmin] = useState(false)
  const [emailErr, setEmailErr] = useState(false)

  const emailValid = EMAIL_RE.test(email)
  const canSave = nickname.trim().length > 0 && emailValid

  function handleSave() {
    if (loading) return
    if (!emailValid) setEmailErr(true)
    if (!canSave) return

    onSave({
      nickname: nickname.trim(),
      email: email.trim().toLowerCase(),
      isAdmin,
    })
  }

  return (
    <section className="flex w-full flex-col gap-6 px-6">
      <p className="text-[14px] leading-relaxed text-ink-soft">
        填写证书登记信息，保存后将加入证书列表。其它证书元数据在本轮仅作 mock 展示。
      </p>

      <div className="flex max-w-[480px] flex-col gap-4">
        <Field label="证书昵称" htmlFor="cert-nickname">
          <input
            id="cert-nickname"
            type="text"
            placeholder="请输入证书昵称"
            value={nickname}
            onChange={(event) => setNickname(event.target.value)}
            className={INPUT_CLASS}
            disabled={loading}
          />
        </Field>

        <Field label="唯一邮箱" htmlFor="cert-email">
          <input
            id="cert-email"
            type="email"
            placeholder="请输入唯一邮箱"
            value={email}
            onChange={(event) => {
              setEmail(event.target.value)
              if (EMAIL_RE.test(event.target.value)) setEmailErr(false)
            }}
            onBlur={() => setEmailErr(!EMAIL_RE.test(email))}
            aria-invalid={emailErr}
            className={INPUT_CLASS}
            disabled={loading}
          />
          {emailErr && (
            <p className="mt-1.5 text-[12px] text-cinnabar-strong" role="alert">
              请输入正确的邮箱地址
            </p>
          )}
        </Field>

        <div className="flex items-center gap-2.5 pt-1">
          <input
            id="cert-is-admin"
            type="checkbox"
            checked={isAdmin}
            onChange={(event) => setIsAdmin(event.target.checked)}
            disabled={loading}
            className="size-4 rounded border-hairline-strong text-brand focus:ring-brand/25"
          />
          <label htmlFor="cert-is-admin" className="text-[13px] font-medium text-ink-soft">
            是否管理员
          </label>
        </div>
      </div>

      <div className="flex w-full justify-center">
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave || loading}
          className="brand-btn rounded-lg px-8 py-2.5 text-[13px] font-medium disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? '保存中…' : '登记证书'}
        </button>
      </div>
    </section>
  )
}

function Field({
  label,
  htmlFor,
  children,
}: {
  label: string
  htmlFor: string
  children: React.ReactNode
}) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-[13px] font-medium text-ink-soft">
        {label}
      </label>
      {children}
    </div>
  )
}
