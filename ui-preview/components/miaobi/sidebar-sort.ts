/** Sidebar 显示顺序：pinned 区在前（pinnedAt 降序），unpinned 区保持 naturalOrder */
export function sortSidebarItems<T extends { pinnedAt?: number; naturalOrder: number }>(
  items: readonly T[],
): T[] {
  return [...items].sort((a, b) => {
    const aPinned = a.pinnedAt != null
    const bPinned = b.pinnedAt != null
    if (aPinned !== bPinned) return aPinned ? -1 : 1
    if (aPinned && bPinned) return b.pinnedAt! - a.pinnedAt!
    return a.naturalOrder - b.naturalOrder
  })
}
