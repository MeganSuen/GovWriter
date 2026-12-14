"""Closed mapping of the existing Activity form to durable input facts.

These UI keys use StructuredInput snapshots, not new Activity columns or
CanonicalConcept records. Initial settings are not product preparation consent.
"""
from datetime import datetime, timezone
import re

from .codec import Invalid

SOURCE_UI_VERSION = 'govwriter-activity-form/1'
SCALARS = ('title', 'industry', 'event_time', 'location', 'org_website')
CONTEXT = ('agenda_raw', 'word_count_estimate', 'style_liveliness',
           'style_party_building', 'style_expertise', 'style_content', 'style_nature')
DEFAULTS = dict(industry='', event_time=None, location='', org_website='',
                agenda_raw='', word_count_estimate='', style_liveliness='normal',
                style_party_building=False, style_expertise='professional',
                style_content='vision_opinion', supplement_note='')
CHOICES = {'style_liveliness': ('lively', 'normal', 'serious'),
           'style_expertise': ('professional', 'general'),
           'style_content': ('vision', 'vision_opinion', 'practical'),
           'style_nature': ('closed', 'open')}

_TIME_ONLY = re.compile(
    r'^(?:(?:[01]?\d|2[0-3])[:：][0-5]\d)'
    r'(?:\s*[-—–至~～]\s*(?:[01]?\d|2[0-3])[:：][0-5]\d)?$'
)
_LAYOUT_ONLY = re.compile(
    r'^(?:(?:活动|会议)?议程(?:安排)?|具体议程(?:安排)?如下|时间|内容|环节|发言人)\s*[：:]?$'
)
_NON_AGENDA_SECTION = re.compile(
    r'^(?:[一二三四五六七八九十百]+[、.]|\d+[、.])\s*'
    r'(?:活动名称|活动时间|活动地点|活动性质|活动主题|主办单位|承办单位|协办单位|'
    r'支持单位|出席人员|出席单位|嘉宾名单|人员名单|仪式安排)$'
)
_FORM_FIELD = re.compile(
    r'^(?:活动名称|活动时间|活动地点|活动性质|活动主题|主办单位|承办单位|'
    r'协办单位|支持单位)\s*[：:]'
)
_LEADING_LAYOUT = re.compile(
    r'^(?:[-•·]|[（(][一二三四五六七八九十百\d]+[）)]|'
    r'[一二三四五六七八九十百\d]+[、.])\s*'
)
_LEADING_TIME = re.compile(
    r'^(?:(?:[01]?\d|2[0-3])[:：][0-5]\d)'
    r'(?:\s*[-—–至~～]\s*(?:[01]?\d|2[0-3])[:：][0-5]\d)?\s*'
)
_TIME_MARKER = re.compile(r'(?:[01]?\d|2[0-3])[:：][0-5]\d')
_AGENDA_ACTION = re.compile(
    r'(?:报到|签到|入场|开场|开幕|主持|介绍|致辞|讲话|发言|演讲|分享|汇报|报告|'
    r'发布|启动|揭牌|签约|授牌|颁奖|宣誓|合影|参观|调研|座谈|交流|研讨|讨论|'
    r'对话|访谈|问答|答疑|互动|展示|演示|推介|路演|观看|播放|宣读|总结|闭幕|'
    r'结束|茶歇|休息|用餐|退场|离场|串场|'
    r'\bregistration\b|\bcheck[ -]?in\b|\bopening\b|\bwelcome\b|\bremarks?\b|'
    r'\bintroductions?\b|\bkeynote\b|\bspeeches?\b|\bpresentations?\b|\bsharing\b|'
    r'\breports?\b|\blaunch\b|\bunveiling\b|\bsigning\b|\bawards?\b|\bpledge\b|'
    r'\bphotos?\b|\btours?\b|\bvisits?\b|\bpanel\b|\broundtable\b|\bdiscussion\b|'
    r'\bdialogue\b|\bq\s*&\s*a\b|\bworkshop\b|\bseminar\b|\bnetworking\b|'
    r'\bsummary\b|\bclosing\b|\bbreak\b|\blunch\b|\bdinner\b)',
    re.IGNORECASE,
)


def has_effective_agenda_item(value):
    """Require content that can become at least one agenda segment, not layout alone."""
    if type(value) is not str:
        return False
    for raw in value.splitlines():
        line = raw.strip()
        if (
            not line or _TIME_ONLY.fullmatch(line) or _LAYOUT_ONLY.fullmatch(line)
            or _NON_AGENDA_SECTION.fullmatch(line) or _FORM_FIELD.match(line)
        ):
            continue
        effective = _LEADING_LAYOUT.sub('', line)
        effective = _LEADING_TIME.sub('', effective).strip()
        if not effective or _TIME_ONLY.fullmatch(effective) or _LAYOUT_ONLY.fullmatch(effective):
            continue
        candidate = re.sub(r'[\s：:，,。；;、.!！?？()（）\[\]【】_-]', '', effective)
        if (
            len(candidate) >= 2 and any(char.isalnum() for char in candidate)
            and (_TIME_MARKER.search(line) or _AGENDA_ACTION.search(effective))
        ):
            return True
    return False


def validate_input_value(key, value):
    if key in CHOICES:
        if type(value) is not str or value not in CHOICES[key]:
            raise Invalid('activity_choice_invalid')
    elif key == 'style_party_building':
        if type(value) is not bool:
            raise Invalid('activity_boolean_invalid')
    elif key == 'word_count_estimate':
        if value not in ('', None) and (type(value) is not int or value < 0):
            raise Invalid('activity_estimate_invalid')
        if type(value) is bool:
            raise Invalid('activity_estimate_invalid')
    elif key in SCALARS + ('agenda_raw', 'supplement_note'):
        nullable = key in ('industry', 'event_time', 'location', 'org_website')
        if value is None and nullable:
            return
        if type(value) is not str:
            raise Invalid('activity_text_invalid')
        if len(value.encode('utf-8')) > 262144:
            raise Invalid('activity_input_too_large')
        if key == 'title' and not value.strip():
            raise Invalid('activity_title_required')
        if key == 'agenda_raw' and not has_effective_agenda_item(value):
            raise Invalid('activity_agenda_required')
    else:
        raise Invalid('unregistered_field_key')


def normalize_form(values):
    allowed = set(SCALARS + CONTEXT + ('supplement_note', 'attachments', 'agenda_file', 'references'))
    if type(values) is not dict or set(values) - allowed:
        raise Invalid('unknown_activity_field')
    for key in ('attachments', 'agenda_file', 'references'):
        if values.get(key) not in (None, [], ''):
            raise Invalid('unsupported_activity_materials')
    result = DEFAULTS | {k: v for k, v in values.items() if k in SCALARS + CONTEXT + ('supplement_note',)}
    if 'title' not in result or 'style_nature' not in result:
        raise Invalid('activity_required_input')
    for key, value in result.items():
        validate_input_value(key, value)
    value = result['event_time']
    if value == '':
        result['event_time'] = None
    elif value is not None:
        try:
            parsed = datetime.fromisoformat(value.replace('Z', '+00:00'))
            if parsed.tzinfo is None or parsed.utcoffset() is None:
                raise ValueError()
            result['event_time'] = parsed.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%fZ')
        except (ValueError, OverflowError):
            raise Invalid('event_time_offset_required') from None
    return result
