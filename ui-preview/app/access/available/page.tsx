import type { Metadata } from 'next'
import { AccessPageShell } from '@/app/access/access-page-shell'
import { AccessLanding } from '@/app/access/access-landing'

export const metadata: Metadata = {
  title: '稿主任',
  description: '证书身份界面示例。',
}

export default function AccessAvailablePage() {
  return (
    <AccessPageShell variant="available" ariaLabel="证书身份示例">
      <AccessLanding variant="available" />
    </AccessPageShell>
  )
}
