import scenario from '@/public/demo/scenario.json'
import type { Actor, ApiActivity, ApiForm } from './activity-api'
import type { ActivityMaterial, MaterialPurpose } from './activity-materials'
import { hasEffectiveAgendaItem } from './activity-agenda'

export const EXAMPLE_ACTIVITY = 'technology-transfer'
const KEY = 'govwriter:manuscript-preview:v1'
const actor: Actor = {
  certificate_id: 'preview-editor',
  certificate_readable_code: 'DEMO-001',
  email: 'editor@example.invalid',
  is_admin: true,
  allowed_domain_scope_keys: ['institution_shared', 'dept_tech_finance'],
}
const products = ['govwriter_host', 'govwriter_speech', 'govwriter_news', 'govwriter_ppt'] as const
const sampleForm: ApiForm = {
  title: scenario.title, industry: '科技金融与成果转化',
  event_time: '2026-06-12T09:00:00+08:00', location: '栖澜科创园一楼会议厅',
  agenda_raw: scenario.agenda, word_count_estimate: '',
  style_liveliness: 'serious', style_party_building: true, style_expertise: 'professional',
  style_content: 'practical', style_nature: 'open', org_website: null,
  supplement_note: '主持人按议程串联。备稿仅供核对发言主题，通讯以会后记录核实实际业务状态。',
  attachments: [],
}
type State = { activities: ApiActivity[]; materials: Record<string, ActivityMaterial[]>; accepted: Record<string, ApiActivity> }

function activity(id: string, form: ApiForm, pinned_at: string|null = null): ApiActivity {
  return {
    activity_id: id, form,
    container: {work_container_id: `preview-${id}`, certificate_id: actor.certificate_id, title: form.title, pinned_at, deleted_at:null},
    work_items: products.map(product_code => ({work_item_id: `${id}-${product_code}`, product_code})),
    revision: '0'.repeat(64),
  }
}

export async function digest(value: ArrayBuffer|string) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, '0')).join('')
}

async function initialized(): Promise<State> {
  const activities = [activity(EXAMPLE_ACTIVITY, sampleForm, '2026-06-12T00:00:00Z'),
    activity('industry-meeting', {...sampleForm, title:'园区科创企业需求对接会', agenda_raw:'09:00 企业需求交流', supplement_note:''}),
    activity('policy-briefing', {...sampleForm, title:'研发项目验收政策辅导会', agenda_raw:'09:00 项目验收材料说明', supplement_note:''})]
  const materials = await Promise.all(scenario.sources.map(async source => ({
    raw_asset_id: source.key, original_file_name:source.name, purpose:source.purpose as MaterialPurpose,
    size_bytes: new TextEncoder().encode(source.text).byteLength, source_content_hash:await digest(source.text),
    status:'ready' as const, removed_at:null,
    latest_snapshot: {extracted_snapshot_id: `sample-${source.key}`, status:'success' as const, error:null},
    speech_recognition: source.speaker ? {status:'matched' as const, speaker_name:source.speaker,
      agenda_segment_index:1, agenda_segment_label:source.segment!, match_method:'title_byline_agenda_speaker' as const} : null,
  })))
  return {activities, materials:{[EXAMPLE_ACTIVITY]:materials}, accepted:{}}
}

let template: Promise<State>|undefined
async function state(): Promise<State> {
  const saved = sessionStorage.getItem(KEY)
  return saved ? JSON.parse(saved) as State : structuredClone(await (template ??= initialized()))
}
function save(value:State) { sessionStorage.setItem(KEY, JSON.stringify(value)) }
function json(value:unknown,status=200) { return Response.json(value,{status}) }
function fail(code:string,status=422) { return json({code},status) }

export async function previewRequest(path:string, options:RequestInit = {}): Promise<Response> {
  const [pathname, query] = path.split('?')
  const method = options.method ?? 'GET'
  if (pathname === '/actor' && method === 'GET') return json(actor)
  const current = await state()
  if (pathname === '/activities') {
    if (method === 'GET') return json(current.activities)
    if (method !== 'POST') return fail('capability_unavailable', 405)
    const {retry_token, form} = JSON.parse(String(options.body)) as {retry_token:string; form:ApiForm}
    if (current.accepted[retry_token]) return json({activity:current.accepted[retry_token]})
    if (!form?.title?.trim() || !form.style_nature || !hasEffectiveAgendaItem(form.agenda_raw)) return fail('request_invalid')
    const created = activity(crypto.randomUUID(),form)
    created.revision = await digest(JSON.stringify(form))
    current.activities.push(created)
    current.accepted[retry_token] = created
    save(current)
    return json({activity:created},201)
  }
  const [,id,action,asset] = pathname.match(/^\/activities\/([^/]+)(?:\/([^/]+))?(?:\/([^/]+))?$/) ?? []
  const entry = current.activities.find(item => item.activity_id === id)
  if (!entry) return fail('capability_unavailable',404)
  if (action === 'materials') {
    const rows = current.materials[id] ??= []
    if (method === 'GET') return json(rows)
    if (method === 'DELETE' && asset) {
      current.materials[id]=rows.filter(row=>row.raw_asset_id!==asset)
      save(current)
      return new Response(null,{status:204})
    }
    if (method === 'POST' && options.body instanceof File) {
      const search = new URLSearchParams(query)
      const purpose = search.get('purpose')
      const file = options.body
      if (!/\.txt$/i.test(file.name) || file.size > 1024*1024 || !['agenda','org_info','minutes','other'].includes(purpose??'')) {
        return fail('capability_unavailable')
      }
      const bytes = await file.arrayBuffer()
      try { if (!new TextDecoder('utf-8',{fatal:true}).decode(bytes).trim()) return fail('request_invalid') }
      catch { return fail('request_invalid') }
      const hash = await digest(bytes)
      if (rows.some(row=>row.source_content_hash===hash)) return fail('duplicate_material',409)
      const newId = crypto.randomUUID()
      const row:ActivityMaterial = {
        raw_asset_id:newId, original_file_name:file.name, purpose:purpose as MaterialPurpose,
        size_bytes:file.size, source_content_hash:hash, status:'ready', removed_at:null,
        latest_snapshot:{extracted_snapshot_id:newId,status:'success',error:null},speech_recognition:null,
      }
      if (purpose === 'agenda') current.materials[id]=rows.filter(existing=>existing.purpose!=='agenda')
      current.materials[id].push(row)
      save(current)
      return json(row,201)
    }
    return fail('capability_unavailable',405)
  }
  if (action === 'name' && method === 'PATCH') {
    const {title} = JSON.parse(String(options.body))
    if (typeof title !== 'string' || !title.trim()) return fail('request_invalid')
    entry.form.title = entry.container.title = title.trim()
  } else if (action === 'pin' && method === 'PUT') {
    const {pinned} = JSON.parse(String(options.body))
    entry.container.pinned_at = pinned ? new Date().toISOString() : null
  } else if (!action && method === 'PUT') {
    const {retry_token,form} = JSON.parse(String(options.body)) as {retry_token:string; form:ApiForm}
    if (current.accepted[retry_token]) return json({activity:current.accepted[retry_token]})
    if (new Headers(options.headers).get('If-Match') !== `"${entry.revision}"`) return fail('activity_stale',409)
    if (!form?.title?.trim() || !form.style_nature || !hasEffectiveAgendaItem(form.agenda_raw)) return fail('request_invalid')
    entry.form = form
    entry.container.title = form.title
    entry.revision = await digest(JSON.stringify(form))
    current.accepted[retry_token] = entry
    save(current)
    return json({activity:entry})
  } else if (!action && method === 'DELETE') {
    current.activities=current.activities.filter(item=>item!==entry)
    delete current.materials[id]
    save(current)
    return new Response(null,{status:204})
  } else if (action || method !== 'GET') return fail('capability_unavailable',405)
  save(current)
  return json(entry)
}
