'use client'

import scenario from '@/public/demo/scenario.json'
import { EXAMPLE_ACTIVITY } from '@/lib/product-preview-api'

import {
  useRef,
  useEffect,
  useLayoutEffect,
  useCallback,
  forwardRef,
  useImperativeHandle,
  useMemo,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { useRouter } from 'next/navigation'
import {
  ArrowUp,
  Square,
  Check,
  Paperclip,
  X,
  FileText,
  File,
  PenTool,
  Smile,
  RefreshCw,
  CornerDownRight,
  FolderOpen,
  AlertTriangle,
} from 'lucide-react'
import {
  LEADER_ROLES,
  MOCK_EXAMPLE_ACTIVITIES,
  WORKSPACE_PRODUCTS,
  type DraftTone,
} from './data'
import { HostVersionBookmarks } from './host-version-bookmarks'
import { HostDraftPanel } from './host-draft-panel'
import { ExampleDraftModal } from './activity-form'
import type { ActivityFormData } from './activity-form-types'
import { isActivityDeleted } from './activity-store'
import { ApiError, formForUi, useApiSnapshot, type ApiActivity } from '@/lib/activity-api'
import { hostMeaningfulAdditionRanges } from '@/lib/host-version-diff'
import {
  cancelHostGeneration,
  claimHostExecutor,
  clearHostDeliveryProgress,
  clearPendingHostGeneration,
  dispatchHostGeneration,
  downloadHostDocx,
  hostConversationInitialVersions,
  hostConversationVersionsForTurn,
  hostPendingDisposition,
  makePendingHostGeneration,
  makePendingHostRetry,
  readHostDeliveryProgress,
  readHostConversation,
  readHostConversationAttachmentPreview,
  readHostGeneration,
  readPendingHostGeneration,
  releaseHostExecutor,
  recordHostBehavior,
  retainHostDeliveryProgress,
  streamApprovedHostVersion,
  submitHostMessage,
  type HostConversationAttachment,
  type HostConversationTurn,
  type HostConversationVersion,
  touchHostExecutor,
  type HostGeneration,
  type HostPrep,
  type PendingHostGeneration,
} from '@/lib/host-generation'
import {
  restoreHostComposerDraft,
  writeHostComposerDraft,
  type HostComposerDraftAttachment,
} from '@/lib/host-composer-session'
import { makeEmptyPrep, type PrepState, type SampleValue, type WorkspaceAttachment } from './workspace-session-store'

export type { SampleValue } from './workspace-session-store'
import type { SelectionAnchor } from './draft-evidence-types'
import { createLocalSampleUploadRef, truncateQuote } from './draft-evidence-utils'
import { isValidSampleValue } from './govwriter-generation-request'
import { resolveHistoryDraftSelection } from './exemplar-registry'
import { Num } from './num'
import { cn } from '@/lib/utils'
import styles from './workspace-representative.module.css'
import {
  isFileReadBlocking,
  isFileReadFailed,
  isFileReadReady,
  isPrepLocalSampleUploadBlocking,
  startMockFileReadLifecycle,
  type FileReadLifecyclePhase,
} from './file-read-lifecycle'
import { FileReadBlockingHint, FileReadChip } from './file-read-lifecycle-ui'
import { DialogButton, StandardDialog } from './standard-dialog'
import { DuplicateFileDialog } from './duplicate-file-dialog'
import { fileContentSha256 } from '@/lib/file-identity'
// ─── Attachment type (re-exported from session store) ──────────
export type Attachment = WorkspaceAttachment

/** Real Activity presentation reuses the merged picker and preparation cards.
 * It never opens the historical browser conversation ledger or starts a mock.
 */
export function HttpWorkspace({ activity }: { activity: ApiActivity | null }) {
  if (!activity) return <WorkspaceWelcome />
  return <RealActivityWorkspace key={activity.activity_id} activity={activity} />
}

function emptyHostGeneration(workItemId: string): HostGeneration {
  return {
    work_item_id: workItemId,
    status: 'idle',
    work_run_id: null,
    client_request_id: null,
    prep: null,
    current_task_preparation: null,
    current_work_version: null,
    assistant_response: null,
    work_version: null,
    gate: null,
    candidate_text: null,
    error_code: null,
    stage: null,
  }
}

export function ProductPreviewWorkspace({ activity }: { activity: ApiActivity | null }) {
  return activity ? <PreviewActivity key={activity.activity_id} activity={activity} /> : <WorkspaceWelcome />
}

function PreviewActivity({ activity }: { activity: ApiActivity }) {
  const router = useRouter()
  const [initial] = useState(() => activity.activity_id === EXAMPLE_ACTIVITY
    && new URLSearchParams(window.location.search).get('pick') !== '1')
  const [tone, setTone] = useState<DraftTone | null>(initial ? 'host' : null)
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [seed, setSeed] = useState('')
  const [prep, setPrep] = useState<Record<DraftTone, PrepState>>(() => ({
    host: {...makeEmptyPrep(), customRole: '上海科技银行科技金融部副总经理', customName: '顾宁远'},
    speech: {...makeEmptyPrep(), customRole: '上海科技银行党委委员、副行长', customName: '周嘉言', duration: '8'},
    news: {...makeEmptyPrep(), wordCount: '550', series: 'no'},
  }))
  const example = activity.activity_id === EXAMPLE_ACTIVITY
  const displayTone = tone ?? 'host'
  const kind = TONE_LABEL[displayTone]
  const versions = useMemo<HostConversationVersion[]>(() => {
    if (!example || !tone) return []
    return scenario.drafts[tone].map((text, index) => ({
      work_run_id: `example-turn-${index+1}`,
      work_version_id: `example-${tone}-${index+1}`,
      version_no:index+1,
      content_sha256:'',
      text,
      // The offline display never supplies a runtime task or a generated version.
      task_preparation: null as unknown as HostConversationVersion['task_preparation'],
      draft_presentation: tone==='host' && index===1 ? scenario.presentation as HostConversationVersion['draft_presentation'] : null,
    }))
  }, [example,tone])
  const turns = useMemo<HostConversationTurn[]>(() => example && tone==='host' ? [{
    work_run_id:'example-turn-2', operation_kind:'revise_full', status:'idle',
    message:{message_id:'example-correction',body:scenario.change,attachments:[{
      raw_asset_id:'attendance-update',filename:'嘉宾职务更正确认.txt',extension:'txt',
      uploaded_at:'2026-06-12T08:45:00+08:00',preview_expires_at:null,preview_available:true,
    }]},
    assistant_response:null,work_version_id:'example-host-2',version_no:2,
  }] : [], [example,tone])
  const generation = useMemo(() => emptyHostGeneration(`preview-${activity.activity_id}-${displayTone}`),
    [activity.activity_id,displayTone])
  if (!tone) return <DraftTypePicker activityId={activity.activity_id} activityForm={formForUi(activity)}
    realActivity={activity} preview
    onConfirm={(selected, value) => {
      if (!example) { setNotice('准备项已保留在本页。可打开示例活动查看预置稿件。'); return }
      setTone(selected)
      setSeed(value)
      setNotice('')
      router.replace(`/workspace?activity=${encodeURIComponent(activity.activity_id)}`)
    }}
    previewNotice={notice}
    prepFor={kind => prep[kind]}
    onPrepChange={(kind, patch) => setPrep(current => ({ ...current, [kind]:{...current[kind],...patch} }))} />

  return <HostGenerationWorkspace
    actorId="" activity={activity} generation={generation} documentGeneration={null}
    conversationTurns={turns} conversationVersions={versions} pendingTurn={null}
    composerMessage={message} composerAttachments={[]} composerNotice={notice}
    followupSending={false} prep={null} loading={false} running={false} canStop={false} cancelling={false}
    deliveryText={null} deliveryDone={true} deliveryError="" error="" otherWindow={false}
    onRetryUnknown={() => {}} onRetryFailure={() => {}} onStop={() => {}}
    onComposerMessage={setMessage}
    onComposerAttach={() => setNotice('示例会话可查看已附材料。请在活动信息中上传本地材料。')}
    onComposerFiles={() => setNotice('请在活动信息中上传本地材料。')}
    onComposerRemove={() => {}}
    onComposerSend={() => setNotice('修改要求已留在输入框，可通过版本书签查看示例改稿。')}
    onRetryDelivery={() => {}}
    onBack={() => {setTone(null);setNotice('');router.replace(`/workspace?activity=${encodeURIComponent(activity.activity_id)}&pick=1`)}}
    preview={{label:kind,seed,onNotice:setNotice}}
  />
}

function completedHostGenerationFromCurrent(
  workItemId: string,
  generation: HostGeneration,
): HostGeneration | null {
  const current = generation.current_work_version
  const task = generation.current_task_preparation
  if (!current || !task) return null
  return {
    ...emptyHostGeneration(workItemId),
    status: 'completed',
    work_run_id: current.work_run_id,
    prep: task.host_prep,
    current_task_preparation: task,
    current_work_version: current,
    work_version: {
      work_version_id: current.work_version_id,
      version_no: current.version_no,
      content_sha256: current.content_sha256,
    },
    stage: 'complete',
  }
}

function hostConfirmation(prep: HostPrep | null) {
  if (!prep) return '已确认主持人信息，开始写稿。'
  const role = prep.role.trim()
  const customRole = prep.customRole.trim()
  const customName = prep.customName.trim()
  const person = role || (customRole && customName ? `${customRole}（${customName}）` : customName || customRole)
  return person ? `确认，主持人为${person}，开始写稿。` : '已确认主持人信息，开始写稿。'
}

type PendingHostConversationTurn = {
  clientRequestId: string
  workRunId: string | null
  body: string
  attachments: string[]
}

function RealActivityWorkspace({ activity }: { activity: ApiActivity }) {
  const actorId = useApiSnapshot().actor?.certificate_id ?? ''
  const hostItemId = activity.work_items.find((item) => item.product_code === 'govwriter_host')?.work_item_id ?? ''
  const [prep, setPrep] = useState<PrepState>(() => makeEmptyPrep())
  const [generation, setGeneration] = useState<HostGeneration>(() => emptyHostGeneration(hostItemId))
  const [completedGeneration, setCompletedGeneration] = useState<HostGeneration | null>(null)
  const [conversationTurns, setConversationTurns] = useState<HostConversationTurn[]>([])
  const [conversationVersions, setConversationVersions] = useState<HostConversationVersion[]>([])
  const [hostMessage, setHostMessage] = useState('')
  const [hostAttachments, setHostAttachments] = useState<Attachment[]>([])
  const [hostAttachmentNotice, setHostAttachmentNotice] = useState('')
  const [showHostDuplicateModal, setShowHostDuplicateModal] = useState(false)
  const [followupSending, setFollowupSending] = useState(false)
  const [pendingTurn, setPendingTurn] = useState<PendingHostConversationTurn | null>(null)
  const [view, setView] = useState<'picker' | 'host'>('picker')
  const [loading, setLoading] = useState(true)
  const [dispatching, setDispatching] = useState(false)
  const [cancelling, setCancelling] = useState(false)
  const [error, setError] = useState('')
  const [otherWindow, setOtherWindow] = useState(false)
  const [ownsExecution, setOwnsExecution] = useState(false)
  const [deliveryText, setDeliveryText] = useState<string | null>(null)
  const [deliveryDone, setDeliveryDone] = useState(false)
  const [deliveryError, setDeliveryError] = useState('')
  const [deliveryAttempt, setDeliveryAttempt] = useState(0)
  const pendingRef = useRef<PendingHostGeneration | null>(null)
  const sequenceRef = useRef(0)
  const deliveredRunRef = useRef<string | null>(null)
  const deliveryAbortRef = useRef<AbortController | null>(null)
  const followupRequestRef = useRef<{ clientRequestId: string; prep: HostPrep } | null>(null)
  const hostFileInputRef = useRef<HTMLInputElement>(null)
  const hostAttachmentsRef = useRef<Attachment[]>([])
  const hostAttachmentHashesRef = useRef(new Map<string, string>())
  const pendingHostAttachmentHashesRef = useRef(new Set<string>())

  useEffect(() => {
    hostAttachmentsRef.current = hostAttachments
  }, [hostAttachments])

  useEffect(() => {
    document.title = view === 'host' ? '稿主任 · 主持稿' : '稿主任 · 工作台'
    return () => { document.title = '稿主任 · 工作台' }
  }, [view])

  const finishPending = useCallback((pending: PendingHostGeneration) => {
    clearPendingHostGeneration(pending.clientRequestId)
    releaseHostExecutor(hostItemId, pending.clientRequestId)
    if (pendingRef.current?.clientRequestId === pending.clientRequestId) pendingRef.current = null
    setOwnsExecution(false)
  }, [hostItemId])

  const readCurrent = useCallback(async () => {
    if (!actorId || !hostItemId) return emptyHostGeneration(hostItemId)
    const result = await readHostGeneration(actorId, hostItemId)
    const pending = pendingRef.current
    const disposition = hostPendingDisposition(result, pending)
    const active = result.status === 'queued' || result.status === 'running'
    if (pending && disposition === 'matching-terminal') {
      releaseHostExecutor(hostItemId, pending.clientRequestId)
      setOwnsExecution(false)
      if (!(result.status === 'completed' && result.work_version)) finishPending(pending)
      setOtherWindow(false)
    } else if (pending && disposition === 'matching-active') {
      const owns = claimHostExecutor(hostItemId, pending.clientRequestId)
      setOwnsExecution(owns)
      setOtherWindow(!owns)
    } else if (pending && disposition === 'other-active') {
      finishPending(pending)
      setOtherWindow(true)
    } else if (!pending && active) {
      setOwnsExecution(false)
      setOtherWindow(true)
    } else if (!active) {
      setOwnsExecution(false)
      setOtherWindow(false)
    }
    if (pending && disposition === 'unresolved') {
      // Do not replace an in-flight local intent with an older terminal Run
      // during the short interval before the server has accepted this request.
      setError('上次确认请求尚未在服务端找到结果。请点击重新读取，以原请求继续确认。')
      setGeneration({
        ...emptyHostGeneration(hostItemId), status: 'queued',
        client_request_id: pending.clientRequestId, prep: pending.prep,
      })
      setView('host')
      return result
    }
    setError('')
    setGeneration(result)
    const completed = result.status === 'completed' && result.work_version
      ? result : completedHostGenerationFromCurrent(hostItemId, result)
    setCompletedGeneration(completed)
    if (result.status !== 'idle') setView('host')
    return result
  }, [actorId, finishPending, hostItemId])

  const runPending = useCallback(async (pending: PendingHostGeneration) => {
    if (!claimHostExecutor(hostItemId, pending.clientRequestId)) {
      setOtherWindow(true)
      setOwnsExecution(false)
      return await readCurrent()
    }
    pendingRef.current = pending
    setOwnsExecution(true)
    setView('host')
    setDispatching(true)
    setOtherWindow(false)
    setError('')
    try {
      const result = await dispatchHostGeneration(pending)
      setGeneration(result)
      if (result.status === 'completed' && result.work_version) setCompletedGeneration(result)
      if (['queued', 'running'].includes(result.status)) {
        pendingRef.current = pending
      } else if (result.status === 'completed' && result.work_version) {
        pendingRef.current = pending
        releaseHostExecutor(hostItemId, pending.clientRequestId)
        setOwnsExecution(false)
      } else {
        finishPending(pending)
      }
      return result
    } catch (reason) {
      if (reason instanceof ApiError && reason.code === 'work_item_active') {
        finishPending(pending)
        setOtherWindow(true)
        return await readCurrent()
      }
      try {
        const current = await readCurrent()
        if (current.client_request_id === pending.clientRequestId &&
            ['cancelled', 'failed', 'completed'].includes(current.status)) return current
      } catch { /* Preserve the original dispatch uncertainty below. */ }
      setError(reason instanceof Error ? reason.message : '生成请求暂时无法确认，请重试。')
      return null
    } finally {
      setDispatching(false)
    }
  }, [finishPending, hostItemId, readCurrent])

  useEffect(() => {
    const sequence = ++sequenceRef.current
    setLoading(true)
    setError('')
    setOtherWindow(false)
    setOwnsExecution(false)
    setCancelling(false)
    setDeliveryText(null)
    setDeliveryDone(false)
    setDeliveryError('')
    deliveredRunRef.current = null
    setGeneration(emptyHostGeneration(hostItemId))
    setCompletedGeneration(null)
    setConversationTurns([])
    setConversationVersions([])
    setHostMessage('')
    hostAttachmentsRef.current = []
    hostAttachmentHashesRef.current.clear()
    pendingHostAttachmentHashesRef.current.clear()
    setHostAttachments([])
    setHostAttachmentNotice('')
    setShowHostDuplicateModal(false)
    setPendingTurn(null)
    setFollowupSending(false)
    setView('picker')
    if (!actorId || !hostItemId) {
      setLoading(false)
      return
    }
    void (async () => {
      try {
        const composerDraft = await restoreHostComposerDraft(actorId, hostItemId)
        if (sequence !== sequenceRef.current) return
        setHostMessage(composerDraft.message)
        setHostAttachments(composerDraft.attachments)
        pendingRef.current = readPendingHostGeneration(actorId, hostItemId)
        const current = await readCurrent()
        if (sequence !== sequenceRef.current) return
        if (current.status !== 'idle') setView('host')
      } catch (reason) {
        if (sequence === sequenceRef.current) {
          setError(reason instanceof Error ? reason.message : '暂时无法读取生成状态。')
        }
      } finally {
        if (sequence === sequenceRef.current) setLoading(false)
      }
    })()
    return () => { sequenceRef.current++ }
  }, [actorId, hostItemId, readCurrent])

  const refreshConversation = useCallback(async () => {
    if (!actorId || !hostItemId) return
    const history = await readHostConversation(actorId, hostItemId)
    setConversationTurns(history.turns)
    setConversationVersions(history.versions)
  }, [actorId, hostItemId])

  useEffect(() => {
    if (!actorId || !hostItemId) return
    void refreshConversation().catch(() => {})
  }, [actorId, hostItemId, refreshConversation])

  useEffect(() => {
    if (!['queued', 'running'].includes(generation.status)) return
    const timer = window.setInterval(() => {
      const pending = pendingRef.current
      if (pending && ownsExecution && !touchHostExecutor(hostItemId, pending.clientRequestId)) {
        setOwnsExecution(false)
        setOtherWindow(true)
      }
      void readCurrent().catch((reason) => {
        setError(reason instanceof Error ? reason.message : '暂时无法读取生成状态。')
      })
    }, 1200)
    return () => window.clearInterval(timer)
  }, [generation.status, hostItemId, ownsExecution, readCurrent])

  useEffect(() => {
    const refresh = () => { void readCurrent().catch(() => {}) }
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [readCurrent])

  useEffect(() => {
    const release = () => {
      const pending = pendingRef.current
      if (pending) releaseHostExecutor(hostItemId, pending.clientRequestId)
    }
    window.addEventListener('pagehide', release)
    return () => {
      window.removeEventListener('pagehide', release)
      release()
    }
  }, [hostItemId])

  const deliveryGeneration = generation.work_version ? generation : completedGeneration

  useEffect(() => {
    const version = deliveryGeneration?.work_version
    const runId = deliveryGeneration?.work_run_id
    if (deliveryGeneration?.status !== 'completed' || !version || !runId) return
    if (deliveredRunRef.current === runId) return
    const progress = readHostDeliveryProgress(actorId, hostItemId, runId, version.work_version_id)

    deliveryAbortRef.current?.abort()
    const controller = new AbortController()
    deliveryAbortRef.current = controller
    let accumulated = progress?.accumulatedText ?? ''
    let offset = progress?.offset ?? 0
    setDeliveryText(accumulated)
    setDeliveryDone(false)
    setDeliveryError('')
    void streamApprovedHostVersion({
      actorId,
      workItemId: hostItemId,
      workRunId: runId,
      workVersionId: version.work_version_id,
      offset,
      signal: controller.signal,
      onStart: (meta) => {
        if (meta.version_no !== version.version_no || meta.content_sha256 !== version.content_sha256) {
          throw new ApiError('response_unreadable', 0)
        }
        retainHostDeliveryProgress({
          format: 1, actorId, workItemId: hostItemId,
          clientRequestId: deliveryGeneration.client_request_id ?? '',
          workRunId: runId, workVersionId: version.work_version_id,
          versionNo: version.version_no, accumulatedText: accumulated, offset,
        })
      },
      onChunk: (text, nextOffset) => {
        accumulated += text
        offset = nextOffset
        retainHostDeliveryProgress({
          format: 1, actorId, workItemId: hostItemId,
          clientRequestId: deliveryGeneration.client_request_id ?? '',
          workRunId: runId, workVersionId: version.work_version_id,
          versionNo: version.version_no, accumulatedText: accumulated, offset,
        })
        setDeliveryText(accumulated)
      },
    }).then(async (completed) => {
      if (completed.content_sha256 !== version.content_sha256 ||
          await sha256Hex(accumulated) !== version.content_sha256) {
        throw new ApiError('response_unreadable', 0)
      }
      clearHostDeliveryProgress(runId)
      deliveredRunRef.current = runId
      setDeliveryText(accumulated)
      setDeliveryDone(true)
      await refreshConversation()
      const currentPending = pendingRef.current
      if (currentPending?.clientRequestId === deliveryGeneration.client_request_id) finishPending(currentPending)
    }).catch((reason) => {
      if (controller.signal.aborted) return
      setDeliveryError(reason instanceof Error ? reason.message : '正式版本传输暂时中断。')
    })
    return () => controller.abort()
  }, [actorId, deliveryAttempt, deliveryGeneration?.client_request_id,
    deliveryGeneration?.gate?.status, deliveryGeneration?.status,
    deliveryGeneration?.work_run_id, deliveryGeneration?.work_version?.content_sha256,
    deliveryGeneration?.work_version?.version_no,
    deliveryGeneration?.work_version?.work_version_id, finishPending, hostItemId,
    refreshConversation])

  const startHost = useCallback(async () => {
    if (!actorId || !hostItemId || dispatching) return
    const request = makePendingHostGeneration(actorId, hostItemId, {
      role: prep.role,
      customRole: prep.customRole,
      customName: prep.customName,
    })
    setGeneration({ ...emptyHostGeneration(hostItemId), status: 'queued', client_request_id: request.clientRequestId, prep: request.prep })
    await runPending(request)
  }, [actorId, dispatching, hostItemId, prep, runPending])

  const stopHost = useCallback(async () => {
    const pending = pendingRef.current
    const runId = generation.work_run_id
    if (!pending || !runId || !ownsExecution || cancelling) return
    setCancelling(true)
    setError('')
    try {
      const result = await cancelHostGeneration(pending, runId)
      setGeneration(result)
      finishPending(pending)
      setOtherWindow(false)
    } catch (reason) {
      try { await readCurrent() }
      catch { setError(reason instanceof Error ? reason.message : '停止请求暂时无法确认，请重新读取。') }
    } finally {
      setCancelling(false)
    }
  }, [cancelling, finishPending, generation.work_run_id, ownsExecution, readCurrent])

  const recoverUnknown = useCallback(async () => {
    const pending = pendingRef.current ?? readPendingHostGeneration(actorId, hostItemId)
    setError('')
    try {
      const current = await readCurrent()
      if (pending && current.client_request_id !== pending.clientRequestId && !['queued', 'running'].includes(current.status)) {
        await runPending(pending)
      }
    } catch (reason) {
      if (pending) await runPending(pending)
      else setError(reason instanceof Error ? reason.message : '暂时无法读取生成状态。')
    }
  }, [actorId, hostItemId, readCurrent, runPending])

  const retryTechnicalFailure = useCallback(async () => {
    const retryPrep = generation.prep
    const failedRunId = generation.work_run_id
    if (!retryPrep || !failedRunId || !actorId || !hostItemId) return
    const request = makePendingHostRetry(
      actorId, hostItemId, retryPrep, failedRunId,
    )
    setGeneration({ ...emptyHostGeneration(hostItemId), status: 'queued', client_request_id: request.clientRequestId, prep: request.prep })
    await runPending(request)
  }, [actorId, generation.prep, generation.work_run_id, hostItemId, runPending])

  const persistHostComposer = useCallback((message: string, attachments: Attachment[]) => {
    writeHostComposerDraft(actorId, hostItemId, {
      message,
      attachments: attachments.filter((attachment): attachment is HostComposerDraftAttachment =>
        attachment.readPhase === 'ready' && Boolean(attachment._mockLocalFile),
      ),
    })
  }, [actorId, hostItemId])

  const changeHostMessage = useCallback((value: string) => {
    setHostMessage(value)
    persistHostComposer(value, hostAttachments)
  }, [hostAttachments, persistHostComposer])

  const addHostFiles = useCallback(async (files: File[]) => {
    const supported = files.filter((file) =>
      ['pdf', 'docx', 'txt'].includes(file.name.split('.').pop()?.toLowerCase() ?? ''),
    )
    const existingHashes = new Set(hostAttachmentHashesRef.current.values())
    for (const attachment of hostAttachmentsRef.current) {
      if (!attachment._mockLocalFile || hostAttachmentHashesRef.current.has(attachment.id)) continue
      const hash = await fileContentSha256(attachment._mockLocalFile)
      hostAttachmentHashesRef.current.set(attachment.id, hash)
      existingHashes.add(hash)
    }
    const uniqueFiles: { file: File; hash: string }[] = []
    let foundDuplicate = false
    for (const file of supported) {
      const hash = await fileContentSha256(file)
      if (existingHashes.has(hash) || pendingHostAttachmentHashesRef.current.has(hash)) {
        foundDuplicate = true
        continue
      }
      existingHashes.add(hash)
      pendingHostAttachmentHashesRef.current.add(hash)
      uniqueFiles.push({ file, hash })
    }
    const remaining = Math.max(0, 8 - hostAttachmentsRef.current.length)
    const selected = uniqueFiles.slice(0, remaining)
    const added: Attachment[] = selected.map(({ file }) => {
      const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
      return {
        id: crypto.randomUUID(), name: file.name,
        ext: extension.toUpperCase(), sizeBytes: file.size,
        readPhase: 'ready', _mockLocalFile: file,
      }
    })
    selected.forEach(({ hash }, index) => hostAttachmentHashesRef.current.set(added[index].id, hash))
    uniqueFiles.forEach(({ hash }) => pendingHostAttachmentHashesRef.current.delete(hash))
    const next = [...hostAttachmentsRef.current, ...added]
    hostAttachmentsRef.current = next
    setHostAttachments(next)
    persistHostComposer(hostMessage, next)
    if (foundDuplicate) setShowHostDuplicateModal(true)
    if (supported.length !== files.length) {
      setHostAttachmentNotice('附件暂支持 PDF、Word（DOCX）和 TXT，未支持的文件没有上传。')
    } else if (uniqueFiles.length > remaining) {
      setHostAttachmentNotice('一次最多保留 8 个附件，多出的文件没有上传。')
    } else {
      setHostAttachmentNotice('')
    }
  }, [hostMessage, persistHostComposer])

  const removeHostAttachment = useCallback((id: string) => {
    hostAttachmentHashesRef.current.delete(id)
    const next = hostAttachmentsRef.current.filter((item) => item.id !== id)
    hostAttachmentsRef.current = next
    setHostAttachments(next)
    persistHostComposer(hostMessage, next)
    setHostAttachmentNotice('')
  }, [hostMessage, persistHostComposer])

  const sendHostFollowup = useCallback(async () => {
    const ready = hostAttachments.filter((attachment) =>
      attachment.readPhase === 'ready' && attachment._mockLocalFile,
    )
    const body = hostMessage.trim()
    if ((!body && !ready.length) || followupSending || !generation.work_version && !completedGeneration?.work_version) return
    const clientRequestId = crypto.randomUUID()
    const currentPrep = completedGeneration?.prep ?? generation.prep
    if (!currentPrep) return
    const originalAttachments = hostAttachments
    setPendingTurn({
      clientRequestId,
      workRunId: null,
      body,
      attachments: ready.map((attachment) => attachment.name),
    })
    setHostMessage('')
    hostAttachmentsRef.current = []
    hostAttachmentHashesRef.current.clear()
    setHostAttachments([])
    setHostAttachmentNotice('')
    persistHostComposer('', [])
    setFollowupSending(true)
    setError('')
    followupRequestRef.current = { clientRequestId, prep: currentPrep }
    try {
      const result = await submitHostMessage({
        actorId, workItemId: hostItemId, clientRequestId, message: body,
        files: ready.map((attachment) => attachment._mockLocalFile!),
      })
      if (result.work_run_id) {
        setPendingTurn((current) => current?.clientRequestId === clientRequestId
          ? { ...current, workRunId: result.work_run_id }
          : current)
      }
      if (result.work_version || ['failed', 'cancelled'].includes(result.status)) {
        setGeneration(result)
      }
      if (result.status === 'completed' && result.work_version) {
        setCompletedGeneration(result)
        deliveredRunRef.current = null
        setDeliveryText(null)
        setDeliveryDone(false)
        setDeliveryError('')
      }
      await refreshConversation()
      setPendingTurn(null)
    } catch (reason) {
      setHostMessage(body)
      setHostAttachments(originalAttachments)
      hostAttachmentsRef.current = originalAttachments
      persistHostComposer(body, originalAttachments)
      setPendingTurn(null)
      if (reason instanceof ApiError && reason.code === 'host_attachment_duplicate') {
        setShowHostDuplicateModal(true)
        setError('')
      } else {
        setError(reason instanceof Error ? reason.message : '这条消息暂时没有发送成功。')
      }
    } finally {
      setFollowupSending(false)
      followupRequestRef.current = null
    }
  }, [actorId, completedGeneration, followupSending, generation.prep,
    generation.work_version, hostAttachments, hostItemId, hostMessage,
    persistHostComposer, refreshConversation])

  useEffect(() => {
    if (!followupSending) return
    const inspect = async () => {
      const pending = followupRequestRef.current
      if (!pending) return
      const current = await readHostGeneration(actorId, hostItemId)
      if (current.client_request_id !== pending.clientRequestId) return
      setGeneration(current)
      if (current.status === 'completed' && current.work_version) {
        setCompletedGeneration(current)
      }
      if (['queued', 'running'].includes(current.status)) {
        const lease: PendingHostGeneration = {
          format: 1, actorId, workItemId: hostItemId,
          clientRequestId: pending.clientRequestId, prep: pending.prep,
          retryWorkRunId: null, body: '',
        }
        pendingRef.current = lease
        const owns = claimHostExecutor(hostItemId, pending.clientRequestId)
        setOwnsExecution(owns)
        setOtherWindow(!owns)
      }
    }
    const timer = window.setInterval(() => { void inspect().catch(() => {}) }, 900)
    void inspect().catch(() => {})
    return () => window.clearInterval(timer)
  }, [actorId, followupSending, hostItemId])

  if (view === 'picker') {
    return <DraftTypePicker activityId={activity.activity_id} activityForm={formForUi(activity)}
      onConfirm={(tone) => { if (tone === 'host') void startHost() }}
      prepFor={(tone) => tone === 'host' ? prep : makeEmptyPrep()}
      onPrepChange={(tone, patch) => { if (tone === 'host') setPrep((current) => ({ ...current, ...patch })) }}
      realActivity={activity} />
  }

  return <><HostGenerationWorkspace
    actorId={actorId}
    activity={activity}
    generation={generation}
    documentGeneration={completedGeneration ?? (generation.work_version ? generation : null)}
    conversationTurns={conversationTurns}
    conversationVersions={conversationVersions}
    pendingTurn={pendingTurn}
    composerMessage={hostMessage}
    composerAttachments={hostAttachments}
    composerNotice={hostAttachmentNotice}
    followupSending={followupSending}
    prep={generation.current_task_preparation?.host_prep ?? generation.prep ??
      pendingRef.current?.prep ?? null}
    loading={loading}
    running={['queued', 'running'].includes(generation.status)}
    canStop={ownsExecution && Boolean(generation.work_run_id)}
    cancelling={cancelling}
    deliveryText={deliveryText}
    deliveryDone={deliveryDone}
    deliveryError={deliveryError}
    error={error}
    otherWindow={otherWindow}
    onRetryUnknown={() => { void recoverUnknown() }}
    onRetryFailure={() => { void retryTechnicalFailure() }}
    onStop={() => { void stopHost() }}
    onComposerMessage={changeHostMessage}
    onComposerAttach={() => hostFileInputRef.current?.click()}
    onComposerFiles={addHostFiles}
    onComposerRemove={removeHostAttachment}
    onComposerSend={() => { void sendHostFollowup() }}
    onRetryDelivery={() => setDeliveryAttempt((value) => value + 1)}
    onBack={() => setView('picker')}
  />
  <input ref={hostFileInputRef} type="file" multiple accept=".pdf,.docx,.txt"
    className="hidden" aria-hidden onChange={(event) => {
      void addHostFiles(Array.from(event.target.files ?? []))
      event.target.value = ''
    }} />
  {showHostDuplicateModal && <DuplicateFileDialog onClose={() => setShowHostDuplicateModal(false)} />}
  </>
}

function copyText(text: string) {
  return navigator.clipboard.writeText(text).catch(() => {
    const area = document.createElement('textarea')
    area.value = text
    document.body.appendChild(area)
    area.select()
    document.execCommand('copy')
    area.remove()
  })
}

function safeDownloadName(title: string, draftType: string, versionNo: number) {
  const cleanedTitle = title.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim()
  const cleanedType = draftType.replace(/[\\/:*?"<>|\u0000-\u001f]/g, '-').trim()
  return `${cleanedTitle || '未命名活动'}_${cleanedType || '稿件'}_v${versionNo}.docx`
}

async function sha256Hex(text: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function HostVersionCard({
  actorId,
  activity,
  workItemId,
  version,
  text,
  comparisonBaseText,
  baseVersionNo,
  onAskSelection,
  preview,
}: {
  actorId: string
  activity: ApiActivity
  workItemId: string
  version: HostConversationVersion
  text: string
  comparisonBaseText?: string
  baseVersionNo?: number
  onAskSelection: (anchor: SelectionAnchor) => void
  preview?: {label:string; onNotice:(value:string)=>void}

}) {
  const diffRanges = useMemo(() => comparisonBaseText === undefined
    ? []
    : hostMeaningfulAdditionRanges(comparisonBaseText, text), [comparisonBaseText, text])
  const handleCopy = async (cleanText: string) => {
    await copyText(cleanText)
    if (preview) return
    void recordHostBehavior({
      actorId, workItemId,
      workVersionId: version.work_version_id, eventType: 'copy',
    }).catch(() => {})
  }
  const handleDownload = (cleanText: string) => {
    if (preview) {
      if (cleanText !== text) {
        preview.onNotice('局部编辑保留在本页。请复制调整后的正文，Word 样例保留原版。')
        return
      }
      const id = version.work_version_id.replace(/^example-/, '')
      const draft = id.startsWith('host-') ? `host-v${version.version_no}` : id.split('-')[0]
      const link = document.createElement('a')
      link.href = `/demo/${draft}.docx`
      link.download = `${preview.label}-样例-v${version.version_no}.docx`
      link.click()
      return
    }
    void downloadHostDocx({
      actorId, workItemId,
      workRunId: version.work_run_id,
      workVersionId: version.work_version_id,
      contentSha256: version.content_sha256,
    }).then((blob) => {
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = safeDownloadName(activity.form.title, '主持稿', version.version_no)
      link.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      void recordHostBehavior({
        actorId, workItemId,
        workVersionId: version.work_version_id, eventType: 'download',
      }).catch(() => {})
    }).catch(() => {})
  }
  const resolveSelectionEvidence = useCallback((anchor: SelectionAnchor) => {
    const { startOffset, endOffset } = anchor
    if (startOffset === null || endOffset === null) return null
    const ranges = version.draft_presentation?.evidence_ranges ?? []
    return ranges.find((range) =>
      startOffset >= range.start && endOffset <= range.end)?.evidence ?? null
  }, [version.draft_presentation])
  return <div className={styles.draftPanelMessage}>
    <AgentBlock representative>
      <HostDraftPanel
        draftLabel={preview?.label}
        versionNo={version.version_no}
        baseVersionNo={baseVersionNo}
        text={text}
        diffRanges={diffRanges}
        annotations={version.draft_presentation?.annotations ?? []}
        workVersionId={version.work_version_id}
        onCopy={handleCopy}
        onDownload={handleDownload}
        onAskSelection={onAskSelection}
        resolveSelectionEvidence={resolveSelectionEvidence}
        onAnnotationCommit={() => { /* Local UI projection until the Host API persists confirmations. */ }}
      />
      <p className={styles.wordCount}>约 <Num className={styles.wordCountNumber}>{text.replace(/\s/g, '').length}</Num> 字</p>
    </AgentBlock>
  </div>
}

function HostStreamingVersionCard({ text }: { text: string }) {
  return <AgentBlock representative>
    <div className={styles.draft} data-streaming-response="">
      <div className={styles.generationStatus} role="status">正在整理成稿</div>
      <div className={styles.draftBody}>
        <p className={cn(styles.draftParagraph, styles.generationParagraph)}>
          {text}<span className={styles.generationCaret} aria-hidden />
        </p>
      </div>
    </div>
  </AgentBlock>
}

function GenerationStageStatus({ text }: { text: string }) {
  const [displayed, setDisplayed] = useState(text)
  const [phase, setPhase] = useState<'steady' | 'exit' | 'enter'>('steady')

  useEffect(() => {
    if (text === displayed) return
    setPhase('exit')
    const swapTimer = window.setTimeout(() => {
      setDisplayed(text)
      setPhase('enter')
    }, 120)
    return () => window.clearTimeout(swapTimer)
  }, [displayed, text])

  return <span className={cn(
    styles.generationStageText,
    phase === 'exit' && styles.generationStageExit,
    phase === 'enter' && styles.generationStageEnter,
  )} onAnimationEnd={() => {
    if (phase === 'enter') setPhase('steady')
  }}>{displayed}</span>
}

function HostGenerationWorkspace({
  actorId,
  activity,
  generation,
  documentGeneration,
  conversationTurns,
  conversationVersions,
  pendingTurn,
  composerMessage,
  composerAttachments,
  composerNotice,
  followupSending,
  prep,
  loading,
  running,
  canStop,
  cancelling,
  deliveryText,
  deliveryDone,
  deliveryError,
  error,
  otherWindow,
  onRetryUnknown,
  onRetryFailure,
  onStop,
  onComposerMessage,
  onComposerAttach,
  onComposerFiles,
  onComposerRemove,
  onComposerSend,
  onRetryDelivery,
  onBack,
  preview,
}: {
  actorId: string
  activity: ApiActivity
  generation: HostGeneration
  documentGeneration: HostGeneration | null
  conversationTurns: HostConversationTurn[]
  conversationVersions: HostConversationVersion[]
  pendingTurn: PendingHostConversationTurn | null
  composerMessage: string
  composerAttachments: Attachment[]
  composerNotice: string
  followupSending: boolean
  prep: HostPrep | null
  loading: boolean
  running: boolean
  canStop: boolean
  cancelling: boolean
  deliveryText: string | null
  deliveryDone: boolean
  deliveryError: string
  error: string
  otherWindow: boolean
  onRetryUnknown: () => void
  onRetryFailure: () => void
  onStop: () => void
  onComposerMessage: (value: string) => void
  onComposerAttach: () => void
  onComposerFiles: (files: File[]) => void
  onComposerRemove: (id: string) => void
  onComposerSend: () => void
  onRetryDelivery: () => void
  onBack: () => void
  preview?: {label:string; seed:string; onNotice:(value:string)=>void}
}) {
  const blocked = generation.gate?.status === 'BLOCK' && !generation.work_version
  const technicalFailure = generation.status === 'failed' && !blocked
  const cancelled = generation.status === 'cancelled'
  const deliverable = documentGeneration?.status === 'completed' && Boolean(documentGeneration.work_version)
  const stageText = loading && !running ? '正在读取本次任务状态' : cancelling ? '正在停止本次生成' : followupSending && !running
    ? '正在识别本次修改要求' : ({
    preparing: '正在梳理活动事实与领导称谓',
    writing: '正在按议程组织主持词衔接',
    reviewing: '正在核对礼宾分寸与主持人表述边界',
    refining: '正在针对检查结果修正具体段落',
    complete: '正在整理通过检查的正式稿',
  } as const)[generation.stage ?? 'preparing']
  const showWorking = loading || running || followupSending
  const currentVersionId = documentGeneration?.work_version?.work_version_id ?? null
  const pendingWorkRunId = pendingTurn?.workRunId ?? null
  const mainComposerRef = useRef<ComposerHandle>(null)
  const [composerQuote, setComposerQuote] = useState<SelectionAnchor | null>(null)
  const askSunziFromDraft = useCallback((anchor: SelectionAnchor) => {
    setComposerQuote(anchor)
    window.requestAnimationFrame(() => mainComposerRef.current?.focus())
  }, [])
  const initialVersions = hostConversationInitialVersions(
    conversationTurns,
    conversationVersions,
    pendingWorkRunId,
  )
  const renderVersion = (version: HostConversationVersion) => {
    const isCurrent = version.work_version_id === currentVersionId
    if (isCurrent && deliverable && !deliveryDone) {
      return <HostStreamingVersionCard text={deliveryText ?? ''} />
    }
    const baseVersionId = version.draft_presentation?.base_work_version_id
    const baseVersion = baseVersionId
      ? conversationVersions.find((candidate) => candidate.work_version_id === baseVersionId)
      : undefined
    return <HostVersionCard
      actorId={actorId}
      activity={activity}
      workItemId={generation.work_item_id}
      version={version}
      text={isCurrent && deliveryText !== null ? deliveryText : version.text}
      comparisonBaseText={baseVersion?.text}
      baseVersionNo={baseVersion?.version_no}
      onAskSelection={askSunziFromDraft}
      preview={preview}
    />
  }
  const currentVersionFallback = deliverable && documentGeneration?.work_version &&
    !conversationVersions.some((version) => version.work_version_id === currentVersionId)
    ? {
        work_run_id: documentGeneration.work_run_id!,
        ...documentGeneration.work_version,
        text: deliveryText ?? '',
        task_preparation: documentGeneration.current_task_preparation!,
        draft_presentation: null,
      } satisfies HostConversationVersion
    : null
  const pendingTurnRepresentedByServer = Boolean(pendingWorkRunId &&
    conversationTurns.some((turn) => turn.work_run_id === pendingWorkRunId))
  const pendingVersions = pendingWorkRunId
    ? conversationVersions.filter((version) =>
        version.work_run_id === pendingWorkRunId &&
        !conversationTurns.some((turn) => turn.work_run_id === pendingWorkRunId),
      )
    : []
  const fallbackTurn = currentVersionFallback
    ? conversationTurns.find((turn) => turn.work_run_id === currentVersionFallback.work_run_id)
    : null
  const fallbackMatchesPending = Boolean(currentVersionFallback && pendingWorkRunId &&
    currentVersionFallback.work_run_id === pendingWorkRunId && !fallbackTurn)
  const unmatchedFallback = currentVersionFallback && !fallbackTurn && !fallbackMatchesPending
    ? currentVersionFallback
    : null
  const pendingHasRenderedDraft = Boolean(pendingWorkRunId && (
    pendingVersions.length > 0 || fallbackMatchesPending ||
    conversationTurns.some((turn) =>
      turn.work_run_id === pendingWorkRunId && (
        hostConversationVersionsForTurn(turn, conversationVersions).length > 0 ||
        currentVersionFallback?.work_run_id === turn.work_run_id
      ),
    )
  ))
  const conversationRef = useRef<HTMLDivElement>(null)
  const positionedActivityRef = useRef('')
  const positionedHistoryRef = useRef('')
  const wasFollowingRef = useRef(false)
  const previewRequestRef = useRef(0)
  const [attachmentPreview, setAttachmentPreview] = useState<{
    messageId: string
    attachment: HostConversationAttachment
    status: 'loading' | 'ready' | 'error'
    text: string
    error: string
  } | null>(null)

  const closeAttachmentPreview = useCallback(() => {
    previewRequestRef.current += 1
    setAttachmentPreview(null)
  }, [])

  const openAttachmentPreview = useCallback(async (
    messageId: string,
    attachment: HostConversationAttachment,
  ) => {
    const request = previewRequestRef.current + 1
    previewRequestRef.current = request
    setAttachmentPreview({
      messageId, attachment, status: 'loading', text: '', error: '',
    })
    if (preview) {
      const material = scenario.sources.find(source=>source.key===attachment.raw_asset_id)
      if (material) setAttachmentPreview({messageId,attachment,status:'ready',text:material.text,error:''})
      return
    }
    try {
      const result = await readHostConversationAttachmentPreview({
        actorId,
        workItemId: generation.work_item_id,
        messageId,
        rawAssetId: attachment.raw_asset_id,
      })
      if (previewRequestRef.current !== request) return
      setAttachmentPreview({
        messageId, attachment, status: 'ready', text: result.text, error: '',
      })
    } catch (cause) {
      if (previewRequestRef.current !== request) return
      setAttachmentPreview({
        messageId,
        attachment,
        status: 'error',
        text: '',
        error: cause instanceof ApiError
          ? cause.message
          : '附件预览暂时无法读取，请稍后重试。',
      })
    }
  }, [actorId, generation.work_item_id, preview])

  useEffect(() => {
    previewRequestRef.current += 1
    setAttachmentPreview(null)
    setComposerQuote(null)
  }, [activity.activity_id, generation.work_item_id])

  useLayoutEffect(() => {
    const initialPosition = positionedActivityRef.current !== activity.activity_id && !loading
    const historyPosition = [
      activity.activity_id,
      conversationTurns.length,
      conversationVersions.length,
      currentVersionId ?? '',
    ].join(':')
    const historyChanged = positionedHistoryRef.current !== historyPosition &&
      (conversationTurns.length > 0 || conversationVersions.length > 0 || Boolean(currentVersionId))
    const shouldFollow = showWorking || (deliverable && !deliveryDone)
    const justSettled = wasFollowingRef.current && !shouldFollow
    positionedHistoryRef.current = historyPosition
    wasFollowingRef.current = shouldFollow
    if (initialPosition) positionedActivityRef.current = activity.activity_id
    if (!initialPosition && !historyChanged && !shouldFollow && !justSettled) return

    const conversation = conversationRef.current
    if (conversation) conversation.scrollTop = conversation.scrollHeight
  }, [
    activity.activity_id,
    conversationTurns.length,
    conversationVersions.length,
    currentVersionId,
    deliverable,
    deliveryDone,
    deliveryError,
    deliveryText,
    error,
    generation.status,
    loading,
    pendingTurn,
    showWorking,
  ])

  return <div className={styles.workspace}>
    <div className={styles.header}>
      <div className={styles.breadcrumb}>
        <a href={`/activity/${encodeURIComponent(activity.activity_id)}/edit`} className={styles.activityName}>{activity.form.title}</a>
        <span className={styles.crumbSeparator}>/</span>
        <span className="text-[13px] font-medium">{preview?.label ?? '主持稿'}</span>
        {preview && <span className="text-[12px] text-ink-faint">模拟活动 · 示例稿</span>}
        {!running && <button type="button" onClick={onBack} className="ml-auto text-[12px] text-brand hover:underline">返回稿型选择</button>}
      </div>
    </div>
    <div className={styles.hostWorkspaceBody}>
      <div className={styles.hostConversationColumn}>
        <div ref={conversationRef} className={styles.conversation}>
          <div className={styles.conversationFrame}>
            <div className={styles.conversationSheet}>
              <div className={styles.conversationInner}>
                <div className={styles.turns}>
              <div className={styles.generationUserTurn}>
                <div className={styles.userMessage}>{preview ? preview.seed || '查看本场示例稿和会务更正' : hostConfirmation(prep)}</div>
              </div>
              {initialVersions.map((version) => <div key={version.work_version_id}>
                {renderVersion(version)}
              </div>)}
              {conversationTurns.map((turn) => <div key={turn.work_run_id} className={styles.hostConversationTurn}>
                <div className={styles.generationUserTurn}>
                  <div className={styles.userMessage}>
                    {turn.message.body || '请结合附件处理。'}
                    {turn.message.attachments.length > 0 && <div className={styles.hostMessageAttachments}>
                      {turn.message.attachments.map((attachment) => attachment.preview_available
                        ? <button
                            key={attachment.raw_asset_id}
                            type="button"
                            className={styles.hostMessageAttachmentLink}
                            onClick={() => void openAttachmentPreview(
                              turn.message.message_id, attachment,
                            )}
                            aria-pressed={
                              attachmentPreview?.attachment.raw_asset_id === attachment.raw_asset_id
                            }
                          >
                            <Paperclip aria-hidden />
                            <span>{attachment.filename}</span>
                          </button>
                        : <span
                            key={attachment.raw_asset_id}
                            className={styles.hostMessageAttachmentName}
                          >
                            <Paperclip aria-hidden />
                            <span>{attachment.filename}</span>
                          </span>)}
                    </div>}
                  </div>
                </div>
                {turn.assistant_response && ['question_answer', 'clarification'].includes(turn.assistant_response.response_kind) &&
                  <AgentBlock representative><div className={cn(styles.assistantMessage, styles.assistantReply)}>
                    {turn.assistant_response.body}
                  </div></AgentBlock>}
                {hostConversationVersionsForTurn(turn, conversationVersions)
                  .map((version) => <div key={version.work_version_id}>{renderVersion(version)}</div>)}
                {currentVersionFallback && turn.work_run_id === currentVersionFallback.work_run_id &&
                  renderVersion(currentVersionFallback)}
              </div>)}
              {pendingTurn && !pendingTurnRepresentedByServer && <div className={styles.generationUserTurn}>
                <div className={styles.userMessage}>
                  {pendingTurn.body || '请结合附件处理。'}
                  {pendingTurn.attachments.length > 0 && <div className={styles.hostMessageAttachments}>
                    {pendingTurn.attachments.map((name) => <span
                      key={name}
                      className={styles.hostMessageAttachmentName}
                    ><Paperclip aria-hidden /><span>{name}</span></span>)}
                  </div>}
                </div>
              </div>}
              {pendingVersions.map((version) => <div key={version.work_version_id}>
                {renderVersion(version)}
              </div>)}
              {fallbackMatchesPending && currentVersionFallback && renderVersion(currentVersionFallback)}
              {unmatchedFallback && renderVersion(unmatchedFallback)}
              {showWorking && !pendingHasRenderedDraft && <AgentBlock representative>
                <div className={cn(styles.assistantMessage, styles.generationThinking)} role="status" aria-live="polite">
                  <span className={styles.generationSpinner} aria-hidden />
                  <GenerationStageStatus text={stageText} />
                </div>
              </AgentBlock>}
              {otherWindow && running && <p className={styles.generationNotice}>另一窗口已开始本次主持稿生成，本页正在读取同一个 WorkRun。</p>}
              {blocked && <AgentBlock representative>
                <div className={cn(styles.assistantMessage, styles.generationFailed)}>
                  {generation.assistant_response?.body || '本轮主持稿未通过交付检查，未形成正式版本。'}
                </div>
              </AgentBlock>}
              {technicalFailure && <FailedStreamRetryRow onRetry={onRetryFailure} generation />}
              {cancelled && <InterruptedStreamRetryRow onRetry={onRetryFailure} generation />}
              {deliveryError && <div role="alert" className={cn(styles.generationNotice, styles.generationFailed)}>
                <span className={styles.generationNoticeText}>正式版本传输暂时中断，已保留已收到的内容。</span>
                <button type="button" onClick={onRetryDelivery} className={cn(styles.control, styles.generationRetry)}>重新连接</button>
              </div>}
              {error && <div role="alert" className={cn(styles.generationNotice, styles.generationFailed)}>
                <span className={styles.generationNoticeText}>{error}</span>
                <button type="button" onClick={onRetryUnknown} className={cn(styles.control, styles.generationRetry)}>重新读取</button>
              </div>}
                </div>
              </div>
            </div>
          </div>
        </div>
        <Composer
          ref={mainComposerRef}
          representative
          generation
          value={composerMessage}
          onChange={onComposerMessage}
          attachments={composerAttachments}
          attachmentNotice={composerNotice}
          onAttach={onComposerAttach}
          onFilesDropped={onComposerFiles}
          onRemoveAttachment={onComposerRemove}
          onSend={() => {
            setComposerQuote(null)
            onComposerSend()
          }}
          isStreaming={showWorking}
          inputDisabled={showWorking || (!preview && !documentGeneration?.work_version)}
          sendDisabled={showWorking || otherWindow || (!preview && !documentGeneration?.work_version)}
          disabledNotice={otherWindow ? '其他窗口正在撰写此稿件，请稍候' : ''}
          stopDisabled={!canStop || cancelling}
          onStop={onStop}
          quoteAnchor={composerQuote}
          onClearQuote={() => {
            setComposerQuote(null)
            window.getSelection()?.removeAllRanges()
          }}
        />
      </div>
      {!attachmentPreview && conversationVersions.length > 0 && <HostVersionBookmarks
        workItemId={generation.work_item_id}
        versions={conversationVersions}
        turns={conversationTurns}
      />}
      {attachmentPreview && <aside
        className={styles.attachmentPreview}
        aria-label={`附件预览：${attachmentPreview.attachment.filename}`}
      >
        <div className={styles.attachmentPreviewHeader}>
          <div className={styles.attachmentPreviewHeading}>
            <span>附件预览</span>
            <strong title={attachmentPreview.attachment.filename}>
              {attachmentPreview.attachment.filename}
            </strong>
          </div>
          <button
            type="button"
            className={cn(styles.control, styles.attachmentPreviewClose)}
            onClick={closeAttachmentPreview}
            aria-label="关闭附件预览"
          >
            <X aria-hidden />
          </button>
        </div>
        <div className={styles.attachmentPreviewBody}>
          {attachmentPreview.status === 'loading' && <div
            className={styles.attachmentPreviewStatus}
            role="status"
          >
            <span className={styles.generationSpinner} aria-hidden />
            正在读取解析文字
          </div>}
          {attachmentPreview.status === 'error' && <div
            className={styles.attachmentPreviewError}
            role="alert"
          >
            <p>{attachmentPreview.error}</p>
            <button
              type="button"
              className={cn(styles.control, styles.attachmentPreviewRetry)}
              onClick={() => void openAttachmentPreview(
                attachmentPreview.messageId,
                attachmentPreview.attachment,
              )}
            >重新读取</button>
          </div>}
          {attachmentPreview.status === 'ready' && <div
            className={styles.attachmentPreviewText}
          >{attachmentPreview.text}</div>}
        </div>
      </aside>}
    </div>
  </div>
}

/** IMPLEMENTATION_ONLY — retry affordance after mock stream interruption. */
function InterruptedStreamRetryRow({ onRetry, generation = false }: { onRetry: () => void; generation?: boolean }) {
  return (
    <div className="flex justify-end">
      <div className={generation ? styles.generationNotice : 'flex max-w-[60%] items-center justify-end gap-2 pr-1'}>
        <span className={generation ? styles.generationNoticeText : 'text-[12px] text-ink-faint'}>生成已中断，可点击重试</span>
        <button
          type="button"
          onClick={onRetry}
          aria-label="重试生成"
          className={generation ? cn(styles.control, styles.generationRetry) : 'flex size-6 shrink-0 items-center justify-center rounded-full text-ink-faint transition-colors hover:bg-paper-sink hover:text-ink-soft'}
        >
          {generation ? '重试' : <RefreshCw className="size-3.5" strokeWidth={2} aria-hidden />}
        </button>
      </div>
    </div>
  )
}

/** IMPLEMENTATION_ONLY — terminal generation failure notice. */
function FailedStreamRetryRow({ onRetry, generation = false }: { onRetry: () => void; generation?: boolean }) {
  return (
    <div className="flex justify-end">
      <div className={generation ? cn(styles.generationNotice, styles.generationFailed) : 'flex max-w-[60%] items-center justify-end gap-2 pr-1'}>
        <span className={generation ? styles.generationNoticeText : 'text-[12px] text-ink-faint'}>生成失败，请重试</span>
        <button
          type="button"
          onClick={onRetry}
          className={generation ? cn(styles.control, styles.generationRetry) : 'text-[12px] font-medium text-brand hover:underline'}
        >
          重试
        </button>
      </div>
    </div>
  )
}

function AgentBlock({ children, representative = false }: { children: React.ReactNode; representative?: boolean }) {
  if (representative) {
    return (
      <div>
        <div className={styles.agentLabel}>稿主任</div>
        {children}
      </div>
    )
  }
  return (
    <div>
      <div className="mb-3 flex items-center gap-2">
        <PenTool
          className="size-[15px] shrink-0 text-ink"
          strokeWidth={1.6}
          aria-hidden
        />
        <span className="text-[13px] tracking-[0.16em] text-ink-soft">稿主任</span>
        <span className="h-px flex-1 bg-hairline" aria-hidden />
      </div>
      {children}
    </div>
  )
}

// ─── In-flight streaming response (transient — not a Version yet) ──
function WorkspaceWelcome() {
  return (
    <div className={cn(styles.workspace, styles.journeyWelcomeShell)}>
      <div className={styles.journeyWelcome}>
        <div className={styles.journeyWelcomeComposition}>
          <div className={styles.journeyWelcomeCopy}>
            <h1><span>同事你好，我是稿主任</span><span>你的文稿写作助手。</span></h1>
            <p>稿主任可以根据你上传的活动信息，<br />准备主持稿、致辞稿和通讯稿。</p>
            <p>点击左侧<strong>「新建活动」</strong>开始写稿。</p>
          </div>
          <div className={styles.journeyWelcomeSpacer} aria-hidden />
        </div>
      </div>
    </div>
  )
}
// ─── Draft-type picker (新建活动提交后的「先写哪篇稿子」选择态) ──
// 仅记录当前选择（高亮），不触发任何确认 / 生成逻辑。
const DRAFT_PICK_OPTIONS = WORKSPACE_PRODUCTS

function DraftTypePicker({
  activityId,
  activityForm,
  onConfirm,
  prepFor,
  onPrepChange,
  realActivity,
  preview = false,
  previewNotice,
}: {
  activityId: string
  activityForm?: ActivityFormData | null
  onConfirm: (tone: DraftTone, seedText: string) => void
  prepFor: (tone: DraftTone) => PrepState
  onPrepChange: (tone: DraftTone, patch: Partial<PrepState>) => void
  realActivity?: ApiActivity
  preview?: boolean
  previewNotice?: string
}) {
  const [selected, setSelected] = useState<DraftTone | null>(null)
  useEffect(() => {
    setSelected(null)
  }, [activityId])

  return (
    <div className={styles.workspace}>
      <div className={styles.journeyPickerScroll}>
        <div className={styles.journeyPickerContent}>
          <h1>选择要开始的稿件类型</h1>
          <p className={styles.journeyPickerSubtitle}>{preview ? '选择稿型并填写准备项，可打开对应示例稿。' : '选一个稿型开始，之后随时可以切换或补充其它稿件'}</p>
          {activityForm?.title && (
            <p className={styles.journeyPickerActivity}>
              当前活动：{activityForm.title}
              {activityForm.event_time ? ` · ${activityForm.event_time.replace('T', ' ')}` : ''}
            </p>
          )}
          {realActivity && <a href={`/activity/${encodeURIComponent(activityId)}/edit`} className="text-[13px] text-brand hover:underline">修改活动信息</a>}
          <div className={styles.journeyPickerOptions} role="group" aria-label="稿型选择">
            {DRAFT_PICK_OPTIONS.map((opt) => (
              <button key={opt.id} type="button" onClick={() => setSelected(opt.id)}
                data-work-item-id={realActivity?.work_items.find((w) => w.product_code === `govwriter_${opt.id}`)?.work_item_id}
                aria-pressed={selected === opt.id} className={cn(styles.control, styles.journeyPickButton)}>
                {opt.name}
              </button>
            ))}
          </div>
      {/* 准备卡：内容按 activityId × draftType 持久化，切换稿型后仍保留 */}
      <fieldset disabled={!preview && !!realActivity && selected !== 'host'} className="min-w-0 border-0 p-0">
      {selected === 'news' && (
        <NewsPrepCard
          coreJourney
          key="news"
          preview={preview}
          activityId={activityId}
          value={prepFor('news')}
          onChange={(patch) => onPrepChange('news', patch)}
          onConfirm={(seed) => onConfirm('news', seed)}
        />
      )}
      {(selected === 'host' || selected === 'speech') && (
        <DraftPrepCard
          coreJourney
          key={selected}
          preview={preview}
          activityId={activityId}
          tone={selected}
          value={prepFor(selected)}
          onChange={(patch) => onPrepChange(selected, patch)}
          onConfirm={(seed) => onConfirm(selected, seed)}
          formalHost={!!realActivity && selected === 'host'}
        />
      )}
      </fieldset>
          {previewNotice && <p role="status">{previewNotice}</p>}
        </div>
      </div>
    </div>
  )
}

// ─── Sample entry（范例稿件入口，主持/致辞/通讯共用） ────────────
// 打开原有范例弹窗：上传本地 / 选择往期稿件（仅显示当前稿型）。
// 选择后显示文件 / 稿件卡片，可删除或更换。

const TONE_LABEL: Record<DraftTone, string> = {
  host: '主持稿',
  speech: '致辞稿',
  news: '通讯稿',
}

function SampleEntry({
  activityId,
  tone,
  value,
  onChange,
  onLocalUploadPhaseChange,
  hostPrep = false,
}: {
  activityId: string
  tone: DraftTone
  value: SampleValue
  onChange: (v: SampleValue) => void
  onLocalUploadPhaseChange?: (phase: FileReadLifecyclePhase | null) => void
  hostPrep?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [historyError, setHistoryError] = useState<string | null>(null)
  const [pendingUpload, setPendingUpload] = useState<{
    name: string
    readPhase: FileReadLifecyclePhase
    file: File
  } | null>(null)
  const pendingCancelRef = useRef<(() => void) | null>(null)

  const clearPendingUpload = useCallback(() => {
    pendingCancelRef.current?.()
    pendingCancelRef.current = null
    setPendingUpload(null)
  }, [])

  const beginPendingUploadLifecycle = useCallback((file: File) => {
    pendingCancelRef.current?.()
    setPendingUpload({ name: file.name, readPhase: 'uploading', file })
    pendingCancelRef.current = startMockFileReadLifecycle(file.name, (phase) => {
      setPendingUpload((prev) => {
        if (!prev || prev.file !== file) return prev
        return { ...prev, readPhase: phase }
      })
      if (phase === 'ready') {
        onChange({
          name: file.name,
          source: 'upload',
          uploadRef: createLocalSampleUploadRef(file, activityId, tone),
        })
        pendingCancelRef.current = null
        setPendingUpload(null)
      }
    })
  }, [activityId, onChange, tone])

  const retryPendingUpload = useCallback(() => {
    if (!pendingUpload) return
    beginPendingUploadLifecycle(pendingUpload.file)
  }, [beginPendingUploadLifecycle, pendingUpload])

  useEffect(() => () => pendingCancelRef.current?.(), [])

  useEffect(() => {
    onLocalUploadPhaseChange?.(pendingUpload?.readPhase ?? null)
  }, [onLocalUploadPhaseChange, pendingUpload])

  useEffect(() => {
    return () => onLocalUploadPhaseChange?.(null)
  }, [onLocalUploadPhaseChange])

  const showingPending = !!pendingUpload
  const showingReady = !!value && !showingPending
  // Keep the existing modal outside the scoped workspace's inherited typography.
  const renderSampleModal = (modal: ReactNode) => hostPrep ? createPortal(modal, document.body) : modal

  return (
    <>
      {!showingReady && !showingPending ? (
        <button
          type="button"
          onClick={() => {
            setHistoryError(null)
            setOpen(true)
          }}
          className={hostPrep ? cn(styles.control, styles.hostSampleEntry) : 'flex w-full items-center justify-center gap-2 rounded-md border border-dashed border-hairline-strong bg-paper px-4 py-3 text-[13px] text-ink-faint transition-all duration-150 will-change-transform hover:-translate-y-0.5 hover:border-brand hover:bg-brand-wash/30 hover:text-brand hover:shadow-md active:translate-y-0 active:shadow-sm'}
        >
          <Paperclip className={hostPrep ? styles.hostSampleIcon : 'size-4'} strokeWidth={hostPrep ? 1.65 : 2} aria-hidden />
          上传或选择范例稿件
        </button>
      ) : showingPending && pendingUpload ? (
        <div className={hostPrep ? undefined : 'rounded-md border border-hairline bg-paper px-3 py-2.5'}>
          <FileReadChip
            name={pendingUpload.name}
            phase={pendingUpload.readPhase}
            onRemove={clearPendingUpload}
            onRetry={retryPendingUpload}
            leadingIcon={<FileText className="size-4 shrink-0 text-brand" aria-hidden />}
            className={hostPrep ? cn(styles.hostFileRow, styles.hostFilePendingRow, isFileReadFailed(pendingUpload.readPhase) && styles.hostFileFailed) : 'w-full border-0 bg-transparent px-0 py-0 shadow-none'}
          />
          {!hostPrep && <p className="mt-1.5 text-[11px] text-ink-faint">本地上传</p>}
        </div>
      ) : (
        <div className={cn('flex items-center gap-3 rounded-md border border-hairline bg-paper px-3 py-2.5', hostPrep && (value!.source === 'upload' ? styles.hostFileRow : styles.hostSampleLegacy))}>
          <FileText className="size-4 shrink-0 text-brand" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] text-ink">{value!.name}</p>
            <p className="text-[11px] text-ink-faint">
              {value!.source === 'upload' ? '本地上传 · 已读取' : '往期稿件'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setHistoryError(null)
              setOpen(true)
            }}
            className="flex shrink-0 items-center gap-1 text-[12px] text-ink-faint transition-colors hover:text-brand"
          >
            <RefreshCw className="size-3.5" strokeWidth={2} aria-hidden />
            更换
          </button>
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="删除范例稿件"
            className="flex size-6 shrink-0 items-center justify-center rounded text-ink-faint transition-colors hover:bg-hairline/60 hover:text-ink"
          >
            <X className="size-3.5" strokeWidth={2} aria-hidden />
          </button>
        </div>
      )}

      {historyError && !open && (
        <p className="mt-2 text-[12px] text-destructive">{historyError}</p>
      )}

      {open && renderSampleModal(
        <ExampleDraftModal
          activities={MOCK_EXAMPLE_ACTIVITIES.filter((ea) => !isActivityDeleted(ea.id))}
          toneLabel={TONE_LABEL[tone]}
          onConfirmHistory={(payload) => {
            const resolved = resolveHistoryDraftSelection(
              payload.activityId,
              payload.draftId,
              payload.name,
            )
            if (!resolved) {
              setHistoryError('暂时无法读取这篇历史稿，请重新选择。')
              return
            }
            setHistoryError(null)
            onChange({
              name: resolved.name,
              source: 'history',
              exemplarSnapshot: resolved.exemplarSnapshot,
              historyRef: {
                activityId: payload.activityId,
                draftId: payload.draftId,
              },
            })
            setOpen(false)
          }}
          onConfirmUpload={(file) => {
            setHistoryError(null)
            setOpen(false)
            onChange(null)
            beginPendingUploadLifecycle(file)
          }}
          onClose={() => setOpen(false)}
        />
      )}

      {open && historyError && (
        <StandardDialog
          layout="notice"
          onClose={() => setHistoryError(null)}
          icon={<AlertTriangle className="mx-auto mb-4 size-12 text-brand" aria-hidden="true" />}
          actions={<DialogButton onClick={() => setHistoryError(null)}>知道了</DialogButton>}
        >
          <p className="text-[14px] leading-relaxed text-ink-soft">{historyError}</p>
        </StandardDialog>
      )}
    </>
  )
}

// ─── Draft prep card（主持稿 / 致辞稿 的准备区） ────────────────
// 议程有值则预填，无值留空；用户修改后的值��先。
// 历史范例入口仅服务 mock；正式 Host 只提交 Backend 已支持的人员字段。
const PREP_CONFIG: Record<'host' | 'speech', { personLabel: string; durationLabel: string }> = {
  host: { personLabel: '主持人', durationLabel: '主持时长（分钟）' },
  speech: { personLabel: '发言人', durationLabel: '发言时间（分钟）' },
}

const prepInput =
  'rounded-sm border border-hairline-strong bg-paper px-3 py-2 text-[13px] text-ink placeholder:text-ink-faint focus:border-brand focus:outline-none focus:ring-1 focus:ring-brand/25'

function PrepFieldLabel({ children, hostPrep = false }: { children: ReactNode; hostPrep?: boolean }) {
  return <p className={hostPrep ? styles.hostPrepLabel : 'mb-2.5 text-[13px] font-medium text-ink'}>{children}</p>
}

// 准备卡的两种呈现：
//  - full：引导页大卡片（笑脸头像 + 大留白）
//  - compact：对话流内的「稿主任」消息样式，紧凑、减少顶部空白，不照搬大卡片
type PrepVariant = 'full' | 'compact'

function PrepCardShell({
  variant,
  children,
  greeting,
  hostPrep = false,
  coreJourney = false,
}: {
  variant: PrepVariant
  children: ReactNode
  greeting?: ReactNode
  hostPrep?: boolean
  coreJourney?: boolean
}) {
  if (coreJourney) {
    return (
      <div className={styles.journeyPrepWrap}>
        <h2 className={styles.journeyPrepHeading}>请确认以下写作信息</h2>
        <div className={styles.hostPrepForm}>{children}</div>
      </div>
    )
  }
  if (hostPrep) {
    return (
      <div>
        <div className={styles.agentLabel}>稿主任</div>
        {greeting}
        <div className={styles.hostPrepForm}>{children}</div>
      </div>
    )
  }
  if (variant === 'compact') {
    return (
      <AgentBlock>
        <div className="rounded-xl border border-hairline bg-sheet p-4 shadow-raise">
          {greeting}
          {children}
        </div>
      </AgentBlock>
    )
  }
  return (
    <div className="mt-9 w-full max-w-[560px] rounded-2xl border border-hairline bg-sheet p-6 text-left shadow-sheet">
      {greeting}
      {children}
    </div>
  )
}

// 抬头两行；第二行「范例稿件」加粗。compact 下省略笑脸头像（AgentBlock 已标注「稿主任」）。
function PrepGreeting({ variant, hostPrep = false }: { variant: PrepVariant; hostPrep?: boolean }) {
  const lines = (
    <>
      <p className={hostPrep ? styles.assistantParagraph : undefined}>稿主任准备按照以下要求开始写稿啦~</p>
      <p className={hostPrep ? styles.assistantParagraph : undefined}>
        您过目下，还需要上传{hostPrep ? '范例稿件' : <strong className="font-semibold">范例稿件</strong>}吗？
      </p>
    </>
  )
  if (hostPrep) {
    return <div className={cn(styles.assistantMessage, styles.hostPrepGreeting)}>{lines}</div>
  }
  if (variant === 'compact') {
    return (
      <div className="text-[14px] leading-relaxed text-ink text-pretty">
        {lines}
      </div>
    )
  }
  return (
    <div className="flex items-start gap-3">
      <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-full bg-brand-wash text-brand">
        <Smile className="size-5" strokeWidth={1.75} aria-hidden />
      </span>
      <div className="font-sans text-[15px] leading-relaxed text-ink text-pretty">
        {lines}
      </div>
    </div>
  )
}

function DraftPrepCard({
  activityId,
  tone,
  value,
  onChange,
  onConfirm,
  variant = 'full',
  hostPrep = false,
  coreJourney = false,
  formalHost = false,
  preview = false,
}: {
  activityId: string
  tone: 'host' | 'speech'
  value: PrepState
  onChange: (patch: Partial<PrepState>) => void
  onConfirm: (seedText: string) => void
  variant?: PrepVariant
  hostPrep?: boolean
  coreJourney?: boolean
  formalHost?: boolean
  preview?: boolean
}) {
  const v8Prep = hostPrep || coreJourney
  const cfg = PREP_CONFIG[tone]
  const { role, customRole, customName, duration, sample } = value
  const [localSamplePhase, setLocalSamplePhase] = useState<FileReadLifecyclePhase | null>(null)
  const sampleUploadBlocking = isPrepLocalSampleUploadBlocking(localSamplePhase)

  const isCustomFilled = !!customRole.trim() && !!customName.trim()
  const personFilled = !!role || isCustomFilled

  // 致辞发言时间：仅接受 1—240 的整数；无效则不算已填写。
  const durationTrim = duration.trim()
  const durationValid = /^\d+$/.test(durationTrim) && Number(durationTrim) >= 1 && Number(durationTrim) <= 240
  const durationInvalid = durationTrim !== '' && !durationValid

  // 主持稿：只需选定主持人。
  // 致辞稿：必须填发言人；发言时间已填但无效时不能继续（即使有范例）；
  //         否则「有效的发言时间」或「范例稿件」至少一项即可。
  const canConfirm =
    (tone === 'host'
      ? personFilled
      : personFilled && !durationInvalid && (durationValid || isValidSampleValue(sample))) &&
    !sampleUploadBlocking

  // 汇总已确认信息，作为进入对话流的首条用户消息（保留已确认信息）
  const handleConfirm = () => {
    if (!canConfirm) return
    const person = isCustomFilled ? `${customRole.trim()}（${customName.trim()}）` : role
    const samplePart = isValidSampleValue(sample) ? `，参考范例《${sample!.name}》` : ''
    if (tone === 'host') {
      onConfirm(`确认，主持人为${person}${samplePart}，开始写稿。`)
      return
    }
    // 致辞稿：两者都有时以用户填写的发言时间为准（仅当有效）
    const durationPart = durationValid ? `，发言时间${durationTrim}分钟` : ''
    onConfirm(`确认，发言人为${person}${durationPart}${samplePart}，开始写稿。`)
  }

  return (
    <PrepCardShell coreJourney={coreJourney} variant={variant} hostPrep={hostPrep} greeting={<PrepGreeting variant={variant} hostPrep={v8Prep} />}>

      <div className={v8Prep ? styles.hostPrepGroup : cn('space-y-6', variant === 'compact' ? 'mt-4' : 'mt-6')}>
        {/* 人员选择：六个职务 + 其他职位和姓名 */}
        <div>
          <PrepFieldLabel hostPrep={v8Prep}>{cfg.personLabel}</PrepFieldLabel>
          <div className={v8Prep ? styles.hostRoleOptions : 'flex flex-wrap gap-2'}>
            {LEADER_ROLES.map((r) => {
              const active = role === r
              return (
                <button
                  key={r}
                  type="button"
                  onClick={() => onChange({ role: r, customRole: '', customName: '' })}
                  aria-pressed={v8Prep ? active : undefined}
                  className={v8Prep ? cn(styles.control, styles.hostRole) : cn(
                    'inline-flex items-center gap-1 rounded-sm border px-3 py-1.5 text-[13px] shadow-chip transition-colors',
                    active
                      ? 'border-brand bg-brand-wash font-medium text-brand'
                      : 'border-hairline-strong bg-paper text-ink-soft hover:border-ink-faint hover:text-ink',
                  )}
                >
                  {active && <Check className={v8Prep ? styles.hostRoleCheck : 'size-3.5'} strokeWidth={v8Prep ? 2 : 2.25} />}
                  {r}
                </button>
              )
            })}
          </div>
          <div className={v8Prep ? styles.hostCustom : 'mt-3'}>
            <label className={v8Prep ? styles.hostCustomLabel : 'text-[12px] tracking-[0.02em] text-ink-faint'}>
              其他（填全职位和姓名）
              <span className={styles.prepPersonScopeHint}>
                *仅支持上海科技银行人员为{tone === 'host' ? '主持人' : '致辞人'}的编写情景
              </span>
            </label>
            <div className={v8Prep ? styles.hostCustomFields : 'mt-2 grid grid-cols-2 gap-2.5'}>
              <input
                type="text"
                placeholder="职位"
                value={customRole}
                onChange={(e) => onChange({ customRole: e.target.value, role: '' })}
                className={v8Prep ? styles.hostInput : prepInput}
              />
              <input
                type="text"
                placeholder="姓名"
                value={customName}
                onChange={(e) => onChange({ customName: e.target.value, role: '' })}
                className={v8Prep ? styles.hostInput : prepInput}
              />
            </div>
          </div>
        </div>

        {/* 发言时间（仅致辞稿；主持稿不含时长） */}
        {tone === 'speech' && (
          <div className={v8Prep ? styles.hostCustom : undefined}>
            <PrepFieldLabel hostPrep={v8Prep}>
              {cfg.durationLabel}
              <span className="ml-1 text-[12px] font-normal text-ink-faint">
                （与范例至少填一项）
              </span>
            </PrepFieldLabel>
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={240}
                step={1}
                inputMode="numeric"
                placeholder="如 15"
                value={duration}
                onChange={(e) => onChange({ duration: e.target.value })}
                aria-invalid={durationInvalid}
                className={cn(
                  v8Prep && !durationInvalid ? styles.hostInput : prepInput,
                  'w-32 max-w-32',
                  durationInvalid && 'border-destructive focus:border-destructive focus:ring-destructive/25',
                )}
              />
              <span className="text-[13px] text-ink-faint">分钟</span>
              {durationInvalid && (
                <span className="text-[12px] text-destructive">请输入正确的发言时长</span>
              )}
            </div>
          </div>
        )}

        {/* Historical Prep samples remain a front-end fixture. Formal Host uses Activity materials. */}
        {!formalHost && <div className={v8Prep ? styles.hostSampleGroup : undefined}>
            <PrepFieldLabel hostPrep={v8Prep}>范例稿件（选填）</PrepFieldLabel>
            <SampleEntry
              activityId={activityId}
              tone={tone}
              value={sample}
              onChange={(v) => onChange({ sample: v })}
              onLocalUploadPhaseChange={setLocalSamplePhase}
              hostPrep={v8Prep}
            />
          </div>}
      </div>

      <div className={v8Prep ? styles.hostPrepActions : cn('flex justify-end', variant === 'compact' ? 'mt-5' : 'mt-7')}>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={!canConfirm}
          className={v8Prep ? cn(styles.control, styles.hostConfirm) : cn(
            'brand-btn rounded-md px-6 py-2.5 text-[14px] font-medium tracking-[0.04em]',
            'transition-all duration-150 will-change-transform hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:shadow-sm',
            !canConfirm && 'cursor-not-allowed opacity-40',
          )}
        >
          {preview ? '查看示例稿' : '确认，开始写稿'}
        </button>
      </div>
    </PrepCardShell>
  )
}

// ─── News prep card（通讯稿准备区） ────────────────────────────
// 字数规则：
//  - 用户填写的字数永远优先；
//  - 未填字数时，有范例或选择「是」可继续，字数为选填；
//  - 未填字数、无范例且选择「否」时，字数必填；
//  - 未选择 365 是/否时不能继续。
// 范例仅学习逻辑、结构与风格。本批为前端 mock，不触发生成。
function NewsPrepCard({
  activityId,
  value,
  onChange,
  onConfirm,
  variant = 'full',
  hostPrep = false,
  coreJourney = false,
  preview = false,
}: {
  activityId: string
  value: PrepState
  onChange: (patch: Partial<PrepState>) => void
  onConfirm: (seedText: string) => void
  variant?: PrepVariant
  hostPrep?: boolean
  coreJourney?: boolean
  preview?: boolean
}) {
  const v8Prep = hostPrep || coreJourney
  const { wordCount, sample, series } = value
  const [localSamplePhase, setLocalSamplePhase] = useState<FileReadLifecyclePhase | null>(null)
  const sampleUploadBlocking = isPrepLocalSampleUploadBlocking(localSamplePhase)

  const has365 = series !== null
  const hasSample = isValidSampleValue(sample)

  // 字数：仅接受 100—10000 的整数；已填但无效则不算已填写，且不能继续。
  const wordTrim = wordCount.trim()
  const wordCountValid = /^\d+$/.test(wordTrim) && Number(wordTrim) >= 100 && Number(wordTrim) <= 10000
  const wordCountInvalid = wordTrim !== '' && !wordCountValid

  // 字数留空时：有范例或选择 365「是」可继续；否则必填。
  const wordCountRequired = !hasSample && series === 'no'
  const canConfirm =
    has365 && !wordCountInvalid && (wordCountValid || !wordCountRequired) && !sampleUploadBlocking

  // 汇总已确认信息，作为进入对话流的首条用户消息（保留已确认信息）
  const handleConfirm = () => {
    if (!canConfirm) return
    const wordPart = wordCountValid ? `，字数约${wordTrim}字` : ''
    const samplePart = isValidSampleValue(sample) ? `，参考范例《${sample!.name}》` : ''
    const seriesPart = series === 'yes' ? '，纳入科企服务专栏' : '，不纳入科企服务专栏'
    const seedText = `确认，撰写通讯稿${wordPart}${seriesPart}${samplePart}，开始写稿。`
    onConfirm(seedText)
  }

  return (
    <PrepCardShell coreJourney={coreJourney} variant={variant} hostPrep={hostPrep} greeting={<PrepGreeting variant={variant} hostPrep={v8Prep} />}>

      <div className={v8Prep ? cn(styles.hostPrepGroup, 'space-y-6') : cn('space-y-6', variant === 'compact' ? 'mt-4' : 'mt-6')}>
        {/* 字数要求 */}
        <div>
          <PrepFieldLabel hostPrep={v8Prep}>
            字数要求
            <span
              className={cn(
                'ml-1 text-[12px] font-normal',
                wordCountRequired ? 'text-brand' : 'text-ink-faint',
              )}
            >
              {wordCountRequired ? '（必填）' : '（选填）'}
            </span>
          </PrepFieldLabel>
          <div className="flex items-center gap-2">
            <input
              type="number"
              min={100}
              max={10000}
              step={100}
              inputMode="numeric"
              placeholder="如 800"
              value={wordCount}
              onChange={(e) => onChange({ wordCount: e.target.value })}
              aria-invalid={wordCountInvalid}
              className={cn(
                v8Prep && !wordCountInvalid ? styles.hostInput : prepInput,
                'w-36 max-w-36',
                wordCountInvalid && 'border-destructive focus:border-destructive focus:ring-destructive/25',
              )}
            />
            <span className="text-[13px] text-ink-faint">字左右</span>
            {wordCountInvalid && (
              <span className="text-[12px] text-destructive">请输入正确的稿件字数</span>
            )}
          </div>
        </div>

        {/* 范例稿件（选填） */}
        <div className={v8Prep ? styles.hostSampleGroup : undefined}>
          <div className="space-y-6">
            <div>
          <PrepFieldLabel hostPrep={v8Prep}>范例稿件（选填）</PrepFieldLabel>
          <SampleEntry
            activityId={activityId}
            tone="news"
            hostPrep={v8Prep}
            value={sample}
            onChange={(v) => onChange({ sample: v })}
            onLocalUploadPhaseChange={setLocalSamplePhase}
          />
          <p className={v8Prep ? styles.hostSampleNote : 'mt-2 text-[12px] leading-relaxed text-ink-faint'}>
            范例仅学习稿件的逻辑、结构与风格。
          </p>
        </div>

        {/* 是否纳入科企服务专栏 */}
        <div className={coreJourney ? styles.journeyNewsSeries : undefined}>
          <PrepFieldLabel hostPrep={v8Prep}>是否纳入科企服务专栏</PrepFieldLabel>
          <div className={v8Prep ? styles.hostRoleOptions : "flex gap-2"}>
            {(
              [
                { v: 'yes', label: '是' },
                { v: 'no', label: '否' },
              ] as const
            ).map((opt) => {
              const active = series === opt.v
              return (
                <button
                  key={opt.v}
                  type="button"
                  onClick={() => onChange({ series: opt.v })}
                  aria-pressed={v8Prep ? active : undefined}
                  className={v8Prep ? cn(styles.control, styles.hostRole) : cn(
                    'inline-flex min-w-[64px] items-center justify-center gap-1 rounded-sm border px-4 py-1.5 text-[13px] shadow-chip transition-colors',
                    active
                      ? 'border-brand bg-brand-wash font-medium text-brand'
                      : 'border-hairline-strong bg-paper text-ink-soft hover:border-ink-faint hover:text-ink',
                  )}
                >
                  {active && <Check className={v8Prep ? styles.hostRoleCheck : 'size-3.5'} strokeWidth={v8Prep ? 2 : 2.25} />}
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
          </div>
        </div>
      </div>

      <div className={v8Prep ? styles.hostPrepActions : cn('flex justify-end', variant === 'compact' ? 'mt-5' : 'mt-7')}>
        <button
          type="button"
          onClick={handleConfirm}
          disabled={!canConfirm}
          className={v8Prep ? cn(styles.control, styles.hostConfirm) : cn(
            'brand-btn rounded-md px-6 py-2.5 text-[14px] font-medium tracking-[0.04em]',
            'transition-all duration-150 will-change-transform hover:-translate-y-0.5 hover:shadow-md active:translate-y-0 active:shadow-sm',
            !canConfirm && 'cursor-not-allowed opacity-40',
          )}
        >
          {preview ? '查看示例稿' : '确认，开始写稿'}
        </button>
      </div>
    </PrepCardShell>
  )
}

// ─── Attachment chip ──────────────────────────────────────────
function AttachmentChip({
  attachment,
  onRemove,
  onRetry,
}: {
  attachment: Attachment
  onRemove: () => void
  onRetry?: () => void
}) {
  const isDoc = ['DOC', 'DOCX', 'PDF', 'TXT'].includes(attachment.ext)
  return (
    <FileReadChip
      name={attachment.name}
      phase={attachment.readPhase}
      onRemove={onRemove}
      onRetry={onRetry}
      leadingIcon={
        <span className="flex size-5 shrink-0 items-center justify-center rounded bg-paper">
          {isDoc ? (
            <FileText className="size-3 text-ink-soft" strokeWidth={1.75} />
          ) : (
            <File className="size-3 text-ink-soft" strokeWidth={1.75} />
          )}
        </span>
      }
    />
  )
}

// ─── Composer ─────────────────────────────────────────────────
const COMPOSER_HEIGHT = 56 // px

export type ComposerHandle = {
  focus: () => void
}

const Composer = forwardRef<ComposerHandle, {
  representative?: boolean
  generation?: boolean
  value: string
  onChange: (v: string) => void
  attachments: Attachment[]
  attachmentNotice?: string
  onAttach: () => void
  onFilesDropped: (files: File[]) => void
  onRemoveAttachment: (id: string) => void
  onRetryAttachment?: (id: string) => void
  onSend: () => void
  isStreaming: boolean
  /** Another window/tab owns the active write for this WorkItem. */
  sendDisabled?: boolean
  disabledNotice?: string
  inputDisabled?: boolean
  stopDisabled?: boolean
  onStop: () => void
  quoteAnchor: SelectionAnchor | null
  onClearQuote: () => void
}>(function Composer(
  {
    representative = false,
    generation = false,
    value,
    onChange,
    attachments,
    attachmentNotice = '',
    onAttach,
    onFilesDropped,
    onRemoveAttachment,
    onRetryAttachment,
    onSend,
    isStreaming,
    sendDisabled = false,
    disabledNotice = '',
    inputDisabled = false,
    stopDisabled = false,
    onStop,
    quoteAnchor,
    onClearQuote,
  },
  ref,
) {
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const dragDepthRef = useRef(0)
  const [dragging, setDragging] = useState(false)
  const readyCount = attachments.filter((a) => isFileReadReady(a.readPhase)).length
  const hasBlockingAttachments = attachments.some((a) => isFileReadBlocking(a.readPhase))
  const canSendContent = value.trim().length > 0 || readyCount > 0

  useImperativeHandle(ref, () => ({
    focus: () => textareaRef.current?.focus(),
  }))

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return
    event.preventDefault()
    dragDepthRef.current += 1
    setDragging(true)
  }
  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes('Files')) return
    event.preventDefault()
    event.dataTransfer.dropEffect = 'copy'
  }
  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1)
    if (dragDepthRef.current === 0) setDragging(false)
  }
  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault()
    dragDepthRef.current = 0
    setDragging(false)
    if (inputDisabled) return
    const files = Array.from(event.dataTransfer.files ?? [])
    if (files.length) onFilesDropped(files)
  }

  return (
    <div className={representative ? styles.composerDock : 'border-t border-hairline bg-paper px-8 py-4'}>
      <div className={representative ? styles.composerInner : 'mx-auto max-w-[860px]'}>
        {quoteAnchor && (
          <div className={representative ? styles.quote : 'mb-2 max-w-full'}>
            <div className={representative ? styles.quoteRow : 'inline-flex w-fit max-w-full items-start gap-1.5 border-b border-hairline/70 pb-2'}>
              <CornerDownRight
                className={representative ? styles.quoteIcon : 'mt-0.5 size-3.5 shrink-0 text-ink-faint'}
                strokeWidth={2}
                aria-hidden
              />
              <span className={representative ? styles.quoteText : 'min-w-0 text-[13px] leading-snug text-ink-soft'}>
                <span className="line-clamp-2 break-words">
                  &ldquo;{truncateQuote(quoteAnchor.selectedText)}&rdquo;
                </span>
              </span>
              <button
                type="button"
                onClick={onClearQuote}
                aria-label="取消引用"
                className={representative ? cn(styles.control, styles.iconButton, styles.clearQuote) : 'shrink-0 rounded p-0.5 text-ink-faint transition-colors hover:text-ink'}
              >
                <X className="size-3.5" strokeWidth={2} />
              </button>
            </div>
          </div>
        )}

        {/* Attachment chips */}
        {attachments.length > 0 && (
          <div className={representative ? styles.attachmentSlot : 'mb-2 flex flex-wrap gap-1.5'}>
            {attachments.map((a) => (
              <AttachmentChip
                key={a.id}
                attachment={a}
                onRemove={() => onRemoveAttachment(a.id)}
                onRetry={onRetryAttachment ? () => onRetryAttachment(a.id) : undefined}
              />
            ))}
          </div>
        )}
        {hasBlockingAttachments && (
          <div className="mb-2">
            <FileReadBlockingHint message="请等待附件读取完成" />
          </div>
        )}
        {attachmentNotice && (
          <div className={representative ? styles.composerFileNotice : 'mb-2 text-[12px] text-ink-faint'}
            role="status" aria-live="polite">
            {attachmentNotice}
          </div>
        )}

        {/* Input row */}
        <div
          onDragEnter={handleDragEnter}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={representative ? cn(styles.composerBox, value.trim().length > 0 && styles.hasInput, dragging && styles.composerDragging) : 'composer-box flex items-end gap-2 rounded-2xl border border-hairline-strong bg-sheet px-3 py-3 shadow-raise transition-colors focus-within:border-brand focus-within:ring-1 focus-within:ring-brand/25'}>
          {representative && dragging && <div className={styles.composerDropPrompt}>
            <span className={styles.combinedUploadIcon} aria-hidden><FolderOpen /><Paperclip /></span>
            <span>释放鼠标，上传附件</span>
          </div>}
          {/* Attach button */}
          <button
            type="button"
            onClick={onAttach}
            disabled={inputDisabled}
            aria-label="添加附件"
            className={representative ? cn(styles.control, styles.iconButton, styles.attach) : 'mb-0.5 shrink-0 rounded p-1 text-ink-faint transition-colors hover:text-brand'}
          >
            <Paperclip className={representative ? styles.attachIcon : 'size-4'} strokeWidth={representative ? 1.65 : 1.75} />
          </button>

          <textarea
            ref={textareaRef}
            value={value}
            disabled={inputDisabled}
            onChange={(e) => onChange(e.target.value)}
            placeholder="跟稿主任说你想怎么改……"
            onKeyDown={(e) => {
              if (
                e.key === 'Enter' &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                e.keyCode !== 229 &&
                !sendDisabled &&
                !inputDisabled
              ) {
                e.preventDefault()
                onSend()
              }
            }}
            style={{ height: COMPOSER_HEIGHT, minHeight: COMPOSER_HEIGHT, maxHeight: COMPOSER_HEIGHT }}
            className={representative ? styles.textarea : 'flex-1 resize-none overflow-y-auto bg-transparent text-[15px] leading-relaxed text-ink placeholder:text-ink-faint focus:outline-none'}
          />

          {/* Send / Stop button */}
          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              disabled={stopDisabled}
              aria-label="停止生成"
              className={representative ? cn(styles.control, styles.send, styles.stopAction) : 'flex size-9 shrink-0 items-center justify-center rounded-md border border-hairline-strong bg-paper text-ink-soft shadow-chip transition-colors hover:border-ink-faint hover:text-ink'}
            >
              <Square className={representative ? styles.stopActionIcon : 'size-4'} strokeWidth={2} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onSend}
              aria-label="发送"
              disabled={sendDisabled || inputDisabled || !canSendContent || hasBlockingAttachments}
              className={representative ? cn(styles.control, styles.send) : 'brand-btn flex size-9 shrink-0 items-center justify-center rounded-xl disabled:opacity-40'}
            >
              <ArrowUp className={representative ? styles.sendIcon : 'size-4'} strokeWidth={representative ? 2 : 2.25} />
            </button>
          )}
        </div>

        {/* Footer hint — only shown while streaming */}
        {isStreaming && !generation && (
          <div className={representative ? styles.composerStatus : 'mt-1.5 px-1 text-right text-[12px] text-ink-faint'}>
            <span className={representative ? undefined : 'text-speech/80'}>
              生成中切到其他稿件或活动，会停止当前生成
            </span>
          </div>
        )}
        {!isStreaming && disabledNotice && (
          <div className={representative ? styles.composerStatus : 'mt-1.5 px-1 text-right text-[12px] text-ink-faint'}>
            {disabledNotice}
          </div>
        )}
      </div>
    </div>
  )
})
