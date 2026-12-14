export type HostDraftEvidence = {
  classification: '事实依据' | '公开资料明确记载' | '参考公开资料推测' | '普通组织语言'
  title: string
  description: string
  url?: string
}

export type HostDraftAnnotation = {
  id: string
  start: number
  end: number
  state: 'pending' | 'reviewed'
  evidence?: HostDraftEvidence
}

export type HostDraftEvidenceRange = {
  start: number
  end: number
  evidence: HostDraftEvidence
}

/**
 * Optional projection supplied with a formal WorkVersion. The UI never infers
 * a revision base, honorific status, or evidence source when this is absent.
 */
export type HostDraftPresentation = {
  base_work_version_id: string | null
  annotations: HostDraftAnnotation[]
  evidence_ranges: HostDraftEvidenceRange[]
}
