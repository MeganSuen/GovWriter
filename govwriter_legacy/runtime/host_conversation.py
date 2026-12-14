"""General Host follow-up routing; no draft-specific exceptions."""
from __future__ import annotations

import json
import re

from govwriter_legacy.persistence.codec import digest


HOST_CONVERSATION_ROUTER_VERSION = 'host-conversation-router/2026-10-17-v4'
HOST_CONVERSATION_OUTPUT_BUDGET = {
    'policy_version': HOST_CONVERSATION_ROUTER_VERSION,
    'thinking_enabled': False,
    'provider_max_tokens': 2048,
}


def assemble_host_conversation_prompt(*, message: str, base_text: str,
                                      activity_constraints: dict,
                                      activity_material_contexts: list[dict],
                                      activity_message_contexts: list[dict],
                                      version_contexts: list[dict],
                                      attachment_texts: list[tuple[str, str]],
                                      conversation_turns: list[dict],
                                      pending_item: dict | None,
                                      current_version_no: int,
                                      source_refs: list[dict]) -> dict:
    attachment_block = '\n\n'.join(
        f'文件：{name}\n{text}' for name, text in attachment_texts
    ) or '无'
    visible_pending = (
        {
            'question': pending_item.get('question') or '',
            'unresolved': pending_item.get('unresolved') or [],
        }
        if pending_item else None
    )
    system = f'''HOST_CONVERSATION_ROUTER_V4
你负责判断用户在一份已经完成的主持稿之后想做什么。只允许三种结果：
1. answer_question：询问当前稿件写了什么、为什么这样写，或与改稿无关的普通交流。只回答，不改稿。
2. revise_full：用户明确要求增删、替换、改写或重新生成主持稿，而且要求已经足够明确。输出一条完整、可执行、不过度扩写的修改要求。
3. clarify：用户似乎要改稿，但缺少关键事实、指向不清，或与当前活动硬要求冲突。先提出一个最少必要问题，不生成新稿。

不得因为句末有问号就机械分类。特别是“稿子里写了某环节吗”属于 answer_question，除非用户同时明确要求补写或重写。
不得根据当前稿件的具体措辞发明专用规则。附件只是本次消息的材料，不等于自动重写指令。
默认把当前正式版本作为修改基准，继承它的称谓、结构、语气、节奏、重点和表达习惯；只改用户要求的范围，避免无故大改。只有用户明确指定第N版或vN时，reference_version_no才填写N，否则必须为null。
活动信息、活动材料正文、活动补充消息、所有正式版本、完整往返对话和仍有效的对话附件，共同构成同一稿型任务的连续上下文，不得彼此割裂。当前正式版本只是默认修改基准，不是唯一可读信息；用户明确点名旧版本时才把该版作为修改基准。
完整对话中的attachments只表示历史文件名；attachment_contexts才是仍在30天有效期内、可用于本轮理解的历史附件正文。没有attachment_contexts时，不得凭文件名猜附件内容。活动材料正文则以activity_material_contexts为准，不得把已经提供正文的材料误报成只有文件名。
用户已经说明目标、但把篇幅、语气、重点、衔接、节奏或已确认人物的篇幅安排交给小孙时，可以在当前稿、同一稿型任务的完整对话和已选证据内自主形成一条克制的修改要求，不要仅因这些软选择未逐项指定而追问。
活动名称、行业、人物、主持人、职位、机构关系、时间、地点、机构官网、议程、补充材料事实和数据属于硬事实。不得凭常识或模型记忆补写；变化必须逐项写入fact_changes。歧义时intent=clarify，只问一个最少必要问题，不输出待执行的fact_changes或preparation_changes。
fact_changes每项只能包含field、operation、subject、value、source五个字段。field只能是title、industry、host_person、host_name、host_role、person、position、organization_relation、event_time、location、org_website、agenda、supplement_note、data；operation只能是set、add、remove；source只能是user_message或attachment。已登记且能唯一命中的主持人简称或身份用host_person；用户明确提供自定义主持人姓名、身份时分别用host_name、host_role，并把host_name排在host_role之前。value必须能在本条消息或本条附件中逐字找到依据。
字数和活动风格是准备项。用户明确改变这些封闭设置时写入preparation_changes；含糊的“长一点、自然一点、活泼一些”留在normalized_requirement中，由小孙在现有风格框架内克制处理，不猜一个精确设置。preparation_changes每项只能包含field、value、evidence、source四个字段，field只能是word_count_estimate、style_liveliness、style_party_building、style_expertise、style_content、style_nature。evidence必须是本条消息或一份本条附件中的逐字依据。value取值：word_count_estimate为非负整数或空字符串；style_liveliness为lively/normal/serious；style_party_building为true/false；style_expertise为professional/general；style_content为vision/vision_opinion/practical；style_nature为closed/open。
只输出一个 JSON 对象，不输出分析过程或 Markdown：
{{"intent":"answer_question|revise_full|clarify","reply":"给用户的直接回答或澄清问题","normalized_requirement":"仅 revise_full 填写","fact_changes":[],"preparation_changes":[],"reference_version_no":null,"unresolved":[],"confidence":0.0}}
版本：{HOST_CONVERSATION_ROUTER_VERSION}'''
    user = f'''【用户本次原话】
{message}
【当前正式版本号】
v{current_version_no}
【同一稿型任务的完整可见对话（按发生顺序，未静默截断）】
{json.dumps(conversation_turns, ensure_ascii=False, sort_keys=True) if conversation_turns else '无'}
【上一待决项（独立字段）】
{json.dumps(visible_pending, ensure_ascii=False, sort_keys=True) if visible_pending else '无'}
【活动硬要求】
{json.dumps(activity_constraints, ensure_ascii=False, sort_keys=True)}
【活动材料正文与读取状态（同一任务上下文）】
{json.dumps(activity_material_contexts, ensure_ascii=False, sort_keys=True) if activity_material_contexts else '无'}
【活动级补充消息（同一任务上下文）】
{json.dumps(activity_message_contexts, ensure_ascii=False, sort_keys=True) if activity_message_contexts else '无'}
【全部正式版本（按版本号升序；均可用于理解沿革，当前版默认作为修改基准）】
{json.dumps(version_contexts, ensure_ascii=False, sort_keys=True) if version_contexts else '无'}
【当前正式主持稿】
{base_text}
【附件文字】
{attachment_block}
【任务】
按上面的三类合同判断并输出 JSON。普通问题的 reply 必须结合当前稿准确回答；需要澄清时只问最少必要问题。'''
    parts = [{'role': 'system', 'content': system}, {'role': 'user', 'content': user}]
    snapshot = {'parts': parts, 'source_refs': source_refs}
    return {
        'messages_or_parts_snapshot': snapshot,
        'roles_order': ['system', 'user'],
        'content_hash': digest(snapshot),
    }


def parse_host_conversation_result(value: str) -> dict:
    if not isinstance(value, str) or not value.strip():
        raise ValueError('host_conversation_empty')
    candidate = value.strip()
    fenced = re.fullmatch(r'```(?:json)?\s*(.*?)\s*```', candidate, re.S | re.I)
    if fenced:
        candidate = fenced.group(1)
    try:
        parsed = json.loads(candidate)
    except (json.JSONDecodeError, TypeError):
        raise ValueError('host_conversation_invalid_json') from None
    required = {
        'intent', 'reply', 'normalized_requirement', 'fact_changes',
        'preparation_changes',
        'reference_version_no', 'unresolved', 'confidence',
    }
    if not isinstance(parsed, dict) or set(parsed) != required:
        raise ValueError('host_conversation_invalid_shape')
    if parsed['intent'] not in ('answer_question', 'revise_full', 'clarify'):
        raise ValueError('host_conversation_invalid_intent')
    if not isinstance(parsed['reply'], str) or not isinstance(parsed['normalized_requirement'], str):
        raise ValueError('host_conversation_invalid_text')
    if not isinstance(parsed['fact_changes'], list):
        raise ValueError('host_conversation_invalid_fact_changes')
    fact_fields = {
        'title', 'industry', 'host_person', 'host_name', 'host_role', 'person', 'position',
        'organization_relation', 'event_time', 'location', 'org_website',
        'agenda', 'supplement_note', 'data',
    }
    for item in parsed['fact_changes']:
        if (not isinstance(item, dict) or
                set(item) != {'field', 'operation', 'subject', 'value', 'source'} or
                item['field'] not in fact_fields or
                item['operation'] not in ('set', 'add', 'remove') or
                item['source'] not in ('user_message', 'attachment') or
                not all(isinstance(item[key], str) for key in ('subject', 'value')) or
                not item['value'].strip()):
            raise ValueError('host_conversation_invalid_fact_changes')
    if not isinstance(parsed['preparation_changes'], list):
        raise ValueError('host_conversation_invalid_preparation_changes')
    preparation_fields = {
        'word_count_estimate', 'style_liveliness', 'style_party_building',
        'style_expertise', 'style_content', 'style_nature',
    }
    preparation_values = {
        'style_liveliness': {'lively', 'normal', 'serious'},
        'style_expertise': {'professional', 'general'},
        'style_content': {'vision', 'vision_opinion', 'practical'},
        'style_nature': {'closed', 'open'},
    }
    for item in parsed['preparation_changes']:
        if (not isinstance(item, dict) or
                set(item) != {'field', 'value', 'evidence', 'source'} or
                item['field'] not in preparation_fields or
                item['source'] not in ('user_message', 'attachment') or
                not isinstance(item['evidence'], str) or not item['evidence'].strip()):
            raise ValueError('host_conversation_invalid_preparation_changes')
        field = item['field']
        value = item['value']
        if field == 'word_count_estimate':
            if value != '' and (type(value) is not int or value < 0):
                raise ValueError('host_conversation_invalid_preparation_changes')
        elif field == 'style_party_building':
            if type(value) is not bool:
                raise ValueError('host_conversation_invalid_preparation_changes')
        elif type(value) is not str or value not in preparation_values[field]:
            raise ValueError('host_conversation_invalid_preparation_changes')
    reference_version_no = parsed['reference_version_no']
    if (reference_version_no is not None and
            (type(reference_version_no) is not int or reference_version_no < 1)):
        raise ValueError('host_conversation_invalid_reference_version')
    if (not isinstance(parsed['unresolved'], list) or
            any(not isinstance(item, str) for item in parsed['unresolved'])):
        raise ValueError('host_conversation_invalid_unresolved')
    confidence = parsed['confidence']
    if type(confidence) not in (int, float) or not 0 <= confidence <= 1:
        raise ValueError('host_conversation_invalid_confidence')
    if parsed['intent'] == 'revise_full':
        if not parsed['normalized_requirement'].strip() or parsed['unresolved']:
            raise ValueError('host_conversation_revision_incomplete')
    else:
        if not parsed['reply'].strip():
            raise ValueError('host_conversation_reply_required')
        if (parsed['fact_changes'] or parsed['preparation_changes'] or
                reference_version_no is not None):
            raise ValueError('host_conversation_nonrevision_changes')
    return {
        **parsed,
        'reply': parsed['reply'].strip(),
        'normalized_requirement': parsed['normalized_requirement'].strip(),
        'fact_changes': [{
            **item,
            'subject': item['subject'].strip(),
            'value': item['value'].strip(),
        } for item in parsed['fact_changes']],
        'preparation_changes': [{
            **item,
            'evidence': item['evidence'].strip(),
        } for item in parsed['preparation_changes']],
        'confidence': float(confidence),
    }
