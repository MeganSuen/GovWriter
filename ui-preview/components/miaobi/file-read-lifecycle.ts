/**
 * IMPLEMENTATION_ONLY — UI mock file read lifecycle for GovWriter TEXT surfaces.
 * NOT RawAsset / ExtractedSnapshot / real upload or parser runtime.
 */

export type FileReadLifecyclePhase =
  | 'uploading'
  | 'reading'
  | 'ready'
  | 'upload_failed'
  | 'read_failed'

export const FILE_READ_PHASE_LABEL: Record<FileReadLifecyclePhase, string> = {
  uploading: '正在上传',
  reading: '小孙正在读取',
  ready: '已读取',
  upload_failed: '上传失败',
  read_failed: '读取失败',
}

/** Phases where the file must not participate in user actions. */
export function isFileReadBlocking(phase: FileReadLifecyclePhase): boolean {
  return phase !== 'ready'
}

export function isFileReadReady(phase: FileReadLifecyclePhase): boolean {
  return phase === 'ready'
}

export function isFileReadFailed(phase: FileReadLifecyclePhase): boolean {
  return phase === 'upload_failed' || phase === 'read_failed'
}

export function isFileReadActive(phase: FileReadLifecyclePhase): boolean {
  return phase === 'uploading' || phase === 'reading'
}

/** Block prep-card confirm while a local sample upload is not yet ready (or failed). */
export function isPrepLocalSampleUploadBlocking(
  phase: FileReadLifecyclePhase | null | undefined,
): boolean {
  return phase != null && isFileReadBlocking(phase)
}

type MockFailureBranch = 'upload' | 'read' | null

/** DEV-only deterministic failure branches — inactive in production builds. */
export function getDevMockFileReadFailure(fileName: string): MockFailureBranch {
  if (process.env.NODE_ENV === 'production') return null
  if (fileName === '__govwriter_upload_fail__.txt') return 'upload'
  if (fileName === '__govwriter_read_fail__.txt') return 'read'
  return null
}

const MOCK_UPLOAD_MS = 700
const MOCK_READ_MS = 900

function delay(ms: number, signal: { cancelled: boolean }): Promise<void> {
  return new Promise((resolve) => {
    window.setTimeout(() => {
      if (!signal.cancelled) resolve()
    }, ms)
  })
}

/**
 * Runs the local mock lifecycle: uploading → reading → ready (or failure).
 * Returns a cancel function; safe to call after completion.
 */
export function startMockFileReadLifecycle(
  fileName: string,
  onPhaseChange: (phase: FileReadLifecyclePhase) => void,
): () => void {
  const signal = { cancelled: false }
  const failure = getDevMockFileReadFailure(fileName)

  onPhaseChange('uploading')

  void (async () => {
    await delay(MOCK_UPLOAD_MS, signal)
    if (signal.cancelled) return

    if (failure === 'upload') {
      onPhaseChange('upload_failed')
      return
    }

    onPhaseChange('reading')
    await delay(MOCK_READ_MS, signal)
    if (signal.cancelled) return

    if (failure === 'read') {
      onPhaseChange('read_failed')
      return
    }

    onPhaseChange('ready')
  })()

  return () => {
    signal.cancelled = true
  }
}
