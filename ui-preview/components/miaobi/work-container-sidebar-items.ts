export type WorkContainerSidebarKind = 'activity' | 'standalone_ppt'

/** Sidebar 统一展示项：Activity container 与 standalone PPT virtual container */
export type WorkContainerSidebarItem = {
  id: string
  kind: WorkContainerSidebarKind
  title: string
  pinnedAt?: number
  naturalOrder: number
}
