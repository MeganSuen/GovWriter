const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { loadTransport } = require('./transport-support.cjs')

function changedText(diff, base, next) {
  const ranges = diff.hostMeaningfulAdditionRanges(base, next)
  return diff.hostTextSegments(next, ranges)
    .filter(segment => segment.changed)
    .map(segment => segment.text)
    .join('|')
}

test('meaningful diff ignores whitespace and ordinary punctuation-only changes', () => {
  const { versionDiff } = loadTransport()
  assert.deepEqual(
    Array.from(versionDiff.hostMeaningfulAdditionRanges('欢迎各位领导。', '欢迎  各位领导！')),
    [],
  )
})

test('meaningful diff highlights additions and replacements but not pure deletions', () => {
  const { versionDiff } = loadTransport()
  assert.match(changedText(versionDiff, '欢迎丁总出席。', '欢迎赵总出席。'), /赵/u)
  assert.match(changedText(versionDiff, '下面进入交流环节。', '下面请赵总进入交流环节。'), /赵总/u)
  assert.equal(changedText(versionDiff, '欢迎张总和李总出席。', '欢迎张总出席。'), '')
})

test('meaningful diff preserves numeric punctuation as part of a factual change', () => {
  const { versionDiff } = loadTransport()
  const changed = changedText(versionDiff, '同比增长10.5%。', '同比增长11.5%。')
  assert.match(changed, /11/u)
  assert.match(changed, /5/u)
})

test('meaningful diff remains bounded for an unusually long full rewrite', () => {
  const { versionDiff } = loadTransport()
  const base = Array.from({ length: 2500 }, (_, index) => `原第${index}项`).join('，')
  const next = Array.from({ length: 2500 }, (_, index) => `新第${index}项`).join('，')
  const ranges = Array.from(versionDiff.hostMeaningfulAdditionRanges(base, next))
  assert.ok(ranges.length > 0)
  assert.ok(ranges.every(range => range.start >= 0 && range.end <= next.length))
})

test('version bookmarks are ordered, bounded to ten characters and derived without AI', () => {
  const { versionBookmarks } = loadTransport()
  const versions = [
    { work_run_id: 'run-3', work_version_id: 'version-3', version_no: 3 },
    { work_run_id: 'run-1', work_version_id: 'version-1', version_no: 1 },
    { work_run_id: 'run-2', work_version_id: 'version-2', version_no: 2 },
  ]
  const turns = [
    { work_run_id: 'run-2', message: { body: '请把结尾缩短一些，不改变事实。' } },
    { work_run_id: 'run-3', message: { body: '基于第1版进行修改，把丁总换成赵总。' } },
  ]
  const entries = Array.from(versionBookmarks.hostVersionBookmarks(versions, turns))
  assert.deepEqual(entries.map(entry => entry.versionNo), [1, 2, 3])
  assert.equal(entries[0].note, '首稿')
  assert.equal(entries[1].note, '结尾缩短一些，不改变')
  assert.equal(entries[2].note, '把丁总换成赵总')
  assert.ok(entries.every(entry => Array.from(entry.note).length <= 10))
})

test('version bookmark panel floats above the unchanged workspace and base selection stays dormant', () => {
  const component = fs.readFileSync('components/miaobi/host-version-bookmarks.tsx', 'utf8')
  const workspace = fs.readFileSync('components/miaobi/workspace.tsx', 'utf8')
  const styles = fs.readFileSync('components/miaobi/workspace-representative.module.css', 'utf8')
  assert.match(component, /top: '50%'/u)
  assert.match(component, /transform: 'translateY\(-50%\)'/u)
  assert.doesNotMatch(styles, /hostConversationColumn[^\n]*padding-right/u)
  assert.match(component, /onSelectModificationBase\?\./u)
  assert.doesNotMatch(workspace, /onSelectModificationBase=/u)
  assert.doesNotMatch(workspace, /generationProgressCard/u)
  assert.doesNotMatch(styles, /\.generationProgressCard/u)
  assert.match(workspace, /正在梳理活动事实与领导称谓/u)
  assert.match(workspace, /正在核对礼宾分寸与主持人表述边界/u)
})

test('draft panel keeps the approved single-line header geometry and clean export boundary', () => {
  const panel = fs.readFileSync('components/miaobi/host-draft-panel.tsx', 'utf8')
  const workspace = fs.readFileSync('components/miaobi/workspace.tsx', 'utf8')
  const styles = fs.readFileSync('components/miaobi/workspace-representative.module.css', 'utf8')
  const presentation = fs.readFileSync('lib/host-draft-presentation.ts', 'utf8')

  assert.match(styles, /\.draftRibbon \{[^}]*top: -9px;[^}]*width: 205px;[^}]*height: 42px;/u)
  assert.match(styles, /\.draftHeaderLine \{[^}]*top: 16px;[^}]*left: 216px;[^}]*height: 34px;[^}]*align-items: center;/u)
  assert.match(styles, /\.draftPanelHeader \{[^}]*min-height: 60px;/u)
  assert.match(styles, /\.draftPanelMessage \.agentLabel \{ margin-bottom: 24px; \}/u)
  assert.match(styles, /\.versionBookmarks \{[^}]*z-index: 40;/u)
  assert.match(panel, /尚有 \{pendingCount\} 项表述待确认/u)
  assert.match(panel, /隐藏改动虚线/u)
  assert.match(panel, /询问稿主任/u)
  assert.match(panel, /查看依据/u)
  assert.match(presentation, /参考公开资料推测/u)
  assert.match(panel, /draftAnnotationReviewed/u)
  assert.match(panel, /onCopy\(cleanText\)/u)
  assert.match(panel, /onDownload\(cleanText\)/u)
  assert.match(workspace, /<HostDraftPanel/u)
  assert.match(workspace, /quoteAnchor=\{composerQuote\}/u)
  assert.match(workspace, /onAnnotationCommit=/u)
  assert.doesNotMatch(workspace, /baseVersionNo=\{version\.version_no - 1\}/u)
})

test('missing passage evidence stays unclassified and saved evidence retains its category', () => {
  const panel = fs.readFileSync('components/miaobi/host-draft-panel.tsx', 'utf8')
  const fallback = panel.split('const selectionEvidence = selectionUi')[1].split('const handleAsk')[0]
  assert.match(fallback, /resolveSelectionEvidence\?\.\(selectionUi\.anchor\) \?\?/u)
  assert.match(fallback, /classification: '未找到已保存依据'/u)
  assert.match(fallback, /可结合原始材料核对，或引用该段文字向主任询问。/u)
  assert.doesNotMatch(fallback, /普通组织语言/u)
  assert.match(panel, /\{selectionEvidence\.classification\}/u)
})
