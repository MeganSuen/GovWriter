# GovWriter

**English** · [简体中文](README.zh-CN.md)

<img src="app/static/govwriter-wordmark.png" width="190" alt="GovWriter wordmark">

A LangGraph-powered writing agent for China's public-sector institutions — 体制内写作智能体.

GovWriter is built for formal manuscripts in China’s Party and government bodies, public institutions, and state-owned enterprises. It brings institutional writing know-how into the agent’s decisions about speaker authority, protocol, evidence, revision, and delivery. The workspace carries those distinctions from the activity record to a manuscript that an editor can inspect and use.

![Manuscript workspace with activity sidebar, correction message, host-script version, and bookmarks](docs/images/manuscript-workspace.png)

*Original high-fidelity workspace, rendered locally with a fictional technology-finance case. The correction message uses an updated guest title and the event’s confirmed form of address.*

[Product tour](docs/showcase.md) · [Editable Word sample](ui-preview/public/demo/host-v2.docx) · [45 writing rules](rules/RULER.zh-CN.md) · [Quick start](#quick-start)

## A workspace for formal manuscripts

- **Build the brief from the activity.** The activity form keeps the agenda, speaking material, minutes, and writing controls distinct. The preparation cards ask for the host’s identity, the speech’s duration or comparable example, and the news draft’s length and editorial-series choice. A ceremony script and a news report need different instructions. [Activity form](ui-preview/components/miaobi/activity-form.tsx) · [Preparation cards](ui-preview/components/miaobi/workspace.tsx)
- **Review a correction in context.** Version bookmarks locate the first and revised drafts. Difference underlines and honorific highlights have separate meanings. Select a passage to trace it to the agenda or the meeting team’s correction, and quote it into the conversation. The original draft remains available for comparison. [Manuscript panel](ui-preview/components/miaobi/host-draft-panel.tsx) · [Version bookmarks](ui-preview/components/miaobi/host-version-bookmarks.tsx)
- **Hand over a clean manuscript.** The archived Word formatter generates editable paragraphs with Chinese typeface settings, A4 margins, fixed line spacing, first-line indentation, and a live page-number field. The downloadable sample is generated from the same clean text shown in the workspace. [Word formatter](govwriter_legacy/runtime/host_docx.py) · [Rendered Word page](docs/images/word-host-v2.png)
- **Review access and scope.** The original certificate screen illustrates registration and status. The independent enrollment code registers a device claim, verifies proof of possession, issues an X.509 client certificate, and preserves a stable binding across retries. [Certificate management](ui-preview/app/whitelist-management/page.tsx) · [Enrollment service](govwriter_legacy/enrollment/service.py)

## Institutional writing know-how

| Judgment | How it is represented |
| --- | --- |
| Institutional stance | Separate a courteous handover from a statement made on behalf of the institution. A host can introduce the next item and thank a speaker while leaving policy statements and business commitments to the authorized speaker. |
| Protocol and forms of address | Confirm attendance independently of speaking assignments. Use the full institution, position and name on introduction, then use a suitable spoken form during handovers. Preserve the source order of Party and administrative positions where relevant. |
| Plans, remarks and outcomes | An agenda establishes intended activity. A prepared speech establishes what was prepared. A meeting record establishes attendance and events. The example’s financing discussion remains a consultation, with approval, contracting and disbursement treated as separate states. |
| Fact inheritance | A historical draft supplies language and structure. A later supported correction carries its own source. The revision code preserves inherited facts and can bind a limited text replacement to its original passage by hash. |
| Different document types | The host script serves the room and agenda. The speech stays within the speaker’s remit. Ordinary news explains the event and the concrete work performed, using evidence from the event record. |

Read the [45-rule ruler](rules/RULER.zh-CN.md), the [writing guide](rules/ordinary-news/writing_guide.json), the [ordinary-news rule](rules/ordinary-news/product_rule_govwriter_news.json), and the [delivery rule](rules/ordinary-news/delivery_gate.json).

## How the engineering fits together

```mermaid
flowchart LR
    I[Form, attachments and scoped knowledge] --> P[Prepare and verify evidence]
    P -->|Necessary fact missing| Q[Clarify and resume]
    Q -. Supplement .-> I
    P --> S[Select and freeze an evidence manifest]
    S --> W[Write and persist the draft]
    W --> D[Deliver an immutable version]
    D --> V[Page, text copy and DOCX]
```

The [ordinary-news LangGraph runtime](app/workflows/news.py) combines a durable business journal, a separate SQLite checkpointer, and saved model responses so a run can recover without repeating accepted work. [Evidence decisions](app/workflows/news_evidence.py) and [the delivery store](app/core/store.py) keep excerpts, revisions, and export tied to the recorded version. The [knowledge contract](docs/knowledge.md) checks the manifest digest and uses scope-limited retrieval from separately published filesystem packages.

The [manuscript workspace](ui-preview/) runs the original high-fidelity components against an isolated example. Its versions are editorial samples. The [archived manuscript modules](govwriter_legacy/README.md) run independently and expose the formatter, roster and address projection, fact inheritance, scoped text revision, and certificate enrollment.

## Quick start

### Manuscript workspace

Requires Node.js 24 and pnpm 10. Open `localhost:3000`, then use the active manuscript’s type picker to inspect the three preparation cards. Open the activity title to see the agenda, writing controls and reference materials.

```sh
cd ui-preview
pnpm install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 pnpm build
NEXT_TELEMETRY_DISABLED=1 pnpm start
```

### Ordinary-news runtime and editable Word

From the repository root on macOS or Linux with Python 3.12:

```sh
demo="$(mktemp -d)"
python3.12 -m venv "$demo/venv"
"$demo/venv/bin/python" -m pip install -r requirements.lock
"$demo/venv/bin/python" -m govwriter_legacy ui-preview/public/demo/host-v2.txt "$demo/host.docx"
mkdir "$demo/data"
"$demo/venv/bin/python" -m app --data "$demo/data" issue --output "$demo/data/local.token"
"$demo/venv/bin/python" -m app --data "$demo/data" serve
```

The FastAPI workspace is at `localhost:8765`. Sign in with the token in `"$demo/data/local.token"`. Live drafting requires a released rule and knowledge pack and a separately approved provider contract. The current trial accepts new live runs until 23:59 on December 31, 2026, Shanghai time. See the [independent module checks](govwriter_legacy/README.md) and the [mTLS reference adapter](examples/mtls/README.md) for the optional certificate dependency and scope.

The ordinary-news workflow has 34 previously validated controlled regressions. The three-form workspace is an independent preview and the archived modules have focused local tests. Live-model drafting remains in development.
