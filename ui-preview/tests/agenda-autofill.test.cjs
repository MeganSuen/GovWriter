const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const vm = require('node:vm')
const ts = require('typescript')
const exportsUnderTest = {}
vm.runInNewContext(ts.transpileModule(fs.readFileSync('lib/agenda-autofill.ts', 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText, { exports: exportsUnderTest })
const { applyAgendaFields } = exportsUnderTest
const form = { title: '', event_time: '', location: '', agenda_raw: '', style_nature: '',
  word_count_estimate: '', industry: '', org_website: '', supplement_note: '',
  style_liveliness: 'normal', style_party_building: false, style_expertise: 'professional', style_content: 'vision_opinion' }

test('only editable agenda facts populate; nature, estimate and other settings stay unchanged', () => {
  const fields = { title: 'Synthetic agenda', event_time: '2026-09-22T14:30', location: 'Hall', agenda_raw: 'Actual text',
    style_nature: 'closed', industry: 'Do not infer', word_count_estimate: 1800, supplement_note: 'Do not infer', style_content: 'practical' }
  const result = applyAgendaFields(form, fields, new Set())
  for (const key of ['title', 'event_time', 'location', 'agenda_raw']) assert.equal(result[key], fields[key])
  for (const key of ['style_nature', 'industry', 'word_count_estimate', 'supplement_note', 'style_content']) assert.equal(result[key], form[key])
})
test('user edits win over late results and subsequent preflight retries', () => {
  const edited = { ...form, title: 'User reviewed title', location: '', agenda_raw: 'User agenda' }
  const result = applyAgendaFields(edited, { title: 'Parser title', location: 'Parser venue', agenda_raw: 'Parser agenda', event_time: '2026-09-22T14:30' }, new Set(['title', 'location', 'agenda_raw']))
  assert.equal(result.title, edited.title); assert.equal(result.location, '')
  assert.equal(result.agenda_raw, edited.agenda_raw); assert.equal(result.event_time, '2026-09-22T14:30')
})
test('absent or malformed suggestions cannot erase existing values', () => {
  const edited = { ...form, title: 'Existing', location: 'Existing venue' }
  const result = applyAgendaFields(edited, { title: null, location: 42 }, new Set())
  assert.equal(result.title, edited.title); assert.equal(result.location, edited.location)
})
