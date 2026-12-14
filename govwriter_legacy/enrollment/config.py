"""Strict private configuration for the isolated online issuer."""
from dataclasses import dataclass
from pathlib import Path
import re
from urllib.parse import urlsplit

from .private_config import read_private_json


@dataclass(frozen=True)
class IssuerSettings:
    activity_data_root: Path
    ledger_root: Path
    production_socket: Path
    ui_origin: str
    issuing_actor_certificate_id: str
    certificate_san_uri_prefix: str
    issuer_certificate_file: Path
    issuer_private_key_file: Path
    issuer_private_key_password_file: Path
    issuer_chain_file: Path
    windows_launcher_file: Path | None = None
    windows_launcher_sha256: str | None = None
    client_validity_days: int = 730

    def __post_init__(self):
        origin = urlsplit(self.ui_origin)
        paths = (
            self.activity_data_root,
            self.ledger_root,
            self.production_socket,
            self.issuer_certificate_file,
            self.issuer_private_key_file,
            self.issuer_private_key_password_file,
            self.issuer_chain_file,
        )
        if not all(path.is_absolute() for path in paths):
            raise ValueError('issuer_absolute_paths_required')
        if (origin.scheme != 'https' or not origin.hostname or origin.port not in (None, 443)
                or origin.path or origin.query or origin.fragment or origin.username or origin.password):
            raise ValueError('issuer_origin_invalid')
        if (not self.issuing_actor_certificate_id
                or len(self.issuing_actor_certificate_id) > 256
                or any(ord(char) < 32 for char in self.issuing_actor_certificate_id)):
            raise ValueError('issuing_actor_invalid')
        prefix = self.certificate_san_uri_prefix
        if (not 8 <= len(prefix) <= 200 or not prefix.startswith(('urn:', 'https://'))
                or not prefix.endswith((':', '/')) or any(ord(char) <= 32 for char in prefix)):
            raise ValueError('certificate_uri_prefix_invalid')
        if type(self.client_validity_days) is not int or not 1 <= self.client_validity_days <= 730:
            raise ValueError('client_validity_invalid')
        launcher = (self.windows_launcher_file, self.windows_launcher_sha256)
        if launcher != (None, None):
            if (self.windows_launcher_file is None
                    or self.windows_launcher_sha256 is None
                    or not self.windows_launcher_file.is_absolute()
                    or not re.fullmatch(r'[0-9a-f]{64}', self.windows_launcher_sha256)):
                raise ValueError('windows_launcher_invalid')

    @classmethod
    def load(cls, path: Path) -> 'IssuerSettings':
        data = read_private_json(path)
        path_fields = {
            'activity_data_root',
            'ledger_root',
            'production_socket',
            'issuer_certificate_file',
            'issuer_private_key_file',
            'issuer_private_key_password_file',
            'issuer_chain_file',
            'windows_launcher_file',
        }
        return cls(**{name: Path(value) if name in path_fields and value is not None else value
                      for name, value in data.items()})
