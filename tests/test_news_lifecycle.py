"""Mechanism checks only: synthetic transport data never counts as a writing trial."""

from datetime import datetime, timedelta, timezone
import io
import json
from pathlib import Path
import threading
import time

from docx import Document
from fastapi.testclient import TestClient
import httpx
from langgraph.checkpoint.sqlite import SqliteSaver
import pytest

from app.app import Worker, make_app
from app.core import provider as provider_module
from app.core import store as store_module
from app.core.knowledge import BANK, POLITICS, approved_release, retrieve
from app.core.materials import clean_text, parse_material
from app.workflows.news import News
from app.core.provider import Receipt
from app.core.store import Conflict, Denied, REQUIRED, OPTIONAL, Store, sha
from fixture_kb import synthetic_final


ARTICLE = {"title": "试验交流", "paragraphs": ["本场试验交流的活动名称为临时名称，材料表已送达。", "保留的第二段。"]}
PATCHED = {**ARTICLE, "paragraphs": ["本场试验交流的活动名称为正式名称，材料表已送达。", ARTICLE["paragraphs"][1]]}


class MechanicalTransport:
    def __init__(self, *, ask=False, finish=None, interrupt=None):
        self.ask = ask
        self.finish = finish
        self.interrupt = interrupt
        self.requests = []
        self.sent = []

    def request(self, duty, messages, _context):
        return {"duty": duty, "messages": messages}

    def stream(self, payload, visible):
        duty = payload["duty"]
        self.sent.append(duty)
        self.requests.append(payload)
        if duty == "prepare":
            incoming = json.loads(payload["messages"][1]["content"])
            uploads = [r for r in incoming["sources"] if r["kind"] == "upload"]
            facts, required = [], []
            if uploads:
                name = {"subject": "试验交流", "matter": "活动名称", "scope": "本场"}
                facts.append({
                    **name,
                    "observations": [
                        {"ref": row["ref"], "quote": row["text"], "value": value, "status": "actual"}
                        for row, value in zip(uploads, ("临时名称", "正式名称"))
                    ],
                    "replacements": [{"before": uploads[0]["ref"], "after": uploads[1]["ref"]}],
                })
            if self.ask:
                identity = {"subject": "组织", "matter": "是否确认", "scope": "本场"}
                answers = [r for r in incoming["sources"] if r["kind"] == "answer"]
                required.append({**identity, "ref": "form:details", "quote": "须写明组织是否确认",
                                 "impact": "用户要求写明组织是否确认。"})
                facts.append({**identity, "question": "本次活动组织是否已确认？",
                              "observations": [{**{"ref": r["ref"], "quote": r["text"]},
                                                "value": "已确认", "status": "actual"} for r in answers]})
            plan = {"selected": [], "facts": facts, "required": required}
            visible(json.dumps(plan, ensure_ascii=False))
            return Receipt("stop", True, {"output_tokens": 0})
        text = json.dumps(ARTICLE, ensure_ascii=False)
        visible(text[:len(text) // 2])
        if self.interrupt == "prefix":
            raise SystemExit("Simulated stop during visible streaming.")
        visible(text[len(text) // 2:])
        if isinstance(self.interrupt, tuple):
            start, finish = self.interrupt
            start.set()
            assert finish.wait(4)
        elif self.interrupt == "full":
            raise SystemExit("Simulated stop before recording the terminal frame.")
        return Receipt(self.finish, self.finish is not None, None)


@pytest.fixture
def setup(tmp_path, monkeypatch):
    def reject_network(*_args, **_kwargs):
        pytest.fail("Offline verification must not make external HTTP requests.")

    monkeypatch.setattr(httpx.AsyncClient, "stream", reject_network)
    bank = approved_release(synthetic_final(tmp_path, BANK), BANK)
    politics = approved_release(synthetic_final(tmp_path, POLITICS), POLITICS)
    store = Store(tmp_path)
    scope = ["institution_shared", "dept_tech_finance"]
    owner = store.issue(scope, sha(b"fixture-owner-credential"))
    stranger = store.issue(["institution_shared"], sha(b"fixture-other-credential"))
    values = {slot: {"text": "MECHANISM TEST FIXTURE", "provenance": "test-only"}
              for slot in REQUIRED if not slot.startswith("kb_")}
    values |= {"kb_business": bank, "kb_business:dept_tech_finance": bank, "kb_politics": politics}
    proposals = [store.propose(slot, (REQUIRED | OPTIONAL)[slot], value) for slot, value in values.items()]
    with pytest.raises(Conflict):
        store.release([p["id"] for p in proposals])
    for p in proposals:
        store.decide(p["id"], p["sha256"], "mechanism fixture decision")
    pack = store.release([p["id"] for p in proposals])
    return store, owner, stranger, pack


@pytest.fixture
def after_trial(monkeypatch):
    timestamp = datetime(2027, 1, 1, tzinfo=timezone.utc)

    class FrozenDateTime(datetime):
        @classmethod
        def now(cls, tz=None):
            return timestamp.astimezone(tz) if tz is not None else timestamp.replace(tzinfo=None)

    monkeypatch.setattr(store_module, "datetime", FrozenDateTime)
    monkeypatch.setattr(provider_module, "datetime", FrozenDateTime)
    return timestamp


def local_client(root, provider=lambda: None):
    return TestClient(make_app(root, provider), base_url="http://127.0.0.1", client=("127.0.0.1", 41000))


def _auth(token="fixture-owner-credential"):
    return {"Authorization": "Bearer " + token}


def _submit(api, **changes):
    refs = []
    for name, body, purpose in (("record.txt", "本场试验交流的活动名称为临时名称", "record"), ("correction.txt", "本场试验交流的活动名称为正式名称", "correction")):
        upload = api.post("/api/assets", headers=_auth(), files={"file": (name, body.encode())})
        assert upload.status_code == 201 and upload.json()["parsed"], upload.text
        refs.append({"id": upload.json()["id"], "purpose": purpose})
    form = {"request_id": "request-001", "event": "试验工作项", "nature": "开放", "target": "550",
            "details": "企业现金流 订单 验收 回款", "attachments": refs, **changes}
    result = api.post("/api/runs", json=form, headers=_auth())
    assert result.status_code == 202, result.text
    return result.json()["run"], form


def _wait(api, run, stage):
    timeout = time.monotonic() + 5
    while time.monotonic() < timeout:
        result = api.get("/api/runs/" + run, headers=_auth()).json()
        if result["stage"] == stage:
            return result
        time.sleep(.02)
    raise AssertionError(result)


def _receipt(api, version):
    base = "/api/versions/" + version
    page = api.get(base, headers=_auth()).json()
    assert page["id"] == version and page["number"] == 1
    actual = {k: page[k] for k in ("title", "paragraphs")}
    assert api.get(base + "/copy", headers=_auth()).text == clean_text(actual)
    export = api.get(base + "/word", headers=_auth())
    assert export.headers["content-disposition"] == 'attachment; filename="manuscript.docx"'
    document = Document(io.BytesIO(export.content))
    assert [p.text for p in document.paragraphs] == [actual["title"], *actual["paragraphs"]]
    assert api.get(base + "/word", headers=_auth("fixture-other-credential")).status_code == 403
    return actual


def test_normal_api_duplicate_successor_and_read_version_after_restart(setup, monkeypatch, after_trial):
    # Controlled storage fault, only in this mechanism test, after normal pre-freeze checks.
    save = Store.manifest
    def miss_core(self, run_id, selected, *, prior=None, missing=()):
        if prior is None:
            selected = [r for r in selected if r.get("purpose") != "correction"]
        return save(self, run_id, selected, prior=prior, missing=missing)
    monkeypatch.setattr(Store, "manifest", miss_core)
    store, _, _, _ = setup
    transport = MechanicalTransport()
    with local_client(store.root, lambda: transport) as api:
        assert api.get("/").status_code == 200
        assert api.get("/api/runs").status_code == 403
        run, form = _submit(api)
        assert store.run(run)["created"] == after_trial.isoformat()
        assert api.post("/api/runs", json=form, headers=_auth()).json() == {"run": run}
        assert api.post("/api/runs", json={**form, "target": "500"}, headers=_auth()).status_code == 409
        assert api.get("/api/runs/" + run, headers=_auth("fixture-other-credential")).status_code == 403
        version = _wait(api, run, "verified_storage")["version"]["id"]
        assert _receipt(api, version) == PATCHED
    with local_client(store.root) as api:
        assert _receipt(api, version) == PATCHED
    assert transport.sent == ["prepare", "writer"]
    with store.connect() as db:
        old, new = db.execute("SELECT * FROM manifests WHERE run=? ORDER BY ordinal", (run,)).fetchall()
        assert new["prior"] == old["id"]
        repair = store.read(new["payload"])["selection_correction"]
        assert repair["parent_sha256"] == old["payload"] and len(repair["restored"]) == 1
        row = db.execute("SELECT v.*,a.lineage FROM versions v JOIN responses a ON a.id=v.response").fetchone()
        lineage = store.read(row["lineage"])
        assert store.read(lineage["original"]) == ARTICLE
        assert lineage["producing_manifest"] == row["manifest"] == new["id"]
        assert lineage["edits"][0]["after_paragraph"] == PATCHED["paragraphs"][0]
        actual_prompt = store.read(lineage["prompt"])
        assert {r["ref"] for r in json.loads(actual_prompt["messages"][1]["content"])["sources"]} >= set(repair["restored"])
        assert db.execute("SELECT count(*) FROM versions").fetchone()[0] == 1


def test_clarification_supplement_retains_uploads_and_pack(setup):
    store, _, _, pack = setup
    transport = MechanicalTransport(ask=True, finish="stop")
    with local_client(store.root, lambda: transport) as api:
        run, form = _submit(api, details="须写明组织是否确认")
        question = _wait(api, run, "clarification")
        assert question["version"] is None
        assert transport.sent == ["prepare"]
    with local_client(store.root, lambda: transport) as api:
        assert api.get("/api/runs/" + run, headers=_auth()).json()["response"] == question["response"]
        reply = {"response": question["response"]["id"], "request_id": "supplement-001", "answer": "组织已确认。"}
        child = api.post("/api/supplements", headers=_auth(), json=reply).json()["run"]
        assert api.post("/api/supplements", headers=_auth(), json=reply).json()["run"] == child
        status = _wait(api, child, "verified_storage")
        assert status["previous"] == run and status["item"] == question["item"]
        assert _receipt(api, status["version"]["id"]) == PATCHED
    old, new = store.run(run), store.run(child)
    assert old["pack"] == new["pack"] == pack
    assert store.read(new["rqs"])["previous_rqs_id"] == old["rqs"]
    assert store.read(new["input_ref"])["attachments"] == form["attachments"]
    assert transport.sent == ["prepare", "prepare", "writer"]
    assert store.stage(child, "retrieval")["reused_base"]
    child_prepare = json.loads(transport.requests[1]["messages"][1]["content"])
    assert child_prepare["supplement"]["prior_assessments_for_recheck"][0]["counter"][0]["ref"].startswith(form["attachments"][0]["id"])


@pytest.mark.parametrize("crash,expected", [("full", "verified_storage"), ("prefix", "unfinished")])
def test_checkpointer_recovers_visible_answer_without_resend(setup, crash, expected):
    store, owner, _, _ = setup
    transport = MechanicalTransport(interrupt=crash)
    form = {"event": "故障机制", "target": "450", "attachments": [], "details": "收到一张白表。"}
    run = store.admit(owner, "restart-test", form)
    checkpoint = str(store.root / "checkpoints.sqlite")
    route = {"configurable": {"thread_id": run}}
    with SqliteSaver.from_conn_string(checkpoint) as saver:
        graph = News(store, transport).compile(saver)
        with pytest.raises(SystemExit):
            Worker(store, lambda: transport).process(graph, run)
    with SqliteSaver.from_conn_string(checkpoint) as saver:
        graph = News(store, None).compile(saver)
        assert graph.get_state(route).next
        if expected == "unfinished":
            with pytest.raises(ValueError, match="resend is not authorized"):
                Worker(store, lambda: None).process(graph, run)
            assert store.run(run)["status"] == "running"
        else:
            Worker(store, lambda: None).process(graph, run)
            assert store.run(run)["stage"] == expected
    assert transport.sent == ["prepare", "writer"]


def test_cancel_while_writer_is_running_blocks_late_final(setup):
    store, _, _, _ = setup
    started, finish = threading.Event(), threading.Event()
    transport = MechanicalTransport(interrupt=(started, finish))
    with local_client(store.root, lambda: transport) as api:
        run, _ = _submit(api)
        assert started.wait(4)
        try:
            status = api.post("/api/runs/" + run + "/cancel", headers=_auth()).json()
            assert status["status"] == "cancelled"
        finally:
            finish.set()
    with store.connect() as db:
        assert db.execute("SELECT count(*) FROM versions WHERE run=?", (run,)).fetchone()[0] == 0
        assert db.execute("SELECT count(*) FROM responses WHERE run=?", (run,)).fetchone()[0] == 1


def test_length_finish_is_not_promoted(setup):
    store, _, _, _ = setup
    transport = MechanicalTransport(finish="length")
    with local_client(store.root, lambda: transport) as api:
        run, _ = _submit(api)
        outcome = _wait(api, run, "needs_recovery")
        assert outcome["version"] is None and outcome["status"] in ("queued", "running")
        api.post("/api/runs/" + run + "/retry", headers=_auth())
        assert _wait(api, run, "needs_recovery")["version"] is None
    assert transport.sent == ["prepare", "writer"]


def test_knowledge_filter_and_immutable_release_pin(setup, monkeypatch):
    store, owner, stranger, pack = setup
    with store.connect() as db:
        shared = store.asset_pack(db, stranger, pack)
        extended = store.asset_pack(db, owner, pack)
    assert OPTIONAL.keys().isdisjoint(shared)
    assert extended["kb_business"]["manifest_sha256"] == extended["kb_business:dept_tech_finance"]["manifest_sha256"]
    assert extended["kb_politics"]["package_id"] == POLITICS
    # Runtime retrieval must not reread either mutable entry or its catalogue.
    read = Path.read_bytes
    def pinned_only(path):
        assert path.name not in {"CURRENT.json", "KNOWLEDGE_CATALOG.json"}
        return read(path)
    monkeypatch.setattr(Path, "read_bytes", pinned_only)
    query = "企业现金流 订单 验收 回款 科技创新"
    shared_hits = retrieve(shared, query, limit=150)
    all_hits = retrieve(extended, query, limit=150)
    assert {x["slot"] for x in shared_hits} == {"kb_business", "kb_politics"}
    assert any(x["slot"] == "kb_business:dept_tech_finance" for x in all_hits)


def test_native_material_and_same_body_counter():
    document = Document()
    document.add_paragraph("会议议程")
    row = document.add_table(rows=1, cols=2).rows[0]
    row.cells[0].text, row.cells[1].text = "事项", "安排"
    buffer = io.BytesIO()
    document.save(buffer)
    spans = parse_material("agenda.docx", buffer.getvalue())
    assert [v["text"] for v in spans] == ["会议议程", "事项\t安排"]
    assert spans[-1]["anchor"].endswith("row:1")


def test_final_transaction_rolls_back_and_replays_without_writing(setup):
    store, _, _, _ = setup
    transport = MechanicalTransport(finish="stop")
    with store.write() as db:
        db.execute("CREATE TRIGGER break_final BEFORE INSERT ON versions BEGIN SELECT RAISE(ABORT,'fixture rollback'); END")
    with local_client(store.root, lambda: transport) as api:
        run, _ = _submit(api)
        assert _wait(api, run, "needs_recovery")["response"] is None
        with store.write() as db:
            assert db.execute("SELECT count(*) FROM versions").fetchone()[0] == 0
            assert db.execute("SELECT count(*) FROM responses").fetchone()[0] == 0
            db.execute("DROP TRIGGER break_final")
        api.post("/api/runs/" + run + "/retry", headers=_auth())
        status = _wait(api, run, "verified_storage")
        assert status["version"]["number"] == 1
        assert _receipt(api, status["version"]["id"]) == PATCHED
    assert transport.sent == ["prepare", "writer"]


def test_explicit_length_clarification_can_be_answered_without_losing_material(setup):
    store, _, _, _ = setup
    transport = MechanicalTransport(finish="stop")
    with local_client(store.root, lambda: transport) as api:
        run, _ = _submit(api, target="")
        question = _wait(api, run, "clarification")
        assert not transport.sent
        reply = {"response": question["response"]["id"], "request_id": "supplement-length", "target": "500–550"}
        new = api.post("/api/supplements", headers=_auth(), json=reply)
        assert new.status_code == 202, new.text
        status = _wait(api, new.json()["run"], "verified_storage")
        prompt = next(p for p in transport.requests if p["duty"] == "writer")
        assert json.loads(prompt["messages"][1]["content"])["length"]["allowance"] == [400,650]
        assert status["previous"] == run


@pytest.fixture
def trial_request(setup):
    store, owner, _, pack = setup
    form = {"event": "传输机制", "target": "550", "attachments": [], "details": "正文已记。"}
    run = store.admit(owner, "transport-001", form)
    state = store.run(run)
    deadline = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    role = {
        "model": "mechanism-fixture", "max_tokens": 100, "max_request_bytes": 4000, "retry_max_tokens": 200,
        "connect_seconds": 1, "idle_seconds": 1, "absolute_seconds": 2, "reserve_cny": "0.10",
    }
    contract = {
        "endpoint": "http://127.0.0.1:62001/chat/completions", "decision": "mechanism fixture",
        "max_calls": 2, "max_fee_cny": "0.25", "max_active_seconds": 4,
        "trial_not_after": deadline, "valid_until": deadline,
        "roles": {"prepare": role, "writer": role},
        "approved_runs": {state["item"]: {
            "pack": pack, "message_hashes": {"writer": []},
            "input_digests": {"writer": [state["input_ref"]]}, "allow_derived_preparation": True,
        }},
    }
    messages = [{"role": "user", "content": "mechanism only"}]
    inputs = {"item": state["item"], "pack": pack, "input_digests": [state["input_ref"]]}
    return store, run, contract, messages, inputs


def test_real_egress_settings_stay_local_and_validate_bound_retry(trial_request):
    from app.core.provider import HttpProvider, Incomplete, invoke
    from app.workflows.news import accept_article
    from app.core.store import Unavailable

    store, run, contract, messages, inputs = trial_request
    state = store.run(run)
    pack = state["pack"]

    class TransportBudgetFake(HttpProvider):
        def stream(self, payload, visible):
            visible(json.dumps(ARTICLE))
            sent.append(payload)
            return Receipt("stop" if "repeat_of" in payload else "length", True, None)

    sent = []
    provider = TransportBudgetFake(contract, lambda: pytest.fail("No provider credential may be retrieved."))
    assert not provider.eligible_knowledge(state["item"], pack, state["input_ref"])
    policy = contract["approved_runs"][state["item"]]["input_digests"]
    policy["prepare"] = [state["input_ref"]]
    assert provider.eligible_knowledge(state["item"], pack, state["input_ref"])
    assert not provider.eligible_knowledge(state["item"], pack, "unapproved")
    with pytest.raises(Incomplete):
        invoke(store, run, "writer", provider, messages, inputs, accept_article)
    with store.connect() as db:
        previous = db.execute("SELECT id FROM attempts WHERE run=?", (run,)).fetchone()[0]
    contract["repeats"] = {run: {"writer": {"prior": previous, "reason": "fixture length cutoff",
                                            "accept_uncertain_charge": True,
                                            "max_tokens": 200, "reserve_cny": "0.20"}}}
    with pytest.raises(Unavailable, match="fee"):
        invoke(store, run, "writer", provider, messages, inputs, accept_article)
    assert len(sent) == 1
    contract["max_fee_cny"] = "0.30"
    adopted, receipt = invoke(store, run, "writer", provider, messages, inputs, accept_article)
    assert adopted == ARTICLE and receipt["previous"] == previous
    saved, replay = invoke(store, run, "writer", provider, messages, inputs, accept_article)
    assert (saved, replay["id"]) == (adopted, receipt["id"]) and len(sent) == 2


@pytest.mark.parametrize(("deadline", "value", "reason"), [
    ("trial_not_after", "2026-12-31T23:59:00+08:00", "expired"),
    ("valid_until", "2027-01-01T00:00:00+00:00", "expired"),
    ("trial_not_after", None, "deadlines are required"),
    ("trial_not_after", "2027-01-02T00:00:00", "explicit time zones"),
])
def test_trial_window_denies_external_send(trial_request, after_trial, deadline, value, reason):
    from app.core.provider import HttpProvider, invoke
    from app.workflows.news import accept_article

    store, run, contract, messages, inputs = trial_request
    future = (after_trial + timedelta(days=1)).isoformat()
    contract.update(trial_not_after=future, valid_until=future)
    if value is None:
        del contract[deadline]
    else:
        contract[deadline] = value
    provider = HttpProvider(contract, lambda: pytest.fail("No credential may be retrieved."))

    with pytest.raises(Denied, match=reason):
        invoke(store, run, "writer", provider, messages, inputs, accept_article)
    with store.connect() as db:
        attempt = db.execute("SELECT state,receipt FROM attempts WHERE run=?", (run,)).fetchone()
        assert tuple(attempt) == ("prepared", None)

    payload = provider.request("writer", messages, inputs)
    with pytest.raises(Denied, match=reason):
        provider.stream(payload, lambda _: pytest.fail("No provider response may be read."))


def test_unapproved_provider_saves_preview_without_attempt(setup):
    store, _, _, _ = setup
    with local_client(store.root) as api:
        run, _ = _submit(api)
        _wait(api, run, "needs_recovery")
        assert store.stage(run, "dispatch_preview:prepare")["status"] == "not_sent"
    with store.connect() as db:
        assert not db.execute("SELECT 1 FROM attempts WHERE run=?", (run,)).fetchone()
