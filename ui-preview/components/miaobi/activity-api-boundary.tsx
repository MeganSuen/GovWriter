'use client'
import { useEffect, type ReactNode } from 'react'
import { usePathname } from 'next/navigation'
import Link from 'next/link'
import { Loader2 } from 'lucide-react'
import { refreshActivities, setActivityPreviewTransport, useApiSnapshot } from '@/lib/activity-api'
import { previewRequest } from '@/lib/product-preview-api'
import { isLocalDevelopment, isProductionDeployment } from '@/lib/deployment-mode'

export function ActivityApiBoundary({ children }: { children: ReactNode }) {
  const pathname = usePathname()
  const state = useApiSnapshot()
  const publicPage = pathname === '/' || pathname === '/dev-access' || pathname === '/login' || pathname.startsWith('/access/')
  useEffect(() => {
    setActivityPreviewTransport(previewRequest)
    if (publicPage) return
    void refreshActivities()
    const refresh = () => { void refreshActivities() }
    window.addEventListener('focus', refresh)
    return () => window.removeEventListener('focus', refresh)
  }, [publicPage])
  useEffect(() => {
    if (isProductionDeployment && !publicPage && state.ready && !state.actor) {
      window.location.replace('/access/unavailable')
    }
  }, [publicPage, state.actor, state.ready])
  if (publicPage) return children
  if (!state.ready) return <div className="flex h-screen items-center justify-center gap-2 text-ink-soft"><Loader2 className="size-4 animate-spin" />正在读取活动…</div>
  if (!state.actor && isProductionDeployment) return null
  if (!state.actor) return <div className="flex h-screen flex-col items-center justify-center gap-4 bg-paper text-ink"><p role="alert">{state.error ?? (isLocalDevelopment ? '请先验证本地开发凭据。' : '此预览未连接正式服务。')}</p>{isLocalDevelopment && <Link className="brand-btn rounded px-5 py-2" href="/dev-access">本地开发验证</Link>}<button onClick={() => void refreshActivities()}>重试连接</button></div>

  return <div key={state.actor.certificate_id} className="contents">
    {state.connection === 'transient' && <div role="alert" className="fixed right-5 top-3 z-[90] flex gap-3 rounded-lg border border-hairline bg-sheet px-4 py-2 text-[13px] text-ink shadow-sheet">
      <span>{state.error}</span><button className="text-brand" onClick={() => void refreshActivities()}>重试连接</button>
    </div>}
    {children}
  </div>
}
