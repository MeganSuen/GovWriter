"""Build tiny, original, temporary releases for adapter tests."""

import json

from app.core.knowledge import BANK
from app.core.store import sha


def synthetic_final(base, package_id):
    final = base / package_id / "FINAL"
    version = "0.0.1-test"
    release = final / "releases" / version

    def write(root, relative, value):
        body = value if isinstance(value, str) else json.dumps(value, ensure_ascii=False)
        data = body.encode()
        path = root / relative
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_bytes(data)
        return {"path": relative, "sha256": sha(data), "bytes": len(data)}

    bank = package_id == BANK
    chunk = {
        "id": "mock-order-terms" if bank else "mock-innovation-terms",
        "title": "订单与验收" if bank else "科技创新",
        "text": "按合同核对订单、验收和回款时间。" if bank else "模拟工作简报使用科技创新作主题。",
        "source_ids": ["synthetic-notice"],
        "refs": ["synthetic-notice#L1"],
    }
    files = [write(release, "retrieval/chunks.json", [chunk])]
    if bank:
        files.extend([
            write(release, "handbook/01.md", "# 企业现金流\n上海科技银行工作坊用模拟订单演示回款梳理。\n"),
            write(release, "handbook/14.md", "# 走访记录\n记录走访对象和企业提出的问题。\n"),
        ])
    identity = {"package_id": package_id, "knowledge_version": version, "schema_version": "1.0.0-test"}
    manifest = write(release, "manifest.json", {
        **identity,
        "publication_status": "approved_for_scope",
        "consume_scope": "owner_authorized_local_projects_read_only",
        "source_cutoff": "2000-01-01",
        "files": files,
    })
    pointer = {**identity, "manifest": f"releases/{version}/manifest.json", "manifest_sha256": manifest["sha256"]}
    write(final, "CURRENT.json", pointer)
    write(final, "KNOWLEDGE_CATALOG.json", {"packages": [pointer]})
    return final
