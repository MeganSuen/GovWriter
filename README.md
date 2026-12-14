# GovWriter

**English** · [简体中文](README.zh-CN.md)

A LangGraph-powered writing agent for China's public-sector institutions (体制内写作). GovWriter turns event materials and institution-specific writing rules into Chinese news drafts with traceable evidence and a versioned Word handoff.

[Quick start](#quick-start) · [Workflow](#workflow) · [Writing methods](#writing-methods) · [Knowledge](#knowledge) · [UI preview](#ui-preview)

## Quick start

Run from the repository root with Python 3.12 on macOS or Linux.

```sh
demo="$(mktemp -d)"
python3.12 -m venv "$demo/venv"
"$demo/venv/bin/python" -m pip install -r requirements.lock
"$demo/venv/bin/python" -m pip check
LANGSMITH_TRACING=false LANGCHAIN_TRACING_V2=false \
  "$demo/venv/bin/python" -B -m pytest -p no:cacheprovider --basetemp="$demo/tests"
mkdir "$demo/data"
"$demo/venv/bin/python" -B -m app --data "$demo/data" issue --output "$demo/data/local.token"
"$demo/venv/bin/python" -B -m app --data "$demo/data" serve
```

Open [the local workspace](http://127.0.0.1:8765) and enter the token from `"$demo/data/local.token"`. The fresh workspace starts with an empty history. Live drafting requires a released rule and knowledge pack and a separately approved provider contract. The inherited trial admission window ends at 23:59 on December 31, 2026, Shanghai time.

The 34 regressions create a separate data root and two tiny synthetic knowledge releases. They use deterministic transports and cover the normal HTTP entry point, evidence precedence, clarification and resubmission, restart recovery, and delivery of the same version as page text, plain text, and editable DOCX. To follow one complete controlled run, select `test_legacy_answer_read_only_and_synthetic_source_projection`.

## Workflow

```mermaid
flowchart LR
    A[FastAPI intake] --> P[Prepare]
    P -->|Necessary fact missing| Q[Clarification]
    Q -. Supplement and linked run .-> A
    P -->|Evidence accepted| S[Select]
    S --> W[Write]
    W --> D[Deliver]
    D --> V[Saved version]
    V --> B[Page, plain text, DOCX]
```

| Node | Responsibility |
| --- | --- |
| Prepare | Parse form and attachment evidence, retrieve scoped knowledge, validate quotations, and distinguish plans from events on record. Ask a specific question when a necessary fact is missing. |
| Select | Freeze the approved passages and their references into an evidence manifest. Restore an omitted enrolled passage under the existing bounded recovery rule. |
| Write | Assemble the actual message from the effective evidence manifest and approved writing rules. Save the complete author draft before delivery. |
| Deliver | Apply uniquely located, evidence-backed corrections and atomically persist the final response and immutable version. |

The [LangGraph workflow](app/workflows/news.py) persists stage results in business SQLite and uses a separate SQLite checkpointer for resumption. [Source evidence](app/workflows/news_evidence.py) and saved provider responses support recovery on the same run. The [FastAPI workspace](app/app.py) serves every delivery format from the same saved version.

## Writing methods

- Ordinary news uses third-person reporting from the commissioning institution’s perspective. It connects the event to concrete services, preserves appropriate leadership order and titles, and keeps planned, approved, signed, and disbursed activities distinct.
- The guide and product rule use separate Prepare and Writer projections. They preserve editorial decisions on disclosure, use of examples, length, source-backed claims, and when to ask for clarification.
- The Chinese [writing ruler](rules/RULER.zh-CN.md) retains 45 rules covering ordinary news, event hosting, speeches, and cross-format review. The [ordinary-news rule assets](rules/ordinary-news/) supply the runnable news profile. Shanghai Tech Bank is the fictional institution used throughout the examples.

## Knowledge

SimBank KB and Politics Policy KB are separate filesystem packages. Configure their absolute `FINAL` roots and reviewed manifest digests in the workspace data directory. A released pack pins immutable releases, and admission pins a pack to the run. Shared and department scopes are checked before retrieval. The [knowledge adapter contract](docs/knowledge.md) documents the file layout and configuration.

## UI preview

The [standalone high-fidelity preview](ui-preview/) demonstrates the event-host manuscript panel with a fictional case. It includes version comparisons, honorific annotations, selection-based references, and plain-text copy. Edits stay in browser memory. Run it independently of the FastAPI workspace.

```sh
cd ui-preview
pnpm install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 pnpm build
NEXT_TELEMETRY_DISABLED=1 pnpm start
```

Open [the local preview](http://127.0.0.1:3000). It uses Node.js 24 and pnpm 10.

## Implementation status

| Area | Scope |
| --- | --- |
| Working implementation | Ordinary-news graph, local material intake, scoped retrieval, durable state and recovery, and same-version delivery. The local workspace uses token authentication with certificate-scoped records. |
| Controlled demonstration | The automated suite verifies the delivery path with simulated responses. The latest prewriting trial with a live model stopped at answer acceptance and produced no manuscript. |
| Design preview | The event-host panel demonstrates editorial interactions using local mock data. |
| Standalone reference | The [mTLS identity adapter](examples/mtls/) resolves a verified client certificate to an identity for a service behind a trusted ingress. |
| Roadmap | Validate ordinary-news drafting in a reviewed live run. The writing ruler covers host scripts and speeches alongside ordinary news. The runnable graph covers ordinary news. |
