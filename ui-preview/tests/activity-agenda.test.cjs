const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')

const source = ts.transpileModule(fs.readFileSync('lib/activity-agenda.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText
const exportsObject = {}
vm.runInNewContext(source, { exports: exportsObject })
const { hasEffectiveAgendaItem } = exportsObject

for (const invalid of [
  '', '   \n', '活动议程', '活动议程：', '一、活动议程', '1. 会议议程安排',
  '（一）具体议程如下：', '时间\n内容\n发言人', '09:00—09:30', '09:00—09:30 活动议程',
  '二、出席人员', '具身智能生态发展', 'Embodied intelligence ecosystem',
]) {
  assert.equal(hasEffectiveAgendaItem(invalid), false, invalid)
}
for (const valid of ['开场', '09:00—09:10 活动开场', '1、主题分享', '交流讨论',
  '具身智能生态发展交流', '14:00 具身智能生态发展', 'Opening remarks']) {
  assert.equal(hasEffectiveAgendaItem(valid), true, valid)
}

const formSource = fs.readFileSync('components/miaobi/activity-form.tsx', 'utf8')
assert.match(formSource, /<FieldLabel required>活动议程<\/FieldLabel>/)
assert.match(formSource, /请至少输入一条有效议程环节。/)
assert.match(formSource, /if \(!hasEffectiveAgendaItem\(form\.agenda_raw\)\)/)

console.log('PASS: activity agenda requires at least one effective agenda item')
