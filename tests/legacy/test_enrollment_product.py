"""Test device registration and issuance using generated keys outside the repository."""

from datetime import datetime, timedelta, timezone
import os
from secrets import token_urlsafe
from types import SimpleNamespace
from urllib.parse import quote

from cryptography import x509
from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.x509.oid import ExtendedKeyUsageOID
import pytest

from examples.mtls.authenticator import AuthenticationFailed, ProductionAuthenticator
from govwriter_legacy.enrollment.config import IssuerSettings
from govwriter_legacy.enrollment.issuer import CertificateIssuer, proof_message, public_key_digest
from govwriter_legacy.enrollment.ledger import EnrollmentError, EnrollmentLedger
from govwriter_legacy.enrollment.offline_ca import create_bundle
from govwriter_legacy.enrollment.service import issue_enrolled_device


def test_registered_device_proves_possession_and_has_stable_certificate(tmp_path):
    ca = tmp_path / 'ca'
    password = token_urlsafe(32).encode()
    create_bundle(ca, root_password=token_urlsafe(32).encode(), issuer_password=password)
    password_file = tmp_path / 'issuer-password'
    with open(password_file, 'xb', opener=lambda path, flags: os.open(path, flags, 0o600)) as file:
        file.write(password)
    now = datetime.now(timezone.utc)
    prefix = 'urn:govwriter-example:client:'
    settings = IssuerSettings(tmp_path, tmp_path/'ledger', tmp_path/'issuer.sock',
        'https://example.invalid', 'sim-admin', prefix, ca/'issuer-cert.pem',
        ca/'issuer-key.encrypted.pem', password_file, ca/'issuer-chain.pem')
    issuer = CertificateIssuer(settings)
    ledger = EnrollmentLedger.initialize(settings.ledger_root)
    token = token_urlsafe(32)
    ledger.prepare(enrollment_id='enroll-test',token=token,certificate_id='certificate-test',
        certificate_readable_code='DEMO-01',owner_email='clerk@example.invalid',abbreviation='clerk',
        allowed_scope_keys=['institution_shared'],serial_hex=format(x509.random_serial_number(),'x'),
        created_at=now.isoformat(),expires_at=(now+timedelta(hours=1)).isoformat(),platform='macos')
    key=ec.generate_private_key(ec.SECP256R1())
    spki=key.public_key().public_bytes(serialization.Encoding.DER, serialization.PublicFormat.SubjectPublicKeyInfo)
    claim=dict(token=token,request_id='request-1',platform='macos',key_storage='software_nonexportable',
        device_key_der=spki,now=now.isoformat())
    with pytest.raises(EnrollmentError,match='device_proof_invalid'):
        issue_enrolled_device(ledger,issuer,device_signature=b'invalid',**claim)
    message=proof_message(token,claim['request_id'],public_key_digest(spki))
    issued=issue_enrolled_device(ledger,issuer,device_signature=key.sign(message,ec.ECDSA(hashes.SHA256())),**claim)
    replay=issue_enrolled_device(ledger,issuer,device_signature=key.sign(message,ec.ECDSA(hashes.SHA256())),**claim)
    assert issued['state']=='issued' and issued['leaf_certificate_pem']==replay['leaf_certificate_pem']
    certificate=x509.load_pem_x509_certificate(issued['leaf_certificate_pem'].encode())
    assert ExtendedKeyUsageOID.CLIENT_AUTH in certificate.extensions.get_extension_for_class(x509.ExtendedKeyUsage).value
    assert certificate.public_key().public_numbers()==key.public_key().public_numbers()
    ingress=ProductionAuthenticator(SimpleNamespace(environment='production',dev_auth_enabled=False,certificate_san_uri_prefix=prefix))
    headers={'x-govwriter-client-certificate':quote(issued['leaf_certificate_pem'])}
    with pytest.raises(AuthenticationFailed,match='certificate_required'):
        ingress.authenticate(SimpleNamespace(headers=headers))
    headers['x-govwriter-client-verify']='SUCCESS'
    assert ingress.authenticate(SimpleNamespace(headers=headers)).certificate_id=='certificate-test'
