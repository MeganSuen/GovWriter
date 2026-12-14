"""Deterministic Host address normalization and review.

This stage changes only person-address spans whose target forms were already
projected from authorized activity/registry facts. It does not rewrite prose.
"""
from __future__ import annotations

import re

from govwriter_legacy.runtime.host_facts import (
    UNKNOWN_FORMAL_HONORIFIC_PLACEHOLDER,
    UNKNOWN_SPOKEN_ADDRESS_PLACEHOLDER,
)


HOST_ADDRESS_REVIEW_POLICY_VERSION = 'host-person-address-review/2026-09-28-v1'
SENTENCE = re.compile(r'[^。！？；\n]*(?:[。！？；\n]|$)')
LONG_CUES = ('有请', '下面请', '接下来请', '请出')
SHORT_CUES = ('感谢', '谢谢')


def normalize_and_review_host_addresses(draft: str, expected: dict) -> dict:
    """Return a replayable candidate plus an exact, narrow change ledger."""
    boundary = _opening_boundary(draft)
    selected = set(expected.get('opening_intro_people') or ())
    people = tuple(expected.get('resolved_people') or ())
    pieces = []
    changes = []
    for match in SENTENCE.finditer(draft):
        clause = match.group(0)
        if not clause:
            continue
        scope = 'opening' if boundary and match.start() < boundary else 'transition'
        rewritten = clause
        for person in people:
            name = (person.get('name') or '').strip()
            if not name or name not in rewritten:
                continue
            target = ''
            mode = ''
            if scope == 'opening' and name in selected:
                target = (person.get('opening_formal_address') or '').strip()
                mode = 'opening_formal'
            elif scope == 'transition' and any(cue in rewritten for cue in LONG_CUES):
                target = (person.get('long_spoken_address') or '').strip()
                mode = 'transition_long'
            elif scope == 'transition' and any(cue in rewritten for cue in SHORT_CUES):
                target = (person.get('short_spoken_address') or '').strip()
                mode = 'transition_short'
            if not target:
                continue
            before = rewritten
            rewritten = _replace_address(rewritten, person, target)
            if rewritten != before:
                changes.append({
                    'name': name,
                    'mode': mode,
                    'before': before,
                    'after': rewritten,
                    'clause_offset': match.start(),
                })
        pieces.append(rewritten)
    candidate = ''.join(pieces)
    return {
        'policy_version': HOST_ADDRESS_REVIEW_POLICY_VERSION,
        'candidate': candidate,
        'changed': candidate != draft,
        'changes': changes,
        'review': _review(candidate, expected),
    }


def _replace_address(clause: str, person: dict, target: str) -> str:
    name = (person.get('name') or '').strip()
    if target in clause:
        return clause
    variants = _address_variants(person)
    for variant in sorted(variants, key=len, reverse=True):
        if variant and variant in clause:
            return clause.replace(variant, target, 1)
    # Last-resort correction is limited to an invitation/thanks clause already
    # tied to this exact known person. Strip only adjacent known address tokens.
    title = (person.get('full_official_title') or person.get('full_title') or '').strip()
    institution = (person.get('institution') or person.get('unit_name') or '').strip()
    prefixes = tuple(dict.fromkeys(filter(None, (institution + title, title, institution))))
    suffixes = _suffixes(person)
    pattern = (
        r'(?:' + '|'.join(re.escape(item) for item in sorted(prefixes, key=len, reverse=True)) + r')?'
        if prefixes else ''
    )
    pattern += re.escape(name)
    if suffixes:
        pattern += r'(?:' + '|'.join(re.escape(item) for item in sorted(suffixes, key=len, reverse=True)) + r')?'
    return re.sub(pattern, lambda _match: target, clause, count=1)


def _address_variants(person: dict) -> set[str]:
    name = (person.get('name') or '').strip()
    institution = (person.get('institution') or person.get('unit_name') or '').strip()
    title = (person.get('full_official_title') or person.get('full_title') or '').strip()
    values = {
        name,
        person.get('opening_formal_address') or '',
        person.get('long_spoken_address') or '',
        person.get('short_spoken_address') or '',
        person.get('spoken_address') or '',
    }
    for prefix in tuple(dict.fromkeys(filter(None, (institution + title, title, institution)))):
        values.add(prefix + name)
        for suffix in _suffixes(person):
            values.add(prefix + name + suffix)
    for suffix in _suffixes(person):
        values.add(name + suffix)
    return {value for value in values if value}


def _suffixes(person: dict) -> tuple[str, ...]:
    name = (person.get('name') or '').strip()
    suffixes = {
        '先生', '女士', UNKNOWN_FORMAL_HONORIFIC_PLACEHOLDER,
        UNKNOWN_SPOKEN_ADDRESS_PLACEHOLDER,
    }
    for key in ('long_spoken_address', 'short_spoken_address', 'spoken_address'):
        value = (person.get(key) or '').strip()
        if name and name in value:
            tail = value.split(name, 1)[1]
            if tail:
                suffixes.add(tail)
    title = re.sub(r'[（(].*?[）)]', '', (person.get('full_official_title') or '')).strip()
    for ending in ('副总经理', '总经理', '副部长', '部长', '副行长', '行长', '博士'):
        if title.endswith(ending):
            suffixes.add(ending)
            suffixes.add(ending.removeprefix('副'))
    return tuple(suffixes)


def _review(candidate: str, expected: dict) -> dict:
    boundary = _opening_boundary(candidate)
    opening = candidate[:boundary]
    transitions = candidate[boundary:]
    selected = set(expected.get('opening_intro_people') or ())
    findings = []
    for person in expected.get('resolved_people') or ():
        name = (person.get('name') or '').strip()
        if not name:
            continue
        if name in selected and name in opening:
            address = (person.get('opening_formal_address') or '').strip()
            if address and address not in opening:
                findings.append({'name': name, 'issue': 'opening_form_not_exact'})
        for match in re.finditer(re.escape(name), transitions):
            sentence = _sentence_at(transitions, match.start())
            if any(cue in sentence for cue in LONG_CUES):
                if (person.get('long_spoken_address') or '') not in sentence:
                    findings.append({'name': name, 'issue': 'long_form_not_exact'})
            if any(cue in sentence for cue in SHORT_CUES):
                if (person.get('short_spoken_address') or '') not in sentence:
                    findings.append({'name': name, 'issue': 'short_form_not_exact'})
    if re.search(r'(?:先生|女士|' + re.escape(UNKNOWN_FORMAL_HONORIFIC_PLACEHOLDER) + r')', transitions):
        findings.append({'issue': 'formal_honorific_in_transition'})
    return {'passed': not findings, 'findings': findings}


def _opening_boundary(draft: str) -> int:
    markers = (
        r'下面[，,]?进入第一项议程', r'下面[，,]?进入第一项',
        r'下面[，,]?进入议程',
        r'(?:下面|接下来)[^。！？\n]{0,30}(?:进入|开始)[^。！？\n]{0,30}(?:环节|议程)',
        r'(?:下面|接下来)[^。！？\n]{0,80}(?:有请|请)',
    )
    positions = [match.start() for pattern in markers for match in re.finditer(pattern, draft)]
    return min(positions) if positions else 0


def _sentence_at(text: str, position: int) -> str:
    left = max((text.rfind(mark, 0, position) for mark in ('\n', '。', '！', '？', '；')), default=-1) + 1
    rights = [text.find(mark, position) for mark in ('\n', '。', '！', '？', '；')]
    right = min((value for value in rights if value >= 0), default=len(text))
    return text[left:right]
