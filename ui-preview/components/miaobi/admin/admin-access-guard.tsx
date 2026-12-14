'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { CURRENT_CERTIFICATE } from '@/lib/certificate'

/**
 * UI-level product guard only — NOT a production security boundary.
 * Production admin access must still be enforced by:
 * X.509/mTLS → server-resolved Certificate → FastAPI authorization → admin API data scope.
 */
export function AdminAccessGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const isAdmin = CURRENT_CERTIFICATE.isAdmin

  useEffect(() => {
    if (!isAdmin) {
      router.replace('/workspace')
    }
  }, [isAdmin, router])

  if (!isAdmin) return null

  return children
}
