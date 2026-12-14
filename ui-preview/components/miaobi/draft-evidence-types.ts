import type { ActivityFormData } from './activity-form-types'
import type { DraftTone } from './data'

// ─── Draft blocks & versions ───────────────────────────────────

export type DraftBlock = { heading: string; body: string }

/** Immutable snapshot of one complete draft output. */
export type DraftVersion = {
  id: string
  activityId: string
  draftType: DraftTone
  ordinal: number
  parentVersionId: string | null
  sourceMessageId: string | null
  blocks: DraftBlock[]
  /** Materialized full text at version creation time. */
  fullText: string
  createdAt: number
}

// ─── Selection anchor ──────────────────────────────────────────

export type SelectionAnchor = {
  sourceVersionId: string
  selectedText: string
  startOffset: number | null
  endOffset: number | null
  prefixContext: string
  suffixContext: string
  messageId?: string
}

// ─── Message attachments ───────────────────────────────────────

export type MessageAttachmentSnapshot = {
  clientAttachmentId: string
  originalFileName: string
  mimeType: string
  extension: string
  sizeBytes: number | null
  uploadSourceScope: 'composer'
  activityId: string
  draftType: DraftTone
  messageId?: string
  respondingToVersionId: string | null
  selectionAnchor?: SelectionAnchor
}

// ─── Copy behavior (raw facts, no excellence policy) ────────────

export type CopyMethod = 'button' | 'manual'

export type CopyTextAnchor = {
  startOffset: number | null
  endOffset: number | null
  prefixContext: string
  suffixContext: string
}

export type CopyBehaviorEvent = {
  id: string
  sourceVersionId: string
  method: CopyMethod
  copiedText: string
  copiedCharCount: number
  sourceVersionCharCount: number
  copiedRatio: number
  timestamp: number
  anchor?: CopyTextAnchor
}

// ─── Excellent exemplar contract ───────────────────────────────

export type ExemplarBasis = 'version' | 'composed'

export type ExemplarProvenancePiece =
  | {
      kind: 'version'
      versionId: string
      textRange?: { start: number; end: number }
    }
  | {
      kind: 'local-revision'
      revisionId: string
      sourceVersionId: string
      textRange?: { start: number; end: number }
    }
  | {
      kind: 'segment'
      label: string
      derivedFrom: ExemplarProvenancePiece[]
    }

/** Frozen reference snapshot used when user picks a historical draft as exemplar. */
export type ExcellentExemplarSnapshot = {
  id: string
  /** Source work item — example draft id or activity×draft composite key. */
  sourceWorkItemId: string
  sourceActivityTitle: string
  draftType: DraftTone
  materializedFullText: string
  basis: ExemplarBasis
  provenance: ExemplarProvenancePiece[]
  frozenAt: number
}

/** Client-side reference when user uploads a local sample file in prep card. */
export type LocalSampleUploadRef = {
  clientUploadId: string
  originalFileName: string
  mimeType: string
  extension: string
  sizeBytes: number
  uploadedAt: number
  activityId: string
  draftType: DraftTone
  source: 'upload'
}

// ─── Conversation turns ────────────────────────────────────────

export type UserTurn = {
  kind: 'user'
  id: string
  text: string
  attachments?: MessageAttachmentSnapshot[]
  selectionAnchor?: SelectionAnchor
  /** Latest complete version the user had seen when sending; or anchor's version. */
  respondingToVersionId: string | null
}

export type AgentNoteTurn = {
  kind: 'agent-note'
  id: string
  text: string
}

/** Complete draft output — always creates a new immutable Version. */
export type AgentDraftVersionTurn = {
  kind: 'agent-draft'
  id: string
  version: DraftVersion
  blocks: DraftBlock[]
}

/** Partial rewrite tied to a selection — NOT a new complete Version. */
export type AgentLocalRevisionTurn = {
  kind: 'agent-local-revision'
  id: string
  text: string
  anchor: SelectionAnchor
  sourceVersionId: string
}

export type Turn =
  | UserTurn
  | AgentNoteTurn
  | AgentDraftVersionTurn
  | AgentLocalRevisionTurn

export type ConvEvidenceState = {
  copyEvents: CopyBehaviorEvent[]
}

// ─── GovWriter draft generation request (frontend mock boundary) ─

export type GovWriterSampleReference =
  | { kind: 'none' }
  | { kind: 'history'; snapshot: ExcellentExemplarSnapshot }
  | { kind: 'upload'; uploadRef: LocalSampleUploadRef }

export type GovWriterDraftPrepRequirements = {
  role: string
  customRole: string
  customName: string
  duration: string
  wordCount: string
  series: 'yes' | 'no' | null
}

/** Structured mock generation request — display seed text is separate from this contract. */
export type GovWriterDraftGenerationRequest = {
  activityId: string
  draftType: DraftTone
  triggeringMessage: {
    id: string
    displayText: string
    attachments?: MessageAttachmentSnapshot[]
    selectionAnchor?: SelectionAnchor
    respondingToVersionId: string | null
  }
  activityContext: ActivityFormData | null
  prep: GovWriterDraftPrepRequirements
  sampleReference: GovWriterSampleReference
}
