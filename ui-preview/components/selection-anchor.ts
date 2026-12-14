export type SelectionAnchor = {
  sourceVersionId: string
  selectedText: string
  startOffset: number | null
  endOffset: number | null
  prefixContext: string
  suffixContext: string
  messageId?: string
}
