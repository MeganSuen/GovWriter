"""Deterministic, version-local Host hard-fact revision compiler."""
from __future__ import annotations

from copy import deepcopy

from govwriter_legacy.persistence.codec import Invalid
from govwriter_legacy.persistence.activity_form import CONTEXT, SCALARS, validate_input_value
from govwriter_legacy.persistence.host_prep import HOST_PREP_KEYS, validate_host_prep_value
from govwriter_legacy.runtime.host_facts import relation_facts


HOST_REVISION_FACT_POLICY_VERSION = 'host-revision-facts/2026-10-17-v2'
HOST_TASK_PREPARATION_POLICY_VERSION = 'host-task-preparation/2026-10-17-v1'
ACTIVITY_PREPARATION_KEYS = SCALARS + CONTEXT + ('supplement_note',)

RELATION_FIELDS = {
    '主办': 'organizers', 'organizer': 'organizers', 'organizers': 'organizers',
    '承办': 'undertakers', 'undertaker': 'undertakers', 'undertakers': 'undertakers',
    '协办': 'coorganizers', 'coorganizer': 'coorganizers', 'coorganizers': 'coorganizers',
    '支持': 'supporters', 'supporter': 'supporters', 'supporters': 'supporters',
}


class RevisionFactClarification(Exception):
    def __init__(self, code: str, question: str):
        super().__init__(code)
        self.code = code
        self.question = question


def _fail(code: str, question: str):
    raise RevisionFactClarification(code, question)


def _source(change: dict, *, evidence: str, message: str, message_id: str,
            attachments: list[tuple[str, str, str]]) -> tuple[str, str]:
    if change['source'] == 'user_message':
        if evidence not in message:
            _fail(
                'revision_fact_not_in_message',
                f'请把“{evidence}”这项要求完整写在本条消息里，我再修改。',
            )
        return 'user_message', message_id
    matches = [snapshot_id for snapshot_id, _name, text in attachments if evidence in text]
    if len(matches) != 1:
        _fail(
            'revision_fact_attachment_not_unique',
            f'“{evidence}”没有在一份附件中唯一找到，请告诉我以哪份附件为准。',
        )
    return 'extracted_snapshot', matches[0]


def _agenda_lines(value: str) -> list[str]:
    return [line.strip() for line in (value or '').splitlines() if line.strip()]


def _replace_unique(text: str, old: str, new: str, *, label: str) -> str:
    count = text.count(old)
    if count != 1:
        _fail(
            'revision_fact_target_not_unique',
            f'“{old}”在当前{label}中无法唯一定位，请再说明具体是哪一处。',
        )
    return text.replace(old, new, 1)


def resolve_revision_fact_state(*, changes: list[dict], preparation_changes: list[dict],
                                message: str,
                                message_id: str,
                                attachments: list[tuple[str, str, str]],
                                activity_form: dict, base_prep: dict,
                                inherited_state: dict | None,
                                person_registry) -> dict:
    """Resolve one message into replayable version facts or one minimal question."""
    state = deepcopy(inherited_state) if inherited_state else {
        'policy_version': HOST_REVISION_FACT_POLICY_VERSION,
        'accepted_changes': [],
        'effective_prep': dict(base_prep),
        'form_overrides': {},
        'position_overrides': {},
        'relation_overrides': {},
        'data_assertions': [],
        'message_changes': [],
    }
    if state.get('policy_version') != HOST_REVISION_FACT_POLICY_VERSION:
        raise Invalid('host_revision_fact_policy_unknown')
    state['effective_prep'] = dict(state.get('effective_prep') or base_prep)
    state.setdefault('accepted_changes', [])
    state.setdefault('form_overrides', {})
    state.setdefault('position_overrides', {})
    state.setdefault('relation_overrides', {})
    state.setdefault('data_assertions', [])
    state['message_changes'] = []

    effective_form = dict(activity_form)
    effective_form.update(state['form_overrides'])
    base_relations = relation_facts(effective_form.get('supplement_note') or '')

    for index, raw in enumerate(changes):
        change = dict(raw)
        source_kind, source_id = _source(
            change, evidence=change['value'], message=message,
            message_id=message_id, attachments=attachments,
        )
        field = change['field']
        operation = change['operation']
        subject = change['subject'].strip()
        value = change['value'].strip()

        if field == 'title':
            if operation != 'set':
                _fail('revision_title_ambiguous', '请明确告诉我活动的最终名称。')
            validate_input_value('title', value)
            effective_form['title'] = value
            state['form_overrides']['title'] = value
        elif field in ('industry', 'org_website'):
            current = str(effective_form.get(field) or '')
            if operation == 'set':
                next_value = value
            elif operation == 'remove' and current == value:
                next_value = ''
            else:
                label = '所属行业' if field == 'industry' else '机构官网'
                _fail(
                    f'revision_{field}_ambiguous',
                    f'请明确告诉我{label}最终应写成什么；如要清空，也请指出当前值。',
                )
            validate_input_value(field, next_value)
            effective_form[field] = next_value
            state['form_overrides'][field] = next_value
        elif field == 'supplement_note':
            current = str(effective_form.get('supplement_note') or '')
            if operation == 'set':
                next_value = value
            elif operation == 'add':
                next_value = '\n'.join(part for part in (current, value) if part)
            elif operation == 'remove':
                next_value = _replace_unique(
                    current, value, '', label='补充说明',
                ).strip()
            else:
                _fail('revision_supplement_ambiguous', '请明确要怎样修改补充说明。')
            validate_input_value('supplement_note', next_value)
            effective_form['supplement_note'] = next_value
            state['form_overrides']['supplement_note'] = next_value
            base_relations = relation_facts(next_value)
        elif field == 'host_name':
            if operation != 'set':
                _fail('revision_host_name_ambiguous', '请明确告诉我最终由谁主持。')
            try:
                validate_host_prep_value('customName', value)
            except Invalid:
                _fail('revision_host_name_invalid', '请提供一个明确、简短的主持人姓名。')
            current = state['effective_prep']
            state['effective_prep'] = {
                'role': '',
                'customRole': (
                    current.get('customRole', '') if not current.get('role') else ''
                ),
                'customName': value,
            }
        elif field == 'host_role':
            if operation != 'set':
                _fail('revision_host_role_ambiguous', '请明确告诉我主持人的最终身份或职务。')
            try:
                validate_host_prep_value('customRole', value)
            except Invalid:
                _fail('revision_host_role_invalid', '请提供一个明确、简短的主持人身份或职务。')
            current_name = (state['effective_prep'].get('customName') or '').strip()
            if not current_name:
                _fail(
                    'revision_host_role_name_missing',
                    f'请同时告诉我担任“{value}”的主持人姓名。',
                )
            state['effective_prep'] = {
                'role': '', 'customRole': value, 'customName': current_name,
            }
        elif field == 'host_person':
            if operation != 'set' or person_registry is None:
                _fail(
                    'revision_host_not_resolvable',
                    f'请告诉我“{value}”对应的主持人姓名。',
                )
            try:
                state['effective_prep'] = person_registry.revision_host_prep(value)
            except Invalid:
                _fail(
                    'revision_host_not_unique',
                    f'“{value}”不能唯一对应一位主持人，请补充姓名。',
                )
        elif field == 'event_time':
            current = str(effective_form.get('event_time') or '')
            if operation == 'set':
                effective_form['event_time'] = value
            elif operation == 'remove' and current == value:
                effective_form['event_time'] = ''
            else:
                _fail('revision_time_ambiguous', '请明确告诉我活动最终时间。')
            state['form_overrides']['event_time'] = effective_form['event_time']
        elif field == 'location':
            current = str(effective_form.get('location') or '')
            if operation == 'set':
                effective_form['location'] = value
            elif operation == 'remove' and current == value:
                effective_form['location'] = ''
            else:
                _fail('revision_location_ambiguous', '请明确告诉我活动最终地点。')
            state['form_overrides']['location'] = effective_form['location']
        elif field == 'agenda':
            lines = _agenda_lines(effective_form.get('agenda_raw') or '')
            if operation == 'set':
                lines = _agenda_lines(value)
            elif operation == 'add':
                additions = _agenda_lines(value)
                lines.extend(line for line in additions if line not in lines)
            elif operation == 'remove':
                matches = [line for line in lines if line == value]
                if len(matches) != 1:
                    _fail(
                        'revision_agenda_target_not_unique',
                        f'当前议程中不能唯一找到“{value}”，请说清楚要删除哪一项。',
                    )
                lines.remove(matches[0])
            effective_form['agenda_raw'] = '\n'.join(lines)
            state['form_overrides']['agenda_raw'] = effective_form['agenda_raw']
        elif field == 'person':
            agenda = effective_form.get('agenda_raw') or ''
            if operation == 'set' and subject:
                agenda = _replace_unique(agenda, subject, value, label='议程')
            elif operation == 'remove':
                agenda = _replace_unique(agenda, value, '', label='议程')
            elif operation == 'add' and subject:
                lines = _agenda_lines(agenda)
                matches = [idx for idx, line in enumerate(lines) if subject in line]
                if len(matches) != 1:
                    _fail(
                        'revision_person_slot_not_unique',
                        f'请说明要把“{value}”放进哪一个议程环节。',
                    )
                lines[matches[0]] = lines[matches[0]] + ' ' + value
                agenda = '\n'.join(lines)
            else:
                _fail('revision_person_ambiguous', '请说明要替换哪位人物、改成谁。')
            effective_form['agenda_raw'] = agenda
            state['form_overrides']['agenda_raw'] = agenda
        elif field == 'position':
            if not subject:
                _fail('revision_position_person_missing', f'请说明“{value}”是哪位人物的职务。')
            searchable = '\n'.join((
                effective_form.get('agenda_raw') or '',
                effective_form.get('supplement_note') or '',
                state['effective_prep'].get('customName') or '',
            ))
            try:
                registry_match = (
                    person_registry.match_identity(subject)
                    if person_registry is not None else None
                )
            except Invalid:
                _fail(
                    'revision_position_person_not_unique',
                    f'“{subject}”不能唯一对应一位人物，请补充其所在机构或议程环节。',
                )
            if registry_match is None and subject not in searchable:
                _fail(
                    'revision_position_person_not_unique',
                    f'“{subject}”在当前事实中不能唯一定位，请补充其所在机构或议程环节。',
                )
            state['position_overrides'][subject] = value
        elif field == 'organization_relation':
            relation_field = RELATION_FIELDS.get(subject)
            if relation_field is None:
                _fail(
                    'revision_relation_role_unknown',
                    '请明确这是主办、承办、协办还是支持单位。',
                )
            values = list(
                state['relation_overrides'].get(
                    relation_field, base_relations.get(relation_field) or (),
                )
            )
            if operation == 'set':
                values = [value]
            elif operation == 'add':
                if value not in values:
                    values.append(value)
            elif operation == 'remove':
                if values.count(value) != 1:
                    _fail(
                        'revision_relation_target_not_unique',
                        f'当前关系中不能唯一找到“{value}”，请再确认。',
                    )
                values.remove(value)
            state['relation_overrides'][relation_field] = values
        elif field == 'data':
            if not subject:
                _fail('revision_data_subject_missing', f'请说明数据“{value}”指的是什么。')
            assertions = list(state['data_assertions'])
            if operation == 'set':
                assertions = [item for item in assertions if item.get('subject') != subject]
                assertions.append({'subject': subject, 'value': value})
            elif operation == 'add':
                item = {'subject': subject, 'value': value}
                if item not in assertions:
                    assertions.append(item)
            elif operation == 'remove':
                matches = [item for item in assertions if item.get('value') == value]
                if len(matches) != 1:
                    _fail(
                        'revision_data_target_not_unique',
                        f'当前版本事实中不能唯一找到数据“{value}”，请再说明。',
                    )
                assertions.remove(matches[0])
            state['data_assertions'] = assertions

        next_change_order = max(
            [item.get('change_order', 0) for item in state['accepted_changes']] or [0]
        ) + 1
        if field == 'agenda' and operation == 'set':
            state['accepted_changes'] = [
                item for item in state['accepted_changes']
                if item['field'] not in ('agenda', 'person')
            ]
        else:
            same_target = lambda item: (
                item['field'] == field
                and (
                    item['subject'] == subject
                    if field in ('position', 'organization_relation', 'data', 'person')
                    else True
                )
            )
            if operation == 'set':
                state['accepted_changes'] = [
                    item for item in state['accepted_changes'] if not same_target(item)
                ]
            elif operation in ('add', 'remove'):
                state['accepted_changes'] = [
                    item for item in state['accepted_changes']
                    if not (same_target(item) and item['value'] == value)
                ]
        accepted = {
            **change,
            'change_kind': 'fact',
            'change_order': next_change_order,
            'source_kind': source_kind,
            'source_id': source_id,
            'evidence_excerpt': value,
        }
        state['accepted_changes'].append(accepted)
        state['message_changes'].append(accepted)

    if 'agenda_raw' in state['form_overrides']:
        try:
            validate_input_value('agenda_raw', effective_form.get('agenda_raw') or '')
        except Invalid:
            _fail(
                'revision_agenda_required',
                '请至少保留一条有效议程环节。',
            )

    for raw in preparation_changes:
        change = dict(raw)
        evidence = change['evidence'].strip()
        source_kind, source_id = _source(
            change, evidence=evidence, message=message,
            message_id=message_id, attachments=attachments,
        )
        field = change['field']
        value = change['value']
        try:
            validate_input_value(field, value)
        except Invalid:
            _fail(
                'revision_preparation_value_invalid',
                f'请把“{evidence}”对应的准备项说得更明确一些。',
            )
        effective_form[field] = value
        state['form_overrides'][field] = value
        next_change_order = max(
            [item.get('change_order', 0) for item in state['accepted_changes']] or [0]
        ) + 1
        state['accepted_changes'] = [
            item for item in state['accepted_changes']
            if not (
                item.get('change_kind') == 'preparation'
                and item.get('field') == field
            )
        ]
        accepted = {
            'field': field,
            'operation': 'set',
            'subject': '',
            'value': value,
            'source': change['source'],
            'change_kind': 'preparation',
            'change_order': next_change_order,
            'source_kind': source_kind,
            'source_id': source_id,
            'evidence_excerpt': evidence,
        }
        state['accepted_changes'].append(accepted)
        state['message_changes'].append(accepted)
    return state


def apply_revision_fact_state(*, activity_form: dict, state: dict | None) -> tuple[dict, dict]:
    """Return effective form and prep without mutating the Activity projection."""
    form = dict(activity_form)
    if not state:
        return form, {}
    form.update(state.get('form_overrides') or {})
    return form, dict(state.get('effective_prep') or {})


def host_task_preparation_snapshot(*, activity_form: dict, prep: dict,
                                   state: dict | None) -> dict:
    """Freeze the effective per-WorkItem preparation without editing Activity."""
    form, effective_prep = apply_revision_fact_state(
        activity_form=activity_form, state=state,
    )
    if not effective_prep:
        effective_prep = dict(prep)
    return {
        'policy_version': HOST_TASK_PREPARATION_POLICY_VERSION,
        'host_prep': {key: effective_prep.get(key, '') for key in HOST_PREP_KEYS},
        'activity_form': {key: form.get(key) for key in ACTIVITY_PREPARATION_KEYS},
        'extra_facts': {
            'position_overrides': dict((state or {}).get('position_overrides') or {}),
            'relation_overrides': dict((state or {}).get('relation_overrides') or {}),
            'data_assertions': list((state or {}).get('data_assertions') or ()),
        },
    }


def apply_revision_facts_to_expected(expected: dict, *, state: dict | None,
                                     resolved_host: dict) -> tuple[dict, dict]:
    """Apply resolved title/relationship overlays before Brief, Prompt and Gate."""
    if not state:
        return expected, resolved_host
    expected = deepcopy(expected)
    resolved_host = dict(resolved_host)
    positions = state.get('position_overrides') or {}
    current_name = (resolved_host.get('name') or resolved_host.get('presentation_name') or '').strip()
    if current_name in positions:
        resolved_host['full_title'] = positions[current_name]
        resolved_host['user_explicit_role'] = positions[current_name]
    people = []
    for person in expected.get('resolved_people') or ():
        value = dict(person)
        if value.get('name') in positions:
            value['full_title'] = positions[value['name']]
            value['source_full_title'] = positions[value['name']]
        people.append(value)
    expected['resolved_people'] = tuple(people)
    obligations = []
    for obligation in expected.get('guest_title_obligations') or ():
        value = dict(obligation)
        if value.get('name') in positions:
            value['known_title'] = positions[value['name']]
            value['title_absent'] = False
            value['title_required'] = True
        obligations.append(value)
    expected['guest_title_obligations'] = tuple(obligations)
    for field, values in (state.get('relation_overrides') or {}).items():
        expected[field] = tuple(values)
    return expected, resolved_host
