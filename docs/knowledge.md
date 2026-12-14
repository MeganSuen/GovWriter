# Filesystem knowledge contract

The [adapter](../app/core/knowledge.py) reads two independently published filesystem packages. `shanghai-tech-bank` is the package identifier for SimBank KB. `politics-policy` is the package identifier for Politics Policy KB.

## Configure a local consumer

Use existing authorized, read-only package roots. Put `kb-roots.json` inside the workspace data directory selected by `--data`. The following template uses placeholder paths and digests.

```json
{
  "shanghai-tech-bank": {
    "final": "/path/to/simbank/FINAL",
    "manifest_sha256": "REVIEWED_SIMBANK_MANIFEST_SHA256"
  },
  "politics-policy": {
    "final": "/path/to/politics-policy/FINAL",
    "manifest_sha256": "REVIEWED_POLITICS_MANIFEST_SHA256"
  }
}
```

A root must be a direct absolute directory. Use the path without symlink aliases. For each package, the adapter checks these files.

| File | Required fields |
| --- | --- |
| `CURRENT.json` | `knowledge_version`, `schema_version`, `manifest` as `releases/<version>/manifest.json`, and `manifest_sha256`. |
| `KNOWLEDGE_CATALOG.json` | A `packages` array with one record containing `package_id` and `manifest_sha256`. |
| `releases/<version>/manifest.json` | `package_id`, `knowledge_version`, `schema_version`, `source_cutoff`, `publication_status` set to `approved_for_scope`, `consume_scope` set to `owner_authorized_local_projects_read_only`, and a `files` array with `path`, `bytes`, and `sha256` for each content file. |

The exact serialized manifest bytes must match the two entry files and the configured reviewed digest. These fields express the writer’s existing consumption contract. The package publisher determines whether a release may be consumed.

## Publish references to a rule pack

Use the local CLI with paths and decisions you control. Proposing a knowledge slot verifies the path and reviewed manifest from `kb-roots.json`. Proposing a rule slot saves its `text`, `provenance`, and, where supplied, the `duty_text` projections. The three ordinary-news reference assets are in [rules/ordinary-news](../rules/ordinary-news/).

| Slot | Required scope | Content read by the adapter |
| --- | --- | --- |
| `kb_business` | `institution_shared` | `handbook/01.md` and `handbook/14.md`, split at Markdown headings with line anchors. |
| `kb_business:dept_tech_finance` | `dept_tech_finance` | `retrieval/chunks.json` from the SimBank release. This slot is required for credentials with department scope. |
| `kb_politics` | `institution_shared` | `retrieval/chunks.json` from the Politics Policy release. |
| `writing_guide`, `product_rule:govwriter_news`, `delivery_gate` | `institution_shared` | Versioned rule JSON. |

A chunk has `id`, `title`, `text`, `source_ids` and `refs`. The adapter returns ranked excerpts with the package identity, source references and anchors.

```sh
python -m app --data "$data" propose kb_business "$simbank_final"
python -m app --data "$data" propose kb_politics "$politics_final"
python -m app --data "$data" propose writing_guide rules/ordinary-news/writing_guide.json
python -m app --data "$data" approve "$proposal_id" "$reviewed_content_sha256" --decision "$decision_ref"
python -m app --data "$data" release "$approved_proposal_id" [additional-approved-proposal-ids]
```

For the initial release, propose every shared slot and include the approved proposal IDs in one release command. Include the department slot if the pack will serve department-scoped credentials. Review and approve each proposed digest before release. Each Run pins the active pack version at admission. Retrieval rechecks the pinned manifest and content hashes before use. Changing an external `CURRENT.json` leaves existing runs attached to their original releases.

The [test fixture builder](../tests/fixture_kb.py) writes tiny, original release-shaped samples into temporary test directories. Running the regression suite requires only the repository and its pinned dependencies.
