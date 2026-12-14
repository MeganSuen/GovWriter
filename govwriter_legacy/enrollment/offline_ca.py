"""Offline creation and verification of the portable GovWriter client CA bundle."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import getpass
import hashlib
import json
import os
from pathlib import Path
import secrets
import stat

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID


ROOT_COMMON_NAME = 'GovWriter Private Client Root CA 1'
ISSUER_COMMON_NAME = 'GovWriter Private Client Issuing CA 1'
ROOT_DAYS = 3650
ISSUER_DAYS = 1095


class OfflineCAError(Exception):
    """Safe offline CA error code."""


def _pem_private(key, password: bytes) -> bytes:
    return key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.PKCS8,
        serialization.BestAvailableEncryption(password),
    )


def _ca_usage() -> x509.KeyUsage:
    return x509.KeyUsage(
        digital_signature=True,
        content_commitment=False,
        key_encipherment=False,
        data_encipherment=False,
        key_agreement=False,
        key_cert_sign=True,
        crl_sign=True,
        encipher_only=None,
        decipher_only=None,
    )


def _write_new(path: Path, value: bytes, mode: int) -> None:
    fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, mode)
    try:
        with os.fdopen(fd, 'wb', closefd=False) as stream:
            stream.write(value)
            stream.flush()
            os.fsync(stream.fileno())
    finally:
        os.close(fd)


def _manifest(root: Path, names: list[str]) -> dict:
    return {name: {'sha256': hashlib.sha256((root / name).read_bytes()).hexdigest(),
                   'size': (root / name).stat().st_size}
            for name in sorted(names)}


def _passphrase(prompt: str) -> bytes:
    first = getpass.getpass(prompt)
    second = getpass.getpass('Confirm: ')
    # Password strength and whether both CA keys share a password are Owner
    # choices. The encryption layer only requires a non-empty password; the
    # confirmation entry prevents an accidental typo.
    if first != second or not first:
        raise OfflineCAError('passphrase_invalid')
    return first.encode('utf-8')


def create_bundle(output: Path, *, root_password: bytes | None = None,
                  issuer_password: bytes | None = None,
                  now: datetime | None = None) -> dict:
    if not output.is_absolute() or output.exists() or output.is_symlink():
        raise OfflineCAError('new_absolute_output_required')
    project_root = Path(__file__).resolve().parents[2]
    resolved = output.resolve(strict=False)
    if resolved == project_root or project_root in resolved.parents:
        raise OfflineCAError('ca_bundle_must_stay_outside_project')
    output.mkdir(mode=0o700, parents=False)
    if output.stat().st_uid != os.getuid() or stat.S_IMODE(output.stat().st_mode) & 0o077:
        raise OfflineCAError('output_permissions_invalid')
    root_password = root_password if root_password is not None else _passphrase('Offline root passphrase: ')
    issuer_password = issuer_password if issuer_password is not None else _passphrase('Online issuer key passphrase: ')
    if not root_password or not issuer_password:
        raise OfflineCAError('passphrase_invalid')

    now = now or datetime.now(timezone.utc)
    not_before = now - timedelta(minutes=5)
    root_key = ec.generate_private_key(ec.SECP384R1())
    root_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, ROOT_COMMON_NAME)])
    root = (
        x509.CertificateBuilder()
        .subject_name(root_name)
        .issuer_name(root_name)
        .public_key(root_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(not_before)
        .not_valid_after(now + timedelta(days=ROOT_DAYS))
        .add_extension(x509.BasicConstraints(ca=True, path_length=1), critical=True)
        .add_extension(_ca_usage(), critical=True)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.CLIENT_AUTH]), critical=False)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(root_key.public_key()), critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(root_key.public_key()), critical=False)
        .sign(root_key, hashes.SHA384())
    )
    issuer_key = ec.generate_private_key(ec.SECP256R1())
    issuer_name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, ISSUER_COMMON_NAME)])
    issuer = (
        x509.CertificateBuilder()
        .subject_name(issuer_name)
        .issuer_name(root.subject)
        .public_key(issuer_key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(not_before)
        .not_valid_after(now + timedelta(days=ISSUER_DAYS))
        .add_extension(x509.BasicConstraints(ca=True, path_length=0), critical=True)
        .add_extension(_ca_usage(), critical=True)
        .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.CLIENT_AUTH]), critical=False)
        .add_extension(x509.SubjectKeyIdentifier.from_public_key(issuer_key.public_key()), critical=False)
        .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(root_key.public_key()), critical=False)
        .sign(root_key, hashes.SHA384())
    )

    root_pem = root.public_bytes(serialization.Encoding.PEM)
    issuer_pem = issuer.public_bytes(serialization.Encoding.PEM)
    state = {
        'format': 1,
        'created_at': now.strftime('%Y-%m-%dT%H:%M:%S.%fZ'),
        'root': {
            'common_name': ROOT_COMMON_NAME,
            'serial_hex': format(root.serial_number, 'x'),
            'sha256': root.fingerprint(hashes.SHA256()).hex(),
            'status': 'active_offline',
        },
        'issuers': [{
            'common_name': ISSUER_COMMON_NAME,
            'serial_hex': format(issuer.serial_number, 'x'),
            'sha256': issuer.fingerprint(hashes.SHA256()).hex(),
            'status': 'active_online',
        }],
        'revoked_issuer_serials': [],
        'recovery_id': secrets.token_hex(16),
    }
    recovery = """# GovWriter offline client CA recovery

This directory is the portable encrypted root recovery bundle.

- Keep the root key offline. Never copy it to the website server, Git, chat, audit evidence, or an ordinary backup.
- Keep two encrypted removable-drive copies in separate places. An optional cloud disaster copy must already be encrypted before upload and must not be the only copy.
- Store the root passphrase separately in the approved password manager and sealed paper record.
- The online issuer key is replaceable. If it is suspected compromised, stop enrollment, revoke its serial in the offline state, create a replacement issuer offline, deploy only the replacement issuer key/certificate and public verification chain, and preserve the old public state for audit.
- Client access revocation remains effective through the canonical Certificate `revoked_at` check even before an issuer rotation.
- Run the bundle verification command on an offline computer before and after every backup copy or recovery.
"""
    files = {
        'root-key.encrypted.pem': (_pem_private(root_key, root_password), 0o600),
        'root-cert.pem': (root_pem, 0o644),
        'issuer-key.encrypted.pem': (_pem_private(issuer_key, issuer_password), 0o600),
        'issuer-cert.pem': (issuer_pem, 0o644),
        'issuer-chain.pem': (issuer_pem + root_pem, 0o644),
        'ca-state.json': ((json.dumps(state, indent=2, sort_keys=True) + '\n').encode(), 0o600),
        'RECOVERY.md': (recovery.encode(), 0o600),
    }
    for name, (value, mode) in files.items():
        _write_new(output / name, value, mode)
    manifest = {'format': 1, 'files': _manifest(output, list(files))}
    _write_new(output / 'manifest.json',
               (json.dumps(manifest, indent=2, sort_keys=True) + '\n').encode(), 0o600)
    directory_fd = os.open(output, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    try:
        os.fsync(directory_fd)
    finally:
        os.close(directory_fd)
    return {'status': 'created', 'root_sha256': state['root']['sha256'],
            'issuer_sha256': state['issuers'][0]['sha256']}


def verify_bundle(root: Path, *, root_password: bytes, issuer_password: bytes) -> dict:
    if not root.is_absolute() or root.is_symlink() or not root.is_dir():
        raise OfflineCAError('bundle_invalid')
    manifest = json.loads((root / 'manifest.json').read_text())
    if manifest.get('format') != 1 or set(manifest) != {'format', 'files'}:
        raise OfflineCAError('bundle_manifest_invalid')
    for name, expected in manifest['files'].items():
        path = root / name
        if (not path.is_file() or path.is_symlink() or path.stat().st_size != expected['size']
                or hashlib.sha256(path.read_bytes()).hexdigest() != expected['sha256']):
            raise OfflineCAError('bundle_hash_mismatch')
    try:
        root_cert = x509.load_pem_x509_certificate((root / 'root-cert.pem').read_bytes())
        issuer_cert = x509.load_pem_x509_certificate((root / 'issuer-cert.pem').read_bytes())
        root_key = serialization.load_pem_private_key(
            (root / 'root-key.encrypted.pem').read_bytes(), password=root_password
        )
        issuer_key = serialization.load_pem_private_key(
            (root / 'issuer-key.encrypted.pem').read_bytes(), password=issuer_password
        )
        root_cert.public_key().verify(
            root_cert.signature, root_cert.tbs_certificate_bytes, ec.ECDSA(root_cert.signature_hash_algorithm)
        )
        root_cert.public_key().verify(
            issuer_cert.signature, issuer_cert.tbs_certificate_bytes, ec.ECDSA(issuer_cert.signature_hash_algorithm)
        )
    except (OSError, TypeError, ValueError, InvalidSignature):
        raise OfflineCAError('bundle_cryptographic_check_failed') from None
    if (root_key.public_key().public_numbers() != root_cert.public_key().public_numbers()
            or issuer_key.public_key().public_numbers() != issuer_cert.public_key().public_numbers()):
        raise OfflineCAError('bundle_key_mismatch')
    return {'status': 'verified', 'root_sha256': root_cert.fingerprint(hashes.SHA256()).hex(),
            'issuer_sha256': issuer_cert.fingerprint(hashes.SHA256()).hex()}
