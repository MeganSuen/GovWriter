import type { ActivityFormData } from '@/components/miaobi/activity-form-types'

export type AgendaFields = Partial<Pick<ActivityFormData, 'title' | 'event_time' | 'location' | 'agenda_raw'>>
const AUTOFILL_KEYS = ['title', 'event_time', 'location', 'agenda_raw'] as const

/** Suggestions never infer settings or replace values the user has edited. */
export function applyAgendaFields(form: ActivityFormData, fields: AgendaFields, edited: ReadonlySet<keyof ActivityFormData>): ActivityFormData {
  const next = { ...form }
  for (const key of AUTOFILL_KEYS) {
    if (!edited.has(key) && typeof fields[key] === 'string') next[key] = fields[key]!
  }
  return next
}
