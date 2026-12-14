'use client'

import { useMemo, useRef, useState } from 'react'
import { ArrowUp, CornerDownRight, Paperclip, X } from 'lucide-react'

import { hostMeaningfulAdditionRanges } from '@/lib/host-version-diff'
import { cn } from '@/lib/utils'
import type { SelectionAnchor } from './selection-anchor'
import {
  HostDraftPanel,
  type HostDraftAnnotation,
  type HostDraftEvidence,
} from './host-draft-panel'
import styles from './draft-panel.module.css'

const BASE_TEXT = `栖澜科创园设备更新交流会主持稿
主持人：罗宁川

各位领导、各位嘉宾，大家上午好。欢迎各位莅临本次交流会。

下面，有请栖澜产业研究院副院长闻澈致辞。感谢闻院长的分享，本环节告一段落。

随后，有请溪塘装备公司总经理助理唐若澄介绍项目合作安排。

接下来，我们进入设备更新与融资协同研讨环节。`

const PREVIEW_TEXT = `栖澜科创园设备更新交流会主持稿
主持人：罗宁川

各位领导、各位嘉宾，大家上午好。欢迎各位莅临本次交流会。

下面，有请栖澜产业研究院副院长闻澈先生致辞。感谢闻院长的分享，本环节告一段落。

随后，有请溪塘装备公司总经理助理唐若澄女士介绍项目合作安排。

接下来，请首席财务官池亦行先生参加设备更新与融资协同研讨。`

function annotation(
  id: string,
  occurrence: string,
  state: HostDraftAnnotation['state'],
  evidence?: HostDraftEvidence,
): HostDraftAnnotation {
  const start = PREVIEW_TEXT.indexOf(occurrence) + occurrence.length - 2
  return { id, start, end: start + 2, state, evidence }
}

const PREVIEW_ANNOTATIONS: HostDraftAnnotation[] = [
  annotation('guo-honorific', '闻澈先生', 'pending', {
    classification: '参考公开资料推测',
    title: '模拟活动资料',
    description: '模拟人物资料中有可对照的姓名。本地预览演示有出处的推测。',
    url: '/evidence.txt',
  }),
  annotation('liu-honorific', '唐若澄女士', 'pending', {
    classification: '公开资料明确记载',
    title: '模拟机构人物信息',
    description: '模拟机构资料在完整职务及姓名后使用“女士”。',
  }),
  annotation('wang-honorific', '池亦行先生', 'reviewed'),
]

export function HostDraftPanelPreview() {
  const [quote, setQuote] = useState<SelectionAnchor | null>(null)
  const [message, setMessage] = useState('')
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const diffRanges = useMemo(
    () => hostMeaningfulAdditionRanges(BASE_TEXT, PREVIEW_TEXT),
    [],
  )

  const askSelection = (anchor: SelectionAnchor) => {
    setQuote(anchor)
    window.requestAnimationFrame(() => inputRef.current?.focus())
  }

  return <main className="min-h-screen bg-[#fcfdfe] px-8 py-12 text-[#30353d]">
    <div className="mx-auto max-w-[960px]">
      <div className={styles.draftPanelMessage}>
        <div className={styles.agentLabel}>
          {/* The original PNG is served directly to preserve the supplied brand artwork. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/govwriter-wordmark.png" alt="稿主任" width={340} height={260} />
          <span>主持稿交互预览</span>
        </div>
        <HostDraftPanel
          versionNo={4}
          baseVersionNo={1}
          text={PREVIEW_TEXT}
          diffRanges={diffRanges}
          annotations={PREVIEW_ANNOTATIONS}
          workVersionId="draft-panel-preview-v4"
          onCopy={(cleanText) => navigator.clipboard.writeText(cleanText)}
          onAnnotationCommit={() => {
            // The panel retains the edit in component state for this preview.
          }}
          onAskSelection={askSelection}
          resolveSelectionEvidence={(anchor) => anchor.selectedText.includes('本次交流会')
            ? {
                classification: '事实依据',
                title: '活动议程 · 第 1 项',
                description: '来自用户上传的《交流会议程》，对应“活动开场及嘉宾介绍”。',
              }
            : null}
        />
      </div>
      <p className={styles.wordCount}>{(PREVIEW_TEXT.match(/\p{Script=Han}/gu) ?? []).length} 个汉字</p>

      <div className={styles.draftPreviewComposer} aria-label="告诉稿主任你想怎么改">
        {quote && <div className={styles.quote}>
          <div className={styles.quoteRow}>
            <CornerDownRight className={styles.quoteIcon} strokeWidth={2} aria-hidden />
            <span className={styles.quoteText}>
              <span className="line-clamp-2 break-words">&ldquo;{quote.selectedText}&rdquo;</span>
            </span>
            <button
              type="button"
              onClick={() => setQuote(null)}
              aria-label="取消引用"
              className={cn(styles.control, styles.clearQuote)}
            >
              <X className="size-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>}
        <div className={styles.draftPreviewComposerRow}>
          <button type="button" className={cn(styles.control, styles.iconButton)} aria-label="添加材料" disabled>
            <Paperclip className="size-4" strokeWidth={1.65} />
          </button>
          <textarea
            ref={inputRef}
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={1}
            className={styles.draftPreviewTextarea}
            placeholder="选取正文可引用到这里 · 输入仅供预览"
          />
          <button type="button" className={cn(styles.control, styles.send)} aria-label="发送" disabled>
            <ArrowUp className={styles.sendIcon} strokeWidth={2} />
          </button>
        </div>
      </div>
    </div>
  </main>
}
