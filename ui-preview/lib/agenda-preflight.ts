'use client'

import { useEffect, useRef, useState } from 'react'
import type { AgendaFile } from '@/components/miaobi/activity-form-types'
import { api, ApiError, useApiSnapshot, verifyActor } from './activity-api'
import type { ActivityMaterial } from './activity-materials'
import type { AgendaFields } from './agenda-autofill'

type Preflight = {
  token: string; filename: string; size_bytes: number; sha256: string
  status: 'uploaded' | 'parsing' | 'ready' | 'failed'; fields: AgendaFields; error: { code: string } | null
}
type Selection = { file: File; retryToken: string; stage?: Preflight; adopted?: ActivityMaterial }

/** Disposable agenda preview only. Final Activity values remain owned by the form. */
export function useAgendaPreflight(
  enabled: boolean,
  onFields: (fields: AgendaFields) => void,
  onUnsupportedFormat: () => void,
  onTooLarge: () => void,
) {
  const { actor } = useApiSnapshot()
  const actorId = actor?.certificate_id
  const [agendaFile, setAgendaFile] = useState<AgendaFile | null>(null)
  const [error, setError] = useState('')
  const [transportFailed, setTransportFailed] = useState(false)
  const selection = useRef<Selection | null>(null)
  const active = useRef(false)
  const callback = useRef(onFields)
  callback.current = onFields
  const headers = () => ({ 'X-Expected-Actor': actorId! })
  const discard = (token?: string) => {
    if (token && actorId) void fetch(`/api/agenda-preflights/${encodeURIComponent(token)}`, {
      method: 'DELETE', credentials: 'same-origin', keepalive: true,
      headers: { 'Content-Type': 'application/json', 'X-Expected-Actor': actorId },
    }).catch(() => { /* The server's fixed TTL also disposes abandoned staging. */ })
  }
  useEffect(() => {
    active.current = enabled
    const dispose = () => {
      active.current = false
      discard(selection.current?.stage?.token)
      selection.current = null
    }
    const restore = (event: PageTransitionEvent) => {
      if (!event.persisted) return
      active.current = enabled
      setAgendaFile(null); setTransportFailed(false); setError('')
    }
    window.addEventListener('pagehide', dispose)
    window.addEventListener('pageshow', restore)
    return () => { window.removeEventListener('pagehide', dispose); window.removeEventListener('pageshow', restore); dispose() }
  }, [enabled, actorId])

  const clear = () => {
    discard(selection.current?.stage?.token)
    selection.current = null
    setAgendaFile(null); setError(''); setTransportFailed(false)
  }
  const select = async (file: File) => {
    if (!enabled || !actorId) return
    if (!/\.(pdf|docx|txt)$/i.test(file.name)) { onUnsupportedFormat(); return }
    if (file.size > 50 * 1024 * 1024) {
      onTooLarge()
      return
    }
    clear()
    const current: Selection = { file, retryToken: crypto.randomUUID() }
    selection.current = current
    const stillCurrent = () => active.current && selection.current === current
    setAgendaFile({ name: file.name, size: file.size, status: 'parsing' })
    try {
      await verifyActor(actorId)
      if (!stillCurrent()) return
      const query = new URLSearchParams({ filename: file.name, retry_token: current.retryToken })
      let stage = await api<Preflight>(`/agenda-preflights?${query}`, {
        method: 'POST', headers: { ...headers(), 'Content-Type': 'application/octet-stream' }, body: file,
      })
      if (!stillCurrent()) { discard(stage.token); return }
      current.stage = stage
      while (stage.status === 'uploaded' || stage.status === 'parsing') {
        // Observation interval only, never a minimum animation or fake success delay.
        await new Promise(resolve => setTimeout(resolve, 200))
        if (!stillCurrent()) return
        stage = await api<Preflight>(`/agenda-preflights/${stage.token}`, { headers: headers() })
        if (!stillCurrent()) return
        current.stage = stage
      }
      await verifyActor(actorId)
      if (!stillCurrent()) return
      if (stage.status !== 'ready' && stage.status !== 'failed') throw new ApiError('response_unreadable', 0)
      if (stage.status === 'ready') callback.current(stage.fields)
      setAgendaFile({ name: file.name, size: file.size, status: stage.status === 'ready' ? 'success' : 'failed' })
    } catch (e) {
      if (!stillCurrent()) return
      setTransportFailed(true)
      setAgendaFile({ name: file.name, size: file.size, status: 'failed' })
      setError(e instanceof Error ? e.message : '议程文件读取未完成，请重试。')
    }
  }

  const beforeSave = async () => {
    const current = selection.current
    if (!current || current.adopted) return
    if (!actorId || !current.stage) throw new Error('议程文件尚未上传成功，请重新上传或移除后手动完成。')
    await verifyActor(actorId)
    try {
      const stage = await api<Preflight>(`/agenda-preflights/${current.stage.token}`, { headers: headers() })
      if (stage.status !== 'ready' && stage.status !== 'failed') throw new ApiError('agenda_preflight_not_finished', 422)
      current.stage = stage
    } catch (e) {
      setError(e instanceof Error ? e.message : '议程暂存已失效，请重新上传。')
      throw e
    }
  }

  const afterSave = async (activityId: string) => {
    const current = selection.current
    if (!current || current.adopted) return
    if (!actorId || !current.stage) throw new Error('议程文件尚未上传成功，请重新上传。')
    await verifyActor(actorId)
    const raw = await api<ActivityMaterial>(`/activities/${encodeURIComponent(activityId)}/agenda-preflights/${current.stage.token}`, {
      method: 'POST', headers: headers(), body: '{}',
    })
    await verifyActor(actorId)
    current.adopted = raw
    // Completion never sends parser suggestions again; onSubmit already persisted
    // the user's reviewed values. Native canonical parsing resumes independently.
  }

  return { agendaFile, error, transportFailed, select, clear, beforeSave, afterSave,
    hasSuggestions: Object.keys(selection.current?.stage?.fields ?? {}).length > 0,
    loading: agendaFile?.status === 'parsing',
    blocking: agendaFile?.status === 'parsing' || transportFailed }
}
