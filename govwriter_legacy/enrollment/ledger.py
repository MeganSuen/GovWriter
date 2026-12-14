"""Governed non-canonical ledger for private one-time enrollments."""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
from contextlib import contextmanager
from typing import Iterator


APPLICATION_ID = 0x4757454E
PREVIOUS_SCHEMA_VERSION = 1
SCHEMA_VERSION = 2
BUSY_MS = 5_000
JOURNAL_MODE = 'delete'
OPERATIONS_REFERENCE_PREFIX = 'GW-OPS-'
CLIENT_STAGES = {
    'installer_started',
    'local_key_ready',
    'claim_sending',
    'certificate_received',
    'certificate_installed',
    'browser_preference_set',
    'completed',
    'failed',
}
CLIENT_ERRORS = {
    'none',
    'local_key_creation_failed',
    'local_key_access_control_failed',
    'local_public_key_failed',
    'local_key_signing_failed',
    'enrollment_network_not_sent',
    'enrollment_network_uncertain',
    'enrollment_expired',
    'enrollment_unavailable',
    'enrollment_already_claimed',
    'enrollment_blocked',
    'platform_invalid',
    'certificate_response_invalid',
    'certificate_install_failed',
    'certificate_private_key_binding_failed',
    'certificate_preference_failed',
    'installation_failed',
}
ENROLLMENTS_SCHEMA = """
CREATE TABLE enrollments (
    enrollment_id TEXT PRIMARY KEY,
    token_sha256 TEXT NOT NULL UNIQUE,
    certificate_id TEXT NOT NULL UNIQUE,
    certificate_readable_code TEXT NOT NULL UNIQUE,
    owner_email TEXT NOT NULL,
    abbreviation TEXT NOT NULL REFERENCES subjects(abbreviation),
    is_admin INTEGER NOT NULL CHECK (is_admin IN (0,1)),
    allowed_scope_keys_json TEXT NOT NULL,
    replaces_certificate_id TEXT,
    state TEXT NOT NULL CHECK (state IN ('pending','claiming','issued','blocked','cancelled','revoked')),
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    request_id TEXT,
    platform TEXT CHECK (platform IS NULL OR platform IN ('macos','windows')),
    key_storage TEXT CHECK (key_storage IS NULL OR key_storage IN ('secure_enclave','tpm','software_nonexportable')),
    public_key_sha256 TEXT,
    proof_sha256 TEXT,
    certificate_serial_hex TEXT NOT NULL UNIQUE,
    claimed_at TEXT,
    issued_at TEXT,
    leaf_certificate_pem TEXT,
    issuer_chain_pem TEXT,
    blocked_code TEXT,
    CHECK ((state IN ('pending','cancelled') AND request_id IS NULL AND public_key_sha256 IS NULL AND proof_sha256 IS NULL AND claimed_at IS NULL)
        OR (state IN ('claiming','issued','blocked','revoked') AND request_id IS NOT NULL AND public_key_sha256 IS NOT NULL AND proof_sha256 IS NOT NULL AND claimed_at IS NOT NULL)),
    CHECK ((state IN ('issued','revoked') AND issued_at IS NOT NULL AND leaf_certificate_pem IS NOT NULL AND issuer_chain_pem IS NOT NULL)
        OR (state NOT IN ('issued','revoked') AND issued_at IS NULL AND leaf_certificate_pem IS NULL AND issuer_chain_pem IS NULL)),
    CHECK ((state = 'blocked' AND blocked_code IS NOT NULL) OR (state <> 'blocked' AND blocked_code IS NULL))
)
"""

SCHEMA = """
CREATE TABLE subjects (
    abbreviation TEXT PRIMARY KEY,
    owner_email TEXT NOT NULL,
    created_at TEXT NOT NULL,
    CHECK (abbreviation GLOB '[a-z0-9]*'),
    CHECK (abbreviation GLOB '*[a-z]*'),
    CHECK (length(abbreviation) BETWEEN 1 AND 32)
);
""" + ENROLLMENTS_SCHEMA + ";" + """
CREATE INDEX enrollments_state ON enrollments(state, expires_at);
CREATE TABLE audit_events (
    sequence INTEGER PRIMARY KEY AUTOINCREMENT,
    observed_at TEXT NOT NULL,
    event_kind TEXT NOT NULL,
    enrollment_id TEXT,
    result_code TEXT NOT NULL,
    public_facts_json TEXT NOT NULL
);
"""

SCHEMA_V1 = SCHEMA.replace(
    'is_admin INTEGER NOT NULL CHECK (is_admin IN (0,1))',
    'is_admin INTEGER NOT NULL CHECK (is_admin = 0)',
)


class EnrollmentError(Exception):
    """Safe enrollment error code without submitted data."""


def operations_reference(enrollment_id: str) -> str:
    """Return the human-safe lookup key carried by one private installer."""
    if type(enrollment_id) is not str or not 1 <= len(enrollment_id) <= 256:
        raise EnrollmentError('enrollment_id_invalid')
    value = hashlib.sha256(enrollment_id.encode('utf-8')).hexdigest()[:16].upper()
    return OPERATIONS_REFERENCE_PREFIX + '-'.join(value[index:index + 4] for index in range(0, 16, 4))


def _operations_prefix(reference: str) -> str:
    if type(reference) is not str or not re.fullmatch(
            r'GW-OPS-(?:[0-9A-F]{4}-){3}[0-9A-F]{4}', reference):
        raise EnrollmentError('operations_reference_invalid')
    return reference.removeprefix(OPERATIONS_REFERENCE_PREFIX).replace('-', '').lower()


def _stat_private(path: Path, *, directory: bool) -> None:
    info = path.stat(follow_symlinks=False)
    wanted = stat.S_ISDIR(info.st_mode) if directory else stat.S_ISREG(info.st_mode)
    if path.is_symlink() or not wanted or info.st_uid != os.getuid() or info.st_mode & 0o077:
        raise EnrollmentError('ledger_permissions_invalid')


def _statements(script: str) -> Iterator[str]:
    pending = ''
    for line in script.splitlines(keepends=True):
        pending += line
        if sqlite3.complete_statement(pending):
            yield pending.strip()
            pending = ''
    if pending.strip():
        raise EnrollmentError('ledger_schema_invalid')


def _schema_signature(connection: sqlite3.Connection) -> dict[str, str]:
    return {row[0]: ' '.join(row[1].rstrip(';').split()) for row in connection.execute(
        "SELECT name,sql FROM sqlite_schema WHERE sql IS NOT NULL AND name NOT LIKE 'sqlite_%'")}


def _expected_schema(script: str = SCHEMA) -> dict[str, str]:
    connection = sqlite3.connect(':memory:', isolation_level=None)
    try:
        for statement in _statements(script):
            connection.execute(statement)
        return _schema_signature(connection)
    finally:
        connection.close()


def _json(value) -> str:
    return json.dumps(value, sort_keys=True, separators=(',', ':'), ensure_ascii=False)


class EnrollmentLedger:
    def __init__(self, root: Path):
        self.root = root
        self.path = root / 'enrollment.sqlite3'

    @classmethod
    def initialize(cls, root: Path) -> 'EnrollmentLedger':
        if not root.is_absolute():
            raise EnrollmentError('ledger_absolute_path_required')
        root.mkdir(mode=0o700, parents=True, exist_ok=True)
        _stat_private(root, directory=True)
        ledger = cls(root)
        if ledger.path.exists() or ledger.path.is_symlink():
            _stat_private(ledger.path, directory=False)
            connection = sqlite3.connect(
                ledger.path,
                isolation_level=None,
                timeout=BUSY_MS / 1000,
            )
            try:
                ledger._configure(connection)
                ledger._set_journal_mode(connection)
                version = connection.execute('PRAGMA user_version').fetchone()[0]
                if version == PREVIOUS_SCHEMA_VERSION:
                    ledger._verify(
                        connection,
                        version=PREVIOUS_SCHEMA_VERSION,
                        expected=_expected_schema(SCHEMA_V1),
                    )
                    ledger._migrate_v1_to_v2(connection)
                ledger._verify(connection)
            finally:
                connection.close()
            return ledger
        fd = os.open(ledger.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600)
        os.close(fd)
        connection = sqlite3.connect(ledger.path, isolation_level=None, timeout=BUSY_MS / 1000)
        try:
            ledger._configure(connection)
            ledger._set_journal_mode(connection)
            connection.execute('BEGIN IMMEDIATE')
            try:
                connection.execute(f'PRAGMA application_id={APPLICATION_ID}')
                for statement in _statements(SCHEMA):
                    connection.execute(statement)
                connection.execute(f'PRAGMA user_version={SCHEMA_VERSION}')
                connection.execute('COMMIT')
            except BaseException:
                connection.execute('ROLLBACK')
                raise
            ledger._verify(connection)
        finally:
            connection.close()
        return ledger

    @staticmethod
    def _configure(connection: sqlite3.Connection) -> None:
        connection.row_factory = sqlite3.Row
        connection.execute('PRAGMA foreign_keys=ON')
        connection.execute(f'PRAGMA busy_timeout={BUSY_MS}')
        connection.execute('PRAGMA trusted_schema=OFF')

    @staticmethod
    def _set_journal_mode(connection: sqlite3.Connection) -> None:
        """Use a journal mode that supports a physically read-only reporter."""
        mode = connection.execute(f'PRAGMA journal_mode={JOURNAL_MODE}').fetchone()[0]
        if mode != JOURNAL_MODE:
            raise EnrollmentError('ledger_journal_mode_invalid')

    @staticmethod
    def _verify_journal_mode(connection: sqlite3.Connection) -> None:
        if connection.execute('PRAGMA journal_mode').fetchone()[0] != JOURNAL_MODE:
            raise EnrollmentError('ledger_journal_mode_invalid')

    @staticmethod
    def _migrate_v1_to_v2(connection: sqlite3.Connection) -> None:
        columns = (
            'enrollment_id,token_sha256,certificate_id,certificate_readable_code,'
            'owner_email,abbreviation,is_admin,allowed_scope_keys_json,replaces_certificate_id,'
            'state,expires_at,created_at,updated_at,request_id,platform,key_storage,'
            'public_key_sha256,proof_sha256,certificate_serial_hex,claimed_at,issued_at,'
            'leaf_certificate_pem,issuer_chain_pem,blocked_code'
        )
        connection.execute('BEGIN IMMEDIATE')
        try:
            if connection.execute('SELECT 1 FROM enrollments WHERE is_admin<>0 LIMIT 1').fetchone():
                raise EnrollmentError('ledger_v1_admin_state_invalid')
            connection.execute('ALTER TABLE enrollments RENAME TO enrollments_v1')
            connection.execute('DROP INDEX enrollments_state')
            connection.execute(ENROLLMENTS_SCHEMA)
            connection.execute(
                f'INSERT INTO enrollments({columns}) SELECT {columns} FROM enrollments_v1'
            )
            connection.execute('DROP TABLE enrollments_v1')
            connection.execute('CREATE INDEX enrollments_state ON enrollments(state, expires_at)')
            connection.execute(f'PRAGMA user_version={SCHEMA_VERSION}')
            connection.execute('COMMIT')
        except BaseException:
            if connection.in_transaction:
                connection.execute('ROLLBACK')
            raise

    def _verify(self, connection: sqlite3.Connection, *, version: int = SCHEMA_VERSION,
                expected: dict[str, str] | None = None) -> None:
        if (connection.execute('PRAGMA application_id').fetchone()[0] != APPLICATION_ID
                or connection.execute('PRAGMA user_version').fetchone()[0] != version
                or _schema_signature(connection) != (expected or _expected_schema())
                or connection.execute('PRAGMA integrity_check').fetchone()[0] != 'ok'
                or connection.execute('PRAGMA foreign_key_check').fetchone()):
            raise EnrollmentError('ledger_identity_invalid')

    @contextmanager
    def connection(self) -> Iterator[sqlite3.Connection]:
        _stat_private(self.root, directory=True)
        _stat_private(self.path, directory=False)
        connection = sqlite3.connect(self.path, isolation_level=None, timeout=BUSY_MS / 1000)
        try:
            self._configure(connection)
            self._verify(connection)
            self._verify_journal_mode(connection)
            yield connection
        finally:
            connection.close()

    @contextmanager
    def read_connection(self) -> Iterator[sqlite3.Connection]:
        """Open a verified connection that cannot mutate the private ledger."""
        _stat_private(self.root, directory=True)
        _stat_private(self.path, directory=False)
        connection = sqlite3.connect(
            self.path.as_uri() + '?mode=ro',
            uri=True,
            isolation_level=None,
            timeout=BUSY_MS / 1000,
        )
        try:
            self._configure(connection)
            self._verify(connection)
            self._verify_journal_mode(connection)
            yield connection
        finally:
            connection.close()

    @staticmethod
    def token_digest(token: str) -> str:
        if type(token) is not str or not re.fullmatch(r'[A-Za-z0-9_-]{43}', token):
            raise EnrollmentError('enrollment_token_invalid')
        return hashlib.sha256(token.encode('ascii')).hexdigest()

    @staticmethod
    def _audit(connection: sqlite3.Connection, observed_at: str, event: str,
               enrollment_id: str | None, result: str, facts: dict | None = None) -> None:
        connection.execute(
            'INSERT INTO audit_events(observed_at,event_kind,enrollment_id,result_code,public_facts_json) VALUES(?,?,?,?,?)',
            (observed_at, event, enrollment_id, result, _json(facts or {})),
        )

    @staticmethod
    def _register_subject(connection: sqlite3.Connection, *, abbreviation: str,
                          owner_email: str, created_at: str) -> bool:
        if not re.fullmatch(r'[a-z0-9]{1,32}', abbreviation) or not re.search(r'[a-z]', abbreviation):
            raise EnrollmentError('abbreviation_invalid')
        if type(owner_email) is not str or not owner_email or len(owner_email) > 254:
            raise EnrollmentError('email_invalid')
        subject = connection.execute(
            'SELECT owner_email FROM subjects WHERE abbreviation=?', (abbreviation,)
        ).fetchone()
        if subject is not None:
            if subject['owner_email'] != owner_email:
                raise EnrollmentError('abbreviation_already_assigned')
            return False
        connection.execute(
            'INSERT INTO subjects(abbreviation,owner_email,created_at) VALUES(?,?,?)',
            (abbreviation, owner_email, created_at),
        )
        return True

    def register_subject(self, *, abbreviation: str, owner_email: str, created_at: str) -> None:
        """Reserve an Owner-assigned human label without creating a device credential."""
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                created = self._register_subject(
                    connection,
                    abbreviation=abbreviation,
                    owner_email=owner_email,
                    created_at=created_at,
                )
                if created:
                    self._audit(connection, created_at, 'subject_registered', None, 'success',
                                {'abbreviation': abbreviation})
                connection.execute('COMMIT')
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise

    def prepare(self, *, enrollment_id: str, token: str, certificate_id: str,
                certificate_readable_code: str, owner_email: str, abbreviation: str,
                allowed_scope_keys: list[str], serial_hex: str, expires_at: str,
                created_at: str, replaces_certificate_id: str | None = None,
                platform: str | None = None) -> None:
        token_sha256 = self.token_digest(token)
        reference = operations_reference(enrollment_id)
        if not re.fullmatch(r'[a-z0-9]{1,32}', abbreviation) or not re.search(r'[a-z]', abbreviation):
            raise EnrollmentError('abbreviation_invalid')
        if type(owner_email) is not str or not owner_email or len(owner_email) > 254:
            raise EnrollmentError('email_invalid')
        if platform not in (None, 'macos', 'windows'):
            raise EnrollmentError('platform_invalid')
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                self._register_subject(
                    connection,
                    abbreviation=abbreviation,
                    owner_email=owner_email,
                    created_at=created_at,
                )
                if any(operations_reference(row['enrollment_id']) == reference for row in
                       connection.execute('SELECT enrollment_id FROM enrollments')):
                    raise EnrollmentError('operations_reference_conflict')
                connection.execute(
                    '''INSERT INTO enrollments(
                        enrollment_id,token_sha256,certificate_id,certificate_readable_code,
                        owner_email,abbreviation,is_admin,allowed_scope_keys_json,replaces_certificate_id,
                        state,expires_at,created_at,updated_at,certificate_serial_hex,platform)
                       VALUES(?,?,?,?,?,?,0,?,?,\'pending\',?,?,?,?,?)''',
                    (enrollment_id, token_sha256, certificate_id, certificate_readable_code,
                     owner_email, abbreviation, _json(allowed_scope_keys), replaces_certificate_id,
                     expires_at, created_at, created_at, serial_hex, platform),
                )
                self._audit(connection, created_at, 'enrollment_prepared', enrollment_id, 'success',
                            {'certificate_id': certificate_id, 'abbreviation': abbreviation,
                             'operations_reference': reference})
                connection.execute('COMMIT')
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise

    def prepare_initial_admin_device(
        self,
        *,
        enrollment_id: str,
        token: str,
        certificate_id: str,
        certificate_readable_code: str,
        previous_owner_email: str,
        owner_email: str,
        abbreviation: str,
        allowed_scope_keys: list[str],
        serial_hex: str,
        expires_at: str,
        created_at: str,
        replaces_certificate_id: str,
        platform: str,
    ) -> None:
        """Prepare the sole bootstrapped administrator's first device binding."""
        token_sha256 = self.token_digest(token)
        reference = operations_reference(enrollment_id)
        if not re.fullmatch(r'[a-z0-9]{1,32}', abbreviation) or not re.search(r'[a-z]', abbreviation):
            raise EnrollmentError('abbreviation_invalid')
        if (type(previous_owner_email) is not str or not previous_owner_email
                or type(owner_email) is not str or not owner_email
                or max(len(previous_owner_email), len(owner_email)) > 254):
            raise EnrollmentError('email_invalid')
        if not replaces_certificate_id or replaces_certificate_id == certificate_id:
            raise EnrollmentError('initial_admin_replacement_invalid')
        if platform not in ('macos', 'windows'):
            raise EnrollmentError('platform_invalid')
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                subject = connection.execute(
                    'SELECT owner_email FROM subjects WHERE abbreviation=?', (abbreviation,)
                ).fetchone()
                if subject is None or subject['owner_email'] != previous_owner_email:
                    raise EnrollmentError('initial_admin_subject_mismatch')
                if connection.execute(
                    "SELECT 1 FROM enrollments WHERE is_admin=1 AND state<>'cancelled' LIMIT 1"
                ).fetchone():
                    raise EnrollmentError('initial_admin_enrollment_exists')
                if any(operations_reference(row['enrollment_id']) == reference for row in
                       connection.execute('SELECT enrollment_id FROM enrollments')):
                    raise EnrollmentError('operations_reference_conflict')
                connection.execute(
                    '''INSERT INTO enrollments(
                        enrollment_id,token_sha256,certificate_id,certificate_readable_code,
                        owner_email,abbreviation,is_admin,allowed_scope_keys_json,replaces_certificate_id,
                        state,expires_at,created_at,updated_at,certificate_serial_hex,platform)
                       VALUES(?,?,?,?,?,?,1,?,?,\'pending\',?,?,?,?,?)''',
                    (enrollment_id, token_sha256, certificate_id, certificate_readable_code,
                     owner_email, abbreviation, _json(allowed_scope_keys), replaces_certificate_id,
                     expires_at, created_at, created_at, serial_hex, platform),
                )
                self._audit(
                    connection,
                    created_at,
                    'initial_admin_enrollment_prepared',
                    enrollment_id,
                    'success',
                    {
                        'certificate_id': certificate_id,
                        'abbreviation': abbreviation,
                        'operations_reference': reference,
                        'replaces_certificate_id': replaces_certificate_id,
                    },
                )
                connection.execute('COMMIT')
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise

    def record_client_status(self, *, token: str, reference: str, platform: str,
                             stage: str, error_code: str, now: str) -> None:
        """Record a small allow-listed installer checkpoint without raw client logs."""
        token_sha256 = self.token_digest(token)
        if platform not in ('macos', 'windows'):
            raise EnrollmentError('platform_invalid')
        if stage not in CLIENT_STAGES or error_code not in CLIENT_ERRORS:
            raise EnrollmentError('client_status_invalid')
        _operations_prefix(reference)
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                rows = connection.execute(
                    'SELECT enrollment_id,platform FROM enrollments WHERE token_sha256=?',
                    (token_sha256,),
                ).fetchall()
                if (len(rows) != 1
                        or operations_reference(rows[0]['enrollment_id']) != reference):
                    raise EnrollmentError('enrollment_unavailable')
                self._audit(
                    connection,
                    now,
                    'client_status',
                    rows[0]['enrollment_id'],
                    error_code,
                    {'platform': platform, 'intended_platform': rows[0]['platform'], 'stage': stage},
                )
                connection.execute('COMMIT')
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise

    def diagnose(self, reference: str) -> dict:
        """Resolve the sole administrator's lookup from one operations number."""
        _operations_prefix(reference)
        with self.connection() as connection:
            rows = [row for row in connection.execute('SELECT * FROM enrollments')
                    if operations_reference(row['enrollment_id']) == reference]
            if len(rows) != 1:
                raise EnrollmentError('operations_reference_not_found')
            row = dict(rows[0])
            event_rows = connection.execute(
                '''SELECT observed_at,event_kind,result_code,public_facts_json
                   FROM audit_events WHERE enrollment_id=? ORDER BY sequence DESC LIMIT 20''',
                (row['enrollment_id'],),
            ).fetchall()
        events = []
        for event in event_rows:
            events.append({
                'observed_at': event['observed_at'],
                'event_kind': event['event_kind'],
                'result_code': event['result_code'],
                'facts': json.loads(event['public_facts_json']),
            })
        client = next((event for event in events if event['event_kind'] == 'client_status'), None)
        return {
            'operations_reference': operations_reference(row['enrollment_id']),
            'owner_email': row['owner_email'],
            'abbreviation': row['abbreviation'],
            'enrollment_state': row['state'],
            'package_expires_at': row['expires_at'],
            'platform': row['platform'] or (client['facts'].get('platform') if client else None),
            'reported_platform': client['facts'].get('platform') if client else None,
            'key_storage': row['key_storage'],
            'claimed_at': row['claimed_at'],
            'issued_at': row['issued_at'],
            'leaf_certificate_pem': row['leaf_certificate_pem'],
            'blocked_code': row['blocked_code'],
            'client_stage': client['facts'].get('stage') if client else None,
            'client_error': client['result_code'] if client else None,
            'recent_events': events,
        }

    def reserve_claim(self, *, token: str, request_id: str, platform: str, key_storage: str,
                      public_key_sha256: str, proof_sha256: str, now: str) -> dict:
        token_sha256 = self.token_digest(token)
        if platform not in ('macos', 'windows'):
            raise EnrollmentError('platform_invalid')
        compatible = {'macos': {'secure_enclave', 'software_nonexportable'},
                      'windows': {'tpm', 'software_nonexportable'}}
        if key_storage not in compatible[platform]:
            raise EnrollmentError('key_storage_invalid')
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                row = connection.execute(
                    'SELECT * FROM enrollments WHERE token_sha256=?', (token_sha256,)
                ).fetchone()
                if row is None:
                    raise EnrollmentError('enrollment_unavailable')
                if row['expires_at'] <= now:
                    raise EnrollmentError('enrollment_expired')
                if row['platform'] is not None and row['platform'] != platform:
                    raise EnrollmentError('platform_invalid')
                if row['state'] == 'pending':
                    connection.execute(
                        '''UPDATE enrollments SET state='claiming',updated_at=?,request_id=?,platform=?,key_storage=?,
                           public_key_sha256=?,proof_sha256=?,claimed_at=? WHERE enrollment_id=?''',
                        (now, request_id, platform, key_storage, public_key_sha256, proof_sha256, now,
                         row['enrollment_id']),
                    )
                    self._audit(connection, now, 'enrollment_claim_reserved', row['enrollment_id'],
                                'success', {'platform': platform, 'key_storage': key_storage,
                                            'public_key_sha256': public_key_sha256})
                    row = connection.execute(
                        'SELECT * FROM enrollments WHERE enrollment_id=?', (row['enrollment_id'],)
                    ).fetchone()
                elif (row['public_key_sha256'] != public_key_sha256
                      or row['proof_sha256'] != proof_sha256):
                    self._audit(connection, now, 'enrollment_claim_rejected', row['enrollment_id'],
                                'different_device', {'platform': platform})
                    connection.execute('COMMIT')
                    raise EnrollmentError('enrollment_already_claimed')
                connection.execute('COMMIT')
                return dict(row)
            except EnrollmentError:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise

    def mark_issued(self, enrollment_id: str, *, leaf_pem: str, chain_pem: str,
                    issued_at: str) -> dict:
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                row = connection.execute(
                    'SELECT * FROM enrollments WHERE enrollment_id=?', (enrollment_id,)
                ).fetchone()
                if row is None or row['state'] not in ('claiming', 'issued'):
                    raise EnrollmentError('enrollment_state_invalid')
                if row['state'] == 'claiming':
                    connection.execute(
                        '''UPDATE enrollments SET state='issued',updated_at=?,issued_at=?,
                           leaf_certificate_pem=?,issuer_chain_pem=? WHERE enrollment_id=?''',
                        (issued_at, issued_at, leaf_pem, chain_pem, enrollment_id),
                    )
                    self._audit(connection, issued_at, 'certificate_issued', enrollment_id, 'success',
                                {'certificate_id': row['certificate_id'],
                                 'public_key_sha256': row['public_key_sha256']})
                    if row['is_admin'] == 1:
                        connection.execute(
                            'UPDATE subjects SET owner_email=? WHERE abbreviation=?',
                            (row['owner_email'], row['abbreviation']),
                        )
                        self._audit(
                            connection,
                            issued_at,
                            'initial_admin_subject_updated',
                            enrollment_id,
                            'success',
                            {'abbreviation': row['abbreviation'],
                             'certificate_id': row['certificate_id']},
                        )
                connection.execute('COMMIT')
                return dict(connection.execute(
                    'SELECT * FROM enrollments WHERE enrollment_id=?', (enrollment_id,)
                ).fetchone())
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise

    def mark_blocked(self, enrollment_id: str, *, code: str, now: str) -> None:
        if not re.fullmatch(r'[a-z][a-z0-9_]{0,79}', code):
            raise EnrollmentError('blocked_code_invalid')
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                row = connection.execute(
                    'SELECT state FROM enrollments WHERE enrollment_id=?', (enrollment_id,)
                ).fetchone()
                if row is None or row['state'] != 'claiming':
                    raise EnrollmentError('enrollment_state_invalid')
                connection.execute(
                    "UPDATE enrollments SET state='blocked',updated_at=?,blocked_code=? WHERE enrollment_id=?",
                    (now, code, enrollment_id),
                )
                self._audit(connection, now, 'enrollment_blocked', enrollment_id, code)
                connection.execute('COMMIT')
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise

    def cancel_pending(self, enrollment_id: str, *, now: str) -> None:
        with self.connection() as connection:
            connection.execute('BEGIN IMMEDIATE')
            try:
                row = connection.execute(
                    'SELECT state FROM enrollments WHERE enrollment_id=?', (enrollment_id,)
                ).fetchone()
                if row is None or row['state'] not in ('pending', 'cancelled'):
                    raise EnrollmentError('enrollment_not_cancellable')
                if row['state'] == 'pending':
                    connection.execute(
                        "UPDATE enrollments SET state='cancelled',updated_at=? WHERE enrollment_id=?",
                        (now, enrollment_id),
                    )
                    self._audit(connection, now, 'enrollment_cancelled', enrollment_id, 'success')
                connection.execute('COMMIT')
            except BaseException:
                if connection.in_transaction:
                    connection.execute('ROLLBACK')
                raise
