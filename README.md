# GovWriter

**English** · [简体中文](README.zh-CN.md)

<img src="app/static/govwriter-wordmark.png" width="220" alt="GovWriter wordmark">

[Overview](#overview) · [Product Preview](#product-preview) · [Institutional Writing Know-how](#institutional-writing-know-how) · [System Architecture](#system-architecture) · [Quick Start](#quick-start) · [Security & Knowledge Integration](#security--knowledge-integration) · [Project Status](#project-status)

## Overview

A LangGraph-powered writing agent for China's public-sector institutions — 体制内写作智能体.

GovWriter is built for formal writing by China’s Party and government bodies, public institutions, and state-owned enterprises. Its agent workflow uses institutional writing know-how to check who can speak for an institution, determine which claims the sources support, choose a fitting register, and preserve verified facts during revision.

The working graph takes ordinary news assignments from form and attachment intake to a traceable evidence manifest, a saved manuscript, and editable Word delivery. The writing rules also cover event scripts and speeches.

## Product Preview

![High-fidelity event-script workspace](docs/images/manuscript-workspace.png)

*High-fidelity design preview. The event-script workspace uses a fictional case.*

| Ordinary news intake | Manuscript review |
| --- | --- |
| [![FastAPI form with two uploaded materials](docs/images/news-intake.png)](docs/images/news-intake.png) | [![Version comparison, honorific annotations, and source popover](docs/images/manuscript-review.png)](docs/images/manuscript-review.png) |
| *Running FastAPI workspace with a filled assignment and two uploaded materials.* | *Design preview with version differences, honorific annotations, and a source popover.* |

## Institutional Writing Know-how

| Editorial judgment | How GovWriter applies it |
| --- | --- |
| Institutional stance and register | Match the voice to the commissioning institution, the speaker’s role, the audience, and the occasion. Keep ceremonial language and follow-up intentions within the speaker’s authority. |
| Protocol and titles | Use verified attendance, institutional rank, and agenda order. Keep names, titles, and forms of address consistent with each person’s role. |
| Plans and actual results | Distinguish a scheduled appearance from confirmed attendance and a prepared speech from remarks actually delivered. Use the event record for claims about what happened. |
| Banking judgment | Show what the institution did, such as mapping an enterprise’s order cash flow. Keep a consultation, credit approval, contract signature, and disbursement distinct. The examples use fictional Shanghai Tech Bank materials. |
| Different document types | Ordinary news explains the event and the institution’s concrete service. Event scripts guide what happens on stage. Speeches match the speaker’s mandate, audience, and time at the lectern. |
| Evidence-backed corrections | Check the exact source passage, narrow unsupported claims, and ask only about gaps that affect the assignment. Keep the saved draft and apply supported edits at the specific location. |

Read the [45-rule writing ruler](rules/RULER.zh-CN.md) and the actual [writing guide](rules/ordinary-news/writing_guide.json), [ordinary-news rules](rules/ordinary-news/product_rule_govwriter_news.json), and [delivery rules](rules/ordinary-news/delivery_gate.json).

## System Architecture

```mermaid
flowchart LR
    A[FastAPI intake] --> P[Prepare]
    P -->|Necessary fact missing| Q[Clarification]
    Q -. Supplement starts a linked run .-> A
    P -->|Evidence accepted| S[Select]
    S --> W[Write]
    W --> D[Deliver]
    D --> V[Saved version]
    V --> B[Page, plain text, DOCX]
```

| LangGraph node | Responsibility |
| --- | --- |
| Prepare | Read the form and parsed attachments, retrieve scoped knowledge, and validate quotations. Ask a specific question when a necessary fact is missing. |
| Select | Freeze the selected passages and source references in an evidence manifest. |
| Write | Assemble the request from the approved rules and the frozen evidence, then save the complete draft. |
| Deliver | Apply uniquely located, evidence-backed corrections and atomically persist the response and immutable version. The page, plain-text copy, and DOCX use that version. |

The [workflow](app/workflows/news.py) records stage results in [business SQLite](app/core/store.py) and resumes from a separate SQLite checkpointer. [Evidence handling](app/workflows/news_evidence.py) and saved [provider responses](app/core/provider.py) support recovery within the same run.

## Quick Start

### FastAPI workspace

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

Open the loopback workspace at `localhost:8765` and enter the token from `"$demo/data/local.token"`. A fresh workspace starts with an empty history. Try the [fictional agenda and event record](tests/fixtures/order-workshop/) to exercise material intake. Live drafting requires a released rule and knowledge pack and a separately approved provider contract. The current trial accepts new live runs until 23:59 on December 31, 2026, Shanghai time.

### Standalone design preview

Requires Node.js 24 and pnpm 10. The preview runs independently on `localhost:3000` with example data and keeps edits in browser memory.

```sh
cd ui-preview
pnpm install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 pnpm build
NEXT_TELEMETRY_DISABLED=1 pnpm start
```

## Security & Knowledge Integration

- The local FastAPI workspace authenticates with a local token and checks record ownership and scope before access. The [mTLS identity adapter](examples/mtls/README.md) is a standalone reference for deployments behind a trusted ingress.
- SimBank KB and Politics Policy KB are separate filesystem packages. Point the adapter to each authorized `FINAL` root and its reviewed manifest digest. A run pins the released pack, and retrieval checks the caller’s shared and department scopes. The repository includes the [filesystem and configuration contract](docs/knowledge.md) and minimal synthetic material for tests.

## Project Status

The ordinary-news graph, local material intake, scoped retrieval, persistence, recovery, and same-version delivery are implemented. The 34 controlled regressions cover these mechanisms with deterministic responses. Real-model drafting remains in development. The event-script workspace is an independent high-fidelity design preview.
