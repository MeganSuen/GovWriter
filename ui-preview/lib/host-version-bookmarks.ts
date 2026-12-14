import type { HostConversationTurn, HostConversationVersion } from './host-generation'

export type HostVersionBookmark = {
  workVersionId: string
  versionNo: number
  note: string
}

function shortRequestNote(value: string) {
  const normalized = value
    .replace(/\s+/gu, ' ')
    .trim()
    .replace(/^(?:请你|请将|请把|麻烦|帮我|请)+/u, '')
    .replace(/^基于(?:第)?\s*v?\d+\s*(?:版|版本)?(?:进行)?(?:修改)?/iu, '')
    .replace(/^[,，。！？!?;；:：、\s]+/u, '')
    .replace(/[。！？!?].*$/u, '')
    .trim()
  const characters = Array.from(normalized)
  if (characters.length === 0) return '修改稿'
  return characters.slice(0, 10).join('')
}

export function hostVersionBookmarks(
  versions: HostConversationVersion[],
  turns: HostConversationTurn[],
): HostVersionBookmark[] {
  const turnByRun = new Map(turns.map(turn => [turn.work_run_id, turn]))
  return [...versions]
    .sort((left, right) => left.version_no - right.version_no)
    .map(version => ({
      workVersionId: version.work_version_id,
      versionNo: version.version_no,
      note: version.version_no === 1
        ? '首稿'
        : shortRequestNote(turnByRun.get(version.work_run_id)?.message.body ?? ''),
    }))
}
