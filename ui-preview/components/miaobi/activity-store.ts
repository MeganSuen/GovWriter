/** Server projections only. Historical browser Activities are never imported. */
import type { Activity } from './data'
import { api, acceptActivity, formForUi, getApiSnapshot, refreshActivities, subscribeApi, type ApiActivity } from '@/lib/activity-api'
let source: ApiActivity[] | null = null
let activities: Activity[] = []
const forms = new Map<string, ReturnType<typeof formForUi>>()
function project() {
  const next = getApiSnapshot().activities
  if (source === next) return
  source = next; forms.clear()
  activities = next.map((a, i) => {
    forms.set(a.activity_id, formForUi(a))
    return { id: a.activity_id, title: a.container.title, pinnedAt: a.container.pinned_at ? Date.parse(a.container.pinned_at) : undefined, naturalOrder: i }
  })
}
export const subscribeActivityStore = subscribeApi
export function listActivities() { project(); return activities }
export function getActivityRecord(id: string) { return listActivities().find((a) => a.id === id) ?? null }
export function getActivityForm(id: string) { project(); return forms.get(id) ?? null }
export function isActivityAvailable(id: string) { return getApiSnapshot().activities.some((a) => a.activity_id === id) }
export function isActivityDeleted(id: string) { return !isActivityAvailable(id) }
export function resolveSafeActivityId(preferred?: string) { return preferred && isActivityAvailable(preferred) ? preferred : listActivities()[0]?.id ?? '' }
export async function renameActivity(id: string, title: string) { acceptActivity(await api<ApiActivity>(`/activities/${id}/name`, { method: 'PATCH', body: JSON.stringify({ title }) })) }
export async function pinActivity(id: string) {
  const a = getApiSnapshot().activities.find((x) => x.activity_id === id)
  if (!a) return
  const pinned = a.container.pinned_at === null
  acceptActivity(await api<ApiActivity>(`/activities/${id}/pin`, { method: 'PUT', body: JSON.stringify({ pinned }) }))
  await refreshActivities()
}
export async function deleteActivity(id: string) { await api(`/activities/${id}`, { method: 'DELETE' }); await refreshActivities() }
