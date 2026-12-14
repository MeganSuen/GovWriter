// ─── Agenda file (managed separately, not in attachments[]) ────────────────
export type AgendaParseStatus =
  | 'idle'       // 未上传
  | 'parsing'    // 解析中
  | 'success'    // 解析成功，已自动回填
  | 'failed'     // 解析失败
  | 'too_large'  // 文件超 50 MB

export type AgendaFile = {
  name: string
  size: number // bytes
  status: AgendaParseStatus
}

// ─── Attachment (机构材料 / 活动纪要 / 其他) ─────────────────────
export type AttachmentPurpose = 'org' | 'minutes' | 'other'
export type AttachmentSourceType = 'upload' | 'history' | 'url'

export type ActivityAttachment = {
  id: string
  name: string
  purpose: AttachmentPurpose
  source_type: AttachmentSourceType
  speech_recognition?: {
    status: 'matched' | 'unresolved' | 'ordinary'
    speaker_name: string | null
  } | null
}

// ─── Main form data (field names aligned with product schema) ───────────────
export type ActivityFormData = {
  activityId: string
  title: string
  industry: string
  event_time: string            // datetime-local ISO string
  location: string
  agenda_raw: string            // editable agenda text
  word_count_estimate: number | ''
  style_liveliness: 'lively' | 'normal' | 'serious'
  style_party_building: boolean
  style_expertise: 'professional' | 'general'
  style_content: 'vision' | 'vision_opinion' | 'practical'
  style_nature: 'closed' | 'open' | ''  // required, empty until selected
  org_website: string
  supplement_note: string
  attachments: ActivityAttachment[]
}

export const ACTIVITY_FORM_DEFAULT: ActivityFormData = {
  activityId: 'new', title: '', industry: '', event_time: '', location: '', org_website: '', agenda_raw: '',
  word_count_estimate: '', style_liveliness: 'normal', style_party_building: false,
  style_expertise: 'professional', style_content: 'vision_opinion', style_nature: '', supplement_note: '', attachments: [],
}

// ─── Example history drafts — two-step single-select modal ─────────────────
export type ExampleActivity = {
  id: string
  title: string
  drafts: ExampleDraft[]
}

export type ExampleDraft = {
  id: string
  label: string       // 稿型名，如「主持稿」
  updated_at: string  // display date string
  excerpt: string     // first ~40 chars preview
}
