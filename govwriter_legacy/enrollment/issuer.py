"""Proof-of-possession validation and constrained client-certificate signing."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import hashlib
import os
from pathlib import Path
import stat

from cryptography import x509
from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID, NameOID

from .config import IssuerSettings
from .ledger import EnrollmentError


PROOF_CONTEXT = b'govwriter-private-enrollment-v1\n'


def read_controlled_file(path: Path, *, private: bool) -> bytes:
    if not path.is_absolute() or path.is_symlink():
        raise EnrollmentError('issuer_file_invalid')
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW)
    try:
        info = os.fstat(fd)
        if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid()
                or (private and info.st_mode & 0o077)
                or (not private and info.st_mode & 0o022)):
            raise EnrollmentError('issuer_file_permissions_invalid')
        with os.fdopen(fd, 'rb', closefd=False) as stream:
            return stream.read()
    finally:
        os.close(fd)


def proof_message(token: str, request_id: str, public_key_sha256: str) -> bytes:
    return PROOF_CONTEXT + token.encode('ascii') + b'\n' + request_id.encode('ascii') + b'\n' + public_key_sha256.encode('ascii')


class CertificateIssuer:
    def __init__(self, settings: IssuerSettings):
        certificate_data = read_controlled_file(settings.issuer_certificate_file, private=False)
        chain_data = read_controlled_file(settings.issuer_chain_file, private=False)
        password = read_controlled_file(settings.issuer_private_key_password_file, private=True).rstrip(b'\r\n')
        if not password:
            raise EnrollmentError('issuer_key_password_invalid')
        try:
            self.certificate = x509.load_pem_x509_certificate(certificate_data)
            chain = x509.load_pem_x509_certificates(chain_data)
            self.private_key = serialization.load_pem_private_key(
                read_controlled_file(settings.issuer_private_key_file, private=True), password=password
            )
            self.chain_pem = chain_data.decode('ascii')
        except (TypeError, ValueError, UnicodeDecodeError):
            raise EnrollmentError('issuer_material_invalid') from None
        if (not isinstance(self.private_key, ec.EllipticCurvePrivateKey)
                or len(chain) != 2
                or chain[0].fingerprint(hashes.SHA256()) != self.certificate.fingerprint(hashes.SHA256())):
            raise EnrollmentError('issuer_key_algorithm_invalid')
        if (self.private_key.public_key().public_numbers()
                != self.certificate.public_key().public_numbers()):
            raise EnrollmentError('issuer_key_mismatch')
        try:
            constraints = self.certificate.extensions.get_extension_for_class(x509.BasicConstraints).value
            usage = self.certificate.extensions.get_extension_for_class(x509.KeyUsage).value
            extended = self.certificate.extensions.get_extension_for_class(x509.ExtendedKeyUsage).value
            root_constraints = chain[1].extensions.get_extension_for_class(x509.BasicConstraints).value
            root_usage = chain[1].extensions.get_extension_for_class(x509.KeyUsage).value
            root_extended = chain[1].extensions.get_extension_for_class(x509.ExtendedKeyUsage).value
            chain[1].public_key().verify(
                chain[1].signature, chain[1].tbs_certificate_bytes,
                ec.ECDSA(chain[1].signature_hash_algorithm),
            )
            chain[1].public_key().verify(
                self.certificate.signature, self.certificate.tbs_certificate_bytes,
                ec.ECDSA(self.certificate.signature_hash_algorithm),
            )
        except (x509.ExtensionNotFound, InvalidSignature, TypeError, ValueError):
            raise EnrollmentError('issuer_profile_invalid') from None
        now = datetime.now(timezone.utc)
        if (not constraints.ca or constraints.path_length != 0 or not usage.key_cert_sign
                or set(extended) != {ExtendedKeyUsageOID.CLIENT_AUTH}
                or not root_constraints.ca or root_constraints.path_length != 1 or not root_usage.key_cert_sign
                or set(root_extended) != {ExtendedKeyUsageOID.CLIENT_AUTH}
                or chain[1].subject != chain[1].issuer or self.certificate.issuer != chain[1].subject
                or now < self.certificate.not_valid_before_utc
                or now >= self.certificate.not_valid_after_utc
                or now < chain[1].not_valid_before_utc or now >= chain[1].not_valid_after_utc):
            raise EnrollmentError('issuer_profile_invalid')
        self.uri_prefix = settings.certificate_san_uri_prefix
        self.validity = timedelta(days=settings.client_validity_days)

    @staticmethod
    def load_and_verify_public_key(spki_der: bytes, signature: bytes, message: bytes):
        try:
            public_key = serialization.load_der_public_key(spki_der)
            if not isinstance(public_key, ec.EllipticCurvePublicKey) or not isinstance(public_key.curve, ec.SECP256R1):
                raise ValueError()
            public_key.verify(signature, message, ec.ECDSA(hashes.SHA256()))
            canonical = public_key.public_bytes(
                serialization.Encoding.DER,
                serialization.PublicFormat.SubjectPublicKeyInfo,
            )
            if canonical != spki_der:
                raise ValueError()
            return public_key
        except (TypeError, ValueError, InvalidSignature):
            raise EnrollmentError('device_proof_invalid') from None

    def issue(self, row: dict, public_key) -> str:
        now = datetime.now(timezone.utc)
        not_before = now - timedelta(minutes=5)
        not_after = now + self.validity
        if self.certificate.not_valid_after_utc < not_after:
            raise EnrollmentError('issuer_validity_insufficient')
        visible_name = f"{row['abbreviation']} {row['owner_email']}"
        serial = int(row['certificate_serial_hex'], 16)
        certificate = (
            x509.CertificateBuilder()
            .subject_name(x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, visible_name)]))
            .issuer_name(self.certificate.subject)
            .public_key(public_key)
            .serial_number(serial)
            .not_valid_before(not_before)
            .not_valid_after(not_after)
            .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
            .add_extension(x509.KeyUsage(
                digital_signature=True,
                content_commitment=False,
                key_encipherment=False,
                data_encipherment=False,
                key_agreement=False,
                key_cert_sign=False,
                crl_sign=False,
                encipher_only=None,
                decipher_only=None,
            ), critical=True)
            .add_extension(x509.ExtendedKeyUsage([ExtendedKeyUsageOID.CLIENT_AUTH]), critical=True)
            .add_extension(x509.SubjectAlternativeName([
                x509.UniformResourceIdentifier(self.uri_prefix + row['certificate_id'])
            ]), critical=False)
            .add_extension(x509.SubjectKeyIdentifier.from_public_key(public_key), critical=False)
            .add_extension(x509.AuthorityKeyIdentifier.from_issuer_public_key(
                self.certificate.public_key()
            ), critical=False)
            .sign(self.private_key, hashes.SHA256())
        )
        return certificate.public_bytes(serialization.Encoding.PEM).decode('ascii')


def public_key_digest(spki_der: bytes) -> str:
    return hashlib.sha256(spki_der).hexdigest()
