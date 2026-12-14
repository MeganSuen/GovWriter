// ─── Activity ──────────────────────────────────────────────────
export type Activity = {
  id: string
  title: string
  pinnedAt?: number // unix-ms，有值则置顶
  /** 创建时分配的自然顺序；pin/unpin 不改变此值 */
  naturalOrder: number
}

export type DraftTone = 'host' | 'news' | 'speech'

export const WORKSPACE_PRODUCTS: { id: DraftTone; name: string }[] = [
  { id: 'host', name: '主持稿' },
  { id: 'speech', name: '致辞稿' },
  { id: 'news', name: '通讯稿' },
]

// ─── Leaders (role-only, no names) ────────────────────────────
export const LEADER_ROLES = [
  '董事长',
  '行长',
  '副书记',
  '分管副行长',
  '部门总',
  '部门副总',
] as const

// ─── Activity Form mock data ───────────────────────────────────────────────
// Types live in activity-form-types.ts; only mock data is defined here.
import type { ActivityFormData, ExampleActivity } from './activity-form-types'

/** Default form state for a brand-new activity. */
export const MOCK_FORM_DEFAULT: ActivityFormData = {
  activityId: 'new',
  title: '',
  industry: '',
  event_time: '',
  location: '',
  agenda_raw: '',
  word_count_estimate: '',
  style_liveliness: 'normal',
  style_party_building: false,
  style_expertise: 'professional',
  style_content: 'vision_opinion',
  style_nature: '',
  org_website: '',
  supplement_note: '',
  attachments: [],
}

/** Mock values auto-filled after successful agenda file parse (simulated). */
export const MOCK_AGENDA_PARSED: Partial<ActivityFormData> = {
  title: '2026年度科技金融创新峰会',
  event_time: '2026-09-18T14:00',
  location: '北京·国家会议中心 A厅',
  agenda_raw:
    '14:00 开场致辞\n14:10 领导致辞\n14:30 主旨演讲：科技赋能金融创新\n15:30 圆桌论坛\n16:30 合作签约仪式\n17:00 闭幕',
  word_count_estimate: 2000,
}

/**
 * Mock pre-filled data for the edit page (/activity/[id]/edit).
 * All sensitive fields are desensitized (no real names, addresses, or internal codes).
 */
export const MOCK_EDIT_FORM: ActivityFormData = {
  activityId: 'launch',
  title: '年度创新成果发布会',
  industry: '金融科技',
  event_time: '2026-09-18T14:00',
  location: '北京市朝阳区天辰东路7号 · 国家会议中心 A厅',
  agenda_raw:
    '14:00 开场致辞\n14:10 领导致辞\n14:30 主旨演讲：科技赋能创新\n15:30 圆桌论坛\n16:30 合作签约仪式\n17:00 闭幕',
  word_count_estimate: 2000,
  style_liveliness: 'normal',
  style_party_building: false,
  style_expertise: 'professional',
  style_content: 'vision_opinion',
  style_nature: 'closed',
  org_website: '',
  supplement_note: '请注意语气正式，保持与往年风格一致。',
  attachments: [
    {
      id: 'att-mock-1',
      name: '机构简介-脱敏版.pdf',
      purpose: 'org',
      source_type: 'upload',
    },
  ],
}

/** Mock pre-filled AgendaFile for the edit page — shows "已解析" state. */
export const MOCK_EDIT_AGENDA_FILE: import('./activity-form-types').AgendaFile = {
  name: '年度峰会议程-脱敏版.pdf',
  size: 128 * 1024, // 128 KB
  status: 'success',
}

/** Mock historical example activities — used in the two-step example draft modal. */
export const MOCK_EXAMPLE_ACTIVITIES: ExampleActivity[] = [
  {
    id: 'ea1',
    title: '2025年客户答谢会',
    drafts: [
      {
        id: 'd1',
        label: '主持稿',
        updated_at: '2025-12-05',
        excerpt: '尊敬的各位嘉宾，大家下午好！欢迎莅临本次客户答谢会……',
      },
      {
        id: 'd2',
        label: '致辞稿',
        updated_at: '2025-12-05',
        excerpt: '感谢各位嘉宾百忙之中赶来，一年来承蒙大家的信任与支持……',
      },
    ],
  },
  {
    id: 'ea2',
    title: '分公司领导视察接待',
    drafts: [
      {
        id: 'd3',
        label: '主持稿',
        updated_at: '2025-11-20',
        excerpt: '欢迎各位领导莅临我行进行调研视察，本次安排如下……',
      },
    ],
  },
  {
    id: 'ea3',
    title: '2025年度创新成果发布会',
    drafts: [
      {
        id: 'd4',
        label: '通讯稿',
        updated_at: '2025-07-15',
        excerpt: '2025年7月15日，年度创新成果发布会在总部多功能厅隆重举行……',
      },
    ],
  },
  {
    id: 'ea4',
    title: '季度业务复盘会',
    drafts: [
      {
        id: 'd5',
        label: '主持稿',
        updated_at: '2025-06-30',
        excerpt: '各位同事，大家上午好，本次季度复盘会正式开始……',
      },
    ],
  },
  {
    id: 'ea5',
    title: '新员工入职培训开班仪式',
    drafts: [
      {
        id: 'd6',
        label: '主持稿',
        updated_at: '2025-05-10',
        excerpt: '欢迎各位新同事加入这个大家庭，今天是大家与公司共同成长的第一天……',
      },
      {
        id: 'd7',
        label: '致辞稿',
        updated_at: '2025-05-10',
        excerpt: '亲爱的新同事们，你们的到来为公司注入了新的活力……',
      },
    ],
  },
  {
    id: 'ea6',
    title: '战略合作协议签署仪式',
    drafts: [
      {
        id: 'd8',
        label: '主持稿',
        updated_at: '2025-03-18',
        excerpt: '尊敬的各位领导、来宾，今天我们相聚于此，共同见证这一重要时刻……',
      },
      {
        id: 'd9',
        label: '通讯稿',
        updated_at: '2025-03-19',
        excerpt: '2025年3月18日，双方正式签署战略合作协议，开启深度合作新篇章……',
      },
    ],
  },
]
