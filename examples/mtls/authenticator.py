"""Certificate identity from a private, mutually authenticated ingress."""

from dataclasses import dataclass
from datetime import datetime, timezone
from urllib.parse import unquote_to_bytes

from cryptography import x509
from cryptography.hazmat.primitives import hashes


CLIENT_VERIFY_HEADER = 'x-govwriter-client-verify'
CLIENT_CERTIFICATE_HEADER = 'x-govwriter-client-certificate'
MAX_CERTIFICATE_HEADER = 16_384


class AuthenticationFailed(Exception):
    pass


@dataclass(frozen=True)
class AuthenticatedIdentity:
    certificate_id: str
    session_binding: str


class ProductionAuthenticator:
    """Accept only the certificate that the private Nginx hop verified."""
    def __init__(self, settings):
        if settings.environment != 'production' or settings.dev_auth_enabled:
            raise ValueError('production_authentication_forbidden')
        self.uri_prefix = settings.certificate_san_uri_prefix

    def authenticate(self, request):
        if request.headers.get(CLIENT_VERIFY_HEADER) != 'SUCCESS':
            raise AuthenticationFailed('certificate_required')
        encoded = request.headers.get(CLIENT_CERTIFICATE_HEADER)
        if not encoded or len(encoded) > MAX_CERTIFICATE_HEADER:
            raise AuthenticationFailed('certificate_invalid')
        try:
            pem = unquote_to_bytes(encoded)
            if len(pem) > MAX_CERTIFICATE_HEADER or b'\x00' in pem:
                raise ValueError()
            certificate = x509.load_pem_x509_certificate(pem)
            now = datetime.now(timezone.utc)
            if now < certificate.not_valid_before_utc or now >= certificate.not_valid_after_utc:
                raise ValueError()
            san = certificate.extensions.get_extension_for_class(x509.SubjectAlternativeName).value
            matches = [uri[len(self.uri_prefix):] for uri in san.get_values_for_type(x509.UniformResourceIdentifier)
                       if uri.startswith(self.uri_prefix)]
            if len(matches) != 1:
                raise ValueError()
            certificate_id = matches[0]
            if not certificate_id or len(certificate_id) > 256 or any(ord(char) < 32 for char in certificate_id):
                raise ValueError()
            binding = certificate.fingerprint(hashes.SHA256()).hex()
            return AuthenticatedIdentity(certificate_id, binding)
        except (TypeError, ValueError, x509.ExtensionNotFound):
            raise AuthenticationFailed('certificate_invalid') from None

    def exchange(self, credential):
        raise AuthenticationFailed('development_authentication_disabled')
