// One submitted, unresolved transport request per tab. Never a draft/Activity store.
export const PENDING_KEY = 'govwriter.activity.pending.v1'
const LIMIT = 2_000_000
export type PendingActivity = {
  format: 1; actorId: string; operation: 'create' | 'edit'; target: string | null
  source_ui_version: 'govwriter-activity-form/1'; ifMatch: string | null; body: string
}
export class PendingStorageError extends Error {
  constructor(public code: 'pending_storage_unavailable' | 'pending_malformed' | 'pending_conflict' | 'pending_cleanup_failed' | 'pending_rejection_cleanup_failed') {
    super({ pending_storage_unavailable: '无法保存本次请求的恢复信息，请检查浏览器会话存储后重试；尚未发送新请求。',
      pending_malformed: '本页有无法读取的恢复记录，未发送新请求。请明确放弃该记录后继续。',
      pending_conflict: '请先处理本页尚未确认的保存，再提交新的操作。',
      pending_cleanup_failed: '服务器已确认保存，但恢复记录未能清除。请重试完成确认；不会创建另一次保存。',
      pending_rejection_cleanup_failed: '服务器拒绝了本次保存，但恢复记录未能清除。请重试处理原请求，或明确放弃恢复记录。' }[code])
  }
}
let version = 0
const listeners = new Set<() => void>()
export const pendingVersion = () => version
export const subscribePending = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn) } }
function changed() { version++; listeners.forEach(fn => fn()) }
function storage() { try { return window.sessionStorage } catch { throw new PendingStorageError('pending_storage_unavailable') } }
export function validWireForm(f: any): boolean {
  const keys = ['title', 'industry', 'event_time', 'location', 'org_website', 'agenda_raw', 'word_count_estimate', 'style_liveliness', 'style_party_building', 'style_expertise', 'style_content', 'style_nature', 'supplement_note', 'attachments', 'agenda_file', 'references']
  return !!f && typeof f === 'object' && !Array.isArray(f) && Object.keys(f).every(k => keys.includes(k)) &&
    typeof f.title === 'string' && !!f.title.trim() && ['industry', 'location', 'org_website'].every(k => f[k] === null || typeof f[k] === 'string') &&
    (f.event_time === null || (typeof f.event_time === 'string' && /(Z|[+-]\d\d:\d\d)$/.test(f.event_time) && Number.isFinite(Date.parse(f.event_time)))) &&
    typeof f.agenda_raw === 'string' && typeof f.supplement_note === 'string' &&
    (f.word_count_estimate === '' || f.word_count_estimate === null || (Number.isInteger(f.word_count_estimate) && f.word_count_estimate >= 0)) &&
    ['lively', 'normal', 'serious'].includes(f.style_liveliness) && typeof f.style_party_building === 'boolean' &&
    ['professional', 'general'].includes(f.style_expertise) && ['vision', 'vision_opinion', 'practical'].includes(f.style_content) &&
    ['open', 'closed'].includes(f.style_nature) && Array.isArray(f.attachments) && f.attachments.length === 0 &&
    (f.agenda_file === undefined || f.agenda_file === null || f.agenda_file === '') &&
    (f.references === undefined || (Array.isArray(f.references) && f.references.length === 0))
}
function parse(raw: string): PendingActivity {
  try {
    if (new TextEncoder().encode(raw).length > LIMIT) throw Error()
    const p = JSON.parse(raw)
    if (Object.keys(p).sort().join() !== 'actorId,body,format,ifMatch,operation,source_ui_version,target' || p.format !== 1 ||
        typeof p.actorId !== 'string' || !p.actorId || p.source_ui_version !== 'govwriter-activity-form/1' || typeof p.body !== 'string' ||
        !((p.operation === 'create' && p.target === null && p.ifMatch === null) ||
          (p.operation === 'edit' && typeof p.target === 'string' && !!p.target && typeof p.ifMatch === 'string' && /^[a-f0-9]{64}$/.test(p.ifMatch)))) throw Error()
    const b = JSON.parse(p.body)
    if (Object.keys(b).sort().join() !== 'form,retry_token,source_ui_version' || b.source_ui_version !== p.source_ui_version ||
        typeof b.retry_token !== 'string' || b.retry_token.length < 16 || b.retry_token.length > 128 ||
        !validWireForm(b.form)) throw Error()
    return p
  } catch { throw new PendingStorageError('pending_malformed') }
}
function rawRead() { try { return storage().getItem(PENDING_KEY) } catch { throw new PendingStorageError('pending_storage_unavailable') } }
export function discardPending() {
  try { const s = storage(); s.removeItem(PENDING_KEY); if (s.getItem(PENDING_KEY) !== null) throw Error(); changed() }
  catch { throw new PendingStorageError('pending_storage_unavailable') }
}
export function pendingForActor(actorId: string): PendingActivity | null {
  const raw = rawRead()
  if (raw === null) return null
  const pending = parse(raw)
  // Inspect metadata only; never return another actor's submitted form.
  if (pending.actorId !== actorId) { discardPending(); return null }
  return pending
}
export function retainPending(pending: PendingActivity) {
  const raw = JSON.stringify(pending)
  parse(raw)
  const old = rawRead()
  if (old !== null && old !== raw) throw new PendingStorageError('pending_conflict')
  try { const s = storage(); s.setItem(PENDING_KEY, raw); if (s.getItem(PENDING_KEY) !== raw) throw Error(); changed() }
  catch { throw new PendingStorageError('pending_storage_unavailable') }
}
export function completePending(pending: PendingActivity, accepted = true) {
  try {
    const raw = rawRead()
    // An old completion must never remove a newer action's recovery entry.
    if (raw === JSON.stringify(pending)) discardPending()
    else if (raw !== null) throw Error()
  } catch { throw new PendingStorageError(accepted ? 'pending_cleanup_failed' : 'pending_rejection_cleanup_failed') }
}
