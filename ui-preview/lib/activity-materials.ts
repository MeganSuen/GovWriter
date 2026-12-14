'use client'

import { useEffect, useRef, useState } from 'react'
import { api, ApiError, useApiSnapshot, verifyActor } from './activity-api'
import type { FileReadLifecyclePhase } from '@/components/miaobi/file-read-lifecycle'
import { fileContentSha256, fileSelectionKey } from './file-identity'

export const ACTIVITY_MATERIAL_ACCEPT = '.pdf,.docx,.txt'
export type MaterialPurpose = 'agenda' | 'org_info' | 'minutes' | 'other'
export type SpeechRecognition = {
  status: 'matched' | 'unresolved' | 'ordinary'
  speaker_name: string | null
  agenda_segment_index: number | null
  agenda_segment_label: string | null
  match_method: 'explicit_filename_speaker' | 'title_byline_agenda_speaker' | 'unique_agenda_title' | null
}
type MaterialPreflight = {
  token: string; filename: string; purpose: MaterialPurpose; size_bytes: number; sha256: string
  status: 'uploaded' | 'parsing' | 'ready' | 'failed'; fields: Record<string, never>
  error: { code: string } | null; speech_recognition: SpeechRecognition | null
  adoption_status: 'none' | 'pending' | 'adopted' | 'failed'
}
export type ActivityMaterial = {
  raw_asset_id: string; original_file_name: string; purpose: MaterialPurpose; size_bytes: number
  source_content_hash: string
  status: 'uploaded' | 'parsing' | 'ready' | 'failed'; removed_at: string | null
  latest_snapshot: { extracted_snapshot_id: string; status: 'success' | 'partial' | 'failed'; error: { code: string } | null } | null
  speech_recognition: SpeechRecognition | null
}
export type MaterialRow = {
  key: string; name: string; purpose: MaterialPurpose; file?: File; token: string
  raw?: ActivityMaterial; stage?: MaterialPreflight; recognition?: SpeechRecognition | null
  phase?: FileReadLifecyclePhase; started?: boolean; contentHash?: string
}
export function materialPhase(raw: ActivityMaterial): FileReadLifecyclePhase {
  if (raw.status === 'ready' && raw.latest_snapshot && ['success', 'partial'].includes(raw.latest_snapshot.status)) return 'ready'
  return raw.status === 'failed' ? 'read_failed' : 'reading'
}

/** Client pending bytes only; all accepted file truth is reloaded from FastAPI. */
export function useActivityMaterials(
  activityId: string,
  enabled: boolean,
  onUnsupportedFormat: () => void,
  onTooLarge: () => void,
  onDuplicate: () => void,
  agendaRaw: string,
) {
  const { actor } = useApiSnapshot()
  const actorId = actor?.certificate_id
  const [target, setTarget] = useState(activityId === 'new' ? null : activityId)
  const targetRef = useRef(target)
  const [rows, setRows] = useState<MaterialRow[]>([])
  const rowsRef = useRef(rows)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [loaded, setLoaded] = useState(!target)
  const alive = useRef(true)
  const inFlight = useRef(new Map<string, Promise<void>>())
  const stagePolling = useRef(new Set<string>())
  const recognizedAgenda = useRef(new Map<string, string>())
  const agendaRawRef = useRef(agendaRaw)
  const removing = useRef(new Set<string>())
  const pendingSelectionKeys = useRef(new Set<string>())
  const serial = useRef(0)
  const mutate = (update: (current: MaterialRow[]) => MaterialRow[]) => {
    if (!alive.current) return
    serial.current++
    rowsRef.current = update(rowsRef.current)
    setRows(rowsRef.current)
  }
  const patch = (key: string, values: Partial<MaterialRow>) => mutate(current => current.map(r => r.key === key ? { ...r, ...values } : r))
  const path = (id = targetRef.current) => `/activities/${encodeURIComponent(id!)}/materials`
  const stagePath = (token?: string) => `/material-preflights${token ? `/${encodeURIComponent(token)}` : ''}`
  const headers = () => ({ 'X-Expected-Actor': actorId! })
  const explain = (e: unknown) => { if (alive.current) setError(e instanceof Error ? e.message : '文件操作未完成，请重试。') }

  agendaRawRef.current = agendaRaw

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  useEffect(() => {
    if (!enabled || !target || !actorId) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      const version = serial.current
      try {
        const materials = await api<ActivityMaterial[]>(path(target), { headers: { 'X-Expected-Actor': actorId } })
        if (!Array.isArray(materials)) throw new ApiError('response_unreadable', 0)
        if (stopped) return
        // A GET begun before a local upload/removal cannot undo its later result.
        if (serial.current === version && !rowsRef.current.some(r => r.started && !r.raw)) {
          mutate(current => [
            ...current.filter(r => !r.raw),
            ...materials.map(raw => {
              const old = current.find(r => r.raw?.raw_asset_id === raw.raw_asset_id)
              return { ...old, key: old?.key ?? raw.raw_asset_id, token: old?.token ?? '', name: raw.original_file_name,
                purpose: raw.purpose, raw, phase: materialPhase(raw), contentHash: raw.source_content_hash }
            }),
          ])
        }
        setLoaded(true)
        setReadError('')
      } catch (e) { if (!stopped) setReadError(e instanceof Error ? e.message : '文件状态暂时无法读取，正在重试。') }
      // Polling only observes server facts; it never fabricates a lifecycle phase.
      if (!stopped) timer = setTimeout(refresh, 800)
    }
    void refresh()
    return () => { stopped = true; clearTimeout(timer) }
  }, [target, actorId, enabled])

  const upload = (key: string): Promise<void> => {
    const existing = inFlight.current.get(key)
    if (existing) return existing
    const row = rowsRef.current.find(r => r.key === key)
    if (!row?.file || !targetRef.current || !actorId) return Promise.resolve()
    const run = (async () => {
      try {
        await verifyActor(actorId)
        if (!alive.current || !rowsRef.current.some(r => r.key === key)) return
        patch(key, { phase: 'uploading', started: true })
        const query = new URLSearchParams({ filename: row.name, purpose: row.purpose, retry_token: row.token })
        const raw = await api<ActivityMaterial | { raw_asset_id: string; removed_at: string }>(`${path()}?${query}`, {
          method: 'POST', headers: { ...headers(), 'Content-Type': 'application/octet-stream' }, body: row.file,
        })
        await verifyActor(actorId)
        if (raw.removed_at) { mutate(current => current.filter(r => r.key !== key)); return }
        if (!('status' in raw)) throw new ApiError('response_unreadable', 0)
        patch(key, { raw, phase: materialPhase(raw), file: undefined, contentHash: raw.source_content_hash })
      } catch (e) {
        if (e instanceof ApiError && e.code === 'duplicate_material') {
          mutate(current => current.filter(r => r.key !== key))
          onDuplicate()
          return
        }
        patch(key, { phase: 'upload_failed' })
        explain(e)
        throw e
      }
    })().finally(() => { inFlight.current.delete(key) })
    inFlight.current.set(key, run)
    return run
  }

  const recognizeStage = async (key: string, stage: MaterialPreflight) => {
    if (!actorId || stage.purpose !== 'other' || stage.status !== 'ready') return
    const agenda = agendaRawRef.current
    if (recognizedAgenda.current.get(stage.token) === agenda) return
    const recognition = await api<SpeechRecognition>(`${stagePath(stage.token)}/speech-recognition`, {
      method: 'POST', headers: headers(), body: JSON.stringify({ agenda_raw: agenda }),
    })
    recognizedAgenda.current.set(stage.token, agenda)
    patch(key, { recognition })
  }

  const pollStage = async (key: string, token: string) => {
    if (!actorId || stagePolling.current.has(token)) return
    stagePolling.current.add(token)
    try {
      while (alive.current && rowsRef.current.some(row => row.key === key)) {
        const stage = await api<MaterialPreflight>(stagePath(token), { headers: headers() })
        if (!alive.current || !rowsRef.current.some(row => row.key === key)) return
        if (stage.status === 'ready') {
          patch(key, { stage, phase: 'ready' })
          try {
            await recognizeStage(key, stage)
            return
          } catch (e) {
            explain(e)
            await new Promise(resolve => window.setTimeout(resolve, 800))
            continue
          }
        }
        if (stage.status === 'failed') {
          patch(key, { stage, phase: 'read_failed' })
          return
        }
        patch(key, { stage, phase: 'reading' })
        await new Promise(resolve => window.setTimeout(resolve, 800))
      }
    } catch (e) {
      explain(e)
    } finally {
      stagePolling.current.delete(token)
    }
  }

  const stage = (key: string): Promise<void> => {
    const existing = inFlight.current.get(key)
    if (existing) return existing
    const row = rowsRef.current.find(item => item.key === key)
    if (!row?.file || !actorId) return Promise.resolve()
    const run = (async () => {
      try {
        await verifyActor(actorId)
        if (!alive.current || !rowsRef.current.some(item => item.key === key)) return
        patch(key, { phase: 'reading', started: true })
        const query = new URLSearchParams({
          filename: row.name, purpose: row.purpose, retry_token: row.token,
        })
        const staged = await api<MaterialPreflight>(`${stagePath()}?${query}`, {
          method: 'POST', headers: { ...headers(), 'Content-Type': 'application/octet-stream' },
          body: row.file,
        })
        await verifyActor(actorId)
        if (!alive.current || !rowsRef.current.some(item => item.key === key)) return
        patch(key, { stage: staged, phase: staged.status === 'failed' ? 'read_failed' : staged.status === 'ready' ? 'ready' : 'reading' })
        if (staged.status === 'ready') {
          try {
            await recognizeStage(key, staged)
          } catch (e) {
            explain(e)
            void pollStage(key, staged.token)
          }
        }
        else if (staged.status !== 'failed') void pollStage(key, staged.token)
      } catch (e) {
        patch(key, { phase: 'upload_failed' })
        explain(e)
        throw e
      }
    })().finally(() => { inFlight.current.delete(key) })
    inFlight.current.set(key, run)
    return run
  }

  const add = async (file: File, purpose: MaterialPurpose) => {
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) { onUnsupportedFormat(); return }
    if (file.size > 50 * 1024 * 1024) { onTooLarge(); return }
    setError('')
    const selectionKey = fileSelectionKey(file)
    if (pendingSelectionKeys.current.has(selectionKey) || rowsRef.current.some(row => row.file && fileSelectionKey(row.file) === selectionKey)) {
      onDuplicate()
      return
    }
    pendingSelectionKeys.current.add(selectionKey)
    const key = crypto.randomUUID()
    mutate(current => [...current, {
      key, name: file.name, purpose, file, token: crypto.randomUUID(), phase: 'reading',
    }])
    try {
      const contentHash = await fileContentSha256(file)
      if (!alive.current) return
      if (rowsRef.current.some(row => row.key !== key && (row.contentHash ?? row.raw?.source_content_hash) === contentHash)) {
        mutate(current => current.filter(row => row.key !== key))
        onDuplicate()
        return
      }
      patch(key, { contentHash })
      if (targetRef.current) void upload(key).catch(() => {})
      else void stage(key).catch(() => {})
    } catch (e) {
      patch(key, { phase: 'upload_failed' })
      explain(e)
    } finally {
      pendingSelectionKeys.current.delete(selectionKey)
    }
  }

  const retry = async (key: string) => {
    const row = rowsRef.current.find(r => r.key === key)
    if (!row || !actorId) return
    setError('')
    try {
      if (row.stage) {
        await api(stagePath(row.stage.token), { method: 'DELETE', headers: headers() })
        recognizedAgenda.current.delete(row.stage.token)
        patch(key, { stage: undefined, recognition: null, token: crypto.randomUUID(), phase: 'reading', started: false })
        await stage(key)
        return
      }
      if (!row.raw) { await upload(key); return }
      await verifyActor(actorId)
      const raw = await api<ActivityMaterial>(`${path()}/${row.raw.raw_asset_id}/reparse`, { method: 'POST', headers: headers(), body: '{}' })
      await verifyActor(actorId)
      patch(key, { raw, phase: materialPhase(raw) })
    } catch (e) { explain(e) }
  }

  const remove = async (key: string) => {
    if (removing.current.has(key) || !actorId) return
    removing.current.add(key)
    setError('')
    try {
      let row = rowsRef.current.find(r => r.key === key)
      if (!row) return
      // An uncertain upload is resolved using its original token before removal.
      if (!row.raw && row.started) {
        try { await inFlight.current.get(key) } catch { /* Replay below resolves uncertainty. */ }
        row = rowsRef.current.find(r => r.key === key)
        if (row && !row.raw) await upload(key)
        row = rowsRef.current.find(r => r.key === key)
      }
      if (row?.stage) {
        await api(stagePath(row.stage.token), { method: 'DELETE', headers: headers() })
        recognizedAgenda.current.delete(row.stage.token)
      } else if (row?.raw) {
        await verifyActor(actorId)
        await api(`${path()}/${row.raw.raw_asset_id}`, { method: 'DELETE', headers: headers() })
        await verifyActor(actorId)
      }
      mutate(current => current.filter(r => r.key !== key))
    } catch (e) { explain(e) }
    finally { removing.current.delete(key) }
  }

  const afterSave = async (canonicalActivityId: string) => {
    const pendingStages = rowsRef.current.filter(row => row.file && !row.raw && !row.stage)
    const staged = await Promise.allSettled(pendingStages.map(row => stage(row.key)))
    if (staged.some(result => result.status === 'rejected')) {
      throw new Error('活动已保存，部分文件暂存未完成。请重试上传或移除后继续。')
    }
    targetRef.current = canonicalActivityId
    setTarget(canonicalActivityId)
    const adoptions = rowsRef.current.filter(row => row.stage && !row.raw).map(row =>
      api(`/activities/${encodeURIComponent(canonicalActivityId)}/material-preflights/${encodeURIComponent(row.stage!.token)}`, {
        method: 'POST', headers: headers(), body: '{}',
      }),
    )
    const results = await Promise.allSettled(adoptions)
    if (results.some(result => result.status === 'rejected')) {
      throw new Error('活动已保存，部分文件交接后台读取未完成。请重试或移除后继续。')
    }
  }

  useEffect(() => {
    if (!enabled || !actorId) return
    const timer = window.setTimeout(() => {
      for (const row of rowsRef.current) {
        if (row.stage?.status === 'ready' && row.purpose === 'other') {
          void recognizeStage(row.key, row.stage).catch(explain)
        }
      }
    }, 300)
    return () => window.clearTimeout(timer)
  }, [agendaRaw, actorId, enabled])

  return { rows, error: error || readError, loaded, add, retry, remove, afterSave,
    clearPending: () => {
      for (const row of rowsRef.current) {
        if (row.stage) void api(stagePath(row.stage.token), { method: 'DELETE', headers: headers() }).catch(() => {})
      }
      mutate(current => current.filter(r => r.raw))
    },
    pending: rows.some(r => !r.started && !r.raw),
    blocking: rows.some(r => r.purpose === 'agenda' && r.phase && r.phase !== 'ready') }
}
