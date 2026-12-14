# Client certificate identity adapter

This standalone Python module extracts an application certificate identity and a session-binding fingerprint from a request received through a private mTLS ingress. The ingress verifies the client chain and overwrites both adapter headers. The backend relies on that verified private hop and accepts the headers only from it.

Install the optional dependency with `python -m pip install -r examples/mtls/requirements.txt`. The [adapter](authenticator.py) accepts a settings object with `environment="production"`, `dev_auth_enabled=False`, and the deployment’s `certificate_san_uri_prefix`. It reads the mutually authenticated proxy’s verification indicator and URL-encoded certificate headers, validates certificate time bounds and the single matching URI SAN, and returns the certificate ID and SHA-256 fingerprint. Chain validation belongs to the ingress. Issuance, revocation and resource authorization belong to the consuming service.

The separate FastAPI writing workspace uses a local token and a scoped certificate record. Its [storage layer](../../app/core/store.py) checks record status, ownership and domain scope before loading knowledge or delivering manuscripts. Issuer tooling, client installers and ingress config are deployment concerns.
