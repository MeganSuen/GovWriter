'use client'

import { useState, useCallback } from 'react'
import { Sidebar } from '@/components/miaobi/sidebar'
import { ActivityForm } from '@/components/miaobi/activity-form'
import { useActivitySubmission } from '@/lib/activity-submission'
import { useWorkContainerSidebar } from '@/components/miaobi/use-work-container'
import type { ActivityFormData } from '@/components/miaobi/activity-form-types'
import { useRouter } from 'next/navigation'

const DEFAULT_SIDEBAR_WIDTH = 240

export default function NewActivityPage() {
  const router = useRouter()
  const [sidebarWidth, setSidebarWidth] = useState(DEFAULT_SIDEBAR_WIDTH)
  const { sidebarItems, handlers } = useWorkContainerSidebar()
  const submission = useActivitySubmission(null)

  const activeId = ''

  const handleSubmit = useCallback(
    async (data: ActivityFormData) => {
      const saved = await submission.submit(data)
      return saved
    },
    [router, submission.submit],
  )

  return (
    <main className="fixed inset-0 flex overflow-hidden bg-paper text-ink">
      <Sidebar
        visualVariant="workspace-v8-core-journey"
        items={sidebarItems}
        activeId={activeId}
        onSelect={handlers.onSelect}
        onPin={handlers.onPin}
        onRename={handlers.onRename}
        onDelete={handlers.onDelete}
        onNew={handlers.onNew}
        width={sidebarWidth}
        onWidthChange={setSidebarWidth}
      />
      {submission.error ? <div role="alert" className="m-auto"><p>{submission.error}</p><button onClick={submission.retryLoad}>重试读取</button></div> : submission.initial ? <ActivityForm
        activityId="new"
        initialData={submission.initial.form}
        initialUnresolved={submission.initial.unresolved}
        onSubmit={handleSubmit}
        onAccepted={(saved) => router.push(`/workspace?activity=${saved.activityId}&pick=1`)}
        realHttp
      /> : <p role="status" className="m-auto">正在读取活动…</p>}
    </main>
  )
}
