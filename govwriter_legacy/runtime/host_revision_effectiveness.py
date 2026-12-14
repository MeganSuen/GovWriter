"""Deterministic checks that a Host revision changed the requested draft area."""
from __future__ import annotations

import re
import unicodedata


HOST_REVISION_EFFECTIVENESS_POLICY_VERSION = (
    'host-revision-effectiveness/2026-10-23-v1'
)

_OPENING_SCOPE = re.compile(r'开头|开场(?:白|部分|段落)?')
_CLOSING_SCOPE = re.compile(r'结尾|收尾|结束语|闭幕(?:部分|段落)?')
_FIRST_OPENING_PARAGRAPH = re.compile(
    r'(?:开头|开场)(?:的)?第一(?:个)?(?:自然)?段|'
    r'第一(?:个)?(?:自然)?段(?:开头|开场)'
)
_EXPAND_DIRECTION = re.compile(r'再?长(?:一|些|点)|扩充|扩写|展开|增加|补充|丰富|更详细')
_SHORTEN_DIRECTION = re.compile(r'再?短(?:一|些|点)|缩短|精简|简洁|压缩')


def build_revision_effectiveness_contract(instruction: str, *,
                                          preserve_untargeted: bool = True) -> dict:
    """Compile only clear, general revision scope and direction signals."""
    value = (instruction or '').strip()
    scopes = []
    if _OPENING_SCOPE.search(value):
        scopes.append('opening')
    if _CLOSING_SCOPE.search(value):
        scopes.append('closing')
    directions = []
    if _EXPAND_DIRECTION.search(value):
        directions.append('expand')
    if _SHORTEN_DIRECTION.search(value):
        directions.append('shorten')
    return {
        'policy_version': HOST_REVISION_EFFECTIVENESS_POLICY_VERSION,
        'target_scope': scopes[0] if len(scopes) == 1 else 'unspecified',
        'target_unit': (
            'first_paragraph' if _FIRST_OPENING_PARAGRAPH.search(value) else 'section'
        ),
        'direction': directions[0] if len(directions) == 1 else 'change',
        'requires_meaningful_change': True,
        'preserve_untargeted_expression': bool(preserve_untargeted),
    }


def _substantive_text(value: str) -> str:
    """Ignore whitespace and punctuation while retaining human-visible content."""
    return ''.join(
        character.casefold()
        for character in value or ''
        if unicodedata.category(character)[0] in ('L', 'N')
    )


def _opening_boundary(value: str) -> int | None:
    markers = (
        r'下面[，,]?进入第一项议程', r'下面[，,]?进入第一项',
        r'下面[，,]?进入议程',
        r'(?:下面|接下来)[^。！？\n]{0,30}(?:进入|开始)[^。！？\n]{0,30}(?:环节|议程)',
        r'(?:下面|接下来)[^。！？\n]{0,80}有请',
        r'(?:^|\n\s*\n)有请[^。！？\n]{0,80}(?:发言|致辞|分享|介绍|报告)',
    )
    positions = [
        match.start()
        for pattern in markers
        for match in re.finditer(pattern, value or '')
    ]
    return min(positions) if positions else None


def _closing_start(value: str) -> int | None:
    end = len((value or '').rstrip())
    if not end:
        return None
    separators = list(re.finditer(r'\r?\n[ \t]*\r?\n', value[:end]))
    start = separators[-1].end() if separators else 0
    while start < end and value[start].isspace():
        start += 1
    return start if start < end else None


def _partition(value: str, target_scope: str) -> tuple[str, str] | None:
    if target_scope == 'opening':
        boundary = _opening_boundary(value)
        if boundary is None:
            return None
        return value[:boundary], value[boundary:]
    if target_scope == 'closing':
        start = _closing_start(value)
        if start is None:
            return None
        return value[start:], value[:start]
    return None


def revision_effectiveness_findings(*, base: str, candidate: str,
                                    contract: dict | None) -> list[dict]:
    """Return fail-closed findings for clear revision requirements."""
    if not contract or not isinstance(base, str):
        return []
    base_visible = _substantive_text(base)
    candidate_visible = _substantive_text(candidate)
    if base_visible == candidate_visible:
        return [{
            'kind': 'revision_candidate_not_meaningfully_changed',
            'target_scope': contract.get('target_scope') or 'unspecified',
        }]

    target_scope = contract.get('target_scope') or 'unspecified'
    if target_scope not in ('opening', 'closing'):
        return []
    base_parts = _partition(base, target_scope)
    candidate_parts = _partition(candidate, target_scope)
    # Ambiguous boundaries stay with the contextual reviewer. The universal
    # no-op guard above remains deterministic and cannot false-PASS an exact copy.
    if base_parts is None or candidate_parts is None:
        return []

    base_target, base_other = base_parts
    candidate_target, candidate_other = candidate_parts
    base_target_visible = _substantive_text(base_target)
    candidate_target_visible = _substantive_text(candidate_target)
    if base_target_visible == candidate_target_visible:
        return [{
            'kind': 'revision_target_not_changed',
            'target_scope': target_scope,
        }]

    direction = contract.get('direction') or 'change'
    if direction == 'expand' and len(candidate_target_visible) <= len(base_target_visible):
        return [{
            'kind': 'revision_direction_not_satisfied',
            'target_scope': target_scope,
            'direction': direction,
            'base_char_count': len(base_target_visible),
            'candidate_char_count': len(candidate_target_visible),
        }]
    if direction == 'shorten' and len(candidate_target_visible) >= len(base_target_visible):
        return [{
            'kind': 'revision_direction_not_satisfied',
            'target_scope': target_scope,
            'direction': direction,
            'base_char_count': len(base_target_visible),
            'candidate_char_count': len(candidate_target_visible),
        }]
    if (
        contract.get('preserve_untargeted_expression')
        and _substantive_text(base_other) != _substantive_text(candidate_other)
    ):
        return [{
            'kind': 'revision_untargeted_content_changed',
            'target_scope': target_scope,
        }]
    return []
