"""Deterministic physical encodings, with no import-time I/O."""
from __future__ import annotations

import hashlib
import json
import math
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Any


class PersistenceError(Exception):
    """A safe code, never a payload or database statement."""


class Invalid(PersistenceError):
    pass


class Denied(PersistenceError):
    pass


class Conflict(PersistenceError):
    pass


class Incompatible(PersistenceError):
    pass


class CommitUncertain(PersistenceError):
    """Discard the connection and reread the original identity before retrying."""


def utc_now() -> str:
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.%fZ')


def timestamp(value: Any) -> str:
    if not isinstance(value, str):
        raise Invalid('timestamp_type')
    try:
        parsed = datetime.strptime(value, '%Y-%m-%dT%H:%M:%S.%fZ')
    except ValueError:
        raise Invalid('timestamp_format') from None
    if parsed.strftime('%Y-%m-%dT%H:%M:%S.%fZ') != value:
        raise Invalid('timestamp_format')
    return value


def _pairs(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result = {}
    for key, value in pairs:
        if key in result:
            raise Invalid('duplicate_json_key')
        result[key] = value
    return result


def loads(value: str) -> Any:
    try:
        return json.loads(value, object_pairs_hook=_pairs,
                          parse_constant=lambda _: (_ for _ in ()).throw(Invalid('nonfinite_json')))
    except (TypeError, ValueError):
        raise Invalid('invalid_json') from None


def _validate_json(value: Any) -> None:
    if value is None or type(value) in (bool, int, str):
        return
    if type(value) is float and math.isfinite(value):
        return
    if type(value) is list:
        for item in value:
            _validate_json(item)
        return
    if type(value) is dict and all(type(k) is str for k in value):
        for item in value.values():
            _validate_json(item)
        return
    raise Invalid('json_type')


def dumps(value: Any) -> str:
    _validate_json(value)
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)


def digest_bytes(value: bytes) -> str:
    return hashlib.sha256(value).hexdigest()


def digest(value: Any) -> str:
    return digest_bytes(dumps(value).encode('utf-8'))


def opaque(value: Any) -> str:
    if type(value) is not str or not value or len(value) > 256 or any(ord(c) < 32 for c in value):
        raise Invalid('identity_type')
    return value


@dataclass(frozen=True)
class Ref:
    """Typed canonical reference used in existing reference/provenance fields."""
    kind: str
    id: str

    def as_dict(self) -> dict[str, str]:
        return {'kind': self.kind, 'id': self.id}

    @classmethod
    def parse(cls, value: Any) -> Ref:
        if type(value) is not dict or set(value) != {'kind', 'id'}:
            raise Invalid('typed_reference')
        return cls(opaque(value['kind']), opaque(value['id']))


def safe_code(value: str) -> str:
    if type(value) is not str or not re.fullmatch(r'[a-z][a-z0-9_]{0,79}', value):
        raise Invalid('unsafe_error_code')
    return value
