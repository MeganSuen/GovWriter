"""Deterministic Host facts projected from authorized Activity evidence."""
from __future__ import annotations

import re


RELATION_KEYS = ('主办', '承办', '协办', '支持')
OPENING_INTRO_LABEL = re.compile(r'嘉宾(?:/参与方)?介绍|介绍嘉宾|领导介绍|介绍领导|正式介绍')
# Only terminal/post-event actions belong in the formal closing.  Mid-agenda
# breaks such as tea breaks or rest-area logistics are silent execution rows,
# even when a flattened table attaches the next section heading to that row.
FOLLOW_LABEL = re.compile(r'后续|会后|合影|合照')
TOPIC_LABEL = re.compile(r'主题|交流|分享|演讲|报告')
TIME_ROW = re.compile(
    r'^\s*(?P<time>(?:[01]?\d|2[0-3])[:：][0-5]\d'
    r'(?:\s*[-—–至~～]\s*(?:[01]?\d|2[0-3])[:：][0-5]\d)?)'
    r'\s*(?P<label>.*)$',
)
PERSON_CONTEXT = re.compile(
    r'董事长|监事|行长|书记|总裁|总经理|总审计师|总监|董事会秘书|主任|处长|院长|部长|教授|'
    r'学术顾问|博士|分析师|负责人|创始人|CEO|CMO|CTO|先生|女士|嘉宾|代表|'
    r'同事|主持|致辞|演讲|分享'
)
PERSON_ONLY = re.compile(r'^[\u4e00-\u9fff·]{2,8}$')
PERSON_ROLE_SUFFIX = re.compile(
    r'(?:(?:党委)?(?:书记|副书记)|副?行长|副?总裁|副?总经理|副?经理|总审计师|'
    r'副?主任|副?处长|副?院长|助理院长|副?部长|主管|负责人|博士|教授|学术顾问|'
    r'分析师|代表|嘉宾|同事|主持|监事|总监|董事会秘书|技术官|工程师|人员|成员)$',
)
TOP_LEVEL_SECTION = re.compile(
    r'^(?:[（(][一二三四五六七八九十百\d]+[）)]|[一二三四五六七八九十百]+[、.]|\d+[.、])'
)
NUMBERED_AGENDA_ITEM = re.compile(
    r'^(?:[（(][一二三四五六七八九十百\d]+[）)]|\d+[、.])\s*\S+'
)
ROSTER_SECTION_HEAD = re.compile(
    r'^(?:[一二三四五六七八九十百\d]+[、.]?\s*)?'
    r'(?:[\u4e00-\u9fffA-Za-z0-9·（）()]{2,24})?'
    r'(?:出席领导|出席人员(?:名单)?|出席单位|出席嘉宾|嘉宾名单|参会领导|参会人员|人员名单)\s*$',
)
ROSTER_TABLE_HEADER = re.compile(
    r'^(?:时间|序号|姓名|单位|职务|部门|内容|环节|发言人)'
    r'(?:\s+(?:时间|序号|姓名|单位|职务|部门|内容|环节|发言人))*$'
)
AGENDA_LAYOUT_HEADER = re.compile(
    r'^(?:(?:[一二三四五六七八九十百]+[、.]|\d+[.、])\s*)?(?:活动|会议)?议程(?:安排)?'
    r'(?:[（(][^（）()]{1,12}[）)])?$'
    r'|^环节、主题及出席嘉宾$|^(?:时间|内容)$',
)
AGENDA_PREAMBLE = re.compile(r'具体议程(?:安排)?如下[：:]?$')
AGENDA_NOTE = re.compile(r'^(?:注|备注)\s*[：:]')
ATTACHMENT_HEAD = re.compile(r'^附(?:件)?(?:\s*[：:].*)?$')
EVENT_RULE = re.compile(
    r'(?:每(?:家|位|组|个)|单(?:家|位|组)|每轮|每场)[^。；;\n]{0,36}'
    r'(?:\d+\s*分钟|问答|提问|答辩|限时|时间)'
)
RELATIONSHIP_HISTORY = re.compile(
    r'(?:第[一二三四五六七八九十百\d]+(?:期|届|场|次)|系列活动|'
    r'自\d{4}年|合作以来|合作(?:已|近|超过|逾)?[一二三四五六七八九十百\d]+年|'
    r'长期合作|战略合作|合作关系)'
)
BACKSTAGE_LOGISTICS = re.compile(
    r'(?:签到|报到|候场|休息室|VIP|逐家分别进入|路演前|门牌|地址|'
    r'[一二三四五六七八九十\d]+楼|\d{2,4}(?:会议室|室)|会议室)'
)
RELEVANCE_KEYS = (
    '出席', '嘉宾', '领导', '介绍', '主题交流', '后续', '合影', '休息区', '客方', '东道主',
    '主持', '开场', '致辞', '分享', '演讲', '交流', *RELATION_KEYS,
)
EVENT_TIME_LABEL = re.compile(
    r'^(?:(?:[一二三四五六七八九十百]+|\d+)[、.]\s*)?'
    r'(?:活动|会议)?(?:时间|日期)\s*[：:]?\s*(?P<value>.*)$'
)
EVENT_DATE_WITH_OPTIONAL_TIME = re.compile(
    r'(?:(?:\d{4}\s*年\s*)?\d{1,2}\s*月\s*\d{1,2}\s*日|'
    r'\d{4}\s*[-/.]\s*\d{1,2}\s*[-/.]\s*\d{1,2})'
    r'(?:\s*[（(][^）)\n]{1,8}[）)])?'
    r'(?:\s*(?:上午|下午|晚上|中午)?\s*\d{1,2}\s*[:：]\s*\d{2})?'
)
ORGANIZATION_SUFFIX = re.compile(
    r'(?:单位|机构|银行|公司|集团|投资|部门|中心|办公室|支行|分行|学院|大学|研究院|'
    r'研究所|协会|委员会|能源)$',
)
RELATION_CONTINUATION_ORGANIZATION = re.compile(
    r'(?:单位|机构|银行|公司|集团|投资|部门|中心|办公室|支行|分行|学院|大学|研究院|'
    r'研究所|协会|委员会|校友会|分会|项目|平台|加速器|孵化器|能源|'
    r'主办方|承办方|协办方|支持方)$'
)
ROSTER_SUBSECTION_HEAD = re.compile(
    r'^(?:[（(][一二三四五六七八九十\d]+[）)]|\d+[、.])\s*\S+$'
)
NON_AGENDA_SECTION_HEAD = re.compile(
    r'^(?:[一二三四五六七八九十百]+[、.]|\d+[、.])\s*'
    r'(?:出席|参会|嘉宾|人员|单位|仪式安排|活动背景|组织架构|活动组织|会议组织)'
)
CEREMONY_SECTION_HEAD = re.compile(
    r'^(?:[一二三四五六七八九十百]+[、.]|\d+[、.])\s*仪式安排\s*$'
)
CEREMONY_ASSIGNMENT = re.compile(
    r'^(?:(?:[（(][一二三四五六七八九十百\d]+[）)]|'
    r'[一二三四五六七八九十百\d]+[、.])\s*)?'
    r'(?P<label>[^：:\n]{1,16}(?:嘉宾|代表))\s*[：:]\s*(?P<people>.+)$'
)
AGENDA_ROLE_PREFIX = re.compile(
    r'^(?:副?董事长|理事长|副?总裁|副?行长|副?总经理|党委书记|党委副书记|'
    r'纪委书记|书记|副书记|主席|秘书长|副?主任|副?部长|副?院长|项目总监|'
    r'总监|首席顾问|顾问|产品经理|项目经理|业务经理|研究经理|经理|教授|博士|'
    r'分析师|负责人)'
)
RELATION_ROLE_TO_FIELD = {
    '主办': 'organizers',
    '支持': 'supporters',
    '承办': 'undertakers',
    '协办': 'coorganizers',
}
UNKNOWN_SPOKEN_ADDRESS_PLACEHOLDER = '【称谓】'
UNKNOWN_FORMAL_HONORIFIC_PLACEHOLDER = r'【先生\女士】'
SAFE_SPOKEN_ADDRESS_POLICY_VERSION = 'host-person-address-three-form/2026-09-29-v2'
OPENING_ROSTER_POLICY_VERSION = 'host-opening-formal-roster-level-and-bank-head-office/2026-10-01-v4'
CONTEXTUAL_ACTIVITY_HOST_ROLE = '活动主持人'
TITLE_ROLE_SEPARATOR = re.compile(r'[、，,；;/／|｜]+')

OPENING_CLEAR_EXCLUSION = re.compile(
    r'(?:主管|科长|学生|分析师|工程师|项目组成员|普通员工|业务人员)'
)
OPENING_CLEAR_INCLUSION = re.compile(
    r'(?:党委书记|党委副书记|纪委书记|书记|副书记|董事长|副董事长|总裁|副总裁|'
    r'行长|副行长|总经理|副总经理|总经理助理|见习总经理助理|总审计师|董事会秘书|'
    r'业务总监|财务总监|首席[^\s，,、；;]{0,8}官|部长|副部长|主任|副主任|处长|副处长|'
    r'院长|副院长|助理院长|教授|学术顾问)'
)

GENERIC_AGENDA_SPEAKER_PREFIXES = {
    '开场', '开幕', '闭幕', '总结', '领导', '嘉宾', '代表', '专家', '主持',
    '行业', '产业', '主题', '专题', '主旨', '案例', '经验', '项目',
    '成果', '业务', '技术', '金融', '党建', '合作', '交流', '部门',
    '单位', '机构', '企业', '银行', '团队', '学员',
}

def _clean_lines(value) -> tuple[str, ...]:
    if isinstance(value, str):
        source = value.splitlines()
    else:
        source = value or ()
    return tuple(_strip_layout_marks(str(line)) for line in source if _strip_layout_marks(str(line)))


def _strip_layout_marks(value: str) -> str:
    return (value or '').strip().strip('\ufeff\u200e\u200f\u202a\u202b\u202c\u202d\u202e').strip()


def _split_heading(line: str) -> tuple[str, str]:
    head, sep, rest = line.partition('：')
    if not sep:
        head, sep, rest = line.partition(':')
    return (head.strip(), rest.strip()) if sep else (line.strip(), '')


def _person_candidate(value: str) -> bool:
    """Accept name-shaped values while rejecting structural role/organization labels."""
    value = (value or '').strip()
    return bool(
        PERSON_ONLY.fullmatch(value)
        and value not in GENERIC_AGENDA_SPEAKER_PREFIXES
        and not PERSON_ROLE_SUFFIX.search(value)
        and not ORGANIZATION_SUFFIX.search(value)
        and not ROSTER_TABLE_HEADER.match(value)
        and not ROSTER_SECTION_HEAD.match(value)
    )


def _names(text: str, *, explicit_people: bool = False,
           allow_context_tail: bool = True) -> list[str]:
    """Conservative name parsing; topic prose must never become a person fact."""
    names: list[str] = []
    for raw in re.split(r'[、，,;；/]', text or ''):
        part = raw.strip().rstrip('。.')
        if not part:
            continue
        titled_name = re.search(
            r'(?:副?董事长|副?总裁|副?行长|副?总经理|副?经理|党委书记|党委副书记|'
            r'纪委书记|副?书记|副?主任|副?处长|副?院长|助理院长|副?部长|'
            r'联合创始人|创始人|CEO|CMO|CTO|博士|教授|分析师|负责人)\s*'
            r'([一-鿿·]{2,4})(?:教授|博士|先生|女士)?$',
            part,
            flags=re.I,
        )
        if titled_name and _person_candidate(titled_name.group(1)):
            names.append(titled_name.group(1))
            continue
        match = re.search(r'(?:代表|同事|嘉宾|负责人|先生|女士)\s*([\u4e00-\u9fff·]{2,8})$', part)
        if match and _person_candidate(match.group(1)):
            names.append(match.group(1))
            continue
        spaced = re.search(r'\S\s{2,}([\u4e00-\u9fff·]{2,8})$', part)
        if spaced and _person_candidate(spaced.group(1)):
            names.append(spaced.group(1))
            continue
        parenthetical = re.search(r'[（(][^（）()]*\s([\u4e00-\u9fff·]{2,4})[）)]?$', part)
        if parenthetical and _person_candidate(parenthetical.group(1)):
            names.append(parenthetical.group(1))
            continue
        institution_named = re.search(
            r'(?:银行|学院|大学|投资|集团|公司|中心|研究院|研究所|协会|委员会|办公室|分行|支行)'
            r'\s+([\u4e00-\u9fff·]{2,4})[）)]?$',
            part,
        )
        if institution_named and _person_candidate(institution_named.group(1)):
            names.append(institution_named.group(1))
            continue
        titled = re.search(
            r'(?:副?总经理|副?部长|副?行长|副书记|书记|博士|分析师|负责人)\s*'
            r'([\u4e00-\u9fff·]{2,4})$',
            part,
        )
        if titled and _person_candidate(titled.group(1)):
            names.append(titled.group(1))
            continue
        if allow_context_tail and PERSON_CONTEXT.search(part):
            tail = re.search(r'([\u4e00-\u9fff·]{2,8})$', part)
            if tail and _person_candidate(tail.group(1)):
                names.append(tail.group(1))
                continue
        if explicit_people:
            tail = re.search(r'([\u4e00-\u9fff·]{2,3})$', part)
            if tail and _person_candidate(tail.group(1)):
                names.append(tail.group(1))
    return names


def agenda_segments(agenda_items) -> tuple[dict, ...]:
    """Turn agenda lines into event segments while discarding layout-only rows."""
    lines = _clean_lines(agenda_items)
    segments: list[dict] = []
    current: dict | None = None
    note_mode = False
    has_explicit_agenda_header = any(AGENDA_LAYOUT_HEADER.match(line) for line in lines)
    agenda_mode = not has_explicit_agenda_header
    for line in lines:
        if ATTACHMENT_HEAD.match(line):
            if current:
                segments.append(current)
            current = None
            break
        if AGENDA_NOTE.match(line):
            if current:
                segments.append(current)
            current = None
            note_mode = True
            continue
        if AGENDA_LAYOUT_HEADER.match(line):
            if current:
                segments.append(current)
                current = None
            agenda_mode = True
            note_mode = False
            continue
        if agenda_mode and (
            ROSTER_SECTION_HEAD.match(line)
            or CEREMONY_SECTION_HEAD.match(line)
            or (has_explicit_agenda_header and NON_AGENDA_SECTION_HEAD.match(line))
        ):
            if current:
                segments.append(current)
            current = None
            break
        if not agenda_mode:
            continue
        if ROSTER_TABLE_HEADER.match(line):
            continue
        timed = TIME_ROW.match(line)
        if timed:
            note_mode = False
            if current:
                segments.append(current)
            label = timed.group('label').strip(' -—–')
            current = {
                'time': timed.group('time').replace('：', ':'),
                'label': label,
                'details': [],
                # A timed agenda label can contain an explicit parenthetical
                # speaker, but generic labels such as "开场致辞" are not names.
                'speakers': _all_agenda_names(label),
            }
            continue
        if note_mode or AGENDA_PREAMBLE.search(line):
            continue
        head, rest = _split_heading(line)
        numbered = bool(NUMBERED_AGENDA_ITEM.match(line))
        host_detail = bool(re.match(r'^[（(]主持人\s*[：:]', line))
        affiliation_detail = bool(
            current and NUMBERED_AGENDA_ITEM.match(current.get('label') or '')
            and rest and (
                ORGANIZATION_SUFFIX.search(head)
                or head in ('上海科技银行', '栖澜技术交易中心')
            )
        )
        new_plain_segment = bool(
            numbered
            or (
                rest and not host_detail and not affiliation_detail
                and not re.search(r'\d\s*[：:]\s*\d', line)
            )
            or OPENING_INTRO_LABEL.search(head)
            or TOPIC_LABEL.search(head)
            or FOLLOW_LABEL.search(head)
            or line in ('开场', '结束', '活动结束')
        )
        if current is not None and not current.get('time') and new_plain_segment:
            segments.append(current)
            current = None
        if current is None:
            if rest and not numbered and not ROSTER_SECTION_HEAD.match(head):
                current = {
                    'time': '', 'label': head, 'details': [rest],
                    'speakers': _all_agenda_names(
                        rest, explicit_people=bool(OPENING_INTRO_LABEL.search(head)),
                    ),
                }
                segments.append(current)
                current = None
            elif line and not ROSTER_SECTION_HEAD.match(line):
                current = {
                    'time': '', 'label': line, 'details': [],
                    'speakers': _all_agenda_names(line),
                }
            continue
        if current.get('time') and not current.get('label'):
            current['label'] = line
            current['speakers'] = _all_agenda_names(line)
            continue
        current['details'].append(line)
        found_names = _all_agenda_names(line)
        if (
            not found_names
            and _person_candidate(re.sub(r'\s+', '', line))
            and len(re.sub(r'\s+', '', line)) <= 3
            and len(current['details']) >= 2
        ):
            found_names = [re.sub(r'\s+', '', line)]
        for name in found_names:
            if name not in current['speakers']:
                current['speakers'].append(name)
    if current:
        segments.append(current)
    assignments = _ceremony_assignments(lines)
    result = []
    for segment in segments:
        label = (segment.get('label') or '').strip()
        details = tuple(item for item in segment.get('details') or () if item)
        if not label and not details:
            continue
        segment_assignments = tuple(
            item for item in assignments
            if any(action in label for action in item['actions'])
        )
        result.append({
            'time': segment.get('time') or '',
            'label': label,
            'details': details,
            'speakers': tuple(segment.get('speakers') or ()),
            'ceremony_assignments': segment_assignments,
        })
    return tuple(result)


def _ceremony_assignments(lines) -> tuple[dict, ...]:
    """Bind explicitly labelled ceremony participants without treating them as speakers."""
    in_section = False
    results = []
    for line in lines:
        if CEREMONY_SECTION_HEAD.match(line):
            in_section = True
            continue
        if not in_section:
            continue
        match = CEREMONY_ASSIGNMENT.match(line)
        if match is None and TOP_LEVEL_SECTION.match(line):
            break
        if match is None:
            continue
        label = match.group('label').strip()
        actions = tuple(dict.fromkeys(
            normalized
            for source, normalized in (
                ('签约', '签约'), ('揭牌', '揭牌'), ('启动', '启动'),
                ('宣誓', '宣誓'), ('授牌', '授牌'), ('颁证', '颁发'),
                ('领证', '颁发'), ('合影', '合影'),
            )
            if source in label
        ))
        people = tuple(dict.fromkeys(_names(match.group('people'), explicit_people=True)))
        if actions and people:
            results.append({'label': label, 'actions': actions, 'people': people})
    return tuple(results)


def _all_agenda_names(text: str, *, explicit_people: bool = False) -> list[str]:
    if (
        any(token in (text or '') for token in ('签到', '报到', '入场', '茶歇', '参观', '离场', '候场', '休息室'))
        and not re.search(r'发言|讲话|致辞|分享|演讲|报告|介绍', text or '')
    ):
        return []
    action_tokens = ('发言', '讲话', '致辞', '分享', '演讲', '报告', '介绍')
    names = [
        name for name in _names(
            text, explicit_people=explicit_people, allow_context_tail=False,
        )
        if not any(token in name for token in action_tokens)
    ]
    compact = re.sub(r'\s+', '', text or '')
    patterns = (
        r'(?:副?董事长|理事长|副?总裁|副?行长|副?总经理|党委书记|党委副书记|纪委书记|书记|副书记|主席|秘书长|主任|部长|院长|项目总监|总监|首席顾问|顾问|产品经理|项目经理|业务经理|研究经理|经理|教授|博士|分析师|负责人)([\u4e00-\u9fff·]{2,4})(?=(?:发言|讲话|致辞|分享|演讲|报告|介绍))',
        r'^(?:\d+[、.]\s*)?([\u4e00-\u9fff·]{2,3})(?=(?:发言|讲话|致辞|分享|演讲|报告|介绍))',
        r'(?:银行|学院|大学|研究院|研究所|公司|集团|中心|部门|联盟|工作室|业务部|研究部)([\u4e00-\u9fff·]{2,4})(?=(?:发言|讲话|致辞|分享|演讲|报告|介绍))',
        r'[：:]([\u4e00-\u9fff·]{2,4})(?=(?:党委|纪委|副?董事长|副?总裁|副?行长|副?总经理|工会主席))',
    )
    for pattern in patterns:
        for match in re.finditer(pattern, compact):
            name = AGENDA_ROLE_PREFIX.sub('', match.group(1))
            if _person_candidate(name) and name not in names:
                names.append(name)
    return names


def agenda_facts(agenda_items) -> dict:
    items = _clean_lines(agenda_items)
    segments = agenda_segments(items)
    opening_people: list[str] = []
    followup = ''
    topic = ''
    intro_section = False
    followup_section = False
    for segment in segments:
        label = segment['label']
        detail = '；'.join(segment['details'])
        if OPENING_INTRO_LABEL.search(label):
            intro_section = True
            for name in segment['speakers'] or _names(detail):
                if name not in opening_people:
                    opening_people.append(name)
        if FOLLOW_LABEL.search(label) and not followup:
            followup_section = True
            if detail:
                followup = detail
            elif segment.get('time'):
                followup = label
        if TOPIC_LABEL.search(label) and not topic:
            topic = detail or label
    # Compatibility for compact "嘉宾介绍：甲、乙" agenda inputs.
    for item in items:
        head, rest = _split_heading(item)
        if OPENING_INTRO_LABEL.search(head):
            intro_section = True
            for name in _names(rest, explicit_people=True):
                if name not in opening_people:
                    opening_people.append(name)
        if FOLLOW_LABEL.search(head) and rest and not followup:
            followup_section = True
            followup = rest
        if TOPIC_LABEL.search(head) and rest and not topic:
            topic = rest
    return {
        'agenda_items': items,
        'agenda_segments': segments,
        'guest_section': intro_section,
        'guests': tuple(opening_people),
        'opening_intro_people': tuple(opening_people),
        'followup_section': followup_section,
        'followup': followup,
        'topic': topic,
        'missing_guest_source': intro_section and not bool(opening_people),
        'missing_followup_source': followup_section and not bool(followup),
    }


def missing_critical_source(facts: dict) -> bool:
    return bool(facts.get('missing_guest_source') or facts.get('missing_followup_source'))


def relation_facts(text: str) -> dict:
    """Exact role/organization pairs. Names alone are not relationships."""
    grouped = {'主办': [], '支持': [], '承办': [], '协办': []}
    statements = _relation_groups(text)
    for role, organization in _relation_pairs(text):
        if organization not in grouped[role]:
            grouped[role].append(organization)
    return {
        'statements': tuple(statements),
        'organizers': tuple(grouped['主办']),
        'supporters': tuple(grouped['支持']),
        'undertakers': tuple(grouped['承办']),
        'coorganizers': tuple(grouped['协办']),
    }


def _relation_pairs(text: str) -> list[tuple[str, str]]:
    pairs = []
    current_role = ''
    for raw_line in (text or '').splitlines():
        line = _strip_layout_marks(raw_line)
        if not line:
            continue
        labelled = re.match(
            r'^(?:联合)?(?P<role>主办|承办|协办|支持)(?:单位)?\s*[：:]\s*(?P<organizations>.*)$',
            line,
        )
        if labelled:
            current_role = labelled.group('role')
            for organization in _split_organizations(labelled.group('organizations')):
                pair = (current_role, organization)
                if pair not in pairs:
                    pairs.append(pair)
            continue
        if current_role and _relation_continuation_block(line):
            for organization in _split_organizations(line):
                pair = (current_role, organization)
                if pair not in pairs:
                    pairs.append(pair)
            continue
        current_role = ''
    for clause in re.split(r'[。；;\n]+', text or ''):
        clause = clause.strip()
        if not clause:
            continue
        labelled = list(re.finditer(
            r'(?P<role>主办|承办|协办|支持)(?:单位)?\s*[：:]\s*'
            r'(?P<organizations>.*?)(?=(?:主办|承办|协办|支持)(?:单位)?\s*[：:]|$)',
            clause,
        ))
        if labelled:
            for match in labelled:
                for organization in _split_organizations(match.group('organizations')):
                    pairs.append((match.group('role'), organization))
            continue
        # In a delivery draft, explicit thanks to an institution for its
        # "support" is a relationship assertion even when it is written as
        # prose rather than as a source-table label.  Keep this deliberately
        # narrower than a raw search for the word 支持 so sentences such as
        # “金融为创新提供耐心和支持” remain ordinary thematic prose.
        prose_support_patterns = (
            re.compile(
                r'(?:也)?感谢\s*(?P<organization>'
                r'贵(?:院|行|司|校|单位|机构)|'
                r'[\u4e00-\u9fffA-Za-z0-9·（）()]{2,40}?'
                r'(?:银行|学院|大学|公司|集团|中心|研究院|研究所|协会|委员会|'
                r'办公室|分行|支行|机构|能源))'
                r'[^。！？\n]{0,40}?支持'
            ),
            re.compile(
                r'^(?P<organization>'
                r'[\u4e00-\u9fffA-Za-z0-9·（）()]{2,40}?'
                r'(?:银行|学院|大学|公司|集团|中心|研究院|研究所|协会|委员会|'
                r'办公室|分行|支行|机构|能源))'
                r'(?:为|对)[^。！？\n]{0,40}?支持'
            ),
        )
        for pattern in prose_support_patterns:
            for support_match in pattern.finditer(clause):
                pair = ('支持', support_match.group('organization').strip())
                if pair not in pairs:
                    pairs.append(pair)
        cursor = 0
        for match in re.finditer(r'(?:共同)?(?P<role>主办|承办|协办|支持)(?=$|[，,、])', clause):
            value = clause[cursor:match.start()].strip(' ，,、')
            cursor = match.end()
            # Natural delivery prose introduces the exact organization after
            # “活动/论坛/会议 + 由”.  The event title and optional whitespace
            # are grammatical framing, not part of the organization identity.
            # Require the explicit “由” boundary: arbitrary prefixes remain
            # assertions and are still rejected by the exact relationship Gate.
            event_by = list(re.finditer(r'(?:活动|论坛|会议)\s*由\s*', value))
            if event_by:
                value = value[event_by[-1].end():].strip()
            value = re.sub(r'^(?:本次|本场)?活动(?:由)?', '', value).strip()
            value = re.sub(r'^由', '', value).strip()
            for organization in _split_organizations(value):
                # Ordinary prose such as “提供耐心和支持” is not a formal
                # supporter assertion.  Unlabelled prose must have an
                # organization-shaped subject; labelled source rows above keep
                # accepting their exact registered names.
                if not (
                    RELATION_CONTINUATION_ORGANIZATION.search(organization)
                    or re.search(r'[A-Za-z]', organization)
                ):
                    continue
                pair = (match.group('role'), organization)
                if pair not in pairs:
                    pairs.append(pair)
    return pairs


def _split_organizations(value: str) -> list[str]:
    results = []
    value = re.sub(r'(?:共同|联合)?主办(?:单位)?\s*$', '', value or '').strip()
    primary_items = re.split(r'\s*(?:、|，|,|及|与)\s*', value)
    items = []
    for item in primary_items:
        joint = tuple(part.strip() for part in item.split('和'))
        if len(joint) == 2 and all(ORGANIZATION_SUFFIX.search(part) for part in joint):
            items.extend(joint)
        else:
            items.append(item)
    for item in items:
        item = item.strip(' ：:（）()“”"。；;').removeprefix('由').strip()
        item = re.sub(r'^(?:本次|本场)?活动(?:由)?', '', item).strip()
        item = re.sub(r'(?:共同|联合)$', '', item).strip()
        if item and item not in ('共同', '联合'):
            results.append(item)
    return results


def relevant_paragraphs(text: str) -> list[str]:
    if not (text or '').strip():
        return []
    blocks = [part.strip() for part in re.split(r'\n\s*\n', text) if part.strip()]
    if not blocks:
        blocks = [text.strip()]
    return [part for part in blocks if any(key in part for key in RELEVANCE_KEYS)]


def _material_blocks(text: str) -> list[tuple[str, int, int]]:
    if not (text or '').strip():
        return []
    blocks = []
    for match in re.finditer(r'\S(?:.*?\S)?(?=\n\s*\n|\Z)', text, re.S):
        blocks.append((match.group(0), match.start(), match.end()))
    return blocks


def _labelled_relationship_role(value: str) -> str:
    match = re.match(
        r'^(?:联合)?(?P<role>主办|承办|协办|支持)(?:单位)?\s*[：:]',
        _strip_layout_marks(value),
    )
    return match.group('role') if match else ''


def _relation_continuation_block(value: str) -> bool:
    """Recognize organization rows flattened beneath a labelled relationship row."""
    value = _strip_layout_marks(value)
    if (
        not value or len(value) > 60 or _labelled_relationship_role(value)
        or TOP_LEVEL_SECTION.match(value) or TIME_ROW.match(value)
        or AGENDA_LAYOUT_HEADER.match(value) or ROSTER_TABLE_HEADER.match(value)
        or re.search(r'[：:。；;!?！？]', value)
    ):
        return False
    return bool(
        RELATION_CONTINUATION_ORGANIZATION.search(value)
        or re.search(r'[A-Za-z]', value)
    )


def _relation_groups(text: str) -> list[str]:
    groups: list[str] = []
    current: list[str] = []
    for content, _start, _end in _material_blocks(text):
        stripped = _strip_layout_marks(content)
        if _labelled_relationship_role(stripped):
            if current:
                groups.append('\n\n'.join(current))
            current = [content]
            continue
        if current and _relation_continuation_block(stripped):
            current.append(content)
            continue
        if current:
            groups.append('\n\n'.join(current))
            current = []
        if any(key in stripped for key in RELATION_KEYS):
            groups.append(content)
    if current:
        groups.append('\n\n'.join(current))
    return groups


def _roster_section_heading(block: str) -> bool:
    return bool(ROSTER_SECTION_HEAD.match(_strip_layout_marks(block)))


def host_material_evidence_ranges(text: str) -> list[dict]:
    """Return granular exact spans; never merge unrelated prose around a match."""
    roster_ranges = _roster_evidence_ranges(text)
    ceremony_ranges = _ceremony_evidence_ranges(text)
    precise_ranges = roster_ranges + ceremony_ranges
    blocks = []
    for content, start, end in _material_blocks(text):
        line_matches = list(re.finditer(r'[^\r\n]+', content))
        covered = [
            match for match in line_matches
            if any(
                item['start'] <= start + match.start()
                and start + match.end() <= item['end']
                for item in precise_ranges
            )
        ]
        if covered and len(covered) == len(line_matches):
            continue
        if covered:
            for match in line_matches:
                absolute_start, absolute_end = start + match.start(), start + match.end()
                if any(
                    item['start'] <= absolute_start and absolute_end <= item['end']
                    for item in precise_ranges
                ):
                    continue
                blocks.append((match.group(0), absolute_start, absolute_end))
            continue
        blocks.append((content, start, end))
    results: list[dict] = list(precise_ranges)
    appendix_mode = False
    for block_index, (content, start, end) in enumerate(blocks):
        stripped = _strip_layout_marks(content)
        if ATTACHMENT_HEAD.match(stripped):
            appendix_mode = True
            continue
        if appendix_mode:
            if _roster_section_heading(stripped) or AGENDA_LAYOUT_HEADER.match(stripped):
                appendix_mode = False
            else:
                continue
        kind = ''
        if EVENT_RULE.search(stripped) and not BACKSTAGE_LOGISTICS.search(stripped):
            kind = 'event_rule'
        elif RELATIONSHIP_HISTORY.search(stripped) and not BACKSTAGE_LOGISTICS.search(stripped):
            kind = 'relationship_history'
        elif TIME_ROW.match(stripped):
            kind = 'agenda_segment'
        elif CEREMONY_ASSIGNMENT.match(stripped):
            kind = 'ceremony_assignment'
        elif any(key in stripped for key in RELATION_KEYS):
            kind = 'relationship_statement'
            if _labelled_relationship_role(stripped):
                for follow_content, _follow_start, follow_end in blocks[block_index + 1:]:
                    if not _relation_continuation_block(follow_content):
                        break
                    end = follow_end
        elif any(key in stripped for key in RELEVANCE_KEYS):
            kind = 'host_relevant_paragraph'
        if kind:
            results.append({'start': start, 'end': end, 'kind': kind})
    unique = {
        (item['start'], item['end'], item['kind']): item
        for item in results
    }
    return sorted(
        unique.values(),
        key=lambda item: (item['start'], item['end'], item['kind']),
    )


def _roster_evidence_ranges(text: str) -> list[dict]:
    """Split formal roster layouts line by line so grouped DOCX blocks remain parseable."""
    results = []
    roster_mode = False
    for match in re.finditer(r'[^\r\n]+', text or ''):
        value = _strip_layout_marks(match.group(0))
        if not value:
            continue
        if _roster_section_heading(value):
            roster_mode = True
            results.append({'start': match.start(), 'end': match.end(), 'kind': 'roster_heading'})
            continue
        if not roster_mode:
            continue
        if AGENDA_LAYOUT_HEADER.match(value) or (
            TOP_LEVEL_SECTION.match(value) and not ROSTER_SUBSECTION_HEAD.match(value)
        ):
            roster_mode = False
            continue
        if ATTACHMENT_HEAD.match(value):
            roster_mode = False
            continue
        if not ROSTER_TABLE_HEADER.match(value):
            results.append({'start': match.start(), 'end': match.end(), 'kind': 'roster_row'})
    return results


def _ceremony_evidence_ranges(text: str) -> list[dict]:
    """Keep each explicit ceremony assignment independently attributable."""
    results = []
    in_section = False
    for match in re.finditer(r'[^\r\n]+', text or ''):
        value = _strip_layout_marks(match.group(0))
        if not value:
            continue
        if CEREMONY_SECTION_HEAD.match(value):
            in_section = True
            continue
        assignment = CEREMONY_ASSIGNMENT.match(value) if in_section else None
        if assignment:
            results.append({
                'start': match.start(), 'end': match.end(),
                'kind': 'ceremony_assignment',
            })
        elif in_section and TOP_LEVEL_SECTION.match(value):
            break
    return results


def event_time_evidence_range(text: str) -> dict | None:
    """Return the exact source span and raw event-time wording, with or without a year."""
    lines = list(re.finditer(r'[^\r\n]+', text or ''))
    for index, line_match in enumerate(lines):
        line = _strip_layout_marks(line_match.group(0))
        label = EVENT_TIME_LABEL.match(line)
        if label:
            value = _strip_layout_marks(label.group('value'))
            end = line_match.end()
            if not value:
                for follow in lines[index + 1:]:
                    value = _strip_layout_marks(follow.group(0))
                    if value:
                        end = follow.end()
                        break
            if value and (EVENT_DATE_WITH_OPTIONAL_TIME.search(value) or TIME_ROW.match(value)):
                return {
                    'start': line_match.start(), 'end': end,
                    'kind': 'event_time_raw', 'value': value,
                }
        match = EVENT_DATE_WITH_OPTIONAL_TIME.search(line)
        if match:
            value = _strip_layout_marks(match.group(0))
            return {
                'start': line_match.start() + match.start(),
                'end': line_match.start() + match.end(),
                'kind': 'event_time_raw', 'value': value,
            }
    return None


def agenda_human_context_ranges(text: str) -> list[dict]:
    """Select only concise, spoken-useful context from agenda notes.

    Operational directions remain available in the source audit but never
    become Writer-visible evidence cards.
    """
    results = []
    for match in re.finditer(r'[^\r\n]+', text or ''):
        value = _strip_layout_marks(match.group(0))
        if not value or BACKSTAGE_LOGISTICS.search(value):
            continue
        if EVENT_RULE.search(value):
            results.append({'start': match.start(), 'end': match.end(), 'kind': 'event_rule'})
        elif RELATIONSHIP_HISTORY.search(value):
            results.append({'start': match.start(), 'end': match.end(), 'kind': 'relationship_history'})
    return results


def host_material_selection_ranges(text: str) -> list[tuple[int, int]]:
    """Compatibility surface for callers that only consume exact range pairs."""
    evidence = host_material_evidence_ranges(text)
    results = []
    index = 0
    while index < len(evidence):
        item = evidence[index]
        if item['kind'] != 'roster_heading':
            results.append((item['start'], item['end']))
            index += 1
            continue
        end = item['end']
        follow = index + 1
        while follow < len(evidence) and evidence[follow]['kind'] == 'roster_row':
            end = evidence[follow]['end']
            follow += 1
        results.append((item['start'], end))
        index = follow
    return results


def agenda_evidence_ranges(text: str) -> list[dict]:
    """Exact line spans for raw agenda event rows and their attached details."""
    lines = list(re.finditer(r'[^\r\n]+', text or ''))
    results: list[dict] = []
    current: dict | None = None
    note_mode = False
    stripped_lines = [_strip_layout_marks(match.group(0)) for match in lines]
    has_explicit_agenda_header = any(AGENDA_LAYOUT_HEADER.match(line) for line in stripped_lines)
    agenda_mode = not has_explicit_agenda_header
    for line_match in lines:
        line = line_match.group(0).strip()
        if not line:
            continue
        if ATTACHMENT_HEAD.match(line):
            if current:
                results.append(current)
            current = None
            break
        if AGENDA_NOTE.match(line):
            if current:
                results.append(current)
            current = None
            note_mode = True
            continue
        if AGENDA_LAYOUT_HEADER.match(line):
            if current:
                results.append(current)
                current = None
            agenda_mode = True
            note_mode = False
            continue
        if agenda_mode and (
            ROSTER_SECTION_HEAD.match(line)
            or CEREMONY_SECTION_HEAD.match(line)
            or (has_explicit_agenda_header and NON_AGENDA_SECTION_HEAD.match(line))
        ):
            if current:
                results.append(current)
            current = None
            break
        if not agenda_mode:
            continue
        if ROSTER_TABLE_HEADER.match(line) or AGENDA_PREAMBLE.search(line):
            continue
        if TIME_ROW.match(line):
            note_mode = False
            if current:
                results.append(current)
            current = {'start': line_match.start(), 'end': line_match.end(), 'kind': 'agenda_segment'}
        elif NUMBERED_AGENDA_ITEM.match(line) and not note_mode:
            if current:
                results.append(current)
            current = {'start': line_match.start(), 'end': line_match.end(), 'kind': 'agenda_item'}
        elif current and not note_mode:
            current['end'] = line_match.end()
        elif not note_mode:
            head, rest = _split_heading(line)
            compact_head = re.sub(r'\s+', '', head).strip('：:，,。')
            if (
                rest
                or any(key in head for key in RELEVANCE_KEYS)
                or compact_head in ('开始', '正式开始', '活动开始', '结束', '活动结束')
            ):
                results.append({'start': line_match.start(), 'end': line_match.end(), 'kind': 'agenda_item'})
    if current:
        results.append(current)
    return results


def project_host_facts(*, agenda_items, selected_texts, resolved_host: dict,
                       person_registry=None, selected_evidence=(),
                       party_building: bool = False) -> dict:
    """Freeze Gate facts from only selected evidence and the resolved current host."""
    facts = agenda_facts(agenda_items)
    agenda_inline_opening = tuple(facts.get('opening_intro_people') or ())
    checked_sources = tuple(_clean_lines(agenda_items)) + tuple(
        text for text in selected_texts if (text or '').strip()
    )
    combined = '\n\n'.join(checked_sources)
    facts.update(relation_facts(combined))
    current_host = (resolved_host.get('name') or resolved_host.get('presentation_name') or '').strip()
    roster_evidence, roster_source = _preferred_roster_evidence(
        selected_evidence, has_agenda_inline=bool(agenda_inline_opening),
    )
    source_people = _source_person_facts(roster_evidence, facts['agenda_segments'])
    names = []
    for segment in facts['agenda_segments']:
        names.extend(segment['speakers'])
        for assignment in segment.get('ceremony_assignments') or ():
            names.extend(assignment.get('people') or ())
    names.extend(facts['opening_intro_people'])
    names.extend(_roster_people(roster_evidence, ()))
    names.extend(source_people)
    # A host may also be a named agenda speaker.  Keep that person in the
    # resolved agenda projection so their own segment remains factual; the
    # opening-roster projection below independently excludes the host.
    names = list(dict.fromkeys(name for name in names if name))
    relevant_people = person_registry.project_relevant_people(tuple(names)) if person_registry else [
        {
            'authoritative': False,
            'match_type': 'registry_not_configured',
            'name': name,
            'unit_name': '',
            'full_title': '',
            'full_title_with_party_role': '',
            'formal_honorific': '',
            'preferred_short_address': '',
            'ordinary_employee': None,
            'row_order': None,
        }
        for name in names
    ]
    relevant_people = _merge_source_person_facts(
        relevant_people, source_people, names, party_building=party_building,
    )
    relevant_people = _reconcile_effective_host_role(relevant_people, current_host=current_host)
    by_name = {person['name']: person for person in relevant_people}
    if roster_source == 'agenda_inline_guest_list':
        for order, name in enumerate(agenda_inline_opening):
            person = by_name.get(name)
            if person is None:
                continue
            person['formal_roster_member'] = True
            person['roster_order'] = order
    roster_people = sorted(
        (person for person in relevant_people if person.get('formal_roster_member')),
        key=lambda person: person.get('roster_order', 10_000),
    )
    agenda_people = sorted(
        (person for person in relevant_people if person.get('agenda_speaker')),
        key=lambda person: person.get('agenda_order', 10_000),
    )
    opening_decisions = []
    for person in roster_people:
        classification, reason = _opening_roster_classification(person)
        person['opening_roster_classification'] = classification
        person['opening_roster_reason'] = reason
        opening_decisions.append({
            'name': person['name'],
            'classification': classification,
            'reason': reason,
            'roster_order': person.get('roster_order'),
        })
    has_shanghai_bank_head_office_leader = any(
        decision['classification'] in ('include', 'ambiguous_retain')
        and _is_shanghai_bank_person(by_name[decision['name']])
        and not _is_branch_person(by_name[decision['name']])
        for decision in opening_decisions
    )
    opening = [
        decision['name'] for decision in opening_decisions
        if decision['name'] != current_host
        and decision['classification'] in ('include', 'ambiguous_retain')
    ]
    opening_source = roster_source
    # The Host always speaks from Shanghai Bank's side.  Preserve the source
    # order within each side, but introduce Shanghai Bank's own group last as
    # the stable courtesy policy approved by the Owner.
    opening = [
        *[name for name in opening if not _is_shanghai_bank_person(by_name[name])],
        *[name for name in opening if _is_shanghai_bank_person(by_name[name])],
    ]
    facts['opening_intro_people'] = tuple(opening)
    facts['guests'] = tuple(opening)
    obligations = []
    for name in opening:
        person = by_name.get(name)
        # The current registry wins whenever it has the person. If a Shanghai
        # Bank head-office leader is not registered, the current activity's
        # agenda title remains the narrow factual fallback.
        known_title = (
            (person or {}).get('full_title') or ''
            if person and person.get('authoritative')
            else (person or {}).get('source_full_title')
            or (person or {}).get('full_title')
            or _known_title_from_sources(name, checked_sources)
        )
        ordinary = (person or {}).get('ordinary_employee') is True
        obligation = {
            'name': name,
            'person_established': True,
            'must_introduce': True,
            'title_required': not ordinary,
            'authorized_sources_checked': True,
            'title_absent': not bool(known_title) and not ordinary,
            'known_title': known_title,
            'ordinary_employee': ordinary,
            'title_position_anchor': name,
        }
        obligations.append(obligation)
    facts.update({
        'current_host_name': current_host,
        'resolved_people': tuple(relevant_people),
        'guest_title_obligations': tuple(obligations),
        'spoken_address_policy_version': SAFE_SPOKEN_ADDRESS_POLICY_VERSION,
        'opening_roster_policy_version': OPENING_ROSTER_POLICY_VERSION,
        'formal_roster_people': tuple(person['name'] for person in roster_people),
        'agenda_speaker_people': tuple(person['name'] for person in agenda_people),
        'opening_intro_source': opening_source,
        'opening_intro_order_policy': 'non_shanghai_bank_groups_then_shanghai_bank_group',
        'opening_intro_decisions': tuple(opening_decisions),
        'has_shanghai_bank_head_office_leader': has_shanghai_bank_head_office_leader,
    })
    return facts


def _reconcile_effective_host_role(people, *, current_host: str) -> list[dict]:
    """Remove only a displaced source activity-host label from effective titles."""
    if not current_host:
        return [dict(person) for person in people]
    reconciled = []
    for source_person in people:
        person = dict(source_person)
        if (person.get('name') or '').strip() == current_host:
            reconciled.append(person)
            continue
        changed = False
        for field in (
            'source_full_title',
            'full_title',
            'full_official_title',
            'opening_full_official_title',
        ):
            original = (person.get(field) or '').strip()
            effective = _without_contextual_activity_host_role(original)
            if effective == original:
                continue
            if field == 'source_full_title':
                person['source_full_title_raw'] = original
            person[field] = effective
            changed = True
        if changed:
            person.update(_person_addresses(person))
        reconciled.append(person)
    return reconciled


def _without_contextual_activity_host_role(title: str) -> str:
    value = re.sub(
        r'[（(]\s*' + re.escape(CONTEXTUAL_ACTIVITY_HOST_ROLE) + r'\s*[）)]',
        '',
        title or '',
    ).strip()
    roles = [part.strip() for part in TITLE_ROLE_SEPARATOR.split(value) if part.strip()]
    return '、'.join(role for role in roles if role != CONTEXTUAL_ACTIVITY_HOST_ROLE)


def _preferred_roster_evidence(selected_evidence, *, has_agenda_inline: bool = False) \
        -> tuple[tuple[dict, ...], str]:
    """Agenda roster wins; uploaded material is a fallback; neither means no roster."""
    roster_items = tuple(
        item for item in selected_evidence or ()
        if (item.get('page_section_range') or {}).get('kind') in ('roster_heading', 'roster_row')
    )

    def purpose(item: dict) -> str:
        rang = item.get('page_section_range') or {}
        value = rang.get('source_purpose') or ''
        if value:
            return value
        # Historical/synthetic extracted evidence predates the source-purpose
        # marker and represented the adopted agenda.
        return 'agenda' if item.get('source_kind') == 'extracted_snapshot' else 'user_supplement'

    agenda_items = tuple(item for item in roster_items if purpose(item) == 'agenda')
    uploaded_items = tuple(item for item in roster_items if purpose(item) != 'agenda')

    def has_people(items) -> bool:
        return any(
            (item.get('page_section_range') or {}).get('kind') == 'roster_row'
            and isinstance(item.get('exact_excerpt_or_content_ref'), str)
            and _roster_person_fact(item['exact_excerpt_or_content_ref']) is not None
            for item in items
        )

    if has_people(agenda_items):
        return agenda_items, 'agenda_formal_roster'
    if has_agenda_inline:
        return (), 'agenda_inline_guest_list'
    if has_people(uploaded_items):
        return uploaded_items, 'uploaded_material_formal_roster'
    return (), 'no_formal_roster'


def _source_person_facts(selected_evidence, agenda) -> dict[str, dict]:
    """Project formal-roster and agenda facts without conflating their duties."""
    result: dict[str, dict] = {}
    current_group = ''
    group_order: dict[str, int] = {}
    roster_position = 0
    for item in selected_evidence or ():
        rang = item.get('page_section_range') or {}
        excerpt = item.get('exact_excerpt_or_content_ref')
        if rang.get('kind') == 'roster_heading':
            heading = _roster_heading_institution(excerpt if isinstance(excerpt, str) else '')
            if heading:
                current_group = heading
                group_order.setdefault(heading, len(group_order))
            continue
        if rang.get('kind') != 'roster_row':
            continue
        if not isinstance(excerpt, str):
            continue
        group = _roster_group(excerpt)
        if group:
            current_group = group
            group_order.setdefault(group, len(group_order))
            continue
        parsed = _roster_person_fact(excerpt)
        if parsed is None:
            continue
        name, title = parsed
        fact = result.setdefault(name, {'name': name})
        fact.setdefault('evidence_order', len(result))
        fact.setdefault('roster_order', roster_position)
        fact['formal_roster_member'] = True
        roster_position += 1
        if current_group:
            fact.setdefault('institution', current_group)
            fact.setdefault('group_order', group_order[current_group])
        if title:
            fact.setdefault('full_title', title)
    agenda_position = 0
    known_institutions = tuple(group_order)
    for segment in agenda or ():
        lines = tuple(segment.get('details') or ())
        for name in segment.get('speakers') or ():
            fact = result.setdefault(name, {'name': name, 'evidence_order': len(result)})
            fact.setdefault('agenda_order', agenda_position)
            fact['agenda_speaker'] = True
            agenda_position += 1
            for line_index, line in enumerate(lines):
                standalone_name = _standalone_name(line, name)
                if name not in line and not standalone_name:
                    continue
                institution, title = _agenda_person_context(line, name, known_institutions)
                if not institution and standalone_name and line_index:
                    institution, title = _preceding_agenda_affiliation(
                        lines[line_index - 1], name, known_institutions,
                    )
                if institution:
                    fact.setdefault('institution', institution)
                if title:
                    fact.setdefault('full_title', title)
                post_name_title = _agenda_post_name_title(line, name)
                if post_name_title:
                    fact.setdefault('post_name_title', post_name_title)
                break
    return result


def _agenda_post_name_title(line: str, name: str) -> str:
    """Preserve an exact source title written after a person's name."""
    if name not in (line or ''):
        return ''
    suffix = (line or '').split(name, 1)[1]
    match = re.match(r'\s*(教授|博士)(?=\s|$|[，,、；;。])', suffix)
    return match.group(1) if match else ''


def _roster_group(row: str) -> str:
    match = re.match(
        r'^\s*(?:[（(][一-鿿\d]+[）)]|\d+[、.])\s*(\S.*?)\s*$',
        row or '',
    )
    return match.group(1).strip() if match else ''


def _roster_heading_institution(value: str) -> str:
    compact = re.sub(r'\s+', '', value or '')
    return re.sub(r'(?:出席领导|出席人员名单?|出席嘉宾|嘉宾名单|参会领导|参会人员|人员名单)$', '', compact)


def _roster_person_fact(row: str) -> tuple[str, str] | None:
    value = (row or '').strip().strip('|｜')
    title_first = re.match(
        r'^(.*?)\s{2,}([\u4e00-\u9fff·](?:\s*[\u4e00-\u9fff·]){1,3})\s*$', value,
    )
    if title_first:
        title = title_first.group(1).strip()
        name = re.sub(r'\s+', '', title_first.group(2))
        if PERSON_CONTEXT.search(title) and _person_candidate(name):
            return name, title
    names = _roster_row_names(row)
    if len(names) != 1:
        return None
    name = names[0]
    compact_name = r'\s*'.join(re.escape(char) for char in name)
    match = re.search(compact_name + r'\s{1,}(.*)$', value)
    title = match.group(1).strip() if match else ''
    if not title:
        prefix = re.match(r'^(.*?)\s{2,}' + compact_name + r'\s*$', value)
        title = prefix.group(1).strip() if prefix else ''
    title = re.sub(r'^[|｜\s]+', '', title).strip()
    return name, title


def _agenda_person_context(line: str, name: str, known_institutions) -> tuple[str, str]:
    before = (line or '').split(name, 1)[0]
    prefix = re.sub(r'\s+', '', re.split(r'[、，,;；/]', before)[-1]).strip('：:|｜')
    prefix = re.sub(r'^(?:[（(][一-鿿\d]+[）)]|\d+[、.])', '', prefix)
    if not prefix:
        return '', ''
    for institution in sorted(known_institutions, key=len, reverse=True):
        variants = (institution, institution.removeprefix('上海'))
        for variant in variants:
            if variant and prefix.startswith(variant):
                return institution, prefix[len(variant):]
    match = re.match(
        r'^(.*(?:银行|学院|大学|投资|集团|公司|中心|研究院|研究所|协会|委员会|'
        r'办公室|分行|支行|机构|能源))(.+)$',
        prefix,
    )
    if match:
        return match.group(1), match.group(2)
    direct_role = re.match(
        r'^(?P<institution>.+?)(?P<title>联合创始人|创始人|CEO|CMO|CTO|'
        r'副?董事长|副?总裁|副?总经理|副?院长|副?主任)$',
        prefix,
        flags=re.I,
    )
    if direct_role:
        return direct_role.group('institution'), direct_role.group('title')
    return '', prefix


def _standalone_name(line: str, name: str) -> bool:
    return re.sub(r'\s+', '', line or '') == name


def _preceding_agenda_affiliation(line: str, name: str, known_institutions) -> tuple[str, str]:
    """Use only the adjacent table row that structurally precedes a standalone name."""
    value = re.sub(r'\s+', '', line or '').strip('：:|｜')
    if not value or len(value) > 24 or TIME_ROW.match(value):
        return '', ''
    institution, title = _agenda_person_context(value + ' ' + name, name, known_institutions)
    if institution:
        return institution, title
    if re.search(r'(?:实践|未来|方案|利用|趋势|发展|介绍|分享|演讲|报告|主题|交流|致辞|讲话)$', value):
        return '', ''
    # A flattened DOCX table can place an organization brand (without a legal
    # suffix) immediately before its standalone speaker name. Preserve that
    # exact affiliation; do not infer a title or any attendance obligation.
    if re.fullmatch(r'[\u4e00-\u9fffA-Za-z0-9·（）()]{2,16}', value):
        return value, ''
    return '', ''


def _merge_source_person_facts(registry_people, source_people, evidence_names, *,
                               party_building: bool = False) -> list[dict]:
    by_name = {person['name']: dict(person) for person in registry_people}
    merged = []
    ordered_names = [person['name'] for person in registry_people]
    ordered_names.extend(name for name in evidence_names if name not in by_name)
    for fallback_order, name in enumerate(ordered_names):
        person = by_name.get(name, {
            'authoritative': False,
            'match_type': 'unresolved_event_person',
            'name': name,
            'unit_name': '',
            'full_title': '',
            'full_title_with_party_role': '',
            'formal_honorific': '',
            'preferred_short_address': '',
            'ordinary_employee': None,
            'row_order': None,
        })
        source = source_people.get(name) or {}
        institution = source.get('institution') or person.get('unit_name') or ''
        is_bank_person = '上海科技银行' in institution
        title = (
            person.get('full_title') or ''
            if person.get('authoritative')
            else source.get('full_title') or person.get('full_title') or ''
        )
        opening_title = (
            person.get('full_title_with_party_role')
            if party_building and person.get('authoritative')
            else ''
        ) or title
        person.update({
            'institution': institution,
            'source_institution': source.get('institution') or '',
            'source_full_title': source.get('full_title') or '',
            'source_post_name_title': source.get('post_name_title') or '',
            'full_official_title': title,
            'unit_name': person.get('unit_name') or institution,
            'full_title': title,
            'opening_full_official_title': opening_title,
            'opening_title_source': (
                'registry_full_title_with_party_role'
                if party_building and person.get('authoritative')
                and person.get('full_title_with_party_role')
                else 'registry_full_title' if person.get('authoritative')
                else 'activity_source_title_registry_miss' if is_bank_person and title
                else 'registry_not_matched_no_title' if is_bank_person
                else 'activity_source_title'
            ),
            'registry_match_status': person.get('match_type') or 'unresolved_event_person',
            'evidence_order': source.get('evidence_order', fallback_order),
            'group_order': source.get('group_order'),
            'roster_order': source.get('roster_order'),
            'agenda_order': source.get('agenda_order'),
            'formal_roster_member': bool(source.get('formal_roster_member')),
            'agenda_speaker': bool(source.get('agenda_speaker')),
        })
        person.update(_person_addresses(person))
        merged.append(person)
    # Activity evidence controls membership and order. Registry rows may enrich
    # a matched person but never create attendance or reorder the event roster.
    merged.sort(key=lambda person: (
        0 if person.get('roster_order') is not None else 1,
        person.get('roster_order') if person.get('roster_order') is not None else 10_000,
        person.get('agenda_order') if person.get('agenda_order') is not None else 10_000,
        person.get('evidence_order') if person.get('evidence_order') is not None else 10_000,
    ))
    return merged


def _opening_roster_classification(person: dict) -> tuple[str, str]:
    """Apply the stable leadership cutoff without using source titles as spoken titles."""
    title = (
        person.get('source_full_title')
        or person.get('full_official_title')
        or person.get('full_title')
        or ''
    ).strip()
    if _is_shanghai_bank_person(person) and _is_branch_person(person):
        return 'exclude', 'shanghai_bank_branch_or_subbranch_not_head_office'
    if OPENING_CLEAR_EXCLUSION.search(title):
        return 'exclude', 'clearly_below_opening_leadership_cutoff'
    if OPENING_CLEAR_INCLUSION.search(title):
        return 'include', 'at_or_above_equivalent_head_office_general_manager_cutoff'
    return 'ambiguous_retain', 'individual_level_not_reliably_classifiable_from_authorized_roster'


def _is_shanghai_bank_person(person: dict) -> bool:
    institution = (
        person.get('source_institution')
        or person.get('institution')
        or person.get('unit_name')
        or ''
    ).strip()
    return '上海科技银行' in institution


def _is_branch_person(person: dict) -> bool:
    text = ''.join((
        person.get('source_institution') or person.get('institution') or person.get('unit_name') or '',
        person.get('source_full_title') or person.get('full_official_title') or person.get('full_title') or '',
    ))
    return '分行' in text or '支行' in text


def _person_addresses(person: dict) -> dict:
    name = (person.get('name') or '').strip()
    preferred = (person.get('preferred_short_address') or '').strip()
    formal = (person.get('formal_honorific') or '').strip()
    institution = (person.get('institution') or person.get('unit_name') or '').strip()
    title = re.sub(r'[（(].*?[）)]', '', (person.get('full_official_title') or '')).strip()
    opening_title = re.sub(
        r'[（(].*?[）)]', '',
        (person.get('opening_full_official_title') or title),
    ).strip()
    local_title = _without_institution(title, institution)
    opening_local_title = _without_institution(opening_title, institution)
    source_post_name_title = (person.get('source_post_name_title') or '').strip()
    opening_honorific = (
        formal if formal in ('先生', '女士')
        else source_post_name_title
        if source_post_name_title in ('教授', '博士')
        else UNKNOWN_FORMAL_HONORIFIC_PLACEHOLDER
    )
    opening = institution + opening_local_title + name + opening_honorific
    long_address, short_address, source = _transition_addresses(
        name=name, institution=institution, title=local_title, preferred=preferred,
        post_name_title=source_post_name_title,
    )
    unresolved = source == 'unresolved_placeholder'
    # Retain the old keys for pinned pre-three-form Gate versions. New Host
    # versions consume the three explicit values below.
    legacy = preferred or (name + formal if formal else long_address)
    allowed = tuple(dict.fromkeys((opening, long_address, short_address, legacy)))
    return {
        'opening_formal_address': opening,
        'opening_honorific': opening_honorific,
        'opening_honorific_unresolved': opening_honorific == UNKNOWN_FORMAL_HONORIFIC_PLACEHOLDER,
        'long_spoken_address': long_address,
        'short_spoken_address': short_address,
        'transition_address_source': source,
        'transition_address_unresolved': unresolved,
        'spoken_address': legacy,
        'spoken_address_source': source,
        'spoken_address_unresolved': unresolved,
        'allowed_spoken_addresses': allowed,
    }


def _without_institution(title: str, institution: str) -> str:
    value = title
    variants = tuple(dict.fromkeys(filter(None, (institution, institution.removeprefix('上海')))))
    for variant in sorted(variants, key=len, reverse=True):
        if value.startswith(variant):
            return value[len(variant):]
    return value


def _transition_addresses(*, name: str, institution: str, title: str,
                          preferred: str, post_name_title: str = '') -> tuple[str, str, str]:
    if not preferred and post_name_title in ('教授', '博士'):
        return (
            institution + title + name + post_name_title,
            name + post_name_title,
            'activity_source_post_name_title',
        )
    mappings = (
        (('副总裁', '总裁'), '总', '总', False, 'president'),
        (('副总经理', '总经理'), '总', '总', True, 'general_manager'),
        (('董事长',), None, '董', False, 'chairman'),
        (('副部长', '部长'), '部长', '部长', True, 'minister'),
        (('副行长', '行长'), None, '行长', False, 'bank_president'),
        (('博士',), '博士', '博士', True, 'doctorate'),
    )
    for endings, long_fixed_suffix, short_suffix, keep_prefix, key in mappings:
        ending = next((item for item in endings if title.endswith(item)), None)
        if ending is None:
            continue
        if key == 'chairman' and title.endswith('副董事长'):
            continue
        prefix = title[:-len(ending)] if keep_prefix else ''
        long_suffix = long_fixed_suffix or ending
        short = name[:1] + short_suffix
        long_address = institution + prefix + name + long_suffix
        if preferred:
            # Registry values are Owner-maintained short forms.  They never
            # erase the official-title distinction used by the long form.
            return long_address, preferred, 'registry_preferred_short_address'
        return long_address, short, 'owner_safe_title_mapping:' + key
    if preferred:
        suffix = preferred[len(name):] if preferred.startswith(name) else preferred[1:]
        suffix = suffix or preferred
        return institution + name + suffix, preferred, 'registry_preferred_short_address'
    unresolved = name + UNKNOWN_SPOKEN_ADDRESS_PLACEHOLDER
    return institution + title + unresolved, unresolved, 'unresolved_placeholder'


def _roster_people(selected_evidence, selected_texts) -> tuple[str, ...]:
    """Read person cells only from already-authorized roster-shaped evidence."""
    found = []
    structured = False
    for item in selected_evidence or ():
        rang = item.get('page_section_range') or {}
        kind = rang.get('kind') or ''
        excerpt = item.get('exact_excerpt_or_content_ref')
        if not isinstance(excerpt, str):
            continue
        if kind == 'roster_row':
            structured = True
            found.extend(_roster_row_names(excerpt))
        elif kind in ('roster_heading', 'host_relevant_paragraph'):
            names = _roster_block_names(excerpt)
            if names:
                structured = True
                found.extend(names)
    if not structured:
        for text in selected_texts or ():
            found.extend(_roster_block_names(text))
    return tuple(dict.fromkeys(found))


def _roster_block_names(text: str) -> list[str]:
    lines = _clean_lines(text)
    active = False
    found = []
    for line in lines:
        if ROSTER_SECTION_HEAD.match(line):
            active = True
            continue
        if active and TOP_LEVEL_SECTION.match(line):
            break
        if active:
            found.extend(_roster_row_names(line))
    return found


def _roster_row_names(row: str) -> list[str]:
    row = (row or '').strip().strip('|｜')
    if (not row or ROSTER_TABLE_HEADER.match(row) or ROSTER_SECTION_HEAD.match(row)
            or ROSTER_SUBSECTION_HEAD.match(row)):
        return []
    cells = [cell.strip() for cell in re.split(r'(?:\t+|\s{2,}|[|｜])', row) if cell.strip()]
    cells = [re.sub(r'^(?:\d+[.、]?|[（(]?[一二三四五六七八九十]+[）)、.]?)\s*', '', cell)
             for cell in cells]
    separated = []
    for cell in cells:
        if len(cell) == 1 and '\u4e00' <= cell <= '\u9fff' and len(separated) < 4:
            separated.append(cell)
            continue
        break
    if len(separated) >= 2 and len(cells) > len(separated) and PERSON_CONTEXT.search(cells[len(separated)]):
        joined = ''.join(separated)
        if _person_candidate(joined):
            return [joined]
    if len(cells) >= 2 and _person_candidate(cells[0]):
        return [cells[0]]
    if len(cells) >= 2 and _person_candidate(cells[-1]) and PERSON_CONTEXT.search(''.join(cells[:-1])):
        return [cells[-1]]
    single = re.match(r'^([\u4e00-\u9fff·]{2,4})\s+(.+)$', row)
    if single and PERSON_CONTEXT.search(single.group(2)) and _person_candidate(single.group(1)):
        return [single.group(1)]
    if len(cells) == 1 and _person_candidate(cells[0]):
        return [cells[0]]
    return []


def _known_title_from_sources(name: str, sources) -> str:
    """Recognize a concrete title marker adjacent to this exact person only."""
    if not name:
        return ''
    role = re.compile(
        r'((?:党委)?(?:副书记|书记|副?行长|副?总经理|副?部长|主任|主管|负责人|博士|分析师|项目组成员))'
        + r'\s*' + re.escape(name)
    )
    for source in sources:
        for line in str(source).splitlines():
            if name not in line:
                continue
            match = role.search(line)
            if match:
                return match.group(1)
    return ''


def accepted_event_time(value) -> str:
    """Truthful display of the stored Activity event_time. No timezone rewrite."""
    if value in (None, ''):
        return ''
    return str(value)
