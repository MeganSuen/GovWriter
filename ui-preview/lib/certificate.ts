export type CertificateStatus = 'active' | 'revoked'

export type Certificate = {
  id: string
  nickname: string
  email: string
  isAdmin: boolean
  status: CertificateStatus
  readableCertNumber: string
  issuedAt: number
  lastUsedAt: number | null
}

/** Sidebar 等 UI 使用的当前活动证书 mock；不接真实认证。 */
export type CurrentCertificate = Pick<Certificate, 'nickname' | 'email' | 'isAdmin'>

/** 前端 mock：当前 Sidebar 展示的活动证书（预览默认管理员证书）。 */
export const CURRENT_CERTIFICATE: CurrentCertificate = {
  nickname: '办公室主笔',
  email: 'office***@example.invalid',
  isAdmin: true,
}

export type CertificateSearchField = 'nickname' | 'email' | 'readableCertNumber'

export const CERTIFICATE_SEARCH_FIELD_OPTIONS: {
  value: CertificateSearchField
  label: string
}[] = [
  { value: 'nickname', label: '证书昵称' },
  { value: 'email', label: '邮箱地址' },
  { value: 'readableCertNumber', label: '可读证书编号' },
]

export type TimeSortOrder = 'original' | 'asc' | 'desc'

export const CERTIFICATE_PAGE_SIZE = 15

export type AddCertificatePayload = {
  nickname: string
  email: string
  isAdmin: boolean
}

export type AddCertificateResult =
  | { ok: true; certificate: Certificate }
  | { ok: false; error: string }

export type RevokeCertificateResult = { ok: true } | { ok: false; error: string }

const MOCK_NICKNAMES = [
  '办公室主笔',
  '宣传组编辑',
  '会务协调员',
  '材料审核员',
  '值班秘书',
  '外联联络员',
  '档案管理员',
  '综合文秘',
  '信息报送员',
  '会议记录员',
  '政策研究员',
  '舆情监测员',
  '后勤协调员',
  '项目联络员',
  '文稿校对员',
  '临时借调员',
] as const

const MOCK_EMAILS = [
  'office***@example.invalid',
  'editor***@example.invalid',
  'event***@example.invalid',
  'review***@example.invalid',
  'duty***@example.invalid',
  'liaison***@example.invalid',
  'archive***@example.invalid',
  'clerk***@example.invalid',
  'report***@example.invalid',
  'minutes***@example.invalid',
  'policy***@example.invalid',
  'monitor***@example.invalid',
  'logistics***@example.invalid',
  'project***@example.invalid',
  'proof***@example.invalid',
  'temp***@example.invalid',
] as const

const MOCK_ISSUED_TIMES = [
  '2026-08-12T10:30:00',
  '2026-08-11T16:45:00',
  '2026-08-11T09:20:00',
  '2026-08-10T14:55:00',
  '2026-08-10T11:10:00',
  '2026-08-09T17:30:00',
  '2026-08-09T13:05:00',
  '2026-08-08T15:40:00',
  '2026-08-08T10:22:00',
  '2026-08-07T18:15:00',
  '2026-08-07T14:50:00',
  '2026-08-06T11:35:00',
  '2026-08-06T09:08:00',
  '2026-08-05T16:20:00',
  '2026-08-05T12:45:00',
  '2026-08-04T10:00:00',
] as const

const MOCK_LAST_USED_TIMES: (string | null)[] = [
  '2026-08-16T08:12:00',
  '2026-08-15T17:40:00',
  '2026-08-15T09:55:00',
  null,
  '2026-08-14T14:20:00',
  '2026-08-14T11:05:00',
  null,
  '2026-08-13T16:30:00',
  '2026-08-13T10:18:00',
  '2026-08-12T19:45:00',
  null,
  '2026-08-12T13:22:00',
  '2026-08-11T15:10:00',
  null,
  '2026-08-10T09:33:00',
  '2026-08-09T08:50:00',
]

const MOCK_CERT_LETTER_CODES = [
  'AB',
  'KQZ',
  'OF',
  'ED',
  'EV',
  'RV',
  'DU',
  'AR',
  'CL',
  'RP',
  'MN',
  'PL',
  'MO',
  'LG',
  'PR',
  'TP',
] as const

const MOCK_NEW_CERT_LETTER_CODES = [
  'AB',
  'CD',
  'EF',
  'GH',
  'IJ',
  'KL',
  'MNO',
  'PQR',
  'STU',
  'VWX',
  'YZA',
  'BCD',
  'EFG',
  'HIJ',
  'KLM',
  'NOP',
  'QRS',
  'TUV',
  'WXY',
  'ZAB',
] as const

/** 前端 mock 可读编号：CERT-[2或3位大写字母]-[6位数字] */
export function formatMockReadableCertNumber(letters: string, sequence: number): string {
  const code = letters.toUpperCase().replace(/[^A-Z]/g, '')
  if (code.length < 2 || code.length > 3) {
    throw new Error('Mock cert letter code must be 2 or 3 uppercase letters')
  }
  const digits = String(sequence).padStart(6, '0').slice(-6)
  return `CERT-${code}-${digits}`
}

function mockCertNumberForIndex(index: number): string {
  return formatMockReadableCertNumber(MOCK_CERT_LETTER_CODES[index], index + 1)
}

function nextMockReadableCertNumber(): string {
  const letters = MOCK_NEW_CERT_LETTER_CODES[nextCertSequence % MOCK_NEW_CERT_LETTER_CODES.length]
  const number = formatMockReadableCertNumber(letters, nextCertSequence)
  nextCertSequence += 1
  return number
}

export function buildMockCertificateList(): Certificate[] {
  return MOCK_NICKNAMES.map((nickname, index) => ({
    id: `demo-cert-${index}`,
    nickname,
    email: MOCK_EMAILS[index],
    isAdmin: index === 0 || index === 3,
    status: index === 2 || index === 7 ? 'revoked' : 'active',
    readableCertNumber: mockCertNumberForIndex(index),
    issuedAt: new Date(MOCK_ISSUED_TIMES[index]).getTime(),
    lastUsedAt: MOCK_LAST_USED_TIMES[index]
      ? new Date(MOCK_LAST_USED_TIMES[index]!).getTime()
      : null,
  }))
}

export function formatCertificateTime(timestamp: number | null): string {
  if (timestamp === null) return '—'
  const date = new Date(timestamp)
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${year}/${month}/${day} ${hours}:${minutes}`
}

export function filterCertificates(
  certificates: Certificate[],
  field: CertificateSearchField,
  keyword: string,
): Certificate[] {
  const trimmed = keyword.trim()
  if (!trimmed) return certificates
  return certificates.filter((cert) => {
    const value =
      field === 'nickname'
        ? cert.nickname
        : field === 'email'
          ? cert.email
          : cert.readableCertNumber
    return value.includes(trimmed)
  })
}

export function toggleTimeSortOrder(current: TimeSortOrder): TimeSortOrder {
  if (current === 'original') return 'asc'
  if (current === 'asc') return 'desc'
  return 'asc'
}

export function sortCertificatesByIssuedAt(
  certificates: Certificate[],
  order: TimeSortOrder,
): Certificate[] {
  if (order === 'original') return certificates
  const sorted = [...certificates].sort((a, b) => a.issuedAt - b.issuedAt)
  return order === 'asc' ? sorted : sorted.reverse()
}

export function getPageCount(
  totalItems: number,
  pageSize: number = CERTIFICATE_PAGE_SIZE,
): number {
  return Math.max(1, Math.ceil(totalItems / pageSize))
}

export function paginateItems<T>(
  items: T[],
  page: number,
  pageSize: number = CERTIFICATE_PAGE_SIZE,
): T[] {
  const start = (page - 1) * pageSize
  return items.slice(start, start + pageSize)
}

let nextCertSequence = 100017

/** 前端 mock：登记新证书，不接后端。 */
export function addCertificateMock(
  payload: AddCertificatePayload,
  existing: Certificate[],
): AddCertificateResult {
  const email = payload.email.trim().toLowerCase()
  if (existing.some((cert) => cert.email.toLowerCase() === email)) {
    return { ok: false, error: '该邮箱已登记证书' }
  }

  const certificate: Certificate = {
    id: `cert-${Date.now()}`,
    nickname: payload.nickname.trim(),
    email,
    isAdmin: payload.isAdmin,
    status: 'active',
    readableCertNumber: nextMockReadableCertNumber(),
    issuedAt: Date.now(),
    lastUsedAt: null,
  }

  return { ok: true, certificate }
}

/** 前端 mock：注销证书，不接后端。 */
export function revokeCertificateMock(
  id: string,
  existing: Certificate[],
): RevokeCertificateResult {
  const target = existing.find((cert) => cert.id === id)
  if (!target) return { ok: false, error: '证书不存在' }
  if (target.status === 'revoked') return { ok: false, error: '证书已注销' }
  return { ok: true }
}
