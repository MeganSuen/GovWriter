'use client'
import { useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useApiSnapshot } from '@/lib/activity-api'
import { deleteActivity, listActivities, pinActivity, renameActivity } from './activity-store'
import type { WorkContainerSidebarItem } from './work-container-sidebar-items'

export function useActivities() { useApiSnapshot(); return listActivities() }
export function useWorkContainerSidebarItems(): WorkContainerSidebarItem[] {
  const state = useApiSnapshot()
  return useMemo(() => state.activities.map((a, i) => ({ id: a.activity_id, kind: 'activity', title: a.container.title,
    pinnedAt: a.container.pinned_at ? Date.parse(a.container.pinned_at) : undefined, naturalOrder: i })), [state.activities])
}
export type WorkContainerHandlers = {
  onSelect: (id: string) => void; onNew: () => void
  onPin: (id: string) => Promise<void>; onRename: (id: string, title: string) => Promise<void>; onDelete: (id: string) => Promise<void>
}
export function useWorkContainerSidebar(options?: { onActivityDelete?: (id: string) => void }) {
  const router = useRouter()
  const sidebarItems = useWorkContainerSidebarItems()
  const activities = useActivities()
  return { sidebarItems, activities, handlers: {
    onSelect: (id: string) => router.push(`/workspace?activity=${encodeURIComponent(id)}`),
    onNew: () => router.push('/new-activity'),
    onPin: pinActivity, onRename: renameActivity,
    onDelete: async (id: string) => { await deleteActivity(id); options?.onActivityDelete?.(id) },
  } }
}
