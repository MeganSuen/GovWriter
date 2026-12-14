const { test } = require('node:test')
const assert = require('node:assert/strict')
const { loadTransport } = require('./transport-support.cjs')

const actor = { certificate_id: 'actor-a', is_admin: false }
const response = (body, status = 200) => ({ ok: status < 400, status, json: async () => body })
const prep = { role: '', customRole: '办公室', customName: '测试主持人' }
const contentSha256 = 'a'.repeat(64)

function taskPreparation(workRunId, workVersionId, versionNo, form = {}) {
  return {
    policy_version: 'host-task-preparation/2026-10-17-v1',
    host_prep: prep,
    activity_form: {
      title: '合成活动', industry: '', event_time: null, location: '', org_website: '',
      agenda_raw: '开场\n交流\n结束', word_count_estimate: '',
      style_liveliness: 'normal', style_party_building: false,
      style_expertise: 'professional', style_content: 'vision_opinion',
      style_nature: 'closed', supplement_note: '', ...form,
    },
    extra_facts: { position_overrides: {}, relation_overrides: {}, data_assertions: [] },
    source_work_run_id: workRunId,
    source_work_version_id: workVersionId,
    source_version_no: versionNo,
  }
}

function projection(overrides = {}) {
  const result = {
    work_item_id: 'host-a',
    status: 'idle',
    work_run_id: null,
    client_request_id: null,
    prep: null,
    current_task_preparation: null,
    current_work_version: null,
    assistant_response: null,
    work_version: null,
    gate: null,
    candidate_text: null,
    error_code: null,
    ...overrides,
  }
  if (result.work_version && overrides.current_work_version === undefined) {
    result.current_work_version = {
      work_run_id: result.work_run_id,
      ...result.work_version,
    }
    result.current_task_preparation = taskPreparation(
      result.work_run_id, result.work_version.work_version_id, result.work_version.version_no,
    )
  }
  return result
}

async function setup() {
  const x = loadTransport()
  x.env.fetch = async (url) => response(url === '/api/actor' ? actor : [])
  await x.api.refreshActivities()
  return x
}

test('PASS projection exposes only the formal WorkVersion and preserves legal placeholders', () => {
  const x = loadTransport()
  const text = '尊敬的张明【先生\\女士】，请确认【称谓】。'
  const parsed = x.host.parseHostGeneration(projection({
    status: 'completed', work_run_id: 'run-a', client_request_id: 'request-a', prep,
    assistant_response: { assistant_response_id: 'response-a', response_kind: 'complete_artifact', body: '主持稿已完成。' },
    work_version: { work_version_id: 'version-a', version_no: 1, content_sha256: contentSha256 },
    gate: { status: 'PASS', issues: [] },
  }))
  assert.equal(parsed.work_version.content_sha256, contentSha256)
  assert.equal(parsed.candidate_text, null)
  const download = x.host.hostTextDownloadContent(text)
  assert.equal(download.charCodeAt(0), 0xfeff)
  assert.equal(download.slice(1), text)
})

test('historical BLOCK exposes neither rejected bytes nor diagnostics', () => {
  const x = loadTransport()
  const blocked = projection({
    status: 'failed', work_run_id: 'run-b', client_request_id: 'request-b', prep,
    assistant_response: { assistant_response_id: 'response-b', response_kind: 'notice', body: '未通过交付检查。' },
    gate: { status: 'BLOCK', issues: [] }, error_code: 'delivery_gate_block',
  })
  assert.equal(x.host.parseHostGeneration(blocked).candidate_text, null)
  assert.throws(() => x.host.parseHostGeneration({ ...blocked, candidate_text: '原始候选' }), (error) => error.code === 'response_unreadable')
  assert.throws(() => x.host.parseHostGeneration({ ...blocked, gate: { status: 'BLOCK', issues: [{ check: 'x', category: 'x', reason: 'x', quote: 'x', source: 'code', severity: 'high' }] } }), (error) => error.code === 'response_unreadable')
  assert.throws(() => x.host.parseHostGeneration({ ...blocked, work_version: { work_version_id: 'fake', version_no: 1, content_sha256: contentSha256 } }), (error) => error.code === 'response_unreadable')
})

test('completed BLOCK delivers a normal WorkVersion without exposing diagnostics', () => {
  const x = loadTransport()
  const completed = projection({
    status: 'completed', work_run_id: 'run-b', client_request_id: 'request-b', prep,
    assistant_response: { assistant_response_id: 'response-b', response_kind: 'complete_artifact', body: '主持稿已完成。' },
    work_version: { work_version_id: 'version-b', version_no: 1, content_sha256: contentSha256 },
    gate: { status: 'BLOCK', issues: [] },
  })
  const parsed = x.host.parseHostGeneration(completed)
  assert.equal(parsed.work_version.work_version_id, 'version-b')
  assert.equal(parsed.candidate_text, null)
  assert.equal(parsed.error_code, null)
  assert.throws(() => x.host.parseHostGeneration({
    ...completed,
    gate: { status: 'BLOCK', issues: [{ check: 'x', category: 'x', reason: 'x', quote: 'x', source: 'code', severity: 'high' }] },
  }), (error) => error.code === 'response_unreadable')
})

test('REPAIR stays private while failed terminal projections remain readable', () => {
  const x = loadTransport()
  const failed = projection({
    status: 'failed', work_run_id: 'run-repair', client_request_id: 'request-repair', prep,
    assistant_response: {
      assistant_response_id: 'response-repair', response_kind: 'notice',
      body: '本次生成失败，请稍后使用原请求重试。',
    },
    error_code: 'synthetic_failure',
  })
  assert.equal(x.host.parseHostGeneration(failed).status, 'failed')
  assert.throws(() => x.host.parseHostGeneration({
    ...failed, gate: { status: 'REPAIR', issues: [] },
  }), (error) => error.code === 'response_unreadable')
})

test('failed revision keeps attempted prep separate from the latest successful task preparation', () => {
  const x = loadTransport()
  const currentTask = taskPreparation('run-v1', 'version-v1', 1, { location: '上海' })
  const parsed = x.host.parseHostGeneration(projection({
    status: 'failed', work_run_id: 'run-v2', client_request_id: 'request-v2', prep,
    current_task_preparation: currentTask,
    current_work_version: {
      work_run_id: 'run-v1', work_version_id: 'version-v1', version_no: 1,
      content_sha256: contentSha256,
    },
    assistant_response: {
      assistant_response_id: 'response-v2', response_kind: 'notice', body: '本次生成失败。',
    },
    error_code: 'synthetic_failure',
  }))
  assert.equal(parsed.status, 'failed')
  assert.equal(parsed.prep.customRole, '办公室')
  assert.equal(parsed.current_task_preparation.activity_form.location, '上海')
  assert.equal(parsed.current_work_version.work_version_id, 'version-v1')
})

test('a readable failed terminal clears the exact pending request after POST', async () => {
  const x = await setup()
  const pending = x.host.makePendingHostGeneration(actor.certificate_id, 'host-a', prep)
  x.env.fetch = async (url) => response(url === '/api/actor' ? actor : projection({
    status: 'failed', work_run_id: 'run-repair', client_request_id: pending.clientRequestId, prep,
    assistant_response: {
      assistant_response_id: 'response-repair', response_kind: 'notice',
      body: '本次生成失败，请稍后使用原请求重试。',
    },
    error_code: 'synthetic_failure',
  }))
  const result = await x.host.dispatchHostGeneration(pending)
  assert.equal(result.status, 'failed')
  assert.equal(result.gate, null)
  assert.equal(x.host.readPendingHostGeneration(actor.certificate_id, 'host-a'), null)
})

test('retry replays the failed server request instead of starting a fresh initial draft', async () => {
  const x = await setup()
  const pending = x.host.makePendingHostRetry(
    actor.certificate_id, 'host-a', prep, 'run-failed',
  )
  let sent
  x.env.fetch = async (url, options = {}) => {
    if (url === '/api/actor') return response(actor)
    sent = { url, options }
    return response(projection({
      status: 'completed', work_run_id: 'run-retry',
      client_request_id: pending.clientRequestId, prep,
      assistant_response: {
        assistant_response_id: 'response-retry', response_kind: 'complete_artifact',
        body: '主持稿已完成。',
      },
      work_version: {
        work_version_id: 'version-retry', version_no: 2,
        content_sha256: contentSha256,
      },
      gate: { status: 'PASS', issues: [] },
    }))
  }
  const result = await x.host.dispatchHostGeneration(pending)
  assert.match(sent.url, /generation\/retry$/)
  assert.deepEqual(JSON.parse(sent.options.body), {
    work_run_id: 'run-failed', client_request_id: pending.clientRequestId,
  })
  assert.equal(result.work_version.version_no, 2)
})

test('conversation history preserves every formal version and rejects malformed version text', async () => {
  const x = await setup()
  const history = {
    work_item_id: 'host-a',
    turns: [{
      work_run_id: 'run-v2', operation_kind: 'revise_full', status: 'completed',
      message: {
        message_id: 'message-v2', body: '请把开场写得更简洁。',
        attachments: [{
          raw_asset_id: 'raw-v2', filename: '补充安排.txt', extension: 'txt',
          uploaded_at: '2026-10-21T08:00:00.000000Z',
          preview_expires_at: '2026-11-20T08:00:00.000000Z',
          preview_available: true,
        }],
      },
      assistant_response: { assistant_response_id: 'response-v2', response_kind: 'complete_artifact', body: '主持稿已完成。' },
      work_version_id: 'version-v2', version_no: 2,
    }],
    versions: [
      { work_run_id: 'run-v1', work_version_id: 'version-v1', version_no: 1, content_sha256: contentSha256, text: '第一版', task_preparation: taskPreparation('run-v1', 'version-v1', 1) },
      { work_run_id: 'run-v2', work_version_id: 'version-v2', version_no: 2, content_sha256: 'b'.repeat(64), text: '第二版', task_preparation: taskPreparation('run-v2', 'version-v2', 2, { location: '苏州' }) },
    ],
    current_task_preparation: taskPreparation('run-v2', 'version-v2', 2, { location: '苏州' }),
  }
  x.env.fetch = async (url) => response(url === '/api/actor' ? actor : history)
  const parsed = await x.host.readHostConversation(actor.certificate_id, 'host-a')
  assert.deepEqual(Array.from(parsed.versions, version => version.version_no), [1, 2])
  assert.equal(parsed.versions[0].text, '第一版')
  assert.equal(parsed.turns[0].message.attachments[0].raw_asset_id, 'raw-v2')
  x.env.fetch = async (url) => response(url === '/api/actor' ? actor : {
    ...history, versions: [{ ...history.versions[0], text: undefined }],
  })
  await assert.rejects(
    x.host.readHostConversation(actor.certificate_id, 'host-a'),
    (error) => error.code === 'response_unreadable',
  )
})

test('conversation versions stay with their work run even before the turn receives a version id', () => {
  const x = loadTransport()
  const turn = {
    work_run_id: 'run-v2', operation_kind: 'revise_full', status: 'completed',
    message: { message_id: 'message-v2', body: '请缩短串词。', attachments: [] },
    assistant_response: null, work_version_id: null, version_no: null,
  }
  const v1 = {
    work_run_id: 'run-v1', work_version_id: 'version-v1', version_no: 1,
    content_sha256: contentSha256, text: '第一版',
    task_preparation: taskPreparation('run-v1', 'version-v1', 1),
  }
  const v2 = {
    work_run_id: 'run-v2', work_version_id: 'version-v2', version_no: 2,
    content_sha256: 'b'.repeat(64), text: '第二版',
    task_preparation: taskPreparation('run-v2', 'version-v2', 2),
  }
  assert.deepEqual(
    Array.from(x.host.hostConversationInitialVersions([turn], [v1, v2]), item => item.work_version_id),
    ['version-v1'],
  )
  assert.deepEqual(
    Array.from(x.host.hostConversationVersionsForTurn(turn, [v1, v2]), item => item.work_version_id),
    ['version-v2'],
  )
  assert.deepEqual(
    Array.from(x.host.hostConversationInitialVersions([], [v1, v2], 'run-v2'), item => item.work_version_id),
    ['version-v1'],
  )
})

test('attachment preview rechecks exact work item, message and asset identities', async () => {
  const x = await setup()
  const preview = {
    work_item_id: 'host-a', message_id: 'message-a', raw_asset_id: 'raw-a',
    filename: '补充安排.txt', extension: 'txt',
    uploaded_at: '2026-10-21T08:00:00.000000Z',
    preview_expires_at: '2026-11-20T08:00:00.000000Z',
    text: '会后合影。',
  }
  let requested = ''
  x.env.fetch = async (url) => {
    requested = url
    return response(url === '/api/actor' ? actor : preview)
  }
  const parsed = await x.host.readHostConversationAttachmentPreview({
    actorId: actor.certificate_id,
    workItemId: 'host-a',
    messageId: 'message-a',
    rawAssetId: 'raw-a',
  })
  assert.match(requested, /\/work-items\/host-a\/conversation\/message-a\/attachments\/raw-a\/preview$/)
  assert.equal(parsed.text, '会后合影。')
  x.env.fetch = async (url) => response(url === '/api/actor' ? actor : {
    ...preview, raw_asset_id: 'raw-other',
  })
  await assert.rejects(
    x.host.readHostConversationAttachmentPreview({
      actorId: actor.certificate_id,
      workItemId: 'host-a',
      messageId: 'message-a',
      rawAssetId: 'raw-a',
    }),
    (error) => error.code === 'response_unreadable',
  )
})

test('exact pending request survives uncertainty and PASS until approved delivery completes', async () => {
  const x = await setup()
  const pending = x.host.makePendingHostGeneration(actor.certificate_id, 'host-a', prep)
  let unreadable = true
  let sentBody = ''
  x.env.fetch = async (url, options = {}) => {
    if (url === '/api/actor') return response(actor)
    sentBody = options.body
    if (unreadable) return { ok: true, status: 200, json: async () => { throw Error('truncated') } }
    return response(projection({
      status: 'completed', work_run_id: 'run-a', client_request_id: pending.clientRequestId, prep,
      assistant_response: { assistant_response_id: 'response-a', response_kind: 'complete_artifact', body: '主持稿已完成。' },
      work_version: { work_version_id: 'version-a', version_no: 1, content_sha256: contentSha256 }, gate: { status: 'PASS', issues: [] },
    }))
  }
  await assert.rejects(x.host.dispatchHostGeneration(pending), (error) => error.code === 'response_unreadable')
  assert.equal(x.host.readPendingHostGeneration(actor.certificate_id, 'host-a').body, pending.body)
  unreadable = false
  const result = await x.host.dispatchHostGeneration(pending)
  assert.equal(sentBody, pending.body)
  assert.equal(result.work_version.work_version_id, 'version-a')
  assert.equal(x.host.readPendingHostGeneration(actor.certificate_id, 'host-a').clientRequestId, pending.clientRequestId)
  x.host.clearPendingHostGeneration(pending.clientRequestId)
  assert.equal(x.host.readPendingHostGeneration(actor.certificate_id, 'host-a'), null)
})

test('approved delivery is resumable and reconstructs only the formal WorkVersion', async () => {
  const x = await setup()
  const encoder = new TextEncoder()
  const chunks = [
    `event: version\r\ndata: {"work_run_id":"run-a","work_version_id":"version-a","version_no":1,"offset":2,"total_chars":6,"content_sha256":"${contentSha256}"}\r\n\r\n`,
    'event: chunk\ndata: {"text":"正文","offset":4}\n\nevent: chunk\ndata: {"text":"完成","offset":6}\n\n',
    `event: complete\ndata: {"work_run_id":"run-a","work_version_id":"version-a","version_no":1,"offset":6,"total_chars":6,"content_sha256":"${contentSha256}"}\n\n`,
  ]
  let deliveryRequest
  x.env.fetch = async (url, options = {}) => {
    if (url === '/api/actor') return response(actor)
    deliveryRequest = { url, options }
    return new Response(new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(encoder.encode(chunk))
        controller.close()
      },
    }), { headers: { 'Content-Type': 'text/event-stream; charset=utf-8' } })
  }
  let text = '已收'
  let offset = 2
  const completed = await x.host.streamApprovedHostVersion({
    actorId: actor.certificate_id, workItemId: 'host-a', workRunId: 'run-a',
    workVersionId: 'version-a', offset, signal: new AbortController().signal,
    onStart(meta) { assert.equal(meta.offset, offset) },
    onChunk(chunk, nextOffset) { text += chunk; offset = nextOffset },
  })
  assert.equal(text, '已收正文完成')
  assert.equal(offset, 6)
  assert.equal(completed.offset, 6)
  assert.match(deliveryRequest.url, /work_run_id=run-a&offset=2$/)
  assert.equal(deliveryRequest.options.headers.Accept, 'text/event-stream')
})

test('cancel sends the exact accepted Run and request identities', async () => {
  const x = await setup()
  const pending = x.host.makePendingHostGeneration(actor.certificate_id, 'host-a', prep)
  let sent
  x.env.fetch = async (url, options = {}) => {
    if (url === '/api/actor') return response(actor)
    sent = { url, options }
    return response(projection({
      status: 'cancelled', work_run_id: 'run-a', client_request_id: pending.clientRequestId, prep,
      assistant_response: { assistant_response_id: 'response-a', response_kind: 'notice', body: '生成已中断，可点击重试。' },
      error_code: 'user_cancelled',
    }))
  }
  x.host.retainPendingHostGeneration(pending)
  const result = await x.host.cancelHostGeneration(pending, 'run-a')
  assert.equal(result.status, 'cancelled')
  assert.match(sent.url, /generation\/cancel$/)
  assert.deepEqual(JSON.parse(sent.options.body), {
    work_run_id: 'run-a', client_request_id: pending.clientRequestId,
  })
  assert.equal(x.host.readPendingHostGeneration(actor.certificate_id, 'host-a'), null)
})

test('an unresolved pending request stays recoverable after a status refresh', () => {
  const x = loadTransport()
  const pending = x.host.makePendingHostGeneration(actor.certificate_id, 'host-a', prep)
  assert.equal(x.host.hostPendingDisposition(projection(), pending), 'unresolved')
  assert.equal(x.host.hostPendingDisposition(projection({
    status: 'running', work_run_id: 'run-other', client_request_id: 'request-other',
  }), pending), 'other-active')
  assert.equal(x.host.hostPendingDisposition(projection({
    status: 'completed', work_run_id: 'run-a', client_request_id: pending.clientRequestId,
    assistant_response: { assistant_response_id: 'response-a', response_kind: 'complete_artifact', body: '主持稿已完成。' },
    work_version: { work_version_id: 'version-a', version_no: 1, content_sha256: contentSha256 },
    gate: { status: 'PASS', issues: [] },
  }), pending), 'matching-terminal')
})

test('pending storage must succeed before POST and an active other window is a definitive conflict', async () => {
  for (const mode of ['storage', 'active']) {
    const x = await setup()
    const pending = x.host.makePendingHostGeneration(actor.certificate_id, 'host-a', prep)
    let mutations = 0
    x.env.fetch = async (url, options = {}) => {
      if (url === '/api/actor') return response(actor)
      mutations++
      return response({ code: 'work_item_active' }, 409)
    }
    if (mode === 'storage') x.storage.setItem = () => { throw Error('quota') }
    await assert.rejects(x.host.dispatchHostGeneration(pending), mode === 'active'
      ? (error) => error.code === 'work_item_active'
      : () => true)
    assert.equal(mutations, mode === 'storage' ? 0 : 1)
    if (mode === 'active') assert.equal(x.host.readPendingHostGeneration(actor.certificate_id, 'host-a'), null)
  }
})

test('only one window owns an active Host executor lease', () => {
  const records = new Map()
  const localStorage = {
    getItem: key => records.get(key) ?? null,
    setItem: (key, value) => records.set(key, value),
    removeItem: key => records.delete(key),
  }
  const first = loadTransport()
  const second = loadTransport()
  first.env.window.localStorage = localStorage
  second.env.window.localStorage = localStorage
  assert.equal(first.host.claimHostExecutor('host-a', 'request-a'), true)
  assert.equal(second.host.claimHostExecutor('host-a', 'request-a'), false)
  first.host.releaseHostExecutor('host-a', 'request-a')
  assert.equal(second.host.claimHostExecutor('host-a', 'request-a'), true)
})

test('corrupt delivery offsets are discarded instead of being resumed', () => {
  const x = loadTransport()
  x.records.set('govwriter.host-generation.delivery.v1', JSON.stringify({
    format: 1, actorId: 'actor-a', workItemId: 'host-a', clientRequestId: 'request-a',
    workRunId: 'run-a', workVersionId: 'version-a', versionNo: 1,
    accumulatedText: '两个字', offset: 99,
  }))
  assert.equal(x.host.readHostDeliveryProgress('actor-a', 'host-a', 'run-a', 'version-a'), null)
  assert.equal(x.records.has('govwriter.host-generation.delivery.v1'), false)
})
