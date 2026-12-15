<p align="center">
  <img src="docs/images/brand/govwriter-wordmark.en.png" width="34%" alt="GovWriter English wordmark">
  &nbsp;&nbsp;&nbsp;&nbsp;
  <img src="app/static/govwriter-wordmark.png" width="22%" alt="GovWriter Chinese wordmark">
</p>

<p align="center">
  <img src="docs/images/badges/python.svg" alt="Python 3.12">
  <img src="docs/images/badges/langgraph.svg" alt="LangGraph · Agent">
  <img src="docs/images/badges/fastapi.svg" alt="FastAPI · Backend">
  <img src="docs/images/badges/nextjs.svg" alt="Next.js · Frontend">
  <img src="docs/images/badges/sqlite.svg" alt="SQLite · Storage">
  <a href="LICENSE"><img src="docs/images/badges/apache-2.0.svg" alt="License: Apache-2.0"></a>
  <br>
  <img src="docs/images/badges/institutional-writing.en.svg" alt="Institutional Writing">
  <img src="docs/images/badges/domain-rules.en.svg" alt="45 Domain Rules">
</p>

<p align="center">
  <strong>English</strong> · <a href="README.zh-CN.md" lang="zh-CN">简体中文</a>
</p>

## Overview

A LangGraph-powered writing agent for China's public-sector institutions — 体制内写作智能体.

GovWriter serves Party and government bodies, public institutions, and state-owned enterprises. Its agent workflow applies institutional writing know-how to match wording to the speaker’s authority, verify protocol and forms of address, exercise professional judgment about business claims, and tie material assertions to their evidence.

**Design principles**

- Prioritize complete manuscript delivery and keep tasks resumable.
- Ask for essential clarification early to avoid unnecessary interruptions.
- Give each stage defined inputs, decisions, evidence, and handoffs.
- Keep workflow execution, knowledge governance, and audit evidence separate and traceable.

[Workflow at a glance](#workflow-at-a-glance) · [Workspace](#verified-access--writing-workspace) · [Protocol and identity](#protocol-and-identity-checks) · [Evidence-grounded revision](#versioned-review--evidence-grounded-revision) · [Domain knowledge](#institutional-role-registry--domain-knowledge) · [LangGraph architecture](#agent-workflow--architecture) · [Quick start](#quick-start)

## Workflow at a Glance

<p align="center">
  <img src="docs/images/workflow-architecture.en.png" width="1000" alt="GovWriter product architecture, including four LangGraph nodes, clarification and resumption, and engineering safeguards">
</p>

*The diagram shows the overall product design. The modules below describe the current implementation.*

## Verified Access & Writing Workspace

Certificate identity is part of the design for an internal writing workspace. Editors organize manuscripts, agendas, speeches, and meeting records under an activity. The product screens use a fictional technology-finance meeting, with simulated identity data for the access screen. [Certificate enrollment](govwriter_legacy/enrollment/service.py) · [mTLS identity adapter](examples/mtls/README.md)

<img src="docs/images/product/workspace-overview/verified-entry.png" width="860" alt="Certificate verification success screen">

*Verified identity is shown before entry to the workspace.*

<img src="docs/images/product/workspace-overview/workspace-welcome.png" width="860" alt="Internal writing workspace with an activity sidebar">

*The activity sidebar provides a shared starting point for manuscripts and source materials.*

## Agenda Intake & Writing Controls

An agenda upload starts the activity brief. The editor checks the parsed title, time, venue, attendees, and sequence against the source, and verifies speaking roles separately from attendance. [Activity form](ui-preview/components/miaobi/activity-form.tsx)

<img src="docs/images/product/preparation-cards/agenda-upload.png" width="740" alt="Agenda file upload and review of extracted details">

*The upload keeps the source agenda alongside the editable activity record.*

<img src="docs/images/product/preparation-cards/agenda-and-activity.png" width="740" alt="Activity title, time, venue and ordered agenda ready for review">

*Confirm who hosts, who speaks, and how each item follows the last.*

Set the register for the institution and occasion. Tone, Party-building register, technical depth, editorial approach, and whether the event is open or closed guide what the manuscript should emphasize and how far it can go.

<img src="docs/images/product/style-and-guidance/writing-controls.png" width="740" alt="Writing controls for tone, Party-building register, technical depth, editorial approach, and event type">

*The controls translate the occasion and institutional remit into a writing brief.*

## Document Types & Tailored Preparation

A **host script** starts with the host’s identity and the handovers in the agenda. An **address** starts with the speaker’s position, authority to speak for the institution, and speaking time. A **news report** starts with the actual attendees, proceedings, and documented outcomes, with length and editorial format set in its brief. [Preparation cards](ui-preview/components/miaobi/workspace.tsx)

<p align="center">
  <img src="docs/images/product/preparation-cards/multi-genre-brief.png" width="520" alt="Address preparation card showing the speaker’s role, name, speaking time and reference manuscript">
</p>

*The address brief puts the speaker’s full role and time limit up front.*

The presentation brief uses the finalized speech as its source and specifies a template, a slide count, whether to include an agenda slide, and how much text to put on each slide. Slide generation is still in development.

<p align="center">
  <img src="docs/images/product/preparation-cards/presentation-template.png" width="440" alt="Presentation design preview with finalized speech upload, slide count, agenda slide, template and text density">
</p>

*The presentation preparation card shows the design for turning a finalized address into slides.*

## Versioned Review & Evidence-Grounded Revision

Version bookmarks let editors return to the base draft, compare successive versions, and review a change in its original context. The revisions shown are editorial examples. [Version bookmarks](ui-preview/components/miaobi/host-version-bookmarks.tsx) · [Manuscript review panel](ui-preview/components/miaobi/host-draft-panel.tsx)

<img src="docs/images/product/review-and-evidence/versioned-manuscript-workspace.png" width="860" alt="Full manuscript workspace with draft, revision markings and bookmarks for seven example versions">

*The workspace keeps the draft, revision history, and pending checks in one view.*

### Protocol and Identity Checks

Check the institution, Party and administrative roles, and name against the meeting roster and any corrections. The opening uses the verified full form of address. A handover can use the appropriate short form. The editor sees a mark where a form of address still needs confirmation.

<img src="docs/images/product/review-and-evidence/guest-honorific-verification.png" width="840" alt="Guest’s highlighted form of address and supporting attendance record">

*The highlighted address can be checked against the meeting team’s confirmed roster.*

### Passage Evidence and Factual Boundaries

Select a passage to inspect the supporting agenda entry or supplied material for that draft version.

<img src="docs/images/product/review-and-evidence/selection-actions-and-sources.png" width="840" alt="Selected passage with its original agenda evidence">

*The evidence panel locates the agenda item behind the introduction.*

A routine transition can connect two agenda items. A claim about attendance, an approval, or a business outcome requires material that supports the claim.

<img src="docs/images/product/review-and-evidence/unsupported-claim-boundary.png" width="860" alt="Evidence panel classifying a selected sentence as a transition between agenda items">

*The selected line is identified as an agenda transition.*

The public-policy example connects a policy statement to an identified section of its original publication. It illustrates how a public citation is presented in the workspace. [State Council General Office guidance on the five priority areas of finance, Chinese Government Website](https://app.www.gov.cn/govdata/gov/202503/05/525163/article.html)

<img src="docs/images/product/review-and-evidence/online-policy-evidence.png" width="840" alt="Selected policy language linked to its original publication on the Chinese Government Website">

*The policy card identifies the publication and the relevant provision.*

### Passage-Specific Requests and Evidence-Grounded Edits

“Ask GovWriter” quotes the selected passage into the revision request so the editor can specify exactly what to verify or revise. For a financing discussion, the request can require separate treatment of consultation, application acceptance, approval, signing, and disbursement. The wording follows the stage documented in the meeting materials. [Evidence-bound revision](govwriter_legacy/runtime/host_revision.py)

<img src="docs/images/product/review-and-evidence/quote-to-revision.png" width="860" alt="Quoted manuscript passage with a revision request to distinguish financing consultation from approval and disbursement">

*The selected text anchors the request and keeps the factual instruction next to the wording it governs.*

## Clean Manuscripts & Formal Document Delivery

Editors resolve flagged wording before handoff. Review highlights and notes stay in the workspace. The export takes the saved version’s clean text and preserves its paragraph order. The archived Word formatter writes an editable A4 document with Chinese fonts, fixed 28-point line spacing, 32-point first-line indentation, and a page-number field. The DOCX link is a separately generated host-script sample. [Word formatter](govwriter_legacy/runtime/host_docx.py) · [Editable DOCX sample](ui-preview/public/demo/host-v2.docx)

<img src="docs/images/product/word-output/review-status-and-clean-word.png" width="560" alt="Pending editorial checks and the formal-document Word download control">

*The same draft panel exposes the remaining checks and the Word export.*

## Institutional Role Registry & Domain Knowledge

The role registry starts with key posts and records their current holders, Party roles, administrative or business roles, formal addresses, and short forms. Those records support speaker assignments, institutional stance, and protocol decisions. [Registry implementation](govwriter_legacy/runtime/person_registry.py)

<img src="docs/images/product/authority-and-roles/leadership-title-registry.png" width="860" alt="Sample role registry mapping key posts to current holders, formal forms of address and short forms">

*The registry illustration uses a fictional CSV excerpt.*

The two knowledge bases are maintained independently. GovWriter retrieves material by document type and task permissions and retains its source references. The counts below cover human-readable handbooks, topical directories, cases, and source materials in the respective releases. [Knowledge integration contract](docs/knowledge.md)

### Institutional Strategy & Business Policy

**23 knowledge materials, including 15 specialist handbook chapters**

- **Institutional positioning and business strategy** — The bank’s mandate, business priorities, allocation of responsibilities, cross-department coordination, and capability development.
- **Technology industry and company research** — Industry value chains, technology pathways, evaluation of technology companies, and due diligence by development stage.
- **Full-lifecycle services** — Proof of concept, seed and early-stage services, growth-stage financing, and access to capital markets at maturity.
- **Technology transfer and incubation** — Commercialization of university and research-institute work, prototype validation, incubator services, and commercialization milestones.
- **Technology finance products** — Technology credit and policy-backed enhancement, coordinated equity and debt tools, R&D and long-term capital expenditure, and intellectual property and data financing.
- **Industry and integrated financial services** — Industry and industrial-park programs, supply-chain finance, technology insurance, and integrated financial and non-financial services.
- **Client development and risk management** — Channel acquisition, batch screening, financing needs, pre-loan verification, post-loan follow-up, and review.
- **Policy references and cases** — Technology finance regulation, proof-of-concept policy, government-backed guarantees, intellectual-property and technology transactions, and representative cases and simulations.

### Party Building & Political Policy

**14 knowledge materials, including 9 thematic handbook chapters**

- **Major Party meetings and theory** — Communiqués, theoretical study, the hierarchy of documents, and policy development over time.
- **Party-building work** — Organizational responsibilities, education on sound assessment of official performance, and both concentrated and routine education.
- **Party building and business operations** — Coordination with institutional work, Party organization responsibilities, and Party building in state-owned enterprise governance and reform.
- **National economic strategy** — Central Economic Work Conference, five-year plans, government work reports, and annual priorities.
- **Financial policy priorities** — The five priority areas of finance, policy and implementation documents, and financial services for the real economy.
- **Science and technology strategy** — R&D and technology transfer, future industries, artificial intelligence, and the intelligent economy.
- **Shanghai strategy and policy** — Local plans, international finance and science and innovation centers, and priority industrial development.
- **Authoritative wording and attribution** — Verification of public policies, document and event timelines, authoritative excerpts, and the context in which to use them.

## Agent Workflow & Architecture

The three modules capture different parts of the same institutional writing product. Each can be run independently.

- [`app/`](app/) runs the Prepare, Select, Write, and Deliver nodes for ordinary news. A durable graph checkpoint and SQLite transactions preserve evidence manifests, model responses, and immutable versions. The runtime authenticates a local token against a scoped certificate record. [Workflow](app/workflows/news.py) · [Evidence decisions](app/workflows/news_evidence.py) · [Transactional storage](app/core/store.py)
- [`ui-preview/`](ui-preview/) runs the original high-fidelity manuscript workspace with isolated example data for preparation, evidence lookup, revision, and review.
- [`govwriter_legacy/`](govwriter_legacy/README.md) provides reusable modules for protocol and forms of address, fact inheritance, targeted revision, formal Word formatting, and certificate issuance. The separate [mTLS adapter](examples/mtls/README.md) reads client identity from a verified private ingress.

[45 writing rules](rules/RULER.zh-CN.md) · [Writing guide](rules/ordinary-news/writing_guide.json) · [Ordinary-news rule](rules/ordinary-news/product_rule_govwriter_news.json) · [Delivery criteria](rules/ordinary-news/delivery_gate.json) · [How the workflow applies the rules](docs/news-workflow.md)

**Example from the simulated order-fulfilment workshop.** The [agenda](tests/fixtures/order-workshop/AGENDA.md), [event record](tests/fixtures/order-workshop/ACTIVITY_RECORD.md), and [evidence regression](tests/test_news_evidence.py) show how source facts carry through to the writer's input. The table gives sample editorial wording.

| Source material | Editorial judgment | Sample wording |
| --- | --- | --- |
| The agenda schedules breakout discussions. The event record confirms 11 companies attended, four of which took part in breakouts. | Use the confirmed turnout and keep the four within the total of 11. | Eleven companies attended the workshop, including four that joined breakout discussions. |
| Two companies received tailored document checklists. The event record confirms no formal loan application intake, credit approval, contract signing, or disbursement. | Report the specific services provided and keep lending milestones distinct. | The branch demonstrated how to map cash flow against order milestones and provided two companies with tailored lists of supporting documents. |

## Quick Start

### Manuscript workspace

Use Node.js 24 and pnpm 10. Open `http://localhost:3000`, use the draft-type picker to browse the three manuscript preparation cards, and open the activity title to see the agenda, writing controls, and reference materials.

```sh
cd ui-preview
pnpm install --frozen-lockfile
NEXT_TELEMETRY_DISABLED=1 pnpm build
NEXT_TELEMETRY_DISABLED=1 pnpm start
```

### Ordinary-news runtime and editable Word

Use Python 3.12 on macOS or Linux. Run the following from the repository root.

```sh
demo="$(mktemp -d)"
python3.12 -m venv "$demo/venv"
"$demo/venv/bin/python" -m pip install -r requirements.lock
"$demo/venv/bin/python" -m govwriter_legacy ui-preview/public/demo/host-v2.txt "$demo/host.docx"
mkdir "$demo/data"
"$demo/venv/bin/python" -m app --data "$demo/data" issue --output "$demo/data/local.token"
```

Start the local service when ready to view the runtime.

```sh
"$demo/venv/bin/python" -m app --data "$demo/data" serve
```

Sign in at `http://localhost:8765` with the local token in `"$demo/data/local.token"`. Model dispatch requires a released rule and knowledge pack and an approved trial contract with both deadlines still in effect. [Trial configuration](docs/news-workflow.md#trial-window-and-offline-verification) · [Knowledge configuration](docs/knowledge.md) · [Optional certificate dependency and setup](examples/mtls/README.md)

### Tests and current status

For offline verification, run this command from the repository root with the Python environment created above. It exercises the LangGraph workflow, SQLite persistence, recovery, and delivery with a deterministic provider and temporary databases and knowledge fixtures. It runs without credentials, private knowledge bases, or a listening service.

```sh
"$demo/venv/bin/python" -B -m pytest tests/test_news_evidence.py tests/test_news_lifecycle.py
```

The legacy checks use the optional certificate dependency. Install the workspace dependencies above before running its tests.

```sh
"$demo/venv/bin/python" -m pip install -r examples/mtls/requirements.txt
"$demo/venv/bin/python" -B -m pytest tests/legacy
(cd ui-preview && node --test tests/*.test.cjs)
```

The ordinary-news workflow has controlled regression coverage. The workspace preview and archived modules run independently. Live-model drafting and slide generation remain in development.
