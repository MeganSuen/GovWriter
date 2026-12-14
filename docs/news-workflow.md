# Ordinary-news drafting and review

The [Ruler](../rules/RULER.zh-CN.md) is the reference for writing and editorial review. [NEWS-04](../rules/RULER.zh-CN.md#news-04-假标题半句及末段的局修与交付) applies to institutional delivery of an ordinary-news manuscript. The current trial [delivery contract](../rules/ordinary-news/delivery_gate.json) allows a complete draft to be saved and retrieved for human review. The reader, clean copy, and DOCX all draw from the same immutable version. Institutional approval and release for public use require a separate editorial decision.

| Responsibility | Current implementation |
|---|---|
| Runtime | Validates evidence references and quoted spans, projects supported facts, pins the evidence manifest, checks for a structurally complete response, and applies supported corrections at exact locations. It saves the resulting draft, its original response, and the correction lineage. [Evidence and corrections](../app/workflows/news_evidence.py) · [Workflow](../app/workflows/news.py) · [Version persistence](../app/core/store.py) |
| Prompts | The [writing guide](../rules/ordinary-news/writing_guide.json) and [product rule](../rules/ordinary-news/product_rule_govwriter_news.json) guide the model on institutional stance, the distinction between plans and actual events, financial wording, and appropriate emphasis. |
| Editorial review | Editors verify important claims, names and titles, disclosure authority, and the effect of any unresolved issue on the whole manuscript. The institution decides whether the reviewed version is fit for formal delivery and publication. |

## Trial window and offline verification

The server reads an approved model contract from `approved-model-trial.json` in its private data directory. The contract requires both `trial_not_after` for the approved trial cutoff and `valid_until` for call authorization, each as an ISO 8601 timestamp with a UTC offset. Dispatch stops at the earlier instant. When carrying forward an existing approval, record its original trial cutoff in `trial_not_after` and preserve the existing call deadline and bounds. The runtime refuses model dispatch if a deadline is missing, invalid, or reached. It also checks the approved item, pinned package and input scope, role, call count, fee, and time budgets through the [provider contract](../app/core/provider.py).

Run the [offline verification](../README.md#tests-and-current-status) with a deterministic provider and temporary SQLite and knowledge fixtures. It covers the actual LangGraph flow, recovery, and delivery without a model credential or network access. The suite exercises offline submission and delivery after the original calendar cutoff and verifies that expired or incomplete trial authorization blocks external dispatch.
