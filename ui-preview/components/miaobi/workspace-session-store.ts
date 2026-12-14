import type { ExcellentExemplarSnapshot, LocalSampleUploadRef } from './draft-evidence-types'
import type { FileReadLifecyclePhase } from './file-read-lifecycle'

export type SampleValue = {
  name: string
  source: 'upload' | 'history'
  uploadRef?: LocalSampleUploadRef
  exemplarSnapshot?: ExcellentExemplarSnapshot
  historyRef?: { activityId: string; draftId: string }
} | null

export type WorkspaceAttachment = {
  id: string
  name: string
  ext: string
  sizeBytes: number | null
  readPhase: FileReadLifecyclePhase
  _mockLocalFile?: File
}

export type PrepState = {
  role: string
  customRole: string
  customName: string
  duration: string
  sample: SampleValue
  wordCount: string
  series: 'yes' | 'no' | null
}

export function makeEmptyPrep(): PrepState {
  return {
    role: '',
    customRole: '',
    customName: '',
    duration: '',
    sample: null,
    wordCount: '',
    series: null,
  }
}
