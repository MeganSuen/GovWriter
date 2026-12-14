import type { Metadata } from 'next'
import { AccessPageShell } from '@/app/access/access-page-shell'
import { AccessLanding } from '@/app/access/access-landing'

export const metadata: Metadata = {
  title: '证书访问 · 稿主任',
  description:
    '无证书时的访问界面示例。',
}

export default function AccessUnavailablePage() {
  return (
    <AccessPageShell variant="unavailable" ariaLabel="证书访问">
      <AccessLanding variant="unavailable" />
    </AccessPageShell>
  )
}
