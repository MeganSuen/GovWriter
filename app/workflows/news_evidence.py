"""Private evidence decisions for the ordinary-news graph."""

from ..core.store import Conflict


from ..core.materials import event_source


ACTUAL_UPLOADS = {"record", "correction", "other"}


def _nonblank(value):
    if not isinstance(value, str) or not value.strip():
        raise ValueError("Expected nonblank fact text.")
    return value.strip()


def _citation(item, sources):
    ref, quote = _nonblank(item["ref"]), _nonblank(item["quote"])
    source = sources.get(ref)
    if not source or not event_source(source) or quote not in source["text"]:
        raise ValueError("Fact citation does not match an enrolled event passage.")
    return {"ref": ref, "quote": quote}


def _observation(item, sources):
    citation = _citation(item, sources)
    value, status = _nonblank(item["value"]), item["status"]
    if status not in {"actual", "planned"} or value not in citation["quote"]:
        raise ValueError("The value or status is unsupported by its quoted passage.")
    # An agenda or a speech draft cannot attest that the planned action happened.
    source = sources[citation["ref"]]
    if source["kind"] == "upload" and source["purpose"] not in ACTUAL_UPLOADS:
        status = "planned"
    return {**citation, "value": value, "status": status}


def _frame(observation):
    quote, value = observation["quote"], observation["value"]
    if quote.count(value) != 1:
        return None
    left, right = quote.split(value, 1)
    # The unchanged part must contain an actual identifying field or context.
    if not any(c.isalnum() for c in left + right):
        return None
    return left, right


def _replacement(item, identity, observations, sources):
    left = [v for v in observations if v["ref"] == item["before"] and v["status"] == "actual"]
    right = [v for v in observations if v["ref"] == item["after"] and v["status"] == "actual"]
    if len(left) != 1 or len(right) != 1:
        return None
    before, after = left[0], right[0]
    row = sources[after["ref"]]
    authorized = row.get("purpose") == "correction" or (
        row["kind"] == "answer" and identity == row.get("question_fact")
    )
    frame = _frame(before)
    if not authorized or before["value"] == after["value"] or not frame or frame != _frame(after):
        return None
    if any(not any(value in part for part in frame) for value in identity.values()):
        return None
    return {"before": before, "after": after, "source_name": row.get("name", row["kind"]),
            "target": "title" if item.get("target") == "title" else "body"}


def decide_preparation(data, sources, supplement=None):
    """Resolve one disposition per fact and attach its actual support and limits."""
    by_ref = {row["ref"]: row for row in sources}
    selected = data["selected"]
    if not isinstance(selected, list) or any(ref not in by_ref for ref in selected):
        raise ValueError("Selection must refer to available sources.")
    facts, obligations = data["facts"], data["required"]
    if not isinstance(facts, list) or not isinstance(obligations, list):
        raise ValueError("Expected facts and explicit writing obligations.")
    if not facts and any(row["kind"] == "upload" and event_source(row) for row in sources):
        raise ValueError("An empty fact assessment does not account for the event materials.")
    grouped = {}
    for row in facts:
        key = tuple(_nonblank(row[k]) for k in ("subject", "matter", "scope"))
        grouped.setdefault(key, []).append(row)
    required = {}
    for obligation in obligations:
        key = tuple(_nonblank(obligation[k]) for k in ("subject", "matter", "scope"))
        cited = _citation(obligation, by_ref)
        if by_ref[cited["ref"]]["kind"] not in {"form", "answer"} or key not in grouped or key in required:
            raise ValueError("A required claim must identify its task wording and evaluated fact.")
        required[key] = {**cited, "impact": _nonblank(obligation["impact"])}

    decisions, questions, corrections, rejected = [], [], [], []
    for key, rows in grouped.items():
        identity = dict(zip(("subject", "matter", "scope"), key))
        observations = []
        for row in rows:
            for item in row["observations"]:
                try:
                    observation = _observation(item, by_ref)
                except ValueError as exc:
                    rejected.append({"fact": identity, "claim": item, "reason": str(exc)})
                else:
                    if observation not in observations:
                        observations.append(observation)
        actual = [v for v in observations if v["status"] == "actual"]
        planned = [v for v in observations if v["status"] == "planned"]
        offered = [v for row in rows for v in row.get("replacements", [])]
        replacements = []
        for item in offered:
            replacement = _replacement(item, identity, observations, by_ref)
            if replacement:
                if replacement not in replacements:
                    replacements.append(replacement)
            else:
                rejected.append({"fact": identity, "claim": item,
                                 "reason": "No exact authorized replacement for the same fact."})
        if len(replacements) == 1:
            correction = replacements[0]
            remaining = [v for v in actual if v["value"] != correction["before"]["value"]]
            if len({v["value"] for v in remaining}) == 1:
                actual = remaining
                corrections.append({"fact": identity, **correction})

        possible = actual or planned
        values = {v["value"] for v in possible}
        limits = list(dict.fromkeys(_nonblank(row["limit"]) for row in rows if row.get("limit")))
        counter = [_citation(item, by_ref) for row in rows for item in row.get("counter", [])]
        if len(values) == 1 and (actual or key not in required):
            disposition = "adopt" if actual else "plan_only"
            adopted = possible
        elif key in required:
            disposition, adopted = "ask", []
            proposed = [_nonblank(row["question"]) for row in rows if row.get("question")]
            if not proposed or (not observations and any(row["observations"] for row in rows)):
                raise ValueError("The reply did not establish a genuine missing or conflicting required fact.")
            questions.append({"fact": identity, "question": proposed[0]})
        else:
            disposition, adopted = "omit", []
        # Carry losing observations as counterevidence, including plan versus actual.
        counter.extend(v for v in observations if v not in adopted)
        decisions.append({**identity, "disposition": disposition, "support": adopted,
                          "counter": counter, "limits": limits, "requirement": required.get(key)})
    carried = []
    if supplement and not supplement["pack_changed"]:
        changed = [by_ref[ref] for ref in supplement["changed_evidence"]]
        linked = len(changed) == 1 and changed[0].get("question_fact")
        retained = {tuple(_nonblank(item[k]) for k in ("subject", "matter", "scope"))
                    for item in data.get("retained", [])}
        for earlier in supplement["prior_assessments_for_recheck"]:
            key = tuple(earlier[k] for k in ("subject", "matter", "scope"))
            identity = dict(zip(("subject", "matter", "scope"), key))
            if key in grouped or earlier["disposition"] not in {"adopt", "plan_only"}:
                continue
            if changed and (not linked or linked == identity or key not in retained):
                raise ValueError("A previous finding affected by new material was not re-evaluated.")
            citations = [*earlier["support"], *earlier["counter"]]
            if all(by_ref.get(c["ref"]) and c["quote"] in by_ref[c["ref"]]["text"] for c in citations):
                decisions.append(earlier)
                carried.append(identity)
    return {"facts": decisions, "questions": questions, "selected": list(dict.fromkeys(selected)),
            "corrections": corrections, "rejected": rejected, "carried": carried}


def question_text(plan):
    return [row["question"] for row in plan["questions"]]


def restore_selection(store, run_id, ready, manifest, *, adopting_saved=False):
    """Restore enrolled event evidence independently of the model's selections."""
    frozen = store.read(manifest["payload"])["selected"]
    present = {row["ref"]: row for row in frozen}
    run = store.run(run_id)
    with store.connect() as db:
        enrolled = {r["ref"]: r for r in store.enrolled_sources(db, run) if event_source(r)}
    sources = {row["ref"]: row for row in ready["sources"]}
    sources.update(enrolled)
    if len(present) != len(frozen) or any(sources.get(ref) != row for ref, row in present.items()):
        raise Conflict("The frozen selection changed an enrolled source.")
    missing = [row for ref, row in enrolled.items() if ref not in present]
    if not missing:
        return manifest, frozen, []
    if manifest["ordinal"] != 1:
        if adopting_saved:
            return manifest, frozen, missing
        raise Conflict("The single immutable selection successor is already in use.")
    selected = [*frozen, *missing]
    successor = store.manifest(run_id, selected, prior=manifest["id"], missing=[r["ref"] for r in missing])
    return successor, store.read(successor["payload"])["selected"], []


def exact_patch(article, corrections):
    """Apply disjoint, uniquely located changes while retaining the producer's draft."""
    text = [article["title"], *article["paragraphs"]]
    proposed, rejected = [], []
    for change in corrections:
        old, new = change["before"], change["after"]
        if change["target"] == "title":
            matches = [(0, 0)] if text[0] == old["value"] else []
        else:
            quote = old["quote"]
            matches = [(i, p.index(quote) + quote.index(old["value"]))
                       for i, p in enumerate(text[1:], 1) if p.count(quote) == 1]
            if sum(p.count(quote) for p in text[1:]) != 1:
                matches = []
        if len(matches) != 1:
            rejected.append({"change": change, "reason": "Exact old context was absent or ambiguous."})
            continue
        index, start = matches[0]
        proposed.append((index, start, start + len(old["value"]), change))

    output, accepted = list(text), []
    for index, start, end, change in sorted(proposed, key=lambda entry: (entry[0], -entry[1])):
        if sum(i == index and a < end and start < b for i, a, b, _ in proposed) != 1:
            rejected.append({"change": change, "reason": "Two proposals overlapped the same draft interval."})
            continue
        current = output[index]
        updated = current[:start] + change["after"]["value"] + current[end:]
        output[index] = updated
        accepted.append({**change, "position": "title" if index == 0 else index,
                         "interval": [start, end], "before_paragraph": current, "after_paragraph": updated})
    return {"title": output[0], "paragraphs": output[1:]}, accepted, rejected
