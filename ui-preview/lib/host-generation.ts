import { api, ApiError, verifyActor } from './activity-api'
import type {
  HostDraftAnnotation,
  HostDraftEvidence,
  HostDraftEvidenceRange,
  HostDraftPresentation,
} from './host-draft-presentation'

export const HOST_SOURCE_UI_VERSION = 'govwriter-host-prep/1'
const PENDING_KEY = 'govwriter.host-generation.pending.v1'
const DELIVERY_KEY = 'govwriter.host-generation.delivery.v1'
const EXECUTOR_PREFIX = 'govwriter.host-generation.executor.v1:'
const EXECUTOR_STALE_MS = 5000
let executorOwner = ''

export type HostPrep = {
  role: string
  customRole: string
  customName: string
}

export type HostGateIssue = {
  check: string
  category: string
  reason: string
  quote: string
  source: string
  severity: string
}

export type HostTaskPreparation = {
  policy_version: string
  host_prep: HostPrep
  activity_form: {
    title: string
    industry: string
    event_time: string | null
    location: string
    org_website: string
    agenda_raw: string
    word_count_estimate: number | '' | null
    style_liveliness: 'lively' | 'normal' | 'serious'
    style_party_building: boolean
    style_expertise: 'professional' | 'general'
    style_content: 'vision' | 'vision_opinion' | 'practical'
    style_nature: 'closed' | 'open'
    supplement_note: string
  }
  extra_facts: {
    position_overrides: Record<string, string>
    relation_overrides: Record<string, string[]>
    data_assertions: { subject: string; value: string }[]
  }
  source_work_run_id: string
  source_work_version_id: string
  source_version_no: number
}

export type HostCurrentWorkVersion = {
  work_run_id: string
  work_version_id: string
  version_no: number
  content_sha256: string
}

export type HostGeneration = {
  work_item_id: string
  status: 'idle' | 'queued' | 'running' | 'completed' | 'failed' | 'cancelled'
  work_run_id: string | null
  client_request_id: string | null
  prep: HostPrep | null
  current_task_preparation: HostTaskPreparation | null
  current_work_version: HostCurrentWorkVersion | null
  assistant_response: {
    assistant_response_id: string
    response_kind: 'complete_artifact' | 'question_answer' | 'clarification' | 'notice'
    body: string
  } | null
  work_version: {
    work_version_id: string
    version_no: number
    content_sha256: string
  } | null
  gate: {
    status: 'PASS' | 'BLOCK'
    issues: HostGateIssue[]
  } | null
  candidate_text: string | null
  error_code: string | null
  stage: 'preparing' | 'writing' | 'reviewing' | 'refining' | 'complete' | null
}

export type PendingHostGeneration = {
  format: 1
  actorId: string
  workItemId: string
  clientRequestId: string
  prep: HostPrep
  retryWorkRunId: string | null
  body: string
}

export type HostDeliveryProgress = {
  format: 1
  actorId: string
  workItemId: string
  clientRequestId: string
  workRunId: string
  workVersionId: string
  versionNo: number
  accumulatedText: string
  offset: number
}

export type HostDeliveryMeta = {
  work_run_id: string
  work_version_id: string
  version_no: number
  offset: number
  total_chars: number
  content_sha256: string
}

export type HostPendingDisposition =
  | 'none'
  | 'matching-active'
  | 'matching-terminal'
  | 'other-active'
  | 'unresolved'

export function hostPendingDisposition(
  generation: HostGeneration,
  pending: PendingHostGeneration | null,
): HostPendingDisposition {
  if (!pending) return 'none'
  const active = generation.status === 'queued' || generation.status === 'running'
  if (generation.client_request_id === pending.clientRequestId) {
    return active ? 'matching-active' : 'matching-terminal'
  }
  return active ? 'other-active' : 'unresolved'
}

export function hostTextDownloadContent(text: string) {
  return `\uFEFF${text}`
}

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null
}

function nullableString(value: unknown): string | null {
  return value === null ? null : typeof value === 'string' ? value : null
}

const HOST_EVIDENCE_CLASSIFICATIONS = new Set([
  '事实依据',
  '公开资料明确记载',
  '参考公开资料推测',
  '普通组织语言',
])

function parseDraftEvidence(value: unknown): HostDraftEvidence | null {
  const item = record(value)
  if (!item || !HOST_EVIDENCE_CLASSIFICATIONS.has(item.classification as string) ||
      typeof item.title !== 'string' || typeof item.description !== 'string' ||
      (item.url !== undefined && typeof item.url !== 'string')) return null
  if (typeof item.url === 'string') {
    try {
      const parsed = new URL(item.url)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null
    } catch { return null }
  }
  return {
    classification: item.classification as HostDraftEvidence['classification'],
    title: item.title,
    description: item.description,
    ...(typeof item.url === 'string' ? { url: item.url } : {}),
  }
}

function validTextRange(value: Record<string, unknown>, text: string) {
  return Number.isInteger(value.start) && Number.isInteger(value.end) &&
    (value.start as number) >= 0 && (value.end as number) > (value.start as number) &&
    (value.end as number) <= text.length
}

function parseDraftPresentation(value: unknown, text: string): HostDraftPresentation | null {
  if (value === undefined || value === null) return null
  const item = record(value)
  if (!item || (item.base_work_version_id !== null &&
      typeof item.base_work_version_id !== 'string') ||
      !Array.isArray(item.annotations) || !Array.isArray(item.evidence_ranges)) return null

  const annotations: HostDraftAnnotation[] = []
  const annotationIds = new Set<string>()
  for (const raw of item.annotations) {
    const annotation = record(raw)
    if (!annotation || typeof annotation.id !== 'string' || !annotation.id ||
        annotationIds.has(annotation.id) || !validTextRange(annotation, text) ||
        (annotation.state !== 'pending' && annotation.state !== 'reviewed')) return null
    const evidence = annotation.evidence === undefined
      ? undefined
      : parseDraftEvidence(annotation.evidence)
    if (annotation.evidence !== undefined && !evidence) return null
    annotationIds.add(annotation.id)
    annotations.push({
      id: annotation.id,
      start: annotation.start as number,
      end: annotation.end as number,
      state: annotation.state,
      ...(evidence ? { evidence } : {}),
    })
  }
  const orderedAnnotations = [...annotations].sort((left, right) => left.start - right.start)
  if (orderedAnnotations.some((annotation, index) =>
    index > 0 && orderedAnnotations[index - 1].end > annotation.start)) return null

  const evidenceRanges: HostDraftEvidenceRange[] = []
  for (const raw of item.evidence_ranges) {
    const range = record(raw)
    const evidence = parseDraftEvidence(range?.evidence)
    if (!range || !validTextRange(range, text) || !evidence) return null
    evidenceRanges.push({
      start: range.start as number,
      end: range.end as number,
      evidence,
    })
  }
  return {
    base_work_version_id: item.base_work_version_id as string | null,
    annotations: orderedAnnotations,
    evidence_ranges: evidenceRanges,
  }
}

function parsePrep(value: unknown): HostPrep | null {
  if (value === null) return null
  const item = record(value)
  if (!item || typeof item.role !== 'string' || typeof item.customRole !== 'string' || typeof item.customName !== 'string') return null
  return { role: item.role, customRole: item.customRole, customName: item.customName }
}

function stringRecord(value: unknown): Record<string, string> | null {
  const item = record(value)
  if (!item || Object.values(item).some((entry) => typeof entry !== 'string')) return null
  return item as Record<string, string>
}

function stringArrayRecord(value: unknown): Record<string, string[]> | null {
  const item = record(value)
  if (!item || Object.values(item).some((entry) =>
    !Array.isArray(entry) || entry.some((part) => typeof part !== 'string'))) return null
  return item as Record<string, string[]>
}

function parseTaskPreparation(value: unknown): HostTaskPreparation | null {
  if (value === null) return null
  const item = record(value)
  const form = record(item?.activity_form)
  const extra = record(item?.extra_facts)
  const hostPrep = parsePrep(item?.host_prep)
  const positions = stringRecord(extra?.position_overrides)
  const relations = stringArrayRecord(extra?.relation_overrides)
  const assertions = Array.isArray(extra?.data_assertions) ? extra.data_assertions.map(record) : null
  const stringFields = [
    'title', 'industry', 'location', 'org_website', 'agenda_raw',
    'style_liveliness', 'style_expertise', 'style_content', 'style_nature',
    'supplement_note',
  ]
  if (!item || !form || !extra || !hostPrep || !positions || !relations || !assertions ||
      typeof item.policy_version !== 'string' ||
      typeof item.source_work_run_id !== 'string' ||
      typeof item.source_work_version_id !== 'string' ||
      !Number.isInteger(item.source_version_no) || (item.source_version_no as number) < 1 ||
      stringFields.some((field) => typeof form[field] !== 'string') ||
      (form.event_time !== null && typeof form.event_time !== 'string') ||
      !(form.word_count_estimate === '' || form.word_count_estimate === null ||
        (Number.isInteger(form.word_count_estimate) && (form.word_count_estimate as number) >= 0)) ||
      !['lively', 'normal', 'serious'].includes(form.style_liveliness as string) ||
      typeof form.style_party_building !== 'boolean' ||
      !['professional', 'general'].includes(form.style_expertise as string) ||
      !['vision', 'vision_opinion', 'practical'].includes(form.style_content as string) ||
      !['closed', 'open'].includes(form.style_nature as string) ||
      assertions.some((assertion) => !assertion || typeof assertion.subject !== 'string' ||
        typeof assertion.value !== 'string')) {
    return null
  }
  return item as unknown as HostTaskPreparation
}

function parseCurrentWorkVersion(value: unknown): HostCurrentWorkVersion | null {
  if (value === null) return null
  const item = record(value)
  if (!item || typeof item.work_run_id !== 'string' ||
      typeof item.work_version_id !== 'string' || !Number.isInteger(item.version_no) ||
      (item.version_no as number) < 1 || typeof item.content_sha256 !== 'string' ||
      !/^[0-9a-f]{64}$/.test(item.content_sha256)) return null
  return item as unknown as HostCurrentWorkVersion
}

export function parseHostGeneration(value: unknown): HostGeneration {
  const item = record(value)
  const statuses = new Set(['idle', 'queued', 'running', 'completed', 'failed', 'cancelled'])
  if (!item || typeof item.work_item_id !== 'string' || typeof item.status !== 'string' || !statuses.has(item.status)) {
    throw new ApiError('response_unreadable', 0)
  }
  const workRunId = nullableString(item.work_run_id)
  const clientRequestId = nullableString(item.client_request_id)
  if ((item.work_run_id !== null && workRunId === null) || (item.client_request_id !== null && clientRequestId === null)) {
    throw new ApiError('response_unreadable', 0)
  }
  const prep = parsePrep(item.prep)
  if (item.prep !== null && prep === null) throw new ApiError('response_unreadable', 0)
  const currentTaskPreparation = parseTaskPreparation(item.current_task_preparation)
  const currentWorkVersion = parseCurrentWorkVersion(item.current_work_version)
  if ((item.current_task_preparation !== null && currentTaskPreparation === null) ||
      (item.current_work_version !== null && currentWorkVersion === null) ||
      Boolean(currentTaskPreparation) !== Boolean(currentWorkVersion) ||
      (currentTaskPreparation && currentWorkVersion &&
        (currentTaskPreparation.source_work_run_id !== currentWorkVersion.work_run_id ||
          currentTaskPreparation.source_work_version_id !== currentWorkVersion.work_version_id ||
          currentTaskPreparation.source_version_no !== currentWorkVersion.version_no))) {
    throw new ApiError('response_unreadable', 0)
  }

  let response: HostGeneration['assistant_response'] = null
  if (item.assistant_response !== null) {
    const raw = record(item.assistant_response)
    if (!raw || typeof raw.assistant_response_id !== 'string' ||
        !['complete_artifact', 'question_answer', 'clarification', 'notice'].includes(raw.response_kind as string) ||
        typeof raw.body !== 'string') {
      throw new ApiError('response_unreadable', 0)
    }
    response = {
      assistant_response_id: raw.assistant_response_id,
      response_kind: raw.response_kind as NonNullable<HostGeneration['assistant_response']>['response_kind'],
      body: raw.body,
    }
  }

  let version: HostGeneration['work_version'] = null
  if (item.work_version !== null) {
    const raw = record(item.work_version)
    if (!raw || typeof raw.work_version_id !== 'string' || !Number.isInteger(raw.version_no) ||
        (raw.version_no as number) < 1 || typeof raw.content_sha256 !== 'string' ||
        !/^[0-9a-f]{64}$/.test(raw.content_sha256)) {
      throw new ApiError('response_unreadable', 0)
    }
    version = {
      work_version_id: raw.work_version_id,
      version_no: raw.version_no as number,
      content_sha256: raw.content_sha256,
    }
  }

  let gate: HostGeneration['gate'] = null
  if (item.gate !== null) {
    const raw = record(item.gate)
    if (!raw || (raw.status !== 'PASS' && raw.status !== 'BLOCK') || !Array.isArray(raw.issues)) {
      throw new ApiError('response_unreadable', 0)
    }
    const issues = raw.issues.map((value) => {
      const issue = record(value)
      if (!issue || ['check', 'category', 'reason', 'quote', 'source', 'severity'].some((key) => typeof issue[key] !== 'string')) {
        throw new ApiError('response_unreadable', 0)
      }
      return issue as HostGateIssue
    })
    gate = { status: raw.status, issues }
  }
  const candidate = nullableString(item.candidate_text)
  const errorCode = nullableString(item.error_code)
  if ((item.candidate_text !== null && candidate === null) || (item.error_code !== null && errorCode === null)) {
    throw new ApiError('response_unreadable', 0)
  }
  if (version && item.status !== 'completed') throw new ApiError('response_unreadable', 0)
  if (gate?.status === 'BLOCK' && (candidate !== null || gate.issues.length !== 0)) {
    throw new ApiError('response_unreadable', 0)
  }
  if (candidate && gate?.status !== 'BLOCK') throw new ApiError('response_unreadable', 0)
  const stages = new Set(['preparing', 'writing', 'reviewing', 'refining', 'complete'])
  const rawStage = item.stage ?? null
  const stage = rawStage === null ? null : typeof rawStage === 'string' && stages.has(rawStage)
    ? rawStage as HostGeneration['stage'] : null
  if (rawStage !== null && stage === null) throw new ApiError('response_unreadable', 0)

  return {
    work_item_id: item.work_item_id,
    status: item.status as HostGeneration['status'],
    work_run_id: workRunId,
    client_request_id: clientRequestId,
    prep,
    current_task_preparation: currentTaskPreparation,
    current_work_version: currentWorkVersion,
    assistant_response: response,
    work_version: version,
    gate,
    candidate_text: candidate,
    error_code: errorCode,
    stage,
  }
}

export type HostConversationAttachment = {
  raw_asset_id: string
  filename: string
  extension: string
  uploaded_at: string
  preview_expires_at: string | null
  preview_available: boolean
}

export type HostConversationTurn = {
  work_run_id: string
  operation_kind: 'answer_question' | 'revise_full'
  status: HostGeneration['status']
  message: {
    message_id: string
    body: string
    attachments: HostConversationAttachment[]
  }
  assistant_response: HostGeneration['assistant_response']
  work_version_id: string | null
  version_no: number | null
}

export type HostConversationVersion = {
  work_run_id: string
  work_version_id: string
  version_no: number
  content_sha256: string
  text: string
  task_preparation: HostTaskPreparation
  draft_presentation: HostDraftPresentation | null
}

export type HostConversationHistory = {
  turns: HostConversationTurn[]
  versions: HostConversationVersion[]
  current_task_preparation: HostTaskPreparation | null
}

export function hostConversationVersionsForTurn(
  turn: HostConversationTurn,
  versions: HostConversationVersion[],
): HostConversationVersion[] {
  return versions.filter((version) => version.work_run_id === turn.work_run_id)
}

export function hostConversationInitialVersions(
  turns: HostConversationTurn[],
  versions: HostConversationVersion[],
  pendingWorkRunId: string | null = null,
): HostConversationVersion[] {
  return versions.filter((version) =>
    version.work_run_id !== pendingWorkRunId &&
    !turns.some((turn) => hostConversationVersionsForTurn(turn, [version]).length > 0),
  )
}

export type HostConversationAttachmentPreview = {
  work_item_id: string
  message_id: string
  raw_asset_id: string
  filename: string
  extension: string
  uploaded_at: string
  preview_expires_at: string
  text: string
}

export async function readHostConversation(
  actorId: string,
  workItemId: string,
): Promise<HostConversationHistory> {
  await verifyActor(actorId)
  const value = await api<unknown>(`/work-items/${encodeURIComponent(workItemId)}/conversation`, {
    headers: { 'X-Expected-Actor': actorId },
  })
  const root = record(value)
  if (!root || root.work_item_id !== workItemId || !Array.isArray(root.turns) ||
      !Array.isArray(root.versions)) {
    throw new ApiError('response_unreadable', 0)
  }
  const turns = root.turns.map((value) => {
    const turn = record(value)
    const message = record(turn?.message)
    const response = turn?.assistant_response === null ? null : record(turn?.assistant_response)
    if (!turn || !message || typeof turn.work_run_id !== 'string' ||
        !['answer_question', 'revise_full'].includes(turn.operation_kind as string) ||
        typeof turn.status !== 'string' || typeof message.message_id !== 'string' ||
        typeof message.body !== 'string' || !Array.isArray(message.attachments) ||
        (response && (typeof response.assistant_response_id !== 'string' ||
          !['complete_artifact', 'question_answer', 'clarification', 'notice'].includes(response.response_kind as string) ||
          typeof response.body !== 'string'))) {
      throw new ApiError('response_unreadable', 0)
    }
    const attachments = message.attachments.map((value) => {
      const attachment = record(value)
      if (!attachment || typeof attachment.raw_asset_id !== 'string' ||
          typeof attachment.filename !== 'string' ||
          typeof attachment.extension !== 'string' ||
          typeof attachment.uploaded_at !== 'string' ||
          (attachment.preview_expires_at !== null &&
            typeof attachment.preview_expires_at !== 'string') ||
          typeof attachment.preview_available !== 'boolean') {
        throw new ApiError('response_unreadable', 0)
      }
      return attachment as HostConversationAttachment
    })
    return {
      work_run_id: turn.work_run_id,
      operation_kind: turn.operation_kind as HostConversationTurn['operation_kind'],
      status: turn.status as HostGeneration['status'],
      message: {
        message_id: message.message_id,
        body: message.body,
        attachments,
      },
      assistant_response: response as HostGeneration['assistant_response'],
      work_version_id: nullableString(turn.work_version_id),
      version_no: Number.isInteger(turn.version_no) ? turn.version_no as number : null,
    }
  })
  const versions = root.versions.map((value) => {
    const version = record(value)
    const taskPreparation = parseTaskPreparation(version?.task_preparation)
    if (!version || typeof version.work_run_id !== 'string' ||
        typeof version.work_version_id !== 'string' ||
        !Number.isInteger(version.version_no) || (version.version_no as number) < 1 ||
        typeof version.content_sha256 !== 'string' ||
        !/^[0-9a-f]{64}$/.test(version.content_sha256) ||
        typeof version.text !== 'string' || !taskPreparation ||
        taskPreparation.source_work_run_id !== version.work_run_id ||
        taskPreparation.source_work_version_id !== version.work_version_id ||
        taskPreparation.source_version_no !== version.version_no) {
      throw new ApiError('response_unreadable', 0)
    }
    const draftPresentation = parseDraftPresentation(version.draft_presentation, version.text)
    if (version.draft_presentation !== undefined && version.draft_presentation !== null &&
        !draftPresentation) throw new ApiError('response_unreadable', 0)
    return {
      work_run_id: version.work_run_id,
      work_version_id: version.work_version_id,
      version_no: version.version_no as number,
      content_sha256: version.content_sha256,
      text: version.text,
      task_preparation: taskPreparation,
      draft_presentation: draftPresentation,
    }
  })
  if (new Set(versions.map((version) => version.work_version_id)).size !== versions.length) {
    throw new ApiError('response_unreadable', 0)
  }
  const currentTaskPreparation = parseTaskPreparation(root.current_task_preparation)
  if ((root.current_task_preparation !== null && !currentTaskPreparation) ||
      Boolean(currentTaskPreparation) !== Boolean(versions.length) ||
      (currentTaskPreparation && versions.length > 0 &&
        currentTaskPreparation.source_work_version_id !==
        versions[versions.length - 1].work_version_id)) {
    throw new ApiError('response_unreadable', 0)
  }
  return { turns, versions, current_task_preparation: currentTaskPreparation }
}

export async function readHostConversationAttachmentPreview(options: {
  actorId: string
  workItemId: string
  messageId: string
  rawAssetId: string
}): Promise<HostConversationAttachmentPreview> {
  await verifyActor(options.actorId)
  const value = await api<unknown>(
    `/work-items/${encodeURIComponent(options.workItemId)}/conversation/` +
    `${encodeURIComponent(options.messageId)}/attachments/` +
    `${encodeURIComponent(options.rawAssetId)}/preview`,
    { headers: { 'X-Expected-Actor': options.actorId } },
  )
  const item = record(value)
  if (!item || item.work_item_id !== options.workItemId ||
      item.message_id !== options.messageId ||
      item.raw_asset_id !== options.rawAssetId ||
      typeof item.filename !== 'string' || typeof item.extension !== 'string' ||
      typeof item.uploaded_at !== 'string' ||
      typeof item.preview_expires_at !== 'string' || typeof item.text !== 'string') {
    throw new ApiError('response_unreadable', 0)
  }
  return item as HostConversationAttachmentPreview
}

async function fileBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer())
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

export async function submitHostMessage(options: {
  actorId: string
  workItemId: string
  clientRequestId: string
  message: string
  files: File[]
}): Promise<HostGeneration> {
  await verifyActor(options.actorId)
  const attachments = await Promise.all(options.files.map(async (file) => ({
    filename: file.name,
    content_base64: await fileBase64(file),
  })))
  const value = await api<unknown>(`/work-items/${encodeURIComponent(options.workItemId)}/conversation`, {
    method: 'POST',
    headers: { 'X-Expected-Actor': options.actorId },
    body: JSON.stringify({
      client_request_id: options.clientRequestId,
      message: options.message,
      attachments,
    }),
  })
  const result = parseHostGeneration(value)
  if (result.work_item_id !== options.workItemId || result.client_request_id !== options.clientRequestId) {
    throw new ApiError('response_unreadable', 0)
  }
  return result
}

function storage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage }
  catch { return null }
}

function sharedStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.localStorage }
  catch { return null }
}

function ownerId(): string {
  if (!executorOwner) executorOwner = crypto.randomUUID()
  return executorOwner
}

function executorKey(workItemId: string) {
  return `${EXECUTOR_PREFIX}${workItemId}`
}

function readExecutor(workItemId: string): { owner: string; clientRequestId: string; heartbeat: number } | null {
  const target = sharedStorage()
  if (!target) return null
  try {
    const item = record(JSON.parse(target.getItem(executorKey(workItemId)) || 'null'))
    if (!item || typeof item.owner !== 'string' || typeof item.clientRequestId !== 'string' ||
        typeof item.heartbeat !== 'number') return null
    return { owner: item.owner, clientRequestId: item.clientRequestId, heartbeat: item.heartbeat }
  } catch { return null }
}

export function claimHostExecutor(workItemId: string, clientRequestId: string): boolean {
  const target = sharedStorage()
  if (!target) return true
  try {
    const current = readExecutor(workItemId)
    const now = Date.now()
    if (current && now - current.heartbeat < EXECUTOR_STALE_MS &&
        (current.owner !== ownerId() || current.clientRequestId !== clientRequestId)) return false
    const lease = { owner: ownerId(), clientRequestId, heartbeat: now }
    target.setItem(executorKey(workItemId), JSON.stringify(lease))
    const accepted = readExecutor(workItemId)
    return accepted?.owner === lease.owner && accepted.clientRequestId === clientRequestId
  } catch { return false }
}

export function touchHostExecutor(workItemId: string, clientRequestId: string): boolean {
  const target = sharedStorage()
  if (!target) return true
  try {
    const current = readExecutor(workItemId)
    if (!current || current.owner !== ownerId() || current.clientRequestId !== clientRequestId) return false
    target.setItem(executorKey(workItemId), JSON.stringify({ ...current, heartbeat: Date.now() }))
    return true
  } catch { return false }
}

export function releaseHostExecutor(workItemId: string, clientRequestId: string) {
  const target = sharedStorage()
  if (!target) return
  try {
    const current = readExecutor(workItemId)
    if (current?.owner === ownerId() && current.clientRequestId === clientRequestId) {
      target.removeItem(executorKey(workItemId))
    }
  } catch { /* Best-effort lease cleanup; stale leases expire. */ }
}

export function makePendingHostGeneration(actorId: string, workItemId: string, prep: HostPrep): PendingHostGeneration {
  const clientRequestId = crypto.randomUUID()
  const cleanPrep = { role: prep.role, customRole: prep.customRole, customName: prep.customName }
  return {
    format: 1,
    actorId,
    workItemId,
    clientRequestId,
    prep: cleanPrep,
    retryWorkRunId: null,
    body: JSON.stringify({
      client_request_id: clientRequestId,
      source_ui_version: HOST_SOURCE_UI_VERSION,
      prep: cleanPrep,
    }),
  }
}

export function makePendingHostRetry(
  actorId: string,
  workItemId: string,
  prep: HostPrep,
  workRunId: string,
): PendingHostGeneration {
  const clientRequestId = crypto.randomUUID()
  const cleanPrep = { role: prep.role, customRole: prep.customRole, customName: prep.customName }
  return {
    format: 1,
    actorId,
    workItemId,
    clientRequestId,
    prep: cleanPrep,
    retryWorkRunId: workRunId,
    body: JSON.stringify({ work_run_id: workRunId, client_request_id: clientRequestId }),
  }
}

export function retainPendingHostGeneration(pending: PendingHostGeneration) {
  const target = storage()
  if (!target) throw new ApiError('storage_unavailable', 0)
  const encoded = JSON.stringify(pending)
  target.setItem(PENDING_KEY, encoded)
  if (target.getItem(PENDING_KEY) !== encoded) throw new ApiError('storage_unavailable', 0)
}

export function readPendingHostGeneration(actorId: string, workItemId: string): PendingHostGeneration | null {
  const target = storage()
  if (!target) return null
  try {
    const raw = target.getItem(PENDING_KEY)
    if (!raw) return null
    const item = JSON.parse(raw) as PendingHostGeneration
    if (item?.format !== 1 || item.actorId !== actorId || item.workItemId !== workItemId ||
        typeof item.clientRequestId !== 'string' || typeof item.body !== 'string' ||
        !(item.retryWorkRunId === undefined || item.retryWorkRunId === null ||
          typeof item.retryWorkRunId === 'string') || !parsePrep(item.prep)) {
      target.removeItem(PENDING_KEY)
      return null
    }
    return { ...item, retryWorkRunId: item.retryWorkRunId ?? null }
  } catch {
    target.removeItem(PENDING_KEY)
    return null
  }
}

export function clearPendingHostGeneration(clientRequestId?: string) {
  const target = storage()
  if (!target) return
  if (clientRequestId) {
    try {
      const current = JSON.parse(target.getItem(PENDING_KEY) || 'null') as PendingHostGeneration | null
      if (current?.clientRequestId !== clientRequestId) return
    } catch { /* Invalid entries are safe to discard. */ }
  }
  target.removeItem(PENDING_KEY)
}

function validDeliveryProgress(value: unknown): value is HostDeliveryProgress {
  const item = record(value)
  return item?.format === 1 && typeof item.actorId === 'string' &&
    typeof item.workItemId === 'string' && typeof item.clientRequestId === 'string' &&
    typeof item.workRunId === 'string' && typeof item.workVersionId === 'string' &&
    Number.isInteger(item.versionNo) && (item.versionNo as number) >= 1 &&
    typeof item.accumulatedText === 'string' && Number.isInteger(item.offset) &&
    (item.offset as number) >= 0 && Array.from(item.accumulatedText as string).length === item.offset
}

export function retainHostDeliveryProgress(progress: HostDeliveryProgress) {
  const target = storage()
  if (!target) throw new ApiError('storage_unavailable', 0)
  const encoded = JSON.stringify(progress)
  target.setItem(DELIVERY_KEY, encoded)
  if (target.getItem(DELIVERY_KEY) !== encoded) throw new ApiError('storage_unavailable', 0)
}

export function readHostDeliveryProgress(
  actorId: string,
  workItemId: string,
  workRunId: string,
  workVersionId: string,
): HostDeliveryProgress | null {
  const target = storage()
  if (!target) return null
  try {
    const value: unknown = JSON.parse(target.getItem(DELIVERY_KEY) || 'null')
    if (!validDeliveryProgress(value) || value.actorId !== actorId ||
        value.workItemId !== workItemId || value.workRunId !== workRunId ||
        value.workVersionId !== workVersionId) {
      target.removeItem(DELIVERY_KEY)
      return null
    }
    return value
  } catch {
    target.removeItem(DELIVERY_KEY)
    return null
  }
}

export function clearHostDeliveryProgress(workRunId?: string) {
  const target = storage()
  if (!target) return
  if (workRunId) {
    try {
      const current: unknown = JSON.parse(target.getItem(DELIVERY_KEY) || 'null')
      if (validDeliveryProgress(current) && current.workRunId !== workRunId) return
    } catch { /* Invalid entries are safe to discard. */ }
  }
  target.removeItem(DELIVERY_KEY)
}

export async function readHostGeneration(actorId: string, workItemId: string): Promise<HostGeneration> {
  await verifyActor(actorId)
  const value = await api<unknown>(`/work-items/${encodeURIComponent(workItemId)}/generation`, {
    headers: { 'X-Expected-Actor': actorId },
  })
  const result = parseHostGeneration(value)
  if (result.work_item_id !== workItemId) throw new ApiError('response_unreadable', 0)
  return result
}

export async function downloadHostDocx(options: {
  actorId: string
  workItemId: string
  workRunId: string
  workVersionId: string
  contentSha256: string
}): Promise<Blob> {
  await verifyActor(options.actorId)
  const query = new URLSearchParams({ work_run_id: options.workRunId })
  const response = await fetch(
    `/api/work-items/${encodeURIComponent(options.workItemId)}/generation/download?${query}`,
    {
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'X-Expected-Actor': options.actorId },
    },
  )
  if (!response.ok) {
    if (response.status === 401) await verifyActor(options.actorId)
    return deliveryError(response)
  }
  if (response.headers.get('x-work-version-id') !== options.workVersionId ||
      response.headers.get('x-content-sha256') !== options.contentSha256 ||
      !response.headers.get('content-type')?.toLowerCase().startsWith(
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      )) {
    throw new ApiError('response_unreadable', 0)
  }
  const blob = await response.blob()
  if (!blob.size) throw new ApiError('response_unreadable', 0)
  await verifyActor(options.actorId)
  return blob
}

export async function recordHostBehavior(options: {
  actorId: string
  workItemId: string
  workVersionId: string
  eventType: 'copy' | 'download'
}): Promise<void> {
  await verifyActor(options.actorId)
  await api(`/work-items/${encodeURIComponent(options.workItemId)}/generation/behavior`, {
    method: 'POST',
    headers: { 'X-Expected-Actor': options.actorId },
    body: JSON.stringify({
      event_type: options.eventType,
      source_version_id: options.workVersionId,
    }),
  })
}

export async function dispatchHostGeneration(pending: PendingHostGeneration): Promise<HostGeneration> {
  await verifyActor(pending.actorId)
  retainPendingHostGeneration(pending)
  try {
    const endpoint = pending.retryWorkRunId ? 'generation/retry' : 'generate-full'
    const value = await api<unknown>(`/work-items/${encodeURIComponent(pending.workItemId)}/${endpoint}`, {
      method: 'POST',
      headers: { 'X-Expected-Actor': pending.actorId },
      body: pending.body,
    })
    const result = parseHostGeneration(value)
    if (result.work_item_id !== pending.workItemId || result.client_request_id !== pending.clientRequestId) {
      throw new ApiError('response_unreadable', 0)
    }
    await verifyActor(pending.actorId)
    // A completed document keeps the executor identity until resumable
    // delivery is complete. Technical failures and cancellations are terminal.
    if (!['queued', 'running', 'completed'].includes(result.status)) {
      clearPendingHostGeneration(pending.clientRequestId)
    }
    return result
  } catch (error) {
    if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
      clearPendingHostGeneration(pending.clientRequestId)
    }
    throw error
  }
}

export async function cancelHostGeneration(
  pending: PendingHostGeneration,
  workRunId: string,
): Promise<HostGeneration> {
  await verifyActor(pending.actorId)
  const value = await api<unknown>(
    `/work-items/${encodeURIComponent(pending.workItemId)}/generation/cancel`,
    {
      method: 'POST',
      headers: { 'X-Expected-Actor': pending.actorId },
      body: JSON.stringify({
        work_run_id: workRunId,
        client_request_id: pending.clientRequestId,
      }),
    },
  )
  const result = parseHostGeneration(value)
  if (result.work_item_id !== pending.workItemId || result.work_run_id !== workRunId ||
      result.client_request_id !== pending.clientRequestId) {
    throw new ApiError('response_unreadable', 0)
  }
  await verifyActor(pending.actorId)
  if (!['queued', 'running'].includes(result.status)) {
    clearPendingHostGeneration(pending.clientRequestId)
  }
  return result
}

function parseSseFrame(frame: string): { event: string; data: unknown } | null {
  let event = 'message'
  const data: string[] = []
  for (const line of frame.split(/\r?\n/)) {
    if (!line || line.startsWith(':')) continue
    const separator = line.indexOf(':')
    const field = separator < 0 ? line : line.slice(0, separator)
    const value = separator < 0 ? '' : line.slice(separator + 1).replace(/^ /, '')
    if (field === 'event') event = value
    if (field === 'data') data.push(value)
  }
  if (!data.length) return null
  try { return { event, data: JSON.parse(data.join('\n')) } }
  catch { throw new ApiError('response_unreadable', 0) }
}

function takeSseFrame(buffer: string): [string | null, string] {
  const lf = buffer.indexOf('\n\n')
  const crlf = buffer.indexOf('\r\n\r\n')
  const index = lf < 0 ? crlf : crlf < 0 ? lf : Math.min(lf, crlf)
  if (index < 0) return [null, buffer]
  const width = buffer.startsWith('\r\n\r\n', index) ? 4 : 2
  return [buffer.slice(0, index), buffer.slice(index + width)]
}

function integer(value: unknown): number | null {
  return Number.isInteger(value) && (value as number) >= 0 ? value as number : null
}

function parseDeliveryMeta(value: unknown): HostDeliveryMeta {
  const item = record(value)
  const offset = integer(item?.offset)
  const total = integer(item?.total_chars)
  if (!item || typeof item.work_run_id !== 'string' || typeof item.work_version_id !== 'string' ||
      !Number.isInteger(item.version_no) || (item.version_no as number) < 1 ||
      offset === null || total === null || offset > total ||
      typeof item.content_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(item.content_sha256)) {
    throw new ApiError('response_unreadable', 0)
  }
  return {
    work_run_id: item.work_run_id,
    work_version_id: item.work_version_id,
    version_no: item.version_no as number,
    offset,
    total_chars: total,
    content_sha256: item.content_sha256,
  }
}

async function deliveryError(response: Response): Promise<never> {
  let code = 'response_unreadable'
  try {
    const body: unknown = await response.json()
    const item = record(body)
    if (typeof item?.code === 'string') code = item.code
  } catch { /* Keep the safe unreadable-response category. */ }
  throw new ApiError(code, response.status)
}

export async function streamApprovedHostVersion(options: {
  actorId: string
  workItemId: string
  workRunId: string
  workVersionId: string
  offset: number
  signal: AbortSignal
  onStart: (meta: HostDeliveryMeta) => void
  onChunk: (text: string, offset: number) => void
}): Promise<HostDeliveryMeta> {
  await verifyActor(options.actorId)
  let response: Response
  try {
    const query = new URLSearchParams({
      work_run_id: options.workRunId,
      offset: String(options.offset),
    })
    response = await fetch(
      `/api/work-items/${encodeURIComponent(options.workItemId)}/generation/delivery?${query}`,
      {
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Accept': 'text/event-stream', 'X-Expected-Actor': options.actorId },
        signal: options.signal,
      },
    )
  } catch (error) {
    if (options.signal.aborted) throw error
    throw new ApiError('storage_unavailable', 0)
  }
  if (!response.ok) {
    if (response.status === 401) await verifyActor(options.actorId)
    return deliveryError(response)
  }
  if (!response.body || !response.headers.get('content-type')?.toLowerCase().startsWith('text/event-stream')) {
    throw new ApiError('response_unreadable', 0)
  }

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let started: HostDeliveryMeta | null = null
  let completed: HostDeliveryMeta | null = null
  let cursor = options.offset
  try {
    while (true) {
      const read = await reader.read()
      buffer += decoder.decode(read.value, { stream: !read.done })
      while (true) {
        const [frame, rest] = takeSseFrame(buffer)
        if (frame === null) break
        buffer = rest
        const parsed = parseSseFrame(frame)
        if (!parsed) continue
        if (parsed.event === 'version') {
          if (started) throw new ApiError('response_unreadable', 0)
          started = parseDeliveryMeta(parsed.data)
          if (started.work_run_id !== options.workRunId ||
              started.work_version_id !== options.workVersionId || started.offset !== cursor) {
            throw new ApiError('response_unreadable', 0)
          }
          options.onStart(started)
          continue
        }
        if (parsed.event === 'chunk') {
          const item = record(parsed.data)
          const offset = integer(item?.offset)
          if (!started || typeof item?.text !== 'string' || !item.text || offset === null ||
              offset !== cursor + Array.from(item.text).length || offset > started.total_chars) {
            throw new ApiError('response_unreadable', 0)
          }
          cursor = offset
          options.onChunk(item.text, cursor)
          continue
        }
        if (parsed.event === 'complete') {
          completed = parseDeliveryMeta(parsed.data)
          if (!started || completed.work_run_id !== started.work_run_id ||
              completed.work_version_id !== started.work_version_id ||
              completed.version_no !== started.version_no || completed.total_chars !== started.total_chars ||
              completed.content_sha256 !== started.content_sha256 ||
              completed.offset !== cursor || completed.offset !== completed.total_chars) {
            throw new ApiError('response_unreadable', 0)
          }
          continue
        }
        throw new ApiError('response_unreadable', 0)
      }
      if (read.done) break
    }
  } finally {
    reader.releaseLock()
  }
  if (!completed || buffer.trim()) throw new ApiError('response_unreadable', 0)
  await verifyActor(options.actorId)
  return completed
}
