'use client'

const digestCache = new WeakMap<File, Promise<string>>()

export function fileSelectionKey(file: File): string {
  return `${file.name}\u0000${file.size}\u0000${file.lastModified}`
}

export function fileContentSha256(file: File): Promise<string> {
  const cached = digestCache.get(file)
  if (cached) return cached
  const digest = file.arrayBuffer().then(async (bytes) => {
    const value = await crypto.subtle.digest('SHA-256', bytes)
    return Array.from(new Uint8Array(value), (byte) => byte.toString(16).padStart(2, '0')).join('')
  })
  digestCache.set(file, digest)
  return digest
}
