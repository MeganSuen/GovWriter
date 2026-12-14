/**
 * Per-tab Host composer drafts.
 *
 * Session storage owns the small draft index, while IndexedDB holds File
 * objects so a browser refresh can restore them. Closing the tab/browser drops
 * the session index, making those files unavailable to the next session.
 */
export type HostComposerDraftAttachment = {
  id: string
  name: string
  ext: string
  sizeBytes: number | null
  readPhase: 'ready'
  _mockLocalFile: File
}

export type HostComposerDraft = {
  message: string
  attachments: HostComposerDraftAttachment[]
}

type StoredAttachment = Omit<HostComposerDraftAttachment, '_mockLocalFile'> & {
  storageId: string
  type: string
  lastModified: number
}

type StoredDraft = {
  message: string
  attachments: StoredAttachment[]
}

const INDEX_KEY = 'govwriter.host-composer-drafts.v1'
const SESSION_KEY = 'govwriter.host-composer-session-id.v1'
const DATABASE = 'govwriter-host-composer-session-v1'
const STORE = 'files'
const drafts = new Map<string, HostComposerDraft>()
let persistenceQueue = Promise.resolve()

function key(actorId: string, workItemId: string) {
  return `${actorId}\u0000${workItemId}`
}

function browserStorage(): Storage | null {
  try { return typeof window === 'undefined' ? null : window.sessionStorage }
  catch { return null }
}

function sessionId(): string | null {
  const storage = browserStorage()
  if (!storage) return null
  try {
    const existing = storage.getItem(SESSION_KEY)
    if (existing) return existing
    const created = crypto.randomUUID()
    storage.setItem(SESSION_KEY, created)
    return created
  } catch { return null }
}

function readIndex(): Record<string, StoredDraft> {
  const storage = browserStorage()
  if (!storage) return {}
  try {
    const parsed = JSON.parse(storage.getItem(INDEX_KEY) ?? '{}')
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    return parsed as Record<string, StoredDraft>
  } catch { return {} }
}

function writeIndex(index: Record<string, StoredDraft>) {
  const storage = browserStorage()
  if (!storage) return
  try {
    if (Object.keys(index).length) storage.setItem(INDEX_KEY, JSON.stringify(index))
    else storage.removeItem(INDEX_KEY)
  } catch { /* In-memory navigation recovery remains available. */ }
}

function openDatabase(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  return new Promise((resolve) => {
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE)
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
}

function storageIdFor(attachmentId: string) {
  const currentSession = sessionId()
  return currentSession ? `${currentSession}:${attachmentId}` : attachmentId
}

async function putFiles(writes: { storageId: string; file: File }[], removed: string[]) {
  const database = await openDatabase()
  if (!database) return
  await new Promise<void>((resolve) => {
    const transaction = database.transaction(STORE, 'readwrite')
    const store = transaction.objectStore(STORE)
    for (const write of writes) store.put(write.file, write.storageId)
    for (const storageId of removed) store.delete(storageId)
    transaction.oncomplete = () => resolve()
    transaction.onerror = () => resolve()
    transaction.onabort = () => resolve()
  })
  database.close()
}

async function getFile(storageId: string, metadata: StoredAttachment): Promise<File | null> {
  const database = await openDatabase()
  if (!database) return null
  const value = await new Promise<unknown>((resolve) => {
    const request = database.transaction(STORE, 'readonly').objectStore(STORE).get(storageId)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => resolve(null)
  })
  database.close()
  if (typeof File !== 'undefined' && value instanceof File) return value
  if (typeof Blob !== 'undefined' && value instanceof Blob && typeof File !== 'undefined') {
    return new File([value], metadata.name, {
      type: metadata.type,
      lastModified: metadata.lastModified,
    })
  }
  return null
}

export function readHostComposerDraft(actorId: string, workItemId: string): HostComposerDraft {
  const draft = drafts.get(key(actorId, workItemId))
  return draft
    ? { message: draft.message, attachments: [...draft.attachments] }
    : { message: '', attachments: [] }
}

export async function restoreHostComposerDraft(
  actorId: string,
  workItemId: string,
): Promise<HostComposerDraft> {
  const inMemory = drafts.get(key(actorId, workItemId))
  if (inMemory) return { message: inMemory.message, attachments: [...inMemory.attachments] }
  const stored = readIndex()[key(actorId, workItemId)]
  if (!stored || typeof stored.message !== 'string' || !Array.isArray(stored.attachments)) {
    return { message: '', attachments: [] }
  }
  await persistenceQueue
  const attachments: HostComposerDraftAttachment[] = []
  for (const metadata of stored.attachments) {
    if (!metadata || metadata.readPhase !== 'ready' || typeof metadata.storageId !== 'string' ||
        typeof metadata.id !== 'string' || typeof metadata.name !== 'string' ||
        typeof metadata.ext !== 'string') continue
    const file = await getFile(metadata.storageId, metadata)
    if (file) attachments.push({
      id: metadata.id,
      name: metadata.name,
      ext: metadata.ext,
      sizeBytes: metadata.sizeBytes,
      readPhase: 'ready',
      _mockLocalFile: file,
    })
  }
  const restored = { message: stored.message, attachments }
  drafts.set(key(actorId, workItemId), restored)
  return { message: restored.message, attachments: [...restored.attachments] }
}

export function writeHostComposerDraft(
  actorId: string,
  workItemId: string,
  draft: HostComposerDraft,
) {
  if (!actorId || !workItemId) return
  const draftKey = key(actorId, workItemId)
  const stored = { message: draft.message, attachments: [...draft.attachments] }
  if (!stored.message && stored.attachments.length === 0) drafts.delete(draftKey)
  else drafts.set(draftKey, stored)

  const index = readIndex()
  const previousIds = (index[draftKey]?.attachments ?? []).map((attachment) => attachment.storageId)
  const metadata = stored.attachments.map((attachment) => ({
    id: attachment.id,
    name: attachment.name,
    ext: attachment.ext,
    sizeBytes: attachment.sizeBytes,
    readPhase: 'ready' as const,
    storageId: storageIdFor(attachment.id),
    type: attachment._mockLocalFile.type,
    lastModified: attachment._mockLocalFile.lastModified,
  }))
  if (!stored.message && metadata.length === 0) delete index[draftKey]
  else index[draftKey] = { message: stored.message, attachments: metadata }
  writeIndex(index)
  const nextIds = new Set(metadata.map((attachment) => attachment.storageId))
  const removed = previousIds.filter((storageId) => !nextIds.has(storageId))
  const writes = stored.attachments.map((attachment, index) => ({
    storageId: metadata[index].storageId,
    file: attachment._mockLocalFile,
  }))
  persistenceQueue = persistenceQueue.then(() => putFiles(writes, removed))
}

export function clearHostComposerDrafts() {
  drafts.clear()
  const index = readIndex()
  const storageIds = Object.values(index).flatMap((draft) =>
    Array.isArray(draft.attachments)
      ? draft.attachments.map((attachment) => attachment.storageId).filter(Boolean)
      : [],
  )
  const storage = browserStorage()
  try {
    storage?.removeItem(INDEX_KEY)
    storage?.removeItem(SESSION_KEY)
  } catch { /* Memory has already been cleared. */ }
  persistenceQueue = persistenceQueue.then(() => putFiles([], storageIds))
}
