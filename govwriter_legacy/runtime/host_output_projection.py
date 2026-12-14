"""Deterministic Host output assembly for facts the model must not improvise."""
from __future__ import annotations

import re


HOST_OPENING_PROJECTION_VERSION = 'host-opening-projection/2026-10-01-v1'


def project_host_opening(draft: str, brief: dict) -> dict:
    """Replace only the roster introduction with the frozen Brief rendering.

    The provider output remains separately durable. A non-unique boundary is
    reported for the single formal Gate and never triggers another model call.
    """
    opening = brief.get('opening') or {}
    if opening.get('roster_mode') == 'no_roster':
        return _result(draft, passed=True, applied=False, findings=[])
    groups = list(opening.get('groups') or ())
    people = list(opening.get('people') or ())
    if not groups or not people:
        return _result(
            draft, passed=False, applied=False,
            findings=[{'kind': 'opening_projection_brief_incomplete'}],
        )

    self_intro = ((brief.get('host') or {}).get('self_introduction') or '').strip()
    intro_positions = [match.start() for match in re.finditer(re.escape(self_intro), draft)] \
        if self_intro else []
    if len(intro_positions) != 1:
        return _result(
            draft, passed=False, applied=False,
            findings=[{'kind': 'opening_projection_self_intro_boundary_invalid',
                       'count': len(intro_positions)}],
        )
    start = intro_positions[0] + len(self_intro)
    while start < len(draft) and draft[start] in ' \t\r\n':
        start += 1
    first_invitation = _first_substantive_invitation(draft, start, brief)
    opening_window = draft[start:first_invitation]
    welcome_matches = list(re.finditer(
        r'(?:让我们|请大家)?[^。！？\n]{0,30}(?:热烈的)?掌声'
        r'[^。！？\n]{0,55}(?:欢迎|莅临)[^。！？\n]*[。！？]?',
        opening_window,
    ))
    if not welcome_matches:
        return _result(
            draft, passed=False, applied=False,
            findings=[{'kind': 'opening_projection_welcome_boundary_missing'}],
        )
    welcome = welcome_matches[-1]
    end = _paragraph_end(draft, start + welcome.end())
    if end <= start:
        return _result(
            draft, passed=False, applied=False,
            findings=[{'kind': 'opening_projection_boundary_order_invalid'}],
        )

    rendered = _render_opening(groups)
    candidate = draft[:start].rstrip() + '\n\n' + rendered + '\n\n' + draft[end:].lstrip()
    findings = _validate_projection(candidate, brief)
    return _result(
        candidate if not findings else draft,
        passed=not findings,
        applied=not findings,
        findings=findings,
        start=start,
        end=end,
        rendered=rendered,
    )


def _render_opening(groups: list[dict]) -> str:
    paragraphs = ['下面，我介绍出席本次活动的各位领导和嘉宾。']
    for group in groups:
        paragraphs.append((group.get('lead_text') or '').strip())
        group_people = list(group.get('people') or ())
        for person in group_people:
            paragraphs.append((person.get('opening_formal_address') or '').strip() + '。')
        if group.get('venue_support_thanks_here'):
            paragraphs.append(
                f"同时，感谢{group.get('institution') or ''}为本次活动提供场地及现场协调支持。"
            )
    paragraphs.append('让我们以热烈的掌声，对各位领导和嘉宾的莅临表示欢迎！')
    return '\n\n'.join(paragraph for paragraph in paragraphs if paragraph)


def _validate_projection(candidate: str, brief: dict) -> list[dict]:
    findings = []
    opening = brief.get('opening') or {}
    groups = list(opening.get('groups') or ())
    for group in groups:
        lead = (group.get('lead_text') or '').strip()
        if not lead or candidate.count(lead) != 1:
            findings.append({'kind': 'opening_projection_group_lead_invalid',
                             'institution': group.get('institution') or ''})
        for person in group.get('people') or ():
            address = (person.get('opening_formal_address') or '').strip()
            lines = [line.strip().rstrip('。；;') for line in candidate.splitlines() if line.strip()]
            if not address or lines.count(address) != 1:
                findings.append({'kind': 'opening_projection_person_paragraph_invalid',
                                 'name': person.get('name') or ''})
    return findings


def _paragraph_end(text: str, position: int) -> int:
    match = re.search(r'\n\s*\n|\n', text[position:])
    return len(text) if match is None else position + match.end()


def _first_substantive_invitation(text: str, start: int, brief: dict) -> int:
    positions = []
    tail = text[start:]
    for segment in brief.get('segments') or ():
        if segment.get('transition_contract') in ('silent', 'fold_into_formal_closing'):
            continue
        for speaker in segment.get('speakers') or ():
            if speaker.get('is_current_host'):
                for pattern in (
                    r'(?:下面|接下来|随后|现在)[^。！？\n]{0,60}(?:由我|我来|我将)',
                    r'(?:下面|接下来|随后|现在)[^。！？\n]{0,60}(?:和大家|向大家)[^。！？\n]{0,30}(?:分享|汇报|交流|报告)',
                ):
                    match = re.search(pattern, tail)
                    if match:
                        positions.append(start + match.start())
                continue
            for address in (speaker.get('long_spoken_address'), speaker.get('name')):
                address = (address or '').strip()
                if not address:
                    continue
                match = re.search(r'有请[^。！？\n]{0,60}' + re.escape(address), tail)
                if match:
                    positions.append(start + match.start())
    for pattern in (
        r'(?:下面|接下来)[^。！？\n]{0,80}有请',
        r'(?:下面|接下来)[^。！？\n]{0,50}进入第一项(?:议程|环节)?',
    ):
        match = re.search(pattern, tail)
        if match:
            positions.append(start + match.start())
    return min(positions, default=len(text))


def _result(candidate: str, *, passed: bool, applied: bool, findings: list[dict],
            start: int | None = None, end: int | None = None,
            rendered: str = '') -> dict:
    return {
        'policy_version': HOST_OPENING_PROJECTION_VERSION,
        'passed': passed,
        'applied': applied,
        'findings': findings,
        'start': start,
        'end': end,
        'rendered': rendered,
        'candidate': candidate,
    }
