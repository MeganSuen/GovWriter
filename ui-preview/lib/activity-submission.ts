'use client'
import { useEffect, useRef, useState } from 'react'
import { ACTIVITY_FORM_DEFAULT, type ActivityFormData } from '@/components/miaobi/activity-form-types'
import { api, ApiError, dispatchActivity, formForUi, formValuesForUi, prepareActivity, useApiSnapshot, verifyActor, type ApiActivity, type ApiForm } from './activity-api'
import { pendingForActor, type PendingActivity } from './activity-pending'

export function useActivitySubmission(target: string | null) {
  const { actor } = useApiSnapshot()
  const actorId = actor?.certificate_id
  const current = useRef<ApiActivity | undefined>(undefined)
  const [initial, setInitial] = useState<{ form: ActivityFormData; unresolved: boolean } | null>(null)
  const [error, setError] = useState('')
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    let alive = true
    setInitial(null); setError(''); current.current = undefined
    if (!actorId) return
    void (async () => {
      await verifyActor(actorId)
      const pending = pendingForActor(actorId)
      if (pending && pending.target !== target) throw new Error('本页有另一项保存尚未确认，请先使用上方恢复提示处理。')
      const saved = target ? await api<ApiActivity>(`/activities/${encodeURIComponent(target)}`) : undefined
      if (!alive) return
      const submitted = pending ? JSON.parse(pending.body).form as ApiForm : null
      // The original condition remains binding even if GET now returns a later edit.
      current.current = saved && pending ? { ...saved, form: submitted!, revision: pending.ifMatch! } : saved
      setInitial({ form: submitted ? formValuesForUi(submitted, target ?? 'new') : saved ? formForUi(saved) : ACTIVITY_FORM_DEFAULT, unresolved: !!pending })
    })().catch(err => { if (alive) setError(err instanceof Error ? err.message : '无法读取活动。') })
    return () => { alive = false }
  }, [actorId, target, attempt])
  const submit = async (form: ActivityFormData): Promise<ActivityFormData & { activityId: string }> => {
    if (!actorId) throw new ApiError('session_invalid', 401)
    await verifyActor(actorId)
    let pending: PendingActivity | null = pendingForActor(actorId)
    if (pending && pending.target !== (current.current?.activity_id ?? target)) throw new Error('请先处理另一项尚未确认的保存。')
    if (!pending) {
      if (target && current.current?.activity_id !== target) throw new ApiError('resource_unavailable', 404)
      pending = prepareActivity(form, actorId, current.current)
    }
    const saved = await dispatchActivity(pending)
    current.current = saved
    return formForUi(saved)
  }
  return { initial, error, submit, retryLoad: () => setAttempt(v => v + 1) }
}
