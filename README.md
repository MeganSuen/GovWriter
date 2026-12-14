# GovWriter

**English** · [简体中文](README.zh-CN.md)

<img src="app/static/govwriter-wordmark.png" width="190" alt="GovWriter wordmark">

## Overview

A LangGraph-powered writing agent for China's public-sector institutions — 体制内写作智能体.

GovWriter serves Party and government bodies, public institutions, and state-owned enterprises. Its agent workflow applies institutional writing know-how to match wording to the speaker’s authority, verify protocol and forms of address, exercise professional judgment about business claims, and tie material assertions to their evidence.

[45 institutional writing rules](rules/RULER.zh-CN.md) · [Agent workflow](#agent-workflow--architecture) · [Quick start](#quick-start)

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

```mermaid
flowchart LR
    I["Preparation brief, attachments, and scoped knowledge"] --> P["Prepare · Verify facts"]
    P -->|Necessary fact missing| Q["Clarify and resume"]
    Q -. Supplement .-> I
    P --> S["Select · Freeze the evidence manifest"]
    S --> W["Write · Persist the draft and model response"]
    W --> D["Deliver · Save an immutable version"]
    D --> V["View, copy clean text, or export DOCX"]
```

- **LangGraph runtime.** The ordinary-news workflow uses Prepare, Select, Write, and Deliver. It stores the evidence manifest and saved model responses so work can resume from an accepted stage. A separate, durable graph checkpoint and SQLite business transactions support recovery and immutable manuscript versions. [Workflow](app/workflows/news.py) · [Evidence decisions](app/workflows/news_evidence.py) · [Transactional storage](app/core/store.py)
- **Rules and mature modules.** The Ruler, writing guide, ordinary-news rules, and delivery criteria encode institutional stance, speaking authority, evidentiary boundaries, and delivery conventions. The archived modules independently provide roster and form-of-address projection, fact inheritance, targeted revision, client certificate enrollment, and editable Word generation. [45 writing rules](rules/RULER.zh-CN.md) · [Writing guide](rules/ordinary-news/writing_guide.json) · [Ordinary-news rule](rules/ordinary-news/product_rule_govwriter_news.json) · [Delivery criteria](rules/ordinary-news/delivery_gate.json) · [Archived modules](govwriter_legacy/README.md)
- **Preview and identity.** The high-fidelity manuscript workspace runs original components with isolated example data. The writing runtime uses a local token and a scoped certificate record. The separate mTLS reference adapter extracts identity from a verified private ingress. [Workspace preview](ui-preview/) · [Certificate identity adapter](examples/mtls/README.md)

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
"$demo/venv/bin/python" -m app --data "$demo/data" serve
```

Sign in at `http://localhost:8765` with the local token in `"$demo/data/local.token"`. Live-model drafting requires a released rule and knowledge pack and an approved provider contract. The current runtime admits new live jobs through 23:59 on December 31, 2026, Shanghai time. [Knowledge configuration](docs/knowledge.md) · [Optional certificate dependency and setup](examples/mtls/README.md)

### Tests and current status

Run the runtime and manuscript checks from the repository root with the environment created above. The legacy checks use the optional certificate dependency.

```sh
"$demo/venv/bin/python" -B -m pytest tests/test_news_evidence.py tests/test_news_lifecycle.py
"$demo/venv/bin/python" -m pip install -r examples/mtls/requirements.txt
"$demo/venv/bin/python" -B -m pytest tests/legacy
(cd ui-preview && node --test tests/*.test.cjs)
```

The ordinary-news workflow has controlled regression coverage. The workspace preview and archived modules run independently. Live-model drafting and slide generation remain in development.
