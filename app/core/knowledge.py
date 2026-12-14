"""Read published knowledge through scope-checked, immutable release references."""

import json
import math
import re
from collections import Counter
from pathlib import Path

from .store import sha, Unavailable

BANK = "shanghai-tech-bank"
POLITICS = "politics-policy"
SHARED_FILES = ("handbook/01.md", "handbook/14.md")


def approved_release(final: Path, expected_id: str) -> dict:
    final = final.absolute()
    if final.resolve(strict=True) != final:
        raise ValueError("The authorized FINAL path must be direct.")
    pointer = json.loads((final / "CURRENT.json").read_bytes())
    catalog, = json.loads((final / "KNOWLEDGE_CATALOG.json").read_bytes())["packages"]
    path = final / pointer["manifest"]
    if path != final / "releases" / pointer["knowledge_version"] / "manifest.json":
        raise ValueError("Unexpected external release manifest path.")
    if not path.is_relative_to(final) or path.resolve(strict=True) != path:
        raise ValueError("Invalid external release path.")
    content = path.read_bytes()
    manifest = json.loads(content)
    if (
        manifest["package_id"] != expected_id or catalog["package_id"] != expected_id
        or sha(content) != pointer["manifest_sha256"] or sha(content) != catalog["manifest_sha256"]
        or manifest["knowledge_version"] != pointer["knowledge_version"]
        or manifest["schema_version"] != pointer["schema_version"]
        or manifest["publication_status"] != "approved_for_scope"
        or manifest["consume_scope"] != "owner_authorized_local_projects_read_only"
    ):
        raise ValueError("The external knowledge identity or license is unavailable.")
    return {
        "package_id": expected_id, "release": str(path.parent), "manifest_sha256": sha(content),
        "version": manifest["knowledge_version"], "schema": manifest["schema_version"],
        "source_cutoff": manifest["source_cutoff"],
    }


def _released_bytes(pin, relative):
    root = Path(pin["release"])
    manifest_path = root / "manifest.json"
    if manifest_path.resolve(strict=True) != manifest_path:
        raise Unavailable("External manifest path changed.")
    data = manifest_path.read_bytes()
    if sha(data) != pin["manifest_sha256"]:
        raise Unavailable("The pinned external manifest changed.")
    manifest = json.loads(data)
    item = next((r for r in manifest["files"] if r["path"] == relative), None)
    path = root / relative
    if not item or not path.is_relative_to(root) or path.resolve(strict=True) != path:
        raise Unavailable("Content is outside the approved release.")
    body = path.read_bytes()
    if len(body) != item["bytes"] or sha(body) != item["sha256"]:
        raise Unavailable("Pinned knowledge content changed.")
    return body


def _terms(value):
    tokens = set()
    for word in re.findall(r"[a-z0-9_-]+|[\u3400-\u9fff]+", value.casefold()):
        if word.isascii() or len(word) == 1:
            tokens.add(word)
        else:
            tokens.update(word[i:i + 2] for i in range(len(word) - 1))
    return tokens


def _shared_chunks(pin):
    for path in SHARED_FILES:
        text = _released_bytes(pin, path).decode()
        matches = list(re.finditer(r"^#{1,6} .+$", text, re.M))
        for i, start in enumerate(matches):
            end = matches[i + 1].start() if i + 1 < len(matches) else len(text)
            anchor = f"{path}#L{text.count(chr(10), 0, start.start()) + 1}"
            yield {"id": anchor, "entity_id": anchor, "title": start.group().lstrip("# "),
                   "text": text[start.end():end].strip(), "source_ids": [], "refs": [anchor]}


def _chunks(pin, slot):
    if slot == "kb_business":
        return list(_shared_chunks(pin))
    return json.loads(_released_bytes(pin, "retrieval/chunks.json"))


def retrieve(assets, query, *, limit=12):
    query_terms = _terms(query)
    candidates = []
    frequency = Counter()
    for slot, pin in assets.items():
        if not slot.startswith(("kb_business", "kb_politics")):
            continue
        for chunk in _chunks(pin, slot):
            title, body = _terms(chunk["title"]), _terms(chunk["text"])
            frequency.update(query_terms & (title | body))
            candidates.append((slot, pin, chunk, title, body))
    ranked = []
    for slot, pin, chunk, title, body in candidates:
        score = sum(math.log1p(len(candidates) / frequency[t]) * 4 for t in query_terms & title)
        score += sum(math.log1p(len(candidates) / frequency[t]) for t in query_terms & body) / (1 + len(body) / 140)
        if score:
            ranked.append({
                "ref": f"{pin['package_id']}:{chunk['id']}", "kind": "knowledge", "slot": slot,
                "title": chunk["title"], "text": chunk["text"], "score": round(score, 6),
                "source_ids": chunk["source_ids"], "anchors": chunk["refs"],
                "identity": {k: pin[k] for k in ("package_id", "version", "manifest_sha256", "source_cutoff")},
            })
    return sorted(ranked, key=lambda row: (-row["score"], row["ref"]))[:limit]
