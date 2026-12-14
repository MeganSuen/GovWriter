"""Private owner-maintained person registry resolution shared by text products.

The CSV is runtime input, never source code.  Resolution returns only the person
needed by the current task plus a content identity suitable for an existing
preparation/manifest snapshot.
"""
from __future__ import annotations

from dataclasses import asdict, dataclass
import csv
import hashlib
import os
from pathlib import Path
import stat

from govwriter_legacy.persistence.codec import Invalid
from govwriter_legacy.persistence.host_prep import LEADER_ROLES, host_person


REGISTRY_COLUMNS = (
    'name', 'unit_name', 'full_title', 'ui_role_key', 'gender',
    'formal_honorific', 'preferred_short_address', 'full_title_with_party_role',
)


def _identity_text(value: str) -> str:
    return ''.join((value or '').split())


@dataclass(frozen=True)
class PersonRecord:
    name: str
    unit_name: str
    full_title: str
    ui_role_key: str
    gender: str
    formal_honorific: str
    preferred_short_address: str
    row_order: int
    full_title_with_party_role: str = ''

    def public_projection(self) -> dict:
        value = asdict(self)
        # Gender is an owner fact used only to adopt an explicitly supplied
        # honorific.  The writer receives the honorific, not a reason to infer it.
        value.pop('gender')
        value['ordinary_employee'] = not bool(self.full_title)
        return value


class PersonRegistry:
    def __init__(self, rows: tuple[PersonRecord, ...], *, source_identity: dict):
        self.rows = rows
        self.source_identity = dict(source_identity)
        shortcuts: dict[str, list[PersonRecord]] = {}
        for row in rows:
            if row.ui_role_key:
                shortcuts.setdefault(row.ui_role_key, []).append(row)
        if set(shortcuts) - set(LEADER_ROLES):
            raise Invalid('person_registry_shortcut_unknown')
        broken = {key: matches for key, matches in shortcuts.items() if len(matches) != 1}
        if broken:
            raise Invalid('person_registry_shortcut_ambiguous')
        missing = set(LEADER_ROLES) - set(shortcuts)
        if missing:
            raise Invalid('person_registry_shortcut_missing')
        self._shortcuts = {key: matches[0] for key, matches in shortcuts.items()}

    @classmethod
    def load(cls, path: Path, *, expected_sha256: str, origin: str) -> 'PersonRegistry':
        if not path.is_absolute() or path.is_symlink():
            raise Invalid('person_registry_path_invalid')
        fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
        try:
            info = os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o077:
                raise Invalid('person_registry_permissions')
            chunks = []
            remaining = info.st_size + 1
            while remaining:
                chunk = os.read(fd, remaining)
                if not chunk:
                    break
                chunks.append(chunk)
                remaining -= len(chunk)
            data = b''.join(chunks)
        finally:
            os.close(fd)
        actual = hashlib.sha256(data).hexdigest()
        if actual != expected_sha256:
            raise Invalid('person_registry_hash_mismatch')
        try:
            text = data.decode('utf-8-sig')
        except UnicodeDecodeError as exc:
            raise Invalid('person_registry_encoding') from exc
        reader = csv.DictReader(text.splitlines())
        if tuple(reader.fieldnames or ()) != REGISTRY_COLUMNS:
            raise Invalid('person_registry_columns')
        rows = []
        for row_order, raw in enumerate(reader, start=1):
            values = {key: (raw.get(key) or '').strip() for key in REGISTRY_COLUMNS}
            if not values['name']:
                raise Invalid('person_registry_name_required')
            rows.append(PersonRecord(**values, row_order=row_order))
        if not rows:
            raise Invalid('person_registry_empty')
        return cls(tuple(rows), source_identity={
            'origin': origin,
            'configured_path': str(path),
            'sha256': actual,
            'size_bytes': len(data),
            'format': 'owner-person-registry-csv-v1',
        })

    def resolve_host(self, prep: dict) -> dict:
        role = (prep.get('role') or '').strip()
        custom_role = (prep.get('customRole') or '').strip()
        custom_name = (prep.get('customName') or '').strip()
        # Preserve the existing validation contract first.
        host_person(prep)
        if role:
            record = self._shortcuts.get(role)
            if record is None:
                raise Invalid('person_registry_shortcut_missing')
            return self._resolved(record, 'ui_role_key', prep)
        record = self.match_identity(custom_name, custom_role)
        if record is not None:
            return self._resolved(record, 'custom_identity', prep)
        return {
            'authoritative': False,
            'match_type': 'unknown_custom_person',
            'name': custom_name,
            'unit_name': '',
            'full_title': '',
            'full_title_with_party_role': '',
            'user_explicit_role': custom_role,
            'formal_honorific': '',
            'preferred_short_address': '',
            'ordinary_employee': None,
            'row_order': None,
            'presentation_name': host_person(prep),
            'user_input': {key: prep.get(key, '') or '' for key in ('role', 'customRole', 'customName')},
        }

    def match_identity(self, name: str, identity_hint: str = '') -> PersonRecord | None:
        key = _identity_text(name)
        if not key:
            return None
        matches = [row for row in self.rows if _identity_text(row.name) == key]
        if not matches:
            return None
        if len(matches) == 1:
            return matches[0]
        hint = _identity_text(identity_hint)
        if hint:
            narrowed = [row for row in matches if hint in {
                _identity_text(row.unit_name), _identity_text(row.full_title),
                _identity_text(row.preferred_short_address),
            }]
            if len(narrowed) == 1:
                return narrowed[0]
        raise Invalid('person_registry_identity_ambiguous')

    def revision_host_prep(self, reference: str) -> dict:
        """Resolve one explicit revision reference without fuzzy title guessing."""
        key = _identity_text(reference)
        if not key:
            raise Invalid('person_registry_revision_host_missing')
        matches = []
        for row in self.rows:
            exact_values = {
                _identity_text(row.name), _identity_text(row.ui_role_key),
                _identity_text(row.full_title),
                _identity_text(row.full_title_with_party_role),
                _identity_text(row.formal_honorific),
                _identity_text(row.preferred_short_address),
            }
            if key in exact_values and row not in matches:
                matches.append(row)
        if len(matches) != 1:
            raise Invalid(
                'person_registry_revision_host_ambiguous'
                if matches else 'person_registry_revision_host_unknown'
            )
        record = matches[0]
        if record.ui_role_key:
            return {'role': record.ui_role_key, 'customRole': '', 'customName': ''}
        return {
            'role': '',
            'customRole': record.full_title or record.unit_name,
            'customName': record.name,
        }

    def relevant_people(self, names: list[str] | tuple[str, ...]) -> list[dict]:
        selected = {_identity_text(name) for name in names if _identity_text(name)}
        found = []
        for key in selected:
            matches = [row for row in self.rows if _identity_text(row.name) == key]
            if len(matches) > 1:
                raise Invalid('person_registry_identity_ambiguous')
            if matches:
                found.append(matches[0])
        # The owner registry defines internal presentation order. Unknown and
        # cross-institution participants remain governed by event evidence.
        return [record.public_projection() for record in sorted(found, key=lambda row: row.row_order)]

    def project_relevant_people(self, names: list[str] | tuple[str, ...]) -> list[dict]:
        """Project exact event names without guessing among absent or duplicate rows."""
        ordered = []
        seen = set()
        for name in names:
            display = (name or '').strip()
            key = _identity_text(display)
            if not key or key in seen:
                continue
            seen.add(key)
            matches = [row for row in self.rows if _identity_text(row.name) == key]
            if len(matches) == 1:
                projection = matches[0].public_projection()
                projection.update({'authoritative': True, 'match_type': 'event_identity'})
                ordered.append((matches[0].row_order, len(ordered), projection))
                continue
            ordered.append((None, len(ordered), {
                'authoritative': False,
                'match_type': 'ambiguous_event_person' if len(matches) > 1 else 'unresolved_event_person',
                'name': display,
                'unit_name': '',
                'full_title': '',
                'full_title_with_party_role': '',
                'formal_honorific': '',
                'preferred_short_address': '',
                'ordinary_employee': None,
                'row_order': None,
            }))
        # Owner row order governs matched internal people. Unresolved/external
        # people retain their first event-evidence order after that group.
        ordered.sort(key=lambda item: (item[0] is None, item[0] if item[0] is not None else item[1]))
        return [item[2] for item in ordered]

    def _resolved(self, record: PersonRecord, match_type: str, prep: dict) -> dict:
        result = record.public_projection()
        result.update({
            'authoritative': True,
            'match_type': match_type,
            'presentation_name': record.name,
            'user_explicit_role': (prep.get('customRole') or '').strip(),
            'user_input': {key: prep.get(key, '') or '' for key in ('role', 'customRole', 'customName')},
        })
        return result


def unresolved_host(prep: dict) -> dict:
    """Compatibility projection for isolated callers without private runtime config."""
    label = host_person(prep)
    return {
        'authoritative': False,
        'match_type': 'registry_not_configured',
        'name': (prep.get('customName') or '').strip(),
        'unit_name': '',
        'full_title': '',
        'full_title_with_party_role': '',
        'user_explicit_role': (prep.get('customRole') or prep.get('role') or '').strip(),
        'formal_honorific': '',
        'preferred_short_address': '',
        'ordinary_employee': None,
        'row_order': None,
        'presentation_name': label,
        'user_input': {key: prep.get(key, '') or '' for key in ('role', 'customRole', 'customName')},
    }
