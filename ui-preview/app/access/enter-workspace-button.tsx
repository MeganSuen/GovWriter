'use client'

import { useRouter } from 'next/navigation'

type EnterWorkspaceButtonProps = {
  className?: string
}

export function EnterWorkspaceButton({ className = 'primary-button available-enter' }: EnterWorkspaceButtonProps) {
  const router = useRouter()

  return (
    <button
      type="button"
      id="available-enter"
      onClick={() => router.push('/workspace')}
      className={className}
      aria-label="进入工作台"
    >
      进入工作台
    </button>
  )
}
