import { MOCK_EXAMPLE_ACTIVITIES } from './data'
import type { DraftTone } from './data'
import type { ExcellentExemplarSnapshot } from './draft-evidence-types'
import { nextEvidenceId } from './draft-evidence-utils'

const TONE_BY_LABEL: Record<string, DraftTone> = {
  主持稿: 'host',
  致辞稿: 'speech',
  通讯稿: 'news',
}

/** Mock full text bodies for example drafts (immutable exemplar source material). */
const EXAMPLE_DRAFT_BODIES: Record<string, string> = {
  d1: '【开场白】\n\n尊敬的各位嘉宾，大家下午好！欢迎莅临本次客户答谢会。在过去的一年里，承蒙各位的信任与支持，我们取得了令人鼓舞的成绩。\n\n【议程介绍】\n\n本次活动共分三个环节：领导致辞、客户代表发言、答谢晚宴。',
  d2: '【开场致辞】\n\n感谢各位嘉宾百忙之中赶来，一年来承蒙大家的信任与支持，我们倍感振奋。今天，我想借这个机会，向各位汇报我们最新的进展与展望。',
  d3: '【开场】\n\n欢迎各位领导莅临我行进行调研视察，本次安排如下：首先参观营业大厅，随后进行座谈交流。',
  d4: '【活动综述】\n\n2025年7月15日，年度创新成果发布会在总部多功能厅隆重举行。本次发布会集中展示了过去一年的创新成果与战略布局，汇聚了来自各部门的核心团队。',
  d5: '【开场】\n\n各位同事，大家上午好，本次季度复盘会正式开始。首先请各条线汇报本季度重点指标完成情况。',
  d6: '【开场白】\n\n欢迎各位新同事加入这个大家庭，今天是大家与公司共同成长的第一天。接下来我们将进行入职培训与团队破冰。',
  d7: '【致辞】\n\n亲爱的新同事们，你们的到来为公司注入了新的活力。希望你们在这里找到归属，实现价值。',
  d8: '【开场】\n\n尊敬的各位领导、来宾，今天我们相聚于此，共同见证这一重要时刻——战略合作协议签署仪式正式开始。',
  d9: '【活动综述】\n\n2025年3月18日，双方正式签署战略合作协议，开启深度合作新篇章。本次签约标志着双方在多个领域的全面协同进入新阶段。',
}

/**
 * ea5/d7 demonstrates composed exemplar: v2 base + two local segment overrides.
 * The snapshot is a materialized full text, NOT a user-visible v3.
 */
const COMPOSED_EXEMPLAR = {
  draftId: 'd7',
  baseVersionId: 'mock-ver-ea5-speech-v2',
  segments: [
    {
      label: 'opening',
      text: '亲爱的新同事们，欢迎加入！',
      from: 'version' as const,
      refId: 'mock-ver-ea5-speech-v2',
      range: { start: 0, end: 15 },
    },
    {
      label: 'body-local-a',
      text: '公司将为你们提供系统的成长路径与导师支持，帮助你们快速融入团队。',
      from: 'local' as const,
      refId: 'mock-lrev-ea5-a',
    },
    {
      label: 'closing-local-b',
      text: '期待与你们一起，创造更多精彩。',
      from: 'local' as const,
      refId: 'mock-lrev-ea5-b',
    },
  ],
}

function buildComposedText(): string {
  return COMPOSED_EXEMPLAR.segments.map((s) => s.text).join('\n\n')
}

function materializeExemplar(
  activityId: string,
  activityTitle: string,
  draftId: string,
  label: string,
): ExcellentExemplarSnapshot | null {
  const draftType = TONE_BY_LABEL[label] ?? 'host'
  const workItemId = `${activityId}:${draftId}`

  if (draftId === COMPOSED_EXEMPLAR.draftId) {
    return {
      id: nextEvidenceId('exsnap'),
      sourceWorkItemId: workItemId,
      sourceActivityTitle: activityTitle,
      draftType,
      materializedFullText: buildComposedText(),
      basis: 'composed',
      provenance: COMPOSED_EXEMPLAR.segments.map((seg) => {
        if (seg.from === 'version') {
          return {
            kind: 'version' as const,
            versionId: seg.refId,
            textRange: seg.range,
          }
        }
        return {
          kind: 'local-revision' as const,
          revisionId: seg.refId,
          sourceVersionId: COMPOSED_EXEMPLAR.baseVersionId,
          textRange: seg.range,
        }
      }),
      frozenAt: Date.now(),
    }
  }

  const body = EXAMPLE_DRAFT_BODIES[draftId]
  if (!body) return null

  const versionId = `mock-ver-${draftId}`

  return {
    id: nextEvidenceId('exsnap'),
    sourceWorkItemId: workItemId,
    sourceActivityTitle: activityTitle,
    draftType,
    materializedFullText: body,
    basis: 'version',
    provenance: [{ kind: 'version', versionId }],
    frozenAt: Date.now(),
  }
}

const EXEMPLAR_BY_KEY = new Map<string, ExcellentExemplarSnapshot>()

function ensureRegistry() {
  if (EXEMPLAR_BY_KEY.size > 0) return
  for (const activity of MOCK_EXAMPLE_ACTIVITIES) {
    for (const draft of activity.drafts) {
      const key = `${activity.id}:${draft.id}`
      const snap = materializeExemplar(activity.id, activity.title, draft.id, draft.label)
      if (snap) {
        EXEMPLAR_BY_KEY.set(key, snap)
      }
    }
  }
}

/** Returns a deep-frozen copy of the current excellent exemplar snapshot for a historical draft. */
export function getExcellentExemplarSnapshot(
  activityId: string,
  draftId: string,
): ExcellentExemplarSnapshot | null {
  ensureRegistry()
  const key = `${activityId}:${draftId}`
  const snap = EXEMPLAR_BY_KEY.get(key)
  if (!snap) return null
  return structuredClone(snap)
}

export type HistoryDraftSelection = {
  name: string
  activityId: string
  draftId: string
  exemplarSnapshot: ExcellentExemplarSnapshot
}

export function resolveHistoryDraftSelection(
  activityId: string,
  draftId: string,
  displayName: string,
): HistoryDraftSelection | null {
  const snap = getExcellentExemplarSnapshot(activityId, draftId)
  if (!snap) return null
  return {
    name: displayName,
    activityId,
    draftId,
    exemplarSnapshot: snap,
  }
}
