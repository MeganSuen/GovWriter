import type { ActivityFormData } from './activity-form-types'
import type { DraftTone } from './data'
import type {
  GovWriterDraftGenerationRequest,
  GovWriterDraftPrepRequirements,
  GovWriterSampleReference,
  UserTurn,
} from './draft-evidence-types'
import type { PrepState } from './workspace-session-store'

export function isValidSampleValue(sample: PrepState['sample']): boolean {
  if (!sample) return false
  if (sample.source === 'upload') return !!sample.uploadRef
  if (sample.source === 'history') return !!sample.exemplarSnapshot
  return false
}

export function prepStateToRequirements(prep: PrepState): GovWriterDraftPrepRequirements {
  return {
    role: prep.role,
    customRole: prep.customRole,
    customName: prep.customName,
    duration: prep.duration,
    wordCount: prep.wordCount,
    series: prep.series,
  }
}

export function sampleValueToReference(
  sample: PrepState['sample'],
): GovWriterSampleReference {
  if (!sample) return { kind: 'none' }
  if (sample.source === 'history' && sample.exemplarSnapshot) {
    return { kind: 'history', snapshot: sample.exemplarSnapshot }
  }
  if (sample.source === 'upload' && sample.uploadRef) {
    return { kind: 'upload', uploadRef: sample.uploadRef }
  }
  return { kind: 'none' }
}

export function buildGovWriterDraftGenerationRequest(params: {
  activityId: string
  draftType: DraftTone
  userTurn: UserTurn
  prep: PrepState
  activityContext: ActivityFormData | null
}): GovWriterDraftGenerationRequest {
  return {
    activityId: params.activityId,
    draftType: params.draftType,
    triggeringMessage: {
      id: params.userTurn.id,
      displayText: params.userTurn.text,
      attachments: params.userTurn.attachments,
      selectionAnchor: params.userTurn.selectionAnchor,
      respondingToVersionId: params.userTurn.respondingToVersionId,
    },
    activityContext: params.activityContext,
    prep: prepStateToRequirements(params.prep),
    sampleReference: sampleValueToReference(params.prep.sample),
  }
}
