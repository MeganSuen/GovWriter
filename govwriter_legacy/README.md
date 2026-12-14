# Archived manuscript modules

These modules preserve the independent deterministic parts of the original manuscript backend. The LangGraph runtime and the standalone browser preview use separate entry points.

| Module | Entry point |
| --- | --- |
| Editable Word | `python -m govwriter_legacy SOURCE.txt OUTPUT.docx` calls `runtime.host_docx.render_host_docx` with the clean manuscript. It does not overwrite an existing output. The publisher can supply the requested Chinese fonts locally. |
| Protocol and forms of address | `runtime.host_facts.project_host_facts` separates roster, speech and ceremony records and projects the opening, long and short address forms. `runtime.person_registry.PersonRegistry` accepts an owner-controlled, digest-pinned register. `runtime.host_output_projection` and `runtime.host_address_review` apply and check bounded manuscript projections. |
| Fact inheritance and local revision | `runtime.host_revision.resolve_revision_fact_state` binds the accepted change to a user message or an exact attachment passage, preserving earlier facts. `runtime.host_revision_patch` restricts a replacement to the selected hash-bound original passage. The caller retains the selected historical draft and supplies current facts independently. |
| Enrollment and identity | `enrollment.ledger.EnrollmentLedger` registers subjects, stores scoped enrollment records and reserves a device claim. `enrollment.service.issue_enrolled_device` verifies device proof before reservation and persists the signed certificate. `enrollment.offline_ca` and `enrollment.issuer` keep CA key material separate from the repo. The existing [mTLS ingress adapter](../examples/mtls/README.md) resolves the verified client certificate. A consuming service supplies canonical revocation and resource checks. |

The browser management screen is an offline preview. The enrollment library does not start a service or issue credentials when the UI is opened. Run the targeted tests with generated certificates and a temporary registry:

```sh
python -m pip install -r requirements.lock -r examples/mtls/requirements.txt
python -B -m pytest tests/legacy
```

Sample text and editable Word deliverables are in [the product tour](../docs/showcase.md). This repository contains no private register, certificate, private key, enrollment token, or issuer configuration.
