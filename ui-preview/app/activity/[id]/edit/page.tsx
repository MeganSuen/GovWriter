'use client'
import { useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { Sidebar } from '@/components/miaobi/sidebar'
import { ActivityForm } from '@/components/miaobi/activity-form'
import { useWorkContainerSidebar } from '@/components/miaobi/use-work-container'
import { useActivitySubmission } from '@/lib/activity-submission'

export default function EditActivityPage() {
  const router = useRouter(); const params = useParams()
  const activityId = typeof params.id === 'string' ? params.id : ''
  const [width, setWidth] = useState(240)
  const submission = useActivitySubmission(activityId)
  const { sidebarItems, handlers } = useWorkContainerSidebar({ onActivityDelete: (id) => { if (id === activityId) router.replace('/workspace') } })
  return <main className="fixed inset-0 flex overflow-hidden bg-paper text-ink">
    <Sidebar visualVariant="workspace-v8-core-journey" items={sidebarItems} activeId={activityId} width={width} onWidthChange={setWidth} {...handlers} />
    {submission.error ? <div role="alert" className="m-auto"><p>{submission.error}</p><button onClick={submission.retryLoad}>重试读取</button></div> : submission.initial ?
      <ActivityForm key={activityId} activityId={activityId} initialData={submission.initial.form} initialUnresolved={submission.initial.unresolved} onSubmit={submission.submit} mode="edit" realHttp />
      : <p role="status" className="m-auto">正在读取活动…</p>}
  </main>
}
