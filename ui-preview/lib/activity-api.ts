'use client'

import { useSyncExternalStore } from 'react'
import type { ActivityFormData } from '@/components/miaobi/activity-form-types'
import { discardPending, retainPending, completePending, validWireForm, type PendingActivity } from './activity-pending'
import { clearHostComposerDrafts } from './host-composer-session'
import { hasEffectiveAgendaItem } from './activity-agenda'

export const SOURCE_UI_VERSION = 'govwriter-activity-form/1'
export type Actor = { certificate_id: string; certificate_readable_code: string; email: string; is_admin: boolean; allowed_domain_scope_keys: string[] }
export type ApiForm = Omit<ActivityFormData, 'activityId' | 'event_time' | 'industry' | 'location' | 'org_website' | 'supplement_note' | 'word_count_estimate'> & {
  event_time: string | null; industry: string | null; location: string | null; org_website: string | null; supplement_note: string | null; word_count_estimate: number | '' | null
}
export type ApiActivity = {
  activity_id: string
  container: { work_container_id: string; certificate_id: string; title: string; pinned_at: string | null; deleted_at: string | null }
  form: ApiForm
  work_items: { work_item_id: string; product_code: 'govwriter_news' | 'govwriter_host' | 'govwriter_speech' | 'govwriter_ppt' }[]
  revision: string
}
type Snapshot = { actor: Actor | null; activities: ApiActivity[]; ready: boolean; error: string | null; connection: 'loading' | 'online' | 'transient' | 'invalid' }
const INITIAL: Snapshot = { actor: null, activities: [], ready: false, error: null, connection: 'loading' }
let snapshot = INITIAL
let epoch = 0
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
export function subscribeApi(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener) } }
export function getApiSnapshot() { return snapshot }
export function useApiSnapshot() { return useSyncExternalStore(subscribeApi, getApiSnapshot, () => INITIAL) }
function publish(next: Snapshot) { snapshot = next; listeners.forEach((l) => l()) }
export function clearActorState() {
  epoch++; loading = null
  try { discardPending() } catch { /* Continue clearing other actor-bound entries. */ }
  clearHostComposerDrafts()
  try {
    if (typeof window !== 'undefined') {
      window.sessionStorage.removeItem('govwriter.host-generation.pending.v1')
      window.sessionStorage.removeItem('govwriter.host-generation.delivery.v1')
    }
  } catch { /* Fail closed: entries remain actor-bound and are rejected during read-back. */ }
  publish({ ...INITIAL, ready: true, connection: 'invalid' })
}

const MESSAGES: Record<string, string> = {
  activity_stale: '活动已在另一页面更新。请保留当前填写内容，重新打开活动后核对再保存。',
  retry_intent_conflict: '这次保存的内容与先前请求不同，请重新核对后保存。',
  work_item_active: '这篇稿件正在另一窗口生成，请查看当前运行状态。',
  unsupported_activity_materials: '上传和历史材料引用尚未开放，请移除这些材料后保存。',
  session_invalid: '本地会话已失效，请重新验证开发凭据。',
  credential_invalid: '开发凭据无效，请选择正确的凭据文件。',
  certificate_required: '未检测到可用的 GovWriter 证书。',
  certificate_invalid: 'GovWriter 证书无效、已过期或已被停用。',
  access_denied: '当前身份无权访问此活动，或活动已删除。',
  resource_unavailable: '活动不存在或无法访问。',
  request_invalid: '填写内容未通过校验，请检查后重试。',
  commit_uncertain_retry_same_token: '暂时无法确认保存结果，请直接重试本次保存。',
  storage_unavailable: '服务暂时不可用，填写内容已保留，请稍后重试。',
  capability_unavailable: '此功能尚未开放。',
  event_time_invalid: '所选时间在当前设备时区中不存在，请重新选择。',
  activity_agenda_required: '请至少输入一条有效议程环节。',
  actor_changed: '当前身份已改变，请重新打开页面。旧身份的请求不会继续提交。',
  agenda_preflight_expired: '议程暂存已过期或服务已重启，请重新上传议程。已填写的活动信息仍保留。',
  agenda_preflight_capacity: '议程暂存空间暂时已满，请移除未使用的议程或稍后重试。',
  agenda_preflight_not_finished: '议程文件仍在解析，请等待解析完成。',
  duplicate_material: '这个文件已经上传过了，不用重复上传。',
  host_attachment_duplicate: '这个文件已经上传过了，不用重复上传。',
  host_attachment_preview_unavailable: '附件预览已过期或不可用。',
  response_unreadable: '无法读取服务响应，请重试；尚未确认的保存会沿用原请求。',
}
export class ApiError extends Error {
  constructor(public code: string, public status: number) { super(MESSAGES[code] ?? '操作未完成，请检查填写内容或稍后重试。') }
}
let localPreview: ((path:string, options:RequestInit) => Promise<Response>) | undefined
export function setActivityPreviewTransport(transport: typeof localPreview) {
  localPreview = transport
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const requestEpoch = epoch
  let response: Response
  try {
    response = localPreview ? await localPreview(path, options) : await fetch(`/api${path}`, {
      ...options, credentials:'same-origin', cache:'no-store',
      headers:{'Content-Type':'application/json',...options.headers},
    })
  }
  catch { if (requestEpoch !== epoch) throw new ApiError('actor_changed', 409); throw new ApiError('storage_unavailable', 0) }
  if (requestEpoch !== epoch) throw new ApiError('actor_changed', 409)
  let body: any
  try { body = response.status === 204 ? undefined : await response.json() }
  catch {
    if (requestEpoch !== epoch) throw new ApiError('actor_changed', 409)
    if (response.status === 401 || (response.status === 403 && (path === '/actor' || path === '/activities'))) clearActorState()
    throw new ApiError('response_unreadable', 0)
  }
  if (requestEpoch !== epoch) throw new ApiError('actor_changed', 409)
  if (!response.ok) {
    if (response.status === 401 || body?.code === 'actor_changed' || (response.status === 403 && (path === '/actor' || path === '/activities'))) clearActorState()
    else if (response.status === 403) void refreshActivities()
    if (!body || typeof body.code !== 'string') throw new ApiError('response_unreadable', 0)
    throw new ApiError(body.code, response.status)
  }
  const isActivityList = path === '/activities' && (!options.method || options.method === 'GET')
  if (isActivityList && (!Array.isArray(body) || body.some(a => !a || typeof a.activity_id !== 'string' || typeof a.container?.certificate_id !== 'string'))) {
    throw new ApiError('response_unreadable', 0)
  }
  const projections: { container: { certificate_id: string } }[] = isActivityList ? body : typeof body?.container?.certificate_id === 'string' ? [body] : []
  if (snapshot.actor && projections.some(a => a?.container?.certificate_id !== snapshot.actor?.certificate_id)) {
    clearActorState(); void refreshActivities(); throw new ApiError('actor_changed', 409)
  }
  return body as T
}
export async function verifyActor(expected?: string): Promise<Actor> {
  const actor = await api<Actor>('/actor')
  if (!actor || typeof actor.certificate_id !== 'string' || typeof actor.is_admin !== 'boolean') throw new ApiError('response_unreadable', 0)
  if ((snapshot.actor && snapshot.actor.certificate_id !== actor.certificate_id) || (expected && expected !== actor.certificate_id)) {
    clearActorState()
    publish({ ...INITIAL, actor, ready: true, connection: 'online' })
    throw new ApiError('actor_changed', 409)
  }
  return actor
}
export function refreshActivities(): Promise<void> {
  if (loading) return loading
  const ownEpoch = epoch
  loading = (async () => {
    try {
      const actor = await verifyActor()
      if (ownEpoch !== epoch) return
      if (!snapshot.actor) publish({ ...snapshot, actor, ready: true, error: null, connection: 'online' })
      const activities = await api<ApiActivity[]>('/activities')
      if (ownEpoch === epoch) publish({ actor, activities, ready: true, error: null, connection: 'online' })
    } catch (error) {
      if (ownEpoch === epoch) publish({ ...snapshot, ready: true, connection: 'transient', error: snapshot.actor
        ? '连接暂时中断。当前填写内容和编辑基准已保留，请重试连接。'
        : '暂时无法连接服务，请重试连接；尚未读取活动。' })
      else if (snapshot.actor && error instanceof ApiError && error.code === 'actor_changed') void refreshActivities()
    } finally { if (ownEpoch === epoch) loading = null }
  })()
  return loading
}
export async function exchangeCredential(credential: string) {
  clearActorState()
  await api<Actor>('/dev/session', { method: 'POST', body: JSON.stringify({ credential }) })
  await refreshActivities()
}
export async function logout() { await api('/session', { method: 'DELETE' }); clearActorState() }
export function formForUi(a: ApiActivity): ActivityFormData {
  return formValuesForUi(a.form, a.activity_id)
}
export function formValuesForUi(f: ApiForm, activityId: string): ActivityFormData {
  let local = ''
  if (f.event_time) {
    const d = new Date(f.event_time)
    local = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}T${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
  }
  return { ...f, activityId, industry: f.industry ?? '', location: f.location ?? '', org_website: f.org_website ?? '',
    event_time: local, supplement_note: f.supplement_note ?? '', word_count_estimate: f.word_count_estimate ?? '', attachments: [] }
}
export function submittedForm(data: ActivityFormData, previous?: ApiActivity): ApiForm {
  if (!hasEffectiveAgendaItem(data.agenda_raw)) throw new ApiError('activity_agenda_required', 422)
  const { activityId: _id, ...form } = data
  let eventTime: string | null = null
  if (data.event_time) {
    const d = new Date(data.event_time)
    const parts = data.event_time.split(/[-T:]/).map(Number)
    if (!Number.isFinite(d.getTime()) || [d.getFullYear(), d.getMonth()+1, d.getDate(), d.getHours(), d.getMinutes()].some((v, i) => v !== parts[i])) {
      throw new ApiError('event_time_invalid', 422)
    }
    eventTime = d.toISOString()
  }
  const result: ApiForm = { ...form, event_time: eventTime }
  if (previous) {
    const oldUi = formForUi(previous)
    for (const key of ['industry', 'location', 'org_website', 'word_count_estimate'] as const) {
      if (previous.form[key] === null && data[key] === oldUi[key]) (result as Record<string, unknown>)[key] = null
    }
    // Preserve sub-minute precision and the original instant if the picker was unchanged.
    if (data.event_time === oldUi.event_time) result.event_time = previous.form.event_time
  }
  return result
}
export function acceptActivity(a: ApiActivity) {
  if (snapshot.actor?.certificate_id !== a.container.certificate_id) return
  const found = snapshot.activities.some((x) => x.activity_id === a.activity_id)
  publish({ ...snapshot, activities: found ? snapshot.activities.map((x) => x.activity_id === a.activity_id ? a : x) : [...snapshot.activities, a] })
}
export function prepareActivity(data: ActivityFormData, actorId: string, previous?: ApiActivity): PendingActivity {
  return { format: 1, actorId, operation: previous ? 'edit' : 'create', target: previous?.activity_id ?? null,
    source_ui_version: SOURCE_UI_VERSION, ifMatch: previous?.revision ?? null,
    body: JSON.stringify({ retry_token: crypto.randomUUID(), source_ui_version: SOURCE_UI_VERSION, form: submittedForm(data, previous) }) }
}
export async function dispatchActivity(pending: PendingActivity) {
  await verifyActor(pending.actorId)
  retainPending(pending) // Read-back must succeed before any business mutation is sent.
  let result: { activity: ApiActivity }
  try {
    result = await api<{ activity: ApiActivity }>('/activities' + (pending.target ? `/${pending.target}` : ''), {
      method: pending.operation === 'edit' ? 'PUT' : 'POST',
      headers: { 'X-Expected-Actor': pending.actorId, ...(pending.ifMatch ? { 'If-Match': `"${pending.ifMatch}"` } : {}) }, body: pending.body,
    })
    const a = result?.activity
    if (!a || a.container?.certificate_id !== pending.actorId || typeof a.activity_id !== 'string' || !validWireForm(a.form) ||
        !/^[a-f0-9]{64}$/.test(a.revision) || !Array.isArray(a.work_items) || a.work_items.length !== 4) throw new ApiError('response_unreadable', 0)
    await verifyActor(pending.actorId) // A shared cookie may have changed in another tab during dispatch.
  } catch (error) {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) completePending(pending, false)
    throw error
  }
  completePending(pending)
  acceptActivity(result.activity)
  return result.activity
}
