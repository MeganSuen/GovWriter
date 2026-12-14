'use client'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Sidebar } from '@/components/miaobi/sidebar'
import { ProductPreviewWorkspace } from '@/components/miaobi/workspace'
import { useWorkContainerSidebar } from '@/components/miaobi/use-work-container'
import { api, acceptActivity, useApiSnapshot, type ApiActivity } from '@/lib/activity-api'

export default function WorkspacePage() {
  const [width, setWidth] = useState(240)
  const [activeId, setActiveId] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const requestSequence = useRef(0)
  const state = useApiSnapshot()
  const router = useRouter()
  const { sidebarItems, handlers } = useWorkContainerSidebar({ onActivityDelete: (id) => {
    if (id === activeId) { setActiveId(''); router.replace('/workspace') }
  } })
  const loadActivity = useCallback(async (id: string) => {
    const sequence = ++requestSequence.current
    setActiveId(id); setError(''); setLoading(!!id)
    if (!id) return
    try {
      const activity = await api<ApiActivity>(`/activities/${encodeURIComponent(id)}`)
      if (sequence === requestSequence.current) acceptActivity(activity)
    } catch (err) {
      if (sequence === requestSequence.current) setError(err instanceof Error ? err.message : '活动无法读取')
    } finally { if (sequence === requestSequence.current) setLoading(false) }
  }, [])
  useEffect(() => {
    const readUrl = () => {
      const id = new URLSearchParams(window.location.search).get('activity') ?? ''
      void loadActivity(id)
    }
    readUrl(); window.addEventListener('popstate', readUrl)
    return () => { requestSequence.current++; window.removeEventListener('popstate', readUrl) }
  }, [loadActivity])
  const activity = state.activities.find((item) => item.activity_id === activeId) ?? null
  return <main className="flex h-screen overflow-hidden bg-paper text-ink">
    <Sidebar visualVariant="workspace-v8-core-journey" items={sidebarItems} activeId={activeId} width={width} onWidthChange={setWidth}
      {...handlers} onSelect={(id) => { void loadActivity(id); router.push(`/workspace?activity=${encodeURIComponent(id)}`) }} />
    {error ? <div role="alert" className="m-auto space-y-4 text-center"><p>{error}</p><button onClick={() => window.location.reload()}>重新读取</button></div>
      : loading ? <div role="status" className="m-auto">正在读取活动…</div>
      : <ProductPreviewWorkspace activity={activity} />}
  </main>
}
