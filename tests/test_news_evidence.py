"""Independent ordinary-news examples based on source material and scoped rules."""

from datetime import datetime, timedelta, timezone
from hashlib import sha256
import io
import json
from pathlib import Path

from docx import Document
import pytest

from app.core.materials import exemplar_body, parse_material
from app.core.provider import HttpProvider, Receipt
from app.core.store import Conflict, canonical
from app.workflows.news import News, WRITER_PROTOCOL, accept_article, accept_preparation
from app.workflows.news_evidence import decide_preparation, exact_patch
from test_news_lifecycle import _auth, _receipt, _wait, local_client, setup


FIXTURES = Path(__file__).parent / "fixtures"
RULES = Path(__file__).resolve().parents[1] / "rules/ordinary-news"
ARTICLE = {"title": "交流会举行", "paragraphs": ["活动在园区举行。"]}


def subject(name, matter, scope="本场"):
    return {"subject": name, "matter": matter, "scope": scope}


def find(sources, text, purpose=None):
    return next(r for r in sources if text in r["text"] and (purpose is None or r.get("purpose") == purpose))


def cite(row, quote=None):
    return {"ref": row["ref"], "quote": quote or row["text"]}


def seen(row, value, status="actual", quote=None):
    return {**cite(row, quote), "value": value, "status": status}


def fact(key, *observations, **extra):
    return {**key, "observations": list(observations), **extra}


def preparation(*facts, required=(), selected=()):
    return {"facts": list(facts), "required": list(required), "selected": list(selected)}


def source(ref, text, purpose="record", kind="upload"):
    return {"ref": ref, "purpose": purpose, "kind": kind, "text": text, "anchor": "line:1", "name": ref}


def submit(api, materials, **fields):
    attachments = []
    for index, (purpose, contents) in enumerate(materials):
        response = api.post("/api/assets", headers=_auth(),
                            files={"file": (f"{purpose}-{index}.md", contents.encode())})
        assert response.status_code == 201
        attachments.append({"id": response.json()["id"], "purpose": purpose})
    args = {"nature": "开放", "target": "550", "event": "开放交流", "request_id": "fixture-news-input",
            "attachments": attachments, **fields}
    response = api.post("/api/runs", headers=_auth(), json=args)
    assert response.status_code == 202, response.text
    return response.json()["run"]


class Replay:
    def __init__(self, plan, manuscript=ARTICLE):
        self.plan, self.manuscript = plan, manuscript
        self.requests = {}

    def request(self, duty, messages, context):
        return {"duty": duty, "messages": messages}

    def stream(self, request, persist):
        duty = request["duty"]
        self.requests.setdefault(duty, []).append(request)
        incoming = json.loads(request["messages"][1]["content"])
        document = self.plan(incoming) if duty == "prepare" else self.manuscript
        persist(json.dumps(document, ensure_ascii=False))
        return Receipt("stop", True, None)

    def input(self, duty):
        return json.loads(self.requests[duty][-1]["messages"][1]["content"])


def decisions(plan):
    return {r["matter"]: r for r in plan["facts"]}


def values(row):
    return {v["value"] for v in row["support"]}


def test_legacy_answer_read_only_and_synthetic_source_projection(setup):
    case = FIXTURES / "order-workshop"
    old_path = case / "legacy-prepare.json"
    old_bytes = old_path.read_bytes()
    old = json.loads(old_bytes)
    agenda = (case / "AGENDA.md").read_text()
    record = (case / "ACTIVITY_RECORD.md").read_text()
    assert "全员预约" in old["brief"] and "全部预约" in old["questions"][0]
    assert "全部预约" not in agenda and "均在前述 11 家之内" in record
    assert "拟到场" in agenda and "临港支行行长陆思乔出席" in record
    assert "09:30—11:15" not in record and "6 月 12 日上午" in record
    old_sources = [source("agenda", agenda, "agenda"), source("record", record)]
    with pytest.raises(KeyError, match="facts"):
        accept_preparation(old_bytes.decode(), {"finish": "stop"}, old_sources)
    assert old_path.read_bytes() == old_bytes

    def plan(data):
        incoming = data["sources"]
        checkin = find(incoming, "园区 11 家")
        signup = find(incoming, "预约企业分桌交流", "agenda")
        group = find(incoming, "分桌环节有 4 家")
        time = find(incoming, "09:30—11:15", "agenda")
        proposed = find(incoming, "拟到场", "agenda")
        service = find(incoming, "以采购结算")
        close = find(incoming, "未办理授信审批")
        attended = subject("两位银行领导", "出席")
        return preparation(
            fact(subject("企业", "总到场"), seen(checkin, "11 家")),
            fact(subject("企业", "实际分桌子集"), seen(group, "4 家"),
                 seen(signup, "全部", quote="预约企业分桌交流"), counter=[cite(signup)],
                 question="参与桌面交流的人数究竟采用哪一边？", limit="4 家包含于到场的 11 家"),
            fact(attended, seen(checkin, "上海科技银行总行副行长许清禾、临港支行行长陆思乔出席"),
                 seen(proposed, "拟到场", "planned")),
            fact(attended, question="两位是否在现场？"),
            fact(subject("活动", "实际日期时段"), seen(checkin, "6 月 12 日上午"),
                 seen(time, "09:30—11:15"), limit="精确时段仅为计划"),
            fact(subject("支行", "四节点服务"), seen(service, "采购结算、发运签收、项目验收和回款")),
            fact(subject("支行", "分桌清单"), seen(group, "两家企业分别收到针对各自业务的补充材料清单")),
            fact(subject("第三家", "咨询"), seen(group, "对公收款、回单下载和流水核对")),
            fact(subject("银行", "未发生业务结果"),
                 seen(close, "未受理正式贷款申请，未办理授信审批、合同签署或资金发放")),
        )

    store, _, _, _ = setup
    transport = Replay(plan)
    with local_client(store.root, lambda: transport) as api:
        run = submit(api, [("agenda", agenda), ("record", record)],
                     event="栖澜科创园订单履约服务工作坊", details=(case / "USER_INPUT.md").read_text())
        status = _wait(api, run, "verified_storage")
        assert status["response"]["kind"] == "complete_artifact"
        assert _receipt(api, status["version"]["id"]) == ARTICLE
    prompt = transport.input("writer")
    adopted = decisions({"facts": prompt["fact_decisions"]})
    assert "writing_brief" not in prompt and "全部" not in json.dumps(prompt, ensure_ascii=False)
    assert values(adopted["总到场"]) == {"11 家"}
    assert values(adopted["实际分桌子集"]) == {"4 家"} and adopted["实际分桌子集"]["limits"]
    assert values(adopted["出席"]) == {"上海科技银行总行副行长许清禾、临港支行行长陆思乔出席"}
    assert values(adopted["实际日期时段"]) == {"6 月 12 日上午"}
    assert any(row.get("status") == "planned" for row in adopted["实际日期时段"]["counter"])
    assert values(adopted["四节点服务"]) == {"采购结算、发运签收、项目验收和回款"}
    assert values(adopted["分桌清单"]) == {"两家企业分别收到针对各自业务的补充材料清单"}
    assert values(adopted["咨询"]) == {"对公收款、回单下载和流水核对"}
    assert "未办理授信审批" in next(iter(values(adopted["未发生业务结果"])))
    selected = store.read(store.current_manifest(run)["payload"])["selected"]
    assert prompt["sources"] == selected
    assert sum(r["purpose"] == "agenda" for r in selected if r["kind"] == "upload") == 14
    assert sum(r["purpose"] == "record" for r in selected if r["kind"] == "upload") == 6
    assert len(transport.requests["prepare"]) == len(transport.requests["writer"]) == 1


@pytest.mark.parametrize("exact_actual", [False, True])
def test_renamed_event_real_minutes_prepared_talk_and_optional_gap(exact_actual):
    draft = source("agenda", "安排 09:22 签章。拟请林远说明验收。", "agenda")
    record = source("record", "观摩于上午举行。共 11 个车间到场，2 个参加演练。"
                    + ("日志确认 09:22 开始。" if exact_actual else ""))
    mime = subject("观摩", "时点")
    speak = subject("林远", "发言")
    guests = subject("车间", "演练子集")
    data = preparation(fact(mime, seen(draft, "09:22"), seen(record, "09:22" if exact_actual else "上午")),
                       fact(speak, seen(draft, "拟请林远说明验收"), limit="无实际发言证据"),
                       fact(guests, seen(record, "2 个"), question="演练数还需要重新报一遍吗？"),
                       fact(subject("来宾", "未记录的座位"), question="座位如何安排？"))
    plan = decide_preparation(data, [draft, record])
    hits = decisions(plan)
    assert not plan["questions"]
    assert values(hits["时点"]) == ({"09:22"} if exact_actual else {"上午"})
    assert hits["发言"]["disposition"] == "plan_only"
    assert hits["未记录的座位"]["disposition"] == "omit"


@pytest.mark.parametrize("required,conflicting", [(True, False), (False, False), (True, True)])
def test_required_gap_optional_and_equal_conflict(setup, required, conflicting):
    materials = [("record", "演练已举行，验收由高青主持。")]
    if conflicting:
        materials += [("record", "本场验收活动的共同主办方为甲。"), ("record", "本场验收活动的共同主办方为丙。")]
    key = subject("验收活动", "共同主办方")

    def plan(data):
        sources = data["sources"]
        required_claim = find(sources, "正文必须写明")
        record = find(sources, "高青")
        alternatives = [seen(row, name) for row, name in
                        [(r, r["text"][-2]) for r in sources if "共同主办方为" in r["text"]]]
        return preparation(fact(subject("高青", "实际主持"), seen(record, "高青主持"),
                                question="主持身份该怎么写？"),
                           fact(key, *alternatives, question="请提供本次共同主办方的准确名称。"),
                           required=[{**key, **cite(required_claim), "impact": "决定主办责任归属。"}] if required else [])

    store, _, _, _ = setup
    transport = Replay(plan)
    with local_client(store.root, lambda: transport) as api:
        details = "正文必须写明共同主办方。" if required else "正文必须写明实际主持；共同主办方属可选关系。"
        run = submit(api, materials, details=details)
        result = _wait(api, run, "clarification" if required else "verified_storage")
        if required:
            assert result["response"]["body"] == ["请提供本次共同主办方的准确名称。"]
            assert result["version"] is None and list(transport.requests) == ["prepare"]
            with store.connect() as db:
                assert db.execute("SELECT count(*) FROM versions").fetchone()[0] == 0
            if conflicting:
                row = decisions(store.stage(run, "prepared")["plan"])["共同主办方"]
                assert {c["value"] for c in row["counter"]} == {"甲", "丙"}
        else:
            payload = transport.input("writer")
            assert [r["disposition"] for r in payload["fact_decisions"]] == ["adopt", "omit"]


def test_invalid_evidence_and_absent_required_claim_do_not_manufacture_question():
    main = source("a", "总监赵航到场。")
    task = source("b", "正文必须确认总监到场。", kind="form")
    key = subject("赵航", "出席")
    obligation = {**key, **cite(task), "impact": "影响出席事实。"}
    with pytest.raises(ValueError, match="genuine"):
        decide_preparation(preparation(fact(key, seen(main, "已发言"), question="确认发言吗？"),
                                       required=[obligation]), [main, task])
    with pytest.raises(ValueError, match="required claim"):
        decide_preparation(preparation(fact(subject("赵航", "讲话")), required=[obligation]), [main, task])
    with pytest.raises(ValueError, match="empty fact assessment"):
        decide_preparation(preparation(), [main, task])


def test_authorized_change_same_fact_and_no_cross_role_person_or_time():
    key = subject("许栩", "职务", "本场")
    old = source("a", "本场许栩职务为副主任")
    final = source("b", "本场许栩职务为主任", "correction")
    unsupported = [
        source("c", "本场李青职务为主任", "correction"),
        source("d", "本场许栩角色为主任", "correction"),
        source("e", "上届许栩职务为主任", "correction"),
    ]
    for wrong in unsupported:
        data = preparation(fact(key, seen(old, "副主任"), seen(wrong, "主任"),
                                replacements=[{"before": "a", "after": wrong["ref"]}]))
        result = decide_preparation(data, [old, wrong])
        assert not result["corrections"]
        assert result["rejected"] and decisions(result)["职务"]["disposition"] == "omit"
    data = preparation(fact(key, seen(old, "副主任"), seen(final, "主任"),
                            replacements=[{"before": "a", "after": "b"}]))
    result = decide_preparation(data, [old, final])
    drafted = {"title": "本场纪实", "paragraphs": ["本场许栩职务为副主任，并完成两个站点走访。", "李青仍为副主任。"]}
    final_doc, edits, rejected = exact_patch(drafted, result["corrections"])
    assert final_doc["paragraphs"] == ["本场许栩职务为主任，并完成两个站点走访。", "李青仍为副主任。"]
    assert len(edits) == 1 and not rejected and drafted["paragraphs"][0].count("副主任") == 1
    assert edits[0]["before"]["quote"] == old["text"] and edits[0]["after"]["quote"] == final["text"]


@pytest.mark.parametrize("document,accepted", [
    ({"title": "通讯稿提纲", "paragraphs": ["待补正文。"]}, False),
    ({"title": "交流", "paragraphs": ["活动今天举行。"], "kind": "outline"}, False),
    ({"title": "交流提纲与实务", "paragraphs": ["活动今天举行。"]}, True),
    ({"title": "简讯", "paragraphs": ["一、双方已完成演练。"]}, True),
    ({"title": "简讯", "paragraphs": ["待补材料清单已送达。"]}, True),
])
def test_manuscript_shape_and_short_complete(document, accepted):
    if not accepted:
        with pytest.raises(ValueError):
            accept_article(json.dumps(document), {"finish": "stop"})
    else:
        assert accept_article(json.dumps(document), {"finish": None}) == document


def test_sample_count_preserves_first_real_line_and_ignores_identifiable_title():
    no_title = parse_material("plain.txt", b"Real first paragraph.\nSecond.")
    marked = parse_material("sample.md", b"# Known heading\nReal first paragraph.\nSecond.")
    assert exemplar_body(no_title) == exemplar_body(marked) == len("Realfirstparagraph.Second.")
    doc = Document()
    doc.add_heading("Actual title", level=0)
    doc.add_paragraph("正文第一段。")
    handle = io.BytesIO()
    doc.save(handle)
    assert exemplar_body(parse_material("sample.docx", handle.getvalue())) == len("正文第一段。")


def test_related_reply_carries_unaffected_fact_and_clears_length(setup):
    close = subject("场馆", "主管单位")
    run_action = subject("实训", "完成动作")

    def assess(data):
        sources = data["sources"]
        task = find(sources, "必须写明场馆主管单位")
        participants = find(sources, "已按次序完成两站")
        answers = [r for r in sources if r["kind"] == "answer"]
        obligation = {**close, **cite(task), "impact": "原任务要求明确写出主管单位。"}
        if not answers:
            return preparation(fact(run_action, seen(participants, "已按次序完成两站")),
                               fact(close, question="场馆由哪个单位主管？"), required=[obligation])
        assert data["supplement"]["changed_evidence"] == [answers[0]["ref"]]
        assert answers[0]["question_fact"] == close
        exemplar = find(sources, "这是没有标题的正文。", "exemplar")
        return {**preparation(fact(close, seen(answers[0], "创新中心")), required=[obligation],
                              selected=[exemplar["ref"]]), "retained": [run_action]}

    store, _, _, pack = setup
    transport = Replay(assess)
    with local_client(store.root, lambda: transport) as api:
        parent = submit(api, [("record", "实训已按次序完成两站。"), ("exemplar", "这是没有标题的正文。\n第二段。")],
                        details="必须写明场馆主管单位。")
        question = _wait(api, parent, "clarification")
        reply = {"response": question["response"]["id"], "request_id": "fixture-supplement-01",
                 "target": "", "answer": "场馆主管单位为创新中心。"}
        result = api.post("/api/supplements", headers=_auth(), json=reply)
        assert result.status_code == 202, result.text
        child = result.json()["run"]
        receipt = _wait(api, child, "verified_storage")
        assert receipt["previous"] == parent and receipt["item"] == question["item"]
        assert _receipt(api, receipt["version"]["id"]) == ARTICLE

    latest = store.run(child)
    assert store.read(latest["input_ref"])["target"] == ""
    rqs = store.read(latest["rqs"])
    assert rqs["previous_rqs_id"] == store.run(parent)["rqs"]
    assert rqs["pack_binding"] == {"previous": pack, "selected": pack, "reason": "previous_pack_retained"}
    assert store.stage(child, "prepared")["plan"]["carried"] == [run_action]
    data = transport.input("writer")
    assert data["length"]["soft_body_chars"] == len("这是没有标题的正文。第二段。")
    assert values(decisions({"facts": data["fact_decisions"]})["主管单位"]) == {"创新中心"}
    assert values(decisions({"facts": data["fact_decisions"]})["完成动作"]) == {"已按次序完成两站"}


def test_changed_document_supersedes_value_and_requires_recheck():
    event = subject("演练", "主办方")
    same = subject("人员", "服务")
    previous_a = source("r", "本场演练主办方为甲")
    intact = source("s", "人员已完成核验。")
    changed = source("t", "本场演练主办方为乙", "correction")
    stable_fact = fact(same, seen(intact, "已完成核验"))
    original = decide_preparation(preparation(fact(event, seen(previous_a, "甲")), stable_fact), [previous_a, intact])
    supplement = {"pack_changed": False, "changed_evidence": ["t"], "prior_assessments_for_recheck": original["facts"]}
    with pytest.raises(ValueError, match="not re-evaluated"):
        decide_preparation(preparation(stable_fact), [previous_a, intact, changed], supplement)
    amended = decide_preparation(preparation(stable_fact,
        fact(event, seen(previous_a, "甲"), seen(changed, "乙"), replacements=[{"before": "r", "after": "t"}])),
        [previous_a, intact, changed], supplement)
    assert values(decisions(amended)["主办方"]) == {"乙"}
    assert [r["value"] for r in decisions(amended)["主办方"]["counter"]] == ["甲"]
    assert decisions(amended)["服务"] == decisions(original)["服务"]


def test_unreadable_previous_pack_fallback_pins_reason(setup):
    store, owner, _, old_pack = setup
    previous = store.admit(owner, "fixture-first-run",
                           {"event": "演练", "details": "", "target": "bad input", "attachments": []})
    News(store, None).prepare({"run": previous})
    with store.connect() as db:
        items = json.loads(db.execute("SELECT assets FROM pack_versions WHERE id=?", (old_pack,)).fetchone()["assets"])
        proposals = [(k, db.execute("SELECT content,scope FROM domain_assets WHERE id=?", (v,)).fetchone())
                     for k, v in items.items()]
        response = db.execute("SELECT id FROM responses WHERE run=?", (previous,)).fetchone()[0]
    refreshed = []
    old_path = None
    for slot, item in proposals:
        value = store.read(item["content"])
        if slot == "writing_guide":
            old_path = store.content / item["content"]
        if "text" in value:
            value = {**value, "text": "alternate isolated rule: " + slot}
        proposal = store.propose(slot, item["scope"], value)
        store.decide(proposal["id"], proposal["sha256"], "isolated fixture")
        refreshed.append(proposal["id"])
    new_pack = store.release(refreshed)
    old_path.unlink()
    child = store.admit(owner, "fixture-refresh-fallback", {"target": "550", "attachments": [], "answer": ""},
                        reply_to=response)
    assert store.run(child)["pack"] == new_pack
    with pytest.raises(ValueError, match="authorization is pending"):
        News(store, None).prepare({"run": child})
    rqs = store.read(store.run(child)["rqs"])
    assert rqs["pack_binding"] == {"previous": old_pack, "selected": new_pack, "reason": "previous_pack_unreadable"}


def test_candidate_role_previews_and_writer_only_grant_wait(setup, monkeypatch):
    store, owner, _, pack = setup
    candidates = {key: json.loads((RULES / (name + ".json")).read_bytes())
                  for key, name in (("writing_guide", "writing_guide"),
                                    ("product_rule:govwriter_news", "product_rule_govwriter_news"),
                                    ("delivery_gate", "delivery_gate"))}
    actual_pack = store.asset_pack

    def with_candidate_text(db, actor, pin):
        return {**actual_pack(db, actor, pin), **candidates}

    monkeypatch.setattr(store, "asset_pack", with_candidate_text)
    form = {"event": "页签验证", "target": "550", "attachments": [], "details": "本次完成三处走访。"}
    run = store.admit(owner, "fixture-role-writer-preview", form)
    state = store.run(run)
    with pytest.raises(ValueError, match="authorization is pending"):
        News(store, None).prepare({"run": run})
    prep = store.stage(run, "dispatch_preview:prepare")
    permitted_request = prep["messages_sha256"]
    role = {"model": "fixture", "max_tokens": 100, "max_request_bytes": 100000,
            "connect_seconds": 1, "idle_seconds": 1, "absolute_seconds": 2,
            "retry_max_tokens": 200, "reserve_cny": "0.01"}
    deadline = (datetime.now(timezone.utc) + timedelta(days=1)).isoformat()
    contract = {"endpoint": "http://127.0.0.1:62001/chat/completions", "decision": "test",
                "trial_not_after": deadline, "valid_until": deadline, "max_calls": 2,
                "max_active_seconds": 4, "max_fee_cny": "0.02",
                "roles": {"prepare": role}, "approved_runs": {
                    state["item"]: {"pack": pack, "message_hashes": {"prepare": [permitted_request]},
                                    "input_digests": {"prepare": []}}}}
    sent = []

    class LocalHttpReplay(HttpProvider):
        def stream(self, payload, persist):
            sent.append(payload)
            data = json.loads(json.loads(payload["body"])["messages"][1]["content"])
            found = find(data["sources"], "完成三处走访")
            answer = (
                preparation(fact(subject("本次", "完成动作"), seen(found, "完成三处走访")))
                if payload["role"] == "prepare" else ARTICLE
            )
            persist(json.dumps(answer, ensure_ascii=False))
            return Receipt("stop", True, None)

    news = News(store, LocalHttpReplay(contract, lambda: pytest.fail("Credential read in offline replay")))
    with pytest.raises(ValueError, match="reviewed input envelope"):
        news.prepare({"run": run})
    assert not sent
    with store.connect() as db:
        scoped = db.execute("SELECT result FROM stages WHERE run=? AND duty LIKE 'dispatch_preview:prepare:%'",
                            (run,)).fetchone()
    scoped_preview = store.read(scoped["result"])
    assert scoped_preview["messages_sha256"] != permitted_request
    assert all(r["kind"] != "knowledge" for r in json.loads(scoped_preview["messages"][1]["content"])["sources"])
    assert store.stage(run, "dispatch_preview:prepare") == prep
    prep = scoped_preview
    contract["approved_runs"][state["item"]]["message_hashes"]["prepare"] = [prep["messages_sha256"]]
    assert news.prepare({"run": run}) == {"route": "select"}
    news.select({"run": run})
    with pytest.raises(ValueError, match="role"):
        news.write({"run": run})
    write = store.stage(run, "dispatch_preview:writer")
    assert write["status"] == "not_sent"
    assert len(sent) == 1 and json.loads(sent[0]["body"])["messages"] == prep["messages"]
    assert write["manifest"] == store.current_manifest(run)["id"]
    with store.connect() as db:
        assert db.execute("SELECT duty,state FROM attempts").fetchall()[0][:] == ("prepare", "accepted")
        assert db.execute("SELECT count(*) FROM attempts").fetchone()[0] == 1
    for role_name, payload in (("prepare", prep), ("writer", write)):
        text = payload["messages"][0]["content"].split("\n经批准的规则资产\n", 1)[1]
        rules = json.loads(text)
        assert rules == {slot: candidates[slot]["duty_text"][role_name]
                         for slot in ("writing_guide", "product_rule:govwriter_news")}
        assert "专业内容有据且在披露范围内可具体写" in text and "议程列名且证实到场" in text
        assert "排定、备稿、实讲及实际行动" in text
        assert all(rule not in text for rule in ("GR-07", "365", "既有宣传品牌", "每张 JSON 施工单", "FastAPI"))
        assert sha256(canonical(payload["messages"]).encode()).hexdigest() == payload["messages_sha256"]
    assert "用户清空并重新确认" in prep["messages"][0]["content"]
    assert "纠正篇幅时以已有材料" in write["messages"][0]["content"]
    assert values(decisions({"facts": json.loads(write["messages"][1]["content"])["fact_decisions"]})["完成动作"]) == {
        "完成三处走访"}
    contract["roles"]["writer"] = role
    contract["approved_runs"][state["item"]]["message_hashes"]["writer"] = [write["messages_sha256"]]
    news.write({"run": run})
    news.deliver({"run": run})
    assert [r["role"] for r in sent] == ["prepare", "writer"]
    assert json.loads(sent[-1]["body"])["messages"] == write["messages"]
    assert store.run(run)["status"] == "completed"


def test_complete_prepare_recovery_reads_receipt_before_retrieval(setup, monkeypatch):
    from app.workflows import news as module
    store, owner, _, _ = setup
    run = store.admit(owner, "fixture-prepare-crash",
                      {"event": "恢复", "target": "500", "attachments": [], "details": "已经会合。"})
    stage = {"run": run}

    class Interrupted(Replay):
        def stream(self, request, persist):
            super().stream(request, persist)
            raise SystemExit("Complete local answer, transport ended before recording a receipt")

    transport = Interrupted(lambda data: preparation(fact(
        subject("人员", "行动"), seen(find(data["sources"], "已经会合"), "已经会合"))))
    with pytest.raises(SystemExit):
        News(store, transport).prepare(stage)
    monkeypatch.setattr(module, "retrieve", lambda *a: pytest.fail("the completed original response must win"))
    outcome = News(store, None).prepare(stage)
    assert outcome == {"route": "select"}
    assert len(transport.requests["prepare"]) == 1
    assert values(decisions(store.stage(run, "prepared")["plan"])["行动"]) == {"已经会合"}


def test_only_one_postwriter_successor_preserves_producer(setup):
    store, owner, _, _ = setup
    raw = "场馆完成签收。\n技术组已开设反馈台。".encode()
    asset = store.upload(owner, "record.txt", raw, parse_material("record.txt", raw))["id"]
    run_id = store.admit(owner, "fixture-postwriter-restore",
                         {"event": "走访", "target": "550", "attachments": [{"id": asset, "purpose": "record"}],
                          "details": ""})
    transport = Replay(lambda data: preparation(fact(
        subject("场馆", "签收"), seen(find(data["sources"], "完成签收"), "完成签收"))))
    news = News(store, transport)
    assert news.prepare({"run": run_id}) == {"route": "select"}
    run, _, assets, originals, digests, _ = news._inputs(run_id)
    selected = [row for row in originals if "反馈台" not in row["text"]]
    old = store.manifest(run_id, selected)
    facts = store.stage(run_id, "prepared")["plan"]["facts"]
    article, producer = news._model(run, assets, "writer", WRITER_PROTOCOL, {"fact_decisions": facts},
                                    digests, accept_article, old["id"])
    store.stage(run_id, "writer_saved", {"original": store.save(article), "producer": producer["id"],
                                         "prompt": producer["request"], "producing_manifest": old["id"]})
    corrupted = [{**selected[0], "text": "different bytes"}, *selected[1:], originals[1]]
    with pytest.raises(Conflict, match="successor"):
        store.manifest(run_id, corrupted, prior=old["id"], missing=[originals[1]["ref"]])
    news.deliver({"run": run_id})
    effective = store.current_manifest(run_id)
    payload = store.read(effective["payload"])
    assert payload["selected"] == [*selected, originals[1]]
    assert payload["selection_correction"]["parent_sha256"] == old["payload"]
    assert transport.input("writer")["sources"] == selected
    assert store.read(producer["request"]) == transport.requests["writer"][0]
    with store.connect() as db:
        saved = db.execute("SELECT lineage FROM responses WHERE run=?", (run_id,)).fetchone()[0]
        assert db.execute("SELECT count(*) FROM versions").fetchone()[0] == 1
        assert db.execute("SELECT count(*) FROM manifests").fetchone()[0] == 2
    lineage = store.read(saved)
    assert lineage["producing_manifest"] == old["id"] and lineage["effective_manifest"] == effective["id"]
    assert lineage["original"] == lineage["adopted"] and len(transport.requests["writer"]) == 1


def test_missing_projection_is_rebuilt_from_same_manifest(setup, monkeypatch):
    method = News._model

    def drop_at_projection(self, run, assets, duty, protocol, data, digests, accept, manifest=None):
        if duty == "writer":
            data = {**data, "sources": data["sources"][:-1]}
        return method(self, run, assets, duty, protocol, data, digests, accept, manifest)

    monkeypatch.setattr(News, "_model", drop_at_projection)
    store, _, _, _ = setup
    transport = Replay(lambda data: preparation(fact(
        subject("场馆", "签收"), seen(find(data["sources"], "意向表签收"), "意向表签收"))))
    with local_client(store.root, lambda: transport) as api:
        run = submit(api, [("record", "场馆完成意向表签收。")])
        outcome = _wait(api, run, "verified_storage")
        assert _receipt(api, outcome["version"]["id"]) == ARTICLE
    pin = store.current_manifest(run)
    assert pin["ordinal"] == 1 and pin["prior"] is None
    assert transport.input("writer")["sources"] == store.read(pin["payload"])["selected"]


def test_second_postwriter_omission_preserves_existing_manuscript(setup):
    store, owner, _, _ = setup
    raw = "场馆完成签收。\n技术组已开设反馈台。\n已有一本记录册。".encode()
    asset = store.upload(owner, "record.txt", raw, parse_material("record.txt", raw))["id"]
    run_id = store.admit(owner, "fixture-postwriter-exhausted",
                         {"event": "走访", "target": "550", "attachments": [{"id": asset, "purpose": "record"}],
                          "details": ""})
    transport = Replay(lambda data: preparation(fact(
        subject("场馆", "签收"), seen(find(data["sources"], "完成签收"), "完成签收"))))
    news = News(store, transport)
    assert news.prepare({"run": run_id}) == {"route": "select"}
    run, _, assets, originals, digests, _ = news._inputs(run_id)
    initial = [originals[0], originals[3]]
    old = store.manifest(run_id, initial)
    effective = store.manifest(run_id, [*initial, originals[1]], prior=old["id"], missing=[originals[1]["ref"]])
    facts = store.stage(run_id, "prepared")["plan"]["facts"]
    article, producer = news._model(run, assets, "writer", WRITER_PROTOCOL, {"fact_decisions": facts},
                                    digests, accept_article, effective["id"])
    store.stage(run_id, "writer_saved", {"original": store.save(article), "producer": producer["id"],
                                         "prompt": producer["request"], "producing_manifest": effective["id"]})
    news.deliver({"run": run_id})
    with store.connect() as db:
        saved = db.execute("SELECT lineage FROM responses WHERE run=?", (run_id,)).fetchone()[0]
        assert db.execute("SELECT count(*) FROM versions").fetchone()[0] == 1
        assert db.execute("SELECT count(*) FROM manifests").fetchone()[0] == 2
    lineage = store.read(saved)
    assert lineage["unrestored_sources"] == [{"ref": originals[2]["ref"], "sha256": store.save(originals[2])}]
    assert lineage["original"] == lineage["adopted"] and len(transport.requests["writer"]) == 1
