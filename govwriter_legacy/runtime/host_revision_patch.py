"""Hash-bound single-section editing for clear Host opening/closing revisions."""
from __future__ import annotations

import hashlib
import json
import re


HOST_TARGETED_REVISION_POLICY_VERSION = (
    'host-targeted-revision/2026-10-23-v1'
)


def _sha256(value: str) -> str:
    return hashlib.sha256(value.encode('utf-8')).hexdigest()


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


def _opening_start(value: str) -> int | None:
    """Keep the plain-text title and Host byline outside the writable opening."""
    separator = re.search(r'\r?\n[ \t]*\r?\n', value or '')
    if separator is None:
        return None
    start = separator.end()
    while start < len(value) and value[start] in '\r\n':
        start += 1
    return start if start < len(value) else None


def _opening_first_paragraph_end(value: str, start: int) -> int | None:
    separator = re.search(r'\r?\n[ \t]*\r?\n', value[start:])
    if separator is None:
        return None
    end = start + separator.start()
    return end if end > start else None


def _closing_start(value: str) -> int | None:
    end = len((value or '').rstrip())
    if not end:
        return None
    separators = list(re.finditer(r'\r?\n[ \t]*\r?\n', value[:end]))
    start = separators[-1].end() if separators else 0
    while start < end and value[start].isspace():
        start += 1
    return start if start < end else None


def _paragraph_context(value: str, start: int, end: int) -> tuple[str, str]:
    before = value[:start].rstrip()
    after = value[end:].lstrip()
    before_paragraphs = [item.strip() for item in re.split(r'\r?\n\s*\r?\n', before) if item.strip()]
    after_paragraphs = [item.strip() for item in re.split(r'\r?\n\s*\r?\n', after) if item.strip()]
    return (
        '\n\n'.join(before_paragraphs[-2:]),
        '\n\n'.join(after_paragraphs[:2]),
    )


def build_targeted_revision_plan(*, base: str, contract: dict | None,
                                 has_structured_changes: bool) -> dict | None:
    """Return one deterministic write window or leave the normal full path unchanged."""
    if has_structured_changes or not contract:
        return None
    scope = contract.get('target_scope')
    if scope == 'opening':
        start = _opening_start(base)
        unit = contract.get('target_unit') or 'section'
        end = (
            _opening_first_paragraph_end(base, start)
            if unit == 'first_paragraph' and start is not None
            else _opening_boundary(base)
        )
    elif scope == 'closing':
        unit = 'section'
        start = _closing_start(base)
        end = len(base.rstrip())
    else:
        return None
    if start is None or end is None or start >= end:
        return None
    while end > start and base[end - 1].isspace():
        end -= 1
    if start >= end:
        return None
    before, after = _paragraph_context(base, start, end)
    original = base[start:end]
    return {
        'policy_version': HOST_TARGETED_REVISION_POLICY_VERSION,
        'scope': scope,
        'unit': unit,
        'start': start,
        'end': end,
        'repair_id': f'user-revision-{scope}-{unit}',
        'original': original,
        'original_sha256': _sha256(original),
        'before': before,
        'after': after,
    }


def apply_targeted_revision(*, base: str, plan: dict, raw: str,
                            max_body_chars: int) -> dict:
    """Validate one structured replacement and preserve every outside byte."""
    value = (raw or '').strip()
    fenced = re.fullmatch(r'```(?:json)?\s*(.*?)\s*```', value, flags=re.S | re.I)
    if fenced:
        value = fenced.group(1)
    try:
        payload = json.loads(value)
    except (json.JSONDecodeError, TypeError):
        raise ValueError('host_targeted_revision_invalid_json') from None
    if not isinstance(payload, dict) or set(payload) != {'patch'}:
        raise ValueError('host_targeted_revision_invalid_shape')
    patch = payload['patch']
    if not isinstance(patch, dict) or set(patch) != {
        'repair_id', 'original_sha256', 'replacement',
    }:
        raise ValueError('host_targeted_revision_invalid_shape')
    if patch['repair_id'] != plan['repair_id']:
        raise ValueError('host_targeted_revision_id_mismatch')
    if patch['original_sha256'] != plan['original_sha256']:
        raise ValueError('host_targeted_revision_original_hash_mismatch')
    start = plan['start']
    end = plan['end']
    if _sha256(base[start:end]) != plan['original_sha256']:
        raise ValueError('host_targeted_revision_base_changed')
    replacement = patch['replacement']
    if not isinstance(replacement, str) or not replacement.strip():
        raise ValueError('host_targeted_revision_empty_replacement')
    replacement = replacement.strip()
    candidate = base[:start] + replacement + base[end:]
    if len(candidate) > max_body_chars:
        raise ValueError('host_targeted_revision_budget_exceeded')
    return {
        'policy_version': HOST_TARGETED_REVISION_POLICY_VERSION,
        'candidate': candidate,
        'candidate_sha256': _sha256(candidate),
        'replacement_sha256': _sha256(replacement),
    }


def outside_bytes_preserved(*, base: str, candidate: str, plan: dict) -> bool:
    """Verify deterministic post-processing did not escape the one write window."""
    start = plan.get('start')
    end = plan.get('end')
    if not isinstance(start, int) or not isinstance(end, int) or start >= end:
        return False
    if _sha256(base[start:end]) != plan.get('original_sha256'):
        return False
    return candidate.startswith(base[:start]) and candidate.endswith(base[end:])
