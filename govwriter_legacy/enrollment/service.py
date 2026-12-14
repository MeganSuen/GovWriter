"""Local registration-to-issuance transaction using the archived device proof contract."""

from hashlib import sha256

from .issuer import CertificateIssuer, proof_message, public_key_digest
from .ledger import EnrollmentError, EnrollmentLedger


def issue_enrolled_device(
    ledger: EnrollmentLedger,
    issuer: CertificateIssuer,
    *,
    token: str,
    request_id: str,
    platform: str,
    key_storage: str,
    device_key_der: bytes,
    device_signature: bytes,
    now: str,
) -> dict:
    """Validate the signed request, reserve the device binding and issue once."""
    key_digest = public_key_digest(device_key_der)
    payload = proof_message(token, request_id, key_digest)
    public_key = issuer.load_and_verify_public_key(device_key_der, device_signature, payload)
    row = ledger.reserve_claim(
        token=token,
        request_id=request_id,
        platform=platform,
        key_storage=key_storage,
        public_key_sha256=key_digest,
        proof_sha256=sha256(payload).hexdigest(),
        now=now,
    )
    if row["state"] == "issued":
        return row
    if row["state"] != "claiming":
        raise EnrollmentError("enrollment_blocked")
    leaf = issuer.issue(row, public_key)
    return ledger.mark_issued(
        row["enrollment_id"], leaf_pem=leaf, chain_pem=issuer.chain_pem, issued_at=now
    )
